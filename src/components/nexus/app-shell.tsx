import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { formatDistanceToNow } from "date-fns";
import {
  AlertTriangle,
  AudioLines,
  Bell,
  Bot,
  Brain,
  Briefcase,
  Bug,
  Building2,
  Calendar,
  Check,
  ChevronsUpDown,
  FileText,
  FolderKanban,
  GanttChart,
  LayoutGrid,
  LifeBuoy,
  ListChecks,
  Lock,
  Maximize2,
  Menu,
  MessageSquare,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Star,
  StickyNote,
  Clock,
  TrendingUp,
  Users,
  BarChart3,
  LogOut,
  RadioTower,
  ChevronDown,
  Sliders,
  Sparkles,
  Wand2,
  Wrench,
  Zap,
} from "lucide-react";
import askivoMark from "@/assets/askivo-mark.png";
import { useWorkspaceSettings } from "@/lib/workspace-settings-hook";
import { resolveProjectPermissions } from "@/lib/workspace-settings";
import { canMemberAccessRoute } from "@/lib/entitlements";
import { revokeSupportAccessFn } from "@/lib/saas.functions";
import {
  CompanySupportDialog,
  CreateSelfServeWorkspaceDialog,
} from "./support-tickets-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ROLE_LABEL } from "@/lib/permissions";
import { useActions, useStore } from "@/lib/store";
import { memberById } from "@/lib/selectors";
import { MemberAvatar, colorClass } from "./bits";
import { AiPanel } from "./ai-panel";
import { TaskDrawer } from "./task-drawer";
import { CreateProjectDialog, CreateTaskDialog } from "./dialogs";
import { AiConfigHeaderButton, AiConfigDialog } from "./ai-config-dialog";
import { VoiceAgent } from "./voice-agent";
import { useUserAiConfig } from "@/lib/ai/user-ai-config";
import { cn } from "@/lib/utils";

const NAV_ICONS: Record<string, any> = {
  LayoutGrid,
  Bot,
  ListChecks,
  FolderKanban,
  Briefcase,
  Bug,
  RadioTower: Bug,
  Users,
  Calendar,
  GanttChart,
  BarChart3,
  FileText,
  StickyNote,
  Bell,
  Settings,
  Sliders,
};

const DEFAULT_NAV = [
  { to: "/", label: "Overview", icon: LayoutGrid },
  { to: "/ai", label: "AI Assistant", icon: Bot },
  { to: "/tasks", label: "My Tasks", icon: ListChecks },
  { to: "/projects", label: "Projects", icon: FolderKanban },
  { to: "/sales", label: "Sales CRM", icon: Briefcase },
  { to: "/testing", label: "Testing", icon: Bug },
  { to: "/team", label: "Team", icon: Users },
  { to: "/calendar", label: "Calendar", icon: Calendar },
  { to: "/timeline", label: "Timeline", icon: GanttChart },
  { to: "/reports", label: "Reports & Analytics", icon: BarChart3 },
  { to: "/documents", label: "Documents", icon: FileText },
  { to: "/notes", label: "Notes", icon: StickyNote },
  { to: "/notifications", label: "Notifications", icon: Bell },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;

function isDarkColor(hex?: string): boolean {
  if (!hex || !hex.startsWith("#") || (hex.length !== 7 && hex.length !== 4)) return false;
  let r = 0, g = 0, b = 0;
  if (hex.length === 7) {
    r = parseInt(hex.slice(1, 3), 16);
    g = parseInt(hex.slice(3, 5), 16);
    b = parseInt(hex.slice(5, 7), 16);
  } else {
    r = parseInt((hex[1] || "0") + (hex[1] || "0"), 16);
    g = parseInt((hex[2] || "0") + (hex[2] || "0"), 16);
    b = parseInt((hex[3] || "0") + (hex[3] || "0"), 16);
  }
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return luma < 128;
}

function SidebarNav({
  collapsed,
  onToggleCollapse,
  onNavigate,
  onSearch,
  onOpenSupport,
  onOpenCreateWorkspace,
}: {
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
  onSearch?: () => void;
  onOpenSupport?: () => void;
  onOpenCreateWorkspace?: () => void;
}) {
  const { state, ui } = useStore();
  const { settings, getVisibleNavigation } = useWorkspaceSettings();
  const path = useRouterState({ select: (r) => r.location.pathname });
  const me = memberById(state, state.meId);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const isDarkSidebar = isDarkColor(settings.branding.sidebarBackgroundColor);
  const signOut = async () => {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", search: { redirect: undefined }, replace: true });
  };
  const unread = state.notifications.filter((n) => !n.read).length;
  const favs = state.projects.slice(0, 3);
  const recent = state.projects.slice(3, 6);
  const isActive = (to: string) => (to === "/" ? path === "/" : path.startsWith(to));
  const workspaces = state?.workspaces ?? [];
  const activeWs = state?.activeWorkspace;
  const displayWorkspaceTitle =
    activeWs?.companyName || settings.branding.name || "Askivo Workspace";
  const displayWorkspaceSubtitle =
    activeWs?.workspaceName || settings.branding.description || "Workspace";
  const canCreateWorkspace = Boolean(
    state?.platformSettings?.policies?.allowSelfServeWorkspaces || state?.platformRole,
  );
  const isPlatformStaff =
    state?.platformRole === "super_admin" || state?.platformRole === "support_admin";

  const renderWorkspaceMenuContent = (side?: "right" | "bottom") => (
    <DropdownMenuContent
      side={side}
      align="start"
      className="w-64 bg-[#FAF8F5] border border-[#E8E3D8] shadow-lg rounded-xl p-1"
    >
      <DropdownMenuLabel className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] px-2.5 py-1.5">
        Your Workspaces
      </DropdownMenuLabel>
      {workspaces.length > 0 ? (
        workspaces.map((ws) => {
          const isCurrent = ws.workspaceId === state?.workspaceId;
          return (
            <DropdownMenuItem
              key={ws.workspaceId}
              className={cn(
                "flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 cursor-pointer",
                isCurrent && "bg-white font-semibold shadow-2xs",
              )}
              onClick={() => {
                if (!isCurrent) {
                  void ui?.switchWorkspace?.(ws.workspaceId);
                }
                onNavigate?.();
              }}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-[#171717]">
                  {ws.companyName || ws.workspaceName}
                </p>
                <p className="truncate text-[10px] text-[#6B7280]">
                  {ROLE_LABEL[ws.role] || ws.role}
                  {ws.status !== "active" ? ` · ${ws.status}` : ""}
                </p>
              </div>
              {isCurrent && <Check className="size-3.5 text-[#008080] shrink-0" />}
            </DropdownMenuItem>
          );
        })
      ) : (
        <DropdownMenuItem className="flex items-center justify-between px-2.5 py-2">
          <span className="truncate text-xs font-medium">{displayWorkspaceTitle}</span>
          <Check className="size-3.5 text-[#008080]" />
        </DropdownMenuItem>
      )}

      {canCreateWorkspace && (
        <>
          <DropdownMenuSeparator className="bg-[#E8E3D8]" />
          <DropdownMenuItem
            className="cursor-pointer rounded-lg text-xs font-medium text-[#008080]"
            onClick={() => {
              onOpenCreateWorkspace?.();
              onNavigate?.();
            }}
          >
            <Plus className="size-3.5 mr-2" />
            Create workspace
          </DropdownMenuItem>
        </>
      )}

      {isPlatformStaff && (
        <>
          <DropdownMenuSeparator className="bg-[#E8E3D8]" />
          <DropdownMenuItem asChild className="cursor-pointer rounded-lg text-xs font-semibold text-[#008080]">
            <Link to="/super-admin" onClick={onNavigate}>
              <ShieldCheck className="size-3.5 mr-2 text-[#008080]" />
              Platform Super Admin
            </Link>
          </DropdownMenuItem>
        </>
      )}
    </DropdownMenuContent>
  );

  const visibleNav = useMemo(() => {
    const raw = getVisibleNavigation(state.myRole || "member", state.meId);
    const mapped = raw.map((item) => ({
      to: item.path,
      label: item.label,
      icon: NAV_ICONS[item.icon] || LayoutGrid,
    }));
    // Include Customize Workspace for Admins
    if (state.myRole === "admin") {
      const settingsIndex = mapped.findIndex((m) => m.to === "/settings");
      const customizeItem = {
        to: "/customize",
        label: "Customize Workspace",
        icon: Sliders,
      };
      if (settingsIndex >= 0) {
        mapped.splice(settingsIndex, 0, customizeItem);
      } else {
        mapped.push(customizeItem);
      }
    }
    return mapped;
  }, [getVisibleNavigation, state.myRole, state.meId]);

  const [favsOpen, setFavsOpen] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("askivo_sidebar_favs_open");
      return saved !== null ? saved === "true" : true;
    }
    return true;
  });
  const [recentOpen, setRecentOpen] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("askivo_sidebar_recent_open");
      return saved !== null ? saved === "true" : true;
    }
    return true;
  });

  const toggleFavs = () => {
    setFavsOpen((prev) => {
      const next = !prev;
      localStorage.setItem("askivo_sidebar_favs_open", String(next));
      return next;
    });
  };

  const toggleRecent = () => {
    setRecentOpen((prev) => {
      const next = !prev;
      localStorage.setItem("askivo_sidebar_recent_open", String(next));
      return next;
    });
  };

  return (
    <div
      className={cn(
        "flex h-full flex-col select-none touch-none",
        !settings.branding.sidebarBackgroundColor || settings.branding.sidebarBackgroundColor === "#FAF6EE"
          ? "bg-gradient-to-b from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]"
          : "",
      )}
      style={{
        backgroundColor:
          settings.branding.sidebarBackgroundColor && settings.branding.sidebarBackgroundColor !== "#FAF6EE"
            ? settings.branding.sidebarBackgroundColor
            : undefined,
      }}
    >
      {/* Workspace Branding / Switcher & Minimize Toggle */}
      <div
        className={cn(
          "flex items-center px-3 pb-2 pt-3",
          collapsed ? "flex-col items-center gap-1.5 px-2 pb-2 pt-2.5" : "justify-between gap-1.5",
        )}
      >
        {collapsed ? (
          <>
            <DropdownMenu>
              <DropdownMenuTrigger
                className="flex size-9 items-center justify-center rounded-xl p-1 hover:bg-white/80 transition-all cursor-pointer border border-transparent hover:border-[#E9E4DC] hover:shadow-2xs shrink-0"
                title={displayWorkspaceTitle}
              >
                <img
                  src={settings.branding.logoUrl || activeWs?.logoUrl || askivoMark}
                  alt={displayWorkspaceTitle}
                  className="size-7 rounded-lg object-contain"
                />
              </DropdownMenuTrigger>
              {renderWorkspaceMenuContent("right")}
            </DropdownMenu>

            {onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                className="flex size-9 items-center justify-center rounded-xl text-[#666666] hover:text-[#111111] bg-white/70 hover:bg-white border border-[#E9E4DC] shadow-2xs transition-all cursor-pointer shrink-0"
                title="Expand sidebar"
                aria-label="Expand sidebar"
              >
                <PanelLeftOpen className="size-4" />
              </button>
            )}
          </>
        ) : (
          <>
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  "flex min-w-0 flex-1 items-center gap-2 rounded-xl p-1.5 text-left transition-colors cursor-pointer",
                  isDarkSidebar ? "hover:bg-white/10" : "hover:bg-[#EFECE5]",
                )}
              >
                <img
                  src={settings.branding.logoUrl || activeWs?.logoUrl || askivoMark}
                  alt={displayWorkspaceTitle}
                  className="size-7 rounded-lg object-contain shrink-0"
                />
                <span className="min-w-0 flex-1 whitespace-nowrap overflow-hidden">
                  <span
                    className={cn(
                      "block text-sm font-bold tracking-tight whitespace-nowrap truncate",
                      isDarkSidebar ? "text-white" : "text-[#111111]",
                    )}
                  >
                    {displayWorkspaceTitle}
                  </span>
                  <span
                    className={cn(
                      "block truncate text-[11px] whitespace-nowrap",
                      isDarkSidebar ? "text-white/70" : "text-[#777777]",
                    )}
                  >
                    {displayWorkspaceSubtitle}
                  </span>
                </span>
                <ChevronsUpDown
                  className={cn("size-3.5 shrink-0", isDarkSidebar ? "text-white/60" : "text-[#888888]")}
                />
              </DropdownMenuTrigger>
              {renderWorkspaceMenuContent("bottom")}
            </DropdownMenu>

            {onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                className={cn(
                  "flex size-8 items-center justify-center rounded-xl transition-colors cursor-pointer shrink-0 ml-1",
                  isDarkSidebar
                    ? "text-white/70 hover:text-white hover:bg-white/15"
                    : "text-[#777777] hover:text-[#111111] hover:bg-[#EFECE5]",
                )}
                title="Minimize sidebar"
                aria-label="Minimize sidebar"
              >
                <PanelLeftClose className="size-4" />
              </button>
            )}
          </>
        )}
      </div>

      {/* "+ New" Action Button */}
      <div className={cn("px-3 pb-2", collapsed && "px-0 flex justify-center")}>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="sm"
              style={{
                backgroundColor:
                  settings.branding.buttonColor &&
                    settings.branding.buttonColor !== "#008080" &&
                    settings.branding.buttonColor !== "#111111"
                    ? settings.branding.buttonColor
                    : undefined,
                borderRadius:
                  settings.branding.buttonRadius === "full"
                    ? "9999px"
                    : settings.branding.buttonRadius === "xl"
                      ? "1rem"
                      : undefined,
              }}
              className={cn(
                "bg-[#111111] text-white hover:bg-[#222222] text-xs font-medium h-9 rounded-xl cursor-pointer shadow-2xs shrink-0 transition-all",
                collapsed ? "size-9 p-0 flex items-center justify-center" : "w-full gap-2",
              )}
              aria-label="New"
              title={collapsed ? "New (Task, Project, Document...)" : undefined}
            >
              <Plus className="size-4 shrink-0" />
              {!collapsed && <span className="whitespace-nowrap truncate">New</span>}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48 bg-white border border-[#E9E4DC] rounded-xl shadow-md p-1">
            <DropdownMenuItem onClick={() => ui.setCreateTaskOpen({})}>
              <ListChecks className="size-4 mr-2" />
              New task
            </DropdownMenuItem>
            {resolveProjectPermissions(settings, state.myRole, state.meId).create && (
              <DropdownMenuItem onClick={() => ui.setCreateProjectOpen(true)}>
                <FolderKanban className="size-4 mr-2" />
                New project
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              onClick={() => void navigate({ to: "/notes", search: { create: true } })}
            >
              <StickyNote className="size-4 mr-2" />
              New note
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => void navigate({ to: "/documents", search: { action: "new" } })}
            >
              <FileText className="size-4 mr-2" />
              New document
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Search Bar beneath "+ New" button */}
      <div className={cn("px-3 pb-2", collapsed && "px-0 flex justify-center")}>
        <button
          type="button"
          onClick={() => {
            onNavigate?.();
            onSearch?.();
          }}
          className={cn(
            "flex h-9 items-center rounded-xl border text-xs shadow-2xs transition-all cursor-pointer group shrink-0",
            isDarkSidebar
              ? "border-white/15 bg-white/10 text-white/70 hover:bg-white/15 hover:text-white"
              : "border-[#E9E4DC] bg-white hover:bg-[#FAF8F5] text-muted-foreground",
            collapsed ? "size-9 p-0 justify-center" : "w-full px-3 gap-2",
          )}
          title={collapsed ? "Search projects, tasks, people… (⌘K)" : undefined}
          aria-label="Search projects, tasks, people"
        >
          <Search
            className={cn(
              "size-3.5 shrink-0 transition-colors",
              isDarkSidebar
                ? "text-white/60 group-hover:text-white"
                : "text-[#777777] group-hover:text-[#111111]",
            )}
          />
          {!collapsed && (
            <>
              <span
                className={cn(
                  "flex-1 text-left font-normal truncate text-[11px] transition-colors whitespace-nowrap",
                  isDarkSidebar
                    ? "text-white/70 group-hover:text-white"
                    : "text-[#666666] group-hover:text-[#111111]",
                )}
              >
                Search projects, tasks…
              </span>
              <kbd
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[9px] font-medium whitespace-nowrap shrink-0",
                  isDarkSidebar
                    ? "border-white/15 bg-white/10 text-white/70"
                    : "border-[#E9E4DC] bg-[#FAF8F5] text-[#777777]",
                )}
              >
                ⌘K
              </kbd>
            </>
          )}
        </button>
      </div>

      {/* Rail Mode Subtle Divider */}
      {collapsed && (
        <div
          className={cn(
            "w-8 h-px mx-auto mb-2 shrink-0",
            isDarkSidebar ? "bg-white/15" : "bg-[#E8E3D8]",
          )}
        />
      )}

      {/* Main Nav Items */}
      <nav
        className="flex-1 space-y-1 overflow-y-auto px-2 pb-3 no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
        aria-label="Main"
      >
        {visibleNav.map((n) => {
          const active = isActive(n.to);
          return (
            <Link
              key={n.to}
              to={n.to}
              onClick={onNavigate}
              title={collapsed ? n.label : undefined}
              className={cn(
                "relative flex h-9 items-center rounded-xl text-xs transition-colors shrink-0",
                active
                  ? isDarkSidebar
                    ? "bg-white/20 font-semibold text-white shadow-2xs border border-white/20"
                    : "bg-white font-semibold text-[#111111] shadow-2xs border border-[#E9E4DC]"
                  : isDarkSidebar
                    ? "text-white/75 hover:bg-white/10 hover:text-white"
                    : "text-[#6B7280] hover:bg-white/70 hover:text-[#111111]",
                collapsed ? "size-9 mx-auto justify-center p-0" : "w-full px-2.5 gap-2.5",
              )}
            >
              <n.icon
                className={cn(
                  "size-4 shrink-0",
                  active
                    ? isDarkSidebar
                      ? "text-white"
                      : "text-[#111111]"
                    : isDarkSidebar
                      ? "text-white/70"
                      : "text-[#777777]",
                )}
              />
              {!collapsed && (
                <span className="flex-1 truncate whitespace-nowrap text-xs">{n.label}</span>
              )}
              {!collapsed && n.to === "/notifications" && unread > 0 && (
                <span className="rounded-full bg-emerald-600 px-1.5 text-[10px] font-semibold text-white whitespace-nowrap shrink-0">
                  {unread}
                </span>
              )}
              {collapsed && n.to === "/notifications" && unread > 0 && (
                <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-emerald-600" />
              )}
            </Link>
          );
        })}

        {/* Favorites Drawer */}
        {!collapsed && favs.length > 0 && (
          <Collapsible open={favsOpen} onOpenChange={toggleFavs} className="pt-3">
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className={cn(
                  "group flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wider transition-colors cursor-pointer select-none",
                  isDarkSidebar
                    ? "text-white/70 hover:bg-white/10 hover:text-white"
                    : "text-[#777777] hover:bg-[#EFECE5] hover:text-[#111111]",
                )}
              >
                <span className="flex items-center gap-1.5">
                  <Star className="size-3 text-[#888888] group-hover:text-amber-500 transition-colors" />
                  <span>Favorites</span>
                  <span
                    className={cn(
                      "ml-1 rounded-full px-1.5 py-0.2 text-[9px] font-bold",
                      isDarkSidebar
                        ? "bg-white/20 text-white"
                        : "bg-[#E5E0D5] text-[#666666]",
                    )}
                  >
                    {favs.length}
                  </span>
                </span>
                <ChevronDown
                  className={cn(
                    "size-3.5 text-[#888888] transition-transform duration-200",
                    !favsOpen && "-rotate-90",
                  )}
                />
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-0.5 pt-0.5 overflow-hidden transition-all">
              {favs.map((p) => (
                <Link
                  key={p.id}
                  to="/projects/$projectId"
                  params={{ projectId: p.id }}
                  onClick={onNavigate}
                  className={cn(
                    "flex items-center gap-2.5 rounded-xl pl-5 pr-2.5 py-1.5 text-xs transition-colors",
                    path === `/projects/${p.id}`
                      ? isDarkSidebar
                        ? "bg-white/20 font-semibold text-white shadow-2xs border border-white/20"
                        : "bg-[#FFFFFF] font-semibold text-[#171717] shadow-2xs border border-[#E9E4DC]"
                      : isDarkSidebar
                        ? "text-white/75 hover:bg-white/10 hover:text-white"
                        : "text-[#6B7280] hover:bg-[#FFFFFF]/70 hover:text-[#171717]",
                  )}
                >
                  <span className={cn("size-2 rounded-full shrink-0", colorClass(p.color))} />
                  <span className="truncate">{p.name}</span>
                </Link>
              ))}
            </CollapsibleContent>
          </Collapsible>
        )}

        {/* Recent Projects Drawer */}
        {!collapsed && recent.length > 0 && (
          <Collapsible open={recentOpen} onOpenChange={toggleRecent} className="pt-2">
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className={cn(
                  "group flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wider transition-colors cursor-pointer select-none",
                  isDarkSidebar
                    ? "text-white/70 hover:bg-white/10 hover:text-white"
                    : "text-[#777777] hover:bg-[#EFECE5] hover:text-[#111111]",
                )}
              >
                <span className="flex items-center gap-1.5">
                  <Clock className="size-3 text-[#888888] group-hover:text-primary transition-colors" />
                  <span>Recent Projects</span>
                  <span
                    className={cn(
                      "ml-1 rounded-full px-1.5 py-0.2 text-[9px] font-bold",
                      isDarkSidebar
                        ? "bg-white/20 text-white"
                        : "bg-[#E5E0D5] text-[#666666]",
                    )}
                  >
                    {recent.length}
                  </span>
                </span>
                <ChevronDown
                  className={cn(
                    "size-3.5 text-[#888888] transition-transform duration-200",
                    !recentOpen && "-rotate-90",
                  )}
                />
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-0.5 pt-0.5 overflow-hidden transition-all">
              {recent.map((p) => (
                <Link
                  key={p.id}
                  to="/projects/$projectId"
                  params={{ projectId: p.id }}
                  onClick={onNavigate}
                  className={cn(
                    "flex items-center gap-2.5 rounded-xl pl-5 pr-2.5 py-1.5 text-xs transition-colors",
                    path === `/projects/${p.id}`
                      ? isDarkSidebar
                        ? "bg-white/20 font-semibold text-white shadow-2xs border border-white/20"
                        : "bg-[#FFFFFF] font-semibold text-[#171717] shadow-2xs border border-[#E9E4DC]"
                      : isDarkSidebar
                        ? "text-white/75 hover:bg-white/10 hover:text-white"
                        : "text-[#6B7280] hover:bg-[#FFFFFF]/70 hover:text-[#171717]",
                  )}
                >
                  <span className={cn("size-2 rounded-full shrink-0", colorClass(p.color))} />
                  <span className="truncate">{p.name}</span>
                </Link>
              ))}
            </CollapsibleContent>
          </Collapsible>
        )}

        {/* Collapsed Compact Mode Drawers */}
        {collapsed && favs.length > 0 && (
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="flex size-9 mx-auto items-center justify-center rounded-xl text-[#777777] hover:bg-white/80 hover:text-[#111111] transition-all cursor-pointer mt-1"
                title={`Favorites (${favs.length})`}
                aria-label="Favorites drawer"
              >
                <Star className="size-4 shrink-0" />
              </button>
            </PopoverTrigger>
            <PopoverContent side="right" align="start" className="w-56 p-1.5 bg-[#FAF8F5] border-[#E8E3D8]">
              <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#888888] flex items-center gap-1.5">
                <Star className="size-3 text-amber-500" />
                <span>Favorites</span>
              </p>
              {favs.map((p) => (
                <Link
                  key={p.id}
                  to="/projects/$projectId"
                  params={{ projectId: p.id }}
                  onClick={onNavigate}
                  className={cn(
                    "flex items-center gap-2 rounded-md px-2 py-1.5 text-xs transition-colors",
                    path === `/projects/${p.id}`
                      ? "bg-[#EAE5D9] font-semibold text-[#111111]"
                      : "text-[#666666] hover:bg-[#F2EFE9] hover:text-[#111111]",
                  )}
                >
                  <span className={cn("size-2 rounded-full shrink-0", colorClass(p.color))} />
                  <span className="truncate">{p.name}</span>
                </Link>
              ))}
            </PopoverContent>
          </Popover>
        )}

        {collapsed && recent.length > 0 && (
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="flex size-9 mx-auto items-center justify-center rounded-xl text-[#777777] hover:bg-white/80 hover:text-[#111111] transition-all cursor-pointer mt-0.5"
                title={`Recent Projects (${recent.length})`}
                aria-label="Recent projects drawer"
              >
                <Clock className="size-4 shrink-0" />
              </button>
            </PopoverTrigger>
            <PopoverContent side="right" align="start" className="w-56 p-1.5 bg-[#FAF8F5] border-[#E8E3D8]">
              <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#888888] flex items-center gap-1.5">
                <Clock className="size-3 text-primary" />
                <span>Recent Projects</span>
              </p>
              {recent.map((p) => (
                <Link
                  key={p.id}
                  to="/projects/$projectId"
                  params={{ projectId: p.id }}
                  onClick={onNavigate}
                  className={cn(
                    "flex items-center gap-2 rounded-md px-2 py-1.5 text-xs transition-colors",
                    path === `/projects/${p.id}`
                      ? "bg-[#EAE5D9] font-semibold text-[#111111]"
                      : "text-[#666666] hover:bg-[#F2EFE9] hover:text-[#111111]",
                  )}
                >
                  <span className={cn("size-2 rounded-full shrink-0", colorClass(p.color))} />
                  <span className="truncate">{p.name}</span>
                </Link>
              ))}
            </PopoverContent>
          </Popover>
        )}
      </nav>

      {/* User Profile Footer */}
      <div
        className={cn(
          "border-t p-2 shrink-0 transition-colors",
          isDarkSidebar ? "border-white/10" : "border-[#E8E3D8]",
        )}
      >
        <DropdownMenu>
          <DropdownMenuTrigger
            className={cn(
              "flex items-center rounded-xl transition-colors cursor-pointer",
              isDarkSidebar
                ? "hover:bg-white/10 text-white"
                : "hover:bg-[#EFECE5] text-[#111111]",
              collapsed ? "size-9 mx-auto justify-center p-0" : "w-full gap-2.5 p-1.5 text-left",
            )}
            title={collapsed ? `${me?.name || "User"} (${me?.role || "Member"})` : undefined}
          >
            <MemberAvatar member={me} size="sm" />
            {!collapsed && (
              <>
                <span className="min-w-0 flex-1 whitespace-nowrap overflow-hidden">
                  <span
                    className={cn(
                      "block truncate text-xs font-semibold whitespace-nowrap",
                      isDarkSidebar ? "text-white" : "text-[#111111]",
                    )}
                  >
                    {me?.name}
                  </span>
                  <span
                    className={cn(
                      "block truncate text-[11px] whitespace-nowrap",
                      isDarkSidebar ? "text-white/70" : "text-[#777777]",
                    )}
                  >
                    {me?.role} · {state.myRole ? ROLE_LABEL[state.myRole] : "Member"}
                  </span>
                </span>
                <ChevronsUpDown
                  className={cn(
                    "size-3.5 shrink-0",
                    isDarkSidebar ? "text-white/70" : "text-[#888888]",
                  )}
                />
              </>
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56 bg-[#FAF8F5] border border-[#E8E3D8]">
            {isPlatformStaff && (
              <DropdownMenuItem asChild>
                <Link to="/super-admin" onClick={onNavigate}>
                  <ShieldCheck className="size-4 mr-2 text-[#008080]" />
                  Platform Super Admin
                </Link>
              </DropdownMenuItem>
            )}
            {state.myRole === "admin" && (
              <DropdownMenuItem asChild>
                <Link to="/customize" onClick={onNavigate}>
                  <Sliders className="size-4 mr-2 text-[#008080]" />
                  Customize Workspace
                </Link>
              </DropdownMenuItem>
            )}
            {state.myRole === "admin" && onOpenSupport && (
              <DropdownMenuItem
                onClick={() => {
                  onOpenSupport();
                  onNavigate?.();
                }}
              >
                <LifeBuoy className="size-4 mr-2 text-[#008080]" />
                Platform Support
              </DropdownMenuItem>
            )}
            <DropdownMenuItem asChild>
              <Link to="/settings" search={{ tab: undefined }} onClick={onNavigate}>
                <Settings className="size-4 mr-2" />
                Settings
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator className="bg-[#E8E3D8]" />
            <DropdownMenuItem onClick={() => void signOut()}>
              <LogOut className="size-4 mr-2" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

export function GlobalSearch({ open, setOpen }: { open: boolean; setOpen: (v: boolean) => void }) {
  const { state, ui } = useStore();
  const navigate = useNavigate();
  const go = (fn: () => void) => {
    setOpen(false);
    fn();
  };
  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Search projects, tasks, people, docs…" />
      <CommandList>
        <CommandEmpty>No results.</CommandEmpty>
        {state.myRole === "admin" && (
          <CommandGroup heading="Administration">
            <CommandItem
              value="customize workspace settings branding permissions navigation dashboard control center"
              onSelect={() => go(() => navigate({ to: "/customize" }))}
            >
              <Sliders className="size-4 mr-2 text-[#008080]" />
              Customize Workspace
            </CommandItem>
          </CommandGroup>
        )}
        <CommandGroup heading="Projects">
          {state.projects.map((p) => (
            <CommandItem
              key={p.id}
              value={`project ${p.name}`}
              onSelect={() =>
                go(() => navigate({ to: "/projects/$projectId", params: { projectId: p.id } }))
              }
            >
              <span className={cn("size-2 rounded-sm", colorClass(p.color))} />
              {p.name}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Tasks">
          {state.tasks.map((t) => (
            <CommandItem
              key={t.id}
              value={`task ${t.title}`}
              onSelect={() => go(() => ui.setOpenTaskId(t.id))}
            >
              <ListChecks className="size-4" />
              {t.title}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="People">
          {state.members.map((m) => (
            <CommandItem
              key={m.id}
              value={`person ${m.name}`}
              onSelect={() => go(() => navigate({ to: "/team" }))}
            >
              <MemberAvatar member={m} size="xs" />
              {m.name}
              <span className="ml-auto text-xs text-muted-foreground">{m.role}</span>
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Documents">
          {state.docs.map((d) => (
            <CommandItem
              key={d.id}
              value={`doc ${d.title} ${d.fileName ?? ""}`}
              onSelect={() => go(() => navigate({ to: "/documents", search: { docId: d.id } }))}
            >
              <FileText className="size-4" />
              {d.title}
            </CommandItem>
          ))}
        </CommandGroup>
        {state.crmDeals.length > 0 && (
          <CommandGroup heading="Sales Deals">
            {state.crmDeals.map((d) => (
              <CommandItem
                key={d.id}
                value={`deal ${d.title}`}
                onSelect={() => go(() => navigate({ to: "/sales/pipeline" }))}
              >
                <TrendingUp className="size-4" />
                {d.title}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {state.crmCompanies.length > 0 && (
          <CommandGroup heading="CRM Companies">
            {state.crmCompanies.map((c) => (
              <CommandItem
                key={c.id}
                value={`company ${c.name} ${c.industry}`}
                onSelect={() => go(() => navigate({ to: "/sales/companies" }))}
              >
                <Building2 className="size-4" />
                {c.name}
                <span className="ml-auto text-xs text-muted-foreground">{c.industry}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {state.notes.length > 0 && (
          <CommandGroup heading="Private Notes">
            {state.notes
              .filter((n) => !state.userId || !n.userId || n.userId === state.userId)
              .map((n) => (
                <CommandItem
                  key={n.id}
                  value={`note ${n.title} ${n.folder} ${n.tags.join(" ")}`}
                  onSelect={() => go(() => navigate({ to: "/notes", search: { noteId: n.id } }))}
                >
                  <StickyNote className="size-4" />
                  {n.title || "Untitled note"}
                  <span className="ml-auto text-xs text-muted-foreground">{n.folder}</span>
                </CommandItem>
              ))}
          </CommandGroup>
        )}
        {state.crmContacts.length > 0 && (
          <CommandGroup heading="CRM Contacts">
            {state.crmContacts.map((c) => (
              <CommandItem
                key={c.id}
                value={`contact ${c.name} ${c.email}`}
                onSelect={() => go(() => navigate({ to: "/sales/contacts" }))}
              >
                <Users className="size-4" />
                {c.name}
                {c.designation && (
                  <span className="ml-auto text-xs text-muted-foreground">{c.designation}</span>
                )}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}

export function NotificationBell() {
  const { state } = useStore();
  const { readNotification, readAll } = useActions();
  const unread = state.notifications.filter((n) => !n.read).length;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          className="relative size-9"
          aria-label={`Notifications, ${unread} unread`}
        >
          <Bell className="size-4" />
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-primary text-[9px] font-bold text-primary-foreground">
              {unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-sm font-semibold">Notifications</span>
          <button className="text-xs text-primary hover:underline" onClick={readAll}>
            Mark all read
          </button>
        </div>
        <div className="max-h-80 overflow-y-auto">
          {state.notifications.map((n) => (
            <button
              key={n.id}
              onClick={() => readNotification(n.id)}
              className="flex w-full gap-2.5 border-b px-3 py-2.5 text-left last:border-0 hover:bg-muted/50"
            >
              <span
                className={cn(
                  "mt-1.5 size-1.5 shrink-0 rounded-full",
                  n.read ? "bg-transparent" : "bg-primary",
                )}
              />
              <span>
                <span className={cn("block text-xs", !n.read && "font-medium")}>{n.text}</span>
                <span className="text-[11px] text-muted-foreground">
                  {formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}
                </span>
              </span>
            </button>
          ))}
        </div>
        <Link
          to="/notifications"
          className="block border-t px-3 py-2 text-center text-xs text-muted-foreground hover:text-foreground"
        >
          View all
        </Link>
      </PopoverContent>
    </Popover>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { state, ui, refresh } = useStore();
  const { settings } = useWorkspaceSettings();
  const { isConnected: isAiConnected } = useUserAiConfig();
  const navigate = useNavigate();
  const revokeSupport = useServerFn(revokeSupportAccessFn);
  const [mobileAi, setMobileAi] = useState(false);
  const [search, setSearch] = useState(false);
  const [voice, setVoice] = useState(false);
  const [wide, setWide] = useState(true);
  const [supportOpen, setSupportOpen] = useState(false);
  const [createWsOpen, setCreateWsOpen] = useState(false);
  const [setupDismissed, setSetupDismissed] = useState(false);
  const [revokingSupport, setRevokingSupport] = useState(false);

  // Collapsible Left Navigation Sidebar (slim icon rail mode)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("askivo_sidebar_collapsed");
      return saved !== null ? saved === "true" : false;
    }
    return false;
  });

  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem("askivo_sidebar_collapsed", String(next));
        } catch {
          // ignore
        }
      }
      return next;
    });
  };

  // Resizable AI Assistant dock width
  const [aiDockWidth, setAiDockWidth] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("nexus_ai_dock_width");
      if (saved) {
        const parsed = parseInt(saved, 10);
        if (!isNaN(parsed) && parsed >= 320 && parsed <= 800) return parsed;
      }
    }
    return 380;
  });
  const [isResizingAi, setIsResizingAi] = useState(false);
  const resizeStartXRef = useRef(0);
  const resizeStartWidthRef = useRef(380);

  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("nexus_ai_dock_width", String(aiDockWidth));
      } catch {
        // ignore
      }
    }
  }, [aiDockWidth]);

  useEffect(() => {
    if (!isResizingAi) return;

    const onPointerMove = (e: PointerEvent | MouseEvent | TouchEvent) => {
      let clientX: number | null = null;
      if ("clientX" in e && typeof e.clientX === "number") {
        clientX = e.clientX;
      } else if ("touches" in e && e.touches?.[0]) {
        clientX = e.touches[0].clientX;
      }
      if (clientX === null) return;

      const delta = resizeStartXRef.current - clientX;
      const maxW =
        typeof window !== "undefined"
          ? Math.max(450, Math.min(850, window.innerWidth - 480))
          : 800;
      const newWidth = Math.min(maxW, Math.max(320, resizeStartWidthRef.current + delta));
      setAiDockWidth(newWidth);
    };

    const onPointerUp = () => {
      setIsResizingAi(false);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("mousemove", onPointerMove);
    window.addEventListener("mouseup", onPointerUp);
    window.addEventListener("touchmove", onPointerMove, { passive: false });
    window.addEventListener("touchend", onPointerUp);
    window.addEventListener("touchcancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("mousemove", onPointerMove);
      window.removeEventListener("mouseup", onPointerUp);
      window.removeEventListener("touchmove", onPointerMove);
      window.removeEventListener("touchend", onPointerUp);
      window.removeEventListener("touchcancel", onPointerUp);
    };
  }, [isResizingAi]);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1280px)");
    const f = () => setWide(mq.matches);
    f();
    mq.addEventListener("change", f);
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch((s) => !s);
      }
    };
    window.addEventListener("keydown", k);
    return () => {
      mq.removeEventListener("change", f);
      window.removeEventListener("keydown", k);
    };
  }, []);
  // On narrow screens, AI requests open the drawer
  useEffect(() => {
    if (!wide && ui.aiPrompt) setMobileAi(true);
  }, [ui.aiPrompt, wide]);

  const path = useRouterState({ select: (r) => r.location.pathname });
  const isAiPage = path === "/ai" || path.startsWith("/ai/");

  // When switching from full page AI chat to another page, do not auto-open side AI chat
  const prevPathRef = useRef(path);
  useEffect(() => {
    const wasAi = prevPathRef.current === "/ai" || prevPathRef.current.startsWith("/ai/");
    const isNowOther = path !== "/ai" && !path.startsWith("/ai/");
    if (wasAi && isNowOther) {
      ui.setAiOpen(false);
    }
    prevPathRef.current = path;
  }, [path, ui]);

  const myMemberOverride = settings.permissions?.memberOverrides?.[state.meId];
  const canUseAi =
    settings.ai.enabled !== false &&
    myMemberOverride?.aiAccess !== false &&
    state?.ceiling?.entitlements?.aiAssistant !== false &&
    state?.ceiling?.aiPolicy?.mode !== "disabled";
  const canUseSideAi =
    canUseAi && settings.ai.launcherEnabled !== false && myMemberOverride?.sideAiChat !== false;
  const showAiDock = canUseSideAi && wide && ui.aiOpen && !isAiPage;

  const isWorkspaceBlocked =
    state?.accountStatus === "suspended" ||
    Boolean(state?.platformSettings?.policies?.maintenanceMode && !state?.platformRole) ||
    Boolean(
      state?.loaded &&
        (state?.workspaces?.length ?? 0) === 0 &&
        !path.startsWith("/workspace/"),
    ) ||
    state?.activeWorkspace?.status === "suspended" ||
    state?.activeWorkspace?.status === "archived" ||
    state?.activeWorkspace?.status === "deleted";
  const aiRouteGuard = isAiPage
    ? canMemberAccessRoute({
        pathname: path,
        role: state?.myRole || "member",
        memberId: state?.meId || null,
        settings,
        ceiling: state?.ceiling,
        isSupportAccess: Boolean(state?.supportSession),
      })
    : { allowed: true };

  const launcherIconMap = {
    bot: Bot,
    sparkles: Sparkles,
    message: MessageSquare,
    zap: Zap,
    brain: Brain,
    wand: Wand2,
  } as const;
  const LauncherIcon = launcherIconMap[settings.ai.launcherIcon || "bot"] || Bot;

  return (
    <div className="fixed inset-0 h-screen w-screen overflow-hidden overscroll-none touch-pan-y bg-white dark:bg-background p-0 md:p-3.5 text-[#111111] flex gap-0 md:gap-3.5 select-none">
      {/* 1. Main Dashboard Container (Sidebar + Main Workspace) */}
      <div
        className={cn(
          "flex-1 flex h-full min-w-0 overflow-hidden overscroll-none rounded-none md:rounded-[32px] border-0 md:border md:border-[#DDD7CB] dark:border-border text-[#111111] font-sans antialiased shadow-none md:shadow-[0_14px_45px_-10px_rgba(0,0,0,0.13),0_6px_18px_-2px_rgba(0,0,0,0.06),0_1px_3px_rgba(0,0,0,0.05)]",
          !settings.branding.backgroundColor || settings.branding.backgroundColor === "#FAF6EE"
            ? "bg-gradient-to-b from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]"
            : "",
        )}
        style={{
          backgroundColor:
            settings.branding.backgroundColor && settings.branding.backgroundColor !== "#FAF6EE"
              ? settings.branding.backgroundColor
              : undefined,
        }}
      >
        {/* Persistent Sidebar (Desktop) */}
        <aside
          className={cn(
            "hidden md:flex flex-col h-full overflow-hidden overscroll-none border-[#E9E4DC] dark:border-border transition-[width] duration-300 ease-[cubic-bezier(0.2,0,0,1)] z-20 shrink-0 select-none",
            settings.layout?.sidebarPosition === "right" ? "order-last border-l" : "border-r",
            !ui.sidebarOpen
              ? "w-0 border-none"
              : sidebarCollapsed
                ? "w-[68px]"
                : settings.layout?.sidebarWidth === "compact"
                  ? "w-[225px]"
                  : settings.layout?.sidebarWidth === "wide"
                    ? "w-[310px]"
                    : "w-[275px]",
            !settings.branding.sidebarBackgroundColor || settings.branding.sidebarBackgroundColor === "#FAF6EE"
              ? "bg-gradient-to-b from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]"
              : "",
          )}
          style={{
            backgroundColor:
              settings.branding.sidebarBackgroundColor && settings.branding.sidebarBackgroundColor !== "#FAF6EE"
                ? settings.branding.sidebarBackgroundColor
                : undefined,
          }}
        >
          <div
            className={cn(
              "h-full flex flex-col shrink-0 overflow-hidden overscroll-none transition-[width] duration-300 ease-[cubic-bezier(0.2,0,0,1)]",
              sidebarCollapsed
                ? "w-[68px]"
                : settings.layout?.sidebarWidth === "compact"
                  ? "w-[225px]"
                  : settings.layout?.sidebarWidth === "wide"
                    ? "w-[310px]"
                    : "w-[275px]",
            )}
          >
            <SidebarNav
              collapsed={sidebarCollapsed}
              onToggleCollapse={toggleSidebarCollapse}
              onSearch={() => setSearch(true)}
              onOpenSupport={() => setSupportOpen(true)}
              onOpenCreateWorkspace={() => setCreateWsOpen(true)}
            />
          </div>
        </aside>

        {/* Mobile Navigation Drawer */}
        <Sheet open={ui.mobileNav} onOpenChange={ui.setMobileNav}>
          <SheetContent
            side="left"
            hideClose
            className={cn(
              "w-[280px] max-w-[80vw] p-0 text-[#111111] border-r border-[#E9E4DC]",
              !settings.branding.sidebarBackgroundColor || settings.branding.sidebarBackgroundColor === "#FAF6EE"
                ? "bg-gradient-to-b from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]"
                : "",
            )}
            style={{
              backgroundColor:
                settings.branding.sidebarBackgroundColor && settings.branding.sidebarBackgroundColor !== "#FAF6EE"
                  ? settings.branding.sidebarBackgroundColor
                  : undefined,
            }}
          >
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <SidebarNav
              onNavigate={() => ui.setMobileNav(false)}
              onOpenSupport={() => setSupportOpen(true)}
              onOpenCreateWorkspace={() => setCreateWsOpen(true)}
              onSearch={() => {
                ui.setMobileNav(false);
                setSearch(true);
              }}
            />
          </SheetContent>
        </Sheet>

        {/* Right-Hand Main Workspace Area */}
        <div className="flex-1 flex flex-col h-full min-w-0 bg-white dark:bg-background relative overflow-hidden overscroll-none">
          {isAiPage && !isWorkspaceBlocked && aiRouteGuard.allowed ? (
            /* AI Assistant Page occupies right content with its WorkspaceHeader and chat canvas */
            children
          ) : (
            /* Regular Workspace Pages */
            <>
              {/* Mobile Top Header: Drawer Trigger + Brand Logo & Name + Quick Actions */}
              <header className="md:hidden flex h-14 shrink-0 items-center justify-between px-3 sm:px-4 z-20 bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7] border-b border-[#E9E4DC] shadow-[0_1px_3px_rgba(0,0,0,0.02)]">
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-10 text-[#171717] hover:text-[#008080] hover:bg-[#EFECE5] rounded-xl cursor-pointer active:scale-95 transition-all shrink-0"
                    aria-label="Open navigation drawer"
                    onClick={() => ui.setMobileNav(true)}
                  >
                    <Menu className="size-6 stroke-[2.2]" />
                  </Button>

                  <Link
                    to="/"
                    className="flex items-center gap-2 select-none group cursor-pointer"
                    aria-label="Askivo home"
                  >
                    <img
                      src={settings.branding.logoUrl || state?.activeWorkspace?.logoUrl || askivoMark}
                      alt={state?.activeWorkspace?.companyName || settings.branding.name || "Askivo logo"}
                      className="size-7 rounded-lg object-contain shadow-2xs group-hover:scale-105 transition-transform shrink-0"
                    />
                    <span className="text-base font-extrabold tracking-tight text-[#171717] truncate max-w-[140px]">
                      {state?.activeWorkspace?.companyName || settings.branding.name || "Askivo"}
                    </span>
                  </Link>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-9 text-[#6B7280] hover:text-[#171717] hover:bg-[#EFECE5] rounded-xl cursor-pointer"
                    aria-label="Search workspace"
                    onClick={() => setSearch(true)}
                  >
                    <Search className="size-4.5" />
                  </Button>
                  <NotificationBell />
                </div>
              </header>

              <main
                className={cn(
                  "flex-1 overflow-y-auto overflow-x-hidden overscroll-contain no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden select-text transition-colors",
                  (!settings.branding.backgroundColor || settings.branding.backgroundColor === "#FAF6EE") &&
                  "bg-white dark:bg-background",
                )}
                style={
                  settings.branding.backgroundColor && settings.branding.backgroundColor !== "#FAF6EE"
                    ? { backgroundColor: settings.branding.backgroundColor }
                    : undefined
                }
              >
                <div
                  className={cn(
                    "@container mx-auto transition-all duration-200",
                    settings.layout?.contentWidth === "compact"
                      ? "max-w-[1024px]"
                      : settings.layout?.contentWidth === "wide"
                        ? "max-w-[1536px]"
                        : settings.layout?.contentWidth === "full"
                          ? "max-w-none"
                          : "max-w-[1280px]",
                    settings.layout?.pageDensity === "compact"
                      ? "py-3"
                      : settings.layout?.pageDensity === "spacious"
                        ? "py-6 sm:py-8"
                        : "py-4 sm:py-6",
                    showAiDock ? "px-3.5 sm:px-5 md:px-6" : "px-3.5 sm:px-6 md:px-8",
                  )}
                >
                  {/* Platform-level & SaaS status banners */}
                  <div className="space-y-2.5 mb-3">
                    {state?.supportSession?.status === "active" && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 shadow-2xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <ShieldAlert className="size-4 text-amber-700 shrink-0" />
                          <div className="min-w-0">
                            <span className="font-bold">Audited Support Access Active</span>
                            <span className="text-amber-800 ml-2">
                              Reason: {state.supportSession.reason} · Expires{" "}
                              {new Date(state.supportSession.expiresAt).toLocaleTimeString()}
                            </span>
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={revokingSupport}
                          className="h-7 rounded-full border-amber-400 bg-white text-amber-900 hover:bg-amber-100 text-[11px]"
                          onClick={async () => {
                            if (!state?.workspaceId) return;
                            setRevokingSupport(true);
                            try {
                              await revokeSupport({
                                data: {
                                  workspaceId: state.workspaceId,
                                  sessionId: state.supportSession?.id,
                                },
                              });
                              toast.success("Support access ended.");
                              await refresh();
                              if (state?.platformRole) {
                                void navigate({ to: "/super-admin" });
                              }
                            } catch (err) {
                              toast.error((err as Error)?.message || "Failed to end support session.");
                            } finally {
                              setRevokingSupport(false);
                            }
                          }}
                        >
                          {revokingSupport ? "Ending…" : "End Support Access"}
                        </Button>
                      </div>
                    )}

                    {state?.platformSettings?.policies?.announcementEnabled &&
                      state?.platformSettings?.policies?.announcementText && (
                        <div
                          className={cn(
                            "rounded-2xl border px-4 py-2 text-xs font-medium flex items-center gap-2",
                            state.platformSettings.policies.announcementTone === "warning"
                              ? "border-amber-200 bg-amber-50 text-amber-900"
                              : state.platformSettings.policies.announcementTone === "teal"
                                ? "border-[#008080]/25 bg-[#008080]/8 text-[#005959]"
                                : "border-[#EAE4D9] bg-[#FAF6EE] text-[#171717]",
                          )}
                        >
                          <RadioTower className="size-3.5 shrink-0" />
                          <span>{state.platformSettings.policies.announcementText}</span>
                        </div>
                      )}

                    {state?.ceiling?.readOnlyDueToSubscription && (
                      <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-900 flex flex-wrap items-center justify-between gap-2">
                        <span>
                          Your workspace subscription has expired or is canceled. Ask your administrator or contact Platform Support to renew.
                        </span>
                        {state.myRole === "admin" && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 rounded-full bg-white text-[11px]"
                            onClick={() => setSupportOpen(true)}
                          >
                            Contact Support
                          </Button>
                        )}
                      </div>
                    )}

                    {state?.multiTenantSetupRequired &&
                      !setupDismissed &&
                      (state?.platformRole || state?.myRole === "admin") && (
                        <div className="rounded-2xl border border-amber-200 bg-[#FAF6EE] px-4 py-2.5 text-xs text-[#4B5563] flex flex-wrap items-center justify-between gap-2">
                          <span>
                            Multi-tenant SaaS database migration is pending. Run{" "}
                            <code className="font-mono text-[#171717]">
                              supabase/migrations/20261130120000_multi_tenant_super_admin.sql
                            </code>{" "}
                            on your Supabase project to activate Super Admin governance and workspace isolation.
                          </span>
                          <button
                            type="button"
                            className="text-[11px] font-semibold text-[#008080] hover:underline"
                            onClick={() => setSetupDismissed(true)}
                          >
                            Dismiss
                          </button>
                        </div>
                      )}
                  </div>

                  {(() => {
                    if (state?.accountStatus === "suspended") {
                      return (
                        <div className="my-10 max-w-lg mx-auto rounded-[24px] border border-rose-200 bg-rose-50/70 p-7 text-center space-y-3">
                          <AlertTriangle className="mx-auto size-8 text-rose-600" />
                          <h2 className="text-lg font-bold text-[#171717]">Account Suspended</h2>
                          <p className="text-xs text-[#4B5563]">
                            Your Askivo account has been temporarily suspended by a Platform Administrator. Contact support for assistance.
                          </p>
                        </div>
                      );
                    }

                    if (state?.platformSettings?.policies?.maintenanceMode && !state?.platformRole) {
                      return (
                        <div className="my-10 max-w-lg mx-auto rounded-[24px] border border-[#EAE4D9] bg-[#FAF8F5] p-7 text-center space-y-3">
                          <Wrench className="mx-auto size-8 text-[#008080]" />
                          <h2 className="text-lg font-bold text-[#171717]">Platform Maintenance</h2>
                          <p className="text-xs text-[#4B5563]">
                            {state.platformSettings.policies.maintenanceMessage ||
                              "Askivo is undergoing scheduled platform maintenance. Please check back shortly."}
                          </p>
                        </div>
                      );
                    }

                    if (
                      state?.loaded &&
                      (state?.workspaces?.length ?? 0) === 0 &&
                      !path.startsWith("/workspace/")
                    ) {
                      return (
                        <div className="my-10 max-w-lg mx-auto rounded-[24px] border border-[#EAE4D9] bg-[#FAF8F5] p-7 text-center space-y-4">
                          <Building2 className="mx-auto size-8 text-[#008080]" />
                          <div>
                            <h2 className="text-lg font-bold text-[#171717]">No Company Workspaces Assigned</h2>
                            <p className="mt-1 text-xs text-[#6B7280]">
                              Your account is not currently assigned to an active company workspace.
                              Ask your administrator for a workspace invitation link
                              {state.platformSettings?.policies?.allowSelfServeWorkspaces
                                ? " or create a new company workspace below."
                                : "."}
                            </p>
                          </div>
                          <div className="flex flex-wrap justify-center gap-2">
                            {state.platformSettings?.policies?.allowSelfServeWorkspaces && (
                              <Button
                                size="sm"
                                className="rounded-full bg-[#008080] hover:bg-[#006666] text-white"
                                onClick={() => setCreateWsOpen(true)}
                              >
                                <Plus className="size-3.5 mr-1.5" />
                                Create Workspace
                              </Button>
                            )}
                            {state.platformRole && (
                              <Button asChild size="sm" variant="outline" className="rounded-full">
                                <Link to="/super-admin">
                                  <ShieldCheck className="size-3.5 mr-1.5 text-[#008080]" />
                                  Open Super Admin Console
                                </Link>
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    }

                    const activeStatus = state?.activeWorkspace?.status;
                    if (
                      activeStatus === "suspended" ||
                      activeStatus === "archived" ||
                      activeStatus === "deleted"
                    ) {
                      return (
                        <div className="my-10 max-w-lg mx-auto rounded-[24px] border border-amber-200 bg-amber-50/70 p-7 text-center space-y-3">
                          <Lock className="mx-auto size-8 text-amber-700" />
                          <h2 className="text-lg font-bold text-[#171717] capitalize">
                            Workspace {activeStatus}
                          </h2>
                          <p className="text-xs text-[#4B5563]">
                            {`This company workspace (${state.activeWorkspace?.companyName || state.workspaceId}) is currently ${activeStatus}.`}
                          </p>
                          {state.myRole === "admin" && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="rounded-full bg-white"
                              onClick={() => setSupportOpen(true)}
                            >
                              Contact Platform Support
                            </Button>
                          )}
                        </div>
                      );
                    }

                    if (
                      !path.startsWith("/workspace/") &&
                      state?.loaded &&
                      (state?.workspaces?.length ?? 0) > 0
                    ) {
                      const guard = canMemberAccessRoute({
                        pathname: path,
                        role: state.myRole || "member",
                        memberId: state.meId || null,
                        settings,
                        ceiling: state.ceiling,
                        isSupportAccess: Boolean(state.supportSession),
                      });
                      if (!guard.allowed) {
                        return (
                          <div className="my-10 max-w-lg mx-auto rounded-[24px] border border-[#EAE4D9] bg-[#FAF8F5] p-7 text-center space-y-3">
                            <Lock className="mx-auto size-8 text-[#008080]" />
                            <h2 className="text-lg font-bold text-[#171717]">Module Unavailable</h2>
                            <p className="text-xs text-[#6B7280]">
                              {guard.reason || "You do not have permission to view this page."}
                            </p>
                            <Button asChild size="sm" className="rounded-full bg-[#008080] text-white">
                              <Link to="/">Back to Overview</Link>
                            </Button>
                          </div>
                        );
                      }
                    }

                    return children;
                  })()}
                </div>
              </main>
            </>
          )}
        </div>
      </div>

      {/* 2. Completely Standalone AI Assistant Container */}
      {showAiDock && (
        <div
          style={{ width: `${aiDockWidth}px` }}
          className={cn(
            "relative shrink-0 flex flex-col h-full rounded-[28px] md:rounded-[32px] border border-[#DDD7CB] dark:border-border bg-white dark:bg-card text-[#111111] font-sans antialiased shadow-[0_14px_45px_-10px_rgba(0,0,0,0.13),0_6px_18px_-2px_rgba(0,0,0,0.06),0_1px_3px_rgba(0,0,0,0.05)] transition-none",
            isResizingAi && "select-none",
          )}
        >
          {/* Draggable resize handle in the gap & border area between the containers */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize AI assistant panel"
            aria-valuenow={aiDockWidth}
            aria-valuemin={320}
            aria-valuemax={850}
            tabIndex={0}
            onPointerDown={(e) => {
              e.preventDefault();
              resizeStartXRef.current = e.clientX;
              resizeStartWidthRef.current = aiDockWidth;
              setIsResizingAi(true);
            }}
            onTouchStart={(e) => {
              if (e.touches && e.touches[0]) {
                resizeStartXRef.current = e.touches[0].clientX;
                resizeStartWidthRef.current = aiDockWidth;
                setIsResizingAi(true);
              }
            }}
            onDoubleClick={() => setAiDockWidth(380)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") {
                const maxW = Math.max(450, Math.min(850, window.innerWidth - 480));
                setAiDockWidth((w) => Math.min(maxW, w + 24));
              } else if (e.key === "ArrowRight") {
                setAiDockWidth((w) => Math.max(320, w - 24));
              }
            }}
            className={cn(
              "group absolute -left-4 sm:-left-4.5 top-0 bottom-0 w-7 sm:w-8 cursor-col-resize z-40 flex items-center justify-center touch-none select-none",
              isResizingAi ? "cursor-col-resize" : "",
            )}
            title="Drag or touch to resize AI chat (double click to reset)"
          >
            {/* Visual handle grab pill centered along the border */}
            <div
              className={cn(
                "w-1.5 h-10 rounded-full bg-[#DDD7CB] dark:bg-muted-foreground/40 transition-all duration-150 group-hover:bg-[#008080] group-hover:h-16 group-hover:w-2 shadow-2xs",
                isResizingAi && "bg-[#008080] h-20 w-2 shadow-[0_0_12px_rgba(0,128,128,0.6)]",
              )}
            />
          </div>

          {/* Inner rounded container with overflow-hidden for child content */}
          <div className="flex-1 flex flex-col h-full overflow-hidden rounded-[27px] md:rounded-[31px]">
            <AiPanel
              onClose={() => ui.setAiOpen(false)}
              className="h-full border-none shadow-none rounded-none bg-transparent"
            />
          </div>
        </div>
      )}

      {/* Global dragging overlay to ensure uninterrupted pointer tracking across the page */}
      {isResizingAi && (
        <div
          className="fixed inset-0 z-50 cursor-col-resize select-none"
          style={{ userSelect: "none", touchAction: "none" }}
        />
      )}

      {/* Floating Bottom-Right AI Assistant Trigger Icon */}
      {canUseSideAi && !isAiPage && !ui.aiOpen && (
        <div className="fixed bottom-6 right-6 z-40">
          <button
            type="button"
            aria-label="Open AI Assistant"
            title={isAiConnected ? "Open AI Assistant (Connected)" : "Open AI Assistant (Setup Required)"}
            onClick={() => {
              if (wide) ui.setAiOpen(true);
              else setMobileAi(true);
            }}
            style={{
              backgroundColor: settings.ai.launcherColor || "#111111",
              color: settings.ai.launcherIconColor || "#FFFFFF",
            }}
            className="group relative flex size-13 items-center justify-center rounded-full shadow-[0_8px_24px_rgba(0,0,0,0.24)] hover:shadow-[0_12px_28px_rgba(0,0,0,0.32)] hover:scale-105 active:scale-95 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 cursor-pointer"
          >
            <LauncherIcon className="size-6 transition-transform group-hover:rotate-6" />
            {isAiConnected && settings.ai.launcherShowStatusDot !== false && (
              <span className="absolute -top-1 -right-1 flex size-3.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex size-3.5 rounded-full border-2 border-white bg-emerald-500" />
              </span>
            )}
          </button>
        </div>
      )}

      {/* Mobile AI Assistant Drawer */}
      <Sheet open={mobileAi} onOpenChange={setMobileAi}>
        <SheetContent
          side="right"
          hideClose
          className="w-full sm:max-w-md p-0 bg-[#FAF8F5] border-l border-[#E8E3D8] text-[#111111]"
        >
          <SheetTitle className="sr-only">AI Assistant</SheetTitle>
          <AiPanel onClose={() => setMobileAi(false)} />
        </SheetContent>
      </Sheet>

      <GlobalSearch open={search} setOpen={setSearch} />
      <TaskDrawer />
      <CreateProjectDialog />
      <CreateTaskDialog />
      <AiConfigDialog />
      <VoiceAgent open={voice} onClose={() => setVoice(false)} />
      <CompanySupportDialog open={supportOpen} onOpenChange={setSupportOpen} />
      <CreateSelfServeWorkspaceDialog open={createWsOpen} onOpenChange={setCreateWsOpen} />
    </div>
  );
}
