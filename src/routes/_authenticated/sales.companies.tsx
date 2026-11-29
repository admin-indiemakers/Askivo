import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import { LayoutGrid, List, MoreHorizontal, Plus, Search } from "lucide-react";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useActions, useStore } from "@/lib/store";
import { canEditCrmOwner, canManage } from "@/lib/permissions";
import { pageHead } from "@/lib/head";
import {
  companyDealValue,
  crmCompanyStats,
  crmContactById,
  filterCrmByProjectAndRange,
  formatCrmCurrency,
  projectById,
} from "@/lib/selectors";
import { CRM_COMPANY_SIZES, CRM_COMPANY_STATUSES, type CrmCompany } from "@/lib/types";
import { Bar, Empty, Panel } from "@/components/nexus/bits";
import {
  CompanyAvatar,
  CompanyStatusPill,
  CrmPagination,
} from "@/components/nexus/crm-bits";
import { useWorkspaceSettings } from "@/lib/workspace-settings-hook";
import {
  CompanyDetailSheet,
  CompanyDialog,
  ContactDialog,
  DealDialog,
} from "@/components/nexus/crm-dialogs";
import { useSalesCrmFilters } from "@/components/nexus/crm-shell";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/sales/companies")({
  head: pageHead(
    "CRM Companies",
    "Track companies, onboarding progress, projects, and deal value.",
  ),
  component: SalesCompaniesPage,
});

const PAGE_SIZE = 10;

export function SalesCompaniesPage() {
  const { state } = useStore();
  const { deleteCrmCompany } = useActions();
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
  const [statusFilter, setStatusFilter] = useState("all");
  const [sizeFilter, setSizeFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"activity" | "name" | "value" | "onboarding">("activity");
  const [view, setView] = useState<"table" | "grid">("table");
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState<CrmCompany | null>(null);
  const [editCompany, setEditCompany] = useState<{ open: boolean; company: CrmCompany | null }>({
    open: false,
    company: null,
  });
  const [dealCompanyId, setDealCompanyId] = useState<string | undefined>(undefined);
  const [dealOpen, setDealOpen] = useState(false);
  const [contactCompanyId, setContactCompanyId] = useState<string | undefined>(undefined);
  const [contactOpen, setContactOpen] = useState(false);

  const scopedCompanies = useMemo(
    () =>
      filterCrmByProjectAndRange(
        state.crmCompanies,
        projectId,
        range,
        (c) => c.lastActivityAt || c.createdAt,
      ),
    [state.crmCompanies, projectId, range],
  );

  const kpis = useMemo(() => crmCompanyStats(scopedCompanies), [scopedCompanies]);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    const list = scopedCompanies.filter((c) => {
      if (statusFilter !== "all" && c.onboardingStatus !== statusFilter) return false;
      if (sizeFilter !== "all" && c.companySize !== sizeFilter) return false;
      if (!query) return true;
      const primary = crmContactById(state, c.primaryContactId);
      const proj = projectById(state, c.projectId);
      return (
        c.name.toLowerCase().includes(query) ||
        c.industry.toLowerCase().includes(query) ||
        (primary?.name.toLowerCase().includes(query) ?? false) ||
        (proj?.name.toLowerCase().includes(query) ?? false)
      );
    });
    return [...list].sort((a, b) => {
      if (sortBy === "name") return a.name.localeCompare(b.name);
      if (sortBy === "onboarding") return b.onboardingProgress - a.onboardingProgress;
      if (sortBy === "value") {
        return (
          companyDealValue(b.id, state.crmDeals, projectId) -
          companyDealValue(a.id, state.crmDeals, projectId)
        );
      }
      return b.lastActivityAt.localeCompare(a.lastActivityAt);
    });
  }, [scopedCompanies, statusFilter, sizeFilter, q, sortBy, state, projectId]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const rows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const activeDetail = selected
    ? (state.crmCompanies.find((c) => c.id === selected.id) ?? null)
    : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B7280] px-1">
        <span className="font-semibold text-[#171717]">{kpis.totalCompanies}</span> companies
        <span>·</span>
        <span className="font-semibold text-emerald-700">{kpis.onboarded}</span> onboarded
        <span>·</span>
        <span className="font-semibold text-[#171717]">{kpis.inPipeline}</span> in pipeline ({kpis.conversion}% conversion)
      </div>

      <Panel
        className={cn(
          "overflow-hidden border-[#E9E4DC] p-0 shadow-[0_3px_12px_rgba(0,0,0,0.04)] transition-colors",
          !customCardBg && "bg-gradient-to-br from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]",
        )}
        style={{
          background: customCardBg || undefined,
          borderColor: customCardBorder || undefined,
        }}
      >
        <div className="flex flex-wrap items-center gap-2 border-b border-[#E9E4DC] px-4 py-3">
          <div className="relative min-w-52 flex-1">
            <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search companies"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Search companies…"
              className="h-9 rounded-full border-[#E9E4DC] bg-white pl-8 text-xs font-medium text-[#171717] shadow-2xs"
            />
          </div>
          <Select
            value={statusFilter}
            onValueChange={(v) => {
              setStatusFilter(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="h-9 w-36 rounded-full border-[#E9E4DC] bg-white text-xs font-medium text-[#171717] shadow-2xs" aria-label="Filter company status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              {CRM_COMPANY_STATUSES.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={sizeFilter}
            onValueChange={(v) => {
              setSizeFilter(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="h-9 w-36 rounded-full border-[#E9E4DC] bg-white text-xs font-medium text-[#171717] shadow-2xs" aria-label="Filter company size">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Size</SelectItem>
              {CRM_COMPANY_SIZES.map((sz) => (
                <SelectItem key={sz} value={sz}>
                  {sz}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
            <SelectTrigger className="h-9 w-38 rounded-full border-[#E9E4DC] bg-white text-xs font-medium text-[#171717] shadow-2xs" aria-label="Sort companies">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="activity">Sort: Last Activity</SelectItem>
              <SelectItem value="value">Sort: Deal Value</SelectItem>
              <SelectItem value="onboarding">Sort: Onboarding</SelectItem>
              <SelectItem value="name">Sort: Name</SelectItem>
            </SelectContent>
          </Select>
          <div className="ml-auto flex gap-0.5 rounded-full border border-[#E9E4DC] bg-white p-0.5 shadow-2xs">
            <button
              type="button"
              aria-label="Grid view"
              onClick={() => setView("grid")}
              className={cn("rounded-full p-1.5 transition-colors", view === "grid" ? "bg-[#171717] text-white" : "text-[#6B7280] hover:text-[#171717]")}
            >
              <LayoutGrid className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label="List view"
              onClick={() => setView("table")}
              className={cn("rounded-full p-1.5 transition-colors", view === "table" ? "bg-[#171717] text-white" : "text-[#6B7280] hover:text-[#171717]")}
            >
              <List className="size-3.5" />
            </button>
          </div>
        </div>

        {rows.length === 0 ? (
          <Empty
            title="No companies found"
            hint="Add a company to start tracking onboarding, contacts, and deal value."
          />
        ) : view === "grid" ? (
          <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((c) => {
              const contact =
                crmContactById(state, c.primaryContactId) ??
                state.crmContacts.find((cnt) => cnt.companyId === c.id);
              const proj = projectById(state, c.projectId);
              const dealValue = companyDealValue(c.id, state.crmDeals, projectId);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelected(c)}
                  className="flex flex-col rounded-2xl border border-[#E8E3D8] bg-[#FAF8F5]/60 p-4 text-left transition-all hover:-translate-y-0.5 hover:shadow-md dark:border-border dark:bg-card"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <CompanyAvatar name={c.name} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{c.name}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {c.industry} · {c.companySize}
                        </p>
                      </div>
                    </div>
                    <CompanyStatusPill status={c.onboardingStatus} />
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">
                      {contact ? contact.name : "No contact"}
                    </span>
                    <span className="font-semibold tabular-nums">
                      {formatCrmCurrency(dealValue)}
                    </span>
                  </div>
                  <div className="mt-3 space-y-1">
                    <div className="flex justify-between text-[11px] text-muted-foreground">
                      <span>Onboarding</span>
                      <span>{c.onboardingProgress}%</span>
                    </div>
                    <Bar value={c.onboardingProgress} tone="chart-3" />
                  </div>
                  {proj && (
                    <p className="mt-2.5 text-[11px] text-muted-foreground">Project: {proj.name}</p>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E8E3D8] bg-[#FAF8F5] text-[11px] font-medium uppercase tracking-wide text-muted-foreground dark:border-border dark:bg-muted/30">
                <tr>
                  <th className="px-4 py-2.5">Company</th>
                  <th className="px-3 py-2.5">Industry</th>
                  <th className="px-3 py-2.5">Contact Person</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Onboarding</th>
                  <th className="px-3 py-2.5">Deal Value</th>
                  <th className="px-3 py-2.5">Last Activity</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => {
                  const contact =
                    crmContactById(state, c.primaryContactId) ??
                    state.crmContacts.find((cnt) => cnt.companyId === c.id);
                  const proj = projectById(state, c.projectId);
                  const dealValue = companyDealValue(c.id, state.crmDeals, projectId);
                  const canEdit = canEditCrmOwner(state.myRole, state.meId, c);
                  const canDel = canManage(state.myRole);
                  return (
                    <tr
                      key={c.id}
                      onClick={() => setSelected(c)}
                      className="cursor-pointer border-b border-[#F2EFE9] last:border-0 hover:bg-muted/35 dark:border-border"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <CompanyAvatar name={c.name} />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-foreground">{c.name}</p>
                            {proj && (
                              <p className="truncate text-[11px] text-muted-foreground">
                                {proj.name}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-muted-foreground">{c.industry}</td>
                      <td className="px-3 py-3 text-xs">{contact?.name ?? "—"}</td>
                      <td className="px-3 py-3">
                        <CompanyStatusPill status={c.onboardingStatus} />
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex w-24 items-center gap-2">
                          <Bar value={c.onboardingProgress} tone="chart-3" />
                          <span className="text-[11px] tabular-nums text-muted-foreground">
                            {c.onboardingProgress}%
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs font-semibold tabular-nums">
                        {formatCrmCurrency(dealValue)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-xs text-muted-foreground">
                        {formatDistanceToNow(new Date(c.lastActivityAt), { addSuffix: true })}
                      </td>
                      <td className="px-3 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7"
                              aria-label={`Actions for ${c.name}`}
                            >
                              <MoreHorizontal className="size-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => setSelected(c)}>
                              View details
                            </DropdownMenuItem>
                            {canEdit && (
                              <DropdownMenuItem
                                onClick={() => setEditCompany({ open: true, company: c })}
                              >
                                Edit company
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              onClick={() => {
                                setDealCompanyId(c.id);
                                setDealOpen(true);
                              }}
                            >
                              <Plus className="size-3.5" />
                              Add deal
                            </DropdownMenuItem>
                            {canDel && (
                              <DropdownMenuItem
                                className="text-destructive"
                                onClick={() =>
                                  void deleteCrmCompany(c.id).then(
                                    (ok) => ok && toast.success("Company removed"),
                                  )
                                }
                              >
                                Delete
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <CrmPagination
          page={safePage}
          pageSize={PAGE_SIZE}
          total={filtered.length}
          noun="companies"
          onPageChange={setPage}
        />
      </Panel>

      <CompanyDetailSheet
        company={activeDetail}
        onClose={() => setSelected(null)}
        onEdit={(c) => {
          setSelected(null);
          setEditCompany({ open: true, company: c });
        }}
        onAddDeal={(c) => {
          setDealCompanyId(c.id);
          setDealOpen(true);
        }}
        onAddContact={(c) => {
          setContactCompanyId(c.id);
          setContactOpen(true);
        }}
      />

      <CompanyDialog
        open={editCompany.open}
        onOpenChange={(open) => setEditCompany((prev) => ({ ...prev, open }))}
        company={editCompany.company}
        defaultProjectId={projectId}
      />

      <DealDialog
        open={dealOpen}
        onOpenChange={setDealOpen}
        defaultCompanyId={dealCompanyId}
        defaultProjectId={projectId}
      />

      <ContactDialog
        open={contactOpen}
        onOpenChange={setContactOpen}
        defaultCompanyId={contactCompanyId}
        defaultProjectId={projectId}
      />
    </div>
  );
}
