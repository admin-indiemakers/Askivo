import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import { MoreHorizontal, Search } from "lucide-react";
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
import { crmCompanyById, crmContactStats, filterCrmByProjectAndRange } from "@/lib/selectors";
import { CRM_CONTACT_STATUSES, type CrmContact } from "@/lib/types";
import { Empty, Panel } from "@/components/nexus/bits";
import {
  ContactAvatar,
  ContactStatusPill,
  CrmPagination,
} from "@/components/nexus/crm-bits";
import { useWorkspaceSettings } from "@/lib/workspace-settings-hook";
import { cn } from "@/lib/utils";
import { ActivityDialog, ContactDetailSheet, ContactDialog } from "@/components/nexus/crm-dialogs";
import { useSalesCrmFilters } from "@/components/nexus/crm-shell";

export const Route = createFileRoute("/_authenticated/sales/contacts")({
  head: pageHead("CRM Contacts", "Manage customer contacts, companies, and communication history."),
  component: SalesContactsPage,
});

const PAGE_SIZE = 10;

export function SalesContactsPage() {
  const { state } = useStore();
  const { deleteCrmContact } = useActions();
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
  const [companyFilter, setCompanyFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState<CrmContact | null>(null);
  const [editContact, setEditContact] = useState<{ open: boolean; contact: CrmContact | null }>({
    open: false,
    contact: null,
  });
  const [activityTarget, setActivityTarget] = useState<CrmContact | null>(null);
  const [activityOpen, setActivityOpen] = useState(false);

  const scopedContacts = useMemo(
    () => filterCrmByProjectAndRange(state.crmContacts, projectId, range),
    [state.crmContacts, projectId, range],
  );

  const kpis = useMemo(() => crmContactStats(scopedContacts), [scopedContacts]);

  const roleOptions = useMemo(
    () =>
      Array.from(new Set(scopedContacts.map((c) => c.designation.trim()).filter(Boolean))).sort(),
    [scopedContacts],
  );

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return scopedContacts.filter((c) => {
      if (companyFilter !== "all" && c.companyId !== companyFilter) return false;
      if (roleFilter !== "all" && c.designation.trim() !== roleFilter) return false;
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      if (!query) return true;
      const compName = crmCompanyById(state, c.companyId)?.name.toLowerCase() ?? "";
      return (
        c.name.toLowerCase().includes(query) ||
        c.email.toLowerCase().includes(query) ||
        c.phone.toLowerCase().includes(query) ||
        c.designation.toLowerCase().includes(query) ||
        compName.includes(query)
      );
    });
  }, [scopedContacts, companyFilter, roleFilter, statusFilter, q, state]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const rows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const activeDetail = selected
    ? (state.crmContacts.find((c) => c.id === selected.id) ?? null)
    : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B7280] px-1">
        <span className="font-semibold text-[#171717]">{kpis.totalContacts}</span> contacts
        <span>·</span>
        <span className="font-semibold text-emerald-700">{kpis.activeContacts}</span> active
        <span>·</span>
        <span className="font-semibold text-[#171717]">{kpis.contacted30d}</span> contacted in 30d ({kpis.responseRate}% response)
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
              aria-label="Search contacts"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Search contacts…"
              className="h-9 rounded-full border-[#E9E4DC] bg-white pl-8 text-xs font-medium text-[#171717] shadow-2xs"
            />
          </div>
          <Select
            value={companyFilter}
            onValueChange={(v) => {
              setCompanyFilter(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="h-9 w-40 rounded-full border-[#E9E4DC] bg-white text-xs font-medium text-[#171717] shadow-2xs" aria-label="Filter by company">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Companies</SelectItem>
              {state.crmCompanies
                .filter((c) => projectId === "all" || c.projectId === projectId)
                .map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <Select
            value={roleFilter}
            onValueChange={(v) => {
              setRoleFilter(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="h-9 w-36 rounded-full border-[#E9E4DC] bg-white text-xs font-medium text-[#171717] shadow-2xs" aria-label="Filter by role">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Roles</SelectItem>
              {roleOptions.map((r) => (
                <SelectItem key={r} value={r}>
                  {r}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={statusFilter}
            onValueChange={(v) => {
              setStatusFilter(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="h-9 w-36 rounded-full border-[#E9E4DC] bg-white text-xs font-medium text-[#171717] shadow-2xs" aria-label="Filter by status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              {CRM_CONTACT_STATUSES.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {rows.length === 0 ? (
          <Empty
            title="No contacts found"
            hint="Add contacts and link them to companies and projects."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E8E3D8] bg-[#FAF8F5] text-[11px] font-medium uppercase tracking-wide text-muted-foreground dark:border-border dark:bg-muted/30">
                <tr>
                  <th className="px-4 py-2.5">Contact</th>
                  <th className="px-3 py-2.5">Company</th>
                  <th className="px-3 py-2.5">Role</th>
                  <th className="px-3 py-2.5">Email</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Last Contact</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => {
                  const company = crmCompanyById(state, c.companyId);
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
                          <ContactAvatar name={c.name} />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-foreground">{c.name}</p>
                            {c.phone && (
                              <p className="truncate text-[11px] text-muted-foreground">
                                {c.phone}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs">{company?.name ?? "—"}</td>
                      <td className="px-3 py-3 text-xs text-muted-foreground">
                        {c.designation || "—"}
                      </td>
                      <td className="px-3 py-3 text-xs text-muted-foreground">{c.email || "—"}</td>
                      <td className="px-3 py-3">
                        <ContactStatusPill status={c.status} />
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-xs text-muted-foreground">
                        {c.lastContactedAt
                          ? formatDistanceToNow(new Date(c.lastContactedAt), { addSuffix: true })
                          : "Not yet"}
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
                              Communication history
                            </DropdownMenuItem>
                            {canEdit && (
                              <DropdownMenuItem
                                onClick={() => setEditContact({ open: true, contact: c })}
                              >
                                Edit contact
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              onClick={() => {
                                setActivityTarget(c);
                                setActivityOpen(true);
                              }}
                            >
                              Log activity
                            </DropdownMenuItem>
                            {canDel && (
                              <DropdownMenuItem
                                className="text-destructive"
                                onClick={() =>
                                  void deleteCrmContact(c.id).then(
                                    (ok) => ok && toast.success("Contact removed"),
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
          noun="contacts"
          onPageChange={setPage}
        />
      </Panel>

      <ContactDetailSheet
        contact={activeDetail}
        onClose={() => setSelected(null)}
        onEdit={(c) => {
          setSelected(null);
          setEditContact({ open: true, contact: c });
        }}
        onLogActivity={(c) => {
          setActivityTarget(c);
          setActivityOpen(true);
        }}
      />

      <ContactDialog
        open={editContact.open}
        onOpenChange={(open) => setEditContact((prev) => ({ ...prev, open }))}
        contact={editContact.contact}
        defaultProjectId={projectId}
      />

      <ActivityDialog
        open={activityOpen}
        onOpenChange={setActivityOpen}
        defaultContactId={activityTarget?.id}
        defaultCompanyId={activityTarget?.companyId ?? undefined}
        defaultProjectId={activityTarget?.projectId ?? projectId}
      />
    </div>
  );
}
