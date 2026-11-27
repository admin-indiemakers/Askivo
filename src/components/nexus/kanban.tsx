import { useState } from "react";
import { MessageSquare, Plus } from "lucide-react";
import { useActions, useStore } from "@/lib/store";
import { STATUSES, type Status, type Task } from "@/lib/types";
import { memberById } from "@/lib/selectors";
import { DueLabel, MemberAvatar, PriorityPill } from "./bits";
import { cn } from "@/lib/utils";

export function Kanban({ tasks, projectId }: { tasks: Task[]; projectId?: string }) {
  const { state, ui } = useStore();
  const { updateTask } = useActions();
  const [over, setOver] = useState<Status | null>(null);

  return (
    <div className="overflow-x-auto pb-4 pt-1 no-scrollbar">
      <div className="grid grid-cols-4 gap-3 min-w-[760px] md:min-w-0">
        {STATUSES.map((col) => {
          const items = tasks.filter((t) => t.status === col.id);
          return (
            <div
              key={col.id}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(col.id);
              }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const id = e.dataTransfer.getData("text/plain");
                const t = tasks.find((x) => x.id === id);
                if (t && t.status !== col.id)
                  updateTask(id, { status: col.id }, `moved to ${col.label}:`);
              }}
              className={cn(
                "flex min-w-0 flex-col rounded-[20px] border border-[#E9E4DC] bg-gradient-to-br from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7] p-3 shadow-[0_3px_12px_rgba(0,0,0,0.03)] transition-all",
                over === col.id && "ring-2 ring-[#008080] shadow-md",
              )}
            >
            <div className="mb-3 flex items-center justify-between px-1.5 pt-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[#171717] tracking-tight">{col.label}</span>
                <span className="rounded-full bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-semibold text-[#6B7280] border border-[#E9E4DC] shadow-2xs">
                  {items.length}
                </span>
              </div>
              <button
                aria-label={`Add task to ${col.label}`}
                className="flex size-6 items-center justify-center rounded-full text-[#6B7280] hover:bg-[#FFFFFF] hover:text-[#171717] border border-transparent hover:border-[#E9E4DC] transition-all cursor-pointer shadow-2xs"
                onClick={() => ui.setCreateTaskOpen(projectId ? { projectId } : {})}
              >
                <Plus className="size-3.5 stroke-[2.5]" />
              </button>
            </div>
            <div className="flex min-h-28 flex-col gap-2.5">
              {items.map((t) => (
                <button
                  key={t.id}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData("text/plain", t.id)}
                  onClick={() => ui.setOpenTaskId(t.id)}
                  className="cursor-grab rounded-2xl border border-[#E9E4DC] bg-[#FFFFFF] p-3.5 text-left shadow-[0_2px_8px_rgba(0,0,0,0.03)] transition-all hover:-translate-y-0.5 hover:shadow-md active:cursor-grabbing group"
                >
                  <p className="text-xs sm:text-sm font-semibold text-[#171717] leading-snug group-hover:text-[#008080] transition-colors">
                    {t.title}
                  </p>
                  {t.labels.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {t.labels.map((l) => (
                        <span
                          key={l}
                          className="rounded-full bg-[#F5F2ED] border border-[#E9E4DC]/60 px-2 py-0.5 text-[10px] font-medium text-[#6B7280]"
                        >
                          {l}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="mt-3 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <PriorityPill priority={t.priority} />
                      {t.comments.length > 0 && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#6B7280]">
                          <MessageSquare className="size-3" />
                          {t.comments.length}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <DueLabel date={t.dueDate} done={t.status === "done"} />
                      <MemberAvatar member={memberById(state, t.assigneeId)} size="xs" />
                    </div>
                  </div>
                </button>
              ))}
              {items.length === 0 && (
                <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[#E9E4DC] p-4 text-center">
                  <p className="text-xs text-[#9CA3AF]">No tasks</p>
                </div>
              )}
            </div>
          </div>
        );
      })}
      </div>
    </div>
  );
}
