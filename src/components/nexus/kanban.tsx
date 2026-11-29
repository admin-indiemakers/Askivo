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
    <div
      className="overflow-x-auto md:overflow-visible pb-4 pt-1 no-scrollbar touch-pan-y"
      style={{ touchAction: "pan-y pan-x" }}
    >
      <div className="flex md:grid md:grid-cols-5 gap-2.5 xl:gap-3 w-full snap-x snap-mandatory md:snap-none">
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
                "flex min-w-0 flex-col rounded-[20px] border border-[#E9E4DC] bg-gradient-to-br from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7] p-2.5 sm:p-3 shadow-[0_2px_8px_rgba(0,0,0,0.02)] transition-all shrink-0 w-[82vw] max-w-[320px] md:w-auto md:max-w-none snap-start",
                over === col.id && "ring-2 ring-[#008080] shadow-md",
              )}
            >
              <div className="mb-2 flex items-center justify-between px-1 pt-0.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[11.5px] sm:text-xs font-bold text-[#171717] tracking-tight truncate">
                    {col.label}
                  </span>
                  <span className="rounded-full bg-[#FFFFFF] px-1.5 py-0.2 text-[10px] font-semibold text-[#6B7280] border border-[#E9E4DC] shadow-2xs shrink-0">
                    {items.length}
                  </span>
                </div>
                <button
                  aria-label={`Add task to ${col.label}`}
                  className="flex size-5 shrink-0 items-center justify-center rounded-full text-[#6B7280] hover:bg-[#FFFFFF] hover:text-[#171717] border border-transparent hover:border-[#E9E4DC] transition-all cursor-pointer shadow-2xs"
                  onClick={() => ui.setCreateTaskOpen(projectId ? { projectId } : {})}
                >
                  <Plus className="size-3 stroke-[2.5]" />
                </button>
              </div>
              <div className="flex min-h-24 flex-col gap-2">
                {items.map((t) => (
                  <button
                    key={t.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData("text/plain", t.id)}
                    onClick={() => ui.setOpenTaskId(t.id)}
                    className="cursor-grab rounded-xl border border-[#E9E4DC] bg-[#FFFFFF] p-2.5 text-left shadow-[0_1px_4px_rgba(0,0,0,0.02)] transition-all hover:-translate-y-0.5 hover:shadow-md active:cursor-grabbing group"
                  >
                    <p className="text-xs font-semibold text-[#171717] leading-snug group-hover:text-[#008080] transition-colors line-clamp-2">
                      {t.title}
                    </p>
                    {t.labels.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {t.labels.map((l) => (
                          <span
                            key={l}
                            className="rounded-full bg-[#F5F2ED] border border-[#E9E4DC]/60 px-1.5 py-0.2 text-[9.5px] font-medium text-[#6B7280]"
                          >
                            {l}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="mt-2.5 flex items-center justify-between gap-1 text-[11px]">
                      <div className="flex items-center gap-1.5 min-w-0 shrink-0">
                        <PriorityPill priority={t.priority} />
                        {t.comments.length > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] text-[#6B7280]">
                            <MessageSquare className="size-2.5" />
                            {t.comments.length}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <DueLabel date={t.dueDate} done={t.status === "done"} />
                        <MemberAvatar member={memberById(state, t.assigneeId)} size="xs" />
                      </div>
                    </div>
                  </button>
                ))}
                {items.length === 0 && (
                  <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[#E9E4DC] p-3 text-center min-h-[60px]">
                    <p className="text-[11px] text-[#9CA3AF]">No tasks</p>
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
