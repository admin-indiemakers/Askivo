import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { format, parseISO, differenceInCalendarDays } from "date-fns";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { useStore, useActions } from "@/lib/store";
import { pageHead } from "@/lib/head";
import { Timeline } from "@/components/nexus/timeline";
import {
  Layers,
  CheckCircle2,
  Clock,
  Pause,
  Sparkles,
  GanttChart,
  ListChecks,
  Plus,
  Bot,
  Calendar as CalendarIcon,
  Search,
  Check,
  ChevronRight,
  AlertCircle,
  Folder,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { MemberAvatar, PriorityPill, StatusPill } from "@/components/nexus/bits";
import { memberById, projectById } from "@/lib/selectors";
import { useWorkspaceSettings } from "@/lib/workspace-settings-hook";

export const Route = createFileRoute("/_authenticated/timeline")({
  head: pageHead(
    "Timeline",
    "Track task dependencies, milestones, and project progress across time.",
  ),
  component: TimelinePage,
});

type TimelineTab = "gantt" | "milestones" | "schedule";

function TimelinePage() {
  const { state, ui } = useStore();
  const actions = useActions();
  const { settings } = useWorkspaceSettings();
  const bannerBg = settings.branding.bannerBackgroundColor || "";
  const [proj, setProj] = useState<string>(state.projects[0]?.id ?? "all");
  const [activeTab, setActiveTab] = useState<TimelineTab>("gantt");
  const [taskSearch, setTaskSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const p = state.projects.find((x) => x.id === proj);
  const tasks = useMemo(
    () => state.tasks.filter((t) => proj === "all" || t.projectId === proj),
    [state.tasks, proj],
  );

  const milestones = useMemo(() => {
    if (proj !== "all" && p) {
      return (p.milestones ?? []).map((m) => ({ ...m, projectId: p.id, projectName: p.name }));
    }
    return state.projects.flatMap((pr) =>
      (pr.milestones ?? []).map((m) => ({ ...m, projectId: pr.id, projectName: pr.name })),
    );
  }, [state.projects, proj, p]);

  // Dynamic KPI counts
  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === "done").length;
  const inProgressTasks = tasks.filter((t) => t.status === "in_progress").length;
  const notStartedTasks = tasks.filter(
    (t) => t.status === "todo" || t.status === "backlog",
  ).length;
  const milestoneCount = milestones.length;

  // Filtered tasks for schedule tab
  const filteredScheduleTasks = useMemo(() => {
    return tasks
      .filter((t) => {
        if (taskSearch.trim()) {
          const q = taskSearch.toLowerCase();
          const matchTitle = t.title.toLowerCase().includes(q);
          const matchLabel = t.labels?.some((l) => l.toLowerCase().includes(q));
          if (!matchTitle && !matchLabel) return false;
        }
        if (statusFilter !== "all" && t.status !== statusFilter) return false;
        return true;
      })
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
  }, [tasks, taskSearch, statusFilter]);

  const toggleTaskDone = (taskId: string, currentStatus: string) => {
    const nextStatus = currentStatus === "done" ? "todo" : "done";
    actions.updateTask(taskId, { status: nextStatus });
  };

  return (
    <div className="timeline-root space-y-3.5 sm:space-y-4 pb-24 sm:pb-16">
      {/* 1. Header Section */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 pb-1">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E9E4DC] bg-[#FFFFFF] px-3 py-1 text-xs font-medium text-[#6B7280] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
            <span className="size-2 rounded-full bg-[#008080]" />
            Timeline Workspace
          </div>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171717]">
            Timeline
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-[#6B7280]">
            Track task dependencies, milestones, and project progress across time.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
          {/* Project Switcher */}
          <Select value={proj} onValueChange={setProj}>
            <SelectTrigger
              className="h-9 w-full sm:w-52 md:w-56 rounded-full border-[#E9E4DC] bg-[#FFFFFF] text-xs font-semibold text-[#171717] shadow-2xs hover:bg-[#FAF6EE] cursor-pointer"
              aria-label="Project scope"
            >
              <SelectValue placeholder="Select project" />
            </SelectTrigger>
            <SelectContent className="rounded-2xl border-[#E9E4DC]">
              <SelectItem value="all" className="text-xs font-medium">
                All projects
              </SelectItem>
              {state.projects.map((x) => (
                <SelectItem key={x.id} value={x.id} className="text-xs font-medium">
                  {x.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
            {/* Ask AI button */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => ui.askAI("Analyze our project timeline and flag any bottlenecks or dependencies.")}
              className="h-9 rounded-full border-[#E9E4DC] bg-[#FFFFFF] hover:bg-[#FAF6EE] text-xs font-semibold text-[#171717] shadow-2xs gap-1.5 px-3.5 cursor-pointer justify-center"
            >
              <Bot className="size-3.5 text-[#008080]" />
              Ask AI
            </Button>

            {/* New Task button */}
            <Button
              size="sm"
              onClick={() => ui.setCreateTaskOpen(proj !== "all" ? { projectId: proj } : {})}
              className="h-9 rounded-full bg-[#008080] hover:bg-[#007070] text-white shadow-xs text-xs font-semibold gap-1.5 px-4 cursor-pointer justify-center"
            >
              <Plus className="size-3.5 stroke-[2.5]" />
              New task
            </Button>
          </div>
        </div>
      </div>

      {/* 2. Integrated Timeline Overview Card (Signature Askivo gradient banner) */}
      <div
        className={cn(
          "timeline-overview-card relative overflow-hidden rounded-[20px] border border-[#E9E4DC] p-4 sm:p-5 shadow-[0_3px_12px_rgba(0,0,0,0.04)] min-h-[120px] justify-between gap-4",
          !bannerBg && "bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]",
          ui.aiOpen
            ? "flex flex-col 2xl:flex-row 2xl:items-center"
            : "flex flex-col lg:flex-row lg:items-center",
        )}
        style={bannerBg ? { background: bannerBg } : undefined}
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
            fill="url(#time-wave-1)"
          />
          <path
            d="M0,130 C140,75 280,140 420,95 C500,65 560,105 600,115 L600,130 Z"
            fill="url(#time-wave-2)"
          />
          <defs>
            <linearGradient id="time-wave-1" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#EADECB" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#DFD2BC" stopOpacity="0.7" />
            </linearGradient>
            <linearGradient id="time-wave-2" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F5ECE0" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#EADECB" stopOpacity="0.5" />
            </linearGradient>
          </defs>
        </svg>

        {/* Left: Heading, Icon, Description */}
        <div className="relative z-10 flex items-center gap-3.5 min-w-0">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[#F7EFE2] text-[#8C6D3F] shadow-2xs">
            <GanttChart className="size-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[#171717] tracking-tight">
              Timeline Overview
            </h2>
            <p className="text-xs text-[#6B7280]">
              Track task dependencies, milestones, and delivery schedules.
            </p>
          </div>
        </div>

        {/* Right: Five Integrated Metrics with Dividers */}
        <div
          className={cn(
            "timeline-metrics-grid relative z-10 items-center flex-1",
            ui.aiOpen
              ? "grid grid-cols-2 sm:grid-cols-3 2xl:grid-cols-5 gap-2.5 w-full 2xl:max-w-3xl"
              : "grid grid-cols-2 sm:grid-cols-5 gap-2 sm:gap-3 md:gap-5 max-w-3xl",
          )}
        >
          {/* Total Tasks */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 rounded-xl bg-white/60 sm:bg-transparent border border-[#E9E4DC]/60 sm:border-none sm:border-l sm:border-[#E9E4DC]/80 p-2 sm:p-0 sm:pl-3 md:pl-4">
            <div className="flex size-7 sm:size-8 shrink-0 items-center justify-center rounded-xl bg-[#F7EFE2] text-[#8C6D3F]">
              <Layers className="size-3.5 sm:size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-lg sm:text-2xl font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                {totalTasks}
              </p>
              <p className="text-[10px] sm:text-xs text-[#6B7280] font-medium mt-0.5 sm:mt-1 whitespace-nowrap">
                Total Tasks
              </p>
            </div>
          </div>

          {/* Completed */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 rounded-xl bg-white/60 sm:bg-transparent border border-[#E9E4DC]/60 sm:border-none sm:border-l sm:border-[#E9E4DC]/80 p-2 sm:p-0 sm:pl-3 md:pl-4">
            <div className="flex size-7 sm:size-8 shrink-0 items-center justify-center rounded-xl bg-[#EAF5EE] text-[#1E7E4E]">
              <CheckCircle2 className="size-3.5 sm:size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-lg sm:text-2xl font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                {completedTasks}
              </p>
              <p className="text-[10px] sm:text-xs text-[#6B7280] font-medium mt-0.5 sm:mt-1 whitespace-nowrap">
                Completed
              </p>
            </div>
          </div>

          {/* In Progress */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 rounded-xl bg-white/60 sm:bg-transparent border border-[#E9E4DC]/60 sm:border-none sm:border-l sm:border-[#E9E4DC]/80 p-2 sm:p-0 sm:pl-3 md:pl-4">
            <div className="flex size-7 sm:size-8 shrink-0 items-center justify-center rounded-xl bg-[#E6F4F4] text-[#008080]">
              <Clock className="size-3.5 sm:size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-lg sm:text-2xl font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                {inProgressTasks}
              </p>
              <p className="text-[10px] sm:text-xs text-[#6B7280] font-medium mt-0.5 sm:mt-1 whitespace-nowrap">
                In Progress
              </p>
            </div>
          </div>

          {/* Not Started */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 rounded-xl bg-white/60 sm:bg-transparent border border-[#E9E4DC]/60 sm:border-none sm:border-l sm:border-[#E9E4DC]/80 p-2 sm:p-0 sm:pl-3 md:pl-4">
            <div className="flex size-7 sm:size-8 shrink-0 items-center justify-center rounded-xl bg-[#F3EFEA] text-[#78716C]">
              <Pause className="size-3.5 sm:size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-lg sm:text-2xl font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                {notStartedTasks}
              </p>
              <p className="text-[10px] sm:text-xs text-[#6B7280] font-medium mt-0.5 sm:mt-1 whitespace-nowrap">
                Not Started
              </p>
            </div>
          </div>

          {/* Milestones (Full width on mobile with status badge) */}
          <div className="flex items-center justify-between sm:justify-start gap-2.5 sm:gap-3 min-w-0 rounded-xl bg-white/60 sm:bg-transparent border border-[#E9E4DC]/60 sm:border-none sm:border-l sm:border-[#E9E4DC]/80 p-2 sm:p-0 sm:pl-3 md:pl-4 col-span-2 sm:col-span-1">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="flex size-7 sm:size-8 shrink-0 items-center justify-center rounded-xl bg-[#FEF3C7] text-[#B45309]">
                <Sparkles className="size-3.5 sm:size-4" />
              </div>
              <div className="min-w-0">
                <p className="text-lg sm:text-2xl font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                  {milestoneCount}
                </p>
                <p className="text-[10px] sm:text-xs text-[#6B7280] font-medium mt-0.5 sm:mt-1 whitespace-nowrap">
                  Milestones
                </p>
              </div>
            </div>
            <span className="sm:hidden text-[10px] font-semibold text-[#008080] bg-teal-50 px-2 py-0.5 rounded-full border border-teal-200/60 shrink-0">
              {milestones.filter((m) => m.done).length}/{milestones.length} reached
            </span>
          </div>
        </div>
      </div>

      {/* 3. Controls & View Tabs Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-0.5">
        {/* View Tabs Pill */}
        <div className="inline-flex items-center gap-0.5 rounded-full bg-[#FFFFFF] p-1 border border-[#E9E4DC] shadow-2xs overflow-x-auto no-scrollbar max-w-full">
          {[
            { id: "gantt", label: "Gantt Timeline", icon: GanttChart },
            { id: "milestones", label: `Milestones (${milestoneCount})`, icon: Sparkles },
            { id: "schedule", label: `Schedule List (${tasks.length})`, icon: ListChecks },
          ].map((tab) => {
            const active = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as TimelineTab)}
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-3 sm:px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0",
                  active
                    ? "bg-[#FAF6EE] text-[#171717] shadow-2xs border border-[#E9E4DC]/80"
                    : "text-[#6B7280] hover:text-[#171717]",
                )}
              >
                <Icon className={cn("size-3.5", active ? "text-[#008080]" : "text-[#9CA3AF]")} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Quick status filter & search for Schedule tab */}
        {activeTab === "schedule" && (
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-[#9CA3AF]" />
              <input
                type="text"
                placeholder="Search schedule..."
                value={taskSearch}
                onChange={(e) => setTaskSearch(e.target.value)}
                className="h-8.5 w-full rounded-full border border-[#E9E4DC] bg-white pl-8 pr-3 text-xs text-[#171717] placeholder:text-[#9CA3AF] focus:border-[#008080] focus:outline-none focus:ring-1 focus:ring-[#008080]"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-8.5 w-32 rounded-full border-[#E9E4DC] bg-white text-xs font-medium text-[#171717] shadow-2xs hover:bg-[#FAF6EE]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="rounded-xl border-[#E9E4DC]">
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="in_progress">In Progress</SelectItem>
                <SelectItem value="done">Completed</SelectItem>
                <SelectItem value="in_review">In Review</SelectItem>
                <SelectItem value="todo">To Do</SelectItem>
                <SelectItem value="backlog">Backlog</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {/* 4. Quick AI Prompts Bar */}
      <div className="flex items-center gap-1.5 pt-0.5 overflow-x-auto no-scrollbar sm:flex-wrap pb-1">
        <span className="text-[11px] font-semibold text-[#8C6D3F] flex items-center gap-1 mr-1 shrink-0">
          <Sparkles className="size-3 text-[#008080]" /> Ask AI:
        </span>
        <button
          type="button"
          onClick={() => ui.askAI("Which tasks are blocking timeline milestones and need immediate attention?")}
          className="rounded-full border border-[#E9E4DC] bg-[#FAF6EE] px-2.5 py-1 text-[11px] text-[#57534E] hover:text-[#008080] hover:border-[#008080]/40 transition-colors shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
        >
          Which tasks block milestones?
        </button>
        <button
          type="button"
          onClick={() => ui.askAI("Analyze project deadlines and suggest schedule rebalancing")}
          className="rounded-full border border-[#E9E4DC] bg-[#FAF6EE] px-2.5 py-1 text-[11px] text-[#57534E] hover:text-[#008080] hover:border-[#008080]/40 transition-colors shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
        >
          Rebalance schedule & deadlines
        </button>
        <button
          type="button"
          onClick={() => ui.askAI("Generate a timeline progress digest and upcoming delivery schedule")}
          className="rounded-full border border-[#E9E4DC] bg-[#FAF6EE] px-2.5 py-1 text-[11px] text-[#57534E] hover:text-[#008080] hover:border-[#008080]/40 transition-colors shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
        >
          Timeline progress digest
        </button>
      </div>

      {/* 5. Main Card Content (Switchable via Tabs) */}
      {activeTab === "gantt" && (
        <Timeline
          tasks={tasks}
          milestones={milestones}
          deadline={p?.deadline}
        />
      )}

      {/* Milestones Card View */}
      {activeTab === "milestones" && (
        <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 shadow-[0_3px_12px_rgba(0,0,0,0.04)]">
          <div className="flex items-center justify-between pb-4 border-b border-[#E9E4DC]">
            <div>
              <h3 className="text-sm font-bold text-[#171717]">Project Milestones</h3>
              <p className="text-xs text-[#6B7280]">
                Critical delivery goals, releases, and deadlines across your portfolio.
              </p>
            </div>
            <span className="text-xs font-semibold text-[#008080]">
              {milestones.filter((m) => m.done).length} of {milestones.length} reached
            </span>
          </div>

          {milestones.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#737373]">
              No milestones defined for this project yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-4">
              {milestones.map((m) => {
                const todayIso = format(new Date(), "yyyy-MM-dd");
                const daysLeft = differenceInCalendarDays(parseISO(m.date), new Date());
                const isOverdue = !m.done && m.date < todayIso;

                return (
                  <div
                    key={m.id}
                    className="flex flex-col justify-between rounded-[18px] border border-[#E9E4DC] bg-[#FAF8F5]/50 p-4 shadow-2xs hover:shadow-sm hover:border-[#008080]/40 transition-all"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2">
                          <div className="flex size-7 items-center justify-center rounded-lg bg-[#FEF3C7] text-[#B45309]">
                            <Sparkles className="size-3.5" />
                          </div>
                          <span className="text-xs font-bold text-[#171717]">{m.title}</span>
                        </div>
                        <span
                          className={cn(
                            "rounded-full px-2.5 py-0.5 text-[10px] font-semibold",
                            m.done
                              ? "bg-[#EAF5EE] text-[#1E7E4E]"
                              : isOverdue
                                ? "bg-[#FEE2E2] text-[#DC2626]"
                                : "bg-[#FEF3C7] text-[#B45309]",
                          )}
                        >
                          {m.done ? "Reached" : isOverdue ? "Overdue" : "Upcoming"}
                        </span>
                      </div>

                      <div className="text-[11px] text-[#6B7280] flex items-center gap-1.5 mt-2">
                        <Folder className="size-3 text-[#9CA3AF]" />
                        <span>{m.projectName}</span>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-[#E9E4DC]/80 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-1.5 text-[#525252] font-medium">
                        <CalendarIcon className="size-3.5 text-[#9CA3AF]" />
                        <span>{format(parseISO(m.date), "MMM d, yyyy")}</span>
                      </div>
                      <span className="text-[11px] font-medium text-[#737373]">
                        {m.done ? "Completed" : daysLeft >= 0 ? `${daysLeft} days left` : `${Math.abs(daysLeft)}d overdue`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Schedule List Card View */}
      {activeTab === "schedule" && (
        <div className="rounded-[20px] border border-[#E9E4DC] bg-white shadow-[0_3px_12px_rgba(0,0,0,0.04)] overflow-hidden">
          {/* Mobile Card View (< sm) */}
          <div className="sm:hidden divide-y divide-[#F0ECE1]">
            {filteredScheduleTasks.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#737373]">
                No tasks found matching your filters.
              </div>
            ) : (
              filteredScheduleTasks.map((t) => {
                const isDone = t.status === "done";
                const pr = projectById(state, t.projectId);
                const assignee = memberById(state, t.assigneeId);

                return (
                  <div
                    key={t.id}
                    className="p-3 hover:bg-[#FAF8F5]/60 transition-colors cursor-pointer space-y-2"
                    onClick={() => ui.setOpenTaskId(t.id)}
                  >
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleTaskDone(t.id, t.status);
                        }}
                        className={cn(
                          "size-4.5 rounded-[4px] border flex items-center justify-center transition-colors shrink-0 mt-0.5 cursor-pointer",
                          isDone
                            ? "bg-[#10B981] border-[#10B981] text-white"
                            : "border-[#CBD5E1] hover:border-[#008080]",
                        )}
                        aria-label={isDone ? "Mark incomplete" : "Mark complete"}
                      >
                        {isDone && <Check className="size-3.5 stroke-[3]" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className={cn("text-xs font-semibold text-[#171717] leading-snug", isDone && "line-through text-[#9CA3AF]")}>
                          {t.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] text-[#6B7280]">
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF6EE] border border-[#E9E4DC] px-2 py-0.2 text-[10px] font-medium">
                            {pr?.name ?? "General"}
                          </span>
                          <span>•</span>
                          <span>{format(parseISO(t.startDate), "MMM d")} → {format(parseISO(t.dueDate), "MMM d")}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-[#F0ECE1]/60 text-[11px]">
                      <div className="flex items-center gap-1.5">
                        {assignee ? (
                          <div className="flex items-center gap-1">
                            <MemberAvatar member={assignee} size="xs" />
                            <span className="text-[#525252] truncate max-w-[100px]">{assignee.name}</span>
                          </div>
                        ) : (
                          <span className="text-[#9CA3AF]">Unassigned</span>
                        )}
                      </div>
                      <PriorityPill priority={t.priority} />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop Table View (>= sm) */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="h-10 bg-[#FAF8F5] border-b border-[#E9E4DC] text-[#737373] font-semibold">
                <tr>
                  <th className="px-4 py-2 w-12 text-center">Status</th>
                  <th className="px-4 py-2">Task</th>
                  <th className="px-4 py-2">Project</th>
                  <th className="px-4 py-2">Assignee</th>
                  <th className="px-4 py-2">Schedule</th>
                  <th className="px-4 py-2">Priority</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0ECE1]">
                {filteredScheduleTasks.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-xs text-[#737373]">
                      No tasks found matching your filters.
                    </td>
                  </tr>
                ) : (
                  filteredScheduleTasks.map((t) => {
                    const isDone = t.status === "done";
                    const pr = projectById(state, t.projectId);
                    const assignee = memberById(state, t.assigneeId);

                    return (
                      <tr
                        key={t.id}
                        className="hover:bg-[#FAF8F5]/60 transition-colors cursor-pointer"
                        onClick={() => ui.setOpenTaskId(t.id)}
                      >
                        <td
                          className="px-4 py-2.5 text-center"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleTaskDone(t.id, t.status);
                          }}
                        >
                          <button
                            type="button"
                            className={cn(
                              "size-4 rounded-[4px] border flex items-center justify-center transition-colors cursor-pointer",
                              isDone
                                ? "bg-[#10B981] border-[#10B981] text-white"
                                : "border-[#CBD5E1] hover:border-[#008080]",
                            )}
                          >
                            {isDone && <Check className="size-3 stroke-[3]" />}
                          </button>
                        </td>

                        <td className="px-4 py-2.5 font-medium text-[#171717]">
                          <span className={cn(isDone && "line-through text-[#9CA3AF]")}>
                            {t.title}
                          </span>
                        </td>

                        <td className="px-4 py-2.5 text-[#525252]">
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF6EE] border border-[#E9E4DC] px-2.5 py-0.5 text-[11px]">
                            {pr?.name ?? "General"}
                          </span>
                        </td>

                        <td className="px-4 py-2.5 text-[#525252]">
                          {assignee ? (
                            <div className="flex items-center gap-1.5">
                              <MemberAvatar member={assignee} size="xs" />
                              <span className="truncate max-w-[120px]">{assignee.name}</span>
                            </div>
                          ) : (
                            <span className="text-[#9CA3AF] text-[11px]">Unassigned</span>
                          )}
                        </td>

                        <td className="px-4 py-2.5 text-[#525252] whitespace-nowrap">
                          {format(parseISO(t.startDate), "MMM d")} → {format(parseISO(t.dueDate), "MMM d")}
                        </td>

                        <td className="px-4 py-2.5">
                          <PriorityPill priority={t.priority} />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
