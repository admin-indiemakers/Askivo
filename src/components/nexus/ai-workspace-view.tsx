import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage, type TextUIPart } from "ai";
import {
  ArrowUp,
  ArrowUpRight,
  Check,
  Copy,
  FileText,
  History,
  Image as ImageIcon,
  Languages,
  Loader2,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  PhoneCall,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import askivoMark from "@/assets/askivo-mark.png";
import { Button } from "@/components/ui/button";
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
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { supabase } from "@/integrations/supabase/client";
import { useStore } from "@/lib/store";
import { memberById } from "@/lib/selectors";
import { createThread, deleteThread, getThreadMessages, listThreads } from "@/lib/ai.functions";
import {
  AiUnifiedLoading,
  AiUnifiedResponse,
  groupAssistantMessages,
} from "./ai-unified-response";
import { formatBytes, parseUserAttachedText, UserMessageBubble } from "./user-message-bubble";
import { extractText } from "unpdf";
import { SarvamVoiceModal } from "./sarvam-voice-modal";
import {
  getUserAiConfig,
  openAiConfigDialog,
  recordAiRequest,
  useUserAiConfig,
} from "@/lib/ai/user-ai-config";
import { SUPPORTED_VOICE_LANGUAGES, useSpeechToText, useTextToSpeech } from "@/lib/ai/voice";
import { MemberAvatar } from "./bits";
import { cn } from "@/lib/utils";

const SUGGESTIONS = [
  {
    id: "project-insights",
    title: "Project Insights",
    desc: "Summarize project progress and identify blockers.",
    prompt: "Summarize project progress and identify blockers across all workspace projects.",
  },
  {
    id: "team-availability",
    title: "Team Availability",
    desc: "Find unassigned team members and workload gaps.",
    prompt: "Find unassigned team members and identify workload gaps across our team.",
  },
  {
    id: "task-planning",
    title: "Task Planning",
    desc: "Create and assign tasks from natural-language instructions.",
    prompt:
      "Help me plan and break down the top priorities into assigned tasks for our current milestone.",
  },
];

interface AiWorkspaceViewProps {
  routeThreadId?: string;
}

export function AiWorkspaceView({ routeThreadId }: AiWorkspaceViewProps) {
  const { state, ui } = useStore();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const wsId = state?.workspaceId || "ws-default";
  const list = useServerFn(listThreads);
  const create = useServerFn(createThread);
  const remove = useServerFn(deleteThread);
  const threadsQuery = useQuery({
    queryKey: ["ai-threads", wsId],
    queryFn: () => list({ data: { workspaceId: wsId } }),
  });

  const activeThreadId = routeThreadId ?? ui.activeAiThreadId;
  const [sarvamCallOpen, setSarvamCallOpen] = useState(false);
  const [newChatSessionCounter, setNewChatSessionCounter] = useState(0);

  // Sync routeThreadId with global store if changed via URL
  useEffect(() => {
    if (routeThreadId) {
      ui.setActiveAiThreadId(routeThreadId);
    }
  }, [routeThreadId, ui]);

  // Auto-restore / redirect to previous active thread when visiting /ai
  useEffect(() => {
    if (routeThreadId) return;

    if (!threadsQuery.data || threadsQuery.data.length === 0) return;

    const targetId =
      ui.activeAiThreadId ??
      (typeof window !== "undefined" ? localStorage.getItem("nexus_active_ai_thread") : null);
    const threadExists = targetId && threadsQuery.data.some((t) => t.id === targetId);

    if (threadExists && targetId) {
      ui.setActiveAiThreadId(targetId);
      void navigate({ to: "/ai/$threadId", params: { threadId: targetId }, replace: true });
    }
  }, [threadsQuery.data, routeThreadId, ui, navigate]);

  const openThread = (id: string) => {
    ui.setActiveAiThreadId(id);
    void navigate({ to: "/ai/$threadId", params: { threadId: id } });
  };

  const handleNewChat = () => {
    ui.setActiveAiThreadId(null);
    setNewChatSessionCounter((c) => c + 1);
    void navigate({ to: "/ai" });
  };

  const handleDeleteThread = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await remove({ data: { id } });
      await qc.invalidateQueries({ queryKey: ["ai-threads", wsId] });
      if (id === activeThreadId) {
        ui.setActiveAiThreadId(null);
        setNewChatSessionCounter((c) => c + 1);
        void navigate({ to: "/ai" });
      }
      toast.success("Conversation deleted");
    } catch (err) {
      toast.error(`Couldn't delete conversation: ${(err as Error).message}`);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 bg-white relative overflow-hidden">
      {/* Workspace Top Bar */}
      <WorkspaceHeader
        sidebarOpen={ui.sidebarOpen}
        onToggleSidebar={() => ui.setSidebarOpen((v) => !v)}
        onOpenMobileSidebar={() => ui.setMobileNav(true)}
        onStartVoiceCall={() => setSarvamCallOpen(true)}
        onNewChat={handleNewChat}
        threads={threadsQuery.data ?? []}
        activeThreadId={activeThreadId}
        onSelectThread={openThread}
        onDeleteThread={handleDeleteThread}
      />

      {/* Workspace Chat Canvas */}
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden relative">
        <WorkspaceBody
          workspaceId={wsId}
          threadId={activeThreadId}
          sessionCounter={newChatSessionCounter}
          onThreadCreated={(newId) => {
            ui.setActiveAiThreadId(newId);
            window.history.replaceState(null, "", `/ai/${newId}`);
            void qc.invalidateQueries({ queryKey: ["ai-threads", wsId] });
          }}
        />
      </div>

      {/* Sarvam AI Voice Call Modal */}
      <SarvamVoiceModal open={sarvamCallOpen} onOpenChange={setSarvamCallOpen} />
    </div>
  );
}

// ============================================================================
// 3. Workspace Header
// ============================================================================
interface WorkspaceHeaderProps {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onOpenMobileSidebar: () => void;
  onStartVoiceCall?: () => void;
  onNewChat: () => void;
  threads: Array<{ id: string; title: string; updated_at?: string }>;
  activeThreadId: string | null;
  onSelectThread: (id: string) => void;
  onDeleteThread: (id: string, e: React.MouseEvent) => void;
}

function WorkspaceHeader({
  sidebarOpen,
  onToggleSidebar,
  onOpenMobileSidebar,
  onNewChat,
  threads,
  activeThreadId,
  onSelectThread,
  onDeleteThread,
}: WorkspaceHeaderProps) {
  return (
    <header className="h-14 border-b border-[#EAEAEA] px-3.5 sm:px-6 flex items-center justify-between shrink-0 bg-white z-10">
      {/* Left: Mobile Drawer Trigger / Desktop Sidebar Toggle + Brand */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          className="md:hidden size-10 rounded-xl text-[#171717] hover:text-[#008080] hover:bg-[#F0F0F0] flex items-center justify-center transition-all cursor-pointer active:scale-95 shrink-0"
          aria-label="Open navigation drawer"
        >
          <Menu className="size-6 stroke-[2.2]" />
        </button>

        <Link
          to="/"
          className="md:hidden flex items-center gap-2 select-none group cursor-pointer"
          aria-label="Askivo home"
        >
          <img
            src={askivoMark}
            alt="Askivo"
            className="size-7 rounded-lg object-contain shadow-2xs group-hover:scale-105 transition-transform shrink-0"
          />
          <span className="text-base font-extrabold tracking-tight text-[#111111]">
            Askivo AI
          </span>
        </Link>

        <button
          type="button"
          onClick={onToggleSidebar}
          className="hidden md:flex size-8.5 rounded-xl text-[#777777] hover:text-[#111111] hover:bg-[#F0F0F0] items-center justify-center transition-colors shrink-0"
          title={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
          aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
        >
          {sidebarOpen ? (
            <PanelLeftClose className="size-4.5" />
          ) : (
            <PanelLeftOpen className="size-4.5" />
          )}
        </button>

        <div className="hidden md:flex items-center gap-2 select-none">
          <img
            src={askivoMark}
            alt="Askivo"
            className="size-6 rounded-md object-contain shadow-2xs shrink-0"
          />
          <span className="text-sm font-bold text-[#111111] tracking-tight">
            Askivo AI Workspace
          </span>
        </div>
      </div>

      {/* Right: New Chat and Conversation History */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Desktop: New Chat Button with Text */}
        <Button
          variant="outline"
          size="sm"
          onClick={onNewChat}
          className="hidden sm:inline-flex h-8.5 gap-1.5 px-3.5 rounded-full text-xs font-semibold border-[#E8E3D8] bg-[#FAF8F5] hover:bg-[#F2EFE9] text-[#171717] shadow-2xs transition-all cursor-pointer"
          title="Start fresh conversation"
        >
          <Plus className="size-3.5 stroke-[2.2]" />
          <span>New chat</span>
        </Button>

        {/* Mobile: Compact New Chat Icon */}
        <button
          type="button"
          onClick={onNewChat}
          className="sm:hidden size-9.5 rounded-xl text-[#6B7280] hover:text-[#171717] hover:bg-[#F0F0F0] active:scale-95 flex items-center justify-center transition-all cursor-pointer"
          title="Start fresh conversation"
          aria-label="New chat"
        >
          <Plus className="size-5 stroke-[2.2]" />
        </button>

        {/* Conversation History Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="size-9.5 sm:size-8.5 rounded-xl text-[#6B7280] hover:text-[#171717] hover:bg-[#F0F0F0] active:scale-95 flex items-center justify-center transition-all cursor-pointer"
              title="Conversation history"
              aria-label="Conversation history"
            >
              <History className="size-4.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="w-72 p-1.5 bg-[#FAF8F5] border border-[#E8E3D8] shadow-lg rounded-xl z-50"
          >
            <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-[#E8E3D8] mb-1">
              <span className="text-xs font-semibold text-[#111111]">Conversations</span>
              <button
                type="button"
                onClick={onNewChat}
                className="text-[11px] font-semibold text-[#008080] hover:text-[#006e6e] flex items-center gap-1 cursor-pointer"
              >
                <Plus className="size-3 stroke-[2.2]" />
                <span>New</span>
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto space-y-0.5">
              {threads.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-[#888888]">
                  No conversations yet
                </div>
              ) : (
                threads.map((t) => (
                  <div
                    key={t.id}
                    className={cn(
                      "group flex items-center justify-between rounded-lg px-2.5 py-2 text-xs transition-colors cursor-pointer",
                      t.id === activeThreadId
                        ? "bg-white text-[#111111] font-semibold shadow-2xs border border-[#E9E4DC]"
                        : "text-[#444444] hover:bg-[#F2EFE9] hover:text-[#111111]",
                    )}
                    onClick={() => onSelectThread(t.id)}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <MessageSquare className="size-3.5 shrink-0 text-[#888888] group-hover:text-[#111111]" />
                      <span className="truncate">{t.title}</span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => onDeleteThread(t.id, e)}
                      className="opacity-0 group-hover:opacity-100 p-1 text-[#999999] hover:text-red-600 rounded transition-all cursor-pointer"
                      title="Delete conversation"
                      aria-label="Delete conversation"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}

// ============================================================================
// AI Limit Circular Gauge Indicator with Dual-Limit Tooltip on Hover
// ============================================================================
function AiLimitCircle() {
  const { stats } = useUserAiConfig();

  const rpmRatio = stats.rpmCount / Math.max(1, stats.rpmLimit);
  const dailyRatio = stats.dailyCount / Math.max(1, stats.dailyLimit);
  const highestRatio = Math.max(rpmRatio, dailyRatio);

  const statusStroke =
    highestRatio >= 0.85
      ? "stroke-rose-500"
      : highestRatio >= 0.6
        ? "stroke-amber-500"
        : "stroke-emerald-500";

  const statusBg =
    highestRatio >= 0.85 ? "bg-rose-500" : highestRatio >= 0.6 ? "bg-amber-500" : "bg-emerald-500";

  // Radius 6.5 -> Circumference ~40.84
  const radius = 6.5;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - Math.min(1, Math.max(0, dailyRatio)) * circumference;

  return (
    <TooltipProvider delayDuration={80}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={openAiConfigDialog}
            className="group relative size-6.5 rounded-full flex items-center justify-center hover:bg-[#F0F0F0]/80 transition-all cursor-pointer focus:outline-none"
            aria-label="View AI usage and limits"
          >
            {/* SVG Circular Ring Gauge */}
            <svg className="size-4.5 -rotate-90" viewBox="0 0 18 18">
              <circle
                cx="9"
                cy="9"
                r={radius}
                className="stroke-[#E2E4E8] fill-none"
                strokeWidth="1.8"
              />
              <circle
                cx="9"
                cy="9"
                r={radius}
                className={cn("fill-none transition-all duration-300", statusStroke)}
                strokeWidth="1.8"
                strokeDasharray={circumference}
                strokeDashoffset={offset}
                strokeLinecap="round"
              />
            </svg>

            {/* Inner Center Status Dot */}
            <span
              className={cn(
                "absolute size-1.5 rounded-full transition-transform duration-200 group-hover:scale-125",
                statusBg,
              )}
            />
          </button>
        </TooltipTrigger>
        <TooltipContent
          side="top"
          align="start"
          sideOffset={8}
          className="w-64 p-3 bg-white text-[#111111] border border-[#EAEAEA] shadow-xl rounded-xl z-50 text-left select-none"
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#F0F0F0]">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className={cn("size-2 rounded-full shrink-0", statusBg)} />
              <span className="font-semibold text-xs text-[#111111] truncate">
                {stats.model.name}
              </span>
            </div>
            <span className="text-[10px] font-mono text-[#777777] bg-[#F5F5F5] px-1.5 py-0.5 rounded">
              Limits
            </span>
          </div>

          {/* Both Limits */}
          <div className="space-y-2.5">
            {/* 1. Rate Limit (Rolling 60s / RPM) */}
            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="text-[#666666] font-medium">Rate Limit (60s)</span>
                <span className="font-semibold text-[#111111]">
                  {stats.rpmCount}{" "}
                  <span className="font-normal text-[#888888]">/ {stats.rpmLimit} RPM</span>
                </span>
              </div>
              <div className="h-1.5 w-full bg-[#F0F0F0] rounded-full overflow-hidden">
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-300",
                    rpmRatio >= 0.85
                      ? "bg-rose-500"
                      : rpmRatio >= 0.6
                        ? "bg-amber-500"
                        : "bg-emerald-500",
                  )}
                  style={{
                    width: `${Math.min(100, Math.max(rpmRatio > 0 ? 6 : 0, rpmRatio * 100))}%`,
                  }}
                />
              </div>
            </div>

            {/* 2. Daily Limit / Quota */}
            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="text-[#666666] font-medium">Daily Limit</span>
                <span className="font-semibold text-[#111111]">
                  {stats.dailyCount}{" "}
                  <span className="font-normal text-[#888888]">/ {stats.dailyLimit} Day</span>
                </span>
              </div>
              <div className="h-1.5 w-full bg-[#F0F0F0] rounded-full overflow-hidden">
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-300",
                    dailyRatio >= 0.85
                      ? "bg-rose-500"
                      : dailyRatio >= 0.6
                        ? "bg-amber-500"
                        : "bg-emerald-500",
                  )}
                  style={{
                    width: `${Math.min(100, Math.max(dailyRatio > 0 ? 6 : 0, dailyRatio * 100))}%`,
                  }}
                />
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="mt-2.5 pt-2 border-t border-[#F0F0F0] flex items-center justify-between text-[10px] text-[#888888]">
            <span>Click to configure limits</span>
            <span className="text-emerald-600 font-medium">Configure →</span>
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

// ============================================================================
// 4. Workspace Body (Chat & Initial Empty State)
// ============================================================================
interface WorkspaceBodyProps {
  workspaceId: string;
  threadId: string | null;
  sessionCounter?: number;
  onThreadCreated: (id: string) => void;
}

function WorkspaceBody({
  workspaceId,
  threadId,
  sessionCounter = 0,
  onThreadCreated,
}: WorkspaceBodyProps) {
  const qc = useQueryClient();
  const get = useServerFn(getThreadMessages);
  const q = useQuery({
    queryKey: ["ai-thread", workspaceId, threadId],
    queryFn: () => (threadId ? get({ data: { id: threadId, workspaceId } }) : Promise.resolve(null)),
    enabled: Boolean(threadId),
  });

  const inSessionThreadIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!threadId) {
      inSessionThreadIdRef.current = null;
    }
  }, [threadId]);

  const handleThreadCreated = (newId: string) => {
    inSessionThreadIdRef.current = newId;
    qc.setQueryData(["ai-thread", workspaceId, newId], { found: true, messagesJson: "[]" });
    onThreadCreated(newId);
  };

  const isNewInSession = Boolean(threadId && inSessionThreadIdRef.current === threadId);

  if (threadId && q.isLoading && !isNewInSession) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <Shimmer>Loading conversation…</Shimmer>
      </div>
    );
  }

  const initialMessages: UIMessage[] =
    threadId && q.data?.found ? (JSON.parse(q.data.messagesJson) as UIMessage[]) : [];

  // When a thread was just created during this active chat session, preserve the session key so it doesn't unmount
  const sessionKey =
    isNewInSession || !threadId ? `chat-session-${sessionCounter}` : `thread-${threadId}`;

  return (
    <WorkspaceChatSession
      key={sessionKey}
      workspaceId={workspaceId}
      threadId={threadId}
      initialMessages={initialMessages}
      onThreadCreated={handleThreadCreated}
    />
  );
}

interface WorkspaceChatSessionProps {
  workspaceId: string;
  threadId: string | null;
  initialMessages: UIMessage[];
  onThreadCreated: (id: string) => void;
}

function WorkspaceChatSession({
  workspaceId,
  threadId,
  initialMessages,
  onThreadCreated,
}: WorkspaceChatSessionProps) {
  const { state, ui, refresh } = useStore();
  const me = memberById(state, state.meId);
  const qc = useQueryClient();
  const create = useServerFn(createThread);
  const [input, setInput] = useState("");
  const [ctx, setCtx] = useState("workspace");
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isExtractingDoc, setIsExtractingDoc] = useState(false);
  const [attachedDocs, setAttachedDocs] = useState<
    Array<{ name: string; size: number; text: string; isImage?: boolean }>
  >([]);

  const handleDocumentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsExtractingDoc(true);
    const toastId = toast.loading(`Processing "${file.name}"...`);
    try {
      const isImage = file.type.startsWith("image/") || /\.(jpe?g|png|webp|svg|gif)$/i.test(file.name);
      const isPdf = file.name.toLowerCase().endsWith(".pdf");
      const isTextDoc = /\.(txt|md|csv|json)$/i.test(file.name);

      if (isImage) {
        let imageUrl = "";
        try {
          const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
          const wsId = state?.workspaceId || "ws-default";
          const storagePath = `${wsId}/logos/${Date.now()}-${safeName}`;
          const { error: uploadErr } = await supabase.storage
            .from("workspace-docs")
            .upload(storagePath, file, {
              contentType: file.type || "image/jpeg",
              upsert: true,
            });
          if (!uploadErr) {
            const { data: signed } = await supabase.storage
              .from("workspace-docs")
              .createSignedUrl(storagePath, 60 * 60 * 24 * 30);
            imageUrl = signed?.signedUrl || "";
          }
        } catch {
          // fallback to data url
        }

        if (!imageUrl) {
          imageUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
        }

        setAttachedDocs((prev) => [
          ...prev,
          { name: file.name, size: file.size, text: imageUrl, isImage: true },
        ]);
        toast.success(`Attached image "${file.name}"! Click send or type instructions.`, { id: toastId });
        textareaRef.current?.focus();
        return;
      }

      let extractedText = "";
      if (isPdf) {
        const arrayBuffer = await file.arrayBuffer();
        const res = await extractText(new Uint8Array(arrayBuffer), { mergePages: true });
        extractedText =
          typeof res.text === "string"
            ? res.text
            : Array.isArray(res.text)
              ? (res.text as string[]).join("\n")
              : "";
      } else if (isTextDoc) {
        extractedText = await file.text();
      } else {
        toast.error(`Unsupported file type for "${file.name}". Please upload a PDF, image (PNG, JPG), or text file.`, { id: toastId });
        return;
      }

      const trimmed = extractedText.replace(/\u0000/g, "").trim();
      if (!trimmed) {
        toast.error(`Could not extract readable text from "${file.name}".`, { id: toastId });
        return;
      }

      setAttachedDocs((prev) => [...prev, { name: file.name, size: file.size, text: trimmed }]);
      toast.success(`Attached "${file.name}"! Click send or type instructions.`, { id: toastId });
      textareaRef.current?.focus();
    } catch (err: unknown) {
      toast.error(`Error reading "${file.name}": ${(err as Error)?.message || "Failed to parse file"}`, { id: toastId });
    } finally {
      setIsExtractingDoc(false);
      if (e.target) e.target.value = "";
    }
  };

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedbackMap, setFeedbackMap] = useState<Record<string, "up" | "down">>({});

  const handleCopy = (text: string, id: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    toast.success("Copied to clipboard");
    setTimeout(() => {
      setCopiedId((curr) => (curr === id ? null : curr));
    }, 2000);
  };

  const handleFeedback = (id: string, type: "up" | "down") => {
    setFeedbackMap((prev) => {
      const next = { ...prev };
      if (next[id] === type) {
        delete next[id];
      } else {
        next[id] = type;
      }
      return next;
    });
    toast.success(type === "up" ? "Thanks for your feedback!" : "Feedback recorded.");
  };

  const activeThreadIdRef = useRef(threadId);
  activeThreadIdRef.current = threadId;

  const [errorDismissed, setErrorDismissed] = useState(false);
  const navigate = useNavigate();

  // Auto-dismiss lingering previous errors whenever user updates their AI config
  useEffect(() => {
    const handleConfigChange = () => {
      setErrorDismissed(true);
    };
    window.addEventListener("nexus-ai-config-changed", handleConfigChange);
    return () => window.removeEventListener("nexus-ai-config-changed", handleConfigChange);
  }, []);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        headers: async (): Promise<Record<string, string>> => {
          const { data } = await supabase.auth.getSession();
          const headers: Record<string, string> = {
            "x-workspace-id": workspaceId,
          };
          if (data.session) headers["Authorization"] = `Bearer ${data.session.access_token}`;
          const userCfg = getUserAiConfig();
          if (userCfg?.apiKey) {
            headers["x-user-ai-key"] = userCfg.apiKey;
            headers["x-user-ai-model"] = userCfg.model;
            headers["x-user-ai-provider"] = userCfg.provider;
          }
          return headers;
        },
        body: () => {
          const userCfg = getUserAiConfig();
          return {
            threadId: activeThreadIdRef.current,
            workspaceId,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            projectId: ctxRef.current === "workspace" ? null : ctxRef.current,
            ...(userCfg?.apiKey
              ? {
                userApiKey: userCfg.apiKey,
                userModel: userCfg.model,
                userProvider: userCfg.provider,
              }
              : {}),
          };
        },
      }),
    [workspaceId],
  );

  const voiceBaseInputRef = useRef("");

  const {
    isListening,
    isTranscribing,
    voiceMode,
    micLevel,
    transcript: liveTranscript,
    selectedLanguage,
    setSelectedLanguage,
    toggleListening,
    stopListening,
    resetTranscript,
  } = useSpeechToText({
    workspaceId,
    onTranscript: (spoken) => {
      const base = voiceBaseInputRef.current.trim();
      setInput(base ? `${base} ${spoken}` : spoken);
    },
  });

  const handleToggleVoice = () => {
    if (!isListening && !isTranscribing) {
      voiceBaseInputRef.current = input;
    }
    toggleListening();
  };

  const {
    isSpeaking,
    currentSpeakingId,
    autoPlay,
    toggleAutoPlay,
    speak,
    stop: stopSpeech,
  } = useTextToSpeech();

  const [chatSessionId] = useState(
    () =>
      threadId ||
      `session-${typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2) + Date.now().toString(36)
      }`,
  );

  const { messages, sendMessage, status, stop, error, setMessages, regenerate } = useChat({
    id: chatSessionId,
    messages: initialMessages,
    transport,
    onError: (e) => toast.error(e.message || "Askivo AI couldn’t answer."),
    onFinish: ({ message }) => {
      void refresh();
      void qc.invalidateQueries({ queryKey: ["ai-threads", workspaceId] });
      if (threadId) {
        void qc.invalidateQueries({ queryKey: ["ai-thread", workspaceId, threadId] });
      }
      textareaRef.current?.focus();
      if (autoPlay && message) {
        const text = message.parts
          .filter((p: { type: string; text?: string }) => p.type === "text" && Boolean(p.text))
          .map((p: { type: string; text?: string }) => p.text || "")
          .join(" ");
        if (text) speak(text, message.id, selectedLanguage);
      }
    },
  });

  // Sync loaded initialMessages into useChat if received after mount
  useEffect(() => {
    if (initialMessages && initialMessages.length > 0 && messages.length === 0) {
      setMessages(initialMessages);
    }
  }, [initialMessages, messages.length, setMessages]);

  const busy = status === "submitted" || status === "streaming";

  const handleSend = async (textToSend: string) => {
    let text = textToSend.trim();
    if (attachedDocs.length > 0) {
      const docPayloads = attachedDocs
        .map((d) => {
          const sizeStr = d.size ? ` (${formatBytes(d.size)})` : "";
          if (d.isImage) {
            return `[Attached Project Logo / Image: ${d.name}${sizeStr}]\nImage URL / Data: ${d.text}\nPlease use this image URL or data to update the project logo/icon using the update_project tool.`;
          }
          return `[Attached Document: ${d.name}${sizeStr}]\n--- Document Content ---\n${d.text}\n--- End Document ---`;
        })
        .join("\n\n");
      text = text
        ? `${text}\n\n${docPayloads}`
        : `Please process the attached file(s):\n\n${docPayloads}`;
      setAttachedDocs([]);
    }

    if (!text || busy) return;
    setErrorDismissed(false);

    if (state?.ceiling?.aiPolicy?.mode === "disabled" || state?.ceiling?.entitlements?.aiAssistant === false) {
      toast.error("Askivo AI is disabled for this workspace by platform or plan policy.");
      return;
    }

    const userCfg = getUserAiConfig();
    if (state?.ceiling?.aiPolicy?.mode === "personal_api" && !userCfg?.apiKey?.trim()) {
      toast.error("Askivo AI requires a personal API key in Settings.", {
        action: {
          label: "Go to Settings",
          onClick: () => navigate({ to: "/settings", search: { tab: "ai" } }),
        },
      });
      navigate({ to: "/settings", search: { tab: "ai" } });
      return;
    }

    stopListening();
    resetTranscript();
    setInput("");
    recordAiRequest();

    // If starting from clean / empty route, ensure thread exists
    if (!activeThreadIdRef.current) {
      try {
        const newThread = await create({ data: { workspaceId } });
        activeThreadIdRef.current = newThread.id;
        onThreadCreated(newThread.id);
      } catch (err) {
        toast.error(`Couldn't initialize thread: ${(err as Error).message}`);
        return;
      }
    }

    void sendMessage({ text });
  };

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  useEffect(() => {
    if (messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, busy]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSend(input);
    }
  };

  // Group consecutive assistant messages belonging to the same turn into a single unified response
  const groupedMessages = useMemo(() => groupAssistantMessages(messages), [messages]);

  const lastMessage = groupedMessages[groupedMessages.length - 1];
  const lastIsAssistant = lastMessage?.role === "assistant";
  const hasMessages = messages.length > 0;
  const currentLang =
    SUPPORTED_VOICE_LANGUAGES.find((l) => l.code === selectedLanguage) ||
    SUPPORTED_VOICE_LANGUAGES[0]!;

  return (
    <div className="flex-1 flex flex-col h-full bg-white overflow-hidden">
      {/* Hidden file input for uploading documents & PDFs into AI prompt - always mounted in DOM */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleDocumentUpload}
        accept=".pdf,.txt,.md,.csv,.json,.png,.jpg,.jpeg,.webp,.svg"
        className="hidden"
      />

      {!hasMessages ? (
        /* ==================================================================
           INITIAL EMPTY STATE (MATCHING COWORK BY SARVAM REFERENCE)
           ================================================================== */
        <div className="flex-1 flex flex-col justify-center items-center px-4 max-w-3xl mx-auto w-full -mt-6 sm:-mt-10">
          {/* Large elegant serif headline */}
          <h1 className="font-serif text-4xl sm:text-5xl lg:text-[54px] font-normal text-[#111111] tracking-tight text-center mb-8 select-none">
            Where should we begin?
          </h1>

          {/* Wide rounded prompt composer */}
          <div className="w-full rounded-3xl border border-[#EAEAEA] bg-white shadow-[0_2px_14px_rgba(0,0,0,0.03)] hover:border-[#D0D0D0] focus-within:border-[#111111] focus-within:shadow-[0_4px_24px_rgba(0,0,0,0.06)] transition-all p-3.5 sm:p-4.5">
            {(isListening || isTranscribing) && (
              <div className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700">
                <div className="flex items-center gap-2 min-w-0">
                  {isTranscribing ? (
                    <Loader2 className="size-3.5 animate-spin shrink-0" />
                  ) : (
                    <span className="size-2 rounded-full bg-red-500 animate-ping shrink-0" />
                  )}
                  <span className="font-medium truncate">
                    {isTranscribing
                      ? "Transcribing your voice…"
                      : liveTranscript
                        ? `Listening: "${liveTranscript}"`
                        : voiceMode === "recorder"
                          ? micLevel > 0.05
                            ? "Hearing your voice… click Done to transcribe"
                            : "Recording… speak into your mic, then click Done"
                          : "Listening… speak now (click Done when finished)"}
                  </span>
                  {isListening && voiceMode === "recorder" && (
                    <span className="flex items-end gap-0.5 h-3 shrink-0" aria-hidden="true">
                      {[0.25, 0.5, 0.85, 0.45].map((thresh, i) => (
                        <span
                          key={i}
                          className="w-1 rounded-full bg-red-500 transition-all duration-75"
                          style={{
                            height: `${Math.max(25, Math.min(100, Math.round((micLevel / thresh) * 100)))}%`,
                          }}
                        />
                      ))}
                    </span>
                  )}
                </div>
                {isListening && (
                  <button
                    type="button"
                    onClick={stopListening}
                    className="shrink-0 rounded-full bg-red-600 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-red-700 cursor-pointer"
                  >
                    Done
                  </button>
                )}
              </div>
            )}
            {/* Attached Document Chips */}
            {attachedDocs.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 mb-2.5 pb-2 border-b border-[#F0F0F0]">
                {attachedDocs.map((doc, idx) => (
                  <div
                    key={idx}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#E5E5E5] bg-[#F9F9FA] px-2.5 py-1 text-xs text-[#111111] shadow-2xs"
                  >
                    <div
                      className={cn(
                        "flex size-5 items-center justify-center rounded shrink-0",
                        doc.isImage ? "bg-teal-100 text-teal-700" : "bg-red-100 text-red-700",
                      )}
                    >
                      {doc.isImage ? <ImageIcon className="size-3" /> : <FileText className="size-3" />}
                    </div>
                    <div className="flex flex-col min-w-0 max-w-[200px] sm:max-w-[260px]">
                      <span className="truncate font-medium text-[11px] leading-tight">{doc.name}</span>
                      <span className="text-[9px] text-[#888888] leading-tight">
                        {doc.isImage ? "Image • Ready for AI" : `${(doc.size / 1024).toFixed(0)} KB • Ready for AI`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAttachedDocs((prev) => prev.filter((_, i) => i !== idx))}
                      className="ml-1 p-0.5 text-[#888888] hover:text-[#111111] hover:bg-[#EAEAEA] rounded-full transition-colors cursor-pointer"
                      title="Remove document"
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Prompt input textarea */}
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask anything about your projects, tasks, or team..."
              rows={2}
              className="w-full bg-transparent resize-none border-0 p-0 text-base text-[#111111] placeholder:text-[#999999] focus:outline-none focus:ring-0 min-h-[58px] max-h-40 leading-relaxed"
            />

            {/* Bottom controls bar: limit circle at bottom-left, mic & circular send at bottom-right */}
            <div className="flex items-center justify-between pt-2.5 border-t border-[#F5F5F5] mt-1">
              <div className="flex items-center gap-2">
                <AiLimitCircle />
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isExtractingDoc}
                  className="p-2 text-[#777777] hover:text-[#111111] hover:bg-[#F0F0F0] rounded-full transition-colors cursor-pointer"
                  title="Upload PDF or Document for AI Onboarding"
                >
                  {isExtractingDoc ? (
                    <Loader2 className="size-4 animate-spin text-primary" />
                  ) : (
                    <Paperclip className="size-4 stroke-[1.8]" />
                  )}
                </button>

                {/* Spoken language selector */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className="p-2 text-[#777777] hover:text-[#111111] hover:bg-[#F0F0F0] rounded-full transition-colors"
                      title={`Spoken Language: ${currentLang.name}`}
                    >
                      <Languages className="size-4 stroke-[1.8]" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    className="w-40 text-xs bg-white border-[#EAEAEA]"
                  >
                    <DropdownMenuLabel className="text-[10px] text-[#777777]">
                      Spoken Language
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {SUPPORTED_VOICE_LANGUAGES.map((lang) => (
                      <DropdownMenuItem
                        key={lang.code}
                        onClick={() => setSelectedLanguage(lang.code)}
                        className={cn(
                          "flex items-center justify-between text-xs cursor-pointer",
                          selectedLanguage === lang.code && "font-semibold text-emerald-700",
                        )}
                      >
                        <span>{lang.name}</span>
                        {selectedLanguage === lang.code && <Check className="size-3" />}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>

                {/* Microphone Voice button */}
                <button
                  type="button"
                  onClick={handleToggleVoice}
                  disabled={isTranscribing}
                  className={cn(
                    "p-2 rounded-full transition-all cursor-pointer",
                    isListening
                      ? "bg-red-500 text-white animate-pulse"
                      : isTranscribing
                        ? "bg-amber-100 text-amber-700 cursor-wait"
                        : "text-[#777777] hover:text-[#111111] hover:bg-[#F0F0F0]",
                  )}
                  title={
                    isTranscribing
                      ? "Transcribing voice..."
                      : isListening
                        ? "Listening... click to stop"
                        : "Voice dictation"
                  }
                >
                  {isTranscribing ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : isListening ? (
                    <MicOff className="size-4" />
                  ) : (
                    <Mic className="size-4 stroke-[1.8]" />
                  )}
                </button>

                {/* Circular Send Button */}
                <button
                  type="button"
                  onClick={() => handleSend(input)}
                  disabled={(!input.trim() && attachedDocs.length === 0) || busy}
                  className={cn(
                    "size-8 rounded-full flex items-center justify-center transition-all cursor-pointer",
                    input.trim() || attachedDocs.length > 0
                      ? "bg-[#111111] text-white hover:bg-black scale-100 shadow-xs"
                      : "bg-[#F0F0F0] text-[#AAAAAA] cursor-not-allowed",
                  )}
                  title="Send message (Enter)"
                >
                  <ArrowUp className="size-4 stroke-[2.5]" />
                </button>
              </div>
            </div>
          </div>

          {/* Subtle AI accuracy disclaimer below composer */}
          <p className="text-center text-xs text-[#777777] mt-3 select-none">
            Askivo AI can make mistakes. Please verify important workspace actions.
          </p>

          {/* Three equally sized suggestion cards in one horizontal row */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 w-full mt-6">
            {SUGGESTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSend(item.prompt)}
                className="group rounded-xl border border-[#EAEAEA] bg-white p-3.5 text-left hover:border-[#111111] hover:bg-[#FAFAFA] transition-all cursor-pointer shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-[#111111] group-hover:text-black">
                      {item.title}
                    </span>
                    <ArrowUpRight className="size-3.5 text-[#999999] opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>
                  <p className="text-[11px] text-[#777777] leading-relaxed">{item.desc}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      ) : (
        /* ==================================================================
           ACTIVE CONVERSATION STATE
           ================================================================== */
        <div className="flex-1 flex flex-col h-full overflow-hidden">
          {/* Scrollable messages container */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 scroll-smooth">
            <div className="max-w-3xl mx-auto space-y-5">
              {groupedMessages.map((m, idx) => {
                const isLast = idx === groupedMessages.length - 1;

                if (m.role === "user") {
                  const userText = m.parts
                    .filter((p): p is TextUIPart => p.type === "text" && Boolean(p.text))
                    .map((p) => p.text || "")
                    .join("\n");

                  return (
                    <div
                      key={m.id}
                      className="group/user flex items-start justify-end gap-2.5 w-full"
                    >
                      <div className="relative flex flex-col items-end max-w-[85%] sm:max-w-[78%]">
                        <UserMessageBubble
                          text={userText}
                          className="rounded-2xl rounded-tr-xs bg-[#111111] text-white px-4.5 py-3 text-sm leading-relaxed shadow-xs font-normal selection:bg-white/20"
                        />
                        <div className="opacity-0 group-hover/user:opacity-100 transition-opacity mt-1 flex items-center gap-1.5 text-[11px] text-[#888888] px-1">
                          <button
                            type="button"
                            onClick={() => handleCopy(userText, m.id)}
                            className="hover:text-[#111111] p-1 rounded transition-colors flex items-center gap-1 cursor-pointer"
                            title="Copy prompt"
                          >
                            {copiedId === m.id ? (
                              <>
                                <Check className="size-3 text-emerald-600" />
                                <span className="text-[10px] text-emerald-600">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="size-3" />
                                <span className="text-[10px]">Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                      <MemberAvatar
                        member={me}
                        size="sm"
                        className="mt-0.5 ring-1 ring-black/5 shadow-2xs shrink-0"
                      />
                    </div>
                  );
                }

                const prevMsg = groupedMessages[idx - 1];
                const prevUserText =
                  prevMsg?.role === "user"
                    ? prevMsg.parts
                        .filter((p) => p.type === "text" && Boolean((p as { text?: string }).text))
                        .map((p) => (p as { text?: string }).text || "")
                        .join("\n")
                    : "";
                const { images: prevImages, docs: prevDocs } = parseUserAttachedText(prevUserText);

                return (
                  <AiUnifiedResponse
                    key={m.id}
                    messageId={m.id}
                    parts={m.parts}
                    isStreaming={isLast && busy}
                    userPrompt={prevUserText}
                    hasAttachedImage={prevImages.length > 0}
                    hasAttachedDoc={prevDocs.length > 0}
                    copiedId={copiedId}
                    onCopy={handleCopy}
                    currentSpeakingId={currentSpeakingId}
                    onToggleSpeak={(text, id) => {
                      if (currentSpeakingId === id) {
                        stopSpeech();
                      } else {
                        speak(text, id, selectedLanguage);
                      }
                    }}
                    feedback={feedbackMap[m.id]}
                    onFeedback={handleFeedback}
                    onRetry={
                      isLast && !busy
                        ? () => {
                          setErrorDismissed(false);
                          void regenerate();
                        }
                        : undefined
                    }
                  />
                );
              })}

              {/* Clean unified loading state before any assistant parts have arrived */}
              {busy && !lastIsAssistant && (
                <AiUnifiedLoading
                  statusMessage={
                    attachedDocs.some((d) => d.isImage)
                      ? "Processing uploaded image..."
                      : attachedDocs.length > 0
                        ? "Processing attached document..."
                        : undefined
                  }
                />
              )}

              {error && !busy && !errorDismissed && (
                <div className="p-3.5 rounded-xl border border-red-200 bg-red-50/70 text-xs text-red-600 max-w-3xl mx-auto shadow-2xs flex items-start justify-between gap-3 animate-in fade-in">
                  <div className="flex-1 leading-relaxed">{error.message}</div>
                  <button
                    type="button"
                    onClick={() => setErrorDismissed(true)}
                    className="text-red-400 hover:text-red-700 p-0.5 rounded cursor-pointer transition-colors shrink-0"
                    title="Dismiss"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          </div>

          {/* Pinned Bottom Composer in Active Conversation */}
          <div className="px-4 pb-2 pt-0 bg-transparent shrink-0">
            <div className="max-w-3xl mx-auto">
              <div className="w-full rounded-xl sm:rounded-2xl border border-[#E5E5E5] bg-transparent hover:border-[#CCCCCC] focus-within:border-[#111111] transition-all px-3.5 py-2">
                {/* Attached Document Chips */}
                {attachedDocs.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 mb-2 pb-2 border-b border-[#EAEAEA]">
                    {attachedDocs.map((doc, idx) => (
                      <div
                        key={idx}
                        className="inline-flex items-center gap-2 rounded-lg border border-[#E5E5E5] bg-white px-2 py-1 text-xs text-[#111111] shadow-2xs"
                      >
                        <div
                          className={cn(
                            "flex size-4.5 items-center justify-center rounded shrink-0",
                            doc.isImage ? "bg-teal-100 text-teal-700" : "bg-red-100 text-red-700",
                          )}
                        >
                          {doc.isImage ? <ImageIcon className="size-3" /> : <FileText className="size-3" />}
                        </div>
                        <div className="flex flex-col min-w-0 max-w-[180px] sm:max-w-[240px]">
                          <span className="truncate font-medium text-[11px] leading-tight">{doc.name}</span>
                          <span className="text-[9px] text-[#888888] leading-tight">
                            {doc.isImage ? "Image • Ready for AI" : `${(doc.size / 1024).toFixed(0)} KB • Ready for AI`}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAttachedDocs((prev) => prev.filter((_, i) => i !== idx))}
                          className="ml-0.5 p-0.5 text-[#888888] hover:text-[#111111] hover:bg-[#EAEAEA] rounded-full transition-colors cursor-pointer"
                          title="Remove document"
                        >
                          <X className="size-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {(isListening || isTranscribing) && (
                  <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700">
                    <div className="flex items-center gap-2 min-w-0">
                      {isTranscribing ? (
                        <Loader2 className="size-3.5 animate-spin shrink-0" />
                      ) : (
                        <span className="size-2 rounded-full bg-red-500 animate-ping shrink-0" />
                      )}
                      <span className="font-medium truncate">
                        {isTranscribing
                          ? "Transcribing your voice…"
                          : liveTranscript
                            ? `Listening: "${liveTranscript}"`
                            : voiceMode === "recorder"
                              ? micLevel > 0.05
                                ? "Hearing your voice… click Done to transcribe"
                                : "Recording… speak into your mic, then click Done"
                              : "Listening… speak now (click Done when finished)"}
                      </span>
                      {isListening && voiceMode === "recorder" && (
                        <span className="flex items-end gap-0.5 h-3 shrink-0" aria-hidden="true">
                          {[0.25, 0.5, 0.85, 0.45].map((thresh, i) => (
                            <span
                              key={i}
                              className="w-1 rounded-full bg-red-500 transition-all duration-75"
                              style={{
                                height: `${Math.max(25, Math.min(100, Math.round((micLevel / thresh) * 100)))}%`,
                              }}
                            />
                          ))}
                        </span>
                      )}
                    </div>
                    {isListening && (
                      <button
                        type="button"
                        onClick={stopListening}
                        className="shrink-0 rounded-full bg-red-600 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-red-700 cursor-pointer"
                      >
                        Done
                      </button>
                    )}
                  </div>
                )}

                <textarea
                  ref={textareaRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask a follow up question or assign tasks..."
                  rows={1}
                  className="w-full bg-transparent resize-none border-0 p-0 text-sm text-[#111111] placeholder:text-[#999999] focus:outline-none focus:ring-0 min-h-[28px] max-h-32 leading-relaxed py-0.5"
                />

                <div className="flex items-center justify-between pt-1.5 border-t border-[#EAEAEA]/50 mt-1">
                  <div className="flex items-center gap-1.5">
                    <AiLimitCircle />
                    <Select value={ctx} onValueChange={setCtx}>
                      <SelectTrigger className="h-6 rounded-md bg-[#F4F4F5] hover:bg-[#EBEBEF] text-[#444444] hover:text-[#111111] text-[11px] font-medium px-2 py-0 border-0 gap-1 shadow-none transition-colors cursor-pointer">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-white border-[#EAEAEA] text-xs shadow-md">
                        <SelectItem value="workspace">Entire workspace</SelectItem>
                        {state.projects.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isExtractingDoc}
                      className="p-1 rounded-full transition-all cursor-pointer text-[#777777] hover:text-[#111111] hover:bg-[#F0F0F0]/70"
                      title="Upload PDF or document for AI Onboarding"
                    >
                      {isExtractingDoc ? (
                        <Loader2 className="size-3.5 animate-spin text-primary" />
                      ) : (
                        <Paperclip className="size-3.5 stroke-[1.8]" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleVoice}
                      disabled={isTranscribing}
                      className={cn(
                        "p-1 rounded-full transition-all cursor-pointer",
                        isListening
                          ? "bg-red-500 text-white animate-pulse"
                          : isTranscribing
                            ? "bg-amber-100 text-amber-700 cursor-wait"
                            : "text-[#777777] hover:text-[#111111] hover:bg-[#F0F0F0]/70",
                      )}
                      title={
                        isTranscribing
                          ? "Transcribing voice..."
                          : isListening
                            ? "Listening... click to stop"
                            : "Voice input"
                      }
                    >
                      {isTranscribing ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : isListening ? (
                        <MicOff className="size-3.5" />
                      ) : (
                        <Mic className="size-3.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSend(input)}
                      disabled={(!input.trim() && attachedDocs.length === 0) || busy}
                      className={cn(
                        "size-6.5 rounded-full flex items-center justify-center transition-all cursor-pointer",
                        input.trim() || attachedDocs.length > 0
                          ? "bg-[#111111] text-white hover:bg-black scale-100 shadow-2xs"
                          : "bg-[#F0F0F0] text-[#AAAAAA] cursor-not-allowed",
                      )}
                      title="Send message (Enter)"
                    >
                      <ArrowUp className="size-3.5 stroke-[2.5]" />
                    </button>
                  </div>
                </div>
              </div>

              <p className="text-center text-[10px] text-[#888888] mt-1.5 select-none">
                Askivo AI can make mistakes. Please verify important workspace actions.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
