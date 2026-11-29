import { differenceInCalendarDays, parseISO, subDays } from "date-fns";
import type { State } from "./store";
import type {
  CrmActivity,
  CrmCompany,
  CrmContact,
  CrmDateRange,
  CrmDeal,
  Health,
  Project,
  Task,
  TestingIssue,
  TestingIssuePhase,
  TestingIssueStatus,
} from "./types";
import { TESTING_STATUSES } from "./types";

export const daysUntil = (iso: string) => differenceInCalendarDays(parseISO(iso), new Date());
export const isOverdue = (t: Task) => t.status !== "done" && daysUntil(t.dueDate) < 0;

export function projectStats(p: Project, tasks: Task[]) {
  const pt = tasks.filter((t) => t.projectId === p.id);
  const done = pt.filter((t) => t.status === "done").length;
  const overdue = pt.filter(isOverdue).length;
  const progress = pt.length ? Math.round((done / pt.length) * 100) : 0;
  let health: Health = "on_track";
  if (p.status === "at_risk" || overdue >= 2) health = "at_risk";
  if (overdue >= 4 || (daysUntil(p.deadline) < 0 && progress < 100)) health = "off_track";
  return { total: pt.length, done, overdue, progress, health, tasks: pt };
}

export function workspaceKpis(s: State) {
  const active = s.projects.filter((p) => p.status !== "completed");
  const nearing = active.filter((p) => projectStats(p, s.tasks).progress >= 70).length;
  const mine = s.tasks.filter((t) => t.assigneeId === s.meId && t.status !== "done");
  const dueWeek = mine.filter((t) => {
    const n = daysUntil(t.dueDate);
    return n >= 0 && n <= 7;
  }).length;
  const done = s.tasks.filter((t) => t.status === "done").length;
  const completion = s.tasks.length ? Math.round((done / s.tasks.length) * 100) : 0;
  const overdue = s.tasks.filter(isOverdue);
  const overdueProjects = new Set(overdue.map((t) => t.projectId)).size;
  return {
    activeProjects: active.length,
    nearing,
    myTasks: mine.length,
    dueWeek,
    completion,
    overdue: overdue.length,
    overdueProjects,
  };
}

export const memberById = (s: State, id: string | null | undefined) =>
  s.members.find((m) => m.id === id);
export const projectById = (s: State, id: string | null | undefined) =>
  s.projects.find((p) => p.id === id);
export const crmCompanyById = (s: State, id: string | null | undefined) =>
  s.crmCompanies.find((c) => c.id === id);
export const crmContactById = (s: State, id: string | null | undefined) =>
  s.crmContacts.find((c) => c.id === id);
export const crmDealById = (s: State, id: string | null | undefined) =>
  s.crmDeals.find((d) => d.id === id);

export function formatCrmCurrency(value: number, currency = "INR") {
  const locale = currency === "INR" ? "en-IN" : "en-US";
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(Number.isFinite(value) ? value : 0);
  } catch {
    return `₹${Math.round(value || 0).toLocaleString("en-IN")}`;
  }
}

export function crmDateCutoff(range: CrmDateRange, now = new Date()): Date | null {
  if (range === "all") return null;
  const days = range === "7d" ? 7 : range === "30d" ? 30 : 90;
  return subDays(now, days);
}

export function isWithinCrmRange(
  iso: string | null | undefined,
  range: CrmDateRange,
  now = new Date(),
) {
  if (range === "all") return true;
  if (!iso) return false;
  const cutoff = crmDateCutoff(range, now);
  if (!cutoff) return true;
  const parsed = new Date(iso);
  return !Number.isNaN(parsed.getTime()) && parsed >= cutoff;
}

export function filterCrmByProjectAndRange<
  T extends { projectId: string | null; createdAt: string },
>(
  items: T[],
  projectId: string,
  range: CrmDateRange,
  dateOf: (item: T) => string | null | undefined = (item) => item.createdAt,
) {
  return items.filter(
    (item) =>
      (projectId === "all" || item.projectId === projectId) &&
      isWithinCrmRange(dateOf(item), range),
  );
}

export function crmPipelineStats(deals: CrmDeal[]) {
  const totalDeals = deals.length;
  const wonDeals = deals.filter((d) => d.stage === "closed_won");
  const lostDeals = deals.filter((d) => d.stage === "closed_lost");
  const openDeals = deals.filter((d) => d.stage !== "closed_won" && d.stage !== "closed_lost");
  const pipelineValue = openDeals.reduce((sum, d) => sum + d.value, 0);
  const totalValue = deals.reduce((sum, d) => sum + d.value, 0);
  const wonValue = wonDeals.reduce((sum, d) => sum + d.value, 0);
  const closedCount = wonDeals.length + lostDeals.length;
  const winRate = totalDeals
    ? Math.round((wonDeals.length / (closedCount > 0 ? closedCount : totalDeals)) * 100)
    : 0;
  return {
    totalDeals,
    openDeals: openDeals.length,
    wonDeals: wonDeals.length,
    lostDeals: lostDeals.length,
    pipelineValue,
    totalValue,
    wonValue,
    winRate,
  };
}

export function companyDealValue(companyId: string, deals: CrmDeal[], projectId = "all") {
  return deals
    .filter((d) => d.companyId === companyId && (projectId === "all" || d.projectId === projectId))
    .reduce((sum, d) => sum + d.value, 0);
}

export function crmCompanyStats(companies: CrmCompany[]) {
  const totalCompanies = companies.length;
  const onboarded = companies.filter(
    (c) => c.onboardingStatus === "onboarded" || c.onboardingStatus === "closed_won",
  ).length;
  const inPipeline = companies.filter(
    (c) =>
      c.onboardingStatus === "new_lead" ||
      c.onboardingStatus === "in_progress" ||
      c.onboardingStatus === "proposal" ||
      c.onboardingStatus === "onboarding",
  ).length;
  const conversion = totalCompanies ? Math.round((onboarded / totalCompanies) * 100) : 0;
  return { totalCompanies, onboarded, inPipeline, conversion };
}

export function crmContactStats(contacts: CrmContact[], now = new Date()) {
  const totalContacts = contacts.length;
  const activeContacts = contacts.filter(
    (c) => c.status === "active" || c.status === "customer",
  ).length;
  const cutoff30 = subDays(now, 30);
  const contacted30d = contacts.filter(
    (c) => c.lastContactedAt && new Date(c.lastContactedAt) >= cutoff30,
  ).length;
  const engaged = contacts.filter(
    (c) => c.lastContactedAt != null || c.status === "customer" || c.status === "active",
  ).length;
  const responseRate = totalContacts ? Math.round((engaged / totalContacts) * 100) : 0;
  return { totalContacts, activeContacts, contacted30d, responseRate };
}

export function crmActivityStats(activities: CrmActivity[]) {
  const total = activities.length;
  const calls = activities.filter((a) => a.type === "call").length;
  const meetings = activities.filter((a) => a.type === "meeting").length;
  const emails = activities.filter((a) => a.type === "email").length;
  const followUps = activities.filter((a) => a.type === "follow_up").length;
  const completed = activities.filter((a) => a.completed).length;
  const openReminders = activities.filter(
    (a) => (a.isReminder || a.type === "follow_up") && !a.completed,
  );
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);
  return {
    total,
    calls,
    meetings,
    emails,
    followUps,
    completed,
    openReminders: openReminders.length,
    breakdown: [
      { type: "call" as const, label: "Calls", count: calls, pct: pct(calls) },
      { type: "email" as const, label: "Emails", count: emails, pct: pct(emails) },
      { type: "meeting" as const, label: "Meetings", count: meetings, pct: pct(meetings) },
      { type: "follow_up" as const, label: "Follow-ups", count: followUps, pct: pct(followUps) },
    ],
  };
}

export function testingIssuePhase(status: TestingIssueStatus): TestingIssuePhase {
  return TESTING_STATUSES.find((s) => s.id === status)?.phase ?? "open";
}

export function isTestingIssueOpen(issue: TestingIssue): boolean {
  const phase = testingIssuePhase(issue.status);
  return phase === "open" || phase === "dev" || phase === "qa";
}

export function isTestingIssueCritical(issue: TestingIssue): boolean {
  return (
    issue.priority === "P0" ||
    issue.severity === "Blocker" ||
    issue.severity === "Critical"
  );
}

export function isTestingIssueOverdue(issue: TestingIssue): boolean {
  return Boolean(issue.dueDate && isTestingIssueOpen(issue) && daysUntil(issue.dueDate) < 0);
}

export function projectTestingStats(projectId: string, issues: TestingIssue[]) {
  const list = issues.filter((i) => i.projectId === projectId && !i.archived);
  const open = list.filter((i) => testingIssuePhase(i.status) === "open").length;
  const inProgress = list.filter((i) => {
    const ph = testingIssuePhase(i.status);
    return ph === "dev" || ph === "qa";
  }).length;
  const activeOpen = open + inProgress;
  const critical = list.filter((i) => isTestingIssueOpen(i) && isTestingIssueCritical(i)).length;
  const devCompleted = list.filter(
    (i) => i.status === "dev_completed" || i.status === "dev_deployed",
  ).length;
  const qaVerified = list.filter(
    (i) =>
      i.status === "qa_passed" ||
      i.status === "ready_for_release" ||
      i.status === "prod_deployed" ||
      i.status === "closed",
  ).length;
  const rejected = list.filter((i) => testingIssuePhase(i.status) === "rejected").length;
  const reopened = list.filter((i) => i.status === "reopened").length;
  const resolutionRate = list.length ? Math.round((qaVerified / list.length) * 100) : 0;

  return {
    total: list.length,
    open,
    activeOpen,
    inProgress,
    critical,
    devCompleted,
    qaVerified,
    resolved: qaVerified,
    rejected,
    reopened,
    resolutionRate,
  };
}

export function workspaceTestingStats(issues: TestingIssue[]) {
  const active = issues.filter((i) => !i.archived);
  const open = active.filter((i) => isTestingIssueOpen(i)).length;
  const inProgress = active.filter((i) => {
    const ph = testingIssuePhase(i.status);
    return ph === "dev" || ph === "qa";
  }).length;
  const critical = active.filter((i) => isTestingIssueOpen(i) && isTestingIssueCritical(i)).length;
  const resolved = active.filter((i) => testingIssuePhase(i.status) === "resolved").length;
  const rejected = active.filter((i) => testingIssuePhase(i.status) === "rejected").length;
  const reopened = active.filter((i) => i.status === "reopened").length;
  return {
    total: active.length,
    open,
    inProgress,
    critical,
    resolved,
    rejected,
    reopened,
    resolutionRate: active.length ? Math.round((resolved / active.length) * 100) : 0,
  };
}

export function needsAttentionIssues(issues: TestingIssue[]): TestingIssue[] {
  const now = Date.now();
  return issues
    .filter((i) => {
      if (i.archived || !isTestingIssueOpen(i)) return false;
      if (isTestingIssueCritical(i)) return true;
      if (i.priority === "P1") return true;
      if (i.status === "reopened") return true;
      if (isTestingIssueOverdue(i)) return true;
      if (!i.assigneeId && (i.priority === "P0" || i.priority === "P1")) return true;
      if (i.status === "dev_review" || i.status === "dev_deployed" || i.status === "qa_in_progress") return true;
      const ageDays = (now - new Date(i.updatedAt).getTime()) / (1000 * 60 * 60 * 24);
      return ageDays > 5;
    })
    .sort((a, b) => {
      const pWeight: Record<string, number> = { P0: 0, P1: 1, P2: 2, P3: 3 };
      const pa = pWeight[a.priority] ?? 9;
      const pb = pWeight[b.priority] ?? 9;
      if (pa !== pb) return pa - pb;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
}

export function nextTestingIssueKey(project: Project | undefined, issues: TestingIssue[]): string {
  const raw = (project?.name ?? "ISS").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const prefix = (raw.slice(0, 3) || "ISS").padEnd(3, "X");
  let maxNum = 0;
  for (const i of issues) {
    if (i.projectId !== project?.id) continue;
    const match = /-(\d+)$/.exec(i.issueKey);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `${prefix}-${maxNum + 1}`;
}
