import type { Role } from "./db-map";
import type { AiProvider, ThemeMode } from "./workspace-settings";

export type PlatformAdminRole = "super_admin" | "support_admin";
export type WorkspaceStatus = "active" | "trial" | "suspended" | "archived" | "deleted";
export type SubscriptionStatus = "trialing" | "active" | "past_due" | "expired" | "canceled";
export type BillingCycle = "monthly" | "annual" | "manual" | "trial";
export type PaymentStatus = "paid" | "pending" | "overdue" | "manual" | "none";
export type PlatformAiMode =
  | "platform_api"
  | "company_api"
  | "personal_api"
  | "hybrid"
  | "disabled";

export type ModuleKey =
  | "projects"
  | "tasks"
  | "team"
  | "salesCrm"
  | "testing"
  | "githubIntegration"
  | "calendar"
  | "timeline"
  | "reports"
  | "documents"
  | "notes"
  | "notifications"
  | "aiAssistant"
  | "voiceAssistant"
  | "callAgent"
  | "advancedCustomization"
  | "customRoles"
  | "automations";

export interface PlanEntitlements {
  projects: boolean;
  tasks: boolean;
  team: boolean;
  salesCrm: boolean;
  testing: boolean;
  githubIntegration: boolean;
  calendar: boolean;
  timeline: boolean;
  reports: boolean;
  documents: boolean;
  notes: boolean;
  notifications: boolean;
  aiAssistant: boolean;
  voiceAssistant: boolean;
  callAgent: boolean;
  advancedCustomization: boolean;
  customRoles: boolean;
  automations: boolean;
  aiPlatformApi: boolean;
  aiCompanyApi: boolean;
  aiPersonalApi: boolean;
  attachments: boolean;
  allowedAiProviders?: AiProvider[];
  allowedAiModels?: string[];
  restrictedAiTools?: string[];
}

export interface WorkspaceLimitOverrides {
  maxMembers?: number;
  maxProjects?: number;
  maxStorageMb?: number;
  monthlyAiRequests?: number;
  monthlyAiTokens?: number;
  aiSpendLimitCents?: number;
}

export interface WorkspaceAiPolicy {
  mode: PlatformAiMode;
  allowCompanyApi: boolean;
  allowPersonalApi: boolean;
  allowedProviders: AiProvider[];
  allowedModels: string[];
  voiceAssistant: boolean;
  callAgent: boolean;
  attachments: boolean;
  restrictedTools: string[];
  defaultProvider?: AiProvider;
  defaultModel?: string;
  fallbackProvider?: AiProvider;
  fallbackModel?: string;
}

export interface SaasPlan {
  id: string;
  name: string;
  slug: string;
  description: string;
  monthlyPriceCents: number;
  annualPriceCents: number;
  isActive: boolean;
  isDefault: boolean;
  sortOrder: number;
  maxMembers: number;
  maxProjects: number;
  maxStorageMb: number;
  monthlyAiRequests: number;
  monthlyAiTokens: number;
  aiSpendLimitCents: number;
  entitlements: PlanEntitlements;
  createdAt: string;
  updatedAt: string;
}

export interface TenantWorkspace {
  id: string;
  name: string;
  companyName: string;
  slug: string;
  logoUrl: string | null;
  companyEmail: string;
  industry: string;
  description: string;
  country: string;
  timezone: string;
  status: WorkspaceStatus;
  planId: string | null;
  featureOverrides: Partial<PlanEntitlements>;
  limitOverrides: WorkspaceLimitOverrides;
  aiPolicy: Partial<WorkspaceAiPolicy>;
  storageUsedBytes: number;
  lastActivityAt: string;
  archivedAt: string | null;
  suspendedAt: string | null;
  suspensionReason: string;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceMembershipSummary {
  workspaceId: string;
  workspaceName: string;
  companyName: string;
  slug: string;
  logoUrl: string | null;
  status: WorkspaceStatus;
  planId: string | null;
  role: Role;
  membershipStatus: "active" | "suspended" | "removed";
}

export interface WorkspaceSubscription {
  id: string;
  workspaceId: string;
  planId: string;
  status: SubscriptionStatus;
  billingCycle: BillingCycle;
  paymentStatus: PaymentStatus;
  trialEndsAt: string | null;
  startedAt: string;
  renewsAt: string | null;
  canceledAt: string | null;
  notes: string;
  updatedAt: string;
}

export interface WorkspaceSubscriptionHistoryEntry {
  id: string;
  workspaceId: string;
  previousPlanId: string | null;
  newPlanId: string;
  previousStatus: string | null;
  newStatus: string;
  reason: string;
  actorUserId: string | null;
  createdAt: string;
}

export interface WorkspaceInvitation {
  id: string;
  workspaceId: string;
  email: string;
  name: string;
  role: Role;
  status: "pending" | "accepted" | "revoked" | "expired";
  invitedBy: string | null;
  acceptedBy: string | null;
  acceptedAt: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface SupportAccessSession {
  id: string;
  workspaceId: string;
  superAdminUserId: string;
  reason: string;
  ticketId: string | null;
  status: "active" | "revoked" | "expired";
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

export interface PlatformUserSummary {
  userId: string;
  email: string;
  fullName: string;
  status: "active" | "suspended";
  platformRole: PlatformAdminRole | null;
  suspendedAt: string | null;
  suspensionReason: string;
  lastActiveAt: string | null;
  sessionRevokedAfter: string | null;
  createdAt: string;
  memberships: WorkspaceMembershipSummary[];
  pendingInvitesCount: number;
}

export interface PlatformSupportTicket {
  id: string;
  workspaceId: string;
  workspaceName?: string;
  companyName?: string;
  createdByUserId: string;
  createdByName: string;
  createdByEmail: string;
  assignedAdminUserId: string | null;
  subject: string;
  category: string;
  priority: "low" | "medium" | "high" | "urgent";
  status: "open" | "in_progress" | "waiting_on_customer" | "resolved" | "closed";
  resolutionNotes: string;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformSupportMessage {
  id: string;
  ticketId: string;
  workspaceId: string;
  senderUserId: string | null;
  senderName: string;
  senderRole: "company_admin" | "super_admin";
  body: string;
  attachments: Array<{ name: string; url: string; size?: number }>;
  createdAt: string;
}

export interface PlatformAuditLog {
  id: string;
  actorUserId: string | null;
  actorEmail: string;
  actorRole: string;
  workspaceId: string | null;
  workspaceName?: string;
  category: string;
  action: string;
  status: "success" | "failed" | "denied";
  details: Record<string, any>;
  createdAt: string;
}

export interface PlatformMcpTokenRecord {
  id: string;
  userId: string;
  label: string;
  tokenPrefix: string;
  tokenHash: string;
  status: "active" | "revoked";
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface PlatformSettingsConfig {
  platformMcpTokens?: PlatformMcpTokenRecord[];
  brandingDefaults: {
    platformName: string;
    logoUrl: string;
    primaryColor: string;
    themeMode: ThemeMode;
    defaultLanguage: string;
    defaultTimezone: string;
  };
  defaults: {
    defaultPlanId: string;
    trialDays: number;
    defaultThemeTemplateId: string;
    defaultModules: Partial<PlanEntitlements>;
  };
  ai: {
    globalAiEnabled: boolean;
    defaultProvider: AiProvider;
    defaultModel: string;
    fallbackProvider?: AiProvider;
    fallbackModel?: string;
    allowedProviders: AiProvider[];
    allowedModels: string[];
    allowCompanyApi: boolean;
    allowPersonalApi: boolean;
    allowVoiceAssistant: boolean;
    allowCallAgent: boolean;
    allowAttachments: boolean;
    restrictedTools: string[];
    globalMonthlyRequestCap: number;
  };
  policies: {
    allowSelfServeWorkspaces: boolean;
    requireInviteOnlySignup: boolean;
    invitationExpiryHours: number;
    enforceMfaForSuperAdmins: boolean;
    requireSupportAccessReason: boolean;
    supportAccessMaxMinutes: number;
    dataRetentionDays: number;
    maintenanceMode: boolean;
    maintenanceMessage: string;
    announcementEnabled: boolean;
    announcementText: string;
    announcementTone: "info" | "warning" | "teal";
  };
  supportedLanguages: string[];
  supportedTimezones: string[];
}

export interface PlatformAiSecretSummary {
  id: string;
  provider: AiProvider;
  maskedKey: string;
  defaultModel: string;
  isActive: boolean;
  updatedAt: string;
}

export interface WorkspaceQuotaSnapshot {
  memberCount: number;
  maxMembers: number;
  projectCount: number;
  maxProjects: number;
  storageUsedBytes: number;
  maxStorageMb: number;
  aiRequestsThisMonth: number;
  monthlyAiRequests: number;
  aiTokensThisMonth: number;
  monthlyAiTokens: number;
  aiSpendThisMonthCents: number;
  aiSpendLimitCents: number;
}

export interface WorkspaceAdminCardItem {
  workspace: TenantWorkspace;
  plan: SaasPlan | null;
  subscription: WorkspaceSubscription | null;
  adminNames: string[];
  adminEmails: string[];
  memberCount: number;
  projectCount: number;
  aiRequests30d: number;
  aiTokens30d: number;
  aiErrors30d: number;
  openTicketsCount: number;
}

export interface PlatformOverviewStats {
  totalWorkspaces: number;
  activeWorkspaces: number;
  trialWorkspaces: number;
  suspendedWorkspaces: number;
  archivedWorkspaces: number;
  totalUsers: number;
  activeUsers: number;
  suspendedUsers: number;
  activeSubscriptions: number;
  expiredSubscriptions: number;
  aiRequests30d: number;
  aiTokens30d: number;
  aiErrors30d: number;
  aiCostCents30d: number;
  pendingInvitationsCount: number;
  openSupportTicketsCount: number;
  securityAlertsCount: number;
}

export interface WorkspaceCeiling {
  entitlements: PlanEntitlements;
  limits: {
    maxMembers: number;
    maxProjects: number;
    maxStorageMb: number;
    monthlyAiRequests: number;
    monthlyAiTokens: number;
    aiSpendLimitCents: number;
  };
  aiPolicy: WorkspaceAiPolicy;
  subscriptionActive: boolean;
  workspaceActive: boolean;
  readOnlyDueToSubscription: boolean;
}
