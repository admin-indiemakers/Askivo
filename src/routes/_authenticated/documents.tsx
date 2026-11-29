import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import {
  Download,
  ExternalLink,
  Eye,
  File,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  PenLine,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { MessageResponse } from "@/components/ai-elements/message";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { DocsSetupBanner } from "@/components/nexus/docs-setup-banner";
import { Empty, MemberAvatar, PageHeader, Panel } from "@/components/nexus/bits";
import { pageHead } from "@/lib/head";
import { memberById, projectById } from "@/lib/selectors";
import { useActions, useStore } from "@/lib/store";
import { DOC_CATEGORIES, type Doc } from "@/lib/types";
import { cn } from "@/lib/utils";

const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

type DocsSearch = {
  docId?: string;
  action?: "new" | "upload";
};

export const Route = createFileRoute("/_authenticated/documents")({
  validateSearch: (search: Record<string, unknown>): DocsSearch => ({
    ...(typeof search["docId"] === "string" ? { docId: search["docId"] } : {}),
    ...(search["action"] === "new" || search["action"] === "upload"
      ? { action: search["action"] }
      : {}),
  }),
  head: pageHead("Documents", "Upload files, specs, briefs and plans linked to your projects."),
  component: DocsPageRoute,
});

function DocsPageRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <DocsPage
      initialDocId={search.docId}
      initialAction={search.action}
      onClearSearch={() => void navigate({ search: {}, replace: true })}
    />
  );
}

function formatFileSize(bytes?: number | null) {
  if (bytes == null || Number.isNaN(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileExtension(name?: string | null) {
  if (!name) return "";
  const idx = name.lastIndexOf(".");
  if (idx === -1 || idx === name.length - 1) return "";
  return name.slice(idx + 1).toUpperCase();
}

function isImageDoc(doc: Doc) {
  const mime = (doc.mimeType ?? "").toLowerCase();
  const ext = fileExtension(doc.fileName);
  return mime.startsWith("image/") || ["PNG", "JPG", "JPEG", "GIF", "WEBP", "SVG"].includes(ext);
}

function isPdfDoc(doc: Doc) {
  return (
    (doc.mimeType ?? "").toLowerCase() === "application/pdf" ||
    fileExtension(doc.fileName) === "PDF"
  );
}

function isTextPreviewDoc(doc: Doc) {
  const mime = (doc.mimeType ?? "").toLowerCase();
  const ext = fileExtension(doc.fileName);
  return (
    mime.startsWith("text/") ||
    mime === "application/json" ||
    ["TXT", "MD", "MARKDOWN", "CSV", "JSON", "LOG", "YAML", "YML"].includes(ext)
  );
}

function DocIcon({ doc }: { doc: Doc }) {
  if (doc.docType !== "file" && !doc.filePath) {
    return <FileText className="size-4" />;
  }
  const ext = fileExtension(doc.fileName);
  if (isImageDoc(doc)) return <FileImage className="size-4" />;
  if (["CSV", "XLS", "XLSX"].includes(ext)) return <FileSpreadsheet className="size-4" />;
  if (["JSON", "MD", "YAML", "YML", "TS", "JS"].includes(ext))
    return <FileCode2 className="size-4" />;
  if (isPdfDoc(doc) || ["DOC", "DOCX", "TXT"].includes(ext)) return <FileText className="size-4" />;
  return <File className="size-4" />;
}

interface PendingUploadItem {
  id: string;
  file: File;
  title: string;
}

export function DocsPage({
  initialDocId,
  initialAction,
  onClearSearch,
}: {
  initialDocId?: string | undefined;
  initialAction?: "new" | "upload" | undefined;
  onClearSearch?: (() => void) | undefined;
} = {}) {
  const { state } = useStore();
  const { uploadDocumentFile, createDocument, updateDocument, deleteDocument, getDocumentUrl } =
    useActions();

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "file" | "doc">("all");
  const [projectFilter, setProjectFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [dragActive, setDragActive] = useState(false);

  // Upload queue dialog state
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<PendingUploadItem[]>([]);
  const [uploadProjectId, setUploadProjectId] = useState<string>("none");
  const [uploadCategory, setUploadCategory] = useState<string>("General");
  const [uploadDescription, setUploadDescription] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(
    null,
  );

  // Create written document dialog state
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newProjectId, setNewProjectId] = useState<string>("none");
  const [newCategory, setNewCategory] = useState<string>("General");
  const [newDescription, setNewDescription] = useState("");
  const [newContent, setNewContent] = useState("");
  const [creating, setCreating] = useState(false);

  // Detail / Preview / Edit sheet state
  const [activeDocId, setActiveDocId] = useState<string | null>(initialDocId ?? null);
  const [detailTitle, setDetailTitle] = useState("");
  const [detailProjectId, setDetailProjectId] = useState<string>("none");
  const [detailCategory, setDetailCategory] = useState<string>("General");
  const [detailDescription, setDetailDescription] = useState("");
  const [detailContent, setDetailContent] = useState("");
  const [detailViewMode, setDetailViewMode] = useState<"edit" | "preview">("preview");
  const [savingDetail, setSavingDetail] = useState(false);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [loadingUrl, setLoadingUrl] = useState(false);
  const [textFilePreview, setTextFilePreview] = useState<string | null>(null);
  const [replacingFile, setReplacingFile] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Doc | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceFileInputRef = useRef<HTMLInputElement | null>(null);
  const actionHandledRef = useRef(false);

  useEffect(() => {
    if (initialDocId) setActiveDocId(initialDocId);
  }, [initialDocId]);

  useEffect(() => {
    if (!initialAction || actionHandledRef.current) return;
    actionHandledRef.current = true;
    if (initialAction === "new") {
      setCreateDialogOpen(true);
    } else if (initialAction === "upload") {
      setUploadDialogOpen(true);
    }
    onClearSearch?.();
  }, [initialAction, onClearSearch]);

  const activeDoc = useMemo(
    () => (activeDocId ? (state.docs.find((d) => d.id === activeDocId) ?? null) : null),
    [state.docs, activeDocId],
  );

  // Sync editor fields & fetch signed URL when opening a document
  useEffect(() => {
    setSignedUrl(null);
    setTextFilePreview(null);
    if (!activeDoc) return;

    setDetailTitle(activeDoc.title);
    setDetailProjectId(activeDoc.projectId || "none");
    setDetailCategory(activeDoc.category || "General");
    setDetailDescription(activeDoc.description ?? "");
    setDetailContent(activeDoc.content ?? "");
    setDetailViewMode(activeDoc.content ? "preview" : "edit");

    if (!activeDoc.filePath) return;
    let cancelled = false;
    setLoadingUrl(true);
    void getDocumentUrl(activeDoc.filePath)
      .then(async (url) => {
        if (cancelled) return;
        setSignedUrl(url);
        if (url && isTextPreviewDoc(activeDoc)) {
          try {
            const resp = await fetch(url);
            if (resp.ok && !cancelled) {
              const txt = await resp.text();
              if (!cancelled) setTextFilePreview(txt.slice(0, 100000));
            }
          } catch {
            // Best-effort text preview fallback
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingUrl(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeDoc, getDocumentUrl]);

  const queueFiles = useCallback(
    (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;

      const valid: PendingUploadItem[] = [];
      for (const file of list) {
        if (file.size > MAX_FILE_SIZE_BYTES) {
          toast.error(`“${file.name}” exceeds the 50 MB limit and was skipped.`);
          continue;
        }
        const defaultTitle = file.name.replace(/\.[^.]+$/, "") || file.name;
        valid.push({
          id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          title: defaultTitle,
        });
      }
      if (valid.length === 0) return;
      if (projectFilter !== "all" && projectFilter !== "none") {
        setUploadProjectId(projectFilter);
      }
      setPendingFiles((prev) => [...prev, ...valid]);
      setUploadDialogOpen(true);
    },
    [projectFilter],
  );

  const handleUploadSubmit = async () => {
    if (pendingFiles.length === 0) return;
    setUploading(true);
    setUploadProgress({ done: 0, total: pendingFiles.length });
    let uploadedCount = 0;
    let lastUploaded: Doc | null = null;

    try {
      for (let i = 0; i < pendingFiles.length; i++) {
        const item = pendingFiles[i]!;
        const doc = await uploadDocumentFile({
          file: item.file,
          title: item.title.trim() || item.file.name,
          projectId: uploadProjectId === "none" ? null : uploadProjectId,
          category: uploadCategory,
          description: uploadDescription.trim(),
        });
        if (doc) {
          uploadedCount++;
          lastUploaded = doc;
        }
        setUploadProgress({ done: i + 1, total: pendingFiles.length });
      }
      if (uploadedCount > 0) {
        toast.success(
          uploadedCount === 1
            ? `Uploaded “${lastUploaded?.title}”.`
            : `Uploaded ${uploadedCount} documents.`,
        );
        setPendingFiles([]);
        setUploadDescription("");
        setUploadDialogOpen(false);
        if (lastUploaded) setActiveDocId(lastUploaded.id);
      }
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) {
      toast.error("Please enter a document title.");
      return;
    }
    setCreating(true);
    try {
      const created = await createDocument({
        title: newTitle.trim(),
        projectId: newProjectId === "none" ? null : newProjectId,
        category: newCategory,
        description: newDescription.trim(),
        content: newContent,
      });
      if (created) {
        toast.success(`Created “${created.title}”.`);
        setNewTitle("");
        setNewDescription("");
        setNewContent("");
        setCreateDialogOpen(false);
        setActiveDocId(created.id);
      }
    } finally {
      setCreating(false);
    }
  };

  const handleSaveDetail = async () => {
    if (!activeDoc) return;
    setSavingDetail(true);
    try {
      const ok = await updateDocument(activeDoc.id, {
        title: detailTitle.trim() || activeDoc.title,
        projectId: detailProjectId === "none" ? "" : detailProjectId,
        category: detailCategory,
        description: detailDescription.trim(),
        ...(activeDoc.docType !== "file" ? { content: detailContent } : {}),
      });
      if (ok) toast.success("Document saved.");
    } finally {
      setSavingDetail(false);
    }
  };

  const handleDownload = async (doc: Doc) => {
    if (doc.filePath) {
      const url = await getDocumentUrl(doc.filePath, doc.fileName || doc.title);
      if (!url) return;
      const a = document.createElement("a");
      a.href = url;
      a.download = doc.fileName || doc.title;
      a.target = "_blank";
      a.rel = "noreferrer";
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }
    const markdown = `# ${doc.title}\n\n${doc.description ? `${doc.description}\n\n` : ""}${doc.content ?? ""}`;
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${doc.title.replace(/[^a-zA-Z0-9._-]/g, "_") || "document"}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleReplaceFile = async (file: File) => {
    if (!activeDoc) return;
    if (file.size > MAX_FILE_SIZE_BYTES) {
      toast.error("File exceeds the 50 MB limit.");
      return;
    }
    setReplacingFile(true);
    try {
      const ok = await updateDocument(
        activeDoc.id,
        {
          title: detailTitle.trim() || file.name,
          projectId: detailProjectId === "none" ? "" : detailProjectId,
          category: detailCategory,
          description: detailDescription.trim(),
        },
        file,
      );
      if (ok) toast.success(`Replaced file with “${file.name}”.`);
    } finally {
      setReplacingFile(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    const ok = await deleteDocument(target.id);
    if (ok) {
      toast.success(`Deleted “${target.title}”.`);
      if (activeDocId === target.id) setActiveDocId(null);
    }
  };

  const stats = useMemo(() => {
    const total = state.docs.length;
    const files = state.docs.filter((d) => d.docType === "file" || !!d.filePath).length;
    const written = total - files;
    const bytes = state.docs.reduce((sum, d) => sum + (d.fileSize ?? 0), 0);
    return { total, files, written, bytes };
  }, [state.docs]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.docs.filter((d) => {
      const isFile = d.docType === "file" || !!d.filePath;
      if (typeFilter === "file" && !isFile) return false;
      if (typeFilter === "doc" && isFile) return false;
      if (projectFilter === "none" && d.projectId) return false;
      if (projectFilter !== "all" && projectFilter !== "none" && d.projectId !== projectFilter) {
        return false;
      }
      if (categoryFilter !== "all" && (d.category || "General") !== categoryFilter) return false;
      if (!q) return true;
      const proj = projectById(state, d.projectId);
      const author = memberById(state, d.authorId);
      return (
        d.title.toLowerCase().includes(q) ||
        (d.fileName ?? "").toLowerCase().includes(q) ||
        (d.description ?? "").toLowerCase().includes(q) ||
        (d.category ?? "").toLowerCase().includes(q) ||
        (proj?.name ?? "").toLowerCase().includes(q) ||
        (author?.name ?? "").toLowerCase().includes(q)
      );
    });
  }, [state, search, typeFilter, projectFilter, categoryFilter]);

  return (
    <div className="space-y-4 pb-24 sm:pb-16">
      <PageHeader
        title="Documents"
        subtitle="Upload project files, specs, briefs, and shared workspace resources."
        actions={
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              className="h-9 w-full sm:w-auto rounded-full border-[#E9E4DC] bg-[#FFFFFF] hover:bg-[#FAF6EE] text-xs font-semibold text-[#171717] px-3 sm:px-4 shadow-2xs cursor-pointer gap-1.5 justify-center"
            >
              <Upload className="size-3.5" />
              <span className="truncate">Upload files</span>
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => setCreateDialogOpen(true)}
              className="h-9 w-full sm:w-auto rounded-full bg-[#008080] hover:bg-[#007070] text-white shadow-xs text-xs font-semibold gap-1.5 px-3 sm:px-4 cursor-pointer justify-center"
            >
              <Plus className="size-3.5 stroke-[2.5]" />
              <span className="truncate">New document</span>
            </Button>
          </div>
        }
      />

      <input
        ref={fileInputRef}
        type="file"
        multiple
        data-testid="doc-file-input"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) queueFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {state.docsSetupRequired && <DocsSetupBanner />}

      {/* Drag & Drop Upload Zone */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (e.dataTransfer.files?.length) {
            queueFiles(e.dataTransfer.files);
          }
        }}
        className={cn(
          "flex cursor-pointer flex-col items-start justify-between gap-3 rounded-[20px] border-2 border-dashed p-4 sm:px-5 sm:py-4 transition-all sm:flex-row sm:items-center shadow-[0_3px_12px_rgba(0,0,0,0.03)]",
          dragActive
            ? "border-[#008080] bg-emerald-50/70"
            : "border-[#E9E4DC] bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7] hover:border-[#008080]",
        )}
      >
        <div className="flex items-center gap-3.5 text-left w-full sm:w-auto">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#FFFFFF] border border-[#E9E4DC] text-[#008080] shadow-2xs">
            <Upload className="size-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-[#171717]">
              Drag &amp; drop files here, or click to upload documents
            </p>
            <p className="text-xs text-[#6B7280]">
              Supports PDF, DOCX, XLSX, CSV, PNG/JPG, Markdown, TXT, JSON, and ZIP (up to 50 MB per
              file).
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:gap-2 text-xs text-[#6B7280] pl-13 sm:pl-0">
          <Badge variant="outline" className="border-[#E9E4DC] bg-white font-medium rounded-full shadow-2xs text-[11px] sm:text-xs">
            {stats.total} total
          </Badge>
          <Badge variant="outline" className="border-[#E9E4DC] bg-white font-medium rounded-full shadow-2xs text-[11px] sm:text-xs">
            {stats.files} uploaded
          </Badge>
          {stats.bytes > 0 && (
            <Badge variant="outline" className="border-[#E9E4DC] bg-white font-medium rounded-full shadow-2xs text-[11px] sm:text-xs">
              {formatFileSize(stats.bytes)}
            </Badge>
          )}
        </div>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 lg:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[#9CA3AF]" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search documents by title, filename, project..."
            className="h-9 rounded-full border-[#E9E4DC] bg-white pl-8 pr-3 text-xs text-[#171717] shadow-2xs focus-visible:ring-1 focus-visible:ring-[#008080]"
          />
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <Tabs
            value={typeFilter}
            onValueChange={(v) => setTypeFilter(v as "all" | "file" | "doc")}
            className="w-full sm:w-auto"
          >
            <TabsList className="grid grid-cols-3 h-9 w-full sm:w-auto rounded-full bg-white p-1 border border-[#E9E4DC] shadow-2xs">
              <TabsTrigger value="all" className="rounded-full text-xs data-[state=active]:bg-[#FAF6EE] data-[state=active]:text-[#171717] data-[state=active]:font-semibold data-[state=active]:shadow-2xs data-[state=active]:border data-[state=active]:border-[#E9E4DC]/60">
                All ({stats.total})
              </TabsTrigger>
              <TabsTrigger value="file" className="rounded-full text-xs data-[state=active]:bg-[#FAF6EE] data-[state=active]:text-[#171717] data-[state=active]:font-semibold data-[state=active]:shadow-2xs data-[state=active]:border data-[state=active]:border-[#E9E4DC]/60">
                Files ({stats.files})
              </TabsTrigger>
              <TabsTrigger value="doc" className="rounded-full text-xs data-[state=active]:bg-[#FAF6EE] data-[state=active]:text-[#171717] data-[state=active]:font-semibold data-[state=active]:shadow-2xs data-[state=active]:border data-[state=active]:border-[#E9E4DC]/60">
                Docs ({stats.written})
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="grid grid-cols-2 gap-2 w-full sm:w-auto">
            <Select value={projectFilter} onValueChange={setProjectFilter}>
              <SelectTrigger className="h-9 w-full sm:w-[160px] rounded-full border-[#E9E4DC] bg-white text-xs font-medium text-[#171717] shadow-2xs hover:bg-[#FAF6EE]">
                <FolderOpen className="mr-1.5 size-3.5 text-muted-foreground" />
                <SelectValue placeholder="Project" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All projects</SelectItem>
                <SelectItem value="none">Workspace-wide</SelectItem>
                {state.projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="h-9 w-full sm:w-[140px] rounded-full border-[#E9E4DC] bg-white text-xs font-medium text-[#171717] shadow-2xs hover:bg-[#FAF6EE]">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All categories</SelectItem>
                {DOC_CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {/* Documents List */}
      <Panel>
        {filteredDocs.length === 0 ? (
          <div className="py-4">
            <Empty
              title={state.docs.length === 0 ? "No documents yet" : "No matching documents"}
              hint={
                state.docs.length === 0
                  ? "Upload a file or create your first workspace document."
                  : "Try adjusting your search or project/category filters."
              }
            />
          </div>
        ) : (
          filteredDocs.map((d) => {
            const p = projectById(state, d.projectId);
            const author = memberById(state, d.authorId);
            const isFile = d.docType === "file" || !!d.filePath;
            const ext = fileExtension(d.fileName);
            const sizeText = formatFileSize(d.fileSize);

            return (
              <div
                key={d.id}
                onClick={() => setActiveDocId(d.id)}
                className="group flex cursor-pointer items-center gap-3 border-b border-[#EFECE4] px-4 py-3 transition-colors last:border-0 hover:bg-[#F5F2EB]/70"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                  <DocIcon doc={d} />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-medium text-[#111111]">{d.title}</p>
                    {isFile && ext && (
                      <Badge
                        variant="secondary"
                        className="h-4.5 rounded px-1.5 font-mono text-[10px] font-semibold"
                      >
                        {ext}
                      </Badge>
                    )}
                    {sizeText && (
                      <span className="text-[11px] text-muted-foreground">{sizeText}</span>
                    )}
                    {d.category && d.category !== "General" && (
                      <Badge
                        variant="outline"
                        className="h-4.5 border-[#E6E2D8] bg-white px-1.5 text-[10px] font-normal text-muted-foreground"
                      >
                        {d.category}
                      </Badge>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    {p ? (
                      <Link
                        to="/projects/$projectId"
                        params={{ projectId: p.id }}
                        onClick={(e) => e.stopPropagation()}
                        className="hover:text-foreground hover:underline"
                      >
                        {p.name}
                      </Link>
                    ) : (
                      <span>Workspace-wide</span>
                    )}
                    {d.fileName && d.fileName !== d.title && (
                      <span className="truncate text-[11px] text-muted-foreground/80">
                        · {d.fileName}
                      </span>
                    )}
                    {d.description && (
                      <span className="hidden truncate text-[11px] text-muted-foreground/80 sm:inline">
                        · {d.description}
                      </span>
                    )}
                    <span className="sm:hidden text-[11px] text-muted-foreground/80">
                      · {formatDistanceToNow(new Date(d.updatedAt), { addSuffix: true })}
                    </span>
                  </div>
                </div>

                <div className="hidden items-center gap-1 sm:flex">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-8 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-foreground"
                    title={isFile ? "Download file" : "Download markdown"}
                    aria-label={`Download ${d.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDownload(d);
                    }}
                  >
                    <Download className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-8 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-rose-600"
                    title="Delete document"
                    aria-label={`Delete ${d.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleteTarget(d);
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>

                <MemberAvatar member={author} />
                <span className="hidden sm:inline-block w-24 text-right text-xs text-muted-foreground shrink-0">
                  {formatDistanceToNow(new Date(d.updatedAt), { addSuffix: true })}
                </span>
              </div>
            );
          })
        )}
      </Panel>

      {/* Upload Files Dialog */}
      <Dialog
        open={uploadDialogOpen}
        onOpenChange={(open) => {
          if (!uploading) setUploadDialogOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Upload Documents</DialogTitle>
            <DialogDescription>
              Upload files to shared workspace storage and optionally link them to a project.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">
                {pendingFiles.length} file{pendingFiles.length === 1 ? "" : "s"} selected
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="h-7 text-xs"
              >
                <Plus className="mr-1 size-3" />
                Add more files
              </Button>
            </div>

            {pendingFiles.length === 0 ? (
              <div
                onClick={() => fileInputRef.current?.click()}
                className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#DED8CB] bg-[#FAF8F5] py-8 text-center"
              >
                <Upload className="size-5 text-primary" />
                <p className="mt-2 text-xs font-medium">Click to pick files to upload</p>
              </div>
            ) : (
              <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
                {pendingFiles.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-2 rounded-lg border border-[#E6E2D8] bg-[#FAF8F5] p-2"
                  >
                    <FileText className="size-4 shrink-0 text-primary" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <Input
                        value={item.title}
                        disabled={uploading}
                        onChange={(e) =>
                          setPendingFiles((prev) =>
                            prev.map((x) =>
                              x.id === item.id ? { ...x, title: e.target.value } : x,
                            ),
                          )
                        }
                        placeholder="Document title"
                        className="h-7 bg-white text-xs"
                      />
                      <p className="truncate text-[11px] text-muted-foreground">
                        {item.file.name} · {formatFileSize(item.file.size)}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={uploading}
                      aria-label={`Remove ${item.file.name}`}
                      onClick={() =>
                        setPendingFiles((prev) => prev.filter((x) => x.id !== item.id))
                      }
                      className="size-7 text-muted-foreground"
                    >
                      <X className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-xs font-medium">Project</label>
                <Select value={uploadProjectId} onValueChange={setUploadProjectId}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Workspace-wide</SelectItem>
                    {state.projects.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">Category</label>
                <Select value={uploadCategory} onValueChange={setUploadCategory}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DOC_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Description (optional)</label>
              <Input
                value={uploadDescription}
                disabled={uploading}
                onChange={(e) => setUploadDescription(e.target.value)}
                placeholder="Context or notes about these files..."
                className="h-8 text-xs"
              />
            </div>

            {uploadProgress && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-muted-foreground">
                  <span>Uploading to workspace storage…</span>
                  <span>
                    {uploadProgress.done}/{uploadProgress.total}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-[#EAE5D9]">
                  <div
                    className="h-full bg-primary transition-all"
                    style={{
                      width: `${Math.round((uploadProgress.done / uploadProgress.total) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={uploading}
              onClick={() => setUploadDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={pendingFiles.length === 0 || uploading}
              onClick={() => void handleUploadSubmit()}
            >
              {uploading ? "Uploading…" : `Upload ${pendingFiles.length || ""} file(s)`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create Written Document Dialog */}
      <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>New Workspace Document</DialogTitle>
            <DialogDescription>
              Create a shared specification, brief, or markdown document for your team.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreateSubmit(e)} className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Title</label>
              <Input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g., Q4 Architecture RFC"
                className="h-8.5 text-sm"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-xs font-medium">Project</label>
                <Select value={newProjectId} onValueChange={setNewProjectId}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Workspace-wide</SelectItem>
                    {state.projects.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Category</label>
                <Select value={newCategory} onValueChange={setNewCategory}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DOC_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Summary (optional)</label>
              <Input
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Short overview of this document..."
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Content (Markdown supported)</label>
              <Textarea
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                placeholder="## Overview&#10;Write your spec, brief, or rollout plan..."
                rows={7}
                className="font-mono text-xs"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={creating}>
                {creating ? "Creating…" : "Create document"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Document Viewer / Editor Sheet */}
      <Sheet open={!!activeDoc} onOpenChange={(open) => !open && setActiveDocId(null)}>
        <SheetContent className="flex w-full flex-col gap-4 overflow-y-auto sm:max-w-2xl p-5 sm:p-6">
          {activeDoc && (
            <>
              <SheetHeader className="border-b border-[#EFECE4] pb-3">
                <div className="flex items-start justify-between gap-3 pr-6">
                  <div className="min-w-0 flex-1 space-y-1">
                    <SheetTitle className="text-base">{activeDoc.title}</SheetTitle>
                    <SheetDescription className="flex flex-wrap items-center gap-2 text-xs">
                      <span>
                        Updated{" "}
                        {formatDistanceToNow(new Date(activeDoc.updatedAt), { addSuffix: true })}
                      </span>
                      {activeDoc.fileName && <span>· {activeDoc.fileName}</span>}
                      {activeDoc.fileSize != null && (
                        <span>· {formatFileSize(activeDoc.fileSize)}</span>
                      )}
                    </SheetDescription>
                  </div>
                </div>
              </SheetHeader>

              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Title</label>
                  <Input
                    value={detailTitle}
                    onChange={(e) => setDetailTitle(e.target.value)}
                    className="h-8.5 text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Project</label>
                    <Select value={detailProjectId} onValueChange={setDetailProjectId}>
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Workspace-wide</SelectItem>
                        {state.projects.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium">Category</label>
                    <Select value={detailCategory} onValueChange={setDetailCategory}>
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {DOC_CATEGORIES.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium">Description</label>
                  <Input
                    value={detailDescription}
                    onChange={(e) => setDetailDescription(e.target.value)}
                    placeholder="Add a brief description..."
                    className="h-8 text-xs"
                  />
                </div>

                {activeDoc.filePath ? (
                  <div className="space-y-2.5 rounded-xl border border-[#E6E2D8] bg-[#FAF8F5] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-[#111111]">
                          {activeDoc.fileName || activeDoc.title}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {activeDoc.mimeType || "Binary file"}
                          {activeDoc.fileSize != null
                            ? ` · ${formatFileSize(activeDoc.fileSize)}`
                            : ""}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void handleDownload(activeDoc)}
                          className="h-7.5 bg-white text-xs"
                        >
                          <Download className="mr-1 size-3.5" />
                          Download
                        </Button>
                        {signedUrl && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            asChild
                            className="h-7.5 bg-white text-xs"
                          >
                            <a href={signedUrl} target="_blank" rel="noreferrer">
                              <ExternalLink className="mr-1 size-3.5" />
                              Open
                            </a>
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={replacingFile}
                          onClick={() => replaceFileInputRef.current?.click()}
                          className="h-7.5 bg-white text-xs"
                        >
                          <RefreshCw
                            className={cn("mr-1 size-3.5", replacingFile && "animate-spin")}
                          />
                          Replace file
                        </Button>
                        <input
                          ref={replaceFileInputRef}
                          type="file"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleReplaceFile(f);
                            e.target.value = "";
                          }}
                        />
                      </div>
                    </div>

                    {loadingUrl ? (
                      <p className="py-6 text-center text-xs text-muted-foreground">
                        Loading file preview…
                      </p>
                    ) : signedUrl && isImageDoc(activeDoc) ? (
                      <div className="overflow-hidden rounded-lg border bg-white p-2">
                        <img
                          src={signedUrl}
                          alt={activeDoc.title}
                          className="mx-auto max-h-80 rounded object-contain"
                        />
                      </div>
                    ) : signedUrl && isPdfDoc(activeDoc) ? (
                      <iframe
                        src={signedUrl}
                        title={activeDoc.title}
                        className="h-80 w-full rounded-lg border bg-white"
                      />
                    ) : textFilePreview !== null ? (
                      <div className="max-h-72 overflow-y-auto rounded-lg border bg-white p-3">
                        {fileExtension(activeDoc.fileName) === "MD" ? (
                          <div className="prose prose-sm max-w-none text-xs">
                            <MessageResponse>{textFilePreview}</MessageResponse>
                          </div>
                        ) : (
                          <pre className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed">
                            {textFilePreview}
                          </pre>
                        )}
                      </div>
                    ) : (
                      <p className="rounded-lg border border-dashed bg-white py-5 text-center text-xs text-muted-foreground">
                        Inline preview is not available for this file format — use Download or Open
                        above.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium">Document Body</label>
                      <div className="flex items-center gap-1 rounded-lg border border-[#E6E2D8] bg-[#FAF8F5] p-0.5">
                        <button
                          type="button"
                          onClick={() => setDetailViewMode("edit")}
                          className={cn(
                            "inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium",
                            detailViewMode === "edit"
                              ? "bg-[#111111] text-white"
                              : "text-muted-foreground",
                          )}
                        >
                          <PenLine className="size-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDetailViewMode("preview")}
                          className={cn(
                            "inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium",
                            detailViewMode === "preview"
                              ? "bg-[#111111] text-white"
                              : "text-muted-foreground",
                          )}
                        >
                          <Eye className="size-3" />
                          Preview
                        </button>
                      </div>
                    </div>

                    {detailViewMode === "edit" ? (
                      <Textarea
                        value={detailContent}
                        onChange={(e) => setDetailContent(e.target.value)}
                        rows={11}
                        placeholder="Write markdown content for this document..."
                        className="font-mono text-xs"
                      />
                    ) : (
                      <div className="min-h-[200px] rounded-xl border border-[#E6E2D8] bg-[#FAF8F5] p-4">
                        {detailContent.trim() ? (
                          <div className="prose prose-sm max-w-none text-xs">
                            <MessageResponse>{detailContent}</MessageResponse>
                          </div>
                        ) : (
                          <p className="text-xs italic text-muted-foreground">
                            No body text yet. Switch to Edit to add content to “{activeDoc.title}”.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[#EFECE4] pt-3">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setDeleteTarget(activeDoc)}
                  className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                >
                  <Trash2 className="mr-1.5 size-3.5" />
                  Delete
                </Button>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleDownload(activeDoc)}
                  >
                    <Download className="mr-1.5 size-3.5" />
                    {activeDoc.filePath ? "Download" : "Export .md"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={savingDetail}
                    onClick={() => void handleSaveDetail()}
                  >
                    {savingDetail ? "Saving…" : "Save changes"}
                  </Button>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete document?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes “{deleteTarget?.title}”
              {deleteTarget?.filePath ? " and its uploaded file from workspace storage" : ""}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void handleConfirmDelete()}
              className="bg-rose-600 text-white hover:bg-rose-700"
            >
              Delete document
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
