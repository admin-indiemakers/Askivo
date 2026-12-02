import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { MoreHorizontal, Plus, Share2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useActions, useStore } from "@/lib/store";
import { memberById, projectStats } from "@/lib/selectors";
import { PROJECT_STATUSES, type Project } from "@/lib/types";
import { AvatarStack, Bar, HealthBadge, ProjectStatusPill, colorClass, getProjectIcon } from "./bits";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { resolveProjectPermissions } from "@/lib/workspace-settings";
import { useWorkspaceSettings } from "@/lib/workspace-settings-hook";

function isImageIcon(icon: string | null): icon is string {
  return Boolean(
    icon &&
      (icon.startsWith("http://") ||
        icon.startsWith("https://") ||
        icon.startsWith("data:")),
  );
}

export function ProjectCard({
  project,
  className,
  compact = false,
}: {
  project: Project;
  className?: string;
  compact?: boolean;
}) {
  const { state, ui } = useStore();
  const { updateProject, deleteProject } = useActions();
  const { settings } = useWorkspaceSettings();
  const projPerms = resolveProjectPermissions(settings, state.myRole, state.meId);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const s = projectStats(project, state.tasks);
  const members = project.memberIds.map((id) => memberById(state, id)!).filter(Boolean);
  const progressPercent = project.status === "completed" ? 100 : s.progress;
  const icon = getProjectIcon(project);
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [icon]);
  const isImg = !imgFailed && isImageIcon(icon);

  return (
    <>
    <Link
      to="/projects/$projectId"
      params={{ projectId: project.id }}
      className={cn(
        "group flex flex-col rounded-[20px] border border-[#E9E4DC] bg-gradient-to-br from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7] shadow-[0_3px_12px_rgba(0,0,0,0.04)] transition-all hover:-translate-y-0.5 hover:shadow-md hover:border-[#008080]/40 cursor-pointer w-full min-w-0 max-w-full",
        compact ? "p-3" : "p-4 sm:p-5",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-2 flex-1">
          <span
            className={cn(
              "flex shrink-0 items-center justify-center font-bold shadow-2xs overflow-hidden",
              compact ? "size-6.5 rounded-md text-[11px]" : "size-8 sm:size-8.5 rounded-xl text-sm",
              isImg ? "bg-white p-0.5 border border-[#E9E4DC]" : colorClass(project.color),
            )}
          >
            {isImg ? (
              <img
                src={icon}
                alt=""
                onError={() => setImgFailed(true)}
                className="size-full rounded-full object-cover"
              />
            ) : icon ? (
              <span className="text-sm select-none leading-none">{icon}</span>
            ) : (
              project.name[0]
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p
              className={cn(
                "truncate font-bold text-[#171717] group-hover:text-[#008080] transition-colors leading-snug",
                compact ? "text-xs" : "text-sm",
              )}
              title={project.name}
            >
              {project.name}
            </p>
            {!compact && (
              <p className="truncate text-[11px] text-[#6B7280]">
                by {memberById(state, project.ownerId)?.name.split(" ")[0]}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0" onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>
          {!compact && (
            <ProjectStatusPill
              status={project.status}
            />
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Project actions"
                className="flex size-7.5 sm:size-7 items-center justify-center rounded-full text-[#9CA3AF] hover:text-[#171717] hover:bg-[#EFEAE1] transition-colors cursor-pointer"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
              >
                <MoreHorizontal className="size-4 sm:size-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44 bg-white border border-[#E9E4DC] rounded-xl shadow-lg p-1 z-50">
              {projPerms.edit && PROJECT_STATUSES.map((st) => (
                <DropdownMenuItem
                  key={st.id}
                  className="text-xs cursor-pointer rounded-lg hover:bg-[#FAF6EE]"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateProject(project.id, { status: st.id });
                    toast.success(`Marked as ${st.label}`);
                  }}
                >
                  Set status: {st.label}
                </DropdownMenuItem>
              ))}
              <DropdownMenuItem
                className="text-xs cursor-pointer rounded-lg hover:bg-[#FAF6EE] text-[#008080]"
                onClick={(e) => {
                  e.stopPropagation();
                  ui.setCreateTaskOpen({ projectId: project.id });
                }}
              >
                <Plus className="size-3.5 mr-1.5" />
                Add task
              </DropdownMenuItem>
              <DropdownMenuItem
                className="text-xs cursor-pointer rounded-lg hover:bg-[#FAF6EE]"
                onClick={(e) => {
                  e.stopPropagation();
                  const url = `${window.location.origin}/projects/${project.id}`;
                  navigator.clipboard?.writeText(url);
                  toast.success("Project link copied");
                }}
              >
                <Share2 className="size-3.5 mr-1.5" />
                Copy link
              </DropdownMenuItem>
              {projPerms.delete && (
                <>
                  <DropdownMenuSeparator className="my-1 bg-[#E9E4DC]" />
                  <DropdownMenuItem
                    className="text-xs cursor-pointer rounded-lg text-rose-600 focus:text-rose-700 focus:bg-rose-50"
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmDeleteOpen(true);
                    }}
                  >
                    <Trash2 className="size-3.5 mr-1.5" />
                    Delete project
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <p
        className={cn(
          "text-[#6B7280] leading-relaxed line-clamp-2",
          compact ? "mt-1.5 min-h-0 text-[11px]" : "mt-3 min-h-8 text-xs",
        )}
      >
        {project.description || "No project description provided."}
      </p>

      <div className={cn("flex items-baseline justify-between", compact ? "mt-2" : "mt-4")}>
        <span
          className={cn(
            "font-bold text-[#171717] tabular-nums",
            compact ? "text-xs" : "text-base sm:text-lg",
          )}
        >
          {progressPercent}%
        </span>
        <span className={cn("text-[#6B7280] font-medium", compact ? "text-[10px]" : "text-[11px]")}>
          {project.status === "completed" ? "Completed" : `${s.done}/${s.total} tasks`}
        </span>
      </div>

      <Bar value={progressPercent} tone={project.color} className="mt-1 bg-[#FFFFFF] border border-[#E9E4DC]/80" />

      <div className={cn("flex items-center justify-between gap-1.5", compact ? "mt-2" : "mt-3.5 sm:mt-4")}>
        <AvatarStack members={members} max={compact ? 2 : 3} />
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 flex-wrap justify-end">
          {project.priority === "urgent" && (
            <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
              Urgent
            </span>
          )}
          {project.priority === "high" && (
            <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
              High
            </span>
          )}
          {!compact && project.priority !== "urgent" && project.priority !== "high" && (
            <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-stone-50 text-stone-600 border border-stone-200 capitalize">
              {project.priority}
            </span>
          )}
          <HealthBadge value={s.health} />
        </div>
      </div>

      <p
        className={cn(
          "border-t border-[#E9E4DC]/80 text-[#6B7280]",
          compact ? "mt-2 pt-1.5 text-[10px]" : "mt-3.5 pt-2.5 text-[11px]",
        )}
      >
        {format(parseISO(project.startDate), "MMM d")} →{" "}
        <span className="font-semibold text-[#171717]">
          {format(parseISO(project.deadline), "MMM d, yyyy")}
        </span>
      </p>
    </Link>
    <Dialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
      <DialogContent className="max-w-sm rounded-[24px] border-[#EAE4D9] bg-[#FAF8F5]">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-[#171717]">
            Delete project “{project.name}”?
          </DialogTitle>
          <DialogDescription className="text-xs text-[#6B7280]">
            This will permanently delete the project and its tasks. This action cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setConfirmDeleteOpen(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            className="bg-rose-600 hover:bg-rose-700 text-white"
            onClick={() => {
              deleteProject(project.id);
              setConfirmDeleteOpen(false);
              toast.success(`Deleted project “${project.name}”`);
            }}
          >
            Delete project
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}

export function ProjectRow({ project }: { project: Project }) {
  const { state } = useStore();
  const s = projectStats(project, state.tasks);
  const rawMembers = project.memberIds.map((id) => memberById(state, id)!).filter(Boolean);
  const members = rawMembers.length > 0 ? rawMembers : [memberById(state, project.ownerId)!].filter(Boolean);
  const progressPercent = project.status === "completed" ? 100 : s.progress;
  const icon = getProjectIcon(project);
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [icon]);
  const isImg = !imgFailed && isImageIcon(icon);

  return (
    <Link
      to="/projects/$projectId"
      params={{ projectId: project.id }}
      className="group block md:grid md:grid-cols-[minmax(200px,2.5fr)_1fr_130px_90px_100px] items-center gap-3 px-3.5 sm:px-4 py-3 md:py-0 md:h-[48px] md:min-h-[48px] bg-white/70 md:bg-transparent hover:bg-[#FFFFFF] active:bg-[#FFFFFF] transition-all rounded-2xl md:rounded-none my-2 md:my-0 shadow-2xs md:shadow-none border border-[#E9E4DC]/70 md:border-0 md:border-b md:border-[#E9E4DC]/80 md:last:border-b-0 cursor-pointer"
    >
      {/* --- MOBILE VIEW (< md): Comprehensive Rich Project Details --- */}
      <div className="md:hidden space-y-2.5">
        {/* Row 1: Logo/Icon + Project Name + Status Pill */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5 flex-1">
            {isImg ? (
              <img
                src={icon}
                alt=""
                onError={() => setImgFailed(true)}
                className="size-6 rounded-full object-cover shrink-0 border border-[#E9E4DC] shadow-2xs"
              />
            ) : icon ? (
              <span className="text-base select-none shrink-0 leading-none">{icon}</span>
            ) : (
              <span className={cn("size-2.5 shrink-0 rounded-full", colorClass(project.color))} />
            )}
            <span className="truncate text-sm font-bold text-[#171717] group-hover:text-[#008080] transition-colors">
              {project.name}
            </span>
          </div>

          <div className="shrink-0">
            <ProjectStatusPill status={project.status} className="text-[11px] py-0.5 px-2 font-semibold" />
          </div>
        </div>

        {/* Row 2: Progress Bar + Progress % and Tasks Completed */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#6B7280] font-medium">
              {project.status === "completed" ? "All tasks completed" : `${s.done}/${s.total} tasks completed`}
            </span>
            <span className="font-bold text-[#171717] tabular-nums">
              {progressPercent}%
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFECE6] border border-[#E9E4DC]/60">
            <div
              className={cn("h-full rounded-full transition-all duration-500", colorClass(project.color))}
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* Row 3: Team Avatars + Health + Due Date */}
        <div className="flex items-center justify-between pt-0.5 text-[11px]">
          <div className="flex items-center gap-2">
            <AvatarStack members={members} max={3} />
            <HealthBadge value={s.health} />
          </div>

          {project.deadline && (
            <span className="text-[11px] font-medium text-[#777777]">
              Due {format(parseISO(project.deadline), "MMM d, yyyy")}
            </span>
          )}
        </div>
      </div>

      {/* --- DESKTOP VIEW (md and up): Clean Tabular Grid Row --- */}
      <span className="hidden md:flex min-w-0 items-center gap-2.5">
        {isImg ? (
          <img src={icon} alt="" className="size-5 rounded-full object-cover shrink-0 border border-[#E9E4DC]" />
        ) : icon ? (
          <span className="text-sm select-none shrink-0 leading-none">{icon}</span>
        ) : (
          <span className={cn("size-2 shrink-0 rounded-full", colorClass(project.color))} />
        )}
        <span className="truncate text-xs sm:text-sm font-semibold text-[#171717] group-hover:text-[#008080] transition-colors">
          {project.name}
        </span>
      </span>
      <span className="hidden md:block">
        <AvatarStack members={members} />
      </span>
      <span className="hidden items-center gap-2 md:flex">
        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-[#EFECE6] dark:bg-stone-800 border border-[#E9E4DC]/50">
          <div
            className={cn("h-full rounded-full transition-all duration-500", colorClass(project.color))}
            style={{ width: `${progressPercent}%` }}
          />
        </div>
        <span className="w-8 text-xs tabular-nums text-[#6B7280] font-medium">{progressPercent}%</span>
      </span>
      <span className="hidden md:block">
        <HealthBadge value={s.health} />
      </span>
      <span className="hidden md:flex justify-end">
        <ProjectStatusPill status={project.status} />
      </span>
    </Link>
  );
}
