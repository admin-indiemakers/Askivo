import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  ClipboardList,
  LayoutGrid,
  List,
  Search,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useStore } from "@/lib/store";
import { useWorkspaceSettings } from "@/lib/workspace-settings-hook";
import { isOverdue } from "@/lib/selectors";
import { pageHead } from "@/lib/head";
import { Bar, Empty, MemberAvatar, StatusPill } from "@/components/nexus/bits";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/team")({
  head: pageHead("Team", "Team members, roles, workload and availability."),
  component: TeamPage,
});

const avail = {
  available: ["Available", "bg-emerald-500"],
  busy: ["Busy", "bg-amber-500"],
  away: ["Away", "bg-[#9CA3AF]"],
} as const;

function TeamPage() {
  const { state, ui } = useStore();
  const { settings } = useWorkspaceSettings();
  const [q, setQ] = useState("");
  const [availFilter, setAvailFilter] = useState<"all" | "available" | "busy" | "away">("all");
  const [sortBy, setSortBy] = useState<"workload" | "name">("workload");
  const [view, setView] = useState<"grid" | "list">("grid");

  const bannerBg = settings.branding.bannerBackgroundColor || "";
  const customCardBg =
    settings.branding.cardBackgroundColor && settings.branding.cardBackgroundColor !== "#FFFFFF"
      ? settings.branding.cardBackgroundColor
      : "";
  const customCardBorder =
    settings.branding.cardBorderColor && settings.branding.cardBorderColor !== "#E9E4DC"
      ? settings.branding.cardBorderColor
      : "";

  const memberStats = useMemo(() => {
    return state.members.map((m) => {
      const open = state.tasks.filter((t) => t.assigneeId === m.id && t.status !== "done");
      const od = open.filter(isOverdue).length;
      const current = open.find((t) => t.status === "in_progress") ?? null;
      return { member: m, open, od, current };
    });
  }, [state.members, state.tasks]);

  const max = Math.max(1, ...memberStats.map((item) => item.open.length));

  const overview = useMemo(() => {
    const totalMembers = state.members.length;
    const availableCount = state.members.filter((m) => m.availability === "available").length;
    const totalOpen = memberStats.reduce((sum, item) => sum + item.open.length, 0);
    const totalOverdue = memberStats.reduce((sum, item) => sum + item.od, 0);
    return { totalMembers, availableCount, totalOpen, totalOverdue };
  }, [state.members, memberStats]);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return memberStats
      .filter(({ member }) => {
        if (availFilter !== "all" && member.availability !== availFilter) return false;
        if (!query) return true;
        return (
          member.name.toLowerCase().includes(query) ||
          member.role.toLowerCase().includes(query) ||
          (member.email ?? "").toLowerCase().includes(query)
        );
      })
      .sort((a, b) => {
        if (sortBy === "name") return a.member.name.localeCompare(b.member.name);
        return b.open.length - a.open.length || a.member.name.localeCompare(b.member.name);
      });
  }, [memberStats, q, availFilter, sortBy]);

  return (
    <div className="space-y-4">
      {/* 1. Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-1">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E9E4DC] bg-[#FFFFFF] px-3 py-1 text-xs font-medium text-[#6B7280] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
            <span className="size-2 rounded-full bg-[#008080]" />
            Team Workspace
          </div>
          <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171717]">
            Team
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#6B7280]">
            Member availability, workload distribution, and active assignments across your workspace.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {ui?.askAI && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                ui.askAI(
                  `Review our team workload (${overview.totalMembers} members, ${overview.totalOpen} open tasks, ${overview.totalOverdue} overdue) and suggest rebalancing any overloaded teammates.`,
                )
              }
              className="h-9 rounded-full border-[#E9E4DC] bg-white hover:bg-[#FAF6EE] text-xs font-semibold text-[#171717] shadow-2xs gap-1.5 px-3.5 cursor-pointer"
            >
              <Bot className="size-3.5 text-[#008080]" />
              Ask AI
            </Button>
          )}
          <Button
            size="sm"
            className="h-9 rounded-full bg-[#008080] hover:bg-[#007070] text-white shadow-xs text-xs font-semibold gap-1.5 px-4 cursor-pointer"
            onClick={() => {
              navigator.clipboard?.writeText(window.location.origin);
              toast.success("Invite link copied to clipboard");
            }}
          >
            <UserPlus className="size-3.5 stroke-[2.5]" />
            Invite member
          </Button>
        </div>
      </div>

      {/* 2. Integrated Team Overview Banner Card */}
      <div
        className={cn(
          "relative overflow-hidden rounded-[20px] border border-[#E9E4DC] p-4 sm:p-5 shadow-[0_3px_12px_rgba(0,0,0,0.04)] min-h-[112px] flex flex-col @3xl:flex-row @3xl:items-center justify-between gap-4",
          !bannerBg && "bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]",
        )}
        style={bannerBg ? { background: bannerBg } : undefined}
      >
        <svg
          className="pointer-events-none absolute right-0 top-0 h-full w-2/3 opacity-30 select-none"
          viewBox="0 0 600 130"
          fill="none"
          preserveAspectRatio="none"
        >
          <path
            d="M120,0 C220,110 340,25 460,80 C520,110 570,60 600,50 L600,0 Z"
            fill="url(#team-wave-1)"
          />
          <defs>
            <linearGradient id="team-wave-1" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#EADECB" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#DFD2BC" stopOpacity="0.7" />
            </linearGradient>
          </defs>
        </svg>

        <div className="relative z-10 flex items-center gap-3.5 min-w-0">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[#F7EFE2] text-[#8C6D3F] shadow-2xs">
            <Users className="size-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[#171717] tracking-tight">Team Overview</h2>
            <p className="text-xs text-[#6B7280] truncate">
              Capacity, active tasks, and overdue items by teammate.
            </p>
          </div>
        </div>

        <div className="relative z-10 grid grid-cols-2 @xl:grid-cols-4 gap-2.5 @3xl:gap-4 items-center w-full @3xl:flex-1 @3xl:max-w-2xl">
          {[
            {
              label: "Members",
              value: overview.totalMembers,
              icon: Users,
              tone: "bg-[#F7EFE2] text-[#8C6D3F]",
            },
            {
              label: "Available",
              value: overview.availableCount,
              icon: CheckCircle2,
              tone: "bg-[#EAF5EE] text-[#1E7E4E]",
            },
            {
              label: "Open Tasks",
              value: overview.totalOpen,
              icon: ClipboardList,
              tone: "bg-[#E6F4F4] text-[#008080]",
            },
            {
              label: "Overdue",
              value: overview.totalOverdue,
              icon: AlertCircle,
              tone: "bg-red-50 text-red-700",
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="flex items-center gap-2.5 min-w-0 rounded-xl bg-white/60 @xl:bg-transparent border border-[#E9E4DC]/60 @xl:border-0 @xl:border-l @xl:border-[#E9E4DC]/80 p-2.5 @xl:p-0 @xl:pl-3.5"
            >
              <div
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-xl",
                  stat.tone,
                )}
              >
                <stat.icon className="size-4" />
              </div>
              <div className="min-w-0">
                <p className="text-lg sm:text-xl font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                  {stat.value}
                </p>
                <p className="text-[11px] text-[#6B7280] font-medium mt-1 truncate">
                  {stat.label}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 3. Search, Filter & View Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <div className="relative min-w-44 flex-1 @lg:max-w-xs">
            <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search team members"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name or role..."
              className="h-9 rounded-full border-[#E9E4DC] bg-white pl-8 text-xs font-medium text-[#171717] shadow-2xs"
            />
          </div>

          <Select value={availFilter} onValueChange={(v) => setAvailFilter(v as typeof availFilter)}>
            <SelectTrigger className="h-9 w-36 rounded-full border-[#E9E4DC] bg-white text-xs font-medium shadow-2xs cursor-pointer">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All availability</SelectItem>
              <SelectItem value="available">Available</SelectItem>
              <SelectItem value="busy">Busy</SelectItem>
              <SelectItem value="away">Away</SelectItem>
            </SelectContent>
          </Select>

          <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
            <SelectTrigger className="h-9 w-36 rounded-full border-[#E9E4DC] bg-white text-xs font-medium shadow-2xs cursor-pointer">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="workload">Sort: Workload</SelectItem>
              <SelectItem value="name">Sort: Name</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-0.5 rounded-full border border-[#E9E4DC] bg-white p-1 shadow-2xs">
          <button
            type="button"
            aria-label="Grid view"
            onClick={() => setView("grid")}
            className={cn(
              "rounded-full p-1.5 transition-all cursor-pointer",
              view === "grid" ? "bg-[#FAF6EE] text-[#171717] shadow-2xs" : "text-[#6B7280]",
            )}
          >
            <LayoutGrid className="size-3.5" />
          </button>
          <button
            type="button"
            aria-label="List view"
            onClick={() => setView("list")}
            className={cn(
              "rounded-full p-1.5 transition-all cursor-pointer",
              view === "list" ? "bg-[#FAF6EE] text-[#171717] shadow-2xs" : "text-[#6B7280]",
            )}
          >
            <List className="size-3.5" />
          </button>
        </div>
      </div>

      {/* 4. Team Members Grid / List */}
      {filtered.length === 0 ? (
        <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-8 text-center">
          <Empty title="No matching teammates" hint="Try adjusting your search or availability filter." />
        </div>
      ) : view === "grid" ? (
        <div className="grid gap-4 grid-cols-1 @lg:grid-cols-2 @4xl:grid-cols-3">
          {filtered.map(({ member: m, open, od, current }) => {
            const [al, ac] = avail[m.availability];
            return (
              <div
                key={m.id}
                className={cn(
                  "rounded-[20px] border border-[#E9E4DC] p-4 sm:p-5 shadow-[0_3px_12px_rgba(0,0,0,0.04)] hover:-translate-y-0.5 hover:shadow-md transition-all flex flex-col justify-between",
                  !customCardBg && "bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]",
                )}
                style={{
                  background: customCardBg || undefined,
                  borderColor: customCardBorder || undefined,
                }}
              >
                <div>
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <MemberAvatar member={m} size="lg" />
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-[#171717] text-sm sm:text-base leading-tight truncate">
                          {m.name}
                        </p>
                        <p className="text-xs text-[#6B7280] mt-0.5 font-medium truncate">
                          {m.role}
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#FFFFFF] border border-[#E9E4DC] px-2.5 py-1 text-[11px] font-medium text-[#171717] shadow-2xs">
                      <span className={cn("size-2 rounded-full", ac)} />
                      {al}
                    </span>
                  </div>

                  <div className="mt-4 flex justify-between text-xs">
                    <span className="text-[#6B7280] font-medium">Workload</span>
                    <span className="text-[#171717]">
                      <b className="tabular-nums font-bold">{open.length}</b> open
                      {od > 0 && <span className="text-[#DC2626] font-semibold"> · {od} overdue</span>}
                    </span>
                  </div>
                  <Bar value={(open.length / max) * 100} tone={m.color} className="mt-2" />
                </div>

                <div className="mt-4 border-t border-[#E9E4DC]/70 pt-3.5">
                  <p className="mb-2 text-[11px] uppercase tracking-wider font-semibold text-[#6B7280]">
                    Working on
                  </p>
                  {current ? (
                    <button
                      type="button"
                      onClick={() => ui.setOpenTaskId(current.id)}
                      className="flex w-full items-center justify-between gap-2 text-left text-xs bg-[#FFFFFF] border border-[#E9E4DC] rounded-xl p-2.5 shadow-2xs hover:border-[#008080] transition-colors cursor-pointer group"
                    >
                      <span className="truncate font-semibold text-[#171717] group-hover:text-[#008080] transition-colors">
                        {current.title}
                      </span>
                      <StatusPill status={current.status} />
                    </button>
                  ) : (
                    <p className="text-xs text-[#9CA3AF] py-1">Nothing in progress</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-[20px] border border-[#E9E4DC] bg-white overflow-hidden shadow-[0_3px_12px_rgba(0,0,0,0.03)] divide-y divide-[#E9E4DC]/70">
          {filtered.map(({ member: m, open, od, current }) => {
            const [al, ac] = avail[m.availability];
            return (
              <div
                key={m.id}
                className="flex flex-col @xl:flex-row @xl:items-center justify-between gap-3 p-3.5 sm:p-4 hover:bg-[#FAF6EE]/60 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <MemberAvatar member={m} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-bold text-sm text-[#171717] truncate">{m.name}</p>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FAF6EE] border border-[#E9E4DC] px-2 py-0.5 text-[10px] font-medium text-[#171717]">
                        <span className={cn("size-1.5 rounded-full", ac)} />
                        {al}
                      </span>
                    </div>
                    <p className="text-xs text-[#6B7280] truncate">{m.role}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between @xl:justify-end gap-4 shrink-0">
                  <div className="w-28 sm:w-36">
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#6B7280]">Workload</span>
                      <span className="font-semibold text-[#171717] tabular-nums">
                        {open.length} open{od > 0 ? ` · ${od} late` : ""}
                      </span>
                    </div>
                    <Bar value={(open.length / max) * 100} tone={m.color} />
                  </div>

                  {current ? (
                    <button
                      type="button"
                      onClick={() => ui.setOpenTaskId(current.id)}
                      className="max-w-[200px] truncate rounded-lg border border-[#E9E4DC] bg-[#FAF6EE] px-2.5 py-1.5 text-[11px] font-semibold text-[#171717] hover:border-[#008080] hover:text-[#008080] transition-colors cursor-pointer"
                    >
                      {current.title}
                    </button>
                  ) : (
                    <span className="text-[11px] text-[#9CA3AF] w-[120px] text-right hidden @2xl:inline">
                      Idle
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
