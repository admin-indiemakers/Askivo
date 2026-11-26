import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import {
  addDays,
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  formatISO,
  isSameDay,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Plus,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useStore } from "@/lib/store";
import { memberById, projectById } from "@/lib/selectors";
import { pageHead } from "@/lib/head";
import { PageHeader, PriorityPill, StatusPill, colorClass } from "@/components/nexus/bits";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/calendar")({
  head: pageHead("Calendar", "Task deadlines and project milestones by month, week or day."),
  component: CalendarPage,
});

function CalendarPage() {
  const { state, ui } = useStore();
  const [cursor, setCursor] = useState(new Date());
  const [mode, setMode] = useState<"month" | "week" | "day">("month");
  const [proj, setProj] = useState("all");
  const [who, setWho] = useState("all");
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);

  const range =
    mode === "month"
      ? {
          start: startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 }),
          end: endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 }),
        }
      : mode === "week"
        ? {
            start: startOfWeek(cursor, { weekStartsOn: 1 }),
            end: endOfWeek(cursor, { weekStartsOn: 1 }),
          }
        : { start: cursor, end: cursor };
  const days = eachDayOfInterval(range);
  const tasks = state.tasks.filter(
    (t) => (proj === "all" || t.projectId === proj) && (who === "all" || t.assigneeId === who),
  );
  const milestones = state.projects
    .filter((p) => proj === "all" || p.id === proj)
    .flatMap((p) => p.milestones.map((m) => ({ ...m, p })));
  const step = (n: number) =>
    setCursor((c) =>
      mode === "month" ? addMonths(c, n) : addDays(c, n * (mode === "week" ? 7 : 1)),
    );

  const selectedIso = selectedDate ? formatISO(selectedDate, { representation: "date" }) : null;
  const selectedDayTasks = selectedIso ? tasks.filter((t) => t.dueDate === selectedIso) : [];
  const selectedDayMilestones = selectedIso ? milestones.filter((m) => m.date === selectedIso) : [];

  return (
    <div>
      <PageHeader
        title="Calendar"
        actions={
          <>
            <Select value={proj} onValueChange={setProj}>
              <SelectTrigger className="h-9 w-40" aria-label="Project filter">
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
            <Select value={who} onValueChange={setWho}>
              <SelectTrigger className="h-9 w-40" aria-label="Assignee filter">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Everyone</SelectItem>
                {state.members.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="sm" onClick={() => ui.setCreateTaskOpen({})}>
              <Plus className="size-4" />
              Task
            </Button>
          </>
        }
      />
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            className="size-8"
            aria-label="Previous"
            onClick={() => step(-1)}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button variant="outline" size="sm" className="h-8" onClick={() => setCursor(new Date())}>
            Today
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-8"
            aria-label="Next"
            onClick={() => step(1)}
          >
            <ChevronRight className="size-4" />
          </Button>
          <h2 className="ml-2 text-sm font-semibold">
            {format(cursor, mode === "day" ? "EEEE, MMMM d, yyyy" : "MMMM yyyy")}
          </h2>
        </div>
        <div className="flex gap-0.5 rounded-lg bg-muted p-0.5">
          {(["month", "week", "day"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs capitalize",
                mode === m ? "bg-card font-medium shadow-card" : "text-muted-foreground",
              )}
            >
              {m}
            </button>
          ))}
        </div>
      </div>
      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
        {mode !== "day" && (
          <div className="grid grid-cols-7 border-b bg-muted/40">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d} className="px-2 py-1.5 text-[11px] font-medium text-muted-foreground">
                {d}
              </div>
            ))}
          </div>
        )}
        <div className={cn("grid", mode === "day" ? "grid-cols-1" : "grid-cols-7")}>
          {days.map((day) => {
            const iso = formatISO(day, { representation: "date" });
            const dt = tasks.filter((t) => t.dueDate === iso);
            const dm = milestones.filter((m) => m.date === iso);
            const isSelected = selectedDate ? isSameDay(day, selectedDate) : false;

            return (
              <div
                key={iso}
                onClick={() => setSelectedDate(day)}
                className={cn(
                  "group relative border-b border-r p-1.5 cursor-pointer transition-colors hover:bg-accent/40",
                  mode === "month" ? "min-h-24" : "min-h-64",
                  mode === "month" && !isSameMonth(day, cursor) && "bg-muted/30 text-muted-foreground/80",
                  isSelected && "ring-2 ring-primary ring-inset bg-accent/30",
                )}
              >
                <div className="mb-1 flex items-center justify-between">
                  <span
                    className={cn(
                      "flex size-6 items-center justify-center rounded-full text-xs transition-colors",
                      isToday(day)
                        ? "bg-primary font-semibold text-primary-foreground"
                        : "group-hover:font-semibold",
                    )}
                  >
                    {format(day, "d")}
                  </span>
                  <button
                    aria-label={`Add task on ${iso}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      ui.setCreateTaskOpen({ dueDate: iso });
                    }}
                    className="rounded p-0.5 text-muted-foreground opacity-0 hover:bg-muted group-hover:opacity-100 focus:opacity-100"
                  >
                    <Plus className="size-3" />
                  </button>
                </div>
                <div className="space-y-0.5">
                  {dm.map((m) => (
                    <div
                      key={m.id}
                      className="truncate rounded bg-warning-soft px-1.5 py-0.5 text-[10px] font-medium"
                    >
                      ◆ {m.title}
                    </div>
                  ))}
                  {dt.slice(0, mode === "month" ? 3 : 20).map((t) => (
                    <button
                      key={t.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        ui.setOpenTaskId(t.id);
                      }}
                      className={cn(
                        "flex w-full items-center gap-1 truncate rounded px-1.5 py-0.5 text-left text-[11px] hover:bg-muted",
                        t.status === "done" && "text-muted-foreground line-through",
                      )}
                    >
                      <span
                        className={cn(
                          "size-1.5 shrink-0 rounded-full",
                          colorClass(projectById(state, t.projectId)?.color ?? ""),
                        )}
                      />
                      <span className="truncate">{t.title}</span>
                    </button>
                  ))}
                  {mode === "month" && dt.length > 3 && (
                    <p className="px-1.5 text-[10px] text-muted-foreground font-medium">
                      +{dt.length - 3} more
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Date Details Popup Dialog */}
      <Dialog open={!!selectedDate} onOpenChange={(open) => !open && setSelectedDate(null)}>
        <DialogContent className="max-w-lg p-0 overflow-hidden rounded-2xl bg-card">
          <DialogHeader className="p-5 border-b bg-muted/20">
            <div className="flex items-center justify-between gap-3 pr-6">
              <div className="flex items-center gap-2.5">
                <div className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <CalendarIcon className="size-4.5" />
                </div>
                <div>
                  <DialogTitle className="text-base font-semibold leading-tight">
                    {selectedDate ? format(selectedDate, "EEEE, MMMM d, yyyy") : ""}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                    {selectedDayTasks.length} task{selectedDayTasks.length === 1 ? "" : "s"}
                    {selectedDayMilestones.length > 0
                      ? ` · ${selectedDayMilestones.length} milestone${selectedDayMilestones.length === 1 ? "" : "s"}`
                      : ""}
                  </DialogDescription>
                </div>
              </div>
              {selectedIso && (
                <Button
                  size="sm"
                  className="h-8 gap-1 text-xs"
                  onClick={() => {
                    ui.setCreateTaskOpen({ dueDate: selectedIso });
                    setSelectedDate(null);
                  }}
                >
                  <Plus className="size-3.5" />
                  Add task
                </Button>
              )}
            </div>
          </DialogHeader>

          <div className="p-5 max-h-[60vh] overflow-y-auto space-y-4">
            {/* Milestones on this day */}
            {selectedDayMilestones.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Milestones
                </h4>
                <div className="space-y-1.5">
                  {selectedDayMilestones.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded-xl border border-amber-200/50 dark:border-amber-800/50 bg-amber-50/50 dark:bg-amber-950/20 px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <Flag className="size-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span className="font-medium text-amber-900 dark:text-amber-200">
                          {m.title}
                        </span>
                      </div>
                      <span className="text-[11px] text-amber-700/80 dark:text-amber-300/80">
                        {m.p.name}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Tasks on this day */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Tasks Scheduled
              </h4>
              {selectedDayTasks.length === 0 ? (
                <div className="rounded-xl border border-dashed py-8 text-center text-xs text-muted-foreground">
                  No tasks due on this date.
                </div>
              ) : (
                <div className="space-y-2">
                  {selectedDayTasks.map((t) => {
                    const prj = projectById(state, t.projectId);
                    const assignee = memberById(state, t.assigneeId);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setSelectedDate(null);
                          ui.setOpenTaskId(t.id);
                        }}
                        className="flex w-full items-center justify-between gap-3 rounded-xl border bg-card p-3 text-left transition-all hover:bg-muted/50 hover:shadow-sm"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={cn(
                                "size-2 shrink-0 rounded-full",
                                colorClass(prj?.color ?? ""),
                              )}
                            />
                            <p
                              className={cn(
                                "truncate text-xs font-medium text-foreground",
                                t.status === "done" && "line-through text-muted-foreground",
                              )}
                            >
                              {t.title}
                            </p>
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                            {prj && <span className="truncate">{prj.name}</span>}
                            {assignee && (
                              <span className="flex items-center gap-1">
                                <span>•</span>
                                <User className="size-3" />
                                <span>{assignee.name}</span>
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <PriorityPill priority={t.priority} />
                          <StatusPill status={t.status} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
