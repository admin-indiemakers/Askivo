// Domain cards rendered inside Nexus AI replies, built from tool results.
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FolderKanban,
  ListTodo,
  Mail,
  Rocket,
  Sparkles,
  UserCheck,
  Users,
  Video,
  X,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useStore } from "@/lib/store";
import { crmCompanyById, formatCrmCurrency, memberById, projectById } from "@/lib/selectors";
import { canManage } from "@/lib/permissions";
import {
  cancelProposal,
  confirmBulkChanges,
  confirmMeetingProposal,
  confirmProjectPlan,
  confirmSuperAdminProposalFn,
  confirmWorkspaceOnboarding,
  getProposalStatus,
} from "@/lib/ai.functions";
import type { PlanInput, WorkspaceOnboardingInput } from "@/lib/ai/workspace-ops";
import type { CalendarEvent, Task } from "@/lib/types";
import {
  downloadIcsFile,
  generateGoogleCalendarUrl,
  generateOutlookCalendarUrl,
} from "@/lib/calendar-links";
import { DueLabel, MemberAvatar, PriorityPill, colorClass } from "./bits";
import { cn } from "@/lib/utils";

export function TaskRows({ ids }: { ids: string[] }) {
  const { state, ui } = useStore();
  const tasks = ids.map((id) => state.tasks.find((t) => t.id === id)).filter(Boolean) as Task[];
  if (!tasks.length) return null;
  return (
    <div className="overflow-hidden rounded-lg border">
      {tasks.slice(0, 8).map((t) => (
        <button
          key={t.id}
          onClick={() => ui.setOpenTaskId(t.id)}
          className="flex w-full items-center gap-2 border-b px-3 py-2 text-left last:border-0 hover:bg-muted/50"
        >
          <span
            className={cn(
              "size-2 shrink-0 rounded-sm",
              colorClass(projectById(state, t.projectId)?.color ?? ""),
            )}
          />
          <span className="min-w-0 flex-1 truncate text-xs font-medium">{t.title}</span>
          <DueLabel date={t.dueDate} done={t.status === "done"} />
          <MemberAvatar member={memberById(state, t.assigneeId)} size="xs" />
        </button>
      ))}
      {tasks.length > 8 && (
        <p className="px-3 py-1.5 text-[11px] text-muted-foreground">+{tasks.length - 8} more</p>
      )}
    </div>
  );
}

export function SavedTaskCard({
  task,
}: {
  task: {
    id: string;
    title: string;
    assigneeId: string | null;
    dueDate: string;
    projectId: string;
  };
}) {
  const { state, ui } = useStore();
  const projectName = projectById(state, task.projectId)?.name;
  const assigneeName = memberById(state, task.assigneeId)?.name ?? "Unassigned";
  return (
    <button
      type="button"
      onClick={() => ui.setOpenTaskId(task.id)}
      className="flex w-full items-center gap-2.5 rounded-xl border border-[#EAE6DF] bg-[#FAF8F5]/70 px-3 py-2 text-left text-xs hover:bg-[#FAF8F5] transition-colors cursor-pointer"
    >
      <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-[#111111]">{task.title}</span>
        <span className="text-[11px] text-[#6B6760]">
          Saved{projectName ? ` · ${projectName}` : ""} · {assigneeName} · due {task.dueDate}
        </span>
      </span>
    </button>
  );
}

export function AddedMemberSummary({
  member,
  inviteSent = true,
}: {
  member: {
    id?: string;
    name: string;
    email: string;
    jobTitle?: string;
    role?: string;
    appRole?: string;
  };
  inviteSent?: boolean;
}) {
  const jobTitle = member.jobTitle || member.role || "Team Member";
  const accessRole = member.appRole || "Member";

  return (
    <div className="rounded-xl border border-[#EAE6DF] bg-[#FAF8F5]/75 p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EFECE5]">
        <div className="flex items-center gap-1.5">
          <CheckCircle2 className="size-3.5 text-emerald-600 shrink-0" />
          <span className="font-semibold text-[#111111]">Team Member Added</span>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
          Successfully added
        </span>
      </div>

      <dl className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
        <div className="flex items-baseline gap-1.5 min-w-0">
          <dt className="text-[#78746D] shrink-0">Name:</dt>
          <dd className="font-medium text-[#111111] truncate">{member.name}</dd>
        </div>
        <div className="flex items-baseline gap-1.5 min-w-0">
          <dt className="text-[#78746D] shrink-0">Email:</dt>
          <dd className="min-w-0 truncate">
            <a
              href={`mailto:${member.email}`}
              className="font-medium text-emerald-700 hover:underline truncate"
            >
              {member.email}
            </a>
          </dd>
        </div>
        <div className="flex items-baseline gap-1.5 min-w-0">
          <dt className="text-[#78746D] shrink-0">Role:</dt>
          <dd className="font-medium text-[#111111] truncate">{jobTitle}</dd>
        </div>
        <div className="flex items-baseline gap-1.5 min-w-0">
          <dt className="text-[#78746D] shrink-0">Workspace access:</dt>
          <dd className="font-medium text-[#111111] truncate">{accessRole}</dd>
        </div>
      </dl>

      {inviteSent && (
        <div className="mt-2.5 pt-2 border-t border-[#EFECE5] flex items-center gap-1.5 text-[11px] text-[#5C5852]">
          <Mail className="size-3 text-emerald-600 shrink-0" />
          <span>
            <strong className="font-medium text-[#111111]">Next step:</strong> Invitation email sent.
          </span>
        </div>
      )}
    </div>
  );
}

function useProposal(id: string) {
  const fetchStatus = useServerFn(getProposalStatus);
  return useQuery({
    queryKey: ["proposal", id],
    queryFn: async () => {
      const row = (await fetchStatus({ data: { ids: [id] } })).find((r) => r.id === id);
      return row ? { status: row.status, result: JSON.parse(row.resultJson) as unknown } : null;
    },
  });
}

export function BulkChangesCard({
  proposalId,
  changes,
}: {
  proposalId: string;
  changes: {
    taskId: string;
    title: string;
    status: string | null;
    assigneeId: string | null;
    unassign: boolean | null;
    dueDate: string | null;
    priority: string | null;
  }[];
}) {
  const { state, refresh } = useStore();
  const qc = useQueryClient();
  const status = useProposal(proposalId);
  const confirm = useServerFn(confirmBulkChanges);
  const cancel = useServerFn(cancelProposal);
  const [busy, setBusy] = useState(false);
  const wsId = state?.workspaceId || "ws-default";
  const st = status.data?.status ?? "pending";
  const go = async (ok: boolean) => {
    setBusy(true);
    try {
      if (ok) {
        const r = await confirm({ data: { proposalId, workspaceId: wsId } });
        if (!r.ok) toast.error(r.error);
        else if (r.failed) toast.warning(`${r.applied} saved, ${r.failed} failed`);
        else toast.success(`${r.applied} changes saved`);
        await refresh();
      } else {
        const r = await cancel({ data: { proposalId, workspaceId: wsId } });
        if (!r.ok) toast.error(r.error);
      }
      await qc.invalidateQueries({ queryKey: ["proposal", proposalId] });
    } catch (e) {
      toast.error((e as Error).message);
    }
    setBusy(false);
  };
  const results = (
    status.data?.result as { results?: { taskId: string; ok: boolean; error?: string }[] } | null
  )?.results;
  return (
    <div className="rounded-xl border border-[#EAE6DF] bg-[#FAF8F5]/60 overflow-hidden">
      <p className="border-b border-[#EFECE5] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold text-[#111111]">
        {changes.length} proposed changes
      </p>
      <ul className="divide-y divide-[#EFECE5] bg-white/80 text-xs">
        {changes.map((c) => {
          const r = results?.find((x) => x.taskId === c.taskId);
          const bits = [
            c.status && `status → ${c.status.replace("_", " ")}`,
            c.unassign
              ? "unassign"
              : c.assigneeId && `assign → ${memberById(state, c.assigneeId)?.name ?? c.assigneeId}`,
            c.dueDate && `due → ${c.dueDate}`,
            c.priority && `priority → ${c.priority}`,
          ].filter(Boolean);
          return (
            <li key={c.taskId} className="flex items-start gap-2 px-3 py-1.5">
              <span className="min-w-0 flex-1">
                <span className="font-medium">{c.title}</span>
                <span className="block text-muted-foreground">{bits.join(" · ")}</span>
                {r && !r.ok && <span className="block text-destructive">{r.error}</span>}
              </span>
              {r &&
                (r.ok ? (
                  <Check className="size-3.5 text-success" />
                ) : (
                  <X className="size-3.5 text-destructive" />
                ))}
            </li>
          );
        })}
      </ul>
      <div className="flex gap-1.5 border-t p-2">
        {st === "pending" ? (
          <>
            <Button size="sm" disabled={busy || status.isLoading} onClick={() => void go(true)}>
              Confirm & save
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void go(false)}>
              Cancel
            </Button>
          </>
        ) : (
          <p className="px-1 text-xs text-muted-foreground">
            {st === "applied"
              ? "Confirmed and saved."
              : st === "rejected"
                ? "Cancelled — nothing was changed."
                : "These changes could not be saved."}
          </p>
        )}
      </div>
    </div>
  );
}

export function PlanCard({ proposalId, plan: initial }: { proposalId: string; plan: PlanInput }) {
  const { state, refresh } = useStore();
  const qc = useQueryClient();
  const status = useProposal(proposalId);
  const confirm = useServerFn(confirmProjectPlan);
  const cancel = useServerFn(cancelProposal);
  const [plan, setPlan] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const st = status.data?.status ?? "pending";
  const createdId = (status.data?.result as { projectId?: string } | null)?.projectId;
  const manager = canManage(state.myRole);

  const apply = async () => {
    setBusy(true);
    try {
      const r = await confirm({ data: { proposalId, plan, workspaceId: state?.workspaceId || "ws-default" } });
      if (!r.ok) toast.error(r.error);
      else {
        toast.success(`Created ${plan.name} with ${r.taskCount} tasks`);
        await refresh();
      }
      await qc.invalidateQueries({ queryKey: ["proposal", proposalId] });
    } catch (e) {
      toast.error((e as Error).message);
    }
    setBusy(false);
    setOpen(false);
  };
  const discard = async () => {
    await cancel({ data: { proposalId, workspaceId: state?.workspaceId || "ws-default" } });
    await qc.invalidateQueries({ queryKey: ["proposal", proposalId] });
  };
  const setTask = (i: number, p: Partial<PlanInput["tasks"][number]>) =>
    setPlan({ ...plan, tasks: plan.tasks.map((x, j) => (j === i ? { ...x, ...p } : x)) });

  return (
    <div className="rounded-xl border bg-background">
      <div className="border-b px-3 py-2.5">
        {editing ? (
          <Input
            value={plan.name}
            onChange={(e) => setPlan({ ...plan, name: e.target.value })}
            className="h-7 text-sm font-semibold"
            aria-label="Plan name"
          />
        ) : (
          <p className="text-sm font-semibold">{plan.name}</p>
        )}
        <p className="text-[11px] text-muted-foreground">
          {plan.weeks}-week timeline · {plan.tasks.length} tasks · {plan.milestones.length}{" "}
          milestones
        </p>
      </div>
      <div className="space-y-1 px-3 py-2">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          Milestones
        </p>
        {plan.milestones.map((m, i) => (
          <div key={i} className="flex justify-between text-xs">
            <span>◆ {m.title}</span>
            <span className="text-muted-foreground">Week {m.week}</span>
          </div>
        ))}
      </div>
      <div className="space-y-1 border-t px-3 py-2">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          Tasks
        </p>
        {plan.tasks.map((t, i) => (
          <div key={i} className="flex items-center gap-2 text-xs">
            {editing ? (
              <>
                <Input
                  value={t.title}
                  onChange={(e) => setTask(i, { title: e.target.value })}
                  className="h-6 flex-1 text-xs"
                  aria-label={`Task ${i + 1}`}
                />
                <Select
                  value={t.assigneeId ?? "none"}
                  onValueChange={(v) => setTask(i, { assigneeId: v === "none" ? null : v })}
                >
                  <SelectTrigger className="h-6 w-28 text-[11px]" aria-label="Owner">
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
                <button
                  aria-label="Remove task"
                  onClick={() => setPlan({ ...plan, tasks: plan.tasks.filter((_, j) => j !== i) })}
                >
                  <X className="size-3" />
                </button>
              </>
            ) : (
              <>
                <span className="min-w-0 flex-1 truncate">{t.title}</span>
                <MemberAvatar member={memberById(state, t.assigneeId)} size="xs" />
                <PriorityPill priority={t.priority} />
                <span className="w-12 text-right text-muted-foreground">
                  W{t.startWeek}·{t.days}d
                </span>
              </>
            )}
          </div>
        ))}
      </div>
      {plan.risks.length > 0 && (
        <div className="space-y-1 border-t px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Risks & assumptions
          </p>
          {plan.risks.map((r, i) => (
            <p key={i} className="flex gap-1.5 text-xs">
              <AlertTriangle className="mt-0.5 size-3 shrink-0 text-warning" />
              {r}
            </p>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-1.5 border-t p-2">
        {st === "applied" && createdId ? (
          <Button size="sm" variant="outline" asChild className="w-full">
            <Link to="/projects/$projectId" params={{ projectId: createdId }}>
              <Check className="size-3.5" />
              Open project
            </Link>
          </Button>
        ) : st === "rejected" ? (
          <p className="px-1 text-xs text-muted-foreground">
            Plan discarded — nothing was created.
          </p>
        ) : st === "failed" ? (
          <p className="px-1 text-xs text-destructive">
            Creating this plan failed. Ask Askivo AI to try again.
          </p>
        ) : !manager ? (
          <p className="px-1 text-xs text-muted-foreground">
            Only admins and project managers can turn a plan into a project.
          </p>
        ) : (
          <>
            <Button size="sm" disabled={busy || status.isLoading} onClick={() => setOpen(true)}>
              Create project
            </Button>
            <Button size="sm" variant="outline" onClick={() => setEditing((e) => !e)}>
              {editing ? "Done editing" : "Edit plan"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void discard()}>
              Discard
            </Button>
          </>
        )}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create “{plan.name}”?</DialogTitle>
            <DialogDescription>
              This saves 1 project, {plan.tasks.length} tasks and {plan.milestones.length}{" "}
              milestones, and notifies anyone assigned.
            </DialogDescription>
          </DialogHeader>
          <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">
            {plan.tasks.map((t, i) => (
              <li key={i} className="flex justify-between gap-2">
                <span>{t.title}</span>
                <span className="text-xs text-muted-foreground">
                  {memberById(state, t.assigneeId)?.name ?? "Unassigned"}
                </span>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={busy} onClick={() => void apply()}>
              Confirm & create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function ProjectsMini({
  items,
}: {
  items: { id: string; name: string; progressPct: number; health: string; overdue: number }[];
}) {
  return (
    <div className="grid gap-1.5">
      {items.map((p) => (
        <Link
          key={p.id}
          to="/projects/$projectId"
          params={{ projectId: p.id }}
          className="flex items-center justify-between rounded-lg border px-3 py-1.5 text-xs hover:bg-muted/50"
        >
          <span className="font-medium">{p.name}</span>
          <span
            className={cn(
              "tabular-nums",
              p.health === "on_track" ? "text-muted-foreground" : "text-destructive",
            )}
          >
            {p.progressPct}%{p.overdue ? ` · ${p.overdue} overdue` : ""}
          </span>
        </Link>
      ))}
    </div>
  );
}

export function TeamWorkloadMini({
  members,
}: {
  members: Array<{
    id: string;
    name: string;
    email?: string | null;
    jobTitle?: string;
    availabilityStatus?: string;
    openTasks?: number;
    activeTasks?: number;
    overdue?: number;
    hasNothingAssigned?: boolean;
  }>;
}) {
  return (
    <div className="rounded-xl border border-[#DDD7CB] dark:border-border bg-white dark:bg-card p-3 shadow-2xs space-y-2">
      <div className="flex items-center justify-between text-xs font-semibold text-foreground px-0.5">
        <span>Team Workload & Capacity</span>
        <span className="text-[11px] text-muted-foreground font-normal">
          {members.filter((m) => m.hasNothingAssigned || (m.openTasks ?? 0) === 0).length} of{" "}
          {members.length} available
        </span>
      </div>
      <div className="divide-y divide-[#EFECE5] dark:divide-border/60">
        {members.map((m) => {
          const taskCount = m.openTasks ?? 0;
          const isEmptyBucket = m.hasNothingAssigned || taskCount === 0;
          return (
            <div
              key={m.id}
              className="flex items-center justify-between py-2 text-xs first:pt-1 last:pb-0.5"
            >
              <div className="min-w-0 pr-2">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-foreground truncate">{m.name}</span>
                  {isEmptyBucket ? (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/40">
                      Empty Bucket
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 border border-amber-200/60 dark:border-amber-800/40">
                      {taskCount} {taskCount === 1 ? "task" : "tasks"}
                    </span>
                  )}
                </div>
                {(m.jobTitle || m.email) && (
                  <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                    {m.jobTitle || "Member"}
                    {m.email ? ` · ${m.email}` : ""}
                  </p>
                )}
              </div>
              <div className="text-right shrink-0">
                <span className="text-[11px] text-muted-foreground font-medium">
                  {isEmptyBucket ? "0 open tasks" : `${taskCount} assigned`}
                  {Boolean(m.overdue && m.overdue > 0) && (
                    <span className="text-destructive font-semibold ml-1">
                      ({m.overdue} overdue)
                    </span>
                  )}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function SavedCrmDealCard({
  deal,
}: {
  deal: {
    id: string;
    title: string;
    stage: string;
    value: number;
    currency?: string;
    companyId?: string | null;
    projectId?: string | null;
  };
}) {
  const { state } = useStore();
  const comp = crmCompanyById(state, deal.companyId);
  const proj = projectById(state, deal.projectId);
  return (
    <Link
      to="/sales/pipeline"
      className="flex w-full items-center gap-2 rounded-xl border border-[#EAEAEA] bg-transparent px-3.5 py-2 text-left text-xs transition-colors hover:bg-[#FAFAFA]"
    >
      <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-[#111111]">{deal.title}</span>
        <span className="text-[11px] text-[#777777]">
          CRM Deal · {deal.stage.replace("_", " ")} ·{" "}
          {formatCrmCurrency(deal.value, deal.currency ?? "INR")}
          {comp ? ` · ${comp.name}` : ""}
          {proj ? ` · ${proj.name}` : ""}
        </span>
      </span>
    </Link>
  );
}

export function SavedCrmCompanyCard({
  company,
}: {
  company: { id: string; name: string; industry: string; onboardingStatus: string };
}) {
  return (
    <Link
      to="/sales/companies"
      className="flex w-full items-center gap-2 rounded-xl border border-[#EAEAEA] bg-transparent px-3.5 py-2 text-left text-xs transition-colors hover:bg-[#FAFAFA]"
    >
      <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-[#111111]">{company.name}</span>
        <span className="text-[11px] text-[#777777]">
          CRM Company · {company.industry} · {company.onboardingStatus.replace("_", " ")}
        </span>
      </span>
    </Link>
  );
}

export function SavedCrmContactCard({
  contact,
}: {
  contact: { id: string; name: string; designation?: string; email?: string };
}) {
  return (
    <Link
      to="/sales/contacts"
      className="flex w-full items-center gap-2 rounded-xl border border-[#EAEAEA] bg-transparent px-3.5 py-2 text-left text-xs transition-colors hover:bg-[#FAFAFA]"
    >
      <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-[#111111]">{contact.name}</span>
        <span className="text-[11px] text-[#777777]">
          CRM Contact{contact.designation ? ` · ${contact.designation}` : ""}
          {contact.email ? ` · ${contact.email}` : ""}
        </span>
      </span>
    </Link>
  );
}

export function SavedCrmActivityCard({
  activity,
}: {
  activity: { id: string; title: string; type: string; completed?: boolean };
}) {
  return (
    <Link
      to="/sales/activities"
      className="flex w-full items-center gap-2 rounded-xl border border-[#EAEAEA] bg-transparent px-3.5 py-2 text-left text-xs transition-colors hover:bg-[#FAFAFA]"
    >
      <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-[#111111]">{activity.title}</span>
        <span className="text-[11px] text-[#777777]">
          CRM {activity.type.replace("_", " ")} · {activity.completed ? "Completed" : "Open"}
        </span>
      </span>
    </Link>
  );
}

export function CrmDealsMini({
  deals,
}: {
  deals: {
    id: string;
    title: string;
    stage: string;
    value: number;
    currency?: string;
    company?: string | null;
  }[];
}) {
  if (!deals.length) return null;
  return (
    <div className="grid gap-1.5">
      {deals.slice(0, 6).map((d) => (
        <Link
          key={d.id}
          to="/sales/pipeline"
          className="flex items-center justify-between rounded-lg border px-3 py-1.5 text-xs hover:bg-muted/50"
        >
          <span className="min-w-0 truncate font-medium">
            {d.company ? `${d.company} · ` : ""}
            {d.title}
          </span>
          <span className="shrink-0 pl-2 tabular-nums text-muted-foreground">
            {d.stage.replace("_", " ")} · {formatCrmCurrency(d.value, d.currency ?? "INR")}
          </span>
        </Link>
      ))}
    </div>
  );
}

export function MeetingProposalCard({
  proposalId,
  meeting,
}: {
  proposalId: string;
  meeting: {
    title: string;
    description?: string | null;
    date: string;
    startTime: string;
    endTime: string;
    attendeeIds: string[];
    projectId?: string | null;
    location?: string | null;
    meetingUrl?: string | null;
  };
}) {
  const { state, refresh } = useStore();
  const qc = useQueryClient();
  const status = useProposal(proposalId);
  const confirm = useServerFn(confirmMeetingProposal);
  const cancel = useServerFn(cancelProposal);
  const [busy, setBusy] = useState(false);
  const st = status.data?.status ?? "pending";

  const seenNames = new Set<string>();
  const attendees = meeting.attendeeIds
    .map((id) => memberById(state, id))
    .filter((m): m is NonNullable<typeof m> => {
      if (!m) return false;
      const key = m.name.trim().toLowerCase();
      if (seenNames.has(key)) return false;
      seenNames.add(key);
      return true;
    });

  const formatMeetingTime = (startIso: string, endIso: string) => {
    try {
      const s = new Date(startIso);
      const e = new Date(endIso);
      const startStr = s.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      const endStr = e.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      return `${startStr} – ${endStr}`;
    } catch {
      return meeting.date;
    }
  };

  const linkInput = {
    title: meeting.title,
    description: meeting.description ?? "",
    startTime: meeting.startTime,
    endTime: meeting.endTime,
    location: meeting.location ?? "Virtual",
    meetingUrl: meeting.meetingUrl ?? "",
  };

  const handleConfirm = async () => {
    setBusy(true);
    try {
      const r = await confirm({ data: { proposalId, workspaceId: state?.workspaceId || "ws-default" } });
      if (!r.ok) {
        toast.error(r.error);
      } else {
        toast.success(`Meeting “${meeting.title}” scheduled on calendar!`);
        await refresh();
      }
      await qc.invalidateQueries({ queryKey: ["proposal", proposalId] });
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    setBusy(true);
    try {
      await cancel({ data: { proposalId, workspaceId: state?.workspaceId || "ws-default" } });
      await qc.invalidateQueries({ queryKey: ["proposal", proposalId] });
      toast.info("Meeting proposal cancelled.");
    } finally {
      setBusy(false);
    }
  };

  if (st === "applied") {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-950">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 text-emerald-600" />
            <span className="font-semibold">Scheduled on Calendar</span>
          </div>
          <span className="font-mono text-[11px] text-emerald-700">{meeting.date}</span>
        </div>
        <p className="mt-1 font-medium text-emerald-900">{meeting.title}</p>
        <p className="mt-0.5 text-emerald-700/90">
          {formatMeetingTime(meeting.startTime, meeting.endTime)}
        </p>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {meeting.meetingUrl && (
            <a
              href={meeting.meetingUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-800"
            >
              <Video className="size-3" />
              Join Video Call
            </a>
          )}
          <a
            href={generateGoogleCalendarUrl(linkInput)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2 py-1 text-[11px] text-emerald-900 hover:bg-emerald-100/50"
          >
            Google Calendar
          </a>
          <button
            type="button"
            onClick={() => downloadIcsFile(linkInput)}
            className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2 py-1 text-[11px] text-emerald-900 hover:bg-emerald-100/50"
          >
            <Download className="size-3" />
            .ics invite
          </button>
        </div>
      </div>
    );
  }

  if (st === "rejected") {
    return (
      <div className="rounded-xl border border-muted bg-muted/30 p-3 text-xs text-muted-foreground">
        Meeting proposal cancelled: “{meeting.title}” on {meeting.date}.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-[#EAE6DF] bg-white">
      <div className="border-b border-[#EFECE5] bg-[#FAF8F5] px-3.5 py-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex size-5.5 items-center justify-center rounded-md bg-emerald-50 text-emerald-700">
              <Calendar className="size-3" />
            </span>
            <span className="text-xs font-semibold text-[#111111]">Meeting Proposal</span>
          </div>
          <span className="rounded-full bg-amber-50 border border-amber-200/80 px-2 py-0.5 text-[10px] font-medium text-amber-800">
            Awaiting Confirmation
          </span>
        </div>
      </div>

      <div className="p-3 space-y-2.5">
        <div>
          <h4 className="text-sm font-semibold text-[#111111]">{meeting.title}</h4>
          {meeting.description && (
            <p className="mt-0.5 text-xs text-muted-foreground">{meeting.description}</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="flex items-center gap-1.5 rounded-lg border border-[#EAE5D9] bg-[#FAF8F5] p-2">
            <Calendar className="size-3.5 text-muted-foreground shrink-0" />
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Date</p>
              <p className="font-medium truncate">{meeting.date}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border border-[#EAE5D9] bg-[#FAF8F5] p-2">
            <Clock className="size-3.5 text-muted-foreground shrink-0" />
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Time</p>
              <p className="font-medium truncate">
                {formatMeetingTime(meeting.startTime, meeting.endTime)}
              </p>
            </div>
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="text-muted-foreground flex items-center gap-1">
              <Users className="size-3" />
              Attendees ({attendees.length})
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {attendees.map((m) => (
              <span
                key={m.id}
                className="inline-flex items-center gap-1 rounded-full border border-[#E6E2D8] bg-[#FAF8F5] px-2 py-0.5 text-[11px]"
              >
                <MemberAvatar member={m} size="xs" />
                <span className="truncate max-w-28">{m.name}</span>
              </span>
            ))}
          </div>
        </div>

        {meeting.meetingUrl && (
          <div className="flex items-center justify-between rounded-lg border border-[#EAE5D9] bg-[#FAF8F5] p-2 text-xs">
            <div className="flex items-center gap-1.5 truncate">
              <Video className="size-3.5 text-emerald-600 shrink-0" />
              <span className="truncate text-muted-foreground">{meeting.meetingUrl}</span>
            </div>
            <a
              href={meeting.meetingUrl}
              target="_blank"
              rel="noreferrer"
              className="ml-2 shrink-0 text-[11px] font-medium text-emerald-700 hover:underline inline-flex items-center gap-0.5"
            >
              Test link <ExternalLink className="size-2.5" />
            </a>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
          <span className="text-muted-foreground mr-1">1-click sync:</span>
          <a
            href={generateGoogleCalendarUrl(linkInput)}
            target="_blank"
            rel="noreferrer"
            className="rounded border border-[#E4DEC9] bg-white px-2 py-0.5 text-muted-foreground hover:text-foreground"
          >
            Google Calendar
          </a>
          <a
            href={generateOutlookCalendarUrl(linkInput)}
            target="_blank"
            rel="noreferrer"
            className="rounded border border-[#E4DEC9] bg-white px-2 py-0.5 text-muted-foreground hover:text-foreground"
          >
            Outlook
          </a>
          <button
            type="button"
            onClick={() => downloadIcsFile(linkInput)}
            className="inline-flex items-center gap-0.5 rounded border border-[#E4DEC9] bg-white px-2 py-0.5 text-muted-foreground hover:text-foreground"
          >
            <Download className="size-2.5" />
            .ics
          </button>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#EAE5D9] pt-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void handleCancel()}
            className="h-8 text-xs"
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() => void handleConfirm()}
            className="h-8 gap-1.5 bg-primary text-primary-foreground text-xs font-medium"
          >
            <Check className="size-3.5" />
            {busy ? "Scheduling…" : "Confirm & Schedule"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function SavedMeetingCard({ event }: { event: CalendarEvent }) {
  const linkInput = {
    title: event.title,
    description: event.description,
    startTime: event.startTime,
    endTime: event.endTime,
    location: event.location,
    meetingUrl: event.meetingUrl,
  };
  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-950">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="size-4 text-emerald-600" />
          <span className="font-semibold">Meeting Scheduled</span>
        </div>
        <span className="font-mono text-[11px] text-emerald-700">{event.date}</span>
      </div>
      <p className="mt-1 font-medium text-emerald-900">{event.title}</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        {event.meetingUrl && (
          <a
            href={event.meetingUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-800"
          >
            <Video className="size-3" />
            Join Video Call
          </a>
        )}
        <a
          href={generateGoogleCalendarUrl(linkInput)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2 py-1 text-[11px] text-emerald-900 hover:bg-emerald-100/50"
        >
          Google Calendar
        </a>
        <button
          type="button"
          onClick={() => downloadIcsFile(linkInput)}
          className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2 py-1 text-[11px] text-emerald-900 hover:bg-emerald-100/50"
        >
          <Download className="size-3" />
          .ics invite
        </button>
      </div>
    </div>
  );
}

export function WorkspaceOnboardingCard({
  proposalId,
  onboarding,
}: {
  proposalId: string;
  onboarding: WorkspaceOnboardingInput;
}) {
  const { state, refresh } = useStore();
  const qc = useQueryClient();
  const status = useProposal(proposalId);
  const confirm = useServerFn(confirmWorkspaceOnboarding);
  const cancel = useServerFn(cancelProposal);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"members" | "projects" | "tasks">("members");
  const [wipeOldData, setWipeOldData] = useState(true);

  const st = status.data?.status ?? "pending";
  const execResult =
    st === "applied" && status.data?.result
      ? (status.data.result as {
        createdMembers?: number;
        createdProjects?: number;
        createdTasks?: number;
        emailsSent?: number;
      })
      : null;

  const onConfirm = async () => {
    setBusy(true);
    try {
      const res = await confirm({
        data: {
          proposalId,
          workspaceId: state?.workspaceId || "ws-default",
          appUrl: typeof window !== "undefined" ? window.location.origin : undefined,
          cleanPreviousData: wipeOldData,
        },
      });
      if (!res.ok) {
        toast.error(res.error ?? "Failed to launch workspace onboarding.");
      } else {
        toast.success(
          wipeOldData
            ? `Cleaned previous data & launched official workspace! Created ${res.result?.createdMembers ?? 0} members and sent ${res.result?.emailsSent ?? 0} invites.`
            : `Workspace launched! Created ${res.result?.createdMembers ?? 0} members and sent ${res.result?.emailsSent ?? 0} invites.`,
        );
        await refresh();
        await qc.invalidateQueries();
      }
    } catch (err: unknown) {
      toast.error((err as Error)?.message ?? "An unexpected error occurred.");
    } finally {
      setBusy(false);
    }
  };

  const onCancel = async () => {
    setBusy(true);
    try {
      await cancel({ data: { proposalId, workspaceId: state?.workspaceId || "ws-default" } });
      toast.info("Onboarding proposal cancelled.");
      await qc.invalidateQueries();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-[#EAE6DF] bg-[#FAF8F5]/70 p-3.5 space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 pb-3">
        <div className="flex items-center gap-2">
          <div className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Rocket className="size-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                AI Workspace Ingestion
              </span>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[10px] font-medium capitalize",
                  st === "pending" && "bg-amber-100 text-amber-800",
                  st === "applied" && "bg-emerald-100 text-emerald-800",
                  st === "rejected" && "bg-muted text-muted-foreground",
                  st === "failed" && "bg-rose-100 text-rose-800",
                )}
              >
                {st === "pending" ? "Ready to Launch" : st}
              </span>
            </div>
            <h4 className="text-sm font-semibold text-foreground">
              {onboarding.summary || "Team & Workspace Batch Onboarding"}
            </h4>
          </div>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className="rounded-xl border bg-white p-2.5 shadow-2xs">
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Users className="size-3.5 text-blue-600" />
            <span>Members</span>
          </div>
          <p className="mt-1 text-base font-bold text-foreground">
            {onboarding.members.length}
          </p>
        </div>
        <div className="rounded-xl border bg-white p-2.5 shadow-2xs">
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <FolderKanban className="size-3.5 text-violet-600" />
            <span>Projects</span>
          </div>
          <p className="mt-1 text-base font-bold text-foreground">
            {onboarding.projects.length}
          </p>
        </div>
        <div className="rounded-xl border bg-white p-2.5 shadow-2xs">
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <ListTodo className="size-3.5 text-amber-600" />
            <span>Tasks & Duties</span>
          </div>
          <p className="mt-1 text-base font-bold text-foreground">
            {onboarding.tasks.length}
          </p>
        </div>
        <div className="rounded-xl border bg-white p-2.5 shadow-2xs">
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Mail className="size-3.5 text-emerald-600" />
            <span>Invite Emails</span>
          </div>
          <p className="mt-1 text-base font-bold text-emerald-700">
            {onboarding.members.filter((m) => m.email).length}
          </p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 border-b border-border/40 pb-1">
        <button
          type="button"
          onClick={() => setTab("members")}
          className={cn(
            "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
            tab === "members"
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          Members ({onboarding.members.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("projects")}
          className={cn(
            "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
            tab === "projects"
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          Projects ({onboarding.projects.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("tasks")}
          className={cn(
            "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
            tab === "tasks"
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          Tasks ({onboarding.tasks.length})
        </button>
      </div>

      {/* Tab Content */}
      <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
        {tab === "members" && (
          <div className="space-y-1.5">
            {onboarding.members.map((m, idx) => {
              const initials =
                m.name
                  .split(/\s+/)
                  .map((w) => w[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase() || "TM";
              return (
                <div
                  key={idx}
                  className="flex items-center justify-between rounded-xl border bg-white p-2.5 text-xs shadow-2xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary font-semibold text-[11px]">
                      {initials}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium text-foreground truncate">{m.name}</span>
                        <span className="rounded bg-muted px-1.5 py-0.2 text-[10px] text-muted-foreground shrink-0">
                          {m.role}
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground truncate">{m.email}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 pl-2">
                    <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5">
                      <Mail className="size-2.5" />
                      Auto-Invite
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === "projects" && (
          <div className="space-y-1.5">
            {onboarding.projects.map((p, idx) => (
              <div
                key={idx}
                className="rounded-xl border bg-white p-2.5 text-xs shadow-2xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground truncate">{p.name}</span>
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground shrink-0">
                    {p.status || "active"}
                  </span>
                </div>
                {p.description && (
                  <p className="text-[11px] text-muted-foreground line-clamp-2">{p.description}</p>
                )}
                <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground pt-1 border-t border-border/30">
                  {p.deadline && <span>Deadline: {p.deadline}</span>}
                  {p.memberEmails && p.memberEmails.length > 0 && (
                    <span>Assigned: {p.memberEmails.length} member(s)</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "tasks" && (
          <div className="space-y-1.5">
            {onboarding.tasks.map((t, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-2 rounded-xl border bg-white p-2.5 text-xs shadow-2xs"
              >
                <div className="min-w-0">
                  <p className="font-medium text-foreground truncate">{t.title}</p>
                  <div className="flex items-center gap-2 text-[10px] text-muted-foreground mt-0.5">
                    {t.projectName && <span className="text-primary font-medium">{t.projectName}</span>}
                    {t.assigneeEmail && <span>Assignee: {t.assigneeEmail}</span>}
                    {t.dueDate && <span>Due: {t.dueDate}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase font-semibold text-muted-foreground">
                    {t.priority || "med"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer / Status */}
      {(st === "pending" || st === "failed") && (
        <div className="pt-2 border-t border-border/40 flex flex-col gap-2.5">
          <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-foreground font-medium bg-muted/40 p-2 rounded-lg border border-border/60">
            <input
              type="checkbox"
              checked={wipeOldData}
              onChange={(e) => setWipeOldData(e.target.checked)}
              className="size-3.5 rounded border-gray-300 text-primary focus:ring-primary accent-primary cursor-pointer"
            />
            <span className="text-muted-foreground text-[11px]">
              🧹 Clean & remove all previous fake/demo data (projects, tasks, demo members) before saving
            </span>
          </label>
          <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5">
            <p className="text-[11px] text-muted-foreground text-center sm:text-left">
              {wipeOldData
                ? "Cleans demo data, then creates candidate profiles & dispatches 1-click invitation emails."
                : "Launches accounts, assigns tasks, and sends 1-click invitation emails."}
            </p>
            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={onCancel}
                className="h-8 text-xs cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={onConfirm}
                className="h-8 gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold cursor-pointer shadow-xs"
              >
                <Rocket className="size-3.5" />
                {busy
                  ? "Launching Workspace..."
                  : wipeOldData
                    ? "Clean & Launch Workspace"
                    : st === "failed"
                      ? "Retry & Launch Workspace"
                      : "Confirm & Launch Workspace"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {st === "applied" && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50/80 p-3 text-xs text-emerald-950 flex items-start gap-2.5">
          <CheckCircle2 className="size-4 text-emerald-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-emerald-900">Workspace Successfully Onboarded!</p>
            <p className="text-[11px] text-emerald-800 mt-0.5">
              All member profiles are created, projects & tasks are saved, and welcome invitations with direct sign-in links have been sent.
              {execResult && (
                <span className="block mt-1 font-mono text-[10px] text-emerald-700">
                  {execResult.createdMembers ?? 0} members · {execResult.createdProjects ?? 0} projects · {execResult.createdTasks ?? 0} tasks · {execResult.emailsSent ?? 0} emails dispatched
                </span>
              )}
            </p>
          </div>
        </div>
      )}

      {st === "rejected" && (
        <div className="rounded-xl border border-border/60 bg-muted/50 p-2.5 text-xs text-muted-foreground flex items-center gap-2">
          <X className="size-4 text-muted-foreground" />
          <span>This workspace onboarding proposal was cancelled.</span>
        </div>
      )}
    </div>
  );
}

export function SuperAdminProposalCard({
  actionId,
  tool,
  summary,
  input,
}: {
  actionId: string;
  tool: string;
  summary: string;
  input?: Record<string, unknown> | undefined;
}) {
  const qc = useQueryClient();
  const status = useProposal(actionId);
  const confirm = useServerFn(confirmSuperAdminProposalFn);
  const cancel = useServerFn(cancelProposal);
  const [busy, setBusy] = useState(false);

  const st = status.data?.status ?? "pending";

  const onConfirm = async () => {
    setBusy(true);
    try {
      const res = await confirm({ data: { actionId } });
      if (res?.ok) {
        toast.success(`Platform action confirmed: ${summary}`);
        await qc.invalidateQueries();
      }
    } catch (err) {
      toast.error((err as Error)?.message || "Failed to execute platform action");
    } finally {
      setBusy(false);
    }
  };

  const onCancel = async () => {
    setBusy(true);
    try {
      await cancel({ data: { proposalId: actionId, workspaceId: "ws-platform" } });
      toast.info("Platform proposal cancelled.");
      await qc.invalidateQueries({ queryKey: ["proposal", actionId] });
    } catch (err) {
      toast.error((err as Error)?.message || "Failed to cancel proposal");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-[#EAE4D9] bg-[#FAF8F5] p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex size-6 items-center justify-center rounded-lg bg-[#008080]/10 text-[#008080] text-xs font-bold shrink-0">
            SA
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#171717] truncate">
              {summary || `Confirm ${tool}`}
            </p>
            <p className="text-[11px] text-[#6B7280] font-mono">{tool}</p>
          </div>
        </div>
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-[10px] font-medium capitalize shrink-0",
            st === "pending" && "bg-amber-100 text-amber-800",
            st === "applied" && "bg-emerald-100 text-emerald-800",
            st === "rejected" && "bg-muted text-muted-foreground",
            st === "failed" && "bg-rose-100 text-rose-800",
          )}
        >
          {st}
        </span>
      </div>

      {input && Object.keys(input).length > 0 && (
        <div className="rounded-lg border border-[#EAE4D9] bg-white px-2.5 py-2 text-[11px] text-[#4B5563] space-y-1">
          {Object.entries(input).map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-3">
              <span className="font-medium text-[#6B7280]">{k}</span>
              <span className="font-mono text-[#171717] truncate max-w-[200px]">
                {typeof v === "string" || typeof v === "number" || typeof v === "boolean"
                  ? String(v)
                  : JSON.stringify(v)}
              </span>
            </div>
          ))}
        </div>
      )}

      {(st === "pending" || st === "failed") && (
        <div className="flex items-center justify-end gap-2 pt-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-xs"
            disabled={busy}
            onClick={() => void onCancel()}
          >
            Cancel
          </Button>
          <Button
            size="sm"
            className="h-7 text-xs bg-[#008080] hover:bg-[#006666] text-white"
            disabled={busy}
            onClick={() => void onConfirm()}
          >
            {busy ? "Applying…" : st === "failed" ? "Retry Action" : "Confirm Action"}
          </Button>
        </div>
      )}
    </div>
  );
}
