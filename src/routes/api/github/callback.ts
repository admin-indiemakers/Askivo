import { createFileRoute } from "@tanstack/react-router";
import { decryptSecretValue, encryptSecretValue } from "@/lib/saas-crypto.server";
import { getOptionalAdminClient } from "@/lib/saas.server";

interface OAuthStatePayload {
  nonce: string;
  projectId: string;
  workspaceId: string;
  userId: string;
  returnTo: string;
  exp: number;
}

function safeRedirect(origin: string, returnTo: string, params: Record<string, string>): Response {
  const target = returnTo.startsWith("/") ? `${origin}${returnTo}` : `${origin}/testing`;
  const url = new URL(target);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  return Response.redirect(url.toString(), 302);
}

async function handleGithubCallback(request: Request): Promise<Response> {
  const reqUrl = new URL(request.url);
  const origin = reqUrl.origin;
  const code = reqUrl.searchParams.get("code");
  const rawState = reqUrl.searchParams.get("state");
  const ghError = reqUrl.searchParams.get("error_description") || reqUrl.searchParams.get("error");

  let parsedState: OAuthStatePayload | null = null;
  if (rawState) {
    try {
      parsedState = JSON.parse(decryptSecretValue(rawState)) as OAuthStatePayload;
    } catch {
      parsedState = null;
    }
  }

  const returnTo = parsedState?.returnTo || "/testing";

  if (ghError) {
    return safeRedirect(origin, returnTo, { gh_error: ghError });
  }
  if (!parsedState || Date.now() > parsedState.exp) {
    return safeRedirect(origin, returnTo, { gh_error: "GitHub authorization expired. Please try again." });
  }
  if (!code) {
    return safeRedirect(origin, returnTo, { gh_error: "Missing GitHub authorization code." });
  }

  const clientId = process.env["GITHUB_CLIENT_ID"]?.trim();
  const clientSecret = process.env["GITHUB_CLIENT_SECRET"]?.trim();
  if (!clientId || !clientSecret) {
    return safeRedirect(origin, returnTo, { gh_error: "GitHub OAuth is not configured on the server." });
  }

  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: `${origin}/api/github/callback`,
    }),
  });

  if (!tokenRes.ok) {
    return safeRedirect(origin, returnTo, { gh_error: "Failed to exchange GitHub authorization code." });
  }

  const tokenJson = (await tokenRes.json()) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!tokenJson.access_token) {
    return safeRedirect(origin, returnTo, {
      gh_error: tokenJson.error_description || tokenJson.error || "GitHub did not return an access token.",
    });
  }

  const userRes = await fetch("https://api.github.com/user", {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${tokenJson.access_token}`,
      "User-Agent": "Askivo-Testing-Workspace",
    },
  });
  const ghUser = userRes.ok ? ((await userRes.json()) as { login?: string }) : null;

  const admin = await getOptionalAdminClient();
  if (!admin) {
    return safeRedirect(origin, returnTo, { gh_error: "Server database client unavailable." });
  }

  const sb = admin as any;
  const now = new Date().toISOString();
  const encryptedToken = encryptSecretValue(tokenJson.access_token);

  const { data: existing } = await sb
    .from("testing_github_connections")
    .select("project_id, repo_owner, repo_name, sync_mode, auto_create_github_issues, auto_sync_comments, status_label_map, connected")
    .eq("project_id", parsedState.projectId)
    .maybeSingle();

  const payload = {
    project_id: parsedState.projectId,
    workspace_id: parsedState.workspaceId || "ws-default",
    repo_owner: existing?.repo_owner ?? "",
    repo_name: existing?.repo_name ?? "",
    sync_mode: existing?.sync_mode ?? "github_to_askivo",
    auto_create_github_issues: existing?.auto_create_github_issues ?? false,
    auto_sync_comments: existing?.auto_sync_comments ?? true,
    status_label_map: existing?.status_label_map ?? {},
    connected: existing?.connected ?? false,
    access_token_enc: encryptedToken,
    github_username: ghUser?.login ?? null,
    last_error: null,
    updated_at: now,
  };

  const { error: upsertErr } = await sb
    .from("testing_github_connections")
    .upsert(payload, { onConflict: "project_id" });

  if (upsertErr) {
    return safeRedirect(origin, returnTo, { gh_error: upsertErr.message });
  }

  return safeRedirect(origin, returnTo, { gh_oauth: "1" });
}

export const Route = createFileRoute("/api/github/callback")({
  server: { handlers: { GET: ({ request }) => handleGithubCallback(request) } },
});
