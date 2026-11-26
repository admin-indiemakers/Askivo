import { createFileRoute, Outlet } from "@tanstack/react-router";
import { SalesCrmShell } from "@/components/nexus/crm-shell";
import type { CrmDateRange } from "@/lib/types";

const VALID_RANGES = new Set<CrmDateRange>(["7d", "30d", "90d", "all"]);

export interface SalesCrmSearch {
  project?: string | undefined;
  range?: CrmDateRange | undefined;
}

export const Route = createFileRoute("/_authenticated/sales")({
  validateSearch: (s: Record<string, unknown>): SalesCrmSearch => {
    const out: SalesCrmSearch = {};
    if (typeof s["project"] === "string" && s["project"]) out.project = s["project"];
    if (VALID_RANGES.has(s["range"] as CrmDateRange)) out.range = s["range"] as CrmDateRange;
    return out;
  },
  component: SalesLayout,
});

function SalesLayout() {
  const { project, range } = Route.useSearch();
  return (
    <SalesCrmShell projectId={project ?? "all"} range={range ?? "30d"}>
      <Outlet />
    </SalesCrmShell>
  );
}
