import { createFileRoute, Link } from "@tanstack/react-router";
import { format, formatDistanceToNow, parseISO } from "date-fns";
import { Bot, Camera, Download, ExternalLink, FileText, MoreHorizontal, Plus, Share2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Bar as RBar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Checkbox } from "@/components/ui/checkbox";
import { useActions, useStore } from "@/lib/store";
import { isOverdue, memberById, projectStats } from "@/lib/selectors";
import { PROJECT_STATUSES, STATUSES } from "@/lib/types";
import {
  AvatarStack,
  Bar,
  DueLabel,
  Empty,
  HealthBadge,
  MemberAvatar,
  Panel,
  ProjectStatusPill,
  colorClass,
  getProjectIcon,
} from "@/components/nexus/bits";
import { TaskTable } from "@/components/nexus/task-table";
import { Kanban } from "@/components/nexus/kanban";
import { Timeline } from "@/components/nexus/timeline";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/projects/$projectId")({
  head: () => ({
    meta: [
      { title: "Project · Askivo" },
      {
        name: "description",
        content: "Project workspace with tasks, board, timeline and activity.",
      },
      { property: "og:title", content: "Project · Askivo" },
      {
        property: "og:description",
        content: "Project workspace with tasks, board, timeline and activity.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  validateSearch: (search: Record<string, unknown>): { tab?: string } =>
    typeof search.tab === "string" ? { tab: search.tab } : {},
  component: ProjectPage,
});

function ProjectPage() {
  const { projectId } = Route.useParams();
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { state, ui } = useStore();
  const { updateProject } = useActions();
  const p = state.projects.find((x) => x.id === projectId);
  if (!p)
    return (
      <Panel>
        <Empty title="Project not found" hint="It may have been removed." />
        <div className="pb-6 text-center">
          <Link to="/projects" className="text-sm text-primary hover:underline">
            Back to projects
          </Link>
        </div>
      </Panel>
    );
  const s = projectStats(p, state.tasks);
  const projectMemberIds = Array.from(
    new Set([
      ...p.memberIds,
      ...s.tasks.map((t) => t.assigneeId).filter((id): id is string => Boolean(id)),
    ]),
  );
  const members = projectMemberIds.map((id) => memberById(state, id)!).filter(Boolean);
  const chart = STATUSES.map((st) => ({
    name: st.label,
    count: s.tasks.filter((t) => t.status === st.id).length,
  }));
  const workload = members.map((m) => ({
    m,
    n: s.tasks.filter((t) => t.assigneeId === m.id && t.status !== "done").length,
  }));
  const maxLoad = Math.max(1, ...workload.map((w) => w.n));
  const activity = state.activity.filter((a) => a.projectId === p.id);
  const icon = getProjectIcon(p);
  const isImg = icon && (icon.startsWith("http://") || icon.startsWith("https://") || icon.startsWith("data:"));

  const logoInputRef = useRef<HTMLInputElement>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !p) return;
    setUploadingLogo(true);
    const toastId = toast.loading(`Uploading "${file.name}"...`);
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storagePath = `logos/${p.id}-${Date.now()}-${safeName}`;
      let publicImageUrl = "";

      const { error: uploadErr } = await supabase.storage
        .from("workspace-docs")
        .upload(storagePath, file, {
          contentType: file.type || "image/jpeg",
          upsert: true,
        });

      if (!uploadErr) {
        const { data: signed } = await supabase.storage
          .from("workspace-docs")
          .createSignedUrl(storagePath, 60 * 60 * 24 * 365);
        publicImageUrl = signed?.signedUrl || "";
      }

      if (!publicImageUrl) {
        publicImageUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
      }

      const base = p.color ? p.color.split("|")[0] : "primary";
      updateProject(p.id, { color: `${base}|${publicImageUrl}` });
      toast.success("Project logo updated successfully!", { id: toastId });
    } catch (err: unknown) {
      toast.error(`Could not upload logo: ${(err as Error)?.message || "Failed to process image"}`, { id: toastId });
    } finally {
      setUploadingLogo(false);
      if (e.target) e.target.value = "";
    }
  };

  return (
    <div>
      <input
        type="file"
        ref={logoInputRef}
        onChange={handleLogoUpload}
        accept="image/png,image/jpeg,image/jpg,image/webp,image/svg+xml"
        className="hidden"
      />
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 gap-3">
          <button
            type="button"
            onClick={() => logoInputRef.current?.click()}
            disabled={uploadingLogo}
            title="Click to change project logo"
            className={cn(
              "group/avatar relative flex size-11 shrink-0 items-center justify-center rounded-xl text-lg font-bold text-primary-foreground overflow-hidden cursor-pointer transition-all hover:scale-105 shadow-2xs",
              isImg ? "bg-white p-0.5 border border-[#E9E4DC]" : colorClass(p.color),
            )}
          >
            {isImg ? (
              <img src={icon} alt="" className="size-full rounded-lg object-cover" />
            ) : icon ? (
              <span className="text-2xl select-none leading-none">{icon}</span>
            ) : (
              p.name[0]
            )}
            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/avatar:opacity-100 flex items-center justify-center transition-opacity text-white rounded-xl">
              <Camera className="size-4" />
            </div>
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight">{p.name}</h1>
              <ProjectStatusPill status={p.status} />
              <HealthBadge value={s.health} />
            </div>
            <p className="mt-0.5 max-w-2xl text-sm text-muted-foreground">{p.description}</p>
            <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <MemberAvatar member={memberById(state, p.ownerId)} size="xs" />
                {memberById(state, p.ownerId)?.name}
              </span>
              <AvatarStack members={members} />
              <span className="flex items-center gap-2">
                <Bar value={s.progress} tone={p.color} className="w-24" />
                {s.progress}%
              </span>
              <span>
                Due{" "}
                <span className="font-medium text-foreground">
                  {format(parseISO(p.deadline), "MMM d, yyyy")}
                </span>
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-9 gap-1.5 rounded-full border border-[#E9E4DC] bg-white px-3.5 text-xs font-medium text-[#171717] shadow-2xs hover:bg-[#FAF6EE]"
            onClick={() => ui.askAI(`Summarize what happened in the ${p.name} project`)}
          >
            <Bot className="size-4 text-[#008080]" />
            Summarize
          </Button>
          <Button
            size="sm"
            variant="outline"
            asChild
            className="h-9 gap-1.5 rounded-full border border-[#E9E4DC] bg-white px-3.5 text-xs font-medium text-[#171717] shadow-2xs hover:bg-[#FAF6EE]"
          >
            <Link to="/testing/$projectId" params={{ projectId: p.id }}>
              Testing ({state.testingIssues.filter((i) => i.projectId === p.id && !i.archived).length})
            </Link>
          </Button>
          <Button
            size="sm"
            className="h-9 gap-1.5 rounded-full bg-[#008080] px-4 text-xs font-medium text-white shadow-2xs hover:bg-[#006666]"
            onClick={() => ui.setCreateTaskOpen({ projectId: p.id })}
          >
            <Plus className="size-4" />
            Task
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" className="size-9 rounded-full border border-[#E9E4DC] bg-white text-[#171717] shadow-2xs hover:bg-[#FAF6EE]" aria-label="More actions">
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {PROJECT_STATUSES.map((st) => (
                <DropdownMenuItem
                  key={st.id}
                  onClick={() => {
                    updateProject(p.id, { status: st.id });
                    toast.success(`Marked ${st.label}`);
                  }}
                >
                  Mark as {st.label}
                </DropdownMenuItem>
              ))}
              <DropdownMenuItem
                onClick={() => logoInputRef.current?.click()}
                className="cursor-pointer"
              >
                <Camera className="size-4 mr-1.5" />
                Upload project logo
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  navigator.clipboard?.writeText(window.location.href);
                  toast.success("Project link copied");
                }}
              >
                <Share2 className="size-4" />
                Copy share link
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <Tabs
        value={
          tab && ["overview", "tasks", "board", "timeline", "files", "activity"].includes(tab)
            ? tab
            : "overview"
        }
        onValueChange={(v) => navigate({ search: { tab: v }, replace: true })}
      >
        <TabsList className="mb-5 inline-flex w-fit items-center gap-1 overflow-x-auto no-scrollbar max-w-full rounded-full border border-[#E9E4DC] bg-[#FAF6EE] p-1 touch-pan-x">
          {["overview", "tasks", "board", "timeline", "files", "activity"].map((t) => (
            <TabsTrigger
              key={t}
              value={t}
              className="rounded-full px-3.5 sm:px-4 py-1.5 text-xs font-medium text-[#6B7280] capitalize transition-colors shrink-0 data-[state=active]:border data-[state=active]:border-[#E9E4DC] data-[state=active]:bg-white data-[state=active]:font-semibold data-[state=active]:text-[#171717] data-[state=active]:shadow-2xs"
            >
              {t}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="overview" className="grid gap-4 lg:grid-cols-3">
          <Panel title="Tasks by status" className="lg:col-span-2">
            <div className="h-52 p-4">
              <ResponsiveContainer>
                <BarChart data={chart}>
                  <XAxis dataKey="name" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis
                    allowDecimals={false}
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    width={24}
                  />
                  <Tooltip cursor={{ fill: "var(--muted)" }} />
                  <RBar dataKey="count" fill="var(--primary)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
          <Panel title="Health & risks">
            <div className="space-y-2 p-4 text-sm">
              <p className="flex justify-between">
                <span className="text-muted-foreground">Completed</span>
                <span className="font-medium">
                  {s.done}/{s.total}
                </span>
              </p>
              <p className="flex justify-between">
                <span className="text-muted-foreground">Overdue</span>
                <span className={cn("font-medium", s.overdue && "text-destructive")}>
                  {s.overdue}
                </span>
              </p>
              <p className="flex justify-between">
                <span className="text-muted-foreground">Health</span>
                <HealthBadge value={s.health} />
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-2 w-full"
                onClick={() => ui.askAI(`Identify project risks for ${p.name}`)}
              >
                <Bot className="size-4 text-primary" />
                Analyze risks
              </Button>
            </div>
          </Panel>
          <Panel title="Milestones">
            <ul className="space-y-1 p-3">
              {p.milestones.map((m) => (
                <li key={m.id} className="flex items-center gap-2 rounded-md px-1 py-1 text-sm">
                  <Checkbox
                    checked={m.done}
                    onCheckedChange={(c) =>
                      updateProject(p.id, {
                        milestones: p.milestones.map((x) =>
                          x.id === m.id ? { ...x, done: !!c } : x,
                        ),
                      })
                    }
                    aria-label={m.title}
                  />
                  <span className={cn("flex-1", m.done && "text-muted-foreground line-through")}>
                    {m.title}
                  </span>
                  <DueLabel date={m.date} done={m.done} />
                </li>
              ))}
              {p.milestones.length === 0 && (
                <li className="p-3 text-xs text-muted-foreground">No milestones yet.</li>
              )}
            </ul>
          </Panel>
          <Panel title="Team workload">
            <ul className="space-y-2.5 p-4">
              {workload.map(({ m, n }) => (
                <li key={m.id} className="flex items-center gap-2.5 text-xs">
                  <MemberAvatar member={m} size="sm" />
                  <span className="w-24 truncate">{m.name}</span>
                  <Bar value={(n / maxLoad) * 100} tone={m.color} />
                  <span className="w-4 text-right tabular-nums">{n}</span>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Upcoming">
            <ul>
              {s.tasks
                .filter((t) => t.status !== "done")
                .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
                .slice(0, 5)
                .map((t) => (
                  <li key={t.id}>
                    <button
                      onClick={() => ui.setOpenTaskId(t.id)}
                      className={cn(
                        "flex w-full justify-between gap-2 border-b px-4 py-2 text-left text-sm last:border-0 hover:bg-muted/40",
                        isOverdue(t) && "bg-destructive-soft/40",
                      )}
                    >
                      <span className="truncate">{t.title}</span>
                      <DueLabel date={t.dueDate} />
                    </button>
                  </li>
                ))}
            </ul>
          </Panel>
        </TabsContent>
        <TabsContent value="tasks">
          <Panel>
            <TaskTable tasks={s.tasks} hideProject />
          </Panel>
        </TabsContent>
        <TabsContent value="board">
          <Kanban tasks={s.tasks} projectId={p.id} />
        </TabsContent>
        <TabsContent value="timeline">
          <Timeline tasks={s.tasks} milestones={p.milestones} deadline={p.deadline} />
        </TabsContent>
        <TabsContent value="files">
          <Panel>
            {(() => {
              const projectDocs = state.docs.filter((d) => d.projectId === p.id);
              const formatBytes = (bytes?: number) => {
                if (!bytes) return null;
                if (bytes < 1024) return `${bytes} B`;
                if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
                return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
              };
              const handleOpenFile = async (filePath: string) => {
                const { data, error } = await supabase.storage
                  .from("workspace-docs")
                  .createSignedUrl(filePath, 60 * 60);
                if (error || !data?.signedUrl) {
                  toast.error("Failed to open file");
                  return;
                }
                window.open(data.signedUrl, "_blank", "noopener,noreferrer");
              };
              const handleDownloadDoc = async (doc: (typeof projectDocs)[number]) => {
                if (doc.filePath) {
                  const downloadName = doc.fileName || doc.title;
                  const { data, error } = await supabase.storage
                    .from("workspace-docs")
                    .createSignedUrl(doc.filePath, 60 * 60, { download: downloadName });
                  if (error || !data?.signedUrl) {
                    toast.error("Failed to download file");
                    return;
                  }
                  const a = document.createElement("a");
                  a.href = data.signedUrl;
                  a.download = downloadName;
                  a.click();
                  return;
                }
                const blob = new Blob([`# ${doc.title}\n\n${doc.body || ""}`], {
                  type: "text/markdown;charset=utf-8",
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `${doc.title.replace(/[^a-z0-9-_]+/gi, "-").toLowerCase() || "document"}.md`;
                a.click();
                URL.revokeObjectURL(url);
              };

              if (projectDocs.length === 0) {
                return (
                  <div className="flex flex-col items-center">
                    <Empty
                      title="No files yet"
                      hint="Documents and uploaded files linked to this project will appear here."
                    />
                    <Link to="/documents" className="mb-6">
                      <Button variant="outline" size="sm">
                        Go to Documents
                      </Button>
                    </Link>
                  </div>
                );
              }

              return (
                <div className="divide-y divide-[var(--hairline)]">
                  <div className="flex items-center justify-between px-4 py-3">
                    <span className="text-[12px] text-[var(--ink-3)]">
                      {projectDocs.length} {projectDocs.length === 1 ? "document" : "documents"} linked to this project
                    </span>
                    <Link to="/documents">
                      <Button variant="ghost" size="sm">
                        View in Documents
                      </Button>
                    </Link>
                  </div>
                  {projectDocs.map((doc) => {
                    const author = state.members.find((m) => m.id === doc.authorId);
                    const sizeLabel = formatBytes(doc.fileSize);
                    const updatedLabel = doc.updatedAt
                      ? formatDistanceToNow(parseISO(doc.updatedAt), { addSuffix: true })
                      : null;

                    return (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-[var(--surface-2)]/50 transition-colors"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[var(--hairline)] bg-[var(--surface-2)] text-[var(--ink-2)]">
                            <FileText className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-[13px] font-medium text-[var(--ink)]">
                              {doc.fileName || doc.title}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--ink-3)]">
                              {author && (
                                <span className="inline-flex items-center gap-1">
                                  <MemberAvatar member={author} size="xs" />
                                  <span>{author.name}</span>
                                </span>
                              )}
                              {sizeLabel && <span>· {sizeLabel}</span>}
                              {updatedLabel && <span>· Updated {updatedLabel}</span>}
                            </div>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {doc.filePath && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleOpenFile(doc.filePath!)}
                            >
                              <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                              Open
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleDownloadDoc(doc)}
                          >
                            <Download className="mr-1.5 h-3.5 w-3.5" />
                            Download
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </Panel>
        </TabsContent>
        <TabsContent value="activity">
          <Panel>
            <ul className="space-y-3 p-4">
              {activity.map((a) => (
                <li key={a.id} className="flex gap-2.5 text-sm">
                  {a.actorId === "ai" ? (
                    <span className="flex size-6 items-center justify-center rounded-full bg-primary-soft text-primary">
                      <Bot className="size-3.5" />
                    </span>
                  ) : (
                    <MemberAvatar member={memberById(state, a.actorId)} />
                  )}
                  <p>
                    <span className="font-medium">
                      {a.actorId === "ai" ? "Askivo AI" : memberById(state, a.actorId)?.name}
                    </span>{" "}
                    <span className="text-muted-foreground">
                      {a.text} · {formatDistanceToNow(new Date(a.createdAt), { addSuffix: true })}
                    </span>
                  </p>
                </li>
              ))}
              {activity.length === 0 && <Empty title="No activity yet" />}
            </ul>
          </Panel>
        </TabsContent>
      </Tabs>
    </div>
  );
}
