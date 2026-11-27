import { createFileRoute } from "@tanstack/react-router";
import { UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useStore } from "@/lib/store";
import { isOverdue } from "@/lib/selectors";
import { pageHead } from "@/lib/head";
import { Bar, MemberAvatar, StatusPill } from "@/components/nexus/bits";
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
  const max = Math.max(
    1,
    ...state.members.map(
      (m) => state.tasks.filter((t) => t.assigneeId === m.id && t.status !== "done").length,
    ),
  );
  return (
    <div className="space-y-4">
      {/* 1. Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-1">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E9E4DC] bg-[#FFFFFF] px-3 py-1 text-xs font-medium text-[#6B7280] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
            <span className="size-2 rounded-full bg-[#008080]" />
            Team Workspace
          </div>
          <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171717]">
            Team
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#6B7280]">
            {state.members.length} members across your workspace.
          </p>
        </div>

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

      {/* 2. Team Cards Grid */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {state.members.map((m) => {
          const open = state.tasks.filter((t) => t.assigneeId === m.id && t.status !== "done");
          const od = open.filter(isOverdue).length;
          const [al, ac] = avail[m.availability];
          const current = open.find((t) => t.status === "in_progress");
          return (
            <div
              key={m.id}
              className="rounded-[20px] border border-[#E9E4DC] bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7] p-5 shadow-[0_3px_12px_rgba(0,0,0,0.04)] hover:-translate-y-0.5 hover:shadow-md transition-all"
            >
              <div className="flex items-center gap-3">
                <MemberAvatar member={m} size="lg" />
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-[#171717] text-sm sm:text-base leading-tight">{m.name}</p>
                  <p className="text-xs text-[#6B7280] mt-0.5 font-medium">{m.role}</p>
                </div>
                <span className="flex items-center gap-1.5 rounded-full bg-[#FFFFFF] border border-[#E9E4DC] px-2.5 py-1 text-xs font-medium text-[#171717] shadow-2xs">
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

              <div className="mt-4 border-t border-[#E9E4DC]/70 pt-3.5">
                <p className="mb-2 text-[11px] uppercase tracking-wider font-semibold text-[#6B7280]">
                  Working on
                </p>
                {current ? (
                  <button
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
    </div>
  );
}
