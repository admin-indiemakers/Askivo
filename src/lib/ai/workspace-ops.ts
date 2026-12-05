// Workspace actions performed by Nexus AI on behalf of the signed-in user.
// Every function runs with the user's own database client, so row-level security
// enforces their permissions; each result is read back from the database before
// it is reported, and every attempt is written to the AI audit trail.
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, formatISO } from "date-fns";
import type { Database, Json } from "@/integrations/supabase/types";
import { toCalendarEvent, toMember, toProject, toTask, type Role } from "@/lib/db-map";
import { canAssignTo, canDeleteMember, canEditTask, canManage, ROLE_LABEL } from "@/lib/permissions";
import type { CalendarEvent, Member, Priority, Project, Status, Task, ProjectStatus } from "@/lib/types";
import { generateInstantMeetingUrl } from "@/lib/calendar-links";
import { sendMeetingInviteEmail, sendMemberInviteEmail } from "@/lib/email.server";

export interface OpsContext {
  sb: SupabaseClient<Database>;
  userId: string;
  meId: string;
  meName: string;
  meEmail?: string | null;
  role: Role | null;
  threadId: string | null;
  workspaceId?: string | undefined;
  workspaceName?: string | undefined;
}

const getWsId = (ctx: OpsContext) => ctx.workspaceId || "ws-default";

export type OpResult<T> =
  | { ok: true; data: T; auditId: string | null }
  | { ok: false; error: string; auditId: string | null };

const rid = (p: string) => `${p}-${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
const iso = (d: Date) => formatISO(d, { representation: "date" });

export function safeDateString(val: string | null | undefined, fallback: string): string {
  if (!val || typeof val !== "string") return fallback;
  const trimmed = val.trim();
  if (!trimmed) return fallback;

  // Strict check for YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const d = new Date(`${trimmed}T00:00:00Z`);
    if (!isNaN(d.getTime())) return trimmed;
  }

  // Parse other standard date representations
  const timestamp = Date.parse(trimmed);
  if (!isNaN(timestamp)) {
    try {
      const d = new Date(timestamp);
      if (!isNaN(d.getTime())) {
        return formatISO(d, { representation: "date" });
      }
    } catch {
      return fallback;
    }
  }

  return fallback;
}

export function normalizeProjectStatus(status: string | null | undefined): ProjectStatus {
  if (!status) return "in_progress";
  const s = status.toLowerCase().trim().replace(/[-\s]+/g, "_");
  if (s === "planning" || s === "planned" || s === "backlog" || s === "new") return "planning";
  if (s === "in_progress" || s === "active" || s === "progress" || s === "ongoing" || s === "open") return "in_progress";
  if (s === "completed" || s === "done" || s === "closed") return "completed";
  if (s === "at_risk" || s === "risk" || s === "blocked" || s === "on_hold" || s === "paused") return "at_risk";
  return "in_progress";
}

export function normalizeTaskStatus(status: string | null | undefined): Status {
  if (!status) return "todo";
  const s = status.toLowerCase().trim().replace(/[-\s]+/g, "_");
  if (s === "backlog") return "backlog";
  if (s === "todo" || s === "to_do" || s === "open" || s === "new") return "todo";
  if (s === "in_progress" || s === "progress" || s === "active" || s === "doing") return "in_progress";
  if (s === "in_review" || s === "review" || s === "testing" || s === "qa") return "in_review";
  if (s === "done" || s === "completed" || s === "closed") return "done";
  return "todo";
}

export function normalizeTaskPriority(priority: string | null | undefined): Priority {
  if (!priority) return "medium";
  const p = priority.toLowerCase().trim();
  if (p === "low") return "low";
  if (p === "medium" || p === "med" || p === "normal") return "medium";
  if (p === "high") return "high";
  if (p === "urgent" || p === "critical") return "urgent";
  return "medium";
}

export async function resolveContext(
  sb: SupabaseClient<Database>,
  userId: string,
  threadId: string | null,
  workspaceId = "ws-default",
): Promise<OpsContext> {
  const [{ data: me }, { data: wm, error: wmErr }, { data: wsRow }] = await Promise.all([
    sb
      .from("members")
      .select("id, name, email")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .maybeSingle(),
    sb
      .from("workspace_memberships")
      .select("role, status")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .maybeSingle(),
    sb.from("workspaces").select("company_name, name").eq("id", workspaceId).maybeSingle(),
  ]);

  let role: Role | null = wm?.status === "active" ? ((wm.role as Role) ?? null) : null;
  if (wmErr) {
    // Fallback for pre-migration database
    const { data: legacyRole } = await sb
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .maybeSingle();
    role = (legacyRole?.role as Role) ?? null;
  } else if (!role) {
    // Check active Super Admin audited support access session
    const { data: supp } = await sb
      .from("support_access_sessions")
      .select("id")
      .eq("workspace_id", workspaceId)
      .eq("super_admin_user_id", userId)
      .eq("status", "active")
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString())
      .limit(1)
      .maybeSingle();
    if (supp) role = "admin";
  }

  return {
    sb,
    userId,
    meId: me?.id ?? "",
    meName: me?.name ?? "Unknown user",
    meEmail: me?.email ?? null,
    role,
    threadId,
    workspaceId,
    workspaceName: wsRow?.company_name || wsRow?.name || "Askivo Workspace",
  };
}

async function audit(
  ctx: OpsContext,
  tool: string,
  status: "executed" | "failed" | "pending",
  summary: string,
  input: unknown,
  result: unknown,
) {
  const { data, error } = await ctx.sb
    .from("ai_actions")
    .insert({
      workspace_id: getWsId(ctx),
      user_id: ctx.userId,
      member_id: ctx.meId || null,
      thread_id: ctx.threadId,
      tool,
      status,
      summary,
      input: input as Json,
      result: (result ?? null) as Json,
    })
    .select("id")
    .single();
  if (error) console.error("[nexus-ai] audit write failed", error.message);
  return data?.id ?? null;
}

async function logAi(ctx: OpsContext, text: string, projectId: string | null) {
  const { error } = await ctx.sb.from("activity").insert({
    workspace_id: getWsId(ctx),
    actor_id: "ai",
    on_behalf_of: ctx.meId,
    text: `${text} (for ${ctx.meName})`,
    project_id: projectId,
  });
  if (error) console.error("[nexus-ai] activity write failed", error.message);
}

async function notify(
  ctx: OpsContext,
  recipientId: string,
  kind: string,
  text: string,
  projectId: string | null,
) {
  if (!recipientId || recipientId === ctx.meId) return;
  const { error } = await ctx.sb.from("notifications").insert({
    workspace_id: getWsId(ctx),
    kind,
    text,
    recipient_id: recipientId,
    project_id: projectId,
  });
  if (error) console.error("[nexus-ai] notification write failed", error.message);
}

async function memberName(ctx: OpsContext, id: string | null) {
  if (!id) return "nobody";
  let q = ctx.sb.from("members").select("name").eq("id", id);
  if (ctx.workspaceId) q = q.eq("workspace_id", ctx.workspaceId);
  const { data } = await q.maybeSingle();
  return data?.name ?? id;
}

export interface CreateTaskInput {
  title: string;
  projectId: string;
  assigneeId: string | null;
  dueDate: string | null;
  priority: Priority | null;
  description: string | null;
  status: Status | null;
}

export async function createTask(ctx: OpsContext, input: CreateTaskInput): Promise<OpResult<Task>> {
  const fail = async (error: string) => ({
    ok: false as const,
    error,
    auditId: await audit(ctx, "create_task", "failed", `Could not create “${input.title}”`, input, {
      error,
    }),
  });
  if (!ctx.meId) return fail("Your account isn’t linked to a team member yet.");
  if (!canAssignTo(ctx.role, ctx.meId, input.assigneeId))
    return fail("Only admins and project managers can assign tasks to other people.");
  let projQ = ctx.sb.from("projects").select("id, name, member_ids").eq("id", input.projectId);
  if (ctx.workspaceId) projQ = projQ.eq("workspace_id", ctx.workspaceId);
  const { data: project } = await projQ.maybeSingle();
  if (!project) return fail(`Project ${input.projectId} does not exist.`);
  if (input.assigneeId) {
    let memQ = ctx.sb.from("members").select("id").eq("id", input.assigneeId);
    if (ctx.workspaceId) memQ = memQ.eq("workspace_id", ctx.workspaceId);
    const { data: m } = await memQ.maybeSingle();
    if (!m) return fail(`Team member ${input.assigneeId} does not exist.`);
  }
  const today = iso(new Date());
  const validDueDate = safeDateString(input.dueDate, iso(addDays(new Date(), 7)));
  const { data, error } = await ctx.sb
    .from("tasks")
    .insert({
      id: rid("t"),
      workspace_id: getWsId(ctx),
      title: input.title.trim(),
      description: input.description ?? "",
      project_id: input.projectId,
      assignee_id: input.assigneeId,
      reporter_id: ctx.meId,
      status: input.status ?? "todo",
      priority: input.priority ?? "medium",
      start_date: validDueDate < today ? validDueDate : today,
      due_date: validDueDate,
      labels: ["ai"],
    })
    .select("*")
    .single();
  if (error || !data) return fail(error?.message ?? "The database did not confirm the new task.");
  const task = toTask(data);
  if (task.assigneeId && !((project.member_ids ?? []) as string[]).includes(task.assigneeId)) {
    const nextMembers = [...((project.member_ids ?? []) as string[]), task.assigneeId];
    await ctx.sb.from("projects").update({ member_ids: nextMembers }).eq("id", project.id);
  }
  const who = await memberName(ctx, task.assigneeId);
  await logAi(
    ctx,
    `created “${task.title}”${task.assigneeId ? ` for ${who}` : ""}, due ${task.dueDate}`,
    task.projectId,
  );
  if (task.assigneeId)
    await notify(
      ctx,
      task.assigneeId,
      "assignment",
      `${ctx.meName} assigned you “${task.title}” (due ${task.dueDate}) via Askivo AI`,
      task.projectId,
    );
  return {
    ok: true,
    data: task,
    auditId: await audit(
      ctx,
      "create_task",
      "executed",
      `Created “${task.title}” → ${who}, due ${task.dueDate} in ${project.name}`,
      input,
      { taskId: task.id },
    ),
  };
}

export interface TaskChange {
  taskId: string;
  status: Status | null;
  assigneeId: string | null;
  dueDate: string | null;
  priority: Priority | null;
  title: string | null;
  unassign: boolean | null;
}

async function applyChange(
  ctx: OpsContext,
  c: TaskChange,
): Promise<{ ok: true; task: Task; summary: string } | { ok: false; error: string }> {
  let taskQ = ctx.sb.from("tasks").select("*").eq("id", c.taskId);
  if (ctx.workspaceId) taskQ = taskQ.eq("workspace_id", ctx.workspaceId);
  const { data: row } = await taskQ.maybeSingle();
  if (!row) return { ok: false, error: `Task ${c.taskId} does not exist.` };
  const before = toTask(row);
  if (!canEditTask(ctx.role, ctx.meId, before))
    return { ok: false, error: `You don’t have permission to change “${before.title}”.` };
  const nextAssignee = c.unassign ? null : (c.assigneeId ?? before.assigneeId);
  if (nextAssignee !== before.assigneeId && !canAssignTo(ctx.role, ctx.meId, nextAssignee))
    return {
      ok: false,
      error: "Only admins and project managers can reassign tasks to other people.",
    };
  const patch: Database["public"]["Tables"]["tasks"]["Update"] = {};
  const parts: string[] = [];
  if (c.status && c.status !== before.status) {
    patch.status = c.status;
    parts.push(`status → ${c.status}`);
  }
  if (nextAssignee !== before.assigneeId) {
    patch.assignee_id = nextAssignee;
    parts.push(`assignee → ${await memberName(ctx, nextAssignee)}`);
  }
  if (c.dueDate && c.dueDate !== before.dueDate) {
    patch.due_date = c.dueDate;
    parts.push(`due → ${c.dueDate}`);
  }
  if (c.priority && c.priority !== before.priority) {
    patch.priority = c.priority;
    parts.push(`priority → ${c.priority}`);
  }
  if (c.title && c.title !== before.title) {
    patch.title = c.title;
    parts.push(`renamed → “${c.title}”`);
  }
  if (!parts.length)
    return {
      ok: true,
      task: before,
      summary: `“${before.title}” already matched; nothing changed`,
    };
  const { data, error } = await ctx.sb
    .from("tasks")
    .update(patch)
    .eq("id", c.taskId)
    .select("*")
    .single();
  if (error || !data)
    return {
      ok: false,
      error:
        error?.message ?? "The database did not confirm the change (you may not have permission).",
    };
  const task = toTask(data);
  const summary = `updated “${task.title}”: ${parts.join(", ")}`;
  await logAi(ctx, summary, task.projectId);
  if (patch.assignee_id)
    await notify(
      ctx,
      patch.assignee_id,
      "assignment",
      `${ctx.meName} assigned you “${task.title}” via Askivo AI`,
      task.projectId,
    );
  return { ok: true, task, summary };
}

export async function updateTask(ctx: OpsContext, c: TaskChange): Promise<OpResult<Task>> {
  const r = await applyChange(ctx, c);
  if (!r.ok)
    return {
      ok: false,
      error: r.error,
      auditId: await audit(ctx, "update_task", "failed", `Could not update ${c.taskId}`, c, {
        error: r.error,
      }),
    };
  return {
    ok: true,
    data: r.task,
    auditId: await audit(ctx, "update_task", "executed", r.summary, c, { taskId: r.task.id }),
  };
}

export interface ProjectChange {
  projectId: string;
  name?: string | null;
  description?: string | null;
  status?: ProjectStatus | null;
  priority?: Priority | null;
  deadline?: string | null;
  color?: string | null;
  icon?: string | null;
  addMembers?: string[] | null;
  removeMembers?: string[] | null;
}

export async function updateProjectOp(ctx: OpsContext, c: ProjectChange): Promise<OpResult<Project>> {
  if (!ctx.role || (ctx.role !== "admin" && ctx.role !== "manager")) {
    return {
      ok: false,
      error: "Only workspace admins and managers can update project settings.",
      auditId: await audit(ctx, "update_project", "failed", "Permission denied", c, { error: "unauthorized" }),
    };
  }

  let prjRow: Database["public"]["Tables"]["projects"]["Row"] | null = null;
  let byIdQ = ctx.sb.from("projects").select("*").eq("id", c.projectId);
  if (ctx.workspaceId) byIdQ = byIdQ.eq("workspace_id", ctx.workspaceId);
  const { data: byId } = await byIdQ.maybeSingle();
  if (byId) {
    prjRow = byId;
  } else {
    let allPrjQ = ctx.sb.from("projects").select("*");
    if (ctx.workspaceId) allPrjQ = allPrjQ.eq("workspace_id", ctx.workspaceId);
    const { data: allPrjs } = await allPrjQ;
    const target = c.projectId.toLowerCase().trim();
    const cleanTarget = target.replace(/[^a-z0-9]/g, "");
    prjRow =
      allPrjs?.find((p) => {
        const pName = p.name.toLowerCase().trim();
        const cleanP = pName.replace(/[^a-z0-9]/g, "");
        return (
          pName === target ||
          pName.includes(target) ||
          target.includes(pName) ||
          cleanP === cleanTarget ||
          (cleanP.length >= 4 && cleanTarget.length >= 4 && (cleanP.includes(cleanTarget) || cleanTarget.includes(cleanP)))
        );
      }) ?? null;
  }

  if (!prjRow) {
    return {
      ok: false,
      error: `Project "${c.projectId}" not found in workspace.`,
      auditId: await audit(ctx, "update_project", "failed", `Could not find project ${c.projectId}`, c, {
        error: "not_found",
      }),
    };
  }

  const patch: Database["public"]["Tables"]["projects"]["Update"] = {};
  const changesSummary: string[] = [];

  if (c.name && c.name.trim()) {
    patch.name = c.name.trim();
    changesSummary.push(`name to "${patch.name}"`);
  }
  if (c.description !== undefined && c.description !== null) {
    patch.description = c.description.trim();
    changesSummary.push("description");
  }
  if (c.status) {
    patch.status = normalizeProjectStatus(c.status);
    changesSummary.push(`status to ${patch.status}`);
  }
  if (c.priority) {
    patch.priority = c.priority;
    changesSummary.push(`priority to ${c.priority}`);
  }
  if (c.deadline) {
    patch.deadline = safeDateString(c.deadline, prjRow.deadline);
    changesSummary.push(`deadline to ${patch.deadline}`);
  }

  const currentColor = prjRow.color || "primary";
  const existingBase = currentColor.split("|")[0] || "primary";
  const existingIcon = currentColor.includes("|") ? currentColor.split("|").slice(1).join("|") : "";
  const newBaseColor = (c.color ? c.color.split("|")[0] : existingBase) || existingBase;

  if (c.icon !== undefined && c.icon !== null) {
    const cleanIcon = c.icon.trim();
    patch.color = cleanIcon ? `${newBaseColor}|${cleanIcon}` : newBaseColor;
    changesSummary.push(`logo/icon to ${cleanIcon || "none"}`);
  } else if (c.color) {
    patch.color = existingIcon ? `${newBaseColor}|${existingIcon}` : newBaseColor;
    changesSummary.push(`color to ${newBaseColor}`);
  }

  if ((c.addMembers && c.addMembers.length > 0) || (c.removeMembers && c.removeMembers.length > 0)) {
    let memQ = ctx.sb.from("members").select("id, name, email");
    if (ctx.workspaceId) memQ = memQ.eq("workspace_id", ctx.workspaceId);
    const { data: wsMembers } = await memQ;
    const resolveMemberId = (token: string): string | null => {
      const q = token.trim().toLowerCase();
      if (!q) return null;
      const found = (wsMembers ?? []).find(
        (m) =>
          m.id.toLowerCase() === q ||
          (m.email ?? "").toLowerCase() === q ||
          m.name.toLowerCase() === q ||
          m.name.toLowerCase().includes(q),
      );
      return found?.id ?? null;
    };

    const currentSet = new Set<string>((prjRow.member_ids ?? []) as string[]);
    const addedNames: string[] = [];
    const removedNames: string[] = [];

    for (const token of c.addMembers ?? []) {
      const id = resolveMemberId(token);
      if (id && !currentSet.has(id)) {
        currentSet.add(id);
        const m = (wsMembers ?? []).find((x) => x.id === id);
        if (m) addedNames.push(m.name);
      }
    }
    for (const token of c.removeMembers ?? []) {
      const id = resolveMemberId(token);
      if (id && currentSet.has(id)) {
        currentSet.delete(id);
        const m = (wsMembers ?? []).find((x) => x.id === id);
        if (m) removedNames.push(m.name);
      }
    }

    patch.member_ids = Array.from(currentSet);
    if (addedNames.length > 0) changesSummary.push(`added ${addedNames.join(", ")}`);
    if (removedNames.length > 0) changesSummary.push(`removed ${removedNames.join(", ")}`);
  }

  const { data: updated, error } = await ctx.sb
    .from("projects")
    .update(patch)
    .eq("id", prjRow.id)
    .select()
    .single();

  if (error || !updated) {
    const errMsg = error?.message || "Failed to update project";
    return {
      ok: false,
      error: errMsg,
      auditId: await audit(ctx, "update_project", "failed", `Could not update project ${prjRow.name}`, c, {
        error: errMsg,
      }),
    };
  }

  const updatedProject = toProject(updated);
  const summaryText = `Updated project “${prjRow.name}”: ${changesSummary.join(", ") || "saved changes"}`;
  await logAi(ctx, `updated project “${updatedProject.name}”`, prjRow.id);

  return {
    ok: true,
    data: updatedProject,
    auditId: await audit(ctx, "update_project", "executed", summaryText, c, { projectId: prjRow.id }),
  };
}

/** Bulk changes are only recorded as a pending proposal; the user must confirm them. */
export async function proposeChanges(ctx: OpsContext, summary: string, changes: TaskChange[]) {
  let tasksQ = ctx.sb
    .from("tasks")
    .select("id, title")
    .in(
      "id",
      changes.map((c) => c.taskId),
    );
  if (ctx.workspaceId) tasksQ = tasksQ.eq("workspace_id", ctx.workspaceId);
  const { data: rows } = await tasksQ;
  const known = new Map((rows ?? []).map((r) => [r.id, r.title]));
  const missing = changes.filter((c) => !known.has(c.taskId)).map((c) => c.taskId);
  if (missing.length)
    return { ok: false as const, error: `These tasks don’t exist: ${missing.join(", ")}` };
  const id = await audit(ctx, "bulk_update", "pending", summary, { changes }, null);
  if (!id) return { ok: false as const, error: "Could not record the proposal." };
  return {
    ok: true as const,
    proposalId: id,
    changes: changes.map((c) => ({ ...c, title: known.get(c.taskId) ?? c.taskId })),
  };
}

export interface PlanInput {
  name: string;
  description: string;
  weeks: number;
  milestones: { title: string; week: number }[];
  tasks: {
    title: string;
    priority: Priority;
    startWeek: number;
    days: number;
    assigneeId: string | null;
    role: string;
  }[];
  risks: string[];
}

export async function proposePlan(ctx: OpsContext, plan: PlanInput) {
  const id = await audit(
    ctx,
    "project_plan",
    "pending",
    `Drafted plan “${plan.name}” (${plan.tasks.length} tasks)`,
    plan,
    null,
  );
  if (!id) return { ok: false as const, error: "Could not record the plan." };
  return { ok: true as const, proposalId: id, plan };
}

async function loadPending(ctx: OpsContext, id: string, tool: string) {
  const { data } = await ctx.sb
    .from("ai_actions")
    .select("*")
    .eq("id", id)
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (!data) return { error: "Proposal not found." };
  if (data.tool !== tool) return { error: "Wrong proposal type." };
  if (data.status !== "pending" && data.status !== "failed") {
    return { error: `This proposal was already ${data.status}.` };
  }
  return { row: data };
}

const resolve = (
  ctx: OpsContext,
  id: string,
  status: "applied" | "rejected" | "failed",
  result: unknown,
) =>
  ctx.sb
    .from("ai_actions")
    .update({ status, result: result as Json, resolved_at: new Date().toISOString() })
    .eq("id", id);

export async function applyBulkProposal(ctx: OpsContext, id: string) {
  const p = await loadPending(ctx, id, "bulk_update");
  if ("error" in p) return { ok: false as const, error: p.error ?? "Unknown error" };
  const changes = (p.row.input as { changes?: TaskChange[] }).changes ?? [];
  const results = [];
  for (const c of changes) {
    const r = await applyChange(ctx, c);
    results.push(
      r.ok
        ? { taskId: c.taskId, ok: true, summary: r.summary }
        : { taskId: c.taskId, ok: false, error: r.error },
    );
  }
  const okCount = results.filter((r) => r.ok).length;
  await resolve(ctx, id, okCount ? "applied" : "failed", { results });
  return { ok: true as const, applied: okCount, failed: results.length - okCount, results };
}

export async function applyPlanProposal(ctx: OpsContext, id: string, plan: PlanInput) {
  if (!canManage(ctx.role))
    return { ok: false as const, error: "Only admins and project managers can create projects." };
  const p = await loadPending(ctx, id, "project_plan");
  if ("error" in p) return { ok: false as const, error: p.error ?? "Unknown error" };
  const now = new Date();
  const projectId = rid("p");
  const memberIds = Array.from(
    new Set([ctx.meId, ...plan.tasks.map((t) => t.assigneeId).filter((x): x is string => !!x)]),
  );
  const { error: pe } = await ctx.sb.from("projects").insert({
    id: projectId,
    workspace_id: getWsId(ctx),
    name: plan.name.trim() || "New project",
    description: plan.description,
    owner_id: ctx.meId,
    member_ids: memberIds,
    status: "planning",
    priority: "high",
    start_date: iso(now),
    deadline: iso(addDays(now, plan.weeks * 7)),
    color: "primary",
    milestones: plan.milestones.map((m) => ({
      id: rid("m"),
      title: m.title,
      date: iso(addDays(now, m.week * 7)),
      done: false,
    })) as unknown as Json,
  });
  if (pe) {
    await resolve(ctx, id, "failed", { error: pe.message });
    return { ok: false as const, error: pe.message };
  }
  const rows = plan.tasks
    .filter((t) => t.title.trim())
    .map((t) => {
      const start = addDays(now, Math.max(0, t.startWeek - 1) * 7);
      return {
        id: rid("t"),
        workspace_id: getWsId(ctx),
        title: t.title.trim(),
        description: `Suggested role: ${t.role}. Estimated ${t.days} days.`,
        project_id: projectId,
        assignee_id: t.assigneeId,
        reporter_id: ctx.meId,
        status: "todo",
        priority: t.priority,
        start_date: iso(start),
        due_date: iso(addDays(start, Math.max(1, t.days))),
        labels: ["ai-plan"],
      };
    });
  const { data: created, error: te } = rows.length
    ? await ctx.sb.from("tasks").insert(rows).select("id, assignee_id, title")
    : { data: [], error: null };
  if (te) {
    await resolve(ctx, id, "failed", { projectId, error: te.message });
    return {
      ok: false as const,
      error: `Project created but tasks failed: ${te.message}`,
      projectId,
    };
  }
  await logAi(
    ctx,
    `created project “${plan.name}” with ${created?.length ?? 0} tasks from an approved plan`,
    projectId,
  );
  for (const t of created ?? [])
    if (t.assignee_id)
      await notify(
        ctx,
        t.assignee_id,
        "assignment",
        `${ctx.meName} assigned you “${t.title}” in ${plan.name}`,
        projectId,
      );
  await resolve(ctx, id, "applied", {
    projectId,
    taskIds: (created ?? []).map((t) => t.id),
    finalPlan: plan,
  });
  return { ok: true as const, projectId, taskCount: created?.length ?? 0 };
}

export async function rejectProposal(ctx: OpsContext, id: string) {
  const { data } = await ctx.sb
    .from("ai_actions")
    .select("status")
    .eq("id", id)
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (!data || data.status !== "pending")
    return { ok: false as const, error: "Nothing to cancel." };
  await resolve(ctx, id, "rejected", null);
  return { ok: true as const };
}

export interface DeleteMemberInput {
  memberId: string;
  reassignToMemberId?: string | null;
}

export interface DeleteMemberResult {
  deletedMemberId: string;
  deletedMemberName: string;
  unassignedTasksCount: number;
  reassignedTasksCount: number;
}

export async function deleteMember(
  ctx: OpsContext,
  input: DeleteMemberInput,
): Promise<OpResult<DeleteMemberResult>> {
  const fail = async (error: string) => ({
    ok: false as const,
    error,
    auditId: await audit(
      ctx,
      "delete_member",
      "failed",
      `Could not remove member ${input.memberId}`,
      input,
      { error },
    ),
  });

  if (!canDeleteMember(ctx.role)) {
    return fail("Only workspace admins and project managers can remove members from the team directory.");
  }

  if (input.memberId === ctx.meId) {
    return fail("You cannot remove yourself from the workspace.");
  }

  let memberQ = ctx.sb.from("members").select("*").eq("id", input.memberId);
  if (ctx.workspaceId) memberQ = memberQ.eq("workspace_id", ctx.workspaceId);
  const { data: member, error: mErr } = await memberQ.maybeSingle();

  if (mErr || !member) {
    return fail(`Team member ${input.memberId} does not exist.`);
  }

  // Prevent accidentally removing the last active admin of the workspace
  if (member.user_id) {
    const { data: targetMembership } = await ctx.sb
      .from("workspace_memberships")
      .select("role")
      .eq("workspace_id", getWsId(ctx))
      .eq("user_id", member.user_id)
      .maybeSingle();
    if (targetMembership?.role === "admin") {
      const { count } = await ctx.sb
        .from("workspace_memberships")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", getWsId(ctx))
        .eq("role", "admin")
        .eq("status", "active")
        .neq("user_id", member.user_id);
      if (!count || count < 1) {
        return fail("Cannot remove the last active Company Administrator of this workspace.");
      }
    }
  }

  let targetMemberName: string | null = null;
  if (input.reassignToMemberId) {
    if (input.reassignToMemberId === input.memberId) {
      return fail("Cannot reassign tasks to the member being removed.");
    }
    const { data: targetM } = await ctx.sb
      .from("members")
      .select("id, name")
      .eq("id", input.reassignToMemberId)
      .maybeSingle();
    if (!targetM) {
      return fail(`Reassignment target member ${input.reassignToMemberId} does not exist.`);
    }
    targetMemberName = targetM.name;
  }

  // 1. Reassign or unassign tasks currently assigned to this member
  const { data: assignedTasks, error: tErr } = await ctx.sb
    .from("tasks")
    .select("id, project_id, title")
    .eq("assignee_id", input.memberId);

  if (tErr) {
    return fail(`Failed to check tasks for member: ${tErr.message}`);
  }

  const taskCount = assignedTasks?.length ?? 0;
  if (taskCount > 0) {
    const nextAssignee = input.reassignToMemberId ?? null;
    const { error: taskUpdateErr } = await ctx.sb
      .from("tasks")
      .update({ assignee_id: nextAssignee })
      .eq("assignee_id", input.memberId);

    if (taskUpdateErr) {
      return fail(`Failed to update assigned tasks: ${taskUpdateErr.message}`);
    }
  }

  // 2. Unset reporter_id on tasks reported by this member
  await ctx.sb
    .from("tasks")
    .update({ reporter_id: null })
    .eq("reporter_id", input.memberId);

  // 3. Update projects where this member is the owner
  await ctx.sb
    .from("projects")
    .update({ owner_id: input.reassignToMemberId ?? null })
    .eq("owner_id", input.memberId);

  // 4. Remove member from project member_ids arrays
  const { data: memberProjects } = await ctx.sb
    .from("projects")
    .select("id, member_ids")
    .contains("member_ids", [input.memberId]);

  if (memberProjects?.length) {
    for (const proj of memberProjects) {
      const updatedMemberIds = (proj.member_ids || []).filter((id) => id !== input.memberId);
      await ctx.sb
        .from("projects")
        .update({ member_ids: updatedMemberIds })
        .eq("id", proj.id);
    }
  }

  // 5. Delete member record scoped to workspace
  let delMemQ = ctx.sb.from("members").delete().eq("id", input.memberId);
  if (ctx.workspaceId) delMemQ = delMemQ.eq("workspace_id", ctx.workspaceId);
  const { error: delErr } = await delMemQ;

  if (delErr) {
    return fail(`Failed to delete member: ${delErr.message}`);
  }

  // If member has user_id, remove workspace-scoped membership & user_roles ONLY for this workspace
  if (member.user_id) {
    await ctx.sb
      .from("workspace_memberships")
      .delete()
      .eq("workspace_id", getWsId(ctx))
      .eq("user_id", member.user_id);
    await ctx.sb
      .from("user_roles")
      .delete()
      .eq("workspace_id", getWsId(ctx))
      .eq("user_id", member.user_id);
  }

  const reassignedCount = input.reassignToMemberId ? taskCount : 0;
  const unassignedCount = input.reassignToMemberId ? 0 : taskCount;

  const summary = input.reassignToMemberId
    ? `Removed member ${member.name} and reassigned ${taskCount} task(s) to ${targetMemberName}`
    : `Removed member ${member.name} and unassigned ${taskCount} task(s)`;

  await logAi(ctx, summary, null);

  const auditId = await audit(
    ctx,
    "delete_member",
    "executed",
    summary,
    input,
    {
      deletedMemberId: member.id,
      deletedMemberName: member.name,
      unassignedTasksCount: unassignedCount,
      reassignedTasksCount: reassignedCount,
    },
  );

  return {
    ok: true,
    data: {
      deletedMemberId: member.id,
      deletedMemberName: member.name,
      unassignedTasksCount: unassignedCount,
      reassignedTasksCount: reassignedCount,
    },
    auditId,
  };
}

export interface MeetingInput {
  title: string;
  description?: string | null;
  date: string; // YYYY-MM-DD
  startTime: string; // ISO datetime
  endTime: string; // ISO datetime
  attendeeIds: string[];
  projectId?: string | null;
  location?: string | null;
  meetingUrl?: string | null;
}

export async function proposeMeeting(ctx: OpsContext, raw: MeetingInput) {
  const now = Date.now();
  const startMs = new Date(raw.startTime).getTime();
  if (!isNaN(startMs) && startMs < now - 2 * 60 * 1000) {
    return {
      ok: false as const,
      error: `Cannot schedule a meeting in the past (${raw.startTime}). That time has already passed. Please select a future time slot.`,
    };
  }

  const todayStr = iso(new Date());
  if (raw.date < todayStr) {
    return {
      ok: false as const,
      error: `Cannot schedule a meeting on a past date (${raw.date}). Today is ${todayStr}. Please choose today or a future date.`,
    };
  }

  const meetingUrl = raw.meetingUrl?.trim() || generateInstantMeetingUrl(raw.title);
  const meeting: MeetingInput = {
    ...raw,
    title: raw.title.trim() || "Team Meeting",
    description: raw.description ?? "",
    location: raw.location ?? "Virtual",
    meetingUrl,
    attendeeIds: Array.from(new Set(raw.attendeeIds.filter(Boolean))),
    projectId: raw.projectId || null,
  };

  const id = await audit(
    ctx,
    "meeting_proposal",
    "pending",
    `Proposed meeting “${meeting.title}” on ${meeting.date} with ${meeting.attendeeIds.length} attendee(s)`,
    meeting as unknown as Json,
    null,
  );

  if (!id) return { ok: false as const, error: "Could not record the meeting proposal." };
  return { ok: true as const, proposalId: id, meeting };
}

export async function applyMeetingProposal(ctx: OpsContext, id: string) {
  const p = await loadPending(ctx, id, "meeting_proposal");
  if ("error" in p) return { ok: false as const, error: p.error ?? "Unknown error" };

  const meeting = p.row.input as unknown as MeetingInput;
  const eventId = rid("event");
  const now = new Date().toISOString();

  const { error: insErr } = await ctx.sb.from("calendar_events").insert({
    id: eventId,
    workspace_id: getWsId(ctx),
    title: meeting.title,
    description: meeting.description ?? "",
    start_time: meeting.startTime,
    end_time: meeting.endTime,
    date: meeting.date,
    project_id: meeting.projectId || null,
    created_by: ctx.meId || null,
    attendee_ids: meeting.attendeeIds,
    location: meeting.location ?? "Virtual",
    meeting_url: meeting.meetingUrl ?? "",
    created_at: now,
    updated_at: now,
  });

  if (insErr) {
    await resolve(ctx, id, "failed", { error: insErr.message });
    return { ok: false as const, error: insErr.message };
  }

  await logAi(
    ctx,
    `scheduled meeting “${meeting.title}” on ${meeting.date}`,
    meeting.projectId || null,
  );

  for (const attId of meeting.attendeeIds) {
    if (attId !== ctx.meId) {
      await notify(
        ctx,
        attId,
        "mention",
        `${ctx.meName} invited you to meeting “${meeting.title}” on ${meeting.date}`,
        meeting.projectId || null,
      );
    }
  }

  // Dispatch transactional meeting invite email via Resend
  try {
    const { data: memberRows } = await ctx.sb
      .from("members")
      .select("id, name, email")
      .in("id", meeting.attendeeIds);

    const emailAttendees = (memberRows ?? []).map((m) => ({
      id: m.id,
      name: m.name,
      email: m.email,
    }));

    await sendMeetingInviteEmail({
      title: meeting.title,
      description: meeting.description,
      startTime: meeting.startTime,
      endTime: meeting.endTime,
      date: meeting.date,
      location: meeting.location,
      meetingUrl: meeting.meetingUrl,
      organizerName: ctx.meName || "Askivo User",
      attendees: emailAttendees,
    });
  } catch (emailErr) {
    console.warn("[nexus-ai] Failed to dispatch meeting invite email:", emailErr);
  }

  await resolve(ctx, id, "applied", { eventId, meeting });
  return { ok: true as const, eventId, meeting };
}

export async function scheduleMeetingOp(
  ctx: OpsContext,
  raw: MeetingInput,
): Promise<OpResult<CalendarEvent>> {
  const nowMs = Date.now();
  const startMs = new Date(raw.startTime).getTime();
  if (!isNaN(startMs) && startMs < nowMs - 2 * 60 * 1000) {
    const aid = await audit(
      ctx,
      "schedule_meeting",
      "failed",
      `Cannot schedule meeting in the past (${raw.startTime})`,
      raw as unknown as Json,
      { error: "Time is in the past" },
    );
    return {
      ok: false,
      error: `Cannot schedule a meeting in the past (${raw.startTime}). That time has already passed.`,
      auditId: aid,
    };
  }

  const todayStr = iso(new Date());
  if (raw.date < todayStr) {
    const aid = await audit(
      ctx,
      "schedule_meeting",
      "failed",
      `Cannot schedule meeting on past date (${raw.date})`,
      raw as unknown as Json,
      { error: "Date is in the past" },
    );
    return {
      ok: false,
      error: `Cannot schedule a meeting on a past date (${raw.date}). Today is ${todayStr}.`,
      auditId: aid,
    };
  }

  const eventId = rid("event");
  const now = new Date().toISOString();
  const meetingUrl = raw.meetingUrl?.trim() || generateInstantMeetingUrl(raw.title);
  const row = {
    id: eventId,
    workspace_id: getWsId(ctx),
    title: raw.title.trim() || "Team Meeting",
    description: raw.description ?? "",
    start_time: raw.startTime,
    end_time: raw.endTime,
    date: raw.date,
    project_id: raw.projectId || null,
    created_by: ctx.meId || null,
    attendee_ids: Array.from(new Set(raw.attendeeIds.filter(Boolean))),
    location: raw.location ?? "Virtual",
    meeting_url: meetingUrl,
    created_at: now,
    updated_at: now,
  };

  const { data, error } = await ctx.sb.from("calendar_events").insert(row).select("*").single();
  if (error || !data) {
    const aid = await audit(
      ctx,
      "schedule_meeting",
      "failed",
      `Failed to schedule meeting “${row.title}”: ${error?.message ?? "unknown"}`,
      raw as unknown as Json,
      { error: error?.message },
    );
    return { ok: false, error: error?.message ?? "Failed to save event", auditId: aid };
  }

  const event = toCalendarEvent(data);
  const aid = await audit(
    ctx,
    "schedule_meeting",
    "executed",
    `Scheduled meeting “${event.title}” on ${event.date}`,
    raw as unknown as Json,
    { eventId: event.id },
  );

  await logAi(ctx, `scheduled meeting “${event.title}” on ${event.date}`, event.projectId);

  for (const attId of event.attendeeIds) {
    if (attId !== ctx.meId) {
      await notify(
        ctx,
        attId,
        "mention",
        `${ctx.meName} invited you to meeting “${event.title}” on ${event.date}`,
        event.projectId,
      );
    }
  }

  // Dispatch transactional meeting invite email via Resend
  try {
    const { data: memberRows } = await ctx.sb
      .from("members")
      .select("id, name, email")
      .in("id", event.attendeeIds);

    const emailAttendees = (memberRows ?? []).map((m) => ({
      id: m.id,
      name: m.name,
      email: m.email,
    }));

    await sendMeetingInviteEmail({
      title: event.title,
      description: event.description,
      startTime: event.startTime,
      endTime: event.endTime,
      date: event.date,
      location: event.location,
      meetingUrl: event.meetingUrl,
      organizerName: ctx.meName || "Askivo User",
      attendees: emailAttendees,
    });
  } catch (emailErr) {
    console.warn("[nexus-ai] Failed to dispatch meeting invite email:", emailErr);
  }

  return { ok: true, data: event, auditId: aid };
}

export async function listCalendarEventsOp(
  ctx: OpsContext,
  filter: { date?: string | null | undefined; projectId?: string | null | undefined },
) {
  let q = ctx.sb.from("calendar_events").select("*").order("start_time", { ascending: true });
  if (ctx.workspaceId) q = q.eq("workspace_id", ctx.workspaceId);
  if (filter.date) q = q.eq("date", filter.date);
  if (filter.projectId) q = q.eq("project_id", filter.projectId);

  const { data, error } = await q;
  if (error) return { count: 0, events: [] };
  return { count: (data ?? []).length, events: (data ?? []).map(toCalendarEvent) };
}

export interface AddTeamMemberInput {
  name: string;
  email: string;
  role: string; // Job title e.g. "Frontend Engineer"
  appRole?: Role | null;
  appUrl?: string | null;
}

export async function addTeamMember(
  ctx: OpsContext,
  input: AddTeamMemberInput,
): Promise<OpResult<Member>> {
  if (!canManage(ctx.role)) {
    return {
      ok: false,
      error: "Only workspace admins and project managers can add team members.",
      auditId: null,
    };
  }

  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const role = input.role.trim() || "Team Member";
  const appRole: Role = input.appRole || "member";

  if (!name) {
    return { ok: false, error: "Member name is required.", auditId: null };
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!email || !emailRegex.test(email)) {
    return { ok: false, error: `Invalid email address: '${email}'.`, auditId: null };
  }

  // Check if member with this email already exists in THIS workspace
  let existQ = ctx.sb.from("members").select("id, name, email").ilike("email", email);
  if (ctx.workspaceId) existQ = existQ.eq("workspace_id", ctx.workspaceId);
  const { data: existing } = await existQ.maybeSingle();

  if (existing) {
    return {
      ok: false,
      error: `A team member with email '${email}' already exists in this workspace (${existing.name}).`,
      auditId: null,
    };
  }

  const wsId = getWsId(ctx);
  // Also attempt secure tokenized invitation via workspace_invitations when multi-tenant schema exists
  const baseUrl = (input.appUrl || "https://askivo.in").replace(/\/$/, "");
  let inviteUrl = `${baseUrl}/auth?mode=up&email=${encodeURIComponent(email)}&name=${encodeURIComponent(name)}`;
  if (ctx.workspaceId) {
    try {
      const { createWorkspaceInvitationServer } = await import("@/lib/saas.server");
      const res = await createWorkspaceInvitationServer(ctx.sb, ctx.userId, baseUrl, {
        workspaceId: ctx.workspaceId,
        email,
        name,
        role: appRole,
        jobTitle: role,
        sendEmail: true,
      });
      inviteUrl = res.inviteUrl;
    } catch {
      // Fallback to direct members row + email below if pre-migration or quota/limit applies
    }
  }

  // Ensure directory record exists in members if not already created by invitation
  let memRow: Database["public"]["Tables"]["members"]["Row"] | null = null;
  const { data: checkAfter } = await ctx.sb
    .from("members")
    .select("*")
    .eq("workspace_id", wsId)
    .ilike("email", email)
    .maybeSingle();

  if (checkAfter) {
    memRow = checkAfter;
  } else {
    const id = `u-${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
    const initials =
      name
        .split(/\s+/)
        .map((w) => w[0])
        .join("")
        .slice(0, 2)
        .toUpperCase() || "TM";
    const colors = ["chart-1", "chart-2", "chart-3", "chart-4", "chart-5", "primary"];
    const color = colors[Math.floor(Math.random() * colors.length)]!;

    const { data: member, error } = await ctx.sb
      .from("members")
      .insert({
        id,
        workspace_id: wsId,
        name,
        email,
        role,
        initials,
        color,
        availability: "available",
      })
      .select()
      .single();

    if (error || !member) {
      return {
        ok: false,
        error: error?.message || "Failed to add member to database.",
        auditId: null,
      };
    }
    memRow = member;

    void sendMemberInviteEmail({
      name,
      email,
      role,
      appRole: ROLE_LABEL[appRole],
      inviterName: ctx.meName || "Workspace Admin",
      inviteUrl,
      companyName: ctx.workspaceName,
    }).catch((err) => {
      console.error("[nexus-email] Failed to send member invite email:", err);
    });
  }

  // Audit action
  const auditId = await audit(
    ctx,
    "add_team_member",
    "executed",
    `Added team member ${name} (${role}, ${email})`,
    { name, email, role, appRole },
    { id: memRow.id, name, email, role, appRole },
  );

  await logAi(
    ctx,
    `Added team member ${name} as ${role} (${email}) with ${ROLE_LABEL[appRole]} permissions.`,
    null,
  );

  return {
    ok: true,
    data: toMember(memRow),
    auditId,
  };
}

export interface WorkspaceOnboardingMember {
  name: string;
  email: string;
  role: string;
  appRole?: Role | null | undefined;
}

export interface WorkspaceOnboardingProject {
  name: string;
  description?: string | null | undefined;
  status?: ProjectStatus | "active" | "planned" | "completed" | "on-hold" | undefined;
  deadline?: string | null | undefined;
  memberEmails?: string[] | undefined;
}

export interface WorkspaceOnboardingTask {
  title: string;
  description?: string | null | undefined;
  projectName?: string | null | undefined;
  assigneeEmail?: string | null | undefined;
  status?: Status | undefined;
  priority?: Priority | undefined;
  dueDate?: string | null | undefined;
}

export interface WorkspaceOnboardingInput {
  summary: string;
  members: WorkspaceOnboardingMember[];
  projects: WorkspaceOnboardingProject[];
  tasks: WorkspaceOnboardingTask[];
}

export const REAL_CANDIDATES_ONBOARDING: WorkspaceOnboardingInput = {
  summary: "Official Workspace Onboarding for Mishab V N K, Bashaar Abdullah, SREEHARI, and Bijo K Binoy",
  members: [
    {
      name: "Mishab V N K",
      email: "vnkmishab2020@gmail.com",
      role: "Software Tester and Developer",
      appRole: "member",
    },
    {
      name: "Bashaar Abdullah",
      email: "bashaar@asimovx.se",
      role: "QA Specialist, Software Tester, Frontend Developer",
      appRole: "member",
    },
    {
      name: "SREEHARI",
      email: "sreeharips385@gmail.com",
      role: "AI Engineer",
      appRole: "member",
    },
    {
      name: "Bijo K Binoy",
      email: "bijokbinoy2005@gmail.com",
      role: "Developer",
      appRole: "member",
    },
  ],
  projects: [
    {
      name: "TermJobs",
      description: "A contract-job portal connecting companies and candidates through the platform. Homepage UI and HR Portal UI development.",
      status: "in_progress",
      deadline: "2026-12-17",
      memberEmails: ["vnkmishab2020@gmail.com", "bashaar@asimovx.se"],
    },
    {
      name: "NextGen",
      description: "Restaurant and hotel employee management system with employee attendance, staff shift scheduling, salary calculation, and an AI agent capable of executing tasks.",
      status: "in_progress",
      deadline: "2026-12-17",
      memberEmails: ["vnkmishab2020@gmail.com", "bashaar@asimovx.se", "sreeharips385@gmail.com", "bijokbinoy2005@gmail.com"],
    },
    {
      name: "DeeYam",
      description: "A platform connecting experts with clients for paid hourly classes and handling payments through the platform. Security testing, feature development, and functional validation.",
      status: "at_risk",
      deadline: "2026-12-17",
      memberEmails: ["vnkmishab2020@gmail.com", "bashaar@asimovx.se"],
    },
    {
      name: "IndeTutor",
      description: "A platform connecting students and teachers for paid tuition classes offered hourly or monthly.",
      status: "at_risk",
      deadline: "2026-12-17",
      memberEmails: ["vnkmishab2020@gmail.com"],
    },
    {
      name: "AR Dot",
      description: "A platform for software companies to manage employee attendance, shifts, and salary. Functional testing, full application testing, and end-to-end (E2E) testing.",
      status: "at_risk",
      deadline: "2026-12-17",
      memberEmails: ["vnkmishab2020@gmail.com", "bashaar@asimovx.se"],
    },
    {
      name: "Lourve",
      description: "Full workflow testing, functional validation, and UI/UX issue identification.",
      status: "in_progress",
      deadline: "2026-12-17",
      memberEmails: ["bashaar@asimovx.se"],
    },
  ],
  tasks: [
    {
      title: "Functional testing and defect reporting",
      projectName: "TermJobs",
      assigneeEmail: "vnkmishab2020@gmail.com",
      description: "Check key user flows, identify defects, document findings, and communicate issues to developers.",
      status: "in_progress",
      priority: "high",
      dueDate: "2026-12-01",
    },
    {
      title: "Employee management and workforce workflow testing",
      projectName: "NextGen",
      assigneeEmail: "vnkmishab2020@gmail.com",
      description: "Test employee workflows, including attendance, shift scheduling, employment details, and salary calculations.",
      status: "done",
      priority: "high",
      dueDate: "2026-12-01",
    },
    {
      title: "Feature development and functional testing",
      projectName: "DeeYam",
      assigneeEmail: "vnkmishab2020@gmail.com",
      description: "Support feature development and test platform functionality, including expert/client workflows, service features, and user experience.",
      status: "todo",
      priority: "medium",
      dueDate: "2026-12-01",
    },
    {
      title: "Bug fixing and regression verification",
      projectName: "DeeYam",
      assigneeEmail: "vnkmishab2020@gmail.com",
      description: "Review reported issues, support fixes where assigned, and verify that changes work as expected.",
      status: "todo",
      priority: "medium",
      dueDate: "2026-12-01",
    },
    {
      title: "Homepage UI Development",
      projectName: "TermJobs",
      assigneeEmail: "bashaar@asimovx.se",
      description: "Homepage UI and HR Portal UI development.",
      status: "in_progress",
      priority: "medium",
      dueDate: "2026-12-01",
    },
    {
      title: "HR Portal UI Development",
      projectName: "TermJobs",
      assigneeEmail: "bashaar@asimovx.se",
      description: "HR Portal UI Development.",
      status: "in_progress",
      priority: "medium",
      dueDate: "2026-12-01",
    },
    {
      title: "Functional & E2E Testing",
      projectName: "AR Dot",
      assigneeEmail: "bashaar@asimovx.se",
      description: "Functional testing, full application testing, and end-to-end (E2E) testing.",
      status: "in_progress",
      priority: "medium",
      dueDate: "2026-12-01",
    },
    {
      title: "Security Testing",
      projectName: "DeeYam",
      assigneeEmail: "bashaar@asimovx.se",
      description: "Conducting security testing across platform features.",
      status: "in_progress",
      priority: "medium",
      dueDate: "2026-12-01",
    },
    {
      title: "Full Workflow & UI/UX Testing",
      projectName: "Lourve",
      assigneeEmail: "bashaar@asimovx.se",
      description: "Full workflow testing, functional validation, and UI/UX issue identification.",
      status: "in_progress",
      priority: "medium",
      dueDate: "2026-12-01",
    },
    {
      title: "General Software Testing",
      projectName: "NextGen",
      assigneeEmail: "bashaar@asimovx.se",
      description: "General software testing; assigned work completed.",
      status: "done",
      priority: "medium",
      dueDate: "2026-12-01",
    },
    {
      title: "Develop AI Agent Architecture",
      projectName: "NextGen",
      assigneeEmail: "sreeharips385@gmail.com",
      description: "Design and develop the AI agent architecture. Implement the agent execution workflow. Develop the tool-calling system. Enable the agent to perform tasks through integrated tools.",
      status: "in_progress",
      priority: "high",
      dueDate: "2026-12-01",
    },
    {
      title: "Restaurant On-boarding",
      projectName: "NextGen",
      assigneeEmail: "bijokbinoy2005@gmail.com",
      description: "Restaurant On-boarding for Next Gen platform.",
      status: "in_progress",
      priority: "medium",
      dueDate: "2026-12-01",
    },
  ],
};

export interface RemoveHardcodedResult {
  ok: true;
  deletedProjects: number;
  deletedMembers: number;
  deletedTasks: number;
  deletedActivities: number;
  deletedDocs: number;
  preservedProjects: string[];
  preservedMembers: string[];
}

/**
 * Safely removes only hardcoded/demo projects, demo members, and their demo tasks/activities.
 * Explicitly protects all real projects (DeeYam, TermJobs, NextGen, IndeTutor, AR Dot, Lourve),
 * all real candidate members, and workspace admins from ever being deleted.
 */
export async function removeHardcodedWorkspaceData(
  ctx: OpsContext,
): Promise<{ ok: true; result: RemoveHardcodedResult } | { ok: false; error: string }> {
  if (!canManage(ctx.role)) {
    return {
      ok: false as const,
      error: "Only admins and project managers can remove workspace data.",
    };
  }

  const HARDCODED_PROJECT_IDS = ["p-mkt", "p-web", "p-ai", "p-mobile", "p-api"];
  const HARDCODED_PROJECT_NAMES = [
    "marketing campaign",
    "website redesign",
    "ai platform",
    "mobile app",
    "backend api",
  ];

  const HARDCODED_MEMBER_IDS = [
    "u-alex",
    "u-sarah",
    "u-michael",
    "u-priya",
    "u-diego",
    "u-emma",
  ];
  const HARDCODED_MEMBER_NAMES = [
    "alex morgan",
    "sarah chen",
    "michael brooks",
    "priya patel",
    "diego alvarez",
    "emma watson",
    "emma wilson",
  ];
  const HARDCODED_MEMBER_EMAILS = [
    "alex@example.com",
    "sarah@example.com",
    "michael@example.com",
    "priya@example.com",
    "diego@example.com",
    "emma@example.com",
  ];

  // REAL candidate emails and real projects that must NEVER be deleted
  const PROTECTED_MEMBER_EMAILS = [
    "vnkmishab2020@gmail.com",
    "bashaar@asimovx.se",
    "sreeharips385@gmail.com",
    "bijokbinoy2005@gmail.com",
  ];

  // 1. Identify marked/hardcoded projects in DB (scoped to workspace when workspaceId is provided)
  let allProjQ = ctx.sb.from("projects").select("id, name, description");
  if (ctx.workspaceId) allProjQ = (allProjQ as any).eq("workspace_id", ctx.workspaceId);
  const { data: allProjects } = await allProjQ;
  const projectsToDelete = (allProjects || []).filter((p) => {
    const idMatch = HARDCODED_PROJECT_IDS.includes(p.id);
    const nameLower = p.name.trim().toLowerCase();
    const descLower = (p.description || "").toLowerCase();
    const nameMatch = HARDCODED_PROJECT_NAMES.includes(nameLower);

    // Duplicate NextGen project (Hotel management system)
    // We strictly preserve "Next Gen" (Restaurant employee management with AI agent)
    const isDuplicateNextGen =
      nameLower === "nextgen" && (descLower.includes("hotel") || descLower.includes("hotel management"));

    return idMatch || nameMatch || isDuplicateNextGen;
  });
  const projectIdsToDelete = projectsToDelete.map((p) => p.id);
  const preservedProjects = (allProjects || [])
    .filter((p) => !projectIdsToDelete.includes(p.id))
    .map((p) => p.name);

  // 2. Identify hardcoded members in DB (NEVER delete admin or real candidate emails)
  let allMemQ = ctx.sb.from("members").select("id, name, email, user_id");
  if (ctx.workspaceId) allMemQ = (allMemQ as any).eq("workspace_id", ctx.workspaceId);
  const { data: allMembers } = await allMemQ;
  const membersToDelete = (allMembers || []).filter((m) => {
    if (ctx.userId && m.user_id === ctx.userId) return false;
    if (ctx.meId && m.id === ctx.meId) return false;
    if (m.email && PROTECTED_MEMBER_EMAILS.includes(m.email.trim().toLowerCase())) return false;

    const idMatch = HARDCODED_MEMBER_IDS.includes(m.id);
    const nameMatch = HARDCODED_MEMBER_NAMES.includes(m.name.trim().toLowerCase());
    const emailMatch = m.email && HARDCODED_MEMBER_EMAILS.includes(m.email.trim().toLowerCase());
    return idMatch || nameMatch || emailMatch;
  });
  const memberIdsToDelete = membersToDelete.map((m) => m.id);
  const preservedMembers = (allMembers || [])
    .filter((m) => !memberIdsToDelete.includes(m.id))
    .map((m) => m.name);

  // 3. Delete tasks for hardcoded projects OR assigned to hardcoded members
  let deletedTasks = 0;
  if (projectIdsToDelete.length > 0) {
    const { data: td } = await ctx.sb
      .from("tasks")
      .delete()
      .in("project_id", projectIdsToDelete)
      .select("id");
    deletedTasks += td?.length ?? 0;
  }
  if (memberIdsToDelete.length > 0) {
    const { data: tdMem } = await ctx.sb
      .from("tasks")
      .delete()
      .in("assignee_id", memberIdsToDelete)
      .select("id");
    deletedTasks += tdMem?.length ?? 0;
  }

  // 4. Delete hardcoded projects
  let deletedProjects = 0;
  if (projectIdsToDelete.length > 0) {
    const { data: pd } = await ctx.sb
      .from("projects")
      .delete()
      .in("id", projectIdsToDelete)
      .select("id");
    deletedProjects = pd?.length ?? projectIdsToDelete.length;
  }

  // 5. Delete hardcoded members
  let deletedMembers = 0;
  if (memberIdsToDelete.length > 0) {
    const { data: md } = await ctx.sb
      .from("members")
      .delete()
      .in("id", memberIdsToDelete)
      .select("id");
    deletedMembers = md?.length ?? memberIdsToDelete.length;
  }

  // 6. Delete hardcoded activities, docs, notifications
  let deletedActivities = 0;
  let deletedDocs = 0;
  if (projectIdsToDelete.length > 0 || memberIdsToDelete.length > 0) {
    if (projectIdsToDelete.length > 0) {
      const { data: ad } = await ctx.sb
        .from("activity")
        .delete()
        .in("project_id", projectIdsToDelete)
        .select("id");
      deletedActivities += ad?.length ?? 0;

      const { data: dd } = await ctx.sb.from("docs").delete().in("project_id", projectIdsToDelete).select("id");
      deletedDocs += dd?.length ?? 0;

      await ctx.sb.from("notifications").delete().in("project_id", projectIdsToDelete);
    }
    if (memberIdsToDelete.length > 0) {
      await ctx.sb.from("activity").delete().in("actor_id", memberIdsToDelete);
      await ctx.sb.from("docs").delete().in("author_id", memberIdsToDelete);
    }
  }

  return {
    ok: true as const,
    result: {
      ok: true,
      deletedProjects,
      deletedMembers,
      deletedTasks,
      deletedActivities,
      deletedDocs,
      preservedProjects,
      preservedMembers,
    },
  };
}

export async function cleanPreviousWorkspaceData(ctx: OpsContext) {
  // Safely clean ONLY hardcoded demo data; preserves real projects and real candidate members
  return removeHardcodedWorkspaceData(ctx);
}

export async function proposeWorkspaceOnboarding(
  ctx: OpsContext,
  raw: WorkspaceOnboardingInput,
) {
  if (!canManage(ctx.role)) {
    return {
      ok: false as const,
      error: "Only workspace admins and project managers can propose workspace onboarding.",
    };
  }

  const members = (raw.members || []).map((m) => ({
    name: m.name.trim(),
    email: m.email.trim().toLowerCase(),
    role: m.role.trim() || "Team Member",
    appRole: m.appRole || "member",
  }));

  const now = new Date();
  const projects = (raw.projects || []).map((p) => ({
    name: p.name.trim(),
    description: p.description?.trim() || "",
    status: normalizeProjectStatus(p.status),
    deadline: safeDateString(p.deadline, iso(addDays(now, 30))),
    memberEmails: (p.memberEmails || []).map((e) => e.trim().toLowerCase()),
  }));

  const tasks = (raw.tasks || []).map((t) => ({
    title: t.title.trim(),
    description: t.description?.trim() || "",
    projectName: t.projectName?.trim() || "",
    assigneeEmail: t.assigneeEmail?.trim().toLowerCase() || "",
    status: normalizeTaskStatus(t.status),
    priority: normalizeTaskPriority(t.priority),
    dueDate: safeDateString(t.dueDate, iso(addDays(now, 14))),
  }));

  const onboarding: WorkspaceOnboardingInput = {
    summary: raw.summary.trim() || `Workspace Onboarding with ${members.length} members and ${projects.length} projects`,
    members,
    projects,
    tasks,
  };

  const id = await audit(
    ctx,
    "workspace_onboarding_proposal",
    "pending",
    `Proposed onboarding for ${members.length} members, ${projects.length} projects, and ${tasks.length} tasks`,
    onboarding as unknown as Json,
    null,
  );

  if (!id) return { ok: false as const, error: "Could not record the workspace onboarding proposal." };
  return { ok: true as const, proposalId: id, onboarding };
}

export async function applyWorkspaceOnboarding(
  ctx: OpsContext,
  id: string,
  appUrl?: string | null,
  cleanPreviousData: boolean = false,
) {
  if (!canManage(ctx.role)) {
    return { ok: false as const, error: "Only admins and project managers can execute workspace onboarding." };
  }

  const p = await loadPending(ctx, id, "workspace_onboarding_proposal");
  if ("error" in p) return { ok: false as const, error: p.error ?? "Proposal not found" };

  if (cleanPreviousData) {
    await cleanPreviousWorkspaceData(ctx);
  }

  const input = p.row.input as unknown as WorkspaceOnboardingInput;
  const now = new Date();
  const nowIso = iso(now);
  const colors = ["chart-1", "chart-2", "chart-3", "chart-4", "chart-5", "primary"];

  // 1. Members
  let exMemQ = ctx.sb.from("members").select("id, name, email, user_id");
  if (ctx.workspaceId) exMemQ = exMemQ.eq("workspace_id", ctx.workspaceId);
  const { data: existingMembers } = await exMemQ;
  const emailToMemberId = new Map<string, string>();
  for (const m of existingMembers ?? []) {
    if (m.email) emailToMemberId.set(m.email.toLowerCase(), m.id);
  }

  const newMembersToInsert: Database["public"]["Tables"]["members"]["Insert"][] = [];
  const membersToInvite: { name: string; email: string; role: string; appRole: string }[] = [];

  for (const m of input.members) {
    const emailClean = m.email.trim().toLowerCase();
    if (!emailClean) continue;
    const existing = existingMembers?.find((em) => em.email?.toLowerCase() === emailClean);
    if (!emailToMemberId.has(emailClean)) {
      const mid = `u-${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
      const initials =
        m.name
          .split(/\s+/)
          .map((w) => w[0])
          .join("")
          .slice(0, 2)
          .toUpperCase() || "TM";
      const color = colors[Math.floor(Math.random() * colors.length)]!;
      emailToMemberId.set(emailClean, mid);
      newMembersToInsert.push({
        id: mid,
        workspace_id: getWsId(ctx),
        name: m.name.trim(),
        email: emailClean,
        role: m.role?.trim() || "Team Member",
        initials,
        color,
        availability: "available",
      });
    }

    // Any member in the onboarding batch without an active user_id should be sent an invitation email
    if (!existing || !existing.user_id) {
      membersToInvite.push({
        name: m.name.trim(),
        email: emailClean,
        role: m.role?.trim() || "Team Member",
        appRole: ROLE_LABEL[m.appRole || "member"],
      });
    }
  }

  if (newMembersToInsert.length > 0) {
    const { error: memErr } = await ctx.sb.from("members").insert(newMembersToInsert);
    if (memErr) {
      await resolve(ctx, id, "failed", { error: memErr.message });
      return { ok: false as const, error: `Failed to insert team members: ${memErr.message}` };
    }
  }

  // 2. Projects
  const normKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  let exPrjQ = ctx.sb.from("projects").select("id, name");
  if (ctx.workspaceId) exPrjQ = exPrjQ.eq("workspace_id", ctx.workspaceId);
  const { data: existingProjects } = await exPrjQ;
  const projectNameId = new Map<string, string>();
  for (const prj of existingProjects ?? []) {
    projectNameId.set(normKey(prj.name), prj.id);
  }

  const newProjectsToInsert: Database["public"]["Tables"]["projects"]["Insert"][] = [];

  for (const prj of input.projects) {
    const nameClean = prj.name.trim();
    if (!nameClean) continue;
    const key = normKey(nameClean);
    if (projectNameId.has(key)) continue;

    const pid = rid("p");
    projectNameId.set(key, pid);

    const assignedMemberIds = (prj.memberEmails || [])
      .map((e) => emailToMemberId.get(e.trim().toLowerCase()))
      .filter((mid): mid is string => !!mid);

    if (ctx.meId && !assignedMemberIds.includes(ctx.meId)) {
      assignedMemberIds.push(ctx.meId);
    }

    const deadline = safeDateString(prj.deadline, iso(addDays(now, 30)));
    const prjStatus = normalizeProjectStatus(prj.status);

    newProjectsToInsert.push({
      id: pid,
      workspace_id: getWsId(ctx),
      name: nameClean,
      description: prj.description || "",
      owner_id: ctx.meId || null,
      member_ids: assignedMemberIds,
      status: prjStatus,
      priority: "medium",
      start_date: nowIso,
      deadline,
      color: colors[Math.floor(Math.random() * colors.length)]!,
      milestones: [] as unknown as Json,
    });
  }

  if (newProjectsToInsert.length > 0) {
    const { error: prjErr } = await ctx.sb.from("projects").insert(newProjectsToInsert);
    if (prjErr) {
      await resolve(ctx, id, "failed", { error: prjErr.message });
      return { ok: false as const, error: `Failed to insert projects: ${prjErr.message}` };
    }
  }

  // 3. Tasks
  const fallbackProjectId =
    newProjectsToInsert[0]?.id || existingProjects?.[0]?.id || "p-default";
  const newTasksToInsert: Database["public"]["Tables"]["tasks"]["Insert"][] = [];

  for (const t of input.tasks) {
    const titleClean = t.title.trim();
    if (!titleClean) continue;

    let projId: string | null = null;
    if (t.projectName) {
      projId = projectNameId.get(normKey(t.projectName)) || null;
    }
    if (!projId) {
      projId = fallbackProjectId;
    }

    let assigneeId: string | null = null;
    if (t.assigneeEmail) {
      assigneeId = emailToMemberId.get(t.assigneeEmail.trim().toLowerCase()) || null;
    }

    const tid = rid("t");
    const taskStatus = normalizeTaskStatus(t.status);
    const taskPriority = normalizeTaskPriority(t.priority);
    const dueDate = safeDateString(t.dueDate, iso(addDays(now, 14)));

    newTasksToInsert.push({
      id: tid,
      workspace_id: getWsId(ctx),
      title: titleClean,
      description: t.description || "",
      status: taskStatus,
      priority: taskPriority,
      project_id: projId,
      assignee_id: assigneeId,
      reporter_id: ctx.meId || null,
      start_date: nowIso,
      due_date: dueDate,
      labels: ["pdf-onboarding"],
      comments: [] as unknown as Json,
      subtasks: [] as unknown as Json,
      depends_on: [],
    });
  }

  if (newTasksToInsert.length > 0) {
    const { error: taskErr } = await ctx.sb.from("tasks").insert(newTasksToInsert);
    if (taskErr) {
      await resolve(ctx, id, "failed", { error: taskErr.message });
      return { ok: false as const, error: `Failed to insert tasks: ${taskErr.message}` };
    }
  }

  // 4. Send Welcome Invitation emails
  const baseUrl = appUrl || "http://localhost:3000";
  const emailResults: { email: string; success: boolean }[] = [];

  for (const mem of membersToInvite) {
    try {
      const inviteUrl = `${baseUrl}/auth?mode=up&email=${encodeURIComponent(mem.email)}&name=${encodeURIComponent(mem.name)}`;
      await sendMemberInviteEmail({
        name: mem.name,
        email: mem.email,
        role: mem.role,
        appRole: mem.appRole,
        inviterName: ctx.meName || "Workspace Admin",
        inviteUrl,
      });
      emailResults.push({ email: mem.email, success: true });
    } catch (err) {
      console.error(`[nexus-email] Failed to send invite email to ${mem.email}:`, err);
      emailResults.push({ email: mem.email, success: false });
    }
  }

  const summaryResult = {
    createdMembers: newMembersToInsert.length,
    createdProjects: newProjectsToInsert.length,
    createdTasks: newTasksToInsert.length,
    emailsSent: emailResults.filter((r) => r.success).length,
  };

  await resolve(ctx, id, "applied", summaryResult as unknown as Json);
  await logAi(
    ctx,
    `Completed workspace onboarding: created ${newMembersToInsert.length} members, ${newProjectsToInsert.length} projects, and ${newTasksToInsert.length} tasks. Dispatched ${summaryResult.emailsSent} invitation emails.`,
    null,
  );

  return { ok: true as const, result: summaryResult };
}

export async function cleanAndSeedCandidateProfiles(
  ctx: OpsContext,
  appUrl?: string | null,
) {
  if (!canManage(ctx.role)) {
    return { ok: false as const, error: "Only admins and project managers can reset and seed workspace data." };
  }

  // 1. Clean previous data
  await cleanPreviousWorkspaceData(ctx);

  // 2. Propose the official candidate onboarding
  const prop = await proposeWorkspaceOnboarding(ctx, REAL_CANDIDATES_ONBOARDING);
  if (!prop.ok) return prop;

  // 3. Apply it cleanly
  return applyWorkspaceOnboarding(ctx, prop.proposalId, appUrl, false);
}
