import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { pageHead } from "@/lib/head";
import {
  getPlatformOverviewFn,
  listAuditLogsAdminFn,
  listWorkspacesAdminFn,
  revokeSupportAccessFn,
} from "@/lib/saas.functions";
import {
  SaOverviewBanner,
  SaPageHeader,
  SaStatusPill,
} from "@/components/nexus/super-admin-shell";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/super-admin/security")({
  head: pageHead("Security & Audit Logs", "Platform audit trail, security alerts, and support sessions."),
  component: SecurityAuditAdminPage,
});

function SecurityAuditAdminPage() {
  const qc = useQueryClient();
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState("all");
  const [workspaceId, setWorkspaceId] = useState("all");

  const listAudit = useServerFn(listAuditLogsAdminFn);
  const listWs = useServerFn(listWorkspacesAdminFn);
  const getOverview = useServerFn(getPlatformOverviewFn);
  const revokeSupport = useServerFn(revokeSupportAccessFn);

  const logsQ = useQuery({
    queryKey: ["sa-audit-logs", category, status, workspaceId],
    queryFn: () => listAudit({ data: { category, status, workspaceId, limit: 200 } }),
  });
  const wsQ = useQuery({ queryKey: ["sa-workspaces"], queryFn: () => listWs() });
  const ovQ = useQuery({
    queryKey: ["sa-overview", 30],
    queryFn: () => getOverview({ data: { rangeDays: 30 } }),
  });

  const logs = logsQ.data ?? [];
  const alerts = (ovQ.data?.securityAlerts ?? []) as Array<{
    id: string;
    actorEmail: string;
    action: string;
    status: string;
    workspaceName: string;
    createdAt: string;
  }>;

  return (
    <div className="space-y-6">
      <SaPageHeader
        badge="Compliance & Auditability"
        title="Security & Audit Logs"
        description="Tamper-logged administrative actions, authorization denials, AI actions, and time-limited support access traces."
      />

      <SaOverviewBanner
        icon={ShieldAlert}
        title="Platform Security & Audit Posture"
        subtitle="Tenant isolation enforced via Supabase RLS policies and server-side RBAC"
        metrics={[
          { label: "Logged Events (Filtered)", value: logs.length },
          { label: "Security Alerts (30d)", value: alerts.length },
          {
            label: "Denied / Failed Events",
            value: logs.filter((l) => l.status !== "success").length,
          },
        ]}
      />

      {alerts.length > 0 && (
        <div className="rounded-[20px] border border-rose-200 bg-rose-50/50 p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-rose-900">Recent Security Alerts</h3>
            <Link to="/super-admin/settings" className="text-xs font-medium text-[#008080] hover:underline">
              Security Policies
            </Link>
          </div>
          <div className="grid grid-cols-1 @xl:grid-cols-2 gap-2.5">
            {alerts.slice(0, 6).map((al) => (
              <div key={al.id} className="rounded-xl border border-rose-200 bg-white p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-rose-900">{al.action}</span>
                  <SaStatusPill status={al.status} />
                </div>
                <p className="text-[11px] text-[#6B7280] mt-0.5">
                  {al.workspaceName} · {al.actorEmail || "System"} ·{" "}
                  {new Date(al.createdAt).toLocaleString()}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="w-[165px] h-9 rounded-full bg-white border-[#E9E4DC] text-xs">
            <SelectValue placeholder="Category" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Categories</SelectItem>
            <SelectItem value="workspace">Workspaces</SelectItem>
            <SelectItem value="user">Users &amp; Roles</SelectItem>
            <SelectItem value="subscription">Subscriptions</SelectItem>
            <SelectItem value="ai">AI Governance</SelectItem>
            <SelectItem value="support">Support</SelectItem>
            <SelectItem value="support_access">Support Access</SelectItem>
            <SelectItem value="security">Security</SelectItem>
          </SelectContent>
        </Select>

        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-[140px] h-9 rounded-full bg-white border-[#E9E4DC] text-xs">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Outcomes</SelectItem>
            <SelectItem value="success">Success</SelectItem>
            <SelectItem value="denied">Denied</SelectItem>
            <SelectItem value="failed">Failed</SelectItem>
          </SelectContent>
        </Select>

        <Select value={workspaceId} onValueChange={setWorkspaceId}>
          <SelectTrigger className="w-[190px] h-9 rounded-full bg-white border-[#E9E4DC] text-xs">
            <SelectValue placeholder="Workspace" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Workspaces</SelectItem>
            {(wsQ.data ?? []).map((w) => (
              <SelectItem key={w.workspace.id} value={w.workspace.id}>
                {w.workspace.companyName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Audit Table */}
      <div className="rounded-[20px] border border-[#E9E4DC] bg-white overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#FAF6EE] border-b border-[#E9E4DC] text-[11px] uppercase text-[#6B7280]">
            <tr>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">Actor</th>
              <th className="px-4 py-3">Workspace</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Outcome</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F2EFE9]">
            {logs.map((a) => (
              <tr key={a.id} className="hover:bg-[#FAF6EE]/40">
                <td className="px-4 py-3 whitespace-nowrap text-[#6B7280]">
                  {new Date(a.createdAt).toLocaleString()}
                </td>
                <td className="px-4 py-3">
                  <p className="font-semibold text-[#171717]">{a.actorEmail || "System"}</p>
                  <p className="text-[10px] text-[#6B7280] uppercase">{a.actorRole}</p>
                </td>
                <td className="px-4 py-3">{a.workspaceName || "Platform"}</td>
                <td className="px-4 py-3 capitalize">{a.category.replace(/_/g, " ")}</td>
                <td className="px-4 py-3 font-medium text-[#171717]">{a.action}</td>
                <td className="px-4 py-3">
                  <SaStatusPill status={a.status} />
                </td>
                <td className="px-4 py-3 text-right">
                  {a.category === "support_access" && a.workspaceId && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 text-[11px] text-amber-700"
                      onClick={async () => {
                        await revokeSupport({ data: { workspaceId: a.workspaceId! } });
                        toast.success("Revoked any active support access session on workspace.");
                        await qc.invalidateQueries({ queryKey: ["sa-audit-logs"] });
                      }}
                    >
                      <ShieldCheck className="size-3.5 mr-1" />
                      Revoke Active
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
