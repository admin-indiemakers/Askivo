// Server-side storage, AES-256-GCM encryption, and admin validation for Workspace Settings.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  DEFAULT_WORKSPACE_SETTINGS,
  type AuditLogEntry,
  type WorkspaceSettings,
} from "./workspace-settings";

type Client = SupabaseClient<Database>;

// In-memory runtime cache for rapid access during requests
let inMemorySettings: WorkspaceSettings | null = null;
let encryptedSharedKey: string | null = null;

const CACHE_DIR = join(process.cwd(), ".output", "workspace-data");
const CACHE_FILE = join(CACHE_DIR, "workspace-settings.json");

function getEncryptionKey(): Buffer {
  const envKey = process.env["BEACON_ENCRYPTION_KEY"];
  if (envKey && /^[a-fA-F0-9]{64}$/.test(envKey)) {
    return Buffer.from(envKey, "hex");
  }
  // Stable derived fallback key from Supabase credentials or application salt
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

export async function requireAdminRole(client: Client, userId: string) {
  const { data, error } = await client
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .maybeSingle();

  if (error || data?.role !== "admin") {
    throw new Error("Access denied. Only workspace administrators can manage workspace customizations.");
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
 * Loads stored settings from memory, persistent cache, or database.
 */
export async function loadWorkspaceSettingsServer(client?: Client): Promise<{
  settings: WorkspaceSettings;
  decryptedKey: string;
}> {
  if (inMemorySettings) {
    return {
      settings: inMemorySettings,
      decryptedKey: encryptedSharedKey ? decryptSharedApiKey(encryptedSharedKey) : "",
    };
  }

  // Attempt reading from local storage cache
  try {
    const file = await fs.readFile(CACHE_FILE, "utf8");
    const parsed = JSON.parse(file) as {
      settings: WorkspaceSettings;
      encryptedKey?: string;
    };
    if (parsed.settings && parsed.settings.version) {
      inMemorySettings = {
        ...DEFAULT_WORKSPACE_SETTINGS,
        ...parsed.settings,
        branding: { ...DEFAULT_WORKSPACE_SETTINGS.branding, ...parsed.settings.branding },
        navigation: { ...DEFAULT_WORKSPACE_SETTINGS.navigation, ...parsed.settings.navigation },
        permissions: { ...DEFAULT_WORKSPACE_SETTINGS.permissions, ...parsed.settings.permissions },
        dashboard: { ...DEFAULT_WORKSPACE_SETTINGS.dashboard, ...parsed.settings.dashboard },
        ai: { ...DEFAULT_WORKSPACE_SETTINGS.ai, ...parsed.settings.ai },
        apiManagement: {
          ...DEFAULT_WORKSPACE_SETTINGS.apiManagement,
          ...parsed.settings.apiManagement,
          hasSharedKey: !!parsed.encryptedKey,
        },
        features: { ...DEFAULT_WORKSPACE_SETTINGS.features, ...parsed.settings.features },
        rules: { ...DEFAULT_WORKSPACE_SETTINGS.rules, ...parsed.settings.rules },
        auditLogs: parsed.settings.auditLogs || DEFAULT_WORKSPACE_SETTINGS.auditLogs,
      };
      encryptedSharedKey = parsed.encryptedKey || null;
      return {
        settings: inMemorySettings,
        decryptedKey: encryptedSharedKey ? decryptSharedApiKey(encryptedSharedKey) : "",
      };
    }
  } catch {
    // If not in cache file, proceed
  }

  // Fallback to default settings
  inMemorySettings = { ...DEFAULT_WORKSPACE_SETTINGS };
  return {
    settings: inMemorySettings,
    decryptedKey: "",
  };
}

/**
 * Persists workspace settings securely with audit log tracking and key encryption.
 */
export async function saveWorkspaceSettingsServer(
  settings: WorkspaceSettings,
  newApiKey?: string,
  actor?: { id: string; name: string; email?: string },
  sectionChanged?: AuditLogEntry["section"],
): Promise<WorkspaceSettings> {
  const current = await loadWorkspaceSettingsServer();

  let nextEncryptedKey = encryptedSharedKey;
  if (typeof newApiKey === "string") {
    if (newApiKey.trim()) {
      nextEncryptedKey = encryptSharedApiKey(newApiKey.trim());
    } else {
      nextEncryptedKey = null;
    }
  }

  // Build audit log entry if an actor made changes
  const now = new Date().toISOString();
  let updatedAuditLogs = [...(settings.auditLogs || current.settings.auditLogs || [])];
  if (actor) {
    const logEntry: AuditLogEntry = {
      id: `audit-${Date.now()}`,
      timestamp: now,
      actorId: actor.id,
      actorName: actor.name,
      actorEmail: actor.email,
      section: sectionChanged || "all",
      description: `Updated workspace ${sectionChanged || "customization"} settings`,
    };
    updatedAuditLogs = [logEntry, ...updatedAuditLogs].slice(0, 50); // Keep last 50 entries
  }

  const updatedSettings: WorkspaceSettings = {
    ...settings,
    version: (settings.version || 1) + 1,
    updatedAt: now,
    updatedBy: actor?.name || settings.updatedBy,
    apiManagement: {
      ...settings.apiManagement,
      hasSharedKey: !!nextEncryptedKey,
      sharedKeyMasked: nextEncryptedKey
        ? `••••••••••••${decryptSharedApiKey(nextEncryptedKey).slice(-4)}`
        : undefined,
    },
    auditLogs: updatedAuditLogs,
  };

  inMemorySettings = updatedSettings;
  encryptedSharedKey = nextEncryptedKey;

  // Persist to disk cache
  try {
    await ensureFileCacheDir();
    await fs.writeFile(
      CACHE_FILE,
      JSON.stringify(
        {
          settings: updatedSettings,
          encryptedKey: nextEncryptedKey,
        },
        null,
        2,
      ),
      "utf8",
    );
  } catch (err) {
    console.warn("Could not write workspace settings cache file:", err);
  }

  return updatedSettings;
}
