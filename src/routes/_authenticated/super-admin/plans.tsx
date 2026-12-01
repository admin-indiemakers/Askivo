import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Layers, Plus, Pencil } from "lucide-react";
import { toast } from "sonner";
import { pageHead } from "@/lib/head";
import { listPlansAdminFn, upsertPlanAdminFn } from "@/lib/saas.functions";
import { DEFAULT_PLAN_ENTITLEMENTS } from "@/lib/entitlements";
import type { ModuleKey, PlanEntitlements } from "@/lib/saas-types";
import {
  MODULE_CATALOG,
  SaOverviewBanner,
  SaPageHeader,
  formatCentsUsd,
} from "@/components/nexus/super-admin-shell";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/_authenticated/super-admin/plans")({
  head: pageHead("Plans & Features", "Configure SaaS subscription tiers, quotas, and module entitlements."),
  component: PlansAdminPage,
});

interface PlanDraft {
  id: string;
  name: string;
  slug: string;
  description: string;
  monthlyPriceCents: number;
  annualPriceCents: number;
  isActive: boolean;
  isDefault: boolean;
  sortOrder: number;
  maxMembers: number;
  maxProjects: number;
  maxStorageMb: number;
  monthlyAiRequests: number;
  monthlyAiTokens: number;
  aiSpendLimitCents: number;
  entitlements: PlanEntitlements;
}

function PlansAdminPage() {
  const qc = useQueryClient();
  const listPlans = useServerFn(listPlansAdminFn);
  const savePlan = useServerFn(upsertPlanAdminFn);

  const plansQuery = useQuery({ queryKey: ["sa-plans"], queryFn: () => listPlans() });
  const [editing, setEditing] = useState<PlanDraft | null>(null);
  const [saving, setSaving] = useState(false);

  const rows = plansQuery.data ?? [];

  const openEditor = (raw?: (typeof rows)[number]) => {
    if (!raw) {
      setEditing({
        id: `custom-${Date.now().toString(36)}`,
        name: "Custom Tier",
        slug: `custom-${Date.now().toString(36)}`,
        description: "",
        monthlyPriceCents: 0,
        annualPriceCents: 0,
        isActive: true,
        isDefault: false,
        sortOrder: (rows.length + 1) * 10,
        maxMembers: 50,
        maxProjects: 30,
        maxStorageMb: 10000,
        monthlyAiRequests: 5000,
        monthlyAiTokens: 5000000,
        aiSpendLimitCents: 10000,
        entitlements: { ...DEFAULT_PLAN_ENTITLEMENTS },
      });
      return;
    }
    const entRaw = (raw.entitlements || {}) as Partial<PlanEntitlements>;
    setEditing({
      id: raw.id,
      name: raw.name,
      slug: raw.slug,
      description: raw.description || "",
      monthlyPriceCents: Number(raw.monthly_price_cents || 0),
      annualPriceCents: Number(raw.annual_price_cents || 0),
      isActive: raw.is_active,
      isDefault: raw.is_default,
      sortOrder: Number(raw.sort_order || 10),
      maxMembers: Number(raw.max_members || 10),
      maxProjects: Number(raw.max_projects || 10),
      maxStorageMb: Number(raw.max_storage_mb || 500),
      monthlyAiRequests: Number(raw.monthly_ai_requests || 500),
      monthlyAiTokens: Number(raw.monthly_ai_tokens || 500000),
      aiSpendLimitCents: Number(raw.ai_spend_limit_cents || 1000),
      entitlements: { ...DEFAULT_PLAN_ENTITLEMENTS, ...entRaw },
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await savePlan({ data: editing });
      toast.success(`Saved plan "${editing.name}"`);
      setEditing(null);
      await qc.invalidateQueries({ queryKey: ["sa-plans"] });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <SaPageHeader
        badge="Entitlements & Quotas"
        title="Plans & Features"
        description="Define platform subscription tiers, quotas, AI access options, and module matrices enforced across workspaces."
        actions={
          <Button
            size="sm"
            className="h-9 rounded-full bg-[#008080] hover:bg-[#006666] text-white text-xs px-4"
            onClick={() => openEditor()}
          >
            <Plus className="size-3.5 mr-1.5" />
            New Plan Tier
          </Button>
        }
      />

      <SaOverviewBanner
        icon={Layers}
        title="SaaS Plans & Module Entitlements"
        subtitle="Changes automatically enforce upper limits inside all assigned workspaces"
        metrics={[
          { label: "Total Plans", value: rows.length },
          { label: "Active Plans", value: rows.filter((r) => r.is_active).length },
          { label: "Default Plan", value: rows.find((r) => r.is_default)?.name || "Free" },
        ]}
      />

      <div className="grid grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3 gap-4">
        {rows.map((p) => {
          const ent = (p.entitlements || {}) as Partial<PlanEntitlements>;
          const enabledCount = MODULE_CATALOG.filter((m) => ent[m.key] !== false).length;
          return (
            <div
              key={p.id}
              className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 flex flex-col justify-between gap-4 shadow-2xs"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-[#171717]">{p.name}</h3>
                      {p.is_default && (
                        <span className="rounded-full bg-[#008080]/10 px-2 py-0.5 text-[10px] font-bold text-[#008080]">
                          Default
                        </span>
                      )}
                      {!p.is_active && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                          Inactive
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#6B7280] mt-0.5">{p.description}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-lg font-extrabold text-[#171717] tabular-nums">
                      {formatCentsUsd(p.monthly_price_cents)}
                    </p>
                    <p className="text-[10px] text-[#6B7280]">per month</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#F2EFE9] bg-[#FAF8F5] p-3 text-xs">
                  <div>
                    <span className="text-[#6B7280]">Max Members:</span>{" "}
                    <b>{p.max_members}</b>
                  </div>
                  <div>
                    <span className="text-[#6B7280]">Max Projects:</span>{" "}
                    <b>{p.max_projects}</b>
                  </div>
                  <div>
                    <span className="text-[#6B7280]">Storage:</span>{" "}
                    <b>{p.max_storage_mb} MB</b>
                  </div>
                  <div>
                    <span className="text-[#6B7280]">AI Reqs/mo:</span>{" "}
                    <b>{Number(p.monthly_ai_requests).toLocaleString()}</b>
                  </div>
                </div>

                <p className="text-[11px] text-[#4B5563]">
                  <b>{enabledCount}</b> / {MODULE_CATALOG.length} modules enabled · AI modes:{" "}
                  {[
                    ent.aiPlatformApi !== false && "Platform",
                    ent.aiCompanyApi !== false && "Company",
                    ent.aiPersonalApi !== false && "Personal",
                  ]
                    .filter(Boolean)
                    .join(", ") || "None"}
                </p>
              </div>

              <Button
                size="sm"
                variant="outline"
                className="w-full rounded-full border-[#E9E4DC] text-xs"
                onClick={() => openEditor(p)}
              >
                <Pencil className="size-3.5 mr-1.5" />
                Edit Plan &amp; Entitlements
              </Button>
            </div>
          );
        })}
      </div>

      {/* Plan Editor Dialog */}
      <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-2xl rounded-[24px] border-[#EAE4D9] bg-[#FAF8F5] max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Edit Plan: {editing?.name}
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6B7280]">
              Adjust pricing, resource quotas, AI access policies, and enabled product modules.
            </DialogDescription>
          </DialogHeader>
          {editing && (
            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl border border-[#EAE4D9] bg-white p-4">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Plan Name</Label>
                  <Input
                    required
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Slug</Label>
                  <Input
                    required
                    value={editing.slug}
                    onChange={(e) => setEditing({ ...editing, slug: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Monthly Price (cents)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={editing.monthlyPriceCents}
                    onChange={(e) =>
                      setEditing({ ...editing, monthlyPriceCents: Number(e.target.value) || 0 })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Annual Price (cents)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={editing.annualPriceCents}
                    onChange={(e) =>
                      setEditing({ ...editing, annualPriceCents: Number(e.target.value) || 0 })
                    }
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <Label className="text-xs font-semibold">Description</Label>
                  <Textarea
                    rows={2}
                    value={editing.description}
                    onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  />
                </div>
                <div className="flex items-center justify-between text-xs pt-1">
                  <span>Active Plan</span>
                  <Switch
                    checked={editing.isActive}
                    onCheckedChange={(v) => setEditing({ ...editing, isActive: v })}
                  />
                </div>
                <div className="flex items-center justify-between text-xs pt-1">
                  <span>Default for New Workspaces</span>
                  <Switch
                    checked={editing.isDefault}
                    onCheckedChange={(v) => setEditing({ ...editing, isDefault: v })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-2xl border border-[#EAE4D9] bg-white p-4">
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Max Members</Label>
                  <Input
                    type="number"
                    min={1}
                    value={editing.maxMembers}
                    onChange={(e) =>
                      setEditing({ ...editing, maxMembers: Number(e.target.value) || 1 })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Max Projects</Label>
                  <Input
                    type="number"
                    min={1}
                    value={editing.maxProjects}
                    onChange={(e) =>
                      setEditing({ ...editing, maxProjects: Number(e.target.value) || 1 })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Max Storage (MB)</Label>
                  <Input
                    type="number"
                    min={50}
                    value={editing.maxStorageMb}
                    onChange={(e) =>
                      setEditing({ ...editing, maxStorageMb: Number(e.target.value) || 50 })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Monthly AI Requests</Label>
                  <Input
                    type="number"
                    min={0}
                    value={editing.monthlyAiRequests}
                    onChange={(e) =>
                      setEditing({ ...editing, monthlyAiRequests: Number(e.target.value) || 0 })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Monthly AI Tokens</Label>
                  <Input
                    type="number"
                    min={0}
                    value={editing.monthlyAiTokens}
                    onChange={(e) =>
                      setEditing({ ...editing, monthlyAiTokens: Number(e.target.value) || 0 })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">AI Spend Limit (cents)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={editing.aiSpendLimitCents}
                    onChange={(e) =>
                      setEditing({ ...editing, aiSpendLimitCents: Number(e.target.value) || 0 })
                    }
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-[#EAE4D9] bg-white p-4 space-y-3">
                <p className="text-xs font-bold text-[#171717]">Included Modules &amp; AI Key Rights</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {MODULE_CATALOG.map((m) => (
                    <label
                      key={m.key}
                      className="flex items-center justify-between rounded-lg border border-[#EAE4D9] bg-[#FAF8F5] px-2.5 py-1.5 text-xs cursor-pointer"
                    >
                      <span className="truncate">{m.label}</span>
                      <Switch
                        checked={editing.entitlements[m.key as ModuleKey] !== false}
                        onCheckedChange={(v) =>
                          setEditing({
                            ...editing,
                            entitlements: { ...editing.entitlements, [m.key]: v },
                          })
                        }
                      />
                    </label>
                  ))}
                  <label className="flex items-center justify-between rounded-lg border border-[#EAE4D9] bg-[#FAF8F5] px-2.5 py-1.5 text-xs cursor-pointer">
                    <span>AI Platform Key</span>
                    <Switch
                      checked={editing.entitlements.aiPlatformApi !== false}
                      onCheckedChange={(v) =>
                        setEditing({
                          ...editing,
                          entitlements: { ...editing.entitlements, aiPlatformApi: v },
                        })
                      }
                    />
                  </label>
                  <label className="flex items-center justify-between rounded-lg border border-[#EAE4D9] bg-[#FAF8F5] px-2.5 py-1.5 text-xs cursor-pointer">
                    <span>AI Company Key</span>
                    <Switch
                      checked={editing.entitlements.aiCompanyApi !== false}
                      onCheckedChange={(v) =>
                        setEditing({
                          ...editing,
                          entitlements: { ...editing.entitlements, aiCompanyApi: v },
                        })
                      }
                    />
                  </label>
                  <label className="flex items-center justify-between rounded-lg border border-[#EAE4D9] bg-[#FAF8F5] px-2.5 py-1.5 text-xs cursor-pointer">
                    <span>AI Personal Key</span>
                    <Switch
                      checked={editing.entitlements.aiPersonalApi !== false}
                      onCheckedChange={(v) =>
                        setEditing({
                          ...editing,
                          entitlements: { ...editing.entitlements, aiPersonalApi: v },
                        })
                      }
                    />
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={saving} className="bg-[#008080] text-white px-5">
                  {saving ? "Saving…" : "Save Plan"}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
