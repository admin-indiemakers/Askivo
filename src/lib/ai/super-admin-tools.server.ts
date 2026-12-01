import type { SupabaseClient } from "@supabase/supabase-js";
import { tool } from "ai";
import { z } from "zod";
import type { Database, Json } from "@/integrations/supabase/types";
import {
  getPlatformAnalyticsServer,
  getPlatformOverviewServer,
  listWorkspacesAdminServer,
  writePlatformAuditLog,
} from "@/lib/saas.server";

type SbClient = SupabaseClient<Database>;

function cleanOptionalString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();
  if (lower === "null" || lower === "undefined" || lower === "none" || lower === "n/a") {
    return undefined;
  }
  return trimmed;
}

function isBlockedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === "localhost" ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    h === "127.0.0.1" ||
    h === "::1" ||
    h === "0.0.0.0"
  ) {
    return true;
  }
  if (/^(10\.|192\.168\.|169\.254\.|127\.)/.test(h)) return true;
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  return false;
}

function extractMetaTag(html: string, key: string): string | null {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(`<meta[^>]+(?:name|property)=["']${escaped}["'][^>]+content=["']([^"']+)["']`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']${escaped}["']`, "i"),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) return m[1].trim();
  }
  return null;
}

function resolveAbsoluteUrl(baseUrl: string, maybeRelative: string | null): string | null {
  if (!maybeRelative) return null;
  try {
    return new URL(maybeRelative, baseUrl).toString();
  } catch {
    return null;
  }
}

async function fetchWebsiteSnapshot(rawUrl: string) {
  const normalized = /^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`;
  const parsed = new URL(normalized);
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Only http and https URLs are supported.");
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new Error("Local or private network URLs are blocked.");
  }

  const res = await fetch(parsed.toString(), {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; AskivoPlatformAI/1.0)",
      Accept: "text/html,application/xhtml+xml",
    },
    signal: AbortSignal.timeout(8000),
    redirect: "follow",
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText}`);
  }
  const html = await res.text();
  const finalUrl = res.url || parsed.toString();

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch?.[1]?.replace(/\s+/g, " ").trim() || null;
  const siteName = extractMetaTag(html, "og:site_name");
  const description =
    extractMetaTag(html, "description") ||
    extractMetaTag(html, "og:description") ||
    extractMetaTag(html, "twitter:description");
  const ogImage = resolveAbsoluteUrl(finalUrl, extractMetaTag(html, "og:image"));
  const iconMatch = html.match(
    /<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]+href=["']([^"']+)["']/i,
  );
  const iconUrl = resolveAbsoluteUrl(finalUrl, iconMatch?.[1] || "/favicon.ico");
  const emails = Array.from(
    new Set(
      (html.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || []).filter(
        (e) => !/\.(png|jpg|jpeg|svg|webp|css|js)$/i.test(e),
      ),
    ),
  ).slice(0, 5);

  const visibleText = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 4000);

  return {
    url: finalUrl,
    title,
    siteName,
    description,
    ogImage,
    iconUrl,
    emails,
    visibleText,
  };
}

async function recordPendingSuperAdminProposal(
  sb: SbClient,
  userId: string,
  threadId: string,
  toolName: string,
  summary: string,
  input: Record<string, unknown>,
): Promise<string | null> {
  const { data } = await sb
    .from("ai_actions")
    .insert({
      workspace_id: "ws-platform",
      user_id: userId,
      member_id: null,
      thread_id: threadId,
      tool: toolName,
      status: "pending",
      summary,
      input: input as Json,
      result: null,
    })
    .select("id")
    .single();
  return data?.id ?? null;
}

export function buildSuperAdminTools(sb: SbClient, userId: string, threadId: string) {
  return {
    list_platform_workspaces: tool({
      description:
        "List all company workspaces on the Askivo platform with status, plan, member count, project count, and 30-day AI usage. Does NOT expose private company task/project content.",
      inputSchema: z.object({
        status: z.enum(["all", "active", "trial", "suspended", "archived"]).nullish(),
      }),
      execute: async ({ status }) => {
        const items = await listWorkspacesAdminServer(sb, userId);
        const filtered =
          status && status !== "all"
            ? items.filter((i) => i.workspace.status === status)
            : items;
        return filtered.map((i) => ({
          workspaceId: i.workspace.id,
          companyName: i.workspace.companyName,
          slug: i.workspace.slug,
          status: i.workspace.status,
          plan: i.plan?.name || i.workspace.planId || "free",
          subscriptionStatus: i.subscription?.status || "active",
          members: i.memberCount,
          projects: i.projectCount,
          aiRequests30d: i.aiRequests30d,
          aiTokens30d: i.aiTokens30d,
        }));
      },
    }),

    workspaces_approaching_limits: tool({
      description:
        "Find company workspaces that are at >=75% of their member, project, or monthly AI request limits.",
      inputSchema: z.object({}),
      execute: async () => {
        const ov = await getPlatformOverviewServer(sb, userId, 30);
        return {
          count: ov.companiesApproachingLimits.length,
          companies: ov.companiesApproachingLimits,
        };
      },
    }),

    expired_subscriptions: tool({
      description: "List company workspaces with expired, canceled, or past-due subscriptions.",
      inputSchema: z.object({}),
      execute: async () => {
        const items = await listWorkspacesAdminServer(sb, userId);
        return items
          .filter(
            (i) =>
              i.subscription &&
              ["expired", "past_due", "canceled"].includes(i.subscription.status),
          )
          .map((i) => ({
            workspaceId: i.workspace.id,
            companyName: i.workspace.companyName,
            slug: i.workspace.slug,
            plan: i.plan?.name || i.subscription?.planId,
            subscriptionStatus: i.subscription?.status,
            paymentStatus: i.subscription?.paymentStatus,
          }));
      },
    }),

    platform_usage_report: tool({
      description:
        "Generate a platform-wide usage and analytics summary (workspace counts, active users, AI usage by workspace/provider, error rate, storage consumption).",
      inputSchema: z.object({
        days: z.number().int().min(1).max(90).nullish(),
      }),
      execute: async ({ days }) => {
        const analytics = await getPlatformAnalyticsServer(sb, userId, days || 30);
        return {
          summary: analytics.summary,
          topAiWorkspaces: analytics.aiByWorkspace.slice(0, 10),
          aiByModel: analytics.aiByModel,
          subscriptionBreakdown: analytics.subscriptionBreakdown,
          featureAdoption: analytics.featureAdoption,
        };
      },
    }),

    lookup_company_website: tool({
      description:
        "Fetch and inspect a public company website URL (from a screenshot or user message) to extract the company name, industry, description, contact email, logo/icon, and page content before creating a workspace.",
      inputSchema: z.object({
        url: z.string().min(3).describe("Website domain or URL, e.g. asimovx.com or https://asimovx.com"),
      }),
      execute: async ({ url }) => {
        try {
          return await fetchWebsiteSnapshot(url);
        } catch (err) {
          return {
            url,
            error: err instanceof Error ? err.message : "Failed to fetch website",
          };
        }
      },
    }),

    propose_create_workspace: tool({
      description:
        "Propose creating and provisioning a new company workspace with an invited Company Admin. Always requires explicit Super Admin confirmation before executing. Only call this once companyName, slug, valid planId (free/starter/pro/business/enterprise), adminName, and adminEmail are all known. Omit unknown optional fields instead of passing 'null'.",
      inputSchema: z.object({
        companyName: z.string().min(2),
        workspaceName: z.string().nullish(),
        slug: z.string().min(2),
        planId: z.string().min(1).describe("Valid plan ID: free, starter, pro, business, or enterprise"),
        adminName: z.string().min(1),
        adminEmail: z.string().email(),
        industry: z.string().nullish(),
        description: z.string().nullish(),
        companyEmail: z.string().nullish(),
        country: z.string().nullish(),
        timezone: z.string().nullish(),
        logoUrl: z.string().nullish(),
      }),
      execute: async (input) => {
        const companyName = cleanOptionalString(input.companyName) || input.companyName.trim();
        const rawPlanId = cleanOptionalString(input.planId)?.toLowerCase();
        const { data: plans } = await sb.from("saas_plans").select("id, name");
        const validPlanIds = (plans ?? []).map((p) => p.id);
        const allowedPlans = validPlanIds.length > 0 ? validPlanIds : ["free", "starter", "pro", "business", "enterprise"];

        if (!rawPlanId || !allowedPlans.includes(rawPlanId)) {
          return {
            requiresConfirmation: false,
            error: `A valid planId is required before proposing workspace creation. Ask the user to pick one of: ${allowedPlans.join(", ")}.`,
            validPlans: allowedPlans,
          };
        }

        const workspaceName = cleanOptionalString(input.workspaceName) || `${companyName} Workspace`;
        const industry = cleanOptionalString(input.industry);
        const description = cleanOptionalString(input.description);
        const companyEmail = cleanOptionalString(input.companyEmail);
        const country = cleanOptionalString(input.country);
        const timezone = cleanOptionalString(input.timezone);
        const logoUrl = cleanOptionalString(input.logoUrl);

        const sanitizedInput: Record<string, string> = {
          companyName,
          workspaceName,
          slug: input.slug.trim().toLowerCase(),
          planId: rawPlanId,
          adminName: input.adminName.trim(),
          adminEmail: input.adminEmail.trim(),
          ...(industry ? { industry } : {}),
          ...(description ? { description } : {}),
          ...(companyEmail ? { companyEmail } : {}),
          ...(country ? { country } : {}),
          ...(timezone ? { timezone } : {}),
          ...(logoUrl ? { logoUrl } : {}),
        };

        const summary = `Create company workspace "${companyName}" (${sanitizedInput["slug"]}) on "${rawPlanId}" plan and invite admin ${sanitizedInput["adminEmail"]}`;
        const actionId = await recordPendingSuperAdminProposal(
          sb,
          userId,
          threadId,
          "sa_create_workspace",
          summary,
          sanitizedInput,
        );
        await writePlatformAuditLog(sb, {
          actorUserId: userId,
          actorRole: "super_admin",
          category: "workspace",
          action: `Proposed workspace creation via AI: ${companyName}`,
          details: { slug: sanitizedInput["slug"], planId: rawPlanId, adminEmail: sanitizedInput["adminEmail"] },
        });
        return {
          requiresConfirmation: true,
          actionId,
          tool: "sa_create_workspace",
          summary,
          input: sanitizedInput,
        };
      },
    }),

    propose_invite_workspace_members: tool({
      description:
        "Propose inviting one or more members (with roles: admin, manager, or member) to a company workspace. Always requires explicit Super Admin confirmation before sending invitations.",
      inputSchema: z.object({
        workspaceId: z.string().min(2).describe("Target workspace ID, e.g. ws-3f9fd54796"),
        companyName: z.string().nullish(),
        members: z
          .array(
            z.object({
              name: z.string().min(1),
              email: z.string().email(),
              role: z.enum(["admin", "manager", "member"]).default("member"),
              jobTitle: z.string().nullish(),
            }),
          )
          .min(1)
          .max(25),
      }),
      execute: async (input) => {
        const companyLabel = cleanOptionalString(input.companyName) || input.workspaceId;
        const cleanMembers = input.members.map((m) => {
          const jt = cleanOptionalString(m.jobTitle);
          return {
            name: m.name.trim(),
            email: m.email.trim().toLowerCase(),
            role: m.role,
            ...(jt ? { jobTitle: jt } : {}),
          };
        });
        const sanitizedInput = {
          workspaceId: input.workspaceId.trim(),
          companyName: companyLabel,
          members: cleanMembers,
        };
        const summary = `Invite ${cleanMembers.length} member(s) to "${companyLabel}" (${cleanMembers.map((m) => `${m.name}: ${m.role}`).join(", ")})`;
        const actionId = await recordPendingSuperAdminProposal(
          sb,
          userId,
          threadId,
          "sa_invite_members",
          summary,
          sanitizedInput,
        );
        await writePlatformAuditLog(sb, {
          actorUserId: userId,
          actorRole: "super_admin",
          workspaceId: sanitizedInput.workspaceId,
          category: "user",
          action: `Proposed inviting ${cleanMembers.length} member(s) via AI`,
          details: { members: cleanMembers.map((m) => ({ email: m.email, role: m.role })) },
        });
        return {
          requiresConfirmation: true,
          actionId,
          tool: "sa_invite_members",
          summary,
          input: sanitizedInput,
        };
      },
    }),

    check_proposal_status: tool({
      description:
        "Check the live status (pending, applied, failed, cancelled) of a Super Admin proposal by actionId, or list recent proposals in this thread. Use this before telling the user whether a proposal is still pending.",
      inputSchema: z.object({
        actionId: z.string().nullish(),
      }),
      execute: async ({ actionId }) => {
        const cleanId = cleanOptionalString(actionId);
        let q = sb
          .from("ai_actions")
          .select("id, tool, status, summary, result, created_at")
          .eq("workspace_id", "ws-platform")
          .order("created_at", { ascending: false })
          .limit(5);
        if (cleanId) {
          q = q.eq("id", cleanId);
        } else {
          q = q.eq("thread_id", threadId);
        }
        const { data, error } = await q;
        if (error) return { error: error.message };
        return { proposals: data ?? [] };
      },
    }),

    propose_assign_plan: tool({
      description:
        "Propose assigning or upgrading/downgrading a SaaS subscription plan for a company workspace. Requires confirmation.",
      inputSchema: z.object({
        workspaceId: z.string(),
        companyName: z.string().nullish(),
        planId: z.string().describe("Plan ID e.g. free, starter, pro, business, enterprise"),
      }),
      execute: async (input) => {
        const summary = `Assign plan "${input.planId}" to ${input.companyName || input.workspaceId}`;
        const actionId = await recordPendingSuperAdminProposal(
          sb,
          userId,
          threadId,
          "sa_assign_plan",
          summary,
          input,
        );
        return {
          requiresConfirmation: true,
          actionId,
          tool: "sa_assign_plan",
          summary,
          input,
        };
      },
    }),

    propose_toggle_workspace_feature: tool({
      description:
        "Propose enabling or disabling a platform module/feature override for a company workspace (e.g. salesCrm, testing, githubIntegration, reports). Requires confirmation.",
      inputSchema: z.object({
        workspaceId: z.string(),
        companyName: z.string().nullish(),
        feature: z.enum([
          "projects",
          "tasks",
          "team",
          "salesCrm",
          "testing",
          "githubIntegration",
          "calendar",
          "timeline",
          "reports",
          "documents",
          "notes",
          "notifications",
          "aiAssistant",
          "voiceAssistant",
          "callAgent",
        ]),
        enabled: z.boolean(),
      }),
      execute: async (input) => {
        const summary = `${input.enabled ? "Enable" : "Disable"} ${input.feature} for ${input.companyName || input.workspaceId}`;
        const actionId = await recordPendingSuperAdminProposal(
          sb,
          userId,
          threadId,
          "sa_toggle_feature",
          summary,
          input,
        );
        return {
          requiresConfirmation: true,
          actionId,
          tool: "sa_toggle_feature",
          summary,
          input,
        };
      },
    }),

    propose_workspace_status: tool({
      description:
        "Propose suspending, reactivating, or archiving a company workspace. Requires explicit Super Admin confirmation.",
      inputSchema: z.object({
        workspaceId: z.string(),
        companyName: z.string().nullish(),
        status: z.enum(["active", "suspended", "archived"]),
        reason: z.string().nullish(),
      }),
      execute: async (input) => {
        const summary = `Set workspace ${input.companyName || input.workspaceId} status to "${input.status}"`;
        const actionId = await recordPendingSuperAdminProposal(
          sb,
          userId,
          threadId,
          "sa_set_workspace_status",
          summary,
          input,
        );
        return {
          requiresConfirmation: true,
          actionId,
          tool: "sa_set_workspace_status",
          summary,
          input,
        };
      },
    }),
  };
}
