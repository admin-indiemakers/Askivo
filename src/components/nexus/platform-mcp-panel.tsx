import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, KeyRound, Plug, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createPlatformMcpTokenFn,
  listPlatformMcpTokensFn,
  revokePlatformMcpTokenFn,
} from "@/lib/mcp/platform-mcp.functions";

export function PlatformMcpPanel() {
  const qc = useQueryClient();
  const listTokens = useServerFn(listPlatformMcpTokensFn);
  const createToken = useServerFn(createPlatformMcpTokenFn);
  const revokeToken = useServerFn(revokePlatformMcpTokenFn);

  const tokensQ = useQuery({
    queryKey: ["sa-mcp-tokens"],
    queryFn: () => listTokens(),
  });

  const [label, setLabel] = useState("");
  const [expiryDays, setExpiryDays] = useState("90");
  const [creating, setCreating] = useState(false);
  const [newRawToken, setNewRawToken] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testedTools, setTestedTools] = useState<string[] | null>(null);

  const origin = typeof window !== "undefined" ? window.location.origin : "https://askivo.in";
  const endpoint = `${origin}/api/mcp/platform`;
  const chatGptUrl = `${endpoint}?token=${newRawToken || "<YOUR_PLATFORM_MCP_TOKEN>"}`;

  const antigravityJson = JSON.stringify(
    {
      mcpServers: {
        "askivo-super-admin": {
          url: endpoint,
          headers: {
            Authorization: `Bearer ${newRawToken || "<YOUR_PLATFORM_MCP_TOKEN>"}`,
            "X-MCP-Client": "antigravity",
          },
        },
      },
    },
    null,
    2,
  );

  const copy = async (key: string, value: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      toast.success(msg);
      setTimeout(() => setCopiedKey((p) => (p === key ? null : p)), 2000);
    } catch {
      toast.error("Copy failed.");
    }
  };

  const handleGenerate = async () => {
    if (label.trim().length < 2) {
      toast.error("Enter a token label (min 2 chars).");
      return;
    }
    setCreating(true);
    try {
      const res = await createToken({
        data: {
          label: label.trim(),
          expiresInDays: expiryDays === "never" ? null : Number(expiryDays),
        },
      });
      setNewRawToken(res.rawToken);
      setLabel("");
      toast.success("Platform MCP token created. Copy it now.");
      await qc.invalidateQueries({ queryKey: ["sa-mcp-tokens"] });
    } catch (err) {
      toast.error((err as Error).message || "Could not create token.");
    } finally {
      setCreating(false);
    }
  };

  const handleTest = async () => {
    if (!newRawToken) return;
    setTesting(true);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${newRawToken}`,
          "X-MCP-Client": "sa-settings-test",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      });
      const json = (await res.json()) as {
        result?: { tools?: Array<{ name: string }> };
        error?: { message?: string };
      };
      if (json.error) throw new Error(json.error.message || "Test failed.");
      const names = (json.result?.tools ?? []).map((t) => t.name);
      setTestedTools(names);
      toast.success(`Connected! ${names.length} Super Admin tools available.`);
    } catch (err) {
      toast.error((err as Error).message || "Connection test failed.");
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#171717] flex items-center gap-2">
            <Plug className="size-4 text-[#008080]" />
            Super Admin Platform MCP Server
          </h3>
          <p className="text-[11px] text-[#6B7280]">
            Connect Antigravity or ChatGPT Plugins to manage tenants, support tickets, and platform governance.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 @lg:grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label className="text-[11px] font-semibold">Platform MCP Endpoint (Antigravity / Cursor)</Label>
          <div className="flex gap-2">
            <Input readOnly value={endpoint} className="h-8.5 font-mono text-xs bg-[#FAF8F5]" />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void copy("ep", endpoint, "Endpoint copied")}
            >
              {copiedKey === "ep" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            </Button>
          </div>
        </div>
        <div className="space-y-1">
          <Label className="text-[11px] font-semibold">ChatGPT Plugin Server URL (No authentication)</Label>
          <div className="flex gap-2">
            <Input readOnly value={chatGptUrl} className="h-8.5 font-mono text-xs bg-[#FAF8F5]" />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void copy("cg", chatGptUrl, "ChatGPT Plugin URL copied")}
            >
              {copiedKey === "cg" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            </Button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 @sm:grid-cols-3 gap-3 items-end">
        <div className="sm:col-span-2 space-y-1">
          <Label className="text-[11px] font-semibold">New Platform Token Label</Label>
          <Input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g. Super Admin Antigravity or ChatGPT"
            className="h-8.5 text-xs"
          />
        </div>
        <div className="flex gap-2">
          <Select value={expiryDays} onValueChange={setExpiryDays}>
            <SelectTrigger className="h-8.5 text-xs flex-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="30">30 days</SelectItem>
              <SelectItem value="90">90 days</SelectItem>
              <SelectItem value="365">1 year</SelectItem>
              <SelectItem value="never">No expiry</SelectItem>
            </SelectContent>
          </Select>
          <Button
            type="button"
            size="sm"
            disabled={creating}
            onClick={() => void handleGenerate()}
            className="h-8.5 rounded-full bg-[#008080] text-white text-xs px-3.5 cursor-pointer"
          >
            <Plus className="size-3.5 mr-1" />
            {creating ? "Creating…" : "Generate"}
          </Button>
        </div>
      </div>

      {newRawToken && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-emerald-900">Copy your Platform token now (shown once):</span>
            <div className="flex gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-[11px] bg-white"
                onClick={() => void copy("raw", newRawToken, "Platform MCP token copied")}
              >
                {copiedKey === "raw" ? "Copied" : "Copy Token"}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={testing}
                className="h-7 text-[11px] bg-[#008080] text-white"
                onClick={() => void handleTest()}
              >
                {testing ? "Testing…" : "Test Connection"}
              </Button>
            </div>
          </div>
          <code className="block break-all rounded-lg bg-white px-2.5 py-1.5 font-mono text-[11px] border border-emerald-200">
            {newRawToken}
          </code>
          {testedTools && (
            <p className="text-[11px] text-emerald-900">
              Tools ({testedTools.length}): {testedTools.join(", ")}
            </p>
          )}
        </div>
      )}

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-[#6B7280]">Antigravity MCP JSON</span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 text-[11px]"
            onClick={() => void copy("json", antigravityJson, "Antigravity JSON copied")}
          >
            {copiedKey === "json" ? "Copied" : "Copy JSON"}
          </Button>
        </div>
        <pre className="rounded-xl border border-[#E9E4DC] bg-[#171717] p-3 text-[11px] text-[#F9FAFB] overflow-x-auto">
          {antigravityJson}
        </pre>
      </div>

      <div className="divide-y divide-[#F2EFE9]">
        {(tokensQ.data?.tokens ?? []).map((tok) => (
          <div key={tok.id} className="flex items-center justify-between py-2 text-xs">
            <div>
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
                {tok.tokenPrefix}…
                {tok.lastUsedAt ? ` · Last used ${new Date(tok.lastUsedAt).toLocaleDateString()}` : ""}
              </p>
            </div>
            {tok.status === "active" && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 text-[11px] text-rose-600"
                onClick={async () => {
                  await revokeToken({ data: { tokenId: tok.id } });
                  toast.success("Platform MCP token revoked");
                  await qc.invalidateQueries({ queryKey: ["sa-mcp-tokens"] });
                }}
              >
                <Trash2 className="size-3 mr-1" />
                Revoke
              </Button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
