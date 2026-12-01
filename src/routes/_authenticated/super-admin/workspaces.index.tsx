import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  Building2,
  ChevronLeft,
  ChevronRight,
  Copy,
  LayoutGrid,
  List,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { pageHead } from "@/lib/head";
import {
  createWorkspaceAdminFn,
  deleteWorkspaceAdminFn,
  listPlansAdminFn,
  listWorkspacesAdminFn,
  updateWorkspaceStatusAdminFn,
} from "@/lib/saas.functions";
import { DEFAULT_PLAN_ENTITLEMENTS } from "@/lib/entitlements";
import { WORKSPACE_THEME_TEMPLATES } from "@/lib/workspace-settings";
import {
  MODULE_CATALOG,
  SaOverviewBanner,
  SaPageHeader,
  SaStatusPill,
  formatStorageBytes,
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
import { LogoUploadField } from "@/components/nexus/logo-customizer";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { WorkspaceAiPolicy } from "@/lib/saas-types";

export const Route = createFileRoute("/_authenticated/super-admin/workspaces/")({
  validateSearch: (s: Record<string, unknown>): { create?: string } =>
    typeof s["create"] === "string" ? { create: s["create"] } : {},
  head: pageHead("Workspaces", "Manage tenant company workspaces, plans, limits, and lifecycle."),
  component: WorkspacesAdminPage,
});

function WorkspacesAdminPage() {
  const searchParams = Route.useSearch();
  const qc = useQueryClient();
  const listWs = useServerFn(listWorkspacesAdminFn);
  const listPlans = useServerFn(listPlansAdminFn);
  const createWs = useServerFn(createWorkspaceAdminFn);
  const updateStatus = useServerFn(updateWorkspaceStatusAdminFn);
  const deleteWs = useServerFn(deleteWorkspaceAdminFn);

  const wsQuery = useQuery({ queryKey: ["sa-workspaces"], queryFn: () => listWs() });
  const plansQuery = useQuery({ queryKey: ["sa-plans"], queryFn: () => listPlans() });

  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [planFilter, setPlanFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"recent" | "name" | "members" | "ai">("recent");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [page, setPage] = useState(1);
  const pageSize = 9;

  // Create Workspace Wizard State
  const [createOpen, setCreateOpen] = useState(searchParams.create === "1");
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [creating, setCreating] = useState(false);
  const [createdResult, setCreatedResult] = useState<{
    companyName: string;
    slug: string;
    inviteUrl: string;
    emailSent: boolean;
  } | null>(null);

  const [companyName, setCompanyName] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [slug, setSlug] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [companyEmail, setCompanyEmail] = useState("");
  const [industry, setIndustry] = useState("");
  const [description, setDescription] = useState("");
  const [country, setCountry] = useState("United States");
  const [timezone, setTimezone] = useState("UTC");

  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [sendInviteEmail, setSendInviteEmail] = useState(true);

  const [planId, setPlanId] = useState("starter");
  const [initialStatus, setInitialStatus] = useState<"active" | "trial">("active");
  const [maxMembers, setMaxMembers] = useState(25);
  const [maxProjects, setMaxProjects] = useState(20);
  const [maxStorageMb, setMaxStorageMb] = useState(5000);
  const [monthlyAiRequests, setMonthlyAiRequests] = useState(2500);
  const [aiMode, setAiMode] = useState<WorkspaceAiPolicy["mode"]>("hybrid");
  const [themeTemplateId, setThemeTemplateId] = useState("askivo-cream");
  const [enabledModules, setEnabledModules] = useState<Record<string, boolean>>({
    projects: DEFAULT_PLAN_ENTITLEMENTS.projects,
    tasks: DEFAULT_PLAN_ENTITLEMENTS.tasks,
    team: DEFAULT_PLAN_ENTITLEMENTS.team,
    salesCrm: DEFAULT_PLAN_ENTITLEMENTS.salesCrm,
    testing: DEFAULT_PLAN_ENTITLEMENTS.testing,
    githubIntegration: DEFAULT_PLAN_ENTITLEMENTS.githubIntegration,
    calendar: DEFAULT_PLAN_ENTITLEMENTS.calendar,
    timeline: DEFAULT_PLAN_ENTITLEMENTS.timeline,
    reports: DEFAULT_PLAN_ENTITLEMENTS.reports,
    documents: DEFAULT_PLAN_ENTITLEMENTS.documents,
    notes: DEFAULT_PLAN_ENTITLEMENTS.notes,
    notifications: DEFAULT_PLAN_ENTITLEMENTS.notifications,
    aiAssistant: DEFAULT_PLAN_ENTITLEMENTS.aiAssistant,
    voiceAssistant: DEFAULT_PLAN_ENTITLEMENTS.voiceAssistant,
    callAgent: DEFAULT_PLAN_ENTITLEMENTS.callAgent,
  });

  // Protected Delete Dialog
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    companyName: string;
    slug: string;
  } | null>(null);
  const [confirmSlug, setConfirmSlug] = useState("");
  const [deleteReason, setDeleteReason] = useState("");
  const [deleting, setDeleting] = useState(false);

  const items = wsQuery.data ?? [];
  const plans = plansQuery.data ?? [];

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return items
      .filter((item) => {
        if (statusFilter !== "all" && item.workspace.status !== statusFilter) return false;
        if (planFilter !== "all" && (item.workspace.planId || "free") !== planFilter) return false;
        if (!query) return true;
        return (
          item.workspace.companyName.toLowerCase().includes(query) ||
          item.workspace.name.toLowerCase().includes(query) ||
          item.workspace.slug.toLowerCase().includes(query) ||
          item.adminEmails.some((e) => e.toLowerCase().includes(query)) ||
          item.adminNames.some((n) => n.toLowerCase().includes(query))
        );
      })
      .sort((a, b) => {
        if (sortBy === "name") return a.workspace.companyName.localeCompare(b.workspace.companyName);
        if (sortBy === "members") return b.memberCount - a.memberCount;
        if (sortBy === "ai") return b.aiRequests30d - a.aiRequests30d;
        return Date.parse(b.workspace.createdAt) - Date.parse(a.workspace.createdAt);
      });
  }, [items, q, statusFilter, planFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const autoSlug = (val: string) =>
    val
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48);

  const resetWizard = () => {
    setWizardStep(1);
    setCreatedResult(null);
    setCompanyName("");
    setWorkspaceName("");
    setSlug("");
    setLogoUrl("");
    setCompanyEmail("");
    setIndustry("");
    setDescription("");
    setAdminName("");
    setAdminEmail("");
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim() || !adminName.trim() || !adminEmail.trim()) {
      toast.error("Please fill in company name, administrator name, and administrator email.");
      return;
    }
    setCreating(true);
    try {
      const res = await createWs({
        data: {
          companyName: companyName.trim(),
          workspaceName: workspaceName.trim() || companyName.trim(),
          slug: autoSlug(slug || companyName),
          logoUrl: logoUrl.trim() || null,
          companyEmail: companyEmail.trim(),
          industry: industry.trim(),
          description: description.trim(),
          country,
          timezone,
          planId,
          status: initialStatus,
          adminName: adminName.trim(),
          adminEmail: adminEmail.trim(),
          sendInviteEmail,
          enabledModules,
          limitOverrides: {
            maxMembers,
            maxProjects,
            maxStorageMb,
            monthlyAiRequests,
          },
          aiPolicy: {
            mode: aiMode,
          },
          themeTemplateId,
        },
      });
      setCreatedResult({
        companyName: res.workspace.companyName,
        slug: res.workspace.slug,
        inviteUrl: res.inviteUrl,
        emailSent: res.emailSent,
      });
      toast.success(`Workspace provisioned for ${res.workspace.companyName}`);
      await qc.invalidateQueries({ queryKey: ["sa-workspaces"] });
      await qc.invalidateQueries({ queryKey: ["sa-overview"] });
    } catch (err) {
      toast.error((err as Error)?.message || "Failed to provision workspace.");
    } finally {
      setCreating(false);
    }
  };

  const handleStatusChange = async (
    workspaceId: string,
    status: "active" | "suspended" | "archived",
    company: string,
  ) => {
    try {
      await updateStatus({
        data: {
          workspaceId,
          status,
          reason: status === "suspended" ? "Suspended by Super Admin from Workspaces console" : "",
        },
      });
      toast.success(`${company} marked as ${status}.`);
      await qc.invalidateQueries({ queryKey: ["sa-workspaces"] });
      await qc.invalidateQueries({ queryKey: ["sa-overview"] });
    } catch (err) {
      toast.error((err as Error)?.message || "Failed to update workspace status.");
    }
  };

  const handleConfirmedDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteWs({
        data: {
          workspaceId: deleteTarget.id,
          confirmationSlug: confirmSlug,
          reason: deleteReason,
        },
      });
      toast.success(`Workspace "${deleteTarget.companyName}" permanently deleted.`);
      setDeleteTarget(null);
      setConfirmSlug("");
      setDeleteReason("");
      await qc.invalidateQueries({ queryKey: ["sa-workspaces"] });
      await qc.invalidateQueries({ queryKey: ["sa-overview"] });
    } catch (err) {
      toast.error((err as Error)?.message || "Deletion confirmation failed.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <SaPageHeader
        badge="Multi-Tenant Directory"
        title="Company Workspaces"
        description="Provision independent company tenants, manage administrators, plans, feature ceilings, and lifecycle states."
        actions={
          <Button
            size="sm"
            className="h-9 rounded-full bg-[#008080] hover:bg-[#006666] text-white text-xs px-4"
            onClick={() => {
              resetWizard();
              setCreateOpen(true);
            }}
          >
            <Plus className="size-3.5 mr-1.5" />
            Create Workspace
          </Button>
        }
      />

      <SaOverviewBanner
        icon={Building2}
        title="Tenant Directory Overview"
        subtitle="Isolated company workspaces sharing Askivo infrastructure"
        metrics={[
          { label: "Total Tenants", value: items.length },
          {
            label: "Active / Trial",
            value: items.filter((i) => i.workspace.status === "active" || i.workspace.status === "trial").length,
          },
          {
            label: "Total Members",
            value: items.reduce((s, i) => s + i.memberCount, 0),
          },
          {
            label: "Total Projects",
            value: items.reduce((s, i) => s + i.projectCount, 0),
          },
        ]}
      />

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="size-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Search company, slug, or admin email..."
              className="pl-8 h-9 rounded-full bg-white border-[#E9E4DC] text-xs"
            />
          </div>
          <Select
            value={statusFilter}
            onValueChange={(v) => {
              setStatusFilter(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-[130px] h-9 rounded-full bg-white border-[#E9E4DC] text-xs">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="trial">Trial</SelectItem>
              <SelectItem value="suspended">Suspended</SelectItem>
              <SelectItem value="archived">Archived</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={planFilter}
            onValueChange={(v) => {
              setPlanFilter(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-[130px] h-9 rounded-full bg-white border-[#E9E4DC] text-xs">
              <SelectValue placeholder="Plan" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Plans</SelectItem>
              {plans.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
            <SelectTrigger className="w-[140px] h-9 rounded-full bg-white border-[#E9E4DC] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="recent">Newest First</SelectItem>
              <SelectItem value="name">Company A–Z</SelectItem>
              <SelectItem value="members">Most Members</SelectItem>
              <SelectItem value="ai">Most AI Usage</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="inline-flex items-center rounded-full border border-[#E9E4DC] bg-[#FAF6EE] p-1">
          <button
            type="button"
            onClick={() => setView("grid")}
            className={`rounded-full p-1.5 cursor-pointer ${view === "grid" ? "bg-white shadow-2xs text-[#008080]" : "text-[#6B7280]"}`}
            aria-label="Grid view"
          >
            <LayoutGrid className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setView("list")}
            className={`rounded-full p-1.5 cursor-pointer ${view === "list" ? "bg-white shadow-2xs text-[#008080]" : "text-[#6B7280]"}`}
            aria-label="List view"
          >
            <List className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Directory Content */}
      {wsQuery.isLoading ? (
        <div className="grid grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-52 rounded-[20px] border border-[#E9E4DC] bg-[#FAF8F5] animate-pulse" />
          ))}
        </div>
      ) : paginated.length === 0 ? (
        <div className="rounded-[24px] border border-dashed border-[#DFD8CA] bg-[#FAF8F5] p-10 text-center space-y-2">
          <Building2 className="mx-auto size-8 text-[#008080]" />
          <p className="text-sm font-bold text-[#171717]">No matching workspaces</p>
          <p className="text-xs text-[#6B7280]">Adjust filters or create a new company workspace.</p>
        </div>
      ) : view === "grid" ? (
        <div className="grid grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3 gap-4">
          {paginated.map((item) => {
            const w = item.workspace;
            return (
              <div
                key={w.id}
                className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 shadow-2xs flex flex-col justify-between gap-4 hover:border-[#008080]/40 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      {w.logoUrl ? (
                        <img
                          src={w.logoUrl}
                          alt={w.companyName}
                          className="size-10 rounded-xl border border-[#EAE4D9] object-cover shrink-0"
                        />
                      ) : (
                        <div className="flex size-10 items-center justify-center rounded-xl bg-[#008080]/10 text-[#008080] font-bold text-sm shrink-0">
                          {w.companyName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-[#171717] truncate">
                          {w.companyName}
                        </h3>
                        <p className="text-[11px] text-[#6B7280] font-mono truncate">
                          {w.slug} · {w.id}
                        </p>
                      </div>
                    </div>
                    <SaStatusPill status={w.status} />
                  </div>

                  <div className="text-xs text-[#4B5563] space-y-1">
                    <p className="truncate">
                      <span className="text-[#6B7280]">Admin:</span>{" "}
                      {item.adminNames.join(", ") || item.adminEmails.join(", ") || "Pending invite"}
                    </p>
                    <p className="flex items-center gap-2">
                      <span className="rounded-full bg-[#FAF6EE] border border-[#EAE4D9] px-2 py-0.5 text-[10px] font-semibold text-[#008080]">
                        {item.plan?.name || w.planId || "Free"}
                      </span>
                      <span className="text-[11px] text-[#6B7280]">
                        Created {new Date(w.createdAt).toLocaleDateString()}
                      </span>
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl border border-[#F2EFE9] bg-[#FAF8F5] p-2.5 text-center">
                    <div>
                      <p className="text-xs font-bold text-[#171717]">{item.memberCount}</p>
                      <p className="text-[10px] text-[#6B7280]">Members</p>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#171717]">{item.projectCount}</p>
                      <p className="text-[10px] text-[#6B7280]">Projects</p>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#171717]">{item.aiRequests30d}</p>
                      <p className="text-[10px] text-[#6B7280]">AI 30d</p>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#171717]">
                        {formatStorageBytes(w.storageUsedBytes)}
                      </p>
                      <p className="text-[10px] text-[#6B7280]">Storage</p>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F2EFE9]">
                  <Button
                    asChild
                    size="sm"
                    className="h-8 rounded-full bg-[#008080] hover:bg-[#006666] text-white text-xs px-3.5"
                  >
                    <Link to="/super-admin/workspaces/$workspaceId" params={{ workspaceId: w.id }}>
                      Manage Workspace
                    </Link>
                  </Button>
                  <div className="flex items-center gap-1">
                    {w.status === "suspended" ? (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-8 text-emerald-700"
                        title="Reactivate workspace"
                        onClick={() => void handleStatusChange(w.id, "active", w.companyName)}
                      >
                        <PlayCircle className="size-4" />
                      </Button>
                    ) : (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-8 text-amber-700"
                        title="Suspend workspace"
                        onClick={() => void handleStatusChange(w.id, "suspended", w.companyName)}
                      >
                        <PauseCircle className="size-4" />
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8 text-[#6B7280]"
                      title="Archive workspace"
                      onClick={() => void handleStatusChange(w.id, "archived", w.companyName)}
                    >
                      <Archive className="size-4" />
                    </Button>
                    {w.id !== "ws-default" && (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-8 text-rose-600"
                        title="Delete workspace"
                        onClick={() =>
                          setDeleteTarget({
                            id: w.id,
                            companyName: w.companyName,
                            slug: w.slug,
                          })
                        }
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-[20px] border border-[#E9E4DC] bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF6EE] border-b border-[#E9E4DC] text-[11px] uppercase tracking-wider text-[#6B7280]">
              <tr>
                <th className="px-4 py-3">Company</th>
                <th className="px-4 py-3">Admin</th>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Members</th>
                <th className="px-4 py-3">Projects</th>
                <th className="px-4 py-3">AI (30d)</th>
                <th className="px-4 py-3">Storage</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2EFE9]">
              {paginated.map((item) => {
                const w = item.workspace;
                return (
                  <tr key={w.id} className="hover:bg-[#FAF6EE]/50">
                    <td className="px-4 py-3">
                      <p className="font-bold text-[#171717]">{w.companyName}</p>
                      <p className="text-[11px] text-[#6B7280] font-mono">/{w.slug}</p>
                    </td>
                    <td className="px-4 py-3 text-[#4B5563]">
                      {item.adminEmails[0] || item.adminNames[0] || "Pending"}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#008080]">
                      {item.plan?.name || w.planId || "Free"}
                    </td>
                    <td className="px-4 py-3">
                      <SaStatusPill status={w.status} />
                    </td>
                    <td className="px-4 py-3 tabular-nums">{item.memberCount}</td>
                    <td className="px-4 py-3 tabular-nums">{item.projectCount}</td>
                    <td className="px-4 py-3 tabular-nums">{item.aiRequests30d}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {formatStorageBytes(w.storageUsedBytes)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button asChild size="sm" variant="outline" className="h-7 rounded-full text-xs">
                        <Link to="/super-admin/workspaces/$workspaceId" params={{ workspaceId: w.id }}>
                          Administer
                        </Link>
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-[#6B7280]">
          <span>
            Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, filtered.length)} of{" "}
            {filtered.length} workspaces
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="h-8 rounded-full"
            >
              <ChevronLeft className="size-3.5" />
            </Button>
            <span className="px-2 font-medium text-[#171717]">
              Page {page} / {totalPages}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="h-8 rounded-full"
            >
              <ChevronRight className="size-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* Create Workspace Wizard Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-2xl rounded-[24px] border-[#EAE4D9] bg-[#FAF8F5] max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-[#171717]">
              Provision Independent Company Workspace
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6B7280]">
              Create an isolated workspace, assign a Company Admin via secure token invite, and set plan &amp; feature limits.
            </DialogDescription>
          </DialogHeader>

          {createdResult ? (
            <div className="space-y-4 rounded-2xl border border-emerald-200 bg-white p-5">
              <p className="text-sm font-bold text-emerald-900">
                Workspace “{createdResult.companyName}” Provisioned!
              </p>
              <p className="text-xs text-[#4B5563]">
                {createdResult.emailSent
                  ? "Administrator invitation email sent successfully."
                  : "Invitation created cleanly. Share this secure one-time setup link with the Company Admin:"}
              </p>
              <div className="flex items-center gap-2">
                <Input readOnly value={createdResult.inviteUrl} className="font-mono text-xs" />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void navigator.clipboard?.writeText(createdResult.inviteUrl);
                    toast.success("Copied administrator invite link");
                  }}
                >
                  <Copy className="size-4" />
                </Button>
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    resetWizard();
                  }}
                >
                  Provision Another
                </Button>
                <Button
                  size="sm"
                  className="bg-[#008080] text-white"
                  onClick={() => setCreateOpen(false)}
                >
                  Done
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleCreateSubmit(e)} className="space-y-4">
              {/* Stepper Pills */}
              <div className="flex items-center gap-2 text-xs">
                {[
                  { id: 1, label: "1. Company Info" },
                  { id: 2, label: "2. Administrator" },
                  { id: 3, label: "3. Plan, Modules & Limits" },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setWizardStep(s.id as 1 | 2 | 3)}
                    className={`rounded-full px-3 py-1 font-semibold cursor-pointer ${
                      wizardStep === s.id
                        ? "bg-[#008080] text-white"
                        : "bg-white border border-[#EAE4D9] text-[#6B7280]"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              {wizardStep === 1 && (
                <div className="space-y-3 rounded-2xl border border-[#EAE4D9] bg-white p-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Company Name *</Label>
                      <Input
                        required
                        value={companyName}
                        onChange={(e) => {
                          setCompanyName(e.target.value);
                          if (!workspaceName) setSlug(autoSlug(e.target.value));
                        }}
                        placeholder="Asimovs Robotics"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Workspace Name</Label>
                      <Input
                        value={workspaceName}
                        onChange={(e) => setWorkspaceName(e.target.value)}
                        placeholder="Asimovs HQ"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Unique Slug *</Label>
                      <Input
                        required
                        value={slug}
                        onChange={(e) => setSlug(autoSlug(e.target.value))}
                        placeholder="asimovs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Company Email</Label>
                      <Input
                        type="email"
                        value={companyEmail}
                        onChange={(e) => setCompanyEmail(e.target.value)}
                        placeholder="ops@asimovs.ai"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Industry</Label>
                      <Input
                        value={industry}
                        onChange={(e) => setIndustry(e.target.value)}
                        placeholder="Robotics & AI"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <LogoUploadField
                        label="Company Logo (optional)"
                        value={logoUrl}
                        onChange={setLogoUrl}
                        compact
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Country</Label>
                      <Input value={country} onChange={(e) => setCountry(e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Timezone</Label>
                      <Select value={timezone} onValueChange={setTimezone}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="UTC">UTC</SelectItem>
                          <SelectItem value="America/New_York">America/New_York</SelectItem>
                          <SelectItem value="Europe/London">Europe/London</SelectItem>
                          <SelectItem value="Asia/Kolkata">Asia/Kolkata</SelectItem>
                          <SelectItem value="Asia/Dubai">Asia/Dubai</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Description</Label>
                    <Textarea
                      rows={2}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Short workspace overview..."
                    />
                  </div>
                </div>
              )}

              {wizardStep === 2 && (
                <div className="space-y-3 rounded-2xl border border-[#EAE4D9] bg-white p-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Company Admin Name *</Label>
                      <Input
                        required
                        value={adminName}
                        onChange={(e) => setAdminName(e.target.value)}
                        placeholder="Dr. Susan Calvin"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Company Admin Email *</Label>
                      <Input
                        type="email"
                        required
                        value={adminEmail}
                        onChange={(e) => setAdminEmail(e.target.value)}
                        placeholder="admin@asimovs.ai"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-[#EAE4D9] bg-[#FAF8F5] p-3">
                    <div>
                      <p className="text-xs font-semibold text-[#171717]">
                        Send Secure Invitation Email
                      </p>
                      <p className="text-[11px] text-[#6B7280]">
                        Dispatches a tokenized account setup / workspace link without generating insecure default passwords.
                      </p>
                    </div>
                    <Switch checked={sendInviteEmail} onCheckedChange={setSendInviteEmail} />
                  </div>
                </div>
              )}

              {wizardStep === 3 && (
                <div className="space-y-4 rounded-2xl border border-[#EAE4D9] bg-white p-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Subscription Plan</Label>
                      <Select value={planId} onValueChange={setPlanId}>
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
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Initial Status</Label>
                      <Select
                        value={initialStatus}
                        onValueChange={(v) => setInitialStatus(v as "active" | "trial")}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="active">Active</SelectItem>
                          <SelectItem value="trial">Trial (14 days)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">AI Access Mode</Label>
                      <Select
                        value={aiMode}
                        onValueChange={(v) => setAiMode(v as WorkspaceAiPolicy["mode"])}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="hybrid">Hybrid</SelectItem>
                          <SelectItem value="platform_api">Platform API</SelectItem>
                          <SelectItem value="company_api">Company API</SelectItem>
                          <SelectItem value="personal_api">Personal API</SelectItem>
                          <SelectItem value="disabled">Disabled</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold">Max Members</Label>
                      <Input
                        type="number"
                        min={1}
                        value={maxMembers}
                        onChange={(e) => setMaxMembers(Number(e.target.value) || 5)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold">Max Projects</Label>
                      <Input
                        type="number"
                        min={1}
                        value={maxProjects}
                        onChange={(e) => setMaxProjects(Number(e.target.value) || 5)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold">Storage (MB)</Label>
                      <Input
                        type="number"
                        min={50}
                        value={maxStorageMb}
                        onChange={(e) => setMaxStorageMb(Number(e.target.value) || 500)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold">Monthly AI Reqs</Label>
                      <Input
                        type="number"
                        min={0}
                        value={monthlyAiRequests}
                        onChange={(e) => setMonthlyAiRequests(Number(e.target.value) || 0)}
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Default Theme Template</Label>
                    <Select value={themeTemplateId} onValueChange={setThemeTemplateId}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {WORKSPACE_THEME_TEMPLATES.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <Label className="text-xs font-semibold">Enabled Modules</Label>
                    <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {MODULE_CATALOG.map((m) => (
                        <label
                          key={m.key}
                          className="flex items-center justify-between rounded-lg border border-[#EAE4D9] bg-[#FAF8F5] px-2.5 py-1.5 text-xs cursor-pointer"
                        >
                          <span className="truncate">{m.label}</span>
                          <Switch
                            checked={enabledModules[m.key] !== false}
                            onCheckedChange={(v) =>
                              setEnabledModules((prev) => ({ ...prev, [m.key]: v }))
                            }
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={wizardStep === 1}
                  onClick={() => setWizardStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3) : s))}
                >
                  Previous
                </Button>
                <div className="flex items-center gap-2">
                  {wizardStep < 3 ? (
                    <Button
                      type="button"
                      size="sm"
                      className="rounded-full bg-[#008080] hover:bg-[#006666] text-white px-4"
                      onClick={() => setWizardStep((s) => (s < 3 ? ((s + 1) as 1 | 2 | 3) : s))}
                    >
                      Next Step
                    </Button>
                  ) : (
                    <Button
                      type="submit"
                      size="sm"
                      disabled={creating}
                      className="rounded-full bg-[#008080] hover:bg-[#006666] text-white px-5"
                    >
                      {creating ? "Provisioning…" : "Create Workspace & Invite Admin"}
                    </Button>
                  )}
                </div>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Protected Workspace Deletion Modal */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent className="max-w-md rounded-[24px] border-rose-200 bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-rose-700">
              Permanently Delete Workspace
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6B7280]">
              This irreversibly removes <b>{deleteTarget?.companyName}</b> and all its projects, tasks, CRM records, and documents. Type{" "}
              <code className="font-mono font-bold text-[#171717]">{deleteTarget?.slug}</code> to confirm.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Workspace Slug Confirmation</Label>
              <Input
                value={confirmSlug}
                onChange={(e) => setConfirmSlug(e.target.value)}
                placeholder={deleteTarget?.slug}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Audit Reason</Label>
              <Input
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="Customer offboarded / test cleanup"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={
                  deleting ||
                  confirmSlug.trim().toLowerCase() !== (deleteTarget?.slug || "").toLowerCase()
                }
                onClick={() => void handleConfirmedDelete()}
              >
                {deleting ? "Deleting…" : "Permanently Delete"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
