import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, CalendarPlus, Pencil } from "lucide-react";
import { toast } from "sonner";
import { pageHead } from "@/lib/head";
import { listSubscriptionsAdminFn, updateSubscriptionAdminFn } from "@/lib/saas.functions";
import type { BillingCycle, PaymentStatus, SubscriptionStatus } from "@/lib/saas-types";
import {
  SaOverviewBanner,
  SaPageHeader,
  SaStatusPill,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/super-admin/subscriptions")({
  head: pageHead("Subscriptions", "Workspace plans, trials, billing lifecycle, and subscription history."),
  component: SubscriptionsAdminPage,
});

function SubscriptionsAdminPage() {
  const qc = useQueryClient();
  const listSubs = useServerFn(listSubscriptionsAdminFn);
  const updateSub = useServerFn(updateSubscriptionAdminFn);

  const q = useQuery({ queryKey: ["sa-subscriptions"], queryFn: () => listSubs() });

  const [editItem, setEditItem] = useState<{
    workspaceId: string;
    companyName: string;
    planId: string;
    status: SubscriptionStatus;
    billingCycle: BillingCycle;
    paymentStatus: PaymentStatus;
    trialEndsAt: string;
    renewsAt: string;
    reason: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  const subs = q.data?.subscriptions ?? [];
  const workspaces = q.data?.workspaces ?? [];
  const plans = q.data?.plans ?? [];
  const history = q.data?.history ?? [];

  const wsMap = new Map(workspaces.map((w) => [w.id, w]));
  const planMap = new Map(plans.map((p) => [p.id, p]));

  const invalidate = async () => {
    await qc.invalidateQueries({ queryKey: ["sa-subscriptions"] });
    await qc.invalidateQueries({ queryKey: ["sa-workspaces"] });
    await qc.invalidateQueries({ queryKey: ["sa-overview"] });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editItem) return;
    setSaving(true);
    try {
      await updateSub({
        data: {
          workspaceId: editItem.workspaceId,
          planId: editItem.planId,
          status: editItem.status,
          billingCycle: editItem.billingCycle,
          paymentStatus: editItem.paymentStatus,
          trialEndsAt: editItem.trialEndsAt || null,
          renewsAt: editItem.renewsAt || null,
          reason: editItem.reason || "Updated in Subscriptions console",
        },
      });
      toast.success(`Subscription updated for ${editItem.companyName}`);
      setEditItem(null);
      await invalidate();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <SaPageHeader
        badge="Billing & Lifecycle"
        title="Workspace Subscriptions"
        description="Assign plans manually, manage trial windows, track payment status, and inspect plan change history."
      />

      <SaOverviewBanner
        icon={CreditCard}
        title="Subscription Portfolio"
        subtitle="Only verified paid and active records contribute to platform revenue figures"
        metrics={[
          { label: "Total Subscriptions", value: subs.length },
          {
            label: "Active / Trialing",
            value: subs.filter((s) => s.status === "active" || s.status === "trialing").length,
          },
          {
            label: "Past Due / Expired",
            value: subs.filter((s) => s.status === "past_due" || s.status === "expired").length,
          },
        ]}
      />

      <div className="rounded-[20px] border border-[#E9E4DC] bg-white overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#FAF6EE] border-b border-[#E9E4DC] text-[11px] uppercase text-[#6B7280]">
            <tr>
              <th className="px-4 py-3">Company Workspace</th>
              <th className="px-4 py-3">Plan</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Billing</th>
              <th className="px-4 py-3">Payment</th>
              <th className="px-4 py-3">Trial / Renewal</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F2EFE9]">
            {subs.map((s) => {
              const ws = wsMap.get(s.workspace_id);
              const pl = planMap.get(s.plan_id);
              return (
                <tr key={s.id} className="hover:bg-[#FAF6EE]/40">
                  <td className="px-4 py-3 font-bold text-[#171717]">
                    {ws?.company_name || s.workspace_id}
                  </td>
                  <td className="px-4 py-3 font-semibold text-[#008080]">
                    {pl?.name || s.plan_id}
                  </td>
                  <td className="px-4 py-3">
                    <SaStatusPill status={s.status} />
                  </td>
                  <td className="px-4 py-3 capitalize">{s.billing_cycle}</td>
                  <td className="px-4 py-3 capitalize">{s.payment_status}</td>
                  <td className="px-4 py-3 text-[#6B7280]">
                    {s.trial_ends_at
                      ? `Trial ends ${new Date(s.trial_ends_at).toLocaleDateString()}`
                      : s.renews_at
                        ? `Renews ${new Date(s.renews_at).toLocaleDateString()}`
                        : "—"}
                  </td>
                  <td className="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 text-[11px]"
                      onClick={async () => {
                        const base = s.trial_ends_at ? Date.parse(s.trial_ends_at) : Date.now();
                        const extended = new Date(Math.max(base, Date.now()) + 14 * 86_400_000).toISOString();
                        await updateSub({
                          data: {
                            workspaceId: s.workspace_id,
                            planId: s.plan_id,
                            status: "trialing",
                            billingCycle: "trial",
                            paymentStatus: s.payment_status as PaymentStatus,
                            trialEndsAt: extended,
                            reason: "Extended trial by 14 days",
                          },
                        });
                        toast.success("Extended trial by 14 days");
                        await invalidate();
                      }}
                    >
                      <CalendarPlus className="size-3.5 mr-1 text-[#008080]" />
                      +14d Trial
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 rounded-full text-[11px]"
                      onClick={() =>
                        setEditItem({
                          workspaceId: s.workspace_id,
                          companyName: ws?.company_name || s.workspace_id,
                          planId: s.plan_id,
                          status: s.status as SubscriptionStatus,
                          billingCycle: s.billing_cycle as BillingCycle,
                          paymentStatus: s.payment_status as PaymentStatus,
                          trialEndsAt: s.trial_ends_at ? s.trial_ends_at.slice(0, 10) : "",
                          renewsAt: s.renews_at ? s.renews_at.slice(0, 10) : "",
                          reason: "",
                        })
                      }
                    >
                      <Pencil className="size-3 mr-1" />
                      Edit
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Subscription History */}
      <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-3">
        <h3 className="text-sm font-bold text-[#171717]">Subscription Change History</h3>
        {history.length === 0 ? (
          <p className="text-xs text-[#6B7280] py-3">No subscription transitions logged yet.</p>
        ) : (
          <div className="divide-y divide-[#F2EFE9]">
            {history.slice(0, 20).map((h) => (
              <div key={h.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span>
                  <b>{wsMap.get(h.workspace_id)?.company_name || h.workspace_id}</b>:{" "}
                  {h.previous_plan_id || "none"} → <b>{h.new_plan_id}</b> ({h.new_status}) ·{" "}
                  <span className="text-[#6B7280]">{h.reason}</span>
                </span>
                <span className="text-[11px] text-[#6B7280]">
                  {new Date(h.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Edit Subscription Modal */}
      <Dialog open={Boolean(editItem)} onOpenChange={(o) => !o && setEditItem(null)}>
        <DialogContent className="max-w-md rounded-[24px] border-[#EAE4D9] bg-[#FAF8F5]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Edit Subscription: {editItem?.companyName}
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6B7280]">
              Upgrade, downgrade, mark manual/paid status, or update renewal dates.
            </DialogDescription>
          </DialogHeader>
          {editItem && (
            <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Plan</Label>
                <Select
                  value={editItem.planId}
                  onValueChange={(v) => setEditItem({ ...editItem, planId: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {plans.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Status</Label>
                  <Select
                    value={editItem.status}
                    onValueChange={(v) =>
                      setEditItem({ ...editItem, status: v as SubscriptionStatus })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="trialing">Trialing</SelectItem>
                      <SelectItem value="past_due">Past Due</SelectItem>
                      <SelectItem value="expired">Expired</SelectItem>
                      <SelectItem value="canceled">Canceled</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Billing Cycle</Label>
                  <Select
                    value={editItem.billingCycle}
                    onValueChange={(v) =>
                      setEditItem({ ...editItem, billingCycle: v as BillingCycle })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="monthly">Monthly</SelectItem>
                      <SelectItem value="annual">Annual</SelectItem>
                      <SelectItem value="manual">Manual</SelectItem>
                      <SelectItem value="trial">Trial</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Payment Status</Label>
                <Select
                  value={editItem.paymentStatus}
                  onValueChange={(v) =>
                    setEditItem({ ...editItem, paymentStatus: v as PaymentStatus })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="paid">Paid</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="overdue">Overdue</SelectItem>
                    <SelectItem value="manual">Manual</SelectItem>
                    <SelectItem value="none">None</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Trial Ends</Label>
                  <Input
                    type="date"
                    value={editItem.trialEndsAt}
                    onChange={(e) => setEditItem({ ...editItem, trialEndsAt: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Renews At</Label>
                  <Input
                    type="date"
                    value={editItem.renewsAt}
                    onChange={(e) => setEditItem({ ...editItem, renewsAt: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Change Reason</Label>
                <Input
                  value={editItem.reason}
                  onChange={(e) => setEditItem({ ...editItem, reason: e.target.value })}
                  placeholder="Contract upgrade / manual activation"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setEditItem(null)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={saving} className="bg-[#008080] text-white">
                  {saving ? "Saving…" : "Save Changes"}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
