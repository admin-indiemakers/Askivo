import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Building2,
  Cpu,
  CreditCard,
  LifeBuoy,
  Mail,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import { pageHead } from "@/lib/head";
import { getPlatformOverviewFn } from "@/lib/saas.functions";
import { useStore } from "@/lib/store";
import {
  SaOverviewBanner,
  SaPageHeader,
  SaStatusPill,
  formatCentsUsd,
} from "@/components/nexus/super-admin-shell";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/super-admin/")({
  head: pageHead("Super Admin Overview", "Platform-wide SaaS health, workspaces, AI usage and alerts."),
  component: SuperAdminOverviewPage,
});

function SuperAdminOverviewPage() {
  const { state } = useStore();
  const [rangeDays, setRangeDays] = useState<number>(30);
  const fetchOverview = useServerFn(getPlatformOverviewFn);

  const q = useQuery({
    queryKey: ["sa-overview", rangeDays],
    queryFn: () => fetchOverview({ data: { rangeDays } }),
  });

  const ovData = q.data as
    | {
        stats?: import("@/lib/saas-types").PlatformOverviewStats;
        recentWorkspaces?: Array<{
          workspace: import("@/lib/saas-types").TenantWorkspace;
          planName: string;
          memberCount: number;
          projectCount: number;
          aiRequests: number;
        }>;
        suspendedWorkspaces?: import("@/lib/saas-types").TenantWorkspace[];
        companiesApproachingLimits?: Array<{
          workspaceId: string;
          companyName: string;
          maxPct: number;
          memberPct: number;
          projectPct: number;
          storagePct: number;
          aiPct: number;
        }>;
        aiByProvider?: Array<{
          provider: string;
          requests: number;
          tokens: number;
          errors: number;
          costCents: number;
        }>;
        pendingInvitations?: Array<{
          id: string;
          workspaceId: string;
          companyName: string;
          email: string;
          name: string;
          role: string;
          expiresAt: string;
          createdAt: string;
        }>;
        supportTickets?: Array<{
          id: string;
          workspaceId: string;
          companyName: string;
          subject: string;
          priority: string;
          status: string;
          createdAt: string;
          updatedAt: string;
        }>;
        securityAlerts?: Array<{
          id: string;
          actorEmail: string;
          action: string;
          status: string;
          workspaceName: string;
          createdAt: string;
        }>;
        recentAuditLogs?: import("@/lib/saas-types").PlatformAuditLog[];
      }
    | undefined;
  const stats = ovData?.stats;

  return (
    <div className="space-y-6">
      <SaPageHeader
        badge="Askivo Platform"
        title="Platform Overview"
        description="Real-time governance across all company workspaces, subscriptions, AI usage, security and support."
        actions={
          <>
            <Select value={String(rangeDays)} onValueChange={(v) => setRangeDays(Number(v))}>
              <SelectTrigger className="h-9 w-[135px] rounded-full border-[#E9E4DC] bg-white text-xs font-medium">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="7">Last 7 days</SelectItem>
                <SelectItem value="30">Last 30 days</SelectItem>
                <SelectItem value="90">Last 90 days</SelectItem>
              </SelectContent>
            </Select>
            <Button asChild size="sm" className="h-9 rounded-full bg-[#008080] hover:bg-[#006666] text-white text-xs px-4">
              <Link to="/super-admin/workspaces" search={{ create: "1" }}>
                <Plus className="size-3.5 mr-1.5" />
                Create Workspace
              </Link>
            </Button>
          </>
        }
      />

      {state.multiTenantSetupRequired && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900">
          Multi-tenant SaaS database migration is pending. Apply{" "}
          <code className="font-mono font-semibold">
            supabase/migrations/20261130120000_multi_tenant_super_admin.sql
          </code>{" "}
          in Supabase SQL Editor to populate live multi-company tables.
        </div>
      )}

      <SaOverviewBanner
        icon={ShieldCheck}
        title="Askivo SaaS Platform Health"
        subtitle={`Live metrics across the last ${rangeDays} days · ${stats?.openSupportTicketsCount ?? 0} open tickets · ${stats?.securityAlertsCount ?? 0} security alerts`}
        metrics={[
          {
            label: "Total Workspaces",
            value: stats?.totalWorkspaces ?? "—",
            hint: stats ? `${stats.activeWorkspaces} active · ${stats.trialWorkspaces} trial` : undefined,
          },
          {
            label: "Registered Users",
            value: stats?.totalUsers ?? "—",
            hint: stats ? `${stats.activeUsers} active · ${stats.suspendedUsers} suspended` : undefined,
          },
          {
            label: "Subscriptions",
            value: stats?.activeSubscriptions ?? "—",
            hint: stats ? `${stats.expiredSubscriptions} attention needed` : undefined,
          },
          {
            label: `AI Requests (${rangeDays}d)`,
            value: stats ? stats.aiRequests30d.toLocaleString() : "—",
            hint: stats ? `${stats.aiTokens30d.toLocaleString()} tokens` : undefined,
          },
        ]}
      />

      {q.isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-44 rounded-[20px] border border-[#E9E4DC] bg-[#FAF8F5] animate-pulse" />
          ))}
        </div>
      ) : q.error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-xs text-rose-800">
          Failed to load platform overview: {(q.error as Error).message}
        </div>
      ) : (
        <>
          {/* Quick Summary KPIs */}
          <div className="grid grid-cols-1 @sm:grid-cols-2 @3xl:grid-cols-4 gap-3.5">
            <Link
              to="/super-admin/workspaces"
              className="rounded-[20px] border border-[#E9E4DC] bg-white p-4 hover:border-[#008080]/40 transition-colors"
            >
              <div className="flex items-center justify-between text-[#6B7280] text-xs">
                <span>Suspended Workspaces</span>
                <Building2 className="size-4 text-rose-500" />
              </div>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#171717]">
                {stats?.suspendedWorkspaces ?? 0}
              </p>
              <p className="mt-1 text-[11px] text-[#6B7280]">
                {stats?.archivedWorkspaces ?? 0} archived
              </p>
            </Link>

            <Link
              to="/super-admin/ai"
              className="rounded-[20px] border border-[#E9E4DC] bg-white p-4 hover:border-[#008080]/40 transition-colors"
            >
              <div className="flex items-center justify-between text-[#6B7280] text-xs">
                <span>Estimated AI Cost ({rangeDays}d)</span>
                <Cpu className="size-4 text-[#008080]" />
              </div>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#171717]">
                {formatCentsUsd(stats?.aiCostCents30d ?? 0)}
              </p>
              <p className="mt-1 text-[11px] text-[#6B7280]">
                {stats?.aiErrors30d ?? 0} failed requests
              </p>
            </Link>

            <Link
              to="/super-admin/users"
              className="rounded-[20px] border border-[#E9E4DC] bg-white p-4 hover:border-[#008080]/40 transition-colors"
            >
              <div className="flex items-center justify-between text-[#6B7280] text-xs">
                <span>Pending Invitations</span>
                <Mail className="size-4 text-amber-600" />
              </div>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#171717]">
                {stats?.pendingInvitationsCount ?? 0}
              </p>
              <p className="mt-1 text-[11px] text-[#6B7280]">Unclaimed admin &amp; member invites</p>
            </Link>

            <Link
              to="/super-admin/support"
              className="rounded-[20px] border border-[#E9E4DC] bg-white p-4 hover:border-[#008080]/40 transition-colors"
            >
              <div className="flex items-center justify-between text-[#6B7280] text-xs">
                <span>Open Support Tickets</span>
                <LifeBuoy className="size-4 text-[#008080]" />
              </div>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#171717]">
                {stats?.openSupportTicketsCount ?? 0}
              </p>
              <p className="mt-1 text-[11px] text-[#6B7280]">Active workspace requests</p>
            </Link>
          </div>

          <div className="grid grid-cols-1 @3xl:grid-cols-3 gap-5">
            {/* Recently Created Workspaces */}
            <div className="@3xl:col-span-2 rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[#171717]">Recently Created &amp; Active Workspaces</h3>
                  <p className="text-xs text-[#6B7280]">Click any company workspace to administer limits, modules, billing, or support.</p>
                </div>
                <Button asChild variant="ghost" size="sm" className="text-xs text-[#008080]">
                  <Link to="/super-admin/workspaces">
                    View all <ArrowRight className="size-3.5 ml-1" />
                  </Link>
                </Button>
              </div>
              <div className="divide-y divide-[#F2EFE9]">
                {(ovData?.recentWorkspaces ?? []).length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#6B7280]">No workspaces provisioned yet.</p>
                ) : (
                  (ovData?.recentWorkspaces ?? []).map((item) => (
                    <Link
                      key={item.workspace.id}
                      to="/super-admin/workspaces/$workspaceId"
                      params={{ workspaceId: item.workspace.id }}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 hover:bg-[#FAF6EE]/60 px-2 -mx-2 rounded-xl transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-[#171717] truncate">
                            {item.workspace.companyName}
                          </span>
                          <SaStatusPill status={item.workspace.status} />
                          <span className="rounded-full bg-[#FAF6EE] border border-[#EAE4D9] px-2 py-0.5 text-[10px] font-medium text-[#4B5563]">
                            {item.planName}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#6B7280]">
                          /{item.workspace.slug} · Created {new Date(item.workspace.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-4 text-xs text-[#4B5563] tabular-nums">
                        <span>{item.memberCount} members</span>
                        <span>{item.projectCount} projects</span>
                        <span className="text-[#008080] font-semibold">{item.aiRequests} AI reqs</span>
                      </div>
                    </Link>
                  ))
                )}
              </div>
            </div>

            {/* Companies Approaching Usage Limits */}
            <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#171717]">Approaching Quota Limits</h3>
                <AlertTriangle className="size-4 text-amber-500" />
              </div>
              {(ovData?.companiesApproachingLimits ?? []).length === 0 ? (
                <p className="text-xs text-[#6B7280] py-6 text-center">
                  All companies are below 75% of member, project, storage, and AI limits.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {(ovData?.companiesApproachingLimits ?? []).map((item) => (
                    <Link
                      key={item.workspaceId}
                      to="/super-admin/workspaces/$workspaceId"
                      params={{ workspaceId: item.workspaceId }}
                      className="block rounded-xl border border-amber-200 bg-amber-50/60 p-3 hover:bg-amber-50 transition-colors"
                    >
                      <div className="flex items-center justify-between text-xs font-bold text-[#171717]">
                        <span>{item.companyName}</span>
                        <span className="text-amber-800">{item.maxPct}% peak</span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#6B7280]">
                        Members {item.memberPct}% · Projects {item.projectPct}% · Storage {item.storagePct}% · AI {item.aiPct}%
                      </p>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 @3xl:grid-cols-3 gap-5">
            {/* AI Provider Usage */}
            <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#171717]">AI Provider Usage ({rangeDays}d)</h3>
                <Link to="/super-admin/ai" className="text-xs font-medium text-[#008080] hover:underline">
                  Configure
                </Link>
              </div>
              {(ovData?.aiByProvider ?? []).length === 0 ? (
                <p className="text-xs text-[#6B7280] py-4">No AI requests logged in this window.</p>
              ) : (
                <div className="space-y-2.5">
                  {(ovData?.aiByProvider ?? []).map((p) => (
                    <div key={p.provider} className="rounded-xl border border-[#EAE4D9] bg-[#FAF8F5] p-3 text-xs">
                      <div className="flex items-center justify-between font-bold text-[#171717]">
                        <span className="uppercase">{p.provider}</span>
                        <span>{p.requests.toLocaleString()} requests</span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#6B7280]">
                        {p.tokens.toLocaleString()} tokens · {formatCentsUsd(p.costCents)} est · {p.errors} errors
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Security Alerts & Support */}
            <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#171717]">Security Alerts &amp; Support</h3>
                <ShieldAlert className="size-4 text-rose-500" />
              </div>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {(ovData?.securityAlerts ?? []).map((al) => (
                  <div key={al.id} className="rounded-xl border border-rose-200 bg-rose-50/50 p-2.5 text-xs">
                    <p className="font-semibold text-rose-900">{al.action}</p>
                    <p className="text-[11px] text-[#6B7280]">
                      {al.workspaceName} · {al.actorEmail || "User"} ·{" "}
                      {new Date(al.createdAt).toLocaleString()}
                    </p>
                  </div>
                ))}
                {(ovData?.supportTickets ?? []).slice(0, 4).map((t) => (
                  <Link
                    key={t.id}
                    to="/super-admin/support"
                    className="block rounded-xl border border-[#EAE4D9] bg-[#FAF8F5] p-2.5 text-xs hover:bg-white"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#171717] truncate">{t.subject}</span>
                      <SaStatusPill status={t.status} />
                    </div>
                    <p className="text-[11px] text-[#6B7280]">{t.companyName}</p>
                  </Link>
                ))}
                {(ovData?.securityAlerts ?? []).length === 0 &&
                  (ovData?.supportTickets ?? []).length === 0 && (
                    <p className="text-xs text-[#6B7280] py-4">No security alerts or open tickets.</p>
                  )}
              </div>
            </div>

            {/* Recent Administrative Activity */}
            <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#171717]">Recent Platform Audit Log</h3>
                <Link to="/super-admin/security" className="text-xs font-medium text-[#008080] hover:underline">
                  All logs
                </Link>
              </div>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {(ovData?.recentAuditLogs ?? []).length === 0 ? (
                  <p className="text-xs text-[#6B7280] py-4">No administrative actions recorded yet.</p>
                ) : (
                  (ovData?.recentAuditLogs ?? []).slice(0, 8).map((log) => (
                    <div key={log.id} className="border-b border-[#F2EFE9] pb-2 last:border-0 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#171717] truncate">{log.action}</span>
                        <SaStatusPill status={log.status} />
                      </div>
                      <p className="text-[11px] text-[#6B7280] truncate">
                        {log.actorEmail || log.actorRole} · {log.workspaceName || "Platform"} ·{" "}
                        {new Date(log.createdAt).toLocaleString()}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Pending Invitations & Suspended Workspaces */}
          {((ovData?.pendingInvitations ?? []).length > 0 ||
            (ovData?.suspendedWorkspaces ?? []).length > 0) && (
            <div className="grid grid-cols-1 @2xl:grid-cols-2 gap-5">
              {(ovData?.pendingInvitations ?? []).length > 0 && (
                <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#171717]">Pending Company Invitations</h3>
                    <Users className="size-4 text-[#008080]" />
                  </div>
                  <div className="space-y-2">
                    {(ovData?.pendingInvitations ?? []).slice(0, 6).map((inv) => (
                      <div key={inv.id} className="flex items-center justify-between text-xs border-b border-[#F2EFE9] pb-2 last:border-0">
                        <div className="min-w-0">
                          <p className="font-semibold text-[#171717] truncate">{inv.email}</p>
                          <p className="text-[11px] text-[#6B7280]">
                            {inv.companyName} · Role: {inv.role}
                          </p>
                        </div>
                        <span className="text-[11px] text-[#6B7280] shrink-0">
                          Expires {new Date(inv.expiresAt).toLocaleDateString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(ovData?.suspendedWorkspaces ?? []).length > 0 && (
                <div className="rounded-[20px] border border-rose-200 bg-rose-50/40 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#171717]">Suspended Workspaces</h3>
                    <CreditCard className="size-4 text-rose-500" />
                  </div>
                  <div className="space-y-2">
                    {(ovData?.suspendedWorkspaces ?? []).map((ws) => (
                      <Link
                        key={ws.id}
                        to="/super-admin/workspaces/$workspaceId"
                        params={{ workspaceId: ws.id }}
                        className="flex items-center justify-between rounded-xl border border-rose-200 bg-white p-3 text-xs hover:bg-rose-50/50"
                      >
                        <div>
                          <p className="font-bold text-[#171717]">{ws.companyName}</p>
                          <p className="text-[11px] text-[#6B7280]">
                            {ws.suspensionReason || "Suspended by Super Admin"}
                          </p>
                        </div>
                        <SaStatusPill status="suspended" />
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
