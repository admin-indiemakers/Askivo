import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  Clock,
  Folder,
  Kanban as KanbanIcon,
  LayoutGrid,
  List,
  Plus,
  Search,
  Sparkles,
  X,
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
import { useActions, useStore } from "@/lib/store";
import { projectStats } from "@/lib/selectors";
import { pageHead } from "@/lib/head";
import { PROJECT_STATUSES, type ProjectStatus } from "@/lib/types";
import { Empty } from "@/components/nexus/bits";
import { ProjectCard, ProjectRow } from "@/components/nexus/project-card";
import { cn } from "@/lib/utils";
import { resolveProjectPermissions } from "@/lib/workspace-settings";
import { useWorkspaceSettings } from "@/lib/workspace-settings-hook";

export const Route = createFileRoute("/_authenticated/projects/")({
  head: pageHead("Projects", "All workspace projects in grid, list or board view."),
  component: ProjectsPage,
});

function ProjectsPage() {
  const { state, ui } = useStore();
  const { updateProject } = useActions();
  const { settings } = useWorkspaceSettings();
  const projPerms = resolveProjectPermissions(settings, state.myRole, state.meId);
  const bannerBg = settings.branding.bannerBackgroundColor || "";
  const [view, setView] = useState<"grid" | "list" | "board">("grid");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [healthFilter, setHealthFilter] = useState("all");
  const [scope, setScope] = useState<"all" | "my">("all");
  const [sort, setSort] = useState("deadline");

  const myProjectsCount = useMemo(() => {
    return state.projects.filter(
      (p) => p.ownerId === state.meId || p.memberIds.includes(state.meId),
    ).length;
  }, [state.projects, state.meId]);

  const list = useMemo(() => {
    return state.projects
      .filter((p) => {
        if (scope === "my" && !(p.ownerId === state.meId || p.memberIds.includes(state.meId))) {
          return false;
        }
        if (status !== "all" && p.status !== status) {
          return false;
        }
        if (healthFilter !== "all") {
          const h = projectStats(p, state.tasks).health;
          if (h !== healthFilter) return false;
        }
        return (
          p.name.toLowerCase().includes(q.toLowerCase()) ||
          p.description.toLowerCase().includes(q.toLowerCase())
        );
      })
      .sort((a, b) =>
        sort === "name"
          ? a.name.localeCompare(b.name)
          : sort === "progress"
            ? projectStats(b, state.tasks).progress - projectStats(a, state.tasks).progress
            : a.deadline.localeCompare(b.deadline),
      );
  }, [state.projects, state.tasks, status, healthFilter, scope, state.meId, q, sort]);

  const kpis = useMemo(() => {
    const total = state.projects.length;
    const inProgress = state.projects.filter((p) => p.status === "in_progress").length;
    const planning = state.projects.filter((p) => p.status === "planning").length;
    const atRisk = state.projects.filter((p) => p.status === "at_risk").length;
    const completed = state.projects.filter((p) => p.status === "completed").length;
    return { total, inProgress, planning, atRisk, completed };
  }, [state.projects]);

  return (
    <div className="projects-root space-y-4 pb-20 sm:pb-8 w-full max-w-full min-w-0">
      {/* 1. Top Header */}
      <div className="flex items-start justify-between gap-3 pb-1">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 sm:gap-2 rounded-full border border-[#E9E4DC] bg-[#FFFFFF] px-2.5 sm:px-3 py-0.5 sm:py-1 text-[11px] sm:text-xs font-medium text-[#6B7280] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
            <span className="size-2 rounded-full bg-[#008080]" />
            Projects Workspace
          </div>
          <h1 className="mt-1.5 sm:mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171717]">
            Projects
          </h1>
          <p className="mt-0.5 sm:mt-1 text-xs sm:text-sm text-[#6B7280]">
            {state.projects.length} projects across your workspace.
          </p>
        </div>

        {/* Create Project Button (hidden from members unless permitted by admin) */}
        {projPerms.create && (
          <Button
            size="sm"
            className="h-8.5 sm:h-9 rounded-full bg-[#008080] hover:bg-[#007070] text-white shadow-xs text-xs font-semibold gap-1.5 px-3.5 sm:px-4 cursor-pointer shrink-0 mt-0.5 sm:mt-0"
            onClick={() => ui.setCreateProjectOpen(true)}
          >
            <Plus className="size-3.5 stroke-[2.5]" />
            Create project
          </Button>
        )}
      </div>

      {/* 2. Projects Overview Card */}
      <div
        className={cn(
          "projects-overview-card relative overflow-hidden rounded-[20px] border border-[#E9E4DC] p-3.5 sm:p-5 shadow-[0_3px_12px_rgba(0,0,0,0.04)] min-h-[120px] justify-between gap-4",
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
            fill="url(#proj-wave-1)"
          />
          <path
            d="M0,130 C140,75 280,140 420,95 C500,65 560,105 600,115 L600,130 Z"
            fill="url(#proj-wave-2)"
          />
          <defs>
            <linearGradient id="proj-wave-1" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#EADECB" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#DFD2BC" stopOpacity="0.7" />
            </linearGradient>
            <linearGradient id="proj-wave-2" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F5ECE0" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#EADECB" stopOpacity="0.5" />
            </linearGradient>
          </defs>
        </svg>

        {/* Left: Heading, Icon, Description */}
        <div className="relative z-10 flex items-center gap-3 sm:gap-3.5 shrink-0">
          <div className="flex size-10 sm:size-11 shrink-0 items-center justify-center rounded-xl sm:rounded-2xl bg-[#F7EFE2] text-[#8C6D3F] shadow-2xs">
            <Folder className="size-4.5 sm:size-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#171717] tracking-tight">
              Projects Overview
            </h2>
            <p className="text-[11px] sm:text-xs text-[#6B7280]">
              Track project health, stages, and delivery timelines.
            </p>
          </div>
        </div>

        {/* Right: Four metrics distributed */}
        <div
          className={cn(
            "projects-metrics-grid relative z-10 items-center flex-1",
            ui.aiOpen
              ? "grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-4 md:gap-5 w-full xl:max-w-2xl"
              : "grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-4 md:gap-6 max-w-2xl",
          )}
        >
          {/* 1. Total Projects */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 bg-white/70 sm:bg-transparent rounded-xl sm:rounded-none p-2 sm:p-0 border border-[#E9E4DC]/60 sm:border-0 sm:border-l sm:border-[#E9E4DC]/80 sm:pl-4 shadow-2xs sm:shadow-none">
            <div className="flex size-7.5 sm:size-8 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-[#F3EFEA] text-[#57534E]">
              <Folder className="size-3.5 sm:size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-lg sm:text-2xl font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                {kpis.total}
              </p>
              <p className="text-[11px] sm:text-xs text-[#6B7280] font-medium mt-1 truncate">
                Total Projects
              </p>
            </div>
          </div>

          {/* 2. In Progress */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 bg-white/70 sm:bg-transparent rounded-xl sm:rounded-none p-2 sm:p-0 border border-[#E9E4DC]/60 sm:border-0 sm:border-l sm:border-[#E9E4DC]/80 sm:pl-4 shadow-2xs sm:shadow-none">
            <div className="flex size-7.5 sm:size-8 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-[#EAF5EE] text-[#1E7E4E]">
              <Activity className="size-3.5 sm:size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-lg sm:text-2xl font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                {kpis.inProgress}
              </p>
              <p className="text-[11px] sm:text-xs text-[#6B7280] font-medium mt-1 truncate">
                In Progress
              </p>
            </div>
          </div>

          {/* 3. Planning */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 bg-white/70 sm:bg-transparent rounded-xl sm:rounded-none p-2 sm:p-0 border border-[#E9E4DC]/60 sm:border-0 sm:border-l sm:border-[#E9E4DC]/80 sm:pl-4 shadow-2xs sm:shadow-none">
            <div className="flex size-7.5 sm:size-8 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-[#FEF3C7] text-[#B45309]">
              <Clock className="size-3.5 sm:size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-lg sm:text-2xl font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                {kpis.planning}
              </p>
              <p className="text-[11px] sm:text-xs text-[#6B7280] font-medium mt-1 truncate">
                Planning
              </p>
            </div>
          </div>

          {/* 4. At Risk */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 bg-white/70 sm:bg-transparent rounded-xl sm:rounded-none p-2 sm:p-0 border border-[#E9E4DC]/60 sm:border-0 sm:border-l sm:border-[#E9E4DC]/80 sm:pl-4 shadow-2xs sm:shadow-none">
            <div className="flex size-7.5 sm:size-8 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-[#FDE8E8] text-[#C53030]">
              <AlertCircle className="size-3.5 sm:size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-lg sm:text-2xl font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                {kpis.atRisk}
              </p>
              <p className="text-[11px] sm:text-xs text-[#6B7280] font-medium mt-1 truncate">
                At Risk
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Controls Toolbar: Clean, Uncluttered Mobile & Desktop Layout */}
      <div className="space-y-2.5 sm:space-y-0 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
        {/* Mobile Row 1: Scope toggle & View switch side-by-side */}
        <div className="flex items-center justify-between gap-2 w-full sm:hidden">
          <div className="inline-flex items-center rounded-full bg-[#FAF6EE] p-0.5 border border-[#E9E4DC] shadow-2xs shrink-0">
            <button
              type="button"
              onClick={() => setScope("all")}
              className={cn(
                "rounded-full px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer",
                scope === "all"
                  ? "bg-white text-[#171717] shadow-2xs border border-[#E9E4DC]"
                  : "text-[#6B7280] hover:text-[#171717]",
              )}
            >
              All ({state.projects.length})
            </button>
            <button
              type="button"
              onClick={() => setScope("my")}
              className={cn(
                "rounded-full px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer",
                scope === "my"
                  ? "bg-white text-[#171717] shadow-2xs border border-[#E9E4DC]"
                  : "text-[#6B7280] hover:text-[#171717]",
              )}
            >
              My Projects ({myProjectsCount})
            </button>
          </div>

          <div className="flex items-center gap-0.5 rounded-full bg-[#FFFFFF] p-0.5 border border-[#E9E4DC] shadow-2xs shrink-0">
            <button
              aria-label="Grid view"
              onClick={() => setView("grid")}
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
              onClick={() => setView("list")}
              className={cn(
                "rounded-full p-1.5 transition-all cursor-pointer",
                view === "list"
                  ? "bg-[#FAF6EE] text-[#171717] shadow-2xs border border-[#E9E4DC]/60"
                  : "text-[#6B7280] hover:text-[#171717]",
              )}
            >
              <List className="size-3.5" />
            </button>
            <button
              aria-label="Board view"
              onClick={() => setView("board")}
              className={cn(
                "rounded-full p-1.5 transition-all cursor-pointer",
                view === "board"
                  ? "bg-[#FAF6EE] text-[#171717] shadow-2xs border border-[#E9E4DC]/60"
                  : "text-[#6B7280] hover:text-[#171717]",
              )}
            >
              <KanbanIcon className="size-3.5" />
            </button>
          </div>
        </div>

        {/* Desktop Scope Toggle + Filters / Mobile Rows 2 & 3 */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 flex-1 min-w-0">
          {/* Desktop Scope Toggle */}
          <div className="hidden sm:inline-flex items-center rounded-full bg-[#FAF6EE] p-0.5 border border-[#E9E4DC] shadow-2xs shrink-0">
            <button
              type="button"
              onClick={() => setScope("all")}
              className={cn(
                "rounded-full px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer",
                scope === "all"
                  ? "bg-white text-[#171717] shadow-2xs border border-[#E9E4DC]"
                  : "text-[#6B7280] hover:text-[#171717]",
              )}
            >
              All ({state.projects.length})
            </button>
            <button
              type="button"
              onClick={() => setScope("my")}
              className={cn(
                "rounded-full px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer",
                scope === "my"
                  ? "bg-white text-[#171717] shadow-2xs border border-[#E9E4DC]"
                  : "text-[#6B7280] hover:text-[#171717]",
              )}
            >
              My Projects ({myProjectsCount})
            </button>
          </div>

          {/* Search Input: 100% on mobile, fixed width on desktop */}
          <div className="relative w-full sm:w-48 md:w-56">
            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#9CA3AF]" />
            <Input
              aria-label="Search projects"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search projects…"
              className="h-8.5 w-full rounded-full border-[#E9E4DC] bg-[#FFFFFF] pl-8 pr-7 text-xs placeholder:text-[#9CA3AF] text-[#171717] shadow-2xs focus-visible:ring-1 focus-visible:ring-[#008080]"
            />
            {q && (
              <button
                type="button"
                onClick={() => setQ("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#171717] cursor-pointer"
                aria-label="Clear search"
              >
                <X className="size-3" />
              </button>
            )}
          </div>

          {/* Filter Dropdowns: Equal-width grid on mobile, inline on desktop */}
          <div
            className={cn(
              "w-full sm:w-auto",
              view !== "board"
                ? "grid grid-cols-3 gap-2 sm:flex sm:items-center"
                : "grid grid-cols-2 gap-2 sm:flex sm:items-center",
            )}
          >
            {view !== "board" && (
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger
                  className="h-8.5 w-full sm:w-32 rounded-full border-[#E9E4DC] bg-[#FFFFFF] px-2.5 text-[11px] sm:text-xs font-medium text-[#171717] shadow-2xs hover:bg-[#F5F2ED] cursor-pointer"
                  aria-label="Status filter"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  {PROJECT_STATUSES.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <Select value={healthFilter} onValueChange={setHealthFilter}>
              <SelectTrigger
                className="h-8.5 w-full sm:w-30 rounded-full border-[#E9E4DC] bg-[#FFFFFF] px-2.5 text-[11px] sm:text-xs font-medium text-[#171717] shadow-2xs hover:bg-[#F5F2ED] cursor-pointer"
                aria-label="Health filter"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All health</SelectItem>
                <SelectItem value="on_track">On track</SelectItem>
                <SelectItem value="at_risk">At risk</SelectItem>
                <SelectItem value="off_track">Off track</SelectItem>
              </SelectContent>
            </Select>

            <Select value={sort} onValueChange={setSort}>
              <SelectTrigger
                className="h-8.5 w-full sm:w-30 rounded-full border-[#E9E4DC] bg-[#FFFFFF] px-2.5 text-[11px] sm:text-xs font-medium text-[#171717] shadow-2xs hover:bg-[#F5F2ED] cursor-pointer"
                aria-label="Sort"
              >
                <span className="truncate">
                  {sort === "deadline" ? "Deadline" : sort === "name" ? "Name" : "Progress"}
                </span>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="deadline">Deadline</SelectItem>
                <SelectItem value="name">Name (A-Z)</SelectItem>
                <SelectItem value="progress">Progress</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Desktop View Switcher */}
        <div className="hidden sm:flex items-center gap-0.5 rounded-full bg-[#FFFFFF] p-0.5 border border-[#E9E4DC] shadow-2xs shrink-0">
          <button
            aria-label="Grid view"
            onClick={() => setView("grid")}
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
            onClick={() => setView("list")}
            className={cn(
              "rounded-full p-1.5 transition-all cursor-pointer",
              view === "list"
                ? "bg-[#FAF6EE] text-[#171717] shadow-2xs border border-[#E9E4DC]/60"
                : "text-[#6B7280] hover:text-[#171717]",
            )}
          >
            <List className="size-3.5" />
          </button>
          <button
            aria-label="Board view"
            onClick={() => setView("board")}
            className={cn(
              "rounded-full p-1.5 transition-all cursor-pointer",
              view === "board"
                ? "bg-[#FAF6EE] text-[#171717] shadow-2xs border border-[#E9E4DC]/60"
                : "text-[#6B7280] hover:text-[#171717]",
            )}
          >
            <KanbanIcon className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Quick AI Prompts Bar: Smooth Horizontal Scroll on Mobile */}
      <div
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 w-full max-w-full min-w-0 touch-pan-y"
        style={{ touchAction: "pan-y pan-x" }}
      >
        <span className="text-[11px] font-semibold text-[#8C6D3F] flex items-center gap-1 shrink-0">
          <Sparkles className="size-3 text-[#008080]" /> Ask AI:
        </span>
        <button
          type="button"
          onClick={() => ui.askAI("Why are projects marked At Risk and what tasks are blocking them?")}
          className="rounded-full border border-[#E9E4DC] bg-[#FAF6EE] px-2.5 py-1 text-[11px] text-[#57534E] hover:text-[#008080] hover:border-[#008080]/40 transition-colors shadow-2xs cursor-pointer shrink-0 whitespace-nowrap"
        >
          Why are projects At Risk?
        </button>
        {projPerms.edit && (
          <button
            type="button"
            onClick={() => ui.askAI("Add an appropriate logo or emoji icon to our projects (e.g. Next Gen, Lourve, DeeYam)")}
            className="rounded-full border border-[#E9E4DC] bg-[#FAF6EE] px-2.5 py-1 text-[11px] text-[#57534E] hover:text-[#008080] hover:border-[#008080]/40 transition-colors shadow-2xs cursor-pointer shrink-0 whitespace-nowrap"
          >
            Add logo / icon to project
          </button>
        )}
        <button
          type="button"
          onClick={() => ui.askAI("Generate a weekly project milestone and deadline digest for Hashil")}
          className="rounded-full border border-[#E9E4DC] bg-[#FAF6EE] px-2.5 py-1 text-[11px] text-[#57534E] hover:text-[#008080] hover:border-[#008080]/40 transition-colors shadow-2xs cursor-pointer shrink-0 whitespace-nowrap"
        >
          Project deadline digest
        </button>
      </div>

      {/* 4. Main Projects Display */}
      {list.length === 0 ? (
        <div
          className={cn(
            "rounded-[20px] border border-[#E9E4DC] p-8 shadow-[0_3px_12px_rgba(0,0,0,0.04)] text-center transition-colors",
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
          <Empty title="No projects found" hint="Adjust your search or create a new project." />
        </div>
      ) : view === "grid" ? (
        <div
          className={cn(
            "projects-grid grid gap-3.5 sm:gap-4 w-full min-w-0 max-w-full",
            ui.aiOpen
              ? "grid-cols-1 md:grid-cols-2 2xl:grid-cols-3"
              : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
          )}
        >
          {list.map((p) => (
            <ProjectCard key={p.id} project={p} />
          ))}
        </div>
      ) : view === "list" ? (
        <div
          className={cn(
            "rounded-[20px] border border-[#E9E4DC] p-3 sm:p-5 md:p-6 shadow-[0_3px_12px_rgba(0,0,0,0.04)] overflow-hidden transition-colors",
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
          <div className="w-full min-w-0">
            <div className="hidden md:grid md:grid-cols-[minmax(200px,2.5fr)_1fr_130px_90px_100px] items-center gap-3 bg-[#FFFFFF] border border-[#E9E4DC]/80 rounded-xl px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] mb-2 shadow-2xs">
              <span>PROJECT</span>
              <span>TEAM</span>
              <span>PROGRESS</span>
              <span>HEALTH</span>
              <span className="text-right">STATUS</span>
            </div>
            <div className="space-y-2 md:space-y-0 md:divide-y md:divide-[#E9E4DC]/60">
              {list.map((p) => (
                <ProjectRow key={p.id} project={p} />
              ))}
            </div>
          </div>
        </div>
      ) : (
        /* Board View: Scroll-snapping swipe columns on mobile, clean grid on desktop */
        <div
          className="overflow-x-auto sm:overflow-visible pb-4 pt-1 no-scrollbar snap-x snap-mandatory sm:snap-none touch-pan-y -mx-3 px-3 sm:mx-0 sm:px-0"
          style={{ touchAction: "pan-y pan-x" }}
        >
          <div
            className={cn(
              "flex sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-3",
              ui.aiOpen ? "sm:min-w-[840px] 2xl:min-w-0" : "sm:min-w-[760px] lg:min-w-0",
            )}
          >
            {PROJECT_STATUSES.map((s) => {
              const items = list.filter((p) => p.status === s.id);
              return (
                <div
                  key={s.id}
                  className="flex w-[82vw] max-w-[320px] sm:w-auto sm:max-w-none shrink-0 snap-start flex-col rounded-[20px] border border-[#E9E4DC] bg-gradient-to-br from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7] p-3 sm:p-3.5 shadow-[0_3px_12px_rgba(0,0,0,0.03)]"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) =>
                    updateProject(e.dataTransfer.getData("text/plain"), {
                      status: s.id as ProjectStatus,
                    })
                  }
                >
                  <div className="mb-2.5 flex items-center justify-between px-1 pt-0.5">
                    <span className="truncate text-xs font-bold text-[#171717] tracking-tight">{s.label}</span>
                    <span className="rounded-full bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-semibold text-[#6B7280] border border-[#E9E4DC] shadow-2xs">
                      {items.length}
                    </span>
                  </div>
                  <div className="space-y-2.5 min-h-28">
                    {items.map((p) => (
                      <div
                        key={p.id}
                        draggable
                        onDragStart={(e) => e.dataTransfer.setData("text/plain", p.id)}
                        className="cursor-grab active:cursor-grabbing"
                      >
                        <ProjectCard project={p} className="bg-[#FFFFFF]" compact />
                      </div>
                    ))}
                    {items.length === 0 && (
                      <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[#E9E4DC] p-4 text-center">
                        <p className="text-xs text-[#9CA3AF]">No projects</p>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
