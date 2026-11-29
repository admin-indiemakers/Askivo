import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { format, formatDistanceToNow, parseISO } from "date-fns";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronsUpDown,
  Folder,
  Layers,
  LayoutGrid,
  List,
  Plus,
  Search,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useActions, useStore } from "@/lib/store";
import { daysUntil, isOverdue, memberById, projectById, workspaceKpis } from "@/lib/selectors";
import { pageHead } from "@/lib/head";
import { ProjectCard, ProjectRow } from "@/components/nexus/project-card";
import type { ProjectStatus } from "@/lib/types";
import { useWorkspaceSettings } from "@/lib/workspace-settings-hook";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/")({
  head: pageHead(
    "Overview",
    "Your workspace at a glance: projects, tasks, deadlines and team activity.",
  ),
  component: Overview,
});

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function Overview() {
  const { state, ui } = useStore();
  const { settings } = useWorkspaceSettings();
  const { updateTask } = useActions();
  const k = workspaceKpis(state);
  const me = memberById(state, state.meId);
  const doneTasks = state.tasks.filter((t) => t.status === "done").length;

  const [view, setView] = useState<"grid" | "list">(() => {
    if (typeof window !== "undefined") {
      return (localStorage.getItem("nexus_overview_view") as "grid" | "list") || "list";
    }
    return "list";
  });
  const [filter, setFilter] = useState<"all" | ProjectStatus>("all");
  const [scope, setScope] = useState("all");
  const [taskSearch, setTaskSearch] = useState("");

  const handleSetView = (newView: "grid" | "list") => {
    setView(newView);
    if (typeof window !== "undefined") {
      localStorage.setItem("nexus_overview_view", newView);
    }
  };

  const projects = state.projects.filter(
    (p) => (filter === "all" || p.status === filter) && (scope === "all" || p.id === scope),
  );

  const myTasks = state.tasks.filter(
    (t) => t.assigneeId === state.meId && (scope === "all" || t.projectId === scope),
  );

  const filteredMyTasks = useMemo(() => {
    if (!taskSearch.trim()) return myTasks;
    const q = taskSearch.toLowerCase();
    return myTasks.filter((t) => t.title.toLowerCase().includes(q));
  }, [myTasks, taskSearch]);

  const deadlines = useMemo(
    () =>
      state.tasks
        .filter(
          (t) =>
            t.status !== "done" &&
            daysUntil(t.dueDate) <= 7 &&
            (scope === "all" || t.projectId === scope),
        )
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
        .slice(0, 6),
    [state.tasks, scope],
  );

  return (
    <div className="dashboard-root space-y-4">
      {/* 1. Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-1">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E9E4DC] bg-[#FFFFFF] px-3 py-1 text-xs font-medium text-[#6B7280] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
            <span className="size-2 rounded-full bg-[#10B981] animate-pulse" />
            {format(new Date(), "EEEE, MMMM d")}
          </div>
          <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171717]">
            {greeting()}, {me?.name.split(" ")[0]} 👋
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#6B7280]">
            Here’s what’s happening across your workspace today.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={scope} onValueChange={setScope}>
            <SelectTrigger
              className="h-9 w-40 sm:w-44 rounded-full border-[#E9E4DC] bg-[#FFFFFF] text-xs font-medium text-[#171717] shadow-[0_1px_3px_rgba(0,0,0,0.03)] hover:bg-[#F5F2ED] cursor-pointer"
              aria-label="Project scope"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All projects</SelectItem>
              {state.projects.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="sm"
            className="h-9 rounded-full border-[#E9E4DC] bg-[#FFFFFF] hover:bg-[#F5F2ED] text-xs font-semibold text-[#171717] shadow-[0_1px_3px_rgba(0,0,0,0.03)] gap-1.5 cursor-pointer px-4"
            onClick={() => {
              navigator.clipboard?.writeText(window.location.origin);
              toast.success("Invite link copied to clipboard");
            }}
          >
            <UserPlus className="size-3.5 text-[#6B7280]" />
            Invite
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-9 rounded-full border-[#E9E4DC] bg-[#FFFFFF] hover:bg-[#F5F2ED] text-xs font-semibold text-[#171717] shadow-[0_1px_3px_rgba(0,0,0,0.03)] gap-1.5 cursor-pointer px-4"
            onClick={() => ui.askAI("What should I focus on today?")}
          >
            <Bot className="size-3.5 text-[#008080]" />
            Ask AI
          </Button>
          <Button
            size="sm"
            className="h-9 rounded-full bg-[#008080] hover:bg-[#007070] text-white shadow-xs text-xs font-semibold gap-1.5 px-4 cursor-pointer"
            onClick={() => ui.setCreateProjectOpen(true)}
          >
            <Plus className="size-3.5 stroke-[2.5]" />
            Create project
          </Button>
        </div>
      </div>

      {/* 2. Workspace Overview Card (Responsive Reflow) */}
      <div
        className={cn(
          "dashboard-overview-card relative overflow-hidden rounded-[20px] border border-[#E9E4DC] p-5 shadow-[0_3px_12px_rgba(0,0,0,0.04)] min-h-[120px] justify-between gap-4",
          !settings.branding.bannerBackgroundColor &&
            "bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]",
          ui.aiOpen
            ? "flex flex-col 2xl:flex-row 2xl:items-center"
            : "flex flex-col lg:flex-row lg:items-center",
        )}
        style={
          settings.branding.bannerBackgroundColor
            ? { background: settings.branding.bannerBackgroundColor }
            : undefined
        }
      >
        {/* Subtle decorative background waves */}
        <svg
          className="pointer-events-none absolute right-0 top-0 h-full w-2/3 opacity-30 select-none"
          viewBox="0 0 600 130"
          fill="none"
          preserveAspectRatio="none"
        >
          <path
            d="M120,0 C220,110 340,25 460,80 C520,110 570,60 600,50 L600,0 Z"
            fill="url(#wave-grad-1)"
          />
          <path
            d="M0,130 C140,75 280,140 420,95 C500,65 560,105 600,115 L600,130 Z"
            fill="url(#wave-grad-2)"
          />
          <defs>
            <linearGradient id="wave-grad-1" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#EADECB" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#DFD2BC" stopOpacity="0.7" />
            </linearGradient>
            <linearGradient id="wave-grad-2" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F5ECE0" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#EADECB" stopOpacity="0.5" />
            </linearGradient>
          </defs>
        </svg>

        {/* Left: Heading, Icon, Description */}
        <div className="relative z-10 flex items-center gap-3.5 shrink-0">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[#F7EFE2] text-[#8C6D3F] shadow-2xs">
            <Layers className="size-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#171717] tracking-tight">
              Workspace Overview
            </h2>
            <p className="text-xs text-[#6B7280]">
              Your projects, tasks, and progress at a glance.
            </p>
          </div>
        </div>

        {/* Right: Four metrics distributed with responsive reflow */}
        <div
          className={cn(
            "dashboard-metrics-grid relative z-10 items-center flex-1",
            ui.aiOpen
              ? "grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 md:gap-5 w-full xl:max-w-2xl"
              : "grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 md:gap-6 max-w-2xl",
          )}
        >
          {/* 1. Active Projects */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 border-l border-[#E9E4DC]/80 pl-3 sm:pl-4">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[#F3EFEA] text-[#57534E]">
              <Folder className="size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xl sm:text-2xl font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                {k.activeProjects}
              </p>
              <p className="text-xs text-[#6B7280] font-medium mt-1 whitespace-nowrap">
                Active Projects
              </p>
            </div>
          </div>

          {/* 2. My Tasks */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 border-l border-[#E9E4DC]/80 pl-3 sm:pl-4">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[#F5EFE6] text-[#78716C]">
              <Check className="size-4 stroke-[2.5]" />
            </div>
            <div className="min-w-0">
              <p className="text-xl sm:text-2xl font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                {k.myTasks}
              </p>
              <p className="text-xs text-[#6B7280] font-medium mt-1 whitespace-nowrap">
                My Tasks
              </p>
            </div>
          </div>

          {/* 3. Completed (Real Task Count) */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 border-l border-[#E9E4DC]/80 pl-3 sm:pl-4">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[#E8F5EE] text-[#15803D]">
              <CheckCircle2 className="size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xl sm:text-2xl font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                {doneTasks}
              </p>
              <p className="text-xs text-[#6B7280] font-medium mt-1 whitespace-nowrap">
                Completed
              </p>
            </div>
          </div>

          {/* 4. Overdue Tasks */}
          {settings.dashboard.showOverdueCard && (
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 border-l border-[#E9E4DC]/80 pl-3 sm:pl-4">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[#FDE8E8] text-[#E11D48]">
                <AlertCircle className="size-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xl sm:text-2xl font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                  {k.overdue}
                </p>
                <p className="text-xs text-[#6B7280] font-medium mt-1 whitespace-nowrap">
                  Overdue Tasks
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 3. Your Projects Card */}
      <div
        className={cn(
          "rounded-[20px] border border-[#E9E4DC] p-4 sm:p-5 md:p-6 shadow-[0_3px_12px_rgba(0,0,0,0.04)] overflow-hidden transition-colors",
          (!settings.branding.cardBackgroundColor || settings.branding.cardBackgroundColor === "#FFFFFF") &&
            "bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]",
        )}
        style={{
          background:
            settings.branding.cardBackgroundColor && settings.branding.cardBackgroundColor !== "#FFFFFF"
              ? settings.branding.cardBackgroundColor
              : undefined,
          borderColor:
            settings.branding.cardBorderColor && settings.branding.cardBorderColor !== "#E9E4DC"
              ? settings.branding.cardBorderColor
              : undefined,
        }}
      >
        {/* Card Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <div className="flex items-center gap-2">
            <Folder className="size-4.5 text-[#171717]" />
            <h2 className="text-base font-bold text-[#171717] tracking-tight">Your Projects</h2>
          </div>

          <div className="flex items-center gap-2">
            {/* Status Filter Tabs */}
            <div
              className="flex items-center gap-0.5 rounded-full p-1 border border-[#E9E4DC] shadow-2xs overflow-x-auto no-scrollbar max-w-[200px] xs:max-w-[260px] sm:max-w-none transition-colors"
              style={{
                backgroundColor: settings.branding.tabContainerColor || "#FFFFFF",
              }}
            >
              {(["all", "in_progress", "planning", "completed", "at_risk"] as const).map((f) => {
                const labels: Record<string, string> = {
                  all: "All",
                  in_progress: "In Progress",
                  planning: "Planning",
                  completed: "Completed",
                  at_risk: "At Risk",
                };
                const active = filter === f;
                return (
                  <button
                    key={f}
                    onClick={() => setFilter(f)}
                    style={
                      active && settings.branding.tabColor
                        ? {
                            backgroundColor: settings.branding.tabColor,
                          }
                        : undefined
                    }
                    className={cn(
                      "rounded-full px-2.5 sm:px-3 py-1 text-xs font-medium transition-all cursor-pointer shrink-0 whitespace-nowrap",
                      active
                        ? "text-[#171717] font-semibold shadow-2xs border border-[#E9E4DC]/60"
                        : "text-[#6B7280] hover:text-[#171717]",
                      active && !settings.branding.tabColor && "bg-[#FAF6EE]",
                    )}
                  >
                    {labels[f]}
                  </button>
                );
              })}
            </div>

            {/* View Toggle */}
            <div className="flex items-center gap-0.5 rounded-full bg-[#FFFFFF] p-1 border border-[#E9E4DC] shadow-2xs shrink-0">
              <button
                aria-label="Grid view"
                onClick={() => handleSetView("grid")}
                className={cn(
                  "rounded-full p-1.5 transition-all cursor-pointer",
                  view === "grid"
                    ? "bg-[#FAF6EE] text-[#171717] shadow-2xs border border-[#E9E4DC]/60"
                    : "text-[#6B7280] hover:text-[#171717]",
                )}
              >
                <LayoutGrid className="size-3.5" />
              </button>
              <button
                aria-label="List view"
                onClick={() => handleSetView("list")}
                className={cn(
                  "rounded-full p-1.5 transition-all cursor-pointer",
                  view === "list"
                    ? "bg-[#FAF6EE] text-[#171717] shadow-2xs border border-[#E9E4DC]/60"
                    : "text-[#6B7280] hover:text-[#171717]",
                )}
              >
                <List className="size-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Projects List / Grid */}
        {projects.length === 0 ? (
          <p className="p-8 text-center text-xs text-[#6B7280]">No projects in this filter.</p>
        ) : view === "grid" ? (
          <div className="grid gap-3.5 p-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {projects.slice(0, 8).map((p) => (
              <ProjectCard key={p.id} project={p} />
            ))}
          </div>
        ) : (
          <div className="w-full min-w-0">
            <div className="hidden md:grid md:grid-cols-[minmax(200px,2.5fr)_1fr_130px_90px_100px] items-center gap-3 bg-[#FFFFFF] border border-[#E9E4DC]/80 rounded-xl px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] mb-2 shadow-2xs">
              <span className="flex items-center gap-1">
                PROJECT <ChevronsUpDown className="size-3 text-[#6B7280]" />
              </span>
              <span>TEAM</span>
              <span>PROGRESS</span>
              <span>HEALTH</span>
              <span className="text-right">STATUS</span>
            </div>
            <div className="space-y-2 md:space-y-0 md:divide-y md:divide-[#E9E4DC]/60">
              {projects.map((p) => (
                <ProjectRow key={p.id} project={p} />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 4. Bottom Section: Reflow Layout */}
      <div
        className={cn(
          "dashboard-bottom-grid grid",
          settings.layout?.cardSpacing === "tight"
            ? "gap-2.5"
            : settings.layout?.cardSpacing === "relaxed"
              ? "gap-6"
              : "gap-4",
          ui.aiOpen
            ? "grid-cols-1 md:grid-cols-2"
            : settings.layout?.dashboardGridColumns === "2"
              ? "grid-cols-1 md:grid-cols-2"
              : settings.layout?.dashboardGridColumns === "4"
                ? "grid-cols-1 md:grid-cols-2 lg:grid-cols-4"
                : "grid-cols-1 md:grid-cols-2 lg:grid-cols-3",
        )}
      >
        {/* Card 1: My Tasks */}
        <div
          className={cn(
            "rounded-[20px] border border-[#E9E4DC] p-5 shadow-[0_3px_12px_rgba(0,0,0,0.04)] flex flex-col min-w-0 transition-colors",
            (!settings.branding.cardBackgroundColor || settings.branding.cardBackgroundColor === "#FFFFFF") &&
              "bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]",
          )}
          style={{
            background:
              settings.branding.cardBackgroundColor && settings.branding.cardBackgroundColor !== "#FFFFFF"
                ? settings.branding.cardBackgroundColor
                : undefined,
            borderColor:
              settings.branding.cardBorderColor && settings.branding.cardBorderColor !== "#E9E4DC"
                ? settings.branding.cardBorderColor
                : undefined,
          }}
        >
          <div className="flex items-center justify-between pb-3.5">
            <div className="flex items-center gap-2">
              <CheckSquare className="size-4 text-[#171717]" />
              <h3 className="text-sm sm:text-base font-bold text-[#171717] tracking-tight">
                My Tasks
              </h3>
            </div>
            <Link
              to="/tasks"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#008080] hover:text-[#006e6e] transition-colors"
            >
              View all <ArrowRight className="size-3.5" />
            </Link>
          </div>

          {/* Pill Search */}
          <div className="relative mb-3.5">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-[#9CA3AF]" />
            <Input
              value={taskSearch}
              onChange={(e) => setTaskSearch(e.target.value)}
              placeholder="Search tasks..."
              className="h-8 w-full rounded-full border-[#E9E4DC] bg-[#FFFFFF] pl-8 pr-3 text-xs placeholder:text-[#9CA3AF] text-[#171717] focus-visible:ring-1 focus-visible:ring-[#008080] shadow-2xs"
            />
          </div>

          {/* Compact Task Rows */}
          <div className="space-y-2">
            {filteredMyTasks.slice(0, 5).map((t) => {
              const p = projectById(state, t.projectId);
              const isDone = t.status === "done";
              return (
                <div
                  key={t.id}
                  onClick={() => ui.setOpenTaskId(t.id)}
                  className="flex items-center justify-between gap-2.5 rounded-xl p-2 hover:bg-[#FFFFFF]/70 transition-colors cursor-pointer group"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateTask(
                          t.id,
                          { status: isDone ? "todo" : "done" },
                          isDone ? "reopened" : "completed",
                        );
                      }}
                      className={cn(
                        "flex size-4 shrink-0 items-center justify-center rounded-md border transition-colors",
                        isDone
                          ? "border-[#008080] bg-[#008080] text-white"
                          : "border-[#D1D5DB] bg-white hover:border-[#9CA3AF]",
                      )}
                    >
                      {isDone && <Check className="size-2.5 stroke-[3]" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p
                        className={cn(
                          "truncate text-xs font-semibold text-[#171717] group-hover:text-[#008080] transition-colors",
                          isDone && "line-through text-[#9CA3AF]",
                        )}
                      >
                        {t.title}
                      </p>
                      <p className="truncate text-[11px] text-[#6B7280]">
                        {p?.name ?? "No Project"} ·{" "}
                        {t.priority
                          ? t.priority.charAt(0).toUpperCase() + t.priority.slice(1)
                          : "Medium"}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#FEF3C7] border border-[#FDE68A] px-2 py-0.5 text-[11px] font-medium text-[#92400E]">
                    <Calendar className="size-3 text-[#B45309]" />
                    {format(parseISO(t.dueDate), "MMM d")}
                  </span>
                </div>
              );
            })}
            {filteredMyTasks.length === 0 && (
              <p className="py-6 text-center text-xs text-[#9CA3AF]">No tasks found.</p>
            )}
          </div>
        </div>

        {/* Card 2: Upcoming Deadlines */}
        <div
          className={cn(
            "rounded-[20px] border border-[#E9E4DC] p-5 shadow-[0_3px_12px_rgba(0,0,0,0.04)] flex flex-col min-w-0 transition-colors",
            (!settings.branding.cardBackgroundColor || settings.branding.cardBackgroundColor === "#FFFFFF") &&
              "bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]",
          )}
          style={{
            background:
              settings.branding.cardBackgroundColor && settings.branding.cardBackgroundColor !== "#FFFFFF"
                ? settings.branding.cardBackgroundColor
                : undefined,
            borderColor:
              settings.branding.cardBorderColor && settings.branding.cardBorderColor !== "#E9E4DC"
                ? settings.branding.cardBorderColor
                : undefined,
          }}
        >
          <div className="flex items-center justify-between pb-3.5">
            <div className="flex items-center gap-2">
              <Calendar className="size-4 text-[#171717]" />
              <h3 className="text-sm sm:text-base font-bold text-[#171717] tracking-tight">
                Upcoming Deadlines
              </h3>
            </div>
            <Link
              to="/tasks"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#008080] hover:text-[#006e6e] transition-colors"
            >
              View all <ArrowRight className="size-3.5" />
            </Link>
          </div>

          <div className="space-y-2">
            {deadlines.slice(0, 5).map((t, idx) => {
              const p = projectById(state, t.projectId);
              const barColor = idx % 2 === 0 ? "bg-[#008080]" : "bg-[#F59E0B]";
              return (
                <button
                  key={t.id}
                  onClick={() => ui.setOpenTaskId(t.id)}
                  className="w-full text-left flex items-center justify-between gap-2.5 p-2 rounded-xl hover:bg-[#FFFFFF]/70 transition-colors group cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span
                      className={cn(
                        "w-1 h-7 rounded-full shrink-0",
                        isOverdue(t) ? "bg-[#F43F5E]" : barColor,
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-[#171717] group-hover:text-[#008080] transition-colors">
                        {t.title}
                      </p>
                      <p className="truncate text-[11px] text-[#6B7280]">
                        {p?.name ?? "No Project"}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#FEE2E2] border border-[#FECACA] px-2 py-0.5 text-[11px] font-medium text-[#B91C1C]">
                    <Calendar className="size-3 text-[#DC2626]" />
                    {format(parseISO(t.dueDate), "MMM d")}
                  </span>
                </button>
              );
            })}
            {deadlines.length === 0 && (
              <p className="py-6 text-center text-xs text-[#9CA3AF]">Nothing due this week.</p>
            )}
          </div>
        </div>

        {/* Card 3: Recent Activity (Spans Full Width in 2-col mode) */}
        <div
          className={cn(
            "dashboard-recent-activity rounded-[20px] border border-[#E9E4DC] p-5 shadow-[0_3px_12px_rgba(0,0,0,0.04)] flex flex-col min-w-0 transition-colors",
            (!settings.branding.cardBackgroundColor || settings.branding.cardBackgroundColor === "#FFFFFF") &&
              "bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]",
            ui.aiOpen ? "col-span-full md:col-span-2" : "",
          )}
          style={{
            background:
              settings.branding.cardBackgroundColor && settings.branding.cardBackgroundColor !== "#FFFFFF"
                ? settings.branding.cardBackgroundColor
                : undefined,
            borderColor:
              settings.branding.cardBorderColor && settings.branding.cardBorderColor !== "#E9E4DC"
                ? settings.branding.cardBorderColor
                : undefined,
          }}
        >
          <div className="flex items-center justify-between pb-3.5">
            <div className="flex items-center gap-2">
              <Activity className="size-4 text-[#171717]" />
              <h3 className="text-sm sm:text-base font-bold text-[#171717] tracking-tight">
                Recent Activity
              </h3>
            </div>
            <Link
              to="/timeline"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#008080] hover:text-[#006e6e] transition-colors"
            >
              View all <ArrowRight className="size-3.5" />
            </Link>
          </div>

          <div
            className={cn(
              "relative pl-1 space-y-3.5 before:absolute before:left-[15px] before:top-3 before:bottom-3 before:w-[1px] before:bg-[#E9E4DC]",
              ui.aiOpen && "space-y-3",
            )}
          >
            {state.activity.slice(0, 4).map((a) => {
              const m = a.actorId === "ai" ? null : memberById(state, a.actorId);
              const p = projectById(state, a.projectId);
              return (
                <div key={a.id} className="relative flex items-start gap-3">
                  <span className="relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full bg-[#FFFFFF] border border-[#E9E4DC] text-[#6B7280] shadow-2xs">
                    {a.actorId === "ai" || !m ? (
                      <Bot className="size-3.5 text-[#57534E]" />
                    ) : (
                      <span className="text-[9px] font-bold text-[#171717]">{m.initials}</span>
                    )}
                  </span>
                  <div className="min-w-0 flex-1 pt-0.5 text-xs">
                    <p className="text-[#171717] leading-snug">
                      <span className="font-semibold text-[#171717]">
                        {m?.name.split(" ")[0] ?? "Askivo AI"}
                      </span>{" "}
                      {a.text}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#6B7280]">
                      {formatDistanceToNow(new Date(a.createdAt), { addSuffix: true })}
                      {p && (
                        <>
                          {" "}
                          ·{" "}
                          <Link
                            to="/projects/$projectId"
                            params={{ projectId: p.id }}
                            className="hover:underline hover:text-[#171717] font-medium"
                          >
                            {p.name}
                          </Link>
                        </>
                      )}
                    </p>
                  </div>
                </div>
              );
            })}
            {state.activity.length === 0 && (
              <p className="py-6 text-center text-xs text-[#9CA3AF]">No activity yet.</p>
            )}
          </div>
        </div>
      </div>

      {/* 5. Testing & QA Issues Attention Strip (only when issues exist) */}
      {state.testingIssues.filter((i) => !i.archived).length > 0 && (
        <div
          className={cn(
            "rounded-[20px] border border-[#E9E4DC] p-5 shadow-[0_3px_12px_rgba(0,0,0,0.04)] space-y-3",
            (!settings.branding.cardBackgroundColor || settings.branding.cardBackgroundColor === "#FFFFFF") &&
              "bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]",
          )}
          style={{
            background:
              settings.branding.cardBackgroundColor && settings.branding.cardBackgroundColor !== "#FFFFFF"
                ? settings.branding.cardBackgroundColor
                : undefined,
            borderColor:
              settings.branding.cardBorderColor && settings.branding.cardBorderColor !== "#E9E4DC"
                ? settings.branding.cardBorderColor
                : undefined,
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-[#171717]">Testing &amp; QA Issues</h3>
              <span className="rounded-full bg-white border border-[#E9E4DC] px-2 py-0.5 text-[11px] font-semibold text-[#57534E]">
                {state.testingIssues.filter((i) => !i.archived).length} total
              </span>
            </div>
            <Link to="/testing" className="text-xs font-semibold text-[#008080] hover:underline">
              Open Testing →
            </Link>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {state.testingIssues
              .filter((i) => !i.archived)
              .slice(0, 3)
              .map((iss) => {
                const proj = state.projects.find((pr) => pr.id === iss.projectId);
                return (
                  <Link
                    key={iss.id}
                    to="/testing/$projectId"
                    params={{ projectId: iss.projectId }}
                    className="rounded-xl border border-[#E9E4DC] bg-white p-3 hover:border-[#008080] transition-colors flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-mono font-bold text-[#008080]">{iss.issueKey}</span>
                      <span className="text-[#6B7280]">{iss.priority} · {iss.severity}</span>
                    </div>
                    <p className="text-xs font-semibold text-[#171717] truncate">{iss.title}</p>
                    <p className="text-[10px] text-[#6B7280] truncate">{proj?.name ?? "Project"}</p>
                  </Link>
                );
              })}
          </div>
        </div>
      )}
    </div>
  );
}
