import { cn } from "@/lib/utils";
import type { Health, Member, Priority, ProjectStatus, Status } from "@/lib/types";
import { format, parseISO } from "date-fns";
import { daysUntil } from "@/lib/selectors";

const colorBg: Record<string, string> = {
  primary: "bg-[#008080] text-white",
  "chart-1": "bg-[#10B981] text-white",
  "chart-2": "bg-[#EC4899] text-white",
  "chart-3": "bg-[#F59E0B] text-white",
  "chart-4": "bg-[#3B82F6] text-white",
  "chart-5": "bg-[#8B5CF6] text-white",
  teal: "bg-[#008080] text-white",
  emerald: "bg-[#10B981] text-white",
  pink: "bg-[#EC4899] text-white",
  rose: "bg-[#F43F5E] text-white",
  amber: "bg-[#F59E0B] text-white",
  blue: "bg-[#3B82F6] text-white",
  purple: "bg-[#8B5CF6] text-white",
};
export const colorClass = (c?: string) => {
  if (!c) return "bg-[#008080] text-white";
  const base = c.split("|")[0];
  return (base && colorBg[base]) ? colorBg[base] : "bg-[#008080] text-white";
};

export function getProjectIcon(project: { name: string; color?: string; icon?: string }): string | null {
  if (project.icon) return project.icon;
  if (project.color && project.color.includes("|")) {
    const icon = project.color.split("|").slice(1).join("|");
    if (icon) return icon;
  }
  const match = project.name.match(/^(\p{Extended_Pictographic}|\p{Emoji_Presentation})/u);
  if (match) return match[0];
  return null;
}

export function MemberAvatar({
  member,
  size = "sm",
  className,
}: {
  member?: Member | undefined;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}) {
  const s = {
    xs: "size-5 text-[9px]",
    sm: "size-6 text-[10px]",
    md: "size-8 text-xs",
    lg: "size-11 text-sm",
  }[size];
  if (!member)
    return (
      <span
        className={cn(
          "inline-flex items-center justify-center rounded-full border border-dashed border-[#E9E4DC] bg-[#F5F2ED] text-[#6B7280]",
          s,
          className,
        )}
      >
        ?
      </span>
    );
  const initials = member.initials || (member.name ? member.name.split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 2) : "?");
  return (
    <span
      title={member.name}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ring-2 ring-white dark:ring-stone-900 shadow-2xs",
        colorClass(member.color),
        s,
        className,
      )}
    >
      {initials}
    </span>
  );
}

export function AvatarStack({ members, max = 4 }: { members: Member[]; max?: number }) {
  return (
    <div className="flex -space-x-1.5 items-center">
      {members.slice(0, max).map((m) => (
        <MemberAvatar key={m.id} member={m} />
      ))}
      {members.length > max && (
        <span className="inline-flex size-6 items-center justify-center rounded-full bg-[#F5F2ED] text-[10px] font-medium text-[#6B7280] ring-2 ring-white dark:ring-stone-900">
          +{members.length - max}
        </span>
      )}
    </div>
  );
}

const statusStyle: Record<Status, string> = {
  backlog: "bg-muted text-muted-foreground",
  todo: "bg-info-soft text-chart-1",
  in_progress: "bg-primary-soft text-accent-foreground",
  in_review: "bg-warning-soft text-foreground",
  done: "bg-success-soft text-success",
};
const statusLabel: Record<Status, string> = {
  backlog: "Backlog",
  todo: "To Do",
  in_progress: "In Progress",
  in_review: "In Review",
  done: "Done",
};
export function StatusPill({ status }: { status: Status }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium",
        statusStyle[status],
      )}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {statusLabel[status]}
    </span>
  );
}

const prioDot: Record<Priority, string> = {
  low: "bg-muted-foreground/50",
  medium: "bg-chart-1",
  high: "bg-warning",
  urgent: "bg-destructive",
};
export function PriorityPill({ priority }: { priority: Priority }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs capitalize text-foreground">
      <span className={cn("size-2 rounded-sm", prioDot[priority])} />
      {priority}
    </span>
  );
}

const pStatus: Record<ProjectStatus, [string, string]> = {
  planning: ["Planning", "bg-[#EBF5FB] text-[#2874A6] border border-[#D4E6F1]"],
  in_progress: ["In Progress", "bg-[#E8F8F5] text-[#117864] border border-[#D1F2EB]"],
  completed: ["Completed", "bg-[#EAFAF1] text-[#1E8449] border border-[#D5F5E3]"],
  at_risk: ["At Risk", "bg-[#FDEDEC] text-[#B03A2E] border border-[#FADBD8]"],
};
export function ProjectStatusPill({ status, className }: { status: ProjectStatus; className?: string }) {
  const [l, c] = pStatus[status] ?? ["Planning", "bg-[#EBF5FB] text-[#2874A6] border border-[#D4E6F1]"];
  return (
    <span
      className={cn(
        "inline-flex whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium",
        c,
        className,
      )}
    >
      {l}
    </span>
  );
}

const health: Record<Health, [string, string]> = {
  on_track: ["On track", "bg-[#10B981]"],
  at_risk: ["At risk", "bg-[#F59E0B]"],
  off_track: ["Off track", "bg-[#F43F5E]"],
};
export function HealthBadge({ value }: { value: Health }) {
  const [l, c] = health[value] ?? ["On track", "bg-[#10B981]"];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-[#6B7280] font-medium">
      <span className={cn("size-2 rounded-full shrink-0", c)} />
      {l}
    </span>
  );
}

export function Bar({
  value,
  className,
  tone = "primary",
}: {
  value: number;
  className?: string;
  tone?: string;
}) {
  return (
    <div
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-[#EFECE6] dark:bg-stone-800 border border-[#E9E4DC]/60", className)}
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cn("h-full rounded-full transition-all duration-500", colorClass(tone))}
        style={{ width: `${value}%` }}
      />
    </div>
  );
}

export function DueLabel({ date, done }: { date: string; done?: boolean }) {
  const n = daysUntil(date);
  const tone = done
    ? "text-muted-foreground"
    : n < 0
      ? "text-destructive font-medium"
      : n <= 2
        ? "text-warning font-medium"
        : "text-muted-foreground";
  const rel = done
    ? ""
    : n < 0
      ? ` · ${-n}d late`
      : n === 0
        ? " · today"
        : n === 1
          ? " · tomorrow"
          : "";
  return (
    <span className={cn("whitespace-nowrap text-xs", tone)}>
      {format(parseISO(date), "MMM d")}
      {rel}
    </span>
  );
}

export function Panel({
  title,
  action,
  children,
  className,
}: {
  title?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-[20px] border border-[#E9E4DC] bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7] p-5 md:p-6 shadow-[0_3px_12px_rgba(0,0,0,0.04)] overflow-hidden",
        className,
      )}
    >
      {title && (
        <header className="flex items-center justify-between gap-2 border-b border-[#E9E4DC]/70 pb-4 mb-4">
          <h2 className="text-base font-bold text-[#171717] tracking-tight">{title}</h2>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4 pb-1">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171717]">{title}</h1>
        {subtitle && <p className="mt-1 text-xs sm:text-sm text-[#6B7280]">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <span className="mb-3 flex size-10 items-center justify-center rounded-full bg-primary-soft text-primary">
        ✦
      </span>
      <p className="text-sm font-semibold">{title}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
