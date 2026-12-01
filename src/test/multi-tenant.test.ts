import { describe, expect, it } from "vitest";
import {
  DEFAULT_PLAN_ENTITLEMENTS,
  DEFAULT_PLATFORM_SETTINGS,
  canMemberAccessRoute,
  isProviderAllowed,
  resolveWorkspaceCeiling,
} from "@/lib/entitlements";
import { clampSettingsToCeiling } from "@/lib/workspace-settings.server";
import { DEFAULT_WORKSPACE_SETTINGS } from "@/lib/workspace-settings";
import type { SaasPlan, TenantWorkspace, WorkspaceSubscription } from "@/lib/saas-types";

function makePlan(overrides: Partial<SaasPlan> = {}): SaasPlan {
  return {
    id: "starter",
    name: "Starter",
    slug: "starter",
    description: "Starter tier",
    monthlyPriceCents: 2900,
    annualPriceCents: 29000,
    isActive: true,
    isDefault: false,
    sortOrder: 20,
    maxMembers: 15,
    maxProjects: 10,
    maxStorageMb: 2000,
    monthlyAiRequests: 1000,
    monthlyAiTokens: 1000000,
    aiSpendLimitCents: 2500,
    entitlements: {
      ...DEFAULT_PLAN_ENTITLEMENTS,
      salesCrm: false,
      githubIntegration: false,
      aiCompanyApi: false,
    },
    createdAt: "2026-11-30T00:00:00Z",
    updatedAt: "2026-11-30T00:00:00Z",
    ...overrides,
  };
}

function makeWorkspace(overrides: Partial<TenantWorkspace> = {}): TenantWorkspace {
  return {
    id: "ws-asimovs",
    name: "Asimovs Robotics HQ",
    companyName: "Asimovs",
    slug: "asimovs",
    logoUrl: null,
    companyEmail: "ops@asimovs.ai",
    industry: "Robotics",
    description: "",
    country: "US",
    timezone: "UTC",
    status: "active",
    planId: "starter",
    featureOverrides: {},
    limitOverrides: {},
    aiPolicy: {},
    storageUsedBytes: 0,
    lastActivityAt: "2026-11-30T00:00:00Z",
    archivedAt: null,
    suspendedAt: null,
    suspensionReason: "",
    createdBy: "user-sa",
    createdAt: "2026-11-30T00:00:00Z",
    updatedAt: "2026-11-30T00:00:00Z",
    ...overrides,
  };
}

describe("Multi-tenant SaaS entitlements & isolation", () => {
  it("enforces Platform -> Plan -> Workspace hierarchy over Company Admin settings", () => {
    const plan = makePlan();
    const workspace = makeWorkspace({
      featureOverrides: { testing: false },
      limitOverrides: { maxMembers: 8 },
    });
    const platform = {
      ...DEFAULT_PLATFORM_SETTINGS,
      ai: {
        ...DEFAULT_PLATFORM_SETTINGS.ai,
        allowedProviders: ["gemini" as const],
        allowPersonalApi: false,
        restrictedTools: ["remove_hardcoded_data"],
      },
    };

    const ceiling = resolveWorkspaceCeiling({ platformSettings: platform, plan, workspace });
    expect(ceiling.entitlements.salesCrm).toBe(false);
    expect(ceiling.entitlements.testing).toBe(false);
    expect(ceiling.limits.maxMembers).toBe(8);
    expect(ceiling.aiPolicy.allowPersonalApi).toBe(false);
    expect(ceiling.aiPolicy.allowCompanyApi).toBe(false);
    expect(ceiling.aiPolicy.allowedProviders).toEqual(["gemini"]);

    // Even if a Company Admin's settings try to turn CRM, Testing, and Personal API back ON,
    // clampSettingsToCeiling prevents exceeding platform ceiling.
    const unsafeCompanySettings = {
      ...DEFAULT_WORKSPACE_SETTINGS,
      features: { ...DEFAULT_WORKSPACE_SETTINGS.features, salesCrm: true, beacon: true },
      ai: {
        ...DEFAULT_WORKSPACE_SETTINGS.ai,
        allowedProviders: ["gemini" as const, "openai" as const, "openrouter" as const],
      },
    };
    const clamped = clampSettingsToCeiling(unsafeCompanySettings, ceiling);
    expect(clamped.features.salesCrm).toBe(false);
    expect(clamped.features.beacon).toBe(false);
    expect(clamped.testing?.enabled).toBe(false);
    expect(clamped.ai.allowedProviders).toEqual(["gemini"]);
    expect(clamped.ai.tools["remove_hardcoded_data"]).toBe(false);
    expect(clamped.apiManagement.allowPersonalKeysFor).toBe("none");
  });

  it("blocks AI and flags read-only mode when subscription is expired", () => {
    const sub: WorkspaceSubscription = {
      id: "sub-1",
      workspaceId: "ws-asimovs",
      planId: "starter",
      status: "expired",
      billingCycle: "monthly",
      paymentStatus: "overdue",
      trialEndsAt: null,
      startedAt: "2026-10-01T00:00:00Z",
      renewsAt: null,
      canceledAt: null,
      notes: "",
      updatedAt: "2026-11-30T00:00:00Z",
    };

    const ceiling = resolveWorkspaceCeiling({
      platformSettings: DEFAULT_PLATFORM_SETTINGS,
      plan: makePlan({ entitlements: DEFAULT_PLAN_ENTITLEMENTS }),
      workspace: makeWorkspace(),
      subscription: sub,
    });

    expect(ceiling.subscriptionActive).toBe(false);
    expect(ceiling.readOnlyDueToSubscription).toBe(true);
    expect(ceiling.entitlements.aiAssistant).toBe(false);
    expect(isProviderAllowed("gemini", ceiling)).toBe(false);
  });

  it("blocks unauthorized workspace routes based on plan ceiling, member overrides, and roles", () => {
    const ceiling = resolveWorkspaceCeiling({
      platformSettings: DEFAULT_PLATFORM_SETTINGS,
      plan: makePlan({ entitlements: { ...DEFAULT_PLAN_ENTITLEMENTS, salesCrm: false } }),
      workspace: makeWorkspace(),
    });

    // Company Admin cannot access Sales CRM when disabled on plan
    const crmRes = canMemberAccessRoute({
      pathname: "/sales",
      role: "admin",
      memberId: "m-1",
      settings: DEFAULT_WORKSPACE_SETTINGS,
      ceiling,
    });
    expect(crmRes.allowed).toBe(false);

    // Non-admin member cannot access /customize
    const customizeRes = canMemberAccessRoute({
      pathname: "/customize",
      role: "member",
      memberId: "m-2",
      settings: DEFAULT_WORKSPACE_SETTINGS,
      ceiling,
    });
    expect(customizeRes.allowed).toBe(false);

    // Company Admin CAN access /customize
    const customizeAdminRes = canMemberAccessRoute({
      pathname: "/customize",
      role: "admin",
      memberId: "m-1",
      settings: DEFAULT_WORKSPACE_SETTINGS,
      ceiling,
    });
    expect(customizeAdminRes.allowed).toBe(true);

    // Member with explicit override restriction cannot access /reports
    const restrictedSettings = {
      ...DEFAULT_WORKSPACE_SETTINGS,
      permissions: {
        ...DEFAULT_WORKSPACE_SETTINGS.permissions,
        memberOverrides: {
          "m-2": { pages: { reports: false } },
        },
      },
    };
    const reportsRes = canMemberAccessRoute({
      pathname: "/reports",
      role: "member",
      memberId: "m-2",
      settings: restrictedSettings,
      ceiling,
    });
    expect(reportsRes.allowed).toBe(false);
  });
});
