import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Bot,
  Briefcase,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  Plus,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useStore } from "@/lib/store";
import {
  crmActivityStats,
  crmPipelineStats,
  filterCrmByProjectAndRange,
  formatCrmCurrency,
} from "@/lib/selectors";
import { CRM_DATE_RANGES, type CrmDateRange, type CrmDealKind } from "@/lib/types";
import { useWorkspaceSettings } from "@/lib/workspace-settings-hook";
import { colorClass } from "./bits";
import { CrmSetupBanner } from "./crm-setup-banner";
import { ActivityDialog, CompanyDialog, ContactDialog, DealDialog } from "./crm-dialogs";
import { cn } from "@/lib/utils";

const CRM_TABS = [
  { to: "/sales/pipeline", label: "Pipeline" },
  { to: "/sales/companies", label: "Companies" },
  { to: "/sales/contacts", label: "Contacts" },
  { to: "/sales/activities", label: "Activities" },
] as const;

interface SalesCrmFilterCtx {
  projectId: string;
  range: CrmDateRange;
  setProjectId: (id: string) => void;
  setRange: (r: CrmDateRange) => void;
}

const CrmCtx = createContext<SalesCrmFilterCtx | null>(null);

export function useSalesCrmFilters() {
  const ctx = useContext(CrmCtx);
  if (!ctx) throw new Error("useSalesCrmFilters must be used inside SalesCrmShell");
  return ctx;
}

export function SalesCrmShell({
  projectId,
  range,
  children,
}: {
  projectId: string;
  range: CrmDateRange;
  children: ReactNode;
}) {
  const store = useStore();
  const { state } = store;
  const ui = store?.ui;
  const { settings } = useWorkspaceSettings();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (r) => r.location.pathname });

  const bannerBg = settings.branding.bannerBackgroundColor || "";
  const tabStyle = settings.branding.tabStyle || "pill";
  const tabColor = settings.branding.tabColor || "#FAF6EE";
  const tabContainerColor = settings.branding.tabContainerColor || "#FFFFFF";

  const [dealModal, setDealModal] = useState<{ open: boolean; kind: CrmDealKind }>({
    open: false,
    kind: "deal",
  });
  const [companyOpen, setCompanyOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);

  const setProjectId = (nextProject: string) => {
    void navigate({
      to: pathname as "/sales/pipeline",
      search: (prev) => ({
        ...prev,
        project: nextProject === "all" ? undefined : nextProject,
      }),
      replace: true,
    });
  };

  const setRange = (nextRange: CrmDateRange) => {
    void navigate({
      to: pathname as "/sales/pipeline",
      search: (prev) => ({
        ...prev,
        range: nextRange === "30d" ? undefined : nextRange,
      }),
      replace: true,
    });
  };

  const activeProject = state.projects.find((p) => p.id === projectId);
  const onCompanies = pathname.startsWith("/sales/companies");
  const onContacts = pathname.startsWith("/sales/contacts");
  const onActivities = pathname.startsWith("/sales/activities");

  const scopedDeals = useMemo(
    () => filterCrmByProjectAndRange(state.crmDeals, projectId, range),
    [state.crmDeals, projectId, range],
  );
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
  const scopedActivities = useMemo(
    () =>
      filterCrmByProjectAndRange(
        state.crmActivities,
        projectId,
        range,
        (a) => a.activityAt || a.createdAt,
      ),
    [state.crmActivities, projectId, range],
  );

  const dealKpis = useMemo(() => crmPipelineStats(scopedDeals), [scopedDeals]);
  const activityKpis = useMemo(() => crmActivityStats(scopedActivities), [scopedActivities]);

  const primaryAction = () => {
    if (onCompanies) {
      return (
        <Button
          size="sm"
          className="h-9 rounded-full bg-[#008080] px-4 text-xs font-semibold text-white shadow-xs hover:bg-[#007070] cursor-pointer"
          onClick={() => setCompanyOpen(true)}
        >
          <Plus className="size-3.5 stroke-[2.5]" />
          Add Company
        </Button>
      );
    }
    if (onContacts) {
      return (
        <Button
          size="sm"
          className="h-9 rounded-full bg-[#008080] px-4 text-xs font-semibold text-white shadow-xs hover:bg-[#007070] cursor-pointer"
          onClick={() => setContactOpen(true)}
        >
          <Plus className="size-3.5 stroke-[2.5]" />
          Add Contact
        </Button>
      );
    }
    if (onActivities) {
      return (
        <Button
          size="sm"
          className="h-9 rounded-full bg-[#008080] px-4 text-xs font-semibold text-white shadow-xs hover:bg-[#007070] cursor-pointer"
          onClick={() => setActivityOpen(true)}
        >
          <Plus className="size-3.5 stroke-[2.5]" />
          Log Activity
        </Button>
      );
    }
    return (
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          className="h-9 rounded-full border-[#E9E4DC] bg-white px-3.5 text-xs font-semibold text-[#171717] shadow-2xs hover:bg-[#FAF6EE] cursor-pointer"
          onClick={() => setDealModal({ open: true, kind: "lead" })}
        >
          <Plus className="size-3.5" />
          Add Lead
        </Button>
        <Button
          size="sm"
          className="h-9 rounded-full bg-[#008080] px-4 text-xs font-semibold text-white shadow-xs hover:bg-[#007070] cursor-pointer"
          onClick={() => setDealModal({ open: true, kind: "deal" })}
        >
          <Plus className="size-3.5 stroke-[2.5]" />
          Add Deal
        </Button>
      </div>
    );
  };

  const searchObj = {
    ...(projectId !== "all" ? { project: projectId } : {}),
    ...(range !== "30d" ? { range } : {}),
  };

  return (
    <CrmCtx.Provider value={{ projectId, range, setProjectId, setRange }}>
      <div className="space-y-5">
        {/* 1. Header */}
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#E9E4DC] bg-[#FAF6EE] px-2.5 py-0.5 text-[11px] font-medium text-[#57534E]">
              <span className="size-1.5 rounded-full bg-[#008080]" />
              Sales &amp; CRM Workspace
            </div>
            <h1 className="mt-1.5 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171717]">
              Sales CRM
            </h1>
            <p className="mt-0.5 text-xs sm:text-sm text-[#6B7280]">
              Manage leads, companies, deals, and project conversions in one place.
            </p>
          </div>

          <div
            className={cn(
              "flex flex-wrap items-center gap-2",
              ui?.aiOpen && "sm:justify-end",
            )}
          >
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger
                className="h-9 min-w-40 rounded-full border border-[#E9E4DC] bg-white text-xs font-medium text-[#171717] shadow-2xs hover:bg-[#FAF6EE] cursor-pointer"
                aria-label="CRM project filter"
              >
                <div className="flex items-center gap-2 truncate">
                  {activeProject ? (
                    <span
                      className={cn(
                        "flex size-4.5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-primary-foreground",
                        colorClass(activeProject.color),
                      )}
                    >
                      {activeProject.name[0]}
                    </span>
                  ) : (
                    <span className="size-2 shrink-0 rounded-full bg-[#008080]" />
                  )}
                  <SelectValue />
                </div>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Projects</SelectItem>
                {state.projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={range} onValueChange={(v) => setRange(v as CrmDateRange)}>
              <SelectTrigger
                className="h-9 w-36 rounded-full border border-[#E9E4DC] bg-white text-xs font-medium text-[#171717] shadow-2xs hover:bg-[#FAF6EE] cursor-pointer"
                aria-label="CRM date range"
              >
                <div className="flex items-center gap-1.5">
                  <CalendarDays className="size-3.5 text-muted-foreground" />
                  <SelectValue />
                </div>
              </SelectTrigger>
              <SelectContent>
                {CRM_DATE_RANGES.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {ui?.askAI && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  ui.askAI(
                    `Review our Sales CRM pipeline${activeProject ? ` for ${activeProject.name}` : ""}: ${dealKpis.openDeals} open deals (${formatCrmCurrency(dealKpis.pipelineValue)}), ${dealKpis.winRate}% win rate, and ${activityKpis.openReminders} open follow-ups. Highlight top priorities and next actions.`,
                  )
                }
                className="h-9 rounded-full border-[#E9E4DC] bg-white hover:bg-[#FAF6EE] text-xs font-semibold text-[#171717] shadow-2xs gap-1.5 px-3.5 cursor-pointer"
              >
                <Bot className="size-3.5 text-[#008080]" />
                Ask AI
              </Button>
            )}

            {primaryAction()}
          </div>
        </div>

        {/* 2. Integrated Sales Overview Banner Card (Consistent with Overview, Tasks, Timeline) */}
        <div
          className={cn(
            "sales-overview-card relative overflow-hidden rounded-[20px] border border-[#E9E4DC] p-4 sm:p-5 shadow-[0_3px_12px_rgba(0,0,0,0.04)] min-h-[112px] justify-between gap-4",
            !bannerBg && "bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]",
            ui?.aiOpen
              ? "flex flex-col 2xl:flex-row 2xl:items-center"
              : "flex flex-col lg:flex-row lg:items-center",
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
              fill="url(#crm-wave-1)"
            />
            <path
              d="M0,130 C140,75 280,140 420,95 C500,65 560,105 600,115 L600,130 Z"
              fill="url(#crm-wave-2)"
            />
            <defs>
              <linearGradient id="crm-wave-1" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#EADECB" stopOpacity="0.4" />
                <stop offset="100%" stopColor="#DFD2BC" stopOpacity="0.7" />
              </linearGradient>
              <linearGradient id="crm-wave-2" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#F5ECE0" stopOpacity="0.3" />
                <stop offset="100%" stopColor="#EADECB" stopOpacity="0.5" />
              </linearGradient>
            </defs>
          </svg>

          {/* Left: Title */}
          <div className="relative z-10 flex items-center gap-3.5 min-w-0">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[#F7EFE2] text-[#8C6D3F] shadow-2xs">
              <Briefcase className="size-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#171717] tracking-tight">
                Sales Overview
              </h2>
              <p className="text-xs text-[#6B7280] truncate">
                {activeProject ? `Scoped to ${activeProject.name}` : "Pipeline value, win rate, accounts, and follow-ups."}
              </p>
            </div>
          </div>

          {/* Right: 4 Integrated Metrics */}
          <div
            className={cn(
              "relative z-10 items-center flex-1",
              ui?.aiOpen
                ? "grid grid-cols-2 sm:grid-cols-4 gap-2.5 w-full 2xl:max-w-2xl"
                : "grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 max-w-2xl",
            )}
          >
            {/* 1. Open Deals */}
            <div className="flex items-center gap-2.5 min-w-0 rounded-xl bg-white/60 sm:bg-transparent border border-[#E9E4DC]/60 sm:border-none sm:border-l sm:border-[#E9E4DC]/80 p-2 sm:p-0 sm:pl-3.5">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[#F7EFE2] text-[#8C6D3F]">
                <TrendingUp className="size-4" />
              </div>
              <div className="min-w-0">
                <p className="text-lg sm:text-xl font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                  {dealKpis.openDeals}
                  <span className="text-xs font-medium text-[#6B7280] ml-1">/ {dealKpis.totalDeals}</span>
                </p>
                <p className="text-[11px] text-[#6B7280] font-medium mt-1 truncate">
                  Open Deals
                </p>
              </div>
            </div>

            {/* 2. Pipeline Value */}
            <div className="flex items-center gap-2.5 min-w-0 rounded-xl bg-white/60 sm:bg-transparent border border-[#E9E4DC]/60 sm:border-none sm:border-l sm:border-[#E9E4DC]/80 p-2 sm:p-0 sm:pl-3.5">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[#E6F4F4] text-[#008080]">
                <CheckCircle2 className="size-4" />
              </div>
              <div className="min-w-0">
                <p className="text-lg sm:text-xl font-bold text-[#171717] leading-none tracking-tight tabular-nums truncate">
                  {formatCrmCurrency(dealKpis.pipelineValue)}
                </p>
                <p className="text-[11px] text-[#6B7280] font-medium mt-1 truncate">
                  Pipeline Value
                </p>
              </div>
            </div>

            {/* 3. Win Rate */}
            <div className="flex items-center gap-2.5 min-w-0 rounded-xl bg-white/60 sm:bg-transparent border border-[#E9E4DC]/60 sm:border-none sm:border-l sm:border-[#E9E4DC]/80 p-2 sm:p-0 sm:pl-3.5">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[#EAF5EE] text-[#1E7E4E]">
                <Sparkles className="size-4" />
              </div>
              <div className="min-w-0">
                <p className="text-lg sm:text-xl font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                  {dealKpis.winRate}%
                </p>
                <p className="text-[11px] text-[#6B7280] font-medium mt-1 truncate">
                  Win Rate
                </p>
              </div>
            </div>

            {/* 4. Accounts & Follow-ups */}
            <div className="flex items-center gap-2.5 min-w-0 rounded-xl bg-white/60 sm:bg-transparent border border-[#E9E4DC]/60 sm:border-none sm:border-l sm:border-[#E9E4DC]/80 p-2 sm:p-0 sm:pl-3.5">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[#F3EFEA] text-[#57534E]">
                {onActivities ? <Clock className="size-4" /> : <Building2 className="size-4" />}
              </div>
              <div className="min-w-0">
                <p className="text-lg sm:text-xl font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                  {onActivities ? activityKpis.openReminders : scopedCompanies.length}
                </p>
                <p className="text-[11px] text-[#6B7280] font-medium mt-1 truncate">
                  {onActivities ? "Open Reminders" : "Companies"}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* 3. Navigation Tabs + AI Quick Chips */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <nav
            aria-label="Sales CRM sections"
            className={cn(
              "inline-flex items-center gap-1 overflow-x-auto border border-[#E9E4DC] p-1 w-fit max-w-full",
              tabStyle === "minimal"
                ? "border-0 border-b rounded-none bg-transparent p-0 gap-5"
                : tabStyle === "rounded"
                  ? "rounded-xl"
                  : "rounded-full",
            )}
            style={tabStyle === "minimal" ? undefined : { backgroundColor: tabContainerColor }}
          >
            {CRM_TABS.map((tab) => {
              const active =
                pathname === tab.to || (tab.to === "/sales/pipeline" && pathname === "/sales");
              return (
                <Link
                  key={tab.to}
                  to={tab.to}
                  search={searchObj}
                  className={cn(
                    "whitespace-nowrap px-4 py-1.5 text-xs transition-colors",
                    tabStyle === "minimal"
                      ? cn(
                          "px-0 pb-2 border-b-2 rounded-none",
                          active
                            ? "font-semibold text-[#171717] border-[#008080]"
                            : "text-[#6B7280] border-transparent hover:text-[#171717]",
                        )
                      : cn(
                          tabStyle === "rounded" ? "rounded-lg" : "rounded-full",
                          active
                            ? "font-semibold text-[#171717] shadow-2xs border border-[#E9E4DC]/80"
                            : "text-[#6B7280] hover:text-[#171717] hover:bg-black/5",
                        ),
                  )}
                  style={
                    active && tabStyle !== "minimal"
                      ? { backgroundColor: tabColor }
                      : undefined
                  }
                >
                  {tab.label}
                </Link>
              );
            })}
          </nav>

          {ui?.askAI && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#008080] shrink-0 mr-0.5">
                <Sparkles className="size-3" />
                Ask AI:
              </span>
              {[
                {
                  label: "Pipeline health",
                  prompt: "Analyze our current sales pipeline, identify stalled deals, and suggest next steps.",
                },
                {
                  label: "Overdue follow-ups",
                  prompt: "List all CRM deals with overdue follow-up dates and draft a prioritized outreach plan.",
                },
                {
                  label: "Won → Project kickoff",
                  prompt: "Check Closed Won deals and suggest project kickoff tasks for each client.",
                },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => ui.askAI(chip.prompt)}
                  className="rounded-full border border-[#E9E4DC] bg-[#FAF6EE] px-2.5 py-1 text-[11px] font-medium text-[#57534E] hover:text-[#008080] hover:border-[#008080]/40 transition-colors shadow-2xs cursor-pointer shrink-0 whitespace-nowrap"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <CrmSetupBanner />

        {children}

        <DealDialog
          open={dealModal.open}
          onOpenChange={(open) => setDealModal((prev) => ({ ...prev, open }))}
          defaultKind={dealModal.kind}
          defaultProjectId={projectId}
        />
        <CompanyDialog
          open={companyOpen}
          onOpenChange={setCompanyOpen}
          defaultProjectId={projectId}
        />
        <ContactDialog
          open={contactOpen}
          onOpenChange={setContactOpen}
          defaultProjectId={projectId}
        />
        <ActivityDialog
          open={activityOpen}
          onOpenChange={setActivityOpen}
          defaultProjectId={projectId}
        />
      </div>
    </CrmCtx.Provider>
  );
}
