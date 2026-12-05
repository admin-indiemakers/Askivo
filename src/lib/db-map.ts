// Converts between database rows (snake_case) and the app's workspace types.
import type { Database } from "@/integrations/supabase/types";
import type {
  Activity,
  CalendarEvent,
  CrmActivity,
  CrmActivityType,
  CrmCompany,
  CrmCompanyStatus,
  CrmContact,
  CrmContactStatus,
  CrmDeal,
  CrmDealKind,
  CrmDealStage,
  Doc,
  DocType,
  Member,
  Milestone,
  Note,
  NoteColor,
  Notification,
  OnboardingChecklistItem,
  Priority,
  Project,
  Subtask,
  Comment,
  Task,
  TestingAttachment,
  TestingGitHubConnection,
  TestingIssue,
  TestingIssueComment,
  TestingIssueHistoryEntry,
  TestingIssuePriority,
  TestingIssueSeverity,
  TestingIssueStatus,
} from "./types";

type Tables = Database["public"]["Tables"];
export type Role = Database["public"]["Enums"]["app_role"];

export const toMember = (
  r: Tables["members"]["Row"],
): Member & { userId: string | null; email: string | null } => ({
  id: r.id,
  name: r.name,
  role: r.role,
  initials: r.initials,
  color: r.color,
  availability: r.availability as Member["availability"],
  userId: r.user_id,
  email: r.email,
});

export const toProject = (r: Tables["projects"]["Row"]): Project => {
  const [baseColor, iconFromColor] = (r.color || "primary").split("|");
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    ownerId: r.owner_id ?? "",
    memberIds: r.member_ids,
    status: r.status as Project["status"],
    priority: r.priority as Project["priority"],
    startDate: r.start_date,
    deadline: r.deadline,
    color: baseColor || "primary",
    milestones: (r.milestones as unknown as Milestone[]) ?? [],
    icon: iconFromColor || undefined,
  };
};

export const toTask = (r: Tables["tasks"]["Row"]): Task => ({
  id: r.id,
  title: r.title,
  description: r.description,
  projectId: r.project_id,
  assigneeId: r.assignee_id,
  reporterId: r.reporter_id ?? "",
  status: r.status as Task["status"],
  priority: r.priority as Task["priority"],
  startDate: r.start_date,
  dueDate: r.due_date,
  labels: r.labels,
  subtasks: (r.subtasks as unknown as Subtask[]) ?? [],
  dependsOn: r.depends_on,
  docIds: r.doc_ids ?? [],
  comments: (r.comments as unknown as Comment[]) ?? [],
  createdAt: r.created_at,
});

export const toActivity = (r: Tables["activity"]["Row"]): Activity => ({
  id: r.id,
  actorId: r.actor_id,
  text: r.text,
  projectId: r.project_id ?? undefined,
  createdAt: r.created_at,
});

export const toNotification = (r: Tables["notifications"]["Row"]): Notification => ({
  id: r.id,
  kind: r.kind as Notification["kind"],
  text: r.text,
  createdAt: r.created_at,
  read: r.read,
  projectId: r.project_id ?? undefined,
});

export const toDoc = (r: Tables["docs"]["Row"]): Doc => ({
  id: r.id,
  title: r.title,
  projectId: r.project_id ?? "",
  updatedAt: r.updated_at,
  authorId: r.author_id ?? "",
  description: r.description ?? "",
  content: r.content ?? "",
  docType: r.doc_type === "file" || r.file_path ? ("file" as DocType) : ("doc" as DocType),
  category: r.category ?? "General",
  fileName: r.file_name ?? null,
  filePath: r.file_path ?? null,
  mimeType: r.mime_type ?? null,
  fileSize: r.file_size ?? null,
  createdAt: r.created_at ?? r.updated_at,
});

export function docPatchToRow(p: Partial<Doc>): Tables["docs"]["Update"] {
  const o: Tables["docs"]["Update"] = {};
  if (p.title !== undefined) o.title = p.title;
  if (p.projectId !== undefined) o.project_id = p.projectId || null;
  if (p.description !== undefined) o.description = p.description;
  if (p.content !== undefined) o.content = p.content;
  if (p.docType !== undefined) o.doc_type = p.docType;
  if (p.category !== undefined) o.category = p.category;
  if (p.fileName !== undefined) o.file_name = p.fileName;
  if (p.filePath !== undefined) o.file_path = p.filePath;
  if (p.mimeType !== undefined) o.mime_type = p.mimeType;
  if (p.fileSize !== undefined) o.file_size = p.fileSize;
  if (p.updatedAt !== undefined) o.updated_at = p.updatedAt;
  return o;
}

export function taskPatchToRow(p: Partial<Task>): Tables["tasks"]["Update"] {
  const o: Tables["tasks"]["Update"] = {};
  if (p.title !== undefined) o.title = p.title;
  if (p.description !== undefined) o.description = p.description;
  if (p.projectId !== undefined) o.project_id = p.projectId;
  if (p.assigneeId !== undefined) o.assignee_id = p.assigneeId;
  if (p.status !== undefined) o.status = p.status;
  if (p.priority !== undefined) o.priority = p.priority;
  if (p.startDate !== undefined) o.start_date = p.startDate;
  if (p.dueDate !== undefined) o.due_date = p.dueDate;
  if (p.labels !== undefined) o.labels = p.labels;
  if (p.subtasks !== undefined) o.subtasks = p.subtasks as never;
  if (p.dependsOn !== undefined) o.depends_on = p.dependsOn;
  if (p.docIds !== undefined) o.doc_ids = p.docIds;
  if (p.comments !== undefined) o.comments = p.comments as never;
  return o;
}

export const taskToRow = (t: Task): Tables["tasks"]["Insert"] => ({
  id: t.id,
  title: t.title,
  project_id: t.projectId,
  reporter_id: t.reporterId || null,
  ...taskPatchToRow(t),
});

export function projectPatchToRow(p: Partial<Project>): Tables["projects"]["Update"] {
  const o: Tables["projects"]["Update"] = {};
  if (p.name !== undefined) o.name = p.name;
  if (p.description !== undefined) o.description = p.description;
  if (p.ownerId !== undefined) o.owner_id = p.ownerId || null;
  if (p.memberIds !== undefined) o.member_ids = p.memberIds;
  if (p.status !== undefined) o.status = p.status;
  if (p.priority !== undefined) o.priority = p.priority;
  if (p.startDate !== undefined) o.start_date = p.startDate;
  if (p.deadline !== undefined) o.deadline = p.deadline;
  if (p.color !== undefined || p.icon !== undefined) {
    const baseColor = p.color ? (p.color.split("|")[0] || "primary") : "primary";
    const resolvedColor = p.icon !== undefined ? (p.icon ? `${baseColor}|${p.icon}` : baseColor) : (p.color ?? baseColor);
    o.color = resolvedColor;
  }
  if (p.milestones !== undefined) o.milestones = p.milestones as never;
  return o;
}

export const toCrmCompany = (r: Tables["crm_companies"]["Row"]): CrmCompany => ({
  id: r.id,
  name: r.name,
  industry: r.industry,
  companySize: r.company_size,
  website: r.website,
  projectId: r.project_id,
  ownerId: r.owner_id,
  primaryContactId: r.primary_contact_id,
  onboardingStatus: r.onboarding_status as CrmCompanyStatus,
  onboardingProgress: r.onboarding_progress,
  onboardingChecklist: (r.onboarding_checklist as unknown as OnboardingChecklistItem[]) ?? [],
  notes: r.notes,
  lastActivityAt: r.last_activity_at,
  createdBy: r.created_by,
  createdAt: r.created_at,
});

export function crmCompanyPatchToRow(p: Partial<CrmCompany>): Tables["crm_companies"]["Update"] {
  const o: Tables["crm_companies"]["Update"] = {};
  if (p.name !== undefined) o.name = p.name;
  if (p.industry !== undefined) o.industry = p.industry;
  if (p.companySize !== undefined) o.company_size = p.companySize;
  if (p.website !== undefined) o.website = p.website;
  if (p.projectId !== undefined) o.project_id = p.projectId || null;
  if (p.ownerId !== undefined) o.owner_id = p.ownerId || null;
  if (p.primaryContactId !== undefined) o.primary_contact_id = p.primaryContactId || null;
  if (p.onboardingStatus !== undefined) o.onboarding_status = p.onboardingStatus;
  if (p.onboardingProgress !== undefined) o.onboarding_progress = p.onboardingProgress;
  if (p.onboardingChecklist !== undefined) o.onboarding_checklist = p.onboardingChecklist as never;
  if (p.notes !== undefined) o.notes = p.notes;
  if (p.lastActivityAt !== undefined) o.last_activity_at = p.lastActivityAt;
  return o;
}

export const toCrmContact = (r: Tables["crm_contacts"]["Row"]): CrmContact => ({
  id: r.id,
  name: r.name,
  companyId: r.company_id,
  projectId: r.project_id,
  designation: r.designation,
  email: r.email,
  phone: r.phone,
  status: r.status as CrmContactStatus,
  ownerId: r.owner_id,
  lastContactedAt: r.last_contacted_at,
  notes: r.notes,
  createdBy: r.created_by,
  createdAt: r.created_at,
});

export function crmContactPatchToRow(p: Partial<CrmContact>): Tables["crm_contacts"]["Update"] {
  const o: Tables["crm_contacts"]["Update"] = {};
  if (p.name !== undefined) o.name = p.name;
  if (p.companyId !== undefined) o.company_id = p.companyId || null;
  if (p.projectId !== undefined) o.project_id = p.projectId || null;
  if (p.designation !== undefined) o.designation = p.designation;
  if (p.email !== undefined) o.email = p.email;
  if (p.phone !== undefined) o.phone = p.phone;
  if (p.status !== undefined) o.status = p.status;
  if (p.ownerId !== undefined) o.owner_id = p.ownerId || null;
  if (p.lastContactedAt !== undefined) o.last_contacted_at = p.lastContactedAt;
  if (p.notes !== undefined) o.notes = p.notes;
  return o;
}

export const toCrmDeal = (r: Tables["crm_deals"]["Row"]): CrmDeal => ({
  id: r.id,
  title: r.title,
  kind: r.kind as CrmDealKind,
  stage: r.stage as CrmDealStage,
  value: Number(r.value) || 0,
  currency: r.currency || "INR",
  companyId: r.company_id,
  contactId: r.contact_id,
  projectId: r.project_id,
  assigneeId: r.assignee_id,
  reporterId: r.reporter_id,
  followUpDate: r.follow_up_date,
  priority: r.priority as Priority,
  source: r.source,
  notes: r.notes,
  closedAt: r.closed_at,
  createdAt: r.created_at,
});

export function crmDealPatchToRow(p: Partial<CrmDeal>): Tables["crm_deals"]["Update"] {
  const o: Tables["crm_deals"]["Update"] = {};
  if (p.title !== undefined) o.title = p.title;
  if (p.kind !== undefined) o.kind = p.kind;
  if (p.stage !== undefined) o.stage = p.stage;
  if (p.value !== undefined) o.value = p.value;
  if (p.currency !== undefined) o.currency = p.currency;
  if (p.companyId !== undefined) o.company_id = p.companyId || null;
  if (p.contactId !== undefined) o.contact_id = p.contactId || null;
  if (p.projectId !== undefined) o.project_id = p.projectId || null;
  if (p.assigneeId !== undefined) o.assignee_id = p.assigneeId || null;
  if (p.followUpDate !== undefined) o.follow_up_date = p.followUpDate;
  if (p.priority !== undefined) o.priority = p.priority;
  if (p.source !== undefined) o.source = p.source;
  if (p.notes !== undefined) o.notes = p.notes;
  if (p.closedAt !== undefined) o.closed_at = p.closedAt;
  return o;
}

export const toCrmActivity = (r: Tables["crm_activities"]["Row"]): CrmActivity => ({
  id: r.id,
  type: r.type as CrmActivityType,
  title: r.title,
  description: r.description,
  projectId: r.project_id,
  companyId: r.company_id,
  contactId: r.contact_id,
  dealId: r.deal_id,
  ownerId: r.owner_id,
  activityAt: r.activity_at,
  dueDate: r.due_date,
  reminderAt: r.reminder_at,
  isReminder: r.is_reminder,
  completed: r.completed,
  completedAt: r.completed_at,
  outcome: r.outcome,
  createdAt: r.created_at,
});

export function crmActivityPatchToRow(p: Partial<CrmActivity>): Tables["crm_activities"]["Update"] {
  const o: Tables["crm_activities"]["Update"] = {};
  if (p.type !== undefined) o.type = p.type;
  if (p.title !== undefined) o.title = p.title;
  if (p.description !== undefined) o.description = p.description;
  if (p.projectId !== undefined) o.project_id = p.projectId || null;
  if (p.companyId !== undefined) o.company_id = p.companyId || null;
  if (p.contactId !== undefined) o.contact_id = p.contactId || null;
  if (p.dealId !== undefined) o.deal_id = p.dealId || null;
  if (p.ownerId !== undefined) o.owner_id = p.ownerId || null;
  if (p.activityAt !== undefined) o.activity_at = p.activityAt;
  if (p.dueDate !== undefined) o.due_date = p.dueDate;
  if (p.reminderAt !== undefined) o.reminder_at = p.reminderAt;
  if (p.isReminder !== undefined) o.is_reminder = p.isReminder;
  if (p.completed !== undefined) o.completed = p.completed;
  if (p.completedAt !== undefined) o.completed_at = p.completedAt;
  if (p.outcome !== undefined) o.outcome = p.outcome;
  return o;
}

const VALID_NOTE_COLORS = new Set<NoteColor>(["slate", "green", "amber", "blue", "rose", "violet"]);

export const toNote = (r: Tables["notes"]["Row"]): Note => ({
  id: r.id,
  userId: r.user_id,
  title: r.title,
  content: r.content,
  folder: r.folder || "Personal",
  tags: r.tags ?? [],
  color: VALID_NOTE_COLORS.has(r.color as NoteColor) ? (r.color as NoteColor) : "slate",
  pinned: r.pinned,
  archived: r.archived,
  projectId: r.project_id,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export function notePatchToRow(p: Partial<Note>): Tables["notes"]["Update"] {
  const o: Tables["notes"]["Update"] = {};
  if (p.title !== undefined) o.title = p.title;
  if (p.content !== undefined) o.content = p.content;
  if (p.folder !== undefined) o.folder = p.folder;
  if (p.tags !== undefined) o.tags = p.tags;
  if (p.color !== undefined) o.color = p.color;
  if (p.pinned !== undefined) o.pinned = p.pinned;
  if (p.archived !== undefined) o.archived = p.archived;
  if (p.projectId !== undefined) o.project_id = p.projectId || null;
  if (p.updatedAt !== undefined) o.updated_at = p.updatedAt;
  return o;
}

export const toCalendarEvent = (r: Tables["calendar_events"]["Row"]): CalendarEvent => ({
  id: r.id,
  title: r.title,
  description: r.description ?? "",
  startTime: r.start_time,
  endTime: r.end_time,
  date: r.date,
  projectId: r.project_id ?? null,
  createdBy: r.created_by ?? null,
  attendeeIds: r.attendee_ids ?? [],
  location: r.location ?? "",
  meetingUrl: r.meeting_url ?? "",
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export function calendarEventPatchToRow(
  p: Partial<CalendarEvent>,
): Tables["calendar_events"]["Update"] {
  const o: Tables["calendar_events"]["Update"] = {};
  if (p.title !== undefined) o.title = p.title;
  if (p.description !== undefined) o.description = p.description;
  if (p.startTime !== undefined) o.start_time = p.startTime;
  if (p.endTime !== undefined) o.end_time = p.endTime;
  if (p.date !== undefined) o.date = p.date;
  if (p.projectId !== undefined) o.project_id = p.projectId || null;
  if (p.createdBy !== undefined) o.created_by = p.createdBy || null;
  if (p.attendeeIds !== undefined) o.attendee_ids = p.attendeeIds;
  if (p.location !== undefined) o.location = p.location;
  if (p.meetingUrl !== undefined) o.meeting_url = p.meetingUrl;
  if (p.updatedAt !== undefined) o.updated_at = p.updatedAt;
  return o;
}

export const toTestingIssue = (r: Record<string, any>): TestingIssue => ({
  id: String(r.id),
  issueKey: String(r.issue_key ?? ""),
  projectId: String(r.project_id ?? ""),
  title: String(r.title ?? ""),
  description: String(r.description ?? ""),
  category: String(r.category ?? "UI/UX"),
  priority: (r.priority as TestingIssuePriority) || "P2",
  severity: (r.severity as TestingIssueSeverity) || "Major",
  status: (r.status as TestingIssueStatus) || "open",
  assigneeId: r.assignee_id ?? null,
  reporterId: r.reporter_id ?? null,
  dueDate: r.due_date ?? null,
  stepsToReproduce: String(r.steps_to_reproduce ?? ""),
  expectedResult: String(r.expected_result ?? ""),
  actualResult: String(r.actual_result ?? ""),
  reproducibility: String(r.reproducibility ?? "Always"),
  environment: String(r.environment ?? ""),
  browser: String(r.browser ?? ""),
  device: String(r.device ?? ""),
  os: String(r.os ?? ""),
  appVersion: String(r.app_version ?? ""),
  affectedModule: String(r.affected_module ?? ""),
  url: String(r.url ?? ""),
  labels: Array.isArray(r.labels) ? r.labels : [],
  attachments: Array.isArray(r.attachments) ? (r.attachments as TestingAttachment[]) : [],
  relatedTaskIds: Array.isArray(r.related_task_ids) ? r.related_task_ids : [],
  relatedIssueIds: Array.isArray(r.related_issue_ids) ? r.related_issue_ids : [],
  duplicateOfId: r.duplicate_of_id ?? null,
  githubIssueNumber: typeof r.github_issue_number === "number" ? r.github_issue_number : null,
  githubIssueUrl: r.github_issue_url ?? null,
  githubSyncStatus: (r.github_sync_status as TestingIssue["githubSyncStatus"]) || "not_linked",
  githubPrUrl: r.github_pr_url ?? null,
  githubBranch: r.github_branch ?? null,
  statusReason: String(r.status_reason ?? ""),
  archived: Boolean(r.archived),
  createdAt: String(r.created_at ?? new Date().toISOString()),
  updatedAt: String(r.updated_at ?? new Date().toISOString()),
});

export function testingIssuePatchToRow(p: Partial<TestingIssue>): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  if (p.issueKey !== undefined) o.issue_key = p.issueKey;
  if (p.projectId !== undefined) o.project_id = p.projectId;
  if (p.title !== undefined) o.title = p.title;
  if (p.description !== undefined) o.description = p.description;
  if (p.category !== undefined) o.category = p.category;
  if (p.priority !== undefined) o.priority = p.priority;
  if (p.severity !== undefined) o.severity = p.severity;
  if (p.status !== undefined) o.status = p.status;
  if (p.assigneeId !== undefined) o.assignee_id = p.assigneeId || null;
  if (p.reporterId !== undefined) o.reporter_id = p.reporterId || null;
  if (p.dueDate !== undefined) o.due_date = p.dueDate || null;
  if (p.stepsToReproduce !== undefined) o.steps_to_reproduce = p.stepsToReproduce;
  if (p.expectedResult !== undefined) o.expected_result = p.expectedResult;
  if (p.actualResult !== undefined) o.actual_result = p.actualResult;
  if (p.reproducibility !== undefined) o.reproducibility = p.reproducibility;
  if (p.environment !== undefined) o.environment = p.environment;
  if (p.browser !== undefined) o.browser = p.browser;
  if (p.device !== undefined) o.device = p.device;
  if (p.os !== undefined) o.os = p.os;
  if (p.appVersion !== undefined) o.app_version = p.appVersion;
  if (p.affectedModule !== undefined) o.affected_module = p.affectedModule;
  if (p.url !== undefined) o.url = p.url;
  if (p.labels !== undefined) o.labels = p.labels;
  if (p.attachments !== undefined) o.attachments = p.attachments;
  if (p.relatedTaskIds !== undefined) o.related_task_ids = p.relatedTaskIds;
  if (p.relatedIssueIds !== undefined) o.related_issue_ids = p.relatedIssueIds;
  if (p.duplicateOfId !== undefined) o.duplicate_of_id = p.duplicateOfId || null;
  if (p.githubIssueNumber !== undefined) o.github_issue_number = p.githubIssueNumber;
  if (p.githubIssueUrl !== undefined) o.github_issue_url = p.githubIssueUrl || null;
  if (p.githubSyncStatus !== undefined) o.github_sync_status = p.githubSyncStatus;
  if (p.githubPrUrl !== undefined) o.github_pr_url = p.githubPrUrl || null;
  if (p.githubBranch !== undefined) o.github_branch = p.githubBranch || null;
  if (p.statusReason !== undefined) o.status_reason = p.statusReason;
  if (p.archived !== undefined) o.archived = p.archived;
  return o;
}

export const toTestingComment = (r: Record<string, any>): TestingIssueComment => ({
  id: String(r.id),
  issueId: String(r.issue_id),
  authorId: r.author_id ?? null,
  body: String(r.body ?? ""),
  mentions: Array.isArray(r.mentions) ? r.mentions : [],
  createdAt: String(r.created_at ?? new Date().toISOString()),
});

export const toTestingHistory = (r: Record<string, any>): TestingIssueHistoryEntry => ({
  id: String(r.id),
  issueId: String(r.issue_id),
  actorId: r.actor_id ?? null,
  action: String(r.action ?? ""),
  fromValue: r.from_value ?? null,
  toValue: r.to_value ?? null,
  reason: String(r.reason ?? ""),
  createdAt: String(r.created_at ?? new Date().toISOString()),
});

export const toTestingGithubConnection = (r: Record<string, any>): TestingGitHubConnection => ({
  projectId: String(r.project_id),
  repoOwner: String(r.repo_owner ?? ""),
  repoName: String(r.repo_name ?? ""),
  syncMode: (r.sync_mode as TestingGitHubConnection["syncMode"]) || "manual",
  autoCreateGithubIssues: Boolean(r.auto_create_github_issues),
  autoSyncComments: r.auto_sync_comments !== false,
  statusLabelMap: (r.status_label_map && typeof r.status_label_map === "object" ? r.status_label_map : {}) as Record<string, string>,
  connected: Boolean(r.connected),
  githubUsername: r.github_username ?? null,
  hasOAuthToken: Boolean(r.access_token_enc),
  lastSyncedAt: r.last_synced_at ?? null,
  lastError: r.last_error ?? null,
  updatedAt: String(r.updated_at ?? new Date().toISOString()),
});
