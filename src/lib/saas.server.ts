import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import type { Role } from "./db-map";
import { sendMemberInviteEmail } from "./email.server";
import {
  DEFAULT_PLATFORM_SETTINGS,
  DEFAULT_PLAN_ENTITLEMENTS,
  mergePlatformSettings,
  resolveWorkspaceCeiling,
} from "./entitlements";
import {
  decryptSecretValue,
  encryptSecretValue,
  generateSecureToken,
  maskSecretValue,
  sha256Hex,
} from "./saas-crypto.server";
import type {
  PlatformAdminRole,
  PlatformAiSecretSummary,
  PlatformAuditLog,
  PlatformOverviewStats,
  PlatformSettingsConfig,
  PlatformSupportMessage,
  PlatformSupportTicket,
  PlatformUserSummary,
  SaasPlan,
  SupportAccessSession,
  TenantWorkspace,
  WorkspaceAdminCardItem,
  WorkspaceCeiling,
  WorkspaceInvitation,
  WorkspaceMembershipSummary,
  WorkspaceQuotaSnapshot,
  WorkspaceSubscription,
  WorkspaceSubscriptionHistoryEntry,
} from "./saas-types";
import {
  DEFAULT_WORKSPACE_SETTINGS,
  WORKSPACE_THEME_TEMPLATES,
  type AiProvider,
  type WorkspaceSettings,
} from "./workspace-settings";

type SbClient = SupabaseClient<Database>;

// Sliding-window in-memory rate limiter per user/action
const rateWindowMap = new Map<string, number[]>();

export function checkRateLimit(key: string, maxRequests = 30, windowMs = 60_000): void {
  const now = Date.now();
  const prev = (rateWindowMap.get(key) || []).filter((ts) => now - ts < windowMs);
  if (prev.length >= maxRequests) {
    throw new Error("Rate limit exceeded. Please wait a moment before trying again.");
  }
  prev.push(now);
  rateWindowMap.set(key, prev);
}

export async function getOptionalAdminClient(): Promise<SbClient | null> {
  if (!process.env["SUPABASE_URL"] || !process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
    return null;
  }
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return supabaseAdmin;
  } catch {
    return null;
  }
}

export function isMissingMultiTenantSchema(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = (err.message || "").toLowerCase();
  return (
    err.code === "42P01" ||
    err.code === "PGRST205" ||
    err.code === "42703" ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  );
}

const SENSITIVE_KEY_RE = /(api[_-]?key|secret|password|token|authorization|credential)/i;

export function sanitizeAuditDetails(val: unknown): Record<string, unknown> {
  if (!val || typeof val !== "object" || Array.isArray(val)) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (SENSITIVE_KEY_RE.test(k)) {
      out[k] = "[redacted]";
    } else if (v && typeof v === "object" && !Array.isArray(v)) {
      out[k] = sanitizeAuditDetails(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export async function writePlatformAuditLog(
  sb: SbClient,
  entry: {
    actorUserId: string | null;
    actorEmail?: string;
    actorRole?: string;
    workspaceId?: string | null;
    category: string;
    action: string;
    status?: "success" | "failed" | "denied";
    details?: Record<string, unknown>;
  },
): Promise<void> {
  try {
    const admin = (await getOptionalAdminClient()) || sb;
    await admin.from("platform_audit_logs").insert({
      actor_user_id: entry.actorUserId,
      actor_email: entry.actorEmail || "",
      actor_role: entry.actorRole || "",
      workspace_id: entry.workspaceId ?? null,
      category: entry.category,
      action: entry.action,
      status: entry.status || "success",
      details: sanitizeAuditDetails(entry.details || {}) as Json,
    });
  } catch (err) {
    console.warn("[saas-audit] failed to write audit log:", (err as Error).message);
  }
}

function mapPlanRow(r: Database["public"]["Tables"]["saas_plans"]["Row"]): SaasPlan {
  const entRaw = (r.entitlements && typeof r.entitlements === "object" ? r.entitlements : {}) as Record<string, unknown>;
  return {
    id: r.id,
    name: r.name,
    slug: r.slug,
    description: r.description,
    monthlyPriceCents: r.monthly_price_cents,
    annualPriceCents: r.annual_price_cents,
    isActive: r.is_active,
    isDefault: r.is_default,
    sortOrder: r.sort_order,
    maxMembers: r.max_members,
    maxProjects: r.max_projects,
    maxStorageMb: r.max_storage_mb,
    monthlyAiRequests: r.monthly_ai_requests,
    monthlyAiTokens: r.monthly_ai_tokens,
    aiSpendLimitCents: r.ai_spend_limit_cents,
    entitlements: {
      ...DEFAULT_PLAN_ENTITLEMENTS,
      ...(entRaw as Partial<typeof DEFAULT_PLAN_ENTITLEMENTS>),
    },
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapWorkspaceRow(r: Database["public"]["Tables"]["workspaces"]["Row"]): TenantWorkspace {
  return {
    id: r.id,
    name: r.name,
    companyName: r.company_name,
    slug: r.slug,
    logoUrl: r.logo_url,
    companyEmail: r.company_email,
    industry: r.industry,
    description: r.description,
    country: r.country,
    timezone: r.timezone,
    status: (r.status as TenantWorkspace["status"]) || "active",
    planId: r.plan_id,
    featureOverrides: (r.feature_overrides || {}) as TenantWorkspace["featureOverrides"],
    limitOverrides: (r.limit_overrides || {}) as TenantWorkspace["limitOverrides"],
    aiPolicy: (r.ai_policy || {}) as TenantWorkspace["aiPolicy"],
    storageUsedBytes: Number(r.storage_used_bytes || 0),
    lastActivityAt: r.last_activity_at,
    archivedAt: r.archived_at,
    suspendedAt: r.suspended_at,
    suspensionReason: r.suspension_reason,
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapSubscriptionRow(
  r: Database["public"]["Tables"]["workspace_subscriptions"]["Row"],
): WorkspaceSubscription {
  return {
    id: r.id,
    workspaceId: r.workspace_id,
    planId: r.plan_id,
    status: r.status as WorkspaceSubscription["status"],
    billingCycle: r.billing_cycle as WorkspaceSubscription["billingCycle"],
    paymentStatus: r.payment_status as WorkspaceSubscription["paymentStatus"],
    trialEndsAt: r.trial_ends_at,
    startedAt: r.started_at,
    renewsAt: r.renews_at,
    canceledAt: r.canceled_at,
    notes: r.notes,
    updatedAt: r.updated_at,
  };
}

function mapSupportAccessRow(
  r: Database["public"]["Tables"]["support_access_sessions"]["Row"],
): SupportAccessSession {
  return {
    id: r.id,
    workspaceId: r.workspace_id,
    superAdminUserId: r.super_admin_user_id,
    reason: r.reason,
    ticketId: r.ticket_id,
    status: r.status as SupportAccessSession["status"],
    expiresAt: r.expires_at,
    revokedAt: r.revoked_at,
    createdAt: r.created_at,
  };
}

export async function getPlatformAdminRole(
  sb: SbClient,
  userId: string,
): Promise<{ role: PlatformAdminRole | null; status: "active" | "suspended"; missingTable: boolean }> {
  const { data, error } = await sb
    .from("platform_admins")
    .select("role, status")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    if (isMissingMultiTenantSchema(error)) {
      return { role: null, status: "active", missingTable: true };
    }
    throw new Error(error.message);
  }
  if (!data || data.status !== "active") {
    return { role: null, status: data?.status === "suspended" ? "suspended" : "active", missingTable: false };
  }
  return {
    role: (data.role as PlatformAdminRole) || null,
    status: "active",
    missingTable: false,
  };
}

export async function requireSuperAdmin(
  sb: SbClient,
  userId: string,
  actionLabel = "platform administration",
): Promise<{ role: PlatformAdminRole; email: string }> {
  const { data: profile } = await sb
    .from("platform_user_profiles")
    .select("email, status")
    .eq("user_id", userId)
    .maybeSingle();

  if (profile && profile.status !== "active") {
    throw new Error("Your user account has been suspended.");
  }

  const adminCheck = await getPlatformAdminRole(sb, userId);
  if (adminCheck.role !== "super_admin") {
    await writePlatformAuditLog(sb, {
      actorUserId: userId,
      actorEmail: profile?.email || "",
      actorRole: adminCheck.role || "company_user",
      category: "security",
      action: `Denied access to ${actionLabel}`,
      status: "denied",
    });
    throw new Error("Super Admin privileges are required for this operation.");
  }

  return { role: adminCheck.role, email: profile?.email || "" };
}

export async function requirePlatformStaff(
  sb: SbClient,
  userId: string,
  actionLabel = "platform dashboard",
): Promise<{ role: PlatformAdminRole; email: string }> {
  const { data: profile } = await sb
    .from("platform_user_profiles")
    .select("email, status")
    .eq("user_id", userId)
    .maybeSingle();

  if (profile && profile.status !== "active") {
    throw new Error("Your user account has been suspended.");
  }

  const adminCheck = await getPlatformAdminRole(sb, userId);
  if (!adminCheck.role) {
    await writePlatformAuditLog(sb, {
      actorUserId: userId,
      actorEmail: profile?.email || "",
      actorRole: "company_user",
      category: "security",
      action: `Denied access to ${actionLabel}`,
      status: "denied",
    });
    throw new Error("Platform Administrator privileges are required.");
  }

  return { role: adminCheck.role, email: profile?.email || "" };
}

export async function loadPlatformSettingsServer(sb: SbClient): Promise<PlatformSettingsConfig> {
  const { data, error } = await sb
    .from("platform_settings")
    .select("settings")
    .eq("id", true)
    .maybeSingle();
  if (error) {
    if (isMissingMultiTenantSchema(error)) return DEFAULT_PLATFORM_SETTINGS;
    throw new Error(error.message);
  }
  return mergePlatformSettings(data?.settings);
}

export async function getActiveSupportSession(
  sb: SbClient,
  workspaceId: string,
  userId: string,
): Promise<SupportAccessSession | null> {
  const nowIso = new Date().toISOString();
  const { data, error } = await sb
    .from("support_access_sessions")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("super_admin_user_id", userId)
    .eq("status", "active")
    .is("revoked_at", null)
    .gt("expires_at", nowIso)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;
  return mapSupportAccessRow(data);
}

export async function resolveWorkspaceAuthorization(
  sb: SbClient,
  userId: string,
  workspaceId: string,
  options?: { allowSuperAdmin?: boolean },
): Promise<{
  workspace: TenantWorkspace;
  role: Role | null;
  memberId: string | null;
  isSupportAccess: boolean;
  supportSession: SupportAccessSession | null;
  ceiling: WorkspaceCeiling;
}> {
  let isSuperAdmin = false;
  let querySb = sb;
  if (options?.allowSuperAdmin) {
    const adminInfo = await getPlatformAdminRole(sb, userId);
    if (adminInfo.role === "super_admin") {
      isSuperAdmin = true;
      querySb = (await getOptionalAdminClient()) || sb;
    }
  }

  const [wsRes, memRes, memberRes, subRes, ps, supportSession] = await Promise.all([
    querySb.from("workspaces").select("*").eq("id", workspaceId).maybeSingle(),
    querySb
      .from("workspace_memberships")
      .select("role, status")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .eq("status", "active")
      .maybeSingle(),
    querySb
      .from("members")
      .select("id")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .maybeSingle(),
    querySb.from("workspace_subscriptions").select("*").eq("workspace_id", workspaceId).maybeSingle(),
    loadPlatformSettingsServer(querySb),
    getActiveSupportSession(querySb, workspaceId, userId),
  ]);

  if (wsRes.error) throw new Error(wsRes.error.message);
  if (!wsRes.data) throw new Error("Workspace not found or access denied.");

  const workspace = mapWorkspaceRow(wsRes.data);
  const membership = memRes.data;
  const isSupportAccess = !membership && !!supportSession;

  if (!membership && !isSupportAccess && !isSuperAdmin) {
    throw new Error("You are not authorized to access this company workspace.");
  }

  if (membership && !isSuperAdmin && workspace.status !== "active" && workspace.status !== "trial") {
    throw new Error(
      workspace.status === "suspended"
        ? `This workspace has been suspended${workspace.suspensionReason ? `: ${workspace.suspensionReason}` : "."}`
        : `This workspace is currently ${workspace.status}.`,
    );
  }

  let plan: SaasPlan | null = null;
  if (workspace.planId) {
    const { data: planRow } = await sb
      .from("saas_plans")
      .select("*")
      .eq("id", workspace.planId)
      .maybeSingle();
    if (planRow) plan = mapPlanRow(planRow);
  }

  const subscription = subRes.data ? mapSubscriptionRow(subRes.data) : null;
  const ceiling = resolveWorkspaceCeiling({
    platformSettings: ps,
    plan,
    workspace,
    subscription,
  });

  return {
    workspace,
    role: (membership?.role as Role) || null,
    memberId: memberRes.data?.id || null,
    isSupportAccess,
    supportSession,
    ceiling,
  };
}

export async function getWorkspaceQuotaSnapshot(
  sb: SbClient,
  workspaceId: string,
  ceiling: WorkspaceCeiling,
): Promise<WorkspaceQuotaSnapshot> {
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);

  const [memCount, projCount, wsRow, aiLogs] = await Promise.all([
    sb
      .from("workspace_memberships")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("status", "active"),
    sb.from("projects").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId),
    sb.from("workspaces").select("storage_used_bytes").eq("id", workspaceId).maybeSingle(),
    sb
      .from("ai_usage_logs")
      .select("total_tokens, estimated_cost_cents, status")
      .eq("workspace_id", workspaceId)
      .gte("created_at", monthStart.toISOString()),
  ]);

  const rows = aiLogs.data || [];
  const aiRequestsThisMonth = rows.filter((x) => x.status !== "blocked").length;
  const aiTokensThisMonth = rows.reduce((sum, x) => sum + Number(x.total_tokens || 0), 0);
  const aiSpendThisMonthCents = Math.round(
    rows.reduce((sum, x) => sum + Number(x.estimated_cost_cents || 0), 0),
  );

  return {
    memberCount: memCount.count || 0,
    maxMembers: ceiling.limits.maxMembers,
    projectCount: projCount.count || 0,
    maxProjects: ceiling.limits.maxProjects,
    storageUsedBytes: Number(wsRow.data?.storage_used_bytes || 0),
    maxStorageMb: ceiling.limits.maxStorageMb,
    aiRequestsThisMonth,
    monthlyAiRequests: ceiling.limits.monthlyAiRequests,
    aiTokensThisMonth,
    monthlyAiTokens: ceiling.limits.monthlyAiTokens,
    aiSpendThisMonthCents,
    aiSpendLimitCents: ceiling.limits.aiSpendLimitCents,
  };
}

export async function getMyPlatformContext(
  sb: SbClient,
  userId: string,
  requestedWorkspaceId?: string | null,
) {
  const adminInfo = await getPlatformAdminRole(sb, userId);

  if (adminInfo.missingTable) {
    // Graceful pre-migration fallback so existing single-tenant DB still works before running SQL migration
    const { data: legacyRole } = await sb
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .maybeSingle();

    const fallbackWs: WorkspaceMembershipSummary = {
      workspaceId: "ws-default",
      workspaceName: "Askivo Workspace",
      companyName: "Askivo Workspace",
      slug: "askivo",
      logoUrl: null,
      status: "active",
      planId: "enterprise",
      role: (legacyRole?.role as Role) || "member",
      membershipStatus: "active",
    };

    return {
      multiTenantSetupRequired: true,
      platformRole: null as PlatformAdminRole | null,
      accountStatus: "active" as "active" | "suspended",
      workspaces: [fallbackWs],
      activeWorkspace: fallbackWs,
      ceiling: resolveWorkspaceCeiling({ platformSettings: DEFAULT_PLATFORM_SETTINGS }),
      supportSession: null as SupportAccessSession | null,
      platformSettings: DEFAULT_PLATFORM_SETTINGS,
      quota: null as WorkspaceQuotaSnapshot | null,
    };
  }

  const [profileRes, memRes, ps] = await Promise.all([
    sb.from("platform_user_profiles").select("*").eq("user_id", userId).maybeSingle(),
    sb
      .from("workspace_memberships")
      .select("workspace_id, role, status")
      .eq("user_id", userId)
      .eq("status", "active"),
    loadPlatformSettingsServer(sb),
  ]);

  const accountStatus: "active" | "suspended" =
    profileRes.data?.status === "suspended" ? "suspended" : "active";

  const memberships = memRes.data || [];
  const wsIds = memberships.map((m) => m.workspace_id);
  let wsRows: Database["public"]["Tables"]["workspaces"]["Row"][] = [];

  if (wsIds.length > 0) {
    const { data } = await sb.from("workspaces").select("*").in("id", wsIds).order("created_at");
    wsRows = data || [];
  }

  const wsMap = new Map(wsRows.map((w) => [w.id, w]));
  const workspaces: WorkspaceMembershipSummary[] = memberships
    .map((m) => {
      const w = wsMap.get(m.workspace_id);
      if (!w || w.status === "deleted") return null;
      return {
        workspaceId: w.id,
        workspaceName: w.name,
        companyName: w.company_name,
        slug: w.slug,
        logoUrl: w.logo_url,
        status: (w.status as WorkspaceMembershipSummary["status"]) || "active",
        planId: w.plan_id,
        role: m.role as Role,
        membershipStatus: m.status as WorkspaceMembershipSummary["membershipStatus"],
      };
    })
    .filter((x): x is WorkspaceMembershipSummary => Boolean(x));

  // Check if Super Admin requested an active support access workspace
  let activeWorkspace: WorkspaceMembershipSummary | null = null;
  let supportSession: SupportAccessSession | null = null;

  if (requestedWorkspaceId) {
    activeWorkspace =
      workspaces.find(
        (w) => w.workspaceId === requestedWorkspaceId || w.slug === requestedWorkspaceId,
      ) || null;

    if (!activeWorkspace && adminInfo.role) {
      const sess = await getActiveSupportSession(sb, requestedWorkspaceId, userId);
      if (sess) {
        const { data: supportWs } = await sb
          .from("workspaces")
          .select("*")
          .eq("id", requestedWorkspaceId)
          .maybeSingle();
        if (supportWs) {
          supportSession = sess;
          activeWorkspace = {
            workspaceId: supportWs.id,
            workspaceName: supportWs.name,
            companyName: supportWs.company_name,
            slug: supportWs.slug,
            logoUrl: supportWs.logo_url,
            status: supportWs.status as WorkspaceMembershipSummary["status"],
            planId: supportWs.plan_id,
            role: "admin",
            membershipStatus: "active",
          };
        }
      }
    }
  }

  if (!activeWorkspace) {
    activeWorkspace = workspaces.find((w) => w.status === "active" || w.status === "trial") || workspaces[0] || null;
  }

  let ceiling = resolveWorkspaceCeiling({ platformSettings: ps });
  let quota: WorkspaceQuotaSnapshot | null = null;

  if (activeWorkspace) {
    try {
      await ensureWorkspaceMembersSynced(sb, activeWorkspace.workspaceId);
      const authz = await resolveWorkspaceAuthorization(sb, userId, activeWorkspace.workspaceId);
      ceiling = authz.ceiling;
      if (authz.supportSession) supportSession = authz.supportSession;
      quota = await getWorkspaceQuotaSnapshot(sb, activeWorkspace.workspaceId, ceiling);
    } catch {
      // Suspended or archived workspace: keep membership info so UI can display clear status screen
      const { data: wsData } = await sb
        .from("workspaces")
        .select("*")
        .eq("id", activeWorkspace.workspaceId)
        .maybeSingle();
      if (wsData) {
        ceiling = resolveWorkspaceCeiling({
          platformSettings: ps,
          workspace: mapWorkspaceRow(wsData),
        });
      }
    }
  }

  // Update last_active_at silently
  void sb
    .from("platform_user_profiles")
    .update({ last_active_at: new Date().toISOString() })
    .eq("user_id", userId);

  return {
    multiTenantSetupRequired: false,
    platformRole: adminInfo.role,
    accountStatus,
    workspaces,
    activeWorkspace,
    ceiling,
    supportSession,
    platformSettings: ps,
    quota,
  };
}

async function syncWorkspaceMemberDirectoryRow(
  db: SbClient,
  input: {
    workspaceId: string;
    userId: string;
    email: string;
    name: string;
    role: Role;
    jobTitle?: string | undefined;
  },
) {
  const cleanEmail = input.email.trim().toLowerCase();
  const displayName = input.name.trim() || cleanEmail.split("@")[0] || "User";
  const jobRole =
    input.jobTitle?.trim() ||
    (input.role === "admin"
      ? "Company Admin"
      : input.role === "manager"
        ? "Project Manager"
        : "Team Member");
  const initials =
    displayName
      .replace(/[^a-zA-Z0-9]/g, "")
      .slice(0, 2)
      .toUpperCase() || "US";

  const { data: byUser } = await db
    .from("members")
    .select("id")
    .eq("workspace_id", input.workspaceId)
    .eq("user_id", input.userId)
    .maybeSingle();

  const existing =
    byUser ||
    (cleanEmail
      ? (
          await db
            .from("members")
            .select("id")
            .eq("workspace_id", input.workspaceId)
            .ilike("email", cleanEmail)
            .maybeSingle()
        ).data
      : null);

  if (existing?.id) {
    await db
      .from("members")
      .update({
        user_id: input.userId,
        email: cleanEmail,
        name: displayName,
        role: jobRole,
      })
      .eq("id", existing.id);
    return;
  }

  const { error } = await db.from("members").insert({
    id: `u-${crypto.randomUUID().slice(0, 8)}`,
    workspace_id: input.workspaceId,
    user_id: input.userId,
    email: cleanEmail,
    name: displayName,
    role: jobRole,
    initials,
    color: "teal",
    availability: "available",
  });
  if (error) {
    console.warn("[syncWorkspaceMemberDirectoryRow] insert failed:", error.message);
  }
}

async function ensureWorkspaceMembersSynced(sb: SbClient, workspaceId: string) {
  const db = (await getOptionalAdminClient()) || sb;
  const [{ data: memberships }, { data: dirMembers }] = await Promise.all([
    db
      .from("workspace_memberships")
      .select("user_id, role")
      .eq("workspace_id", workspaceId)
      .eq("status", "active"),
    db.from("members").select("user_id").eq("workspace_id", workspaceId),
  ]);
  const presentIds = new Set((dirMembers ?? []).map((m) => m.user_id).filter(Boolean));
  const missing = (memberships ?? []).filter((m) => m.user_id && !presentIds.has(m.user_id));
  if (missing.length === 0) return;

  const missingUserIds = missing.map((m) => m.user_id);
  const { data: profiles } = await db
    .from("platform_user_profiles")
    .select("user_id, email, full_name")
    .in("user_id", missingUserIds);
  const profMap = new Map((profiles ?? []).map((p) => [p.user_id, p]));

  for (const m of missing) {
    const prof = profMap.get(m.user_id);
    await syncWorkspaceMemberDirectoryRow(db, {
      workspaceId,
      userId: m.user_id,
      email: prof?.email || "",
      name: prof?.full_name || prof?.email?.split("@")[0] || "Team Member",
      role: (m.role as Role) || "member",
    });
  }
}

export async function provisionWorkspaceServer(
  sb: SbClient,
  actorUserId: string,
  origin: string,
  input: {
    companyName: string;
    workspaceName: string;
    slug: string;
    logoUrl?: string | null;
    companyEmail?: string;
    industry?: string;
    description?: string;
    country?: string;
    timezone?: string;
    planId?: string;
    status?: "active" | "trial";
    adminName: string;
    adminEmail: string;
    sendInviteEmail?: boolean;
    enabledModules?: Partial<Record<string, boolean>>;
    limitOverrides?: Record<string, number>;
    aiPolicy?: Partial<WorkspaceCeiling["aiPolicy"]>;
    themeTemplateId?: string;
  },
) {
  checkRateLimit(`provision:${actorUserId}`, 15, 60_000);
  const { email: actorEmail } = await requireSuperAdmin(sb, actorUserId, "create company workspace");

  const cleanSlug = input.slug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!cleanSlug || cleanSlug.length < 2) {
    throw new Error("Workspace slug must contain at least 2 alphanumeric characters.");
  }

  const db = (await getOptionalAdminClient()) || sb;

  const { data: dup } = await db.from("workspaces").select("id").eq("slug", cleanSlug).maybeSingle();
  if (dup) {
    throw new Error(`Workspace slug "${cleanSlug}" is already taken.`);
  }

  const ps = await loadPlatformSettingsServer(sb);
  const planId = input.planId || ps.defaults.defaultPlanId || "free";
  const status = input.status || "active";
  const now = new Date();
  const trialEndsAt =
    status === "trial"
      ? new Date(now.getTime() + (ps.defaults.trialDays || 14) * 86_400_000).toISOString()
      : null;

  const { data: wsRow, error: wsErr } = await db
    .from("workspaces")
    .insert({
      name: input.workspaceName.trim(),
      company_name: input.companyName.trim(),
      slug: cleanSlug,
      logo_url: input.logoUrl?.trim() || null,
      company_email: (input.companyEmail || input.adminEmail).trim().toLowerCase(),
      industry: (input.industry || "").trim(),
      description: (input.description || "").trim(),
      country: (input.country || "").trim(),
      timezone: input.timezone || ps.brandingDefaults.defaultTimezone || "UTC",
      status,
      plan_id: planId,
      feature_overrides: (input.enabledModules || {}) as Json,
      limit_overrides: (input.limitOverrides || {}) as Json,
      ai_policy: (input.aiPolicy || {}) as Json,
      created_by: actorUserId,
    })
    .select("*")
    .single();

  if (wsErr || !wsRow) {
    throw new Error(wsErr?.message || "Failed to create workspace.");
  }

  // Create initial subscription + history
  await db.from("workspace_subscriptions").insert({
    workspace_id: wsRow.id,
    plan_id: planId,
    status: status === "trial" ? "trialing" : "active",
    billing_cycle: status === "trial" ? "trial" : "manual",
    payment_status: "manual",
    trial_ends_at: trialEndsAt,
  });

  await db.from("workspace_subscription_history").insert({
    workspace_id: wsRow.id,
    previous_plan_id: null,
    new_plan_id: planId,
    previous_status: null,
    new_status: status === "trial" ? "trialing" : "active",
    reason: "Initial workspace provisioning by Super Admin",
    actor_user_id: actorUserId,
  });

  // Provision default Workspace Settings inheriting platform defaults + selected theme template
  const tmpl = WORKSPACE_THEME_TEMPLATES.find(
    (t) => t.id === (input.themeTemplateId || ps.defaults.defaultThemeTemplateId),
  );
  const initialSettings: WorkspaceSettings = {
    ...DEFAULT_WORKSPACE_SETTINGS,
    branding: {
      ...DEFAULT_WORKSPACE_SETTINGS.branding,
      ...(tmpl ? tmpl.branding : {}),
      name: input.companyName.trim(),
      description: (input.description || `${input.companyName.trim()} workspace`).trim(),
      logoUrl: input.logoUrl?.trim() || "",
      primaryColor: tmpl?.branding.primaryColor || ps.brandingDefaults.primaryColor || "#008080",
    },
    rules: {
      ...DEFAULT_WORKSPACE_SETTINGS.rules,
      defaultTimezone: input.timezone || ps.brandingDefaults.defaultTimezone || "UTC",
      language: ps.brandingDefaults.defaultLanguage || "en",
    },
  };

  await db.from("workspace_settings_store").upsert({
    workspace_id: wsRow.id,
    settings: initialSettings as unknown as Json,
    updated_by: actorUserId,
  });

  // Check if invited admin already has a platform user profile
  const cleanAdminEmail = input.adminEmail.trim().toLowerCase();
  const { data: existingProfile } = await db
    .from("platform_user_profiles")
    .select("user_id, full_name")
    .ilike("email", cleanAdminEmail)
    .maybeSingle();

  let inviteUrl = "";
  let invitation: WorkspaceInvitation | null = null;
  let emailSent = false;

  if (existingProfile?.user_id) {
    // Directly attach existing user as Company Admin of the new workspace
    const initials = (input.adminName || existingProfile.full_name || "AD")
      .replace(/[^a-zA-Z0-9]/g, "")
      .slice(0, 2)
      .toUpperCase() || "AD";
    await db.from("workspace_memberships").upsert(
      {
        workspace_id: wsRow.id,
        user_id: existingProfile.user_id,
        role: "admin",
        status: "active",
      },
      { onConflict: "workspace_id,user_id" },
    );
    await db.from("user_roles").upsert(
      { workspace_id: wsRow.id, user_id: existingProfile.user_id, role: "admin" },
      { onConflict: "workspace_id,user_id" },
    );
    await syncWorkspaceMemberDirectoryRow(db, {
      workspaceId: wsRow.id,
      userId: existingProfile.user_id,
      email: cleanAdminEmail,
      name: input.adminName.trim() || existingProfile.full_name || "Company Admin",
      role: "admin",
      jobTitle: "Company Admin",
    });
  }

  // Always create a secure signed invitation record if user doesn't exist yet OR if email invite is requested
  if (!existingProfile?.user_id || input.sendInviteEmail !== false) {
    const rawToken = generateSecureToken(24);
    const tokenHash = sha256Hex(rawToken);
    const expiryHours = ps.policies.invitationExpiryHours || 168;
    const expiresAt = new Date(Date.now() + expiryHours * 3600_000).toISOString();

    const { data: invRow, error: invErr } = await db
      .from("workspace_invitations")
      .insert({
        workspace_id: wsRow.id,
        email: cleanAdminEmail,
        name: input.adminName.trim(),
        role: "admin",
        token_hash: tokenHash,
        status: existingProfile?.user_id ? "accepted" : "pending",
        invited_by: actorUserId,
        accepted_by: existingProfile?.user_id || null,
        accepted_at: existingProfile?.user_id ? new Date().toISOString() : null,
        expires_at: expiresAt,
      })
      .select("*")
      .single();

    if (invErr) throw new Error(invErr.message);

    inviteUrl = `${origin.replace(/\/$/, "")}/invite?token=${rawToken}`;
    if (invRow) {
      invitation = {
        id: invRow.id,
        workspaceId: invRow.workspace_id,
        email: invRow.email,
        name: invRow.name,
        role: invRow.role as Role,
        status: invRow.status as WorkspaceInvitation["status"],
        invitedBy: invRow.invited_by,
        acceptedBy: invRow.accepted_by,
        acceptedAt: invRow.accepted_at,
        expiresAt: invRow.expires_at,
        createdAt: invRow.created_at,
      };
    }

    if (input.sendInviteEmail !== false) {
      const targetUrl = existingProfile?.user_id
        ? `${origin.replace(/\/$/, "")}/workspace/${wsRow.slug}`
        : inviteUrl;
      const emailRes = await sendMemberInviteEmail({
        name: input.adminName.trim(),
        email: cleanAdminEmail,
        role: "Company Administrator",
        appRole: "Admin",
        inviterName: actorEmail || "Askivo Platform",
        inviteUrl: targetUrl,
        companyName: input.companyName.trim(),
        workspaceName: input.workspaceName.trim(),
      });
      emailSent = emailRes.ok;
    }
  }

  await writePlatformAuditLog(sb, {
    actorUserId,
    actorEmail,
    actorRole: "super_admin",
    workspaceId: wsRow.id,
    category: "workspace",
    action: `Provisioned workspace "${input.companyName.trim()}" (${cleanSlug})`,
    details: { planId, status, adminEmail: cleanAdminEmail, emailSent },
  });

  return {
    workspace: mapWorkspaceRow(wsRow),
    invitation,
    inviteUrl: existingProfile?.user_id ? `${origin.replace(/\/$/, "")}/workspace/${wsRow.slug}` : inviteUrl,
    emailSent,
    existingAdminAttached: Boolean(existingProfile?.user_id),
  };
}

export async function createWorkspaceInvitationServer(
  sb: SbClient,
  actorUserId: string,
  origin: string,
  input: {
    workspaceId: string;
    email: string;
    name: string;
    role: Role;
    jobTitle?: string;
    sendEmail?: boolean;
  },
) {
  checkRateLimit(`invite:${actorUserId}:${input.workspaceId}`, 25, 60_000);
  const cleanEmail = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error("Please enter a valid email address.");
  }

  const adminCheck = await getPlatformAdminRole(sb, actorUserId);
  const isSuper = adminCheck.role === "super_admin";
  const authz = await resolveWorkspaceAuthorization(sb, actorUserId, input.workspaceId, {
    allowSuperAdmin: isSuper,
  });
  if (!isSuper && authz.role !== "admin") {
    throw new Error("Only Company Admins or Super Admins can send workspace invitations.");
  }

  // Enforce member limit before inviting
  const quota = await getWorkspaceQuotaSnapshot(sb, input.workspaceId, authz.ceiling);
  if (quota.memberCount >= quota.maxMembers) {
    throw new Error(
      `Member limit reached (${quota.memberCount}/${quota.maxMembers}). Upgrade the workspace plan or increase the limit first.`,
    );
  }

  const db = (await getOptionalAdminClient()) || sb;
  const { data: actorProfile } = await db
    .from("platform_user_profiles")
    .select("email, full_name")
    .eq("user_id", actorUserId)
    .maybeSingle();

  const { data: existingProfile } = await db
    .from("platform_user_profiles")
    .select("user_id, full_name")
    .ilike("email", cleanEmail)
    .maybeSingle();

  const ps = await loadPlatformSettingsServer(sb);
  const rawToken = generateSecureToken(24);
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(
    Date.now() + (ps.policies.invitationExpiryHours || 168) * 3600_000,
  ).toISOString();

  // Revoke previous pending invites for same email+workspace
  await db
    .from("workspace_invitations")
    .update({ status: "revoked" })
    .eq("workspace_id", input.workspaceId)
    .ilike("email", cleanEmail)
    .eq("status", "pending");

  const { data: invRow, error: invErr } = await db
    .from("workspace_invitations")
    .insert({
      workspace_id: input.workspaceId,
      email: cleanEmail,
      name: input.name.trim(),
      role: input.role,
      token_hash: tokenHash,
      status: existingProfile?.user_id ? "accepted" : "pending",
      invited_by: actorUserId,
      accepted_by: existingProfile?.user_id || null,
      accepted_at: existingProfile?.user_id ? new Date().toISOString() : null,
      expires_at: expiresAt,
    })
    .select("*")
    .single();

  if (invErr || !invRow) throw new Error(invErr?.message || "Failed to create invitation.");

  if (existingProfile?.user_id) {
    const initials = (input.name || existingProfile.full_name || "US")
      .replace(/[^a-zA-Z0-9]/g, "")
      .slice(0, 2)
      .toUpperCase() || "US";
    await db.from("workspace_memberships").upsert(
      {
        workspace_id: input.workspaceId,
        user_id: existingProfile.user_id,
        role: input.role,
        status: "active",
      },
      { onConflict: "workspace_id,user_id" },
    );
    await db.from("user_roles").upsert(
      { workspace_id: input.workspaceId, user_id: existingProfile.user_id, role: input.role },
      { onConflict: "workspace_id,user_id" },
    );
    await syncWorkspaceMemberDirectoryRow(db, {
      workspaceId: input.workspaceId,
      userId: existingProfile.user_id,
      email: cleanEmail,
      name: input.name.trim() || existingProfile.full_name || cleanEmail.split("@")[0] || "User",
      role: input.role,
      jobTitle: input.jobTitle,
    });
  }

  const inviteUrl = existingProfile?.user_id
    ? `${origin.replace(/\/$/, "")}/workspace/${authz.workspace.slug}`
    : `${origin.replace(/\/$/, "")}/invite?token=${rawToken}`;

  let emailSent = false;
  if (input.sendEmail !== false) {
    const emailRes = await sendMemberInviteEmail({
      name: input.name.trim() || cleanEmail.split("@")[0]!,
      email: cleanEmail,
      role: input.jobTitle || (input.role === "admin" ? "Company Admin" : input.role === "manager" ? "Project Manager" : "Team Member"),
      appRole: input.role,
      inviterName: actorProfile?.full_name || actorProfile?.email || "Workspace Admin",
      inviteUrl,
      companyName: authz.workspace.companyName,
      workspaceName: authz.workspace.name,
    });
    emailSent = emailRes.ok;
  }

  await writePlatformAuditLog(sb, {
    actorUserId,
    actorEmail: actorProfile?.email || "",
    actorRole: isSuper ? "super_admin" : authz.role || "admin",
    workspaceId: input.workspaceId,
    category: "user",
    action: `${existingProfile?.user_id ? "Added" : "Invited"} ${cleanEmail} as ${input.role}`,
    details: { email: cleanEmail, role: input.role, emailSent },
  });

  return {
    invitation: {
      id: invRow.id,
      workspaceId: invRow.workspace_id,
      email: invRow.email,
      name: invRow.name,
      role: invRow.role as Role,
      status: invRow.status as WorkspaceInvitation["status"],
      invitedBy: invRow.invited_by,
      acceptedBy: invRow.accepted_by,
      acceptedAt: invRow.accepted_at,
      expiresAt: invRow.expires_at,
      createdAt: invRow.created_at,
    },
    inviteUrl,
    emailSent,
    existingUserAttached: Boolean(existingProfile?.user_id),
  };
}

export async function getPlatformOverviewServer(sb: SbClient, userId: string, rangeDays = 30) {
  await requirePlatformStaff(sb, userId, "platform overview");
  const db = (await getOptionalAdminClient()) || sb;

  const sinceIso = new Date(Date.now() - rangeDays * 86_400_000).toISOString();

  const [wsRes, usersRes, subsRes, plansRes, aiRes, invRes, ticketsRes, alertsRes, auditRes] =
    await Promise.all([
      db.from("workspaces").select("*").neq("status", "deleted").order("created_at", { ascending: false }),
      db.from("platform_user_profiles").select("*").order("created_at", { ascending: false }),
      db.from("workspace_subscriptions").select("*"),
      db.from("saas_plans").select("*").order("sort_order"),
      db.from("ai_usage_logs").select("*").gte("created_at", sinceIso),
      db.from("workspace_invitations").select("*").eq("status", "pending").order("created_at", { ascending: false }).limit(20),
      db.from("platform_support_tickets").select("*").in("status", ["open", "in_progress", "waiting_on_customer"]).order("updated_at", { ascending: false }).limit(20),
      db.from("platform_audit_logs").select("*").in("status", ["denied", "failed"]).gte("created_at", sinceIso).order("created_at", { ascending: false }).limit(20),
      db.from("platform_audit_logs").select("*").order("created_at", { ascending: false }).limit(25),
    ]);

  const workspaces = (wsRes.data || []).map(mapWorkspaceRow);
  const users = usersRes.data || [];
  const subs = (subsRes.data || []).map(mapSubscriptionRow);
  const plans = (plansRes.data || []).map(mapPlanRow);
  const aiLogs = aiRes.data || [];

  const planMap = new Map(plans.map((p) => [p.id, p]));
  const subMap = new Map(subs.map((s) => [s.workspaceId, s]));

  // Usage & member/project counts per workspace
  const [memRowsRes, projRowsRes] = await Promise.all([
    db.from("workspace_memberships").select("workspace_id, user_id, role, status").eq("status", "active"),
    db.from("projects").select("id, workspace_id"),
  ]);

  const memByWs = new Map<string, number>();
  const projByWs = new Map<string, number>();
  for (const m of memRowsRes.data || []) {
    memByWs.set(m.workspace_id, (memByWs.get(m.workspace_id) || 0) + 1);
  }
  for (const p of projRowsRes.data || []) {
    if (p.workspace_id) projByWs.set(p.workspace_id, (projByWs.get(p.workspace_id) || 0) + 1);
  }

  const aiByWs = new Map<string, { req: number; tok: number; err: number; cost: number }>();
  for (const log of aiLogs) {
    const cur = aiByWs.get(log.workspace_id) || { req: 0, tok: 0, err: 0, cost: 0 };
    if (log.status !== "blocked") cur.req += 1;
    if (log.status === "error") cur.err += 1;
    cur.tok += Number(log.total_tokens || 0);
    cur.cost += Number(log.estimated_cost_cents || 0);
    aiByWs.set(log.workspace_id, cur);
  }

  const companiesApproachingLimits = workspaces
    .filter((w) => w.status === "active" || w.status === "trial")
    .map((w) => {
      const plan = w.planId ? planMap.get(w.planId) || null : null;
      const sub = subMap.get(w.id) || null;
      const ceil = resolveWorkspaceCeiling({ plan, workspace: w, subscription: sub });
      const members = memByWs.get(w.id) || 0;
      const projects = projByWs.get(w.id) || 0;
      const ai = aiByWs.get(w.id)?.req || 0;
      const memberPct = ceil.limits.maxMembers > 0 ? Math.round((members / ceil.limits.maxMembers) * 100) : 0;
      const projectPct = ceil.limits.maxProjects > 0 ? Math.round((projects / ceil.limits.maxProjects) * 100) : 0;
      const aiPct = ceil.limits.monthlyAiRequests > 0 ? Math.round((ai / ceil.limits.monthlyAiRequests) * 100) : 0;
      const maxPct = Math.max(memberPct, projectPct, aiPct);
      return {
        workspaceId: w.id,
        companyName: w.companyName,
        slug: w.slug,
        planName: plan?.name || w.planId || "Free",
        memberPct,
        projectPct,
        aiPct,
        maxPct,
      };
    })
    .filter((x) => x.maxPct >= 75)
    .sort((a, b) => b.maxPct - a.maxPct);

  const aiByProviderMap = new Map<string, { provider: string; requests: number; tokens: number; errors: number; costCents: number }>();
  for (const log of aiLogs) {
    const cur = aiByProviderMap.get(log.provider) || {
      provider: log.provider,
      requests: 0,
      tokens: 0,
      errors: 0,
      costCents: 0,
    };
    cur.requests += 1;
    cur.tokens += Number(log.total_tokens || 0);
    if (log.status === "error") cur.errors += 1;
    cur.costCents += Number(log.estimated_cost_cents || 0);
    aiByProviderMap.set(log.provider, cur);
  }

  const stats: PlatformOverviewStats = {
    totalWorkspaces: workspaces.length,
    activeWorkspaces: workspaces.filter((w) => w.status === "active").length,
    trialWorkspaces: workspaces.filter((w) => w.status === "trial").length,
    suspendedWorkspaces: workspaces.filter((w) => w.status === "suspended").length,
    archivedWorkspaces: workspaces.filter((w) => w.status === "archived").length,
    totalUsers: users.length,
    activeUsers: users.filter((u) => u.status === "active").length,
    suspendedUsers: users.filter((u) => u.status === "suspended").length,
    activeSubscriptions: subs.filter((s) => s.status === "active" || s.status === "trialing").length,
    expiredSubscriptions: subs.filter((s) => s.status === "expired" || s.status === "past_due").length,
    aiRequests30d: aiLogs.length,
    aiTokens30d: aiLogs.reduce((s, l) => s + Number(l.total_tokens || 0), 0),
    aiErrors30d: aiLogs.filter((l) => l.status === "error").length,
    aiCostCents30d: Math.round(aiLogs.reduce((s, l) => s + Number(l.estimated_cost_cents || 0), 0)),
    pendingInvitationsCount: (invRes.data || []).length,
    openSupportTicketsCount: (ticketsRes.data || []).length,
    securityAlertsCount: (alertsRes.data || []).length,
  };

  const wsNameMap = new Map(workspaces.map((w) => [w.id, w.companyName]));

  return {
    stats,
    recentWorkspaces: workspaces.slice(0, 6).map((w) => ({
      workspace: w,
      planName: (w.planId && planMap.get(w.planId)?.name) || w.planId || "Free",
      memberCount: memByWs.get(w.id) || 0,
      projectCount: projByWs.get(w.id) || 0,
      aiRequests: aiByWs.get(w.id)?.req || 0,
    })),
    suspendedWorkspaces: workspaces.filter((w) => w.status === "suspended"),
    companiesApproachingLimits,
    aiByProvider: Array.from(aiByProviderMap.values()),
    pendingInvitations: (invRes.data || []).map((i) => ({
      id: i.id,
      workspaceId: i.workspace_id,
      companyName: wsNameMap.get(i.workspace_id) || i.workspace_id,
      email: i.email,
      name: i.name,
      role: i.role as Role,
      expiresAt: i.expires_at,
      createdAt: i.created_at,
    })),
    supportTickets: (ticketsRes.data || []).map((t) => ({
      id: t.id,
      workspaceId: t.workspace_id,
      companyName: wsNameMap.get(t.workspace_id) || t.workspace_id,
      subject: t.subject,
      priority: t.priority,
      status: t.status,
      createdAt: t.created_at,
      updatedAt: t.updated_at,
    })),
    securityAlerts: (alertsRes.data || []).map((a) => ({
      id: a.id,
      actorEmail: a.actor_email,
      action: a.action,
      status: a.status,
      workspaceName: a.workspace_id ? wsNameMap.get(a.workspace_id) || a.workspace_id : "Platform",
      createdAt: a.created_at,
    })),
    recentAuditLogs: (auditRes.data || []).map((a) => ({
      id: a.id,
      actorUserId: a.actor_user_id,
      actorEmail: a.actor_email,
      actorRole: a.actor_role,
      workspaceId: a.workspace_id,
      workspaceName: a.workspace_id ? wsNameMap.get(a.workspace_id) || a.workspace_id : "Platform",
      category: a.category,
      action: a.action,
      status: a.status as PlatformAuditLog["status"],
      details: (a.details || {}) as Record<string, unknown>,
      createdAt: a.created_at,
    })),
    subscriptionDistribution: plans.map((p) => ({
      planId: p.id,
      planName: p.name,
      count: subs.filter((s) => s.planId === p.id).length,
    })),
  };
}

export async function listWorkspacesAdminServer(sb: SbClient, userId: string): Promise<WorkspaceAdminCardItem[]> {
  await requirePlatformStaff(sb, userId, "list workspaces");
  const db = (await getOptionalAdminClient()) || sb;
  const sinceIso = new Date(Date.now() - 30 * 86_400_000).toISOString();

  const [wsRes, plansRes, subsRes, memRes, profRes, projRes, aiRes, tktRes] = await Promise.all([
    db.from("workspaces").select("*").neq("status", "deleted").order("created_at", { ascending: false }),
    db.from("saas_plans").select("*"),
    db.from("workspace_subscriptions").select("*"),
    db.from("workspace_memberships").select("workspace_id, user_id, role, status").eq("status", "active"),
    db.from("platform_user_profiles").select("user_id, email, full_name"),
    db.from("projects").select("id, workspace_id"),
    db.from("ai_usage_logs").select("workspace_id, total_tokens, status").gte("created_at", sinceIso),
    db.from("platform_support_tickets").select("workspace_id, status").in("status", ["open", "in_progress"]),
  ]);

  const planMap = new Map((plansRes.data || []).map((p) => [p.id, mapPlanRow(p)]));
  const subMap = new Map((subsRes.data || []).map((s) => [s.workspace_id, mapSubscriptionRow(s)]));
  const profMap = new Map((profRes.data || []).map((p) => [p.user_id, p]));

  return (wsRes.data || []).map((w) => {
    const ws = mapWorkspaceRow(w);
    const ms = (memRes.data || []).filter((m) => m.workspace_id === ws.id);
    const admins = ms.filter((m) => m.role === "admin");
    const adminNames = admins.map((a) => profMap.get(a.user_id)?.full_name || profMap.get(a.user_id)?.email || "Admin");
    const adminEmails = admins.map((a) => profMap.get(a.user_id)?.email || "").filter(Boolean);
    const logs = (aiRes.data || []).filter((l) => l.workspace_id === ws.id);

    return {
      workspace: ws,
      plan: ws.planId ? planMap.get(ws.planId) || null : null,
      subscription: subMap.get(ws.id) || null,
      adminNames,
      adminEmails,
      memberCount: ms.length,
      projectCount: (projRes.data || []).filter((p) => p.workspace_id === ws.id).length,
      aiRequests30d: logs.filter((l) => l.status !== "blocked").length,
      aiTokens30d: logs.reduce((s, l) => s + Number(l.total_tokens || 0), 0),
      aiErrors30d: logs.filter((l) => l.status === "error").length,
      openTicketsCount: (tktRes.data || []).filter((t) => t.workspace_id === ws.id).length,
    };
  });
}

export async function getWorkspaceAdminDetailServer(sb: SbClient, userId: string, workspaceId: string) {
  await requirePlatformStaff(sb, userId, "view workspace detail");
  const db = (await getOptionalAdminClient()) || sb;

  const [wsRes, plansRes, subRes, subHistRes, memRes, profRes, invRes, settingsRes, projRes, aiRes, auditRes, sessRes] =
    await Promise.all([
      db.from("workspaces").select("*").eq("id", workspaceId).maybeSingle(),
      db.from("saas_plans").select("*").order("sort_order"),
      db.from("workspace_subscriptions").select("*").eq("workspace_id", workspaceId).maybeSingle(),
      db.from("workspace_subscription_history").select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(20),
      db.from("workspace_memberships").select("*").eq("workspace_id", workspaceId).neq("status", "removed"),
      db.from("platform_user_profiles").select("*"),
      db.from("workspace_invitations").select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(30),
      db.from("workspace_settings_store").select("*").eq("workspace_id", workspaceId).maybeSingle(),
      db.from("projects").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId),
      db.from("ai_usage_logs").select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(100),
      db.from("platform_audit_logs").select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(50),
      db.from("support_access_sessions").select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(15),
    ]);

  if (!wsRes.data) throw new Error("Workspace not found.");
  const workspace = mapWorkspaceRow(wsRes.data);
  const plans = (plansRes.data || []).map(mapPlanRow);
  const plan = plans.find((p) => p.id === workspace.planId) || null;
  const subscription = subRes.data ? mapSubscriptionRow(subRes.data) : null;
  const ps = await loadPlatformSettingsServer(sb);
  const ceiling = resolveWorkspaceCeiling({ platformSettings: ps, plan, workspace, subscription });
  const quota = await getWorkspaceQuotaSnapshot(db, workspaceId, ceiling);
  const profMap = new Map((profRes.data || []).map((p) => [p.user_id, p]));

  const members = (memRes.data || []).map((m) => {
    const prof = profMap.get(m.user_id);
    return {
      membershipId: m.id,
      userId: m.user_id,
      email: prof?.email || "",
      fullName: prof?.full_name || prof?.email || "User",
      accountStatus: prof?.status || "active",
      role: m.role as Role,
      status: m.status as "active" | "suspended",
      lastActiveAt: m.last_active_at || prof?.last_active_at || null,
      createdAt: m.created_at,
    };
  });

  const invitations: WorkspaceInvitation[] = (invRes.data || []).map((i) => ({
    id: i.id,
    workspaceId: i.workspace_id,
    email: i.email,
    name: i.name,
    role: i.role as Role,
    status: i.status as WorkspaceInvitation["status"],
    invitedBy: i.invited_by,
    acceptedBy: i.accepted_by,
    acceptedAt: i.accepted_at,
    expiresAt: i.expires_at,
    createdAt: i.created_at,
  }));

  const subscriptionHistory: WorkspaceSubscriptionHistoryEntry[] = (subHistRes.data || []).map((h) => ({
    id: h.id,
    workspaceId: h.workspace_id,
    previousPlanId: h.previous_plan_id,
    newPlanId: h.new_plan_id,
    previousStatus: h.previous_status,
    newStatus: h.new_status,
    reason: h.reason,
    actorUserId: h.actor_user_id,
    createdAt: h.created_at,
  }));

  return {
    workspace,
    plans,
    plan,
    subscription,
    subscriptionHistory,
    ceiling,
    quota,
    projectCount: projRes.count || 0,
    members,
    invitations,
    workspaceSettings: (settingsRes.data?.settings || null) as Record<string, any> | null,
    aiUsageLogs: (aiRes.data || []) as unknown as Array<Record<string, any>>,
    auditLogs: (auditRes.data || []).map((a) => ({
      id: a.id,
      actorUserId: a.actor_user_id,
      actorEmail: a.actor_email,
      actorRole: a.actor_role,
      workspaceId: a.workspace_id,
      category: a.category,
      action: a.action,
      status: a.status as PlatformAuditLog["status"],
      details: (a.details || {}) as Record<string, unknown>,
      createdAt: a.created_at,
    })),
    supportSessions: (sessRes.data || []).map(mapSupportAccessRow),
    activeSupportSession: await getActiveSupportSession(sb, workspaceId, userId),
  };
}

export async function listPlatformUsersServer(sb: SbClient, userId: string): Promise<PlatformUserSummary[]> {
  await requirePlatformStaff(sb, userId, "list platform users");
  const db = (await getOptionalAdminClient()) || sb;

  const [profRes, adminRes, memRes, wsRes, invRes] = await Promise.all([
    db.from("platform_user_profiles").select("*").order("created_at", { ascending: false }),
    db.from("platform_admins").select("user_id, role, status"),
    db.from("workspace_memberships").select("workspace_id, user_id, role, status").neq("status", "removed"),
    db.from("workspaces").select("id, name, company_name, slug, logo_url, status, plan_id"),
    db.from("workspace_invitations").select("email, status").eq("status", "pending"),
  ]);

  const adminMap = new Map(
    (adminRes.data || []).filter((a) => a.status === "active").map((a) => [a.user_id, a.role as PlatformAdminRole]),
  );
  const wsMap = new Map((wsRes.data || []).map((w) => [w.id, w]));
  const invCountByEmail = new Map<string, number>();
  for (const inv of invRes.data || []) {
    const e = inv.email.toLowerCase();
    invCountByEmail.set(e, (invCountByEmail.get(e) || 0) + 1);
  }

  return (profRes.data || []).map((p) => {
    const memberships: WorkspaceMembershipSummary[] = (memRes.data || [])
      .filter((m) => m.user_id === p.user_id)
      .map((m) => {
        const w = wsMap.get(m.workspace_id);
        if (!w) return null;
        return {
          workspaceId: w.id,
          workspaceName: w.name,
          companyName: w.company_name,
          slug: w.slug,
          logoUrl: w.logo_url,
          status: w.status as WorkspaceMembershipSummary["status"],
          planId: w.plan_id,
          role: m.role as Role,
          membershipStatus: m.status as WorkspaceMembershipSummary["membershipStatus"],
        };
      })
      .filter((x): x is WorkspaceMembershipSummary => Boolean(x));

    return {
      userId: p.user_id,
      email: p.email,
      fullName: p.full_name,
      status: p.status as "active" | "suspended",
      platformRole: adminMap.get(p.user_id) || null,
      suspendedAt: p.suspended_at,
      suspensionReason: p.suspension_reason,
      lastActiveAt: p.last_active_at,
      sessionRevokedAfter: p.session_revoked_after,
      createdAt: p.created_at,
      memberships,
      pendingInvitesCount: invCountByEmail.get(p.email.toLowerCase()) || 0,
    };
  });
}

export async function getPlatformAiConfigServer(sb: SbClient, userId: string) {
  await requirePlatformStaff(sb, userId, "view platform AI config");
  const db = (await getOptionalAdminClient()) || sb;

  const [ps, secretsRes, usageRes, wsRes] = await Promise.all([
    loadPlatformSettingsServer(sb),
    db.from("platform_ai_secrets").select("id, provider, masked_key, default_model, is_active, updated_at"),
    db
      .from("ai_usage_logs")
      .select("*")
      .gte("created_at", new Date(Date.now() - 30 * 86_400_000).toISOString())
      .order("created_at", { ascending: false })
      .limit(500),
    db.from("workspaces").select("id, company_name, slug, ai_policy, plan_id, limit_overrides"),
  ]);

  const secrets: PlatformAiSecretSummary[] = (secretsRes.data || []).map((s) => ({
    id: s.id,
    provider: s.provider as AiProvider,
    maskedKey: s.masked_key,
    defaultModel: s.default_model,
    isActive: s.is_active,
    updatedAt: s.updated_at,
  }));

  const usageByWs = new Map<
    string,
    { workspaceId: string; companyName: string; requests: number; tokens: number; errors: number; costCents: number }
  >();
  const wsMap = new Map((wsRes.data || []).map((w) => [w.id, w]));

  for (const log of usageRes.data || []) {
    const ws = wsMap.get(log.workspace_id);
    const cur = usageByWs.get(log.workspace_id) || {
      workspaceId: log.workspace_id,
      companyName: ws?.company_name || log.workspace_id,
      requests: 0,
      tokens: 0,
      errors: 0,
      costCents: 0,
    };
    cur.requests += 1;
    cur.tokens += Number(log.total_tokens || 0);
    if (log.status === "error") cur.errors += 1;
    cur.costCents += Number(log.estimated_cost_cents || 0);
    usageByWs.set(log.workspace_id, cur);
  }

  return {
    platformAi: ps.ai,
    secrets,
    usageByWorkspace: Array.from(usageByWs.values()).sort((a, b) => b.requests - a.requests),
    recentUsage: (usageRes.data || []).slice(0, 50) as unknown as Array<Record<string, any>>,
    workspaces: (wsRes.data || []).map((w) => ({
      id: w.id,
      companyName: w.company_name,
      slug: w.slug,
      aiPolicy: (w.ai_policy || {}) as Record<string, unknown>,
    })),
  };
}

export async function resolveServerAiCredential(params: {
  sb: SbClient;
  workspaceId: string;
  userId: string;
  role: Role | null;
  ceiling: WorkspaceCeiling;
  companySettings: WorkspaceSettings;
  personalKey?: string | undefined;
  personalProvider?: string | undefined;
  personalModel?: string | undefined;
}): Promise<{
  apiKey: string;
  provider: AiProvider;
  model: string;
  keySource: "platform" | "company" | "personal";
}> {
  const { ceiling, companySettings, role } = params;
  const db = (await getOptionalAdminClient()) || params.sb;

  if (!ceiling.entitlements.aiAssistant || ceiling.aiPolicy.mode === "disabled") {
    throw new Error("Askivo AI is disabled for this workspace by platform policy.");
  }

  if (!companySettings.ai.enabled && role !== "admin") {
    throw new Error("Askivo AI has been disabled across this workspace by your Company Admin.");
  }

  // Enforce Company Admin's role & member restrictions inside Platform ceiling
  if (companySettings.ai.accessMode === "admin_only" && role !== "admin") {
    throw new Error("Askivo AI is restricted to Company Administrators.");
  }
  if (companySettings.ai.accessMode === "admin_manager" && role === "member") {
    throw new Error("Askivo AI is restricted to Managers and Administrators.");
  }
  if (companySettings.ai.accessMode === "custom") {
    if (role && companySettings.ai.allowedRoles.length > 0 && !companySettings.ai.allowedRoles.includes(role)) {
      throw new Error("Askivo AI is not enabled for your role.");
    }
  }

  // Enforce monthly workspace AI quota
  const quota = await getWorkspaceQuotaSnapshot(db, params.workspaceId, ceiling);
  if (ceiling.limits.monthlyAiRequests > 0 && quota.aiRequestsThisMonth >= ceiling.limits.monthlyAiRequests) {
    throw new Error(
      `Monthly workspace AI request quota reached (${quota.aiRequestsThisMonth}/${ceiling.limits.monthlyAiRequests}).`,
    );
  }
  if (ceiling.limits.monthlyAiTokens > 0 && quota.aiTokensThisMonth >= ceiling.limits.monthlyAiTokens) {
    throw new Error("Monthly workspace AI token quota reached. Upgrade plan or contact Platform Support.");
  }

  const loadCompanySecret = async () => {
    if (!ceiling.aiPolicy.allowCompanyApi) return null;
    const { data } = await db
      .from("workspace_ai_secrets")
      .select("provider, default_model, encrypted_key")
      .eq("workspace_id", params.workspaceId)
      .maybeSingle();
    if (!data?.encrypted_key) return null;
    return {
      apiKey: decryptSecretValue(data.encrypted_key),
      provider: (data.provider as AiProvider) || companySettings.apiManagement.sharedProvider || "gemini",
      model: data.default_model || companySettings.apiManagement.sharedModel || "gemini-2.5-flash",
      keySource: "company" as const,
    };
  };

  const loadPlatformSecret = async (preferredProvider?: AiProvider) => {
    if (!ceiling.entitlements.aiPlatformApi) return null;
    const targetProv = preferredProvider || ceiling.aiPolicy.defaultProvider || "gemini";
    const { data: rows } = await db
      .from("platform_ai_secrets")
      .select("provider, default_model, encrypted_key, is_active")
      .eq("is_active", true);
    const activeRows = rows || [];
    const chosen =
      activeRows.find((r) => r.provider === targetProv) ||
      activeRows.find((r) => r.provider === ceiling.aiPolicy.fallbackProvider) ||
      activeRows[0];
    if (!chosen?.encrypted_key) return null;
    return {
      apiKey: decryptSecretValue(chosen.encrypted_key),
      provider: chosen.provider as AiProvider,
      model: chosen.default_model || ceiling.aiPolicy.defaultModel || "gemini-2.5-flash",
      keySource: "platform" as const,
    };
  };

  const personalAllowed =
    ceiling.aiPolicy.allowPersonalApi &&
    companySettings.apiManagement.allowPersonalKeysFor !== "none" &&
    !(companySettings.apiManagement.allowPersonalKeysFor === "admin_manager" && role === "member");

  const trimmedPersonalKey = params.personalKey?.trim() || "";
  const buildPersonal = () => {
    if (!personalAllowed || !trimmedPersonalKey) return null;
    const prov: AiProvider =
      (params.personalProvider as AiProvider) ||
      (trimmedPersonalKey.startsWith("sk-or-")
        ? "openrouter"
        : trimmedPersonalKey.startsWith("AIza") || trimmedPersonalKey.startsWith("AQ.")
          ? "gemini"
          : "openai");
    return {
      apiKey: trimmedPersonalKey,
      provider: prov,
      model: params.personalModel || (prov === "gemini" ? "gemini-2.5-flash" : prov === "openrouter" ? "openrouter/free" : "gpt-4o"),
      keySource: "personal" as const,
    };
  };

  let resolved: {
    apiKey: string;
    provider: AiProvider;
    model: string;
    keySource: "platform" | "company" | "personal";
  } | null = null;

  const pMode = ceiling.aiPolicy.mode;
  const cMode = companySettings.apiManagement.mode;

  if (pMode === "platform_api") {
    resolved = await loadPlatformSecret();
  } else if (pMode === "company_api") {
    resolved = await loadCompanySecret();
  } else if (pMode === "personal_api") {
    resolved = buildPersonal();
  } else {
    // hybrid precedence respects Company Admin preference inside platform bounds
    if (cMode === "workspace") {
      resolved = (await loadCompanySecret()) || (await loadPlatformSecret());
    } else if (cMode === "personal") {
      resolved = buildPersonal();
    } else {
      resolved = buildPersonal() || (await loadCompanySecret()) || (await loadPlatformSecret());
    }
  }

  if (!resolved) {
    throw new Error(
      "No valid AI API credential is configured for this workspace under current Platform and Company AI policies.",
    );
  }

  if (
    ceiling.aiPolicy.allowedProviders.length > 0 &&
    !ceiling.aiPolicy.allowedProviders.includes(resolved.provider)
  ) {
    throw new Error(
      `AI provider "${resolved.provider}" is not allowed by your workspace's platform AI policy.`,
    );
  }

  return resolved;
}

export async function recordAiUsageServer(
  sb: SbClient,
  entry: {
    workspaceId: string;
    userId: string;
    provider: string;
    model: string;
    keySource: "platform" | "company" | "personal";
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
    status: "success" | "error" | "blocked";
    errorCode?: string | null;
  },
) {
  try {
    const db = (await getOptionalAdminClient()) || sb;
    const total = entry.totalTokens ?? (entry.promptTokens || 0) + (entry.completionTokens || 0);
    const estCost = Number(((total / 1000) * 0.05).toFixed(4));
    await db.from("ai_usage_logs").insert({
      workspace_id: entry.workspaceId,
      user_id: entry.userId,
      provider: entry.provider,
      model: entry.model,
      key_source: entry.keySource,
      prompt_tokens: entry.promptTokens || 0,
      completion_tokens: entry.completionTokens || 0,
      total_tokens: total,
      estimated_cost_cents: estCost,
      status: entry.status,
      error_code: entry.errorCode ?? null,
    });
  } catch (err) {
    console.warn("[saas-ai-usage] failed:", (err as Error).message);
  }
}

export async function saveWorkspaceSecretServer(
  sb: SbClient,
  workspaceId: string,
  userId: string,
  provider: AiProvider,
  defaultModel: string,
  plainKey: string,
): Promise<{ maskedKey: string }> {
  const encrypted = encryptSecretValue(plainKey.trim());
  const masked = maskSecretValue(plainKey.trim());
  const db = (await getOptionalAdminClient()) || sb;
  const { error } = await db.from("workspace_ai_secrets").upsert(
    {
      workspace_id: workspaceId,
      provider,
      default_model: defaultModel,
      encrypted_key: encrypted,
      masked_key: masked,
      updated_by: userId,
    },
    { onConflict: "workspace_id" },
  );
  if (error) throw new Error(error.message);
  return { maskedKey: masked };
}

export async function savePlatformAiSecretServer(
  sb: SbClient,
  userId: string,
  provider: AiProvider,
  defaultModel: string,
  plainKey: string,
  isActive = true,
): Promise<{ maskedKey: string }> {
  await requireSuperAdmin(sb, userId, "save platform AI key");
  const encrypted = encryptSecretValue(plainKey.trim());
  const masked = maskSecretValue(plainKey.trim());
  const db = (await getOptionalAdminClient()) || sb;
  const { error } = await db.from("platform_ai_secrets").upsert(
    {
      provider,
      default_model: defaultModel,
      encrypted_key: encrypted,
      masked_key: masked,
      is_active: isActive,
      updated_by: userId,
    },
    { onConflict: "provider" },
  );
  if (error) throw new Error(error.message);

  await writePlatformAuditLog(sb, {
    actorUserId: userId,
    actorRole: "super_admin",
    category: "ai",
    action: `Updated platform AI credential for ${provider}`,
    details: { provider, defaultModel, isActive, maskedKey: masked },
  });

  return { maskedKey: masked };
}

export async function getPlatformAnalyticsServer(sb: SbClient, userId: string, days = 30) {
  await requirePlatformStaff(sb, userId, "view platform analytics");
  const db = (await getOptionalAdminClient()) || sb;
  const since = new Date(Date.now() - days * 86_400_000).toISOString();

  const [wsRes, usersRes, subsRes, plansRes, aiRes, auditRes] = await Promise.all([
    db.from("workspaces").select("id, name, company_name, slug, status, plan_id, storage_used_bytes, feature_overrides, created_at").neq("status", "deleted"),
    db.from("platform_user_profiles").select("user_id, status, last_active_at, created_at"),
    db.from("workspace_subscriptions").select("*"),
    db.from("saas_plans").select("*").order("sort_order"),
    db.from("ai_usage_logs").select("workspace_id, provider, model, total_tokens, estimated_cost_cents, status, created_at").gte("created_at", since),
    db.from("platform_audit_logs").select("category, status, created_at").gte("created_at", since),
  ]);

  const workspaces = wsRes.data || [];
  const users = usersRes.data || [];
  const subs = subsRes.data || [];
  const plans = (plansRes.data || []).map(mapPlanRow);
  const aiLogs = aiRes.data || [];
  const audits = auditRes.data || [];

  // Daily series buckets for workspace signups, user registrations, AI requests
  const dayBuckets = new Map<string, { date: string; workspaces: number; users: number; aiRequests: number; aiErrors: number }>();
  for (let i = Math.min(days, 30) - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
    dayBuckets.set(d, { date: d, workspaces: 0, users: 0, aiRequests: 0, aiErrors: 0 });
  }
  for (const w of workspaces) {
    const d = w.created_at.slice(0, 10);
    const b = dayBuckets.get(d);
    if (b) b.workspaces += 1;
  }
  for (const u of users) {
    const d = u.created_at.slice(0, 10);
    const b = dayBuckets.get(d);
    if (b) b.users += 1;
  }
  for (const a of aiLogs) {
    const d = a.created_at.slice(0, 10);
    const b = dayBuckets.get(d);
    if (b) {
      b.aiRequests += 1;
      if (a.status === "error") b.aiErrors += 1;
    }
  }

  const wsNameMap = new Map(workspaces.map((w) => [w.id, w.company_name]));
  const aiByModel = new Map<string, { model: string; provider: string; requests: number; tokens: number; errors: number }>();
  const aiByWs = new Map<string, { workspaceId: string; companyName: string; requests: number; tokens: number }>();
  for (const l of aiLogs) {
    const mk = `${l.provider}:${l.model}`;
    const mCur = aiByModel.get(mk) || { model: l.model, provider: l.provider, requests: 0, tokens: 0, errors: 0 };
    mCur.requests += 1;
    mCur.tokens += Number(l.total_tokens || 0);
    if (l.status === "error") mCur.errors += 1;
    aiByModel.set(mk, mCur);

    const wCur = aiByWs.get(l.workspace_id) || {
      workspaceId: l.workspace_id,
      companyName: wsNameMap.get(l.workspace_id) || l.workspace_id,
      requests: 0,
      tokens: 0,
    };
    wCur.requests += 1;
    wCur.tokens += Number(l.total_tokens || 0);
    aiByWs.set(l.workspace_id, wCur);
  }

  // Feature adoption across workspaces
  const featureKeys = ["projects", "tasks", "salesCrm", "testing", "githubIntegration", "calendar", "timeline", "reports", "documents", "notes", "aiAssistant"] as const;
  const planMap = new Map(plans.map((p) => [p.id, p]));
  const featureAdoption = featureKeys.map((fk) => {
    let enabledCount = 0;
    for (const w of workspaces) {
      const plan = w.plan_id ? planMap.get(w.plan_id) || null : null;
      const ceil = resolveWorkspaceCeiling({ plan, workspace: { ...w, featureOverrides: (w.feature_overrides || {}) as Record<string, boolean>, limitOverrides: {}, aiPolicy: {}, companyName: w.company_name, name: w.name, slug: w.slug, logoUrl: null, companyEmail: "", industry: "", description: "", country: "", timezone: "UTC", status: w.status as TenantWorkspace["status"], planId: w.plan_id, storageUsedBytes: w.storage_used_bytes, lastActivityAt: "", archivedAt: null, suspendedAt: null, suspensionReason: "", createdBy: null, createdAt: w.created_at, updatedAt: "" } });
      if (ceil.entitlements[fk]) enabledCount += 1;
    }
    return {
      feature: fk,
      enabledWorkspaces: enabledCount,
      pct: workspaces.length ? Math.round((enabledCount / workspaces.length) * 100) : 0,
    };
  });

  // Only report actual paid subscription MRR (not fabricated estimates!)
  const actualMrrCents = subs
    .filter((s) => s.status === "active" && s.payment_status === "paid")
    .reduce((sum, s) => {
      const p = planMap.get(s.plan_id);
      if (!p) return sum;
      return sum + (s.billing_cycle === "annual" ? Math.round(p.annualPriceCents / 12) : p.monthlyPriceCents);
    }, 0);

  return {
    summary: {
      totalWorkspaces: workspaces.length,
      activeWorkspaces: workspaces.filter((w) => w.status === "active").length,
      totalUsers: users.length,
      activeUsers7d: users.filter((u) => u.last_active_at && Date.now() - Date.parse(u.last_active_at) <= 7 * 86_400_000).length,
      totalStorageBytes: workspaces.reduce((s, w) => s + Number(w.storage_used_bytes || 0), 0),
      aiRequests: aiLogs.length,
      aiErrorRatePct: aiLogs.length ? Number(((aiLogs.filter((l) => l.status === "error").length / aiLogs.length) * 100).toFixed(1)) : 0,
      actualMrrCents,
      auditEvents: audits.length,
    },
    dailySeries: Array.from(dayBuckets.values()),
    subscriptionBreakdown: plans.map((p) => ({
      planId: p.id,
      name: p.name,
      count: subs.filter((s) => s.plan_id === p.id).length,
      paidCount: subs.filter((s) => s.plan_id === p.id && s.payment_status === "paid").length,
    })),
    aiByModel: Array.from(aiByModel.values()).sort((a, b) => b.requests - a.requests),
    aiByWorkspace: Array.from(aiByWs.values()).sort((a, b) => b.requests - a.requests),
    featureAdoption,
    storageByWorkspace: [...workspaces]
      .sort((a, b) => Number(b.storage_used_bytes || 0) - Number(a.storage_used_bytes || 0))
      .slice(0, 10)
      .map((w) => ({
        workspaceId: w.id,
        companyName: w.company_name,
        storageBytes: Number(w.storage_used_bytes || 0),
      })),
  };
}

export async function listSupportTicketsServer(
  sb: SbClient,
  userId: string,
  scope: { mode: "super_admin" } | { mode: "workspace"; workspaceId: string },
) {
  const db = (await getOptionalAdminClient()) || sb;
  if (scope.mode === "super_admin") {
    await requirePlatformStaff(sb, userId, "list platform support tickets");
    const [tRes, mRes, wsRes] = await Promise.all([
      db.from("platform_support_tickets").select("*").order("updated_at", { ascending: false }),
      db.from("platform_support_messages").select("*").order("created_at", { ascending: true }),
      db.from("workspaces").select("id, name, company_name"),
    ]);
    const wsMap = new Map((wsRes.data || []).map((w) => [w.id, w]));
    return {
      tickets: (tRes.data || []).map((t) => ({
        id: t.id,
        workspaceId: t.workspace_id,
        workspaceName: wsMap.get(t.workspace_id)?.name || t.workspace_id,
        companyName: wsMap.get(t.workspace_id)?.company_name || t.workspace_id,
        createdByUserId: t.created_by_user_id,
        createdByName: t.created_by_name,
        createdByEmail: t.created_by_email,
        assignedAdminUserId: t.assigned_admin_user_id,
        subject: t.subject,
        category: t.category,
        priority: t.priority as PlatformSupportTicket["priority"],
        status: t.status as PlatformSupportTicket["status"],
        resolutionNotes: t.resolution_notes,
        resolvedAt: t.resolved_at,
        createdAt: t.created_at,
        updatedAt: t.updated_at,
      })),
      messages: (mRes.data || []).map((m) => ({
        id: m.id,
        ticketId: m.ticket_id,
        workspaceId: m.workspace_id,
        senderUserId: m.sender_user_id,
        senderName: m.sender_name,
        senderRole: m.sender_role as PlatformSupportMessage["senderRole"],
        body: m.body,
        attachments: (m.attachments || []) as PlatformSupportMessage["attachments"],
        createdAt: m.created_at,
      })),
    };
  }

  await resolveWorkspaceAuthorization(sb, userId, scope.workspaceId);
  const [tRes, mRes] = await Promise.all([
    sb
      .from("platform_support_tickets")
      .select("*")
      .eq("workspace_id", scope.workspaceId)
      .order("updated_at", { ascending: false }),
    sb
      .from("platform_support_messages")
      .select("*")
      .eq("workspace_id", scope.workspaceId)
      .order("created_at", { ascending: true }),
  ]);

  return {
    tickets: (tRes.data || []).map((t) => ({
      id: t.id,
      workspaceId: t.workspace_id,
      createdByUserId: t.created_by_user_id,
      createdByName: t.created_by_name,
      createdByEmail: t.created_by_email,
      assignedAdminUserId: t.assigned_admin_user_id,
      subject: t.subject,
      category: t.category,
      priority: t.priority as PlatformSupportTicket["priority"],
      status: t.status as PlatformSupportTicket["status"],
      resolutionNotes: t.resolution_notes,
      resolvedAt: t.resolved_at,
      createdAt: t.created_at,
      updatedAt: t.updated_at,
    })),
    messages: (mRes.data || []).map((m) => ({
      id: m.id,
      ticketId: m.ticket_id,
      workspaceId: m.workspace_id,
      senderUserId: m.sender_user_id,
      senderName: m.sender_name,
      senderRole: m.sender_role as PlatformSupportMessage["senderRole"],
      body: m.body,
      attachments: (m.attachments || []) as PlatformSupportMessage["attachments"],
      createdAt: m.created_at,
    })),
  };
}
