// Client hook for loading, updating, previewing, and applying per-workspace Settings.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  DEFAULT_WORKSPACE_SETTINGS,
  applyThemeToDom,
  type AuditLogEntry,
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
import { useStore } from "./store";
import type { ModuleKey } from "./saas-types";

const LOCAL_STORAGE_PREFIX = "askivo_workspace_settings_v2_";

function storageKey(workspaceId: string): string {
  return `${LOCAL_STORAGE_PREFIX}${workspaceId}`;
}

export function useWorkspaceSettings() {
  const qc = useQueryClient();
  const store = useStore();
  const wsId = store?.state?.workspaceId || "ws-default";
  const activeWs = store?.state?.activeWorkspace ?? null;
  const ceiling = store?.state?.ceiling ?? null;

  const fetchSettings = useServerFn(getWorkspaceSettingsFn);
  const saveSettings = useServerFn(saveWorkspaceSettingsFn);
  const resetSettings = useServerFn(resetWorkspaceSettingsFn);
  const testAiConnection = useServerFn(testSharedAiConnectionFn);

  const { data: serverSettings, isLoading } = useQuery({
    queryKey: ["workspace_settings", wsId],
    queryFn: async () => {
      try {
        const res = await fetchSettings({ data: { workspaceId: wsId } });
        if (res && res.version) {
          if (typeof window !== "undefined") {
            try {
              localStorage.setItem(storageKey(wsId), JSON.stringify(res));
            } catch {
              // ignore quota errors
            }
          }
          return res;
        }
      } catch {
        // Fallback to scoped local storage if offline
      }
      if (typeof window !== "undefined") {
        try {
          const cached = localStorage.getItem(storageKey(wsId));
          if (cached) return JSON.parse(cached) as WorkspaceSettings;
        } catch {
          // ignore
        }
      }
      return DEFAULT_WORKSPACE_SETTINGS;
    },
    staleTime: 30000,
  });

  const baseSettings = useMemo(() => {
    const raw = serverSettings || DEFAULT_WORKSPACE_SETTINGS;
    // Reflect tenant company name/logo from workspace record when custom branding is still default
    const useCompanyName =
      activeWs?.companyName &&
        (!raw.branding.name || raw.branding.name === DEFAULT_WORKSPACE_SETTINGS.branding.name)
        ? activeWs.companyName
        : raw.branding.name;
    const useLogo = raw.branding.logoUrl || activeWs?.logoUrl || "";
    const merged: WorkspaceSettings = {
      ...raw,
      branding: {
        ...raw.branding,
        name: useCompanyName,
        logoUrl: useLogo,
      },
    };
    if (!ceiling) return merged;
    const e = ceiling.entitlements;
    return {
      ...merged,
      features: {
        ...merged.features,
        projects: merged.features.projects && e.projects,
        tasks: merged.features.tasks && e.tasks,
        team: merged.features.team && e.team,
        salesCrm: merged.features.salesCrm && e.salesCrm,
        beacon: merged.features.beacon && e.testing,
        calendar: merged.features.calendar && e.calendar,
        timeline: merged.features.timeline && e.timeline,
        reports: merged.features.reports && e.reports,
        documents: merged.features.documents && e.documents,
        notes: merged.features.notes && e.notes,
        notifications: merged.features.notifications && e.notifications,
        aiAssistant: merged.features.aiAssistant && e.aiAssistant,
      },
      testing: {
        ...merged.testing!,
        enabled: (merged.testing?.enabled ?? true) && e.testing,
        allowGithubSync: (merged.testing?.allowGithubSync ?? true) && e.githubIntegration,
        enableAiReporting: (merged.testing?.enableAiReporting ?? true) && e.aiAssistant,
      },
      ai: {
        ...merged.ai,
        enabled: merged.ai.enabled && e.aiAssistant,
        voiceAssistantEnabled: merged.ai.voiceAssistantEnabled && ceiling.aiPolicy.voiceAssistant,
        callAgentEnabled: merged.ai.callAgentEnabled && ceiling.aiPolicy.callAgent,
        attachmentProcessingEnabled:
          merged.ai.attachmentProcessingEnabled && ceiling.aiPolicy.attachments,
      },
    };
  }, [serverSettings, activeWs, ceiling]);

  const [draftSettings, setDraftSettings] = useState<WorkspaceSettings>(baseSettings);
  const [newSharedApiKey, setNewSharedApiKey] = useState<string>("");
  const [previewRole, setPreviewRole] = useState<Role | "actual">("actual");
  const [previewMemberId, setPreviewMemberId] = useState<string | "all">("all");
  const lastBaseJsonRef = useRef<string>(JSON.stringify(baseSettings));
  const lastWsIdRef = useRef<string>(wsId);

  useEffect(() => {
    const nextBaseJson = JSON.stringify(baseSettings);
    const wsChanged = lastWsIdRef.current !== wsId;
    setDraftSettings((prevDraft) => {
      const prevDraftJson = JSON.stringify(prevDraft);
      if (wsChanged || prevDraftJson === lastBaseJsonRef.current) {
        applyThemeToDom(baseSettings.branding);
        return baseSettings;
      }
      return prevDraft;
    });
    lastBaseJsonRef.current = nextBaseJson;
    lastWsIdRef.current = wsId;
  }, [baseSettings, wsId]);

  const hasUnsavedChanges = useMemo(() => {
    return (
      JSON.stringify(draftSettings) !== JSON.stringify(baseSettings) ||
      newSharedApiKey.length > 0
    );
  }, [draftSettings, baseSettings, newSharedApiKey]);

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

  const saveMutation = useMutation({
    mutationFn: async (sectionChanged?: AuditLogEntry["section"]) => {
      return await saveSettings({
        data: {
          workspaceId: wsId,
          settings: draftSettings,
          newApiKey: newSharedApiKey ? newSharedApiKey.trim() : undefined,
          sectionChanged,
        },
      });
    },
    onSuccess: (res) => {
      const next = res.settings;
      qc.setQueryData(["workspace_settings", wsId], next);
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem(storageKey(wsId), JSON.stringify(next));
        } catch {
          // ignore
        }
      }
      setDraftSettings(next);
      setNewSharedApiKey("");
      applyThemeToDom(next.branding);
      toast.success("Workspace customization saved successfully!");
    },
    onError: (err: Error) => {
      toast.error(`Save failed: ${err.message || "Could not save customizations."}`);
    },
  });

  const resetToDefaultsMutation = useMutation({
    mutationFn: async () => {
      return await resetSettings({ data: { workspaceId: wsId } });
    },
    onSuccess: (res) => {
      const next = res.settings;
      qc.setQueryData(["workspace_settings", wsId], next);
      setDraftSettings(next);
      setNewSharedApiKey("");
      applyThemeToDom(next.branding);
      toast.success("Workspace restored to default configuration.");
    },
    onError: (err: Error) => {
      toast.error(`Reset failed: ${err.message || "Could not reset configuration."}`);
    },
  });

  const getVisibleNavigation = useCallback(
    (
      role: Role,
      memberId?: string,
      settingsToUse: WorkspaceSettings = baseSettings,
    ): WorkspaceNavigationItem[] => {
      const activeRole = previewRole !== "actual" ? previewRole : role;
      const activeMember = previewMemberId !== "all" ? previewMemberId : memberId;

      return [...settingsToUse.navigation.items]
        .filter((item) => {
          if (!item.enabled) return false;
          const featureKey =
            item.id === "sales" ? "salesCrm" : item.id === "ai" ? "aiAssistant" : item.id;
          const moduleKey: ModuleKey | null =
            item.id === "beacon" || item.id === "testing"
              ? "testing"
              : featureKey in settingsToUse.features
                ? (featureKey as ModuleKey)
                : null;

          // 1. Platform Ceiling enforcement (Super Admin plan + workspace overrides)
          if (ceiling && moduleKey && ceiling.entitlements[moduleKey] === false) {
            return false;
          }

          // 2. Company Admin feature toggle check
          if (
            featureKey in settingsToUse.features &&
            !settingsToUse.features[featureKey as keyof typeof settingsToUse.features]
          ) {
            return false;
          }

          if (item.rolesAllowed && !item.rolesAllowed.includes(activeRole)) {
            return false;
          }
          if (activeMember && item.hiddenMemberIds?.includes(activeMember)) {
            return false;
          }
          const memberOverride = activeMember
            ? settingsToUse.permissions?.memberOverrides?.[activeMember]
            : undefined;
          if (memberOverride) {
            if (memberOverride.pages?.[item.id] === false) return false;
            if (item.id === "ai" && memberOverride.aiAccess === false) return false;
            if (memberOverride.features?.[featureKey] === false) return false;
            if (memberOverride.pages?.[item.id] === true) return true;
          }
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
    [baseSettings, ceiling, previewRole, previewMemberId],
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
    save: (section?: AuditLogEntry["section"]) => saveMutation.mutate(section),
    isSaving: saveMutation.isPending,
    resetToDefaults: () => resetToDefaultsMutation.mutate(),
    isResetting: resetToDefaultsMutation.isPending,
    testConnection: async (provider: "gemini" | "openai" | "openrouter", model: string, apiKey?: string) => {
      return await testAiConnection({
        data: { workspaceId: wsId, provider, model, apiKey },
      });
    },
    getVisibleNavigation,
  };
}
