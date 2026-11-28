import { useEffect, useState } from "react";
import { format, formatDistanceToNow } from "date-fns";
import { Building2, Check, Mail, Phone, Plus, Trash2, User } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useActions, useStore, uid } from "@/lib/store";
import {
  canAssignTo,
  canEditCrmActivity,
  canEditCrmDeal,
  canEditCrmOwner,
  canManage,
} from "@/lib/permissions";
import {
  companyDealValue,
  crmCompanyById,
  crmContactById,
  crmDealById,
  formatCrmCurrency,
  memberById,
  projectById,
} from "@/lib/selectors";
import {
  CRM_ACTIVITY_TYPES,
  CRM_COMPANY_SIZES,
  CRM_COMPANY_STATUSES,
  CRM_CONTACT_STATUSES,
  CRM_DEAL_STAGES,
  PRIORITIES,
  type CrmActivity,
  type CrmActivityType,
  type CrmCompany,
  type CrmCompanyStatus,
  type CrmContact,
  type CrmContactStatus,
  type CrmDeal,
  type CrmDealKind,
  type CrmDealStage,
  type Priority,
} from "@/lib/types";
import { d } from "@/lib/seed";
import { Bar, MemberAvatar } from "./bits";
import {
  ACTIVITY_TYPE_META,
  ActivityTypePill,
  CompanyAvatar,
  CompanyStatusPill,
  ContactAvatar,
  ContactStatusPill,
  DealStagePill,
} from "./crm-bits";
import { cn } from "@/lib/utils";

function Field({
  label,
  error,
  children,
  className,
}: {
  label: string;
  error?: string | undefined;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label className="text-xs">{label}</Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

/* ============================================================================
   1. Deal / Lead Dialog (Create & Edit)
   ============================================================================ */
export function DealDialog({
  open,
  onOpenChange,
  deal,
  defaultStage = "new_lead",
  defaultKind = "deal",
  defaultProjectId,
  defaultCompanyId,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  deal?: CrmDeal | null | undefined;
  defaultStage?: CrmDealStage;
  defaultKind?: CrmDealKind;
  defaultProjectId?: string | undefined;
  defaultCompanyId?: string | undefined;
}) {
  const { state } = useStore();
  const { addCrmDeal, updateCrmDeal, deleteCrmDeal } = useActions();
  const isEdit = Boolean(deal);
  const canEdit = deal ? canEditCrmDeal(state.myRole, state.meId, deal) : true;
  const manager = canManage(state.myRole);

  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<CrmDealKind>(defaultKind);
  const [stage, setStage] = useState<CrmDealStage>(defaultStage);
  const [value, setValue] = useState("0");
  const [currency, setCurrency] = useState("INR");
  const [companyId, setCompanyId] = useState<string>("none");
  const [contactId, setContactId] = useState<string>("none");
  const [projectId, setProjectId] = useState<string>("none");
  const [assigneeId, setAssigneeId] = useState<string>(state.meId || "none");
  const [followUpDate, setFollowUpDate] = useState<string>(d(3));
  const [priority, setPriority] = useState<Priority>("medium");
  const [source, setSource] = useState("");
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErr("");
    if (deal) {
      setTitle(deal.title);
      setKind(deal.kind);
      setStage(deal.stage);
      setValue(String(deal.value));
      setCurrency(deal.currency || "INR");
      setCompanyId(deal.companyId ?? "none");
      setContactId(deal.contactId ?? "none");
      setProjectId(deal.projectId ?? "none");
      setAssigneeId(deal.assigneeId ?? "none");
      setFollowUpDate(deal.followUpDate || d(3));
      setPriority(deal.priority);
      setSource(deal.source);
      setNotes(deal.notes);
    } else {
      setTitle("");
      setKind(defaultKind);
      setStage(defaultStage);
      setValue("");
      setCurrency("INR");
      setCompanyId(defaultCompanyId ?? "none");
      setContactId("none");
      setProjectId(
        defaultProjectId && defaultProjectId !== "all"
          ? defaultProjectId
          : (state.projects[0]?.id ?? "none"),
      );
      setAssigneeId(state.meId || "none");
      setFollowUpDate(d(3));
      setPriority("medium");
      setSource("");
      setNotes("");
    }
  }, [
    open,
    deal,
    defaultStage,
    defaultKind,
    defaultProjectId,
    defaultCompanyId,
    state.meId,
    state.projects,
  ]);

  const contactsForCompany =
    companyId !== "none"
      ? state.crmContacts.filter((c) => !c.companyId || c.companyId === companyId)
      : state.crmContacts;

  const submit = async () => {
    if (!title.trim()) {
      setErr("Title is required");
      return;
    }
    const parsedVal = Number(value || 0);
    if (Number.isNaN(parsedVal) || parsedVal < 0) {
      setErr("Enter a valid non-negative deal value");
      return;
    }
    const chosenAssignee = assigneeId === "none" ? null : assigneeId;
    if (!canAssignTo(state.myRole, state.meId, chosenAssignee)) {
      setErr("Only admins and project managers can assign deals to other teammates.");
      return;
    }
    setBusy(true);
    const payload = {
      title: title.trim(),
      kind,
      stage,
      value: parsedVal,
      currency,
      companyId: companyId === "none" ? null : companyId,
      contactId: contactId === "none" ? null : contactId,
      projectId: projectId === "none" ? null : projectId,
      assigneeId: chosenAssignee,
      followUpDate: followUpDate || d(3),
      priority,
      source: source.trim(),
      notes: notes.trim(),
    };
    const ok = deal
      ? await updateCrmDeal(deal.id, payload, "updated deal")
      : Boolean(await addCrmDeal(payload));
    setBusy(false);
    if (ok) {
      toast.success(deal ? "Deal updated" : `${kind === "lead" ? "Lead" : "Deal"} added`);
      onOpenChange(false);
    }
  };

  const remove = async () => {
    if (!deal) return;
    setBusy(true);
    const ok = await deleteCrmDeal(deal.id);
    setBusy(false);
    if (ok) {
      toast.success("Deal removed");
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? "Edit deal" : kind === "lead" ? "Add Lead" : "Add Deal"}
          </DialogTitle>
          <DialogDescription>
            Track pipeline opportunities linked to workspace projects, companies, and contacts.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Record type">
            <Select value={kind} onValueChange={(v) => setKind(v as CrmDealKind)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="deal">Deal</SelectItem>
                <SelectItem value="lead">Lead</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Pipeline stage">
            <Select value={stage} onValueChange={(v) => setStage(v as CrmDealStage)}>
              <SelectTrigger>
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
          </Field>
          <Field label="Title / Requirement" error={err} className="col-span-2">
            <Input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Enterprise Platform Rollout"
            />
          </Field>
          <Field label="Company">
            <Select
              value={companyId}
              onValueChange={(v) => {
                setCompanyId(v);
                if (v !== "none") {
                  const comp = crmCompanyById(state, v);
                  if (comp?.projectId && projectId === "none") setProjectId(comp.projectId);
                  if (comp?.primaryContactId) setContactId(comp.primaryContactId);
                }
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No company yet</SelectItem>
                {state.crmCompanies.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Contact">
            <Select value={contactId} onValueChange={setContactId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No contact</SelectItem>
                {contactsForCompany.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Project">
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Unassigned project</SelectItem>
                {state.projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Assigned member">
            <Select value={assigneeId} onValueChange={setAssigneeId} disabled={!manager && isEdit}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Unassigned</SelectItem>
                {state.members
                  .filter((m) => manager || m.id === state.meId)
                  .map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Deal value">
            <div className="flex gap-1.5">
              <Select value={currency} onValueChange={setCurrency}>
                <SelectTrigger className="w-20">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="INR">INR</SelectItem>
                  <SelectItem value="USD">USD</SelectItem>
                  <SelectItem value="EUR">EUR</SelectItem>
                </SelectContent>
              </Select>
              <Input
                type="number"
                min={0}
                step="100"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="250000"
              />
            </div>
          </Field>
          <Field label="Follow-up date">
            <Input
              type="date"
              value={followUpDate}
              onChange={(e) => setFollowUpDate(e.target.value)}
            />
          </Field>
          <Field label="Priority">
            <Select value={priority} onValueChange={(v) => setPriority(v as Priority)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRIORITIES.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Lead source">
            <Input
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="Inbound, Referral, Outbound"
            />
          </Field>
          <Field label="Notes" className="col-span-2">
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="min-h-16"
              placeholder="Scope, key stakeholders, pricing notes…"
            />
          </Field>
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          {isEdit && manager ? (
            <Button variant="destructive" size="sm" disabled={busy} onClick={() => void remove()}>
              <Trash2 className="size-3.5" />
              Delete
            </Button>
          ) : (
            <div />
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              disabled={busy || !canEdit}
              className="bg-emerald-600 text-white hover:bg-emerald-700"
              onClick={() => void submit()}
            >
              {isEdit ? "Save changes" : kind === "lead" ? "Add Lead" : "Add Deal"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ============================================================================
   2. Company Dialog & Detail Sheet
   ============================================================================ */
export function CompanyDialog({
  open,
  onOpenChange,
  company,
  defaultProjectId,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  company?: CrmCompany | null | undefined;
  defaultProjectId?: string | undefined;
}) {
  const { state } = useStore();
  const { addCrmCompany, updateCrmCompany, deleteCrmCompany } = useActions();
  const isEdit = Boolean(company);
  const canEdit = company ? canEditCrmOwner(state.myRole, state.meId, company) : true;
  const manager = canManage(state.myRole);

  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("IT Services");
  const [companySize, setCompanySize] = useState("11-50");
  const [website, setWebsite] = useState("");
  const [projectId, setProjectId] = useState("none");
  const [ownerId, setOwnerId] = useState(state.meId || "none");
  const [primaryContactId, setPrimaryContactId] = useState("none");
  const [status, setStatus] = useState<CrmCompanyStatus>("new_lead");
  const [progress, setProgress] = useState("20");
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErr("");
    if (company) {
      setName(company.name);
      setIndustry(company.industry);
      setCompanySize(company.companySize || "11-50");
      setWebsite(company.website);
      setProjectId(company.projectId ?? "none");
      setOwnerId(company.ownerId ?? "none");
      setPrimaryContactId(company.primaryContactId ?? "none");
      setStatus(company.onboardingStatus);
      setProgress(String(company.onboardingProgress));
      setNotes(company.notes);
    } else {
      setName("");
      setIndustry("IT Services");
      setCompanySize("11-50");
      setWebsite("");
      setProjectId(
        defaultProjectId && defaultProjectId !== "all"
          ? defaultProjectId
          : (state.projects[0]?.id ?? "none"),
      );
      setOwnerId(state.meId || "none");
      setPrimaryContactId("none");
      setStatus("new_lead");
      setProgress("0");
      setNotes("");
    }
  }, [open, company, defaultProjectId, state.meId, state.projects]);

  const submit = async () => {
    const cleanName = name.trim();
    if (!cleanName) {
      setErr("Company name is required");
      return;
    }
    const targetProject = projectId === "none" ? null : projectId;
    const duplicate = state.crmCompanies.find(
      (c) =>
        c.id !== company?.id &&
        c.name.trim().toLowerCase() === cleanName.toLowerCase() &&
        (c.projectId ?? null) === targetProject,
    );
    if (duplicate) {
      setErr("This company already exists in the selected project.");
      return;
    }
    const pct = Math.max(0, Math.min(100, Math.round(Number(progress) || 0)));
    setBusy(true);
    const payload = {
      name: cleanName,
      industry: industry.trim() || "Technology",
      companySize,
      website: website.trim(),
      projectId: targetProject,
      ownerId: ownerId === "none" ? null : ownerId,
      primaryContactId: primaryContactId === "none" ? null : primaryContactId,
      onboardingStatus: status,
      onboardingProgress: status === "onboarded" ? 100 : pct,
      onboardingChecklist: company?.onboardingChecklist ?? [],
      notes: notes.trim(),
    };
    const ok = company
      ? await updateCrmCompany(company.id, payload)
      : Boolean(await addCrmCompany(payload));
    setBusy(false);
    if (ok) {
      toast.success(company ? "Company updated" : "Company added");
      onOpenChange(false);
    }
  };

  const remove = async () => {
    if (!company) return;
    setBusy(true);
    const ok = await deleteCrmCompany(company.id);
    setBusy(false);
    if (ok) {
      toast.success("Company removed");
      onOpenChange(false);
    }
  };

  const companyContacts = company
    ? state.crmContacts.filter((c) => c.companyId === company.id)
    : state.crmContacts;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit company" : "Add Company"}</DialogTitle>
          <DialogDescription>
            Store company details, onboarding progress, and project association.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Company name" error={err} className="col-span-2">
            <Input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Acme Cloud Corp"
            />
          </Field>
          <Field label="Industry">
            <Input
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              placeholder="IT Services, SaaS, EdTech…"
            />
          </Field>
          <Field label="Company size">
            <Select value={companySize} onValueChange={setCompanySize}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CRM_COMPANY_SIZES.map((sz) => (
                  <SelectItem key={sz} value={sz}>
                    {sz} employees
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Project">
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Unassigned project</SelectItem>
                {state.projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Account owner">
            <Select value={ownerId} onValueChange={setOwnerId} disabled={!manager && isEdit}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Unassigned</SelectItem>
                {state.members.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Onboarding status">
            <Select
              value={status}
              onValueChange={(v) => {
                const next = v as CrmCompanyStatus;
                setStatus(next);
                if (next === "onboarded") setProgress("100");
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CRM_COMPANY_STATUSES.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Onboarding progress (%)">
            <Input
              type="number"
              min={0}
              max={100}
              value={progress}
              onChange={(e) => setProgress(e.target.value)}
            />
          </Field>
          <Field label="Primary contact">
            <Select value={primaryContactId} onValueChange={setPrimaryContactId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None selected</SelectItem>
                {companyContacts.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Website">
            <Input
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://example.com"
            />
          </Field>
          <Field label="Notes" className="col-span-2">
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="min-h-16"
            />
          </Field>
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          {isEdit && manager ? (
            <Button variant="destructive" size="sm" disabled={busy} onClick={() => void remove()}>
              <Trash2 className="size-3.5" />
              Delete
            </Button>
          ) : (
            <div />
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              disabled={busy || !canEdit}
              className="bg-emerald-600 text-white hover:bg-emerald-700"
              onClick={() => void submit()}
            >
              {isEdit ? "Save changes" : "Add Company"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CompanyDetailSheet({
  company,
  onClose,
  onEdit,
  onAddDeal,
  onAddContact,
}: {
  company: CrmCompany | null;
  onClose: () => void;
  onEdit: (c: CrmCompany) => void;
  onAddDeal: (c: CrmCompany) => void;
  onAddContact: (c: CrmCompany) => void;
}) {
  const { state } = useStore();
  const { updateCrmCompany } = useActions();
  const [stepTitle, setStepTitle] = useState("");

  if (!company) return <Sheet open={false} />;

  const contacts = state.crmContacts.filter((c) => c.companyId === company.id);
  const deals = state.crmDeals.filter((d) => d.companyId === company.id);
  const activities = state.crmActivities.filter((a) => a.companyId === company.id).slice(0, 6);
  const project = projectById(state, company.projectId);
  const totalValue = companyDealValue(company.id, state.crmDeals);
  const canEdit = canEditCrmOwner(state.myRole, state.meId, company);

  const toggleStep = async (stepId: string, done: boolean) => {
    const next = company.onboardingChecklist.map((s) => (s.id === stepId ? { ...s, done } : s));
    const pct = next.length
      ? Math.round((next.filter((s) => s.done).length / next.length) * 100)
      : company.onboardingProgress;
    await updateCrmCompany(company.id, {
      onboardingChecklist: next,
      onboardingProgress: pct,
      ...(pct === 100 ? { onboardingStatus: "onboarded" as CrmCompanyStatus } : {}),
    });
  };

  const addStep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stepTitle.trim()) return;
    const next = [
      ...company.onboardingChecklist,
      { id: uid("step"), title: stepTitle.trim(), done: false },
    ];
    const pct = Math.round((next.filter((s) => s.done).length / next.length) * 100);
    setStepTitle("");
    await updateCrmCompany(company.id, {
      onboardingChecklist: next,
      onboardingProgress: pct,
    });
  };

  return (
    <Sheet open={!!company} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg p-5 sm:p-6">
        <div className="space-y-5 pt-2">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <CompanyAvatar name={company.name} className="size-10 text-sm" />
              <div>
                <SheetTitle className="text-lg">{company.name}</SheetTitle>
                <SheetDescription className="text-xs">
                  {company.industry} · {company.companySize} employees
                  {project ? ` · ${project.name}` : ""}
                </SheetDescription>
              </div>
            </div>
            {canEdit && (
              <Button variant="outline" size="sm" onClick={() => onEdit(company)}>
                Edit
              </Button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-xl border bg-muted/30 p-3 text-xs">
            <div>
              <p className="text-muted-foreground">Status</p>
              <div className="mt-1">
                <CompanyStatusPill status={company.onboardingStatus} />
              </div>
            </div>
            <div>
              <p className="text-muted-foreground">Total Deal Value</p>
              <p className="mt-1 text-sm font-semibold">{formatCrmCurrency(totalValue)}</p>
            </div>
            <div className="col-span-2">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Onboarding Progress</span>
                <span className="font-semibold tabular-nums">{company.onboardingProgress}%</span>
              </div>
              <Bar value={company.onboardingProgress} tone="chart-3" className="mt-1.5" />
            </div>
          </div>

          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Onboarding Checklist ({company.onboardingChecklist.filter((s) => s.done).length}/
              {company.onboardingChecklist.length})
            </h3>
            <div className="space-y-1">
              {company.onboardingChecklist.map((s) => (
                <label
                  key={s.id}
                  className="flex items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-muted/40"
                >
                  <Checkbox
                    checked={s.done}
                    disabled={!canEdit}
                    onCheckedChange={(c) => void toggleStep(s.id, !!c)}
                  />
                  <span className={s.done ? "text-muted-foreground line-through" : ""}>
                    {s.title}
                  </span>
                </label>
              ))}
            </div>
            {canEdit && (
              <form className="flex gap-2" onSubmit={(e) => void addStep(e)}>
                <Input
                  value={stepTitle}
                  onChange={(e) => setStepTitle(e.target.value)}
                  placeholder="Add onboarding milestone…"
                  className="h-8 text-xs"
                />
                <Button size="sm" variant="outline" type="submit">
                  <Plus className="size-3.5" />
                </Button>
              </form>
            )}
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Contacts ({contacts.length})
              </h3>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs"
                onClick={() => onAddContact(company)}
              >
                <Plus className="size-3" /> Add Contact
              </Button>
            </div>
            {contacts.length === 0 ? (
              <p className="text-xs text-muted-foreground">No contacts linked yet.</p>
            ) : (
              <div className="space-y-1.5">
                {contacts.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center gap-2.5 rounded-lg border px-3 py-2 text-xs"
                  >
                    <ContactAvatar name={c.name} className="size-6 text-[9px]" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium truncate">{c.name}</p>
                      <p className="text-muted-foreground truncate">
                        {c.designation || "Contact"} {c.email ? `· ${c.email}` : ""}
                      </p>
                    </div>
                    <ContactStatusPill status={c.status} />
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Deals ({deals.length})
              </h3>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs"
                onClick={() => onAddDeal(company)}
              >
                <Plus className="size-3" /> Add Deal
              </Button>
            </div>
            {deals.length === 0 ? (
              <p className="text-xs text-muted-foreground">No deals linked yet.</p>
            ) : (
              <div className="space-y-1.5">
                {deals.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">{d.title}</p>
                      <p className="text-muted-foreground">
                        {formatCrmCurrency(d.value, d.currency)}
                      </p>
                    </div>
                    <DealStagePill stage={d.stage} />
                  </div>
                ))}
              </div>
            )}
          </section>

          {activities.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Recent Activities
              </h3>
              <div className="space-y-1.5">
                {activities.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs"
                  >
                    <span className="truncate font-medium">{a.title}</span>
                    <ActivityTypePill type={a.type} />
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/* ============================================================================
   3. Contact Dialog & Detail Sheet
   ============================================================================ */
export function ContactDialog({
  open,
  onOpenChange,
  contact,
  defaultProjectId,
  defaultCompanyId,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  contact?: CrmContact | null | undefined;
  defaultProjectId?: string | undefined;
  defaultCompanyId?: string | undefined;
}) {
  const { state } = useStore();
  const { addCrmContact, updateCrmContact, deleteCrmContact } = useActions();
  const isEdit = Boolean(contact);
  const canEdit = contact ? canEditCrmOwner(state.myRole, state.meId, contact) : true;
  const manager = canManage(state.myRole);

  const [name, setName] = useState("");
  const [companyId, setCompanyId] = useState("none");
  const [projectId, setProjectId] = useState("none");
  const [designation, setDesignation] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [status, setStatus] = useState<CrmContactStatus>("active");
  const [ownerId, setOwnerId] = useState(state.meId || "none");
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErr("");
    if (contact) {
      setName(contact.name);
      setCompanyId(contact.companyId ?? "none");
      setProjectId(contact.projectId ?? "none");
      setDesignation(contact.designation);
      setEmail(contact.email);
      setPhone(contact.phone);
      setStatus(contact.status);
      setOwnerId(contact.ownerId ?? "none");
      setNotes(contact.notes);
    } else {
      setName("");
      setCompanyId(defaultCompanyId ?? "none");
      setProjectId(
        defaultProjectId && defaultProjectId !== "all"
          ? defaultProjectId
          : (state.projects[0]?.id ?? "none"),
      );
      setDesignation("");
      setEmail("");
      setPhone("");
      setStatus("active");
      setOwnerId(state.meId || "none");
      setNotes("");
    }
  }, [open, contact, defaultCompanyId, defaultProjectId, state.meId, state.projects]);

  const submit = async () => {
    const cleanName = name.trim();
    if (!cleanName) {
      setErr("Contact name is required");
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    const targetCompany = companyId === "none" ? null : companyId;
    if (cleanEmail) {
      const dup = state.crmContacts.find(
        (c) =>
          c.id !== contact?.id &&
          c.email.trim().toLowerCase() === cleanEmail &&
          (c.companyId ?? null) === targetCompany,
      );
      if (dup) {
        setErr("A contact with this email already exists for this company.");
        return;
      }
    }
    setBusy(true);
    const payload = {
      name: cleanName,
      companyId: targetCompany,
      projectId: projectId === "none" ? null : projectId,
      designation: designation.trim(),
      email: email.trim(),
      phone: phone.trim(),
      status,
      ownerId: ownerId === "none" ? null : ownerId,
      lastContactedAt: contact?.lastContactedAt ?? null,
      notes: notes.trim(),
    };
    const ok = contact
      ? await updateCrmContact(contact.id, payload)
      : Boolean(await addCrmContact(payload));
    setBusy(false);
    if (ok) {
      toast.success(contact ? "Contact updated" : "Contact added");
      onOpenChange(false);
    }
  };

  const remove = async () => {
    if (!contact) return;
    setBusy(true);
    const ok = await deleteCrmContact(contact.id);
    setBusy(false);
    if (ok) {
      toast.success("Contact removed");
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit contact" : "Add Contact"}</DialogTitle>
          <DialogDescription>
            Associate contacts with companies, projects, and communication logs.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Full name" error={err} className="col-span-2">
            <Input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Rahul Mehta"
            />
          </Field>
          <Field label="Company">
            <Select
              value={companyId}
              onValueChange={(v) => {
                setCompanyId(v);
                if (v !== "none") {
                  const comp = crmCompanyById(state, v);
                  if (comp?.projectId) setProjectId(comp.projectId);
                }
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Independent / No company</SelectItem>
                {state.crmCompanies.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Designation / Role">
            <Input
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
              placeholder="HR Head, CTO, Founder…"
            />
          </Field>
          <Field label="Email">
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
            />
          </Field>
          <Field label="Phone">
            <Input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
            />
          </Field>
          <Field label="Status">
            <Select value={status} onValueChange={(v) => setStatus(v as CrmContactStatus)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CRM_CONTACT_STATUSES.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Project">
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Unassigned project</SelectItem>
                {state.projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Owner" className="col-span-2">
            <Select value={ownerId} onValueChange={setOwnerId} disabled={!manager && isEdit}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Unassigned</SelectItem>
                {state.members.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Notes" className="col-span-2">
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="min-h-16"
            />
          </Field>
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          {isEdit && manager ? (
            <Button variant="destructive" size="sm" disabled={busy} onClick={() => void remove()}>
              <Trash2 className="size-3.5" />
              Delete
            </Button>
          ) : (
            <div />
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              disabled={busy || !canEdit}
              className="bg-emerald-600 text-white hover:bg-emerald-700"
              onClick={() => void submit()}
            >
              {isEdit ? "Save changes" : "Add Contact"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ContactDetailSheet({
  contact,
  onClose,
  onEdit,
  onLogActivity,
}: {
  contact: CrmContact | null;
  onClose: () => void;
  onEdit: (c: CrmContact) => void;
  onLogActivity: (c: CrmContact) => void;
}) {
  const { state } = useStore();
  if (!contact) return <Sheet open={false} />;

  const company = crmCompanyById(state, contact.companyId);
  const project = projectById(state, contact.projectId);
  const history = state.crmActivities.filter((a) => a.contactId === contact.id);
  const canEdit = canEditCrmOwner(state.myRole, state.meId, contact);

  return (
    <Sheet open={!!contact} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg p-5 sm:p-6">
        <div className="space-y-5 pt-2">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <ContactAvatar name={contact.name} className="size-10 text-xs" />
              <div>
                <SheetTitle className="text-lg">{contact.name}</SheetTitle>
                <SheetDescription className="text-xs">
                  {contact.designation || "Contact"}
                  {company ? ` · ${company.name}` : ""}
                </SheetDescription>
              </div>
            </div>
            <div className="flex gap-1.5">
              <Button size="sm" variant="outline" onClick={() => onLogActivity(contact)}>
                + Log Activity
              </Button>
              {canEdit && (
                <Button size="sm" variant="outline" onClick={() => onEdit(contact)}>
                  Edit
                </Button>
              )}
            </div>
          </div>

          <div className="grid gap-2 rounded-xl border bg-muted/30 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Status</span>
              <ContactStatusPill status={contact.status} />
            </div>
            {contact.email && (
              <div className="flex items-center gap-2">
                <Mail className="size-3.5 text-muted-foreground" />
                <span>{contact.email}</span>
              </div>
            )}
            {contact.phone && (
              <div className="flex items-center gap-2">
                <Phone className="size-3.5 text-muted-foreground" />
                <span>{contact.phone}</span>
              </div>
            )}
            {company && (
              <div className="flex items-center gap-2">
                <Building2 className="size-3.5 text-muted-foreground" />
                <span>{company.name}</span>
              </div>
            )}
            {project && (
              <div className="flex items-center gap-2">
                <User className="size-3.5 text-muted-foreground" />
                <span>Project: {project.name}</span>
              </div>
            )}
          </div>

          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Communication History ({history.length})
            </h3>
            {history.length === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                No communication history logged yet.
              </p>
            ) : (
              <div className="space-y-2">
                {history.map((a) => {
                  const meta = ACTIVITY_TYPE_META[a.type];
                  const Icon = meta.icon;
                  return (
                    <div key={a.id} className="rounded-xl border bg-card p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              "flex size-6 items-center justify-center rounded-md",
                              meta.iconBox,
                            )}
                          >
                            <Icon className="size-3.5" />
                          </span>
                          <span className="font-semibold">{a.title}</span>
                        </div>
                        <ActivityTypePill type={a.type} />
                      </div>
                      {a.description && (
                        <p className="mt-1.5 text-muted-foreground">{a.description}</p>
                      )}
                      <p className="mt-1.5 text-[11px] text-muted-foreground">
                        {format(new Date(a.activityAt), "MMM d, yyyy · h:mm a")} (
                        {formatDistanceToNow(new Date(a.activityAt), { addSuffix: true })})
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/* ============================================================================
   4. Activity / Reminder Dialog
   ============================================================================ */
export function ActivityDialog({
  open,
  onOpenChange,
  activity,
  defaultType = "call",
  defaultProjectId,
  defaultCompanyId,
  defaultContactId,
  defaultDealId,
  defaultReminder = false,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  activity?: CrmActivity | null | undefined;
  defaultType?: CrmActivityType;
  defaultProjectId?: string | undefined;
  defaultCompanyId?: string | undefined;
  defaultContactId?: string | undefined;
  defaultDealId?: string | undefined;
  defaultReminder?: boolean;
}) {
  const { state } = useStore();
  const { addCrmActivity, updateCrmActivity, deleteCrmActivity } = useActions();
  const isEdit = Boolean(activity);
  const canEdit = activity ? canEditCrmActivity(state.myRole, state.meId, activity) : true;

  const [type, setType] = useState<CrmActivityType>(defaultType);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [projectId, setProjectId] = useState("none");
  const [companyId, setCompanyId] = useState("none");
  const [contactId, setContactId] = useState("none");
  const [dealId, setDealId] = useState("none");
  const [ownerId, setOwnerId] = useState(state.meId || "none");
  const [activityAt, setActivityAt] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [isReminder, setIsReminder] = useState(defaultReminder);
  const [completed, setCompleted] = useState(false);
  const [outcome, setOutcome] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const toLocalDateTimeInput = (iso?: string | null) => {
    const dt = iso ? new Date(iso) : new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  };

  useEffect(() => {
    if (!open) return;
    setErr("");
    if (activity) {
      setType(activity.type);
      setTitle(activity.title);
      setDescription(activity.description);
      setProjectId(activity.projectId ?? "none");
      setCompanyId(activity.companyId ?? "none");
      setContactId(activity.contactId ?? "none");
      setDealId(activity.dealId ?? "none");
      setOwnerId(activity.ownerId ?? "none");
      setActivityAt(toLocalDateTimeInput(activity.activityAt));
      setDueDate(activity.dueDate ? toLocalDateTimeInput(activity.dueDate) : "");
      setIsReminder(activity.isReminder);
      setCompleted(activity.completed);
      setOutcome(activity.outcome);
    } else {
      setType(defaultReminder ? "follow_up" : defaultType);
      setTitle("");
      setDescription("");
      setProjectId(
        defaultProjectId && defaultProjectId !== "all"
          ? defaultProjectId
          : (state.projects[0]?.id ?? "none"),
      );
      setCompanyId(defaultCompanyId ?? "none");
      setContactId(defaultContactId ?? "none");
      setDealId(defaultDealId ?? "none");
      setOwnerId(state.meId || "none");
      setActivityAt(toLocalDateTimeInput());
      setDueDate(
        defaultReminder ? toLocalDateTimeInput(new Date(Date.now() + 86400_000).toISOString()) : "",
      );
      setIsReminder(defaultReminder);
      setCompleted(false);
      setOutcome("");
    }
  }, [
    open,
    activity,
    defaultType,
    defaultProjectId,
    defaultCompanyId,
    defaultContactId,
    defaultDealId,
    defaultReminder,
    state.meId,
    state.projects,
  ]);

  const submit = async () => {
    if (!title.trim()) {
      setErr("Activity summary title is required");
      return;
    }
    setBusy(true);
    const parsedActivityAt = activityAt
      ? new Date(activityAt).toISOString()
      : new Date().toISOString();
    const parsedDueDate = dueDate ? new Date(dueDate).toISOString() : null;
    const payload = {
      type,
      title: title.trim(),
      description: description.trim(),
      projectId: projectId === "none" ? null : projectId,
      companyId: companyId === "none" ? null : companyId,
      contactId: contactId === "none" ? null : contactId,
      dealId: dealId === "none" ? null : dealId,
      ownerId: ownerId === "none" ? null : ownerId,
      activityAt: parsedActivityAt,
      dueDate: parsedDueDate,
      reminderAt: isReminder ? (parsedDueDate ?? parsedActivityAt) : null,
      isReminder,
      completed,
      outcome: outcome.trim(),
    };
    const ok = activity
      ? await updateCrmActivity(activity.id, payload)
      : Boolean(await addCrmActivity(payload));
    setBusy(false);
    if (ok) {
      toast.success(activity ? "Activity updated" : "Activity logged");
      onOpenChange(false);
    }
  };

  const remove = async () => {
    if (!activity) return;
    setBusy(true);
    const ok = await deleteCrmActivity(activity.id);
    setBusy(false);
    if (ok) {
      toast.success("Activity removed");
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? "Edit activity" : isReminder ? "Add Reminder" : "Log Activity"}
          </DialogTitle>
          <DialogDescription>
            Record calls, meetings, emails, or follow-up reminders tied to your CRM records.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Activity type">
            <Select value={type} onValueChange={(v) => setType(v as CrmActivityType)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CRM_ACTIVITY_TYPES.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Assigned member">
            <Select value={ownerId} onValueChange={setOwnerId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Unassigned</SelectItem>
                {state.members.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Title" error={err} className="col-span-2">
            <Input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Discovery call with TechNova"
            />
          </Field>
          <Field label="Notes / Details" className="col-span-2">
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="min-h-14"
              placeholder="Discussed pricing, timeline, next steps…"
            />
          </Field>
          <Field label="Project">
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No project</SelectItem>
                {state.projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Company">
            <Select value={companyId} onValueChange={setCompanyId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No company</SelectItem>
                {state.crmCompanies.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Contact">
            <Select
              value={contactId}
              onValueChange={(v) => {
                setContactId(v);
                if (v !== "none" && companyId === "none") {
                  const cnt = crmContactById(state, v);
                  if (cnt?.companyId) setCompanyId(cnt.companyId);
                }
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No contact</SelectItem>
                {state.crmContacts.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Deal">
            <Select
              value={dealId}
              onValueChange={(v) => {
                setDealId(v);
                if (v !== "none") {
                  const dl = crmDealById(state, v);
                  if (dl?.companyId && companyId === "none") setCompanyId(dl.companyId);
                  if (dl?.projectId && projectId === "none") setProjectId(dl.projectId);
                }
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No deal</SelectItem>
                {state.crmDeals.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Activity date & time">
            <Input
              type="datetime-local"
              value={activityAt}
              onChange={(e) => setActivityAt(e.target.value)}
            />
          </Field>
          <Field label="Due / Reminder date">
            <Input
              type="datetime-local"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </Field>
          <Field label="Outcome" className="col-span-2">
            <Input
              value={outcome}
              onChange={(e) => setOutcome(e.target.value)}
              placeholder="e.g. Requested annual proposal"
            />
          </Field>
          <label className="flex items-center gap-2 text-xs font-medium">
            <Checkbox checked={isReminder} onCheckedChange={(c) => setIsReminder(!!c)} />
            Show in Reminders list
          </label>
          <label className="flex items-center gap-2 text-xs font-medium">
            <Checkbox checked={completed} onCheckedChange={(c) => setCompleted(!!c)} />
            Mark as completed
          </label>
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          {isEdit && canEdit ? (
            <Button variant="destructive" size="sm" disabled={busy} onClick={() => void remove()}>
              <Trash2 className="size-3.5" />
              Delete
            </Button>
          ) : (
            <div />
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              disabled={busy || !canEdit}
              className="bg-emerald-600 text-white hover:bg-emerald-700"
              onClick={() => void submit()}
            >
              <Check className="size-3.5" />
              {isEdit ? "Save changes" : "Save Activity"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
