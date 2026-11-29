import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  AlertCircle,
  Bug,
  CheckCircle2,
  CheckSquare,
  Clock,
  Kanban as KanbanIcon,
  List,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useStore } from "@/lib/store";
import { isOverdue, isTestingIssueOpen, projectById } from "@/lib/selectors";
import { pageHead } from "@/lib/head";
import { TaskTable } from "@/components/nexus/task-table";
import { Kanban } from "@/components/nexus/kanban";
import { cn } from "@/lib/utils";
import { useWorkspaceSettings } from "@/lib/workspace-settings-hook";

export const Route = createFileRoute("/_authenticated/tasks")({
  head: pageHead("My Tasks", "Every task assigned to you, with filters, sorting and a board view."),
  component: TasksPage,
});

function TasksPage() {
  const { state, ui } = useStore();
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
  const [who, setWho] = useState<"me" | "all">("me");
  const [view, setView] = useState<"list" | "board">("list");

  const tasks = useMemo(
    () => state.tasks.filter((t) => who === "all" || t.assigneeId === state.meId),
    [state.tasks, who, state.meId],
  );

  const kpis = useMemo(() => {
    const open = tasks.filter((t) => t.status !== "done").length;
    const completed = tasks.filter((t) => t.status === "done").length;
    const urgent = tasks.filter(
      (t) => t.status !== "done" && (t.priority === "urgent" || t.priority === "high"),
    ).length;
    const overdue = tasks.filter((t) => t.status !== "done" && isOverdue(t)).length;
    return { open, completed, urgent, overdue };
  }, [tasks]);

  return (
    <div className="tasks-root space-y-4 pb-20 sm:pb-8">
      {/* 1. Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-1">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E9E4DC] bg-[#FFFFFF] px-3 py-1 text-xs font-medium text-[#6B7280] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
            <span className="size-2 rounded-full bg-[#008080]" />
            Task Workspace
          </div>
          <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171717]">
            My Tasks
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#6B7280]">
            Every task assigned to you, with filters, sorting and a board view.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2 w-full sm:w-auto">
          {/* Who toggle */}
          <div className="flex items-center gap-0.5 rounded-full bg-[#FFFFFF] p-1 border border-[#E9E4DC] shadow-2xs">
            {(["me", "all"] as const).map((v) => {
              const active = who === v;
              return (
                <button
                  key={v}
                  onClick={() => setWho(v)}
                  className={cn(
                    "rounded-full px-2.5 sm:px-3 py-1 text-xs font-medium transition-all cursor-pointer",
                    active
                      ? "bg-[#FAF6EE] text-[#171717] font-semibold shadow-2xs border border-[#E9E4DC]/60"
                      : "text-[#6B7280] hover:text-[#171717]",
                  )}
                >
                  {v === "me" ? "My tasks" : "All tasks"}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            {/* View toggle */}
            <div className="flex items-center gap-0.5 rounded-full bg-[#FFFFFF] p-1 border border-[#E9E4DC] shadow-2xs">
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

            {/* New Task CTA */}
            <Button
              size="sm"
              className="h-8.5 sm:h-9 rounded-full bg-[#008080] hover:bg-[#007070] text-white shadow-xs text-xs font-semibold gap-1.5 px-3.5 sm:px-4 cursor-pointer shrink-0"
              onClick={() => ui.setCreateTaskOpen({})}
            >
              <Plus className="size-3.5 stroke-[2.5]" />
              <span>New task</span>
            </Button>
          </div>
        </div>
      </div>

      {/* 2. Tasks Overview Card */}
      <div
        className={cn(
          "tasks-overview-card relative overflow-hidden rounded-[20px] border border-[#E9E4DC] p-4 sm:p-5 shadow-[0_3px_12px_rgba(0,0,0,0.04)] min-h-[120px] justify-between gap-4",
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
            fill="url(#tasks-wave-1)"
          />
          <path
            d="M0,130 C140,75 280,140 420,95 C500,65 560,105 600,115 L600,130 Z"
            fill="url(#tasks-wave-2)"
          />
          <defs>
            <linearGradient id="tasks-wave-1" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#EADECB" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#DFD2BC" stopOpacity="0.7" />
            </linearGradient>
            <linearGradient id="tasks-wave-2" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F5ECE0" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#EADECB" stopOpacity="0.5" />
            </linearGradient>
          </defs>
        </svg>

        {/* Left: Heading, Icon, Description */}
        <div className="relative z-10 flex items-center gap-3.5 shrink-0">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[#F7EFE2] text-[#8C6D3F] shadow-2xs">
            <CheckSquare className="size-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#171717] tracking-tight">
              Tasks Overview
            </h2>
            <p className="text-xs text-[#6B7280]">
              Track progress, priorities, and deadlines across your work.
            </p>
          </div>
        </div>

        {/* Right: Four metrics distributed */}
        <div
          className={cn(
            "tasks-metrics-grid relative z-10 items-center flex-1",
            ui.aiOpen
              ? "grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 md:gap-5 w-full xl:max-w-2xl"
              : "grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 md:gap-6 max-w-2xl",
          )}
        >
          {/* 1. Open Tasks */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 border-l border-[#E9E4DC]/80 pl-3 sm:pl-4">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[#F3EFEA] text-[#57534E]">
              <Clock className="size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xl sm:text-2xl font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                {kpis.open}
              </p>
              <p className="text-xs text-[#6B7280] font-medium mt-1 truncate">
                Open Tasks
              </p>
            </div>
          </div>

          {/* 2. Completed */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 border-l border-[#E9E4DC]/80 pl-3 sm:pl-4">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[#EAF5EE] text-[#1E7E4E]">
              <CheckCircle2 className="size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xl sm:text-2xl font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                {kpis.completed}
              </p>
              <p className="text-xs text-[#6B7280] font-medium mt-1 truncate">
                Completed
              </p>
            </div>
          </div>

          {/* 3. Urgent / High */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 border-l border-[#E9E4DC]/80 pl-3 sm:pl-4">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[#FEF3C7] text-[#B45309]">
              <AlertCircle className="size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xl sm:text-2xl font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                {kpis.urgent}
              </p>
              <p className="text-xs text-[#6B7280] font-medium mt-1 truncate">
                High / Urgent
              </p>
            </div>
          </div>

          {/* 4. Overdue */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 border-l border-[#E9E4DC]/80 pl-3 sm:pl-4">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[#FDE8E8] text-[#C53030]">
              <AlertCircle className="size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xl sm:text-2xl font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                {kpis.overdue}
              </p>
              <p className="text-xs text-[#6B7280] font-medium mt-1 truncate">
                Overdue Tasks
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Main Tasks Card */}
      {view === "list" ? (
        <div
          className={cn(
            "rounded-[20px] border border-[#E9E4DC] p-3.5 sm:p-5 md:p-6 shadow-[0_3px_12px_rgba(0,0,0,0.04)] overflow-hidden transition-colors",
            !customCardBg && "bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]",
          )}
          style={{
            background: customCardBg || undefined,
            borderColor: customCardBorder || undefined,
          }}
        >
          <TaskTable tasks={tasks} />
        </div>
      ) : (
        <Kanban tasks={tasks} />
      )}

      {/* 4. Assigned Testing Issues */}
      {(() => {
        const myIssues = state.testingIssues.filter(
          (i) => !i.archived && isTestingIssueOpen(i) && (who === "all" || i.assigneeId === state.meId),
        );
        if (myIssues.length === 0) return null;
        return (
          <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-4 sm:p-5 shadow-[0_3px_12px_rgba(0,0,0,0.04)] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bug className="size-4 text-[#008080]" />
                <h3 className="text-sm font-bold text-[#171717]">
                  Assigned Testing Issues ({myIssues.length})
                </h3>
              </div>
              <Link to="/testing" className="text-xs font-semibold text-[#008080] hover:underline">
                Open Testing →
              </Link>
            </div>
            <div className="divide-y divide-[#E9E4DC]/70">
              {myIssues.slice(0, 6).map((iss) => {
                const proj = projectById(state, iss.projectId);
                return (
                  <Link
                    key={iss.id}
                    to="/testing/$projectId"
                    params={{ projectId: iss.projectId }}
                    className="py-2.5 flex items-center justify-between gap-2 hover:bg-[#FAF8F5] px-2 rounded-xl transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-xs font-bold text-[#008080] shrink-0">
                        {iss.issueKey}
                      </span>
                      <span className="text-xs font-semibold text-[#171717] truncate">
                        {iss.title}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#6B7280] shrink-0">
                      {proj?.name ?? ""} · {iss.priority}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
