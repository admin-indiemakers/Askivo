import { ChevronLeft, ChevronRight, Mail, Phone, Clock, CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import type {
  CrmActivityType,
  CrmCompanyStatus,
  CrmContactStatus,
  CrmDealStage,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const AVATAR_TONES = [
  "bg-indigo-500 text-white",
  "bg-emerald-500 text-white",
  "bg-sky-500 text-white",
  "bg-teal-500 text-white",
  "bg-amber-500 text-white",
  "bg-violet-500 text-white",
  "bg-rose-500 text-white",
];

function toneIndex(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return Math.abs(hash) % AVATAR_TONES.length;
}

export function CompanyAvatar({ name, className }: { name: string; className?: string }) {
  const letter = (name.trim()[0] ?? "C").toUpperCase();
  const tone = AVATAR_TONES[toneIndex(name)] ?? AVATAR_TONES[0];
  return (
    <span
      className={cn(
        "inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold",
        tone,
        className,
      )}
    >
      {letter}
    </span>
  );
}

export function ContactAvatar({ name, className }: { name: string; className?: string }) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const initials =
    parts.length >= 2
      ? `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase()
      : (name.trim().slice(0, 2) || "CT").toUpperCase();
  const tone = AVATAR_TONES[toneIndex(name)] ?? AVATAR_TONES[0];
  return (
    <span
      className={cn(
        "inline-flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold",
        tone,
        className,
      )}
    >
      {initials}
    </span>
  );
}

export function CrmKpiCard({
  label,
  value,
  badge,
  sub,
}: {
  label: string;
  value: string | number;
  badge?: string | undefined;
  sub?: string | undefined;
}) {
  return (
    <div className="rounded-2xl border border-[#E8E3D8] bg-white px-4 py-3.5 shadow-card dark:border-border dark:bg-card">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="mt-1.5 flex items-baseline gap-2">
        <span className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
          {value}
        </span>
        {badge && (
          <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
            {badge}
          </span>
        )}
      </div>
      {sub && <p className="mt-1 text-[11px] text-muted-foreground">{sub}</p>}
    </div>
  );
}

const DEAL_STAGE_STYLE: Record<CrmDealStage, [string, string]> = {
  new_lead: ["New Lead", "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300"],
  in_progress: ["In Progress", "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"],
  proposal: ["Proposal", "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300"],
  closed_won: [
    "Closed Won",
    "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  ],
  closed_lost: ["Closed Lost", "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"],
};

export function DealStagePill({ stage }: { stage: CrmDealStage }) {
  const [label, cls] = DEAL_STAGE_STYLE[stage];
  return (
    <span
      className={cn(
        "inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium",
        cls,
      )}
    >
      {label}
    </span>
  );
}

const COMPANY_STATUS_STYLE: Record<CrmCompanyStatus, [string, string]> = {
  new_lead: ["New Lead", "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300"],
  in_progress: ["In Progress", "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"],
  proposal: ["Proposal", "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300"],
  onboarding: ["Onboarding", "bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300"],
  closed_won: [
    "Closed Won",
    "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  ],
  onboarded: [
    "Onboarded",
    "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  ],
};

export function CompanyStatusPill({ status }: { status: CrmCompanyStatus }) {
  const [label, cls] = COMPANY_STATUS_STYLE[status];
  return (
    <span
      className={cn(
        "inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium",
        cls,
      )}
    >
      {label}
    </span>
  );
}

const CONTACT_STATUS_STYLE: Record<CrmContactStatus, [string, string]> = {
  active: ["Active", "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"],
  nurturing: ["Nurturing", "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300"],
  customer: [
    "Customer",
    "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  ],
  inactive: ["Inactive", "bg-muted text-muted-foreground"],
};

export function ContactStatusPill({ status }: { status: CrmContactStatus }) {
  const [label, cls] = CONTACT_STATUS_STYLE[status];
  return (
    <span
      className={cn(
        "inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium",
        cls,
      )}
    >
      {label}
    </span>
  );
}

export const ACTIVITY_TYPE_META: Record<
  CrmActivityType,
  { label: string; icon: typeof Phone; iconBox: string; pill: string; chartColor: string }
> = {
  call: {
    label: "Call",
    icon: Phone,
    iconBox: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400",
    pill: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
    chartColor: "#10b981",
  },
  meeting: {
    label: "Meeting",
    icon: CalendarDays,
    iconBox: "bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400",
    pill: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
    chartColor: "#3b82f6",
  },
  email: {
    label: "Email",
    icon: Mail,
    iconBox: "bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400",
    pill: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300",
    chartColor: "#8b5cf6",
  },
  follow_up: {
    label: "Follow-up",
    icon: Clock,
    iconBox: "bg-orange-50 text-orange-600 dark:bg-orange-950/60 dark:text-orange-400",
    pill: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
    chartColor: "#f59e0b",
  },
};

export function ActivityTypePill({ type }: { type: CrmActivityType }) {
  const meta = ACTIVITY_TYPE_META[type];
  return (
    <span
      className={cn(
        "inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium",
        meta.pill,
      )}
    >
      {meta.label}
    </span>
  );
}

export function CrmPagination({
  page,
  pageSize,
  total,
  noun,
  onPageChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  noun: string;
  onPageChange: (next: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(total, safePage * pageSize);

  const pages: number[] = [];
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - safePage) <= 1) pages.push(p);
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E8E3D8] px-4 py-3 text-xs text-muted-foreground dark:border-border">
      <span>
        Showing {start}–{end} of {total} {noun}
      </span>
      <div className="flex items-center gap-1">
        <Button
          variant="outline"
          size="icon"
          className="size-7"
          aria-label="Previous page"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
        >
          <ChevronLeft className="size-3.5" />
        </Button>
        {pages.map((p, idx) => {
          const prev = pages[idx - 1];
          const gap = prev !== undefined && p - prev > 1;
          return (
            <span key={p} className="inline-flex items-center gap-1">
              {gap && <span className="px-1">…</span>}
              <Button
                variant={p === safePage ? "default" : "outline"}
                size="sm"
                className={cn(
                  "h-7 min-w-7 px-2 text-xs",
                  p === safePage && "bg-emerald-600 text-white hover:bg-emerald-700",
                )}
                onClick={() => onPageChange(p)}
              >
                {p}
              </Button>
            </span>
          );
        })}
        <Button
          variant="outline"
          size="icon"
          className="size-7"
          aria-label="Next page"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
        >
          <ChevronRight className="size-3.5" />
        </Button>
      </div>
    </div>
  );
}
