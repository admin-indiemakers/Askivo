// Testing & QA Issue operations performed by Askivo AI on behalf of the signed-in user.
// Runs under the user's RLS-scoped Supabase client and records every write to ai_actions + activity.
import type { Json } from "@/integrations/supabase/types";
import { testingIssuePatchToRow, toTestingIssue } from "@/lib/db-map";
import type {
  TestingIssue,
  TestingIssuePriority,
  TestingIssueSeverity,
  TestingIssueStatus,
} from "@/lib/types";
import type { OpResult, OpsContext } from "./workspace-ops";

const rid = (p: string) => `${p}-${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;

const getWsId = (ctx: OpsContext) => ctx.workspaceId || "ws-default";

async function testingAudit(
  ctx: OpsContext,
  tool: string,
  status: "executed" | "failed",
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
  if (error) console.error("[nexus-ai] Testing audit write failed", error.message);
  return data?.id ?? null;
}

export async function loadTestingSnapshot(ctx: OpsContext) {
  let q = (ctx.sb as any)
    .from("testing_issues")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(150);
  if (ctx.workspaceId) q = q.eq("workspace_id", ctx.workspaceId);
  const { data, error } = await q;
  if (error) {
    return { available: false as const, issues: [] as TestingIssue[] };
  }
  return {
    available: true as const,
    issues: ((data ?? []) as Record<string, any>[]).map(toTestingIssue),
  };
}

export async function createTestingIssueOp(
  ctx: OpsContext,
  input: {
    issueKey: string;
    projectId: string;
    title: string;
    description?: string;
    category?: string;
    priority?: TestingIssuePriority;
    severity?: TestingIssueSeverity;
    assigneeId?: string | null;
    stepsToReproduce?: string;
    expectedResult?: string;
    actualResult?: string;
    environment?: string;
    labels?: string[];
  },
): Promise<OpResult<{ issue: TestingIssue }>> {
  const now = new Date().toISOString();
  const issue: TestingIssue = {
    id: rid("iss"),
    issueKey: input.issueKey,
    projectId: input.projectId,
    title: input.title.trim(),
    description: (input.description ?? "").trim(),
    category: input.category || "UI/UX",
    priority: input.priority || "P2",
    severity: input.severity || "Major",
    status: "open",
    assigneeId: input.assigneeId ?? null,
    reporterId: ctx.meId || null,
    dueDate: null,
    stepsToReproduce: (input.stepsToReproduce ?? "").trim(),
    expectedResult: (input.expectedResult ?? "").trim(),
    actualResult: (input.actualResult ?? "").trim(),
    reproducibility: "Always",
    environment: (input.environment ?? "").trim(),
    browser: "",
    device: "",
    os: "",
    appVersion: "",
    affectedModule: "",
    url: "",
    labels: input.labels ?? [],
    attachments: [],
    relatedTaskIds: [],
    relatedIssueIds: [],
    duplicateOfId: null,
    githubIssueNumber: null,
    githubIssueUrl: null,
    githubSyncStatus: "not_linked",
    githubPrUrl: null,
    githubBranch: null,
    statusReason: "",
    archived: false,
    createdAt: now,
    updatedAt: now,
  };

  const { error } = await (ctx.sb as any)
    .from("testing_issues")
    .insert({ id: issue.id, workspace_id: getWsId(ctx), ...testingIssuePatchToRow(issue) });

  if (error) {
    const auditId = await testingAudit(ctx, "create_testing_issue", "failed", error.message, input, null);
    return { ok: false, auditId, error: String(error.message || "Failed to create testing issue") };
  }

  const summary = `Reported ${issue.issueKey} "${issue.title}" (${issue.priority}, ${issue.severity})`;
  const actionId = await testingAudit(ctx, "create_testing_issue", "executed", summary, input, {
    id: issue.id,
    issueKey: issue.issueKey,
  });

  await ctx.sb.from("activity").insert({
    workspace_id: getWsId(ctx),
    actor_id: "ai",
    on_behalf_of: ctx.meId,
    text: `${summary} (for ${ctx.meName})`,
    project_id: issue.projectId,
  });

  return { ok: true, auditId: actionId, data: { issue } };
}

export async function updateTestingIssueOp(
  ctx: OpsContext,
  existing: TestingIssue,
  patch: {
    status?: TestingIssueStatus | null;
    priority?: TestingIssuePriority | null;
    severity?: TestingIssueSeverity | null;
    assigneeId?: string | null;
    statusReason?: string | null;
  },
): Promise<OpResult<{ issue: TestingIssue }>> {
  const next: Partial<TestingIssue> = {
    updatedAt: new Date().toISOString(),
  };
  if (patch.status) next.status = patch.status;
  if (patch.priority) next.priority = patch.priority;
  if (patch.severity) next.severity = patch.severity;
  if (patch.assigneeId !== undefined) next.assigneeId = patch.assigneeId;
  if (patch.statusReason !== undefined && patch.statusReason !== null) {
    next.statusReason = patch.statusReason;
  }

  let updQ = (ctx.sb as any)
    .from("testing_issues")
    .update(testingIssuePatchToRow(next))
    .eq("id", existing.id);
  if (ctx.workspaceId) updQ = updQ.eq("workspace_id", ctx.workspaceId);
  const { error } = await updQ;

  if (error) {
    const auditId = await testingAudit(ctx, "update_testing_issue", "failed", error.message, patch, null);
    return { ok: false, auditId, error: String(error.message || "Failed to update testing issue") };
  }

  const updated = { ...existing, ...next };
  const summary = `Updated ${existing.issueKey} "${existing.title}"`;
  const actionId = await testingAudit(ctx, "update_testing_issue", "executed", summary, patch, {
    id: existing.id,
    status: updated.status,
  });

  await ctx.sb.from("activity").insert({
    workspace_id: getWsId(ctx),
    actor_id: "ai",
    on_behalf_of: ctx.meId,
    text: `${summary} (for ${ctx.meName})`,
    project_id: existing.projectId,
  });

  return { ok: true, auditId: actionId, data: { issue: updated } };
}
