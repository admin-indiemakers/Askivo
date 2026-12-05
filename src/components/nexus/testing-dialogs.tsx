import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  Archive,
  Copy,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  GitBranch,
  Link2,
  ListTodo,
  MessageSquare,
  Paperclip,
  RefreshCw,
  Send,
  Trash2,
  Upload,
  X,
} from "lucide-react";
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
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useActions, useStore, uid } from "@/lib/store";
import {
  TESTING_CATEGORIES,
  TESTING_PRIORITIES,
  TESTING_REPRODUCIBILITIES,
  TESTING_SEVERITIES,
  TESTING_STATUSES,
  type TestingAttachment,
  type TestingGitHubConnection,
  type TestingIssue,
  type TestingIssuePriority,
  type TestingIssueSeverity,
  type TestingIssueStatus,
} from "@/lib/types";
import { memberById, nextTestingIssueKey, projectById } from "@/lib/selectors";
import { useWorkspaceSettings } from "@/lib/workspace-settings-hook";
import {
  ensureGithubWebhookFn,
  importGithubIssuesFn,
  listGithubReposFn,
  startGithubOAuthFn,
  syncTestingIssueToGithubFn,
  testGithubRepoFn,
} from "@/lib/testing-github.functions";
import { MemberAvatar } from "./bits";
import { IssuePriorityPill, IssueSeverityPill, IssueStatusPill } from "./testing-bits";
import { cn } from "@/lib/utils";

function readFilesAsAttachments(files: FileList | File[]): Promise<TestingAttachment[]> {
  const arr = Array.from(files).slice(0, 8);
  return Promise.all(
    arr.map(
      (file) =>
        new Promise<TestingAttachment>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => {
            resolve({
              id: uid("att"),
              name: file.name || `screenshot-${Date.now()}.png`,
              url: typeof reader.result === "string" ? reader.result : "",
              mimeType: file.type || "application/octet-stream",
              size: file.size,
            });
          };
          reader.readAsDataURL(file);
        }),
    ),
  );
}

/* ============================================================================
   1. Manual New Issue / Edit Issue Dialog (No embedded AI tab)
   ============================================================================ */

export function NewIssueDialog({
  open,
  onOpenChange,
  defaultProjectId,
  editingIssue,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  defaultProjectId?: string;
  editingIssue?: TestingIssue | null;
}) {
  const { state } = useStore();
  const actions = useActions();
  const { settings } = useWorkspaceSettings();
  const syncIssueFn = useServerFn(syncTestingIssueToGithubFn);
  const fileRef = useRef<HTMLInputElement>(null);

  const testingCfg = settings.testing;
  const categories = testingCfg?.categories?.length ? testingCfg.categories : TESTING_CATEGORIES;
  const requireAssignee = Boolean(testingCfg?.requireAssigneeOnCreate);
  const me = memberById(state, state.meId);

  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState(defaultProjectId || state.projects[0]?.id || "");
  const [category, setCategory] = useState<string>(categories[0] || "UI/UX");
  const [priority, setPriority] = useState<TestingIssuePriority>(
    testingCfg?.defaultPriority || "P2",
  );
  const [severity, setSeverity] = useState<TestingIssueSeverity>("Major");
  const [assigneeId, setAssigneeId] = useState<string>("none");
  const [description, setDescription] = useState("");
  const [stepsToReproduce, setStepsToReproduce] = useState("");
  const [expectedResult, setExpectedResult] = useState("");
  const [actualResult, setActualResult] = useState("");
  const [reproducibility, setReproducibility] = useState("Always");

  const [showTech, setShowTech] = useState(false);
  const [environment, setEnvironment] = useState("");
  const [browser, setBrowser] = useState("");
  const [device, setDevice] = useState("");
  const [os, setOs] = useState("");
  const [appVersion, setAppVersion] = useState("");
  const [affectedModule, setAffectedModule] = useState("");
  const [url, setUrl] = useState("");
  const [labelsInput, setLabelsInput] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [relatedTaskId, setRelatedTaskId] = useState("none");
  const [relatedIssueId, setRelatedIssueId] = useState("none");
  const [attachments, setAttachments] = useState<TestingAttachment[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErr("");
    if (editingIssue) {
      setTitle(editingIssue.title);
      setProjectId(editingIssue.projectId);
      setCategory(editingIssue.category);
      setPriority(editingIssue.priority);
      setSeverity(editingIssue.severity);
      setAssigneeId(editingIssue.assigneeId ?? "none");
      setDescription(editingIssue.description);
      setStepsToReproduce(editingIssue.stepsToReproduce);
      setExpectedResult(editingIssue.expectedResult);
      setActualResult(editingIssue.actualResult);
      setReproducibility(editingIssue.reproducibility || "Always");
      setEnvironment(editingIssue.environment);
      setBrowser(editingIssue.browser);
      setDevice(editingIssue.device);
      setOs(editingIssue.os);
      setAppVersion(editingIssue.appVersion);
      setAffectedModule(editingIssue.affectedModule);
      setUrl(editingIssue.url);
      setLabelsInput(editingIssue.labels.join(", "));
      setDueDate(editingIssue.dueDate ?? "");
      setAttachments(editingIssue.attachments);
      setRelatedTaskId(editingIssue.relatedTaskIds[0] ?? "none");
      setRelatedIssueId(editingIssue.relatedIssueIds[0] ?? "none");
    } else {
      setTitle("");
      setProjectId(defaultProjectId || state.projects[0]?.id || "");
      setCategory(categories[0] || "UI/UX");
      setPriority(testingCfg?.defaultPriority || "P2");
      setSeverity("Major");
      setAssigneeId("none");
      setDescription("");
      setStepsToReproduce("");
      setExpectedResult("");
      setActualResult("");
      setReproducibility("Always");
      setEnvironment("");
      setBrowser("");
      setDevice("");
      setOs("");
      setAppVersion("");
      setAffectedModule("");
      setUrl("");
      setLabelsInput("");
      setDueDate("");
      setRelatedTaskId("none");
      setRelatedIssueId("none");
      setAttachments([]);
      setShowTech(false);
    }
  }, [open, editingIssue, defaultProjectId, state.projects]);

  const handleFiles = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    const added = await readFilesAsAttachments(files);
    setAttachments((prev) => [...prev, ...added.filter((a) => a.url)]);
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imageFiles = items
      .filter((it) => it.type.startsWith("image/"))
      .map((it) => it.getAsFile())
      .filter((f): f is File => Boolean(f));
    if (imageFiles.length > 0) {
      e.preventDefault();
      await handleFiles(imageFiles);
      toast.success(`Pasted ${imageFiles.length} screenshot(s)`);
    }
  };

  const submit = async () => {
    if (!title.trim()) {
      setErr("Issue title is required.");
      return;
    }
    if (!projectId) {
      setErr("Please select a project.");
      return;
    }
    if (requireAssignee && assigneeId === "none") {
      setErr("Workspace rules require assigning a developer.");
      return;
    }
    const labels = labelsInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const project = projectById(state, projectId);

    setBusy(true);
    try {
      if (editingIssue) {
        const ok = await actions.updateTestingIssue(editingIssue.id, {
          title: title.trim(),
          projectId,
          category,
          priority,
          severity,
          assigneeId: assigneeId === "none" ? null : assigneeId,
          description: description.trim(),
          stepsToReproduce: stepsToReproduce.trim(),
          expectedResult: expectedResult.trim(),
          actualResult: actualResult.trim(),
          reproducibility,
          environment: environment.trim(),
          browser: browser.trim(),
          device: device.trim(),
          os: os.trim(),
          appVersion: appVersion.trim(),
          affectedModule: affectedModule.trim(),
          url: url.trim(),
          labels,
          dueDate: dueDate || null,
          attachments,
          relatedTaskIds: relatedTaskId !== "none" ? [relatedTaskId] : [],
          relatedIssueIds: relatedIssueId !== "none" ? [relatedIssueId] : [],
        });
        if (ok) {
          toast.success(`Updated ${editingIssue.issueKey}`);
          onOpenChange(false);
        }
      } else {
        const issueKey = nextTestingIssueKey(project, state.testingIssues);
        const created = await actions.addTestingIssue({
          issueKey,
          projectId,
          title: title.trim(),
          description: description.trim(),
          category,
          priority,
          severity,
          status: "open",
          assigneeId: assigneeId === "none" ? null : assigneeId,
          dueDate: dueDate || null,
          stepsToReproduce: stepsToReproduce.trim(),
          expectedResult: expectedResult.trim(),
          actualResult: actualResult.trim(),
          reproducibility,
          environment: environment.trim(),
          browser: browser.trim(),
          device: device.trim(),
          os: os.trim(),
          appVersion: appVersion.trim(),
          affectedModule: affectedModule.trim(),
          url: url.trim(),
          labels,
          attachments,
          relatedTaskIds: relatedTaskId !== "none" ? [relatedTaskId] : [],
          relatedIssueIds: relatedIssueId !== "none" ? [relatedIssueId] : [],
          duplicateOfId: null,
          githubIssueNumber: null,
          githubIssueUrl: null,
          githubSyncStatus: "not_linked",
          githubPrUrl: null,
          githubBranch: null,
          statusReason: "",
          archived: false,
        });
        if (created) {
          toast.success(`Reported ${created.issueKey}`);
          const ghConn = state.testingGithubConnections.find((c) => c.projectId === projectId);
          if (ghConn?.connected && ghConn.autoCreateGithubIssues && ghConn.repoOwner && ghConn.repoName) {
            try {
              const res = await syncIssueFn({
                data: {
                  projectId,
                  owner: ghConn.repoOwner,
                  repo: ghConn.repoName,
                  issueKey: created.issueKey,
                  title: created.title,
                  description: created.description,
                  stepsToReproduce: created.stepsToReproduce,
                  expectedResult: created.expectedResult,
                  actualResult: created.actualResult,
                  category: created.category,
                  priority: created.priority,
                  severity: created.severity,
                  status: created.status,
                },
              });
              await actions.updateTestingIssue(created.id, {
                githubIssueNumber: res.number,
                githubIssueUrl: res.url,
                githubSyncStatus: "synced",
              });
              toast.success(`Synced ${created.issueKey} to GitHub #${res.number}`);
            } catch {
              await actions.updateTestingIssue(created.id, { githubSyncStatus: "error" });
            }
          }
          onOpenChange(false);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const projectTasks = state.tasks.filter((t) => t.projectId === projectId);
  const projectIssues = state.testingIssues.filter(
    (i) => i.projectId === projectId && i.id !== editingIssue?.id,
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onPaste={(e) => void handlePaste(e)}
        className="max-h-[90vh] overflow-y-auto sm:max-w-2xl bg-white border-[#E9E4DC]"
      >
        <DialogHeader>
          <DialogTitle className="text-lg font-bold text-[#171717]">
            {editingIssue ? `Edit ${editingIssue.issueKey}` : "Report New Issue"}
          </DialogTitle>
          <DialogDescription className="text-xs text-[#6B7280]">
            Document a bug, regression, or QA defect with reproduction steps and evidence. Reporter:{" "}
            <span className="font-semibold text-[#171717]">{me?.name ?? "Authenticated User"}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-1">
          {/* Basic Information */}
          <div className="space-y-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
              Basic Information
            </p>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Issue Title *</Label>
              <Input
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Checkout button unresponsive on mobile Safari"
                className="rounded-xl border-[#E9E4DC] text-xs"
              />
              {err && <p className="text-xs text-destructive">{err}</p>}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Project *</Label>
                <Select value={projectId} onValueChange={setProjectId} disabled={Boolean(defaultProjectId && !editingIssue)}>
                  <SelectTrigger className="rounded-xl border-[#E9E4DC] text-xs h-9">
                    <SelectValue placeholder="Select project" />
                  </SelectTrigger>
                  <SelectContent>
                    {state.projects.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Category</Label>
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger className="rounded-xl border-[#E9E4DC] text-xs h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Priority</Label>
                <Select value={priority} onValueChange={(v) => setPriority(v as TestingIssuePriority)}>
                  <SelectTrigger className="rounded-xl border-[#E9E4DC] text-xs h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TESTING_PRIORITIES.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Severity</Label>
                <Select value={severity} onValueChange={(v) => setSeverity(v as TestingIssueSeverity)}>
                  <SelectTrigger className="rounded-xl border-[#E9E4DC] text-xs h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TESTING_SEVERITIES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  Assignee {requireAssignee ? "*" : "(Optional)"}
                </Label>
                <Select value={assigneeId} onValueChange={setAssigneeId}>
                  <SelectTrigger className="rounded-xl border-[#E9E4DC] text-xs h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Unassigned</SelectItem>
                    {state.members.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name} ({m.role})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Due Date (Optional)</Label>
                <Input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="rounded-xl border-[#E9E4DC] text-xs h-9"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Description / Summary</Label>
              <Textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Summarize the defect or unexpected behavior..."
                className="rounded-xl border-[#E9E4DC] text-xs"
              />
            </div>
          </div>

          {/* Reproduction Details */}
          <div className="space-y-3 pt-3 border-t border-[#E9E4DC]">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
                Reproduction Details
              </p>
              <Select value={reproducibility} onValueChange={setReproducibility}>
                <SelectTrigger className="h-7 w-40 rounded-full border-[#E9E4DC] text-[11px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TESTING_REPRODUCIBILITIES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Steps to Reproduce</Label>
              <Textarea
                rows={2}
                value={stepsToReproduce}
                onChange={(e) => setStepsToReproduce(e.target.value)}
                placeholder={"1. Navigate to...\n2. Click...\n3. Observe error"}
                className="rounded-xl border-[#E9E4DC] text-xs"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-emerald-700">Expected Result</Label>
                <Textarea
                  rows={2}
                  value={expectedResult}
                  onChange={(e) => setExpectedResult(e.target.value)}
                  placeholder="What should happen?"
                  className="rounded-xl border-[#E9E4DC] text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-rose-700">Actual Result</Label>
                <Textarea
                  rows={2}
                  value={actualResult}
                  onChange={(e) => setActualResult(e.target.value)}
                  placeholder="What actually happened?"
                  className="rounded-xl border-[#E9E4DC] text-xs"
                />
              </div>
            </div>
          </div>

          {/* Collapsible Technical Information */}
          <div className="pt-3 border-t border-[#E9E4DC]">
            <button
              type="button"
              onClick={() => setShowTech((v) => !v)}
              className="flex items-center gap-1.5 text-xs font-bold text-[#171717] hover:text-[#008080] cursor-pointer"
            >
              {showTech ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
              Technical &amp; Environment Details (Optional)
            </button>
            {showTech && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                <div className="space-y-1">
                  <Label className="text-[11px] text-[#6B7280]">Environment</Label>
                  <Input
                    value={environment}
                    onChange={(e) => setEnvironment(e.target.value)}
                    placeholder="Staging / Production / Local"
                    className="rounded-xl border-[#E9E4DC] text-xs h-8"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-[#6B7280]">Browser &amp; Version</Label>
                  <Input
                    value={browser}
                    onChange={(e) => setBrowser(e.target.value)}
                    placeholder="Chrome 131 / Safari 18"
                    className="rounded-xl border-[#E9E4DC] text-xs h-8"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-[#6B7280]">Device</Label>
                  <Input
                    value={device}
                    onChange={(e) => setDevice(e.target.value)}
                    placeholder="iPhone 15 / Desktop"
                    className="rounded-xl border-[#E9E4DC] text-xs h-8"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-[#6B7280]">Operating System</Label>
                  <Input
                    value={os}
                    onChange={(e) => setOs(e.target.value)}
                    placeholder="Windows 11 / macOS / iOS"
                    className="rounded-xl border-[#E9E4DC] text-xs h-8"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-[#6B7280]">App Version / Build</Label>
                  <Input
                    value={appVersion}
                    onChange={(e) => setAppVersion(e.target.value)}
                    placeholder="v2.4.1"
                    className="rounded-xl border-[#E9E4DC] text-xs h-8"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-[#6B7280]">Affected Module / Page</Label>
                  <Input
                    value={affectedModule}
                    onChange={(e) => setAffectedModule(e.target.value)}
                    placeholder="e.g. Auth / Billing"
                    className="rounded-xl border-[#E9E4DC] text-xs h-8"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-[#6B7280]">Relevant URL</Label>
                  <Input
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://..."
                    className="rounded-xl border-[#E9E4DC] text-xs h-8"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-[#6B7280]">Labels (comma separated)</Label>
                  <Input
                    value={labelsInput}
                    onChange={(e) => setLabelsInput(e.target.value)}
                    placeholder="mobile, regression, auth"
                    className="rounded-xl border-[#E9E4DC] text-xs h-8"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-[#6B7280]">Related Task</Label>
                  <Select value={relatedTaskId} onValueChange={setRelatedTaskId}>
                    <SelectTrigger className="rounded-xl border-[#E9E4DC] text-xs h-8">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {projectTasks.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-[#6B7280]">Related Issue</Label>
                  <Select value={relatedIssueId} onValueChange={setRelatedIssueId}>
                    <SelectTrigger className="rounded-xl border-[#E9E4DC] text-xs h-8">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {projectIssues.map((i) => (
                        <SelectItem key={i.id} value={i.id}>
                          {i.issueKey}: {i.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}
          </div>

          {/* Screenshots & Attachments */}
          <div className="space-y-2.5 pt-3 border-t border-[#E9E4DC]">
            <Label className="text-xs font-semibold">
              Screenshots, Videos &amp; Log Files (Drag &amp; Drop or Ctrl+V Paste)
            </Label>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept="image/*,video/*,.log,.txt,.json,.har"
              className="hidden"
              onChange={(e) => {
                void handleFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void handleFiles(e.dataTransfer.files);
              }}
              onClick={() => fileRef.current?.click()}
              className="rounded-2xl border border-dashed border-[#D5CEC2] bg-[#FAF8F5] p-4 text-center cursor-pointer hover:border-[#008080] hover:bg-[#FAF6EE] transition-colors"
            >
              <Upload className="size-4 mx-auto text-[#008080] mb-1" />
              <p className="text-xs font-medium text-[#171717]">
                Click to upload, drag &amp; drop, or paste screenshot (Ctrl+V)
              </p>
              <p className="text-[10px] text-[#6B7280] mt-0.5">
                PNG, JPG, WebP, MP4, LOG, TXT, JSON supported
              </p>
            </div>
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="relative group rounded-xl border border-[#E9E4DC] bg-white p-1.5 flex items-center gap-2 max-w-[200px]"
                  >
                    {att.mimeType.startsWith("image/") && att.url ? (
                      <img
                        src={att.url}
                        alt={att.name}
                        className="size-10 rounded-lg object-cover shrink-0"
                      />
                    ) : (
                      <Paperclip className="size-4 text-[#6B7280] shrink-0" />
                    )}
                    <span className="text-[11px] text-[#171717] truncate">{att.name}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setAttachments((prev) => prev.filter((x) => x.id !== att.id));
                      }}
                      className="rounded-full p-0.5 text-[#6B7280] hover:text-destructive cursor-pointer"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="rounded-full border-[#E9E4DC] text-xs"
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={busy}
            onClick={() => void submit()}
            className="rounded-full bg-[#008080] hover:bg-[#007070] text-white text-xs font-semibold px-5 cursor-pointer"
          >
            <Check className="size-3.5 mr-1" />
            {busy ? "Saving…" : editingIssue ? "Save Changes" : "Create Issue"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ============================================================================
   2. Issue Detail Sheet (Complete Lifecycle, Comments, Tasks, GitHub & Audit)
   ============================================================================ */

export function IssueDetailSheet({
  issue,
  open,
  onOpenChange,
  onEdit,
}: {
  issue: TestingIssue | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onEdit: (issue: TestingIssue) => void;
}) {
  const store = useStore();
  const { state } = store;
  const ui = store?.ui;
  const actions = useActions();
  const { settings } = useWorkspaceSettings();
  const syncIssueFn = useServerFn(syncTestingIssueToGithubFn);

  const [commentText, setCommentText] = useState("");
  const [reasonPrompt, setReasonPrompt] = useState<{
    open: boolean;
    nextStatus: TestingIssueStatus;
    reason: string;
  }>({ open: false, nextStatus: "reopened", reason: "" });
  const [syncingGh, setSyncingGh] = useState(false);

  if (!issue) return null;

  const project = projectById(state, issue.projectId);
  const assignee = memberById(state, issue.assigneeId);
  const reporter = memberById(state, issue.reporterId);
  const comments = state.testingComments.filter((c) => c.issueId === issue.id);
  const history = state.testingHistory.filter((h) => h.issueId === issue.id);
  const relatedTasks = state.tasks.filter((t) => issue.relatedTaskIds.includes(t.id));
  const ghConn = state.testingGithubConnections.find((c) => c.projectId === issue.projectId);
  const canEdit =
    state.myRole === "admin" ||
    state.myRole === "manager" ||
    settings.testing?.allowMemberEditStatus !== false;
  const canQaVerify =
    !settings.testing?.qaVerificationRoles?.length ||
    (state.myRole ? settings.testing.qaVerificationRoles.includes(state.myRole) : false);

  const handleStatusSelect = async (next: TestingIssueStatus) => {
    if (next === issue.status) return;
    if (
      ["qa_passed", "ready_for_release", "prod_deployed", "closed"].includes(next) &&
      !canQaVerify
    ) {
      toast.error("Your role is not permitted to mark issues as QA verified or closed.");
      return;
    }
    if (next === "reopened" || next === "rejected" || next === "invalid") {
      setReasonPrompt({ open: true, nextStatus: next, reason: "" });
      return;
    }
    const ok = await actions.updateTestingIssue(issue.id, { status: next });
    if (ok) toast.success(`Status updated to ${TESTING_STATUSES.find((s) => s.id === next)?.label}`);
  };

  const confirmReasonStatus = async () => {
    if (!reasonPrompt.reason.trim()) {
      toast.error("Please provide a reason.");
      return;
    }
    const ok = await actions.updateTestingIssue(
      issue.id,
      { status: reasonPrompt.nextStatus, statusReason: reasonPrompt.reason.trim() },
      reasonPrompt.reason.trim(),
    );
    if (ok) {
      toast.success("Issue status updated");
      setReasonPrompt({ open: false, nextStatus: "reopened", reason: "" });
    }
  };

  const handleCreateLinkedTask = async () => {
    const task = actions.addTask({
      title: `[${issue.issueKey}] ${issue.title}`,
      description: issue.description || `Fix testing issue ${issue.issueKey}`,
      projectId: issue.projectId,
      assigneeId: issue.assigneeId,
      priority: issue.priority === "P0" ? "urgent" : issue.priority === "P1" ? "high" : "medium",
      dueDate: issue.dueDate || undefined,
    });
    await actions.updateTestingIssue(issue.id, {
      relatedTaskIds: Array.from(new Set([...issue.relatedTaskIds, task.id])),
    });
    toast.success(`Created linked task "${task.title}"`);
  };

  const handleSyncGithub = async () => {
    if (!ghConn?.connected || !ghConn.repoOwner || !ghConn.repoName) {
      toast.error("Connect a GitHub repository in this project's Testing workspace first.");
      return;
    }
    setSyncingGh(true);
    try {
      const res = await syncIssueFn({
        data: {
          projectId: issue.projectId,
          owner: ghConn.repoOwner,
          repo: ghConn.repoName,
          issueKey: issue.issueKey,
          title: issue.title,
          description: issue.description,
          stepsToReproduce: issue.stepsToReproduce,
          expectedResult: issue.expectedResult,
          actualResult: issue.actualResult,
          category: issue.category,
          priority: issue.priority,
          severity: issue.severity,
          status: issue.status,
          githubIssueNumber: issue.githubIssueNumber,
        },
      });
      await actions.updateTestingIssue(issue.id, {
        githubIssueNumber: res.number,
        githubIssueUrl: res.url,
        githubSyncStatus: "synced",
      });
      toast.success(`Synced with GitHub #${res.number}`);
    } catch (e: any) {
      await actions.updateTestingIssue(issue.id, { githubSyncStatus: "error" });
      toast.error(e?.message || "GitHub sync failed");
    } finally {
      setSyncingGh(false);
    }
  };

  const postComment = async () => {
    const body = commentText.trim();
    if (!body) return;
    const mentionIds = state.members
      .filter((m) => body.toLowerCase().includes(`@${m.name.toLowerCase().split(" ")[0]}`))
      .map((m) => m.id);
    const created = await actions.addTestingComment(issue.id, body, mentionIds);
    if (created) {
      setCommentText("");
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto bg-[#FAF8F5] sm:max-w-2xl p-5 sm:p-6">
        <div className="space-y-5">
          {/* Header */}
          <div className="flex items-start justify-between gap-3 pr-6">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                <span className="font-mono text-xs font-bold text-[#008080] bg-[#E6F4F4] px-2 py-0.5 rounded-full">
                  {issue.issueKey}
                </span>
                <IssueStatusPill status={issue.status} />
                <IssuePriorityPill priority={issue.priority} />
                <IssueSeverityPill severity={issue.severity} />
                <span className="rounded-full border border-[#E9E4DC] bg-white px-2 py-0.5 text-[10px] font-medium text-[#57534E]">
                  {issue.category}
                </span>
              </div>
              <SheetTitle className="text-lg font-bold text-[#171717] leading-snug">
                {issue.title}
              </SheetTitle>
              <SheetDescription className="text-xs text-[#6B7280] mt-0.5">
                {project?.name ?? "Project"} · Reported{" "}
                {formatDistanceToNow(new Date(issue.createdAt), { addSuffix: true })} by{" "}
                <span className="font-semibold text-[#171717]">{reporter?.name ?? "Unknown"}</span>
              </SheetDescription>
            </div>
            {canEdit && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onEdit(issue)}
                className="rounded-full border-[#E9E4DC] bg-white h-8 px-3 text-xs shrink-0 cursor-pointer"
              >
                Edit
              </Button>
            )}
          </div>

          {/* Workflow Controls */}
          <div className="rounded-2xl border border-[#E9E4DC] bg-white p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-[11px] font-semibold text-[#6B7280]">Workflow Status</Label>
              <Select
                value={issue.status}
                disabled={!canEdit}
                onValueChange={(v) => void handleStatusSelect(v as TestingIssueStatus)}
              >
                <SelectTrigger className="h-8 rounded-full border-[#E9E4DC] bg-[#FAF6EE] text-xs font-semibold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TESTING_STATUSES.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] font-semibold text-[#6B7280]">Assignee</Label>
              <Select
                value={issue.assigneeId ?? "none"}
                disabled={!canEdit}
                onValueChange={(v) =>
                  void actions.updateTestingIssue(issue.id, {
                    assigneeId: v === "none" ? null : v,
                  })
                }
              >
                <SelectTrigger className="h-8 rounded-full border-[#E9E4DC] bg-[#FAF6EE] text-xs font-semibold">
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
            </div>
          </div>

          {/* Reason Prompt if Reopen/Reject/Invalid */}
          {reasonPrompt.open && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 space-y-2">
              <p className="text-xs font-bold text-amber-900">
                Reason required to mark issue as{" "}
                {TESTING_STATUSES.find((s) => s.id === reasonPrompt.nextStatus)?.label}
              </p>
              <Input
                value={reasonPrompt.reason}
                onChange={(e) => setReasonPrompt((p) => ({ ...p, reason: e.target.value }))}
                placeholder="Enter reason (e.g. Still failing on staging, duplicate of...)..."
                className="bg-white border-amber-300 text-xs h-8"
              />
              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs"
                  onClick={() => setReasonPrompt({ open: false, nextStatus: "reopened", reason: "" })}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  className="h-7 text-xs bg-[#008080] text-white"
                  onClick={() => void confirmReasonStatus()}
                >
                  Confirm Status
                </Button>
              </div>
            </div>
          )}

          {issue.statusReason && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-900">
              <span className="font-bold">Status Note:</span> {issue.statusReason}
            </div>
          )}

          {/* Cross-App Actions (Tasks, GitHub, AI) */}
          <div className="rounded-2xl border border-[#E9E4DC] bg-white p-3.5 flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void handleCreateLinkedTask()}
              className="h-8 rounded-full border-[#E9E4DC] bg-[#FAF8F5] text-xs font-medium cursor-pointer"
            >
              <ListTodo className="size-3.5 mr-1.5 text-[#008080]" />
              Create Task from Issue
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={syncingGh}
              onClick={() => void handleSyncGithub()}
              className="h-8 rounded-full border-[#E9E4DC] bg-[#FAF8F5] text-xs font-medium cursor-pointer"
            >
              <GitBranch className="size-3.5 mr-1.5 text-[#171717]" />
              {syncingGh
                ? "Syncing…"
                : issue.githubIssueNumber
                  ? `Sync GitHub #${issue.githubIssueNumber}`
                  : "Push to GitHub"}
            </Button>

            {issue.githubIssueUrl && (
              <a
                href={issue.githubIssueUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1 rounded-full border border-[#E9E4DC] bg-white px-3 text-xs font-semibold text-[#008080] hover:underline"
              >
                GitHub #{issue.githubIssueNumber}
                <ExternalLink className="size-3" />
              </a>
            )}

            {ui?.askAI && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  ui.askAI(
                    `Analyze issue ${issue.issueKey} ("${issue.title}", priority ${issue.priority}, severity ${issue.severity}, status ${issue.status}). Suggest root cause areas and regression test cases.`,
                  )
                }
                className="h-8 rounded-full border-[#E9E4DC] bg-[#FAF8F5] text-xs font-medium cursor-pointer"
              >
                Suggest Regression Tests (AI)
              </Button>
            )}
          </div>

          {/* Description & Reproduction */}
          <div className="rounded-2xl border border-[#E9E4DC] bg-white p-4 space-y-3 text-xs">
            {issue.description && (
              <div>
                <p className="font-bold text-[#171717] mb-1">Description</p>
                <p className="text-[#333333] whitespace-pre-wrap leading-relaxed">{issue.description}</p>
              </div>
            )}
            {issue.stepsToReproduce && (
              <div className="pt-2 border-t border-[#E9E4DC]/60">
                <p className="font-bold text-[#171717] mb-1">Steps to Reproduce ({issue.reproducibility})</p>
                <p className="text-[#333333] whitespace-pre-wrap">{issue.stepsToReproduce}</p>
              </div>
            )}
            {(issue.expectedResult || issue.actualResult) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#E9E4DC]/60">
                {issue.expectedResult && (
                  <div className="rounded-xl bg-emerald-50/60 border border-emerald-200/70 p-2.5">
                    <p className="font-bold text-emerald-800 mb-0.5">Expected</p>
                    <p className="text-emerald-950 whitespace-pre-wrap">{issue.expectedResult}</p>
                  </div>
                )}
                {issue.actualResult && (
                  <div className="rounded-xl bg-rose-50/60 border border-rose-200/70 p-2.5">
                    <p className="font-bold text-rose-800 mb-0.5">Actual</p>
                    <p className="text-rose-950 whitespace-pre-wrap">{issue.actualResult}</p>
                  </div>
                )}
              </div>
            )}
            {(issue.environment || issue.browser || issue.os || issue.device || issue.appVersion || issue.url) && (
              <div className="pt-2 border-t border-[#E9E4DC]/60 flex flex-wrap gap-2 text-[11px] text-[#57534E]">
                {issue.environment && <span className="rounded-full bg-[#FAF6EE] px-2.5 py-0.5 border border-[#E9E4DC]">Env: {issue.environment}</span>}
                {issue.browser && <span className="rounded-full bg-[#FAF6EE] px-2.5 py-0.5 border border-[#E9E4DC]">Browser: {issue.browser}</span>}
                {issue.os && <span className="rounded-full bg-[#FAF6EE] px-2.5 py-0.5 border border-[#E9E4DC]">OS: {issue.os}</span>}
                {issue.device && <span className="rounded-full bg-[#FAF6EE] px-2.5 py-0.5 border border-[#E9E4DC]">Device: {issue.device}</span>}
                {issue.appVersion && <span className="rounded-full bg-[#FAF6EE] px-2.5 py-0.5 border border-[#E9E4DC]">Build: {issue.appVersion}</span>}
                {issue.url && (
                  <a href={issue.url} target="_blank" rel="noreferrer" className="rounded-full bg-[#FAF6EE] px-2.5 py-0.5 border border-[#E9E4DC] text-[#008080] hover:underline">
                    Affected URL ↗
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Attachments */}
          {issue.attachments.length > 0 && (
            <div className="rounded-2xl border border-[#E9E4DC] bg-white p-4 space-y-2">
              <p className="text-xs font-bold text-[#171717]">
                Attachments ({issue.attachments.length})
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {issue.attachments.map((att) => (
                  <a
                    key={att.id}
                    href={att.url}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-xl border border-[#E9E4DC] bg-[#FAF8F5] p-2 hover:border-[#008080] transition-colors flex flex-col gap-1.5"
                  >
                    {att.mimeType.startsWith("image/") && att.url ? (
                      <img src={att.url} alt={att.name} className="h-24 w-full object-cover rounded-lg" />
                    ) : (
                      <div className="h-16 flex items-center justify-center bg-white rounded-lg">
                        <Paperclip className="size-5 text-[#6B7280]" />
                      </div>
                    )}
                    <span className="text-[11px] font-medium text-[#171717] truncate">{att.name}</span>
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Linked Tasks */}
          {relatedTasks.length > 0 && (
            <div className="rounded-2xl border border-[#E9E4DC] bg-white p-4 space-y-2">
              <p className="text-xs font-bold text-[#171717]">
                Linked Implementation Tasks ({relatedTasks.length})
              </p>
              <div className="space-y-1.5">
                {relatedTasks.map((t) => (
                  <Link
                    key={t.id}
                    to="/projects/$projectId"
                    params={{ projectId: t.projectId }}
                    className="flex items-center justify-between rounded-xl border border-[#E9E4DC] bg-[#FAF8F5] px-3 py-2 text-xs hover:border-[#008080]"
                  >
                    <span className="font-medium text-[#171717] truncate">{t.title}</span>
                    <span className="text-[10px] font-semibold uppercase text-[#6B7280] shrink-0 ml-2">
                      {t.status.replace("_", " ")}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Comments & Discussions */}
          <div className="rounded-2xl border border-[#E9E4DC] bg-white p-4 space-y-3">
            <p className="text-xs font-bold text-[#171717] flex items-center gap-1.5">
              <MessageSquare className="size-3.5 text-[#008080]" />
              Discussion ({comments.length})
            </p>
            {comments.length > 0 && (
              <div className="space-y-2.5 max-h-56 overflow-y-auto">
                {comments.map((c) => {
                  const author = memberById(state, c.authorId);
                  return (
                    <div key={c.id} className="rounded-xl bg-[#FAF8F5] border border-[#E9E4DC]/70 p-2.5 space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#171717]">
                          {author?.name ?? "Team Member"}
                        </span>
                        <span className="text-[#6B7280]">
                          {formatDistanceToNow(new Date(c.createdAt), { addSuffix: true })}
                        </span>
                      </div>
                      <p className="text-xs text-[#333333] whitespace-pre-wrap">{c.body}</p>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="flex gap-2">
              <Input
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void postComment();
                  }
                }}
                placeholder="Write a comment or @mention a teammate..."
                className="rounded-full border-[#E9E4DC] text-xs h-9"
              />
              <Button
                type="button"
                size="sm"
                onClick={() => void postComment()}
                className="h-9 rounded-full bg-[#008080] text-white px-3.5 cursor-pointer"
              >
                <Send className="size-3.5" />
              </Button>
            </div>
          </div>

          {/* Development & QA History */}
          {history.length > 0 && (
            <div className="rounded-2xl border border-[#E9E4DC] bg-white p-4 space-y-2">
              <p className="text-xs font-bold text-[#171717]">Activity &amp; Status History</p>
              <div className="space-y-1.5 max-h-44 overflow-y-auto">
                {history.map((h) => {
                  const actor = memberById(state, h.actorId);
                  return (
                    <div key={h.id} className="text-[11px] text-[#57534E] flex items-center justify-between gap-2">
                      <span>
                        <strong className="text-[#171717]">{actor?.name ?? "System"}</strong>{" "}
                        {h.action.replace("_", " ")}
                        {h.toValue ? ` → ${h.toValue}` : ""}
                        {h.reason ? ` (${h.reason})` : ""}
                      </span>
                      <span className="text-[10px] text-[#888888] shrink-0">
                        {formatDistanceToNow(new Date(h.createdAt), { addSuffix: true })}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Archive / Delete Footer */}
          {canEdit && (
            <div className="flex items-center justify-between pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={async () => {
                  await actions.updateTestingIssue(issue.id, { archived: !issue.archived });
                  toast.success(issue.archived ? "Issue restored" : "Issue archived");
                  onOpenChange(false);
                }}
                className="rounded-full border-[#E9E4DC] text-xs h-8"
              >
                <Archive className="size-3.5 mr-1.5" />
                {issue.archived ? "Restore Issue" : "Archive Issue"}
              </Button>

              {(state.myRole === "admin" || state.myRole === "manager") && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="destructive" size="sm" className="rounded-full text-xs h-8">
                      <Trash2 className="size-3.5 mr-1.5" />
                      Delete Issue
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Delete {issue.issueKey}?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This permanently removes the issue, comments, and history from the workspace.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={async () => {
                          await actions.deleteTestingIssue(issue.id);
                          toast.success(`Deleted ${issue.issueKey}`);
                          onOpenChange(false);
                        }}
                      >
                        Delete
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/* ============================================================================
   3. Project GitHub Repository Connection Dialog
   ============================================================================ */

export function GithubRepoDialog({
  open,
  onOpenChange,
  projectId,
  existing,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  projectId: string;
  existing?: TestingGitHubConnection;
}) {
  const { state } = useStore();
  const actions = useActions();
  const testRepoFn = useServerFn(testGithubRepoFn);
  const importIssuesFn = useServerFn(importGithubIssuesFn);
  const startOAuthFn = useServerFn(startGithubOAuthFn);
  const listReposFn = useServerFn(listGithubReposFn);
  const ensureWebhookFn = useServerFn(ensureGithubWebhookFn);

  const [owner, setOwner] = useState(existing?.repoOwner ?? "");
  const [repo, setRepo] = useState(existing?.repoName ?? "");
  const [token, setToken] = useState("");
  const [syncMode, setSyncMode] = useState<TestingGitHubConnection["syncMode"]>(
    existing?.syncMode ?? "github_to_askivo",
  );
  const [autoCreate, setAutoCreate] = useState(existing?.autoCreateGithubIssues ?? false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [authorizing, setAuthorizing] = useState(false);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [repos, setRepos] = useState<
    Array<{ fullName: string; owner: string; name: string; private: boolean; openIssuesCount: number }>
  >([]);
  const [showManual, setShowManual] = useState(false);
  const [testInfo, setTestInfo] = useState<string>("");

  useEffect(() => {
    if (!open) return;
    setOwner(existing?.repoOwner ?? "");
    setRepo(existing?.repoName ?? "");
    setSyncMode(existing?.syncMode ?? "github_to_askivo");
    setAutoCreate(existing?.autoCreateGithubIssues ?? false);
    setTestInfo("");
    setShowManual(false);

    if (existing?.hasOAuthToken) {
      setLoadingRepos(true);
      void listReposFn({ data: { projectId, workspaceId: state.workspaceId } })
        .then((list) => setRepos(list))
        .catch(() => setRepos([]))
        .finally(() => setLoadingRepos(false));
    } else {
      setRepos([]);
    }
  }, [open, existing, projectId, state.workspaceId]);

  const handleAuthorizeGithub = async () => {
    setAuthorizing(true);
    try {
      const origin = window.location.origin;
      const returnTo = window.location.pathname;
      const { url } = await startOAuthFn({
        data: {
          projectId,
          workspaceId: state.workspaceId,
          origin,
          returnTo,
        },
      });
      window.location.href = url;
    } catch (e: any) {
      toast.error(e?.message || "Could not start GitHub authorization");
      setAuthorizing(false);
    }
  };

  const handleTest = async () => {
    if (!owner.trim() || !repo.trim()) {
      toast.error("Enter repository owner and name.");
      return;
    }
    setTesting(true);
    try {
      const info = await testRepoFn({
        data: { projectId, owner: owner.trim(), repo: repo.trim(), token: token.trim() || undefined },
      });
      setTestInfo(
        `Connected to ${info.fullName} (${info.private ? "Private" : "Public"} · ${info.openIssuesCount} open GitHub issues)`,
      );
      toast.success("GitHub repository verified!");
    } catch (e: any) {
      setTestInfo("");
      toast.error(e?.message || "Connection test failed");
    } finally {
      setTesting(false);
    }
  };

  const syncAllFromGithub = async (repoOwner: string, repoName: string) => {
    const ghIssues = await importIssuesFn({
      data: { projectId, owner: repoOwner, repo: repoName, token: token.trim() || undefined },
    });
    const existingByNumber = new Map(
      state.testingIssues
        .filter((i) => i.projectId === projectId && i.githubIssueNumber != null)
        .map((i) => [i.githubIssueNumber!, i]),
    );
    const proj = projectById(state, projectId);
    const localIssues = [...state.testingIssues];
    let importedCount = 0;
    let updatedCount = 0;

    for (const gh of ghIssues) {
      const targetStatus: TestingIssue["status"] = gh.state === "closed" ? "closed" : "open";
      const existingIssue = existingByNumber.get(gh.number);
      if (existingIssue) {
        const needsUpdate =
          existingIssue.status !== targetStatus ||
          existingIssue.title !== gh.title ||
          existingIssue.description !== gh.description;
        if (needsUpdate) {
          await actions.updateTestingIssue(existingIssue.id, {
            title: gh.title,
            description: gh.description,
            labels: gh.labels,
            status: targetStatus,
            githubIssueUrl: gh.url,
            githubSyncStatus: "synced",
          });
          updatedCount++;
        }
        continue;
      }

      const issueKey = nextTestingIssueKey(proj, localIssues);
      const created = await actions.addTestingIssue({
        issueKey,
        projectId,
        title: gh.title,
        description: gh.description,
        category: "Other",
        priority: "P2",
        severity: "Major",
        status: targetStatus,
        assigneeId: null,
        dueDate: null,
        stepsToReproduce: "",
        expectedResult: "",
        actualResult: "",
        reproducibility: "Always",
        environment: "GitHub Import",
        browser: "",
        device: "",
        os: "",
        appVersion: "",
        affectedModule: "",
        url: gh.url,
        labels: gh.labels,
        attachments: [],
        relatedTaskIds: [],
        relatedIssueIds: [],
        duplicateOfId: null,
        githubIssueNumber: gh.number,
        githubIssueUrl: gh.url,
        githubSyncStatus: "synced",
        githubPrUrl: null,
        githubBranch: null,
        statusReason: "",
        archived: false,
      });
      if (created) {
        localIssues.push(created);
      } else {
        localIssues.push({ ...state.testingIssues[0], issueKey } as TestingIssue);
      }
      importedCount++;
    }
    return { importedCount, updatedCount, total: ghIssues.length };
  };

  const handleSave = async () => {
    if (!owner.trim() || !repo.trim()) {
      toast.error("Repository owner and name are required.");
      return;
    }
    setSaving(true);
    try {
      const cleanOwner = owner.trim();
      const cleanRepo = repo.trim();
      const now = new Date().toISOString();
      const ok = await actions.saveTestingGithubConnection({
        projectId,
        repoOwner: cleanOwner,
        repoName: cleanRepo,
        syncMode,
        autoCreateGithubIssues: autoCreate,
        autoSyncComments: true,
        statusLabelMap: existing?.statusLabelMap ?? {},
        connected: true,
        lastSyncedAt: existing?.lastSyncedAt ?? null,
        lastError: null,
        updatedAt: now,
      });
      if (!ok) return;

      if (syncMode === "github_to_askivo" || syncMode === "two_way") {
        try {
          if (existing?.hasOAuthToken) {
            await ensureWebhookFn({
              data: {
                projectId,
                workspaceId: state.workspaceId,
                owner: cleanOwner,
                repo: cleanRepo,
                webhookUrl,
              },
            }).catch(() => undefined);
          }
          const { importedCount, updatedCount } = await syncAllFromGithub(cleanOwner, cleanRepo);
          toast.success(
            importedCount > 0 || updatedCount > 0
              ? `Connected! Synced ${importedCount} new and ${updatedCount} updated issue(s) from GitHub.`
              : "GitHub repository connected — all issues are up to date.",
          );
        } catch (err: any) {
          toast.warning(err?.message || "Connected, but initial GitHub sync failed.");
        }
      } else {
        toast.success("GitHub repository connected to project");
      }
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  const webhookUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/github-webhook`
      : "https://askivo.in/api/github-webhook";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg bg-white border-[#E9E4DC]">
        <DialogHeader>
          <DialogTitle className="text-base font-bold">GitHub Repository Integration</DialogTitle>
          <DialogDescription className="text-xs text-[#6B7280]">
            Optionally connect a GitHub repository for issue synchronization and development tracking.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {/* One-click GitHub OAuth Connect */}
          <div className="rounded-xl border border-[#E9E4DC] bg-[#FAF8F5] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#171717]">
                  {existing?.hasOAuthToken
                    ? `Authorized as @${existing.githubUsername || "GitHub user"}`
                    : "Connect directly with GitHub"}
                </p>
                <p className="text-[11px] text-[#6B7280]">
                  {existing?.hasOAuthToken
                    ? "Pick any repository below — no token pasting required."
                    : "One-click authorization (like Continue with Google) to pick your repository."}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant={existing?.hasOAuthToken ? "outline" : "default"}
                disabled={authorizing}
                onClick={() => void handleAuthorizeGithub()}
                className={cn(
                  "rounded-full text-xs h-8 shrink-0 cursor-pointer",
                  !existing?.hasOAuthToken && "bg-[#171717] hover:bg-[#2b2b2b] text-white",
                )}
              >
                <GitBranch className="size-3.5 mr-1.5" />
                {authorizing
                  ? "Redirecting…"
                  : existing?.hasOAuthToken
                    ? "Reconnect"
                    : "Authorize GitHub"}
              </Button>
            </div>

            {existing?.hasOAuthToken && (
              <div className="space-y-1.5">
                <Label className="text-[11px] font-semibold">Select Repository</Label>
                <Select
                  value={owner && repo ? `${owner}/${repo}` : ""}
                  onValueChange={(fullName) => {
                    const picked = repos.find((r) => r.fullName === fullName);
                    if (picked) {
                      setOwner(picked.owner);
                      setRepo(picked.name);
                    }
                  }}
                >
                  <SelectTrigger className="rounded-xl border-[#E9E4DC] bg-white text-xs h-9">
                    <SelectValue
                      placeholder={loadingRepos ? "Loading your repositories…" : "Choose a repository…"}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {repos.map((r) => (
                      <SelectItem key={r.fullName} value={r.fullName} className="text-xs">
                        {r.fullName} {r.private ? "(Private)" : "(Public)"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowManual((v) => !v)}
            className="text-[11px] font-medium text-[#008080] hover:underline cursor-pointer"
          >
            {showManual ? "Hide manual repo & token fields" : "Or enter owner, repo & token manually"}
          </button>

          {(showManual || !existing?.hasOAuthToken) && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Owner / Organization</Label>
                  <Input
                    value={owner}
                    onChange={(e) => setOwner(e.target.value)}
                    placeholder="e.g. Asimovx-Technologies-AB"
                    className="rounded-xl border-[#E9E4DC] text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Repository Name</Label>
                  <Input
                    value={repo}
                    onChange={(e) => setRepo(e.target.value)}
                    placeholder="e.g. next-gen-workforce"
                    className="rounded-xl border-[#E9E4DC] text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  GitHub Token (Optional if authorized above or server GITHUB_TOKEN is set)
                </Label>
                <Input
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="ghp_..."
                  className="rounded-xl border-[#E9E4DC] text-xs"
                />
              </div>
            </>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Sync Mode</Label>
              <Select value={syncMode} onValueChange={(v) => setSyncMode(v as any)}>
                <SelectTrigger className="rounded-xl border-[#E9E4DC] text-xs h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="manual">Manual Sync</SelectItem>
                  <SelectItem value="askivo_to_github">Askivo → GitHub</SelectItem>
                  <SelectItem value="github_to_askivo">GitHub → Askivo</SelectItem>
                  <SelectItem value="two_way">Two-Way Sync</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[#E9E4DC] bg-[#FAF8F5] px-3 py-2 mt-5 sm:mt-0">
              <span className="text-xs font-medium text-[#171717]">Auto-push new issues</span>
              <Switch checked={autoCreate} onCheckedChange={setAutoCreate} />
            </div>
          </div>

          {testInfo && (
            <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
              {testInfo}
            </p>
          )}

          <div className="rounded-xl border border-[#E9E4DC] bg-[#FAF8F5] p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#171717]">
                Automatic Webhook URL (GitHub → Askivo)
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void navigator.clipboard.writeText(webhookUrl);
                  toast.success("Webhook URL copied");
                }}
                className="h-6 rounded-full border-[#E9E4DC] bg-white px-2.5 text-[11px]"
              >
                <Copy className="size-3 mr-1" />
                Copy
              </Button>
            </div>
            <p className="text-[11px] font-mono text-[#008080] break-all select-all">{webhookUrl}</p>
            <p className="text-[11px] text-[#6B7280]">
              Add this in GitHub Repo → <strong>Settings → Webhooks</strong> (Content type: <code>application/json</code>, Events: <strong>Issues</strong>) so new &amp; closed issues sync automatically.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={testing}
              onClick={() => void handleTest()}
              className="rounded-full border-[#E9E4DC] text-xs h-8"
            >
              <RefreshCw className={cn("size-3.5 mr-1.5", testing && "animate-spin")} />
              Test Connection
            </Button>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          {existing?.connected ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={async () => {
                await actions.saveTestingGithubConnection({
                  ...existing,
                  connected: false,
                  updatedAt: new Date().toISOString(),
                });
                toast.success("GitHub repository disconnected");
                onOpenChange(false);
              }}
              className="text-xs text-destructive hover:text-destructive"
            >
              Disconnect
            </Button>
          ) : (
            <div />
          )}
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="rounded-full text-xs">
              Cancel
            </Button>
            <Button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="rounded-full bg-[#008080] hover:bg-[#007070] text-white text-xs font-semibold"
            >
              {saving ? "Syncing & Saving…" : "Save Connection"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
