import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage, getToolName, isToolUIPart } from "ai";
import {
  Check,
  Compass,
  Expand,
  FileText,
  History,
  Image as ImageIcon,
  Languages,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  PhoneCall,
  Plus,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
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
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { supabase } from "@/integrations/supabase/client";
import { useStore } from "@/lib/store";
import { memberById } from "@/lib/selectors";
import { ROLE_LABEL } from "@/lib/permissions";
import { createThread, deleteThread, getThreadMessages, listThreads } from "@/lib/ai.functions";
import {
  AiUnifiedLoading,
  AiUnifiedResponse,
  groupAssistantMessages,
} from "./ai-unified-response";
import { formatBytes, parseUserAttachedText, UserMessageBubble } from "./user-message-bubble";
import { extractText } from "unpdf";
import { AiLimitBar } from "./ai-config-dialog";
import { SarvamVoiceModal } from "./sarvam-voice-modal";
import {
  getUserAiConfig,
  openAiConfigDialog,
  recordAiRequest,
  useUserAiConfig,
} from "@/lib/ai/user-ai-config";
import { SUPPORTED_VOICE_LANGUAGES, useSpeechToText, useTextToSpeech } from "@/lib/ai/voice";
import { cn } from "@/lib/utils";
import mark from "@/assets/askivo-mark.png";

export const CHIPS = [
  "What should I focus on today?",
  "Who has nothing assigned right now?",
  "Find overdue tasks",
  "Identify project risks",
  "Generate a sprint report",
  "Create a project plan for launching our new mobile app in 6 weeks",
];

export function getActiveChips(pathname?: string): string[] {
  if (pathname && pathname.startsWith("/projects")) {
    return [
      "Why are projects marked At Risk?",
      "Which projects are behind schedule?",
      "Summarize overall project health",
      "What should I focus on today?",
      "Create a project plan",
    ];
  }
  return CHIPS;
}

let handledPrompt = 0;

export function AiMark({ className }: { className?: string }) {
  return (
    <img
      src={mark}
      alt=""
      width={28}
      height={28}
      className={cn("size-7 rounded-lg bg-card object-contain", className)}
    />
  );
}

/** Circular mini progress ring showing token / request usage */
export function TokenUsageCircle({ className }: { className?: string }) {
  const { stats, isConnected } = useUserAiConfig();
  const navigate = useNavigate();

  const percent = isConnected ? Math.min(100, Math.max(0, stats.dailyPercent)) : 0;
  // Circumference for r=11 is 2 * PI * 11 ≈ 69.11
  const strokeDashoffset = 69.1 - (69.1 * percent) / 100;

  const strokeColor =
    percent >= 90
      ? "text-rose-500"
      : percent >= 75
        ? "text-amber-500"
        : "text-emerald-500";

  return (
    <button
      type="button"
      onClick={() => navigate({ to: "/settings", search: { tab: "ai" } })}
      className={cn(
        "group relative flex size-7 shrink-0 items-center justify-center rounded-full hover:bg-muted/60 transition-colors cursor-pointer",
        className,
      )}
      title={
        isConnected
          ? `Token & Quota Usage: ${stats.dailyCount} / ${stats.dailyLimit} requests today (${percent}% used) · Model: ${stats.model.name}. Click to configure in Settings.`
          : "AI not configured. Click to configure in Settings."
      }
      aria-label="Token and quota usage"
    >
      <svg className="size-5 -rotate-90" viewBox="0 0 28 28">
        <circle
          cx="14"
          cy="14"
          r="11"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          className="text-muted/30"
        />
        <circle
          cx="14"
          cy="14"
          r="11"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeDasharray="69.1"
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          className={cn("transition-all duration-300", strokeColor)}
        />
      </svg>
      <span
        className={cn(
          "absolute size-1.5 rounded-full transition-transform group-hover:scale-125",
          isConnected
            ? percent >= 90
              ? "bg-rose-500"
              : percent >= 75
                ? "bg-amber-500"
                : "bg-emerald-500"
            : "bg-muted-foreground/40",
        )}
      />
    </button>
  );
}

/** Side panel / page shell. `routeThreadId` set = full-page thread route. */
export function AiPanel({
  className,
  onClose,
  routeThreadId,
  surface = "workspace",
}: {
  className?: string;
  onClose?: () => void;
  routeThreadId?: string;
  surface?: "workspace" | "super_admin";
}) {
  const { state, ui } = useStore();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const effectiveWsId = surface === "super_admin" ? "ws-platform" : state?.workspaceId || "ws-default";
  const { autoNavigate, setAutoNavigate } = useUserAiConfig();
  const list = useServerFn(listThreads);
  const create = useServerFn(createThread);
  const remove = useServerFn(deleteThread);
  const threads = useQuery({
    queryKey: ["ai-threads", effectiveWsId],
    queryFn: () => list({ data: { workspaceId: effectiveWsId } }),
  });
  const [sarvamCallOpen, setSarvamCallOpen] = useState(false);
  const [platformThreadId, setPlatformThreadId] = useState<string | null>(null);
  const creating = useRef(false);
  const selectedThreadId = surface === "super_admin" ? platformThreadId : ui.activeAiThreadId;
  const setSelectedThreadId = (id: string | null) => {
    if (surface === "super_admin") {
      setPlatformThreadId(id);
    } else {
      ui.setActiveAiThreadId(id);
    }
  };
  const rawActiveId = routeThreadId ?? selectedThreadId;
  const activeId =
    routeThreadId || (rawActiveId && threads.data?.some((t) => t.id === rawActiveId))
      ? rawActiveId
      : null;

  const open = (id: string) => {
    setSelectedThreadId(id);
    if (routeThreadId && surface !== "super_admin") {
      void navigate({ to: "/ai/$threadId", params: { threadId: id } });
    }
  };
  const newThread = async () => {
    try {
      const t = await create({ data: { workspaceId: effectiveWsId } });
      await qc.invalidateQueries({ queryKey: ["ai-threads", effectiveWsId] });
      open(t.id);
    } catch (e) {
      toast.error(`Couldn’t start a conversation: ${(e as Error).message}`);
    }
  };

  // Synchronize active thread: pick the globally active thread, or latest thread, or create first.
  useEffect(() => {
    if (routeThreadId) {
      setSelectedThreadId(routeThreadId);
      return;
    }
    if (!threads.data || creating.current) return;

    // If we have an active thread that exists in threads list, keep using it!
    if (selectedThreadId && threads.data.some((t) => t.id === selectedThreadId)) {
      return;
    }
    // Otherwise fallback to the latest thread
    if (threads.data[0]) {
      setSelectedThreadId(threads.data[0].id);
    } else {
      creating.current = true;
      void newThread().finally(() => (creating.current = false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threads.data, routeThreadId, selectedThreadId, effectiveWsId]);

  const title = threads.data?.find((t) => t.id === activeId)?.title ?? "New conversation";

  return (
    <aside
      className={cn("flex h-full flex-col bg-card", className)}
      aria-label="Askivo AI assistant"
    >
      <header className="flex items-center gap-2 border-b border-[#E9E4DC] px-3.5 sm:px-4 py-2.5 sm:py-3 bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7] shrink-0">
        <AiMark className="size-7.5 rounded-lg shrink-0 shadow-2xs" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold tracking-tight text-[#171717] leading-tight">
            {surface === "super_admin" ? "Platform AI" : "Askivo AI"}
          </p>
          <p className="truncate text-[11px] text-[#6B7280] font-medium">{title}</p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button
            variant="ghost"
            size="icon"
            className="size-8.5 rounded-xl text-[#6B7280] hover:text-[#171717] hover:bg-[#EFECE5] active:scale-95 transition-all cursor-pointer"
            aria-label="New conversation"
            title="New conversation"
            onClick={() => void newThread()}
          >
            <Plus className="size-4.5 stroke-[2.2]" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="size-8.5 rounded-xl text-[#6B7280] hover:text-[#171717] hover:bg-[#EFECE5] active:scale-95 transition-all cursor-pointer"
                aria-label="Conversation history"
                title="Conversation history"
              >
                <History className="size-4.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-68 bg-[#FAF8F5] border border-[#E8E3D8] shadow-lg rounded-xl p-1 z-50">
              <DropdownMenuLabel className="text-xs font-semibold text-[#171717] px-2.5 py-1.5">Conversations</DropdownMenuLabel>
              <div className="max-h-64 overflow-y-auto space-y-0.5">
                {(threads.data ?? []).map((t) => (
                  <div
                    key={t.id}
                    className={cn(
                      "flex items-center rounded-lg px-2 py-1.5 text-xs transition-colors",
                      t.id === activeId ? "bg-white font-semibold text-[#171717] shadow-2xs border border-[#E9E4DC]" : "text-[#555555] hover:bg-[#F2EFE9] hover:text-[#111111]",
                    )}
                  >
                    <DropdownMenuItem className="min-w-0 flex-1 cursor-pointer p-0 hover:bg-transparent focus:bg-transparent" onClick={() => open(t.id)}>
                      <span className="truncate">{t.title}</span>
                    </DropdownMenuItem>
                    <button
                      aria-label={`Delete ${t.title}`}
                      className="p-1 text-[#888888] hover:text-red-600 rounded transition-colors cursor-pointer shrink-0 ml-1"
                      onClick={async () => {
                        await remove({ data: { id: t.id } });
                        await qc.invalidateQueries({ queryKey: ["ai-threads", effectiveWsId] });
                        if (t.id === activeId) {
                          setSelectedThreadId(null);
                          if (routeThreadId && surface !== "super_admin") {
                            void navigate({ to: "/ai" });
                          }
                        }
                      }}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              {activeId && !routeThreadId && (
                <>
                  <DropdownMenuSeparator className="bg-[#E8E3D8]" />
                  <DropdownMenuItem asChild className="cursor-pointer text-xs rounded-lg hover:bg-[#F2EFE9]">
                    <Link to="/ai/$threadId" params={{ threadId: activeId }} className="flex items-center gap-2">
                      <Expand className="size-3.5" />
                      Open full page
                    </Link>
                  </DropdownMenuItem>
                </>
              )}
              <DropdownMenuSeparator className="bg-[#E8E3D8]" />
              <div className="flex items-center justify-between px-2.5 py-1.5 text-xs select-none">
                <span className="flex items-center gap-2 font-medium text-[#171717]">
                  <Compass className="size-3.5 text-[#008080]" />
                  Auto-switch tabs
                </span>
                <Switch
                  checked={autoNavigate}
                  onCheckedChange={setAutoNavigate}
                  className="scale-75"
                />
              </div>
            </DropdownMenuContent>
          </DropdownMenu>
          {onClose && (
            <Button
              variant="ghost"
              size="icon"
              className="size-8.5 rounded-xl text-[#6B7280] hover:text-[#171717] hover:bg-[#EFECE5] active:scale-95 transition-all cursor-pointer"
              aria-label="Close AI Assistant"
              title="Close AI Assistant"
              onClick={onClose}
            >
              <X className="size-4.5 stroke-[2.2]" />
            </Button>
          )}
        </div>
      </header>
      {activeId ? (
        <ThreadLoader
          key={`${effectiveWsId}:${activeId}`}
          threadId={activeId}
          workspaceId={effectiveWsId}
          surface={surface}
        />
      ) : (
        <div className="flex-1 p-4">
          <Shimmer>Loading conversations…</Shimmer>
        </div>
      )}
      <SarvamVoiceModal open={sarvamCallOpen} onOpenChange={setSarvamCallOpen} />
    </aside>
  );
}

function ThreadLoader({
  threadId,
  workspaceId,
  surface = "workspace",
}: {
  threadId: string;
  workspaceId: string;
  surface?: "workspace" | "super_admin";
}) {
  const get = useServerFn(getThreadMessages);
  const q = useQuery({
    queryKey: ["ai-thread", workspaceId, threadId],
    queryFn: () => get({ data: { id: threadId, workspaceId } }),
    staleTime: 5000,
  });
  if (q.isLoading)
    return (
      <div className="flex-1 p-4">
        <Shimmer>Loading conversation…</Shimmer>
      </div>
    );
  if (q.error || !q.data?.found)
    return (
      <div className="flex-1 p-4 text-sm text-muted-foreground">
        This conversation couldn’t be found.
      </div>
    );
  return (
    <ChatWindow
      threadId={threadId}
      workspaceId={workspaceId}
      surface={surface}
      initial={JSON.parse(q.data.messagesJson) as UIMessage[]}
    />
  );
}

const TAB_ROUTES: Record<string, string> = {
  overview: "/",
  tasks: "/tasks",
  projects: "/projects",
  sales: "/sales",
  calendar: "/calendar",
  timeline: "/timeline",
  reports: "/reports",
  team: "/team",
  documents: "/documents",
  notes: "/notes",
  settings: "/settings",
  beacon: "/beacon",
};

function ChatWindow({
  threadId,
  workspaceId,
  surface = "workspace",
  initial,
}: {
  threadId: string;
  workspaceId: string;
  surface?: "workspace" | "super_admin";
  initial: UIMessage[];
}) {
  const { state, ui, refresh } = useStore();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { autoNavigate } = useUserAiConfig();
  const handledNavigationsRef = useRef<Set<string>>(new Set());
  const qc = useQueryClient();
  const [input, setInput] = useState("");
  const [ctx, setCtx] = useState("workspace");
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  const ta = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isExtractingDoc, setIsExtractingDoc] = useState(false);
  const [attachedDocs, setAttachedDocs] = useState<
    Array<{ name: string; size: number; text: string; isImage?: boolean }>
  >([]);

  const activeChips = useMemo(() => getActiveChips(pathname), [pathname]);

  const processAttachedFile = async (file: File) => {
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
          const storagePath = `${workspaceId}/logos/${Date.now()}-${safeName}`;
          const { error: uploadErr } = await supabase.storage
            .from("workspace-docs")
            .upload(storagePath, file, {
              contentType: file.type || "image/jpeg",
              upsert: true,
            });
          if (!uploadErr) {
            const { data: signedData } = await supabase.storage
              .from("workspace-docs")
              .createSignedUrl(storagePath, 60 * 60 * 24 * 30);
            imageUrl = signedData?.signedUrl || "";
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
        ta.current?.focus();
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
      ta.current?.focus();
    } catch (err: unknown) {
      toast.error(`Error reading "${file.name}": ${(err as Error)?.message || "Failed to parse file"}`, { id: toastId });
    } finally {
      setIsExtractingDoc(false);
    }
  };

  const handleDocumentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processAttachedFile(file);
    if (e.target) e.target.value = "";
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const pastedImages = items
      .filter((item) => item.type.startsWith("image/"))
      .map((item) => item.getAsFile())
      .filter((f): f is File => Boolean(f));

    if (pastedImages.length > 0) {
      e.preventDefault();
      for (const img of pastedImages) {
        const namedFile =
          img.name && img.name !== "image.png"
            ? img
            : new File([img], `pasted-screenshot-${Date.now()}.png`, {
                type: img.type || "image/png",
              });
        await processAttachedFile(namedFile);
      }
      return;
    }

    const pastedFiles = Array.from(e.clipboardData?.files ?? []);
    if (pastedFiles.length > 0) {
      e.preventDefault();
      for (const f of pastedFiles) {
        await processAttachedFile(f);
      }
    }
  };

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
            threadId,
            workspaceId,
            surface,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            projectId: surface === "super_admin" || ctxRef.current === "workspace" ? null : ctxRef.current,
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
    [threadId, workspaceId, surface],
  );

  const {
    isListening,
    selectedLanguage,
    setSelectedLanguage,
    toggleListening,
    stopListening,
    resetTranscript,
  } = useSpeechToText({
    onTranscript: (spoken) => setInput(spoken),
  });

  const {
    isSpeaking,
    currentSpeakingId,
    autoPlay,
    toggleAutoPlay,
    speak,
    stop: stopSpeech,
  } = useTextToSpeech();

  const { messages, sendMessage, status, stop, error } = useChat({
    id: threadId,
    messages: initial,
    transport,
    onError: (e) => toast.error(e.message || "Askivo AI couldn’t answer."),
    onFinish: ({ message }) => {
      void refresh();
      void qc.invalidateQueries({ queryKey: ["ai-threads", workspaceId] });
      void qc.invalidateQueries({ queryKey: ["ai-thread", workspaceId, threadId] });
      ta.current?.focus();
      if (autoPlay && message) {
        const text = message.parts
          .filter((p: { type: string; text?: string }) => p.type === "text" && Boolean(p.text))
          .map((p: { type: string; text?: string }) => p.text || "")
          .join(" ");
        if (text) speak(text, message.id, selectedLanguage);
      }
    },
  });

  const busy = status === "submitted" || status === "streaming";

  // Auto-scroll to the bottom whenever a new message is sent, received, or stream updates
  useEffect(() => {
    if (messages.length > 0 || busy) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, busy, status]);

  // Auto-switch tab/view when AI invokes navigate_to_view tool
  useEffect(() => {
    if (!autoNavigate || messages.length === 0) return;
    for (const msg of messages) {
      if (msg.role !== "assistant" || !msg.parts) continue;
      for (const part of msg.parts) {
        if (!isToolUIPart(part)) continue;
        const toolName = getToolName(part);
        const isNavTool =
          toolName === "navigate_to_view" ||
          (part as { type?: string }).type === "tool-navigate_to_view";
        if (!isNavTool) continue;
        const callId = part.toolCallId;
        if (!callId || handledNavigationsRef.current.has(callId)) continue;
        handledNavigationsRef.current.add(callId);

        const anyPart = part as { args?: any; input?: any; output?: any };
        const rawArgs = (anyPart.args || anyPart.input) as
          | { tab?: string; projectId?: string | null; label?: string }
          | undefined;
        const rawOut = anyPart.output as
          | { tab?: string; projectId?: string | null; label?: string }
          | undefined;
        const tab = (rawOut?.tab || rawArgs?.tab || "").toLowerCase();
        const projectId = rawOut?.projectId || rawArgs?.projectId;

        let targetPath = TAB_ROUTES[tab] || "/";
        if (tab === "projects" && projectId) {
          targetPath = `/projects/${projectId}`;
        }

        if (surface !== "super_admin" && typeof window !== "undefined" && window.location.pathname !== targetPath) {
          void navigate({ to: targetPath as any });
        }
      }
    }
  }, [messages, autoNavigate, navigate, surface]);

  const aiDisabled =
    surface !== "super_admin" &&
    (state?.ceiling?.aiPolicy?.mode === "disabled" || state?.ceiling?.entitlements?.aiAssistant === false);
  const personalKeyRequiredOnly =
    surface !== "super_admin" && state?.ceiling?.aiPolicy?.mode === "personal_api";

  const send = (text: string) => {
    let t = text.trim();
    if (attachedDocs.length > 0) {
      const docPayloads = attachedDocs
        .map((d) => {
          const sizeStr = d.size ? ` (${formatBytes(d.size)})` : "";
          if (d.isImage) {
            if (surface === "super_admin") {
              return `[Attached Image: ${d.name}${sizeStr}]\nImage URL / Data: ${d.text}\nPlease analyze this image to extract any company name, website URL, branding, or details visible in it.`;
            }
            return `[Attached Image: ${d.name}${sizeStr}]\nImage URL / Data: ${d.text}\nInspect this image carefully. If it is a logo/icon, you can apply it with update_project. If it is a webpage screenshot or document, extract the real text/URL/details from it (and call fetch_website_details if a website URL is shown) instead of using the full screenshot as the logo.`;
          }
          return `[Attached Document: ${d.name}${sizeStr}]\n--- Document Content ---\n${d.text}\n--- End Document ---`;
        })
        .join("\n\n");
      t = t
        ? `${t}\n\n${docPayloads}`
        : `Please process the attached file(s):\n\n${docPayloads}`;
      setAttachedDocs([]);
    }

    if (!t || busy) return;
    if (aiDisabled) {
      toast.error("Askivo AI is disabled for this workspace by your plan or platform policy.");
      return;
    }
    const userCfg = getUserAiConfig();
    if (personalKeyRequiredOnly && !userCfg?.apiKey?.trim()) {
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
    void sendMessage({ text: t });
    setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 50);
  };

  useEffect(() => {
    ta.current?.focus();
  }, []);
  useEffect(() => {
    if (ui.aiPrompt && ui.aiPrompt.n !== handledPrompt) {
      handledPrompt = ui.aiPrompt.n;
      send(ui.aiPrompt.text);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui.aiPrompt]);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const handleCopy = (text: string, id: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    toast.success("Copied to clipboard");
    setTimeout(() => {
      setCopiedId((curr) => (curr === id ? null : curr));
    }, 2000);
  };

  const me = memberById(state, state.meId);
  const groupedMessages = useMemo(() => groupAssistantMessages(messages), [messages]);
  const last = groupedMessages[groupedMessages.length - 1];
  const lastIsAssistant = last?.role === "assistant";
  const userCfg = getUserAiConfig();
  const isKeyConfigured =
    surface === "super_admin" ||
    Boolean(userCfg?.apiKey?.trim()) ||
    (Boolean(state?.ceiling?.aiPolicy?.mode) &&
      state?.ceiling?.aiPolicy?.mode !== "personal_api" &&
      state?.ceiling?.aiPolicy?.mode !== "disabled");
  const currentLang =
    SUPPORTED_VOICE_LANGUAGES.find((l) => l.code === selectedLanguage) ||
    SUPPORTED_VOICE_LANGUAGES[0]!;

  return (
    <>
      <Conversation className="flex-1 no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden [&_*::-webkit-scrollbar]:hidden [&_*]:[scrollbar-width:none]">
        <ConversationContent className="gap-4 px-4 text-sm no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          {messages.length === 0 && (
            <div className="pt-2">
              <p className="text-base font-semibold">
                {surface === "super_admin"
                  ? "Askivo Platform Assistant"
                  : `How can I help, ${me?.name.split(" ")[0] ?? "there"}?`}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {surface === "super_admin"
                  ? "Inspect workspaces, subscriptions, platform AI usage, security alerts, and propose audited platform actions."
                  : `I answer from your live workspace data and can create or assign tasks for you${state.myRole ? ` (you’re signed in as ${ROLE_LABEL[state.myRole]})` : ""}. Bulk changes and new projects always wait for your confirmation.`}
              </p>
              {!isKeyConfigured && !aiDisabled && (
                <div className="mt-3 flex flex-col gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-300">
                  <span className="font-medium">
                    Personal API key mode is active. Add your API key in Settings to use Askivo AI.
                  </span>
                  <div>
                    <Button
                      size="sm"
                      className="h-7 text-xs bg-amber-600 hover:bg-amber-700 text-white shadow-2xs cursor-pointer"
                      onClick={() => navigate({ to: "/settings", search: { tab: "ai" } })}
                    >
                      Go to Settings
                    </Button>
                  </div>
                </div>
              )}
              {aiDisabled && (
                <div className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-800">
                  AI Assistant is currently disabled for this workspace by Super Admin or plan policy.
                </div>
              )}
            </div>
          )}
          {groupedMessages.map((m, idx) => {
            const isLast = idx === groupedMessages.length - 1;
            if (m.role === "user") {
              const userText = m.parts
                .filter((p) => p.type === "text" && Boolean((p as { text?: string }).text))
                .map((p) => (p as { text?: string }).text || "")
                .join("\n");

              return (
                <Message key={m.id} from="user">
                  <MessageContent>
                    <UserMessageBubble text={userText} />
                  </MessageContent>
                </Message>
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
                compact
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
              />
            );
          })}
          {busy && !lastIsAssistant && (
            <AiUnifiedLoading
              compact
              statusMessage={
                attachedDocs.some((d) => d.isImage)
                  ? "Processing uploaded image..."
                  : attachedDocs.length > 0
                    ? "Processing attached document..."
                    : undefined
              }
            />
          )}
          {error && !busy && <p className="text-xs text-destructive">{error.message}</p>}
          <div ref={messagesEndRef} className="h-px w-full" />
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      <div className="p-2 sm:p-3 pt-1 pb-3 bg-transparent border-t-0">
        <div className="mx-auto w-full max-w-[680px] px-2 sm:px-3">
          {messages.length === 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5 justify-center">
              {activeChips.map((c) => (
                <button
                  key={c}
                  onClick={() => send(c)}
                  className="rounded-full border border-[#DDD7CB] dark:border-border bg-white dark:bg-card px-2.5 py-1 text-[11px] text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors shadow-2xs cursor-pointer"
                >
                  {c.length > 40 ? "Create a project plan" : c}
                </button>
              ))}
            </div>
          )}

          {isListening && (
            <div className="mb-2 flex items-center justify-between rounded-md bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive animate-pulse">
              <div className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-destructive animate-ping" />
                <span className="font-medium">
                  Listening ({currentLang.name})… speak your request
                </span>
              </div>
              <button
                type="button"
                onClick={stopListening}
                className="text-[11px] font-semibold underline"
              >
                Done
              </button>
            </div>
          )}

          <PromptInput
            onSubmit={(msg) => send(msg.text)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              const files = Array.from(e.dataTransfer?.files ?? []);
              if (files.length > 0) {
                e.preventDefault();
                for (const f of files) void processAttachedFile(f);
              }
            }}
            className="rounded-2xl border border-[#DDD7CB] dark:border-border/80 bg-white dark:bg-card shadow-sm hover:border-[#C5BEB3] transition-all focus-within:border-[#B5ADA0] focus-within:ring-0 focus-within:ring-offset-0 [&_[data-slot=input-group]]:border-0 [&_[data-slot=input-group]]:shadow-none [&_[data-slot=input-group]]:ring-0 [&_[data-slot=input-group]]:focus-visible:ring-0 [&_[data-slot=input-group]]:has-[[data-slot=input-group-control]:focus-visible]:ring-0 overflow-hidden"
          >
            {/* Attached Document Chips */}
            {attachedDocs.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 px-3 pt-2 pb-1 border-b border-border/40">
                {attachedDocs.map((doc, idx) => (
                  <div
                    key={idx}
                    className="inline-flex items-center gap-2 rounded-lg border border-border/60 bg-muted/40 px-2 py-1 text-xs text-foreground shadow-2xs"
                  >
                    {doc.isImage && doc.text ? (
                      <img
                        src={doc.text}
                        alt={doc.name}
                        className="size-6 rounded object-cover shrink-0 border border-border/50"
                      />
                    ) : (
                      <div
                        className={cn(
                          "flex size-4.5 items-center justify-center rounded shrink-0",
                          doc.isImage ? "bg-teal-100 text-teal-700" : "bg-red-100 text-red-700",
                        )}
                      >
                        {doc.isImage ? <ImageIcon className="size-3" /> : <FileText className="size-3" />}
                      </div>
                    )}
                    <div className="flex flex-col min-w-0 max-w-[180px]">
                      <span className="truncate font-medium text-[11px] leading-tight">{doc.name}</span>
                      <span className="text-[9px] text-muted-foreground leading-tight">
                        {doc.isImage ? "Image • Ready for AI" : `${(doc.size / 1024).toFixed(0)} KB • Ready for AI`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAttachedDocs((prev) => prev.filter((_, i) => i !== idx))}
                      className="ml-0.5 p-0.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-full transition-colors cursor-pointer"
                      title="Remove document"
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <PromptInputTextarea
              ref={ta}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onPaste={(e) => void handlePaste(e)}
              placeholder="Ask, paste a screenshot (Ctrl+V), or say “Rahul, handle the API integration by Friday”…"
              aria-label="Message Askivo AI"
              className="min-h-10 text-xs sm:text-sm py-2 px-3"
            />
            <PromptInputFooter className="justify-between px-2.5 pb-2 pt-0.5 min-w-0">
              {surface === "super_admin" ? (
                <span className="inline-flex h-7 items-center rounded-md bg-[#FAF6EE] border border-[#EAE4D9] px-2 text-[11px] font-medium text-[#008080]">
                  Platform Governance
                </span>
              ) : (
                <Select value={ctx} onValueChange={setCtx}>
                  <SelectTrigger
                    className="h-7 w-auto max-w-[110px] xs:max-w-32 sm:max-w-36 gap-1 border-0 bg-muted/60 hover:bg-muted px-2 text-[11px] shadow-none cursor-pointer truncate"
                    aria-label="Context"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="workspace">Entire workspace</SelectItem>
                    {state.projects.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              <div className="flex items-center gap-0.5 sm:gap-1">
                {/* Circular Token / Quota Usage Indicator */}
                <TokenUsageCircle />

                {/* Spoken Language Dropdown */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7 text-muted-foreground hover:text-foreground"
                      title={`Voice language: ${currentLang.name}`}
                    >
                      <Languages className="size-3.5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-44 text-xs">
                    <DropdownMenuLabel className="text-[11px]">Voice Language</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {SUPPORTED_VOICE_LANGUAGES.map((lang) => (
                      <DropdownMenuItem
                        key={lang.code}
                        onClick={() => setSelectedLanguage(lang.code)}
                        className={cn(
                          "flex items-center justify-between text-xs cursor-pointer",
                          selectedLanguage === lang.code && "font-semibold text-primary",
                        )}
                      >
                        <span>{lang.name}</span>
                        {selectedLanguage === lang.code && <Check className="size-3" />}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>

                {/* Auto-read voice responses toggle */}
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={toggleAutoPlay}
                  className={cn(
                    "size-7 transition-colors",
                    autoPlay
                      ? "text-primary bg-primary/10 hover:bg-primary/20"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  title={
                    autoPlay
                      ? "Spoken replies: ON (click to mute)"
                      : "Spoken replies: OFF (click to enable auto-voice)"
                  }
                >
                  {autoPlay ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
                </Button>

                {/* Upload PDF/Doc/Image */}
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleDocumentUpload}
                  accept=".pdf,.txt,.md,.csv,.json,.png,.jpg,.jpeg,.webp,.svg"
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={isExtractingDoc}
                  onClick={() => fileInputRef.current?.click()}
                  className="size-7"
                  title="Upload PDF or Document for AI Onboarding"
                >
                  {isExtractingDoc ? (
                    <Loader2 className="size-3.5 animate-spin text-primary" />
                  ) : (
                    <Paperclip className="size-3.5" />
                  )}
                </Button>

                {/* Microphone / Voice Input button */}
                <Button
                  type="button"
                  variant={isListening ? "destructive" : "ghost"}
                  size="icon"
                  onClick={toggleListening}
                  className={cn(
                    "size-7 transition-all",
                    isListening &&
                    "animate-pulse ring-2 ring-destructive ring-offset-1 bg-destructive text-destructive-foreground hover:bg-destructive",
                  )}
                  title={
                    isListening ? "Listening... click to stop" : "Speak to Askivo AI (Voice mode)"
                  }
                >
                  {isListening ? <MicOff className="size-3.5" /> : <Mic className="size-3.5" />}
                </Button>

                <PromptInputSubmit
                  status={status}
                  onStop={stop}
                  disabled={!busy && !input.trim() && attachedDocs.length === 0}
                />
              </div>
            </PromptInputFooter>
          </PromptInput>
        </div>
      </div>
    </>
  );
}
