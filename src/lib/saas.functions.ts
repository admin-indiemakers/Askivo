import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Role } from "./db-map";
import type {
  BillingCycle,
  PaymentStatus,
  PlanEntitlements,
  PlatformAdminRole,
  PlatformSettingsConfig,
  PlatformSupportTicket,
  SubscriptionStatus,
  WorkspaceAiPolicy,
  WorkspaceLimitOverrides,
  WorkspaceStatus,
} from "./saas-types";
import type { AiProvider } from "./workspace-settings";

async function resolveOriginFromRequest(): Promise<string> {
  try {
    const { getRequest } = await import("@tanstack/react-start/server");
    const req = getRequest();
    const origin = req.headers.get("origin");
    if (origin) return origin;
    const url = new URL(req.url);
    return url.origin;
  } catch {
    return process.env["APP_URL"] || "https://askivo.in";
  }
}

export const getMyPlatformContextFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => (input || {}) as { workspaceId?: string | null })
  .handler(async ({ context, data }) => {
    const { getMyPlatformContext } = await import("./saas.server");
    return getMyPlatformContext(context.supabase, context.userId, data?.workspaceId);
  });

export const getInvitationPreviewFn = createServerFn({ method: "GET" })
  .validator((input: unknown) => input as { token: string })
  .handler(async ({ data }) => {
    const { supabase } = await import("@/integrations/supabase/client");
    const { data: res, error } = await supabase.rpc("get_invitation_preview", {
      _token: data?.token || "",
    });
    if (error) {
      return { valid: false, reason: error.message } as {
        valid: boolean;
        reason?: string;
        workspaceId?: string;
        workspaceName?: string;
        companyName?: string;
        workspaceSlug?: string;
        logoUrl?: string | null;
        email?: string;
        name?: string;
        role?: Role;
        expiresAt?: string;
      };
    }
    return res as {
      valid: boolean;
      reason?: string;
      workspaceId?: string;
      workspaceName?: string;
      companyName?: string;
      workspaceSlug?: string;
      logoUrl?: string | null;
      email?: string;
      name?: string;
      role?: Role;
      expiresAt?: string;
    };
  });

export const acceptInvitationFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => input as { token: string })
  .handler(async ({ context, data }) => {
    const { data: res, error } = await context.supabase.rpc("accept_workspace_invitation", {
      _token: data.token,
    });
    if (error) throw new Error(error.message);
    return res as { workspaceId: string; role: Role };
  });

export const createSelfServeWorkspaceFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      input as { companyName: string; workspaceName: string; slug: string },
  )
  .handler(async ({ context, data }) => {
    const { data: res, error } = await context.supabase.rpc("create_self_serve_workspace", {
      _company_name: data.companyName,
      _workspace_name: data.workspaceName,
      _slug: data.slug,
    });
    if (error) throw new Error(error.message);
    return res as { workspaceId: string; slug: string };
  });

// ---------------- Workspace Admin Functions ----------------

export const listWorkspaceInvitationsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => input as { workspaceId: string })
  .handler(async ({ context, data }) => {
    const { resolveWorkspaceAuthorization, getPlatformAdminRole } = await import("./saas.server");
    const authz = await resolveWorkspaceAuthorization(context.supabase, context.userId, data.workspaceId);
    const adminInfo = await getPlatformAdminRole(context.supabase, context.userId);
    if (authz.role !== "admin" && adminInfo.role !== "super_admin") {
      throw new Error("Only Company Admins can view pending workspace invitations.");
    }
    const { data: rows, error } = await context.supabase
      .from("workspace_invitations")
      .select("*")
      .eq("workspace_id", data.workspaceId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    return rows || [];
  });

export const inviteWorkspaceMemberFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      input as {
        workspaceId: string;
        email: string;
        name: string;
        role: Role;
        jobTitle?: string;
        sendEmail?: boolean;
      },
  )
  .handler(async ({ context, data }) => {
    const { createWorkspaceInvitationServer } = await import("./saas.server");
    const origin = await resolveOriginFromRequest();
    return createWorkspaceInvitationServer(context.supabase, context.userId, origin, data);
  });

export const revokeWorkspaceInvitationFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => input as { workspaceId: string; invitationId: string })
  .handler(async ({ context, data }) => {
    const {
      resolveWorkspaceAuthorization,
      getPlatformAdminRole,
      getOptionalAdminClient,
      writePlatformAuditLog,
    } = await import("./saas.server");
    const adminInfo = await getPlatformAdminRole(context.supabase, context.userId);
    const isSuper = adminInfo.role === "super_admin";
    const authz = await resolveWorkspaceAuthorization(
      context.supabase,
      context.userId,
      data.workspaceId,
      { allowSuperAdmin: isSuper },
    );
    if (authz.role !== "admin" && !isSuper) {
      throw new Error("Only Company Admins or Super Admins can revoke invitations.");
    }
    const db = (await getOptionalAdminClient()) || context.supabase;
    const { error } = await db
      .from("workspace_invitations")
      .update({ status: "revoked" })
      .eq("id", data.invitationId)
      .eq("workspace_id", data.workspaceId);
    if (error) throw new Error(error.message);
    await writePlatformAuditLog(context.supabase, {
      actorUserId: context.userId,
      actorRole: adminInfo.role || authz.role || "admin",
      workspaceId: data.workspaceId,
      category: "user",
      action: "Revoked workspace invitation",
      details: { invitationId: data.invitationId },
    });
    return { ok: true };
  });

export const updateWorkspaceMemberRoleFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      input as { workspaceId: string; targetUserId: string; role: Role },
  )
  .handler(async ({ context, data }) => {
    const {
      resolveWorkspaceAuthorization,
      getPlatformAdminRole,
      getOptionalAdminClient,
      writePlatformAuditLog,
    } = await import("./saas.server");
    const authz = await resolveWorkspaceAuthorization(context.supabase, context.userId, data.workspaceId);
    const adminInfo = await getPlatformAdminRole(context.supabase, context.userId);
    if (authz.role !== "admin" && adminInfo.role !== "super_admin") {
      throw new Error("Only Company Admins can change member roles.");
    }

    const db = (await getOptionalAdminClient()) || context.supabase;
    if (data.role !== "admin") {
      const { count } = await db
        .from("workspace_memberships")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", data.workspaceId)
        .eq("role", "admin")
        .eq("status", "active")
        .neq("user_id", data.targetUserId);
      if (!count || count < 1) {
        throw new Error("Cannot demote the last active administrator of a workspace.");
      }
    }

    const { error } = await db
      .from("workspace_memberships")
      .update({ role: data.role })
      .eq("workspace_id", data.workspaceId)
      .eq("user_id", data.targetUserId);
    if (error) throw new Error(error.message);

    await db
      .from("user_roles")
      .upsert(
        { workspace_id: data.workspaceId, user_id: data.targetUserId, role: data.role },
        { onConflict: "workspace_id,user_id" },
      );

    await writePlatformAuditLog(context.supabase, {
      actorUserId: context.userId,
      actorRole: adminInfo.role || "admin",
      workspaceId: data.workspaceId,
      category: "admin_role",
      action: `Updated workspace member role to ${data.role}`,
      details: { targetUserId: data.targetUserId, role: data.role },
    });
    return { ok: true };
  });

// ---------------- Support Tickets (Company Admin & Super Admin) ----------------

export const listMyWorkspaceTicketsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => input as { workspaceId: string })
  .handler(async ({ context, data }) => {
    const { listSupportTicketsServer } = await import("./saas.server");
    return listSupportTicketsServer(context.supabase, context.userId, {
      mode: "workspace",
      workspaceId: data.workspaceId,
    });
  });

export const createSupportTicketFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      input as {
        workspaceId: string;
        subject: string;
        category: string;
        priority: PlatformSupportTicket["priority"];
        description: string;
      },
  )
  .handler(async ({ context, data }) => {
    const { resolveWorkspaceAuthorization, checkRateLimit, writePlatformAuditLog } =
      await import("./saas.server");
    checkRateLimit(`ticket:${context.userId}`, 15, 60_000);
    const authz = await resolveWorkspaceAuthorization(
      context.supabase,
      context.userId,
      data.workspaceId,
    );
    const { data: prof } = await context.supabase
      .from("platform_user_profiles")
      .select("email, full_name")
      .eq("user_id", context.userId)
      .maybeSingle();

    const { data: ticket, error } = await context.supabase
      .from("platform_support_tickets")
      .insert({
        workspace_id: data.workspaceId,
        created_by_user_id: context.userId,
        created_by_name: prof?.full_name || "Workspace Member",
        created_by_email: prof?.email || "",
        subject: data.subject.trim(),
        category: data.category.trim() || "general",
        priority: data.priority || "medium",
        status: "open",
      })
      .select("*")
      .single();
    if (error || !ticket) throw new Error(error?.message || "Failed to create support ticket.");

    if (data.description.trim()) {
      await context.supabase.from("platform_support_messages").insert({
        ticket_id: ticket.id,
        workspace_id: data.workspaceId,
        sender_user_id: context.userId,
        sender_name: prof?.full_name || "Workspace Admin",
        sender_role: "company_admin",
        body: data.description.trim(),
      });
    }

    await writePlatformAuditLog(context.supabase, {
      actorUserId: context.userId,
      actorEmail: prof?.email || "",
      actorRole: authz.role || "admin",
      workspaceId: data.workspaceId,
      category: "support",
      action: `Created support ticket ${ticket.id}: ${ticket.subject}`,
      details: { ticketId: ticket.id, priority: ticket.priority, category: ticket.category },
    });

    return ticket;
  });

export const replySupportTicketFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      input as { workspaceId: string; ticketId: string; body: string; asSuperAdmin?: boolean },
  )
  .handler(async ({ context, data }) => {
    const { getPlatformAdminRole, resolveWorkspaceAuthorization } = await import("./saas.server");
    const adminInfo = await getPlatformAdminRole(context.supabase, context.userId);
    const isStaff = !!adminInfo.role && data.asSuperAdmin;

    if (!isStaff) {
      await resolveWorkspaceAuthorization(context.supabase, context.userId, data.workspaceId);
    }

    const { data: prof } = await context.supabase
      .from("platform_user_profiles")
      .select("email, full_name")
      .eq("user_id", context.userId)
      .maybeSingle();

    const { data: msg, error } = await context.supabase
      .from("platform_support_messages")
      .insert({
        ticket_id: data.ticketId,
        workspace_id: data.workspaceId,
        sender_user_id: context.userId,
        sender_name: prof?.full_name || prof?.email || (isStaff ? "Askivo Support" : "Company Admin"),
        sender_role: isStaff ? "super_admin" : "company_admin",
        body: data.body.trim(),
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return msg;
  });

// ---------------- Super Admin Functions ----------------

export const getPlatformOverviewFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => (input || {}) as { rangeDays?: number })
  .handler(async ({ context, data }): Promise<any> => {
    const { getPlatformOverviewServer } = await import("./saas.server");
    return getPlatformOverviewServer(context.supabase, context.userId, data?.rangeDays || 30);
  });

export const listWorkspacesAdminFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { listWorkspacesAdminServer } = await import("./saas.server");
    return listWorkspacesAdminServer(context.supabase, context.userId);
  });

export const getWorkspaceAdminDetailFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => input as { workspaceId: string })
  .handler(async ({ context, data }): Promise<any> => {
    const { getWorkspaceAdminDetailServer } = await import("./saas.server");
    return getWorkspaceAdminDetailServer(context.supabase, context.userId, data.workspaceId);
  });

export const createWorkspaceAdminFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      input as {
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
        aiPolicy?: Partial<WorkspaceAiPolicy>;
        themeTemplateId?: string;
      },
  )
  .handler(async ({ context, data }) => {
    const { provisionWorkspaceServer } = await import("./saas.server");
    const origin = await resolveOriginFromRequest();
    return provisionWorkspaceServer(context.supabase, context.userId, origin, data);
  });

export const updateWorkspaceAdminFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      input as {
        workspaceId: string;
        patch: {
          name?: string;
          companyName?: string;
          logoUrl?: string | null;
          companyEmail?: string;
          industry?: string;
          description?: string;
          country?: string;
          timezone?: string;
          planId?: string | null;
          featureOverrides?: Partial<PlanEntitlements>;
          limitOverrides?: WorkspaceLimitOverrides;
          aiPolicy?: Partial<WorkspaceAiPolicy>;
        };
      },
  )
  .handler(async ({ context, data }) => {
    const {
      requireSuperAdmin,
      getOptionalAdminClient,
      writePlatformAuditLog,
    } = await import("./saas.server");
    const { email } = await requireSuperAdmin(context.supabase, context.userId, "update workspace");
    const db = (await getOptionalAdminClient()) || context.supabase;

    const p = data.patch;
    const rowPatch: Record<string, unknown> = {};
    if (p.name !== undefined) rowPatch["name"] = p.name.trim();
    if (p.companyName !== undefined) rowPatch["company_name"] = p.companyName.trim();
    if (p.logoUrl !== undefined) rowPatch["logo_url"] = p.logoUrl;
    if (p.companyEmail !== undefined) rowPatch["company_email"] = p.companyEmail.trim();
    if (p.industry !== undefined) rowPatch["industry"] = p.industry.trim();
    if (p.description !== undefined) rowPatch["description"] = p.description.trim();
    if (p.country !== undefined) rowPatch["country"] = p.country.trim();
    if (p.timezone !== undefined) rowPatch["timezone"] = p.timezone;
    if (p.planId !== undefined) rowPatch["plan_id"] = p.planId;
    if (p.featureOverrides !== undefined) rowPatch["feature_overrides"] = p.featureOverrides;
    if (p.limitOverrides !== undefined) rowPatch["limit_overrides"] = p.limitOverrides;
    if (p.aiPolicy !== undefined) rowPatch["ai_policy"] = p.aiPolicy;

    const { error } = await db
      .from("workspaces")
      .update(rowPatch as never)
      .eq("id", data.workspaceId);
    if (error) throw new Error(error.message);

    // Keep workspace_settings.branding in sync when Super Admin updates logo or workspace identity
    if (
      p.logoUrl !== undefined ||
      p.companyName !== undefined ||
      p.name !== undefined ||
      p.description !== undefined
    ) {
      try {
        const { loadWorkspaceSettingsServer, saveWorkspaceSettingsServer } = await import(
          "./workspace-settings.server"
        );
        const { settings: currentSettings } = await loadWorkspaceSettingsServer(
          db,
          data.workspaceId,
        );
        const nextBranding = {
          ...currentSettings.branding,
          ...(p.logoUrl !== undefined ? { logoUrl: p.logoUrl ?? "" } : {}),
          ...(p.companyName !== undefined
            ? { name: p.companyName.trim() }
            : p.name !== undefined
              ? { name: p.name.trim() }
              : {}),
          ...(p.description !== undefined ? { description: p.description.trim() } : {}),
        };
        await saveWorkspaceSettingsServer(
          { ...currentSettings, branding: nextBranding },
          undefined,
          { id: context.userId, name: email || "Super Admin", email },
          "branding",
          db,
          data.workspaceId,
        );
      } catch {
        // non-fatal if workspace_settings row cannot be updated
      }
    }

    await writePlatformAuditLog(context.supabase, {
      actorUserId: context.userId,
      actorEmail: email,
      actorRole: "super_admin",
      workspaceId: data.workspaceId,
      category: "workspace",
      action: "Updated workspace configuration",
      details: { fields: Object.keys(rowPatch) },
    });
    return { ok: true };
  });

export const updateWorkspaceStatusAdminFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      input as {
        workspaceId: string;
        status: WorkspaceStatus;
        reason?: string;
      },
  )
  .handler(async ({ context, data }) => {
    const {
      requireSuperAdmin,
      getOptionalAdminClient,
      writePlatformAuditLog,
    } = await import("./saas.server");
    const { email } = await requireSuperAdmin(
      context.supabase,
      context.userId,
      `set workspace status to ${data.status}`,
    );
    if (data.workspaceId === "ws-default" && data.status === "deleted") {
      throw new Error("The primary migrated workspace cannot be permanently deleted from here.");
    }
    const db = (await getOptionalAdminClient()) || context.supabase;
    const now = new Date().toISOString();
    const patch: Record<string, unknown> = {
      status: data.status,
      suspension_reason: data.reason || "",
      suspended_at: data.status === "suspended" ? now : null,
      archived_at: data.status === "archived" ? now : null,
    };
    const { error } = await db.from("workspaces").update(patch as never).eq("id", data.workspaceId);
    if (error) throw new Error(error.message);

    await writePlatformAuditLog(context.supabase, {
      actorUserId: context.userId,
      actorEmail: email,
      actorRole: "super_admin",
      workspaceId: data.workspaceId,
      category: "workspace",
      action: `Changed workspace status to "${data.status}"`,
      details: { status: data.status, reason: data.reason || "" },
    });
    return { ok: true };
  });

export const deleteWorkspaceAdminFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      input as { workspaceId: string; confirmationSlug: string; reason?: string },
  )
  .handler(async ({ context, data }) => {
    const {
      requireSuperAdmin,
      getOptionalAdminClient,
      writePlatformAuditLog,
    } = await import("./saas.server");
    const { email } = await requireSuperAdmin(context.supabase, context.userId, "delete workspace");
    const db = (await getOptionalAdminClient()) || context.supabase;
    const { data: ws } = await db
      .from("workspaces")
      .select("id, slug, company_name")
      .eq("id", data.workspaceId)
      .maybeSingle();
    if (!ws) throw new Error("Workspace not found.");
    if (ws.slug.toLowerCase() !== data.confirmationSlug.trim().toLowerCase()) {
      throw new Error(`Confirmation failed: type "${ws.slug}" to permanently delete this workspace.`);
    }

    await writePlatformAuditLog(context.supabase, {
      actorUserId: context.userId,
      actorEmail: email,
      actorRole: "super_admin",
      workspaceId: data.workspaceId,
      category: "workspace",
      action: `Permanently deleted workspace "${ws.company_name}" (${ws.slug})`,
      details: { slug: ws.slug, reason: data.reason || "" },
    });

    const { error } = await db.from("workspaces").delete().eq("id", data.workspaceId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listPlatformUsersAdminFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { listPlatformUsersServer } = await import("./saas.server");
    return listPlatformUsersServer(context.supabase, context.userId);
  });

export const updatePlatformUserAdminFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      input as {
        targetUserId: string;
        accountStatus?: "active" | "suspended";
        suspensionReason?: string;
        platformRole?: PlatformAdminRole | null;
        revokeSessions?: boolean;
      },
  )
  .handler(async ({ context, data }) => {
    const {
      requireSuperAdmin,
      getOptionalAdminClient,
      writePlatformAuditLog,
    } = await import("./saas.server");
    const { email } = await requireSuperAdmin(context.supabase, context.userId, "manage platform user");
    const db = (await getOptionalAdminClient()) || context.supabase;

    if (data.platformRole !== undefined) {
      if (data.platformRole !== "super_admin") {
        // Prevent removing last active Super Admin
        const { count } = await db
          .from("platform_admins")
          .select("user_id", { count: "exact", head: true })
          .eq("role", "super_admin")
          .eq("status", "active")
          .neq("user_id", data.targetUserId);
        if (!count || count < 1) {
          throw new Error("Cannot remove or demote the last active Super Admin.");
        }
      }

      if (data.platformRole === null) {
        await db.from("platform_admins").delete().eq("user_id", data.targetUserId);
      } else {
        await db.from("platform_admins").upsert(
          {
            user_id: data.targetUserId,
            role: data.platformRole,
            status: "active",
            created_by: context.userId,
          },
          { onConflict: "user_id" },
        );
      }
    }

    if (data.accountStatus !== undefined) {
      if (data.accountStatus === "suspended" && data.targetUserId === context.userId) {
        throw new Error("You cannot suspend your own Super Admin account.");
      }
      if (data.accountStatus === "suspended") {
        const { count } = await db
          .from("platform_admins")
          .select("user_id", { count: "exact", head: true })
          .eq("role", "super_admin")
          .eq("status", "active")
          .neq("user_id", data.targetUserId);
        const { data: targetAdmin } = await db
          .from("platform_admins")
          .select("role")
          .eq("user_id", data.targetUserId)
          .maybeSingle();
        if (targetAdmin?.role === "super_admin" && (!count || count < 1)) {
          throw new Error("Cannot suspend the last active Super Admin.");
        }
      }

      await db
        .from("platform_user_profiles")
        .update({
          status: data.accountStatus,
          suspended_at: data.accountStatus === "suspended" ? new Date().toISOString() : null,
          suspension_reason: data.suspensionReason || "",
        })
        .eq("user_id", data.targetUserId);
    }

    if (data.revokeSessions) {
      await db
        .from("platform_user_profiles")
        .update({ session_revoked_after: new Date().toISOString() })
        .eq("user_id", data.targetUserId);
    }

    await writePlatformAuditLog(context.supabase, {
      actorUserId: context.userId,
      actorEmail: email,
      actorRole: "super_admin",
      category: "user",
      action: "Updated platform user account/privileges",
      details: {
        targetUserId: data.targetUserId,
        accountStatus: data.accountStatus,
        platformRole: data.platformRole,
        revokeSessions: Boolean(data.revokeSessions),
      },
    });
    return { ok: true };
  });

export const manageWorkspaceMembershipAdminFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      input as {
        workspaceId: string;
        userId: string;
        action: "assign" | "update_role" | "suspend" | "restore" | "remove";
        role?: Role;
      },
  )
  .handler(async ({ context, data }) => {
    const {
      requireSuperAdmin,
      getOptionalAdminClient,
      writePlatformAuditLog,
    } = await import("./saas.server");
    const { email } = await requireSuperAdmin(
      context.supabase,
      context.userId,
      "manage workspace membership",
    );
    const db = (await getOptionalAdminClient()) || context.supabase;

    const removingAdminPrivilege =
      data.action === "remove" ||
      data.action === "suspend" ||
      (data.action === "update_role" && data.role && data.role !== "admin");

    if (removingAdminPrivilege) {
      const { data: targetMem } = await db
        .from("workspace_memberships")
        .select("role")
        .eq("workspace_id", data.workspaceId)
        .eq("user_id", data.userId)
        .maybeSingle();
      if (targetMem?.role === "admin") {
        const { count } = await db
          .from("workspace_memberships")
          .select("id", { count: "exact", head: true })
          .eq("workspace_id", data.workspaceId)
          .eq("role", "admin")
          .eq("status", "active")
          .neq("user_id", data.userId);
        if (!count || count < 1) {
          throw new Error("Cannot remove or demote the last active Company Admin of a workspace.");
        }
      }
    }

    if (data.action === "assign") {
      const role = data.role || "member";
      await db.from("workspace_memberships").upsert(
        { workspace_id: data.workspaceId, user_id: data.userId, role, status: "active" },
        { onConflict: "workspace_id,user_id" },
      );
      await db.from("user_roles").upsert(
        { workspace_id: data.workspaceId, user_id: data.userId, role },
        { onConflict: "workspace_id,user_id" },
      );
      const { data: prof } = await db
        .from("platform_user_profiles")
        .select("email, full_name")
        .eq("user_id", data.userId)
        .maybeSingle();
      const name = prof?.full_name || prof?.email?.split("@")[0] || "Member";
      const initials = name.replace(/[^a-zA-Z0-9]/g, "").slice(0, 2).toUpperCase() || "US";
      await db.from("members").upsert(
        {
          workspace_id: data.workspaceId,
          user_id: data.userId,
          email: prof?.email || "",
          name,
          role: role === "admin" ? "Company Admin" : role === "manager" ? "Project Manager" : "Team Member",
          initials,
          color: "teal",
          availability: "available",
        },
        { onConflict: "workspace_id,user_id" },
      );
    } else if (data.action === "update_role" && data.role) {
      await db
        .from("workspace_memberships")
        .update({ role: data.role })
        .eq("workspace_id", data.workspaceId)
        .eq("user_id", data.userId);
      await db.from("user_roles").upsert(
        { workspace_id: data.workspaceId, user_id: data.userId, role: data.role },
        { onConflict: "workspace_id,user_id" },
      );
    } else if (data.action === "suspend") {
      await db
        .from("workspace_memberships")
        .update({ status: "suspended" })
        .eq("workspace_id", data.workspaceId)
        .eq("user_id", data.userId);
    } else if (data.action === "restore") {
      await db
        .from("workspace_memberships")
        .update({ status: "active" })
        .eq("workspace_id", data.workspaceId)
        .eq("user_id", data.userId);
    } else if (data.action === "remove") {
      await db
        .from("workspace_memberships")
        .delete()
        .eq("workspace_id", data.workspaceId)
        .eq("user_id", data.userId);
      await db
        .from("user_roles")
        .delete()
        .eq("workspace_id", data.workspaceId)
        .eq("user_id", data.userId);
      await db
        .from("members")
        .delete()
        .eq("workspace_id", data.workspaceId)
        .eq("user_id", data.userId);
    }

    await writePlatformAuditLog(context.supabase, {
      actorUserId: context.userId,
      actorEmail: email,
      actorRole: "super_admin",
      workspaceId: data.workspaceId,
      category: "admin_role",
      action: `Membership ${data.action} for user`,
      details: { targetUserId: data.userId, action: data.action, role: data.role },
    });

    return { ok: true };
  });

export const listPlansAdminFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requirePlatformStaff } = await import("./saas.server");
    await requirePlatformStaff(context.supabase, context.userId, "list plans");
    const { data, error } = await context.supabase
      .from("saas_plans")
      .select("*")
      .order("sort_order");
    if (error) throw new Error(error.message);
    return data || [];
  });

export const upsertPlanAdminFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      input as {
        id: string;
        name: string;
        slug: string;
        description: string;
        monthlyPriceCents: number;
        annualPriceCents: number;
        isActive: boolean;
        isDefault: boolean;
        sortOrder: number;
        maxMembers: number;
        maxProjects: number;
        maxStorageMb: number;
        monthlyAiRequests: number;
        monthlyAiTokens: number;
        aiSpendLimitCents: number;
        entitlements: PlanEntitlements;
      },
  )
  .handler(async ({ context, data }) => {
    const { requireSuperAdmin, writePlatformAuditLog } = await import("./saas.server");
    const { email } = await requireSuperAdmin(context.supabase, context.userId, "save SaaS plan");

    if (data.isDefault) {
      await context.supabase.from("saas_plans").update({ is_default: false }).neq("id", data.id);
    }

    const { error } = await context.supabase.from("saas_plans").upsert({
      id: data.id,
      name: data.name.trim(),
      slug: data.slug.trim().toLowerCase(),
      description: data.description.trim(),
      monthly_price_cents: data.monthlyPriceCents,
      annual_price_cents: data.annualPriceCents,
      is_active: data.isActive,
      is_default: data.isDefault,
      sort_order: data.sortOrder,
      max_members: data.maxMembers,
      max_projects: data.maxProjects,
      max_storage_mb: data.maxStorageMb,
      monthly_ai_requests: data.monthlyAiRequests,
      monthly_ai_tokens: data.monthlyAiTokens,
      ai_spend_limit_cents: data.aiSpendLimitCents,
      entitlements: data.entitlements as unknown as Record<string, never>,
    });
    if (error) throw new Error(error.message);

    await writePlatformAuditLog(context.supabase, {
      actorUserId: context.userId,
      actorEmail: email,
      actorRole: "super_admin",
      category: "subscription",
      action: `Saved SaaS plan "${data.name}"`,
      details: { planId: data.id, maxMembers: data.maxMembers, maxProjects: data.maxProjects },
    });
    return { ok: true };
  });

export const listSubscriptionsAdminFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requirePlatformStaff, getOptionalAdminClient } = await import("./saas.server");
    await requirePlatformStaff(context.supabase, context.userId, "list subscriptions");
    const db = (await getOptionalAdminClient()) || context.supabase;
    const [subsRes, histRes, wsRes, plansRes] = await Promise.all([
      db.from("workspace_subscriptions").select("*").order("updated_at", { ascending: false }),
      db.from("workspace_subscription_history").select("*").order("created_at", { ascending: false }).limit(100),
      db.from("workspaces").select("id, name, company_name, slug, status").neq("status", "deleted"),
      db.from("saas_plans").select("*").order("sort_order"),
    ]);
    return {
      subscriptions: subsRes.data || [],
      history: histRes.data || [],
      workspaces: wsRes.data || [],
      plans: plansRes.data || [],
    };
  });

export const updateSubscriptionAdminFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      input as {
        workspaceId: string;
        planId: string;
        status: SubscriptionStatus;
        billingCycle: BillingCycle;
        paymentStatus: PaymentStatus;
        trialEndsAt?: string | null;
        renewsAt?: string | null;
        reason?: string;
        notes?: string;
      },
  )
  .handler(async ({ context, data }) => {
    const { requireSuperAdmin, getOptionalAdminClient, writePlatformAuditLog } =
      await import("./saas.server");
    const { email } = await requireSuperAdmin(
      context.supabase,
      context.userId,
      "update subscription",
    );
    const db = (await getOptionalAdminClient()) || context.supabase;

    const { data: prev } = await db
      .from("workspace_subscriptions")
      .select("plan_id, status")
      .eq("workspace_id", data.workspaceId)
      .maybeSingle();

    const now = new Date().toISOString();
    const { error } = await db.from("workspace_subscriptions").upsert(
      {
        workspace_id: data.workspaceId,
        plan_id: data.planId,
        status: data.status,
        billing_cycle: data.billingCycle,
        payment_status: data.paymentStatus,
        trial_ends_at: data.trialEndsAt ?? null,
        renews_at: data.renewsAt ?? null,
        canceled_at: data.status === "canceled" ? now : null,
        notes: data.notes || "",
      },
      { onConflict: "workspace_id" },
    );
    if (error) throw new Error(error.message);

    await db
      .from("workspaces")
      .update({
        plan_id: data.planId,
        status: data.status === "trialing" ? "trial" : "active",
      })
      .eq("id", data.workspaceId)
      .in("status", ["active", "trial"]);

    await db.from("workspace_subscription_history").insert({
      workspace_id: data.workspaceId,
      previous_plan_id: prev?.plan_id || null,
      new_plan_id: data.planId,
      previous_status: prev?.status || null,
      new_status: data.status,
      reason: data.reason || "Updated by Super Admin",
      actor_user_id: context.userId,
    });

    await writePlatformAuditLog(context.supabase, {
      actorUserId: context.userId,
      actorEmail: email,
      actorRole: "super_admin",
      workspaceId: data.workspaceId,
      category: "subscription",
      action: `Updated subscription to ${data.planId} (${data.status})`,
      details: { previousPlanId: prev?.plan_id, newPlanId: data.planId, status: data.status },
    });
    return { ok: true };
  });

export const getPlatformAiConfigFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<any> => {
    const { getPlatformAiConfigServer } = await import("./saas.server");
    return getPlatformAiConfigServer(context.supabase, context.userId);
  });

export const savePlatformAiConfigFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      input as {
        ai: PlatformSettingsConfig["ai"];
        secretUpdate?: {
          provider: AiProvider;
          defaultModel: string;
          apiKey: string;
          isActive: boolean;
        };
      },
  )
  .handler(async ({ context, data }) => {
    const {
      requireSuperAdmin,
      loadPlatformSettingsServer,
      savePlatformAiSecretServer,
      writePlatformAuditLog,
    } = await import("./saas.server");
    const { email } = await requireSuperAdmin(context.supabase, context.userId, "save platform AI config");

    const cur = await loadPlatformSettingsServer(context.supabase);
    const next: PlatformSettingsConfig = { ...cur, ai: data.ai };
    const { error } = await context.supabase
      .from("platform_settings")
      .upsert({ id: true, settings: next as unknown as Record<string, never>, updated_by: context.userId });
    if (error) throw new Error(error.message);

    if (data.secretUpdate?.apiKey?.trim()) {
      await savePlatformAiSecretServer(
        context.supabase,
        context.userId,
        data.secretUpdate.provider,
        data.secretUpdate.defaultModel,
        data.secretUpdate.apiKey,
        data.secretUpdate.isActive,
      );
    }

    await writePlatformAuditLog(context.supabase, {
      actorUserId: context.userId,
      actorEmail: email,
      actorRole: "super_admin",
      category: "ai",
      action: "Updated platform AI policies & defaults",
      details: {
        globalAiEnabled: data.ai.globalAiEnabled,
        defaultProvider: data.ai.defaultProvider,
        defaultModel: data.ai.defaultModel,
      },
    });
    return { ok: true };
  });

export const testPlatformAiConnectionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      input as { provider: AiProvider; model: string; apiKey?: string },
  )
  .handler(async ({ context, data }) => {
    const { requireSuperAdmin, getOptionalAdminClient } = await import("./saas.server");
    const { decryptSecretValue } = await import("./saas-crypto.server");
    await requireSuperAdmin(context.supabase, context.userId, "test platform AI connection");

    let key = data.apiKey?.trim() || "";
    if (!key) {
      const db = (await getOptionalAdminClient()) || context.supabase;
      const { data: secretRow } = await db
        .from("platform_ai_secrets")
        .select("encrypted_key")
        .eq("provider", data.provider)
        .maybeSingle();
      if (!secretRow?.encrypted_key) {
        return { ok: false, error: `No platform API key stored for ${data.provider}.` };
      }
      key = decryptSecretValue(secretRow.encrypted_key);
    }

    try {
      const url =
        data.provider === "openrouter"
          ? "https://openrouter.ai/api/v1/chat/completions"
          : data.provider === "gemini"
            ? "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
            : "https://api.openai.com/v1/chat/completions";
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: data.model || (data.provider === "gemini" ? "gemini-2.5-flash" : "gpt-4o-mini"),
          messages: [{ role: "user", content: "Reply OK" }],
          max_tokens: 5,
        }),
      });
      if (!res.ok) {
        const text = await res.text();
        return { ok: false, error: text.slice(0, 180) || `HTTP ${res.status}` };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  });

export const getPlatformAnalyticsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => (input || {}) as { days?: number })
  .handler(async ({ context, data }) => {
    const { getPlatformAnalyticsServer } = await import("./saas.server");
    return getPlatformAnalyticsServer(context.supabase, context.userId, data?.days || 30);
  });

export const listPlatformSupportAdminFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { listSupportTicketsServer } = await import("./saas.server");
    return listSupportTicketsServer(context.supabase, context.userId, { mode: "super_admin" });
  });

export const updatePlatformSupportAdminFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      input as {
        ticketId: string;
        status?: PlatformSupportTicket["status"];
        priority?: PlatformSupportTicket["priority"];
        assignedAdminUserId?: string | null;
        resolutionNotes?: string;
      },
  )
  .handler(async ({ context, data }) => {
    const { requirePlatformStaff, writePlatformAuditLog } = await import("./saas.server");
    const { email, role } = await requirePlatformStaff(
      context.supabase,
      context.userId,
      "update support ticket",
    );
    const patch: Record<string, unknown> = {};
    if (data.status !== undefined) {
      patch["status"] = data.status;
      if (data.status === "resolved" || data.status === "closed") {
        patch["resolved_at"] = new Date().toISOString();
      }
    }
    if (data.priority !== undefined) patch["priority"] = data.priority;
    if (data.assignedAdminUserId !== undefined) patch["assigned_admin_user_id"] = data.assignedAdminUserId;
    if (data.resolutionNotes !== undefined) patch["resolution_notes"] = data.resolutionNotes;

    const { error } = await context.supabase
      .from("platform_support_tickets")
      .update(patch as never)
      .eq("id", data.ticketId);
    if (error) throw new Error(error.message);

    await writePlatformAuditLog(context.supabase, {
      actorUserId: context.userId,
      actorEmail: email,
      actorRole: role,
      category: "support",
      action: `Updated support ticket ${data.ticketId}`,
      details: patch,
    });
    return { ok: true };
  });

export const listAuditLogsAdminFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      (input || {}) as { category?: string; status?: string; workspaceId?: string; limit?: number },
  )
  .handler(async ({ context, data }) => {
    const { requirePlatformStaff, getOptionalAdminClient } = await import("./saas.server");
    await requirePlatformStaff(context.supabase, context.userId, "view audit logs");
    const db = (await getOptionalAdminClient()) || context.supabase;

    let query = db
      .from("platform_audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(data?.limit || 150);

    if (data?.category && data.category !== "all") query = query.eq("category", data.category);
    if (data?.status && data.status !== "all") query = query.eq("status", data.status);
    if (data?.workspaceId && data.workspaceId !== "all") query = query.eq("workspace_id", data.workspaceId);

    const [logsRes, wsRes] = await Promise.all([
      query,
      db.from("workspaces").select("id, company_name"),
    ]);
    if (logsRes.error) throw new Error(logsRes.error.message);
    const wsMap = new Map((wsRes.data || []).map((w) => [w.id, w.company_name]));
    return (logsRes.data || []).map((a) => ({
      id: a.id,
      actorUserId: a.actor_user_id,
      actorEmail: a.actor_email,
      actorRole: a.actor_role,
      workspaceId: a.workspace_id,
      workspaceName: a.workspace_id ? wsMap.get(a.workspace_id) || a.workspace_id : "Platform",
      category: a.category,
      action: a.action,
      status: a.status,
      details: a.details,
      createdAt: a.created_at,
    }));
  });

export const getPlatformSettingsAdminFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requirePlatformStaff, loadPlatformSettingsServer } = await import("./saas.server");
    await requirePlatformStaff(context.supabase, context.userId, "read platform settings");
    return loadPlatformSettingsServer(context.supabase);
  });

export const savePlatformSettingsAdminFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => input as { settings: PlatformSettingsConfig })
  .handler(async ({ context, data }) => {
    const { requireSuperAdmin, writePlatformAuditLog } = await import("./saas.server");
    const { email } = await requireSuperAdmin(
      context.supabase,
      context.userId,
      "save platform settings",
    );
    const { error } = await context.supabase
      .from("platform_settings")
      .upsert({
        id: true,
        settings: data.settings as unknown as Record<string, never>,
        updated_by: context.userId,
      });
    if (error) throw new Error(error.message);

    await writePlatformAuditLog(context.supabase, {
      actorUserId: context.userId,
      actorEmail: email,
      actorRole: "super_admin",
      category: "security",
      action: "Updated global platform settings & policies",
      details: {
        maintenanceMode: data.settings.policies.maintenanceMode,
        allowSelfServeWorkspaces: data.settings.policies.allowSelfServeWorkspaces,
        globalAiEnabled: data.settings.ai.globalAiEnabled,
      },
    });
    return { ok: true };
  });

export const startSupportAccessFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      input as {
        workspaceId: string;
        reason: string;
        durationMinutes?: number;
        ticketId?: string | null;
      },
  )
  .handler(async ({ context, data }) => {
    const {
      requireSuperAdmin,
      loadPlatformSettingsServer,
      checkRateLimit,
      writePlatformAuditLog,
    } = await import("./saas.server");
    checkRateLimit(`support-access:${context.userId}`, 10, 60_000);
    const { email } = await requireSuperAdmin(
      context.supabase,
      context.userId,
      "start audited support access",
    );
    if (!data.reason?.trim() || data.reason.trim().length < 8) {
      throw new Error("A clear support reason (at least 8 characters) is required for audited access.");
    }

    const ps = await loadPlatformSettingsServer(context.supabase);
    const maxMins = ps.policies.supportAccessMaxMinutes || 60;
    const mins = Math.min(maxMins, Math.max(10, data.durationMinutes || 30));
    const expiresAt = new Date(Date.now() + mins * 60_000).toISOString();

    // Revoke any previous open support sessions for this workspace+admin
    await context.supabase
      .from("support_access_sessions")
      .update({ status: "revoked", revoked_at: new Date().toISOString() })
      .eq("workspace_id", data.workspaceId)
      .eq("super_admin_user_id", context.userId)
      .eq("status", "active");

    const { data: session, error } = await context.supabase
      .from("support_access_sessions")
      .insert({
        workspace_id: data.workspaceId,
        super_admin_user_id: context.userId,
        reason: data.reason.trim(),
        ticket_id: data.ticketId ?? null,
        status: "active",
        expires_at: expiresAt,
      })
      .select("*")
      .single();
    if (error || !session) throw new Error(error?.message || "Failed to start support session.");

    await writePlatformAuditLog(context.supabase, {
      actorUserId: context.userId,
      actorEmail: email,
      actorRole: "super_admin",
      workspaceId: data.workspaceId,
      category: "support_access",
      action: `Started time-limited support access (${mins} min)`,
      details: { sessionId: session.id, reason: data.reason.trim(), ticketId: data.ticketId },
    });

    return session;
  });

export const revokeSupportAccessFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => input as { sessionId?: string; workspaceId: string })
  .handler(async ({ context, data }) => {
    const { requireSuperAdmin, writePlatformAuditLog } = await import("./saas.server");
    const { email } = await requireSuperAdmin(
      context.supabase,
      context.userId,
      "revoke support access",
    );
    let q = context.supabase
      .from("support_access_sessions")
      .update({ status: "revoked", revoked_at: new Date().toISOString() })
      .eq("workspace_id", data.workspaceId)
      .eq("status", "active");
    if (data.sessionId) q = q.eq("id", data.sessionId);
    const { error } = await q;
    if (error) throw new Error(error.message);

    await writePlatformAuditLog(context.supabase, {
      actorUserId: context.userId,
      actorEmail: email,
      actorRole: "super_admin",
      workspaceId: data.workspaceId,
      category: "support_access",
      action: "Ended support access session",
      details: { sessionId: data.sessionId || "all" },
    });
    return { ok: true };
  });

export const fetchImageAsDataUrlFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => input as { url: string })
  .handler(async ({ data }): Promise<{ dataUrl: string }> => {
    const raw = (data?.url || "").trim();
    const parsed = new URL(raw);
    if (!["http:", "https:"].includes(parsed.protocol)) {
      throw new Error("Only http and https image URLs are supported.");
    }
    const host = parsed.hostname.toLowerCase();
    const m172 = host.match(/^172\.(\d+)\./);
    if (
      host === "localhost" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host === "0.0.0.0" ||
      host === "::1" ||
      /^(10\.|192\.168\.|169\.254\.|127\.)/.test(host) ||
      (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31)
    ) {
      throw new Error("Private network URLs are blocked.");
    }

    const res = await fetch(parsed.toString(), {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; AskivoLogoFetcher/1.0)",
        Accept: "image/*,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(8000),
      redirect: "follow",
    });
    if (!res.ok) {
      throw new Error(`Could not fetch image (HTTP ${res.status}).`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > 4 * 1024 * 1024) {
      throw new Error("Remote image exceeds 4 MB limit.");
    }
    const headerType = res.headers.get("content-type")?.split(";")[0]?.trim() || "";
    const mime = headerType.startsWith("image/") ? headerType : "image/png";
    return { dataUrl: `data:${mime};base64,${buf.toString("base64")}` };
  });
