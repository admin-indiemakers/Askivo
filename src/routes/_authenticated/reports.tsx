import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { addDays, format, formatISO } from "date-fns";
import { Bot } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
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
  isOverdue,
  projectStats,
  projectTestingStats,
  workspaceTestingStats,
} from "@/lib/selectors";
import { pageHead } from "@/lib/head";
import { PRIORITIES, STATUSES, type CrmDateRange } from "@/lib/types";
import { PageHeader, Panel } from "@/components/nexus/bits";

export const Route = createFileRoute("/_authenticated/reports")({
  head: pageHead(
    "Reports & Analytics",
    "Completion trends, workload, status and project health across the workspace.",
  ),
  component: Reports,
});

const C = [
  "var(--muted-foreground)",
  "var(--chart-1)",
  "var(--primary)",
  "var(--warning)",
  "var(--success)",
];
const axis = { fontSize: 11, tickLine: false, axisLine: false } as const;

function Reports() {
  const { state, ui } = useStore();
  const [proj, setProj] = useState("all");
  const [who, setWho] = useState("all");
  const [range, setRange] = useState("28");
  const tasks = state.tasks.filter(
    (t) => (proj === "all" || t.projectId === proj) && (who === "all" || t.assigneeId === who),
  );
  const n = Number(range);

  const trend = Array.from({ length: n / 7 + 1 }).map((_, i) => {
    const end = formatISO(addDays(new Date(), -n + i * 7), { representation: "date" });
    const done = tasks.filter((t) => t.status === "done" && t.dueDate <= end).length;
    return {
      week: format(addDays(new Date(), -n + i * 7), "MMM d"),
      completed: done,
      rate: tasks.length ? Math.round((done / tasks.length) * 100) : 0,
    };
  });
  const byStatus = STATUSES.map((s) => ({
    name: s.label,
    value: tasks.filter((t) => t.status === s.id).length,
  }));
  const byPrio = PRIORITIES.map((p) => ({
    name: p.label,
    value: tasks.filter((t) => t.priority === p.id).length,
  }));
  const workload = state.members.map((m) => ({
    name: m.name.split(" ")[0],
    open: tasks.filter((t) => t.assigneeId === m.id && t.status !== "done").length,
    overdue: tasks.filter((t) => t.assigneeId === m.id && isOverdue(t)).length,
  }));
  const progress = state.projects
    .filter((p) => proj === "all" || p.id === proj)
    .map((p) => ({ name: p.name, progress: projectStats(p, state.tasks).progress }));
  const health = ["on_track", "at_risk", "off_track"].map((h) => ({
    name: h.replace("_", " "),
    value: state.projects.filter((p) => projectStats(p, state.tasks).health === h).length,
  }));

  const crmRange: CrmDateRange = range === "14" || range === "28" ? "30d" : "90d";
  const crmDeals = filterCrmByProjectAndRange(state.crmDeals, proj, crmRange);
  const crmActs = filterCrmByProjectAndRange(
    state.crmActivities,
    proj,
    crmRange,
    (a) => a.activityAt || a.createdAt,
  ).filter((a) => who === "all" || a.ownerId === who);
  const crmDealKpi = crmPipelineStats(crmDeals);
  const crmActKpi = crmActivityStats(crmActs);

  return (
    <div className="space-y-4 pb-24 sm:pb-16">
      <PageHeader
        title="Reports & Analytics"
        subtitle="Completion trends, workload, status and project health across the workspace."
        actions={
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
            <div className="grid grid-cols-2 gap-2 w-full sm:w-auto">
              <Select value={proj} onValueChange={setProj}>
                <SelectTrigger className="h-9 w-full sm:w-40 rounded-full border-[#E9E4DC] bg-[#FFFFFF] text-xs font-medium text-[#171717] shadow-2xs hover:bg-[#FAF6EE] cursor-pointer" aria-label="Project">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All projects</SelectItem>
                  {state.projects.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={who} onValueChange={setWho}>
                <SelectTrigger className="h-9 w-full sm:w-36 rounded-full border-[#E9E4DC] bg-[#FFFFFF] text-xs font-medium text-[#171717] shadow-2xs hover:bg-[#FAF6EE] cursor-pointer" aria-label="Member">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Everyone</SelectItem>
                  {state.members.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
              <Select value={range} onValueChange={setRange}>
                <SelectTrigger className="h-9 w-full sm:w-32 rounded-full border-[#E9E4DC] bg-[#FFFFFF] text-xs font-medium text-[#171717] shadow-2xs hover:bg-[#FAF6EE] cursor-pointer" aria-label="Date range">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="14">Last 2 weeks</SelectItem>
                  <SelectItem value="28">Last 4 weeks</SelectItem>
                  <SelectItem value="56">Last 8 weeks</SelectItem>
                </SelectContent>
              </Select>
              <Button
                size="sm"
                variant="outline"
                onClick={() => ui.askAI("Generate sprint report")}
                className="h-9 w-full sm:w-auto rounded-full border-[#E9E4DC] bg-[#FFFFFF] hover:bg-[#FAF6EE] text-xs font-semibold text-[#171717] shadow-2xs gap-1.5 px-3 sm:px-4 cursor-pointer justify-center"
              >
                <Bot className="size-4 text-[#008080]" />
                <span className="truncate">Ask AI to analyze</span>
              </Button>
            </div>
          </div>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-4">
        {[
          ["Total tasks", tasks.length],
          ["Completed", tasks.filter((t) => t.status === "done").length],
          ["Overdue", tasks.filter(isOverdue).length],
          [
            "Completion rate",
            `${tasks.length ? Math.round((tasks.filter((t) => t.status === "done").length / tasks.length) * 100) : 0}%`,
          ],
        ].map(([l, v]) => (
          <div key={l} className="rounded-[20px] border border-[#E9E4DC] bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7] p-4 sm:p-5 shadow-[0_3px_12px_rgba(0,0,0,0.04)]">
            <p className="text-xs font-medium text-[#6B7280]">{l}</p>
            <p className="mt-1.5 text-xl sm:text-2xl font-bold text-[#171717] tabular-nums">{v}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Completion over time">
          <div className="h-60 p-4">
            <ResponsiveContainer>
              <AreaChart data={trend}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="week" {...axis} />
                <YAxis {...axis} width={28} />
                <Tooltip />
                <Area
                  dataKey="completed"
                  stroke="var(--primary)"
                  fill="var(--primary-soft)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Project progress">
          <div className="h-60 p-4">
            <ResponsiveContainer>
              <BarChart data={progress} layout="vertical">
                <XAxis type="number" domain={[0, 100]} {...axis} />
                <YAxis type="category" dataKey="name" {...axis} width={90} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="progress" fill="var(--primary)" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Tasks by status">
          <div className="h-60 p-4">
            <ResponsiveContainer>
              <PieChart>
                <Pie
                  data={byStatus}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={50}
                  outerRadius={80}
                  paddingAngle={2}
                >
                  {byStatus.map((_, i) => (
                    <Cell key={i} fill={C[i]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap justify-center gap-3 pb-4 text-xs">
            {byStatus.map((s, i) => (
              <span key={s.name} className="flex items-center gap-1">
                <span className="size-2 rounded-sm" style={{ background: C[i] }} />
                {s.name} ({s.value})
              </span>
            ))}
          </div>
        </Panel>
        <Panel title="Tasks by priority">
          <div className="h-60 p-4">
            <ResponsiveContainer>
              <BarChart data={byPrio}>
                <XAxis dataKey="name" {...axis} />
                <YAxis {...axis} width={24} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                  {byPrio.map((_, i) => (
                    <Cell
                      key={i}
                      fill={
                        [
                          "var(--muted-foreground)",
                          "var(--chart-1)",
                          "var(--warning)",
                          "var(--destructive)",
                        ][i]
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Team workload">
          <div className="h-60 p-4">
            <ResponsiveContainer>
              <BarChart data={workload}>
                <XAxis dataKey="name" {...axis} />
                <YAxis {...axis} width={24} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="open" stackId="a" fill="var(--primary)" />
                <Bar
                  dataKey="overdue"
                  stackId="a"
                  fill="var(--destructive)"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Project health">
          <div className="h-60 p-4">
            <ResponsiveContainer>
              <PieChart>
                <Pie
                  data={health}
                  dataKey="value"
                  nameKey="name"
                  outerRadius={80}
                  label={({ name, value }) => `${name}: ${value}`}
                  fontSize={11}
                >
                  {health.map((_, i) => (
                    <Cell
                      key={i}
                      fill={["var(--success)", "var(--warning)", "var(--destructive)"][i]}
                    />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <Panel title="Sales CRM activity & pipeline contribution" className="mt-4">
        <div className="grid grid-cols-2 gap-2.5 p-0.5 sm:p-1 md:grid-cols-4 sm:gap-3.5">
          <div className="rounded-xl border border-[#E9E4DC] bg-[#FFFFFF] p-3 sm:p-3.5 shadow-2xs">
            <p className="text-xs font-medium text-[#6B7280]">Pipeline Value</p>
            <p className="mt-1 text-base sm:text-lg font-bold text-[#171717] tabular-nums">
              {formatCrmCurrency(crmDealKpi.pipelineValue)}
            </p>
            <p className="text-[11px] text-[#6B7280]">{crmDealKpi.openDeals} open deals</p>
          </div>
          <div className="rounded-xl border border-[#E9E4DC] bg-[#FFFFFF] p-3 sm:p-3.5 shadow-2xs">
            <p className="text-xs font-medium text-[#6B7280]">Closed Won</p>
            <p className="mt-1 text-base sm:text-lg font-bold text-[#171717] tabular-nums">
              {formatCrmCurrency(crmDealKpi.wonValue)}
            </p>
            <p className="text-[11px] text-[#6B7280]">
              {crmDealKpi.wonDeals} won ({crmDealKpi.winRate}% win rate)
            </p>
          </div>
          <div className="rounded-xl border border-[#E9E4DC] bg-[#FFFFFF] p-3 sm:p-3.5 shadow-2xs">
            <p className="text-xs font-medium text-[#6B7280]">Sales Activities Logged</p>
            <p className="mt-1 text-base sm:text-lg font-bold text-[#171717] tabular-nums">{crmActKpi.total}</p>
            <p className="text-[11px] text-[#6B7280]">
              {crmActKpi.calls} calls · {crmActKpi.meetings} mtgs · {crmActKpi.emails} emails
            </p>
          </div>
          <div className="rounded-xl border border-[#E9E4DC] bg-[#FFFFFF] p-3 sm:p-3.5 shadow-2xs">
            <p className="text-xs font-medium text-[#6B7280]">Activities Completed</p>
            <p className="mt-1 text-base sm:text-lg font-bold text-[#171717] tabular-nums">{crmActKpi.completed}</p>
            <p className="text-[11px] text-[#6B7280]">
              {crmActKpi.openReminders} open reminders
            </p>
          </div>
        </div>
      </Panel>

      {/* Testing & QA Quality Reports */}
      {(() => {
        const wsTest = workspaceTestingStats(state.testingIssues);
        const exportTestingCsv = () => {
          const headers = ["Key", "Project", "Title", "Category", "Priority", "Severity", "Status", "Updated"];
          const rows = state.testingIssues
            .filter((i) => !i.archived)
            .map((i) => [
              i.issueKey,
              state.projects.find((p) => p.id === i.projectId)?.name ?? i.projectId,
              `"${i.title.replace(/"/g, '""')}"`,
              i.category,
              i.priority,
              i.severity,
              i.status,
              i.updatedAt,
            ]);
          const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
          const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `askivo-testing-report-${new Date().toISOString().slice(0, 10)}.csv`;
          a.click();
          URL.revokeObjectURL(url);
        };
        return (
          <Panel
            title="Testing & QA Quality Reports"
            className="mt-4"
            right={
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={exportTestingCsv}
                className="h-8 rounded-full border-[#E9E4DC] bg-white text-xs"
              >
                Export CSV
              </Button>
            }
          >
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 sm:gap-3.5">
                <div className="rounded-xl border border-[#E9E4DC] bg-[#FFFFFF] p-3 shadow-2xs">
                  <p className="text-xs font-medium text-[#6B7280]">Total Issues</p>
                  <p className="mt-1 text-lg font-bold text-[#171717] tabular-nums">{wsTest.total}</p>
                  <p className="text-[11px] text-[#6B7280]">{wsTest.open} open</p>
                </div>
                <div className="rounded-xl border border-[#E9E4DC] bg-[#FFFFFF] p-3 shadow-2xs">
                  <p className="text-xs font-medium text-[#6B7280]">Critical Issues</p>
                  <p className="mt-1 text-lg font-bold text-red-600 tabular-nums">{wsTest.critical}</p>
                  <p className="text-[11px] text-[#6B7280]">{wsTest.reopened} reopened</p>
                </div>
                <div className="rounded-xl border border-[#E9E4DC] bg-[#FFFFFF] p-3 shadow-2xs">
                  <p className="text-xs font-medium text-[#6B7280]">In Progress</p>
                  <p className="mt-1 text-lg font-bold text-[#171717] tabular-nums">{wsTest.inProgress}</p>
                  <p className="text-[11px] text-[#6B7280]">Dev &amp; QA active</p>
                </div>
                <div className="rounded-xl border border-[#E9E4DC] bg-[#FFFFFF] p-3 shadow-2xs">
                  <p className="text-xs font-medium text-[#6B7280]">Resolution Rate</p>
                  <p className="mt-1 text-lg font-bold text-emerald-700 tabular-nums">{wsTest.resolutionRate}%</p>
                  <p className="text-[11px] text-[#6B7280]">{wsTest.resolved} verified</p>
                </div>
              </div>

              {state.projects.length > 0 && (
                <div className="overflow-x-auto rounded-xl border border-[#E9E4DC] bg-white">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E9E4DC] text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                        <th className="py-2 px-3">Project</th>
                        <th className="py-2 px-3">Total</th>
                        <th className="py-2 px-3">Open</th>
                        <th className="py-2 px-3">Critical</th>
                        <th className="py-2 px-3">Verified</th>
                        <th className="py-2 px-3">Rejected</th>
                        <th className="py-2 px-3 text-right">Resolution</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E9E4DC]/60">
                      {state.projects.map((p) => {
                        const s = projectTestingStats(p.id, state.testingIssues);
                        return (
                          <tr key={p.id}>
                            <td className="py-2 px-3 font-semibold text-[#171717]">{p.name}</td>
                            <td className="py-2 px-3 tabular-nums">{s.total}</td>
                            <td className="py-2 px-3 tabular-nums">{s.activeOpen}</td>
                            <td className="py-2 px-3 tabular-nums text-red-600">{s.critical}</td>
                            <td className="py-2 px-3 tabular-nums text-emerald-700">{s.resolved}</td>
                            <td className="py-2 px-3 tabular-nums text-[#6B7280]">{s.rejected}</td>
                            <td className="py-2 px-3 text-right font-semibold tabular-nums">{s.resolutionRate}%</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </Panel>
        );
      })()}
    </div>
  );
}
