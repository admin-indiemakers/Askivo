import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import {
  checkRateLimit,
  getOptionalAdminClient,
  isMissingMultiTenantSchema,
  resolveWorkspaceAuthorization,
} from "@/lib/saas.server";
import {
  DEFAULT_WORKSPACE_MCP,
  resolveProjectPermissions,
  type WorkspaceMcpSettings,
  type WorkspaceSettings,
} from "@/lib/workspace-settings";
import { loadWorkspaceSettingsServer } from "@/lib/workspace-settings.server";
import {
  canEditCrmDeal,
  canEditTask,
  canManage,
} from "@/lib/permissions";
import { toMember, toProject, toTask, type Role } from "@/lib/db-map";
import type { Status, TestingAttachment } from "@/lib/types";
import { persistImageToStorageIfPossible } from "@/lib/ai/agent.server";
import {
  addTeamMember,
  createTask,
  deleteMember,
  listCalendarEventsOp,
  resolveContext,
  scheduleMeetingOp,
  updateProjectOp,
  updateTask,
  type OpsContext,
} from "@/lib/ai/workspace-ops";
import {
  createCrmDealOp,
  loadCrmSnapshot,
  updateCrmDealOp,
} from "@/lib/ai/crm-ops";
import {
  createTestingIssueOp,
  loadTestingSnapshot,
  updateTestingIssueOp,
} from "@/lib/ai/testing-ops";
import {
  nextTestingIssueKey,
  projectStats,
  projectTestingStats,
  workspaceTestingStats,
} from "@/lib/selectors";

type SbClient = SupabaseClient<Database>;

function generateSecureToken(byteLength = 24): string {
  return randomBytes(byteLength).toString("hex");
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export type McpScope = "read" | "write" | "testing" | "crm" | "admin";

export interface WorkspaceMcpTokenRow {
  id: string;
  workspaceId: string;
  userId: string;
  label: string;
  tokenPrefix: string;
  scopes: McpScope[];
  status: "active" | "revoked";
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface McpAuditLogRow {
  id: string;
  workspaceId: string;
  userId: string;
  tokenId: string | null;
  clientName: string;
  toolName: string;
  args: Json;
  status: "success" | "denied" | "error";
  errorMessage: string | null;
  createdAt: string;
}

export interface McpToolDefinition {
  name: string;
  group: keyof WorkspaceMcpSettings["allowedToolGroups"];
  requiredScope: McpScope;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
  canExpose: (ctx: ResolvedMcpContext) => boolean;
  execute: (ctx: ResolvedMcpContext, args: Record<string, unknown>) => Promise<unknown>;
}

export interface ResolvedMcpContext {
  sb: SbClient;
  ops: OpsContext;
  workspaceId: string;
  workspaceName: string;
  userId: string;
  role: Role;
  meId: string | null;
  tokenId: string;
  scopes: McpScope[];
  settings: WorkspaceSettings;
  mcp: WorkspaceMcpSettings;
  projectPerms: ReturnType<typeof resolveProjectPermissions>;
  clientName: string;
}

function mergeMcpSettings(raw?: Partial<WorkspaceMcpSettings>): WorkspaceMcpSettings {
  return {
    ...DEFAULT_WORKSPACE_MCP,
    ...raw,
    allowedToolGroups: {
      ...DEFAULT_WORKSPACE_MCP.allowedToolGroups,
      ...(raw?.allowedToolGroups ?? {}),
    },
  };
}

export function allowedScopesForRole(role: Role): McpScope[] {
  if (role === "admin") return ["read", "write", "testing", "crm", "admin"];
  if (role === "manager") return ["read", "write", "testing", "crm"];
  return ["read", "write", "testing", "crm"];
}

function isMissingMcpTable(err: { message?: string; code?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = (err.message || "").toLowerCase();
  return (
    err.code === "42P01" ||
    err.code === "PGRST205" ||
    msg.includes("workspace_mcp_tokens") ||
    msg.includes("mcp_audit_logs") ||
    isMissingMultiTenantSchema(err)
  );
}

export async function listWorkspaceMcpTokensServer(
  sb: SbClient,
  userId: string,
  workspaceId: string,
): Promise<{ tokens: WorkspaceMcpTokenRow[]; migrationRequired?: boolean }> {
  const authz = await resolveWorkspaceAuthorization(sb, userId, workspaceId);
  const db = (await getOptionalAdminClient()) || sb;

  let query = db
    .from("workspace_mcp_tokens" as never)
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false });

  if (authz.role !== "admin") {
    query = query.eq("user_id", userId);
  }

  const { data, error } = await query;
  if (error) {
    if (isMissingMcpTable(error)) return { tokens: [], migrationRequired: true };
    throw new Error(error.message);
  }

  const rows = (data ?? []) as Array<Record<string, unknown>>;
  return {
    tokens: rows.map((r) => ({
      id: String(r["id"]),
      workspaceId: String(r["workspace_id"]),
      userId: String(r["user_id"]),
      label: String(r["label"]),
      tokenPrefix: String(r["token_prefix"]),
      scopes: Array.isArray(r["scopes"]) ? (r["scopes"] as McpScope[]) : ["read"],
      status: (r["status"] as "active" | "revoked") || "active",
      expiresAt: r["expires_at"] ? String(r["expires_at"]) : null,
      lastUsedAt: r["last_used_at"] ? String(r["last_used_at"]) : null,
      createdAt: String(r["created_at"]),
    })),
  };
}

export async function createWorkspaceMcpTokenServer(
  sb: SbClient,
  userId: string,
  input: {
    workspaceId: string;
    label: string;
    scopes?: McpScope[];
    expiresInDays?: number | null;
  },
): Promise<{ token: WorkspaceMcpTokenRow; rawToken: string }> {
  const authz = await resolveWorkspaceAuthorization(sb, userId, input.workspaceId);
  const role: Role = authz.role || "member";
  const maxScopes = allowedScopesForRole(role);
  const requested: McpScope[] = input.scopes?.length ? input.scopes : ["read", "testing"];
  const safeScopes: McpScope[] = Array.from(
    new Set(requested.filter((s): s is McpScope => maxScopes.includes(s))),
  );
  if (safeScopes.length === 0) safeScopes.push("read");

  const label = input.label.trim();
  if (label.length < 2) throw new Error("Token label must be at least 2 characters.");

  const rawToken = `askivo_mcp_${generateSecureToken(24)}`;
  const tokenPrefix = rawToken.slice(0, 18);
  const tokenHash = sha256Hex(rawToken);
  const expiresAt =
    input.expiresInDays && input.expiresInDays > 0
      ? new Date(Date.now() + input.expiresInDays * 86_400_000).toISOString()
      : null;

  const db = (await getOptionalAdminClient()) || sb;
  const { data, error } = await db
    .from("workspace_mcp_tokens" as never)
    .insert({
      workspace_id: input.workspaceId,
      user_id: userId,
      label,
      token_prefix: tokenPrefix,
      token_hash: tokenHash,
      scopes: safeScopes,
      status: "active",
      expires_at: expiresAt,
    } as never)
    .select("*")
    .single();

  if (error || !data) {
    if (isMissingMcpTable(error)) {
      throw new Error(
        "MCP database tables are not created yet. Run supabase/migrations/20261203145000_workspace_mcp.sql first.",
      );
    }
    throw new Error(error?.message || "Could not create MCP token.");
  }

  const r = data as Record<string, unknown>;
  return {
    rawToken,
    token: {
      id: String(r["id"]),
      workspaceId: String(r["workspace_id"]),
      userId: String(r["user_id"]),
      label: String(r["label"]),
      tokenPrefix: String(r["token_prefix"]),
      scopes: safeScopes,
      status: "active",
      expiresAt,
      lastUsedAt: null,
      createdAt: String(r["created_at"]),
    },
  };
}

export async function revokeWorkspaceMcpTokenServer(
  sb: SbClient,
  userId: string,
  workspaceId: string,
  tokenId: string,
): Promise<{ ok: boolean }> {
  const authz = await resolveWorkspaceAuthorization(sb, userId, workspaceId);
  const db = (await getOptionalAdminClient()) || sb;

  let query = db
    .from("workspace_mcp_tokens" as never)
    .update({ status: "revoked" } as never)
    .eq("id", tokenId)
    .eq("workspace_id", workspaceId);

  if (authz.role !== "admin") {
    query = query.eq("user_id", userId);
  }

  const { error } = await query;
  if (error) throw new Error(error.message);
  return { ok: true };
}

export async function listWorkspaceMcpAuditLogsServer(
  sb: SbClient,
  userId: string,
  workspaceId: string,
): Promise<{ logs: McpAuditLogRow[]; migrationRequired?: boolean }> {
  const authz = await resolveWorkspaceAuthorization(sb, userId, workspaceId);
  const db = (await getOptionalAdminClient()) || sb;

  let query = db
    .from("mcp_audit_logs" as never)
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(50);

  if (authz.role !== "admin") {
    query = query.eq("user_id", userId);
  }

  const { data, error } = await query;
  if (error) {
    if (isMissingMcpTable(error)) return { logs: [], migrationRequired: true };
    throw new Error(error.message);
  }

  const rows = (data ?? []) as Array<Record<string, unknown>>;
  return {
    logs: rows.map((r) => ({
      id: String(r["id"]),
      workspaceId: String(r["workspace_id"]),
      userId: String(r["user_id"]),
      tokenId: r["token_id"] ? String(r["token_id"]) : null,
      clientName: String(r["client_name"] || "mcp"),
      toolName: String(r["tool_name"]),
      args: (r["args"] as Json) || {},
      status: (r["status"] as "success" | "denied" | "error") || "success",
      errorMessage: r["error_message"] ? String(r["error_message"]) : null,
      createdAt: String(r["created_at"]),
    })),
  };
}

export async function resolveMcpContextFromBearer(
  rawToken: string,
  clientName = "mcp",
): Promise<ResolvedMcpContext> {
  const token = rawToken.trim();
  if (!token.startsWith("askivo_mcp_")) {
    throw new Error("Invalid Askivo MCP token format.");
  }

  const adminSb = await getOptionalAdminClient();
  if (!adminSb) {
    throw new Error("Server admin client is unavailable for MCP token verification.");
  }

  const tokenHash = sha256Hex(token);
  const { data: tokRow, error } = await adminSb
    .from("workspace_mcp_tokens" as never)
    .select("*")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (error) {
    if (isMissingMcpTable(error)) {
      throw new Error("MCP tables are not initialized in Supabase.");
    }
    throw new Error(error.message);
  }

  const rec = tokRow as Record<string, unknown> | null;
  if (!rec || rec["status"] !== "active") {
    throw new Error("Invalid or revoked MCP token.");
  }
  if (rec["expires_at"] && new Date(String(rec["expires_at"])).getTime() <= Date.now()) {
    throw new Error("MCP token has expired. Generate a new token in Settings → MCP Server.");
  }

  const tokenId = String(rec["id"]);
  const workspaceId = String(rec["workspace_id"]);
  const userId = String(rec["user_id"]);
  const scopes: McpScope[] = Array.isArray(rec["scopes"])
    ? (rec["scopes"] as McpScope[])
    : ["read"];

  checkRateLimit(`mcp:${tokenId}`, 60, 60_000);

  const authz = await resolveWorkspaceAuthorization(adminSb, userId, workspaceId);
  const { settings } = await loadWorkspaceSettingsServer(adminSb, workspaceId, authz.ceiling);
  const mcp = mergeMcpSettings(settings.mcp);

  if (!mcp.enabled) {
    throw new Error("MCP access is disabled for this workspace by a Workspace Admin.");
  }

  const role: Role = authz.role || "member";
  if (role === "manager" && !mcp.allowManagers) {
    throw new Error("MCP access is disabled for Project Managers in this workspace.");
  }
  if (role === "member" && !mcp.allowMembers) {
    throw new Error("MCP access is disabled for Team Members in this workspace.");
  }

  const ops = await resolveContext(adminSb, userId, null, workspaceId);
  const projectPerms = resolveProjectPermissions(settings, role, ops.meId);

  // Best-effort last_used_at update
  void adminSb
    .from("workspace_mcp_tokens" as never)
    .update({ last_used_at: new Date().toISOString() } as never)
    .eq("id", tokenId);

  return {
    sb: adminSb,
    ops,
    workspaceId,
    workspaceName: authz.workspace.companyName || authz.workspace.name,
    userId,
    role,
    meId: ops.meId,
    tokenId,
    scopes,
    settings,
    mcp,
    projectPerms,
    clientName,
  };
}

async function loadSnapshot(ctx: ResolvedMcpContext) {
  const [pRes, mRes, tRes] = await Promise.all([
    ctx.sb.from("projects").select("*").eq("workspace_id", ctx.workspaceId),
    ctx.sb.from("members").select("*").eq("workspace_id", ctx.workspaceId),
    ctx.sb.from("tasks").select("*").eq("workspace_id", ctx.workspaceId),
  ]);
  const projects = (pRes.data ?? []).map(toProject);
  const members = (mRes.data ?? []).map(toMember);
  const tasks = (tRes.data ?? []).map(toTask);
  return { projects, members, tasks };
}

function hasScope(ctx: ResolvedMcpContext, needed: McpScope): boolean {
  if (ctx.scopes.includes("admin")) return true;
  if (needed === "read") return true;
  return ctx.scopes.includes(needed);
}

async function persistMcpAttachment(
  ctx: ResolvedMcpContext,
  rawImage: string,
  nameHint?: string,
): Promise<TestingAttachment | null> {
  const trimmed = rawImage.trim();
  if (!trimmed) return null;
  const name = (nameHint || `screenshot-${Date.now()}.png`).trim();
  let url = trimmed;
  let mimeType = "image/png";
  let size = 0;

  const isDataUrl = /^data:image\//i.test(trimmed);
  const isRawBase64 = !/^https?:\/\//i.test(trimmed) && !isDataUrl && trimmed.length > 64;
  const normalizedDataUrl = isRawBase64 ? `data:image/png;base64,${trimmed}` : trimmed;

  if (normalizedDataUrl.startsWith("data:image/")) {
    const m = normalizedDataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (m?.[1]) mimeType = m[1];
    if (m?.[2]) size = Math.round((m[2].length * 3) / 4);
    url = await persistImageToStorageIfPossible(ctx.sb, normalizedDataUrl, name, ctx.workspaceId);
  } else if (!/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  return {
    id: `att-${crypto.randomUUID().slice(0, 8)}`,
    name,
    url,
    mimeType,
    size,
  };
}

const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: "get_my_permissions",
    group: "projects",
    requiredScope: "read",
    description:
      "Check the signed-in user's workspace role (admin/manager/member), allowed tools, and blocked actions.",
    inputSchema: { type: "object", properties: {} },
    canExpose: () => true,
    execute: async (ctx) => {
      const blocked: string[] = [];
      if (!ctx.projectPerms.create || (ctx.role !== "admin" && !ctx.mcp.allowProjectCreation)) {
        blocked.push("create_project");
      }
      if (!ctx.projectPerms.edit) blocked.push("update_project");
      if (!ctx.mcp.allowDeletions || !ctx.projectPerms.delete) blocked.push("delete_project");
      if (!canManage(ctx.role)) blocked.push("add_team_member");
      if (ctx.role !== "admin" || !ctx.mcp.allowDeletions) blocked.push("delete_member");
      return {
        workspaceId: ctx.workspaceId,
        workspaceName: ctx.workspaceName,
        role: ctx.role,
        scopes: ctx.scopes,
        allowedTools: listAllowedMcpTools(ctx).map((t) => t.name),
        blockedTools: blocked,
        note:
          blocked.length > 0
            ? `Your role (${ctx.role}) cannot run: ${blocked.join(", ")}. Ask a Workspace Admin if you need access.`
            : "Full workspace access.",
      };
    },
  },
  {
    name: "list_projects",
    group: "projects",
    requiredScope: "read",
    description: "List all projects in the workspace with status, priority, progress, and deadlines.",
    inputSchema: { type: "object", properties: {} },
    canExpose: (ctx) => ctx.mcp.allowedToolGroups.projects && ctx.projectPerms.view,
    execute: async (ctx) => {
      const w = await loadSnapshot(ctx);
      return {
        workspace: ctx.workspaceName,
        projects: w.projects.map((p) => {
          const s = projectStats(p, w.tasks);
          return {
            id: p.id,
            name: p.name,
            description: p.description,
            status: p.status,
            priority: p.priority,
            deadline: p.deadline,
            progressPct: s.progress,
            totalTasks: s.total,
            doneTasks: s.done,
          };
        }),
      };
    },
  },
  {
    name: "create_project",
    group: "projects",
    requiredScope: "write",
    description:
      "Create a new project in the workspace. Blocked for Team Members unless explicitly permitted by Admin.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        description: { type: "string" },
        priority: { type: "string", enum: ["low", "medium", "high", "urgent"] },
        deadline: { type: "string", description: "YYYY-MM-DD" },
      },
      required: ["name"],
    },
    canExpose: (ctx) =>
      ctx.mcp.allowedToolGroups.projects &&
      ctx.projectPerms.create &&
      (ctx.role === "admin" || ctx.mcp.allowProjectCreation),
    execute: async (ctx, args) => {
      if (
        !ctx.projectPerms.create ||
        (ctx.role !== "admin" && !ctx.mcp.allowProjectCreation)
      ) {
        throw new Error("Permission denied: your role cannot create projects via MCP.");
      }
      const name = String(args["name"] || "").trim();
      if (name.length < 2) throw new Error("Project name is required.");
      const id = `p-${crypto.randomUUID().slice(0, 10)}`;
      const today = new Date().toISOString().slice(0, 10);
      const deadline =
        typeof args["deadline"] === "string" && args["deadline"]
          ? args["deadline"]
          : new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
      const { data, error } = await ctx.sb
        .from("projects")
        .insert({
          id,
          workspace_id: ctx.workspaceId,
          name,
          description: String(args["description"] || ""),
          owner_id: ctx.meId,
          member_ids: ctx.meId ? [ctx.meId] : [],
          status: "planning",
          priority: String(args["priority"] || "medium"),
          start_date: today,
          deadline,
          color: "primary",
          milestones: [],
        })
        .select("*")
        .single();
      if (error || !data) throw new Error(error?.message || "Could not create project.");
      return { saved: true, project: toProject(data) };
    },
  },
  {
    name: "update_project",
    group: "projects",
    requiredScope: "write",
    description: "Update a project's name, description, status, priority, deadline, or icon.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: { type: "string" },
        name: { type: "string" },
        description: { type: "string" },
        status: { type: "string", enum: ["planning", "in_progress", "completed", "at_risk"] },
        priority: { type: "string", enum: ["low", "medium", "high", "urgent"] },
        deadline: { type: "string" },
        icon: { type: "string" },
      },
      required: ["projectId"],
    },
    canExpose: (ctx) => ctx.mcp.allowedToolGroups.projects && ctx.projectPerms.edit,
    execute: async (ctx, args) => {
      if (!ctx.projectPerms.edit) {
        throw new Error("Permission denied: your role cannot edit projects via MCP.");
      }
      const r = await updateProjectOp(ctx.ops, {
        projectId: String(args["projectId"]),
        name: (args["name"] as string) ?? null,
        description: (args["description"] as string) ?? null,
        status: (args["status"] as "planning" | "in_progress" | "completed" | "at_risk") ?? null,
        priority: (args["priority"] as "low" | "medium" | "high" | "urgent") ?? null,
        deadline: (args["deadline"] as string) ?? null,
        icon: (args["icon"] as string) ?? null,
      });
      if (!r.ok) throw new Error(r.error);
      return { saved: true, project: r.data };
    },
  },
  {
    name: "delete_project",
    group: "projects",
    requiredScope: "admin",
    description: "Delete a project (Admin only, requires allowDeletions and confirm: true).",
    inputSchema: {
      type: "object",
      properties: {
        projectId: { type: "string" },
        confirm: { type: "boolean" },
      },
      required: ["projectId", "confirm"],
    },
    canExpose: (ctx) =>
      ctx.mcp.allowedToolGroups.projects &&
      ctx.mcp.allowDeletions &&
      ctx.projectPerms.delete,
    execute: async (ctx, args) => {
      if (!ctx.mcp.allowDeletions || !ctx.projectPerms.delete) {
        throw new Error("Permission denied: project deletion via MCP is disabled for your role.");
      }
      if (ctx.mcp.requireConfirmForDestructive && args["confirm"] !== true) {
        throw new Error("Confirmation required: pass confirm: true to delete a project.");
      }
      const { error } = await ctx.sb
        .from("projects")
        .delete()
        .eq("id", String(args["projectId"]))
        .eq("workspace_id", ctx.workspaceId);
      if (error) throw new Error(error.message);
      return { deleted: true, projectId: String(args["projectId"]) };
    },
  },
  {
    name: "search_tasks",
    group: "tasks",
    requiredScope: "read",
    description: "Search tasks in the workspace by project, status, assignee, or query.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: { type: "string" },
        status: { type: "string" },
        assigneeId: { type: "string" },
        query: { type: "string" },
      },
    },
    canExpose: (ctx) => ctx.mcp.allowedToolGroups.tasks,
    execute: async (ctx, args) => {
      const w = await loadSnapshot(ctx);
      const q = String(args["query"] || "").toLowerCase();
      const hits = w.tasks.filter(
        (t) =>
          (!args["projectId"] || t.projectId === args["projectId"]) &&
          (!args["status"] || t.status === args["status"]) &&
          (!args["assigneeId"] || t.assigneeId === args["assigneeId"]) &&
          (!q || t.title.toLowerCase().includes(q) || t.description.toLowerCase().includes(q)),
      );
      return { count: hits.length, tasks: hits.slice(0, 50) };
    },
  },
  {
    name: "create_task",
    group: "tasks",
    requiredScope: "write",
    description: "Create a task in a project (members may only assign to themselves or leave unassigned).",
    inputSchema: {
      type: "object",
      properties: {
        projectId: { type: "string" },
        title: { type: "string" },
        description: { type: "string" },
        assigneeId: { type: "string" },
        dueDate: { type: "string" },
        priority: { type: "string", enum: ["low", "medium", "high", "urgent"] },
      },
      required: ["projectId", "title"],
    },
    canExpose: (ctx) => ctx.mcp.allowedToolGroups.tasks,
    execute: async (ctx, args) => {
      const r = await createTask(ctx.ops, {
        projectId: String(args["projectId"]),
        title: String(args["title"]),
        description: (args["description"] as string) ?? "",
        assigneeId: (args["assigneeId"] as string) ?? null,
        dueDate:
          (args["dueDate"] as string) ??
          new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
        priority: (args["priority"] as "low" | "medium" | "high" | "urgent") ?? "medium",
        status: "todo",
      });
      if (!r.ok) throw new Error(r.error);
      return { saved: true, task: r.data };
    },
  },
  {
    name: "update_task",
    group: "tasks",
    requiredScope: "write",
    description: "Update a task (status, assignee, priority, dueDate, title).",
    inputSchema: {
      type: "object",
      properties: {
        taskId: { type: "string" },
        status: { type: "string", enum: ["backlog", "todo", "in_progress", "review", "done"] },
        assigneeId: { type: "string" },
        priority: { type: "string", enum: ["low", "medium", "high", "urgent"] },
        dueDate: { type: "string" },
        title: { type: "string" },
      },
      required: ["taskId"],
    },
    canExpose: (ctx) => ctx.mcp.allowedToolGroups.tasks,
    execute: async (ctx, args) => {
      const w = await loadSnapshot(ctx);
      const task = w.tasks.find((t) => t.id === String(args["taskId"]));
      if (!task) throw new Error("Task not found.");
      if (!canEditTask(ctx.role, ctx.meId, task)) {
        throw new Error("Permission denied: members can only edit tasks assigned to or reported by them.");
      }
      const r = await updateTask(ctx.ops, {
        taskId: task.id,
        status: (args["status"] as Status) ?? null,
        assigneeId: (args["assigneeId"] as string) ?? null,
        priority: (args["priority"] as "low" | "medium" | "high" | "urgent") ?? null,
        dueDate: (args["dueDate"] as string) ?? null,
        title: (args["title"] as string) ?? null,
        unassign: null,
      });
      if (!r.ok) throw new Error(r.error);
      return { saved: true, task: r.data };
    },
  },
  {
    name: "list_testing_issues",
    group: "testing",
    requiredScope: "testing",
    description:
      "List Testing & QA issues/bugs across projects so Antigravity or external AI tools can inspect and resolve them.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: { type: "string" },
        status: { type: "string" },
        priority: { type: "string", enum: ["P0", "P1", "P2", "P3"] },
        severity: { type: "string", enum: ["Blocker", "Critical", "Major", "Minor", "Cosmetic"] },
        query: { type: "string" },
      },
    },
    canExpose: (ctx) => ctx.mcp.allowedToolGroups.testing,
    execute: async (ctx, args) => {
      const testing = await loadTestingSnapshot(ctx.ops);
      if (!testing.available) return { error: "Testing tables are not set up yet." };
      const q = String(args["query"] || "").toLowerCase();
      const hits = testing.issues.filter(
        (i) =>
          !i.archived &&
          (!args["projectId"] || i.projectId === args["projectId"]) &&
          (!args["status"] || i.status === args["status"]) &&
          (!args["priority"] || i.priority === args["priority"]) &&
          (!args["severity"] || i.severity === args["severity"]) &&
          (!q ||
            i.title.toLowerCase().includes(q) ||
            i.issueKey.toLowerCase().includes(q) ||
            i.description.toLowerCase().includes(q)),
      );
      return {
        summary: workspaceTestingStats(testing.issues),
        count: hits.length,
        issues: hits.slice(0, 40),
      };
    },
  },
  {
    name: "get_testing_issue_details",
    group: "testing",
    requiredScope: "testing",
    description: "Get full details, reproduction steps, comments, and attachments for a Testing issue by ID or key.",
    inputSchema: {
      type: "object",
      properties: {
        issueIdOrKey: { type: "string" },
      },
      required: ["issueIdOrKey"],
    },
    canExpose: (ctx) => ctx.mcp.allowedToolGroups.testing,
    execute: async (ctx, args) => {
      const testing = await loadTestingSnapshot(ctx.ops);
      if (!testing.available) throw new Error("Testing tables are not set up yet.");
      const needle = String(args["issueIdOrKey"] || "").trim().toLowerCase();
      const issue = testing.issues.find(
        (i) => i.id.toLowerCase() === needle || i.issueKey.toLowerCase() === needle,
      );
      if (!issue) throw new Error("Testing issue not found.");
      const w = await loadSnapshot(ctx);
      return {
        issue,
        projectStats: projectTestingStats(issue.projectId, testing.issues),
        projectName: w.projects.find((p) => p.id === issue.projectId)?.name ?? issue.projectId,
      };
    },
  },
  {
    name: "create_testing_issue",
    group: "testing",
    requiredScope: "testing",
    description: "Raise a new Testing & QA issue/bug in a project (available to all workspace roles).",
    inputSchema: {
      type: "object",
      properties: {
        projectId: { type: "string" },
        title: { type: "string" },
        description: { type: "string" },
        priority: { type: "string", enum: ["P0", "P1", "P2", "P3"] },
        severity: { type: "string", enum: ["Blocker", "Critical", "Major", "Minor", "Cosmetic"] },
        stepsToReproduce: { type: "string" },
        expectedResult: { type: "string" },
        actualResult: { type: "string" },
        imageUrl: {
          type: "string",
          description: "Optional public image URL or base64 data URL (data:image/...) to attach as a screenshot.",
        },
        imageName: { type: "string", description: "Optional screenshot filename (e.g. bug.png)." },
      },
      required: ["projectId", "title"],
    },
    canExpose: (ctx) => ctx.mcp.allowedToolGroups.testing,
    execute: async (ctx, args) => {
      const [w, testing] = await Promise.all([
        loadSnapshot(ctx),
        loadTestingSnapshot(ctx.ops),
      ]);
      if (!testing.available) throw new Error("Testing tables are not set up yet.");
      const proj = w.projects.find((p) => p.id === String(args["projectId"]));
      if (!proj) throw new Error("Project not found.");
      const issueKey = nextTestingIssueKey(proj, testing.issues);
      const r = await createTestingIssueOp(ctx.ops, {
        projectId: proj.id,
        issueKey,
        title: String(args["title"]),
        description: (args["description"] as string) ?? "",
        priority: (args["priority"] as "P0" | "P1" | "P2" | "P3") ?? "P2",
        severity:
          (args["severity"] as "Blocker" | "Critical" | "Major" | "Minor" | "Cosmetic") ?? "Major",
        stepsToReproduce: (args["stepsToReproduce"] as string) ?? "",
        expectedResult: (args["expectedResult"] as string) ?? "",
        actualResult: (args["actualResult"] as string) ?? "",
      });
      if (!r.ok) throw new Error(r.error);
      let finalIssue = r.data.issue;
      if (typeof args["imageUrl"] === "string" && args["imageUrl"].trim()) {
        const att = await persistMcpAttachment(
          ctx,
          args["imageUrl"],
          args["imageName"] as string | undefined,
        );
        if (att) {
          const nextAtts = [...(finalIssue.attachments ?? []), att];
          await (ctx.sb as any)
            .from("testing_issues")
            .update({ attachments: nextAtts })
            .eq("id", finalIssue.id)
            .eq("workspace_id", ctx.workspaceId);
          finalIssue = { ...finalIssue, attachments: nextAtts };
        }
      }
      return { saved: true, issue: finalIssue };
    },
  },
  {
    name: "update_testing_issue",
    group: "testing",
    requiredScope: "testing",
    description:
      "Update or resolve a Testing & QA issue (e.g. status: resolved/qa_in_progress, priority, severity, assigneeId, fixSummary).",
    inputSchema: {
      type: "object",
      properties: {
        issueIdOrKey: { type: "string" },
        status: {
          type: "string",
          enum: [
            "open",
            "triaged",
            "in_progress",
            "qa_in_progress",
            "resolved",
            "verified",
            "closed",
            "reopened",
          ],
        },
        priority: { type: "string", enum: ["P0", "P1", "P2", "P3"] },
        severity: { type: "string", enum: ["Blocker", "Critical", "Major", "Minor", "Cosmetic"] },
        assigneeId: { type: "string" },
        fixSummary: { type: "string" },
        imageUrl: {
          type: "string",
          description: "Optional public image URL or base64 data URL (data:image/...) to attach to the issue.",
        },
        imageName: { type: "string", description: "Optional screenshot filename." },
      },
      required: ["issueIdOrKey"],
    },
    canExpose: (ctx) => ctx.mcp.allowedToolGroups.testing,
    execute: async (ctx, args) => {
      const testing = await loadTestingSnapshot(ctx.ops);
      if (!testing.available) throw new Error("Testing tables are not set up yet.");
      const needle = String(args["issueIdOrKey"] || "").trim().toLowerCase();
      const issue = testing.issues.find(
        (i) => i.id.toLowerCase() === needle || i.issueKey.toLowerCase() === needle,
      );
      if (!issue) throw new Error("Testing issue not found.");
      const r = await updateTestingIssueOp(ctx.ops, issue, {
        status: (args["status"] as never) ?? null,
        priority: (args["priority"] as never) ?? null,
        severity: (args["severity"] as never) ?? null,
        assigneeId: (args["assigneeId"] as string) ?? null,
        statusReason: (args["fixSummary"] as string) ?? null,
      });
      if (!r.ok) throw new Error(r.error);
      let finalIssue = r.data.issue;
      if (typeof args["imageUrl"] === "string" && args["imageUrl"].trim()) {
        const att = await persistMcpAttachment(
          ctx,
          args["imageUrl"],
          args["imageName"] as string | undefined,
        );
        if (att) {
          const nextAtts = [...(finalIssue.attachments ?? []), att];
          await (ctx.sb as any)
            .from("testing_issues")
            .update({ attachments: nextAtts })
            .eq("id", finalIssue.id)
            .eq("workspace_id", ctx.workspaceId);
          finalIssue = { ...finalIssue, attachments: nextAtts };
        }
      }
      return { saved: true, issue: finalIssue };
    },
  },
  {
    name: "get_team_workload",
    group: "team",
    requiredScope: "read",
    description: "Get workspace team members and their current active/overdue task counts.",
    inputSchema: { type: "object", properties: {} },
    canExpose: (ctx) => ctx.mcp.allowedToolGroups.team,
    execute: async (ctx) => {
      const w = await loadSnapshot(ctx);
      return {
        members: w.members.map((m) => ({
          id: m.id,
          name: m.name,
          email: m.email,
          role: m.role,
          availability: m.availability,
          openTasks: w.tasks.filter((t) => t.assigneeId === m.id && t.status !== "done").length,
        })),
      };
    },
  },
  {
    name: "add_team_member",
    group: "team",
    requiredScope: "admin",
    description: "Invite a new team member to the workspace (Admin/Manager only).",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        email: { type: "string" },
        role: { type: "string" },
        accessRole: { type: "string", enum: ["admin", "manager", "member"] },
      },
      required: ["name", "email", "role"],
    },
    canExpose: (ctx) => ctx.mcp.allowedToolGroups.team && canManage(ctx.role),
    execute: async (ctx, args) => {
      if (!canManage(ctx.role)) {
        throw new Error("Permission denied: only Admins or Managers can invite team members.");
      }
      const r = await addTeamMember(ctx.ops, {
        name: String(args["name"]),
        email: String(args["email"]),
        role: String(args["role"]),
        appRole: (args["accessRole"] as Role) ?? "member",
      });
      if (!r.ok) throw new Error(r.error);
      return { saved: true, ...r.data };
    },
  },
  {
    name: "delete_member",
    group: "team",
    requiredScope: "admin",
    description: "Remove a team member from the workspace (Admin only, requires allowDeletions).",
    inputSchema: {
      type: "object",
      properties: {
        memberId: { type: "string" },
        confirm: { type: "boolean" },
      },
      required: ["memberId", "confirm"],
    },
    canExpose: (ctx) =>
      ctx.mcp.allowedToolGroups.team && ctx.mcp.allowDeletions && ctx.role === "admin",
    execute: async (ctx, args) => {
      if (ctx.role !== "admin" || !ctx.mcp.allowDeletions) {
        throw new Error("Permission denied: only Admins with allowDeletions enabled can remove members.");
      }
      if (ctx.mcp.requireConfirmForDestructive && args["confirm"] !== true) {
        throw new Error("Confirmation required: pass confirm: true to remove a member.");
      }
      const r = await deleteMember(ctx.ops, { memberId: String(args["memberId"]) });
      if (!r.ok) throw new Error(r.error);
      return { deleted: true, ...r.data };
    },
  },
  {
    name: "list_crm_pipeline",
    group: "crm",
    requiredScope: "crm",
    description: "List Sales CRM deals and pipeline stages.",
    inputSchema: {
      type: "object",
      properties: {
        stage: { type: "string" },
        query: { type: "string" },
      },
    },
    canExpose: (ctx) => ctx.mcp.allowedToolGroups.crm,
    execute: async (ctx, args) => {
      const crm = await loadCrmSnapshot(ctx.ops);
      if (!crm.available) return { error: "Sales CRM tables are not set up yet." };
      const q = String(args["query"] || "").toLowerCase();
      const deals = crm.deals.filter(
        (d) =>
          (!args["stage"] || d.stage === args["stage"]) &&
          (!q || d.title.toLowerCase().includes(q)),
      );
      return { count: deals.length, deals: deals.slice(0, 50) };
    },
  },
  {
    name: "create_crm_deal",
    group: "crm",
    requiredScope: "crm",
    description: "Create a new Sales CRM deal.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        value: { type: "number" },
        stage: { type: "string", enum: ["new_lead", "in_progress", "proposal", "closed_won", "closed_lost"] },
      },
      required: ["title"],
    },
    canExpose: (ctx) => ctx.mcp.allowedToolGroups.crm,
    execute: async (ctx, args) => {
      const r = await createCrmDealOp(ctx.ops, {
        title: String(args["title"]),
        value: typeof args["value"] === "number" ? args["value"] : 0,
        stage: (args["stage"] as never) ?? "new_lead",
      });
      if (!r.ok) throw new Error(r.error);
      return { saved: true, deal: r.data };
    },
  },
  {
    name: "update_crm_deal",
    group: "crm",
    requiredScope: "crm",
    description: "Update an existing Sales CRM deal.",
    inputSchema: {
      type: "object",
      properties: {
        dealId: { type: "string" },
        stage: { type: "string", enum: ["new_lead", "in_progress", "proposal", "closed_won", "closed_lost"] },
        value: { type: "number" },
      },
      required: ["dealId"],
    },
    canExpose: (ctx) => ctx.mcp.allowedToolGroups.crm,
    execute: async (ctx, args) => {
      const crm = await loadCrmSnapshot(ctx.ops);
      const deal = crm.deals.find((d) => d.id === String(args["dealId"]));
      if (!deal) throw new Error("CRM deal not found.");
      if (!canEditCrmDeal(ctx.role, ctx.meId, deal)) {
        throw new Error("Permission denied: members can only edit deals assigned to or reported by them.");
      }
      const r = await updateCrmDealOp(ctx.ops, {
        dealId: deal.id,
        stage: (args["stage"] as never) ?? null,
        value: typeof args["value"] === "number" ? args["value"] : null,
      });
      if (!r.ok) throw new Error(r.error);
      return { saved: true, deal: r.data };
    },
  },
  {
    name: "list_calendar_events",
    group: "calendar",
    requiredScope: "read",
    description: "List scheduled workspace meetings and calendar events.",
    inputSchema: {
      type: "object",
      properties: {
        date: { type: "string" },
      },
    },
    canExpose: (ctx) => ctx.mcp.allowedToolGroups.calendar,
    execute: async (ctx, args) => {
      return await listCalendarEventsOp(ctx.ops, {
        date: (args["date"] as string) ?? null,
      });
    },
  },
  {
    name: "schedule_meeting",
    group: "calendar",
    requiredScope: "write",
    description: "Schedule a workspace meeting / calendar event.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        date: { type: "string", description: "YYYY-MM-DD" },
        startTime: { type: "string", description: "HH:MM" },
        endTime: { type: "string", description: "HH:MM" },
      },
      required: ["title", "date", "startTime", "endTime"],
    },
    canExpose: (ctx) => ctx.mcp.allowedToolGroups.calendar,
    execute: async (ctx, args) => {
      const r = await scheduleMeetingOp(ctx.ops, {
        title: String(args["title"]),
        date: String(args["date"]),
        startTime: String(args["startTime"]),
        endTime: String(args["endTime"]),
        attendeeIds: [],
      });
      if (!r.ok) throw new Error(r.error);
      return { saved: true, event: r.data };
    },
  },
];

export function listAllowedMcpTools(ctx: ResolvedMcpContext) {
  return MCP_TOOLS.filter((t) => t.canExpose(ctx) && hasScope(ctx, t.requiredScope)).map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: t.inputSchema,
  }));
}

async function recordMcpAudit(
  ctx: ResolvedMcpContext,
  toolName: string,
  args: Record<string, unknown>,
  status: "success" | "denied" | "error",
  errorMessage?: string,
) {
  try {
    await ctx.sb.from("mcp_audit_logs" as never).insert({
      workspace_id: ctx.workspaceId,
      user_id: ctx.userId,
      token_id: ctx.tokenId,
      client_name: ctx.clientName,
      tool_name: toolName,
      args: args as unknown as Json,
      status,
      error_message: errorMessage ?? null,
    } as never);
  } catch {
    /* non-fatal if migration not yet applied */
  }
}

export async function callWorkspaceMcpTool(
  ctx: ResolvedMcpContext,
  toolName: string,
  args: Record<string, unknown> = {},
): Promise<unknown> {
  const def = MCP_TOOLS.find((t) => t.name === toolName);
  if (!def) {
    await recordMcpAudit(ctx, toolName, args, "error", "Unknown MCP tool");
    throw new Error(`Unknown MCP tool: ${toolName}`);
  }
  if (!def.canExpose(ctx) || !hasScope(ctx, def.requiredScope)) {
    const errMsg = `Permission denied for tool "${toolName}" (role: ${ctx.role}, scopes: ${ctx.scopes.join(", ")}).`;
    await recordMcpAudit(ctx, toolName, args, "denied", errMsg);
    throw new Error(errMsg);
  }

  try {
    const result = await def.execute(ctx, args);
    await recordMcpAudit(ctx, toolName, args, "success");
    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "MCP tool execution failed.";
    await recordMcpAudit(ctx, toolName, args, msg.startsWith("Permission denied") ? "denied" : "error", msg);
    throw err;
  }
}

export function buildMcpOpenApiSpec(origin: string) {
  const paths: Record<string, unknown> = {};
  for (const t of MCP_TOOLS) {
    paths[`/api/mcp?tool=${t.name}`] = {
      post: {
        operationId: t.name,
        summary: t.description,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: t.inputSchema,
            },
          },
        },
        responses: {
          "200": { description: "Successful tool execution" },
          "403": { description: "Permission denied for role or token scope" },
        },
      },
    };
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "Askivo Workspace MCP Actions",
      version: "1.0.0",
      description:
        "Tenant-scoped Askivo Workspace tools for ChatGPT Custom GPT Actions and external AI clients.",
    },
    servers: [{ url: origin }],
    components: {
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer" },
      },
    },
    security: [{ bearerAuth: [] }],
    paths,
  };
}
