import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Search, ShieldCheck, UserCheck, UserX, Users } from "lucide-react";
import { toast } from "sonner";
import { pageHead } from "@/lib/head";
import {
  listPlatformUsersAdminFn,
  listWorkspacesAdminFn,
  manageWorkspaceMembershipAdminFn,
  updatePlatformUserAdminFn,
} from "@/lib/saas.functions";
import type { Role } from "@/lib/db-map";
import type { PlatformAdminRole, PlatformUserSummary } from "@/lib/saas-types";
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

export const Route = createFileRoute("/_authenticated/super-admin/users")({
  head: pageHead("Platform Users", "Cross-workspace directory, roles, sessions, and platform admins."),
  component: SuperAdminUsersPage,
});

function SuperAdminUsersPage() {
  const qc = useQueryClient();
  const listUsers = useServerFn(listPlatformUsersAdminFn);
  const listWs = useServerFn(listWorkspacesAdminFn);
  const updateUser = useServerFn(updatePlatformUserAdminFn);
  const manageMember = useServerFn(manageWorkspaceMembershipAdminFn);

  const usersQuery = useQuery({ queryKey: ["sa-users"], queryFn: () => listUsers() });
  const wsQuery = useQuery({ queryKey: ["sa-workspaces"], queryFn: () => listWs() });

  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | "super_admin" | "suspended">("all");
  const [assignTarget, setAssignTarget] = useState<PlatformUserSummary | null>(null);
  const [assignWsId, setAssignWsId] = useState("");
  const [assignRole, setAssignRole] = useState<Role>("member");

  const users = usersQuery.data ?? [];
  const workspaces = wsQuery.data ?? [];

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter === "super_admin" && !u.platformRole) return false;
      if (roleFilter === "suspended" && u.status !== "suspended") return false;
      if (!query) return true;
      return (
        u.email.toLowerCase().includes(query) ||
        u.fullName.toLowerCase().includes(query) ||
        u.memberships.some((m) => m.companyName.toLowerCase().includes(query))
      );
    });
  }, [users, q, roleFilter]);

  const invalidate = async () => {
    await qc.invalidateQueries({ queryKey: ["sa-users"] });
    await qc.invalidateQueries({ queryKey: ["sa-overview"] });
  };

  return (
    <div className="space-y-6">
      <SaPageHeader
        badge="Identity & Governance"
        title="Platform Users & Roles"
        description="Inspect platform accounts, multi-workspace memberships, security status, and Platform Admin privileges."
      />

      <SaOverviewBanner
        icon={Users}
        title="User Directory & Separation of Privileges"
        subtitle="Platform Super Admins are isolated from Company Admin workspace roles"
        metrics={[
          { label: "Total Users", value: users.length },
          { label: "Active Accounts", value: users.filter((u) => u.status === "active").length },
          { label: "Suspended", value: users.filter((u) => u.status === "suspended").length },
          { label: "Platform Staff", value: users.filter((u) => Boolean(u.platformRole)).length },
        ]}
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="size-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search user name, email, or company..."
            className="pl-8 h-9 rounded-full bg-white border-[#E9E4DC] text-xs"
          />
        </div>
        <Select value={roleFilter} onValueChange={(v) => setRoleFilter(v as typeof roleFilter)}>
          <SelectTrigger className="w-[170px] h-9 rounded-full bg-white border-[#E9E4DC] text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Users</SelectItem>
            <SelectItem value="super_admin">Platform Admins Only</SelectItem>
            <SelectItem value="suspended">Suspended Users Only</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-[20px] border border-[#E9E4DC] bg-white overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#FAF6EE] border-b border-[#E9E4DC] text-[11px] uppercase text-[#6B7280]">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Account</th>
              <th className="px-4 py-3">Platform Role</th>
              <th className="px-4 py-3">Company Memberships</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F2EFE9]">
            {filtered.map((u) => (
              <tr key={u.userId} className="align-top hover:bg-[#FAF6EE]/40">
                <td className="px-4 py-3">
                  <p className="font-bold text-[#171717]">{u.fullName || "Unnamed User"}</p>
                  <p className="text-[11px] text-[#6B7280]">{u.email}</p>
                  {u.pendingInvitesCount > 0 && (
                    <span className="inline-block mt-1 text-[10px] text-amber-700 font-medium">
                      {u.pendingInvitesCount} pending invite(s)
                    </span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <SaStatusPill status={u.status} />
                </td>
                <td className="px-4 py-3">
                  <Select
                    value={u.platformRole || "none"}
                    onValueChange={async (val) => {
                      try {
                        await updateUser({
                          data: {
                            targetUserId: u.userId,
                            platformRole: val === "none" ? null : (val as PlatformAdminRole),
                          },
                        });
                        toast.success("Platform role updated.");
                        await invalidate();
                      } catch (err) {
                        toast.error((err as Error).message);
                      }
                    }}
                  >
                    <SelectTrigger className="h-8 w-36 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Regular User</SelectItem>
                      <SelectItem value="support_admin">Support Admin</SelectItem>
                      <SelectItem value="super_admin">Super Admin</SelectItem>
                    </SelectContent>
                  </Select>
                </td>
                <td className="px-4 py-3 space-y-1.5">
                  {u.memberships.length === 0 ? (
                    <span className="text-[#9CA3AF]">No workspace memberships</span>
                  ) : (
                    u.memberships.map((m) => (
                      <div key={m.workspaceId} className="flex items-center gap-2">
                        <span className="font-semibold text-[#171717]">{m.companyName}</span>
                        <span className="rounded-full bg-[#FAF6EE] border border-[#EAE4D9] px-2 py-0.5 text-[10px] capitalize">
                          {m.role}
                        </span>
                      </div>
                    ))
                  )}
                </td>
                <td className="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 rounded-full text-[11px]"
                    onClick={() => {
                      setAssignTarget(u);
                      setAssignWsId(workspaces[0]?.workspace.id || "");
                    }}
                  >
                    <Plus className="size-3 mr-1" />
                    Assign Workspace
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-[11px]"
                    onClick={async () => {
                      try {
                        await updateUser({
                          data: {
                            targetUserId: u.userId,
                            accountStatus: u.status === "suspended" ? "active" : "suspended",
                            suspensionReason: "Updated via Platform Users",
                          },
                        });
                        toast.success(u.status === "suspended" ? "Account restored" : "Account suspended");
                        await invalidate();
                      } catch (err) {
                        toast.error((err as Error).message);
                      }
                    }}
                  >
                    {u.status === "suspended" ? (
                      <>
                        <UserCheck className="size-3 mr-1 text-emerald-600" />
                        Restore
                      </>
                    ) : (
                      <>
                        <UserX className="size-3 mr-1 text-rose-600" />
                        Suspend
                      </>
                    )}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-[11px] text-amber-700"
                    onClick={async () => {
                      try {
                        await updateUser({
                          data: { targetUserId: u.userId, revokeSessions: true },
                        });
                        toast.success("Session revocation marker saved.");
                        await invalidate();
                      } catch (err) {
                        toast.error((err as Error).message);
                      }
                    }}
                  >
                    <ShieldCheck className="size-3 mr-1" />
                    Revoke Sessions
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Assign User to Workspace Dialog */}
      <Dialog open={Boolean(assignTarget)} onOpenChange={(o) => !o && setAssignTarget(null)}>
        <DialogContent className="max-w-md rounded-[24px] border-[#EAE4D9] bg-[#FAF8F5]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Assign {assignTarget?.fullName || assignTarget?.email}
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6B7280]">
              Grant workspace membership and role cleanly without leaking data across unrelated companies.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Target Company Workspace</Label>
              <Select value={assignWsId} onValueChange={setAssignWsId}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose workspace" />
                </SelectTrigger>
                <SelectContent>
                  {workspaces.map((item) => (
                    <SelectItem key={item.workspace.id} value={item.workspace.id}>
                      {item.workspace.companyName} (/{item.workspace.slug})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Workspace Role</Label>
              <Select value={assignRole} onValueChange={(v) => setAssignRole(v as Role)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="member">Team Member</SelectItem>
                  <SelectItem value="manager">Manager</SelectItem>
                  <SelectItem value="admin">Company Admin</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" size="sm" onClick={() => setAssignTarget(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                className="bg-[#008080] text-white"
                disabled={!assignWsId}
                onClick={async () => {
                  if (!assignTarget || !assignWsId) return;
                  try {
                    await manageMember({
                      data: {
                        workspaceId: assignWsId,
                        userId: assignTarget.userId,
                        action: "assign",
                        role: assignRole,
                      },
                    });
                    toast.success("Workspace membership assigned.");
                    setAssignTarget(null);
                    await invalidate();
                  } catch (err) {
                    toast.error((err as Error).message);
                  }
                }}
              >
                Assign Membership
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
