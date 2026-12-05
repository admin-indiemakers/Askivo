import crypto from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import { getOptionalAdminClient } from "@/lib/saas.server";

function verifyGithubSignature(rawBody: string, signatureHeader: string | null, secret: string): boolean {
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) return false;
  const expected = `sha256=${crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex")}`;
  const a = Buffer.from(signatureHeader, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function projectPrefix(name: string): string {
  const letters = name.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  return (letters.slice(0, 3) || "ISS").padEnd(2, "X");
}

function computeNextIssueKey(projectName: string, existingKeys: string[]): string {
  const prefix = projectPrefix(projectName);
  let maxNum = 0;
  for (const key of existingKeys) {
    const m = /-(\d+)$/.exec(key);
    if (m) {
      const n = Number(m[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `${prefix}-${maxNum + 1}`;
}

async function handleGithubWebhook(request: Request): Promise<Response> {
  const rawBody = await request.text();
  const webhookSecret = process.env["GITHUB_WEBHOOK_SECRET"]?.trim();
  if (webhookSecret) {
    const sig = request.headers.get("x-hub-signature-256");
    if (!verifyGithubSignature(rawBody, sig, webhookSecret)) {
      return Response.json({ error: "Invalid webhook signature" }, { status: 401 });
    }
  }

  const event = request.headers.get("x-github-event") ?? "";
  if (event === "ping") {
    return Response.json({ ok: true, pong: true });
  }
  if (event !== "issues") {
    return Response.json({ ok: true, ignored: event });
  }

  let payload: {
    action?: string;
    issue?: {
      number?: number;
      title?: string;
      body?: string | null;
      state?: "open" | "closed";
      html_url?: string;
      labels?: Array<{ name?: string }>;
      pull_request?: unknown;
    };
    repository?: {
      name?: string;
      owner?: { login?: string };
    };
  };

  try {
    payload = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const ghIssue = payload.issue;
  const repoOwner = payload.repository?.owner?.login?.trim();
  const repoName = payload.repository?.name?.trim();
  if (!ghIssue || ghIssue.pull_request || !ghIssue.number || !repoOwner || !repoName) {
    return Response.json({ ok: true, skipped: true });
  }

  const admin = await getOptionalAdminClient();
  if (!admin) {
    return Response.json({ error: "Server admin client unavailable" }, { status: 500 });
  }

  const sb = admin as any;
  const { data: connections, error: connErr } = await sb
    .from("testing_github_connections")
    .select("project_id, workspace_id, repo_owner, repo_name, sync_mode, connected")
    .eq("connected", true)
    .ilike("repo_owner", repoOwner)
    .ilike("repo_name", repoName)
    .in("sync_mode", ["github_to_askivo", "two_way"]);

  if (connErr) {
    return Response.json({ error: connErr.message }, { status: 500 });
  }
  if (!connections || connections.length === 0) {
    return Response.json({ ok: true, matched: 0 });
  }

  const now = new Date().toISOString();
  const action = payload.action ?? "opened";
  const mappedStatus = ghIssue.state === "closed" ? "closed" : "open";
  const labels = (ghIssue.labels ?? []).map((l) => l.name ?? "").filter(Boolean);
  let processed = 0;

  for (const conn of connections as Array<{ project_id: string; workspace_id: string }>) {
    const { data: existing } = await sb
      .from("testing_issues")
      .select("id, status")
      .eq("project_id", conn.project_id)
      .eq("github_issue_number", ghIssue.number)
      .maybeSingle();

    if (existing) {
      const patch: Record<string, unknown> = {
        title: ghIssue.title ?? "Untitled issue",
        description: ghIssue.body ?? "",
        labels,
        status: mappedStatus,
        github_issue_url: ghIssue.html_url ?? null,
        github_sync_status: "synced",
        updated_at: now,
      };
      if (action === "deleted") {
        patch["archived"] = true;
      }
      await sb.from("testing_issues").update(patch).eq("id", existing.id);
      processed++;
    } else if (action !== "deleted") {
      const [{ data: proj }, { data: keyRows }] = await Promise.all([
        sb.from("projects").select("name").eq("id", conn.project_id).maybeSingle(),
        sb.from("testing_issues").select("issue_key").eq("project_id", conn.project_id),
      ]);
      const issueKey = computeNextIssueKey(
        (proj?.name as string) || "ISS",
        ((keyRows as Array<{ issue_key: string }>) ?? []).map((r) => r.issue_key),
      );
      const id = `ti-${crypto.randomUUID().slice(0, 10)}`;
      await sb.from("testing_issues").insert({
        id,
        workspace_id: conn.workspace_id || "ws-default",
        project_id: conn.project_id,
        issue_key: issueKey,
        title: ghIssue.title ?? "Untitled issue",
        description: ghIssue.body ?? "",
        category: "Other",
        priority: "P2",
        severity: "Major",
        status: mappedStatus,
        assignee_id: null,
        reporter_id: null,
        due_date: null,
        steps_to_reproduce: "",
        expected_result: "",
        actual_result: "",
        reproducibility: "Always",
        environment: "GitHub Webhook",
        browser: "",
        device: "",
        os: "",
        app_version: "",
        affected_module: "",
        url: ghIssue.html_url ?? "",
        labels,
        attachments: [],
        related_task_ids: [],
        related_issue_ids: [],
        duplicate_of_id: null,
        github_issue_number: ghIssue.number,
        github_issue_url: ghIssue.html_url ?? null,
        github_sync_status: "synced",
        github_pr_url: null,
        github_branch: null,
        status_reason: "",
        archived: false,
        created_at: now,
        updated_at: now,
      });
      processed++;
    }

    await sb
      .from("testing_github_connections")
      .update({ last_synced_at: now, last_error: null, updated_at: now })
      .eq("project_id", conn.project_id);
  }

  return Response.json({ ok: true, processed });
}

export const Route = createFileRoute("/api/github-webhook")({
  server: { handlers: { POST: ({ request }) => handleGithubWebhook(request) } },
});
