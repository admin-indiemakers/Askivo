import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Search } from "lucide-react";
import { useActions, useStore } from "@/lib/store";
import { PRIORITIES, STATUSES, type Status, type Task } from "@/lib/types";
import { DueLabel, Empty, MemberAvatar, PriorityPill, colorClass } from "./bits";
import { memberById, projectById } from "@/lib/selectors";
import { Input } from "@/components/ui/input";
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
        <div className="flex flex-wrap items-center gap-2.5 pb-4 mb-2 border-b border-[#E9E4DC]/60">
          <div className="relative min-w-44 flex-1">
            <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[#9CA3AF]" />
            <Input
              aria-label="Search tasks"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search tasks…"
              className="h-9 w-full rounded-full border-[#E9E4DC] bg-[#FFFFFF] pl-8 pr-3 text-xs placeholder:text-[#9CA3AF] text-[#171717] shadow-2xs focus-visible:ring-1 focus-visible:ring-[#008080]"
            />
          </div>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger
              className="h-9 w-36 sm:w-40 rounded-full border-[#E9E4DC] bg-[#FFFFFF] text-xs font-medium text-[#171717] shadow-2xs hover:bg-[#F5F2ED] cursor-pointer"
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
              className="h-9 w-36 sm:w-40 rounded-full border-[#E9E4DC] bg-[#FFFFFF] text-xs font-medium text-[#171717] shadow-2xs hover:bg-[#F5F2ED] cursor-pointer"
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
      )}
      <div className="overflow-x-auto overscroll-contain min-w-0">
        <table className="w-full min-w-[540px] text-sm">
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
              <H k="dueDate" className="rounded-r-xl pr-4">Due</H>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E9E4DC]/60">
            {rows.map((t) => {
              const p = projectById(state, t.projectId);
              return (
                <tr
                  key={t.id}
                  className="group cursor-pointer hover:bg-[#FFFFFF]/70 transition-colors h-[44px]"
                  onClick={() => ui.setOpenTaskId(t.id)}
                >
                  <td className={cn("pl-4 pr-3", compact ? "py-1.5" : "py-2.5")}>
                    <span
                      className={cn(
                        "font-semibold text-xs sm:text-sm text-[#171717] group-hover:text-[#008080] transition-colors",
                        t.status === "done" && "text-[#9CA3AF] line-through",
                      )}
                    >
                      {t.title}
                    </span>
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
                  <td className="px-3 pr-4">
                    <DueLabel date={t.dueDate} done={t.status === "done"} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && (
          <Empty title="No tasks match" hint="Try clearing filters or create a new task." />
        )}
      </div>
    </div>
  );
}
