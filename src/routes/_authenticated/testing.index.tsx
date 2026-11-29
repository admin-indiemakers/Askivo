import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowRight,
  Bot,
  Bug,
  CheckCircle2,
  Clock,
  GitBranch,
  LayoutGrid,
  List,
  Plus,
  Search,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useStore } from "@/lib/store";
import { pageHead } from "@/lib/head";
import {
  projectStats,
  projectTestingStats,
  workspaceTestingStats,
} from "@/lib/selectors";
import { useWorkspaceSettings } from "@/lib/workspace-settings-hook";
import { Empty, colorClass } from "@/components/nexus/bits";
import { TestingSetupBanner } from "@/components/nexus/testing-bits";
import { NewIssueDialog } from "@/components/nexus/testing-dialogs";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/testing/")({
  head: pageHead(
    "Testing",
    "Software testing, bug tracking, QA verification, and release readiness across projects.",
  ),
  component: TestingHubPage,
});

export function TestingHubPage() {
  const store = useStore();
  const { state } = store;
  const ui = store?.ui;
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

  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [healthFilter, setHealthFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"issues" | "critical" | "name">("issues");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [newIssueOpen, setNewIssueOpen] = useState(false);

  const wsStats = useMemo(
    () => workspaceTestingStats(state.testingIssues),
    [state.testingIssues],
  );

  const projectsWithStats = useMemo(() => {
    const query = q.trim().toLowerCase();
    const list = state.projects
      .map((p) => {
        const ps = projectStats(p, state.tasks);
        const ts = projectTestingStats(p.id, state.testingIssues);
        const gh = state.testingGithubConnections.find((c) => c.projectId === p.id);
        return { project: p, ps, ts, gh };
      })
      .filter(({ project, ps }) => {
        if (statusFilter !== "all" && project.status !== statusFilter) return false;
        if (healthFilter !== "all" && ps.health !== healthFilter) return false;
        if (!query) return true;
        return (
          project.name.toLowerCase().includes(query) ||
          project.description.toLowerCase().includes(query)
        );
      });

    return list.sort((a, b) => {
      if (sortBy === "name") return a.project.name.localeCompare(b.project.name);
      if (sortBy === "critical") return b.ts.critical - a.ts.critical || b.ts.open - a.ts.open;
      return b.ts.activeOpen - a.ts.activeOpen || b.ts.total - a.ts.total;
    });
  }, [
    state.projects,
    state.tasks,
    state.testingIssues,
    state.testingGithubConnections,
    q,
    statusFilter,
    healthFilter,
    sortBy,
  ]);

  return (
    <div className="space-y-5">
      {/* 1. Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#E9E4DC] bg-[#FAF6EE] px-2.5 py-0.5 text-[11px] font-medium text-[#57534E]">
            <span className="size-1.5 rounded-full bg-[#008080]" />
            QA &amp; Issue Tracking
          </div>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171717]">
            Testing
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-[#6B7280]">
            Track software defects, development fixes, QA verification, and release readiness across projects.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {ui?.askAI && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                ui.askAI(
                  `Summarize our workspace Testing status: ${wsStats.total} total issues, ${wsStats.open} open, ${wsStats.critical} critical, ${wsStats.inProgress} in progress, and ${wsStats.resolved} resolved.`,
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
            onClick={() => setNewIssueOpen(true)}
            className="h-9 rounded-full bg-[#008080] hover:bg-[#007070] text-white shadow-xs text-xs font-semibold gap-1.5 px-4 cursor-pointer"
          >
            <Plus className="size-3.5 stroke-[2.5]" />
            New Issue
          </Button>
        </div>
      </div>

      {/* 2. Integrated Testing Overview Card */}
      <div
        className={cn(
          "testing-overview-card relative overflow-hidden rounded-[20px] border border-[#E9E4DC] p-4 sm:p-5 shadow-[0_3px_12px_rgba(0,0,0,0.04)] min-h-[116px] justify-between gap-4",
          !bannerBg && "bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]",
          ui?.aiOpen
            ? "flex flex-col 2xl:flex-row 2xl:items-center"
            : "flex flex-col lg:flex-row lg:items-center",
        )}
        style={bannerBg ? { background: bannerBg } : undefined}
      >
        <svg
          className="pointer-events-none absolute right-0 top-0 h-full w-2/3 opacity-30 select-none"
          viewBox="0 0 600 130"
          fill="none"
          preserveAspectRatio="none"
        >
          <path
            d="M120,0 C220,110 340,25 460,80 C520,110 570,60 600,50 L600,0 Z"
            fill="url(#test-wave-1)"
          />
          <defs>
            <linearGradient id="test-wave-1" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#EADECB" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#DFD2BC" stopOpacity="0.7" />
            </linearGradient>
          </defs>
        </svg>

        <div className="relative z-10 flex items-center gap-3.5 min-w-0">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[#F7EFE2] text-[#8C6D3F] shadow-2xs">
            <Bug className="size-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[#171717] tracking-tight">
              Testing Overview
            </h2>
            <p className="text-xs text-[#6B7280]">
              Workspace-wide bug backlog, critical defects, and QA verification rate.
            </p>
          </div>
        </div>

        <div
          className={cn(
            "relative z-10 items-center flex-1",
            ui?.aiOpen
              ? "grid grid-cols-2 sm:grid-cols-3 2xl:grid-cols-6 gap-2.5 w-full 2xl:max-w-3xl"
              : "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3 max-w-3xl",
          )}
        >
          {[
            { label: "Total Issues", value: wsStats.total, icon: Bug, tone: "bg-[#F7EFE2] text-[#8C6D3F]" },
            { label: "Open", value: wsStats.open, icon: Clock, tone: "bg-sky-50 text-sky-700" },
            { label: "Critical", value: wsStats.critical, icon: AlertCircle, tone: "bg-red-50 text-red-700" },
            { label: "In Progress", value: wsStats.inProgress, icon: Clock, tone: "bg-amber-50 text-amber-700" },
            { label: "Resolved", value: wsStats.resolved, icon: CheckCircle2, tone: "bg-[#EAF5EE] text-[#1E7E4E]" },
            { label: "Rejected", value: wsStats.rejected, icon: XCircle, tone: "bg-stone-100 text-stone-600" },
          ].map((stat) => (
            <div
              key={stat.label}
              className="flex items-center gap-2 min-w-0 rounded-xl bg-white/60 sm:bg-transparent border border-[#E9E4DC]/60 sm:border-none sm:border-l sm:border-[#E9E4DC]/80 p-2 sm:p-0 sm:pl-3"
            >
              <div className={cn("flex size-7 shrink-0 items-center justify-center rounded-lg", stat.tone)}>
                <stat.icon className="size-3.5" />
              </div>
              <div className="min-w-0">
                <p className="text-base sm:text-lg font-bold text-[#171717] leading-none tabular-nums">
                  {stat.value}
                </p>
                <p className="text-[10px] sm:text-[11px] text-[#6B7280] font-medium mt-0.5 truncate">
                  {stat.label}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <TestingSetupBanner />

      {/* 3. Filters & View Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <div className="relative min-w-52 flex-1 sm:max-w-xs">
            <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search testing projects"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search projects..."
              className="h-9 rounded-full border-[#E9E4DC] bg-white pl-8 text-xs font-medium text-[#171717] shadow-2xs"
            />
          </div>

          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-9 w-36 rounded-full border-[#E9E4DC] bg-white text-xs font-medium shadow-2xs">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="planning">Planning</SelectItem>
              <SelectItem value="in_progress">In Progress</SelectItem>
              <SelectItem value="at_risk">At Risk</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
            </SelectContent>
          </Select>

          <Select value={healthFilter} onValueChange={setHealthFilter}>
            <SelectTrigger className="h-9 w-36 rounded-full border-[#E9E4DC] bg-white text-xs font-medium shadow-2xs">
              <SelectValue placeholder="All health" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All health</SelectItem>
              <SelectItem value="on_track">On track</SelectItem>
              <SelectItem value="at_risk">At risk</SelectItem>
              <SelectItem value="off_track">Off track</SelectItem>
            </SelectContent>
          </Select>

          <Select value={sortBy} onValueChange={(v) => setSortBy(v as any)}>
            <SelectTrigger className="h-9 w-40 rounded-full border-[#E9E4DC] bg-white text-xs font-medium shadow-2xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="issues">Sort: Most Open Issues</SelectItem>
              <SelectItem value="critical">Sort: Most Critical</SelectItem>
              <SelectItem value="name">Sort: Project Name</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-0.5 rounded-full border border-[#E9E4DC] bg-white p-1 shadow-2xs">
          <button
            type="button"
            aria-label="Grid view"
            onClick={() => setView("grid")}
            className={cn(
              "rounded-full p-1.5 transition-all cursor-pointer",
              view === "grid" ? "bg-[#FAF6EE] text-[#171717] shadow-2xs" : "text-[#6B7280]",
            )}
          >
            <LayoutGrid className="size-3.5" />
          </button>
          <button
            type="button"
            aria-label="List view"
            onClick={() => setView("list")}
            className={cn(
              "rounded-full p-1.5 transition-all cursor-pointer",
              view === "list" ? "bg-[#FAF6EE] text-[#171717] shadow-2xs" : "text-[#6B7280]",
            )}
          >
            <List className="size-3.5" />
          </button>
        </div>
      </div>

      {/* 4. Existing Askivo Projects Grid / List */}
      {projectsWithStats.length === 0 ? (
        <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-8 text-center">
          <Empty title="No matching projects" hint="Try adjusting your search or project filters." />
        </div>
      ) : view === "grid" ? (
        <div
          className={cn(
            "grid gap-4",
            ui?.aiOpen
              ? "grid-cols-1 md:grid-cols-2 2xl:grid-cols-3"
              : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
          )}
        >
          {projectsWithStats.map(({ project, ts, gh }) => (
            <div
              key={project.id}
              className={cn(
                "rounded-[20px] border border-[#E9E4DC] p-4 sm:p-5 shadow-[0_3px_12px_rgba(0,0,0,0.03)] flex flex-col justify-between gap-4 transition-all hover:shadow-md",
                !customCardBg && "bg-white",
              )}
              style={{
                background: customCardBg || undefined,
                borderColor: customCardBorder || undefined,
              }}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {project.icon &&
                    (project.icon.startsWith("http") || project.icon.startsWith("data:")) ? (
                      <img
                        src={project.icon}
                        alt=""
                        className="size-9 rounded-xl object-cover border border-[#E9E4DC] shrink-0"
                      />
                    ) : (
                      <span
                        className={cn(
                          "flex size-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white",
                          colorClass(project.color),
                        )}
                      >
                        {project.name.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-[#171717] truncate">{project.name}</h3>
                      <p className="text-[11px] text-[#6B7280] line-clamp-1">
                        {project.description || "No description provided."}
                      </p>
                    </div>
                  </div>
                  {gh?.connected && (
                    <span
                      title={`Connected to ${gh.repoOwner}/${gh.repoName}`}
                      className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 shrink-0"
                    >
                      <GitBranch className="size-3" />
                      GitHub
                    </span>
                  )}
                </div>

                {/* Issue Stats */}
                <div className="rounded-2xl border border-[#E9E4DC]/80 bg-[#FAF8F5] p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-[#57534E]">
                      {ts.total === 0 ? "No issues reported yet" : `${ts.resolutionRate}% Resolved`}
                    </span>
                    <span className="text-[#6B7280]">{ts.total} total</span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg bg-white border border-[#E9E4DC]/60 py-1.5 px-1">
                      <p className="text-sm font-bold text-[#171717] tabular-nums">{ts.activeOpen}</p>
                      <p className="text-[10px] text-[#6B7280]">Open</p>
                    </div>
                    <div className="rounded-lg bg-white border border-[#E9E4DC]/60 py-1.5 px-1">
                      <p className="text-sm font-bold text-red-600 tabular-nums">{ts.critical}</p>
                      <p className="text-[10px] text-[#6B7280]">Critical</p>
                    </div>
                    <div className="rounded-lg bg-white border border-[#E9E4DC]/60 py-1.5 px-1">
                      <p className="text-sm font-bold text-emerald-700 tabular-nums">{ts.qaVerified}</p>
                      <p className="text-[10px] text-[#6B7280]">Verified</p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-[#6B7280] pt-0.5">
                    <span>In Progress: {ts.inProgress}</span>
                    <span>Dev Done: {ts.devCompleted}</span>
                    <span>Rejected: {ts.rejected}</span>
                  </div>

                  {/* Resolution Progress Bar */}
                  <div className="h-1.5 w-full rounded-full bg-[#E9E4DC] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#008080] transition-all"
                      style={{ width: `${ts.resolutionRate}%` }}
                    />
                  </div>
                </div>
              </div>

              <Link
                to="/testing/$projectId"
                params={{ projectId: project.id }}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-[#008080] hover:bg-[#007070] text-xs font-semibold text-white shadow-2xs transition-colors"
              >
                Open Issue Workspace
                <ArrowRight className="size-3.5" />
              </Link>
            </div>
          ))}
        </div>
      ) : (
        <div
          className={cn(
            "rounded-[20px] border border-[#E9E4DC] p-3 sm:p-4 shadow-[0_3px_12px_rgba(0,0,0,0.03)] overflow-x-auto",
            !customCardBg && "bg-white",
          )}
          style={{
            background: customCardBg || undefined,
            borderColor: customCardBorder || undefined,
          }}
        >
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E9E4DC] text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                <th className="py-2.5 px-3">Project</th>
                <th className="py-2.5 px-3">Total</th>
                <th className="py-2.5 px-3">Open</th>
                <th className="py-2.5 px-3">Critical</th>
                <th className="py-2.5 px-3">Verified</th>
                <th className="py-2.5 px-3">GitHub</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9E4DC]/70">
              {projectsWithStats.map(({ project, ts, gh }) => (
                <tr key={project.id} className="hover:bg-[#FAF8F5] transition-colors">
                  <td className="py-3 px-3 font-semibold text-[#171717]">{project.name}</td>
                  <td className="py-3 px-3 tabular-nums">{ts.total}</td>
                  <td className="py-3 px-3 tabular-nums">{ts.activeOpen}</td>
                  <td className="py-3 px-3 tabular-nums text-red-600 font-semibold">{ts.critical}</td>
                  <td className="py-3 px-3 tabular-nums text-emerald-700 font-semibold">{ts.qaVerified}</td>
                  <td className="py-3 px-3">
                    {gh?.connected ? (
                      <span className="text-emerald-700 font-medium">{gh.repoOwner}/{gh.repoName}</span>
                    ) : (
                      <span className="text-[#6B7280]">Not connected</span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right">
                    <Link
                      to="/testing/$projectId"
                      params={{ projectId: project.id }}
                      className="inline-flex items-center gap-1 rounded-full bg-[#008080] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#007070]"
                    >
                      Open Issue Workspace
                      <ArrowRight className="size-3" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <NewIssueDialog open={newIssueOpen} onOpenChange={setNewIssueOpen} />
    </div>
  );
}
