import { useState } from "react";
import { format, parseISO, formatDistanceToNow } from "date-fns";
import {
  AtSign,
  Calendar,
  CalendarCheck2,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronDown,
  Copy,
  Flag,
  GitFork,
  Layers,
  MessageSquare,
  MoreHorizontal,
  Paperclip,
  Plus,
  Send,
  Tag,
  Trash2,
  User,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { uid, useActions, useStore } from "@/lib/store";
import { PRIORITIES, STATUSES, type Priority, type Status, type Task } from "@/lib/types";
import { memberById } from "@/lib/selectors";
import { MemberAvatar } from "./bits";
import { cn } from "@/lib/utils";

const STATUS_PILL_STYLES: Record<Status, { bg: string; text: string; dot: string; border: string }> = {
  todo: {
    bg: "bg-sky-50 dark:bg-sky-950/40",
    text: "text-sky-700 dark:text-sky-400",
    dot: "bg-sky-500",
    border: "border-sky-200/80 dark:border-sky-800/60",
  },
  in_progress: {
    bg: "bg-teal-50 dark:bg-teal-950/40",
    text: "text-teal-700 dark:text-teal-400",
    dot: "bg-teal-500",
    border: "border-teal-200/80 dark:border-teal-800/60",
  },
  in_review: {
    bg: "bg-purple-50 dark:bg-purple-950/40",
    text: "text-purple-700 dark:text-purple-400",
    dot: "bg-purple-500",
    border: "border-purple-200/80 dark:border-purple-800/60",
  },
  done: {
    bg: "bg-emerald-50 dark:bg-emerald-950/40",
    text: "text-emerald-700 dark:text-emerald-400",
    dot: "bg-emerald-500",
    border: "border-emerald-200/80 dark:border-emerald-800/60",
  },
  blocked: {
    bg: "bg-rose-50 dark:bg-rose-950/40",
    text: "text-rose-700 dark:text-rose-400",
    dot: "bg-rose-500",
    border: "border-rose-200/80 dark:border-rose-800/60",
  },
};

const PRIORITY_DOT_COLORS: Record<Priority, string> = {
  low: "bg-slate-400",
  medium: "bg-sky-500",
  high: "bg-amber-500",
  urgent: "bg-rose-500",
};

export function TaskDrawer() {
  const { state, ui } = useStore();
  const { updateTask, deleteTask } = useActions();
  const task = state.tasks.find((t) => t.id === ui.openTaskId);
  const [comment, setComment] = useState("");
  const [sub, setSub] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [addingLabel, setAddingLabel] = useState(false);
  const [confirm, setConfirm] = useState(false);

  // Collapsible sections state
  const [openSubtasks, setOpenSubtasks] = useState(true);
  const [openDependsOn, setOpenDependsOn] = useState(true);
  const [openAttachments, setOpenAttachments] = useState(true);
  const [openComments, setOpenComments] = useState(true);

  const close = () => ui.setOpenTaskId(null);
  if (!task) return <Sheet open={false} />;

  const members = state.members;
  const projectTasks = state.tasks.filter(
    (t) => t.projectId === task.projectId && t.id !== task.id,
  );
  const currentProject = state.projects.find((p) => p.id === task.projectId);
  const statusMeta = STATUS_PILL_STYLES[task.status] || STATUS_PILL_STYLES.todo;

  const addComment = () => {
    if (!comment.trim()) return;
    updateTask(
      task.id,
      {
        comments: [
          ...task.comments,
          {
            id: uid("c"),
            authorId: state.meId,
            body: comment.trim(),
            createdAt: new Date().toISOString(),
          },
        ],
      },
      "commented on",
    );
    setComment("");
    toast.success("Comment added");
  };

  const copyTaskLink = () => {
    if (typeof window !== "undefined") {
      void navigator.clipboard.writeText(window.location.href);
      toast.success("Task link copied to clipboard");
    }
  };

  const removeLabel = (labelToRemove: string) => {
    updateTask(task.id, {
      labels: task.labels.filter((l) => l !== labelToRemove),
    });
  };

  const addTag = () => {
    const trimmed = newLabel.trim().toLowerCase();
    if (!trimmed) {
      setAddingLabel(false);
      return;
    }
    if (!task.labels.includes(trimmed)) {
      updateTask(task.id, {
        labels: [...task.labels, trimmed],
      });
    }
    setNewLabel("");
    setAddingLabel(false);
  };

  return (
    <Sheet open={!!task} onOpenChange={(o) => !o && close()}>
      <SheetContent
        className="w-full sm:max-w-[500px] md:max-w-[520px] p-2 sm:p-3 sm:pr-3.5 border-none bg-transparent shadow-none [&>button]:hidden overflow-visible"
      >
        {/* Floating rounded card shell matching design mockup */}
        <div className="relative flex flex-col h-full w-full rounded-[24px] md:rounded-[28px] border border-[#DDD7CB] dark:border-border bg-white dark:bg-card text-[#111111] dark:text-foreground shadow-[0_24px_64px_-16px_rgba(0,0,0,0.2),0_8px_24px_-4px_rgba(0,0,0,0.08),0_1px_3px_rgba(0,0,0,0.06)] overflow-hidden">
          {/* Top-right subtle soft organic aura */}
          <div className="pointer-events-none absolute -top-12 -right-12 size-48 rounded-full bg-gradient-to-br from-emerald-100/35 via-teal-50/20 to-transparent dark:from-emerald-950/20 blur-2xl" />

          {/* Top Header Action Bar */}
          <div className="sticky top-0 z-20 flex items-center justify-between border-b border-[#EFECE5] dark:border-border bg-white/95 dark:bg-card/95 backdrop-blur-xs px-5 py-3">
            {/* Interactive Status Pill with Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={cn(
                    "group inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold border transition-all cursor-pointer shadow-2xs hover:scale-102 active:scale-98",
                    statusMeta.bg,
                    statusMeta.text,
                    statusMeta.border,
                  )}
                >
                  <span className={cn("size-2 rounded-full", statusMeta.dot)} />
                  <span>{STATUSES.find((s) => s.id === task.status)?.label ?? task.status}</span>
                  <ChevronDown className="size-3 opacity-60 transition-transform group-hover:opacity-100" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-40 text-xs">
                {STATUSES.map((s) => (
                  <DropdownMenuItem
                    key={s.id}
                    onClick={() => updateTask(task.id, { status: s.id }, "updated status of")}
                    className={cn(
                      "flex items-center gap-2 cursor-pointer",
                      task.status === s.id && "font-semibold bg-muted",
                    )}
                  >
                    <span
                      className={cn(
                        "size-2 rounded-full",
                        STATUS_PILL_STYLES[s.id]?.dot || "bg-muted-foreground",
                      )}
                    />
                    <span>{s.label}</span>
                    {task.status === s.id && <Check className="ml-auto size-3 text-primary" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Header Right Actions */}
            <div className="flex items-center gap-0.5">
              <Button
                variant="ghost"
                size="icon"
                className="size-8 rounded-full text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                aria-label="Delete task"
                onClick={() => setConfirm(true)}
                title="Delete task"
              >
                <Trash2 className="size-4" />
              </Button>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8 rounded-full text-muted-foreground hover:text-foreground hover:bg-[#F2EFE8] dark:hover:bg-muted cursor-pointer"
                    aria-label="More options"
                  >
                    <MoreHorizontal className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44 text-xs">
                  <DropdownMenuItem onClick={copyTaskLink} className="gap-2 cursor-pointer">
                    <Copy className="size-3.5" />
                    Copy task link
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      const newStatus: Status = task.status === "done" ? "todo" : "done";
                      updateTask(task.id, { status: newStatus }, "updated status of");
                      toast.success(newStatus === "done" ? "Marked as done" : "Marked as to do");
                    }}
                    className="gap-2 cursor-pointer"
                  >
                    <CheckSquare className="size-3.5" />
                    {task.status === "done" ? "Mark incomplete" : "Mark as done"}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => setConfirm(true)}
                    className="gap-2 text-destructive focus:text-destructive cursor-pointer"
                  >
                    <Trash2 className="size-3.5" />
                    Delete task
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                variant="ghost"
                size="icon"
                className="size-8 rounded-full text-muted-foreground hover:text-foreground hover:bg-[#F2EFE8] dark:hover:bg-muted cursor-pointer"
                aria-label="Close"
                onClick={close}
              >
                <X className="size-4" />
              </Button>
            </div>
          </div>

          {/* Scrollable Content Canvas */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
            {/* Title & Description */}
            <div className="space-y-1">
              <SheetTitle className="sr-only">{task.title}</SheetTitle>
              <SheetDescription className="sr-only">Task details</SheetDescription>

              <Input
                aria-label="Task title"
                defaultValue={task.title}
                key={task.id + "t"}
                onBlur={(e) =>
                  e.target.value.trim() &&
                  e.target.value !== task.title &&
                  updateTask(task.id, { title: e.target.value.trim() }, "renamed")
                }
                className="h-auto border-transparent px-0 text-xl font-bold tracking-tight text-foreground shadow-none focus-visible:ring-0 focus-visible:border-transparent rounded-none"
                placeholder="Task title"
              />

              <div className="relative flex items-start gap-2">
                <Textarea
                  aria-label="Description"
                  defaultValue={task.description}
                  key={task.id + "d"}
                  placeholder="Add a description…"
                  rows={2}
                  onBlur={(e) =>
                    e.target.value !== task.description &&
                    updateTask(task.id, { description: e.target.value })
                  }
                  className="min-h-12 border-transparent px-0 text-xs text-muted-foreground placeholder:text-muted-foreground/60 shadow-none focus-visible:ring-0 focus-visible:border-transparent resize-none leading-relaxed flex-1"
                />
                <button
                  type="button"
                  className="p-1 text-muted-foreground/50 hover:text-muted-foreground rounded transition-colors"
                  title="Format or attach"
                >
                  <Paperclip className="size-3.5" />
                </button>
              </div>
            </div>

            {/* Properties Card (Matching Clean Inset Grouped Table from Mockup) */}
            <div className="rounded-2xl border border-[#EBE7DF] dark:border-border/80 bg-[#FAF8F5]/60 dark:bg-card/40 p-2.5 space-y-1">
              {/* Status Row */}
              <div className="grid grid-cols-[115px_1fr] items-center gap-2 py-0.5 px-1 rounded-lg">
                <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <CalendarCheck2 className="size-3.5 text-muted-foreground/80 shrink-0" />
                  Status
                </span>
                <div>
                  <Select
                    value={task.status}
                    onValueChange={(v) =>
                      updateTask(task.id, { status: v as Status }, "updated status of")
                    }
                  >
                    <SelectTrigger className="h-8 rounded-xl border-[#E5E0D8] dark:border-border bg-white dark:bg-card text-xs font-medium shadow-2xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STATUSES.map((s) => (
                        <SelectItem key={s.id} value={s.id} className="text-xs">
                          {s.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Priority Row with Colored Dot */}
              <div className="grid grid-cols-[115px_1fr] items-center gap-2 py-0.5 px-1 rounded-lg">
                <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <Flag className="size-3.5 text-muted-foreground/80 shrink-0" />
                  Priority
                </span>
                <div>
                  <Select
                    value={task.priority}
                    onValueChange={(v) =>
                      updateTask(task.id, { priority: v as Priority }, "changed priority of")
                    }
                  >
                    <SelectTrigger className="h-8 rounded-xl border-[#E5E0D8] dark:border-border bg-white dark:bg-card text-xs font-medium shadow-2xs">
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            "size-2 rounded-full",
                            PRIORITY_DOT_COLORS[task.priority] || "bg-muted-foreground",
                          )}
                        />
                        <span className="capitalize">{task.priority}</span>
                      </div>
                    </SelectTrigger>
                    <SelectContent>
                      {PRIORITIES.map((s) => (
                        <SelectItem key={s.id} value={s.id} className="text-xs">
                          <div className="flex items-center gap-2">
                            <span className={cn("size-2 rounded-full", PRIORITY_DOT_COLORS[s.id])} />
                            <span>{s.label}</span>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Assignee Row with Avatar */}
              <div className="grid grid-cols-[115px_1fr] items-center gap-2 py-0.5 px-1 rounded-lg">
                <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <User className="size-3.5 text-muted-foreground/80 shrink-0" />
                  Assignee
                </span>
                <div>
                  <Select
                    value={task.assigneeId ?? "none"}
                    onValueChange={(v) =>
                      updateTask(task.id, { assigneeId: v === "none" ? null : v }, "reassigned")
                    }
                  >
                    <SelectTrigger className="h-8 rounded-xl border-[#E5E0D8] dark:border-border bg-white dark:bg-card text-xs font-medium shadow-2xs">
                      {task.assigneeId ? (
                        <div className="flex items-center gap-2 min-w-0">
                          <MemberAvatar
                            member={memberById(state, task.assigneeId)}
                            size="xs"
                            className="size-4.5"
                          />
                          <span className="truncate">{memberById(state, task.assigneeId)?.name}</span>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">Unassigned</span>
                      )}
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none" className="text-xs">
                        Unassigned
                      </SelectItem>
                      {members.map((m) => (
                        <SelectItem key={m.id} value={m.id} className="text-xs">
                          <div className="flex items-center gap-2">
                            <MemberAvatar member={m} size="xs" className="size-4.5" />
                            <span>{m.name}</span>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Reporter Row */}
              <div className="grid grid-cols-[115px_1fr] items-center gap-2 py-0.5 px-1 rounded-lg">
                <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <Users className="size-3.5 text-muted-foreground/80 shrink-0" />
                  Reporter
                </span>
                <div className="flex items-center gap-2 px-3 py-1.5 text-xs text-foreground">
                  <MemberAvatar
                    member={memberById(state, task.reporterId)}
                    size="xs"
                    className="size-4.5"
                  />
                  <span className="font-medium">
                    {memberById(state, task.reporterId)?.name || "Workspace member"}
                  </span>
                </div>
              </div>

              {/* Project Row */}
              <div className="grid grid-cols-[115px_1fr] items-center gap-2 py-0.5 px-1 rounded-lg">
                <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <Layers className="size-3.5 text-muted-foreground/80 shrink-0" />
                  Project
                </span>
                <div>
                  <Select
                    value={task.projectId}
                    onValueChange={(v) => updateTask(task.id, { projectId: v }, "moved")}
                  >
                    <SelectTrigger className="h-8 rounded-xl border-[#E5E0D8] dark:border-border bg-white dark:bg-card text-xs font-medium shadow-2xs">
                      <span className="truncate">{currentProject?.name || "Select project"}</span>
                    </SelectTrigger>
                    <SelectContent>
                      {state.projects.map((p) => (
                        <SelectItem key={p.id} value={p.id} className="text-xs">
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Start Date Row */}
              <div className="grid grid-cols-[115px_1fr] items-center gap-2 py-0.5 px-1 rounded-lg">
                <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <Calendar className="size-3.5 text-muted-foreground/80 shrink-0" />
                  Start date
                </span>
                <div className="relative">
                  <Input
                    type="date"
                    className="h-8 rounded-xl border-[#E5E0D8] dark:border-border bg-white dark:bg-card text-xs font-medium shadow-2xs px-2.5"
                    value={task.startDate}
                    onChange={(e) =>
                      e.target.value && updateTask(task.id, { startDate: e.target.value })
                    }
                  />
                </div>
              </div>

              {/* Due Date Row */}
              <div className="grid grid-cols-[115px_1fr] items-center gap-2 py-0.5 px-1 rounded-lg">
                <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <CalendarDays className="size-3.5 text-muted-foreground/80 shrink-0" />
                  Due date
                </span>
                <div className="relative">
                  <Input
                    type="date"
                    className="h-8 rounded-xl border-[#E5E0D8] dark:border-border bg-white dark:bg-card text-xs font-medium shadow-2xs px-2.5"
                    value={task.dueDate}
                    onChange={(e) =>
                      e.target.value &&
                      updateTask(task.id, { dueDate: e.target.value }, "changed due date of")
                    }
                  />
                </div>
              </div>

              {/* Labels Row with Interactive Tag Pills */}
              <div className="grid grid-cols-[115px_1fr] items-center gap-2 py-0.5 px-1 rounded-lg">
                <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <Tag className="size-3.5 text-muted-foreground/80 shrink-0" />
                  Labels
                </span>
                <div className="flex flex-wrap items-center gap-1.5 min-h-8">
                  {task.labels.map((lbl) => (
                    <span
                      key={lbl}
                      className="inline-flex items-center gap-1 rounded-md border border-teal-200/80 bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300 px-2 py-0.5 text-[11px] font-medium"
                    >
                      <span>{lbl}</span>
                      <button
                        type="button"
                        onClick={() => removeLabel(lbl)}
                        className="p-0.5 rounded-full hover:bg-teal-200/60 dark:hover:bg-teal-900 cursor-pointer"
                        title={`Remove label ${lbl}`}
                      >
                        <X className="size-2.5" />
                      </button>
                    </span>
                  ))}

                  {addingLabel ? (
                    <div className="flex items-center gap-1">
                      <Input
                        value={newLabel}
                        onChange={(e) => setNewLabel(e.target.value)}
                        placeholder="Tag name"
                        className="h-6 w-20 text-[11px] px-1.5"
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === "Enter") addTag();
                          if (e.key === "Escape") setAddingLabel(false);
                        }}
                        onBlur={addTag}
                      />
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAddingLabel(true)}
                      className="inline-flex items-center gap-1 rounded-md border border-dashed border-[#DDD7CB] px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors cursor-pointer"
                    >
                      <Plus className="size-3" />
                      <span>Add</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Collapsible Section 1: Subtasks */}
            <div className="rounded-2xl border border-[#EBE7DF] dark:border-border/80 bg-white dark:bg-card/60 shadow-2xs overflow-hidden transition-all">
              <button
                type="button"
                onClick={() => setOpenSubtasks((v) => !v)}
                className="w-full flex items-center justify-between p-3.5 text-left hover:bg-[#FAF8F5]/80 dark:hover:bg-muted/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <CheckSquare className="size-4 text-primary" />
                  <span>Subtasks</span>
                  <span className="ml-1 rounded-full bg-[#EFECE5] dark:bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                    {task.subtasks.filter((s) => s.done).length}/{task.subtasks.length}
                  </span>
                </div>
                <ChevronDown
                  className={cn(
                    "size-4 text-muted-foreground transition-transform duration-200",
                    openSubtasks && "rotate-180",
                  )}
                />
              </button>

              {openSubtasks && (
                <div className="px-3.5 pb-3.5 space-y-2">
                  <div className="space-y-1">
                    {task.subtasks.map((s) => (
                      <label
                        key={s.id}
                        className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-xs hover:bg-[#FAF8F5] dark:hover:bg-muted/50 cursor-pointer transition-colors"
                      >
                        <Checkbox
                          checked={s.done}
                          onCheckedChange={(c) =>
                            updateTask(task.id, {
                              subtasks: task.subtasks.map((x) =>
                                x.id === s.id ? { ...x, done: !!c } : x,
                              ),
                            })
                          }
                          className="size-4 rounded border-[#DDD7CB] data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                        />
                        <span
                          className={cn(
                            "flex-1 font-medium",
                            s.done && "text-muted-foreground line-through font-normal",
                          )}
                        >
                          {s.title}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            updateTask(task.id, {
                              subtasks: task.subtasks.filter((x) => x.id !== s.id),
                            });
                          }}
                          className="opacity-0 group-hover:opacity-100 hover:text-destructive p-1 rounded"
                        >
                          <X className="size-3" />
                        </button>
                      </label>
                    ))}
                  </div>

                  <form
                    className="flex items-center gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!sub.trim()) return;
                      updateTask(task.id, {
                        subtasks: [...task.subtasks, { id: uid("st"), title: sub.trim(), done: false }],
                      });
                      setSub("");
                    }}
                  >
                    <Input
                      value={sub}
                      onChange={(e) => setSub(e.target.value)}
                      placeholder="Add subtask"
                      className="h-8 rounded-xl border-[#E5E0D8] dark:border-border bg-[#FAF8F5]/50 text-xs px-3 focus-visible:bg-white"
                      aria-label="New subtask"
                    />
                    <Button
                      size="icon"
                      variant="outline"
                      type="submit"
                      className="size-8 rounded-xl border-[#E5E0D8] shrink-0"
                    >
                      <Plus className="size-3.5" />
                    </Button>
                  </form>
                </div>
              )}
            </div>

            {/* Collapsible Section 2: Depends On */}
            <div className="rounded-2xl border border-[#EBE7DF] dark:border-border/80 bg-white dark:bg-card/60 shadow-2xs overflow-hidden transition-all">
              <button
                type="button"
                onClick={() => setOpenDependsOn((v) => !v)}
                className="w-full flex items-center justify-between p-3.5 text-left hover:bg-[#FAF8F5]/80 dark:hover:bg-muted/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <GitFork className="size-4 text-primary" />
                  <span>Depends On</span>
                  {task.dependsOn.length > 0 && (
                    <span className="ml-1 rounded-full bg-[#EFECE5] dark:bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                      {task.dependsOn.length}
                    </span>
                  )}
                </div>
                <ChevronDown
                  className={cn(
                    "size-4 text-muted-foreground transition-transform duration-200",
                    openDependsOn && "rotate-180",
                  )}
                />
              </button>

              {openDependsOn && (
                <div className="px-3.5 pb-3.5 space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {task.dependsOn.map((id) => {
                      const dep = state.tasks.find((t) => t.id === id);
                      return (
                        dep && (
                          <span
                            key={id}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E0D8] bg-[#FAF8F5] px-2.5 py-1 text-xs font-medium text-foreground"
                          >
                            <span className="truncate max-w-[180px]">{dep.title}</span>
                            <button
                              type="button"
                              aria-label="Remove dependency"
                              onClick={() =>
                                updateTask(task.id, {
                                  dependsOn: task.dependsOn.filter((x) => x !== id),
                                })
                              }
                              className="text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                              <X className="size-3" />
                            </button>
                          </span>
                        )
                      );
                    })}

                    <Select
                      value=""
                      onValueChange={(v) =>
                        updateTask(
                          task.id,
                          { dependsOn: [...task.dependsOn, v] },
                          "added a dependency to",
                        )
                      }
                    >
                      <SelectTrigger className="h-7 w-auto min-w-[140px] rounded-lg border-[#E5E0D8] bg-[#FAF8F5]/50 text-xs px-2.5">
                        <SelectValue placeholder="+ Add dependency" />
                      </SelectTrigger>
                      <SelectContent>
                        {projectTasks
                          .filter((t) => !task.dependsOn.includes(t.id))
                          .map((t) => (
                            <SelectItem key={t.id} value={t.id} className="text-xs">
                              {t.title}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}
            </div>

            {/* Collapsible Section 3: Connected Files */}
            <div className="rounded-2xl border border-[#EBE7DF] dark:border-border/80 bg-white dark:bg-card/60 shadow-2xs overflow-hidden transition-all">
              <button
                type="button"
                onClick={() => setOpenAttachments((v) => !v)}
                className="w-full flex items-center justify-between p-3.5 text-left hover:bg-[#FAF8F5]/80 dark:hover:bg-muted/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <Paperclip className="size-4 text-primary" />
                  <span>Connected Files</span>
                  {(task.docIds?.length ?? 0) > 0 && (
                    <span className="ml-1 rounded-full bg-[#EFECE5] dark:bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                      {task.docIds!.length}
                    </span>
                  )}
                </div>
                <ChevronDown
                  className={cn(
                    "size-4 text-muted-foreground transition-transform duration-200",
                    openAttachments && "rotate-180",
                  )}
                />
              </button>

              {openAttachments && (
                <div className="px-3.5 pb-3.5 space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {(task.docIds ?? []).map((docId) => {
                      const doc = state.docs.find((d) => d.id === docId);
                      return (
                        doc && (
                          <span
                            key={docId}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E0D8] bg-[#FAF8F5] px-2.5 py-1 text-xs font-medium text-foreground"
                          >
                            <Paperclip className="size-3 text-muted-foreground shrink-0" />
                            <span className="truncate max-w-[200px]">{doc.fileName || doc.title}</span>
                            <button
                              type="button"
                              aria-label="Unlink file"
                              onClick={() =>
                                updateTask(task.id, {
                                  docIds: (task.docIds ?? []).filter((x) => x !== docId),
                                })
                              }
                              className="text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                              <X className="size-3" />
                            </button>
                          </span>
                        )
                      );
                    })}

                    <Select
                      value=""
                      onValueChange={(docId) =>
                        updateTask(
                          task.id,
                          { docIds: [...(task.docIds ?? []), docId] },
                          "linked a file to",
                        )
                      }
                    >
                      <SelectTrigger className="h-7 w-auto min-w-[160px] rounded-lg border-[#E5E0D8] bg-[#FAF8F5]/50 text-xs px-2.5">
                        <SelectValue placeholder="+ Link existing file" />
                      </SelectTrigger>
                      <SelectContent>
                        {state.docs
                          .filter(
                            (d) =>
                              (d.projectId === task.projectId || !d.projectId) &&
                              !(task.docIds ?? []).includes(d.id),
                          )
                          .map((d) => (
                            <SelectItem key={d.id} value={d.id} className="text-xs">
                              {d.fileName || d.title}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}
            </div>

            {/* Collapsible Section 4: Comments */}
            <div className="rounded-2xl border border-[#EBE7DF] dark:border-border/80 bg-white dark:bg-card/60 shadow-2xs overflow-hidden transition-all">
              <button
                type="button"
                onClick={() => setOpenComments((v) => !v)}
                className="w-full flex items-center justify-between p-3.5 text-left hover:bg-[#FAF8F5]/80 dark:hover:bg-muted/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <MessageSquare className="size-4 text-primary" />
                  <span>Comments</span>
                  {task.comments.length > 0 && (
                    <span className="ml-1 rounded-full bg-[#EFECE5] dark:bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                      {task.comments.length}
                    </span>
                  )}
                </div>
                <ChevronDown
                  className={cn(
                    "size-4 text-muted-foreground transition-transform duration-200",
                    openComments && "rotate-180",
                  )}
                />
              </button>

              {openComments && (
                <div className="px-3.5 pb-3.5 space-y-3">
                  {task.comments.length === 0 ? (
                    <p className="text-xs text-muted-foreground px-0.5">No comments yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {task.comments.map((c) => (
                        <div key={c.id} className="flex gap-2.5">
                          <MemberAvatar member={memberById(state, c.authorId)} size="sm" />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs">
                              <span className="font-semibold text-foreground">
                                {memberById(state, c.authorId)?.name}
                              </span>{" "}
                              <span className="text-muted-foreground text-[11px]">
                                {formatDistanceToNow(new Date(c.createdAt), { addSuffix: true })}
                              </span>
                            </p>
                            <p className="mt-0.5 text-xs text-foreground leading-relaxed">
                              {c.body.split(/(@\w+)/).map((part, i) =>
                                part.startsWith("@") ? (
                                  <span key={i} className="font-semibold text-primary">
                                    {part}
                                  </span>
                                ) : (
                                  part
                                ),
                              )}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Modern Comment Composer with Bottom Action Bar */}
                  <div className="rounded-2xl border border-[#E5E0D8] dark:border-border bg-[#FAF8F5]/60 focus-within:bg-white dark:focus-within:bg-card focus-within:border-primary transition-all p-2.5">
                    <Textarea
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Write a comment… use @name to mention"
                      className="min-h-12 border-none bg-transparent p-0 text-xs text-foreground placeholder:text-muted-foreground/70 focus-visible:ring-0 resize-none leading-relaxed"
                      aria-label="New comment"
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                          e.preventDefault();
                          addComment();
                        }
                      }}
                    />

                    <div className="flex items-center justify-between pt-1 mt-1 border-t border-[#F0ECE1] dark:border-border/60">
                      <button
                        type="button"
                        onClick={() => setComment((prev) => `${prev}@`)}
                        className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-[#EFECE5] dark:hover:bg-muted transition-colors cursor-pointer"
                        title="Mention someone"
                      >
                        <AtSign className="size-3.5" />
                      </button>

                      <Button
                        size="icon"
                        onClick={addComment}
                        disabled={!comment.trim()}
                        className="size-7.5 rounded-full bg-[#008080] hover:bg-[#007070] text-white shadow-2xs transition-transform active:scale-95 cursor-pointer disabled:opacity-40"
                        title="Send comment"
                      >
                        <Send className="size-3.5 stroke-[2.2]" />
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Footer Creation Date Info */}
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground pt-1 pb-2 px-1">
              <Calendar className="size-3" />
              <span>Created {format(parseISO(task.createdAt), "MMM d, yyyy")}</span>
            </div>
          </div>
        </div>

        {/* Delete Confirmation Alert */}
        <AlertDialog open={confirm} onOpenChange={setConfirm}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this task?</AlertDialogTitle>
              <AlertDialogDescription>
                “{task.title}” will be permanently removed from this project.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  deleteTask(task.id);
                  close();
                  toast.success("Task deleted");
                }}
                className="bg-destructive hover:bg-destructive/90"
              >
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SheetContent>
    </Sheet>
  );
}
