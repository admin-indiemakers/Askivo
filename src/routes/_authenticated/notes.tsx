import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import {
  Archive,
  ArchiveRestore,
  Bold,
  Check,
  CheckSquare,
  ChevronLeft,
  Code,
  Columns2,
  Eye,
  FilePlus2,
  Folder,
  Hash,
  Heading2,
  Italic,
  List,
  ListOrdered,
  Lock,
  Minus,
  Palette,
  PenLine,
  Pin,
  PinOff,
  Plus,
  Quote,
  Save,
  Search,
  Sparkles,
  StickyNote,
  Trash2,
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
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Empty, MemberAvatar, colorClass } from "@/components/nexus/bits";
import { NotesSetupBanner } from "@/components/nexus/notes-setup-banner";
import { pageHead } from "@/lib/head";
import { memberById } from "@/lib/selectors";
import { useActions, useStore } from "@/lib/store";
import { NOTE_COLORS, type Note, type NoteColor } from "@/lib/types";
import { cn } from "@/lib/utils";

type NotesSearch = {
  noteId?: string;
  create?: boolean;
};

export const Route = createFileRoute("/_authenticated/notes")({
  validateSearch: (search: Record<string, unknown>): NotesSearch => ({
    ...(typeof search["noteId"] === "string" ? { noteId: search["noteId"] } : {}),
    ...(search["create"] === true || search["create"] === "true" ? { create: true } : {}),
  }),
  head: pageHead("Notes", "Private profile-isolated notes, checklists, and ideas."),
  component: NotesPageRoute,
});

function NotesPageRoute() {
  const searchParams = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <NotesPage
      initialNoteId={searchParams.noteId}
      initialCreate={searchParams.create}
      onClearCreate={() => void navigate({ search: {}, replace: true })}
    />
  );
}

const DEFAULT_FOLDERS = ["Personal", "Work", "Meetings", "Ideas"];

const NOTE_TEMPLATES: {
  id: string;
  label: string;
  title: string;
  folder: string;
  color: NoteColor;
  tags: string[];
  content: string;
}[] = [
  {
    id: "blank",
    label: "Blank Note",
    title: "Untitled note",
    folder: "Personal",
    color: "slate",
    tags: [],
    content: "",
  },
  {
    id: "meeting",
    label: "Meeting Notes",
    title: "Meeting notes",
    folder: "Meetings",
    color: "blue",
    tags: ["meeting"],
    content:
      "## Agenda\n- Key updates\n- Open blockers\n\n## Discussion Notes\n- \n\n## Action Items\n- [ ] Follow up with team\n- [ ] Share summary notes\n",
  },
  {
    id: "checklist",
    label: "Daily Checklist",
    title: "Daily focus & checklist",
    folder: "Personal",
    color: "green",
    tags: ["todo", "focus"],
    content:
      "## Top Priorities\n- [ ] First priority\n- [ ] Second priority\n- [ ] Third priority\n\n## Quick Scratchpad\n- \n",
  },
  {
    id: "idea",
    label: "Product / Strategy Idea",
    title: "New idea brief",
    folder: "Ideas",
    color: "amber",
    tags: ["idea"],
    content:
      "## Problem Statement\nWhat friction or opportunity did you spot?\n\n## Proposed Solution\n> Core thesis here.\n\n## Next Validation Steps\n- [ ] Draft quick prototype\n- [ ] Test assumptions\n",
  },
];

type ScopeFilter = "active" | "pinned" | "archived";
type EditorView = "edit" | "split" | "preview";

interface ChecklistItem {
  lineIndex: number;
  checked: boolean;
  label: string;
}

function noteColorMeta(color: NoteColor) {
  return NOTE_COLORS.find((c) => c.id === color) ?? NOTE_COLORS[0]!;
}

function stripMarkdownPreview(md: string) {
  return md
    .replace(/```[\s\S]*?```/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^- \[[ xX]\]\s+/gm, "• ")
    .replace(/[*_`>#]/g, "")
    .replace(/\n+/g, " ")
    .trim();
}

function parseChecklist(content: string): ChecklistItem[] {
  const lines = content.split("\n");
  const items: ChecklistItem[] = [];
  lines.forEach((line, lineIndex) => {
    const match = /^\s*[-*]\s+\[([ xX])\]\s+(.*)$/.exec(line);
    if (match) {
      items.push({
        lineIndex,
        checked: match[1]!.toLowerCase() === "x",
        label: match[2] ?? "",
      });
    }
  });
  return items;
}

function toggleChecklistLine(content: string, lineIndex: number): string {
  const lines = content.split("\n");
  const line = lines[lineIndex];
  if (line === undefined) return content;
  lines[lineIndex] = line.replace(/^(\s*[-*]\s+\[)([ xX])(\]\s+.*)$/, (_, pre, mark, post) => {
    const nextMark = mark.toLowerCase() === "x" ? " " : "x";
    return `${pre}${nextMark}${post}`;
  });
  return lines.join("\n");
}

export function NotesPage({
  initialNoteId,
  initialCreate,
  onClearCreate,
}: {
  initialNoteId?: string | undefined;
  initialCreate?: boolean | undefined;
  onClearCreate?: (() => void) | undefined;
} = {}) {
  const { state } = useStore();
  const { addNote, updateNote, deleteNote } = useActions();

  const me = memberById(state, state.meId);

  // Strictly scope visible notes to the signed-in userId for defense-in-depth on top of Postgres RLS.
  const myNotes = useMemo(() => {
    if (!state.userId) return [] as Note[];
    return state.notes.filter((n) => !n.userId || n.userId === state.userId);
  }, [state.notes, state.userId]);

  const [scope, setScope] = useState<ScopeFilter>("active");
  const [search, setSearch] = useState("");
  const [folderFilter, setFolderFilter] = useState<string>("all");
  const [tagFilter, setTagFilter] = useState<string>("all");
  const [projectFilter, setProjectFilter] = useState<string>("all");
  const [selectedId, setSelectedId] = useState<string | null>(initialNoteId ?? null);
  const [mobileEditing, setMobileEditing] = useState<boolean>(Boolean(initialNoteId));

  // Draft state synced to selected note
  const [draftTitle, setDraftTitle] = useState("");
  const [draftContent, setDraftContent] = useState("");
  const [draftFolder, setDraftFolder] = useState("Personal");
  const [draftTags, setDraftTags] = useState<string[]>([]);
  const [draftColor, setDraftColor] = useState<NoteColor>("slate");
  const [draftProjectId, setDraftProjectId] = useState<string | null>(null);
  const [tagInput, setTagInput] = useState("");
  const [editorView, setEditorView] = useState<EditorView>("split");
  const [saveState, setSaveState] = useState<"saved" | "dirty" | "saving">("saved");
  const [deleteTarget, setDeleteTarget] = useState<Note | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const createHandledRef = useRef(false);

  // Reset all local editor state if the signed-in profile switches so drafts never leak across profiles.
  useEffect(() => {
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    setSelectedId(initialNoteId ?? null);
    setMobileEditing(Boolean(initialNoteId));
    setSearch("");
    setFolderFilter("all");
    setTagFilter("all");
    setProjectFilter("all");
    setSaveState("saved");
  }, [state.userId, initialNoteId]);

  const handleCreateNote = useCallback(
    async (templateId = "blank") => {
      const tpl = NOTE_TEMPLATES.find((t) => t.id === templateId) ?? NOTE_TEMPLATES[0]!;
      const created = await addNote({
        title: tpl.title,
        content: tpl.content,
        folder: folderFilter !== "all" ? folderFilter : tpl.folder,
        tags: tpl.tags,
        color: tpl.color,
        pinned: scope === "pinned",
        archived: false,
        projectId: projectFilter !== "all" && projectFilter !== "none" ? projectFilter : null,
      });
      if (created) {
        if (scope === "archived") setScope("active");
        setSelectedId(created.id);
        setMobileEditing(true);
        setEditorView("split");
        toast.success("Created new private note.");
      }
    },
    [addNote, folderFilter, projectFilter, scope],
  );

  // Support `+ New -> New note` navigation trigger via `?create=true`
  useEffect(() => {
    if (initialCreate && !createHandledRef.current && !state.notesSetupRequired) {
      createHandledRef.current = true;
      void handleCreateNote("blank").finally(() => {
        onClearCreate?.();
      });
    }
  }, [initialCreate, state.notesSetupRequired, handleCreateNote, onClearCreate]);

  const folders = useMemo(() => {
    const set = new Set<string>(DEFAULT_FOLDERS);
    myNotes.forEach((n) => {
      if (n.folder.trim()) set.add(n.folder.trim());
    });
    return Array.from(set);
  }, [myNotes]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    myNotes.forEach((n) => n.tags.forEach((t) => set.add(t)));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [myNotes]);

  const counts = useMemo(() => {
    const active = myNotes.filter((n) => !n.archived).length;
    const pinned = myNotes.filter((n) => !n.archived && n.pinned).length;
    const archived = myNotes.filter((n) => n.archived).length;
    return { active, pinned, archived };
  }, [myNotes]);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return myNotes
      .filter((n) => {
        if (scope === "active" && n.archived) return false;
        if (scope === "pinned" && (!n.pinned || n.archived)) return false;
        if (scope === "archived" && !n.archived) return false;
        if (folderFilter !== "all" && n.folder !== folderFilter) return false;
        if (tagFilter !== "all" && !n.tags.includes(tagFilter)) return false;
        if (projectFilter === "none" && n.projectId !== null) return false;
        if (projectFilter !== "all" && projectFilter !== "none" && n.projectId !== projectFilter) {
          return false;
        }
        if (!q) return true;
        return (
          n.title.toLowerCase().includes(q) ||
          n.content.toLowerCase().includes(q) ||
          n.folder.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [myNotes, scope, folderFilter, tagFilter, projectFilter, search]);

  const activeNote = useMemo(() => {
    if (selectedId) {
      const found = myNotes.find((n) => n.id === selectedId);
      if (found) return found;
    }
    return filteredNotes[0] ?? null;
  }, [myNotes, selectedId, filteredNotes]);

  const syncedIdRef = useRef<string | null>(null);

  // Sync draft when switching activeNote id
  useEffect(() => {
    const nextId = activeNote?.id ?? null;
    if (nextId === syncedIdRef.current) return;
    syncedIdRef.current = nextId;
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    if (!activeNote) {
      setDraftTitle("");
      setDraftContent("");
      setDraftFolder("Personal");
      setDraftTags([]);
      setDraftColor("slate");
      setDraftProjectId(null);
      setSaveState("saved");
      return;
    }
    setDraftTitle(activeNote.title);
    setDraftContent(activeNote.content);
    setDraftFolder(activeNote.folder || "Personal");
    setDraftTags(activeNote.tags);
    setDraftColor(activeNote.color);
    setDraftProjectId(activeNote.projectId);
    setTagInput("");
    setSaveState("saved");
  }, [activeNote]);

  const commitPatch = useCallback(
    async (noteId: string, patch: Partial<Note>) => {
      setSaveState("saving");
      const ok = await updateNote(noteId, patch);
      setSaveState(ok ? "saved" : "dirty");
    },
    [updateNote],
  );

  const scheduleAutoSave = useCallback(
    (noteId: string, nextTitle: string, nextContent: string) => {
      setSaveState("dirty");
      if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
      autoSaveTimer.current = setTimeout(() => {
        void commitPatch(noteId, {
          title: nextTitle.trim() || "Untitled note",
          content: nextContent,
        });
      }, 650);
    },
    [commitPatch],
  );

  const handleManualSave = useCallback(async () => {
    if (!activeNote) return;
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    await commitPatch(activeNote.id, {
      title: draftTitle.trim() || "Untitled note",
      content: draftContent,
      folder: draftFolder.trim() || "Personal",
      tags: draftTags,
      color: draftColor,
      projectId: draftProjectId,
    });
  }, [
    activeNote,
    commitPatch,
    draftTitle,
    draftContent,
    draftFolder,
    draftTags,
    draftColor,
    draftProjectId,
  ]);

  // Keyboard shortcut Cmd/Ctrl+S to save immediately
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        if (!activeNote) return;
        e.preventDefault();
        void handleManualSave();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeNote, handleManualSave]);

  const insertMarkdown = (prefix: string, suffix = "", fallbackText = "text") => {
    if (!activeNote) return;
    const el = textareaRef.current;
    if (!el) {
      const appended = `${draftContent}${draftContent.endsWith("\n") || !draftContent ? "" : "\n"}${prefix}${fallbackText}${suffix}`;
      setDraftContent(appended);
      scheduleAutoSave(activeNote.id, draftTitle, appended);
      return;
    }
    const start = el.selectionStart ?? draftContent.length;
    const end = el.selectionEnd ?? draftContent.length;
    const selected = draftContent.slice(start, end) || fallbackText;
    const next =
      draftContent.slice(0, start) + prefix + selected + suffix + draftContent.slice(end);
    setDraftContent(next);
    scheduleAutoSave(activeNote.id, draftTitle, next);
    requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + prefix.length;
      el.setSelectionRange(cursorStart, cursorStart + selected.length);
    });
  };

  const handleAddTag = () => {
    if (!activeNote) return;
    const normalized = tagInput.trim().toLowerCase().replace(/^#+/, "");
    if (!normalized) return;
    if (draftTags.includes(normalized)) {
      setTagInput("");
      return;
    }
    const nextTags = [...draftTags, normalized];
    setDraftTags(nextTags);
    setTagInput("");
    void commitPatch(activeNote.id, { tags: nextTags });
  };

  const handleRemoveTag = (tag: string) => {
    if (!activeNote) return;
    const nextTags = draftTags.filter((t) => t !== tag);
    setDraftTags(nextTags);
    void commitPatch(activeNote.id, { tags: nextTags });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const targetId = deleteTarget.id;
    setDeleteTarget(null);
    const ok = await deleteNote(targetId);
    if (ok) {
      toast.success("Note deleted.");
      if (selectedId === targetId) {
        setSelectedId(null);
        setMobileEditing(false);
      }
    }
  };

  const checklistItems = useMemo(() => parseChecklist(draftContent), [draftContent]);
  const completedChecklistCount = checklistItems.filter((item) => item.checked).length;
  const wordCount = useMemo(() => {
    const trimmed = draftContent.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [draftContent]);

  const activeColor = noteColorMeta(draftColor);

  return (
    <div className="space-y-4 pb-24 sm:pb-16">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="mb-1 inline-flex items-center gap-1.5 rounded-full border border-emerald-200/60 bg-emerald-50/70 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
            <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Notes Workspace
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171717]">Notes</h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/90 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800">
              <Lock className="size-3" />
              {me ? `Private to ${me.name}` : "Private profile space"}
            </span>
          </div>
          <p className="mt-0.5 text-sm text-[#6B7280]">
            Personal markdown notes, meeting logs, and checklists — isolated to your signed-in
            profile.
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="hidden items-center gap-1.5 rounded-full border border-[#E9E4DC] bg-white px-3 py-1.5 text-xs text-[#6B7280] shadow-2xs sm:flex">
            {me && <MemberAvatar member={me} size="xs" />}
            <span className="font-semibold text-[#171717]">{counts.active}</span>
            <span>active</span>
            <span className="text-[#CCCCCC]">·</span>
            <span className="font-semibold text-[#171717]">{counts.pinned}</span>
            <span>pinned</span>
          </div>

          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="h-9 flex-1 sm:flex-initial gap-1.5 rounded-full border-[#E9E4DC] bg-white text-xs font-medium text-[#171717] shadow-2xs hover:bg-[#FAF6EE] justify-center">
                <Sparkles className="size-3.5 text-[#008080]" />
                Templates
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-56 rounded-2xl border-[#E9E4DC] p-1.5 shadow-md">
              <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Start from template
              </p>
              {NOTE_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => void handleCreateNote(tpl.id)}
                  className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-xs hover:bg-[#FAF6EE]"
                >
                  <span className="font-medium text-[#171717]">{tpl.label}</span>
                  <span className="text-[11px] text-muted-foreground">{tpl.folder}</span>
                </button>
              ))}
            </PopoverContent>
          </Popover>

          <Button
            onClick={() => void handleCreateNote("blank")}
            disabled={state.notesSetupRequired}
            className="h-9 flex-1 sm:flex-initial gap-1.5 rounded-full bg-[#008080] px-4 text-xs font-medium text-white shadow-2xs hover:bg-[#006666] justify-center"
          >
            <Plus className="size-4" />
            New Note
          </Button>
        </div>
      </div>

      {state.notesSetupRequired && <NotesSetupBanner />}

      {/* Main Split Workspace */}
      <div className="grid min-h-[620px] grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left Pane: Search, Filters & Note Cards */}
        <section
          className={cn(
            "flex flex-col rounded-[20px] border border-[#E9E4DC] bg-gradient-to-br from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7] p-3.5 shadow-[0_3px_12px_rgba(0,0,0,0.04)] lg:col-span-4 xl:col-span-4",
            mobileEditing && "hidden lg:flex",
          )}
        >
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, markdown, or #tags..."
                className="h-8.5 rounded-full border-[#E9E4DC] bg-white pl-8 text-xs font-medium text-[#171717] shadow-2xs"
              />
            </div>

            <Tabs value={scope} onValueChange={(v) => setScope(v as ScopeFilter)}>
              <TabsList className="grid h-8 w-full grid-cols-3 rounded-full border border-[#E9E4DC] bg-white/80 p-0.5">
                <TabsTrigger value="active" className="rounded-full text-xs data-[state=active]:bg-[#171717] data-[state=active]:text-white">
                  All ({counts.active})
                </TabsTrigger>
                <TabsTrigger value="pinned" className="rounded-full text-xs data-[state=active]:bg-[#171717] data-[state=active]:text-white">
                  Pinned ({counts.pinned})
                </TabsTrigger>
                <TabsTrigger value="archived" className="rounded-full text-xs data-[state=active]:bg-[#171717] data-[state=active]:text-white">
                  Archive ({counts.archived})
                </TabsTrigger>
              </TabsList>
            </Tabs>

            <div className="grid grid-cols-2 gap-2">
              <Select value={folderFilter} onValueChange={setFolderFilter}>
                <SelectTrigger className="h-8 rounded-full border-[#E9E4DC] bg-white text-xs font-medium text-[#171717] shadow-2xs">
                  <Folder className="mr-1.5 size-3.5 text-muted-foreground" />
                  <SelectValue placeholder="Folder" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All folders</SelectItem>
                  {folders.map((f) => (
                    <SelectItem key={f} value={f}>
                      {f}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={projectFilter} onValueChange={setProjectFilter}>
                <SelectTrigger className="h-8 rounded-full border-[#E9E4DC] bg-white text-xs font-medium text-[#171717] shadow-2xs">
                  <SelectValue placeholder="Project" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All projects</SelectItem>
                  <SelectItem value="none">Standalone only</SelectItem>
                  {state.projects.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {allTags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                <button
                  type="button"
                  onClick={() => setTagFilter("all")}
                  className={cn(
                    "rounded-full border px-2 py-0.5 text-[11px] transition-colors",
                    tagFilter === "all"
                      ? "border-[#111111] bg-[#111111] text-white"
                      : "border-[#E6E2D8] bg-[#FAF8F5] text-[#666666] hover:text-[#111111]",
                  )}
                >
                  All tags
                </button>
                {allTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setTagFilter(tagFilter === tag ? "all" : tag)}
                    className={cn(
                      "inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[11px] transition-colors",
                      tagFilter === tag
                        ? "border-emerald-600 bg-emerald-50 font-medium text-emerald-800"
                        : "border-[#E6E2D8] bg-white text-[#666666] hover:text-[#111111]",
                    )}
                  >
                    <Hash className="size-2.5" />
                    {tag}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-0.5 max-h-[560px]">
            {filteredNotes.length === 0 ? (
              <div className="flex flex-col items-center pt-4">
                <Empty
                  title={myNotes.length === 0 ? "No personal notes yet" : "No matching notes"}
                  hint={
                    myNotes.length === 0
                      ? "Create a private note, checklist, or meeting log for your profile."
                      : "Try clearing a folder, tag, or search filter."
                  }
                />
                {myNotes.length === 0 && !state.notesSetupRequired && (
                  <Button
                    size="sm"
                    onClick={() => void handleCreateNote("blank")}
                    className="-mt-4 h-8 gap-1.5 bg-[#111111] text-xs text-white hover:bg-[#222222]"
                  >
                    <FilePlus2 className="size-3.5" />
                    Create first note
                  </Button>
                )}
              </div>
            ) : (
              filteredNotes.map((note) => {
                const selected = activeNote?.id === note.id;
                const color = noteColorMeta(note.color);
                const proj = note.projectId
                  ? state.projects.find((p) => p.id === note.projectId)
                  : undefined;
                const preview = stripMarkdownPreview(note.content);

                return (
                  <div
                    key={note.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setSelectedId(note.id);
                      setMobileEditing(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedId(note.id);
                        setMobileEditing(true);
                      }
                    }}
                    className={cn(
                      "group relative cursor-pointer rounded-xl border p-3 transition-all",
                      color.tint,
                      selected
                        ? "border-[#111111] ring-1 ring-[#111111]/15 shadow-xs"
                        : cn(color.border, "hover:border-[#C9C2B4]"),
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className={cn("size-2 shrink-0 rounded-full", color.dot)} />
                        <h3 className="truncate text-[13px] font-semibold text-[#111111]">
                          {note.title || "Untitled note"}
                        </h3>
                      </div>
                      <button
                        type="button"
                        title={note.pinned ? "Unpin note" : "Pin note"}
                        aria-label={note.pinned ? "Unpin note" : "Pin note"}
                        onClick={(e) => {
                          e.stopPropagation();
                          void updateNote(note.id, { pinned: !note.pinned });
                        }}
                        className={cn(
                          "rounded p-1 transition-colors",
                          note.pinned
                            ? "text-amber-600 hover:bg-amber-100/70"
                            : "text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-black/5",
                        )}
                      >
                        <Pin className="size-3.5" />
                      </button>
                    </div>

                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#666666]">
                      {preview || "Empty note — click to start writing…"}
                    </p>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-[#777777]">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="rounded bg-black/5 px-1.5 py-0.5 font-medium text-[#333333]">
                          {note.folder}
                        </span>
                        {proj && (
                          <span className="inline-flex items-center gap-1 rounded bg-black/5 px-1.5 py-0.5">
                            <span className={cn("size-1.5 rounded-full", colorClass(proj.color))} />
                            {proj.name}
                          </span>
                        )}
                        {note.tags.slice(0, 2).map((t) => (
                          <span key={t} className="text-emerald-700">
                            #{t}
                          </span>
                        ))}
                      </div>
                      <span className="shrink-0">
                        {formatDistanceToNow(new Date(note.updatedAt), { addSuffix: true })}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Right Pane: Rich Markdown Note Editor & Live Preview */}
        <section
          className={cn(
            "flex flex-col rounded-[20px] border border-[#E9E4DC] shadow-[0_3px_12px_rgba(0,0,0,0.04)] lg:col-span-8 xl:col-span-8 overflow-hidden",
            !mobileEditing && "hidden lg:flex",
            activeNote ? cn(activeColor.tint, activeColor.border) : "bg-white",
          )}
        >
          {!activeNote ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <div className="flex size-12 items-center justify-center rounded-2xl border border-[#E9E4DC] bg-[#FAF8F5] text-[#444444]">
                <StickyNote className="size-6" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-[#111111]">
                Your private NEXUS notebook
              </h2>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-[#666666]">
                Select a note on the left or start a fresh one. Every note created here belongs
                exclusively to your signed-in profile and stays invisible to other workspace
                members.
              </p>
              {!state.notesSetupRequired && (
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {NOTE_TEMPLATES.map((tpl) => (
                    <Button
                      key={tpl.id}
                      type="button"
                      variant={tpl.id === "blank" ? "default" : "outline"}
                      size="sm"
                      onClick={() => void handleCreateNote(tpl.id)}
                      className={cn(
                        "h-8 rounded-full text-xs font-medium",
                        tpl.id === "blank"
                          ? "bg-[#008080] text-white hover:bg-[#006666]"
                          : "border-[#E9E4DC] bg-white text-[#171717] hover:bg-[#FAF6EE]",
                      )}
                    >
                      <Plus className="mr-1 size-3.5" />
                      {tpl.label}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Editor Top Bar */}
              <div className="flex flex-col gap-2.5 border-b border-[#E6E2D8]/80 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2 lg:hidden pb-1 border-b border-[#E6E2D8]/60 mb-0.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setMobileEditing(false)}
                    className="h-8 -ml-2 text-xs font-semibold text-[#008080] hover:bg-[#FAF6EE] gap-1 px-2"
                  >
                    <ChevronLeft className="size-4" />
                    <span>All Notes</span>
                  </Button>
                </div>
                <div className="min-w-0 flex-1">
                  <Input
                    value={draftTitle}
                    aria-label="Note title"
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraftTitle(val);
                      scheduleAutoSave(activeNote.id, val, draftContent);
                    }}
                    placeholder="Note title..."
                    className="h-9 border-transparent bg-transparent px-1 text-lg font-semibold text-[#111111] shadow-none focus-visible:border-[#D7D0C3] focus-visible:bg-white/80"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium",
                      saveState === "saved" && "bg-emerald-50 text-emerald-700",
                      saveState === "saving" && "bg-amber-50 text-amber-800",
                      saveState === "dirty" && "bg-neutral-100 text-neutral-700",
                    )}
                  >
                    {saveState === "saved" && <Check className="size-3" />}
                    {saveState === "saved"
                      ? "Saved"
                      : saveState === "saving"
                        ? "Saving…"
                        : "Unsaved"}
                  </span>

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleManualSave()}
                    className="h-8 gap-1 border-[#E6E2D8] bg-white px-2.5 text-xs"
                  >
                    <Save className="size-3.5" />
                    Save
                  </Button>

                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    title={activeNote.pinned ? "Unpin note" : "Pin note"}
                    aria-label={activeNote.pinned ? "Unpin note" : "Pin note"}
                    onClick={() => void commitPatch(activeNote.id, { pinned: !activeNote.pinned })}
                    className={cn(
                      "size-8 border-[#E6E2D8] bg-white",
                      activeNote.pinned && "border-amber-300 bg-amber-50 text-amber-700",
                    )}
                  >
                    {activeNote.pinned ? (
                      <PinOff className="size-3.5" />
                    ) : (
                      <Pin className="size-3.5" />
                    )}
                  </Button>

                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        title="Note color"
                        aria-label="Note color"
                        className="size-8 border-[#E6E2D8] bg-white"
                      >
                        <Palette className="size-3.5" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-48 p-2">
                      <p className="mb-1.5 px-1 text-[11px] font-semibold text-muted-foreground">
                        Note accent
                      </p>
                      <div className="grid grid-cols-2 gap-1">
                        {NOTE_COLORS.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setDraftColor(c.id);
                              void commitPatch(activeNote.id, { color: c.id });
                            }}
                            className={cn(
                              "flex items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-[#F2EFE9]",
                              draftColor === c.id && "bg-[#EAE5D9] font-medium",
                            )}
                          >
                            <span className={cn("size-2.5 rounded-full", c.dot)} />
                            <span className="truncate">{c.label}</span>
                          </button>
                        ))}
                      </div>
                    </PopoverContent>
                  </Popover>

                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    title={activeNote.archived ? "Restore from archive" : "Archive note"}
                    aria-label={activeNote.archived ? "Restore from archive" : "Archive note"}
                    onClick={() =>
                      void commitPatch(activeNote.id, { archived: !activeNote.archived })
                    }
                    className="size-8 border-[#E6E2D8] bg-white"
                  >
                    {activeNote.archived ? (
                      <ArchiveRestore className="size-3.5" />
                    ) : (
                      <Archive className="size-3.5" />
                    )}
                  </Button>

                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    title="Delete note"
                    aria-label="Delete note"
                    onClick={() => setDeleteTarget(activeNote)}
                    className="size-8 border-[#E6E2D8] bg-white text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>

              {/* Metadata Bar: Folder, Linked Project, Tags */}
              <div className="flex flex-wrap items-center gap-2 border-b border-[#E6E2D8]/80 bg-white/60 px-4 py-2 text-xs">
                <div className="flex items-center gap-1.5">
                  <Folder className="size-3.5 text-muted-foreground" />
                  <Select
                    value={folders.includes(draftFolder) ? draftFolder : "__custom__"}
                    onValueChange={(val) => {
                      if (val === "__custom__") return;
                      setDraftFolder(val);
                      void commitPatch(activeNote.id, { folder: val });
                    }}
                  >
                    <SelectTrigger className="h-7 w-[124px] border-[#E6E2D8] bg-white text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {folders.map((f) => (
                        <SelectItem key={f} value={f}>
                          {f}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <Select
                  value={draftProjectId ?? "none"}
                  onValueChange={(val) => {
                    const nextProj = val === "none" ? null : val;
                    setDraftProjectId(nextProj);
                    void commitPatch(activeNote.id, { projectId: nextProj });
                  }}
                >
                  <SelectTrigger className="h-7 w-[160px] border-[#E6E2D8] bg-white text-xs">
                    <SelectValue placeholder="Link project (optional)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No project linked</SelectItem>
                    {state.projects.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <div className="flex flex-1 flex-wrap items-center gap-1.5">
                  {draftTags.map((tag) => (
                    <Badge
                      key={tag}
                      variant="secondary"
                      className="gap-1 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100"
                    >
                      #{tag}
                      <button
                        type="button"
                        aria-label={`Remove tag ${tag}`}
                        onClick={() => handleRemoveTag(tag)}
                        className="rounded-full hover:text-emerald-950"
                      >
                        <X className="size-2.5" />
                      </button>
                    </Badge>
                  ))}
                  <div className="flex items-center gap-1">
                    <Input
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddTag();
                        }
                      }}
                      placeholder="+ add tag"
                      className="h-7 w-24 border-[#E6E2D8] bg-white px-2 text-[11px]"
                    />
                  </div>
                </div>
              </div>

              {/* Formatting Toolbar + Editor View Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E2D8]/80 bg-[#FAF8F5]/75 px-3 py-1.5">
                <div className="flex flex-wrap items-center gap-0.5">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    title="Heading"
                    onClick={() => insertMarkdown("## ", "", "Section heading")}
                  >
                    <Heading2 className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    title="Bold"
                    onClick={() => insertMarkdown("**", "**", "bold text")}
                  >
                    <Bold className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    title="Italic"
                    onClick={() => insertMarkdown("*", "*", "italic text")}
                  >
                    <Italic className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    title="Bullet list"
                    onClick={() => insertMarkdown("- ", "", "List item")}
                  >
                    <List className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    title="Numbered list"
                    onClick={() => insertMarkdown("1. ", "", "Step")}
                  >
                    <ListOrdered className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    title="Checklist item"
                    onClick={() => insertMarkdown("- [ ] ", "", "Action item")}
                  >
                    <CheckSquare className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    title="Quote"
                    onClick={() => insertMarkdown("> ", "", "Key takeaway")}
                  >
                    <Quote className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    title="Inline code"
                    onClick={() => insertMarkdown("`", "`", "code")}
                  >
                    <Code className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    title="Divider"
                    onClick={() => insertMarkdown("\n---\n", "", "")}
                  >
                    <Minus className="size-3.5" />
                  </Button>
                </div>

                <div className="flex items-center gap-1 rounded-lg border border-[#E6E2D8] bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() => setEditorView("edit")}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
                      editorView === "edit"
                        ? "bg-[#111111] text-white"
                        : "text-[#666666] hover:text-[#111111]",
                    )}
                  >
                    <PenLine className="size-3" />
                    Write
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditorView("split")}
                    className={cn(
                      "hidden items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors md:inline-flex",
                      editorView === "split"
                        ? "bg-[#111111] text-white"
                        : "text-[#666666] hover:text-[#111111]",
                    )}
                  >
                    <Columns2 className="size-3" />
                    Split
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditorView("preview")}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
                      editorView === "preview"
                        ? "bg-[#111111] text-white"
                        : "text-[#666666] hover:text-[#111111]",
                    )}
                  >
                    <Eye className="size-3" />
                    Preview
                  </button>
                </div>
              </div>

              {/* Editor + Preview Body */}
              <div
                className={cn(
                  "grid flex-1 divide-y divide-[#E6E2D8]/80 md:divide-x md:divide-y-0",
                  editorView === "split" ? "md:grid-cols-2" : "grid-cols-1",
                )}
              >
                {editorView !== "preview" && (
                  <div className="flex flex-col p-4">
                    <Textarea
                      ref={textareaRef}
                      value={draftContent}
                      aria-label="Note content"
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftContent(val);
                        scheduleAutoSave(activeNote.id, draftTitle, val);
                      }}
                      placeholder="Write markdown notes, ideas, meeting takeaways, or '- [ ]' checklist tasks..."
                      className="min-h-[390px] flex-1 resize-none border-none bg-transparent p-0 font-mono text-[13px] leading-relaxed text-[#1E1E1E] shadow-none focus-visible:ring-0"
                    />
                  </div>
                )}

                {editorView !== "edit" && (
                  <div className="flex flex-col gap-4 overflow-y-auto bg-white/55 p-5 max-h-[460px]">
                    {checklistItems.length > 0 && (
                      <div className="rounded-xl border border-[#E6E2D8] bg-[#FAF8F5] p-3">
                        <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-[#555555]">
                          <span>Interactive Checklist</span>
                          <span>
                            {completedChecklistCount}/{checklistItems.length} completed
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {checklistItems.map((item) => (
                            <label
                              key={item.lineIndex}
                              className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-0.5 text-xs hover:bg-black/5"
                            >
                              <input
                                type="checkbox"
                                checked={item.checked}
                                onChange={() => {
                                  const next = toggleChecklistLine(draftContent, item.lineIndex);
                                  setDraftContent(next);
                                  void commitPatch(activeNote.id, { content: next });
                                }}
                                className="size-3.5 rounded accent-emerald-600"
                              />
                              <span
                                className={cn(item.checked && "text-muted-foreground line-through")}
                              >
                                {item.label}
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}

                    {draftContent.trim() ? (
                      <div className="prose prose-sm max-w-none text-[13px] leading-relaxed text-[#1F1F1F]">
                        <MessageResponse>{draftContent}</MessageResponse>
                      </div>
                    ) : (
                      <p className="text-xs italic text-muted-foreground">
                        Nothing to preview yet. Write markdown on the left or click a toolbar button
                        above.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Footer Metadata */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6E2D8]/80 px-4 py-2 text-[11px] text-[#777777]">
                <div className="flex items-center gap-3">
                  <span>{wordCount} words</span>
                  <span>{draftContent.length} chars</span>
                  {checklistItems.length > 0 && (
                    <span>
                      {completedChecklistCount}/{checklistItems.length} checklist items done
                    </span>
                  )}
                </div>
                <span>
                  Updated {formatDistanceToNow(new Date(activeNote.updatedAt), { addSuffix: true })}
                </span>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete private note?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes “{deleteTarget?.title || "Untitled note"}” from your personal
              notes. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void handleConfirmDelete()}
              className="bg-rose-600 text-white hover:bg-rose-700"
            >
              Delete note
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
