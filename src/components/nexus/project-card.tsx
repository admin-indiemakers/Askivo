import { Link } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { MoreHorizontal, Plus, Share2 } from "lucide-react";
import { toast } from "sonner";
import { useActions, useStore } from "@/lib/store";
import { memberById, projectStats } from "@/lib/selectors";
import { PROJECT_STATUSES, type Project } from "@/lib/types";
import { AvatarStack, Bar, HealthBadge, ProjectStatusPill, colorClass, getProjectIcon } from "./bits";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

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
  const { updateProject } = useActions();
  const s = projectStats(project, state.tasks);
  const members = project.memberIds.map((id) => memberById(state, id)!).filter(Boolean);
  const progressPercent = project.status === "completed" ? 100 : s.progress;
  const icon = getProjectIcon(project);
  const isImg = icon && (icon.startsWith("http://") || icon.startsWith("https://") || icon.startsWith("data:"));

  return (
    <Link
      to="/projects/$projectId"
      params={{ projectId: project.id }}
      className={cn(
        "group flex flex-col rounded-[20px] border border-[#E9E4DC] bg-gradient-to-br from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7] shadow-[0_3px_12px_rgba(0,0,0,0.04)] transition-all hover:-translate-y-0.5 hover:shadow-md hover:border-[#008080]/40 cursor-pointer",
        compact ? "p-3" : "p-5",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-2 flex-1">
          <span
            className={cn(
              "flex shrink-0 items-center justify-center font-bold shadow-2xs overflow-hidden",
              compact ? "size-6.5 rounded-md text-[11px]" : "size-8.5 rounded-xl text-sm",
              isImg ? "bg-white p-0.5 border border-[#E9E4DC]" : colorClass(project.color),
            )}
          >
            {isImg ? (
              <img src={icon} alt="" className="size-full rounded-full object-cover" />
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
                className="flex size-6 items-center justify-center rounded-full text-[#9CA3AF] hover:text-[#171717] hover:bg-[#EFEAE1] transition-colors cursor-pointer"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
              >
                <MoreHorizontal className="size-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44 bg-white border border-[#E9E4DC] rounded-xl shadow-lg p-1 z-50">
              {PROJECT_STATUSES.map((st) => (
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

      <div className={cn("flex items-center justify-between gap-1", compact ? "mt-2" : "mt-4")}>
        <AvatarStack members={members} max={compact ? 2 : 4} />
        <div className="flex items-center gap-1.5 shrink-0">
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
  );
}

export function ProjectRow({ project }: { project: Project }) {
  const { state } = useStore();
  const s = projectStats(project, state.tasks);
  const rawMembers = project.memberIds.map((id) => memberById(state, id)!).filter(Boolean);
  const members = rawMembers.length > 0 ? rawMembers : [memberById(state, project.ownerId)!].filter(Boolean);
  const progressPercent = project.status === "completed" ? 100 : s.progress;
  const icon = getProjectIcon(project);
  const isImg = icon && (icon.startsWith("http://") || icon.startsWith("https://") || icon.startsWith("data:"));

  return (
    <Link
      to="/projects/$projectId"
      params={{ projectId: project.id }}
      className="grid grid-cols-[minmax(180px,2fr)_auto] md:grid-cols-[minmax(180px,2fr)_1fr_120px_90px_100px] items-center gap-3 border-b border-[#E9E4DC]/60 last:border-0 px-4 h-[44px] min-h-[44px] hover:bg-[#FFFFFF]/70 transition-colors"
    >
      <span className="flex min-w-0 items-center gap-2.5">
        {isImg ? (
          <img src={icon} alt="" className="size-4.5 rounded-full object-cover shrink-0 border border-[#E9E4DC]" />
        ) : icon ? (
          <span className="text-sm select-none shrink-0">{icon}</span>
        ) : (
          <span className={cn("size-2 shrink-0 rounded-full", colorClass(project.color))} />
        )}
        <span className="truncate text-xs sm:text-sm font-semibold text-[#171717]">{project.name}</span>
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
      <ProjectStatusPill status={project.status} />
    </Link>
  );
}
