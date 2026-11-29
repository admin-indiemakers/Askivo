import { describe, expect, it } from "vitest";
import {
  DEFAULT_WORKSPACE_SETTINGS,
  DEFAULT_NAVIGATION_ITEMS,
  DEFAULT_ROLE_PERMISSIONS,
  AI_TOOL_CATEGORIES,
  WORKSPACE_THEME_TEMPLATES,
  type WorkspaceSettings,
} from "@/lib/workspace-settings";
import {
  encryptSharedApiKey,
  decryptSharedApiKey,
  saveWorkspaceSettingsServer,
  loadWorkspaceSettingsServer,
} from "@/lib/workspace-settings.server";

describe("Workspace Customization System", () => {
  it("provides comprehensive default workspace settings", () => {
    expect(DEFAULT_WORKSPACE_SETTINGS.version).toBe(1);
    expect(DEFAULT_WORKSPACE_SETTINGS.branding.name).toBe("Askivo AI Workspace");
    expect(DEFAULT_WORKSPACE_SETTINGS.branding.primaryColor).toBe("#008080");
    // Verify default Askivo UI design system properties
    expect(DEFAULT_WORKSPACE_SETTINGS.branding.sidebarBackgroundColor).toBe("#FAF6EE");
    expect(DEFAULT_WORKSPACE_SETTINGS.branding.buttonColor).toBe("#008080");
    expect(DEFAULT_WORKSPACE_SETTINGS.branding.buttonRadius).toBe("full");
    expect(DEFAULT_WORKSPACE_SETTINGS.branding.fontFamily).toBe("plus-jakarta");
    expect(DEFAULT_WORKSPACE_SETTINGS.branding.fontSize).toBe("md");
    expect(DEFAULT_WORKSPACE_SETTINGS.branding.cardBackgroundColor).toBe("#FFFFFF");
    expect(DEFAULT_WORKSPACE_SETTINGS.branding.cardBorderColor).toBe("#E9E4DC");
    expect(DEFAULT_WORKSPACE_SETTINGS.branding.borderRadius).toBe("xl");
    expect(DEFAULT_WORKSPACE_SETTINGS.branding.tabStyle).toBe("pill");
    expect(DEFAULT_WORKSPACE_SETTINGS.branding.fontColor).toBe("#111111");
    expect(DEFAULT_WORKSPACE_SETTINGS.branding.mutedFontColor).toBe("#666666");
    expect(DEFAULT_WORKSPACE_SETTINGS.branding.tabColor).toBe("#FAF6EE");
    expect(DEFAULT_WORKSPACE_SETTINGS.branding.tabContainerColor).toBe("#FFFFFF");
    expect(DEFAULT_WORKSPACE_SETTINGS.branding.themeMode).toBe("light");
    expect(WORKSPACE_THEME_TEMPLATES).toHaveLength(8);
    expect(DEFAULT_WORKSPACE_SETTINGS.navigation.items.length).toBeGreaterThanOrEqual(14);
    expect(DEFAULT_WORKSPACE_SETTINGS.features.projects).toBe(true);
    expect(DEFAULT_WORKSPACE_SETTINGS.features.salesCrm).toBe(true);
    expect(DEFAULT_WORKSPACE_SETTINGS.features.beacon).toBe(true);
    expect(DEFAULT_WORKSPACE_SETTINGS.ai.enabled).toBe(true);
    expect(DEFAULT_WORKSPACE_SETTINGS.apiManagement.mode).toBe("hybrid");
  });

  it("safely encrypts and decrypts shared workspace AI API keys using AES-256-GCM", () => {
    const rawKey = "AIzaSyTestApiKeyForAskivoWorkspace987654321";
    const encrypted = encryptSharedApiKey(rawKey);

    expect(encrypted).not.toBe(rawKey);
    expect(encrypted.startsWith("v1:")).toBe(true);
    expect(encrypted.split(":").length).toBe(4);

    const decrypted = decryptSharedApiKey(encrypted);
    expect(decrypted).toBe(rawKey);
  });

  it("gracefully handles invalid encrypted payloads without throwing", () => {
    expect(decryptSharedApiKey("")).toBe("");
    expect(decryptSharedApiKey("invalid:payload")).toBe("");
    expect(decryptSharedApiKey("v1:deadbeef:badtag:corruptedcontent")).toBe("");
  });

  it("records audit logs and increments version when settings are saved", async () => {
    const current = await loadWorkspaceSettingsServer();
    const modified: WorkspaceSettings = {
      ...current.settings,
      branding: {
        ...current.settings.branding,
        name: "Acme Enterprises AI",
        primaryColor: "#059669",
      },
    };

    const saved = await saveWorkspaceSettingsServer(
      modified,
      "AIzaSyNewTestKey123",
      {
        id: "admin-user-id",
        name: "Admin Alice",
        email: "alice@acme.com",
      },
      "branding",
    );

    expect(saved.version).toBeGreaterThan(current.settings.version);
    expect(saved.branding.name).toBe("Acme Enterprises AI");
    expect(saved.apiManagement.hasSharedKey).toBe(true);
    expect(saved.apiManagement.sharedKeyMasked).toBe("••••••••••••y123");
    expect(saved.auditLogs.length).toBeGreaterThan(0);
    expect(saved.auditLogs[0].actorName).toBe("Admin Alice");
    expect(saved.auditLogs[0].section).toBe("branding");
  });

  it("enforces default role permission boundaries", () => {
    expect(DEFAULT_ROLE_PERMISSIONS.admin.projects.delete).toBe(true);
    expect(DEFAULT_ROLE_PERMISSIONS.admin.team.changeRoles).toBe(true);

    expect(DEFAULT_ROLE_PERMISSIONS.manager.projects.create).toBe(true);
    expect(DEFAULT_ROLE_PERMISSIONS.manager.projects.delete).toBe(false);
    expect(DEFAULT_ROLE_PERMISSIONS.manager.team.changeRoles).toBe(false);

    expect(DEFAULT_ROLE_PERMISSIONS.member.projects.create).toBe(false);
    expect(DEFAULT_ROLE_PERMISSIONS.member.projects.delete).toBe(false);
    expect(DEFAULT_ROLE_PERMISSIONS.member.tasks.assignOthers).toBe(false);
  });

  it("organizes all 29 AI tools into exactly 6 functional categories with active defaults", () => {
    expect(AI_TOOL_CATEGORIES).toHaveLength(6);
    const categoryIds = AI_TOOL_CATEGORIES.map((c) => c.id);
    expect(categoryIds).toEqual([
      "teamManagement",
      "projectsPlanning",
      "taskManagement",
      "salesCrm",
      "calendarScheduling",
      "systemNavigation",
    ]);

    const allToolIds = AI_TOOL_CATEGORIES.flatMap((c) => c.tools.map((t) => t.id));
    expect(allToolIds).toHaveLength(29);

    // Ensure all 29 tools exist in default workspace settings tools config
    for (const toolId of allToolIds) {
      expect(typeof DEFAULT_WORKSPACE_SETTINGS.ai.tools[toolId]).toBe("boolean");
    }

    // Safety defaults: destructive tools are disabled by default
    expect(DEFAULT_WORKSPACE_SETTINGS.ai.tools.delete_member).toBe(false);
    expect(DEFAULT_WORKSPACE_SETTINGS.ai.tools.remove_hardcoded_data).toBe(false);
    expect(DEFAULT_WORKSPACE_SETTINGS.ai.tools.create_task).toBe(true);
    expect(DEFAULT_WORKSPACE_SETTINGS.ai.tools.list_crm_pipeline).toBe(true);
  });
});
