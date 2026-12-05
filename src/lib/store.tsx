import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getMyPlatformContextFn } from "./saas.functions";
import type {
  PlatformAdminRole,
  PlatformSettingsConfig,
  SupportAccessSession,
  WorkspaceCeiling,
  WorkspaceMembershipSummary,
  WorkspaceQuotaSnapshot,
} from "./saas-types";
import type {
  Activity,
  CalendarEvent,
  CrmActivity,
  CrmCompany,
  CrmContact,
  CrmDeal,
  Doc,
  Note,
  Notification,
  Project,
  Task,
  TestingGitHubConnection,
  TestingIssue,
  TestingIssueComment,
  TestingIssueHistoryEntry,
} from "./types";
import {
  calendarEventPatchToRow,
  crmActivityPatchToRow,
  crmCompanyPatchToRow,
  crmContactPatchToRow,
  crmDealPatchToRow,
  docPatchToRow,
  notePatchToRow,
  projectPatchToRow,
  taskPatchToRow,
  taskToRow,
  testingIssuePatchToRow,
  toActivity,
  toCalendarEvent,
  toCrmActivity,
  toCrmCompany,
  toCrmContact,
  toCrmDeal,
  toDoc,
  toMember,
  toTestingComment,
  toTestingGithubConnection,
  toTestingHistory,
  toTestingIssue,
  toNote,
  toNotification,
  toProject,
  toTask,
  type Role,
} from "./db-map";

export type WorkspaceMember = ReturnType<typeof toMember>;

export interface State {
  members: WorkspaceMember[];
  projects: Project[];
  tasks: Task[];
  activity: Activity[];
  notifications: Notification[];
  docs: Doc[];
  docsSetupRequired: boolean;
  crmCompanies: CrmCompany[];
  crmContacts: CrmContact[];
  crmDeals: CrmDeal[];
  crmActivities: CrmActivity[];
  crmSetupRequired: boolean;
  notes: Note[];
  notesSetupRequired: boolean;
  events: CalendarEvent[];
  eventsSetupRequired: boolean;
  testingIssues: TestingIssue[];
  testingComments: TestingIssueComment[];
  testingHistory: TestingIssueHistoryEntry[];
  testingGithubConnections: TestingGitHubConnection[];
  testingSetupRequired: boolean;
  /** Signed-in Supabase auth user id (null until loaded). */
  userId: string | null;
  /** Member id of the signed-in person ("" until loaded). */
  meId: string;
  myRole: Role | null;
  roles: Record<string, Role>; // keyed by auth user id
  loaded: boolean;
  /** Multi-tenant SaaS context */
  workspaceId: string | null;
  activeWorkspace: WorkspaceMembershipSummary | null;
  workspaces: WorkspaceMembershipSummary[];
  platformRole: PlatformAdminRole | null;
  accountStatus: "active" | "suspended";
  ceiling: WorkspaceCeiling | null;
  supportSession: SupportAccessSession | null;
  platformSettings: PlatformSettingsConfig | null;
  quota: WorkspaceQuotaSnapshot | null;
  multiTenantSetupRequired: boolean;
}

const empty = (): State => ({
  members: [],
  projects: [],
  tasks: [],
  activity: [],
  notifications: [],
  docs: [],
  docsSetupRequired: false,
  crmCompanies: [],
  crmContacts: [],
  crmDeals: [],
  crmActivities: [],
  crmSetupRequired: false,
  notes: [],
  notesSetupRequired: false,
  events: [],
  eventsSetupRequired: false,
  testingIssues: [],
  testingComments: [],
  testingHistory: [],
  testingGithubConnections: [],
  testingSetupRequired: false,
  userId: null,
  meId: "",
  myRole: null,
  roles: {},
  loaded: false,
  workspaceId: null,
  activeWorkspace: null,
  workspaces: [],
  platformRole: null,
  accountStatus: "active",
  ceiling: null,
  supportSession: null,
  platformSettings: null,
  quota: null,
  multiTenantSetupRequired: false,
});

type Action =
  | { type: "hydrate"; state: Partial<State> }
  | { type: "reset" }
  | { type: "addProject"; project: Project }
  | { type: "updateProject"; id: string; patch: Partial<Project> }
  | { type: "deleteProject"; id: string }
  | { type: "addTasks"; tasks: Task[] }
  | { type: "updateTask"; id: string; patch: Partial<Task> }
  | { type: "deleteTask"; id: string }
  | { type: "log"; activity: Activity }
  | { type: "readNotification"; id: string }
  | { type: "readAll" }
  | { type: "addCrmCompany"; company: CrmCompany }
  | { type: "updateCrmCompany"; id: string; patch: Partial<CrmCompany> }
  | { type: "deleteCrmCompany"; id: string }
  | { type: "addCrmContact"; contact: CrmContact }
  | { type: "updateCrmContact"; id: string; patch: Partial<CrmContact> }
  | { type: "deleteCrmContact"; id: string }
  | { type: "addCrmDeal"; deal: CrmDeal }
  | { type: "updateCrmDeal"; id: string; patch: Partial<CrmDeal> }
  | { type: "deleteCrmDeal"; id: string }
  | { type: "addCrmActivity"; activity: CrmActivity }
  | { type: "updateCrmActivity"; id: string; patch: Partial<CrmActivity> }
  | { type: "deleteCrmActivity"; id: string }
  | { type: "addNote"; note: Note }
  | { type: "updateNote"; id: string; patch: Partial<Note> }
  | { type: "deleteNote"; id: string }
  | { type: "addDoc"; doc: Doc }
  | { type: "updateDoc"; id: string; patch: Partial<Doc> }
  | { type: "deleteDoc"; id: string }
  | { type: "addCalendarEvent"; event: CalendarEvent }
  | { type: "updateCalendarEvent"; id: string; patch: Partial<CalendarEvent> }
  | { type: "deleteCalendarEvent"; id: string }
  | { type: "addTestingIssue"; issue: TestingIssue }
  | { type: "updateTestingIssue"; id: string; patch: Partial<TestingIssue> }
  | { type: "deleteTestingIssue"; id: string }
  | { type: "addTestingComment"; comment: TestingIssueComment }
  | { type: "addTestingHistory"; entry: TestingIssueHistoryEntry }
  | { type: "upsertTestingGithubConnection"; conn: TestingGitHubConnection };

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case "reset":
      return { ...empty(), platformRole: s.platformRole, workspaces: s.workspaces };
    case "hydrate":
      return { ...s, ...a.state };
    case "addProject":
      return { ...s, projects: [a.project, ...s.projects] };
    case "updateProject":
      return {
        ...s,
        projects: s.projects.map((p) => (p.id === a.id ? { ...p, ...a.patch } : p)),
      };
    case "deleteProject":
      return {
        ...s,
        projects: s.projects.filter((p) => p.id !== a.id),
        tasks: s.tasks.filter((t) => t.projectId !== a.id),
      };
    case "addTasks":
      return { ...s, tasks: [...a.tasks, ...s.tasks] };
    case "updateTask":
      return { ...s, tasks: s.tasks.map((t) => (t.id === a.id ? { ...t, ...a.patch } : t)) };
    case "deleteTask":
      return {
        ...s,
        tasks: s.tasks
          .filter((t) => t.id !== a.id)
          .map((t) => ({ ...t, dependsOn: t.dependsOn.filter((x) => x !== a.id) })),
      };
    case "log":
      return { ...s, activity: [a.activity, ...s.activity].slice(0, 100) };
    case "readNotification":
      return {
        ...s,
        notifications: s.notifications.map((n) => (n.id === a.id ? { ...n, read: true } : n)),
      };
    case "readAll":
      return { ...s, notifications: s.notifications.map((n) => ({ ...n, read: true })) };
    case "addCrmCompany":
      return { ...s, crmCompanies: [a.company, ...s.crmCompanies] };
    case "updateCrmCompany":
      return {
        ...s,
        crmCompanies: s.crmCompanies.map((c) => (c.id === a.id ? { ...c, ...a.patch } : c)),
      };
    case "deleteCrmCompany":
      return { ...s, crmCompanies: s.crmCompanies.filter((c) => c.id !== a.id) };
    case "addCrmContact":
      return { ...s, crmContacts: [a.contact, ...s.crmContacts] };
    case "updateCrmContact":
      return {
        ...s,
        crmContacts: s.crmContacts.map((c) => (c.id === a.id ? { ...c, ...a.patch } : c)),
      };
    case "deleteCrmContact":
      return { ...s, crmContacts: s.crmContacts.filter((c) => c.id !== a.id) };
    case "addCrmDeal":
      return { ...s, crmDeals: [a.deal, ...s.crmDeals] };
    case "updateCrmDeal":
      return {
        ...s,
        crmDeals: s.crmDeals.map((d) => (d.id === a.id ? { ...d, ...a.patch } : d)),
      };
    case "deleteCrmDeal":
      return { ...s, crmDeals: s.crmDeals.filter((d) => d.id !== a.id) };
    case "addCrmActivity":
      return { ...s, crmActivities: [a.activity, ...s.crmActivities] };
    case "updateCrmActivity":
      return {
        ...s,
        crmActivities: s.crmActivities.map((x) => (x.id === a.id ? { ...x, ...a.patch } : x)),
      };
    case "deleteCrmActivity":
      return { ...s, crmActivities: s.crmActivities.filter((x) => x.id !== a.id) };
    case "addNote":
      return { ...s, notes: [a.note, ...s.notes] };
    case "updateNote":
      return {
        ...s,
        notes: s.notes.map((n) => (n.id === a.id ? { ...n, ...a.patch } : n)),
      };
    case "deleteNote":
      return { ...s, notes: s.notes.filter((n) => n.id !== a.id) };
    case "addDoc":
      return { ...s, docs: [a.doc, ...s.docs] };
    case "updateDoc":
      return {
        ...s,
        docs: s.docs.map((d) => (d.id === a.id ? { ...d, ...a.patch } : d)),
      };
    case "deleteDoc":
      return { ...s, docs: s.docs.filter((d) => d.id !== a.id) };
    case "addCalendarEvent":
      return { ...s, events: [...s.events, a.event] };
    case "updateCalendarEvent":
      return {
        ...s,
        events: s.events.map((e) => (e.id === a.id ? { ...e, ...a.patch } : e)),
      };
    case "deleteCalendarEvent":
      return { ...s, events: s.events.filter((e) => e.id !== a.id) };
    case "addTestingIssue":
      return { ...s, testingIssues: [a.issue, ...s.testingIssues] };
    case "updateTestingIssue":
      return {
        ...s,
        testingIssues: s.testingIssues.map((i) => (i.id === a.id ? { ...i, ...a.patch } : i)),
      };
    case "deleteTestingIssue":
      return { ...s, testingIssues: s.testingIssues.filter((i) => i.id !== a.id) };
    case "addTestingComment":
      return { ...s, testingComments: [...s.testingComments, a.comment] };
    case "addTestingHistory":
      return { ...s, testingHistory: [a.entry, ...s.testingHistory] };
    case "upsertTestingGithubConnection": {
      const exists = s.testingGithubConnections.some((c) => c.projectId === a.conn.projectId);
      return {
        ...s,
        testingGithubConnections: exists
          ? s.testingGithubConnections.map((c) =>
              c.projectId === a.conn.projectId ? a.conn : c,
            )
          : [...s.testingGithubConnections, a.conn],
      };
    }
  }
}

export const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 10)}`;

function isMissingTableError(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  const code = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    code === "42703" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table")
  );
}

function isMarkedForRemovalProject(proj: { id: string; name?: string; description?: string }) {
  const id = proj.id;
  const nameNorm = (proj.name || "").trim().toLowerCase();
  const desc = (proj.description || "").toLowerCase();

  // 1. Hardcoded demo project IDs
  if (["p-mkt", "p-web", "p-ai", "p-mobile", "p-api"].includes(id)) return true;

  // 2. Hardcoded demo project names
  if (
    [
      "marketing campaign",
      "website redesign",
      "ai platform",
      "mobile app",
      "backend api",
    ].includes(nameNorm)
  ) {
    return true;
  }

  // 3. Duplicate NextGen (Hotel management system)
  // Preserves real "Next Gen" (Restaurant employee management with AI agent)
  if (nameNorm === "nextgen" && (desc.includes("hotel") || desc.includes("hotel management"))) {
    return true;
  }

  return false;
}

function isMarkedForRemovalMember(mem: { id: string; name?: string; email?: string | null }) {
  const id = mem.id;
  const nameNorm = (mem.name || "").trim().toLowerCase();
  const emailNorm = (mem.email || "").trim().toLowerCase();

  if (["u-alex", "u-sarah", "u-michael", "u-priya", "u-diego", "u-emma"].includes(id)) return true;
  if (
    [
      "sarah chen",
      "michael brooks",
      "diego alvarez",
      "emma wilson",
      "emma watson",
      "alex morgan",
      "priya patel",
    ].includes(nameNorm)
  ) {
    return true;
  }
  if (
    [
      "alex@example.com",
      "sarah@example.com",
      "michael@example.com",
      "priya@example.com",
      "diego@example.com",
      "emma@example.com",
    ].includes(emailNorm)
  ) {
    return true;
  }

  return false;
}

/** Reads the active tenant workspace & platform context from the database. */
export async function fetchWorkspace(requestedWorkspaceId?: string | null): Promise<Partial<State>> {
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id;
  if (!userId) {
    return { ...empty(), loaded: true };
  }

  let platformCtx: Awaited<ReturnType<typeof getMyPlatformContextFn>> | null = null;
  try {
    platformCtx = await getMyPlatformContextFn({ data: { workspaceId: requestedWorkspaceId } });
  } catch {
    platformCtx = null;
  }

  const activeWs = platformCtx?.activeWorkspace ?? null;
  const wsId = activeWs?.workspaceId ?? null;
  const multiTenantSetupRequired = platformCtx?.multiTenantSetupRequired ?? false;

  // Save resolved active workspace preference scoped to auth user
  if (typeof window !== "undefined" && wsId) {
    localStorage.setItem(`askivo_active_workspace_${userId}`, wsId);
  }

  // If user is suspended or doesn't belong to any company workspace (e.g. standalone Super Admin or newly signed-up user)
  if (
    platformCtx &&
    (platformCtx.accountStatus === "suspended" || !wsId)
  ) {
    return {
      ...empty(),
      userId,
      workspaceId: null,
      activeWorkspace: null,
      workspaces: platformCtx.workspaces,
      platformRole: platformCtx.platformRole,
      accountStatus: platformCtx.accountStatus,
      ceiling: platformCtx.ceiling,
      supportSession: platformCtx.supportSession,
      platformSettings: platformCtx.platformSettings,
      quota: platformCtx.quota,
      multiTenantSetupRequired,
      loaded: true,
    };
  }

  // Build queries scoped to active workspace (unless pre-migration fallback)
  const scoped = <T,>(q: T, filterFn: (x: T) => T): T =>
    wsId && !multiTenantSetupRequired ? filterFn(q) : q;

  const [m, p, t, a, n, d, r, cc, ccnt, cd, ca, nt, ev, ti, tc, th, tgh] = await Promise.all([
    scoped(supabase.from("members").select("*"), (q) => q.eq("workspace_id", wsId!)).order("created_at"),
    scoped(supabase.from("projects").select("*"), (q) => q.eq("workspace_id", wsId!)).order("created_at", { ascending: false }),
    scoped(supabase.from("tasks").select("*"), (q) => q.eq("workspace_id", wsId!)).order("created_at", { ascending: false }),
    scoped(supabase.from("activity").select("*"), (q) => q.eq("workspace_id", wsId!)).order("created_at", { ascending: false }).limit(100),
    scoped(supabase.from("notifications").select("*"), (q) => q.eq("workspace_id", wsId!)).order("created_at", { ascending: false }).limit(100),
    scoped(supabase.from("docs").select("*"), (q) => q.eq("workspace_id", wsId!)).order("updated_at", { ascending: false }),
    scoped(supabase.from("user_roles").select("user_id, role"), (q) => q.eq("workspace_id", wsId!)),
    scoped(supabase.from("crm_companies").select("*"), (q) => q.eq("workspace_id", wsId!)).order("last_activity_at", { ascending: false }),
    scoped(supabase.from("crm_contacts").select("*"), (q) => q.eq("workspace_id", wsId!)).order("created_at", { ascending: false }),
    scoped(supabase.from("crm_deals").select("*"), (q) => q.eq("workspace_id", wsId!)).order("created_at", { ascending: false }),
    scoped(supabase.from("crm_activities").select("*"), (q) => q.eq("workspace_id", wsId!)).order("activity_at", { ascending: false }),
    scoped(supabase.from("notes").select("*").eq("user_id", userId), (q) => q.eq("workspace_id", wsId!))
      .order("pinned", { ascending: false })
      .order("updated_at", { ascending: false }),
    scoped(supabase.from("calendar_events").select("*"), (q) => q.eq("workspace_id", wsId!)).order("start_time", { ascending: true }),
    scoped((supabase as any).from("testing_issues").select("*"), (q: any) => q.eq("workspace_id", wsId!)).order("updated_at", { ascending: false }),
    scoped((supabase as any).from("testing_issue_comments").select("*"), (q: any) => q.eq("workspace_id", wsId!)).order("created_at", { ascending: true }),
    scoped((supabase as any).from("testing_issue_history").select("*"), (q: any) => q.eq("workspace_id", wsId!)).order("created_at", { ascending: false }).limit(250),
    scoped((supabase as any).from("testing_github_connections").select("*"), (q: any) => q.eq("workspace_id", wsId!)),
  ]);
  const coreErr = [m, p, t, a, n, d, r].find((x) => x.error)?.error;
  if (coreErr) throw new Error(coreErr.message);

  const crmErrors = [cc.error, ccnt.error, cd.error, ca.error].filter(Boolean);
  const crmMissing = crmErrors.some((e) => isMissingTableError(e));
  const nonMissingCrmErr = crmErrors.find((e) => !isMissingTableError(e));
  if (nonMissingCrmErr) throw new Error(nonMissingCrmErr.message);

  const notesMissing = isMissingTableError(nt.error);
  if (nt.error && !notesMissing) throw new Error(nt.error.message);

  const eventsMissing = isMissingTableError(ev.error);
  if (ev.error && !eventsMissing) throw new Error(ev.error.message);

  const testingErrors = [ti.error, tc.error, th.error, tgh.error].filter(Boolean);
  const testingMissing = testingErrors.some((e) => isMissingTableError(e));
  const nonMissingTestingErr = testingErrors.find((e) => !isMissingTableError(e));
  if (nonMissingTestingErr) throw new Error(nonMissingTestingErr.message);

  const docRows = d.data ?? [];
  const docsSetupRequired = docRows.length > 0 && !("file_path" in docRows[0]!);

  const rawProjects = p.data ?? [];
  const rawTasks = t.data ?? [];
  const rawMembers = m.data ?? [];

  const markedProjects = rawProjects.filter(isMarkedForRemovalProject);
  const markedProjectIds = markedProjects.map((x) => x.id);

  const markedMembers = rawMembers.filter(isMarkedForRemovalMember);
  const markedMemberIds = markedMembers.map((x) => x.id);

  const roles: Record<string, Role> = {};
  (r.data ?? []).forEach((x) => (roles[x.user_id] = x.role));
  if (activeWs && userId) {
    roles[userId] = activeWs.role;
  }

  // Only run legacy demo cleanup inside ws-default when pre-migration or explicitly ws-default
  if ((!wsId || wsId === "ws-default") && (roles[userId] === "admin" || roles[userId] === "manager")) {
    if (markedProjectIds.length > 0 || markedMemberIds.length > 0) {
      void (async () => {
        try {
          if (markedProjectIds.length > 0) {
            await supabase.from("tasks").delete().in("project_id", markedProjectIds);
            await supabase.from("projects").delete().in("id", markedProjectIds);
            await supabase.from("docs").delete().in("project_id", markedProjectIds);
          }
          if (markedMemberIds.length > 0) {
            await supabase.from("tasks").delete().in("assignee_id", markedMemberIds);
            await supabase.from("members").delete().in("id", markedMemberIds);
            await supabase.from("docs").delete().in("author_id", markedMemberIds);
          }
        } catch (err) {
          console.warn("[auto-purge] Cleanup error:", err);
        }
      })();
    }
  }

  const cleanProjects = rawProjects.filter((x) => !isMarkedForRemovalProject(x));
  const cleanMembers = rawMembers.filter((x) => !isMarkedForRemovalMember(x)).map(toMember);
  const cleanTasks = rawTasks
    .filter(
      (x) =>
        !markedProjectIds.includes(x.project_id) &&
        (!x.assignee_id || !markedMemberIds.includes(x.assignee_id)),
    )
    .map(toTask);
  const cleanActivity = (a.data ?? [])
    .filter(
      (x) =>
        (!x.project_id || !markedProjectIds.includes(x.project_id)) &&
        (!x.actor_id || !markedMemberIds.includes(x.actor_id)),
    )
    .map(toActivity);
  const cleanDocs = docRows
    .filter((x) => !x.project_id || !markedProjectIds.includes(x.project_id))
    .map(toDoc);
  const cleanNotifications = (n.data ?? [])
    .filter((x) => !x.project_id || !markedProjectIds.includes(x.project_id))
    .map(toNotification);

  let me = cleanMembers.find((x) => x.userId === userId);
  if (!me && auth.user?.email) {
    const userEmail = auth.user.email.toLowerCase();
    const preInvited = cleanMembers.find(
      (x) => x.email?.toLowerCase() === userEmail && !x.userId,
    );
    if (preInvited) {
      void supabase.from("members").update({ user_id: userId }).eq("id", preInvited.id);
      preInvited.userId = userId;
      me = preInvited;
    }
  }

  return {
    members: cleanMembers,
    projects: cleanProjects.map(toProject),
    tasks: cleanTasks,
    activity: cleanActivity,
    notifications: cleanNotifications,
    docs: cleanDocs,
    docsSetupRequired,
    crmCompanies: crmMissing ? [] : (cc.data ?? []).map(toCrmCompany),
    crmContacts: crmMissing ? [] : (ccnt.data ?? []).map(toCrmContact),
    crmDeals: crmMissing ? [] : (cd.data ?? []).map(toCrmDeal),
    crmActivities: crmMissing ? [] : (ca.data ?? []).map(toCrmActivity),
    crmSetupRequired: crmMissing,
    notes: notesMissing ? [] : (nt.data ?? []).map(toNote),
    notesSetupRequired: notesMissing,
    events: eventsMissing ? [] : (ev.data ?? []).map(toCalendarEvent),
    eventsSetupRequired: eventsMissing,
    testingIssues: testingMissing ? [] : (ti.data ?? []).map(toTestingIssue),
    testingComments: testingMissing ? [] : (tc.data ?? []).map(toTestingComment),
    testingHistory: testingMissing ? [] : (th.data ?? []).map(toTestingHistory),
    testingGithubConnections: testingMissing ? [] : (tgh.data ?? []).map(toTestingGithubConnection),
    testingSetupRequired: testingMissing,
    userId,
    meId: me?.id ?? "",
    myRole: activeWs?.role ?? roles[userId] ?? null,
    roles,
    workspaceId: wsId || "ws-default",
    activeWorkspace: activeWs,
    workspaces: platformCtx?.workspaces || [],
    platformRole: platformCtx?.platformRole || null,
    accountStatus: platformCtx?.accountStatus || "active",
    ceiling: platformCtx?.ceiling || null,
    supportSession: platformCtx?.supportSession || null,
    platformSettings: platformCtx?.platformSettings || null,
    quota: platformCtx?.quota || null,
    multiTenantSetupRequired,
    loaded: true,
  };
}

interface UI {
  openTaskId: string | null;
  setOpenTaskId: (id: string | null) => void;
  aiOpen: boolean;
  setAiOpen: (v: boolean) => void;
  activeAiThreadId: string | null;
  setActiveAiThreadId: (id: string | null) => void;
  aiPrompt: { text: string; n: number } | null;
  askAI: (text: string) => void;
  createProjectOpen: boolean;
  setCreateProjectOpen: (v: boolean) => void;
  createTaskOpen: { projectId?: string; dueDate?: string } | null;
  setCreateTaskOpen: (v: { projectId?: string; dueDate?: string } | null) => void;
  sidebarOpen: boolean;
  setSidebarOpen: React.Dispatch<React.SetStateAction<boolean>>;
  mobileNav: boolean;
  setMobileNav: React.Dispatch<React.SetStateAction<boolean>>;
  switchWorkspace: (workspaceIdOrSlug: string) => Promise<void>;
}

const defaultUi: UI = {
  openTaskId: null,
  setOpenTaskId: () => {},
  aiOpen: false,
  setAiOpen: () => {},
  activeAiThreadId: null,
  setActiveAiThreadId: () => {},
  aiPrompt: null,
  askAI: () => {},
  createProjectOpen: false,
  setCreateProjectOpen: () => {},
  createTaskOpen: null,
  setCreateTaskOpen: () => {},
  sidebarOpen: true,
  setSidebarOpen: () => {},
  mobileNav: false,
  setMobileNav: () => {},
  switchWorkspace: async () => {},
};

const defaultContextValue = {
  state: empty(),
  dispatch: () => {},
  ui: defaultUi,
  refresh: async () => {},
};

const Ctx = createContext<{
  state: State;
  dispatch: React.Dispatch<Action>;
  ui: UI;
  refresh: () => Promise<void>;
} | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [state, dispatch] = useReducer(reducer, undefined, empty);
  const [loadError, setLoadError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectedWsRef = useRef<string | null>(null);

  const getInitialRequestedWorkspace = useCallback(async (): Promise<string | null> => {
    if (selectedWsRef.current) return selectedWsRef.current;
    if (typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get("w") || params.get("workspace");
    if (fromQuery) {
      selectedWsRef.current = fromQuery;
      return fromQuery;
    }
    const { data: auth } = await supabase.auth.getUser();
    const uidKey = auth.user?.id ? localStorage.getItem(`askivo_active_workspace_${auth.user.id}`) : null;
    if (uidKey) {
      selectedWsRef.current = uidKey;
      return uidKey;
    }
    return null;
  }, []);

  const refresh = useCallback(async () => {
    try {
      const targetWs = await getInitialRequestedWorkspace();
      const hydrated = await fetchWorkspace(targetWs);
      if (hydrated.workspaceId) {
        selectedWsRef.current = hydrated.workspaceId;
      }
      dispatch({ type: "hydrate", state: hydrated });
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load the workspace");
    }
  }, [getInitialRequestedWorkspace]);

  const switchWorkspace = useCallback(
    async (workspaceIdOrSlug: string) => {
      selectedWsRef.current = workspaceIdOrSlug;
      // Immediately clear previous workspace state & workspace-scoped caches to prevent cross-tenant flicker
      dispatch({ type: "reset" });
      if (typeof window !== "undefined") {
        localStorage.removeItem("nexus_active_ai_thread");
        localStorage.removeItem("askivo_workspace_settings_v1");
        if (state.userId) {
          localStorage.setItem(`askivo_active_workspace_${state.userId}`, workspaceIdOrSlug);
        }
      }
      setActiveAiThreadIdState(null);
      setOpenTaskId(null);
      await queryClient.invalidateQueries({ queryKey: ["workspace_settings"] });
      await queryClient.invalidateQueries({ queryKey: ["ai-threads"] });
      await queryClient.invalidateQueries({ queryKey: ["ai-actions"] });
      await refresh();
    },
    [queryClient, refresh, state.userId],
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!state.loaded) return;
    const wsFilter =
      state.workspaceId && !state.multiTenantSetupRequired
        ? `workspace_id=eq.${state.workspaceId}`
        : undefined;
    const channel = supabase.channel(`workspace-${state.workspaceId || "default"}-${Math.random().toString(36).slice(2)}`);
    for (const table of [
      "members",
      "projects",
      "tasks",
      "activity",
      "notifications",
      "docs",
      "user_roles",
      "crm_companies",
      "crm_contacts",
      "crm_deals",
      "crm_activities",
      "notes",
      "calendar_events",
      "testing_issues",
      "testing_issue_comments",
      "testing_issue_history",
      "workspace_settings_store",
      "workspace_memberships",
    ]) {
      channel.on(
        "postgres_changes",
        wsFilter
          ? { event: "*", schema: "public", table, filter: wsFilter }
          : { event: "*", schema: "public", table },
        () => {
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => void refresh(), 250);
        },
      );
    }
    channel.subscribe();
    return () => {
      if (timer.current) clearTimeout(timer.current);
      void supabase.removeChannel(channel);
    };
  }, [refresh, state.loaded, state.workspaceId, state.multiTenantSetupRequired]);

  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [aiOpen, setAiOpenState] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("nexus_ai_dock_open");
      if (saved !== null) return saved === "true";
    }
    return false;
  });

  const setAiOpen = useCallback((v: boolean) => {
    setAiOpenState(v);
    if (typeof window !== "undefined") {
      localStorage.setItem("nexus_ai_dock_open", String(v));
    }
  }, []);

  const [activeAiThreadId, setActiveAiThreadIdState] = useState<string | null>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("nexus_active_ai_thread");
    }
    return null;
  });

  const setActiveAiThreadId = useCallback((id: string | null) => {
    setActiveAiThreadIdState(id);
    if (typeof window !== "undefined") {
      if (id) {
        localStorage.setItem("nexus_active_ai_thread", id);
      } else {
        localStorage.removeItem("nexus_active_ai_thread");
      }
    }
  }, []);

  const [aiPrompt, setAiPrompt] = useState<UI["aiPrompt"]>(null);
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [createTaskOpen, setCreateTaskOpen] = useState<UI["createTaskOpen"]>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileNav, setMobileNav] = useState(false);

  const ui: UI = {
    openTaskId,
    setOpenTaskId,
    aiOpen,
    setAiOpen,
    activeAiThreadId,
    setActiveAiThreadId,
    aiPrompt,
    askAI: (text) => {
      setAiOpen(true);
      setAiPrompt((p) => ({ text, n: (p?.n ?? 0) + 1 }));
    },
    createProjectOpen,
    setCreateProjectOpen,
    createTaskOpen,
    setCreateTaskOpen,
    sidebarOpen,
    setSidebarOpen,
    mobileNav,
    setMobileNav,
    switchWorkspace,
  };

  return (
    <Ctx.Provider value={{ state, dispatch, ui, refresh }}>
      {loadError && !state.loaded ? (
        <div className="flex h-screen items-center justify-center p-6 text-center text-sm">
          <div>
            <p className="font-medium">The workspace didn’t load.</p>
            <p className="mt-1 text-muted-foreground">{loadError}</p>
            <button className="mt-3 rounded-md border px-3 py-1.5" onClick={() => void refresh()}>
              Try again
            </button>
          </div>
        </div>
      ) : !state.loaded ? (
        <div className="flex h-screen items-center justify-center text-sm text-muted-foreground">
          Loading workspace…
        </div>
      ) : (
        children
      )}
    </Ctx.Provider>
  );
}

export function useStore() {
  const c = useContext(Ctx);
  return c ?? defaultContextValue;
}

/** Every write goes to the database; the local copy updates optimistically and re-syncs on failure. */
export function useActions() {
  const { state, dispatch, refresh } = useStore();
  return useMemo(() => {
    const me = state.meId;
    const wsId = state.workspaceId || "ws-default";
    const fail = (what: string) => (e: { message: string }) => {
      toast.error(`Couldn’t ${what}: ${e.message}`);
      void refresh();
    };
    const run = async (what: string, p: PromiseLike<{ error: { message: string } | null }>) => {
      const { error } = await p;
      if (error) fail(what)(error);
      return !error;
    };
    const log = (text: string, projectId?: string | null) => {
      if (!me) return;
      const activity: Activity = {
        id: uid("a"),
        actorId: me,
        text,
        projectId: projectId ?? undefined,
        createdAt: new Date().toISOString(),
      };
      dispatch({ type: "log", activity });
      void run(
        "log activity",
        supabase
          .from("activity")
          .insert({
            id: activity.id,
            workspace_id: wsId,
            actor_id: me,
            text,
            project_id: projectId ?? null,
          }),
      );
    };
    const touchCompanyActivity = (companyId: string | null) => {
      if (!companyId) return;
      const now = new Date().toISOString();
      dispatch({ type: "updateCrmCompany", id: companyId, patch: { lastActivityAt: now } });
      void supabase.from("crm_companies").update({ last_activity_at: now }).eq("id", companyId);
    };
    const touchContactActivity = (contactId: string | null) => {
      if (!contactId) return;
      const now = new Date().toISOString();
      dispatch({ type: "updateCrmContact", id: contactId, patch: { lastContactedAt: now } });
      void supabase.from("crm_contacts").update({ last_contacted_at: now }).eq("id", contactId);
    };
    return {
      log,
      addProject: (p: Omit<Project, "id">) => {
        if (state.quota && state.projects.length >= state.quota.maxProjects) {
          toast.error(
            `Project limit reached (${state.projects.length}/${state.quota.maxProjects}) on your current workspace plan.`,
          );
          return null as unknown as Project;
        }
        const project = { ...p, id: uid("p") };
        dispatch({ type: "addProject", project });
        void run(
          "create the project",
          supabase
            .from("projects")
            .insert({ id: project.id, workspace_id: wsId, name: p.name, ...projectPatchToRow(p) }),
        ).then((ok) => ok && log(`created project “${p.name}”`, project.id));
        return project;
      },
      updateProject: (id: string, patch: Partial<Project>) => {
        dispatch({ type: "updateProject", id, patch });
        void run(
          "update the project",
          supabase.from("projects").update(projectPatchToRow(patch)).eq("id", id),
        );
      },
      deleteProject: (id: string) => {
        const p = state.projects.find((x) => x.id === id);
        dispatch({ type: "deleteProject", id });
        void run(
          "delete the project",
          supabase.from("projects").delete().eq("id", id).select("id").single(),
        ).then((ok) => ok && p && log(`deleted project “${p.name}”`));
      },
      addTask: (t: Partial<Task> & Pick<Task, "title" | "projectId">) => {
        const today = new Date().toISOString().slice(0, 10);
        const task: Task = {
          id: uid("t"),
          description: "",
          assigneeId: null,
          reporterId: me,
          status: "todo",
          priority: "medium",
          startDate: today,
          dueDate: today,
          labels: [],
          subtasks: [],
          dependsOn: [],
          docIds: [],
          comments: [],
          createdAt: new Date().toISOString(),
          ...t,
        };
        dispatch({ type: "addTasks", tasks: [task] });
        void run(
          "create the task",
          supabase.from("tasks").insert({ ...taskToRow(task), workspace_id: wsId }),
        ).then((ok) => ok && log(`added “${task.title}”`, task.projectId));
        return task;
      },
      updateTask: (id: string, patch: Partial<Task>, note?: string) => {
        dispatch({ type: "updateTask", id, patch });
        const t = state.tasks.find((x) => x.id === id);
        void run(
          "update the task",
          supabase.from("tasks").update(taskPatchToRow(patch)).eq("id", id).select("id").single(),
        ).then((ok) => ok && note && t && log(`${note} “${t.title}”`, t.projectId));
      },
      deleteTask: (id: string) => {
        const t = state.tasks.find((x) => x.id === id);
        dispatch({ type: "deleteTask", id });
        void run(
          "delete the task",
          supabase.from("tasks").delete().eq("id", id).select("id").single(),
        ).then((ok) => ok && t && log(`deleted “${t.title}”`, t.projectId));
      },
      readNotification: (id: string) => {
        dispatch({ type: "readNotification", id });
        void run(
          "update the notification",
          supabase.from("notifications").update({ read: true }).eq("id", id),
        );
      },
      readAll: () => {
        dispatch({ type: "readAll" });
        void run(
          "update notifications",
          supabase.from("notifications").update({ read: true }).eq("workspace_id", wsId).eq("read", false),
        );
      },
      addCrmCompany: async (
        c: Omit<CrmCompany, "id" | "createdAt" | "lastActivityAt" | "createdBy">,
      ) => {
        const now = new Date().toISOString();
        const company: CrmCompany = {
          ...c,
          id: uid("comp"),
          createdBy: me || null,
          lastActivityAt: now,
          createdAt: now,
        };
        dispatch({ type: "addCrmCompany", company });
        const ok = await run(
          "add company",
          supabase.from("crm_companies").insert({
            id: company.id,
            workspace_id: wsId,
            name: company.name,
            industry: company.industry,
            company_size: company.companySize,
            website: company.website,
            project_id: company.projectId,
            owner_id: company.ownerId ?? (me || null),
            primary_contact_id: company.primaryContactId,
            onboarding_status: company.onboardingStatus,
            onboarding_progress: company.onboardingProgress,
            onboarding_checklist: company.onboardingChecklist as never,
            notes: company.notes,
            last_activity_at: now,
            created_by: me || null,
          }),
        );
        if (ok) log(`added CRM company “${company.name}”`, company.projectId);
        return ok ? company : null;
      },
      updateCrmCompany: async (id: string, patch: Partial<CrmCompany>) => {
        dispatch({ type: "updateCrmCompany", id, patch });
        return run(
          "update company",
          supabase
            .from("crm_companies")
            .update(crmCompanyPatchToRow(patch))
            .eq("id", id)
            .select("id")
            .single(),
        );
      },
      deleteCrmCompany: async (id: string) => {
        const c = state.crmCompanies.find((x) => x.id === id);
        dispatch({ type: "deleteCrmCompany", id });
        const ok = await run(
          "delete company",
          supabase.from("crm_companies").delete().eq("id", id).select("id").single(),
        );
        if (ok && c) log(`deleted CRM company “${c.name}”`, c.projectId);
        return ok;
      },
      addCrmContact: async (c: Omit<CrmContact, "id" | "createdAt" | "createdBy">) => {
        const now = new Date().toISOString();
        const contact: CrmContact = {
          ...c,
          id: uid("cnt"),
          createdBy: me || null,
          createdAt: now,
        };
        dispatch({ type: "addCrmContact", contact });
        const ok = await run(
          "add contact",
          supabase.from("crm_contacts").insert({
            id: contact.id,
            workspace_id: wsId,
            name: contact.name,
            company_id: contact.companyId,
            project_id: contact.projectId,
            designation: contact.designation,
            email: contact.email,
            phone: contact.phone,
            status: contact.status,
            owner_id: contact.ownerId ?? (me || null),
            last_contacted_at: contact.lastContactedAt,
            notes: contact.notes,
            created_by: me || null,
          }),
        );
        if (ok) {
          touchCompanyActivity(contact.companyId);
          log(`added CRM contact “${contact.name}”`, contact.projectId);
        }
        return ok ? contact : null;
      },
      updateCrmContact: async (id: string, patch: Partial<CrmContact>) => {
        dispatch({ type: "updateCrmContact", id, patch });
        return run(
          "update contact",
          supabase
            .from("crm_contacts")
            .update(crmContactPatchToRow(patch))
            .eq("id", id)
            .select("id")
            .single(),
        );
      },
      deleteCrmContact: async (id: string) => {
        const c = state.crmContacts.find((x) => x.id === id);
        dispatch({ type: "deleteCrmContact", id });
        const ok = await run(
          "delete contact",
          supabase.from("crm_contacts").delete().eq("id", id).select("id").single(),
        );
        if (ok && c) log(`deleted CRM contact “${c.name}”`, c.projectId);
        return ok;
      },
      addCrmDeal: async (dInput: Omit<CrmDeal, "id" | "createdAt" | "reporterId" | "closedAt">) => {
        const now = new Date().toISOString();
        const closedAt =
          dInput.stage === "closed_won" || dInput.stage === "closed_lost" ? now : null;
        const deal: CrmDeal = {
          ...dInput,
          id: uid("deal"),
          reporterId: me || null,
          closedAt,
          createdAt: now,
        };
        dispatch({ type: "addCrmDeal", deal });
        const ok = await run(
          "create deal",
          supabase.from("crm_deals").insert({
            id: deal.id,
            workspace_id: wsId,
            title: deal.title,
            kind: deal.kind,
            stage: deal.stage,
            value: deal.value,
            currency: deal.currency,
            company_id: deal.companyId,
            contact_id: deal.contactId,
            project_id: deal.projectId,
            assignee_id: deal.assigneeId,
            reporter_id: me || null,
            follow_up_date: deal.followUpDate,
            priority: deal.priority,
            source: deal.source,
            notes: deal.notes,
            closed_at: closedAt,
          }),
        );
        if (ok) {
          touchCompanyActivity(deal.companyId);
          log(`added ${deal.kind} “${deal.title}”`, deal.projectId);
        }
        return ok ? deal : null;
      },
      updateCrmDeal: async (id: string, patch: Partial<CrmDeal>, note?: string) => {
        const prev = state.crmDeals.find((x) => x.id === id);
        const enriched: Partial<CrmDeal> = { ...patch };
        if (patch.stage !== undefined) {
          enriched.closedAt =
            patch.stage === "closed_won" || patch.stage === "closed_lost"
              ? new Date().toISOString()
              : null;
        }
        dispatch({ type: "updateCrmDeal", id, patch: enriched });
        const ok = await run(
          "update deal",
          supabase
            .from("crm_deals")
            .update(crmDealPatchToRow(enriched))
            .eq("id", id)
            .select("id")
            .single(),
        );
        if (ok && prev) {
          touchCompanyActivity(enriched.companyId ?? prev.companyId);
          if (note) log(`${note} “${prev.title}”`, enriched.projectId ?? prev.projectId);
        }
        return ok;
      },
      deleteCrmDeal: async (id: string) => {
        const dPrev = state.crmDeals.find((x) => x.id === id);
        dispatch({ type: "deleteCrmDeal", id });
        const ok = await run(
          "delete deal",
          supabase.from("crm_deals").delete().eq("id", id).select("id").single(),
        );
        if (ok && dPrev) log(`deleted deal “${dPrev.title}”`, dPrev.projectId);
        return ok;
      },
      addCrmActivity: async (aInput: Omit<CrmActivity, "id" | "createdAt" | "completedAt">) => {
        const now = new Date().toISOString();
        const completedAt = aInput.completed ? now : null;
        const activity: CrmActivity = {
          ...aInput,
          id: uid("act"),
          ownerId: aInput.ownerId ?? (me || null),
          completedAt,
          createdAt: now,
        };
        dispatch({ type: "addCrmActivity", activity });
        const ok = await run(
          "log CRM activity",
          supabase.from("crm_activities").insert({
            id: activity.id,
            workspace_id: wsId,
            type: activity.type,
            title: activity.title,
            description: activity.description,
            project_id: activity.projectId,
            company_id: activity.companyId,
            contact_id: activity.contactId,
            deal_id: activity.dealId,
            owner_id: activity.ownerId,
            activity_at: activity.activityAt,
            due_date: activity.dueDate,
            reminder_at: activity.reminderAt,
            is_reminder: activity.isReminder,
            completed: activity.completed,
            completed_at: completedAt,
            outcome: activity.outcome,
          }),
        );
        if (ok) {
          touchCompanyActivity(activity.companyId);
          touchContactActivity(activity.contactId);
          log(`logged ${activity.type.replace("_", " ")} “${activity.title}”`, activity.projectId);
        }
        return ok ? activity : null;
      },
      updateCrmActivity: async (id: string, patch: Partial<CrmActivity>) => {
        const prev = state.crmActivities.find((x) => x.id === id);
        const enriched: Partial<CrmActivity> = { ...patch };
        if (patch.completed !== undefined) {
          enriched.completedAt = patch.completed ? new Date().toISOString() : null;
        }
        dispatch({ type: "updateCrmActivity", id, patch: enriched });
        const ok = await run(
          "update CRM activity",
          supabase
            .from("crm_activities")
            .update(crmActivityPatchToRow(enriched))
            .eq("id", id)
            .select("id")
            .single(),
        );
        if (ok && prev && patch.completed === true) {
          log(`completed CRM ${prev.type.replace("_", " ")} “${prev.title}”`, prev.projectId);
        }
        return ok;
      },
      deleteCrmActivity: async (id: string) => {
        const prev = state.crmActivities.find((x) => x.id === id);
        dispatch({ type: "deleteCrmActivity", id });
        const ok = await run(
          "delete CRM activity",
          supabase.from("crm_activities").delete().eq("id", id).select("id").single(),
        );
        if (ok && prev) log(`deleted CRM activity “${prev.title}”`, prev.projectId);
        return ok;
      },
      addNote: async (
        n: Omit<Note, "id" | "userId" | "createdAt" | "updatedAt">,
      ): Promise<Note | null> => {
        if (!state.userId) {
          toast.error("Sign in to save personal notes.");
          return null;
        }
        const now = new Date().toISOString();
        const note: Note = {
          ...n,
          id: uid("note"),
          userId: state.userId,
          createdAt: now,
          updatedAt: now,
        };
        dispatch({ type: "addNote", note });
        const ok = await run(
          "create note",
          supabase.from("notes").insert({
            id: note.id,
            workspace_id: wsId,
            user_id: note.userId,
            title: note.title,
            content: note.content,
            folder: note.folder,
            tags: note.tags,
            color: note.color,
            pinned: note.pinned,
            archived: note.archived,
            project_id: note.projectId,
          }),
        );
        return ok ? note : null;
      },
      updateNote: async (id: string, patch: Partial<Note>) => {
        if (!state.userId) return false;
        const enriched: Partial<Note> = { ...patch, updatedAt: new Date().toISOString() };
        dispatch({ type: "updateNote", id, patch: enriched });
        return run(
          "update note",
          supabase
            .from("notes")
            .update(notePatchToRow(enriched))
            .eq("id", id)
            .eq("user_id", state.userId)
            .select("id")
            .single(),
        );
      },
      deleteNote: async (id: string) => {
        if (!state.userId) return false;
        dispatch({ type: "deleteNote", id });
        return run(
          "delete note",
          supabase
            .from("notes")
            .delete()
            .eq("id", id)
            .eq("user_id", state.userId)
            .select("id")
            .single(),
        );
      },
      uploadDocumentFile: async (input: {
        file: File;
        title?: string;
        projectId?: string | null;
        category?: string;
        description?: string;
      }): Promise<Doc | null> => {
        const docsBucket = "workspace-docs";
        const isDocsSchemaOrStorageErr = (err: { message?: string; code?: string } | null) => {
          if (!err) return false;
          const m = (err.message ?? "").toLowerCase();
          const c = err.code ?? "";
          return (
            c === "42501" ||
            c === "42703" ||
            c === "PGRST204" ||
            m.includes("bucket not found") ||
            m.includes("row-level security") ||
            m.includes("permission denied") ||
            m.includes("column")
          );
        };
        const safeName = input.file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const folder = `${wsId}/${input.projectId || "workspace"}`;
        const storagePath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}`;
        const { error: uploadErr } = await supabase.storage
          .from(docsBucket)
          .upload(storagePath, input.file, {
            contentType: input.file.type || "application/octet-stream",
            upsert: false,
          });
        if (uploadErr) {
          if (isDocsSchemaOrStorageErr(uploadErr)) {
            dispatch({ type: "hydrate", state: { docsSetupRequired: true } });
            toast.error(
              "Documents storage setup required — run the Documents SQL migration shown in the banner.",
            );
          } else {
            toast.error(`Couldn’t upload file: ${uploadErr.message}`);
          }
          return null;
        }
        const now = new Date().toISOString();
        const doc: Doc = {
          id: uid("doc"),
          title: input.title?.trim() || input.file.name,
          projectId: input.projectId ?? "",
          authorId: me,
          updatedAt: now,
          createdAt: now,
          description: input.description ?? "",
          content: "",
          docType: "file",
          category: input.category ?? "General",
          fileName: input.file.name,
          filePath: storagePath,
          mimeType: input.file.type || "application/octet-stream",
          fileSize: input.file.size,
        };
        const { error: insertErr } = await supabase.from("docs").insert({
          id: doc.id,
          workspace_id: wsId,
          title: doc.title,
          project_id: doc.projectId || null,
          author_id: me || null,
          description: doc.description ?? "",
          content: "",
          doc_type: "file",
          category: doc.category ?? "General",
          file_name: doc.fileName ?? null,
          file_path: doc.filePath ?? null,
          mime_type: doc.mimeType ?? null,
          file_size: doc.fileSize ?? null,
          updated_at: now,
        });
        if (insertErr) {
          await supabase.storage.from(docsBucket).remove([storagePath]);
          if (isDocsSchemaOrStorageErr(insertErr)) {
            dispatch({ type: "hydrate", state: { docsSetupRequired: true } });
            toast.error(
              "Documents table migration required — run the Documents SQL migration shown in the banner.",
            );
          } else {
            toast.error(`Couldn’t save document: ${insertErr.message}`);
          }
          return null;
        }
        dispatch({ type: "addDoc", doc });
        log(`uploaded document “${doc.title}”`, doc.projectId || null);
        return doc;
      },
      createDocument: async (input: {
        title: string;
        projectId?: string | null;
        category?: string;
        description?: string;
        content?: string;
      }): Promise<Doc | null> => {
        const now = new Date().toISOString();
        const doc: Doc = {
          id: uid("doc"),
          title: input.title.trim() || "Untitled document",
          projectId: input.projectId ?? "",
          authorId: me,
          updatedAt: now,
          createdAt: now,
          description: input.description ?? "",
          content: input.content ?? "",
          docType: "doc",
          category: input.category ?? "General",
          fileName: null,
          filePath: null,
          mimeType: null,
          fileSize: null,
        };
        const { error } = await supabase.from("docs").insert({
          id: doc.id,
          workspace_id: wsId,
          title: doc.title,
          project_id: doc.projectId || null,
          author_id: me || null,
          description: doc.description ?? "",
          content: doc.content ?? "",
          doc_type: "doc",
          category: doc.category ?? "General",
          updated_at: now,
        });
        if (error) {
          const msg = error.message.toLowerCase();
          if (
            error.code === "42501" ||
            error.code === "42703" ||
            error.code === "PGRST204" ||
            msg.includes("permission denied") ||
            msg.includes("row-level security")
          ) {
            dispatch({ type: "hydrate", state: { docsSetupRequired: true } });
          }
          toast.error(`Couldn’t create document: ${error.message}`);
          return null;
        }
        dispatch({ type: "addDoc", doc });
        log(`created document “${doc.title}”`, doc.projectId || null);
        return doc;
      },
      updateDocument: async (id: string, patch: Partial<Doc>, replacementFile?: File) => {
        const docsBucket = "workspace-docs";
        const prev = state.docs.find((x) => x.id === id);
        let nextPatch: Partial<Doc> = { ...patch, updatedAt: new Date().toISOString() };
        let newStoragePath: string | null = null;
        if (replacementFile) {
          const safeName = replacementFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
          const folder = `${wsId}/${(patch.projectId ?? prev?.projectId) || "workspace"}`;
          newStoragePath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}`;
          const { error: uploadErr } = await supabase.storage
            .from(docsBucket)
            .upload(newStoragePath, replacementFile, {
              contentType: replacementFile.type || "application/octet-stream",
              upsert: false,
            });
          if (uploadErr) {
            toast.error(`Couldn’t upload replacement file: ${uploadErr.message}`);
            return false;
          }
          nextPatch = {
            ...nextPatch,
            docType: "file",
            fileName: replacementFile.name,
            filePath: newStoragePath,
            mimeType: replacementFile.type || "application/octet-stream",
            fileSize: replacementFile.size,
          };
        }
        dispatch({ type: "updateDoc", id, patch: nextPatch });
        const ok = await run(
          "update document",
          supabase.from("docs").update(docPatchToRow(nextPatch)).eq("id", id).select("id").single(),
        );
        if (!ok && newStoragePath) {
          await supabase.storage.from(docsBucket).remove([newStoragePath]);
          return false;
        }
        if (ok && newStoragePath && prev?.filePath) {
          await supabase.storage.from(docsBucket).remove([prev.filePath]);
        }
        return ok;
      },
      deleteDocument: async (id: string) => {
        const prev = state.docs.find((x) => x.id === id);
        dispatch({ type: "deleteDoc", id });
        const ok = await run(
          "delete document",
          supabase.from("docs").delete().eq("id", id).select("id").single(),
        );
        if (ok) {
          if (prev?.filePath) {
            await supabase.storage.from("workspace-docs").remove([prev.filePath]);
          }
          if (prev) log(`deleted document “${prev.title}”`, prev.projectId || null);
        }
        return ok;
      },
      getDocumentUrl: async (filePath: string, downloadName?: string): Promise<string | null> => {
        const { data, error } = await supabase.storage
          .from("workspace-docs")
          .createSignedUrl(filePath, 3600, downloadName ? { download: downloadName } : undefined);
        if (error) {
          toast.error(`Couldn’t access file: ${error.message}`);
          return null;
        }
        return data.signedUrl;
      },
      createCalendarEvent: async (
        e: Omit<CalendarEvent, "id" | "createdAt" | "updatedAt">,
      ): Promise<CalendarEvent | null> => {
        const now = new Date().toISOString();
        const event: CalendarEvent = {
          ...e,
          id: uid("event"),
          createdBy: e.createdBy ?? (me || null),
          createdAt: now,
          updatedAt: now,
        };
        dispatch({ type: "addCalendarEvent", event });
        const ok = await run(
          "schedule meeting",
          supabase.from("calendar_events").insert({
            id: event.id,
            workspace_id: wsId,
            title: event.title,
            description: event.description,
            start_time: event.startTime,
            end_time: event.endTime,
            date: event.date,
            project_id: event.projectId,
            created_by: event.createdBy,
            attendee_ids: event.attendeeIds,
            location: event.location,
            meeting_url: event.meetingUrl,
          }),
        );
        if (ok) {
          log(`scheduled meeting “${event.title}”`, event.projectId);
          for (const attId of event.attendeeIds) {
            if (attId !== me) {
              void supabase.from("notifications").insert({
                id: uid("n"),
                workspace_id: wsId,
                recipient_id: attId,
                kind: "mention",
                text: `You were invited to meeting “${event.title}” on ${event.date}`,
                project_id: event.projectId,
              });
            }
          }
        }
        return ok ? event : null;
      },
      updateCalendarEvent: async (id: string, patch: Partial<CalendarEvent>) => {
        const enriched: Partial<CalendarEvent> = { ...patch, updatedAt: new Date().toISOString() };
        dispatch({ type: "updateCalendarEvent", id, patch: enriched });
        return run(
          "update calendar event",
          supabase
            .from("calendar_events")
            .update(calendarEventPatchToRow(enriched))
            .eq("id", id)
            .select("id")
            .single(),
        );
      },
      deleteCalendarEvent: async (id: string) => {
        const prev = state.events.find((x) => x.id === id);
        dispatch({ type: "deleteCalendarEvent", id });
        const ok = await run(
          "delete calendar event",
          supabase.from("calendar_events").delete().eq("id", id).select("id").single(),
        );
        if (ok && prev) log(`cancelled meeting “${prev.title}”`, prev.projectId);
        return ok;
      },
      addTestingIssue: async (
        input: Omit<TestingIssue, "id" | "createdAt" | "updatedAt" | "reporterId">,
      ): Promise<TestingIssue | null> => {
        const now = new Date().toISOString();
        const issue: TestingIssue = {
          ...input,
          id: uid("iss"),
          reporterId: me || null,
          createdAt: now,
          updatedAt: now,
        };
        dispatch({ type: "addTestingIssue", issue });
        const row = { id: issue.id, workspace_id: wsId, ...testingIssuePatchToRow(issue) };
        const ok = await run(
          "report issue",
          (supabase as any).from("testing_issues").insert(row).select("id").single(),
        );
        if (ok) {
          log(`reported issue ${issue.issueKey} “${issue.title}”`, issue.projectId);
          const hist: TestingIssueHistoryEntry = {
            id: uid("th"),
            issueId: issue.id,
            actorId: me || null,
            action: "created",
            fromValue: null,
            toValue: issue.status,
            reason: "",
            createdAt: now,
          };
          dispatch({ type: "addTestingHistory", entry: hist });
          void (supabase as any).from("testing_issue_history").insert({
            id: hist.id,
            workspace_id: wsId,
            issue_id: hist.issueId,
            actor_id: hist.actorId,
            action: hist.action,
            from_value: hist.fromValue,
            to_value: hist.toValue,
            reason: hist.reason,
          });
          if (issue.assigneeId && issue.assigneeId !== me) {
            void supabase.from("notifications").insert({
              id: uid("n"),
              workspace_id: wsId,
              recipient_id: issue.assigneeId,
              kind: "assigned",
              text: `You were assigned issue ${issue.issueKey}: “${issue.title}”`,
              project_id: issue.projectId,
            });
          }
        }
        return ok ? issue : null;
      },
      updateTestingIssue: async (
        id: string,
        patch: Partial<TestingIssue>,
        reason = "",
      ): Promise<boolean> => {
        const prev = state.testingIssues.find((x) => x.id === id);
        const now = new Date().toISOString();
        const enriched: Partial<TestingIssue> = { ...patch, updatedAt: now };
        dispatch({ type: "updateTestingIssue", id, patch: enriched });
        const ok = await run(
          "update issue",
          (supabase as any)
            .from("testing_issues")
            .update(testingIssuePatchToRow(enriched))
            .eq("id", id)
            .select("id")
            .single(),
        );
        if (ok && prev) {
          if (patch.status && patch.status !== prev.status) {
            log(`changed ${prev.issueKey} status to ${patch.status}`, prev.projectId);
            const hist: TestingIssueHistoryEntry = {
              id: uid("th"),
              issueId: id,
              actorId: me || null,
              action: "status_changed",
              fromValue: prev.status,
              toValue: patch.status,
              reason,
              createdAt: now,
            };
            dispatch({ type: "addTestingHistory", entry: hist });
            void (supabase as any).from("testing_issue_history").insert({
              id: hist.id,
              workspace_id: wsId,
              issue_id: hist.issueId,
              actor_id: hist.actorId,
              action: hist.action,
              from_value: hist.fromValue,
              to_value: hist.toValue,
              reason: hist.reason,
            });
          }
          if (patch.assigneeId !== undefined && patch.assigneeId !== prev.assigneeId) {
            const hist: TestingIssueHistoryEntry = {
              id: uid("th"),
              issueId: id,
              actorId: me || null,
              action: "assigned",
              fromValue: prev.assigneeId,
              toValue: patch.assigneeId ?? null,
              reason,
              createdAt: now,
            };
            dispatch({ type: "addTestingHistory", entry: hist });
            void (supabase as any).from("testing_issue_history").insert({
              id: hist.id,
              workspace_id: wsId,
              issue_id: hist.issueId,
              actor_id: hist.actorId,
              action: hist.action,
              from_value: hist.fromValue,
              to_value: hist.toValue,
              reason: hist.reason,
            });
            if (patch.assigneeId && patch.assigneeId !== me) {
              void supabase.from("notifications").insert({
                id: uid("n"),
                workspace_id: wsId,
                recipient_id: patch.assigneeId,
                kind: "assigned",
                text: `You were assigned issue ${prev.issueKey}: “${prev.title}”`,
                project_id: prev.projectId,
              });
            }
          }
        }
        return ok;
      },
      deleteTestingIssue: async (id: string): Promise<boolean> => {
        const prev = state.testingIssues.find((x) => x.id === id);
        dispatch({ type: "deleteTestingIssue", id });
        const ok = await run(
          "delete issue",
          (supabase as any).from("testing_issues").delete().eq("id", id).select("id").single(),
        );
        if (ok && prev) log(`deleted issue ${prev.issueKey} “${prev.title}”`, prev.projectId);
        return ok;
      },
      addTestingComment: async (
        issueId: string,
        body: string,
        mentions: string[] = [],
      ): Promise<TestingIssueComment | null> => {
        const now = new Date().toISOString();
        const comment: TestingIssueComment = {
          id: uid("tc"),
          issueId,
          authorId: me || null,
          body,
          mentions,
          createdAt: now,
        };
        dispatch({ type: "addTestingComment", comment });
        const ok = await run(
          "post comment",
          (supabase as any)
            .from("testing_issue_comments")
            .insert({
              id: comment.id,
              workspace_id: wsId,
              issue_id: comment.issueId,
              author_id: comment.authorId,
              body: comment.body,
              mentions: comment.mentions,
            })
            .select("id")
            .single(),
        );
        if (ok) {
          const iss = state.testingIssues.find((i) => i.id === issueId);
          for (const mId of mentions) {
            if (mId && mId !== me) {
              void supabase.from("notifications").insert({
                id: uid("n"),
                workspace_id: wsId,
                recipient_id: mId,
                kind: "mention",
                text: `Mentioned you on ${iss?.issueKey ?? "an issue"}: “${body.slice(0, 60)}”`,
                project_id: iss?.projectId ?? null,
              });
            }
          }
        }
        return ok ? comment : null;
      },
      saveTestingGithubConnection: async (conn: TestingGitHubConnection): Promise<boolean> => {
        dispatch({ type: "upsertTestingGithubConnection", conn });
        return run(
          "save GitHub connection",
          (supabase as any)
            .from("testing_github_connections")
            .upsert({
              project_id: conn.projectId,
              workspace_id: wsId,
              repo_owner: conn.repoOwner,
              repo_name: conn.repoName,
              sync_mode: conn.syncMode,
              auto_create_github_issues: conn.autoCreateGithubIssues,
              auto_sync_comments: conn.autoSyncComments,
              status_label_map: conn.statusLabelMap,
              connected: conn.connected,
              last_synced_at: conn.lastSyncedAt,
              last_error: conn.lastError,
              updated_at: new Date().toISOString(),
            })
            .select("project_id")
            .single(),
        );
      },
    };
  }, [
    dispatch,
    refresh,
    state.tasks,
    state.docs,
    state.events,
    state.testingIssues,
    state.meId,
    state.userId,
    state.workspaceId,
    state.quota,
    state.projects.length,
    state.crmCompanies,
    state.crmContacts,
    state.crmDeals,
    state.crmActivities,
  ]);
}
