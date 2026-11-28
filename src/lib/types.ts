export type Status = "backlog" | "todo" | "in_progress" | "in_review" | "done";
export type Priority = "low" | "medium" | "high" | "urgent";
export type ProjectStatus = "planning" | "in_progress" | "completed" | "at_risk";
export type Health = "on_track" | "at_risk" | "off_track";

export interface Member {
  id: string;
  name: string;
  email?: string | null;
  role: string;
  initials: string;
  color: string; // token name: chart-1..5 / primary
  availability: "available" | "busy" | "away";
}

export interface Comment {
  id: string;
  authorId: string;
  body: string;
  createdAt: string;
}

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  projectId: string;
  assigneeId: string | null;
  reporterId: string;
  status: Status;
  priority: Priority;
  startDate: string;
  dueDate: string;
  labels: string[];
  subtasks: Subtask[];
  dependsOn: string[];
  comments: Comment[];
  createdAt: string;
}

export interface Milestone {
  id: string;
  title: string;
  date: string;
  done: boolean;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  memberIds: string[];
  status: ProjectStatus;
  priority: Priority;
  startDate: string;
  deadline: string;
  color: string;
  milestones: Milestone[];
  icon?: string | undefined;
}

export interface Activity {
  id: string;
  actorId: string | "ai";
  text: string;
  projectId?: string | undefined;
  createdAt: string;
}

export interface Notification {
  id: string;
  kind: "assignment" | "mention" | "comment" | "deadline" | "project";
  text: string;
  createdAt: string;
  read: boolean;
  projectId?: string | undefined;
}

export type DocType = "file" | "doc";

export const DOC_CATEGORIES = [
  "General",
  "Specs",
  "Design",
  "Brief",
  "Contract",
  "Report",
] as const;

export interface Doc {
  id: string;
  title: string;
  projectId: string;
  updatedAt: string;
  authorId: string;
  description?: string;
  content?: string;
  docType?: DocType;
  category?: string;
  fileName?: string | null;
  filePath?: string | null;
  mimeType?: string | null;
  fileSize?: number | null;
  createdAt?: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  description: string;
  startTime: string; // ISO timestamp (e.g. 2026-11-16T16:00:00Z)
  endTime: string; // ISO timestamp (e.g. 2026-11-16T16:30:00Z)
  date: string; // YYYY-MM-DD for fast date grouping
  projectId: string | null;
  createdBy: string | null;
  attendeeIds: string[];
  location: string;
  meetingUrl: string;
  createdAt: string;
  updatedAt: string;
}

export const STATUSES: { id: Status; label: string }[] = [
  { id: "backlog", label: "Backlog" },
  { id: "todo", label: "To Do" },
  { id: "in_progress", label: "In Progress" },
  { id: "in_review", label: "In Review" },
  { id: "done", label: "Done" },
];

export const PRIORITIES: { id: Priority; label: string }[] = [
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
  { id: "urgent", label: "Urgent" },
];

export const PROJECT_STATUSES: { id: ProjectStatus; label: string }[] = [
  { id: "planning", label: "Planning" },
  { id: "in_progress", label: "In Progress" },
  { id: "completed", label: "Completed" },
  { id: "at_risk", label: "At Risk" },
];

export type CrmDealStage = "new_lead" | "in_progress" | "proposal" | "closed_won" | "closed_lost";
export type CrmDealKind = "lead" | "deal";
export type CrmCompanyStatus =
  "new_lead" | "in_progress" | "proposal" | "onboarding" | "closed_won" | "onboarded";
export type CrmContactStatus = "active" | "nurturing" | "customer" | "inactive";
export type CrmActivityType = "call" | "meeting" | "email" | "follow_up";
export type CrmDateRange = "7d" | "30d" | "90d" | "all";

export interface OnboardingChecklistItem {
  id: string;
  title: string;
  done: boolean;
}

export interface CrmCompany {
  id: string;
  name: string;
  industry: string;
  companySize: string;
  website: string;
  projectId: string | null;
  ownerId: string | null;
  primaryContactId: string | null;
  onboardingStatus: CrmCompanyStatus;
  onboardingProgress: number;
  onboardingChecklist: OnboardingChecklistItem[];
  notes: string;
  lastActivityAt: string;
  createdBy: string | null;
  createdAt: string;
}

export interface CrmContact {
  id: string;
  name: string;
  companyId: string | null;
  projectId: string | null;
  designation: string;
  email: string;
  phone: string;
  status: CrmContactStatus;
  ownerId: string | null;
  lastContactedAt: string | null;
  notes: string;
  createdBy: string | null;
  createdAt: string;
}

export interface CrmDeal {
  id: string;
  title: string;
  kind: CrmDealKind;
  stage: CrmDealStage;
  value: number;
  currency: string;
  companyId: string | null;
  contactId: string | null;
  projectId: string | null;
  assigneeId: string | null;
  reporterId: string | null;
  followUpDate: string;
  priority: Priority;
  source: string;
  notes: string;
  closedAt: string | null;
  createdAt: string;
}

export interface CrmActivity {
  id: string;
  type: CrmActivityType;
  title: string;
  description: string;
  projectId: string | null;
  companyId: string | null;
  contactId: string | null;
  dealId: string | null;
  ownerId: string | null;
  activityAt: string;
  dueDate: string | null;
  reminderAt: string | null;
  isReminder: boolean;
  completed: boolean;
  completedAt: string | null;
  outcome: string;
  createdAt: string;
}

export const CRM_PIPELINE_STAGES: { id: Exclude<CrmDealStage, "closed_lost">; label: string }[] = [
  { id: "new_lead", label: "New Lead" },
  { id: "in_progress", label: "In Progress" },
  { id: "proposal", label: "Proposal" },
  { id: "closed_won", label: "Closed Won" },
];

export const CRM_DEAL_STAGES: { id: CrmDealStage; label: string }[] = [
  ...CRM_PIPELINE_STAGES,
  { id: "closed_lost", label: "Closed Lost" },
];

export const CRM_COMPANY_STATUSES: { id: CrmCompanyStatus; label: string }[] = [
  { id: "new_lead", label: "New Lead" },
  { id: "in_progress", label: "In Progress" },
  { id: "proposal", label: "Proposal" },
  { id: "onboarding", label: "Onboarding" },
  { id: "closed_won", label: "Closed Won" },
  { id: "onboarded", label: "Onboarded" },
];

export const CRM_COMPANY_SIZES = ["1-10", "11-50", "51-200", "201-500", "500+"] as const;

export const CRM_CONTACT_STATUSES: { id: CrmContactStatus; label: string }[] = [
  { id: "active", label: "Active" },
  { id: "nurturing", label: "Nurturing" },
  { id: "customer", label: "Customer" },
  { id: "inactive", label: "Inactive" },
];

export const CRM_ACTIVITY_TYPES: { id: CrmActivityType; label: string }[] = [
  { id: "call", label: "Call" },
  { id: "meeting", label: "Meeting" },
  { id: "email", label: "Email" },
  { id: "follow_up", label: "Follow-up" },
];

export const CRM_DATE_RANGES: { id: CrmDateRange; label: string }[] = [
  { id: "7d", label: "Last 7 Days" },
  { id: "30d", label: "Last 30 Days" },
  { id: "90d", label: "Last 90 Days" },
  { id: "all", label: "All Time" },
];

export type NoteColor = "slate" | "green" | "amber" | "blue" | "rose" | "violet";

export interface Note {
  id: string;
  userId: string;
  title: string;
  content: string;
  folder: string;
  tags: string[];
  color: NoteColor;
  pinned: boolean;
  archived: boolean;
  projectId: string | null;
  createdAt: string;
  updatedAt: string;
}

export const NOTE_COLORS: {
  id: NoteColor;
  label: string;
  dot: string;
  tint: string;
  border: string;
}[] = [
  {
    id: "slate",
    label: "Default",
    dot: "bg-slate-400",
    tint: "bg-white",
    border: "border-[#E6E2D8]",
  },
  {
    id: "green",
    label: "Sage",
    dot: "bg-emerald-500",
    tint: "bg-emerald-50/45",
    border: "border-emerald-200/80",
  },
  {
    id: "amber",
    label: "Warm Amber",
    dot: "bg-amber-500",
    tint: "bg-amber-50/45",
    border: "border-amber-200/80",
  },
  {
    id: "blue",
    label: "Sky",
    dot: "bg-sky-500",
    tint: "bg-sky-50/45",
    border: "border-sky-200/80",
  },
  {
    id: "rose",
    label: "Rose",
    dot: "bg-rose-500",
    tint: "bg-rose-50/45",
    border: "border-rose-200/80",
  },
  {
    id: "violet",
    label: "Lavender",
    dot: "bg-violet-500",
    tint: "bg-violet-50/45",
    border: "border-violet-200/80",
  },
];
