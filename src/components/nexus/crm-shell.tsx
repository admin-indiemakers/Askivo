import { createContext, useContext, useState, type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { CalendarDays, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useStore } from "@/lib/store";
import { CRM_DATE_RANGES, type CrmDateRange, type CrmDealKind } from "@/lib/types";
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
  const { state } = useStore();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (r) => r.location.pathname });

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

  const primaryAction = () => {
    if (onCompanies) {
      return (
        <Button
          size="sm"
          className="h-9 bg-emerald-600 text-white hover:bg-emerald-700"
          onClick={() => setCompanyOpen(true)}
        >
          <Plus className="size-4" />
          Add Company
        </Button>
      );
    }
    if (onContacts) {
      return (
        <Button
          size="sm"
          className="h-9 bg-emerald-600 text-white hover:bg-emerald-700"
          onClick={() => setContactOpen(true)}
        >
          <Plus className="size-4" />
          Add Contact
        </Button>
      );
    }
    if (onActivities) {
      return (
        <Button
          size="sm"
          className="h-9 bg-emerald-600 text-white hover:bg-emerald-700"
          onClick={() => setActivityOpen(true)}
        >
          <Plus className="size-4" />
          Log Activity
        </Button>
      );
    }
    return (
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          className="h-9"
          onClick={() => setDealModal({ open: true, kind: "lead" })}
        >
          <Plus className="size-4" />
          Add Lead
        </Button>
        <Button
          size="sm"
          className="h-9 bg-emerald-600 text-white hover:bg-emerald-700"
          onClick={() => setDealModal({ open: true, kind: "deal" })}
        >
          <Plus className="size-4" />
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
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight md:text-[28px]">Sales CRM</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Manage leads, companies, deals, and conversions across projects.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger
                className="h-9 min-w-44 bg-white dark:bg-card"
                aria-label="CRM project filter"
              >
                <div className="flex items-center gap-2 truncate">
                  {activeProject ? (
                    <span
                      className={cn(
                        "flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-primary-foreground",
                        colorClass(activeProject.color),
                      )}
                    >
                      {activeProject.name[0]}
                    </span>
                  ) : (
                    <span className="size-2.5 shrink-0 rounded-full bg-emerald-600" />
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
              <SelectTrigger className="h-9 w-38 bg-white dark:bg-card" aria-label="CRM date range">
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

            {primaryAction()}
          </div>
        </div>

        <nav
          aria-label="Sales CRM sections"
          className="flex items-center gap-6 overflow-x-auto border-b border-[#E8E3D8] dark:border-border"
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
                  "-mb-px whitespace-nowrap border-b-2 pb-2.5 text-sm transition-colors",
                  active
                    ? "border-emerald-600 font-semibold text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>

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
