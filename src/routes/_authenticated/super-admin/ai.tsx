import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Cpu, KeyRound, Play, Save, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { pageHead } from "@/lib/head";
import {
  getPlatformAiConfigFn,
  savePlatformAiConfigFn,
  testPlatformAiConnectionFn,
} from "@/lib/saas.functions";
import { DEFAULT_PLATFORM_SETTINGS } from "@/lib/entitlements";
import type { PlatformSettingsConfig } from "@/lib/saas-types";
import type { AiProvider } from "@/lib/workspace-settings";
import {
  SaOverviewBanner,
  SaPageHeader,
  formatCentsUsd,
} from "@/components/nexus/super-admin-shell";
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
import { Switch } from "@/components/ui/switch";

export const Route = createFileRoute("/_authenticated/super-admin/ai")({
  head: pageHead("AI Management", "Platform AI providers, encrypted API keys, policies, and tenant usage."),
  component: SuperAdminAiPage,
});

const PROVIDERS: Array<{ id: AiProvider; label: string; sampleModel: string }> = [
  { id: "gemini", label: "Google Gemini", sampleModel: "gemini-2.5-flash" },
  { id: "openai", label: "OpenAI", sampleModel: "gpt-4o-mini" },
  { id: "openrouter", label: "OpenRouter", sampleModel: "openrouter/free" },
];

function SuperAdminAiPage() {
  const qc = useQueryClient();
  const getConfig = useServerFn(getPlatformAiConfigFn);
  const saveConfig = useServerFn(savePlatformAiConfigFn);
  const testConn = useServerFn(testPlatformAiConnectionFn);

  const q = useQuery({ queryKey: ["sa-ai"], queryFn: () => getConfig() });

  const [aiCfg, setAiCfg] = useState<PlatformSettingsConfig["ai"]>(DEFAULT_PLATFORM_SETTINGS.ai);
  const [keyProvider, setKeyProvider] = useState<AiProvider>("gemini");
  const [keyModel, setKeyModel] = useState("gemini-2.5-flash");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [keyActive, setKeyActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; error?: string } | null>(null);

  useEffect(() => {
    if (q.data?.platformAi) {
      setAiCfg(q.data.platformAi);
    }
  }, [q.data]);

  const handleSaveAll = async (includeSecret: boolean) => {
    setSaving(true);
    try {
      await saveConfig({
        data: {
          ai: aiCfg,
          secretUpdate:
            includeSecret && apiKeyInput.trim()
              ? {
                  provider: keyProvider,
                  defaultModel: keyModel.trim() || "gemini-2.5-flash",
                  apiKey: apiKeyInput.trim(),
                  isActive: keyActive,
                }
              : undefined,
        },
      });
      toast.success(
        includeSecret && apiKeyInput.trim()
          ? "Platform AI policy & encrypted API key saved."
          : "Platform AI policy saved.",
      );
      if (includeSecret) setApiKeyInput("");
      await qc.invalidateQueries({ queryKey: ["sa-ai"] });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (providerOverride?: AiProvider, modelOverride?: string) => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testConn({
        data: {
          provider: providerOverride || keyProvider,
          model: modelOverride || keyModel,
          apiKey: apiKeyInput.trim() || undefined,
        },
      });
      setTestResult(res);
      if (res.ok) toast.success("Live provider connection verified!");
      else toast.error(res.error || "Connection test failed");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setTesting(false);
    }
  };

  const usageByWs = (q.data?.usageByWorkspace ?? []) as Array<{
    workspaceId: string;
    companyName: string;
    requests: number;
    tokens: number;
    errors: number;
    costCents: number;
  }>;
  const totalReq = usageByWs.reduce((s, u) => s + u.requests, 0);
  const totalTok = usageByWs.reduce((s, u) => s + u.tokens, 0);

  return (
    <div className="space-y-6">
      <SaPageHeader
        badge="AI Governance"
        title="Platform AI Management"
        description="Manage encrypted Platform API keys, fallback models, allowed company/personal key modes, and tenant consumption."
        actions={
          <Button
            size="sm"
            disabled={saving}
            className="h-9 rounded-full bg-[#008080] hover:bg-[#006666] text-white text-xs px-4"
            onClick={() => void handleSaveAll(false)}
          >
            <Save className="size-3.5 mr-1.5" />
            {saving ? "Saving…" : "Save Global AI Policy"}
          </Button>
        }
      />

      <SaOverviewBanner
        icon={Sparkles}
        title="Global AI Infrastructure"
        subtitle="Strict key resolution: Personal Key (if allowed) → Company Key (if allowed) → Platform Managed Key"
        metrics={[
          { label: "AI Status", value: aiCfg.globalAiEnabled ? "Enabled" : "Disabled" },
          { label: "30d Requests", value: totalReq.toLocaleString() },
          { label: "30d Tokens", value: totalTok.toLocaleString() },
          { label: "Stored Keys", value: (q.data?.secrets ?? []).length },
        ]}
      />

      <div className="grid grid-cols-1 @2xl:grid-cols-2 gap-5">
        {/* Global AI Policy */}
        <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#171717]">Global AI Access &amp; Models</h3>
            <Switch
              checked={aiCfg.globalAiEnabled}
              onCheckedChange={(v) => setAiCfg((p) => ({ ...p, globalAiEnabled: v }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Default Provider</Label>
              <Select
                value={aiCfg.defaultProvider}
                onValueChange={(v) => setAiCfg((p) => ({ ...p, defaultProvider: v as AiProvider }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PROVIDERS.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Default Model</Label>
              <Input
                value={aiCfg.defaultModel}
                onChange={(e) => setAiCfg((p) => ({ ...p, defaultModel: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Fallback Provider</Label>
              <Select
                value={aiCfg.fallbackProvider || "openrouter"}
                onValueChange={(v) =>
                  setAiCfg((p) => ({ ...p, fallbackProvider: v as AiProvider }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PROVIDERS.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Fallback Model</Label>
              <Input
                value={aiCfg.fallbackModel || ""}
                onChange={(e) => setAiCfg((p) => ({ ...p, fallbackModel: e.target.value }))}
              />
            </div>
          </div>

          <div className="space-y-2 pt-1">
            {[
              {
                key: "allowCompanyApi" as const,
                label: "Allow Company Admins to supply Workspace API Keys",
                val: aiCfg.allowCompanyApi,
              },
              {
                key: "allowPersonalApi" as const,
                label: "Allow Team Members to use Personal API Keys",
                val: aiCfg.allowPersonalApi,
              },
              {
                key: "allowVoiceAssistant" as const,
                label: "Enable Voice Assistant (STT/TTS)",
                val: aiCfg.allowVoiceAssistant,
              },
              {
                key: "allowCallAgent" as const,
                label: "Enable Real-time Call Agent",
                val: aiCfg.allowCallAgent,
              },
              {
                key: "allowAttachments" as const,
                label: "Allow Document & Image Attachments in AI Chat",
                val: aiCfg.allowAttachments,
              },
            ].map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between rounded-xl border border-[#EAE4D9] bg-[#FAF8F5] px-3 py-2 text-xs"
              >
                <span>{item.label}</span>
                <Switch
                  checked={item.val}
                  onCheckedChange={(v) => setAiCfg((p) => ({ ...p, [item.key]: v }))}
                />
              </div>
            ))}
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Allowed Providers</Label>
            <div className="flex flex-wrap gap-2 pt-1">
              {PROVIDERS.map((pr) => {
                const enabled = aiCfg.allowedProviders.includes(pr.id);
                return (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() =>
                      setAiCfg((p) => ({
                        ...p,
                        allowedProviders: enabled
                          ? p.allowedProviders.filter((x) => x !== pr.id)
                          : [...p.allowedProviders, pr.id],
                      }))
                    }
                    className={`rounded-full px-3 py-1 text-xs font-semibold border cursor-pointer ${
                      enabled
                        ? "border-[#008080] bg-[#008080]/10 text-[#008080]"
                        : "border-[#E9E4DC] bg-white text-[#6B7280]"
                    }`}
                  >
                    {pr.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Global Monthly Request Cap</Label>
            <Input
              type="number"
              min={0}
              value={aiCfg.globalMonthlyRequestCap}
              onChange={(e) =>
                setAiCfg((p) => ({ ...p, globalMonthlyRequestCap: Number(e.target.value) || 0 }))
              }
            />
          </div>
        </div>

        {/* Encrypted Platform Provider Keys */}
        <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-4">
          <div className="flex items-center gap-2">
            <KeyRound className="size-4 text-[#008080]" />
            <div>
              <h3 className="text-sm font-bold text-[#171717]">Platform Managed Provider Keys</h3>
              <p className="text-[11px] text-[#6B7280]">
                Encrypted server-side with AES-256-GCM. Keys never leave the backend.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            {(q.data?.secrets ?? []).length === 0 ? (
              <p className="text-xs text-[#6B7280] rounded-xl border border-dashed border-[#DFD8CA] p-3">
                No Platform provider keys saved yet. Add one below to enable Platform-managed AI.
              </p>
            ) : (
              ((q.data?.secrets ?? []) as Array<{
                id: string;
                provider: AiProvider;
                maskedKey: string;
                defaultModel: string;
                isActive: boolean;
              }>).map((sec) => (
                <div
                  key={sec.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#EAE4D9] bg-[#FAF8F5] p-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold uppercase text-[#171717]">{sec.provider}</span>
                      {sec.isActive && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                          <CheckCircle2 className="size-3" /> Active
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-[11px] text-[#6B7280]">
                      {sec.maskedKey} · Model: {sec.defaultModel}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 rounded-full text-[11px]"
                    disabled={testing}
                    onClick={() => void handleTest(sec.provider, sec.defaultModel)}
                  >
                    <Play className="size-3 mr-1" />
                    Test
                  </Button>
                </div>
              ))
            )}
          </div>

          <div className="border-t border-[#F2EFE9] pt-4 space-y-3">
            <h4 className="text-xs font-bold text-[#171717]">Add / Rotate Platform API Key</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Provider</Label>
                <Select
                  value={keyProvider}
                  onValueChange={(v) => {
                    const p = v as AiProvider;
                    setKeyProvider(p);
                    setKeyModel(PROVIDERS.find((x) => x.id === p)?.sampleModel || "gemini-2.5-flash");
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PROVIDERS.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Default Model</Label>
                <Input value={keyModel} onChange={(e) => setKeyModel(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">API Key</Label>
              <Input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder="Paste provider API key…"
              />
            </div>
            <div className="flex items-center justify-between text-xs">
              <span>Enable this provider key</span>
              <Switch checked={keyActive} onCheckedChange={setKeyActive} />
            </div>
            {testResult && (
              <div
                className={`rounded-xl px-3 py-2 text-xs ${
                  testResult.ok
                    ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                    : "bg-rose-50 text-rose-800 border border-rose-200"
                }`}
              >
                {testResult.ok ? "Connection verified successfully." : testResult.error}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={testing}
                onClick={() => void handleTest()}
              >
                Test Connection
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={saving || !apiKeyInput.trim()}
                className="bg-[#008080] hover:bg-[#006666] text-white"
                onClick={() => void handleSaveAll(true)}
              >
                Save Encrypted Key
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Per-Workspace AI Usage */}
      <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Cpu className="size-4 text-[#008080]" />
          <h3 className="text-sm font-bold text-[#171717]">30-Day AI Consumption by Workspace</h3>
        </div>
        {usageByWs.length === 0 ? (
          <p className="text-xs text-[#6B7280] py-4">No AI requests logged across workspaces yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E9E4DC] text-[11px] uppercase text-[#6B7280]">
                <tr>
                  <th className="py-2 pr-4">Workspace</th>
                  <th className="py-2 pr-4">Requests</th>
                  <th className="py-2 pr-4">Tokens</th>
                  <th className="py-2 pr-4">Errors</th>
                  <th className="py-2 pr-4">Est Cost</th>
                  <th className="py-2 text-right">Policy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2EFE9]">
                {usageByWs.map((row) => (
                  <tr key={row.workspaceId}>
                    <td className="py-2.5 pr-4 font-semibold text-[#171717]">
                      {row.companyName}
                    </td>
                    <td className="py-2.5 pr-4 tabular-nums">{row.requests.toLocaleString()}</td>
                    <td className="py-2.5 pr-4 tabular-nums">{row.tokens.toLocaleString()}</td>
                    <td className="py-2.5 pr-4 tabular-nums text-rose-600">{row.errors}</td>
                    <td className="py-2.5 pr-4 tabular-nums">{formatCentsUsd(row.costCents)}</td>
                    <td className="py-2.5 text-right">
                      <Link
                        to="/super-admin/workspaces/$workspaceId"
                        params={{ workspaceId: row.workspaceId }}
                        className="font-medium text-[#008080] hover:underline"
                      >
                        Configure
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
