import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { BarChart3 } from "lucide-react";
import { pageHead } from "@/lib/head";
import { getPlatformAnalyticsFn } from "@/lib/saas.functions";
import {
  SaOverviewBanner,
  SaPageHeader,
  formatCentsUsd,
  formatStorageBytes,
} from "@/components/nexus/super-admin-shell";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/super-admin/analytics")({
  head: pageHead("Platform Analytics", "Workspace growth, AI telemetry, feature adoption and storage."),
  component: PlatformAnalyticsPage,
});

function PlatformAnalyticsPage() {
  const [days, setDays] = useState<number>(30);
  const getAnalytics = useServerFn(getPlatformAnalyticsFn);

  const q = useQuery({
    queryKey: ["sa-analytics", days],
    queryFn: () => getAnalytics({ data: { days } }),
  });

  const s = q.data?.summary;
  const maxDailyAi = Math.max(1, ...(q.data?.dailySeries ?? []).map((d) => d.aiRequests));

  return (
    <div className="space-y-6">
      <SaPageHeader
        badge="Telemetry & Growth"
        title="Platform Analytics"
        description="Real usage, paid MRR, AI reliability, storage consumption, and feature adoption from live database records."
        actions={
          <Select value={String(days)} onValueChange={(v) => setDays(Number(v))}>
            <SelectTrigger className="h-9 w-[140px] rounded-full border-[#E9E4DC] bg-white text-xs font-medium">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">Last 7 days</SelectItem>
              <SelectItem value="30">Last 30 days</SelectItem>
              <SelectItem value="90">Last 90 days</SelectItem>
            </SelectContent>
          </Select>
        }
      />

      <SaOverviewBanner
        icon={BarChart3}
        title={`Askivo Platform Analytics (${days}d)`}
        subtitle="Computed solely from persisted tenant activity and paid subscriptions"
        metrics={[
          { label: "Active Users (7d)", value: s?.activeUsers7d ?? "—" },
          { label: "Paid MRR", value: s ? formatCentsUsd(s.actualMrrCents) : "—" },
          { label: `AI Error Rate (${days}d)`, value: s ? `${s.aiErrorRatePct}%` : "—" },
          { label: "Total Storage", value: s ? formatStorageBytes(s.totalStorageBytes) : "—" },
        ]}
      />

      {q.isLoading ? (
        <div className="h-64 rounded-[20px] bg-[#FAF8F5] animate-pulse" />
      ) : (
        <>
          <div className="grid grid-cols-1 @2xl:grid-cols-2 gap-5">
            {/* Daily AI Request Activity */}
            <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#171717]">Daily Activity Trend (Up to 30d)</h3>
                <span className="text-xs text-[#6B7280]">{s?.aiRequests ?? 0} total AI reqs</span>
              </div>
              <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                {(q.data?.dailySeries ?? []).slice(-14).map((d) => (
                  <div key={d.date} className="flex items-center gap-3 text-xs">
                    <span className="w-20 font-mono text-[11px] text-[#6B7280] shrink-0">
                      {d.date}
                    </span>
                    <div className="flex-1 h-2.5 rounded-full bg-[#FAF6EE] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#008080]"
                        style={{ width: `${Math.round((d.aiRequests / maxDailyAi) * 100)}%` }}
                      />
                    </div>
                    <span className="w-28 text-right text-[11px] text-[#4B5563] tabular-nums shrink-0">
                      {d.aiRequests} AI · {d.workspaces} ws · {d.users} usr
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Subscription Distribution */}
            <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#171717]">Subscription Plan Distribution</h3>
              <div className="space-y-2.5">
                {(q.data?.subscriptionBreakdown ?? []).map((row) => (
                  <div
                    key={row.planId}
                    className="flex items-center justify-between rounded-xl border border-[#EAE4D9] bg-[#FAF8F5] px-3.5 py-2.5 text-xs"
                  >
                    <span className="font-bold text-[#171717]">{row.name}</span>
                    <span className="text-[#4B5563] tabular-nums">
                      <b>{row.count}</b> workspaces · <span className="text-[#008080]">{row.paidCount} paid</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 @3xl:grid-cols-3 gap-5">
            {/* Feature Adoption */}
            <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#171717]">Module Entitlement Adoption</h3>
              <div className="space-y-2.5">
                {(q.data?.featureAdoption ?? []).map((f) => (
                  <div key={f.feature} className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="font-medium text-[#171717] capitalize">
                        {f.feature.replace(/([A-Z])/g, " $1")}
                      </span>
                      <span className="text-[#6B7280] tabular-nums">
                        {f.enabledWorkspaces} ({f.pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#FAF6EE] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#008080]"
                        style={{ width: `${f.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* AI by Model */}
            <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#171717]">AI Usage by Model</h3>
              {(q.data?.aiByModel ?? []).length === 0 ? (
                <p className="text-xs text-[#6B7280] py-4">No AI requests logged.</p>
              ) : (
                <div className="space-y-2">
                  {(q.data?.aiByModel ?? []).map((m) => (
                    <div
                      key={`${m.provider}:${m.model}`}
                      className="rounded-xl border border-[#EAE4D9] bg-[#FAF8F5] p-3 text-xs"
                    >
                      <p className="font-bold text-[#171717] truncate">
                        {m.provider} · {m.model}
                      </p>
                      <p className="text-[11px] text-[#6B7280] mt-0.5 tabular-nums">
                        {m.requests} reqs · {m.tokens.toLocaleString()} tokens · {m.errors} errors
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Storage Consumption by Tenant */}
            <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#171717]">Storage by Workspace</h3>
              <div className="space-y-2">
                {(q.data?.storageByWorkspace ?? []).map((w) => (
                  <div
                    key={w.workspaceId}
                    className="flex items-center justify-between rounded-xl border border-[#EAE4D9] bg-[#FAF8F5] px-3 py-2 text-xs"
                  >
                    <span className="font-semibold text-[#171717] truncate">{w.companyName}</span>
                    <span className="font-mono text-[#008080] shrink-0">
                      {formatStorageBytes(w.storageBytes)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
