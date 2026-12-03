import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  Check,
  Copy,
  KeyRound,
  Plug,
  Plus,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Panel } from "@/components/nexus/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useStore } from "@/lib/store";
import { useWorkspaceSettings } from "@/lib/workspace-settings-hook";
import {
  DEFAULT_WORKSPACE_MCP,
  type WorkspaceMcpSettings,
} from "@/lib/workspace-settings";
import {
  createWorkspaceMcpTokenFn,
  listWorkspaceMcpAuditLogsFn,
  listWorkspaceMcpTokensFn,
  revokeWorkspaceMcpTokenFn,
} from "@/lib/mcp/workspace-mcp.functions";
import type { McpAuditLogRow, McpScope, WorkspaceMcpTokenRow } from "@/lib/mcp/workspace-mcp.server";

const ALL_SCOPES: Array<{ id: McpScope; label: string; adminOnly?: boolean }> = [
  { id: "read", label: "Read Workspace" },
  { id: "write", label: "Create & Edit Tasks" },
  { id: "testing", label: "Testing & QA Issues" },
  { id: "crm", label: "Sales CRM" },
  { id: "admin", label: "Admin / Destructive", adminOnly: true },
];

export function McpSettingsTab() {
  const qc = useQueryClient();
  const { state } = useStore();
  const wsId = state.workspaceId || "ws-default";
  const isAdmin = state.myRole === "admin";
  const { settings, draftSettings, updateDraft, save, isSaving } = useWorkspaceSettings();

  const mcpDraft: WorkspaceMcpSettings = {
    ...DEFAULT_WORKSPACE_MCP,
    ...(draftSettings.mcp ?? settings.mcp ?? {}),
    allowedToolGroups: {
      ...DEFAULT_WORKSPACE_MCP.allowedToolGroups,
      ...(draftSettings.mcp?.allowedToolGroups ?? settings.mcp?.allowedToolGroups ?? {}),
    },
  };

  const listTokens = useServerFn(listWorkspaceMcpTokensFn);
  const createToken = useServerFn(createWorkspaceMcpTokenFn);
  const revokeToken = useServerFn(revokeWorkspaceMcpTokenFn);
  const listLogs = useServerFn(listWorkspaceMcpAuditLogsFn);

  const tokensQuery = useQuery({
    queryKey: ["mcp-tokens", wsId],
    queryFn: () => listTokens({ data: { workspaceId: wsId } }),
  });

  const logsQuery = useQuery({
    queryKey: ["mcp-audit-logs", wsId],
    queryFn: () => listLogs({ data: { workspaceId: wsId } }),
  });

  const [label, setLabel] = useState("");
  const [expiryDays, setExpiryDays] = useState<string>("90");
  const [selectedScopes, setSelectedScopes] = useState<McpScope[]>(["read", "write", "testing"]);
  const [creating, setCreating] = useState(false);
  const [newRawToken, setNewRawToken] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [clientTab, setClientTab] = useState<"antigravity" | "chatgpt">("antigravity");
  const [testingConn, setTestingConn] = useState(false);
  const [testedTools, setTestedTools] = useState<string[] | null>(null);

  useEffect(() => {
    setNewRawToken(null);
    setTestedTools(null);
  }, [wsId]);

  const origin = typeof window !== "undefined" ? window.location.origin : "https://askivo.in";
  const mcpEndpoint = `${origin}/api/mcp`;
  const openApiUrl = `${origin}/api/mcp?openapi=1`;
  const wsSlug = state.activeWorkspace?.slug || wsId;

  const antigravitySnippet = JSON.stringify(
    {
      mcpServers: {
        [`askivo-${wsSlug}`]: {
          url: mcpEndpoint,
          headers: {
            Authorization: `Bearer ${newRawToken || "<YOUR_ASKIVO_MCP_TOKEN>"}`,
            "X-MCP-Client": "antigravity",
          },
        },
      },
    },
    null,
    2,
  );

  const copyText = async (key: string, value: string, successLabel: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      toast.success(successLabel);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      toast.error("Could not copy to clipboard.");
    }
  };

  const handleCreateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (label.trim().length < 2) {
      toast.error("Enter a token label (at least 2 characters).");
      return;
    }
    setCreating(true);
    try {
      const res = await createToken({
        data: {
          workspaceId: wsId,
          label: label.trim(),
          scopes: selectedScopes,
          expiresInDays: expiryDays === "never" ? null : Number(expiryDays),
        },
      });
      setNewRawToken(res.rawToken);
      setLabel("");
      toast.success("MCP token created. Copy it now—it won't be shown again.");
      await qc.invalidateQueries({ queryKey: ["mcp-tokens", wsId] });
    } catch (err) {
      toast.error((err as Error).message || "Could not create MCP token.");
    } finally {
      setCreating(false);
    }
  };

  const handleTestConnection = async () => {
    if (!newRawToken) {
      toast.info("Generate a new token first to test live tools/list from this browser.");
      return;
    }
    setTestingConn(true);
    try {
      const res = await fetch(mcpEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${newRawToken}`,
          "X-MCP-Client": "askivo-settings-test",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      });
      const json = (await res.json()) as {
        result?: { tools?: Array<{ name: string }> };
        error?: { message?: string };
      };
      if (json.error) throw new Error(json.error.message || "MCP test failed.");
      const names = (json.result?.tools ?? []).map((t) => t.name);
      setTestedTools(names);
      toast.success(`Connected! ${names.length} tools available for your role (${state.myRole}).`);
    } catch (err) {
      toast.error((err as Error).message || "Connection test failed.");
    } finally {
      setTestingConn(false);
    }
  };

  const updateMcp = (patch: Partial<WorkspaceMcpSettings>) => {
    updateDraft((prev) => ({
      ...prev,
      mcp: { ...mcpDraft, ...patch },
    }));
  };

  const updateToolGroup = (
    group: keyof WorkspaceMcpSettings["allowedToolGroups"],
    value: boolean,
  ) => {
    updateMcp({
      allowedToolGroups: {
        ...mcpDraft.allowedToolGroups,
        [group]: value,
      },
    });
  };

  const migrationRequired =
    tokensQuery.data?.migrationRequired || logsQuery.data?.migrationRequired;

  return (
    <div className="space-y-5">
      {migrationRequired && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
          <AlertTriangle className="size-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Database migration required for MCP tokens</p>
            <p className="mt-0.5 text-amber-800">
              Run{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5">
                supabase/migrations/20261203145000_workspace_mcp.sql
              </code>{" "}
              in your Supabase SQL Editor to enable persistent MCP tokens and audit logs.
            </p>
          </div>
        </div>
      )}

      {/* 1. Connection & Client Setup */}
      <Panel
        title="Workspace MCP Endpoint & Client Setup"
        action={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E9E4DC] bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-medium text-[#171717]">
            <Plug className="size-3 text-[#008080]" />
            Role: <span className="capitalize font-semibold">{state.myRole || "member"}</span>
          </span>
        }
      >
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">MCP Streamable HTTP Endpoint</Label>
              <div className="flex gap-2">
                <Input readOnly value={mcpEndpoint} className="h-8.5 font-mono text-xs bg-[#FAF8F5]" />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8.5 text-xs shrink-0"
                  onClick={() => void copyText("endpoint", mcpEndpoint, "MCP endpoint copied")}
                >
                  {copiedKey === "endpoint" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                </Button>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">ChatGPT OpenAPI Spec URL</Label>
              <div className="flex gap-2">
                <Input readOnly value={openApiUrl} className="h-8.5 font-mono text-xs bg-[#FAF8F5]" />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8.5 text-xs shrink-0"
                  onClick={() => void copyText("openapi", openApiUrl, "OpenAPI URL copied")}
                >
                  {copiedKey === "openapi" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                </Button>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 border-b border-[#E9E4DC] pb-2">
            <button
              type="button"
              onClick={() => setClientTab("antigravity")}
              className={`rounded-full px-3 py-1 text-xs font-semibold cursor-pointer ${
                clientTab === "antigravity"
                  ? "bg-[#008080] text-white"
                  : "bg-[#FAF6EE] text-[#57534E] hover:text-[#171717]"
              }`}
            >
              Antigravity / Cursor / Claude
            </button>
            <button
              type="button"
              onClick={() => setClientTab("chatgpt")}
              className={`rounded-full px-3 py-1 text-xs font-semibold cursor-pointer ${
                clientTab === "chatgpt"
                  ? "bg-[#008080] text-white"
                  : "bg-[#FAF6EE] text-[#57534E] hover:text-[#171717]"
              }`}
            >
              ChatGPT Custom GPT / Actions
            </button>
          </div>

          {clientTab === "antigravity" ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs text-[#6B7280]">
                  Add this to your Antigravity / Cursor / Claude <code className="text-[#171717]">mcp_config.json</code>.
                  Your role permissions are enforced automatically.
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() =>
                    void copyText("ag-json", antigravitySnippet, "Antigravity MCP config copied")
                  }
                >
                  {copiedKey === "ag-json" ? "Copied" : "Copy JSON"}
                </Button>
              </div>
              <pre className="rounded-xl border border-[#E9E4DC] bg-[#171717] p-3 text-[11px] text-[#F9FAFB] overflow-x-auto">
                {antigravitySnippet}
              </pre>
            </div>
          ) : (
            <div className="rounded-xl border border-[#E9E4DC] bg-[#FAF8F5] p-3.5 text-xs text-[#374151] space-y-1.5">
              <p className="font-semibold text-[#171717]">Connect via ChatGPT Plugins (Custom MCP Server)</p>
              <ol className="list-decimal pl-4 space-y-1">
                <li>
                  In ChatGPT → <b>Plugins → Create plugin (Add custom MCP server)</b>, set <b>Server URL</b> to:{" "}
                  <code className="rounded bg-white px-1 py-0.5 border border-[#E9E4DC] break-all">
                    {`${mcpEndpoint}?token=${newRawToken || "<YOUR_ASKIVO_MCP_TOKEN>"}`}
                  </code>
                </li>
                <li>
                  Set <b>Authentication</b> to <b>No authentication</b> (your token is in the URL).
                </li>
                <li>
                  Check <b>I understand and want to continue</b> and click <b>Create as a plugin</b>. ChatGPT will only
                  expose and run tools permitted for your workspace role and token scopes.
                </li>
              </ol>
            </div>
          )}
        </div>
      </Panel>

      {/* 2. Personal Access Tokens */}
      <Panel title="Personal MCP Access Tokens">
        <div className="p-5 space-y-4">
          <form onSubmit={(e) => void handleCreateToken(e)} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs font-semibold">Token Label</Label>
                <Input
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g. Antigravity Laptop or ChatGPT QA"
                  className="h-8.5 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Expiration</Label>
                <Select value={expiryDays} onValueChange={setExpiryDays}>
                  <SelectTrigger className="h-8.5 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="30">30 days</SelectItem>
                    <SelectItem value="90">90 days</SelectItem>
                    <SelectItem value="365">1 year</SelectItem>
                    <SelectItem value="never">No expiration</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {ALL_SCOPES.filter((s) => !s.adminOnly || isAdmin).map((s) => {
                const active = selectedScopes.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() =>
                      setSelectedScopes((prev) =>
                        active ? prev.filter((x) => x !== s.id) : [...prev, s.id],
                      )
                    }
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                      active
                        ? "border-[#008080] bg-[#008080]/10 text-[#008080]"
                        : "border-[#E9E4DC] bg-white text-[#6B7280]"
                    }`}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>

            <Button
              type="submit"
              size="sm"
              disabled={creating}
              className="h-8 rounded-full bg-[#008080] hover:bg-[#007070] text-white text-xs px-4 cursor-pointer"
            >
              <Plus className="size-3.5 mr-1" />
              {creating ? "Generating…" : "Generate MCP Token"}
            </Button>
          </form>

          {newRawToken && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-emerald-900">
                  Copy your token now (shown only once):
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px] bg-white"
                    onClick={() => void copyText("raw-tok", newRawToken, "MCP token copied")}
                  >
                    {copiedKey === "raw-tok" ? "Copied" : "Copy Token"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={testingConn}
                    className="h-7 text-[11px] bg-[#008080] text-white"
                    onClick={() => void handleTestConnection()}
                  >
                    {testingConn ? "Testing…" : "Test Connection"}
                  </Button>
                </div>
              </div>
              <code className="block break-all rounded-lg bg-white px-2.5 py-1.5 font-mono text-[11px] text-[#171717] border border-emerald-200">
                {newRawToken}
              </code>
              {testedTools && (
                <p className="text-[11px] text-emerald-900">
                  Allowed tools ({testedTools.length}): {testedTools.join(", ")}
                </p>
              )}
            </div>
          )}

          <div className="divide-y divide-[#F2EFE9]">
            {(tokensQuery.data?.tokens ?? []).length === 0 ? (
              <p className="py-3 text-xs text-[#6B7280]">No MCP tokens created yet.</p>
            ) : (
              (tokensQuery.data?.tokens ?? []).map((tok: WorkspaceMcpTokenRow) => (
                <div key={tok.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#171717] flex items-center gap-1.5">
                      <KeyRound className="size-3.5 text-[#008080]" />
                      {tok.label}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          tok.status === "active"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-stone-100 text-stone-500"
                        }`}
                      >
                        {tok.status}
                      </span>
                    </p>
                    <p className="text-[11px] text-[#6B7280] font-mono">
                      {tok.tokenPrefix}… · Scopes: {tok.scopes.join(", ")}
                      {tok.lastUsedAt ? ` · Last used ${new Date(tok.lastUsedAt).toLocaleDateString()}` : ""}
                    </p>
                  </div>
                  {tok.status === "active" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 text-[11px] text-rose-600 hover:text-rose-700"
                      onClick={async () => {
                        await revokeToken({ data: { workspaceId: wsId, tokenId: tok.id } });
                        toast.success("MCP token revoked");
                        await qc.invalidateQueries({ queryKey: ["mcp-tokens", wsId] });
                      }}
                    >
                      <Trash2 className="size-3 mr-1" />
                      Revoke
                    </Button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </Panel>

      {/* 3. Admin Regulations & Role Access */}
      {isAdmin && (
        <Panel
          title="Admin Regulations & Role Access"
          action={
            <Button
              type="button"
              size="sm"
              disabled={isSaving}
              onClick={() => save("ai")}
              className="h-7.5 rounded-full bg-[#008080] hover:bg-[#007070] text-white text-xs px-3.5 cursor-pointer"
            >
              <ShieldCheck className="size-3.5 mr-1" />
              {isSaving ? "Saving…" : "Save Regulations"}
            </Button>
          }
        >
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[
                {
                  key: "enabled" as const,
                  label: "Enable Workspace MCP Server",
                  hint: "Master switch for all external MCP & ChatGPT connections.",
                },
                {
                  key: "allowManagers" as const,
                  label: "Allow Project Managers",
                  hint: "Let Project Managers connect with their own scoped tokens.",
                },
                {
                  key: "allowMembers" as const,
                  label: "Allow Team Members",
                  hint: "Members can read workspace data, edit own tasks, and raise/solve Testing issues.",
                },
                {
                  key: "allowProjectCreation" as const,
                  label: "Allow Project Creation via MCP (Managers)",
                  hint: "Members remain blocked unless explicitly granted in Customize Workspace.",
                },
                {
                  key: "allowDeletions" as const,
                  label: "Allow Destructive Deletions via MCP",
                  hint: "Controls delete_project and delete_member (Admin-only).",
                },
                {
                  key: "requireConfirmForDestructive" as const,
                  label: "Require Explicit Confirmation Flag",
                  hint: "Requires confirm: true on destructive MCP tool calls.",
                },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[#E9E4DC] bg-[#FAF8F5] px-3.5 py-2.5 text-xs cursor-pointer"
                >
                  <div>
                    <p className="font-semibold text-[#171717]">{item.label}</p>
                    <p className="text-[11px] text-[#6B7280]">{item.hint}</p>
                  </div>
                  <Switch
                    checked={Boolean(mcpDraft[item.key])}
                    onCheckedChange={(v) => updateMcp({ [item.key]: v })}
                  />
                </label>
              ))}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-[#171717]">Exposed MCP Tool Groups</p>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["projects", "Projects"],
                    ["tasks", "Tasks"],
                    ["testing", "Testing & QA"],
                    ["crm", "Sales CRM"],
                    ["team", "Team"],
                    ["calendar", "Calendar"],
                  ] as const
                ).map(([groupKey, groupLabel]) => {
                  const enabled = mcpDraft.allowedToolGroups[groupKey];
                  return (
                    <button
                      key={groupKey}
                      type="button"
                      onClick={() => updateToolGroup(groupKey, !enabled)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium cursor-pointer transition-colors ${
                        enabled
                          ? "border-[#008080] bg-[#008080]/10 text-[#008080]"
                          : "border-[#E9E4DC] bg-white text-[#6B7280]"
                      }`}
                    >
                      {groupLabel}: {enabled ? "On" : "Off"}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </Panel>
      )}

      {/* 4. MCP Audit Trail */}
      <Panel title="MCP Activity & Audit Log">
        <div className="p-4 divide-y divide-[#F2EFE9] text-xs">
          {(logsQuery.data?.logs ?? []).length === 0 ? (
            <p className="py-3 text-[#6B7280]">No MCP tool calls recorded yet.</p>
          ) : (
            (logsQuery.data?.logs ?? []).map((log: McpAuditLogRow) => (
              <div key={log.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="font-semibold text-[#171717]">
                    <code>{log.toolName}</code>{" "}
                    <span className="font-normal text-[#6B7280]">via {log.clientName}</span>
                  </p>
                  {log.errorMessage && (
                    <p className="text-[11px] text-rose-600 truncate">{log.errorMessage}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      log.status === "success"
                        ? "bg-emerald-50 text-emerald-700"
                        : log.status === "denied"
                          ? "bg-amber-50 text-amber-700"
                          : "bg-rose-50 text-rose-700"
                    }`}
                  >
                    {log.status}
                  </span>
                  <span className="text-[11px] text-[#6B7280]">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </Panel>
    </div>
  );
}
