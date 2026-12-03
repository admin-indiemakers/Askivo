// Workspace customization types, default configurations, and theme helpers.
import type { Role } from "./db-map";

export type ThemeMode = "light" | "dark" | "system";
export type NavGroup = "main" | "workspace" | "insights" | "system";
export type ApiMode = "workspace" | "personal" | "hybrid" | "restricted";
export type AiProvider = "gemini" | "openai" | "openrouter";
export type DefaultPriority = "low" | "medium" | "high" | "urgent";
export type DefaultTaskStatus = "backlog" | "todo" | "in_progress" | "in_review" | "done";
export type DefaultProjectStatus = "planning" | "in_progress" | "paused" | "completed";

export interface WorkspaceBranding {
  name: string;
  description: string;
  logoUrl?: string;
  faviconUrl?: string;
  primaryColor: string; // Brand color, e.g. #008080
  secondaryColor: string; // Accent color, e.g. #0C8F7A
  backgroundColor: string; // #FAF6EE
  sidebarBackgroundColor: string; // #FAF6EE
  cardBackgroundColor: string; // #FFFFFF
  cardBorderColor?: string; // #E9E4DC
  accentColor: string; // #008080
  buttonColor?: string; // #008080
  buttonRadius?: "none" | "sm" | "md" | "lg" | "xl" | "full"; // full (Pill - Default)
  themeMode: ThemeMode;
  borderRadius: "none" | "sm" | "md" | "lg" | "xl" | "full";
  fontFamily: "system" | "inter" | "plus-jakarta" | "outfit" | "serif";
  fontSize?: "xs" | "sm" | "md" | "lg" | "xl" | "2xl"; // md (Default)
  fontColor?: string; // #111111 (Default)
  mutedFontColor?: string; // #666666 (Default)
  tabColor?: string; // #FAF6EE (Default)
  tabContainerColor?: string; // #FFFFFF (Default)
  tabStyle?: "pill" | "rounded" | "minimal"; // pill (Default)
  bannerBackgroundColor?: string; // Overview hero banner card tone (e.g. #FAF6EE gradient by default)
  projectOverrides: Record<string, { name?: string; color?: string; icon?: string }>;
}

export interface WorkspaceNavigationItem {
  id: string; // e.g. "overview", "ai", "tasks", "projects", "sales", "beacon", "team", "calendar", "timeline", "reports", "documents", "notes", "notifications", "settings"
  label: string;
  path: string;
  icon: string;
  enabled: boolean;
  group: NavGroup;
  order: number;
  rolesAllowed: Role[];
  hiddenMemberIds?: string[];
  restrictAccessEntirely?: boolean; // If true, member cannot even open direct URL
}

export interface WorkspaceNavigation {
  items: WorkspaceNavigationItem[];
  defaultLandingPage: string;
  roleLandingPages: Partial<Record<Role, string>>;
  allowCompactNav: boolean;
}

export interface RolePermissionMatrix {
  pages: Record<string, boolean>;
  projects: {
    view: boolean;
    create: boolean;
    edit: boolean;
    delete: boolean;
    manageMembers: boolean;
  };
  tasks: {
    view: boolean;
    create: boolean;
    editAll: boolean;
    editAssigned: boolean;
    assignOthers: boolean;
    delete: boolean;
  };
  documents: {
    view: boolean;
    upload: boolean;
    delete: boolean;
  };
  crm: {
    view: boolean;
    create: boolean;
    edit: boolean;
    delete: boolean;
  };
  reports: {
    view: boolean;
    export: boolean;
  };
  team: {
    view: boolean;
    invite: boolean;
    changeRoles: boolean;
  };
  calendar: {
    view: boolean;
    createEvents: boolean;
    deleteEvents: boolean;
  };
  ai: {
    access: boolean;
    chat: boolean;
    runTools: boolean;
    callAgent: boolean;
    manageProposals: boolean;
  };
}

export interface MemberPermissionOverride {
  pages?: Record<string, boolean>;
  features?: Record<string, boolean>;
  canCreateProject?: boolean;
  canDeleteProject?: boolean;
  canAssignTasks?: boolean;
  canUploadDocs?: boolean;
  canAccessCrm?: boolean;
  canAccessReports?: boolean;
  aiAccess?: boolean;
  sideAiChat?: boolean;
  aiToolPermissions?: "none" | "read_only" | "full";
}

export interface WorkspacePermissions {
  roleDefaults: Record<Role, RolePermissionMatrix>;
  memberOverrides: Record<string, MemberPermissionOverride>;
}

export interface WorkspaceDashboardWidget {
  id: string; // "overview_metrics" | "project_progress" | "my_tasks" | "team_activity" | "recent_projects" | "overdue_tasks" | "reports_summary" | "ai_summary"
  title: string;
  enabled: boolean;
  order: number;
  defaultView?: "grid" | "list" | "board";
}

export interface WorkspaceDashboard {
  widgets: WorkspaceDashboardWidget[];
  showOverdueCard: boolean;
  showReportsCard: boolean;
  enableAiPanel: boolean;
  roleLayouts: Partial<Record<Role, string[]>>;
}

export interface ToolDefinition {
  id: string;
  name: string;
  description: string;
  isDestructive?: boolean;
}

export interface ToolCategory {
  id: string;
  name: string;
  description: string;
  tools: ToolDefinition[];
}

export const AI_TOOL_CATEGORIES: ToolCategory[] = [
  {
    id: "teamManagement",
    name: "Team & Member Management",
    description: "Workload tracking, member directory lookup, invitations, and roster management",
    tools: [
      { id: "get_team_workload", name: "Team Workload & Capacity", description: "Inspect active, overdue, and completed workloads" },
      { id: "search_members", name: "Search Members", description: "Search team members by name, email, or role" },
      { id: "add_team_member", name: "Invite Team Members", description: "Register new members and send welcome email" },
      { id: "delete_member", name: "Remove Members", description: "Delete member from workspace and reassign tasks", isDestructive: true },
      { id: "clean_and_seed_candidates", name: "Seed Candidate Profiles", description: "Clean mock profiles and seed candidate directory" },
    ],
  },
  {
    id: "projectsPlanning",
    name: "Projects & Strategic Planning",
    description: "Project timelines, health metrics, logos, and onboarding roadmaps",
    tools: [
      { id: "list_projects", name: "List Projects & Health", description: "Read project statuses, completion percentages, and milestones" },
      { id: "update_project", name: "Update Project Settings", description: "Modify project deadlines, statuses, and brand logos/emojis" },
      { id: "propose_project_plan", name: "Propose Project Plans", description: "Generate multi-milestone project plans with confirmation" },
      { id: "propose_workspace_onboarding", name: "Document / PDF Onboarding", description: "Extract teams, duties, and projects from documents" },
    ],
  },
  {
    id: "taskManagement",
    name: "Task Management",
    description: "Single and batch task creation, editing, status changes, and queries",
    tools: [
      { id: "search_tasks", name: "Search & Filter Tasks", description: "Query up to 60 tasks by project, assignee, or priority" },
      { id: "create_task", name: "Create Task", description: "Create individual tasks directly in the database" },
      { id: "update_task", name: "Update Task", description: "Update status, deadline, priority, description, or assignee" },
      { id: "propose_bulk_changes", name: "Bulk Task Changes", description: "Propose multi-task batch updates with confirmation card" },
    ],
  },
  {
    id: "salesCrm",
    name: "Sales CRM & Deals Pipeline",
    description: "Deals, leads, companies, contacts, and client communication tracking",
    tools: [
      { id: "list_crm_pipeline", name: "View Pipeline Deals", description: "Read deals and revenue pipeline across all stages" },
      { id: "list_crm_companies", name: "View Companies", description: "List client organizations and onboarding status" },
      { id: "list_crm_contacts", name: "View Contacts", description: "List customer contacts, designations, and emails" },
      { id: "list_crm_activities", name: "View Activities & Notes", description: "Review sales call logs, notes, and reminders" },
      { id: "create_crm_company", name: "Create Company", description: "Add new company or client account to CRM" },
      { id: "create_crm_contact", name: "Create Contact", description: "Add customer contact associated with a company" },
      { id: "create_crm_deal", name: "Create Deal / Lead", description: "Create new revenue deal in the sales pipeline" },
      { id: "update_crm_deal", name: "Update Deal", description: "Change deal stage, value, or close status" },
      { id: "log_crm_activity", name: "Log Activity", description: "Record a call, meeting, or client conversation" },
      { id: "complete_crm_activity", name: "Complete Activity", description: "Mark reminders or follow-ups as completed" },
    ],
  },
  {
    id: "calendarScheduling",
    name: "Calendar & Meeting Scheduling",
    description: "Schedule team syncs, huddles, calls, and calendar event management",
    tools: [
      { id: "list_calendar_events", name: "List Calendar Events", description: "Read scheduled meetings and calendar events" },
      { id: "propose_meeting", name: "Propose Meeting", description: "Interactive meeting card with video call link" },
      { id: "schedule_meeting", name: "Instant Meeting Booking", description: "Directly book into calendar without proposal card" },
    ],
  },
  {
    id: "systemNavigation",
    name: "System Activity & Navigation",
    description: "Audit activity feeds, UI tab navigation, and demo cleanup",
    tools: [
      { id: "get_recent_activity", name: "Recent Activity Feed", description: "View workspace audit log of who changed what" },
      { id: "navigate_to_view", name: "Screen / Tab Navigation", description: "Automatically switch view to requested tabs" },
      { id: "remove_hardcoded_data", name: "Remove Demo Data", description: "Clear fake demo seed data safely", isDestructive: true },
    ],
  },
];

export interface WorkspaceAiSettings {
  enabled: boolean;
  accessMode: "all" | "admin_manager" | "admin_only" | "custom";
  allowedRoles: Role[];
  allowedMembers: string[];
  allowedProviders: AiProvider[];
  allowedModels: string[];
  defaultModel: string;
  voiceAssistantEnabled: boolean;
  callAgentEnabled: boolean;
  attachmentProcessingEnabled: boolean;
  launcherEnabled?: boolean;
  launcherIcon?: "bot" | "sparkles" | "message" | "zap" | "brain" | "wand";
  launcherColor?: string;
  launcherIconColor?: string;
  launcherShowStatusDot?: boolean;
  tools: Record<string, boolean>;
  requireConfirmationForSensitive: boolean;
  memberUsageLimits: Record<string, { requestsPerDay: number }>;
  workspaceInstructions: string;
}

export interface WorkspaceApiManagement {
  mode: ApiMode;
  sharedProvider: AiProvider;
  sharedModel: string;
  hasSharedKey: boolean;
  sharedKeyMasked?: string;
  fallbackProvider?: AiProvider;
  fallbackModel?: string;
  allowPersonalKeysFor: "all" | "admin_manager" | "custom" | "none";
  personalKeyAllowedMembers: string[];
  dailySpendLimitCents?: number;
}

export interface WorkspaceFeatures {
  projects: boolean;
  tasks: boolean;
  salesCrm: boolean;
  beacon: boolean;
  team: boolean;
  calendar: boolean;
  timeline: boolean;
  reports: boolean;
  documents: boolean;
  notes: boolean;
  notifications: boolean;
  aiAssistant: boolean;
  invitations: boolean;
  onboarding: boolean;
}

export interface WorkspaceRules {
  defaultTaskPriority: DefaultPriority;
  defaultTaskStatus: DefaultTaskStatus;
  defaultProjectStatus: DefaultProjectStatus;
  requireTaskAssignee: boolean;
  memberCanAssignOthers: boolean;
  projectApprovalRequired: boolean;
  defaultTimezone: string;
  dateFormat: string;
  language: string;
  bulkActionConfirmThreshold: number;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorEmail?: string;
  section:
    | "branding"
    | "navigation"
    | "permissions"
    | "dashboard"
    | "ai"
    | "api"
    | "features"
    | "rules"
    | "all";
  description: string;
  previousValueSummary?: string;
  newValueSummary?: string;
}

export interface WorkspaceLayoutSettings {
  contentWidth: "compact" | "standard" | "wide" | "full";
  pageDensity: "compact" | "comfortable" | "spacious";
  sidebarWidth: "compact" | "standard" | "wide";
  sidebarPosition: "left" | "right";
  dashboardGridColumns: "2" | "3" | "4";
  cardSpacing: "tight" | "normal" | "relaxed";
  showOverviewBanner: boolean;
  showQuickActions: boolean;
  defaultProjectsView: "grid" | "list" | "board";
  defaultTasksView: "list" | "board";
}

export const DEFAULT_WORKSPACE_LAYOUT: WorkspaceLayoutSettings = {
  contentWidth: "standard",
  pageDensity: "comfortable",
  sidebarWidth: "standard",
  sidebarPosition: "left",
  dashboardGridColumns: "3",
  cardSpacing: "normal",
  showOverviewBanner: true,
  showQuickActions: true,
  defaultProjectsView: "grid",
  defaultTasksView: "list",
};

export interface WorkspaceTestingSettings {
  enabled: boolean;
  requireAssigneeOnCreate: boolean;
  allowMemberReport: boolean;
  allowMemberEditStatus: boolean;
  qaVerificationRoles: Role[];
  allowGithubSync: boolean;
  enableAiReporting: boolean;
  defaultPriority: "P0" | "P1" | "P2" | "P3";
  allowedStatuses: string[];
  categories: string[];
}

export const DEFAULT_WORKSPACE_TESTING: WorkspaceTestingSettings = {
  enabled: true,
  requireAssigneeOnCreate: false,
  allowMemberReport: true,
  allowMemberEditStatus: true,
  qaVerificationRoles: ["admin", "manager", "member"],
  allowGithubSync: true,
  enableAiReporting: true,
  defaultPriority: "P2",
  allowedStatuses: [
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
  ],
  categories: [
    "UI/UX",
    "Frontend",
    "Backend",
    "AI",
    "Functional",
    "Performance",
    "Security",
    "Database",
    "API",
    "Integration",
    "Accessibility",
    "Compatibility",
    "Other",
  ],
};

export interface WorkspaceMcpSettings {
  enabled: boolean;
  allowManagers: boolean;
  allowMembers: boolean;
  allowProjectCreation: boolean;
  allowDeletions: boolean;
  requireConfirmForDestructive: boolean;
  allowedToolGroups: {
    projects: boolean;
    tasks: boolean;
    testing: boolean;
    crm: boolean;
    team: boolean;
    calendar: boolean;
  };
}

export const DEFAULT_WORKSPACE_MCP: WorkspaceMcpSettings = {
  enabled: true,
  allowManagers: true,
  allowMembers: true,
  allowProjectCreation: false,
  allowDeletions: false,
  requireConfirmForDestructive: true,
  allowedToolGroups: {
    projects: true,
    tasks: true,
    testing: true,
    crm: true,
    team: true,
    calendar: true,
  },
};

export interface WorkspaceSettings {
  version: number;
  updatedAt: string;
  updatedBy?: string;
  branding: WorkspaceBranding;
  layout?: WorkspaceLayoutSettings;
  testing?: WorkspaceTestingSettings;
  mcp?: WorkspaceMcpSettings;
  navigation: WorkspaceNavigation;
  permissions: WorkspacePermissions;
  dashboard: WorkspaceDashboard;
  ai: WorkspaceAiSettings;
  apiManagement: WorkspaceApiManagement;
  features: WorkspaceFeatures;
  rules: WorkspaceRules;
  auditLogs: AuditLogEntry[];
}

export const DEFAULT_NAVIGATION_ITEMS: WorkspaceNavigationItem[] = [
  {
    id: "overview",
    label: "Overview",
    path: "/",
    icon: "LayoutGrid",
    enabled: true,
    group: "main",
    order: 0,
    rolesAllowed: ["admin", "manager", "member"],
  },
  {
    id: "ai",
    label: "AI Assistant",
    path: "/ai",
    icon: "Bot",
    enabled: true,
    group: "main",
    order: 1,
    rolesAllowed: ["admin", "manager", "member"],
  },
  {
    id: "tasks",
    label: "My Tasks",
    path: "/tasks",
    icon: "ListChecks",
    enabled: true,
    group: "workspace",
    order: 2,
    rolesAllowed: ["admin", "manager", "member"],
  },
  {
    id: "projects",
    label: "Projects",
    path: "/projects",
    icon: "FolderKanban",
    enabled: true,
    group: "workspace",
    order: 3,
    rolesAllowed: ["admin", "manager", "member"],
  },
  {
    id: "sales",
    label: "Sales CRM",
    path: "/sales",
    icon: "Briefcase",
    enabled: true,
    group: "workspace",
    order: 4,
    rolesAllowed: ["admin", "manager", "member"],
  },
  {
    id: "beacon",
    label: "Testing",
    path: "/testing",
    icon: "Bug",
    enabled: true,
    group: "workspace",
    order: 5,
    rolesAllowed: ["admin", "manager", "member"],
  },
  {
    id: "team",
    label: "Team",
    path: "/team",
    icon: "Users",
    enabled: true,
    group: "workspace",
    order: 6,
    rolesAllowed: ["admin", "manager", "member"],
  },
  {
    id: "calendar",
    label: "Calendar",
    path: "/calendar",
    icon: "Calendar",
    enabled: true,
    group: "workspace",
    order: 7,
    rolesAllowed: ["admin", "manager", "member"],
  },
  {
    id: "timeline",
    label: "Timeline",
    path: "/timeline",
    icon: "GanttChart",
    enabled: true,
    group: "insights",
    order: 8,
    rolesAllowed: ["admin", "manager", "member"],
  },
  {
    id: "reports",
    label: "Reports & Analytics",
    path: "/reports",
    icon: "BarChart3",
    enabled: true,
    group: "insights",
    order: 9,
    rolesAllowed: ["admin", "manager", "member"],
  },
  {
    id: "documents",
    label: "Documents",
    path: "/documents",
    icon: "FileText",
    enabled: true,
    group: "workspace",
    order: 10,
    rolesAllowed: ["admin", "manager", "member"],
  },
  {
    id: "notes",
    label: "Notes",
    path: "/notes",
    icon: "StickyNote",
    enabled: true,
    group: "workspace",
    order: 11,
    rolesAllowed: ["admin", "manager", "member"],
  },
  {
    id: "notifications",
    label: "Notifications",
    path: "/notifications",
    icon: "Bell",
    enabled: true,
    group: "system",
    order: 12,
    rolesAllowed: ["admin", "manager", "member"],
  },
  {
    id: "settings",
    label: "Settings",
    path: "/settings",
    icon: "Settings",
    enabled: true,
    group: "system",
    order: 13,
    rolesAllowed: ["admin", "manager", "member"],
  },
];

export const DEFAULT_DASHBOARD_WIDGETS: WorkspaceDashboardWidget[] = [
  { id: "overview_metrics", title: "Workspace Overview", enabled: true, order: 0 },
  { id: "project_progress", title: "Project Progress", enabled: true, order: 1 },
  { id: "my_tasks", title: "My Tasks", enabled: true, order: 2 },
  { id: "team_activity", title: "Team Activity", enabled: true, order: 3 },
  { id: "recent_projects", title: "Recent Projects", enabled: true, order: 4 },
  { id: "overdue_tasks", title: "Overdue Tasks Alert", enabled: true, order: 5 },
  { id: "reports_summary", title: "Reports & Health Summary", enabled: true, order: 6 },
  { id: "ai_summary", title: "AI Assistant Recommendations", enabled: true, order: 7 },
];

export const DEFAULT_ROLE_PERMISSIONS: Record<Role, RolePermissionMatrix> = {
  admin: {
    pages: Object.fromEntries(DEFAULT_NAVIGATION_ITEMS.map((n) => [n.id, true])),
    projects: { view: true, create: true, edit: true, delete: true, manageMembers: true },
    tasks: { view: true, create: true, editAll: true, editAssigned: true, assignOthers: true, delete: true },
    documents: { view: true, upload: true, delete: true },
    crm: { view: true, create: true, edit: true, delete: true },
    reports: { view: true, export: true },
    team: { view: true, invite: true, changeRoles: true },
    calendar: { view: true, createEvents: true, deleteEvents: true },
    ai: { access: true, chat: true, runTools: true, callAgent: true, manageProposals: true },
  },
  manager: {
    pages: Object.fromEntries(DEFAULT_NAVIGATION_ITEMS.map((n) => [n.id, true])),
    projects: { view: true, create: true, edit: true, delete: false, manageMembers: true },
    tasks: { view: true, create: true, editAll: true, editAssigned: true, assignOthers: true, delete: true },
    documents: { view: true, upload: true, delete: false },
    crm: { view: true, create: true, edit: true, delete: false },
    reports: { view: true, export: true },
    team: { view: true, invite: true, changeRoles: false },
    calendar: { view: true, createEvents: true, deleteEvents: true },
    ai: { access: true, chat: true, runTools: true, callAgent: true, manageProposals: true },
  },
  member: {
    pages: Object.fromEntries(DEFAULT_NAVIGATION_ITEMS.map((n) => [n.id, true])),
    projects: { view: true, create: false, edit: false, delete: false, manageMembers: false },
    tasks: { view: true, create: true, editAll: false, editAssigned: true, assignOthers: false, delete: false },
    documents: { view: true, upload: true, delete: false },
    crm: { view: true, create: true, edit: true, delete: false },
    reports: { view: true, export: false },
    team: { view: true, invite: false, changeRoles: false },
    calendar: { view: true, createEvents: true, deleteEvents: false },
    ai: { access: true, chat: true, runTools: true, callAgent: false, manageProposals: false },
  },
};

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = {
  version: 1,
  updatedAt: new Date().toISOString(),
  branding: {
    name: "Askivo AI Workspace",
    description: "Collaborative project management and AI-assisted workspace.",
    logoUrl: "",
    faviconUrl: "",
    primaryColor: "#008080",
    secondaryColor: "#0C8F7A",
    backgroundColor: "#FAF6EE",
    sidebarBackgroundColor: "#FAF6EE",
    cardBackgroundColor: "#FFFFFF",
    cardBorderColor: "#E9E4DC",
    accentColor: "#008080",
    buttonColor: "#008080",
    buttonRadius: "full",
    themeMode: "light",
    borderRadius: "xl",
    fontFamily: "plus-jakarta",
    fontSize: "md",
    fontColor: "#111111",
    mutedFontColor: "#666666",
    tabColor: "#FAF6EE",
    tabContainerColor: "#FFFFFF",
    tabStyle: "pill",
    bannerBackgroundColor: "",
    projectOverrides: {},
  },
  layout: DEFAULT_WORKSPACE_LAYOUT,
  testing: DEFAULT_WORKSPACE_TESTING,
  mcp: DEFAULT_WORKSPACE_MCP,
  navigation: {
    items: DEFAULT_NAVIGATION_ITEMS,
    defaultLandingPage: "/",
    roleLandingPages: {
      admin: "/",
      manager: "/",
      member: "/tasks",
    },
    allowCompactNav: true,
  },
  permissions: {
    roleDefaults: DEFAULT_ROLE_PERMISSIONS,
    memberOverrides: {},
  },
  dashboard: {
    widgets: DEFAULT_DASHBOARD_WIDGETS,
    showOverdueCard: true,
    showReportsCard: true,
    enableAiPanel: true,
    roleLayouts: {},
  },
  ai: {
    enabled: true,
    accessMode: "all",
    allowedRoles: ["admin", "manager", "member"],
    allowedMembers: [],
    allowedProviders: ["gemini", "openai", "openrouter"],
    allowedModels: [
      "gemini-2.5-flash",
      "gemini-3.5-flash",
      "gpt-4o",
      "gpt-4o-mini",
      "openrouter-free",
    ],
    defaultModel: "gemini-2.5-flash",
    voiceAssistantEnabled: true,
    callAgentEnabled: true,
    attachmentProcessingEnabled: true,
    launcherEnabled: true,
    launcherIcon: "bot",
    launcherColor: "#111111",
    launcherIconColor: "#FFFFFF",
    launcherShowStatusDot: true,
    tools: {
      // 1. Team & Member Management
      get_team_workload: true,
      search_members: true,
      add_team_member: true,
      delete_member: false, // Default off for safety
      clean_and_seed_candidates: true,

      // 2. Projects & Strategic Planning
      list_projects: true,
      update_project: true,
      propose_project_plan: true,
      propose_workspace_onboarding: true,

      // 3. Task Management
      search_tasks: true,
      create_task: true,
      update_task: true,
      propose_bulk_changes: true,

      // 4. Sales CRM & Deals Pipeline
      list_crm_pipeline: true,
      list_crm_companies: true,
      list_crm_contacts: true,
      list_crm_activities: true,
      create_crm_company: true,
      create_crm_contact: true,
      create_crm_deal: true,
      update_crm_deal: true,
      log_crm_activity: true,
      complete_crm_activity: true,

      // 5. Calendar & Meeting Scheduling
      list_calendar_events: true,
      propose_meeting: true,
      schedule_meeting: true,

      // 6. System Activity, UI Navigation & Cleanup
      get_recent_activity: true,
      navigate_to_view: true,
      remove_hardcoded_data: false, // Default off for safety

      // Legacy fallback keys
      readWorkspace: true,
      createTasks: true,
      updateTasks: true,
      deleteTasks: true,
      createProjects: true,
      updateProjects: true,
      crmOperations: true,
      bulkOperations: true,
      scheduleMeetings: true,
    },
    requireConfirmationForSensitive: true,
    memberUsageLimits: {},
    workspaceInstructions:
      "You are Askivo AI, an autonomous operations copilot for this workspace. Act professionally, concisely, and ensure all changes align with project timelines and member assignments.",
  },
  apiManagement: {
    mode: "hybrid",
    sharedProvider: "gemini",
    sharedModel: "gemini-2.5-flash",
    hasSharedKey: false,
    fallbackProvider: "openrouter",
    fallbackModel: "openrouter-free",
    allowPersonalKeysFor: "all",
    personalKeyAllowedMembers: [],
    dailySpendLimitCents: 5000,
  },
  features: {
    projects: true,
    tasks: true,
    salesCrm: true,
    beacon: true,
    team: true,
    calendar: true,
    timeline: true,
    reports: true,
    documents: true,
    notes: true,
    notifications: true,
    aiAssistant: true,
    invitations: true,
    onboarding: true,
  },
  rules: {
    defaultTaskPriority: "medium",
    defaultTaskStatus: "todo",
    defaultProjectStatus: "in_progress",
    requireTaskAssignee: false,
    memberCanAssignOthers: false,
    projectApprovalRequired: false,
    defaultTimezone: "UTC",
    dateFormat: "YYYY-MM-DD",
    language: "en",
    bulkActionConfirmThreshold: 2,
  },
  auditLogs: [
    {
      id: "init-default",
      timestamp: new Date().toISOString(),
      actorId: "system",
      actorName: "Askivo System",
      section: "all",
      description: "Initialized default workspace configuration.",
    },
  ],
};

/**
 * Applies custom CSS variables dynamically to the document root based on branding config.
 */
export function resolveProjectPermissions(
  settings: WorkspaceSettings,
  role: Role | null | undefined,
  memberId?: string | null,
) {
  const effectiveRole: Role = role || "member";
  const matrix =
    settings.permissions?.roleDefaults?.[effectiveRole]?.projects ??
    DEFAULT_ROLE_PERMISSIONS[effectiveRole].projects;
  const override = memberId ? settings.permissions?.memberOverrides?.[memberId] : undefined;

  return {
    view: matrix.view,
    create: override?.canCreateProject ?? matrix.create,
    edit: matrix.edit,
    delete: override?.canDeleteProject ?? matrix.delete,
    manageMembers: matrix.manageMembers,
  };
}

export function applyThemeToDom(branding: WorkspaceBranding) {
  if (typeof document === "undefined") return;

  const root = document.documentElement;

  // Primary & Button Colors
  const primary = branding.primaryColor || "#008080";
  const buttonColor = branding.buttonColor || primary;
  root.style.setProperty("--brand-primary", primary);
  root.style.setProperty("--primary", primary);
  root.style.setProperty("--brand-button", buttonColor);
  root.style.setProperty("--ring", primary);

  if (branding.secondaryColor) {
    root.style.setProperty("--brand-secondary", branding.secondaryColor);
  }
  if (branding.accentColor) {
    root.style.setProperty("--brand-accent", branding.accentColor);
  }

  // Background & Surfaces
  const bg = branding.backgroundColor || "#FAF6EE";
  const sidebarBg = branding.sidebarBackgroundColor || "#FAF6EE";
  const cardBg = branding.cardBackgroundColor || "#FFFFFF";
  const cardBorder = branding.cardBorderColor || "#E9E4DC";

  root.style.setProperty("--brand-bg", bg);
  root.style.setProperty("--brand-sidebar-bg", sidebarBg);
  root.style.setProperty("--brand-card-bg", cardBg);
  root.style.setProperty("--brand-card-border", cardBorder);

  // Border radius map
  const radiusMap: Record<string, string> = {
    none: "0px",
    sm: "4px",
    md: "8px",
    lg: "12px",
    xl: "16px",
    full: "9999px",
  };
  if (branding.borderRadius) {
    root.style.setProperty("--radius", radiusMap[branding.borderRadius] || "16px");
  }

  // Button radius map
  const btnRadiusMap: Record<string, string> = {
    none: "0px",
    sm: "6px",
    md: "8px",
    lg: "12px",
    xl: "16px",
    full: "9999px",
  };
  root.style.setProperty(
    "--brand-button-radius",
    btnRadiusMap[branding.buttonRadius || "full"] || "9999px"
  );

  // Typography font family
  const fontMap: Record<string, string> = {
    "plus-jakarta": '"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif',
    inter: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    outfit: '"Outfit", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    system: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    serif: '"Newsreader", "Playfair Display", Georgia, serif',
  };
  if (branding.fontFamily && fontMap[branding.fontFamily]) {
    const fontFamilyValue = fontMap[branding.fontFamily]!;
    root.style.setProperty("--font-sans", fontFamilyValue);
    document.body.style.fontFamily = fontFamilyValue;
  }

  // Font scale
  const fontScaleMap: Record<string, string> = {
    xs: "12px",
    sm: "13px",
    md: "14px",
    lg: "15px",
    xl: "16px",
    "2xl": "18px",
  };
  if (branding.fontSize && fontScaleMap[branding.fontSize]) {
    root.style.fontSize = fontScaleMap[branding.fontSize]!;
  } else {
    root.style.fontSize = "";
  }

  // Font colors
  const fontColor = branding.fontColor || "#111111";
  const mutedFontColor = branding.mutedFontColor || "#666666";
  root.style.setProperty("--brand-font-color", fontColor);
  root.style.setProperty("--brand-muted-font-color", mutedFontColor);

  // Tab colors
  const tabColor = branding.tabColor || "#FAF6EE";
  const tabContainerColor = branding.tabContainerColor || "#FFFFFF";
  root.style.setProperty("--brand-tab-color", tabColor);
  root.style.setProperty("--brand-tab-container-bg", tabContainerColor);

  // Banner / hero card background color
  const bannerBg = branding.bannerBackgroundColor || "";
  root.style.setProperty("--brand-banner-bg", bannerBg);

  // Dark/light mode
  if (branding.themeMode === "dark") {
    root.classList.add("dark");
  } else if (branding.themeMode === "light") {
    root.classList.remove("dark");
  }
}

export interface WorkspaceThemeTemplate {
  id: string;
  name: string;
  description: string;
  badge?: string;
  previewColors: string[]; // 4 dots preview
  branding: Partial<WorkspaceBranding>;
}

export const WORKSPACE_THEME_TEMPLATES: WorkspaceThemeTemplate[] = [
  {
    id: "askivo_cream_teal",
    name: "Askivo Cream & Teal",
    description: "Classic Askivo warm cream canvas, crisp white cards, and elegant teal accents.",
    badge: "Default",
    previewColors: ["#008080", "#FAF6EE", "#FFFFFF", "#111111"],
    branding: {
      primaryColor: "#008080",
      secondaryColor: "#0C8F7A",
      backgroundColor: "#FAF6EE",
      sidebarBackgroundColor: "#FAF6EE",
      cardBackgroundColor: "#FFFFFF",
      cardBorderColor: "#E9E4DC",
      bannerBackgroundColor: "",
      accentColor: "#008080",
      buttonColor: "#008080",
      buttonRadius: "full",
      fontFamily: "plus-jakarta",
      fontSize: "md",
      fontColor: "#111111",
      mutedFontColor: "#666666",
      tabColor: "#FAF6EE",
      tabContainerColor: "#FFFFFF",
      tabStyle: "pill",
      borderRadius: "xl",
      themeMode: "light",
    },
  },
  {
    id: "midnight_obsidian",
    name: "Midnight Obsidian",
    description: "Deep luxury slate and obsidian dark theme with vivid emerald buttons.",
    previewColors: ["#10B981", "#0F172A", "#18181B", "#F8FAFC"],
    branding: {
      primaryColor: "#10B981",
      secondaryColor: "#059669",
      backgroundColor: "#0B0F19",
      sidebarBackgroundColor: "#0F172A",
      cardBackgroundColor: "#18181B",
      cardBorderColor: "#27272A",
      bannerBackgroundColor: "#18181B",
      accentColor: "#10B981",
      buttonColor: "#10B981",
      buttonRadius: "full",
      fontFamily: "inter",
      fontSize: "md",
      fontColor: "#F8FAFC",
      mutedFontColor: "#94A3B8",
      tabColor: "#1E293B",
      tabContainerColor: "#18181B",
      tabStyle: "pill",
      borderRadius: "xl",
      themeMode: "dark",
    },
  },
  {
    id: "nordic_pine",
    name: "Nordic Pine & Sage",
    description: "Earthy deep forest pine sidebar, sage green action buttons, and clean fresh linen.",
    previewColors: ["#059669", "#064E3B", "#FDFBF7", "#064E3B"],
    branding: {
      primaryColor: "#059669",
      secondaryColor: "#047857",
      backgroundColor: "#F4F7F4",
      sidebarBackgroundColor: "#064E3B",
      cardBackgroundColor: "#FFFFFF",
      cardBorderColor: "#D1E7DD",
      bannerBackgroundColor: "#ECFDF5",
      accentColor: "#059669",
      buttonColor: "#059669",
      buttonRadius: "full",
      fontFamily: "outfit",
      fontSize: "md",
      fontColor: "#0F291E",
      mutedFontColor: "#52796F",
      tabColor: "#E8F5EE",
      tabContainerColor: "#FFFFFF",
      tabStyle: "pill",
      borderRadius: "xl",
      themeMode: "light",
    },
  },
  {
    id: "pacific_ocean",
    name: "Pacific Ocean Blue",
    description: "Deep oceanic navy sidebar with vibrant sky blue action elements and slate borders.",
    previewColors: ["#0284C7", "#0C4A6E", "#F8FAFC", "#0F172A"],
    branding: {
      primaryColor: "#0284C7",
      secondaryColor: "#0369A1",
      backgroundColor: "#F0F9FF",
      sidebarBackgroundColor: "#0C4A6E",
      cardBackgroundColor: "#FFFFFF",
      cardBorderColor: "#BAE6FD",
      bannerBackgroundColor: "#EFF6FF",
      accentColor: "#0284C7",
      buttonColor: "#0284C7",
      buttonRadius: "full",
      fontFamily: "inter",
      fontSize: "md",
      fontColor: "#0F172A",
      mutedFontColor: "#475569",
      tabColor: "#E0F2FE",
      tabContainerColor: "#FFFFFF",
      tabStyle: "pill",
      borderRadius: "xl",
      themeMode: "light",
    },
  },
  {
    id: "royal_indigo",
    name: "Royal Indigo & Velvet",
    description: "Midnight indigo sidebar, vibrant purple highlights, and modern typography.",
    previewColors: ["#6366F1", "#1E1B4B", "#F5F3FF", "#1E1B4B"],
    branding: {
      primaryColor: "#6366F1",
      secondaryColor: "#4F46E5",
      backgroundColor: "#F5F3FF",
      sidebarBackgroundColor: "#1E1B4B",
      cardBackgroundColor: "#FFFFFF",
      cardBorderColor: "#E0E7FF",
      bannerBackgroundColor: "#EDE9FE",
      accentColor: "#6366F1",
      buttonColor: "#6366F1",
      buttonRadius: "full",
      fontFamily: "plus-jakarta",
      fontSize: "md",
      fontColor: "#1E1B4B",
      mutedFontColor: "#6B7280",
      tabColor: "#EDE9FE",
      tabContainerColor: "#FFFFFF",
      tabStyle: "pill",
      borderRadius: "xl",
      themeMode: "light",
    },
  },
  {
    id: "sunset_amber",
    name: "Sunset Amber & Espresso",
    description: "Warm espresso roast sidebar, golden amber buttons, and cozy parchment cards.",
    previewColors: ["#D97706", "#451A03", "#FFFBEB", "#451A03"],
    branding: {
      primaryColor: "#D97706",
      secondaryColor: "#B45309",
      backgroundColor: "#FFFBEB",
      sidebarBackgroundColor: "#451A03",
      cardBackgroundColor: "#FFFFFF",
      cardBorderColor: "#FDE68A",
      bannerBackgroundColor: "#FFFBEB",
      accentColor: "#D97706",
      buttonColor: "#D97706",
      buttonRadius: "full",
      fontFamily: "plus-jakarta",
      fontSize: "md",
      fontColor: "#451A03",
      mutedFontColor: "#78350F",
      tabColor: "#FEF3C7",
      tabContainerColor: "#FFFFFF",
      tabStyle: "pill",
      borderRadius: "xl",
      themeMode: "light",
    },
  },
  {
    id: "minimalist_monochrome",
    name: "Minimalist Studio",
    description: "Clean stark monochrome layout with crisp white sidebar, obsidian buttons, and high contrast.",
    previewColors: ["#18181B", "#FFFFFF", "#FAFAFA", "#18181B"],
    branding: {
      primaryColor: "#18181B",
      secondaryColor: "#27272A",
      backgroundColor: "#FAFAFA",
      sidebarBackgroundColor: "#FFFFFF",
      cardBackgroundColor: "#FFFFFF",
      cardBorderColor: "#E4E4E7",
      bannerBackgroundColor: "#F4F4F5",
      accentColor: "#18181B",
      buttonColor: "#18181B",
      buttonRadius: "md",
      fontFamily: "inter",
      fontSize: "md",
      fontColor: "#18181B",
      mutedFontColor: "#71717A",
      tabColor: "#F4F4F5",
      tabContainerColor: "#FFFFFF",
      tabStyle: "rounded",
      borderRadius: "md",
      themeMode: "light",
    },
  },
  {
    id: "rose_burgundy",
    name: "Rose Velvet & Berry",
    description: "Rich burgundy sidebar, crimson rose buttons, and soft petal warm cards.",
    previewColors: ["#E11D48", "#4C0519", "#FFF1F2", "#4C0519"],
    branding: {
      primaryColor: "#E11D48",
      secondaryColor: "#BE123C",
      backgroundColor: "#FFF1F2",
      sidebarBackgroundColor: "#4C0519",
      cardBackgroundColor: "#FFFFFF",
      cardBorderColor: "#FECDD3",
      bannerBackgroundColor: "#FFF1F2",
      accentColor: "#E11D48",
      buttonColor: "#E11D48",
      buttonRadius: "full",
      fontFamily: "outfit",
      fontSize: "md",
      fontColor: "#4C0519",
      mutedFontColor: "#881337",
      tabColor: "#FFE4E6",
      tabContainerColor: "#FFFFFF",
      tabStyle: "pill",
      borderRadius: "xl",
      themeMode: "light",
    },
  },
];
