import { Fragment, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  ListChecks,
  MessageSquare,
  MoreHorizontal,
  Paperclip,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { uid, useActions, useStore } from "@/lib/store";
import { PRIORITIES, STATUSES, type Priority, type Status, type Subtask, type Task } from "@/lib/types";
import { canEditTask } from "@/lib/permissions";
import { DueLabel, Empty, MemberAvatar, PriorityPill, colorClass } from "./bits";
import { memberById, projectById } from "@/lib/selectors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

type SortKey = "title" | "project" | "priority" | "status" | "dueDate";
const prioRank = { low: 0, medium: 1, high: 2, urgent: 3 };
const statusRank = Object.fromEntries(STATUSES.map((s, i) => [s.id, i]));

export function TaskTable({
  tasks,
  hideProject,
  compact,
  toolbar = true,
}: {
  tasks: Task[];
  hideProject?: boolean;
  compact?: boolean;
  toolbar?: boolean;
}) {
  const { state, ui } = useStore();
  const { updateTask } = useActions();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<string>("all");
  const [prio, setPrio] = useState<string>("all");
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: "dueDate", dir: 1 });
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [addingSubtaskFor, setAddingSubtaskFor] = useState<string | null>(null);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");

  const toggleExpand = (taskId: string) => {
    setExpandedIds((prev) => ({ ...prev, [taskId]: !prev[taskId] }));
  };

  const commitSubtask = (task: Task) => {
    const title = newSubtaskTitle.trim();
    if (!title) return;
    const next: Subtask = {
      id: uid("st"),
      title,
      done: false,
      status: "todo",
      priority: task.priority,
      assigneeId: task.assigneeId,
      dueDate: task.dueDate,
    };
    updateTask(task.id, { subtasks: [...task.subtasks, next] }, "added subtask to");
    setNewSubtaskTitle("");
    setAddingSubtaskFor(null);
  };

  const renderSubtasksPanel = (task: Task) => {
    const canEdit = canEditTask(state.myRole, state.meId, task);
    const total = task.subtasks.length;
    const doneCount = task.subtasks.filter((st) => st.done || st.status === "done").length;
    const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;

    return (
      <div className="relative pl-5" onClick={(e) => e.stopPropagation()}>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1.5 -top-2 h-7 w-3.5 rounded-bl-lg border-b border-l border-[#E5DDD0]"
        />
        <div className="rounded-2xl border border-[#EFE6D8] bg-[#FBF6EE] shadow-2xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <ListChecks className="size-4 text-[#6B7280]" />
              <span className="text-xs font-bold text-[#171717]">
                Subtasks{total > 0 ? ` (${total})` : ""}
              </span>
              {total === 0 ? (
                <span className="text-xs text-[#6B7280]">No subtasks yet</span>
              ) : (
                <div className="flex items-center gap-2">
                  <div className="w-24 h-1.5 rounded-full bg-[#E9E4DC] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#008080] transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-medium text-[#6B7280] tabular-nums">
                    {doneCount}/{total} completed ({pct}%)
                  </span>
                </div>
              )}
            </div>
            {canEdit && addingSubtaskFor !== task.id && (
              <button
                type="button"
                onClick={() => {
                  setAddingSubtaskFor(task.id);
                  setNewSubtaskTitle("");
                }}
                className="inline-flex items-center gap-1 rounded-full border border-[#008080]/55 bg-white/80 px-3 py-1 text-xs font-medium text-[#008080] hover:bg-[#008080]/10 transition-colors cursor-pointer"
              >
                <Plus className="size-3.5" />
                Add subtask
              </button>
            )}
          </div>

          {total > 0 && (
            <div className="border-t border-[#EFE6D8] bg-white/85 divide-y divide-[#E9E4DC]/60">
              {task.subtasks.map((st) => {
              const stDone = st.done || st.status === "done";
              const stStatus: Status = stDone
                ? "done"
                : st.status && st.status !== "done"
                  ? st.status
                  : "todo";
              const stAssignee = memberById(
                state,
                st.assigneeId !== undefined ? st.assigneeId : task.assigneeId,
              );
              const stPriority: Priority = st.priority ?? task.priority;
              const stDue = st.dueDate ?? task.dueDate;
              let dueFormatted = stDue;
              try {
                dueFormatted = format(parseISO(stDue), "MMM d");
              } catch {
                /* keep raw */
              }

              const patchSubtask = (patch: Partial<Subtask>) => {
                updateTask(task.id, {
                  subtasks: task.subtasks.map((x) => (x.id === st.id ? { ...x, ...patch } : x)),
                });
              };

              return (
                <div
                  key={st.id}
                  className="flex flex-wrap sm:grid sm:grid-cols-[minmax(180px,1fr)_120px_100px_124px_76px_32px] items-center gap-2 sm:gap-3 px-4 py-2 text-xs hover:bg-[#FAF8F5]/70 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() =>
                        patchSubtask({
                          done: !stDone,
                          status: !stDone ? "done" : "todo",
                        })
                      }
                      aria-label={stDone ? "Mark subtask incomplete" : "Mark subtask complete"}
                      className={cn(
                        "flex size-4 shrink-0 items-center justify-center rounded-[5px] border transition-colors",
                        canEdit ? "cursor-pointer" : "cursor-not-allowed opacity-60",
                        stDone
                          ? "border-[#008080] bg-[#008080] text-white"
                          : "border-[#D1D5DB] bg-white hover:border-[#9CA3AF]",
                      )}
                    >
                      {stDone && <Check className="size-2.5 stroke-[3]" />}
                    </button>
                    <span
                      className={cn(
                        "truncate text-xs font-medium",
                        stDone ? "line-through text-[#9CA3AF]" : "text-[#171717]",
                      )}
                      title={st.title}
                    >
                      {st.title}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 min-w-0">
                    <MemberAvatar member={stAssignee} size="xs" />
                    <span className="truncate text-[11px] text-[#4B5563]">
                      {stAssignee?.name.split(" ")[0] ?? "Unassigned"}
                    </span>
                  </div>

                  <div>
                    <PriorityPill priority={stPriority} />
                  </div>

                  <div>
                    <Select
                      disabled={!canEdit}
                      value={stStatus}
                      onValueChange={(v) => {
                        const nextStatus = v as Status;
                        patchSubtask({
                          status: nextStatus,
                          done: nextStatus === "done",
                        });
                      }}
                    >
                      <SelectTrigger
                        className="h-6.5 w-28 rounded-full border-[#E9E4DC] bg-[#FAF8F5] px-2 text-[11px] font-medium text-[#171717] shadow-none hover:bg-[#F2EFE9]"
                        aria-label="Subtask status"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {STATUSES.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <span className="text-[11px] text-[#6B7280] tabular-nums whitespace-nowrap">
                    {dueFormatted}
                  </span>

                  <div className="flex justify-end">
                    {canEdit && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            aria-label="Subtask actions"
                            className="flex size-6 items-center justify-center rounded-md text-[#9CA3AF] hover:text-[#171717] hover:bg-[#EFEAE1] cursor-pointer"
                          >
                            <MoreHorizontal className="size-3.5" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-40 bg-white border-[#E9E4DC]">
                          <DropdownMenuItem
                            className="text-xs cursor-pointer"
                            onClick={() =>
                              patchSubtask({
                                done: !stDone,
                                status: !stDone ? "done" : "todo",
                              })
                            }
                          >
                            {stDone ? "Mark To Do" : "Mark Done"}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-xs cursor-pointer text-rose-600 focus:text-rose-700"
                            onClick={() =>
                              updateTask(task.id, {
                                subtasks: task.subtasks.filter((x) => x.id !== st.id),
                              })
                            }
                          >
                            <Trash2 className="size-3 mr-1.5" />
                            Delete subtask
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                </div>
              );
            })}
            </div>
          )}

          {canEdit && addingSubtaskFor === task.id && (
            <div className="border-t border-[#EFE6D8] px-4 py-2.5 bg-white/60">
              <div className="flex items-center gap-2">
                <Input
                  autoFocus
                  value={newSubtaskTitle}
                  onChange={(e) => setNewSubtaskTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      commitSubtask(task);
                    } else if (e.key === "Escape") {
                      setAddingSubtaskFor(null);
                      setNewSubtaskTitle("");
                    }
                  }}
                  placeholder="Subtask title…"
                  className="h-7.5 flex-1 rounded-lg border-[#E9E4DC] bg-white text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={() => commitSubtask(task)}
                  disabled={!newSubtaskTitle.trim()}
                  className="h-7.5 rounded-lg bg-[#008080] hover:bg-[#007070] text-white text-xs px-3 cursor-pointer"
                >
                  Add
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setAddingSubtaskFor(null);
                    setNewSubtaskTitle("");
                  }}
                  className="h-7.5 rounded-lg text-xs px-2 cursor-pointer"
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  const rows = useMemo(() => {
    let r = tasks.filter(
      (t) =>
        (status === "all" || t.status === status) &&
        (prio === "all" || t.priority === prio) &&
        t.title.toLowerCase().includes(q.toLowerCase()),
    );
    const val = (t: Task) => {
      switch (sort.k) {
        case "priority":
          return prioRank[t.priority];
        case "status":
          return statusRank[t.status];
        case "project":
          return projectById(state, t.projectId)?.name ?? "";
        default:
          return t[sort.k];
      }
    };
    r = [...r].sort((a, b) => {
      if (!(sort.k === "status" && sort.dir === -1)) {
        const aDone = a.status === "done" ? 1 : 0;
        const bDone = b.status === "done" ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
      }
      const x = val(a)!,
        y = val(b)!;
      return (x > y ? 1 : x < y ? -1 : 0) * sort.dir;
    });
    return r;
  }, [tasks, q, status, prio, sort, state]);

  const H = ({
    k,
    children,
    className,
  }: {
    k: SortKey;
    children: React.ReactNode;
    className?: string;
  }) => (
    <th
      className={cn(
        "px-3.5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]",
        className,
      )}
    >
      <button
        className="inline-flex items-center gap-1 hover:text-[#171717] transition-colors"
        onClick={() => setSort((s) => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : 1 }))}
      >
        {children}
        {sort.k === k &&
          (sort.dir === 1 ? <ArrowUp className="size-3 text-[#008080]" /> : <ArrowDown className="size-3 text-[#008080]" />)}
      </button>
    </th>
  );

  return (
    <div>
      {toolbar && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pb-3.5 mb-2 border-b border-[#E9E4DC]/60">
          <div className="relative w-full sm:flex-1 min-w-0">
            <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[#9CA3AF]" />
            <Input
              aria-label="Search tasks"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search tasks…"
              className="h-9 w-full rounded-full border-[#E9E4DC] bg-[#FFFFFF] pl-8 pr-3 text-xs placeholder:text-[#9CA3AF] text-[#171717] shadow-2xs focus-visible:ring-1 focus-visible:ring-[#008080]"
            />
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger
                className="h-9 flex-1 sm:w-36 rounded-full border-[#E9E4DC] bg-[#FFFFFF] text-xs font-medium text-[#171717] shadow-2xs hover:bg-[#F5F2ED] cursor-pointer"
                aria-label="Filter status"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {STATUSES.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={prio} onValueChange={setPrio}>
              <SelectTrigger
                className="h-9 flex-1 sm:w-36 rounded-full border-[#E9E4DC] bg-[#FFFFFF] text-xs font-medium text-[#171717] shadow-2xs hover:bg-[#F5F2ED] cursor-pointer"
                aria-label="Filter priority"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All priorities</SelectItem>
                {PRIORITIES.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      {/* 1. Mobile Task Cards (< md): Native touch-friendly card list */}
      <div className="md:hidden space-y-2.5">
        {rows.map((t) => {
          const p = projectById(state, t.projectId);
          const isDone = t.status === "done";
          const assignee = memberById(state, t.assigneeId);
          return (
            <div
              key={t.id}
              onClick={() => ui.setOpenTaskId(t.id)}
              className="group rounded-2xl border border-[#E9E4DC]/80 bg-white p-3.5 shadow-2xs hover:shadow-md transition-all active:scale-[0.99] cursor-pointer space-y-2.5"
            >
              {/* Row 1: Checkbox + Title + Quick Status Selector */}
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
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
                      "mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer",
                      isDone
                        ? "border-[#008080] bg-[#008080] text-white"
                        : "border-[#D1D5DB] bg-white hover:border-[#9CA3AF]",
                    )}
                    aria-label={isDone ? "Mark incomplete" : "Mark complete"}
                  >
                    {isDone && <Check className="size-3 stroke-[3]" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p
                      className={cn(
                        "text-sm font-semibold text-[#171717] group-hover:text-[#008080] transition-colors leading-snug line-clamp-2",
                        isDone && "line-through text-[#9CA3AF]",
                      )}
                    >
                      {t.title}
                    </p>
                    {!hideProject && p && (
                      <div className="flex items-center gap-1.5 mt-1">
                        <span className={cn("size-2 rounded-full shrink-0", colorClass(p.color))} />
                        <span className="text-[11px] font-medium text-[#6B7280] truncate">
                          {p.name}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Inline Status Dropdown */}
                <div onClick={(e) => e.stopPropagation()} className="shrink-0">
                  <Select
                    value={t.status}
                    onValueChange={(v) =>
                      updateTask(t.id, { status: v as Status }, "updated status of")
                    }
                  >
                    <SelectTrigger
                      className="h-7 w-28 rounded-lg border-[#E9E4DC] bg-[#FAF8F5] px-2 text-[11px] font-semibold text-[#171717] shadow-2xs hover:bg-[#F2EFE9] cursor-pointer"
                      aria-label="Change status"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STATUSES.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Row 2: Metadata Footer (Assignee + Priority + Due Date) */}
              <div className="flex items-center justify-between pt-2 border-t border-[#E9E4DC]/60 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex items-center gap-1.5 text-xs text-[#171717] truncate">
                    <MemberAvatar member={assignee} size="xs" />
                    <span className="text-[11px] font-medium text-[#6B7280] truncate">
                      {assignee?.name.split(" ")[0] ?? "Unassigned"}
                    </span>
                  </span>
                  <PriorityPill priority={t.priority} />
                </div>

                <div className="shrink-0">
                  <DueLabel date={t.dueDate} done={isDone} />
                </div>
              </div>

              <div
                className="flex items-center justify-between pt-1.5 text-[11px] text-[#6B7280]"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => toggleExpand(t.id)}
                  className="inline-flex items-center gap-1 font-medium text-[#008080] hover:text-[#006666] cursor-pointer"
                >
                  {expandedIds[t.id] ? (
                    <ChevronDown className="size-3.5" />
                  ) : (
                    <ChevronRight className="size-3.5" />
                  )}
                  <ListChecks className="size-3.5" />
                  <span>
                    {t.subtasks.length > 0
                      ? `${t.subtasks.filter((st) => st.done || st.status === "done").length}/${t.subtasks.length} subtasks`
                      : "Subtasks"}
                  </span>
                </button>
                {t.comments.length > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <MessageSquare className="size-3" />
                    {t.comments.length}
                  </span>
                )}
              </div>

              {expandedIds[t.id] && <div className="pt-1">{renderSubtasksPanel(t)}</div>}
            </div>
          );
        })}
      </div>

      {/* 2. Desktop View (md and up): High-density sortable table */}
      <div className="hidden md:block overflow-x-auto min-w-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border border-[#E9E4DC]/80 bg-[#FFFFFF] rounded-xl shadow-2xs">
              <H k="title" className="pl-4 rounded-l-xl">
                Task
              </H>
              {!hideProject && <H k="project">Project</H>}
              <th className="px-3.5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                Assignee
              </th>
              <H k="priority">Priority</H>
              <H k="status">Status</H>
              <H k="dueDate" className="pr-2">Due</H>
              <th className="w-10 pr-3 rounded-r-xl" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E9E4DC]/60">
            {rows.map((t) => {
              const p = projectById(state, t.projectId);
              const isDone = t.status === "done";
              const isExpanded = Boolean(expandedIds[t.id]);
              const colCount = hideProject ? 6 : 7;
              const linkedDocs = (t.docIds ?? [])
                .map((docId) => state.docs.find((d) => d.id === docId))
                .filter((d): d is NonNullable<typeof d> => Boolean(d));
              return (
                <Fragment key={t.id}>
                  <tr
                    className={cn(
                      "group cursor-pointer transition-colors h-[46px]",
                      isExpanded ? "bg-[#EFF8F6]/80" : "hover:bg-[#FFFFFF]/70",
                    )}
                    onClick={() => ui.setOpenTaskId(t.id)}
                  >
                    <td className={cn("pl-3 pr-3", compact ? "py-1.5" : "py-2.5")}>
                      <div className="flex items-start gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleExpand(t.id);
                          }}
                          aria-label={isExpanded ? "Collapse subtasks" : "Expand subtasks"}
                          className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md text-[#6B7280] hover:bg-[#E9E4DC]/60 hover:text-[#171717] cursor-pointer"
                        >
                          {isExpanded ? (
                            <ChevronDown className="size-3.5" />
                          ) : (
                            <ChevronRight className="size-3.5" />
                          )}
                        </button>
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
                          aria-label={isDone ? "Mark incomplete" : "Mark complete"}
                          className={cn(
                            "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-[5px] border transition-colors cursor-pointer",
                            isDone
                              ? "border-[#008080] bg-[#008080] text-white"
                              : "border-[#D1D5DB] bg-white hover:border-[#9CA3AF]",
                          )}
                        >
                          {isDone && <Check className="size-2.5 stroke-[3]" />}
                        </button>
                        <div className="min-w-0">
                          <span
                            className={cn(
                              "font-semibold text-xs sm:text-sm text-[#171717] group-hover:text-[#008080] transition-colors block",
                              isDone && "text-[#9CA3AF] line-through",
                            )}
                          >
                            {t.title}
                          </span>
                          {linkedDocs.length > 0 && (
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#6B7280]">
                              <Paperclip className="size-3 shrink-0 text-[#9CA3AF]" />
                              <span className="truncate max-w-[280px]">
                                {linkedDocs.map((d) => d.fileName || d.title).join(", ")}
                              </span>
                              <Link
                                to="/projects/$projectId"
                                params={{ projectId: t.projectId }}
                                search={{ tab: "files" }}
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-0.5 font-medium text-[#008080] underline decoration-[#008080]/40 underline-offset-2 hover:text-[#006666]"
                              >
                                View in Files →
                              </Link>
                            </div>
                          )}
                          {(t.subtasks.length > 0 || t.comments.length > 0) && (
                            <div className="mt-0.5 flex items-center gap-3 text-[11px] text-[#6B7280]">
                              {t.subtasks.length > 0 && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleExpand(t.id);
                                  }}
                                  className="inline-flex items-center gap-1 hover:text-[#008080] cursor-pointer"
                                >
                                  <ListChecks className="size-3" />
                                  {t.subtasks.length} subtask{t.subtasks.length === 1 ? "" : "s"}
                                </button>
                              )}
                              {t.comments.length > 0 && (
                                <span className="inline-flex items-center gap-1">
                                  <MessageSquare className="size-3" />
                                  {t.comments.length}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    {!hideProject && (
                      <td className="px-3">
                        <span className="truncate text-xs text-[#6B7280] font-medium">
                          {p?.name ?? "No Project"}
                        </span>
                      </td>
                    )}
                    <td className="px-3">
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-[#171717]">
                        <MemberAvatar member={memberById(state, t.assigneeId)} size="xs" />
                        {memberById(state, t.assigneeId)?.name.split(" ")[0] ?? "Unassigned"}
                      </span>
                    </td>
                    <td className="px-3">
                      <PriorityPill priority={t.priority} />
                    </td>
                    <td className="px-3" onClick={(e) => e.stopPropagation()}>
                      <Select
                        value={t.status}
                        onValueChange={(v) =>
                          updateTask(t.id, { status: v as Status }, "updated status of")
                        }
                      >
                        <SelectTrigger
                          className="h-7 w-32 border-[#E9E4DC] bg-[#FFFFFF] px-2 text-xs shadow-2xs hover:bg-[#FAF6EE]"
                          aria-label="Change status"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {STATUSES.map((s) => (
                            <SelectItem key={s.id} value={s.id}>
                              {s.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="px-3 pr-2">
                      <DueLabel date={t.dueDate} done={isDone} />
                    </td>
                    <td className="pr-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            aria-label="Task actions"
                            className="flex size-7 items-center justify-center rounded-md text-[#9CA3AF] hover:text-[#171717] hover:bg-[#EFEAE1] cursor-pointer"
                          >
                            <MoreHorizontal className="size-4" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-40 bg-white border-[#E9E4DC]">
                          <DropdownMenuItem
                            className="text-xs cursor-pointer"
                            onClick={() => ui.setOpenTaskId(t.id)}
                          >
                            Open details
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-xs cursor-pointer"
                            onClick={() => {
                              setExpandedIds((prev) => ({ ...prev, [t.id]: true }));
                              setAddingSubtaskFor(t.id);
                              setNewSubtaskTitle("");
                            }}
                          >
                            <Plus className="size-3.5 mr-1.5" />
                            Add subtask
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                  {isExpanded && (
                    <tr className="bg-[#EFF8F6]/40">
                      <td colSpan={colCount} className="pb-3 pt-1 pl-10 pr-4">
                        {renderSubtasksPanel(t)}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {rows.length === 0 && (
        <Empty title="No tasks match" hint="Try clearing filters or create a new task." />
      )}
    </div>
  );
}
