// TanStack Start server functions for Workspace Settings and API administration.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  DEFAULT_WORKSPACE_SETTINGS,
  type WorkspaceSettings,
} from "./workspace-settings";
import {
  loadWorkspaceSettingsServer,
  requireAdminRole,
  saveWorkspaceSettingsServer,
} from "./workspace-settings.server";

export const getWorkspaceSettingsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // Both members and admins can read resolved workspace settings (e.g. for branding & navigation)
    const { settings } = await loadWorkspaceSettingsServer(context.supabase);
    return settings;
  });

export const saveWorkspaceSettingsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      input as {
        settings: WorkspaceSettings;
        newApiKey?: string;
        sectionChanged?: any;
      },
  )
  .handler(async ({ context, data }) => {
    await requireAdminRole(context.supabase, context.userId);

    // Fetch user profile name for audit log
    const { data: member } = await context.supabase
      .from("members")
      .select("name, email")
      .eq("user_id", context.userId)
      .maybeSingle();

    const actor = {
      id: context.userId,
      name: member?.name || "Workspace Admin",
      email: member?.email || undefined,
    };

    const saved = await saveWorkspaceSettingsServer(
      data.settings,
      data.newApiKey,
      actor,
      data.sectionChanged,
    );

    return { ok: true, settings: saved };
  });

export const testSharedAiConnectionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      input as {
        provider: "gemini" | "openai" | "openrouter";
        model: string;
        apiKey?: string;
      },
  )
  .handler(async ({ context, data }) => {
    await requireAdminRole(context.supabase, context.userId);

    const { decryptedKey } = await loadWorkspaceSettingsServer(context.supabase);
    const keyToUse = data.apiKey?.trim() || decryptedKey;

    if (!keyToUse) {
      throw new Error("No API key provided or currently saved to test.");
    }

    const start = Date.now();

    try {
      if (data.provider === "gemini") {
        const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${keyToUse}`;
        const res = await fetch(url, { method: "GET", headers: { "Content-Type": "application/json" } });
        if (!res.ok) {
          const err = await res.text();
          throw new Error(`Gemini connection rejected (${res.status}): ${err.slice(0, 200)}`);
        }
      } else if (data.provider === "openai") {
        const url = "https://api.openai.com/v1/models";
        const res = await fetch(url, {
          method: "GET",
          headers: { Authorization: `Bearer ${keyToUse}` },
        });
        if (!res.ok) {
          const err = await res.text();
          throw new Error(`OpenAI connection rejected (${res.status}): ${err.slice(0, 200)}`);
        }
      } else if (data.provider === "openrouter") {
        const url = "https://openrouter.ai/api/v1/auth/key";
        const res = await fetch(url, {
          method: "GET",
          headers: { Authorization: `Bearer ${keyToUse}` },
        });
        if (!res.ok) {
          const err = await res.text();
          throw new Error(`OpenRouter connection rejected (${res.status}): ${err.slice(0, 200)}`);
        }
      }
      const latencyMs = Date.now() - start;
      return { ok: true, latencyMs, message: `Successfully connected to ${data.provider} (${latencyMs}ms)` };
    } catch (e) {
      throw new Error((e as Error).message || "Connection test failed.");
    }
  });

export const resetWorkspaceSettingsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdminRole(context.supabase, context.userId);

    const { data: member } = await context.supabase
      .from("members")
      .select("name, email")
      .eq("user_id", context.userId)
      .maybeSingle();

    const actor = {
      id: context.userId,
      name: member?.name || "Workspace Admin",
      email: member?.email || undefined,
    };

    const saved = await saveWorkspaceSettingsServer(
      DEFAULT_WORKSPACE_SETTINGS,
      "",
      actor,
      "all",
    );

    return { ok: true, settings: saved };
  });
