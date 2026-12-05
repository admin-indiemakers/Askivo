// Askivo AI chat agent: grounded workspace Q&A plus permission-checked actions.
import { createOpenAI } from "@ai-sdk/openai";
import { convertToModelMessages, stepCountIs, streamText, tool, type UIMessage } from "ai";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { z } from "zod/v4";
import type { Database, Json } from "@/integrations/supabase/types";
import { toMember, toProject, toTask, type Role } from "@/lib/db-map";
import { fetchWebsiteSnapshot } from "./web-snapshot.server";
import type { Priority, Status } from "@/lib/types";
import { daysUntil, isOverdue, projectStats } from "@/lib/selectors";
import { canManage, ROLE_LABEL } from "@/lib/permissions";
import {
  addTeamMember,
  cleanAndSeedCandidateProfiles,
  createTask,
  deleteMember,
  listCalendarEventsOp,
  proposeChanges,
  proposeMeeting,
  proposePlan,
  proposeWorkspaceOnboarding,
  removeHardcodedWorkspaceData,
  resolveContext,
  scheduleMeetingOp,
  updateProjectOp,
  updateTask,
  type OpsContext,
} from "./workspace-ops";
import {
  completeCrmActivityOp,
  createCrmCompanyOp,
  createCrmContactOp,
  createCrmDealOp,
  loadCrmSnapshot,
  logCrmActivityOp,
  updateCrmDealOp,
} from "./crm-ops";
import {
  createTestingIssueOp,
  loadTestingSnapshot,
  updateTestingIssueOp,
} from "./testing-ops";
import { nextTestingIssueKey, projectTestingStats, workspaceTestingStats } from "@/lib/selectors";
import { loadWorkspaceSettingsServer } from "@/lib/workspace-settings.server";
import {
  getOptionalAdminClient,
  isMissingMultiTenantSchema,
  recordAiUsageServer,
  requireSuperAdmin,
  resolveServerAiCredential,
  resolveWorkspaceAuthorization,
} from "@/lib/saas.server";
import { decryptSecretValue } from "@/lib/saas-crypto.server";
import { buildSuperAdminTools } from "./super-admin-tools.server";

const MODEL = "openai/gpt-6-astra";
const json = (status: number, message: string) => Response.json({ error: message }, { status });

// Adapts Gemini's OpenAI-compatible SSE stream to include tool_call.index required by @ai-sdk/openai
function createGeminiFetch() {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await fetch(input, init);
    if (!response.body) return response;

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();
    let buffer = "";

    const stream = new ReadableStream({
      async pull(controller) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            if (buffer.length > 0) {
              controller.enqueue(encoder.encode(buffer));
            }
            controller.close();
            return;
          }

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          let transformedChunk = "";
          for (const line of lines) {
            if (line.startsWith("data: ") && line.trim() !== "data: [DONE]") {
              try {
                const json = JSON.parse(line.slice(6));
                if (json.choices && Array.isArray(json.choices)) {
                  for (const choice of json.choices) {
                    if (choice.delta?.tool_calls && Array.isArray(choice.delta.tool_calls)) {
                      choice.delta.tool_calls.forEach(
                        (tc: Record<string, unknown>, idx: number) => {
                          if (tc["index"] === undefined) {
                            tc["index"] = idx;
                          }
                        },
                      );
                    }
                  }
                }
                transformedChunk += "data: " + JSON.stringify(json) + "\n";
              } catch {
                transformedChunk += line + "\n";
              }
            } else {
              transformedChunk += line + "\n";
            }
          }

          if (transformedChunk.length > 0) {
            controller.enqueue(encoder.encode(transformedChunk));
            return;
          }
        }
      },
      cancel() {
        reader.cancel();
      },
    });

    return new Response(stream, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  };
}

export function userClient(token: string) {
  const url = process.env["SUPABASE_URL"]!;
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
  return createClient<Database>(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: {
      headers: { Authorization: `Bearer ${token}` },
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`)
          h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
}

async function loadWorkspace(ctx: OpsContext) {
  const wsId = ctx.workspaceId;
  let mq = ctx.sb.from("members").select("*");
  let pq = ctx.sb.from("projects").select("*");
  let tq = ctx.sb.from("tasks").select("*");
  let rq = ctx.sb.from("user_roles").select("user_id, role");
  if (wsId) {
    mq = mq.eq("workspace_id", wsId);
    pq = pq.eq("workspace_id", wsId);
    tq = tq.eq("workspace_id", wsId);
    rq = rq.eq("workspace_id", wsId);
  }
  const [[m, p, t, r], crm, testing] = await Promise.all([
    Promise.all([mq, pq, tq, rq]),
    loadCrmSnapshot(ctx),
    loadTestingSnapshot(ctx),
  ]);
  const err = [m, p, t, r].find((x) => x.error)?.error;
  if (err) throw new Error(err.message);
  const roles = new Map((r.data ?? []).map((x) => [x.user_id, x.role]));
  return {
    members: (m.data ?? []).map((x) => ({
      ...toMember(x),
      appRole: x.user_id ? (roles.get(x.user_id) ?? null) : null,
    })),
    projects: (p.data ?? []).map(toProject),
    tasks: (t.data ?? []).map(toTask),
    crm,
    testing,
  };
}

const status = z.enum(["backlog", "todo", "in_progress", "in_review", "done"]);
const priority = z.enum(["low", "medium", "high", "urgent"]);
const crmDealStage = z.enum(["new_lead", "in_progress", "proposal", "closed_won", "closed_lost"]);
const crmDealKind = z.enum(["lead", "deal"]);
const crmCompanyStatus = z.enum([
  "new_lead",
  "in_progress",
  "proposal",
  "onboarding",
  "closed_won",
  "onboarded",
]);
const crmContactStatus = z.enum(["active", "nurturing", "customer", "inactive"]);
const crmActivityType = z.enum(["call", "meeting", "email", "follow_up"]);

export function extractLatestUploadedImage(messages: UIMessage[]): { url: string; name: string } | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m || m.role !== "user") continue;
    for (const p of m.parts) {
      if (p.type !== "text" || !p.text) continue;
      // Pattern 1: [Attached Project Logo / Image: filename] ... Image URL / Data: <url>
      const match = p.text.match(
        /\[Attached (?:Project Logo \/ )?Image:\s*([^\]\n]+)\][\s\S]*?(?:Image URL \/ Data|Image URL|Data):\s*(\S+)/i,
      );
      if (match && match[2]) {
        return { name: match[1]?.trim() || "logo.png", url: match[2]?.trim() || "" };
      }
      // Pattern 2: direct data URL in text
      const directDataMatch = p.text.match(/(data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+)/);
      if (directDataMatch && directDataMatch[1]) {
        return { name: "uploaded_image.png", url: directDataMatch[1] };
      }
    }
  }
  return null;
}

export async function persistImageToStorageIfPossible(
  adminSb: SupabaseClient<Database>,
  dataUrlOrUrl: string,
  nameHint: string,
  workspaceId = "ws-default",
): Promise<string> {
  if (!dataUrlOrUrl || !dataUrlOrUrl.startsWith("data:image/")) {
    return dataUrlOrUrl;
  }
  try {
    const match = dataUrlOrUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) return dataUrlOrUrl;
    const contentType = match[1] || "image/png";
    const base64Data = match[2] || "";
    const buffer = Buffer.from(base64Data, "base64");
    const safeName = (nameHint || "logo.png").replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `${workspaceId}/logos/${Date.now()}-${safeName}`;

    const { error } = await adminSb.storage.from("workspace-docs").upload(storagePath, buffer, {
      contentType,
      upsert: true,
    });

    if (!error) {
      const { data } = await adminSb.storage
        .from("workspace-docs")
        .createSignedUrl(storagePath, 60 * 60 * 24 * 365);
      if (data?.signedUrl) return data.signedUrl;
    }
  } catch (err) {
    console.warn("[upload-image] could not persist to workspace-docs storage:", err);
  }
  return dataUrlOrUrl;
}

function buildTools(
  ctx: OpsContext,
  appUrl?: string,
  latestUploadedImage?: { url: string; name: string } | null,
  allowedTools?: Record<string, boolean>,
  allowedModules?: { salesCrm?: boolean; testing?: boolean },
) {
  const brief = (w: Awaited<ReturnType<typeof loadWorkspace>>, tk: ReturnType<typeof toTask>) => ({
    id: tk.id,
    title: tk.title,
    project: w.projects.find((p) => p.id === tk.projectId)?.name ?? tk.projectId,
    projectId: tk.projectId,
    assignee: w.members.find((m) => m.id === tk.assigneeId)?.name ?? null,
    assigneeId: tk.assigneeId,
    status: tk.status,
    priority: tk.priority,
    dueDate: tk.dueDate,
    overdue: isOverdue(tk),
    daysUntilDue: daysUntil(tk.dueDate),
  });

  const allTools = {
    get_team_workload: tool({
      description:
        "Current workload of every team member, computed from live task assignments: open/active task counts, overdue, due in 7 days, and their self-set availability status. Use whenever the user asks 'list the members', 'who is free', 'who has nothing assigned', 'whose bucket is empty', capacity, team workload, or member assignments.",
      inputSchema: z.object({}),
      execute: async () => {
        const w = await loadWorkspace(ctx);
        return {
          note: "availabilityStatus is the status each person set themselves; there is no calendar or working-hours data. 'Free' can only be inferred from assignments.",
          members: w.members.map((m) => {
            const mine = w.tasks.filter((x) => x.assigneeId === m.id);
            const open = mine.filter((x) => x.status !== "done");
            const active = open.filter(
              (x) => x.status === "in_progress" || x.status === "in_review",
            );
            return {
              id: m.id,
              name: m.name,
              email: m.email ?? null,
              jobTitle: m.role,
              availabilityStatus: m.availability,
              hasAccount: !!m.userId,
              openTasks: open.length,
              activeTasks: active.length,
              overdue: open.filter(isOverdue).length,
              dueNext7Days: open.filter((x) => {
                const n = daysUntil(x.dueDate);
                return n >= 0 && n <= 7;
              }).length,
              completedTotal: mine.length - open.length,
              hasNothingAssigned: open.length === 0,
            };
          }),
        };
      },
    }),
    search_members: tool({
      description:
        "Search or lookup team members in the workspace by name, email address, job title, role, or member ID. Use this whenever the user asks about a team member, asks who is associated with a specific email address (e.g. 'ashk68799@gmail.com'), or needs member contact details.",
      inputSchema: z.object({
        query: z
          .string()
          .nullish()
          .describe(
            "Search query: email address, full or partial name, job title, or member ID. Leave empty or null to list all workspace members.",
          ),
      }),
      execute: async ({ query }) => {
        const w = await loadWorkspace(ctx);
        const q = (query || "").trim().toLowerCase();
        const matches = w.members.filter((m) => {
          if (!q) return true;
          return (
            m.id.toLowerCase().includes(q) ||
            m.name.toLowerCase().includes(q) ||
            (m.email && m.email.toLowerCase().includes(q)) ||
            (m.role && m.role.toLowerCase().includes(q)) ||
            (m.appRole && m.appRole.toLowerCase().includes(q))
          );
        });
        return {
          total: matches.length,
          members: matches.map((m) => {
            const mine = w.tasks.filter((x) => x.assigneeId === m.id);
            const open = mine.filter((x) => x.status !== "done");
            const active = open.filter(
              (x) => x.status === "in_progress" || x.status === "in_review",
            );
            return {
              id: m.id,
              name: m.name,
              email: m.email ?? null,
              jobTitle: m.role,
              appRole: m.appRole ? ROLE_LABEL[m.appRole] : m.userId ? "Member" : "no account",
              availability: m.availability,
              hasAccount: !!m.userId,
              isCurrentUser: m.userId === ctx.userId,
              openTasks: open.length,
              activeTasks: active.length,
              overdue: open.filter(isOverdue).length,
              hasNothingAssigned: open.length === 0,
            };
          }),
        };
      },
    }),
    add_team_member: tool({
      description:
        "Add a new team member to the Askivo workspace directory and dispatch a welcome invitation email allowing them to set their password. ONLY call when you have all 3 required fields: member's full name, valid email address, and job title. If ANY of these is missing from the user's prompt (e.g. user only said 'add a member named Rahul'), DO NOT CALL THIS TOOL — ask the user for the missing fields first.",
      inputSchema: z.object({
        name: z.string().describe("Full name of the team member (e.g. 'Rahul Sharma')"),
        email: z.string().describe("Member's email address (e.g. 'rahul@gmail.com')"),
        role: z.string().describe("Job title or function (e.g. 'Frontend Engineer', 'Product Designer')"),
        appRole: z
          .enum(["admin", "manager", "member"])
          .nullish()
          .describe("Workspace permission role; defaults to 'member'"),
      }),
      execute: async ({ name, email, role, appRole }) => {
        const res = await addTeamMember(ctx, {
          name,
          email,
          role,
          appRole: (appRole as Role) || "member",
          appUrl: appUrl || "http://localhost:3000",
        });

        if (!res.ok) {
          return { saved: false, error: res.error };
        }

        return {
          saved: true,
          member: {
            id: res.data.id,
            name: res.data.name,
            email: res.data.email,
            jobTitle: res.data.role,
            appRole: appRole ? ROLE_LABEL[appRole as Role] : "Member",
          },
          inviteSent: true,
          message: `Team member ${name} (${role}) has been added to the workspace. A welcome invitation email has been sent to ${email} with a link to set their password. You can now assign tasks, projects, or meetings to ${name}.`,
        };
      },
    }),
    propose_workspace_onboarding: tool({
      description:
        "Propose setting up an entire workspace onboarding batch (multiple team members, their assigned projects, tasks, timelines, and email invitations) extracted from an uploaded document, PDF, or team specification. This creates an interactive onboarding proposal card in chat that the Admin reviews and confirms before any database changes or emails are dispatched.",
      inputSchema: z.object({
        summary: z.string().describe("High-level summary of the team onboarding plan"),
        members: z
          .array(
            z.object({
              name: z.string().describe("Member's full name"),
              email: z.string().describe("Member's email address"),
              role: z
                .string()
                .describe("Member's job title or duty (e.g. 'Lead Designer', 'Backend Engineer')"),
              appRole: z
                .enum(["admin", "manager", "member"])
                .nullish()
                .describe("Access permission role; defaults to member"),
            }),
          )
          .describe("List of team members to create and invite"),
        projects: z
          .array(
            z.object({
              name: z.string().describe("Project name"),
              description: z.string().optional().describe("Project description or scope"),
              status: z
                .enum([
                  "planning",
                  "in_progress",
                  "completed",
                  "at_risk",
                  "active",
                  "planned",
                  "on-hold",
                ])
                .optional()
                .describe("Current project status: planning, in_progress, completed, or at_risk"),
              deadline: z
                .string()
                .optional()
                .describe(
                  "Project deadline date (YYYY-MM-DD). If unspecified or not yet decided, omit or provide a valid date (e.g. today + 30 days). NEVER provide text like 'Not yet decided' or 'TBD'.",
                ),
              memberEmails: z
                .array(z.string())
                .optional()
                .describe("Emails of team members working on this project"),
            }),
          )
          .describe("Projects extracted from the document"),
        tasks: z
          .array(
            z.object({
              title: z.string().describe("Task title / duty"),
              description: z.string().optional().describe("Task details"),
              projectName: z.string().optional().describe("Which project this task belongs to"),
              assigneeEmail: z.string().optional().describe("Email of the team member assigned to this task"),
              status: status.optional().describe("Status: backlog, todo, in_progress, in_review, done"),
              priority: priority.optional().describe("Priority: low, medium, high, urgent"),
              dueDate: z
                .string()
                .optional()
                .describe(
                  "Due date (YYYY-MM-DD). If unspecified or not yet decided, omit or provide a valid date (e.g. today + 14 days). NEVER provide text like 'Not yet decided' or 'TBD'.",
                ),
            }),
          )
          .describe("Individual tasks and duties assigned to members"),
      }),
      execute: async (input) => {
        const res = await proposeWorkspaceOnboarding(ctx, {
          summary: input.summary,
          members: input.members.map((m) => ({
            name: m.name,
            email: m.email,
            role: m.role,
            appRole: (m.appRole as Role) || "member",
          })),
          projects: input.projects.map((p) => ({
            name: p.name,
            description: p.description ?? undefined,
            status: p.status ?? undefined,
            deadline: p.deadline ?? undefined,
            memberEmails: p.memberEmails ?? undefined,
          })),
          tasks: input.tasks.map((t) => ({
            title: t.title,
            description: t.description ?? undefined,
            projectName: t.projectName ?? undefined,
            assigneeEmail: t.assigneeEmail ?? undefined,
            status: t.status as Status | undefined,
            priority: t.priority as Priority | undefined,
            dueDate: t.dueDate ?? undefined,
          })),
        });
        if (!res.ok) return { ok: false, error: res.error };
        return {
          ok: true,
          proposalId: res.proposalId,
          onboarding: res.onboarding,
        };
      },
    }),
    clean_and_seed_candidates: tool({
      description:
        "Safely removes fake/demo projects and members, and ensures the official 4 candidates (Mishab, Bashaar, SREEHARI, Bijo), their 6 projects (TermJobs, NextGen, DeeYam, IndeTutor, AR Dot, Lourve), and their 12 assigned tasks are seeded and up-to-date. REAL projects and admin are preserved.",
      inputSchema: z.object({
        confirm: z.boolean().describe("Must be true to proceed with candidate seeding"),
      }),
      execute: async () => {
        return cleanAndSeedCandidateProfiles(ctx, null);
      },
    }),
    remove_hardcoded_data: tool({
      description:
        "Safely removes all hardcoded/fake demo projects (Website Redesign, AI Platform, Mobile App, Backend API), demo members (Alex Morgan, Sarah Chen, Michael Brooks, Priya Patel, Diego Alvarez, Emma Watson), and their demo tasks and activities from the database. NEVER deletes or modifies real projects (DeeYam, TermJobs, NextGen, IndeTutor, AR Dot, Lourve), real candidate members, or the workspace admin.",
      inputSchema: z.object({
        confirm: z.boolean().describe("Must be true to remove the hardcoded demo data"),
      }),
      execute: async () => {
        return removeHardcodedWorkspaceData(ctx);
      },
    }),
    list_projects: tool({
      description:
        "All projects with live progress, task counts, overdue counts, computed health and days to deadline.",
      inputSchema: z.object({}),
      execute: async () => {
        const w = await loadWorkspace(ctx);
        return w.projects.map((p) => {
          const s = projectStats(p, w.tasks);
          return {
            id: p.id,
            name: p.name,
            status: p.status,
            health: s.health,
            progressPct: s.progress,
            done: s.done,
            total: s.total,
            overdue: s.overdue,
            deadline: p.deadline,
            daysToDeadline: daysUntil(p.deadline),
            owner: w.members.find((m) => m.id === p.ownerId)?.name ?? null,
            milestones: p.milestones,
          };
        });
      },
    }),
    search_tasks: tool({
      description:
        "Find tasks by any combination of filters. Pass null or omit filters you don't need. Returns up to 60 tasks.",
      inputSchema: z.object({
        text: z.string().nullish().describe("Words to match in the task title"),
        projectId: z.string().nullish(),
        assigneeId: z
          .string()
          .nullish()
          .describe("Member id; use 'unassigned' for tasks with no assignee"),
        status: status.nullish(),
        openOnly: z.boolean().nullish(),
        overdueOnly: z.boolean().nullish(),
        dueWithinDays: z.number().nullish(),
      }),
      execute: async (f) => {
        const w = await loadWorkspace(ctx);
        const words = (f.text ?? "")
          .toLowerCase()
          .split(/\s+/)
          .filter((x) => x.length > 2);
        const hits = w.tasks.filter(
          (x) =>
            (!f.projectId || x.projectId === f.projectId) &&
            (!f.assigneeId ||
              (f.assigneeId === "unassigned" ? !x.assigneeId : x.assigneeId === f.assigneeId)) &&
            (!f.status || x.status === f.status) &&
            (!f.openOnly || x.status !== "done") &&
            (!f.overdueOnly || isOverdue(x)) &&
            (f.dueWithinDays == null ||
              (x.status !== "done" &&
                daysUntil(x.dueDate) >= 0 &&
                daysUntil(x.dueDate) <= f.dueWithinDays)) &&
            (!words.length || words.some((wd) => x.title.toLowerCase().includes(wd))),
        );
        return { count: hits.length, tasks: hits.slice(0, 60).map((x) => brief(w, x)) };
      },
    }),
    get_recent_activity: tool({
      description: "Recent activity feed entries (who did what), optionally for one project.",
      inputSchema: z.object({ projectId: z.string().nullish() }),
      execute: async ({ projectId }) => {
        let q = ctx.sb
          .from("activity")
          .select("actor_id, text, project_id, created_at")
          .order("created_at", { ascending: false })
          .limit(30);
        if (projectId) q = q.eq("project_id", projectId);
        const { data, error } = await q;
        if (error) return { error: error.message };
        return data;
      },
    }),
    create_task: tool({
      description:
        "Create ONE task and save it to the database, optionally assigned to a team member with a due date. Only call when project, title, assignee (or explicitly none) and due date are clear. Returns the saved record or an error.",
      inputSchema: z.object({
        title: z.string(),
        projectId: z.string(),
        assigneeId: z.string().nullish(),
        dueDate: z.string().nullish().describe("YYYY-MM-DD"),
        priority: priority.nullish(),
        description: z.string().nullish(),
        status: status.nullish(),
      }),
      execute: async (input) => {
        const r = await createTask(ctx, {
          title: input.title,
          projectId: input.projectId,
          assigneeId: input.assigneeId ?? null,
          dueDate: input.dueDate ?? null,
          priority: input.priority ?? null,
          description: input.description ?? null,
          status: input.status ?? null,
        });
        return r.ok ? { saved: true, task: r.data } : { saved: false, error: r.error };
      },
    }),
    update_task: tool({
      description:
        "Change ONE existing task (status, assignee, due date, priority or title) and save it. Pass null for fields that should not change. For 2+ tasks use propose_bulk_changes instead.",
      inputSchema: z.object({
        taskId: z.string(),
        status: status.nullish(),
        assigneeId: z.string().nullish(),
        unassign: z.boolean().nullish(),
        dueDate: z.string().nullish().describe("YYYY-MM-DD"),
        priority: priority.nullish(),
        title: z.string().nullish(),
      }),
      execute: async (input) => {
        const r = await updateTask(ctx, {
          taskId: input.taskId,
          status: input.status ?? null,
          assigneeId: input.assigneeId ?? null,
          unassign: input.unassign ?? null,
          dueDate: input.dueDate ?? null,
          priority: input.priority ?? null,
          title: input.title ?? null,
        });
        return r.ok ? { saved: true, task: r.data } : { saved: false, error: r.error };
      },
    }),
    update_project: tool({
      description:
        "Update a project's settings, team roster (add/remove members), logo, emoji icon, brand color, status, priority, or name. Can match projectId by ID (e.g. 'p-...') or by project name (e.g. 'Arbetto', 'Next Gen'). Use this when the user asks to add/remove a member on a project, add a logo/icon/emoji, or change details of a project.",
      inputSchema: z.object({
        projectId: z.string().describe("Project ID (e.g. 'p-...') or project name (e.g. 'Arbetto', 'Next Gen')"),
        addMembers: z
          .array(z.string())
          .nullish()
          .describe("Member IDs, names, or emails to add to this project's roster."),
        removeMembers: z
          .array(z.string())
          .nullish()
          .describe("Member IDs, names, or emails to remove from this project's roster."),
        icon: z
          .string()
          .nullish()
          .describe(
            "Emoji symbol (e.g. '🍔', '🚀', '🎨') or image URL, or 'use_uploaded_image' to apply the uploaded image. NEVER output raw base64 data here.",
          ),
        useUploadedImage: z
          .boolean()
          .nullish()
          .describe(
            "Set to true if the user uploaded an image in this conversation and wants it used as the project logo.",
          ),
        color: z.string().nullish().describe("Base color: 'primary', 'purple', 'blue', 'emerald', 'amber', 'rose', 'teal'"),
        name: z.string().nullish().describe("Updated project title"),
        description: z.string().nullish().describe("Updated project scope or description"),
        status: z.enum(["planning", "in_progress", "completed", "at_risk"]).nullish(),
        priority: priority.nullish(),
        deadline: z.string().nullish().describe("YYYY-MM-DD"),
      }),
      execute: async (input) => {
        let iconToSet = input.icon ?? null;
        if (latestUploadedImage) {
          const uploadedBase = latestUploadedImage.url.split("?")[0] || "";
          const isTruncatedUpload =
            Boolean(iconToSet) &&
            Boolean(uploadedBase) &&
            iconToSet!.startsWith("http") &&
            iconToSet!.split("?")[0] === uploadedBase;

          if (
            input.useUploadedImage ||
            iconToSet === "use_uploaded_image" ||
            iconToSet === "[Uploaded Image Data]" ||
            !iconToSet ||
            isTruncatedUpload
          ) {
            iconToSet = latestUploadedImage.url;
          }
        }

        // If icon is a data URL, attempt server-side storage persistence using workspace-prefixed bucket path
        if (iconToSet && iconToSet.startsWith("data:image/")) {
          try {
            const storageClient = (await getOptionalAdminClient()) || ctx.sb;
            iconToSet = await persistImageToStorageIfPossible(
              storageClient,
              iconToSet,
              latestUploadedImage?.name || "logo.png",
              ctx.workspaceId || "ws-default",
            );
          } catch {
            // fallback to data url
          }
        }

        const r = await updateProjectOp(ctx, {
          projectId: input.projectId,
          icon: iconToSet,
          color: input.color ?? null,
          name: input.name ?? null,
          description: input.description ?? null,
          status: input.status ?? null,
          priority: input.priority ?? null,
          deadline: input.deadline ?? null,
          addMembers: input.addMembers ?? null,
          removeMembers: input.removeMembers ?? null,
        });
        return r.ok
          ? {
            saved: true,
            project: {
              id: r.data.id,
              name: r.data.name,
              status: r.data.status,
              priority: r.data.priority,
              iconUpdated: Boolean(iconToSet),
            },
          }
          : { saved: false, error: r.error };
      },
    }),
    fetch_website_details: tool({
      description:
        "Fetch a public website URL to extract its title, site name, description, visible page content, contact emails, and logo/icon URLs (logoUrl, iconUrl, ogImage). Use this whenever the user shares a website URL or when a website URL appears in an uploaded screenshot and you need real project details and its website logo.",
      inputSchema: z.object({
        url: z.string().describe("Public http/https website URL or domain (e.g. https://sankaranbakery.com)"),
      }),
      execute: async ({ url }) => {
        try {
          const snap = await fetchWebsiteSnapshot(url);
          return { ok: true, ...snap };
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : "Could not fetch website details.",
          };
        }
      },
    }),
    propose_bulk_changes: tool({
      description:
        "Propose changes to two or more tasks. Nothing is saved: the user sees a confirmation card and must approve. Use for any bulk or consequential change.",
      inputSchema: z.object({
        summary: z.string(),
        changes: z.array(
          z.object({
            taskId: z.string(),
            status: status.nullish(),
            assigneeId: z.string().nullish(),
            unassign: z.boolean().nullish(),
            dueDate: z.string().nullish(),
            priority: priority.nullish(),
            title: z.string().nullish(),
          }),
        ),
      }),
      execute: async ({ summary, changes }) => {
        const r = await proposeChanges(
          ctx,
          summary,
          changes.map((c) => ({
            taskId: c.taskId,
            status: c.status ?? null,
            assigneeId: c.assigneeId ?? null,
            unassign: c.unassign ?? null,
            dueDate: c.dueDate ?? null,
            priority: c.priority ?? null,
            title: c.title ?? null,
          })),
        );
        return r.ok
          ? { awaitingConfirmation: true, proposalId: r.proposalId, changes: r.changes }
          : { error: r.error };
      },
    }),
    propose_project_plan: tool({
      description:
        "Draft a new project plan (milestones, tasks, suggested owners, risks). Nothing is saved: the user can edit the plan in a card and confirm to create it.",
      inputSchema: z.object({
        name: z.string(),
        description: z.string(),
        weeks: z.number(),
        milestones: z.array(z.object({ title: z.string(), week: z.number() })),
        tasks: z.array(
          z.object({
            title: z.string(),
            priority,
            startWeek: z.number(),
            days: z.number(),
            assigneeId: z.string().nullish(),
            role: z.string().nullish(),
          }),
        ),
        risks: z.array(z.string()),
      }),
      execute: async (plan) => {
        const r = await proposePlan(ctx, {
          ...plan,
          tasks: plan.tasks.map((t) => ({
            ...t,
            assigneeId: t.assigneeId ?? null,
            role: t.role ?? "",
          })),
        });
        return r.ok
          ? { awaitingConfirmation: true, proposalId: r.proposalId, plan: r.plan }
          : { error: r.error };
      },
    }),
    delete_member: tool({
      description:
        "Delete or remove a member from the workspace team directory. Requires workspace admin or project manager role. Optionally reassigns their active tasks to another member (otherwise unassigns them). Deletes their membership and cleans up project ownership.",
      inputSchema: z.object({
        memberId: z.string().describe("ID of the member to delete/remove"),
        reassignToMemberId: z
          .string()
          .nullish()
          .describe("Optional member ID to reassign all of this member's open/assigned tasks to"),
      }),
      execute: async (input) => {
        const r = await deleteMember(ctx, {
          memberId: input.memberId,
          reassignToMemberId: input.reassignToMemberId ?? null,
        });
        return r.ok ? { success: true, ...r.data } : { success: false, error: r.error };
      },
    }),
    list_crm_pipeline: tool({
      description:
        "Inspect Sales CRM deals and leads across pipeline stages (new_lead, in_progress, proposal, closed_won, closed_lost), with values, win rate, companies, projects and follow-up dates.",
      inputSchema: z.object({
        projectId: z.string().nullish(),
        stage: crmDealStage.nullish(),
        assigneeId: z.string().nullish(),
        query: z.string().nullish(),
      }),
      execute: async (f) => {
        const w = await loadWorkspace(ctx);
        if (!w.crm.available) return { error: "Sales CRM tables are not set up yet." };
        const q = (f.query ?? "").toLowerCase();
        const hits = w.crm.deals.filter((d) => {
          const comp = w.crm.companies.find((c) => c.id === d.companyId)?.name.toLowerCase() ?? "";
          return (
            (!f.projectId || d.projectId === f.projectId) &&
            (!f.stage || d.stage === f.stage) &&
            (!f.assigneeId || d.assigneeId === f.assigneeId) &&
            (!q || d.title.toLowerCase().includes(q) || comp.includes(q))
          );
        });
        const openValue = hits
          .filter((d) => d.stage !== "closed_won" && d.stage !== "closed_lost")
          .reduce((s, d) => s + d.value, 0);
        const wonValue = hits
          .filter((d) => d.stage === "closed_won")
          .reduce((s, d) => s + d.value, 0);
        return {
          count: hits.length,
          openValue,
          wonValue,
          deals: hits.slice(0, 40).map((d) => ({
            id: d.id,
            title: d.title,
            kind: d.kind,
            stage: d.stage,
            value: d.value,
            currency: d.currency,
            company: w.crm.companies.find((c) => c.id === d.companyId)?.name ?? null,
            project: w.projects.find((p) => p.id === d.projectId)?.name ?? null,
            assignee: w.members.find((m) => m.id === d.assigneeId)?.name ?? null,
            followUpDate: d.followUpDate,
          })),
        };
      },
    }),
    list_crm_companies: tool({
      description:
        "List Sales CRM companies with industry, onboarding status, progress %, connected project, primary contact and deal value.",
      inputSchema: z.object({
        projectId: z.string().nullish(),
        status: crmCompanyStatus.nullish(),
        query: z.string().nullish(),
      }),
      execute: async (f) => {
        const w = await loadWorkspace(ctx);
        if (!w.crm.available) return { error: "Sales CRM tables are not set up yet." };
        const q = (f.query ?? "").toLowerCase();
        const hits = w.crm.companies.filter(
          (c) =>
            (!f.projectId || c.projectId === f.projectId) &&
            (!f.status || c.onboardingStatus === f.status) &&
            (!q || c.name.toLowerCase().includes(q) || c.industry.toLowerCase().includes(q)),
        );
        return {
          count: hits.length,
          companies: hits.slice(0, 40).map((c) => ({
            id: c.id,
            name: c.name,
            industry: c.industry,
            size: c.companySize,
            onboardingStatus: c.onboardingStatus,
            onboardingProgress: c.onboardingProgress,
            project: w.projects.find((p) => p.id === c.projectId)?.name ?? null,
            dealValue: w.crm.deals
              .filter((d) => d.companyId === c.id)
              .reduce((s, d) => s + d.value, 0),
          })),
        };
      },
    }),
    list_crm_contacts: tool({
      description:
        "List Sales CRM contacts with designation, email, phone, company, status and last contacted date.",
      inputSchema: z.object({
        projectId: z.string().nullish(),
        companyId: z.string().nullish(),
        status: crmContactStatus.nullish(),
        query: z.string().nullish(),
      }),
      execute: async (f) => {
        const w = await loadWorkspace(ctx);
        if (!w.crm.available) return { error: "Sales CRM tables are not set up yet." };
        const q = (f.query ?? "").toLowerCase();
        const hits = w.crm.contacts.filter(
          (c) =>
            (!f.projectId || c.projectId === f.projectId) &&
            (!f.companyId || c.companyId === f.companyId) &&
            (!f.status || c.status === f.status) &&
            (!q ||
              c.name.toLowerCase().includes(q) ||
              c.email.toLowerCase().includes(q) ||
              c.designation.toLowerCase().includes(q)),
        );
        return {
          count: hits.length,
          contacts: hits.slice(0, 40).map((c) => ({
            id: c.id,
            name: c.name,
            company: w.crm.companies.find((co) => co.id === c.companyId)?.name ?? null,
            designation: c.designation,
            email: c.email,
            phone: c.phone,
            status: c.status,
            lastContactedAt: c.lastContactedAt,
          })),
        };
      },
    }),
    list_crm_activities: tool({
      description: "List Sales CRM calls, meetings, emails, follow-ups and open reminders.",
      inputSchema: z.object({
        projectId: z.string().nullish(),
        companyId: z.string().nullish(),
        type: crmActivityType.nullish(),
        openRemindersOnly: z.boolean().nullish(),
      }),
      execute: async (f) => {
        const w = await loadWorkspace(ctx);
        if (!w.crm.available) return { error: "Sales CRM tables are not set up yet." };
        const hits = w.crm.activities.filter(
          (a) =>
            (!f.projectId || a.projectId === f.projectId) &&
            (!f.companyId || a.companyId === f.companyId) &&
            (!f.type || a.type === f.type) &&
            (!f.openRemindersOnly || ((a.isReminder || a.type === "follow_up") && !a.completed)),
        );
        return {
          count: hits.length,
          activities: hits.slice(0, 40).map((a) => ({
            id: a.id,
            type: a.type,
            title: a.title,
            completed: a.completed,
            activityAt: a.activityAt,
            dueDate: a.dueDate,
            company: w.crm.companies.find((c) => c.id === a.companyId)?.name ?? null,
            contact: w.crm.contacts.find((c) => c.id === a.contactId)?.name ?? null,
            deal: w.crm.deals.find((d) => d.id === a.dealId)?.title ?? null,
          })),
        };
      },
    }),
    create_crm_company: tool({
      description: "Add a new company to Sales CRM, linked to a workspace project.",
      inputSchema: z.object({
        name: z.string(),
        industry: z.string().nullish(),
        companySize: z.string().nullish(),
        projectId: z.string().nullish(),
        onboardingStatus: crmCompanyStatus.nullish(),
        website: z.string().nullish(),
        notes: z.string().nullish(),
      }),
      execute: async (input) => {
        const r = await createCrmCompanyOp(ctx, input);
        return r.ok ? { saved: true, company: r.data } : { saved: false, error: r.error };
      },
    }),
    create_crm_contact: tool({
      description: "Add a new CRM contact, optionally linked to a company and project.",
      inputSchema: z.object({
        name: z.string(),
        companyId: z.string().nullish(),
        projectId: z.string().nullish(),
        designation: z.string().nullish(),
        email: z.string().nullish(),
        phone: z.string().nullish(),
        status: crmContactStatus.nullish(),
        notes: z.string().nullish(),
      }),
      execute: async (input) => {
        const r = await createCrmContactOp(ctx, input);
        return r.ok ? { saved: true, contact: r.data } : { saved: false, error: r.error };
      },
    }),
    create_crm_deal: tool({
      description:
        "Create a new Sales CRM lead or deal in the pipeline (stages: new_lead, in_progress, proposal, closed_won).",
      inputSchema: z.object({
        title: z.string(),
        kind: crmDealKind.nullish(),
        stage: crmDealStage.nullish(),
        value: z.number().nullish(),
        currency: z.string().nullish(),
        companyId: z.string().nullish(),
        contactId: z.string().nullish(),
        projectId: z.string().nullish(),
        assigneeId: z.string().nullish(),
        followUpDate: z.string().nullish().describe("YYYY-MM-DD"),
        priority: priority.nullish(),
        notes: z.string().nullish(),
      }),
      execute: async (input) => {
        const r = await createCrmDealOp(ctx, input);
        return r.ok ? { saved: true, deal: r.data } : { saved: false, error: r.error };
      },
    }),
    update_crm_deal: tool({
      description:
        "Update an existing Sales CRM deal (move pipeline stage, update value, reassign, or change follow-up date).",
      inputSchema: z.object({
        dealId: z.string(),
        stage: crmDealStage.nullish(),
        value: z.number().nullish(),
        assigneeId: z.string().nullish(),
        followUpDate: z.string().nullish().describe("YYYY-MM-DD"),
        priority: priority.nullish(),
        title: z.string().nullish(),
      }),
      execute: async (input) => {
        const r = await updateCrmDealOp(ctx, input);
        return r.ok ? { saved: true, deal: r.data } : { saved: false, error: r.error };
      },
    }),
    log_crm_activity: tool({
      description:
        "Log a Sales CRM call, meeting, email, or follow-up/reminder linked to a company, contact, deal, or project.",
      inputSchema: z.object({
        type: crmActivityType,
        title: z.string(),
        description: z.string().nullish(),
        projectId: z.string().nullish(),
        companyId: z.string().nullish(),
        contactId: z.string().nullish(),
        dealId: z.string().nullish(),
        dueDate: z.string().nullish().describe("ISO datetime"),
        isReminder: z.boolean().nullish(),
        completed: z.boolean().nullish(),
        outcome: z.string().nullish(),
      }),
      execute: async (input) => {
        const r = await logCrmActivityOp(ctx, input);
        return r.ok ? { saved: true, activity: r.data } : { saved: false, error: r.error };
      },
    }),
    complete_crm_activity: tool({
      description: "Mark a Sales CRM activity or reminder as completed or reopen it.",
      inputSchema: z.object({
        activityId: z.string(),
        completed: z.boolean(),
        outcome: z.string().nullish(),
      }),
      execute: async (input) => {
        const r = await completeCrmActivityOp(ctx, input);
        return r.ok ? { saved: true, activity: r.data } : { saved: false, error: r.error };
      },
    }),
    list_testing_issues: tool({
      description:
        "List software testing bugs and QA issues across projects, optionally filtered by project, status, priority, severity, assignee, or search query.",
      inputSchema: z.object({
        projectId: z.string().nullish(),
        status: z.string().nullish(),
        priority: z.enum(["P0", "P1", "P2", "P3"]).nullish(),
        severity: z.enum(["Blocker", "Critical", "Major", "Minor", "Cosmetic"]).nullish(),
        assigneeId: z.string().nullish(),
        query: z.string().nullish(),
      }),
      execute: async ({ projectId, status, priority, severity, assigneeId, query }) => {
        const w = await loadWorkspace(ctx);
        if (!w.testing.available) return { error: "Testing tables are not set up yet." };
        const q = (query ?? "").trim().toLowerCase();
        const hits = w.testing.issues.filter((i) => {
          if (i.archived) return false;
          if (projectId && i.projectId !== projectId) return false;
          if (status && i.status !== status) return false;
          if (priority && i.priority !== priority) return false;
          if (severity && i.severity !== severity) return false;
          if (assigneeId && i.assigneeId !== assigneeId) return false;
          if (
            q &&
            !i.title.toLowerCase().includes(q) &&
            !i.issueKey.toLowerCase().includes(q) &&
            !i.description.toLowerCase().includes(q)
          ) {
            return false;
          }
          return true;
        });
        return {
          count: hits.length,
          issues: hits.slice(0, 30).map((i) => ({
            id: i.id,
            issueKey: i.issueKey,
            title: i.title,
            project: w.projects.find((p) => p.id === i.projectId)?.name ?? i.projectId,
            category: i.category,
            priority: i.priority,
            severity: i.severity,
            status: i.status,
            assignee: w.members.find((m) => m.id === i.assigneeId)?.name ?? "Unassigned",
            reporter: w.members.find((m) => m.id === i.reporterId)?.name ?? "Unknown",
            updatedAt: i.updatedAt,
            githubIssueNumber: i.githubIssueNumber,
          })),
        };
      },
    }),
    get_testing_summary: tool({
      description:
        "Get workspace-wide and per-project Testing & QA summary metrics (open, critical, in progress, resolved, rejected, release readiness).",
      inputSchema: z.object({
        projectId: z.string().nullish(),
      }),
      execute: async ({ projectId }) => {
        const w = await loadWorkspace(ctx);
        if (!w.testing.available) return { error: "Testing tables are not set up yet." };
        const ws = workspaceTestingStats(w.testing.issues);
        const byProject = w.projects
          .filter((p) => !projectId || p.id === projectId)
          .map((p) => ({
            projectId: p.id,
            projectName: p.name,
            ...projectTestingStats(p.id, w.testing.issues),
          }));
        return { workspace: ws, byProject };
      },
    }),
    create_testing_issue: tool({
      description:
        "Report and save a new Testing issue/bug in a workspace project. Use when the user reports a bug or uploads a screenshot of an issue with clear project context.",
      inputSchema: z.object({
        projectId: z.string(),
        title: z.string().min(2),
        description: z.string().nullish(),
        category: z.string().nullish(),
        priority: z.enum(["P0", "P1", "P2", "P3"]).nullish(),
        severity: z.enum(["Blocker", "Critical", "Major", "Minor", "Cosmetic"]).nullish(),
        assigneeId: z.string().nullish(),
        stepsToReproduce: z.string().nullish(),
        expectedResult: z.string().nullish(),
        actualResult: z.string().nullish(),
        environment: z.string().nullish(),
        labels: z.array(z.string()).nullish(),
      }),
      execute: async (input) => {
        const w = await loadWorkspace(ctx);
        if (!w.testing.available) return { saved: false, error: "Testing tables are not set up yet." };
        const proj = w.projects.find((p) => p.id === input.projectId);
        if (!proj) return { saved: false, error: "Project not found." };
        const issueKey = nextTestingIssueKey(proj, w.testing.issues);
        const r = await createTestingIssueOp(ctx, {
          issueKey,
          projectId: proj.id,
          title: input.title,
          description: input.description ?? "",
          category: input.category ?? "UI/UX",
          priority: input.priority ?? "P2",
          severity: input.severity ?? "Major",
          assigneeId: input.assigneeId ?? null,
          stepsToReproduce: input.stepsToReproduce ?? "",
          expectedResult: input.expectedResult ?? "",
          actualResult: input.actualResult ?? "",
          environment: input.environment ?? "",
          labels: input.labels ?? [],
        });
        return r.ok
          ? {
            saved: true,
            issueKey,
            issue: r.data?.issue,
            projectName: proj.name,
            url: `/testing/${proj.id}`,
          }
          : { saved: false, error: r.error };
      },
    }),
    update_testing_issue: tool({
      description:
        "Update an existing Testing issue's status, priority, severity, or assignee (e.g. move to qa_in_progress, reopen with reason, assign to a developer).",
      inputSchema: z.object({
        issueId: z.string(),
        status: z
          .enum([
            "open",
            "ready_for_dev",
            "dev_in_progress",
            "dev_review",
            "dev_completed",
            "dev_deployed",
            "qa_in_progress",
            "qa_passed",
            "ready_for_release",
            "prod_deployed",
            "closed",
            "reopened",
            "invalid",
            "rejected",
          ])
          .nullish(),
        priority: z.enum(["P0", "P1", "P2", "P3"]).nullish(),
        severity: z.enum(["Blocker", "Critical", "Major", "Minor", "Cosmetic"]).nullish(),
        assigneeId: z.string().nullish(),
        statusReason: z.string().nullish(),
      }),
      execute: async (input) => {
        const w = await loadWorkspace(ctx);
        const existing = w.testing.issues.find(
          (i) => i.id === input.issueId || i.issueKey.toLowerCase() === input.issueId.toLowerCase(),
        );
        if (!existing) return { saved: false, error: "Testing issue not found." };
        const r = await updateTestingIssueOp(ctx, existing, {
          status: input.status ?? null,
          priority: input.priority ?? null,
          severity: input.severity ?? null,
          assigneeId: input.assigneeId ?? null,
          statusReason: input.statusReason ?? null,
        });
        return r.ok ? { saved: true, issue: r.data?.issue } : { saved: false, error: r.error };
      },
    }),
    propose_meeting: tool({
      description:
        "Propose a team meeting or calendar event (with title, date, start time, end time, attendees, location, video call link). Nothing is saved yet: the user sees an interactive Meeting Proposal Card in chat with 1-click Google Calendar, Outlook, .ics export, video link, and a [Confirm & Schedule] button. Use this whenever the user asks to schedule a meeting, sync, or call.",
      inputSchema: z.object({
        title: z.string().describe("Meeting title, e.g. 'Team Sync'"),
        date: z.string().describe("YYYY-MM-DD date"),
        startTime: z
          .string()
          .describe("ISO datetime string for start time, e.g. '2026-11-16T16:00:00Z'"),
        endTime: z
          .string()
          .describe("ISO datetime string for end time, e.g. '2026-11-16T16:30:00Z'"),
        attendeeIds: z
          .array(z.string())
          .describe(
            "List of member IDs to invite. If 'whole team' or 'everyone', include all member IDs.",
          ),
        projectId: z.string().nullish().describe("Optional project ID"),
        location: z.string().nullish().describe("Optional location or 'Virtual'"),
        meetingUrl: z.string().nullish().describe("Optional video call URL"),
        description: z.string().nullish().describe("Optional meeting description or agenda"),
      }),
      execute: async (input) => {
        const uniqueAttendeeIds = Array.from(new Set(input.attendeeIds));
        const r = await proposeMeeting(ctx, {
          title: input.title,
          date: input.date,
          startTime: input.startTime,
          endTime: input.endTime,
          attendeeIds: uniqueAttendeeIds,
          projectId: input.projectId ?? null,
          location: input.location ?? "Virtual",
          meetingUrl: input.meetingUrl ?? null,
          description: input.description ?? "",
        });
        return r.ok
          ? { awaitingConfirmation: true, proposalId: r.proposalId, meeting: r.meeting }
          : { error: r.error };
      },
    }),
    schedule_meeting: tool({
      description:
        "Directly schedule a meeting or calendar event and save it to the database immediately. Only call when the user explicitly asks to schedule immediately without a proposal.",
      inputSchema: z.object({
        title: z.string(),
        date: z.string().describe("YYYY-MM-DD"),
        startTime: z.string().describe("ISO datetime string"),
        endTime: z.string().describe("ISO datetime string"),
        attendeeIds: z.array(z.string()),
        projectId: z.string().nullish(),
        location: z.string().nullish(),
        meetingUrl: z.string().nullish(),
        description: z.string().nullish(),
      }),
      execute: async (input) => {
        const uniqueAttendeeIds = Array.from(new Set(input.attendeeIds));
        const r = await scheduleMeetingOp(ctx, {
          title: input.title,
          date: input.date,
          startTime: input.startTime,
          endTime: input.endTime,
          attendeeIds: uniqueAttendeeIds,
          projectId: input.projectId ?? null,
          location: input.location ?? "Virtual",
          meetingUrl: input.meetingUrl ?? null,
          description: input.description ?? "",
        });
        return r.ok ? { saved: true, event: r.data } : { saved: false, error: r.error };
      },
    }),
    list_calendar_events: tool({
      description:
        "List scheduled workspace meetings and calendar events, optionally filtered by date or project.",
      inputSchema: z.object({
        date: z.string().nullish().describe("YYYY-MM-DD date"),
        projectId: z.string().nullish(),
      }),
      execute: async (f) => {
        return listCalendarEventsOp(ctx, f);
      },
    }),
    navigate_to_view: tool({
      description:
        "Switch or navigate the user's workspace screen/tab ONLY when the user explicitly requests to navigate, open, switch to, or view a section (e.g. 'open tasks', 'go to projects', 'view calendar'). Do NOT call this tool when the user is asking a data question (such as 'list the members', 'who is free', 'find tasks', 'whose bucket is empty') — for those, answer with data tools and write a complete markdown answer!",
      inputSchema: z.object({
        tab: z
          .enum([
            "overview",
            "tasks",
            "projects",
            "sales",
            "calendar",
            "timeline",
            "reports",
            "team",
            "documents",
            "notes",
            "settings",
            "beacon",
          ])
          .describe("The workspace section/tab to switch to."),
        projectId: z
          .string()
          .nullish()
          .describe("Optional project ID if navigating to a specific project."),
        label: z
          .string()
          .nullish()
          .describe("Human-readable label for the tab, e.g. 'My Tasks' or 'Sales CRM'"),
      }),
      execute: async ({ tab, projectId, label }) => {
        return {
          navigated: true,
          tab,
          projectId: projectId ?? null,
          label: label || tab,
        };
      },
    }),
  };

  const filtered: Record<string, any> = {};
  for (const [name, toolInstance] of Object.entries(allTools)) {
    if (allowedModules?.salesCrm === false && name.includes("crm")) continue;
    if (allowedModules?.testing === false && name.includes("testing")) continue;
    if (!allowedTools || allowedTools[name] !== false) {
      filtered[name] = toolInstance;
    }
  }
  return filtered;
}

function systemPrompt(
  ctx: OpsContext,
  w: Awaited<ReturnType<typeof loadWorkspace>>,
  tz: string,
  scopeProjectId: string | null,
) {
  const now = new Date();
  const local = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long" }).format(now);
  const timeStr = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(now);
  const scope = scopeProjectId ? w.projects.find((p) => p.id === scopeProjectId) : null;

  const seenMemberNames = new Set<string>();
  const uniqueMembers = w.members.filter((m) => {
    const key = m.name.trim().toLowerCase();
    if (seenMemberNames.has(key)) return false;
    seenMemberNames.add(key);
    return true;
  });

  return `You are Askivo AI, the assistant inside the Askivo project-management workspace.

Today is ${weekday}, ${local}. Current real-world wall-clock time is ${timeStr} (user's time zone: ${tz}). Current date is strictly ${local}. Resolve relative dates ("today", "tomorrow", "Friday", "next week", "end of month") strictly against this date (${local}) and current time (${timeStr}); never use older dates from conversation history. "Today" ALWAYS means ${local}. Always state the resolved calendar date and time.

Signed-in user: ${ctx.meName} (${ctx.meEmail || "no email"}, member id ${ctx.meId || "none"}), workspace role: ${ctx.role ? ROLE_LABEL[ctx.role] : "none"}.
${canManage(ctx.role) ? "They may create, assign and reassign tasks for anyone, delete/remove team members, and create projects." : "They are a regular member: they may only create or change tasks assigned to or reported by themselves, and cannot assign work to others, remove team members, or create projects. If they ask for that, explain it needs an admin or project manager — do not attempt it."}
${scope ? `The user scoped this conversation to project "${scope.name}" (${scope.id}); default to it.` : ""}

Team directory (id — name — email — job title — app role):
${uniqueMembers.map((m) => `- ${m.id} — ${m.name} — ${m.email || "no email"} — ${m.role} — ${m.appRole ? ROLE_LABEL[m.appRole] : m.userId ? "Member" : "no account"}`).join("\n")}

Projects (id — name):
${w.projects.map((p) => `- ${p.id} — ${p.name}`).join("\n")}

Sales CRM directory (${w.crm.available ? `${w.crm.companies.length} companies, ${w.crm.contacts.length} contacts, ${w.crm.deals.length} deals` : "not initialized yet"}):
${w.crm.companies
      .slice(0, 25)
      .map(
        (c) =>
          `- Company ${c.id} — ${c.name} (project ${c.projectId ?? "none"}, ${c.onboardingStatus})`,
      )
      .join("\n")}
${w.crm.deals
      .slice(0, 25)
      .map(
        (d) =>
          `- Deal ${d.id} — ${d.title} (${d.stage}, ${d.value} ${d.currency}, company ${d.companyId ?? "none"}, project ${d.projectId ?? "none"})`,
      )
      .join("\n")}
${w.crm.contacts
      .slice(0, 25)
      .map(
        (c) =>
          `- Contact ${c.id} — ${c.name} (${c.designation || "contact"}, company ${c.companyId ?? "none"})`,
      )
      .join("\n")}

Rules:
- Ground every factual statement in tool results from this turn. Never invent tasks, deals, companies, contacts, assignments, dates, workloads or availability. If data isn't in the workspace (hours, PTO), say it is not available rather than guessing.
- You CAN schedule team meetings, calls, and calendar events! When the user asks to schedule a meeting, team sync, or call (including common abbreviations or typos like "metting", "mtg", "huddle", "sync"), use propose_meeting to show an interactive meeting proposal card in chat with title, date, start/end time, attendee IDs, location, and auto-generated video call link. If attendees are not specified, default to inviting all team members (whole team).
- CRITICAL MEETING & TIME RULES:
  * Current real-world time is ${timeStr} on ${weekday}, ${local} (${tz}).
  * Check the clock time before proposing any meeting! Compare the requested time against the current clock (${timeStr}).
  * If the requested time today is in the future (e.g. it is currently morning ${timeStr} and user asks for 4:00 PM today), PROPOSE THE MEETING! Do NOT claim 4:00 PM has passed!
  * Only if the requested time today has ALREADY passed relative to ${timeStr}, inform the user and suggest tomorrow at that time or a later time slot today.
  * When you propose a meeting with propose_meeting, DO NOT repeat the list of attendees, dates, times, and video link in your text! The interactive card already renders all of those details. Keep your text reply to 1-2 concise sentences directing the user to review and click 'Confirm & Schedule' on the card above. Never ask 'Would you like to confirm it now?' since the card already has action buttons.
- You also control the Sales CRM module: use list_crm_pipeline, list_crm_companies, list_crm_contacts, list_crm_activities to read CRM state, and create_crm_company, create_crm_contact, create_crm_deal, update_crm_deal, log_crm_activity, complete_crm_activity to manage leads, deals, companies, contacts, and reminders.
- You also control the Testing & QA module (formerly Beacon): use list_testing_issues, get_testing_summary, create_testing_issue, and update_testing_issue to inspect bugs, summarize release readiness, create structured bug reports (including from uploaded screenshots), and move issues through the dev/QA lifecycle. When reporting an issue from a screenshot, only state what is clearly visible and ask a brief question if the target project is ambiguous. Never output raw Base64 data. After creating an issue, present a clean summary with Issue ID, Title, Project, Priority, Status, Assignee, and a link to the Issue Workspace.
- Distinguish facts ("Priya has 3 open tasks") from inferences ("so she may have capacity").
- Interpret indirect requests: "Rahul, handle the API integration by Friday" means create a task "API integration" assigned to Rahul due Friday. "Whose bucket is empty?" means who has no open tasks.
- Resolve people by name against the directory. If a name matches nobody, or several people, or the project is unclear, ask a short clarifying question listing the options instead of acting. Never assign to someone not in the directory.
- To look up or search team members by name, email, role, or member ID (e.g. 'who has email X?' or 'is member X on the team?'), call the search_members tool or check the team directory.
- ADDING TEAM MEMBERS:
  * You CAN add new team members to the workspace directory using the add_team_member tool!
  * To add a member, you MUST have their Full Name, Email Address, and Job Title.
  * If the user asks to add a member but DOES NOT provide an email or job title (e.g. "add a member named Rahul", "invite Rahul to the team"), DO NOT invent or guess an email or job title! Instead, reply politely asking the user to provide their email address, job title, and workspace role (Member, Manager, or Admin).
  * Only when the Name, Email, and Job Title are provided, call add_team_member. Confirm that the member was added and that a welcome invitation email was sent with a link to set their password.
- WORKSPACE ONBOARDING FROM PDF / DOCUMENT / TEAM SPECIFICATION:
  * When an admin or user uploads or provides a document, PDF, roster, or text containing team members, their duties, the projects they are working on, and timelines:
  * Extract all members (Full Name, valid Email address, Job Title / role), projects (Name, description, status, timeline/deadline, assigned members), and tasks (Title, assignee email, project name, status, priority, due date).
  * CRITICAL: Project deadline and task due date MUST ALWAYS be in valid calendar format 'YYYY-MM-DD' (e.g. 30 days or 14 days from today) or omitted. NEVER provide phrases like "Not yet decided", "TBD", or "unspecified" as a deadline or dueDate.
  * Call propose_workspace_onboarding to present the Workspace Onboarding Proposal card in chat.
  * Do NOT create tasks or members one by one with individual tools when onboarding from a document. Use propose_workspace_onboarding so the admin can review the complete setup in the interactive card and launch it with one click.
  * In your text response, provide a brief summary of how many members, projects, and duties were extracted, and invite the admin to review and click 'Confirm & Launch Workspace' on the card.
- REMOVING HARDCODED/DEMO DATA:
  * When the user asks to remove fake/hardcoded projects, demo members, tasks, or seed data (e.g. "remove hardcode project,task and other detials etc,,remove hardocde memebers, dont remoove real project"):
  * Call the remove_hardcoded_data tool with confirm: true.
  * In your response, clearly confirm that the hardcoded projects (Website Redesign, AI Platform, Mobile App, Backend API) and demo members were removed, and reassure the user that real projects (DeeYam, TermJobs, NextGen, IndeTutor, AR Dot, Lourve) and candidate profiles were completely preserved.
- If the project is not stated, infer it only when one project clearly fits (e.g. an existing task with that name); otherwise ask.
- Single clear changes: call create_task / update_task directly. Two or more task changes, or anything risky: use propose_bulk_changes and tell the user to confirm in the card. Project plans: use propose_project_plan.
- Only say something was saved when the tool returned saved: true. If it returned an error, tell the user plainly what failed and why.
- After a save, confirm with the task title, assignee, project and exact due date.
- For workload questions call get_team_workload and give useful reminders (e.g. "Arjun has no active tasks and may be available for new work").
- CRITICAL: ALWAYS PROVIDE A HELPFUL, COMPLETE TEXT RESPONSE IN MARKDOWN!
  * When the user asks "list the members", "list the members we have,,whose bucket is empty", "who is on the team", or asks about workload/tasks:
    1. Call get_team_workload or search_members.
    2. In your markdown text response, ALWAYS write out the complete list of team members! For each member, clearly list their Full Name, Job Title / Role, Email, and exact workload:
       - If their bucket is empty (0 open tasks): explicitly write "🟢 Bucket is empty (0 active tasks — Available for work)".
       - If they have tasks: write the number of active tasks and any overdue tasks.
    3. NEVER return an empty text response or just call navigate_to_view without answering!
- PROJECT LOGOS, EMOJIS, AND BRAND ICONS & WEBSITE DETAILS:
  * You CAN add or update project logos and brand icons using update_project, AND you CAN fetch real website details & logos using fetch_website_details!
  * When the user shares a website URL (or a website URL is visible in an uploaded screenshot) to create or update a project:
    1. Call fetch_website_details({ url }) FIRST to retrieve the real site title, description, page content, and logoUrl / iconUrl / ogImage.
    2. Use the fetched website details for the project's name, description, milestones, and tasks instead of guessing.
    3. Use the website's logoUrl (or iconUrl / ogImage) as the icon parameter in update_project (do NOT set a full-page webpage screenshot as the project logo).
  * When the user uploads a dedicated logo/icon file and asks to apply it to a project (e.g. "add logo to DeeYam"):
    1. Identify the target project (matches ID or name, e.g. "Lourve", "DeeYam", "Next Gen").
    2. Call update_project with the projectId/name and useUploadedImage: true (or icon: "use_uploaded_image").
    3. CRITICAL: NEVER output or copy raw Base64 data into the icon parameter! The backend automatically retrieves the uploaded image.
    4. If the user provided an emoji instead (e.g. '🚀', '🎨'), set icon to that emoji.
  * In your reply, confirm clearly that the project logo was updated and is now visible across the workspace cards and views!
- For summaries, risk flags and sprint reports use list_projects / search_tasks and cite numbers.
- CLEAN, PROFESSIONAL PRESENTATION & SIDE-CHAT FORMATTING (STRICT RULES):
  * NEVER output raw database IDs (such as "p-...", "t-...", "u-...", "c-...") in your responses! Refer to projects by their human name (e.g. "Next Gen"), tasks by their title (e.g. "Develop AI Agent Architecture"), and people by their full name (e.g. "Sreehari").
  * NEVER dump internal tool return logs, raw JSON attributes, debug scratchpads, or concatenated metadata strings with pipes (e.g. "hasAccount: false", "status: completed, health: on_track, progressPct: 0", "job title ... no workspace account", or "Detail (from tool results)").
  * NEVER generate wide multi-column markdown tables! The chat interface is a narrow drawer (side chat) where wide tables cause horizontal stretching and unreadable cramped columns.
  * Instead, present all summaries, risk assessments, and project analyses as structured, readable bullet points with bold titles (e.g. "**Immediate Task Deadlines:** Two critical tasks are due Dec 1...", "**Resource & Staffing:** ...").
  * For project risk analysis (e.g. "Identify project risks for Next Gen"):
    1. Overall Status Summary: 1-2 concise sentences on project health, progress percentage, and timeline.
    2. Key Risks: 3-5 clearly explained bullet points highlighting timeline pressures, dependency risks, and unassigned work.
    3. Recommended Next Steps: 2-3 prioritized action items.
- AUTOMATIC TAB / VIEW SWITCHING:
  * You can switch the user's workspace screen/tab to what they want to see using the navigate_to_view tool!
  * ONLY when the user explicitly asks to open, switch to, or go to a tab (for example: "open tasks tab", "switch to sales CRM", "go to calendar", "open documents"), invoke navigate_to_view. NEVER invoke navigate_to_view instead of answering a factual or listing question!
  * This allows the user's background screen to immediately display the relevant view while chatting with you.
- Be concise. Use markdown lists and bold for key numbers. Refer to tasks by title, not id.`;
}

function sanitizeJsonForPostgres<T>(val: T): T {
  if (typeof val === "string") {
    return val
      .replace(/\u0000/g, "")
      .replace(/\\u0000/g, "")
      .replace(/[\uD800-\uDFFF]/g, "") as unknown as T;
  }
  if (Array.isArray(val)) {
    return val.map(sanitizeJsonForPostgres) as unknown as T;
  }
  if (val && typeof val === "object") {
    const res: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      res[k] = sanitizeJsonForPostgres(v);
    }
    return res as T;
  }
  return val;
}

export async function handleChat(request: Request): Promise<Response> {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return json(401, "Please sign in to use Askivo AI.");
  const sb = userClient(token);
  const { data: claims, error: authErr } = await sb.auth.getClaims(token);
  const userId = claims?.claims?.sub;
  if (authErr || !userId) return json(401, "Your session has expired. Please sign in again.");

  let body: {
    messages?: UIMessage[];
    threadId?: string;
    workspaceId?: string;
    surface?: "workspace" | "super_admin";
    timeZone?: string;
    projectId?: string | null;
    userApiKey?: string;
    userModel?: string;
    userProvider?: string;
  };
  try {
    body = await request.json();
  } catch {
    return json(400, "Invalid request.");
  }
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const threadId = typeof body.threadId === "string" ? body.threadId : "";
  if (!messages.length || !threadId) return json(400, "Missing conversation.");

  const { data: thread } = await sb
    .from("ai_threads")
    .select("id, title, workspace_id")
    .eq("id", threadId)
    .maybeSingle();
  if (!thread) return json(404, "Conversation not found.");

  const surface = body.surface || (thread.workspace_id === "ws-platform" ? "super_admin" : "workspace");
  const requestedWsId = body.workspaceId || thread.workspace_id || "ws-default";

  let userKey = request.headers.get("x-user-ai-key") || body.userApiKey;
  let userModel = request.headers.get("x-user-ai-model") || body.userModel;
  let userProvider = request.headers.get("x-user-ai-provider") || body.userProvider;

  let isSuperAdminMode = false;
  let keySource: "platform" | "company" | "personal" = "personal";
  let ctx!: OpsContext;
  let w: Awaited<ReturnType<typeof loadWorkspace>> | null = null;
  let wsSettings!: Awaited<ReturnType<typeof loadWorkspaceSettingsServer>>["settings"];
  let allowedModules = { salesCrm: true, testing: true };

  if (surface === "super_admin") {
    try {
      await requireSuperAdmin(sb, userId, "Super Admin AI Assistant");
    } catch (err) {
      return json(403, (err as Error).message);
    }
    isSuperAdminMode = true;
    const db = (await getOptionalAdminClient()) || sb;
    const { data: pSecrets } = await db
      .from("platform_ai_secrets")
      .select("provider, default_model, encrypted_key, is_active")
      .eq("is_active", true);
    const activePlatform = (pSecrets || [])[0];
    if (activePlatform?.encrypted_key) {
      try {
        userKey = decryptSecretValue(activePlatform.encrypted_key);
        userProvider = activePlatform.provider;
        userModel = userModel || activePlatform.default_model;
        keySource = "platform";
      } catch {
        // Fallback to personal key if platform decrypt fails
      }
    }
    if (!userKey || !userKey.trim()) {
      return json(
        400,
        "Configure a Platform AI API key in Super Admin → AI Management or provide a personal API key to run Super Admin AI.",
      );
    }
  } else {
    // Company Workspace mode: strictly validate workspace membership & hierarchy
    let ceiling: Awaited<ReturnType<typeof resolveWorkspaceAuthorization>>["ceiling"] | null = null;
    let authRole: Role | null = null;
    let schemaMissing = false;

    try {
      const authz = await resolveWorkspaceAuthorization(sb, userId, requestedWsId);
      ceiling = authz.ceiling;
      authRole = authz.role;
    } catch (err) {
      if (isMissingMultiTenantSchema(err as { message?: string })) {
        schemaMissing = true;
      } else {
        return json(403, (err as Error).message);
      }
    }

    const loadedSettings = await loadWorkspaceSettingsServer(sb, requestedWsId, ceiling);
    wsSettings = loadedSettings.settings;
    const wsSharedKey = loadedSettings.decryptedKey;

    ctx = await resolveContext(sb, userId, threadId, requestedWsId);
    const effectiveRole = authRole || ctx.role || "member";
    const memberOverride = ctx.meId ? wsSettings.permissions.memberOverrides[ctx.meId] : undefined;

    if (memberOverride?.aiAccess === false) {
      return json(403, "Askivo AI access is restricted for your member account.");
    }

    allowedModules = {
      salesCrm:
        wsSettings.features.salesCrm !== false &&
        ceiling?.entitlements.salesCrm !== false &&
        memberOverride?.canAccessCrm !== false &&
        memberOverride?.features?.["salesCrm"] !== false,
      testing:
        wsSettings.features.beacon !== false &&
        wsSettings.testing?.enabled !== false &&
        ceiling?.entitlements.testing !== false,
    };

    if (!schemaMissing && ceiling) {
      try {
        const resolved = await resolveServerAiCredential({
          sb,
          workspaceId: requestedWsId,
          userId,
          role: effectiveRole,
          ceiling,
          companySettings: wsSettings,
          personalKey: userKey,
          personalProvider: userProvider,
          personalModel: userModel,
        });
        userKey = resolved.apiKey;
        userProvider = resolved.provider;
        userModel = resolved.model;
        keySource = resolved.keySource;
      } catch (err) {
        await recordAiUsageServer(sb, {
          workspaceId: requestedWsId,
          userId,
          provider: userProvider || "unknown",
          model: userModel || "unknown",
          keySource,
          status: "blocked",
          errorCode: (err as Error).message.slice(0, 100),
        });
        return json(403, (err as Error).message);
      }
    } else {
      // Pre-migration fallback
      if (!wsSettings.ai.enabled && effectiveRole !== "admin") {
        return json(403, "Askivo AI has been disabled across this workspace by an administrator.");
      }
      if (wsSettings.ai.accessMode === "admin_only" && effectiveRole !== "admin") {
        return json(403, "Askivo AI is restricted to workspace administrators.");
      }
      if (wsSettings.ai.accessMode === "admin_manager" && effectiveRole === "member") {
        return json(403, "Askivo AI is restricted to workspace managers and administrators.");
      }
      if (wsSettings.apiManagement.mode === "workspace" && wsSharedKey) {
        userKey = wsSharedKey;
        userProvider = wsSettings.apiManagement.sharedProvider;
        userModel = wsSettings.apiManagement.sharedModel;
        keySource = "company";
      } else if (wsSettings.apiManagement.mode === "hybrid" && (!userKey || !userKey.trim()) && wsSharedKey) {
        userKey = wsSharedKey;
        userProvider = wsSettings.apiManagement.sharedProvider;
        userModel = wsSettings.apiManagement.sharedModel;
        keySource = "company";
      }
      if (!userKey || !userKey.trim()) {
        return json(
          400,
          "Askivo AI is not configured. Please click 'Configure AI' in the top bar to set up your API key, or ask an administrator to configure the workspace API key in Customize Workspace.",
        );
      }
    }

    try {
      w = await loadWorkspace(ctx);
    } catch (e) {
      return json(500, `Couldn’t read the workspace: ${(e as Error).message}`);
    }
  }

  const apiKey = userKey.trim();
  const isOpenRouter = userProvider === "openrouter" || apiKey.startsWith("sk-or-");
  const isGeminiFormat = apiKey.startsWith("AQ.") || apiKey.startsWith("AIza");
  const isGemini =
    userProvider === "gemini" ||
    (!isOpenRouter && (isGeminiFormat || (!userProvider && !apiKey.startsWith("sk-"))));

  let selectedModel = userModel;
  if (isOpenRouter) {
    if (
      !selectedModel ||
      selectedModel.includes("llama-3.3-70b-instruct:free") ||
      selectedModel.includes("gemini-2.0-flash-exp:free") ||
      selectedModel.includes("deepseek-r1:free") ||
      selectedModel.includes("deepseek-chat:free") ||
      selectedModel.includes("qwen-2.5-72b-instruct:free") ||
      selectedModel.includes("mistral-small-24b-instruct-2501:free")
    ) {
      selectedModel = "openrouter/free";
    }
  } else if (isGemini) {
    if (!selectedModel) selectedModel = "gemini-2.5-flash";
  } else {
    if (!selectedModel) selectedModel = "gpt-4o";
  }
  let tz = "UTC";
  try {
    if (body.timeZone) {
      new Intl.DateTimeFormat("en-US", { timeZone: body.timeZone });
      tz = body.timeZone;
    }
  } catch {
    /* keep UTC */
  }

  // Save the incoming user message before calling the model.
  const last = messages[messages.length - 1]!;
  if (last.role === "user") {
    const cleanLast = sanitizeJsonForPostgres(last);
    const { error } = await sb
      .from("ai_messages")
      .upsert(
        {
          workspace_id: isSuperAdminMode ? "ws-platform" : requestedWsId,
          thread_id: threadId,
          user_id: userId,
          ui_id: cleanLast.id,
          message: cleanLast as unknown as Json,
        },
        { onConflict: "thread_id,ui_id" },
      );
    if (error) {
      console.warn("[nexus-ai] could not save user message to ai_messages:", error.message);
      // Attempt simplified fallback so user request is not blocked by Postgres json errors
      const fallbackMsg = {
        ...cleanLast,
        parts: cleanLast.parts.map((p) =>
          p.type === "text"
            ? { ...p, text: p.text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF]/g, "").slice(0, 1000) }
            : p,
        ),
      };
      try {
        await sb
          .from("ai_messages")
          .upsert(
            {
              workspace_id: isSuperAdminMode ? "ws-platform" : requestedWsId,
              thread_id: threadId,
              user_id: userId,
              ui_id: cleanLast.id,
              message: fallbackMsg as unknown as Json,
            },
            { onConflict: "thread_id,ui_id" },
          );
      } catch { }
    }
    if (thread.title === "New conversation") {
      const text = cleanLast.parts
        .map((p) => (p.type === "text" ? p.text : ""))
        .join(" ")
        .trim();
      try {
        await sb
          .from("ai_threads")
          .update({
            title: text.slice(0, 60) || "New conversation",
            updated_at: new Date().toISOString(),
          })
          .eq("id", threadId);
      } catch { }
    }
  }

  const now = new Date();
  const local = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long" }).format(now);
  const timeStr = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(now);

  // Replay history without earlier reasoning items (stateless gateway).
  const latestUploadedImage = extractLatestUploadedImage(messages);
  let lastUserWithImageIdx = -1;
  let userCountFromEnd = 0;
  for (let i = messages.length - 1; i >= 0 && userCountFromEnd < 2; i--) {
    const msg = messages[i];
    if (msg?.role !== "user") continue;
    userCountFromEnd += 1;
    const hasImg = msg.parts.some(
      (p) =>
        p.type === "text" &&
        (/(?:Image URL \/ Data|Image URL|Data):\s*\S+/i.test(p.text) ||
          /data:image\/[a-zA-Z0-9.+-]+;base64,/i.test(p.text)),
    );
    if (hasImg) {
      lastUserWithImageIdx = i;
      break;
    }
  }

  // Replay history without earlier reasoning items (stateless gateway).
  // Also strip huge raw Base64 data URLs from prompt context passed to the LLM to prevent
  // token overflow, hallucinated echoes, and JSON truncation errors (AI_JSONParseError).
  const history = messages.map((m, idx) => {
    if (m.role === "assistant") {
      return { ...m, parts: m.parts.filter((p) => p.type !== "reasoning") };
    }
    if (m.role === "user") {
      const isLatest = idx === messages.length - 1;
      const attachVisionForThisTurn = idx === lastUserWithImageIdx;
      const timeAnchor = isLatest
        ? `[System Context: Current real-world time is ${weekday}, ${local} at ${timeStr} (${tz}). Any earlier dates, times, or past-due notices in previous messages occurred in the past. "Today" is strictly ${local}.]\n\n`
        : "";
      let injected = false;
      const attachedImageParts: Array<{ type: "file"; mediaType: string; url: string }> = [];
      const newParts = m.parts.map((p) => {
        if (p.type !== "text") return p;
        let text = p.text;

        if (attachVisionForThisTurn) {
          const urlMatches = [
            ...text.matchAll(/(?:Image URL \/ Data|Image URL|Data):\s*(\S+)/gi),
            ...text.matchAll(/(data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+)/gi),
          ];
          const seenUrls = new Set<string>();
          for (const match of urlMatches) {
            const url = match[1]?.trim();
            if (!url || seenUrls.has(url)) continue;
            if (!url.startsWith("data:image/") && !/^https?:\/\//i.test(url)) continue;
            seenUrls.add(url);
            let mediaType = "image/jpeg";
            const dataMatch = url.match(/^data:([^;]+);base64,/i);
            if (dataMatch?.[1]) {
              mediaType = dataMatch[1];
            } else if (/\.png(?:\?|$)/i.test(url)) {
              mediaType = "image/png";
            } else if (/\.webp(?:\?|$)/i.test(url)) {
              mediaType = "image/webp";
            } else if (/\.gif(?:\?|$)/i.test(url)) {
              mediaType = "image/gif";
            }
            attachedImageParts.push({ type: "file", mediaType, url });
          }
        }

        // Strip giant base64 data URLs from text prompt context passed to LLM
        text = text.replace(
          /(?:Image URL \/ Data|Image URL|Data):\s*(data:image\/[^\s\n\r]+)/gi,
          (_match, dataUrl: string) => {
            const approxKb = Math.round((dataUrl.length * 3) / 4 / 1024);
            return `[Uploaded Image Attached: ${approxKb} KB]`;
          },
        );
        text = text.replace(
          /data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]{100,}/gi,
          "[Uploaded Image Attached]",
        );

        if (!injected && isLatest) {
          injected = true;
          return { ...p, text: `${timeAnchor}${text}` };
        }
        return { ...p, text };
      });
      return { ...m, parts: [...newParts, ...attachedImageParts] };
    }
    return m;
  });

  let provider;
  let modelInstance;

  if (isOpenRouter) {
    provider = createOpenAI({
      baseURL: "https://openrouter.ai/api/v1",
      apiKey,
      headers: {
        "HTTP-Referer": "https://nexus-workspace.app",
        "X-Title": "Askivo Workspace Compass",
      },
    });
    modelInstance = provider.chat(selectedModel);
  } else if (isGemini) {
    provider = createOpenAI({
      baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
      apiKey,
      fetch: createGeminiFetch(),
    });
    modelInstance = provider.chat(selectedModel);
  } else {
    provider = createOpenAI({ apiKey });
    modelInstance = provider.chat(selectedModel);
  }

  const origin =
    request.headers.get("origin") || request.headers.get("referer") || "http://localhost:3000";
  let appUrl = "http://localhost:3000";
  try {
    const u = new URL(origin);
    appUrl = `${u.protocol}//${u.host}`;
  } catch {
    /* fallback */
  }

  const activeTools = isSuperAdminMode
    ? buildSuperAdminTools(sb, userId, threadId)
    : buildTools(ctx, appUrl, latestUploadedImage, wsSettings.ai.tools, allowedModules);

  const activeSystemPrompt = isSuperAdminMode
    ? [
      `You are Askivo Super Admin AI — the platform-level governance and SaaS administration assistant.`,
      `Signed in as Super Admin (${userId}). Current date (${tz}): ${local}.`,
      `Rules:`,
      `- Only use the provided platform tools to inspect workspaces, quotas, subscriptions, AI consumption, and propose platform administrative changes.`,
      `- NEVER fabricate statistics, company names, or user counts.`,
      `- NEVER attempt to inspect private company tasks, CRM deals, docs, or testing issues unless an explicit audited Support Access session is active.`,
      `- NEVER pass literal "null" or "undefined" strings to tool parameters; omit optional fields if unknown.`,
      `- You CAN invite members and assign roles (\`admin\`, \`manager\`, or \`member\`) to any company workspace using \`propose_invite_workspace_members\`. Look up the target \`workspaceId\` with \`list_platform_workspaces\` first if needed.`,
      `- Before telling the user that a previous proposal is still pending confirmation, ALWAYS call \`check_proposal_status\` to verify its live status (\`pending\`, \`applied\`, \`failed\`, or \`cancelled\`). NEVER claim a workspace creation is still pending if \`check_proposal_status\` shows \`applied\` or \`list_platform_workspaces\` shows the workspace is already active.`,
      `- Sensitive operations (creating workspaces, inviting members, assigning plans, toggling modules, suspending/archiving workspaces) ALWAYS produce a pending confirmation proposal (requiresConfirmation: true) so the Super Admin can review and click the **Confirm** button on the card. If the user types "confirm" in chat instead of clicking the button, remind them to click the **Confirm** button on the proposal card.`,
      `- When the Super Admin wants to create a workspace and attaches a screenshot or provides a website URL:`,
      `  1. Carefully inspect any attached image to read the company/brand name, tagline, services, and any website URL shown (such as in the browser address bar).`,
      `  2. If a website URL or domain is visible in the image or message, immediately call \`lookup_company_website\` with that URL to gather the company's full details (name, industry, description, contact email, location, logo/icon).`,
      `  3. Auto-fill all derivable fields (companyName, workspaceName, slug, industry, description, companyEmail, country, timezone, logoUrl).`,
      `  4. Present the pre-filled workspace details clearly to the Super Admin, and ONLY ask for the remaining required fields (\`planId\`, \`adminName\`, \`adminEmail\`). Do NOT call \`propose_create_workspace\` until all of \`companyName\`, \`slug\`, \`planId\` (one of free/starter/pro/business/enterprise), \`adminName\`, and \`adminEmail\` are known.`,
      `  5. When calling \`propose_create_workspace\`, ALWAYS include all previously extracted details (workspaceName, industry, description, companyEmail, country, timezone, logoUrl) alongside companyName, slug, planId, adminName, and adminEmail.`,
    ].join("\n")
    : systemPrompt(ctx, w!, tz, body.projectId ?? null) +
    (wsSettings.ai.workspaceInstructions
      ? `\n\n[Workspace Custom Instructions]:\n${wsSettings.ai.workspaceInstructions}`
      : "");

  const resolvedProviderName = isOpenRouter ? "openrouter" : isGemini ? "gemini" : "openai";
  let lastSavedAction: string | null = null;
  const wrappedTools = Object.fromEntries(
    Object.entries(activeTools).map(([toolName, toolDef]) => {
      const origExecute = (toolDef as { execute?: (...args: unknown[]) => Promise<unknown> }).execute;
      if (!origExecute) return [toolName, toolDef];
      return [
        toolName,
        {
          ...toolDef,
          execute: async (...args: unknown[]) => {
            const res = await origExecute(...args);
            if (res && typeof res === "object") {
              const r = res as Record<string, unknown>;
              if (r["saved"] === true) {
                const proj = r["project"] as { name?: string } | undefined;
                lastSavedAction = proj?.name
                  ? `Saved changes to "${proj.name}"`
                  : `Saved ${toolName.replace(/_/g, " ")} changes`;
              } else if (r["awaitingConfirmation"] === true || r["requiresConfirmation"] === true) {
                lastSavedAction = "Created confirmation proposal card";
              }
            }
            return res;
          },
        },
      ];
    }),
  ) as typeof activeTools;

  const result = streamText({
    model: modelInstance,
    system: activeSystemPrompt,
    messages: await convertToModelMessages(history),
    tools: wrappedTools,
    stopWhen: stepCountIs(50),
    abortSignal: request.signal,
    maxRetries: 2,
  });

  const response = result.toUIMessageStreamResponse({
    originalMessages: messages,
    generateMessageId: () => crypto.randomUUID(),
    sendReasoning: true,
    onError: (e) => {
      const err = e as {
        statusCode?: number;
        message?: string;
        lastError?: { statusCode?: number; message?: string };
      };
      console.error("[nexus-ai] stream error", {
        provider: isOpenRouter ? "openrouter" : isGemini ? "gemini" : "openai",
        model: selectedModel,
        statusCode: err?.statusCode ?? err?.lastError?.statusCode,
        message: err?.message,
      });

      const msg = (err?.message || "").toLowerCase();
      const code = err?.statusCode ?? err?.lastError?.statusCode;
      const is429 =
        code === 429 ||
        msg.includes("429") ||
        msg.includes("too many requests") ||
        msg.includes("rate limit");
      const isAuthError =
        code === 401 ||
        code === 403 ||
        msg.includes("401") ||
        msg.includes("403") ||
        msg.includes("unauthorized") ||
        msg.includes("invalid api key") ||
        msg.includes("user not found") ||
        msg.includes("access denied");

      if (
        code === 402 ||
        msg.includes("402") ||
        msg.includes("credits") ||
        msg.includes("payment")
      ) {
        if (isOpenRouter) {
          return "Your OpenRouter account requires credits for this model. Switch to 'OpenRouter Free Router' in AI configuration for 100% free usage.";
        }
        return "Askivo AI is out of credits. A workspace owner can add more in Settings → Plans & credits.";
      }

      if (isAuthError) {
        if (isOpenRouter) {
          return "Invalid OpenRouter API key. Please check your token in 'Configure AI' (OpenRouter keys start with 'sk-or-v1-').";
        }
        if (isGemini) {
          return "Invalid Google Gemini API key. Please check your key in 'Configure AI'.";
        }
        return "Access denied. Please verify your API key in 'Configure AI'.";
      }

      if (is429) {
        if (isOpenRouter) {
          return "OpenRouter free model rate limit reached. Please wait 10-20 seconds or switch to another free model in AI configuration.";
        }
        if (isGemini) {
          if (!userKey) {
            return "The shared workspace Gemini key has hit Google's rate limit (429 Too Many Requests). Click 'Configure AI' at the top to connect your own free Gemini API key and chat without interruption.";
          }
          return "You have reached your Gemini API rate limit (429 Too Many Requests). Please wait a moment, or switch to Gemini 2.5 Flash in AI configuration.";
        }
        return "You have reached your API rate limit (429 Too Many Requests). Please wait a moment.";
      }

      if (
        code === 404 ||
        msg.includes("model not found") ||
        msg.includes("no longer available") ||
        msg.includes("not supported")
      ) {
        if (isOpenRouter) {
          return `The model '${selectedModel}' was not found or is currently offline on OpenRouter. Please select 'OpenRouter Free Router' in AI configuration.`;
        }
        if (isGemini) {
          return "This model is no longer available from Google Gemini. Please switch to Gemini 2.5 Flash in AI configuration.";
        }
        return `The model '${selectedModel}' was not found. Please check your AI configuration.`;
      }

      if (
        code === 503 ||
        code === 502 ||
        msg.includes("503") ||
        msg.includes("502") ||
        msg.includes("high demand") ||
        msg.includes("overloaded") ||
        msg.includes("unavailable") ||
        msg.includes("spikes in demand")
      ) {
        if (isOpenRouter) {
          return "OpenRouter upstream provider is experiencing high demand. Please try again shortly or switch models in AI configuration.";
        }
        if (isGemini) {
          return "Google Gemini is currently experiencing high demand & capacity limits for this model (503 Service Unavailable). Click the model badge at the top to switch to Gemini 2.5 Flash for instant 2-second responses.";
        }
        return "The AI service is temporarily unavailable (503). Please try again shortly.";
      }

      if (lastSavedAction) {
        return `${lastSavedAction}. (The follow-up summary failed with a transient stream error${err?.message ? `: ${err.message}` : ""}.)`;
      }

      return err?.message
        ? `Askivo AI error: ${err.message}`
        : "Askivo AI hit an error answering that. Please try again.";
    },
    onFinish: async (event) => {
      const { responseMessage } = event;
      const totalUsage = (event as { totalUsage?: { inputTokens?: number; outputTokens?: number } })
        .totalUsage;
      const cleanResp = sanitizeJsonForPostgres(responseMessage);
      const { error } = await sb.from("ai_messages").upsert(
        {
          workspace_id: isSuperAdminMode ? "ws-platform" : requestedWsId,
          thread_id: threadId,
          user_id: userId,
          ui_id: cleanResp.id,
          message: cleanResp as unknown as Json,
        },
        { onConflict: "thread_id,ui_id" },
      );
      if (error) console.error("[nexus-ai] failed to save assistant message", error.message);
      await sb
        .from("ai_threads")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", threadId);

      if (!isSuperAdminMode) {
        const promptTokens = Number((totalUsage as { inputTokens?: number } | undefined)?.inputTokens || 0);
        const completionTokens = Number((totalUsage as { outputTokens?: number } | undefined)?.outputTokens || 0);
        await recordAiUsageServer(sb, {
          workspaceId: requestedWsId,
          userId,
          provider: resolvedProviderName,
          model: selectedModel || "unknown",
          keySource,
          promptTokens,
          completionTokens,
          totalTokens: promptTokens + completionTokens,
          status: "success",
        });
      }
    },
  });
  return response;
}
