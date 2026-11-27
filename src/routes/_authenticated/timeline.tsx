import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useStore } from "@/lib/store";
import { pageHead } from "@/lib/head";
import { Timeline } from "@/components/nexus/timeline";

export const Route = createFileRoute("/_authenticated/timeline")({
  head: pageHead("Timeline", "Gantt-style schedule of tasks, milestones and dependencies."),
  component: TimelinePage,
});

function TimelinePage() {
  const { state } = useStore();
  const [proj, setProj] = useState(state.projects[0]?.id ?? "all");
  const p = state.projects.find((x) => x.id === proj);
  const tasks = state.tasks.filter((t) => proj === "all" || t.projectId === proj);
  return (
    <div className="space-y-4">
      {/* 1. Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-1">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E9E4DC] bg-[#FFFFFF] px-3 py-1 text-xs font-medium text-[#6B7280] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
            <span className="size-2 rounded-full bg-[#008080]" />
            Timeline Workspace
          </div>
          <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171717]">
            Timeline
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#6B7280]">
            Dashed lines show task dependencies; diamonds are milestones.
          </p>
        </div>

        <Select value={proj} onValueChange={setProj}>
          <SelectTrigger
            className="h-9 w-48 sm:w-56 rounded-full border-[#E9E4DC] bg-[#FFFFFF] text-xs font-medium text-[#171717] shadow-2xs hover:bg-[#FAF6EE] cursor-pointer"
            aria-label="Project"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All projects</SelectItem>
            {state.projects.map((x) => (
              <SelectItem key={x.id} value={x.id}>
                {x.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* 2. Main Timeline Card */}
      <div className="rounded-[20px] border border-[#E9E4DC] bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7] p-5 md:p-6 shadow-[0_3px_12px_rgba(0,0,0,0.04)] overflow-hidden">
        <Timeline
          tasks={tasks}
          milestones={p?.milestones ?? state.projects.flatMap((x) => x.milestones)}
          deadline={p?.deadline}
        />
      </div>
    </div>
  );
}
