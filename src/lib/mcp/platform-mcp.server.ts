import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import {
  checkRateLimit,
  createWorkspaceInvitationServer,
  getOptionalAdminClient,
  getPlatformAdminRole,
  getPlatformOverviewServer,
  getWorkspaceAdminDetailServer,
  listWorkspacesAdminServer,
  loadPlatformSettingsServer,
  provisionWorkspaceServer,
  requireSuperAdmin,
  writePlatformAuditLog,
} from "@/lib/saas.server";
import type { PlatformMcpTokenRecord, PlatformSettingsConfig } from "@/lib/saas-types";

type SbClient = SupabaseClient<Database>;

function generateToken(byteLength = 24): string {
  return randomBytes(byteLength).toString("hex");
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function savePlatformSettingsRow(db: SbClient, next: PlatformSettingsConfig) {
  const { error } = await db
    .from("platform_settings")
    .upsert({ id: true, settings: next as unknown as Json, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

export async function listPlatformMcpTokensServer(
  sb: SbClient,
  userId: string,
): Promise<{ tokens: Omit<PlatformMcpTokenRecord, "tokenHash">[] }> {
  await requireSuperAdmin(sb, userId, "list platform MCP tokens");
  const db = (await getOptionalAdminClient()) || sb;
  const ps = await loadPlatformSettingsServer(db);
  const tokens = (ps.platformMcpTokens ?? []).map(({ tokenHash: _h, ...rest }) => rest);
  return { tokens };
}

export async function createPlatformMcpTokenServer(
  sb: SbClient,
  userId: string,
  input: { label: string; expiresInDays?: number | null },
): Promise<{ token: Omit<PlatformMcpTokenRecord, "tokenHash">; rawToken: string }> {
  const { email } = await requireSuperAdmin(sb, userId, "create platform MCP token");
  const label = input.label.trim();
  if (label.length < 2) throw new Error("Token label must be at least 2 characters.");

  const rawToken = `askivo_pmcp_${generateToken(24)}`;
  const record: PlatformMcpTokenRecord = {
    id: crypto.randomUUID(),
    userId,
    label,
    tokenPrefix: rawToken.slice(0, 19),
    tokenHash: sha256Hex(rawToken),
    status: "active",
    expiresAt:
      input.expiresInDays && input.expiresInDays > 0
        ? new Date(Date.now() + input.expiresInDays * 86_400_000).toISOString()
        : null,
    lastUsedAt: null,
    createdAt: new Date().toISOString(),
  };

  const db = (await getOptionalAdminClient()) || sb;
  const ps = await loadPlatformSettingsServer(db);
  const next: PlatformSettingsConfig = {
    ...ps,
    platformMcpTokens: [record, ...(ps.platformMcpTokens ?? [])],
  };
  await savePlatformSettingsRow(db, next);

  await writePlatformAuditLog(db, {
    actorUserId: userId,
    actorEmail: email,
    actorRole: "super_admin",
    category: "platform_mcp",
    action: `Created Platform MCP token "${label}"`,
    details: { tokenId: record.id },
  });

  const { tokenHash: _h, ...safe } = record;
  return { token: safe, rawToken };
}

export async function revokePlatformMcpTokenServer(
  sb: SbClient,
  userId: string,
  tokenId: string,
): Promise<{ ok: boolean }> {
  const { email } = await requireSuperAdmin(sb, userId, "revoke platform MCP token");
  const db = (await getOptionalAdminClient()) || sb;
  const ps = await loadPlatformSettingsServer(db);
  const nextTokens = (ps.platformMcpTokens ?? []).map((t) =>
    t.id === tokenId ? { ...t, status: "revoked" as const } : t,
  );
  await savePlatformSettingsRow(db, { ...ps, platformMcpTokens: nextTokens });

  await writePlatformAuditLog(db, {
    actorUserId: userId,
    actorEmail: email,
    actorRole: "super_admin",
    category: "platform_mcp",
    action: "Revoked Platform MCP token",
    details: { tokenId },
  });
  return { ok: true };
}

export interface ResolvedPlatformMcpContext {
  sb: SbClient;
  userId: string;
  email: string;
  tokenId: string;
  clientName: string;
}

export async function resolvePlatformMcpContextFromBearer(
  rawToken: string,
  clientName = "mcp",
): Promise<ResolvedPlatformMcpContext> {
  const token = rawToken.trim();
  if (!token.startsWith("askivo_pmcp_")) {
    throw new Error("Invalid Askivo Platform MCP token format (expected askivo_pmcp_...).");
  }
  const adminSb = await getOptionalAdminClient();
  if (!adminSb) {
    throw new Error("Server admin client is unavailable for Platform MCP token verification.");
  }

  const hash = sha256Hex(token);
  const ps = await loadPlatformSettingsServer(adminSb);
  const match = (ps.platformMcpTokens ?? []).find((t) => t.tokenHash === hash);
  if (!match || match.status !== "active") {
    throw new Error("Invalid or revoked Platform MCP token.");
  }
  if (match.expiresAt && new Date(match.expiresAt).getTime() <= Date.now()) {
    throw new Error("Platform MCP token has expired.");
  }

  checkRateLimit(`pmcp:${match.id}`, 60, 60_000);

  const adminRole = await getPlatformAdminRole(adminSb, match.userId);
  if (adminRole.role !== "super_admin") {
    throw new Error("Access denied: token owner is no longer an active Super Admin.");
  }
  const { data: prof } = await adminSb
    .from("platform_user_profiles")
    .select("email")
    .eq("user_id", match.userId)
    .maybeSingle();

  // Best-effort lastUsedAt update
  const updatedTokens = (ps.platformMcpTokens ?? []).map((t) =>
    t.id === match.id ? { ...t, lastUsedAt: new Date().toISOString() } : t,
  );
  void savePlatformSettingsRow(adminSb, { ...ps, platformMcpTokens: updatedTokens });

  return {
    sb: adminSb,
    userId: match.userId,
    email: prof?.email || "super-admin",
    tokenId: match.id,
    clientName,
  };
}

interface PlatformToolDef {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
  execute: (ctx: ResolvedPlatformMcpContext, args: Record<string, unknown>) => Promise<unknown>;
}

const PLATFORM_MCP_TOOLS: PlatformToolDef[] = [
  {
    name: "get_my_permissions",
    description: "Verify Super Admin identity and list available Platform MCP tools.",
    inputSchema: { type: "object", properties: {} },
    execute: async (ctx) => ({
      role: "super_admin",
      email: ctx.email,
      userId: ctx.userId,
      tools: PLATFORM_MCP_TOOLS.map((t) => t.name),
    }),
  },
  {
    name: "get_platform_overview",
    description: "Get live Askivo platform metrics: tenants, active/trial/suspended counts, members, AI usage.",
    inputSchema: { type: "object", properties: {} },
    execute: async (ctx) => await getPlatformOverviewServer(ctx.sb, ctx.userId),
  },
  {
    name: "list_platform_workspaces",
    description: "List all tenant company workspaces with plan, status, member count, and project count.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        status: { type: "string" },
      },
    },
    execute: async (ctx, args) => {
      const list = await listWorkspacesAdminServer(ctx.sb, ctx.userId);
      const q = String(args["query"] || "").trim().toLowerCase();
      const st = String(args["status"] || "").trim().toLowerCase();
      const filtered = list.filter(
        (w) =>
          (!st || w.workspace.status.toLowerCase() === st) &&
          (!q ||
            w.workspace.companyName.toLowerCase().includes(q) ||
            w.workspace.slug.toLowerCase().includes(q) ||
            w.workspace.id.toLowerCase().includes(q)),
      );
      return { count: filtered.length, workspaces: filtered };
    },
  },
  {
    name: "get_workspace_details",
    description: "Inspect a tenant workspace's members, invitations, subscription, limits, and audit logs.",
    inputSchema: {
      type: "object",
      properties: { workspaceId: { type: "string" } },
      required: ["workspaceId"],
    },
    execute: async (ctx, args) =>
      await getWorkspaceAdminDetailServer(ctx.sb, ctx.userId, String(args["workspaceId"])),
  },
  {
    name: "list_platform_support_tickets",
    description: "List customer support escalation tickets across all tenant workspaces.",
    inputSchema: {
      type: "object",
      properties: { status: { type: "string" } },
    },
    execute: async (ctx, args) => {
      const st = String(args["status"] || "").trim().toLowerCase();
      let q = ctx.sb
        .from("platform_support_tickets")
        .select("*")
        .order("updated_at", { ascending: false })
        .limit(50);
      if (st) q = q.eq("status", st);
      const { data: tickets, error } = await q;
      if (error) throw new Error(error.message);
      return { count: (tickets ?? []).length, tickets: tickets ?? [] };
    },
  },
  {
    name: "reply_support_ticket",
    description: "Send a Platform Support reply on a tenant support ticket.",
    inputSchema: {
      type: "object",
      properties: {
        ticketId: { type: "string" },
        body: { type: "string" },
      },
      required: ["ticketId", "body"],
    },
    execute: async (ctx, args) => {
      const ticketId = String(args["ticketId"]);
      const body = String(args["body"] || "").trim();
      if (!body) throw new Error("Reply body is required.");
      const { data: ticket, error: tErr } = await ctx.sb
        .from("platform_support_tickets")
        .select("id, workspace_id")
        .eq("id", ticketId)
        .maybeSingle();
      if (tErr || !ticket) throw new Error("Support ticket not found.");
      const { error } = await ctx.sb.from("platform_support_messages").insert({
        ticket_id: ticketId,
        workspace_id: ticket.workspace_id,
        sender_user_id: ctx.userId,
        sender_name: ctx.email,
        sender_role: "super_admin",
        body,
      });
      if (error) throw new Error(error.message);
      return { sent: true, ticketId };
    },
  },
  {
    name: "update_support_ticket_status",
    description: "Update a support ticket's status and resolution notes.",
    inputSchema: {
      type: "object",
      properties: {
        ticketId: { type: "string" },
        status: {
          type: "string",
          enum: ["open", "in_progress", "waiting_on_customer", "resolved", "closed"],
        },
        resolutionNotes: { type: "string" },
      },
      required: ["ticketId", "status"],
    },
    execute: async (ctx, args) => {
      const ticketId = String(args["ticketId"]);
      const status = String(args["status"]);
      const patch: Record<string, unknown> = { status };
      if (typeof args["resolutionNotes"] === "string") {
        patch["resolution_notes"] = args["resolutionNotes"];
      }
      if (status === "resolved" || status === "closed") {
        patch["resolved_at"] = new Date().toISOString();
      }
      const { error } = await ctx.sb
        .from("platform_support_tickets")
        .update(patch as never)
        .eq("id", ticketId);
      if (error) throw new Error(error.message);
      return { updated: true, ticketId, status };
    },
  },
  {
    name: "list_platform_audit_logs",
    description: "List recent Platform Audit Logs across Askivo.",
    inputSchema: { type: "object", properties: {} },
    execute: async (ctx) => {
      const { data, error } = await ctx.sb
        .from("platform_audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(40);
      if (error) throw new Error(error.message);
      return { count: (data ?? []).length, logs: data ?? [] };
    },
  },
  {
    name: "create_workspace",
    description: "Create a new tenant company workspace and invite its Company Admin (requires confirm: true).",
    inputSchema: {
      type: "object",
      properties: {
        companyName: { type: "string" },
        slug: { type: "string" },
        planId: { type: "string" },
        adminName: { type: "string" },
        adminEmail: { type: "string" },
        confirm: { type: "boolean" },
      },
      required: ["companyName", "slug", "planId", "adminName", "adminEmail", "confirm"],
    },
    execute: async (ctx, args) => {
      if (args["confirm"] !== true) {
        throw new Error("Confirmation required: pass confirm: true to create a workspace.");
      }
      const companyName = String(args["companyName"]);
      return await provisionWorkspaceServer(ctx.sb, ctx.userId, "https://askivo.in", {
        companyName,
        workspaceName: `${companyName} Workspace`,
        slug: String(args["slug"]),
        planId: String(args["planId"]),
        adminName: String(args["adminName"]),
        adminEmail: String(args["adminEmail"]),
      });
    },
  },
  {
    name: "invite_workspace_member",
    description: "Invite a user (admin, manager, or member) to any tenant workspace.",
    inputSchema: {
      type: "object",
      properties: {
        workspaceId: { type: "string" },
        email: { type: "string" },
        name: { type: "string" },
        role: { type: "string", enum: ["admin", "manager", "member"] },
      },
      required: ["workspaceId", "email", "name", "role"],
    },
    execute: async (ctx, args) => {
      return await createWorkspaceInvitationServer(ctx.sb, ctx.userId, "https://askivo.in", {
        workspaceId: String(args["workspaceId"]),
        email: String(args["email"]),
        name: String(args["name"]),
        role: String(args["role"]) as "admin" | "manager" | "member",
        sendEmail: true,
      });
    },
  },
];

export function listPlatformMcpTools() {
  return PLATFORM_MCP_TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: t.inputSchema,
  }));
}

export async function callPlatformMcpTool(
  ctx: ResolvedPlatformMcpContext,
  toolName: string,
  args: Record<string, unknown> = {},
) {
  const def = PLATFORM_MCP_TOOLS.find((t) => t.name === toolName);
  if (!def) throw new Error(`Unknown Platform MCP tool: ${toolName}`);
  const result = await def.execute(ctx, args);
  await writePlatformAuditLog(ctx.sb, {
    actorUserId: ctx.userId,
    actorEmail: ctx.email,
    actorRole: "super_admin",
    category: "platform_mcp",
    action: `MCP tool: ${toolName}`,
    details: { client: ctx.clientName, tokenId: ctx.tokenId },
  });
  return result;
}

export function buildPlatformMcpOpenApiSpec(origin: string) {
  const paths: Record<string, unknown> = {};
  for (const t of PLATFORM_MCP_TOOLS) {
    paths[`/api/mcp/platform?tool=${t.name}`] = {
      post: {
        operationId: t.name,
        summary: t.description,
        requestBody: {
          required: true,
          content: {
            "application/json": { schema: t.inputSchema },
          },
        },
        responses: {
          "200": { description: "Successful tool execution" },
          "401": { description: "Unauthorized" },
        },
      },
    };
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "Askivo Super Admin Platform MCP",
      version: "1.0.0",
      description: "Super Admin platform-wide control tools for Antigravity and ChatGPT.",
    },
    servers: [{ url: origin }],
    components: {
      securitySchemes: { bearerAuth: { type: "http", scheme: "bearer" } },
    },
    security: [{ bearerAuth: [] }],
    paths,
  };
}
