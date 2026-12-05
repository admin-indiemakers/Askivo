import { z } from "zod";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

function githubHeaders(token?: string) {
  const auth = token?.trim() || process.env["GITHUB_TOKEN"] || "";
  return {
    Accept: "application/vnd.github+json",
    "User-Agent": "Askivo-Testing-Workspace",
    "X-GitHub-Api-Version": "2022-11-28",
    ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
  };
}

async function resolveGithubToken(projectId?: string, explicitToken?: string): Promise<string | undefined> {
  if (explicitToken?.trim()) return explicitToken.trim();
  if (projectId) {
    const { getOptionalAdminClient } = await import("./saas.server");
    const { decryptSecretValue } = await import("./saas-crypto.server");
    const admin = await getOptionalAdminClient();
    if (admin) {
      const { data } = await (admin as any)
        .from("testing_github_connections")
        .select("access_token_enc")
        .eq("project_id", projectId)
        .maybeSingle();
      if (data?.access_token_enc) {
        try {
          return decryptSecretValue(String(data.access_token_enc));
        } catch {
          /* ignore malformed token */
        }
      }
    }
  }
  return process.env["GITHUB_TOKEN"]?.trim() || undefined;
}

async function assertGithubAllowed(
  sb: Parameters<typeof import("./saas.server")["resolveWorkspaceAuthorization"]>[0],
  userId: string,
  workspaceId?: string,
) {
  if (!workspaceId) return;
  const { resolveWorkspaceAuthorization, isMissingMultiTenantSchema } = await import("./saas.server");
  const { loadWorkspaceSettingsServer } = await import("./workspace-settings.server");
  try {
    const authz = await resolveWorkspaceAuthorization(sb, userId, workspaceId);
    if (!authz.ceiling.entitlements.testing || !authz.ceiling.entitlements.githubIntegration) {
      throw new Error("GitHub integration is not enabled on this workspace's plan.");
    }
    const { settings } = await loadWorkspaceSettingsServer(sb, workspaceId, authz.ceiling);
    if (settings.testing?.allowGithubSync === false) {
      throw new Error("GitHub integration has been disabled by your Company Administrator.");
    }
  } catch (err) {
    if (!isMissingMultiTenantSchema(err as { message?: string })) throw err;
  }
}

export const startGithubOAuthFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        workspaceId: z.string().optional(),
        projectId: z.string().min(1),
        origin: z.string().url(),
        returnTo: z.string().default("/testing"),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertGithubAllowed(context.supabase, context.userId, data.workspaceId);
    const clientId = process.env["GITHUB_CLIENT_ID"]?.trim();
    const clientSecret = process.env["GITHUB_CLIENT_SECRET"]?.trim();
    if (!clientId || !clientSecret) {
      throw new Error(
        "GitHub OAuth is not configured on the server yet (missing GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET).",
      );
    }
    const { encryptSecretValue, generateSecureToken } = await import("./saas-crypto.server");
    const state = encryptSecretValue(
      JSON.stringify({
        nonce: generateSecureToken(12),
        projectId: data.projectId,
        workspaceId: data.workspaceId || "ws-default",
        userId: context.userId,
        returnTo: data.returnTo,
        exp: Date.now() + 10 * 60 * 1000,
      }),
    );
    const url = new URL("https://github.com/login/oauth/authorize");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", `${data.origin}/api/github/callback`);
    url.searchParams.set("scope", "repo");
    url.searchParams.set("state", state);
    return { url: url.toString() };
  });

export const listGithubReposFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        workspaceId: z.string().optional(),
        projectId: z.string().min(1),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertGithubAllowed(context.supabase, context.userId, data.workspaceId);
    const resolvedToken = await resolveGithubToken(data.projectId);
    if (!resolvedToken) {
      throw new Error("No GitHub authorization found for this project.");
    }
    const res = await fetch(
      "https://api.github.com/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member",
      { headers: githubHeaders(resolvedToken) },
    );
    if (!res.ok) {
      const msg = await res.text().catch(() => res.statusText);
      throw new Error(`Failed to list repositories (${res.status}): ${msg.slice(0, 160)}`);
    }
    const repos = (await res.json()) as Array<{
      full_name: string;
      name: string;
      owner: { login: string };
      private: boolean;
      open_issues_count: number;
    }>;
    return repos.map((r) => ({
      fullName: r.full_name,
      owner: r.owner.login,
      name: r.name,
      private: r.private,
      openIssuesCount: r.open_issues_count,
    }));
  });

export const ensureGithubWebhookFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        workspaceId: z.string().optional(),
        projectId: z.string().min(1),
        owner: z.string().trim().min(1),
        repo: z.string().trim().min(1),
        webhookUrl: z.string().url(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertGithubAllowed(context.supabase, context.userId, data.workspaceId);
    if (data.webhookUrl.includes("localhost") || data.webhookUrl.includes("127.0.0.1")) {
      return { created: false, reason: "localhost" as const };
    }
    const resolvedToken = await resolveGithubToken(data.projectId);
    if (!resolvedToken) {
      return { created: false, reason: "no_token" as const };
    }
    const secret = process.env["GITHUB_WEBHOOK_SECRET"]?.trim();
    const res = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(data.owner)}/${encodeURIComponent(data.repo)}/hooks`,
      {
        method: "POST",
        headers: {
          ...githubHeaders(resolvedToken),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: "web",
          active: true,
          events: ["issues"],
          config: {
            url: data.webhookUrl,
            content_type: "json",
            ...(secret ? { secret } : {}),
          },
        }),
      },
    );
    if (res.ok) return { created: true };
    if (res.status === 422) return { created: false, reason: "already_exists" as const };
    return { created: false, reason: `status_${res.status}` };
  });

export const testGithubRepoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        workspaceId: z.string().optional(),
        projectId: z.string().optional(),
        owner: z.string().trim().min(1),
        repo: z.string().trim().min(1),
        token: z.string().optional(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertGithubAllowed(context.supabase, context.userId, data.workspaceId);
    const resolvedToken = await resolveGithubToken(data.projectId, data.token);
    const res = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(data.owner)}/${encodeURIComponent(data.repo)}`,
      { headers: githubHeaders(resolvedToken) },
    );
    if (!res.ok) {
      const msg = await res.text().catch(() => res.statusText);
      throw new Error(`GitHub connection failed (${res.status}): ${msg.slice(0, 160)}`);
    }
    const json = (await res.json()) as {
      full_name: string;
      private: boolean;
      html_url: string;
      open_issues_count: number;
      default_branch: string;
    };
    return {
      fullName: json.full_name,
      private: json.private,
      htmlUrl: json.html_url,
      openIssuesCount: json.open_issues_count,
      defaultBranch: json.default_branch,
    };
  });

export const syncTestingIssueToGithubFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        workspaceId: z.string().optional(),
        projectId: z.string().optional(),
        owner: z.string().trim().min(1),
        repo: z.string().trim().min(1),
        token: z.string().optional(),
        issueKey: z.string(),
        title: z.string().min(1),
        description: z.string().default(""),
        stepsToReproduce: z.string().default(""),
        expectedResult: z.string().default(""),
        actualResult: z.string().default(""),
        category: z.string().default("UI/UX"),
        priority: z.string().default("P2"),
        severity: z.string().default("Major"),
        status: z.string().default("open"),
        githubIssueNumber: z.number().int().nullable().optional(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertGithubAllowed(context.supabase, context.userId, data.workspaceId);
    const bodyParts = [
      `**Askivo Issue:** \`${data.issueKey}\``,
      `**Status:** ${data.status} | **Priority:** ${data.priority} | **Severity:** ${data.severity} | **Category:** ${data.category}`,
      data.description ? `### Description\n${data.description}` : "",
      data.stepsToReproduce ? `### Steps to Reproduce\n${data.stepsToReproduce}` : "",
      data.expectedResult ? `### Expected Result\n${data.expectedResult}` : "",
      data.actualResult ? `### Actual Result\n${data.actualResult}` : "",
    ].filter(Boolean);

    const isClosed = ["closed", "invalid", "rejected", "prod_deployed"].includes(data.status);
    const payload = {
      title: `[${data.issueKey}] ${data.title}`,
      body: bodyParts.join("\n\n"),
      state: isClosed ? "closed" : "open",
      labels: [data.priority, data.severity, data.category].filter(Boolean),
    };

    const baseUrl = `https://api.github.com/repos/${encodeURIComponent(data.owner)}/${encodeURIComponent(data.repo)}/issues`;
    const url = data.githubIssueNumber ? `${baseUrl}/${data.githubIssueNumber}` : baseUrl;
    const method = data.githubIssueNumber ? "PATCH" : "POST";

    const resolvedToken = await resolveGithubToken(data.projectId, data.token);
    const res = await fetch(url, {
      method,
      headers: {
        ...githubHeaders(resolvedToken),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const msg = await res.text().catch(() => res.statusText);
      throw new Error(`GitHub sync failed (${res.status}): ${msg.slice(0, 180)}`);
    }
    const json = (await res.json()) as { number: number; html_url: string };
    return {
      number: json.number,
      url: json.html_url,
      syncedAt: new Date().toISOString(),
    };
  });

export const importGithubIssuesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        workspaceId: z.string().optional(),
        projectId: z.string().optional(),
        owner: z.string().trim().min(1),
        repo: z.string().trim().min(1),
        token: z.string().optional(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertGithubAllowed(context.supabase, context.userId, data.workspaceId);
    type GhRawIssue = {
      number: number;
      title: string;
      body: string | null;
      state: "open" | "closed";
      html_url: string;
      labels: Array<{ name?: string }>;
      pull_request?: unknown;
      created_at: string;
    };

    const allItems: GhRawIssue[] = [];
    const perPage = 100;
    const maxPages = 20;

    const resolvedToken = await resolveGithubToken(data.projectId, data.token);
    for (let page = 1; page <= maxPages; page++) {
      const res = await fetch(
        `https://api.github.com/repos/${encodeURIComponent(data.owner)}/${encodeURIComponent(data.repo)}/issues?state=all&per_page=${perPage}&page=${page}`,
        { headers: githubHeaders(resolvedToken) },
      );
      if (!res.ok) {
        const msg = await res.text().catch(() => res.statusText);
        throw new Error(`GitHub import failed (${res.status}): ${msg.slice(0, 180)}`);
      }
      const pageItems = (await res.json()) as GhRawIssue[];
      allItems.push(...pageItems);
      if (pageItems.length < perPage) break;
    }

    return allItems
      .filter((item) => !item.pull_request)
      .map((item) => ({
        number: item.number,
        title: item.title,
        description: item.body ?? "",
        state: item.state,
        url: item.html_url,
        labels: item.labels.map((l) => l.name ?? "").filter(Boolean),
        createdAt: item.created_at,
      }));
  });
