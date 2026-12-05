// TanStack Start server functions for per-workspace Settings and API administration.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  DEFAULT_WORKSPACE_SETTINGS,
  type AuditLogEntry,
  type WorkspaceSettings,
} from "./workspace-settings";

export const getWorkspaceSettingsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => (input || {}) as { workspaceId?: string })
  .handler(async ({ context, data }) => {
    const { loadWorkspaceSettingsServer } = await import("./workspace-settings.server");
    const { resolveWorkspaceAuthorization, isMissingMultiTenantSchema } = await import(
      "./saas.server"
    );

    const workspaceId = data?.workspaceId || "ws-default";
    let ceiling = null;
    try {
      const authz = await resolveWorkspaceAuthorization(
        context.supabase,
        context.userId,
        workspaceId,
      );
      ceiling = authz.ceiling;
    } catch (err) {
      if (!isMissingMultiTenantSchema(err as { message?: string })) {
        // Fallback when pre-migration schema is used
      }
    }

    const { settings } = await loadWorkspaceSettingsServer(context.supabase, workspaceId, ceiling);
    return settings;
  });

export const saveWorkspaceSettingsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      input as {
        workspaceId?: string;
        settings: WorkspaceSettings;
        newApiKey?: string;
        sectionChanged?: AuditLogEntry["section"];
      },
  )
  .handler(async ({ context, data }) => {
    const {
      requireAdminRole,
      saveWorkspaceSettingsServer,
    } = await import("./workspace-settings.server");
    const { getOptionalAdminClient, resolveWorkspaceAuthorization, writePlatformAuditLog } =
      await import("./saas.server");

    const workspaceId = data.workspaceId || "ws-default";
    await requireAdminRole(context.supabase, context.userId, workspaceId);

    let ceiling = null;
    try {
      const authz = await resolveWorkspaceAuthorization(
        context.supabase,
        context.userId,
        workspaceId,
      );
      ceiling = authz.ceiling;
    } catch {
      // Pre-migration fallback
    }

    const { data: member } = await context.supabase
      .from("members")
      .select("id, name, email")
      .eq("workspace_id", workspaceId)
      .eq("user_id", context.userId)
      .maybeSingle();

    const actor = {
      id: context.userId,
      name: member?.name || "Company Admin",
      ...(member?.email ? { email: member.email } : {}),
    };

    const adminDb = (await getOptionalAdminClient()) || context.supabase;
    const updated = await saveWorkspaceSettingsServer(
      data.settings,
      data.newApiKey,
      actor,
      data.sectionChanged,
      adminDb,
      workspaceId,
      ceiling,
    );

    try {
      const nextName = updated.branding.name?.trim();
      await adminDb
        .from("workspaces")
        .update({
          logo_url: updated.branding.logoUrl?.trim() || null,
          ...(nextName ? { name: nextName } : {}),
        })
        .eq("id", workspaceId);
    } catch {
      // Non-fatal if workspaces table update is unavailable
    }

    await writePlatformAuditLog(context.supabase, {
      actorUserId: context.userId,
      actorEmail: member?.email || "",
      actorRole: "admin",
      workspaceId,
      category: "workspace",
      action: `Customized workspace (${data.sectionChanged || "all"})`,
      details: { section: data.sectionChanged || "all", keyUpdated: typeof data.newApiKey === "string" },
    });

    return { ok: true, settings: updated };
  });

export const testSharedAiConnectionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      input as {
        workspaceId?: string;
        provider: "gemini" | "openai" | "openrouter";
        model: string;
        apiKey?: string;
      },
  )
  .handler(async ({ context, data }) => {
    const {
      loadWorkspaceSettingsServer,
      requireAdminRole,
    } = await import("./workspace-settings.server");

    const workspaceId = data.workspaceId || "ws-default";
    await requireAdminRole(context.supabase, context.userId, workspaceId);

    let apiKeyToTest = data.apiKey?.trim();
    if (!apiKeyToTest) {
      const current = await loadWorkspaceSettingsServer(context.supabase, workspaceId);
      apiKeyToTest = current.decryptedKey;
    }

    if (!apiKeyToTest) {
      return { ok: false, error: "No API key provided or saved for this workspace." };
    }

    try {
      const url =
        data.provider === "openrouter"
          ? "https://openrouter.ai/api/v1/chat/completions"
          : data.provider === "gemini"
            ? "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
            : "https://api.openai.com/v1/chat/completions";

      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKeyToTest}`,
        },
        body: JSON.stringify({
          model:
            data.model ||
            (data.provider === "gemini"
              ? "gemini-2.5-flash"
              : data.provider === "openrouter"
                ? "openrouter/free"
                : "gpt-4o-mini"),
          messages: [{ role: "user", content: "Ping" }],
          max_tokens: 5,
        }),
      });

      if (!res.ok) {
        const text = await res.text();
        return { ok: false, error: text.slice(0, 200) || `HTTP ${res.status}` };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  });

export const resetWorkspaceSettingsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => (input || {}) as { workspaceId?: string })
  .handler(async ({ context, data }) => {
    const {
      requireAdminRole,
      saveWorkspaceSettingsServer,
    } = await import("./workspace-settings.server");
    const workspaceId = data?.workspaceId || "ws-default";
    await requireAdminRole(context.supabase, context.userId, workspaceId);

    const { data: member } = await context.supabase
      .from("members")
      .select("id, name, email")
      .eq("workspace_id", workspaceId)
      .eq("user_id", context.userId)
      .maybeSingle();

    const { getOptionalAdminClient } = await import("./saas.server");
    const adminDb = (await getOptionalAdminClient()) || context.supabase;

    const settings = await saveWorkspaceSettingsServer(
      DEFAULT_WORKSPACE_SETTINGS,
      "",
      {
        id: context.userId,
        name: member?.name || "Company Admin",
        ...(member?.email ? { email: member.email } : {}),
      },
      "all",
      adminDb,
      workspaceId,
    );
    return { ok: true, settings };
  });
