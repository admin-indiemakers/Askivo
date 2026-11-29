import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { format, isToday, isYesterday } from "date-fns";
import { Plus, Search } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useActions, useStore } from "@/lib/store";
import { canEditCrmActivity } from "@/lib/permissions";
import { pageHead } from "@/lib/head";
import {
  crmActivityStats,
  crmCompanyById,
  crmContactById,
  crmDealById,
  filterCrmByProjectAndRange,
  memberById,
  projectById,
} from "@/lib/selectors";
import { CRM_ACTIVITY_TYPES, type CrmActivity, type CrmActivityType } from "@/lib/types";
import { Empty, MemberAvatar, Panel } from "@/components/nexus/bits";
import { ACTIVITY_TYPE_META, ActivityTypePill } from "@/components/nexus/crm-bits";
import { useWorkspaceSettings } from "@/lib/workspace-settings-hook";
import { ActivityDialog } from "@/components/nexus/crm-dialogs";
import { useSalesCrmFilters } from "@/components/nexus/crm-shell";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/sales/activities")({
  head: pageHead(
    "CRM Activities",
    "Track calls, meetings, emails, follow-ups, reminders, and activity analytics.",
  ),
  component: SalesActivitiesPage,
});

function dateGroupLabel(iso: string) {
  const d = new Date(iso);
  if (isToday(d)) return "Today";
  if (isYesterday(d)) return "Yesterday";
  return format(d, "EEEE, MMM d");
}

export function SalesActivitiesPage() {
  const { state } = useStore();
  const { updateCrmActivity } = useActions();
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
  const [typeFilter, setTypeFilter] = useState<"all" | CrmActivityType>("all");
  const [completionFilter, setCompletionFilter] = useState<"all" | "open" | "completed">("all");

  const [modal, setModal] = useState<{
    open: boolean;
    activity: CrmActivity | null;
    reminder: boolean;
  }>({ open: false, activity: null, reminder: false });

  const scoped = useMemo(
    () =>
      filterCrmByProjectAndRange(
        state.crmActivities,
        projectId,
        range,
        (a) => a.activityAt || a.createdAt,
      ),
    [state.crmActivities, projectId, range],
  );

  const kpis = useMemo(() => crmActivityStats(scoped), [scoped]);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return [...scoped]
      .filter((a) => {
        if (typeFilter !== "all" && a.type !== typeFilter) return false;
        if (completionFilter === "open" && a.completed) return false;
        if (completionFilter === "completed" && !a.completed) return false;
        if (!query) return true;
        const comp = crmCompanyById(state, a.companyId)?.name.toLowerCase() ?? "";
        const cnt = crmContactById(state, a.contactId)?.name.toLowerCase() ?? "";
        const deal = crmDealById(state, a.dealId)?.title.toLowerCase() ?? "";
        return (
          a.title.toLowerCase().includes(query) ||
          a.description.toLowerCase().includes(query) ||
          comp.includes(query) ||
          cnt.includes(query) ||
          deal.includes(query)
        );
      })
      .sort((a, b) => b.activityAt.localeCompare(a.activityAt));
  }, [scoped, typeFilter, completionFilter, q, state]);

  const grouped = useMemo(() => {
    const map = new Map<string, CrmActivity[]>();
    for (const a of filtered) {
      const label = dateGroupLabel(a.activityAt);
      const list = map.get(label) ?? [];
      list.push(a);
      map.set(label, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const reminders = useMemo(
    () =>
      scoped
        .filter((a) => a.isReminder || a.type === "follow_up")
        .sort(
          (a, b) =>
            Number(a.completed) - Number(b.completed) ||
            (a.dueDate ?? a.activityAt).localeCompare(b.dueDate ?? b.activityAt),
        )
        .slice(0, 8),
    [scoped],
  );

  const chartData = kpis.breakdown.map((b) => ({
    ...b,
    color: ACTIVITY_TYPE_META[b.type].chartColor,
  }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B7280] px-1">
        <span className="font-semibold text-[#171717]">{kpis.total}</span> activities
        <span>·</span>
        <span>{kpis.calls} calls</span>
        <span>·</span>
        <span>{kpis.meetings} meetings</span>
        <span>·</span>
        <span>{kpis.emails} emails</span>
        <span>·</span>
        <span>{kpis.followUps} follow-ups</span>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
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
            <div className="relative min-w-44 flex-1">
              <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Search activities"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search calls, meetings, companies…"
                className="h-8.5 rounded-full border-[#E9E4DC] bg-white pl-8 text-xs font-medium text-[#171717] shadow-2xs"
              />
            </div>
            <div className="flex flex-wrap gap-1 rounded-full border border-[#E9E4DC] bg-white p-0.5 shadow-2xs">
              <button
                type="button"
                onClick={() => setTypeFilter("all")}
                className={cn(
                  "rounded-full px-2.5 py-1 text-xs transition-colors",
                  typeFilter === "all" ? "bg-[#171717] font-semibold text-white" : "text-[#6B7280] hover:text-[#171717]",
                )}
              >
                All
              </button>
              {CRM_ACTIVITY_TYPES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTypeFilter(t.id)}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-xs transition-colors",
                    typeFilter === t.id ? "bg-[#171717] font-semibold text-white" : "text-[#6B7280] hover:text-[#171717]",
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="flex gap-1 rounded-full border border-[#E9E4DC] bg-white p-0.5 shadow-2xs">
              {(["all", "open", "completed"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setCompletionFilter(s)}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-xs capitalize transition-colors",
                    completionFilter === s
                      ? "bg-[#171717] font-semibold text-white"
                      : "text-[#6B7280] hover:text-[#171717]",
                  )}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {grouped.length === 0 ? (
            <Empty
              title="No activities logged yet"
              hint="Record calls, meetings, emails, or follow-ups to track your sales momentum."
            />
          ) : (
            <div className="divide-y divide-[#F2EFE9] dark:divide-border">
              {grouped.map(([dayLabel, items]) => (
                <div key={dayLabel} className="p-4">
                  <h2 className="mb-3 text-sm font-semibold text-foreground">{dayLabel}</h2>
                  <div className="space-y-2.5">
                    {items.map((a) => {
                      const meta = ACTIVITY_TYPE_META[a.type];
                      const Icon = meta.icon;
                      const comp = crmCompanyById(state, a.companyId);
                      const cnt = crmContactById(state, a.contactId);
                      const deal = crmDealById(state, a.dealId);
                      const proj = projectById(state, a.projectId);
                      const owner = memberById(state, a.ownerId);
                      const canEdit = canEditCrmActivity(state.myRole, state.meId, a);
                      return (
                        <div
                          key={a.id}
                          className="flex flex-wrap items-center gap-3 rounded-xl border border-[#EAE5DA] bg-[#FAF8F5]/50 px-3 py-2.5 transition-colors hover:bg-[#FAF8F5] dark:border-border dark:bg-muted/20"
                        >
                          <span className="w-16 shrink-0 text-xs tabular-nums text-muted-foreground">
                            {format(new Date(a.activityAt), "h:mm a")}
                          </span>
                          <Checkbox
                            checked={a.completed}
                            disabled={!canEdit}
                            aria-label={`Complete ${a.title}`}
                            onCheckedChange={(c) =>
                              void updateCrmActivity(a.id, { completed: !!c })
                            }
                          />
                          <span
                            className={cn(
                              "flex size-8 shrink-0 items-center justify-center rounded-lg",
                              meta.iconBox,
                            )}
                          >
                            <Icon className="size-4" />
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setModal({ open: true, activity: a, reminder: a.isReminder })
                            }
                            className="min-w-0 flex-1 text-left"
                          >
                            <p
                              className={cn(
                                "truncate text-sm font-medium",
                                a.completed && "text-muted-foreground line-through",
                              )}
                            >
                              {a.title}
                            </p>
                            {a.description && (
                              <p className="truncate text-xs text-muted-foreground">
                                {a.description}
                              </p>
                            )}
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                              {comp && <span>{comp.name}</span>}
                              {cnt && <span>· {cnt.name}</span>}
                              {deal && <span>· {deal.title}</span>}
                              {proj && <span>· {proj.name}</span>}
                            </div>
                          </button>
                          <div className="flex items-center gap-2">
                            {owner && <MemberAvatar member={owner} size="xs" />}
                            <ActivityTypePill type={a.type} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <div className="space-y-4">
          <Panel
            title="Activity Types"
            className="border-[#E8E3D8] bg-white dark:border-border dark:bg-card"
          >
            <div className="flex items-center gap-4 p-4">
              <div className="relative h-36 w-36 shrink-0">
                <ResponsiveContainer>
                  <PieChart>
                    <Pie
                      data={
                        kpis.total > 0
                          ? chartData
                          : [{ label: "None", count: 1, color: "var(--muted)" }]
                      }
                      dataKey="count"
                      nameKey="label"
                      innerRadius={44}
                      outerRadius={62}
                      paddingAngle={kpis.total > 0 ? 3 : 0}
                    >
                      {(kpis.total > 0
                        ? chartData
                        : [{ label: "None", count: 1, color: "var(--muted)" }]
                      ).map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                    {kpis.total > 0 && <Tooltip />}
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-xl font-bold tabular-nums">{kpis.total}</span>
                  <span className="text-[11px] text-muted-foreground">Total</span>
                </div>
              </div>
              <div className="min-w-0 flex-1 space-y-2 text-xs">
                {chartData.map((row) => (
                  <div key={row.type} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-muted-foreground">
                      <span
                        className="size-2 rounded-full"
                        style={{ backgroundColor: row.color }}
                      />
                      {row.label}
                    </span>
                    <span className="font-semibold tabular-nums">{row.pct}%</span>
                  </div>
                ))}
              </div>
            </div>
          </Panel>

          <Panel
            title="Reminders"
            action={
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs"
                onClick={() => setModal({ open: true, activity: null, reminder: true })}
              >
                <Plus className="size-3.5" />
                Add
              </Button>
            }
            className="border-[#E8E3D8] bg-white dark:border-border dark:bg-card"
          >
            <div className="divide-y divide-[#F2EFE9] dark:divide-border">
              {reminders.length === 0 ? (
                <p className="p-5 text-center text-xs text-muted-foreground">
                  No follow-up reminders yet.
                </p>
              ) : (
                reminders.map((r) => {
                  const canEdit = canEditCrmActivity(state.myRole, state.meId, r);
                  const when = r.dueDate ?? r.reminderAt ?? r.activityAt;
                  return (
                    <div key={r.id} className="flex items-start gap-2.5 px-4 py-3 text-xs">
                      <Checkbox
                        checked={r.completed}
                        disabled={!canEdit}
                        aria-label={`Reminder ${r.title}`}
                        className="mt-0.5"
                        onCheckedChange={(c) => void updateCrmActivity(r.id, { completed: !!c })}
                      />
                      <button
                        type="button"
                        onClick={() => setModal({ open: true, activity: r, reminder: true })}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p
                          className={cn(
                            "font-medium",
                            r.completed && "text-muted-foreground line-through",
                          )}
                        >
                          {r.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {format(new Date(when), "MMM d, h:mm a")}
                        </p>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </Panel>
        </div>
      </div>

      <ActivityDialog
        open={modal.open}
        onOpenChange={(open) => setModal((prev) => ({ ...prev, open }))}
        activity={modal.activity}
        defaultReminder={modal.reminder}
        defaultProjectId={projectId}
      />
    </div>
  );
}
