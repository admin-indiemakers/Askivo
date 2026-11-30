import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, Kanban, List, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useActions, useStore } from "@/lib/store";
import { canEditCrmDeal } from "@/lib/permissions";
import { pageHead } from "@/lib/head";
import {
  crmCompanyById,
  daysUntil,
  filterCrmByProjectAndRange,
  formatCrmCurrency,
  memberById,
  projectById,
} from "@/lib/selectors";
import {
  CRM_DEAL_STAGES,
  CRM_PIPELINE_STAGES,
  type CrmDeal,
  type CrmDealKind,
  type CrmDealStage,
} from "@/lib/types";
import { useWorkspaceSettings } from "@/lib/workspace-settings-hook";
import { Empty, MemberAvatar, Panel, colorClass } from "@/components/nexus/bits";
import { DealStagePill } from "@/components/nexus/crm-bits";
import { ActivityDialog, DealDetailSheet, DealDialog } from "@/components/nexus/crm-dialogs";
import { useSalesCrmFilters } from "@/components/nexus/crm-shell";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/sales/pipeline")({
  head: pageHead(
    "Sales Pipeline",
    "Manage leads, deals, stages, and pipeline value across projects.",
  ),
  component: SalesPipelinePage,
});

const STAGE_THEME: Record<
  Exclude<CrmDealStage, "closed_lost">,
  { col: string; header: string; accent: string }
> = {
  new_lead: {
    col: "border-sky-200/80 bg-sky-50/75 dark:border-sky-900/60 dark:bg-sky-950/25",
    header: "text-slate-900 dark:text-slate-100",
    accent: "text-sky-600 dark:text-sky-400",
  },
  in_progress: {
    col: "border-amber-200/80 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/20",
    header: "text-slate-900 dark:text-slate-100",
    accent: "text-amber-600 dark:text-amber-400",
  },
  proposal: {
    col: "border-violet-200/80 bg-violet-50/75 dark:border-violet-900/60 dark:bg-violet-950/25",
    header: "text-slate-900 dark:text-slate-100",
    accent: "text-violet-600 dark:text-violet-400",
  },
  closed_won: {
    col: "border-emerald-200/80 bg-emerald-50/75 dark:border-emerald-900/60 dark:bg-emerald-950/25",
    header: "text-slate-900 dark:text-slate-100",
    accent: "text-emerald-600 dark:text-emerald-400",
  },
};

export function SalesPipelinePage() {
  const { state } = useStore();
  const { updateCrmDeal } = useActions();
  const { projectId, range } = useSalesCrmFilters();
  const { settings } = useWorkspaceSettings();

  const customCardBg =
    settings.branding.cardBackgroundColor && settings.branding.cardBackgroundColor !== "#FFFFFF"
      ? settings.branding.cardBackgroundColor
      : "";
  const customCardBorder =
    settings.branding.cardBorderColor && settings.branding.cardBorderColor !== "#E9E4DC"
      ? settings.branding.cardBorderColor
      : "";

  const [q, setQ] = useState("");
  const [kindFilter, setKindFilter] = useState("all");
  const [assigneeFilter, setAssigneeFilter] = useState("all");
  const [view, setView] = useState<"board" | "list">("board");
  const [showLost, setShowLost] = useState(false);
  const [overStage, setOverStage] = useState<CrmDealStage | null>(null);

  const [selectedDeal, setSelectedDeal] = useState<CrmDeal | null>(null);
  const [dialogState, setDialogState] = useState<{
    open: boolean;
    deal: CrmDeal | null;
    stage: CrmDealStage;
    kind: CrmDealKind;
  }>({ open: false, deal: null, stage: "new_lead", kind: "deal" });
  const [activityTarget, setActivityTarget] = useState<CrmDeal | null>(null);
  const [activityOpen, setActivityOpen] = useState(false);

  const scopedDeals = useMemo(
    () => filterCrmByProjectAndRange(state.crmDeals, projectId, range),
    [state.crmDeals, projectId, range],
  );

  const filteredDeals = useMemo(() => {
    const query = q.trim().toLowerCase();
    return scopedDeals.filter((d) => {
      if (kindFilter !== "all" && d.kind !== kindFilter) return false;
      if (assigneeFilter !== "all" && d.assigneeId !== assigneeFilter) return false;
      if (!query) return true;
      const compName = crmCompanyById(state, d.companyId)?.name.toLowerCase() ?? "";
      const projName = projectById(state, d.projectId)?.name.toLowerCase() ?? "";
      return (
        d.title.toLowerCase().includes(query) ||
        compName.includes(query) ||
        projName.includes(query)
      );
    });
  }, [scopedDeals, kindFilter, assigneeFilter, q, state]);

  const activeDetail = selectedDeal
    ? (state.crmDeals.find((d) => d.id === selectedDeal.id) ?? null)
    : null;

  const lostDeals = filteredDeals.filter((d) => d.stage === "closed_lost");

  const openCreate = (stage: CrmDealStage, kind: CrmDealKind = "deal") => {
    setDialogState({ open: true, deal: null, stage, kind });
  };

  return (
    <div className="space-y-4">
      {/* Filter & View Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <div className="relative min-w-52 flex-1 sm:max-w-xs">
            <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search deals"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search deals, companies, projects…"
              className="h-9 rounded-full border border-[#E9E4DC] bg-white pl-8 text-xs font-medium text-[#171717] shadow-2xs"
            />
          </div>
          <Select value={kindFilter} onValueChange={setKindFilter}>
            <SelectTrigger
              className="h-9 w-36 rounded-full border border-[#E9E4DC] bg-white text-xs font-medium text-[#171717] shadow-2xs"
              aria-label="Filter record type"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Leads &amp; Deals</SelectItem>
              <SelectItem value="deal">Deals only</SelectItem>
              <SelectItem value="lead">Leads only</SelectItem>
            </SelectContent>
          </Select>
          <Select value={assigneeFilter} onValueChange={setAssigneeFilter}>
            <SelectTrigger
              className="h-9 w-40 rounded-full border border-[#E9E4DC] bg-white text-xs font-medium text-[#171717] shadow-2xs"
              aria-label="Filter owner"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Assignees</SelectItem>
              {state.members.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {lostDeals.length > 0 && (
            <button
              type="button"
              onClick={() => setShowLost((v) => !v)}
              className={cn(
                "h-9 rounded-full border px-3 text-xs font-medium transition-colors cursor-pointer",
                showLost
                  ? "border-rose-300 bg-rose-50 text-rose-700"
                  : "border-[#E9E4DC] bg-white text-[#6B7280] hover:text-[#171717]",
              )}
            >
              Closed Lost ({lostDeals.length})
            </button>
          )}
        </div>

        {/* Board / List View Switcher */}
        <div className="flex items-center gap-0.5 rounded-full border border-[#E9E4DC] bg-white p-1 shadow-2xs">
          <button
            type="button"
            aria-label="Board view"
            onClick={() => setView("board")}
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-all cursor-pointer",
              view === "board"
                ? "bg-[#FAF6EE] text-[#171717] font-semibold border border-[#E9E4DC]/60 shadow-2xs"
                : "text-[#6B7280] hover:text-[#171717]",
            )}
          >
            <Kanban className="size-3.5" />
            <span className="hidden sm:inline">Board</span>
          </button>
          <button
            type="button"
            aria-label="List view"
            onClick={() => setView("list")}
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-all cursor-pointer",
              view === "list"
                ? "bg-[#FAF6EE] text-[#171717] font-semibold border border-[#E9E4DC]/60 shadow-2xs"
                : "text-[#6B7280] hover:text-[#171717]",
            )}
          >
            <List className="size-3.5" />
            <span className="hidden sm:inline">List</span>
          </button>
        </div>
      </div>

      {/* Main Pipeline Container */}
      <Panel
        className={cn(
          "overflow-hidden border-[#E9E4DC] p-4 shadow-[0_3px_12px_rgba(0,0,0,0.04)] transition-colors",
          !customCardBg && "bg-gradient-to-br from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]",
        )}
        style={{
          background: customCardBg || undefined,
          borderColor: customCardBorder || undefined,
        }}
      >
        {view === "board" ? (
          <div className="space-y-4">
            <div className="grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-4">
              {CRM_PIPELINE_STAGES.map((col) => {
                const theme = STAGE_THEME[col.id];
                const items = filteredDeals.filter((d) => d.stage === col.id);
                const colTotal = items.reduce((sum, d) => sum + d.value, 0);
                return (
                  <div
                    key={col.id}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setOverStage(col.id);
                    }}
                    onDragLeave={() => setOverStage(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setOverStage(null);
                      const id = e.dataTransfer.getData("text/plain");
                      const target = state.crmDeals.find((d) => d.id === id);
                      if (!target || target.stage === col.id) return;
                      if (!canEditCrmDeal(state.myRole, state.meId, target)) return;
                      void updateCrmDeal(id, { stage: col.id }, `moved deal to ${col.label}:`);
                    }}
                    className={cn(
                      "flex min-h-72 flex-col rounded-xl border p-2.5 transition-colors",
                      theme.col,
                      overStage === col.id && "ring-2 ring-emerald-500",
                    )}
                  >
                    <div className="mb-2.5 flex items-center justify-between px-1">
                      <div className="min-w-0">
                        <p className={cn("text-xs font-semibold", theme.header)}>
                          {col.label}{" "}
                          <span className="font-normal text-muted-foreground">({items.length})</span>
                        </p>
                        {colTotal > 0 && (
                          <p className="text-[10px] text-muted-foreground">
                            {formatCrmCurrency(colTotal)}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label={`Add deal to ${col.label}`}
                        onClick={() => openCreate(col.id, col.id === "new_lead" ? "lead" : "deal")}
                        className={cn("rounded p-1 hover:bg-white/70 cursor-pointer", theme.accent)}
                      >
                        <Plus className="size-3.5" />
                      </button>
                    </div>

                    <div className="flex flex-1 flex-col gap-2">
                      {items.length === 0 ? (
                        <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-black/10 p-4 text-center text-[11px] text-muted-foreground dark:border-white/10">
                          No deals in {col.label}
                        </div>
                      ) : (
                        items.map((d) => {
                          const comp = crmCompanyById(state, d.companyId);
                          const proj = projectById(state, d.projectId);
                          const assignee = memberById(state, d.assigneeId);
                          const delta = daysUntil(d.followUpDate);
                          const dueText =
                            delta === 0
                              ? "Today"
                              : delta > 0
                                ? `${delta}d`
                                : `${Math.abs(delta)}d late`;
                          const canDrag = canEditCrmDeal(state.myRole, state.meId, d);
                          return (
                            <button
                              key={d.id}
                              type="button"
                              draggable={canDrag}
                              onDragStart={(e) => e.dataTransfer.setData("text/plain", d.id)}
                              onClick={() => setSelectedDeal(d)}
                              className={cn(
                                "rounded-xl border border-[#E8E3D8]/90 bg-white p-3 text-left shadow-xs transition-all hover:shadow-md dark:border-border dark:bg-card",
                                canDrag ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
                              )}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-semibold text-foreground">
                                    {comp ? comp.name : d.title}
                                  </p>
                                  <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                                    {comp ? d.title : d.kind === "lead" ? "New lead" : "Direct deal"}
                                  </p>
                                </div>
                                {d.stage === "closed_won" ? (
                                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
                                    <Check className="size-3" />
                                  </span>
                                ) : d.kind === "lead" ? (
                                  <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 dark:bg-sky-950 dark:text-sky-300">
                                    Lead
                                  </span>
                                ) : null}
                              </div>

                              <div className="mt-2.5 flex items-center justify-between gap-2">
                                <span className="text-sm font-bold tabular-nums text-foreground">
                                  {formatCrmCurrency(d.value, d.currency)}
                                </span>
                                <div className="flex items-center gap-1.5">
                                  {assignee && <MemberAvatar member={assignee} size="xs" />}
                                  <span
                                    className={cn(
                                      "text-[11px] tabular-nums",
                                      delta < 0 && d.stage !== "closed_won"
                                        ? "font-medium text-destructive"
                                        : "text-muted-foreground",
                                    )}
                                  >
                                    {dueText}
                                  </span>
                                </div>
                              </div>

                              {proj && (
                                <div className="mt-2 flex items-center gap-1.5 border-t border-[#F2EFE9] pt-2 text-[10px] text-muted-foreground dark:border-border">
                                  <span
                                    className={cn("size-1.5 rounded-full", colorClass(proj.color))}
                                  />
                                  <span className="truncate">{proj.name}</span>
                                </div>
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>

                    <div className="mt-2.5 flex gap-1.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => openCreate(col.id, "deal")}
                        className="h-8 flex-1 text-xs text-muted-foreground hover:bg-white/80 hover:text-foreground cursor-pointer"
                      >
                        <Plus className="size-3.5" />
                        Add Deal
                      </Button>
                      {col.id === "new_lead" && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => openCreate("new_lead", "lead")}
                          className="h-8 text-xs text-sky-700 hover:bg-white/80 dark:text-sky-300 cursor-pointer"
                        >
                          + Lead
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {showLost && lostDeals.length > 0 && (
              <div className="rounded-xl border border-rose-200/80 bg-rose-50/50 p-3 space-y-2">
                <p className="text-xs font-semibold text-rose-800">
                  Closed Lost ({lostDeals.length})
                </p>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {lostDeals.map((d) => {
                    const comp = crmCompanyById(state, d.companyId);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setSelectedDeal(d)}
                        className="rounded-xl border border-rose-200/60 bg-white p-2.5 text-left hover:shadow-xs cursor-pointer"
                      >
                        <p className="text-xs font-semibold text-[#171717] truncate">
                          {comp ? `${comp.name} — ${d.title}` : d.title}
                        </p>
                        <p className="text-[11px] text-[#6B7280] mt-0.5">
                          {formatCrmCurrency(d.value, d.currency)}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : filteredDeals.length === 0 ? (
          <Empty
            title="No deals match"
            hint="Adjust your filters or add a new lead or deal."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E9E4DC] text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                  <th className="py-2.5 px-3">Deal / Lead</th>
                  <th className="py-2.5 px-3">Stage</th>
                  <th className="py-2.5 px-3">Value</th>
                  <th className="py-2.5 px-3">Project</th>
                  <th className="py-2.5 px-3">Assignee</th>
                  <th className="py-2.5 px-3 text-right">Follow-up</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9E4DC]/70">
                {filteredDeals.map((d) => {
                  const comp = crmCompanyById(state, d.companyId);
                  const proj = projectById(state, d.projectId);
                  const assignee = memberById(state, d.assigneeId);
                  const delta = daysUntil(d.followUpDate);
                  return (
                    <tr
                      key={d.id}
                      onClick={() => setSelectedDeal(d)}
                      className="hover:bg-white/70 transition-colors cursor-pointer"
                    >
                      <td className="py-2.5 px-3">
                        <p className="font-semibold text-[#171717]">{d.title}</p>
                        <p className="text-[11px] text-[#6B7280]">
                          {comp ? comp.name : d.kind === "lead" ? "Lead" : "Direct deal"}
                        </p>
                      </td>
                      <td className="py-2.5 px-3" onClick={(e) => e.stopPropagation()}>
                        {canEditCrmDeal(state.myRole, state.meId, d) ? (
                          <Select
                            value={d.stage}
                            onValueChange={(v) =>
                              void updateCrmDeal(d.id, { stage: v as CrmDealStage })
                            }
                          >
                            <SelectTrigger className="h-7 w-32 rounded-full border-[#E9E4DC] bg-white text-[11px]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {CRM_DEAL_STAGES.map((s) => (
                                <SelectItem key={s.id} value={s.id}>
                                  {s.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <DealStagePill stage={d.stage} />
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-bold tabular-nums text-[#171717]">
                        {formatCrmCurrency(d.value, d.currency)}
                      </td>
                      <td className="py-2.5 px-3" onClick={(e) => e.stopPropagation()}>
                        {proj ? (
                          <Link
                            to="/projects/$projectId"
                            params={{ projectId: proj.id }}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#008080] hover:underline"
                          >
                            <span className={cn("size-1.5 rounded-full", colorClass(proj.color))} />
                            {proj.name}
                          </Link>
                        ) : (
                          <span className="text-[#6B7280]">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        {assignee ? (
                          <div className="flex items-center gap-1.5">
                            <MemberAvatar member={assignee} size="xs" />
                            <span>{assignee.name}</span>
                          </div>
                        ) : (
                          <span className="text-[#6B7280]">Unassigned</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        <span
                          className={cn(
                            delta < 0 && d.stage !== "closed_won"
                              ? "font-semibold text-destructive"
                              : "text-[#6B7280]",
                          )}
                        >
                          {d.followUpDate || "—"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <DealDetailSheet
        deal={activeDetail}
        open={!!activeDetail}
        onOpenChange={(v) => {
          if (!v) setSelectedDeal(null);
        }}
        onEdit={(deal) => {
          setSelectedDeal(null);
          setDialogState({
            open: true,
            deal,
            stage: deal.stage,
            kind: deal.kind,
          });
        }}
        onLogActivity={(deal) => {
          setActivityTarget(deal);
          setActivityOpen(true);
        }}
      />

      <DealDialog
        open={dialogState.open}
        onOpenChange={(open) => setDialogState((prev) => ({ ...prev, open }))}
        deal={dialogState.deal}
        defaultStage={dialogState.stage}
        defaultKind={dialogState.kind}
        defaultProjectId={projectId}
      />

      <ActivityDialog
        open={activityOpen}
        onOpenChange={setActivityOpen}
        defaultProjectId={activityTarget?.projectId || projectId}
        defaultCompanyId={activityTarget?.companyId || undefined}
        defaultContactId={activityTarget?.contactId || undefined}
        defaultDealId={activityTarget?.id}
      />
    </div>
  );
}
