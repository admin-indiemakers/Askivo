// Client hook for loading, updating, previewing, and applying Workspace Settings.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  DEFAULT_WORKSPACE_SETTINGS,
  applyThemeToDom,
  type RolePermissionMatrix,
  type WorkspaceNavigationItem,
  type WorkspaceSettings,
} from "./workspace-settings";
import {
  getWorkspaceSettingsFn,
  resetWorkspaceSettingsFn,
  saveWorkspaceSettingsFn,
  testSharedAiConnectionFn,
} from "./workspace-settings.functions";
import type { Role } from "./db-map";

const LOCAL_STORAGE_KEY = "askivo_workspace_settings_v1";

export function useWorkspaceSettings() {
  const qc = useQueryClient();
  const fetchSettings = useServerFn(getWorkspaceSettingsFn);
  const saveSettings = useServerFn(saveWorkspaceSettingsFn);
  const resetSettings = useServerFn(resetWorkspaceSettingsFn);
  const testAiConnection = useServerFn(testSharedAiConnectionFn);

  // Read initial from server with fallback to localStorage
  const { data: serverSettings, isLoading } = useQuery({
    queryKey: ["workspace_settings"],
    queryFn: async () => {
      try {
        const res = await fetchSettings();
        if (res && res.version) {
          if (typeof window !== "undefined") {
            try {
              localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(res));
            } catch {
              // ignore
            }
          }
          return res;
        }
      } catch {
        // Fallback to local storage if offline
      }
      if (typeof window !== "undefined") {
        try {
          const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
          if (cached) return JSON.parse(cached) as WorkspaceSettings;
        } catch {
          // ignore
        }
      }
      return DEFAULT_WORKSPACE_SETTINGS;
    },
    staleTime: 30000,
  });

  const baseSettings = serverSettings || DEFAULT_WORKSPACE_SETTINGS;

  // Working draft state for the admin Customize Workspace page
  const [draftSettings, setDraftSettings] = useState<WorkspaceSettings>(baseSettings);
  const [newSharedApiKey, setNewSharedApiKey] = useState<string>("");
  const [previewRole, setPreviewRole] = useState<Role | "actual">("actual");
  const [previewMemberId, setPreviewMemberId] = useState<string | "all">("all");

  // Keep draft in sync if serverSettings loaded initially
  useEffect(() => {
    if (serverSettings) {
      setDraftSettings(serverSettings);
      applyThemeToDom(serverSettings.branding);
    }
  }, [serverSettings]);

  // Dirty state detection
  const hasUnsavedChanges = useMemo(() => {
    return (
      JSON.stringify(draftSettings) !== JSON.stringify(baseSettings) ||
      newSharedApiKey.length > 0
    );
  }, [draftSettings, baseSettings, newSharedApiKey]);

  // Apply draft branding in real-time during customization
  const updateDraft = useCallback((updater: (prev: WorkspaceSettings) => WorkspaceSettings) => {
    setDraftSettings((prev) => {
      const next = updater(prev);
      applyThemeToDom(next.branding);
      return next;
    });
  }, []);

  const resetDraftToSaved = useCallback(() => {
    setDraftSettings(baseSettings);
    setNewSharedApiKey("");
    applyThemeToDom(baseSettings.branding);
  }, [baseSettings]);

  // Save mutation
  const saveMutation = useMutation({
    mutationFn: async (sectionChanged?: any) => {
      const res = await saveSettings({
        data: {
          settings: draftSettings,
          newApiKey: newSharedApiKey ? newSharedApiKey.trim() : undefined,
          sectionChanged,
        },
      });
      return res;
    },
    onSuccess: (res) => {
      qc.setQueryData(["workspace_settings"], res.settings);
      setDraftSettings(res.settings);
      setNewSharedApiKey("");
      applyThemeToDom(res.settings.branding);
      toast.success("Workspace customization saved successfully!");
    },
    onError: (err: any) => {
      toast.error(`Save failed: ${err.message || "Could not save customizations."}`);
    },
  });

  // Reset to system defaults mutation
  const resetToDefaultsMutation = useMutation({
    mutationFn: async () => {
      const res = await resetSettings();
      return res;
    },
    onSuccess: (res) => {
      qc.setQueryData(["workspace_settings"], res.settings);
      setDraftSettings(res.settings);
      setNewSharedApiKey("");
      applyThemeToDom(res.settings.branding);
      toast.success("Workspace restored to default configuration.");
    },
    onError: (err: any) => {
      toast.error(`Reset failed: ${err.message || "Could not reset configuration."}`);
    },
  });

  // Calculate filtered navigation items for given role / member
  const getVisibleNavigation = useCallback(
    (role: Role, memberId?: string, settingsToUse: WorkspaceSettings = baseSettings): WorkspaceNavigationItem[] => {
      const activeRole = previewRole !== "actual" ? previewRole : role;
      const activeMember = previewMemberId !== "all" ? previewMemberId : memberId;

      return [...settingsToUse.navigation.items]
        .filter((item) => {
          if (!item.enabled) return false;
          // Feature master toggle check
          const featureKey = item.id === "sales" ? "salesCrm" : item.id === "ai" ? "aiAssistant" : item.id;
          if (
            featureKey in settingsToUse.features &&
            !settingsToUse.features[featureKey as keyof typeof settingsToUse.features]
          ) {
            return false;
          }
          // Role access check
          if (item.rolesAllowed && !item.rolesAllowed.includes(activeRole)) {
            return false;
          }
          // Member hide override
          if (activeMember && item.hiddenMemberIds?.includes(activeMember)) {
            return false;
          }
          // Per-member permission overrides (pages, features, full AI access)
          const memberOverride = activeMember
            ? settingsToUse.permissions?.memberOverrides?.[activeMember]
            : undefined;
          if (memberOverride) {
            if (memberOverride.pages?.[item.id] === false) return false;
            if (item.id === "ai" && memberOverride.aiAccess === false) return false;
            if (memberOverride.features?.[featureKey] === false) return false;
            if (memberOverride.pages?.[item.id] === true) return true;
          }
          // Role permission matrix check
          const roleDefaults = settingsToUse.permissions.roleDefaults[activeRole];
          if (roleDefaults && roleDefaults.pages[item.id] === false) {
            return false;
          }
          return true;
        })
        .map((item) =>
          item.id === "beacon"
            ? {
                ...item,
                label: item.label === "Beacon" ? "Testing" : item.label,
                path: item.path === "/beacon" ? "/testing" : item.path,
                icon: item.icon === "RadioTower" ? "Bug" : item.icon,
              }
            : item,
        )
        .sort((a, b) => a.order - b.order);
    },
    [baseSettings, previewRole, previewMemberId],
  );

  return {
    settings: baseSettings,
    draftSettings,
    updateDraft,
    hasUnsavedChanges,
    resetDraftToSaved,
    newSharedApiKey,
    setNewSharedApiKey,
    previewRole,
    setPreviewRole,
    previewMemberId,
    setPreviewMemberId,
    isLoading,
    save: (section?: any) => saveMutation.mutate(section),
    isSaving: saveMutation.isPending,
    resetToDefaults: () => resetToDefaultsMutation.mutate(),
    isResetting: resetToDefaultsMutation.isPending,
    testConnection: async (provider: "gemini" | "openai" | "openrouter", model: string, apiKey?: string) => {
      return await testAiConnection({
        data: { provider, model, apiKey },
      });
    },
    getVisibleNavigation,
  };
}
