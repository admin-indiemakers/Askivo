import type { Role } from "./db-map";
import type {
  ModuleKey,
  PlanEntitlements,
  PlatformSettingsConfig,
  SaasPlan,
  TenantWorkspace,
  WorkspaceAiPolicy,
  WorkspaceCeiling,
  WorkspaceSubscription,
} from "./saas-types";
import type { AiProvider, WorkspaceSettings } from "./workspace-settings";

export const DEFAULT_PLAN_ENTITLEMENTS: PlanEntitlements = {
  projects: true,
  tasks: true,
  team: true,
  salesCrm: true,
  testing: true,
  githubIntegration: true,
  calendar: true,
  timeline: true,
  reports: true,
  documents: true,
  notes: true,
  notifications: true,
  aiAssistant: true,
  voiceAssistant: true,
  callAgent: true,
  advancedCustomization: true,
  customRoles: true,
  automations: true,
  aiPlatformApi: true,
  aiCompanyApi: true,
  aiPersonalApi: true,
  attachments: true,
  allowedAiProviders: ["gemini", "openai", "openrouter"],
  allowedAiModels: [],
  restrictedAiTools: [],
};

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettingsConfig = {
  brandingDefaults: {
    platformName: "Askivo",
    logoUrl: "",
    primaryColor: "#008080",
    themeMode: "light",
    defaultLanguage: "en",
    defaultTimezone: "UTC",
  },
  defaults: {
    defaultPlanId: "free",
    trialDays: 14,
    defaultThemeTemplateId: "askivo-cream",
    defaultModules: {
      projects: true,
      tasks: true,
      team: true,
      calendar: true,
      documents: true,
      notes: true,
      notifications: true,
      aiAssistant: true,
    },
  },
  ai: {
    globalAiEnabled: true,
    defaultProvider: "gemini",
    defaultModel: "gemini-2.5-flash",
    fallbackProvider: "openrouter",
    fallbackModel: "openrouter/free",
    allowedProviders: ["gemini", "openai", "openrouter"],
    allowedModels: [],
    allowCompanyApi: true,
    allowPersonalApi: true,
    allowVoiceAssistant: true,
    allowCallAgent: true,
    allowAttachments: true,
    restrictedTools: [],
    globalMonthlyRequestCap: 1000000,
  },
  policies: {
    allowSelfServeWorkspaces: false,
    requireInviteOnlySignup: true,
    invitationExpiryHours: 168,
    enforceMfaForSuperAdmins: false,
    requireSupportAccessReason: true,
    supportAccessMaxMinutes: 60,
    dataRetentionDays: 365,
    maintenanceMode: false,
    maintenanceMessage:
      "Askivo is undergoing scheduled platform maintenance. Please check back shortly.",
    announcementEnabled: false,
    announcementText: "",
    announcementTone: "teal",
  },
  supportedLanguages: ["en", "es", "fr", "de"],
  supportedTimezones: [
    "UTC",
    "America/New_York",
    "America/Los_Angeles",
    "Europe/London",
    "Europe/Berlin",
    "Asia/Kolkata",
    "Asia/Dubai",
    "Asia/Singapore",
  ],
};

export function mergePlatformSettings(raw: unknown): PlatformSettingsConfig {
  const input = (raw && typeof raw === "object" ? raw : {}) as Partial<PlatformSettingsConfig>;
  return {
    brandingDefaults: {
      ...DEFAULT_PLATFORM_SETTINGS.brandingDefaults,
      ...(input.brandingDefaults || {}),
    },
    defaults: {
      ...DEFAULT_PLATFORM_SETTINGS.defaults,
      ...(input.defaults || {}),
      defaultModules: {
        ...DEFAULT_PLATFORM_SETTINGS.defaults.defaultModules,
        ...(input.defaults?.defaultModules || {}),
      },
    },
    ai: {
      ...DEFAULT_PLATFORM_SETTINGS.ai,
      ...(input.ai || {}),
    },
    policies: {
      ...DEFAULT_PLATFORM_SETTINGS.policies,
      ...(input.policies || {}),
    },
    supportedLanguages:
      Array.isArray(input.supportedLanguages) && input.supportedLanguages.length
        ? input.supportedLanguages
        : DEFAULT_PLATFORM_SETTINGS.supportedLanguages,
    supportedTimezones:
      Array.isArray(input.supportedTimezones) && input.supportedTimezones.length
        ? input.supportedTimezones
        : DEFAULT_PLATFORM_SETTINGS.supportedTimezones,
    ...(Array.isArray(input.platformMcpTokens)
      ? { platformMcpTokens: input.platformMcpTokens }
      : {}),
  };
}

/**
 * Computes the maximum ceiling allowed for a company workspace based on:
 * Platform Global Settings -> SaaS Plan -> Workspace Platform Overrides -> Subscription State.
 * A Company Admin can restrict further, never exceed this ceiling.
 */
export function resolveWorkspaceCeiling(params: {
  platformSettings?: PlatformSettingsConfig | null;
  plan?: SaasPlan | null;
  workspace?: TenantWorkspace | null;
  subscription?: WorkspaceSubscription | null;
}): WorkspaceCeiling {
  const ps = params.platformSettings || DEFAULT_PLATFORM_SETTINGS;
  const planEnt = params.plan?.entitlements || DEFAULT_PLAN_ENTITLEMENTS;
  const wsOv = params.workspace?.featureOverrides || {};
  const sub = params.subscription;
  const wsStatus = params.workspace?.status || "active";

  const workspaceActive = wsStatus === "active" || wsStatus === "trial";
  const subscriptionActive = !sub || sub.status === "active" || sub.status === "trialing" || sub.status === "past_due";
  const readOnlyDueToSubscription = !!sub && (sub.status === "expired" || sub.status === "canceled");

  const boolFlag = (key: keyof PlanEntitlements, platformMax = true): boolean => {
    if (!platformMax) return false;
    const planVal = planEnt[key] !== false;
    const overrideVal = wsOv[key];
    if (typeof overrideVal === "boolean") return overrideVal && platformMax;
    return planVal;
  };

  const allowedProviders = (
    params.workspace?.aiPolicy?.allowedProviders &&
    params.workspace.aiPolicy.allowedProviders.length > 0
      ? params.workspace.aiPolicy.allowedProviders
      : ps.ai.allowedProviders
  ).filter((p) => ps.ai.allowedProviders.includes(p));

  const entitlements: PlanEntitlements = {
    projects: boolFlag("projects"),
    tasks: boolFlag("tasks"),
    team: boolFlag("team"),
    salesCrm: boolFlag("salesCrm"),
    testing: boolFlag("testing"),
    githubIntegration: boolFlag("githubIntegration"),
    calendar: boolFlag("calendar"),
    timeline: boolFlag("timeline"),
    reports: boolFlag("reports"),
    documents: boolFlag("documents"),
    notes: boolFlag("notes"),
    notifications: boolFlag("notifications"),
    aiAssistant: boolFlag("aiAssistant", ps.ai.globalAiEnabled) && subscriptionActive && workspaceActive,
    voiceAssistant: boolFlag("voiceAssistant", ps.ai.globalAiEnabled && ps.ai.allowVoiceAssistant) && subscriptionActive,
    callAgent: boolFlag("callAgent", ps.ai.globalAiEnabled && ps.ai.allowCallAgent) && subscriptionActive,
    advancedCustomization: boolFlag("advancedCustomization"),
    customRoles: boolFlag("customRoles"),
    automations: boolFlag("automations"),
    aiPlatformApi: boolFlag("aiPlatformApi", ps.ai.globalAiEnabled) && subscriptionActive,
    aiCompanyApi: boolFlag("aiCompanyApi", ps.ai.globalAiEnabled && ps.ai.allowCompanyApi) && subscriptionActive,
    aiPersonalApi: boolFlag("aiPersonalApi", ps.ai.globalAiEnabled && ps.ai.allowPersonalApi) && subscriptionActive,
    attachments: boolFlag("attachments", ps.ai.allowAttachments),
    allowedAiProviders: allowedProviders,
    allowedAiModels:
      params.workspace?.aiPolicy?.allowedModels?.length
        ? params.workspace.aiPolicy.allowedModels
        : ps.ai.allowedModels,
    restrictedAiTools: Array.from(
      new Set([
        ...(ps.ai.restrictedTools || []),
        ...(planEnt.restrictedAiTools || []),
        ...(params.workspace?.aiPolicy?.restrictedTools || []),
      ]),
    ),
  };

  const lov = params.workspace?.limitOverrides || {};
  const limits = {
    maxMembers: lov.maxMembers ?? params.plan?.maxMembers ?? 50,
    maxProjects: lov.maxProjects ?? params.plan?.maxProjects ?? 100,
    maxStorageMb: lov.maxStorageMb ?? params.plan?.maxStorageMb ?? 10240,
    monthlyAiRequests: lov.monthlyAiRequests ?? params.plan?.monthlyAiRequests ?? 5000,
    monthlyAiTokens: lov.monthlyAiTokens ?? params.plan?.monthlyAiTokens ?? 8000000,
    aiSpendLimitCents: lov.aiSpendLimitCents ?? params.plan?.aiSpendLimitCents ?? 5000,
  };

  const rawAi = params.workspace?.aiPolicy || {};
  let mode = rawAi.mode || (entitlements.aiPlatformApi ? "hybrid" : entitlements.aiPersonalApi ? "personal_api" : "disabled");
  if (!entitlements.aiAssistant) mode = "disabled";
  else if (mode === "platform_api" && !entitlements.aiPlatformApi) {
    mode = entitlements.aiCompanyApi ? "company_api" : entitlements.aiPersonalApi ? "personal_api" : "disabled";
  } else if (mode === "company_api" && !entitlements.aiCompanyApi) {
    mode = entitlements.aiPersonalApi ? "personal_api" : "disabled";
  } else if (mode === "personal_api" && !entitlements.aiPersonalApi) {
    mode = entitlements.aiCompanyApi ? "company_api" : entitlements.aiPlatformApi ? "platform_api" : "disabled";
  }

  const resolvedDefaultProvider = rawAi.defaultProvider || ps.ai.defaultProvider;
  const resolvedDefaultModel = rawAi.defaultModel || ps.ai.defaultModel;
  const resolvedFallbackProvider = rawAi.fallbackProvider || ps.ai.fallbackProvider;
  const resolvedFallbackModel = rawAi.fallbackModel || ps.ai.fallbackModel;

  const aiPolicy: WorkspaceAiPolicy = {
    mode,
    allowCompanyApi: entitlements.aiCompanyApi && rawAi.allowCompanyApi !== false,
    allowPersonalApi: entitlements.aiPersonalApi && rawAi.allowPersonalApi !== false,
    allowedProviders,
    allowedModels: entitlements.allowedAiModels || [],
    voiceAssistant: entitlements.voiceAssistant && rawAi.voiceAssistant !== false,
    callAgent: entitlements.callAgent && rawAi.callAgent !== false,
    attachments: entitlements.attachments && rawAi.attachments !== false,
    restrictedTools: entitlements.restrictedAiTools || [],
    ...(resolvedDefaultProvider ? { defaultProvider: resolvedDefaultProvider } : {}),
    ...(resolvedDefaultModel ? { defaultModel: resolvedDefaultModel } : {}),
    ...(resolvedFallbackProvider ? { fallbackProvider: resolvedFallbackProvider } : {}),
    ...(resolvedFallbackModel ? { fallbackModel: resolvedFallbackModel } : {}),
  };

  return {
    entitlements,
    limits,
    aiPolicy,
    subscriptionActive,
    workspaceActive,
    readOnlyDueToSubscription,
  };
}

export const ROUTE_TO_MODULE: Array<{ prefix: string; module: ModuleKey; navId: string }> = [
  { prefix: "/ai", module: "aiAssistant", navId: "ai" },
  { prefix: "/tasks", module: "tasks", navId: "tasks" },
  { prefix: "/projects", module: "projects", navId: "projects" },
  { prefix: "/sales", module: "salesCrm", navId: "sales" },
  { prefix: "/testing", module: "testing", navId: "testing" },
  { prefix: "/beacon", module: "testing", navId: "testing" },
  { prefix: "/team", module: "team", navId: "team" },
  { prefix: "/calendar", module: "calendar", navId: "calendar" },
  { prefix: "/timeline", module: "timeline", navId: "timeline" },
  { prefix: "/reports", module: "reports", navId: "reports" },
  { prefix: "/documents", module: "documents", navId: "documents" },
  { prefix: "/notes", module: "notes", navId: "notes" },
  { prefix: "/notifications", module: "notifications", navId: "notifications" },
];

export function isModuleEnabledBySettings(
  moduleKey: ModuleKey,
  settings: WorkspaceSettings,
  ceiling?: WorkspaceCeiling | null,
): boolean {
  if (ceiling && ceiling.entitlements[moduleKey] === false) {
    return false;
  }
  switch (moduleKey) {
    case "salesCrm":
      return settings.features.salesCrm !== false;
    case "testing":
      return settings.features.beacon !== false && settings.testing?.enabled !== false;
    case "projects":
      return settings.features.projects !== false;
    case "tasks":
      return settings.features.tasks !== false;
    case "team":
      return settings.features.team !== false;
    case "calendar":
      return settings.features.calendar !== false;
    case "timeline":
      return settings.features.timeline !== false;
    case "reports":
      return settings.features.reports !== false;
    case "documents":
      return settings.features.documents !== false;
    case "notes":
      return settings.features.notes !== false;
    case "notifications":
      return settings.features.notifications !== false;
    case "aiAssistant":
      return settings.features.aiAssistant !== false && settings.ai.enabled !== false;
    case "voiceAssistant":
      return settings.ai.voiceAssistantEnabled !== false;
    case "callAgent":
      return settings.ai.callAgentEnabled !== false;
    default:
      return true;
  }
}

export function canMemberAccessRoute(params: {
  pathname: string;
  role: Role | null;
  memberId: string | null;
  settings: WorkspaceSettings;
  ceiling?: WorkspaceCeiling | null;
  isSupportAccess?: boolean;
}): { allowed: boolean; reason?: string } {
  const { pathname, role, memberId, settings, ceiling, isSupportAccess } = params;

  if (pathname.startsWith("/customize")) {
    if (role !== "admin" && !isSupportAccess) {
      return { allowed: false, reason: "Only Company Administrators can access Customize Workspace." };
    }
    return { allowed: true };
  }

  if (pathname === "/" || pathname.startsWith("/settings")) {
    return { allowed: true };
  }

  const match = ROUTE_TO_MODULE.find(
    (entry) => pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`),
  );
  if (!match) return { allowed: true };

  if (ceiling && ceiling.entitlements[match.module] === false) {
    return {
      allowed: false,
      reason: `This module is not enabled on your company's current plan or platform configuration.`,
    };
  }

  if (!isModuleEnabledBySettings(match.module, settings, ceiling)) {
    return {
      allowed: false,
      reason: `This module has been disabled by your Company Administrator.`,
    };
  }

  // Super Admin support access mode is read-only/advisory for viewing workspace structure unless needed
  if (isSupportAccess) return { allowed: true };

  const effectiveRole: Role = role || "member";
  const navItem = settings.navigation.items.find(
    (item) =>
      item.id === match.navId ||
      (match.navId === "testing" && item.id === "beacon") ||
      item.path === match.prefix,
  );
  if (navItem) {
    if (!navItem.enabled) {
      return { allowed: false, reason: `${navItem.label} is disabled in workspace navigation.` };
    }
    if (navItem.rolesAllowed && !navItem.rolesAllowed.includes(effectiveRole)) {
      return { allowed: false, reason: `Your role (${effectiveRole}) does not have access to ${navItem.label}.` };
    }
    if (memberId && navItem.hiddenMemberIds?.includes(memberId)) {
      return { allowed: false, reason: `Access to ${navItem.label} is restricted for your account.` };
    }
  }

  const roleDefaults = settings.permissions.roleDefaults[effectiveRole];
  if (roleDefaults?.pages?.[match.navId] === false) {
    return { allowed: false, reason: `Page access is disabled for ${effectiveRole} accounts.` };
  }

  if (memberId) {
    const ov = settings.permissions.memberOverrides[memberId];
    if (ov?.pages?.[match.navId] === false) {
      return { allowed: false, reason: `Your Company Administrator restricted access to this module.` };
    }
    if (match.module === "salesCrm" && (ov?.canAccessCrm === false || ov?.features?.["salesCrm"] === false)) {
      return { allowed: false, reason: `Sales CRM access is disabled for your member profile.` };
    }
    if (match.module === "reports" && (ov?.canAccessReports === false || ov?.features?.["reports"] === false)) {
      return { allowed: false, reason: `Reports & Analytics access is disabled for your member profile.` };
    }
    if (match.module === "aiAssistant" && ov?.aiAccess === false) {
      return { allowed: false, reason: `Askivo AI access is disabled for your member profile.` };
    }
  }

  return { allowed: true };
}

export function isProviderAllowed(
  provider: AiProvider,
  ceiling?: WorkspaceCeiling | null,
): boolean {
  if (!ceiling) return true;
  if (ceiling.entitlements.aiAssistant === false) return false;
  if (!ceiling.aiPolicy.allowedProviders.length) return true;
  return ceiling.aiPolicy.allowedProviders.includes(provider);
}
