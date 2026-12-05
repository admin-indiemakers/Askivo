import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { formatDistanceToNow } from "date-fns";
import {
  AlertCircle,
  Bot,
  Bug,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  GitBranch,
  Kanban,
  List,
  MessageSquare,
  Paperclip,
  Plus,
  Search,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useActions, useStore } from "@/lib/store";
import { pageHead } from "@/lib/head";
import { syncTestingIssueToGithubFn } from "@/lib/testing-github.functions";
import {
  isTestingIssueCritical,
  isTestingIssueOpen,
  memberById,
  needsAttentionIssues,
  projectById,
  projectTestingStats,
  testingIssuePhase,
} from "@/lib/selectors";
import {
  TESTING_CATEGORIES,
  TESTING_PRIORITIES,
  TESTING_SEVERITIES,
  TESTING_STATUSES,
  type TestingIssue,
  type TestingIssueStatus,
} from "@/lib/types";
import { useWorkspaceSettings } from "@/lib/workspace-settings-hook";
import { Empty, MemberAvatar, colorClass } from "@/components/nexus/bits";
import {
  IssuePriorityPill,
  IssueSeverityPill,
  IssueStatusPill,
  TestingSetupBanner,
} from "@/components/nexus/testing-bits";
import {
  GithubRepoDialog,
  IssueDetailSheet,
  NewIssueDialog,
} from "@/components/nexus/testing-dialogs";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/testing/$projectId")({
  head: pageHead("Issue Workspace", "Project bug tracking, QA verification, and release readiness."),
  component: ProjectTestingWorkspacePage,
});

const PAGE_SIZE = 15;

export function ProjectTestingWorkspacePage() {
  const { projectId } = Route.useParams();
  const store = useStore();
  const { state } = store;
  const ui = store?.ui;
  const actions = useActions();
  const { settings } = useWorkspaceSettings();

  const bannerBg = settings.branding.bannerBackgroundColor || "";
  const customCardBg =
    settings.branding.cardBackgroundColor && settings.branding.cardBackgroundColor !== "#FFFFFF"
      ? settings.branding.cardBackgroundColor
      : "";
  const customCardBorder =
    settings.branding.cardBorderColor && settings.branding.cardBorderColor !== "#E9E4DC"
      ? settings.branding.cardBorderColor
      : "";

  const project = projectById(state, projectId);
  const ghConn = state.testingGithubConnections.find((c) => c.projectId === projectId);
  const syncIssueFn = useServerFn(syncTestingIssueToGithubFn);
  const [pushingAll, setPushingAll] = useState(false);

  const unlinkedIssues = useMemo(
    () =>
      state.testingIssues.filter(
        (i) => i.projectId === projectId && !i.archived && !i.githubIssueNumber,
      ),
    [state.testingIssues, projectId],
  );

  const handlePushUnlinkedToGithub = async () => {
    if (!ghConn?.connected) return;
    if (unlinkedIssues.length === 0) {
      toast.info("All active workspace issues are already linked to GitHub.");
      return;
    }
    setPushingAll(true);
    let pushed = 0;
    try {
      for (const iss of unlinkedIssues) {
        const res = await syncIssueFn({
          data: {
            projectId,
            owner: ghConn.repoOwner,
            repo: ghConn.repoName,
            issue: {
              issueKey: iss.issueKey,
              title: iss.title,
              description: iss.description,
              category: iss.category,
              priority: iss.priority,
              severity: iss.severity,
              status: iss.status,
              githubIssueNumber: null,
            },
          },
        });
        await actions.updateTestingIssue(iss.id, {
          githubIssueNumber: res.number,
          githubIssueUrl: res.url,
          githubSyncStatus: "synced",
        });
        pushed++;
      }
      toast.success(`Pushed ${pushed} issue(s) to GitHub.`);
    } catch (e: any) {
      toast.error(e?.message || `Failed after pushing ${pushed} issue(s).`);
    } finally {
      setPushingAll(false);
    }
  };

  const [quickTab, setQuickTab] = useState<
    "all" | "reported_by_me" | "assigned_to_me" | "open" | "in_progress" | "resolved" | "rejected" | "critical"
  >("all");
  const [q, setQ] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [assigneeFilter, setAssigneeFilter] = useState("all");
  const [reporterFilter, setReporterFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [ghFilter, setGhFilter] = useState("all");
  const [sortBy, setSortBy] = useState<
    "id_desc" | "newest" | "oldest" | "priority" | "severity" | "updated" | "due"
  >("id_desc");
  const [view, setView] = useState<"list" | "board">("list");
  const [page, setPage] = useState(1);
  const [showAllAttention, setShowAllAttention] = useState(false);

  const [newIssueOpen, setNewIssueOpen] = useState(false);
  const [editingIssue, setEditingIssue] = useState<TestingIssue | null>(null);
  const [selectedIssue, setSelectedIssue] = useState<TestingIssue | null>(null);
  const [ghDialogOpen, setGhDialogOpen] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const ghOauth = params.get("gh_oauth");
    const ghError = params.get("gh_error");
    if (!ghOauth && !ghError) return;
    if (ghOauth === "1") {
      toast.success("GitHub authorized! Select your repository to finish connecting.");
      setGhDialogOpen(true);
    } else if (ghError) {
      toast.error(ghError);
      setGhDialogOpen(true);
    }
    params.delete("gh_oauth");
    params.delete("gh_error");
    const nextSearch = params.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}`;
    window.history.replaceState({}, "", nextUrl);
  }, []);

  const projectIssues = useMemo(
    () => state.testingIssues.filter((i) => i.projectId === projectId && !i.archived),
    [state.testingIssues, projectId],
  );

  const stats = useMemo(
    () => projectTestingStats(projectId, state.testingIssues),
    [projectId, state.testingIssues],
  );

  const attentionList = useMemo(
    () => needsAttentionIssues(projectIssues),
    [projectIssues],
  );

  const filteredIssues = useMemo(() => {
    const query = q.trim().toLowerCase();
    const list = projectIssues.filter((i) => {
      if (quickTab === "reported_by_me" && i.reporterId !== state.meId) return false;
      if (quickTab === "assigned_to_me" && i.assigneeId !== state.meId) return false;
      if (quickTab === "open" && !isTestingIssueOpen(i)) return false;
      if (quickTab === "in_progress") {
        const ph = testingIssuePhase(i.status);
        if (ph !== "dev" && ph !== "qa") return false;
      }
      if (quickTab === "resolved" && testingIssuePhase(i.status) !== "resolved") return false;
      if (quickTab === "rejected" && testingIssuePhase(i.status) !== "rejected") return false;
      if (quickTab === "critical" && !(isTestingIssueOpen(i) && isTestingIssueCritical(i))) {
        return false;
      }

      if (categoryFilter !== "all" && i.category !== categoryFilter) return false;
      if (assigneeFilter === "unassigned" && i.assigneeId !== null) return false;
      if (assigneeFilter !== "all" && assigneeFilter !== "unassigned" && i.assigneeId !== assigneeFilter) {
        return false;
      }
      if (reporterFilter !== "all" && i.reporterId !== reporterFilter) return false;
      if (priorityFilter !== "all" && i.priority !== priorityFilter) return false;
      if (severityFilter !== "all" && i.severity !== severityFilter) return false;
      if (statusFilter !== "all" && i.status !== statusFilter) return false;
      if (ghFilter === "synced" && i.githubSyncStatus !== "synced") return false;
      if (ghFilter === "not_linked" && i.githubSyncStatus !== "not_linked") return false;

      if (!query) return true;
      return (
        i.issueKey.toLowerCase().includes(query) ||
        i.title.toLowerCase().includes(query) ||
        i.description.toLowerCase().includes(query) ||
        i.category.toLowerCase().includes(query) ||
        i.labels.some((l) => l.toLowerCase().includes(query))
      );
    });

    const pWeight: Record<string, number> = { P0: 0, P1: 1, P2: 2, P3: 3 };
    const sWeight: Record<string, number> = {
      Blocker: 0,
      Critical: 1,
      Major: 2,
      Minor: 3,
      Cosmetic: 4,
    };

    return [...list].sort((a, b) => {
      if (sortBy === "newest") return b.createdAt.localeCompare(a.createdAt);
      if (sortBy === "oldest") return a.createdAt.localeCompare(b.createdAt);
      if (sortBy === "updated") return b.updatedAt.localeCompare(a.updatedAt);
      if (sortBy === "priority") return (pWeight[a.priority] ?? 9) - (pWeight[b.priority] ?? 9);
      if (sortBy === "severity") return (sWeight[a.severity] ?? 9) - (sWeight[b.severity] ?? 9);
      if (sortBy === "due") return (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999");
      const numA = Number(/-(\d+)$/.exec(a.issueKey)?.[1] ?? 0);
      const numB = Number(/-(\d+)$/.exec(b.issueKey)?.[1] ?? 0);
      return numB - numA;
    });
  }, [
    projectIssues,
    quickTab,
    state.meId,
    categoryFilter,
    assigneeFilter,
    reporterFilter,
    priorityFilter,
    severityFilter,
    statusFilter,
    ghFilter,
    q,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredIssues.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedIssues = filteredIssues.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const activeDetail = selectedIssue
    ? (state.testingIssues.find((i) => i.id === selectedIssue.id) ?? null)
    : null;

  const canEditStatus =
    state.myRole === "admin" ||
    state.myRole === "manager" ||
    settings.testing?.allowMemberEditStatus !== false;

  if (!project && state.loaded) {
    return (
      <div className="rounded-2xl border border-[#E9E4DC] bg-white p-8 text-center space-y-3">
        <p className="text-sm font-bold text-[#171717]">Project not found</p>
        <Link to="/testing" className="text-xs font-semibold text-[#008080] hover:underline">
          ← Back to Testing
        </Link>
      </div>
    );
  }

  const boardColumns: { id: string; label: string; statuses: TestingIssueStatus[] }[] = [
    { id: "open", label: "Open & Triage", statuses: ["open", "ready_for_dev", "reopened"] },
    { id: "dev", label: "Development", statuses: ["dev_in_progress", "dev_review", "dev_completed"] },
    { id: "qa", label: "QA Verification", statuses: ["dev_deployed", "qa_in_progress"] },
    {
      id: "resolved",
      label: "Resolved & Released",
      statuses: ["qa_passed", "ready_for_release", "prod_deployed", "closed"],
    },
  ];

  return (
    <div className="space-y-5">
      {/* 1. Breadcrumb + Header */}
      <div className="space-y-2">
        <nav className="flex items-center gap-1.5 text-xs text-[#6B7280]">
          <Link to="/testing" className="hover:text-[#171717] font-medium">
            Testing
          </Link>
          <ChevronRight className="size-3.5" />
          <span className="font-semibold text-[#171717] truncate">
            {project?.name ?? "Project"}
          </span>
        </nav>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {project?.icon &&
            (project.icon.startsWith("http") || project.icon.startsWith("data:")) ? (
              <img
                src={project.icon}
                alt=""
                className="size-10 rounded-xl object-cover border border-[#E9E4DC] shrink-0"
              />
            ) : (
              <span
                className={cn(
                  "flex size-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white",
                  colorClass(project?.color ?? "primary"),
                )}
              >
                {(project?.name ?? "PR").slice(0, 2).toUpperCase()}
              </span>
            )}
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#171717] truncate">
                {project?.name ?? "Issue Workspace"}
              </h1>
              <p className="text-xs text-[#6B7280] truncate">
                {project?.description || "Bug tracking, developer fixes, and QA verification."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setGhDialogOpen(true)}
              className={cn(
                "h-9 rounded-full border-[#E9E4DC] bg-white text-xs font-medium shadow-2xs gap-1.5 px-3.5 cursor-pointer",
                ghConn?.connected && "border-emerald-200 bg-emerald-50/70 text-emerald-800",
              )}
            >
              <GitBranch className="size-3.5" />
              {ghConn?.connected ? `${ghConn.repoOwner}/${ghConn.repoName}` : "Connect GitHub"}
            </Button>

            {ghConn?.connected && (
              <>
                <div className="inline-flex h-9 items-center gap-2 rounded-full border border-[#E9E4DC] bg-white px-3 text-xs shadow-2xs">
                  <span className="text-[#6B7280] font-medium">Auto-push</span>
                  <Switch
                    checked={ghConn.autoCreateGithubIssues}
                    onCheckedChange={(checked) => {
                      void actions.saveTestingGithubConnection({
                        ...ghConn,
                        autoCreateGithubIssues: checked,
                        updatedAt: new Date().toISOString(),
                      });
                      toast.success(
                        checked
                          ? "Auto-push enabled: new workspace issues will sync to GitHub."
                          : "Auto-push disabled: new workspace issues stay local until you push.",
                      );
                    }}
                    aria-label="Toggle auto-push workspace issues to GitHub"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pushingAll}
                  onClick={() => void handlePushUnlinkedToGithub()}
                  title="Push unlinked workspace issues to GitHub"
                  className="h-9 rounded-full border-[#E9E4DC] bg-white hover:bg-[#FAF6EE] text-xs font-medium shadow-2xs gap-1.5 px-3.5 cursor-pointer"
                >
                  <UploadCloud className="size-3.5 text-[#008080]" />
                  {pushingAll
                    ? "Pushing…"
                    : unlinkedIssues.length > 0
                      ? `Push to GitHub (${unlinkedIssues.length})`
                      : "Push to GitHub"}
                </Button>
              </>
            )}

            {ui?.askAI && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  ui.askAI(
                    `Review Testing issues for ${project?.name ?? "this project"}: ${stats.activeOpen} open, ${stats.critical} critical, ${stats.inProgress} in progress, ${stats.resolved} resolved. Highlight blockers and release readiness.`,
                  )
                }
                className="h-9 rounded-full border-[#E9E4DC] bg-white hover:bg-[#FAF6EE] text-xs font-semibold text-[#171717] shadow-2xs gap-1.5 px-3.5 cursor-pointer"
              >
                <Bot className="size-3.5 text-[#008080]" />
                Ask AI
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              onClick={() => {
                setEditingIssue(null);
                setNewIssueOpen(true);
              }}
              className="h-9 rounded-full bg-[#008080] hover:bg-[#007070] text-white shadow-xs text-xs font-semibold gap-1.5 px-4 cursor-pointer"
            >
              <Plus className="size-3.5 stroke-[2.5]" />
              New Issue
            </Button>
          </div>
        </div>
      </div>

      {/* 2. Integrated Issue Overview Card (Clickable KPIs) */}
      <div
        className={cn(
          "relative overflow-hidden rounded-[20px] border border-[#E9E4DC] p-4 sm:p-5 shadow-[0_3px_12px_rgba(0,0,0,0.04)] flex flex-col @3xl:flex-row @3xl:items-center justify-between gap-4",
          !bannerBg && "bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]",
        )}
        style={bannerBg ? { background: bannerBg } : undefined}
      >
        <div className="relative z-10 flex items-center gap-3 min-w-0">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-[#F7EFE2] text-[#8C6D3F] shadow-2xs">
            <Bug className="size-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-[#171717]">Issue Overview</h2>
            <p className="text-[11px] text-[#6B7280]">
              {stats.total} logged · {stats.devCompleted} dev completed · {stats.reopened} reopened ·{" "}
              {stats.rejected} rejected
            </p>
          </div>
        </div>

        <div className="relative z-10 grid grid-cols-2 @xl:grid-cols-4 gap-2.5 @3xl:gap-3 w-full @3xl:flex-1 @3xl:max-w-2xl items-center">
          {[
            {
              key: "open" as const,
              label: "Open Issues",
              value: stats.activeOpen,
              icon: Clock,
              tone: "bg-sky-50 text-sky-700",
            },
            {
              key: "critical" as const,
              label: "Critical",
              value: stats.critical,
              icon: AlertCircle,
              tone: "bg-red-50 text-red-700",
            },
            {
              key: "in_progress" as const,
              label: "In Progress",
              value: stats.inProgress,
              icon: Clock,
              tone: "bg-amber-50 text-amber-700",
            },
            {
              key: "resolved" as const,
              label: `Resolved (${stats.resolutionRate}%)`,
              value: stats.resolved,
              icon: CheckCircle2,
              tone: "bg-[#EAF5EE] text-[#1E7E4E]",
            },
          ].map((kpi) => {
            const active = quickTab === kpi.key;
            return (
              <button
                key={kpi.key}
                type="button"
                onClick={() => {
                  setQuickTab(active ? "all" : kpi.key);
                  setPage(1);
                }}
                className={cn(
                  "flex items-center gap-2.5 min-w-0 rounded-xl p-2 text-left transition-all cursor-pointer border",
                  active
                    ? "bg-white border-[#008080] ring-1 ring-[#008080]/30 shadow-2xs"
                    : "bg-white/60 sm:bg-transparent border-[#E9E4DC]/60 sm:border-transparent hover:bg-white/80",
                )}
              >
                <div className={cn("flex size-8 shrink-0 items-center justify-center rounded-xl", kpi.tone)}>
                  <kpi.icon className="size-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-lg font-bold text-[#171717] leading-none tabular-nums">
                    {kpi.value}
                  </p>
                  <p className="text-[11px] text-[#6B7280] font-medium mt-0.5 truncate">
                    {kpi.label}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <TestingSetupBanner />

      {/* 3. Needs Attention Section (Collapses cleanly when empty) */}
      {attentionList.length > 0 && (
        <div className="rounded-[20px] border border-rose-200/80 bg-white p-4 shadow-[0_3px_12px_rgba(0,0,0,0.03)] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-rose-500 animate-pulse" />
              <h3 className="text-xs font-bold text-[#171717]">
                Needs Attention ({attentionList.length})
              </h3>
            </div>
            {attentionList.length > 3 && (
              <button
                type="button"
                onClick={() => setShowAllAttention((v) => !v)}
                className="text-[11px] font-semibold text-[#008080] hover:underline cursor-pointer"
              >
                {showAllAttention ? "Show less" : `View all (${attentionList.length})`}
              </button>
            )}
          </div>

          <div className="divide-y divide-[#E9E4DC]/70">
            {(showAllAttention ? attentionList : attentionList.slice(0, 3)).map((iss) => {
              const assignee = memberById(state, iss.assigneeId);
              return (
                <button
                  key={iss.id}
                  type="button"
                  onClick={() => setSelectedIssue(iss)}
                  className="w-full py-2 px-2 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 text-left hover:bg-[#FAF8F5] rounded-xl transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span className="size-2 rounded-full bg-rose-500 shrink-0" />
                    <span className="font-mono text-[11px] font-bold text-[#6B7280] shrink-0">
                      {iss.issueKey}
                    </span>
                    <span className="text-xs font-semibold text-[#171717] truncate">
                      {iss.title}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <IssuePriorityPill priority={iss.priority} />
                    <span className="hidden md:inline-block rounded-full border border-[#E9E4DC] bg-[#FAF6EE] px-2 py-0.5 text-[10px] font-medium text-[#57534E]">
                      {iss.category}
                    </span>
                    {assignee && <MemberAvatar member={assignee} size="xs" />}
                    <IssueStatusPill status={iss.status} />
                    <span className="text-[10px] text-[#6B7280] whitespace-nowrap hidden sm:inline">
                      {formatDistanceToNow(new Date(iss.updatedAt), { addSuffix: true })}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. Main Issues Section */}
      <div
        className={cn(
          "rounded-[20px] border border-[#E9E4DC] p-4 sm:p-5 shadow-[0_3px_12px_rgba(0,0,0,0.04)] space-y-4 transition-colors",
          !customCardBg && "bg-white",
        )}
        style={{
          background: customCardBg || undefined,
          borderColor: customCardBorder || undefined,
        }}
      >
        {/* Quick Filter Tabs + View Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 overflow-x-auto rounded-full border border-[#E9E4DC] bg-[#FAF6EE] p-1 max-w-full">
            {[
              { id: "all", label: `All (${projectIssues.length})` },
              { id: "reported_by_me", label: "Reported by Me" },
              { id: "assigned_to_me", label: "Assigned to Me" },
              { id: "open", label: `Open (${stats.activeOpen})` },
              { id: "in_progress", label: `In Progress (${stats.inProgress})` },
              { id: "resolved", label: `Resolved (${stats.resolved})` },
              { id: "rejected", label: `Rejected (${stats.rejected})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setQuickTab(t.id as any);
                  setPage(1);
                }}
                className={cn(
                  "whitespace-nowrap rounded-full px-3 py-1 text-xs transition-colors cursor-pointer",
                  quickTab === t.id
                    ? "bg-white font-semibold text-[#171717] shadow-2xs border border-[#E9E4DC]/80"
                    : "text-[#6B7280] hover:text-[#171717]",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-0.5 rounded-full border border-[#E9E4DC] bg-[#FAF8F5] p-1">
            <button
              type="button"
              aria-label="List view"
              onClick={() => setView("list")}
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium cursor-pointer",
                view === "list" ? "bg-white text-[#171717] font-semibold shadow-2xs" : "text-[#6B7280]",
              )}
            >
              <List className="size-3.5" />
              List
            </button>
            <button
              type="button"
              aria-label="Board view"
              onClick={() => setView("board")}
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium cursor-pointer",
                view === "board" ? "bg-white text-[#171717] font-semibold shadow-2xs" : "text-[#6B7280]",
              )}
            >
              <Kanban className="size-3.5" />
              Board
            </button>
          </div>
        </div>

        {/* Search & Custom Dropdown Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1 sm:max-w-xs">
            <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search issues"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Search key, title, labels..."
              className="h-9 rounded-full border-[#E9E4DC] bg-[#FAF8F5] pl-8 text-xs"
            />
          </div>

          <Select value={categoryFilter} onValueChange={(v) => { setCategoryFilter(v); setPage(1); }}>
            <SelectTrigger className="h-9 w-36 rounded-full border-[#E9E4DC] bg-[#FAF8F5] text-xs">
              <SelectValue placeholder="Category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Categories</SelectItem>
              {TESTING_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={priorityFilter} onValueChange={(v) => { setPriorityFilter(v); setPage(1); }}>
            <SelectTrigger className="h-9 w-32 rounded-full border-[#E9E4DC] bg-[#FAF8F5] text-xs">
              <SelectValue placeholder="Priority" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Priorities</SelectItem>
              {TESTING_PRIORITIES.map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={severityFilter} onValueChange={(v) => { setSeverityFilter(v); setPage(1); }}>
            <SelectTrigger className="h-9 w-32 rounded-full border-[#E9E4DC] bg-[#FAF8F5] text-xs">
              <SelectValue placeholder="Severity" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Severities</SelectItem>
              {TESTING_SEVERITIES.map((s) => (
                <SelectItem key={s} value={s}>{s}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
            <SelectTrigger className="h-9 w-36 rounded-full border-[#E9E4DC] bg-[#FAF8F5] text-xs">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              {TESTING_STATUSES.map((s) => (
                <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={assigneeFilter} onValueChange={(v) => { setAssigneeFilter(v); setPage(1); }}>
            <SelectTrigger className="h-9 w-36 rounded-full border-[#E9E4DC] bg-[#FAF8F5] text-xs">
              <SelectValue placeholder="Assignee" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Assignees</SelectItem>
              <SelectItem value="unassigned">Unassigned</SelectItem>
              {state.members.map((m) => (
                <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={reporterFilter} onValueChange={(v) => { setReporterFilter(v); setPage(1); }}>
            <SelectTrigger className="h-9 w-36 rounded-full border-[#E9E4DC] bg-[#FAF8F5] text-xs">
              <SelectValue placeholder="Reporter" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Reporters</SelectItem>
              {state.members.map((m) => (
                <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={ghFilter} onValueChange={(v) => { setGhFilter(v); setPage(1); }}>
            <SelectTrigger className="h-9 w-32 rounded-full border-[#E9E4DC] bg-[#FAF8F5] text-xs">
              <SelectValue placeholder="GitHub" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">GitHub: All</SelectItem>
              <SelectItem value="synced">Synced</SelectItem>
              <SelectItem value="not_linked">Not Linked</SelectItem>
            </SelectContent>
          </Select>

          <Select value={sortBy} onValueChange={(v) => setSortBy(v as any)}>
            <SelectTrigger className="h-9 w-36 rounded-full border-[#E9E4DC] bg-[#FAF8F5] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="id_desc">Sort: Issue ID</SelectItem>
              <SelectItem value="newest">Sort: Newest</SelectItem>
              <SelectItem value="oldest">Sort: Oldest</SelectItem>
              <SelectItem value="priority">Sort: Priority</SelectItem>
              <SelectItem value="severity">Sort: Severity</SelectItem>
              <SelectItem value="updated">Sort: Last Updated</SelectItem>
              <SelectItem value="due">Sort: Due Date</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* List or Kanban Board */}
        {filteredIssues.length === 0 ? (
          <div className="py-8">
            <Empty
              title="No issues found"
              hint="Report a new issue or adjust your active filters."
            />
          </div>
        ) : view === "board" ? (
          <div className="grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-4">
            {boardColumns.map((col) => {
              const items = filteredIssues.filter((i) => col.statuses.includes(i.status));
              return (
                <div
                  key={col.id}
                  className="rounded-2xl border border-[#E9E4DC] bg-[#FAF8F5] p-3 space-y-2.5 min-h-[260px]"
                >
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-bold text-[#171717]">
                      {col.label}{" "}
                      <span className="font-normal text-[#6B7280]">({items.length})</span>
                    </span>
                  </div>
                  <div className="space-y-2">
                    {items.map((iss) => {
                      const assignee = memberById(state, iss.assigneeId);
                      return (
                        <button
                          key={iss.id}
                          type="button"
                          onClick={() => setSelectedIssue(iss)}
                          className="w-full rounded-xl border border-[#E9E4DC] bg-white p-3 text-left shadow-2xs hover:shadow-md transition-all space-y-2 cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] font-bold text-[#008080]">
                              {iss.issueKey}
                            </span>
                            <IssuePriorityPill priority={iss.priority} />
                          </div>
                          <p className="text-xs font-semibold text-[#171717] line-clamp-2">
                            {iss.title}
                          </p>
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <IssueStatusPill status={iss.status} />
                            {assignee && <MemberAvatar member={assignee} size="xs" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E9E4DC] text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                    <th className="py-2.5 px-3">Priority</th>
                    <th className="py-2.5 px-3">Key</th>
                    <th className="py-2.5 px-3">Issue Title</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3">Assignee</th>
                    <th className="py-2.5 px-3">Reporter</th>
                    <th className="py-2.5 px-3">Updated</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9E4DC]/70">
                  {pagedIssues.map((iss) => {
                    const reporter = memberById(state, iss.reporterId);
                    const commentCount = state.testingComments.filter((c) => c.issueId === iss.id).length;
                    return (
                      <tr
                        key={iss.id}
                        onClick={() => setSelectedIssue(iss)}
                        className="hover:bg-[#FAF8F5] transition-colors cursor-pointer"
                      >
                        <td className="py-2.5 px-3">
                          <IssuePriorityPill priority={iss.priority} />
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-[#008080] whitespace-nowrap">
                          {iss.issueKey}
                        </td>
                        <td className="py-2.5 px-3 max-w-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[#171717] truncate">
                              {iss.title}
                            </span>
                            {iss.attachments.length > 0 && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] text-[#6B7280] shrink-0">
                                <Paperclip className="size-3" />
                                {iss.attachments.length}
                              </span>
                            )}
                            {commentCount > 0 && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] text-[#6B7280] shrink-0">
                                <MessageSquare className="size-3" />
                                {commentCount}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="rounded-full border border-[#E9E4DC] bg-[#FAF6EE] px-2 py-0.5 text-[10px] font-medium text-[#57534E] whitespace-nowrap">
                            {iss.category}
                          </span>
                        </td>
                        <td className="py-2.5 px-3" onClick={(e) => e.stopPropagation()}>
                          {canEditStatus ? (
                            <Select
                              value={iss.assigneeId ?? "none"}
                              onValueChange={(v) =>
                                void actions.updateTestingIssue(iss.id, {
                                  assigneeId: v === "none" ? null : v,
                                })
                              }
                            >
                              <SelectTrigger className="h-7 w-32 rounded-full border-[#E9E4DC] bg-white text-[11px]">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="none">Unassigned</SelectItem>
                                {state.members.map((m) => (
                                  <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <span>{memberById(state, iss.assigneeId)?.name ?? "Unassigned"}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[#6B7280] whitespace-nowrap">
                          {reporter?.name ?? "—"}
                        </td>
                        <td className="py-2.5 px-3 text-[#6B7280] whitespace-nowrap">
                          {formatDistanceToNow(new Date(iss.updatedAt), { addSuffix: true })}
                        </td>
                        <td className="py-2.5 px-3" onClick={(e) => e.stopPropagation()}>
                          {canEditStatus ? (
                            <Select
                              value={iss.status}
                              onValueChange={(v) =>
                                void actions.updateTestingIssue(iss.id, {
                                  status: v as TestingIssueStatus,
                                })
                              }
                            >
                              <SelectTrigger className="h-7 w-36 rounded-full border-[#E9E4DC] bg-white text-[11px]">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {TESTING_STATUSES.map((s) => (
                                  <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <IssueStatusPill status={iss.status} />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards (< md) */}
            <div className="md:hidden space-y-2.5">
              {pagedIssues.map((iss) => {
                const assignee = memberById(state, iss.assigneeId);
                return (
                  <button
                    key={iss.id}
                    type="button"
                    onClick={() => setSelectedIssue(iss)}
                    className="w-full rounded-2xl border border-[#E9E4DC] bg-[#FAF8F5] p-3 text-left space-y-2 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#008080]">
                        {iss.issueKey}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <IssuePriorityPill priority={iss.priority} />
                        <IssueSeverityPill severity={iss.severity} />
                      </div>
                    </div>
                    <p className="text-xs font-semibold text-[#171717]">{iss.title}</p>
                    <div className="flex items-center justify-between gap-2">
                      <IssueStatusPill status={iss.status} />
                      <div className="flex items-center gap-1.5 text-[11px] text-[#6B7280]">
                        {assignee && <MemberAvatar member={assignee} size="xs" />}
                        <span>{formatDistanceToNow(new Date(iss.updatedAt), { addSuffix: true })}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-2 border-t border-[#E9E4DC]/70 text-xs text-[#6B7280]">
                <span>
                  Page {safePage} of {totalPages} ({filteredIssues.length} issues)
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="h-7 rounded-full px-2.5 text-xs"
                  >
                    <ChevronLeft className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="h-7 rounded-full px-2.5 text-xs"
                  >
                    <ChevronRight className="size-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <NewIssueDialog
        open={newIssueOpen}
        onOpenChange={(v) => {
          setNewIssueOpen(v);
          if (!v) setEditingIssue(null);
        }}
        defaultProjectId={projectId}
        editingIssue={editingIssue}
      />

      <IssueDetailSheet
        issue={activeDetail}
        open={!!activeDetail}
        onOpenChange={(v) => {
          if (!v) setSelectedIssue(null);
        }}
        onEdit={(iss) => {
          setSelectedIssue(null);
          setEditingIssue(iss);
          setNewIssueOpen(true);
        }}
      />

      <GithubRepoDialog
        open={ghDialogOpen}
        onOpenChange={setGhDialogOpen}
        projectId={projectId}
        existing={ghConn}
      />
    </div>
  );
}
