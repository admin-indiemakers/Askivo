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
} from "./types";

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
