import { useState, useMemo } from "react";
import {
  addDays,
  differenceInCalendarDays,
  format,
  parseISO,
  startOfWeek,
} from "date-fns";
import { useStore, useActions } from "@/lib/store";
import type { Milestone, Task } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  Search,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Folder,
  FolderOpen,
  Check,
  Filter,
  Maximize2,
  ZoomIn,
  ZoomOut,
  ChevronsUpDown,
  X,
  Sparkles,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";

export interface TimelineProps {
  tasks: Task[];
  milestones?: Milestone[];
  deadline?: string | undefined;
  hideToolbar?: boolean;
}

type GroupByMode = "category" | "project" | "status" | "none";
type ViewMode = "timeline" | "compact" | "detailed";

function parseDateSafe(d: string | null | undefined, fallback: Date = new Date()): Date {
  if (!d) return fallback;
  try {
    const parsed = parseISO(d);
    if (isNaN(parsed.getTime())) return fallback;
    return parsed;
  } catch {
    return fallback;
  }
}

function getTaskCategory(task: Task): string {
  if (task.labels && task.labels.length > 0) {
    const l = task.labels[0].trim();
    const lower = l.toLowerCase();
    if (lower === "design" || lower === "ux" || lower === "frontend") return "Product & Platform";
    if (lower === "bug" || lower === "backend" || lower === "devops") return "Operations";
    if (lower === "marketing" || lower === "social" || lower === "content") return "Content & Marketing";
    if (lower === "partner" || lower === "outreach") return "Partnerships";
    if (lower === "launch" || lower === "release") return "Launch & Follow-up";
    return l.charAt(0).toUpperCase() + l.slice(1);
  }

  const lower = task.title.toLowerCase();
  if (
    lower.includes("content") ||
    lower.includes("social") ||
    lower.includes("marketing") ||
    lower.includes("story") ||
    lower.includes("stories") ||
    lower.includes("reel") ||
    lower.includes("reels") ||
    lower.includes("post") ||
    lower.includes("tiktok") ||
    lower.includes("instagram") ||
    lower.includes("copy") ||
    lower.includes("ad")
  ) {
    return "Content & Marketing";
  }
  if (
    lower.includes("platform") ||
    lower.includes("app") ||
    lower.includes("prototype") ||
    lower.includes("design") ||
    lower.includes("ui") ||
    lower.includes("flow") ||
    lower.includes("web") ||
    lower.includes("page") ||
    lower.includes("carousel") ||
    lower.includes("shorts")
  ) {
    return "Product & Platform";
  }
  if (
    lower.includes("partner") ||
    lower.includes("creator") ||
    lower.includes("influencer") ||
    lower.includes("outreach") ||
    lower.includes("sponsor") ||
    lower.includes("client")
  ) {
    return "Partnerships";
  }
  if (
    lower.includes("launch") ||
    lower.includes("checklist") ||
    lower.includes("retrospective") ||
    lower.includes("review week") ||
    lower.includes("follow-up") ||
    lower.includes("prepare")
  ) {
    return "Launch & Follow-up";
  }
  if (
    lower.includes("operation") ||
    lower.includes("founder") ||
    lower.includes("article") ||
    lower.includes("service") ||
    lower.includes("api") ||
    lower.includes("sync") ||
    lower.includes("metric") ||
    lower.includes("analytics") ||
    lower.includes("auth") ||
    lower.includes("gpu")
  ) {
    return "Operations";
  }
  return "General";
}

function getStatusBadge(task: Task) {
  const isOverdue =
    task.status !== "done" &&
    task.dueDate < format(new Date(), "yyyy-MM-dd");

  if (task.status === "done") {
    return {
      label: "Completed",
      className: "bg-[#EAF5EE] text-[#1E7E4E] border border-[#C2E7D1]/70",
      showCheck: true,
    };
  }
  if (isOverdue) {
    return {
      label: "At Risk",
      className: "bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA]/70",
      showCheck: false,
    };
  }
  if (task.status === "in_progress") {
    return {
      label: "In Progress",
      className: "bg-[#E6F4F4] text-[#008080] border border-[#B2DFDB]/70",
      showCheck: false,
    };
  }
  if (task.status === "in_review") {
    return {
      label: "On Hold",
      className: "bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A]/70",
      showCheck: false,
    };
  }
  return {
    label: "Not Started",
    className: "bg-[#F3EFEA] text-[#78716C] border border-[#E7E2D9]/70",
    showCheck: false,
  };
}

export function Timeline({
  tasks,
  milestones = [],
  deadline,
  hideToolbar = false,
}: TimelineProps) {
  const { state, ui } = useStore();
  const actions = useActions();

  // Toolbar state
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [groupBy, setGroupBy] = useState<GroupByMode>("project");
  const [viewMode, setViewMode] = useState<ViewMode>("timeline");
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [timeMode, setTimeMode] = useState<"week" | "month">("week");
  const [weekOffset, setWeekOffset] = useState<number>(0);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());

  // Date scale calculations (42 days in week mode = 6 weeks so current and upcoming tasks are in-view)
  const totalDays = timeMode === "week" ? 42 : 98;
  const baseDayW = timeMode === "week" ? 34 : 14;
  const dayW = Math.round(baseDayW * zoomLevel);
  const intervalDays = timeMode === "week" ? 7 : 14;

  const start = startOfWeek(
    addDays(new Date(), weekOffset * 7 + (timeMode === "week" ? -14 : -28)),
    { weekStartsOn: 1 },
  );
  const endDate = addDays(start, totalDays - 1);
  const dateRangeLabel = `${format(start, "MMM d")} – ${format(endDate, "MMM d, yyyy")}`;

  const x = (iso: string | null | undefined) => {
    const d = parseDateSafe(iso, start);
    return differenceInCalendarDays(d, start) * dayW;
  };
  const todayX = differenceInCalendarDays(new Date(), start) * dayW;

  const toggleGroup = (groupKey: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  };

  // Filter tasks in real time
  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = t.title.toLowerCase().includes(q);
        const matchLabel = t.labels?.some((l) => l.toLowerCase().includes(q));
        if (!matchTitle && !matchLabel) return false;
      }
      if (statusFilter !== "all") {
        if (statusFilter === "done" && t.status !== "done") return false;
        if (statusFilter === "in_progress" && t.status !== "in_progress") return false;
        if (statusFilter === "in_review" && t.status !== "in_review") return false;
        if (statusFilter === "todo" && t.status !== "todo" && t.status !== "backlog") return false;
        if (statusFilter === "at_risk") {
          const isOverdue = t.status !== "done" && t.dueDate < format(new Date(), "yyyy-MM-dd");
          if (!isOverdue) return false;
        }
      }
      return true;
    });
  }, [tasks, searchQuery, statusFilter]);

  // Group tasks
  const groupedTasks = useMemo(() => {
    if (groupBy === "none") {
      return [{ key: "all", title: "All Tasks", tasks: filteredTasks }];
    }

    const map = new Map<string, Task[]>();

    filteredTasks.forEach((t) => {
      let key = "General";
      if (groupBy === "category") {
        key = getTaskCategory(t);
      } else if (groupBy === "project") {
        const proj = state.projects.find((p) => p.id === t.projectId);
        key = proj?.name ?? "General";
      } else if (groupBy === "status") {
        if (t.status === "done") key = "Completed";
        else if (t.status === "in_progress") key = "In Progress";
        else if (t.status === "in_review") key = "On Hold";
        else key = "Not Started";
      }

      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(t);
    });

    const result = Array.from(map.entries()).map(([k, ts]) => {
      let minStart = ts[0]?.startDate || format(new Date(), "yyyy-MM-dd");
      let maxDue = ts[0]?.dueDate || format(new Date(), "yyyy-MM-dd");
      let doneCount = 0;

      ts.forEach((task) => {
        if (task.startDate && task.startDate < minStart) minStart = task.startDate;
        if (task.dueDate && task.dueDate > maxDue) maxDue = task.dueDate;
        if (task.status === "done") doneCount++;
      });

      return {
        key: k,
        title: k,
        tasks: ts.sort((a, b) => (a.startDate || "").localeCompare(b.startDate || "")),
        minStart,
        maxDue,
        doneCount,
        progressPct: ts.length > 0 ? Math.round((doneCount / ts.length) * 100) : 0,
      };
    });

    result.sort((a, b) => a.title.localeCompare(b.title));
    return result;
  }, [filteredTasks, groupBy, state.projects]);

  // Expand / collapse all groups
  const allGroupKeys = useMemo(() => groupedTasks.map((g) => g.key), [groupedTasks]);
  const isAllCollapsed = allGroupKeys.length > 0 && allGroupKeys.every((k) => collapsedGroups.has(k));

  const toggleAllGroups = () => {
    if (isAllCollapsed) {
      setCollapsedGroups(new Set());
    } else {
      setCollapsedGroups(new Set(allGroupKeys));
    }
  };

  // Flattened visible rows for vertical alignment
  const visibleRows = useMemo(() => {
    type RowItem =
      | {
          type: "group";
          groupKey: string;
          title: string;
          count: number;
          minStart: string;
          maxDue: string;
          doneCount: number;
          progressPct: number;
        }
      | { type: "task"; task: Task; groupKey: string };

    const rows: RowItem[] = [];

    groupedTasks.forEach((g) => {
      if (groupBy !== "none") {
        rows.push({
          type: "group",
          groupKey: g.key,
          title: g.title,
          count: g.tasks.length,
          minStart: g.minStart,
          maxDue: g.maxDue,
          doneCount: g.doneCount,
          progressPct: g.progressPct,
        });
      }
      if (!collapsedGroups.has(g.key)) {
        g.tasks.forEach((t) => {
          rows.push({ type: "task", task: t, groupKey: g.key });
        });
      }
    });

    return rows;
  }, [groupedTasks, groupBy, collapsedGroups]);

  const canvasWidth = Math.max(totalDays * dayW, 850);
  const ROW_HEIGHT = viewMode === "compact" ? 34 : viewMode === "detailed" ? 48 : 40;

  // Task map for dependency curve coordinates
  const rowIndexOfTaskId = useMemo(() => {
    const map = new Map<string, number>();
    visibleRows.forEach((r, idx) => {
      if (r.type === "task") {
        map.set(r.task.id, idx);
      }
    });
    return map;
  }, [visibleRows]);

  const toggleTaskCompletion = (task: Task) => {
    const nextStatus = task.status === "done" ? "todo" : "done";
    actions.updateTask(task.id, { status: nextStatus });
  };

  return (
    <div className="flex flex-col rounded-[22px] border border-[#E9E4DC] bg-white shadow-[0_4px_20px_rgba(0,0,0,0.03)] overflow-hidden">
      {/* 1. Toolbar */}
      {!hideToolbar && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 p-3 sm:p-4 bg-white border-b border-[#E9E4DC]">
          {/* Left Controls: Search, Filters, Group By, View Mode */}
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {/* Search tasks */}
            <div className="relative flex-1 sm:flex-initial">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-[#9CA3AF]" />
              <input
                type="text"
                placeholder="Search tasks..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-8.5 w-full sm:w-44 rounded-full border border-[#E9E4DC] bg-white pl-8 pr-7 text-xs text-[#171717] placeholder:text-[#9CA3AF] focus:border-[#008080] focus:outline-none focus:ring-1 focus:ring-[#008080] transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#171717]"
                >
                  <X className="size-3" />
                </button>
              )}
            </div>

            {/* Filters */}
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className={cn(
                    "flex h-8.5 items-center gap-1.5 rounded-full border border-[#E9E4DC] px-3 text-xs font-medium text-[#404040] transition-colors hover:bg-[#FAF6EE] shrink-0",
                    statusFilter !== "all" && "border-[#008080] bg-[#E6F4F4] text-[#008080]",
                  )}
                >
                  <Filter className="size-3.5" />
                  <span>Filters</span>
                  {statusFilter !== "all" && (
                    <span className="ml-0.5 size-1.5 rounded-full bg-[#008080]" />
                  )}
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-48 p-2 rounded-2xl border-[#E9E4DC] shadow-lg" align="start">
                <div className="text-[11px] font-semibold text-[#737373] uppercase tracking-wider px-2 py-1">
                  Filter by status
                </div>
                <div className="space-y-1 mt-1">
                  {[
                    { id: "all", label: "All Statuses" },
                    { id: "in_progress", label: "In Progress" },
                    { id: "done", label: "Completed" },
                    { id: "in_review", label: "On Hold" },
                    { id: "todo", label: "Not Started" },
                    { id: "at_risk", label: "At Risk" },
                  ].map((item) => (
                    <button
                      key={item.id}
                      onClick={() => setStatusFilter(item.id)}
                      className={cn(
                        "w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition-colors flex items-center justify-between",
                        statusFilter === item.id
                          ? "bg-[#E6F4F4] font-medium text-[#008080]"
                          : "text-[#404040] hover:bg-[#FAF8F5]",
                      )}
                    >
                      <span>{item.label}</span>
                      {statusFilter === item.id && <Check className="size-3 text-[#008080]" />}
                    </button>
                  ))}
                </div>
              </PopoverContent>
            </Popover>

            {/* Group by */}
            <Select value={groupBy} onValueChange={(val: GroupByMode) => setGroupBy(val)}>
              <SelectTrigger className="h-8.5 flex-1 sm:flex-initial sm:w-36 rounded-full border-[#E9E4DC] bg-white text-xs font-medium text-[#404040] hover:bg-[#FAF6EE] focus:ring-1 focus:ring-[#008080]">
                <span className="truncate">
                  Group by: <span className="text-[#171717] capitalize">{groupBy}</span>
                </span>
              </SelectTrigger>
              <SelectContent className="rounded-xl border-[#E9E4DC]">
                <SelectItem value="project">Project</SelectItem>
                <SelectItem value="category">Category</SelectItem>
                <SelectItem value="status">Status</SelectItem>
                <SelectItem value="none">None</SelectItem>
              </SelectContent>
            </Select>

            {/* View mode */}
            <Select value={viewMode} onValueChange={(val: ViewMode) => setViewMode(val)}>
              <SelectTrigger className="h-8.5 flex-1 sm:flex-initial sm:w-36 rounded-full border-[#E9E4DC] bg-white text-xs font-medium text-[#404040] hover:bg-[#FAF6EE] focus:ring-1 focus:ring-[#008080]">
                <span className="truncate">
                  View:{" "}
                  <span className="text-[#171717]">
                    {viewMode === "timeline" ? "Gantt" : viewMode === "compact" ? "Compact" : "Detailed"}
                  </span>
                </span>
              </SelectTrigger>
              <SelectContent className="rounded-xl border-[#E9E4DC]">
                <SelectItem value="timeline">Gantt</SelectItem>
                <SelectItem value="compact">Compact</SelectItem>
                <SelectItem value="detailed">Detailed</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Right Controls: Date Navigator, Zoom, Reset & Timescale */}
          <div className="flex items-center justify-between sm:justify-end gap-1.5 sm:gap-2 w-full sm:w-auto overflow-x-auto no-scrollbar pt-1 sm:pt-0 shrink-0">
            {/* Date Navigator */}
            <div className="flex items-center gap-1 rounded-full border border-[#E9E4DC] bg-[#FAF8F5] px-2 py-0.5 shadow-2xs shrink-0">
              <button
                type="button"
                onClick={() => setWeekOffset((w) => w - 1)}
                className="flex size-5.5 items-center justify-center rounded-full text-[#737373] hover:bg-white hover:text-[#171717] transition-colors"
                title="Previous period"
              >
                <ChevronLeft className="size-3.5" />
              </button>
              <span className="text-[11px] font-bold text-[#171717] px-1 whitespace-nowrap">
                {dateRangeLabel}
              </span>
              <button
                type="button"
                onClick={() => setWeekOffset((w) => w + 1)}
                className="flex size-5.5 items-center justify-center rounded-full text-[#737373] hover:bg-white hover:text-[#171717] transition-colors"
                title="Next period"
              >
                <ChevronRight className="size-3.5" />
              </button>
              {weekOffset !== 0 && (
                <button
                  type="button"
                  onClick={() => setWeekOffset(0)}
                  className="rounded-full bg-[#008080] px-2 py-0.5 text-[10px] font-bold text-white hover:bg-[#007070] transition-colors ml-0.5"
                  title="Jump to Today"
                >
                  Today
                </button>
              )}
            </div>

            {/* Zoom Controls */}
            <div className="flex items-center rounded-full border border-[#E9E4DC] bg-white px-1 py-0.5 text-xs shadow-2xs shrink-0">
              <button
                type="button"
                onClick={() => setZoomLevel((z) => Math.max(0.75, +(z - 0.25).toFixed(2)))}
                className="flex size-6 items-center justify-center rounded-full text-[#737373] hover:bg-[#FAF6EE] hover:text-[#171717] transition-colors"
                title="Zoom out"
                aria-label="Zoom out"
              >
                <ZoomOut className="size-3" />
              </button>
              <span className="w-8 sm:w-9 text-center text-xs font-semibold text-[#404040] select-none">
                {Math.round(zoomLevel * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoomLevel((z) => Math.min(1.75, +(z + 0.25).toFixed(2)))}
                className="flex size-6 items-center justify-center rounded-full text-[#737373] hover:bg-[#FAF6EE] hover:text-[#171717] transition-colors"
                title="Zoom in"
                aria-label="Zoom in"
              >
                <ZoomIn className="size-3" />
              </button>
            </div>

            {/* Reset Zoom */}
            <button
              type="button"
              onClick={() => {
                setZoomLevel(1);
                setWeekOffset(0);
              }}
              className="flex size-8 items-center justify-center rounded-full border border-[#E9E4DC] bg-white text-[#737373] hover:bg-[#FAF6EE] hover:text-[#171717] transition-colors shadow-2xs shrink-0"
              title="Reset view"
              aria-label="Reset view"
            >
              <Maximize2 className="size-3" />
            </button>

            {/* Time scale toggle */}
            <div className="flex items-center rounded-full border border-[#E9E4DC] bg-[#F5F2EB] p-0.5 shadow-2xs shrink-0">
              {(["week", "month"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTimeMode(m)}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-xs font-medium capitalize transition-all",
                    timeMode === m
                      ? "bg-[#008080] text-white shadow-xs"
                      : "text-[#6B7280] hover:text-[#171717]",
                  )}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. Split Gantt View */}
      <div className="flex border-t border-[#E9E4DC] bg-white">
        {/* Left Column: Task List Table */}
        <div className="w-[190px] xs:w-[220px] sm:w-[360px] lg:w-[420px] shrink-0 border-r border-[#E9E4DC] bg-white flex flex-col select-none touch-pan-y">
          {/* Table Header */}
          <div className="h-10 border-b border-[#E9E4DC] bg-[#FAF8F5] px-2.5 sm:px-4 flex items-center justify-between text-xs font-semibold text-[#525252]">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <Checkbox
                checked={
                  filteredTasks.length > 0 &&
                  filteredTasks.every((t) => t.status === "done")
                }
                onCheckedChange={(checked) => {
                  const nextStatus = checked ? "done" : "todo";
                  filteredTasks.forEach((t) => actions.updateTask(t.id, { status: nextStatus }));
                }}
                className="size-4 rounded-[4px] border-[#CBD5E1] data-[state=checked]:bg-[#008080] data-[state=checked]:border-[#008080] shrink-0"
              />
              <span className="truncate">Tasks ({filteredTasks.length})</span>

              {/* Quick Expand All / Collapse All Button */}
              {groupBy !== "none" && allGroupKeys.length > 0 && (
                <button
                  type="button"
                  onClick={toggleAllGroups}
                  className="hidden xs:flex text-[11px] text-[#008080] hover:underline font-medium ml-1 items-center gap-0.5 cursor-pointer shrink-0"
                >
                  <ChevronsUpDown className="size-3" />
                  <span>{isAllCollapsed ? "Expand" : "Collapse"}</span>
                </button>
              )}
            </div>
            <span className="text-[#737373] text-[11px] sm:text-xs pr-1 sm:pr-2 shrink-0">Status</span>
          </div>

          {/* Table Rows */}
          <div className="flex-1 divide-y divide-[#F0ECE1]">
            {visibleRows.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#737373]">
                No tasks match your filters.
              </div>
            ) : (
              visibleRows.map((row) => {
                if (row.type === "group") {
                  const isCollapsed = collapsedGroups.has(row.groupKey);
                  return (
                    <div
                      key={`grp-${row.groupKey}`}
                      onClick={() => toggleGroup(row.groupKey)}
                      className="border-b border-[#E9E4DC] bg-[#FAF8F5]/90 px-2.5 sm:px-4 flex items-center justify-between cursor-pointer hover:bg-[#FAF8F5] transition-colors select-none"
                      style={{ height: ROW_HEIGHT }}
                    >
                      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                        {isCollapsed ? (
                          <ChevronRight className="size-3.5 sm:size-4 text-[#737373] shrink-0" />
                        ) : (
                          <ChevronDown className="size-3.5 sm:size-4 text-[#737373] shrink-0" />
                        )}
                        {isCollapsed ? (
                          <Folder className="size-3.5 sm:size-4 text-[#737373] shrink-0" />
                        ) : (
                          <FolderOpen className="size-3.5 sm:size-4 text-[#737373] shrink-0" />
                        )}
                        <span className="text-xs font-semibold text-[#171717] truncate">{row.title}</span>
                        <span className="inline-flex items-center justify-center min-w-[18px] px-1 py-0.2 rounded-full bg-[#EAE5DC] text-[9.5px] sm:text-[10px] font-semibold text-[#525252]">
                          {row.count}
                        </span>
                      </div>
                      <div className="text-[10px] sm:text-[11px] text-[#737373] font-medium pr-1 sm:pr-2 shrink-0">
                        {row.doneCount}/{row.count}
                        <span className="hidden sm:inline"> ({row.progressPct}%)</span>
                      </div>
                    </div>
                  );
                }

                const t = row.task;
                const badge = getStatusBadge(t);
                const isCompleted = t.status === "done";

                return (
                  <div
                    key={`task-${t.id}`}
                    className="border-b border-[#F0ECE1] px-2.5 sm:px-4 flex items-center justify-between hover:bg-[#FAF8F5]/70 transition-colors"
                    style={{ height: ROW_HEIGHT }}
                  >
                    <div className="flex items-center gap-2 sm:gap-3 min-w-0 pr-1.5 sm:pr-2">
                      <Checkbox
                        checked={isCompleted}
                        onCheckedChange={() => toggleTaskCompletion(t)}
                        className="size-3.5 sm:size-4 rounded-[4px] border-[#CBD5E1] data-[state=checked]:bg-[#10B981] data-[state=checked]:border-[#10B981] shrink-0"
                      />
                      <button
                        type="button"
                        onClick={() => ui.setOpenTaskId(t.id)}
                        className={cn(
                          "truncate text-left text-xs font-medium text-[#262626] hover:text-[#008080] hover:underline transition-colors max-w-[95px] xs:max-w-[125px] sm:max-w-[240px]",
                          isCompleted && "text-[#9CA3AF] line-through decoration-[#CBD5E1]",
                        )}
                        title={t.title}
                      >
                        {t.title}
                      </button>
                    </div>

                    <span
                      className={cn(
                        "shrink-0 rounded-full px-1.5 sm:px-2.5 py-0.5 text-[10px] sm:text-[11px] font-medium leading-tight flex items-center gap-1",
                        badge.className,
                      )}
                    >
                      {badge.showCheck && <Check className="size-2.5 sm:size-3" />}
                      <span className="hidden xs:inline">{badge.label}</span>
                      <span className="xs:hidden">{badge.label.slice(0, 3)}</span>
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Gantt Canvas (NO overscroll-contain, enables free vertical page scroll on touch & wheel) */}
        <div
          className="flex-1 overflow-x-auto relative bg-white touch-pan-y"
          style={{
            touchAction: "pan-y pan-x",
          }}
        >
          <div
            className="relative touch-pan-y"
            style={{
              width: canvasWidth,
              minWidth: "100%",
              minHeight: ROW_HEIGHT + visibleRows.length * ROW_HEIGHT,
              touchAction: "pan-y pan-x",
            }}
          >
            {/* 1. Header with clean date columns & Today indicator */}
            <div className="h-10 border-b border-[#E9E4DC] bg-[#FAF8F5] sticky top-0 z-20 flex items-center relative select-none">
              {/* Date interval columns */}
              {Array.from({ length: totalDays / intervalDays }).map((_, i) => {
                const colDate = addDays(start, i * intervalDays);
                const colX = i * intervalDays * dayW;
                return (
                  <div
                    key={i}
                    className="absolute text-xs font-semibold text-[#737373] pl-2 select-none"
                    style={{ left: colX, top: "50%", transform: "translateY(-50%)" }}
                  >
                    {format(colDate, "MMM d")}
                  </div>
                );
              })}

              {/* Today Badge on Header */}
              {todayX >= 0 && todayX <= canvasWidth && (
                <div
                  className="absolute z-30 -translate-x-1/2 flex flex-col items-center pointer-events-none"
                  style={{ left: todayX, top: "50%", transform: "translate(-50%, -50%)" }}
                >
                  <span className="rounded-full bg-[#008080] px-2.5 py-0.5 text-[10px] font-bold text-white shadow-xs whitespace-nowrap">
                    Today
                  </span>
                </div>
              )}
            </div>

            {/* 2. Vertical Grid Lines */}
            {Array.from({ length: totalDays / intervalDays }).map((_, i) => (
              <div
                key={i}
                className="pointer-events-none absolute bottom-0 top-10 border-r border-[#F0ECE1]"
                style={{ left: i * intervalDays * dayW }}
              />
            ))}

            {/* 3. Vertical Today Guideline */}
            {todayX >= 0 && todayX <= canvasWidth && (
              <div
                className="pointer-events-none absolute bottom-0 top-10 z-10 w-px bg-[#008080]"
                style={{ left: todayX }}
              />
            )}

            {/* 4. Optional Project Deadline Line */}
            {deadline && (
              <div
                className="pointer-events-none absolute bottom-0 top-10 z-10 w-px bg-red-400 border-r border-dashed border-red-500"
                style={{ left: x(deadline) }}
                title={`Deadline: ${deadline}`}
              />
            )}

            {/* 5. SVG Dependency Curves */}
            <svg
              className="pointer-events-none absolute left-0 top-10 z-10"
              width={canvasWidth}
              height={visibleRows.length * ROW_HEIGHT}
            >
              {visibleRows.flatMap((row) => {
                if (row.type !== "task") return [];
                const t = row.task;
                const currentRowIdx = rowIndexOfTaskId.get(t.id);
                if (currentRowIdx === undefined) return [];

                return t.dependsOn
                  .filter((depId) => rowIndexOfTaskId.has(depId))
                  .map((depId) => {
                    const depRowIdx = rowIndexOfTaskId.get(depId)!;
                    const depTask = tasks.find((z) => z.id === depId);
                    if (!depTask) return null;

                    const depEnd = parseDateSafe(depTask.dueDate || depTask.startDate, start);
                    const x1 = differenceInCalendarDays(depEnd, start) * dayW + dayW;
                    const y1 = depRowIdx * ROW_HEIGHT + ROW_HEIGHT / 2;
                    const thisStart = parseDateSafe(t.startDate || t.dueDate, start);
                    const x2 = differenceInCalendarDays(thisStart, start) * dayW;
                    const y2 = currentRowIdx * ROW_HEIGHT + ROW_HEIGHT / 2;

                    return (
                      <path
                        key={`${t.id}-${depId}`}
                        d={`M${x1},${y1} C${x1 + 24},${y1} ${x2 - 24},${y2} ${x2},${y2}`}
                        fill="none"
                        stroke="#94A3B8"
                        strokeWidth="1.5"
                        strokeDasharray="4 3"
                        strokeOpacity="0.8"
                      />
                    );
                  });
              })}
            </svg>

            {/* 6. Rows: Group Summary Bars & Task Gantt Bars */}
            <div className="relative top-0 left-0">
              {visibleRows.map((row, idx) => {
                if (row.type === "group") {
                  // Group Summary Bar on Canvas
                  const groupStart = parseDateSafe(row.minStart, start);
                  const groupDue = parseDateSafe(row.maxDue, start);
                  const startDays = differenceInCalendarDays(groupStart, start);
                  const dueDays = differenceInCalendarDays(groupDue, start);
                  const summaryLeft = Math.max(0, startDays * dayW);
                  const summaryWidth = Math.max(32, (dueDays - startDays + 1) * dayW);

                  // Milestones belonging to this group / project
                  const groupMilestones = milestones.filter((m) => {
                    const mProj = (m as any).projectId || (m as any).projectName;
                    return !mProj || mProj === row.groupKey || mProj === row.title;
                  });

                  return (
                    <div
                      key={`canvas-grp-${row.groupKey}`}
                      className="border-b border-[#E9E4DC] bg-[#FAF8F5]/50 relative flex items-center"
                      style={{ height: ROW_HEIGHT }}
                    >
                      {/* Project/Group span bar */}
                      <div
                        className="absolute h-5 rounded-md border border-[#008080]/30 bg-[#008080]/10 flex items-center overflow-hidden px-2 shadow-2xs"
                        style={{
                          left: summaryLeft,
                          width: summaryWidth,
                          top: (ROW_HEIGHT - 20) / 2,
                        }}
                        title={`${row.title}: ${format(groupStart, "MMM d")} → ${format(groupDue, "MMM d")} (${row.progressPct}% complete)`}
                      >
                        {/* Progress fill */}
                        {row.progressPct > 0 && (
                          <div
                            className="absolute left-0 top-0 bottom-0 bg-[#008080]/25 rounded-l-md"
                            style={{ width: `${row.progressPct}%` }}
                          />
                        )}
                        <span className="relative z-10 text-[10px] font-semibold text-[#008080] whitespace-nowrap">
                          {row.progressPct}% complete
                        </span>
                      </div>

                      {/* Milestone diamond markers on group row */}
                      {groupMilestones.map((m) => {
                        const mDate = parseDateSafe(m.date, start);
                        const mX = differenceInCalendarDays(mDate, start) * dayW;
                        if (mX < 0 || mX > canvasWidth) return null;
                        return (
                          <div
                            key={m.id}
                            title={`Milestone: ${m.title} (${m.date})`}
                            className="absolute z-20 -translate-x-1/2 flex items-center justify-center cursor-pointer group"
                            style={{
                              left: mX,
                              top: (ROW_HEIGHT - 14) / 2,
                            }}
                          >
                            <div className="size-3.5 rotate-45 bg-[#F59E0B] border-2 border-white shadow-xs group-hover:scale-125 transition-transform" />
                          </div>
                        );
                      })}
                    </div>
                  );
                }

                const t = row.task;
                const taskStart = parseDateSafe(t.startDate || t.dueDate || t.createdAt, start);
                const taskDue = parseDateSafe(t.dueDate || t.startDate || t.createdAt, start);
                const effectiveDue = taskDue >= taskStart ? taskDue : taskStart;

                const startDays = differenceInCalendarDays(taskStart, start);
                const dueDays = differenceInCalendarDays(effectiveDue, start);

                const barLeft = startDays * dayW;
                const barWidth = Math.max(dayW, (dueDays - startDays + 1) * dayW);

                const isCompleted = t.status === "done";
                const isOverdue =
                  t.status !== "done" &&
                  format(effectiveDue, "yyyy-MM-dd") < format(new Date(), "yyyy-MM-dd");

                return (
                  <div
                    key={`canvas-task-${t.id}`}
                    className="border-b border-[#F0ECE1] relative flex items-center hover:bg-[#FAF8F5]/30 transition-colors"
                    style={{ height: ROW_HEIGHT }}
                  >
                    {/* The Gantt Pill Bar */}
                    <button
                      type="button"
                      onClick={() => ui.setOpenTaskId(t.id)}
                      title={`${t.title} (${format(taskStart, "MMM d")} → ${format(effectiveDue, "MMM d")})`}
                      className={cn(
                        "absolute h-5 rounded-full shadow-xs flex items-center transition-all hover:brightness-105 active:scale-[0.99] cursor-pointer",
                        isCompleted
                          ? "bg-[#10B981] justify-end pr-2 text-white"
                          : isOverdue
                            ? "bg-[#E11D48] text-white"
                            : t.status === "in_progress"
                              ? "bg-[#008080] text-white"
                              : t.status === "in_review"
                                ? "bg-[#F59E0B] text-white"
                                : "bg-[#E5E7EB] text-stone-600",
                      )}
                      style={{
                        left: Math.max(0, barLeft),
                        width: Math.max(26, barWidth),
                        top: (ROW_HEIGHT - 20) / 2,
                      }}
                    >
                      {/* Checkmark inside completed bars */}
                      {isCompleted && <Check className="size-3 text-white stroke-[2.5]" />}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
