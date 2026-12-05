// Server-side per-workspace settings persistence, AES-256-GCM encryption, and hierarchical entitlement enforcement.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import type { WorkspaceCeiling } from "./saas-types";
import {
  DEFAULT_WORKSPACE_SETTINGS,
  type AuditLogEntry,
  type WorkspaceSettings,
} from "./workspace-settings";

type Client = SupabaseClient<Database>;

const workspaceSettingsCache = new Map<string, WorkspaceSettings>();
const workspaceEncryptedKeyCache = new Map<string, string | null>();

const CACHE_DIR = join(process.cwd(), ".output", "workspace-data");

function cacheFileForWorkspace(workspaceId: string): string {
  const safeId = workspaceId.replace(/[^a-zA-Z0-9_-]/g, "_");
  return join(CACHE_DIR, `workspace-settings-${safeId}.json`);
}

function getEncryptionKey(): Buffer {
  const envKey = process.env["BEACON_ENCRYPTION_KEY"] || process.env["WORKSPACE_ENCRYPTION_KEY"];
  if (envKey && /^[a-fA-F0-9]{64}$/.test(envKey)) {
    return Buffer.from(envKey, "hex");
  }
  const seed =
    process.env["SUPABASE_SERVICE_ROLE_KEY"] ||
    process.env["SUPABASE_URL"] ||
    "askivo-default-production-encryption-salt-2026";
  return createHash("sha256").update(seed).digest();
}

export function encryptSharedApiKey(plainText: string): string {
  if (!plainText) return "";
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  return [
    "v1",
    iv.toString("hex"),
    cipher.getAuthTag().toString("hex"),
    encrypted.toString("hex"),
  ].join(":");
}

export function decryptSharedApiKey(encryptedPayload: string): string {
  if (!encryptedPayload) return "";
  try {
    const [version, iv, tag, encrypted] = encryptedPayload.split(":");
    if (version !== "v1" || !iv || !tag || !encrypted) return "";
    const decipher = createDecipheriv(
      "aes-256-gcm",
      getEncryptionKey(),
      Buffer.from(iv, "hex"),
    );
    decipher.setAuthTag(Buffer.from(tag, "hex"));
    return Buffer.concat([
      decipher.update(Buffer.from(encrypted, "hex")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return "";
  }
}

export function mergeWorkspaceSettings(raw: Partial<WorkspaceSettings> | null | undefined): WorkspaceSettings {
  const s = raw || {};
  return {
    ...DEFAULT_WORKSPACE_SETTINGS,
    ...s,
    branding: { ...DEFAULT_WORKSPACE_SETTINGS.branding, ...(s.branding || {}) },
    layout: { ...DEFAULT_WORKSPACE_SETTINGS.layout!, ...(s.layout || {}) },
    navigation: { ...DEFAULT_WORKSPACE_SETTINGS.navigation, ...(s.navigation || {}) },
    permissions: { ...DEFAULT_WORKSPACE_SETTINGS.permissions, ...(s.permissions || {}) },
    dashboard: { ...DEFAULT_WORKSPACE_SETTINGS.dashboard, ...(s.dashboard || {}) },
    ai: { ...DEFAULT_WORKSPACE_SETTINGS.ai, ...(s.ai || {}) },
    apiManagement: {
      ...DEFAULT_WORKSPACE_SETTINGS.apiManagement,
      ...(s.apiManagement || {}),
    },
    features: { ...DEFAULT_WORKSPACE_SETTINGS.features, ...(s.features || {}) },
    testing: { ...DEFAULT_WORKSPACE_SETTINGS.testing!, ...(s.testing || {}) },
    rules: { ...DEFAULT_WORKSPACE_SETTINGS.rules, ...(s.rules || {}) },
    auditLogs: Array.isArray(s.auditLogs) ? s.auditLogs : DEFAULT_WORKSPACE_SETTINGS.auditLogs,
  };
}

/**
 * Clamps company workspace settings against the Super Admin platform ceiling.
 * Company Admins may restrict further, never exceed platform entitlements or policies.
 */
export function clampSettingsToCeiling(
  settings: WorkspaceSettings,
  ceiling?: WorkspaceCeiling | null,
): WorkspaceSettings {
  if (!ceiling) return settings;
  const e = ceiling.entitlements;
  return {
    ...settings,
    features: {
      ...settings.features,
      projects: settings.features.projects && e.projects,
      tasks: settings.features.tasks && e.tasks,
      team: settings.features.team && e.team,
      salesCrm: settings.features.salesCrm && e.salesCrm,
      beacon: settings.features.beacon && e.testing,
      calendar: settings.features.calendar && e.calendar,
      timeline: settings.features.timeline && e.timeline,
      reports: settings.features.reports && e.reports,
      documents: settings.features.documents && e.documents,
      notes: settings.features.notes && e.notes,
      notifications: settings.features.notifications && e.notifications,
      aiAssistant: settings.features.aiAssistant && e.aiAssistant,
    },
    testing: {
      ...settings.testing!,
      enabled: (settings.testing?.enabled ?? true) && e.testing,
      allowGithubSync: (settings.testing?.allowGithubSync ?? true) && e.githubIntegration,
      enableAiReporting: (settings.testing?.enableAiReporting ?? true) && e.aiAssistant,
    },
    ai: {
      ...settings.ai,
      enabled: settings.ai.enabled && e.aiAssistant,
      voiceAssistantEnabled: settings.ai.voiceAssistantEnabled && ceiling.aiPolicy.voiceAssistant,
      callAgentEnabled: settings.ai.callAgentEnabled && ceiling.aiPolicy.callAgent,
      attachmentProcessingEnabled:
        settings.ai.attachmentProcessingEnabled && ceiling.aiPolicy.attachments,
      allowedProviders: (settings.ai.allowedProviders || []).filter((p) =>
        ceiling.aiPolicy.allowedProviders.includes(p),
      ),
      tools: Object.fromEntries(
        Object.entries(settings.ai.tools || {}).map(([toolId, enabled]) => [
          toolId,
          ceiling.aiPolicy.restrictedTools.includes(toolId) ? false : enabled,
        ]),
      ),
    },
    apiManagement: {
      ...settings.apiManagement,
      allowPersonalKeysFor: !ceiling.aiPolicy.allowPersonalApi
        ? "none"
        : settings.apiManagement.allowPersonalKeysFor,
    },
  };
}

export async function requireAdminRole(
  client: Client,
  userId: string,
  workspaceId = "ws-default",
) {
  // Check multi-tenant membership or Super Admin first
  const { data: pa } = await client
    .from("platform_admins")
    .select("role, status")
    .eq("user_id", userId)
    .maybeSingle();
  if (pa?.status === "active" && pa.role === "super_admin") return;

  const { data: wm, error: wmErr } = await client
    .from("workspace_memberships")
    .select("role, status")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!wmErr) {
    if (wm?.status === "active" && wm.role === "admin") return;
    throw new Error(
      "Access denied. Only Company Administrators can manage workspace customizations.",
    );
  }

  // Fallback for pre-migration database
  const { data, error } = await client
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .maybeSingle();

  if (error || data?.role !== "admin") {
    throw new Error(
      "Access denied. Only workspace administrators can manage workspace customizations.",
    );
  }
}

async function ensureFileCacheDir() {
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
  } catch {
    // ignore
  }
}

/**
 * Loads stored settings for a specific workspace from Postgres (with graceful fallback for unit tests / offline).
 */
export async function loadWorkspaceSettingsServer(
  client?: Client,
  workspaceId = "ws-default",
  ceiling?: WorkspaceCeiling | null,
): Promise<{
  settings: WorkspaceSettings;
  decryptedKey: string;
}> {
  if (client) {
    try {
      const [{ data: storeRow, error: storeErr }, { data: secretRow }] = await Promise.all([
        client
          .from("workspace_settings_store")
          .select("settings")
          .eq("workspace_id", workspaceId)
          .maybeSingle(),
        client
          .from("workspace_ai_secrets")
          .select("encrypted_key, masked_key, provider, default_model")
          .eq("workspace_id", workspaceId)
          .maybeSingle(),
      ]);

      if (!storeErr && storeRow?.settings) {
        const merged = mergeWorkspaceSettings(storeRow.settings as unknown as Partial<WorkspaceSettings>);
        const decrypted = secretRow?.encrypted_key ? decryptSharedApiKey(secretRow.encrypted_key) : "";
        const resolvedMaskedKey = secretRow?.masked_key || merged.apiManagement.sharedKeyMasked;
        const hydrated: WorkspaceSettings = {
          ...merged,
          apiManagement: {
            ...merged.apiManagement,
            hasSharedKey: Boolean(secretRow?.encrypted_key) || merged.apiManagement.hasSharedKey,
            ...(resolvedMaskedKey ? { sharedKeyMasked: resolvedMaskedKey } : {}),
          },
        };
        const clamped = clampSettingsToCeiling(hydrated, ceiling);
        workspaceSettingsCache.set(workspaceId, clamped);
        if (secretRow?.encrypted_key) {
          workspaceEncryptedKeyCache.set(workspaceId, secretRow.encrypted_key);
        }
        return { settings: clamped, decryptedKey: decrypted };
      }
    } catch {
      // Fall through cleanly if schema isn't migrated yet
    }
  }

  const mem = workspaceSettingsCache.get(workspaceId);
  if (mem) {
    const enc = workspaceEncryptedKeyCache.get(workspaceId) || null;
    return {
      settings: clampSettingsToCeiling(mem, ceiling),
      decryptedKey: enc ? decryptSharedApiKey(enc) : "",
    };
  }

  // Legacy file cache fallback (isolated per workspaceId)
  try {
    const file = await fs.readFile(cacheFileForWorkspace(workspaceId), "utf8");
    const parsed = JSON.parse(file) as {
      settings: WorkspaceSettings;
      encryptedKey?: string;
    };
    if (parsed.settings && parsed.settings.version) {
      const merged = mergeWorkspaceSettings(parsed.settings);
      const hydrated: WorkspaceSettings = {
        ...merged,
        apiManagement: {
          ...merged.apiManagement,
          hasSharedKey: !!parsed.encryptedKey,
        },
      };
      workspaceSettingsCache.set(workspaceId, hydrated);
      workspaceEncryptedKeyCache.set(workspaceId, parsed.encryptedKey || null);
      return {
        settings: clampSettingsToCeiling(hydrated, ceiling),
        decryptedKey: parsed.encryptedKey ? decryptSharedApiKey(parsed.encryptedKey) : "",
      };
    }
  } catch {
    // ignore missing cache file
  }

  const def = clampSettingsToCeiling({ ...DEFAULT_WORKSPACE_SETTINGS }, ceiling);
  workspaceSettingsCache.set(workspaceId, def);
  return { settings: def, decryptedKey: "" };
}

/**
 * Persists per-workspace customization settings and AES-256-GCM encrypted company AI key.
 */
export async function saveWorkspaceSettingsServer(
  settings: WorkspaceSettings,
  newApiKey?: string,
  actor?: { id: string; name: string; email?: string },
  sectionChanged?: AuditLogEntry["section"],
  client?: Client,
  workspaceId = "ws-default",
  ceiling?: WorkspaceCeiling | null,
): Promise<WorkspaceSettings> {
  const current = await loadWorkspaceSettingsServer(client, workspaceId, ceiling);

  let nextEncryptedKey = workspaceEncryptedKeyCache.get(workspaceId) ?? null;
  if (typeof newApiKey === "string") {
    if (newApiKey.trim()) {
      if (ceiling && !ceiling.aiPolicy.allowCompanyApi) {
        throw new Error(
          "Company API keys are disabled for this workspace by your SaaS plan or platform policy.",
        );
      }
      nextEncryptedKey = encryptSharedApiKey(newApiKey.trim());
    } else {
      nextEncryptedKey = null;
    }
  }

  const now = new Date().toISOString();
  let updatedAuditLogs = [...(settings.auditLogs || current.settings.auditLogs || [])];
  if (actor) {
    const logEntry: AuditLogEntry = {
      id: `audit-${Date.now()}`,
      timestamp: now,
      actorId: actor.id,
      actorName: actor.name,
      ...(actor.email ? { actorEmail: actor.email } : {}),
      section: sectionChanged || "all",
      description: `Updated workspace ${sectionChanged || "customization"} settings`,
    };
    updatedAuditLogs = [logEntry, ...updatedAuditLogs].slice(0, 50);
  }

  const clampedInput = clampSettingsToCeiling(settings, ceiling);
  const masked = nextEncryptedKey
    ? `••••••••••••${decryptSharedApiKey(nextEncryptedKey).slice(-4)}`
    : undefined;

  const resolvedUpdatedBy = actor?.name || settings.updatedBy;
  const updatedSettings: WorkspaceSettings = {
    ...clampedInput,
    version: (settings.version || 1) + 1,
    updatedAt: now,
    ...(resolvedUpdatedBy ? { updatedBy: resolvedUpdatedBy } : {}),
    apiManagement: {
      ...clampedInput.apiManagement,
      hasSharedKey: !!nextEncryptedKey,
      ...(masked ? { sharedKeyMasked: masked } : {}),
    },
    auditLogs: updatedAuditLogs,
  };

  workspaceSettingsCache.set(workspaceId, updatedSettings);
  workspaceEncryptedKeyCache.set(workspaceId, nextEncryptedKey);

  // Persist to Postgres workspace_settings_store & workspace_ai_secrets
  if (client) {
    const isUuid = (val?: string | null): val is string =>
      Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));
    const updatedByUuid = isUuid(actor?.id) ? actor!.id : null;

    const { error: settingsErr } = await client.from("workspace_settings_store").upsert(
      {
        workspace_id: workspaceId,
        settings: updatedSettings as unknown as Json,
        updated_by: updatedByUuid,
      },
      { onConflict: "workspace_id" },
    );
    if (settingsErr) {
      throw new Error(`Failed to save workspace settings: ${settingsErr.message}`);
    }

    if (typeof newApiKey === "string") {
      if (nextEncryptedKey) {
        const { error: secretErr } = await client.from("workspace_ai_secrets").upsert(
          {
            workspace_id: workspaceId,
            provider: updatedSettings.apiManagement.sharedProvider || "gemini",
            default_model: updatedSettings.apiManagement.sharedModel || "gemini-2.5-flash",
            encrypted_key: nextEncryptedKey,
            masked_key: masked || "",
            updated_by: updatedByUuid,
          },
          { onConflict: "workspace_id" },
        );
        if (secretErr) {
          throw new Error(`Failed to save workspace AI key: ${secretErr.message}`);
        }
      } else {
        const { error: delErr } = await client
          .from("workspace_ai_secrets")
          .delete()
          .eq("workspace_id", workspaceId);
        if (delErr) {
          throw new Error(`Failed to clear workspace AI key: ${delErr.message}`);
        }
      }
    }
  }

  // Also cache on disk per workspaceId for non-DB test compatibility
  try {
    await ensureFileCacheDir();
    await fs.writeFile(
      cacheFileForWorkspace(workspaceId),
      JSON.stringify({ settings: updatedSettings, encryptedKey: nextEncryptedKey }, null, 2),
      "utf8",
    );
  } catch {
    // ignore read-only FS
  }

  return updatedSettings;
}
