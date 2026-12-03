import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowLeft,
  Building2,
  CreditCard,
  ExternalLink,
  KeyRound,
  Layers,
  Lock,
  PauseCircle,
  PlayCircle,
  Plus,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { pageHead } from "@/lib/head";
import {
  deleteWorkspaceAdminFn,
  getWorkspaceAdminDetailFn,
  inviteWorkspaceMemberFn,
  listPlatformSupportAdminFn,
  manageWorkspaceMembershipAdminFn,
  revokeSupportAccessFn,
  revokeWorkspaceInvitationFn,
  startSupportAccessFn,
  updateSubscriptionAdminFn,
  updateWorkspaceAdminFn,
  updateWorkspaceStatusAdminFn,
} from "@/lib/saas.functions";
import type { Role } from "@/lib/db-map";
import type {
  BillingCycle,
  ModuleKey,
  PaymentStatus,
  PlatformSupportMessage,
  PlatformSupportTicket,
  SubscriptionStatus,
  WorkspaceAiPolicy,
} from "@/lib/saas-types";
import type { AiProvider } from "@/lib/workspace-settings";
import {
  MODULE_CATALOG,
  SaPageHeader,
  SaStatusPill,
  formatCentsUsd,
  formatStorageBytes,
} from "@/components/nexus/super-admin-shell";
import { useStore } from "@/lib/store";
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
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { LogoUploadField } from "@/components/nexus/logo-customizer";

export const Route = createFileRoute("/_authenticated/super-admin/workspaces/$workspaceId")({
  head: pageHead("Administer Workspace", "Inspect and configure an individual tenant workspace."),
  component: WorkspaceAdminDetailPage,
});

function WorkspaceAdminDetailPage() {
  const { workspaceId } = Route.useParams();
  const navigate = useNavigate();
  const { state, refresh } = useStore();
  const qc = useQueryClient();

  const getDetail = useServerFn(getWorkspaceAdminDetailFn);
  const updateWs = useServerFn(updateWorkspaceAdminFn);
  const updateStatus = useServerFn(updateWorkspaceStatusAdminFn);
  const deleteWs = useServerFn(deleteWorkspaceAdminFn);
  const manageMember = useServerFn(manageWorkspaceMembershipAdminFn);
  const inviteMember = useServerFn(inviteWorkspaceMemberFn);
  const revokeInvite = useServerFn(revokeWorkspaceInvitationFn);
  const updateSub = useServerFn(updateSubscriptionAdminFn);
  const startSupport = useServerFn(startSupportAccessFn);
  const revokeSupport = useServerFn(revokeSupportAccessFn);
  const listSupport = useServerFn(listPlatformSupportAdminFn);

  const q = useQuery({
    queryKey: ["sa-workspace-detail", workspaceId],
    queryFn: () => getDetail({ data: { workspaceId } }),
  });

  // Form states synced when query loads
  const [companyName, setCompanyName] = useState("");
  const [wsName, setWsName] = useState("");
  const [companyEmail, setCompanyEmail] = useState("");
  const [industry, setIndustry] = useState("");
  const [description, setDescription] = useState("");
  const [country, setCountry] = useState("");
  const [timezone, setTimezone] = useState("UTC");
  const [logoUrl, setLogoUrl] = useState("");

  const [featureOverrides, setFeatureOverrides] = useState<Record<string, boolean | undefined>>({});
  const [limitOverrides, setLimitOverrides] = useState({
    maxMembers: 25,
    maxProjects: 20,
    maxStorageMb: 5000,
    monthlyAiRequests: 2500,
    monthlyAiTokens: 2000000,
    aiSpendLimitCents: 5000,
  });
  const [aiPolicy, setAiPolicy] = useState<Partial<WorkspaceAiPolicy>>({
    mode: "hybrid",
    allowCompanyApi: true,
    allowPersonalApi: true,
    voiceAssistant: true,
    callAgent: true,
    attachments: true,
  });

  const [subPlanId, setSubPlanId] = useState("free");
  const [subStatus, setSubStatus] = useState<SubscriptionStatus>("active");
  const [subCycle, setSubCycle] = useState<BillingCycle>("monthly");
  const [subPay, setSubPay] = useState<PaymentStatus>("paid");
  const [subNotes, setSubNotes] = useState("");

  // Invite Admin/Member Dialog
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteRole, setInviteRole] = useState<Role>("admin");
  const [inviting, setInviting] = useState(false);
  const [revokingInviteId, setRevokingInviteId] = useState<string | null>(null);

  // Support Access Modal
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [supportReason, setSupportReason] = useState("");
  const [supportDuration, setSupportDuration] = useState(30);
  const [supportTicketId, setSupportTicketId] = useState("");
  const [lastAutoTicketId, setLastAutoTicketId] = useState<string | null>(null);
  const [startingSupport, setStartingSupport] = useState(false);

  const supportQuery = useQuery({
    queryKey: ["sa-support"],
    queryFn: () => listSupport(),
    enabled: supportModalOpen,
  });

  const supportTickets = (supportQuery.data?.tickets ?? []) as PlatformSupportTicket[];
  const supportMessages = (supportQuery.data?.messages ?? []) as PlatformSupportMessage[];
  const trimmedTicketId = supportTicketId.trim().toLowerCase();
  const matchedTicket = trimmedTicketId
    ? supportTickets.find((t) => t.id.toLowerCase() === trimmedTicketId) ?? null
    : null;
  const workspaceOpenTickets = supportTickets.filter(
    (t) => t.workspaceId === workspaceId && (t.status === "open" || t.status === "in_progress"),
  );

  useEffect(() => {
    if (!matchedTicket) {
      if (!trimmedTicketId && lastAutoTicketId !== null) {
        setLastAutoTicketId(null);
      }
      return;
    }
    if (lastAutoTicketId === matchedTicket.id) return;

    const firstMsg =
      supportMessages.find(
        (m) => m.ticketId === matchedTicket.id && m.senderRole !== "super_admin",
      ) ?? supportMessages.find((m) => m.ticketId === matchedTicket.id);

    const detailSnippet = firstMsg?.body?.trim()
      ? ` — ${firstMsg.body.trim().slice(0, 220)}`
      : "";
    setSupportReason(
      `Investigating ticket #${matchedTicket.id.slice(0, 8)} (${matchedTicket.priority}): ${matchedTicket.subject}${detailSnippet}`,
    );
    setSupportDuration(
      matchedTicket.priority === "urgent" || matchedTicket.priority === "high"
        ? 60
        : matchedTicket.priority === "low"
          ? 15
          : 30,
    );
    setLastAutoTicketId(matchedTicket.id);
  }, [matchedTicket, trimmedTicketId, lastAutoTicketId, supportMessages]);

  // Delete Modal
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmSlug, setConfirmSlug] = useState("");

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!q.data) return;
    const w = q.data.workspace;
    setCompanyName(w.companyName);
    setWsName(w.name);
    setCompanyEmail(w.companyEmail || "");
    setIndustry(w.industry || "");
    setDescription(w.description || "");
    setCountry(w.country || "");
    setTimezone(w.timezone || "UTC");
    setLogoUrl(w.logoUrl || "");
    setFeatureOverrides((w.featureOverrides || {}) as Record<string, boolean>);
    setLimitOverrides({
      maxMembers: q.data.ceiling.limits.maxMembers,
      maxProjects: q.data.ceiling.limits.maxProjects,
      maxStorageMb: q.data.ceiling.limits.maxStorageMb,
      monthlyAiRequests: q.data.ceiling.limits.monthlyAiRequests,
      monthlyAiTokens: q.data.ceiling.limits.monthlyAiTokens,
      aiSpendLimitCents: q.data.ceiling.limits.aiSpendLimitCents,
    });
    setAiPolicy({
      ...q.data.ceiling.aiPolicy,
      ...(w.aiPolicy || {}),
    });
    setSubPlanId(q.data.subscription?.planId || w.planId || "free");
    setSubStatus(q.data.subscription?.status || "active");
    setSubCycle(q.data.subscription?.billingCycle || "monthly");
    setSubPay(q.data.subscription?.paymentStatus || "none");
    setSubNotes(q.data.subscription?.notes || "");
  }, [q.data]);

  const invalidate = async () => {
    await qc.invalidateQueries({ queryKey: ["sa-workspace-detail", workspaceId] });
    await qc.invalidateQueries({ queryKey: ["sa-workspaces"] });
  };

  if (q.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-24 rounded-[20px] bg-[#FAF6EE] animate-pulse" />
        <div className="h-64 rounded-[20px] bg-[#FAF8F5] animate-pulse" />
      </div>
    );
  }

  if (q.error || !q.data) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-xs text-rose-800 space-y-3">
        <p>Could not load workspace details: {(q.error as Error)?.message || "Not found"}</p>
        <Button asChild size="sm" variant="outline">
          <Link to="/super-admin/workspaces">Back to Workspaces</Link>
        </Button>
      </div>
    );
  }

  const d = q.data as {
    workspace: import("@/lib/saas-types").TenantWorkspace;
    plans: import("@/lib/saas-types").SaasPlan[];
    plan: import("@/lib/saas-types").SaasPlan | null;
    subscription: import("@/lib/saas-types").WorkspaceSubscription | null;
    subscriptionHistory: import("@/lib/saas-types").WorkspaceSubscriptionHistoryEntry[];
    ceiling: import("@/lib/saas-types").WorkspaceCeiling;
    quota: import("@/lib/saas-types").WorkspaceQuotaSnapshot;
    projectCount: number;
    members: Array<{
      membershipId: string;
      userId: string;
      email: string;
      fullName: string;
      accountStatus: string;
      role: Role;
      status: "active" | "suspended";
      lastActiveAt: string | null;
      createdAt: string;
    }>;
    invitations: import("@/lib/saas-types").WorkspaceInvitation[];
    auditLogs: import("@/lib/saas-types").PlatformAuditLog[];
    activeSupportSession: import("@/lib/saas-types").SupportAccessSession | null;
  };
  const w = d.workspace;
  const admins = d.members.filter((m) => m.role === "admin");
  const isMember = (state?.workspaces ?? []).some((ws) => ws.workspaceId === w.id);

  const handleSaveGeneral = async () => {
    setSaving(true);
    try {
      await updateWs({
        data: {
          workspaceId: w.id,
          patch: {
            companyName,
            name: wsName,
            companyEmail,
            industry,
            description,
            country,
            timezone,
            logoUrl: logoUrl.trim() || null,
          },
        },
      });
      toast.success("Workspace profile updated.");
      await invalidate();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveModules = async () => {
    setSaving(true);
    try {
      const cleaned: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(featureOverrides)) {
        if (typeof v === "boolean") cleaned[k] = v;
      }
      await updateWs({
        data: {
          workspaceId: w.id,
          patch: { featureOverrides: cleaned as Partial<Record<ModuleKey, boolean>> },
        },
      });
      toast.success("Workspace module entitlements saved.");
      await invalidate();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveLimits = async () => {
    setSaving(true);
    try {
      await updateWs({
        data: {
          workspaceId: w.id,
          patch: { limitOverrides },
        },
      });
      toast.success("Quota & usage limits saved.");
      await invalidate();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAiPolicy = async () => {
    setSaving(true);
    try {
      await updateWs({
        data: {
          workspaceId: w.id,
          patch: { aiPolicy },
        },
      });
      toast.success("Workspace AI policy saved.");
      await invalidate();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSubscription = async () => {
    setSaving(true);
    try {
      await updateSub({
        data: {
          workspaceId: w.id,
          planId: subPlanId,
          status: subStatus,
          billingCycle: subCycle,
          paymentStatus: subPay,
          notes: subNotes,
          reason: "Updated from Workspace Administration",
        },
      });
      toast.success("Subscription updated.");
      await invalidate();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const enterWorkspace = () => {
    if (typeof window !== "undefined") {
      if (state?.userId) {
        localStorage.setItem(`askivo_active_workspace_${state.userId}`, w.id);
      }
      window.location.assign(`/?w=${encodeURIComponent(w.id)}`);
    }
  };

  const handleStartSupportAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    setStartingSupport(true);
    try {
      await startSupport({
        data: {
          workspaceId: w.id,
          reason: supportReason.trim(),
          durationMinutes: supportDuration,
          ticketId: supportTicketId.trim() || null,
        },
      });
      toast.success("Audited support session started. Entering workspace…");
      await refresh();
      enterWorkspace();
    } catch (err) {
      toast.error((err as Error)?.message || "Could not start support session.");
      setStartingSupport(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/super-admin/workspaces"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B7280] hover:text-[#171717] mb-3"
        >
          <ArrowLeft className="size-3.5" />
          All Workspaces
        </Link>

        <SaPageHeader
          badge={`Tenant · /${w.slug}`}
          title={w.companyName}
          description={`${w.name} · Created ${new Date(w.createdAt).toLocaleDateString()} · ID ${w.id}`}
          actions={
            <>
              <SaStatusPill status={w.status} />
              {w.status === "suspended" ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 rounded-full text-xs text-emerald-700"
                  onClick={async () => {
                    await updateStatus({ data: { workspaceId: w.id, status: "active" } });
                    toast.success("Workspace reactivated");
                    await invalidate();
                  }}
                >
                  <PlayCircle className="size-3.5 mr-1.5" />
                  Reactivate
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 rounded-full text-xs text-amber-700"
                  onClick={async () => {
                    await updateStatus({
                      data: { workspaceId: w.id, status: "suspended", reason: "Suspended by Super Admin" },
                    });
                    toast.success("Workspace suspended");
                    await invalidate();
                  }}
                >
                  <PauseCircle className="size-3.5 mr-1.5" />
                  Suspend
                </Button>
              )}

              {isMember ? (
                <Button
                  size="sm"
                  className="h-9 rounded-full bg-[#008080] hover:bg-[#006666] text-white text-xs px-4"
                  onClick={enterWorkspace}
                >
                  <ExternalLink className="size-3.5 mr-1.5" />
                  Open Workspace (Member)
                </Button>
              ) : d.activeSupportSession ? (
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    className="h-9 rounded-full bg-amber-600 hover:bg-amber-700 text-white text-xs px-4"
                    onClick={enterWorkspace}
                  >
                    <ShieldCheck className="size-3.5 mr-1.5" />
                    Enter Support Session
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-9 rounded-full text-xs"
                    onClick={async () => {
                      await revokeSupport({
                        data: { workspaceId: w.id, sessionId: d.activeSupportSession?.id },
                      });
                      toast.success("Support session ended");
                      await invalidate();
                    }}
                  >
                    Revoke
                  </Button>
                </div>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 rounded-full border-[#008080] text-[#008080] hover:bg-[#008080]/5 text-xs px-4"
                  onClick={() => setSupportModalOpen(true)}
                >
                  <Lock className="size-3.5 mr-1.5" />
                  Audited Support Access
                </Button>
              )}
            </>
          }
        />
      </div>

      {/* 9-Tab Administration Interface */}
      <Tabs defaultValue="overview" className="space-y-5">
        <div className="overflow-x-auto pb-1">
          <TabsList className="inline-flex h-auto gap-1 rounded-full border border-[#E9E4DC] bg-[#FAF6EE] p-1">
            {[
              { id: "overview", label: "Overview" },
              { id: "members", label: `Members (${d.members.length})` },
              { id: "admins", label: `Administrators (${admins.length})` },
              { id: "modules", label: "Modules & Features" },
              { id: "subscription", label: "Subscription" },
              { id: "ai", label: "AI Configuration" },
              { id: "limits", label: "Usage & Limits" },
              { id: "audit", label: "Activity & Audit" },
              { id: "settings", label: "Workspace Settings" },
            ].map((t) => (
              <TabsTrigger
                key={t.id}
                value={t.id}
                className="rounded-full px-3.5 py-1.5 text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-[#171717] data-[state=active]:shadow-2xs cursor-pointer"
              >
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        {/* 1. OVERVIEW */}
        <TabsContent value="overview" className="space-y-5">
          <div className="grid grid-cols-1 @sm:grid-cols-2 @3xl:grid-cols-4 gap-3.5">
            <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-4">
              <p className="text-xs text-[#6B7280]">Members / Limit</p>
              <p className="mt-1.5 text-2xl font-extrabold text-[#171717] tabular-nums">
                {d.quota.memberCount} <span className="text-xs font-normal text-[#6B7280]">/ {d.quota.maxMembers}</span>
              </p>
            </div>
            <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-4">
              <p className="text-xs text-[#6B7280]">Projects / Limit</p>
              <p className="mt-1.5 text-2xl font-extrabold text-[#171717] tabular-nums">
                {d.quota.projectCount} <span className="text-xs font-normal text-[#6B7280]">/ {d.quota.maxProjects}</span>
              </p>
            </div>
            <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-4">
              <p className="text-xs text-[#6B7280]">AI Usage (Month)</p>
              <p className="mt-1.5 text-2xl font-extrabold text-[#171717] tabular-nums">
                {d.quota.aiRequestsThisMonth} <span className="text-xs font-normal text-[#6B7280]">/ {d.quota.monthlyAiRequests}</span>
              </p>
            </div>
            <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-4">
              <p className="text-xs text-[#6B7280]">Storage Used</p>
              <p className="mt-1.5 text-2xl font-extrabold text-[#171717] tabular-nums">
                {formatStorageBytes(d.quota.storageUsedBytes)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 @2xl:grid-cols-2 gap-5">
            <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#171717]">Workspace Snapshot</h3>
              <dl className="grid grid-cols-2 gap-2.5 text-xs">
                <div>
                  <dt className="text-[#6B7280]">Plan</dt>
                  <dd className="font-semibold text-[#171717]">{d.plan?.name || w.planId || "Free"}</dd>
                </div>
                <div>
                  <dt className="text-[#6B7280]">Subscription Status</dt>
                  <dd className="mt-0.5"><SaStatusPill status={d.subscription?.status || "active"} /></dd>
                </div>
                <div>
                  <dt className="text-[#6B7280]">AI Mode</dt>
                  <dd className="font-semibold text-[#008080] capitalize">{d.ceiling.aiPolicy.mode.replace(/_/g, " ")}</dd>
                </div>
                <div>
                  <dt className="text-[#6B7280]">Industry / Region</dt>
                  <dd className="font-medium text-[#171717]">{w.industry || "—"} · {w.country || w.timezone}</dd>
                </div>
              </dl>
            </div>

            <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#171717]">Workspace Logo</h3>
                <Button
                  size="sm"
                  disabled={saving || logoUrl === (w.logoUrl || "")}
                  className="h-7 rounded-full bg-[#008080] text-white text-[11px] px-3"
                  onClick={() => void handleSaveGeneral()}
                >
                  Save Logo
                </Button>
              </div>
              <LogoUploadField
                label="Upload, Crop, or Remove Background"
                value={logoUrl}
                onChange={setLogoUrl}
                compact
              />
            </div>

            <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#171717]">Tenant Data Privacy Notice</h3>
              <p className="text-xs text-[#4B5563] leading-relaxed">
                Askivo enforces strict tenant boundaries. Super Admins can manage workspace metadata, entitlements, subscriptions, quotas, memberships, and audit logs without unrestricted browsing of private company task or CRM contents. If debugging is requested, start a time-limited, reason-logged Support Access session above.
              </p>
            </div>
          </div>
        </TabsContent>

        {/* 2. MEMBERS */}
        <TabsContent value="members" className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#171717]">Workspace Memberships</h3>
              <p className="text-xs text-[#6B7280]">Manage roles, suspend access, or invite new team members.</p>
            </div>
            <Button
              size="sm"
              className="rounded-full bg-[#008080] hover:bg-[#006666] text-white text-xs"
              onClick={() => {
                setInviteRole("member");
                setInviteOpen(true);
              }}
            >
              <UserPlus className="size-3.5 mr-1.5" />
              Invite Member
            </Button>
          </div>

          <div className="rounded-[20px] border border-[#E9E4DC] bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF6EE] border-b border-[#E9E4DC] text-[11px] uppercase text-[#6B7280]">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Membership</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2EFE9]">
                {d.members.map((m) => (
                  <tr key={m.userId}>
                    <td className="px-4 py-3">
                      <p className="font-bold text-[#171717]">{m.fullName}</p>
                      <p className="text-[11px] text-[#6B7280]">{m.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Select
                        value={m.role}
                        onValueChange={async (role) => {
                          try {
                            await manageMember({
                              data: {
                                workspaceId: w.id,
                                userId: m.userId,
                                action: "update_role",
                                role: role as Role,
                              },
                            });
                            toast.success("Role updated");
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
                          <SelectItem value="admin">Company Admin</SelectItem>
                          <SelectItem value="manager">Manager</SelectItem>
                          <SelectItem value="member">Team Member</SelectItem>
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="px-4 py-3">
                      <SaStatusPill status={m.status} />
                    </td>
                    <td className="px-4 py-3 text-right space-x-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs"
                        onClick={async () => {
                          try {
                            await manageMember({
                              data: {
                                workspaceId: w.id,
                                userId: m.userId,
                                action: m.status === "suspended" ? "restore" : "suspend",
                              },
                            });
                            toast.success(m.status === "suspended" ? "Member restored" : "Member suspended");
                            await invalidate();
                          } catch (err) {
                            toast.error((err as Error).message);
                          }
                        }}
                      >
                        {m.status === "suspended" ? "Restore" : "Suspend"}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs text-rose-600"
                        onClick={async () => {
                          try {
                            await manageMember({
                              data: { workspaceId: w.id, userId: m.userId, action: "remove" },
                            });
                            toast.success("Member removed");
                            await invalidate();
                          } catch (err) {
                            toast.error((err as Error).message);
                          }
                        }}
                      >
                        Remove
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {d.invitations.length > 0 && (
            <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-4 space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#6B7280]">Invitations</h4>
              {d.invitations.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between text-xs py-1.5 border-b border-[#F2EFE9] last:border-0">
                  <span>
                    <b>{inv.email}</b> · Role: {inv.role}
                  </span>
                  <div className="flex items-center gap-2">
                    <SaStatusPill status={inv.status} />
                    {inv.status === "pending" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={revokingInviteId === inv.id}
                        className="h-6 text-[11px] text-rose-600 cursor-pointer"
                        onClick={async () => {
                          setRevokingInviteId(inv.id);
                          try {
                            await revokeInvite({ data: { workspaceId: w.id, invitationId: inv.id } });
                            toast.success("Invitation revoked");
                            await invalidate();
                          } catch (err) {
                            toast.error((err as Error).message || "Could not revoke invitation.");
                          } finally {
                            setRevokingInviteId(null);
                          }
                        }}
                      >
                        {revokingInviteId === inv.id ? "Revoking…" : "Revoke"}
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* 3. ADMINISTRATORS */}
        <TabsContent value="admins" className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#171717]">Company Administrators</h3>
              <p className="text-xs text-[#6B7280]">
                Every active workspace retains at least one active Company Administrator.
              </p>
            </div>
            <Button
              size="sm"
              className="rounded-full bg-[#008080] text-white text-xs"
              onClick={() => {
                setInviteRole("admin");
                setInviteOpen(true);
              }}
            >
              <Plus className="size-3.5 mr-1.5" />
              Invite Company Admin
            </Button>
          </div>
          <div className="grid grid-cols-1 @xl:grid-cols-2 gap-3.5">
            {admins.map((a) => (
              <div key={a.userId} className="rounded-[20px] border border-[#E9E4DC] bg-white p-4 flex items-center justify-between">
                <div>
                  <p className="text-sm font-bold text-[#171717]">{a.fullName}</p>
                  <p className="text-xs text-[#6B7280]">{a.email}</p>
                  <div className="mt-1.5">
                    <SaStatusPill status={a.status} />
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 rounded-full text-xs"
                  onClick={async () => {
                    try {
                      await manageMember({
                        data: { workspaceId: w.id, userId: a.userId, action: "update_role", role: "member" },
                      });
                      toast.success("Demoted admin to Team Member");
                      await invalidate();
                    } catch (err) {
                      toast.error((err as Error).message);
                    }
                  }}
                >
                  Demote to Member
                </Button>
              </div>
            ))}
          </div>
        </TabsContent>

        {/* 4. MODULES & FEATURES */}
        <TabsContent value="modules" className="space-y-4">
          <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#171717]">Workspace Feature &amp; Module Ceiling</h3>
                <p className="text-xs text-[#6B7280]">
                  Override plan defaults per workspace. Company Admins cannot enable modules turned off here.
                </p>
              </div>
              <Button
                size="sm"
                disabled={saving}
                className="rounded-full bg-[#008080] hover:bg-[#006666] text-white text-xs px-4"
                onClick={() => void handleSaveModules()}
              >
                {saving ? "Saving…" : "Save Module Ceiling"}
              </Button>
            </div>
            <div className="grid grid-cols-1 @md:grid-cols-2 @3xl:grid-cols-3 gap-3">
              {MODULE_CATALOG.map((m) => {
                const effective =
                  featureOverrides[m.key] !== undefined
                    ? Boolean(featureOverrides[m.key])
                    : d.ceiling.entitlements[m.key];
                return (
                  <div
                    key={m.key}
                    className="flex items-center justify-between rounded-xl border border-[#EAE4D9] bg-[#FAF8F5] p-3"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#171717]">{m.label}</p>
                      <p className="text-[10px] text-[#6B7280]">{m.group}</p>
                    </div>
                    <Switch
                      checked={effective}
                      onCheckedChange={(v) =>
                        setFeatureOverrides((prev) => ({ ...prev, [m.key]: v }))
                      }
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </TabsContent>

        {/* 5. SUBSCRIPTION */}
        <TabsContent value="subscription" className="space-y-5">
          <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#171717]">Subscription &amp; Billing Assignment</h3>
              <Button
                size="sm"
                disabled={saving}
                className="rounded-full bg-[#008080] text-white text-xs px-4"
                onClick={() => void handleSaveSubscription()}
              >
                Save Subscription
              </Button>
            </div>
            <div className="grid grid-cols-1 @md:grid-cols-2 @3xl:grid-cols-4 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Plan</Label>
                <Select value={subPlanId} onValueChange={setSubPlanId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {d.plans.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} ({formatCentsUsd(p.monthlyPriceCents)}/mo)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Subscription Status</Label>
                <Select value={subStatus} onValueChange={(v) => setSubStatus(v as SubscriptionStatus)}>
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
                <Select value={subCycle} onValueChange={(v) => setSubCycle(v as BillingCycle)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="monthly">Monthly</SelectItem>
                    <SelectItem value="annual">Annual</SelectItem>
                    <SelectItem value="manual">Manual / Contract</SelectItem>
                    <SelectItem value="trial">Trial</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Payment Status</Label>
                <Select value={subPay} onValueChange={(v) => setSubPay(v as PaymentStatus)}>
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
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Subscription Notes</Label>
              <Input value={subNotes} onChange={(e) => setSubNotes(e.target.value)} />
            </div>

            {d.subscriptionHistory.length > 0 && (
              <div className="pt-3 border-t border-[#F2EFE9] space-y-2">
                <h4 className="text-xs font-bold text-[#6B7280]">Plan Change History</h4>
                {d.subscriptionHistory.map((h) => (
                  <div key={h.id} className="flex justify-between text-xs text-[#4B5563]">
                    <span>
                      {h.previousPlanId || "none"} → <b>{h.newPlanId}</b> ({h.newStatus}) · {h.reason}
                    </span>
                    <span className="text-[#6B7280]">{new Date(h.createdAt).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </TabsContent>

        {/* 6. AI CONFIGURATION */}
        <TabsContent value="ai" className="space-y-4">
          <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#171717]">Tenant AI Access Policy</h3>
                <p className="text-xs text-[#6B7280]">
                  Control whether this workspace uses Platform API, Company API, Personal API, Hybrid, or Disabled AI.
                </p>
              </div>
              <Button
                size="sm"
                disabled={saving}
                className="rounded-full bg-[#008080] text-white text-xs px-4"
                onClick={() => void handleSaveAiPolicy()}
              >
                Save AI Policy
              </Button>
            </div>
            <div className="grid grid-cols-1 @lg:grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">AI Credential Mode</Label>
                <Select
                  value={aiPolicy.mode || "hybrid"}
                  onValueChange={(v) =>
                    setAiPolicy((p) => ({ ...p, mode: v as WorkspaceAiPolicy["mode"] }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="hybrid">Hybrid (Platform / Company / Personal)</SelectItem>
                    <SelectItem value="platform_api">Platform Managed Key Only</SelectItem>
                    <SelectItem value="company_api">Company Admin Key Only</SelectItem>
                    <SelectItem value="personal_api">Personal Member Keys Only</SelectItem>
                    <SelectItem value="disabled">AI Completely Disabled</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Default Provider Override</Label>
                <Select
                  value={aiPolicy.defaultProvider || "gemini"}
                  onValueChange={(v) =>
                    setAiPolicy((p) => ({ ...p, defaultProvider: v as AiProvider }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="gemini">Google Gemini</SelectItem>
                    <SelectItem value="openai">OpenAI</SelectItem>
                    <SelectItem value="openrouter">OpenRouter</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-1 @lg:grid-cols-3 gap-3">
              <div className="flex items-center justify-between rounded-xl border border-[#EAE4D9] bg-[#FAF8F5] p-3 text-xs">
                <span>Allow Company API Key</span>
                <Switch
                  checked={aiPolicy.allowCompanyApi !== false}
                  onCheckedChange={(v) => setAiPolicy((p) => ({ ...p, allowCompanyApi: v }))}
                />
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[#EAE4D9] bg-[#FAF8F5] p-3 text-xs">
                <span>Allow Personal API Keys</span>
                <Switch
                  checked={aiPolicy.allowPersonalApi !== false}
                  onCheckedChange={(v) => setAiPolicy((p) => ({ ...p, allowPersonalApi: v }))}
                />
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[#EAE4D9] bg-[#FAF8F5] p-3 text-xs">
                <span>Voice &amp; Call Assistant</span>
                <Switch
                  checked={aiPolicy.voiceAssistant !== false}
                  onCheckedChange={(v) => setAiPolicy((p) => ({ ...p, voiceAssistant: v }))}
                />
              </div>
            </div>
          </div>
        </TabsContent>

        {/* 7. USAGE & LIMITS */}
        <TabsContent value="limits" className="space-y-4">
          <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#171717]">Workspace Quota Overrides</h3>
              <Button
                size="sm"
                disabled={saving}
                className="rounded-full bg-[#008080] text-white text-xs px-4"
                onClick={() => void handleSaveLimits()}
              >
                Save Quotas
              </Button>
            </div>
            <div className="grid grid-cols-1 @lg:grid-cols-3 gap-4">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Max Members (Used: {d.quota.memberCount})</Label>
                <Input
                  type="number"
                  min={1}
                  value={limitOverrides.maxMembers}
                  onChange={(e) =>
                    setLimitOverrides((p) => ({ ...p, maxMembers: Number(e.target.value) || 1 }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Max Projects (Used: {d.quota.projectCount})</Label>
                <Input
                  type="number"
                  min={1}
                  value={limitOverrides.maxProjects}
                  onChange={(e) =>
                    setLimitOverrides((p) => ({ ...p, maxProjects: Number(e.target.value) || 1 }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Storage Limit MB</Label>
                <Input
                  type="number"
                  min={10}
                  value={limitOverrides.maxStorageMb}
                  onChange={(e) =>
                    setLimitOverrides((p) => ({ ...p, maxStorageMb: Number(e.target.value) || 100 }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">
                  Monthly AI Requests (Used: {d.quota.aiRequestsThisMonth})
                </Label>
                <Input
                  type="number"
                  min={0}
                  value={limitOverrides.monthlyAiRequests}
                  onChange={(e) =>
                    setLimitOverrides((p) => ({ ...p, monthlyAiRequests: Number(e.target.value) || 0 }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">
                  Monthly AI Tokens (Used: {d.quota.aiTokensThisMonth.toLocaleString()})
                </Label>
                <Input
                  type="number"
                  min={0}
                  value={limitOverrides.monthlyAiTokens}
                  onChange={(e) =>
                    setLimitOverrides((p) => ({ ...p, monthlyAiTokens: Number(e.target.value) || 0 }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">AI Spend Cap (Cents)</Label>
                <Input
                  type="number"
                  min={0}
                  value={limitOverrides.aiSpendLimitCents}
                  onChange={(e) =>
                    setLimitOverrides((p) => ({ ...p, aiSpendLimitCents: Number(e.target.value) || 0 }))
                  }
                />
              </div>
            </div>
          </div>
        </TabsContent>

        {/* 8. ACTIVITY & AUDIT */}
        <TabsContent value="audit" className="space-y-4">
          <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#171717]">Workspace Governance &amp; Support Access Audit</h3>
            {d.auditLogs.length === 0 ? (
              <p className="text-xs text-[#6B7280] py-4">No platform audit entries recorded for this tenant yet.</p>
            ) : (
              <div className="divide-y divide-[#F2EFE9]">
                {d.auditLogs.map((a) => (
                  <div key={a.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-[#171717]">{a.action}</p>
                      <p className="text-[11px] text-[#6B7280]">
                        {a.actorEmail || a.actorRole} · Category: {a.category}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <SaStatusPill status={a.status} />
                      <span className="text-[11px] text-[#6B7280]">
                        {new Date(a.createdAt).toLocaleString()}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </TabsContent>

        {/* 9. WORKSPACE SETTINGS & DANGER ZONE */}
        <TabsContent value="settings" className="space-y-5">
          <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#171717]">Company Profile &amp; Locale</h3>
              <Button
                size="sm"
                disabled={saving}
                className="rounded-full bg-[#008080] text-white text-xs px-4"
                onClick={() => void handleSaveGeneral()}
              >
                Save Details
              </Button>
            </div>
            <div className="grid grid-cols-1 @lg:grid-cols-2 gap-3.5">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Company Name</Label>
                <Input value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Workspace Name</Label>
                <Input value={wsName} onChange={(e) => setWsName(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Company Email</Label>
                <Input value={companyEmail} onChange={(e) => setCompanyEmail(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Industry</Label>
                <Input value={industry} onChange={(e) => setIndustry(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Country</Label>
                <Input value={country} onChange={(e) => setCountry(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Timezone</Label>
                <Input value={timezone} onChange={(e) => setTimezone(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Description</Label>
              <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
            <LogoUploadField
              label="Workspace Logo (Upload, Crop, or Remove Background)"
              value={logoUrl}
              onChange={setLogoUrl}
            />
          </div>

          {w.id !== "ws-default" && (
            <div className="rounded-[20px] border border-rose-200 bg-rose-50/50 p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h4 className="text-sm font-bold text-rose-800">Danger Zone</h4>
                <p className="text-xs text-rose-700">
                  Permanently delete {w.companyName} and purge all tenant tables. Requires slug confirmation.
                </p>
              </div>
              <Button variant="destructive" size="sm" onClick={() => setDeleteOpen(true)}>
                <Trash2 className="size-3.5 mr-1.5" />
                Delete Workspace
              </Button>
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Invite Modal */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="max-w-md rounded-[24px] border-[#EAE4D9] bg-[#FAF8F5]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Invite to {w.companyName}
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6B7280]">
              Send a secure tokenized invitation email scoped strictly to this company workspace.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setInviting(true);
              try {
                await inviteMember({
                  data: {
                    workspaceId: w.id,
                    email: inviteEmail.trim(),
                    name: inviteName.trim() || inviteEmail.split("@")[0] || "User",
                    role: inviteRole,
                    sendEmail: true,
                  },
                });
                toast.success(`Invitation created for ${inviteEmail}`);
                setInviteEmail("");
                setInviteName("");
                setInviteOpen(false);
                await invalidate();
              } catch (err) {
                toast.error((err as Error).message || "Could not send invitation.");
              } finally {
                setInviting(false);
              }
            }}
          >
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Email</Label>
              <Input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Name</Label>
              <Input required value={inviteName} onChange={(e) => setInviteName(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Role</Label>
              <Select value={inviteRole} onValueChange={(v) => setInviteRole(v as Role)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">Company Admin</SelectItem>
                  <SelectItem value="manager">Manager</SelectItem>
                  <SelectItem value="member">Team Member</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setInviteOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={inviting} className="bg-[#008080] text-white">
                {inviting ? "Sending…" : "Send Invitation"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Audited Support Access Modal */}
      <Dialog open={supportModalOpen} onOpenChange={setSupportModalOpen}>
        <DialogContent className="max-w-md rounded-[24px] border-[#EAE4D9] bg-[#FAF8F5]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-[#171717]">
              Request Audited Support Access
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6B7280]">
              Access to another company’s private workspace is time-limited, visible to the workspace via an active banner, and permanently recorded in Platform Audit Logs.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleStartSupportAccess(e)} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Support Justification (min 8 chars) *</Label>
              <Textarea
                required
                minLength={8}
                rows={3}
                value={supportReason}
                onChange={(e) => setSupportReason(e.target.value)}
                placeholder="Investigating CRM pipeline filter error per ticket #..."
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Duration</Label>
                <Select
                  value={String(supportDuration)}
                  onValueChange={(v) => setSupportDuration(Number(v))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="15">15 minutes</SelectItem>
                    <SelectItem value="30">30 minutes</SelectItem>
                    <SelectItem value="60">60 minutes</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Ticket ID (optional)</Label>
                <Input
                  value={supportTicketId}
                  onChange={(e) => setSupportTicketId(e.target.value)}
                  placeholder="Paste ticket ID to auto-fill"
                />
              </div>
            </div>
            {matchedTicket ? (
              <div className="rounded-xl border border-[#008080]/25 bg-[#008080]/5 p-2.5 text-[11px] space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#171717] truncate">
                    {matchedTicket.subject}
                  </span>
                  <SaStatusPill status={matchedTicket.status} />
                </div>
                <p className="text-[#6B7280] truncate">
                  {matchedTicket.createdByName} ({matchedTicket.createdByEmail}) · {matchedTicket.priority} priority
                </p>
                {matchedTicket.workspaceId !== w.id && (
                  <p className="text-amber-700 font-medium">
                    Note: this ticket belongs to another workspace ({matchedTicket.companyName || matchedTicket.workspaceId}).
                  </p>
                )}
              </div>
            ) : trimmedTicketId && !supportQuery.isLoading ? (
              <p className="text-[11px] text-[#6B7280]">
                No support ticket found for this ID (still allowed as an external reference).
              </p>
            ) : workspaceOpenTickets.length > 0 ? (
              <div className="space-y-1">
                <p className="text-[11px] font-medium text-[#6B7280]">
                  Open tickets for this workspace (click to fill):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {workspaceOpenTickets.slice(0, 3).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSupportTicketId(t.id)}
                      className="rounded-full border border-[#E9E4DC] bg-white px-2.5 py-0.5 text-[11px] text-[#171717] hover:border-[#008080] hover:text-[#008080] truncate max-w-full cursor-pointer"
                    >
                      {t.subject}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSupportModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={startingSupport || supportReason.trim().length < 8}
                className="bg-[#008080] text-white"
              >
                {startingSupport ? "Starting…" : "Authorize & Enter"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Protected Deletion Modal */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="max-w-md rounded-[24px] border-rose-200 bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-rose-700">
              Confirm Permanent Deletion
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6B7280]">
              Type <code className="font-mono font-bold text-[#171717]">{w.slug}</code> to permanently purge {w.companyName}.
            </DialogDescription>
          </DialogHeader>
          <Input
            value={confirmSlug}
            onChange={(e) => setConfirmSlug(e.target.value)}
            placeholder={w.slug}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={confirmSlug.trim().toLowerCase() !== w.slug.toLowerCase()}
              onClick={async () => {
                await deleteWs({
                  data: { workspaceId: w.id, confirmationSlug: confirmSlug },
                });
                toast.success("Workspace deleted.");
                void navigate({ to: "/super-admin/workspaces" });
              }}
            >
              Confirm Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
