import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Bot,
  Building2,
  CreditCard,
  Layers,
  LayoutGrid,
  LifeBuoy,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import askivoMark from "@/assets/askivo-mark.png";
import { supabase } from "@/integrations/supabase/client";
import { useStore } from "@/lib/store";
import { ROLE_LABEL } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { AiPanel } from "./ai-panel";
import { cn } from "@/lib/utils";
import type { ModuleKey } from "@/lib/saas-types";

export const SUPER_ADMIN_NAV = [
  { to: "/super-admin", label: "Overview", icon: LayoutGrid, exact: true },
  { to: "/super-admin/workspaces", label: "Workspaces", icon: Building2 },
  { to: "/super-admin/users", label: "Users", icon: Users },
  { to: "/super-admin/plans", label: "Plans & Features", icon: Layers },
  { to: "/super-admin/subscriptions", label: "Subscriptions", icon: CreditCard },
  { to: "/super-admin/ai", label: "AI Management", icon: Sparkles },
  { to: "/super-admin/analytics", label: "Analytics", icon: BarChart3 },
  { to: "/super-admin/support", label: "Support", icon: LifeBuoy },
  { to: "/super-admin/security", label: "Security & Audit", icon: ShieldAlert },
  { to: "/super-admin/settings", label: "Platform Settings", icon: Settings },
] as const;

export const MODULE_CATALOG: Array<{ key: ModuleKey; label: string; group: string }> = [
  { key: "projects", label: "Projects", group: "Core" },
  { key: "tasks", label: "My Tasks", group: "Core" },
  { key: "team", label: "Team", group: "Core" },
  { key: "salesCrm", label: "Sales CRM", group: "Operations" },
  { key: "testing", label: "Testing & QA", group: "Operations" },
  { key: "githubIntegration", label: "GitHub Sync", group: "Operations" },
  { key: "calendar", label: "Calendar", group: "Planning" },
  { key: "timeline", label: "Timeline", group: "Planning" },
  { key: "reports", label: "Reports & Analytics", group: "Insights" },
  { key: "documents", label: "Documents", group: "Content" },
  { key: "notes", label: "Notes", group: "Content" },
  { key: "notifications", label: "Notifications", group: "Core" },
  { key: "aiAssistant", label: "Askivo AI", group: "AI" },
  { key: "voiceAssistant", label: "Voice Assistant", group: "AI" },
  { key: "callAgent", label: "Voice Call Agent", group: "AI" },
  { key: "advancedCustomization", label: "Customize Workspace", group: "Governance" },
  { key: "customRoles", label: "Custom Permissions", group: "Governance" },
];

export function formatStorageBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb < 1024) return `${mb.toFixed(mb < 10 ? 1 : 0)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function formatCentsUsd(cents: number): string {
  return `$${((cents || 0) / 100).toLocaleString(undefined, {
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function SaStatusPill({ status }: { status: string }) {
  const styles: Record<string, string> = {
    active: "bg-emerald-50 text-emerald-800 border-emerald-200",
    trial: "bg-teal-50 text-[#008080] border-teal-200",
    trialing: "bg-teal-50 text-[#008080] border-teal-200",
    suspended: "bg-rose-50 text-rose-800 border-rose-200",
    archived: "bg-slate-100 text-slate-700 border-slate-200",
    past_due: "bg-amber-50 text-amber-800 border-amber-200",
    expired: "bg-rose-50 text-rose-800 border-rose-200",
    canceled: "bg-slate-100 text-slate-700 border-slate-200",
    open: "bg-amber-50 text-amber-800 border-amber-200",
    in_progress: "bg-teal-50 text-[#008080] border-teal-200",
    resolved: "bg-emerald-50 text-emerald-800 border-emerald-200",
    closed: "bg-slate-100 text-slate-700 border-slate-200",
    success: "bg-emerald-50 text-emerald-800 border-emerald-200",
    failed: "bg-rose-50 text-rose-800 border-rose-200",
    denied: "bg-amber-50 text-amber-800 border-amber-200",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize",
        styles[status] || "bg-[#FAF6EE] text-[#4B5563] border-[#E9E4DC]",
      )}
    >
      {status.replace(/_/g, " ")}
    </span>
  );
}

export function SaPageHeader({
  badge = "Platform Administration",
  title,
  description,
  actions,
}: {
  badge?: string;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col @xl:flex-row @xl:items-end justify-between gap-3 sm:gap-4">
      <div className="min-w-0">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-[#E9E4DC] bg-[#FAF6EE] px-2.5 py-0.5 text-[11px] font-medium text-[#008080]">
          <ShieldCheck className="size-3" />
          <span>{badge}</span>
        </div>
        <h1 className="mt-2 text-xl sm:text-2xl @2xl:text-3xl font-extrabold tracking-tight text-[#171717]">
          {title}
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-[#6B7280]">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function SaOverviewBanner({
  icon: Icon = Activity,
  title,
  subtitle,
  metrics,
}: {
  icon?: typeof Activity;
  title: string;
  subtitle: string;
  metrics: Array<{ label: string; value: string | number; hint?: string | undefined }>;
}) {
  return (
    <div className="relative overflow-hidden rounded-[20px] border border-[#E9E4DC] bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7] p-4 sm:p-5 shadow-[0_3px_12px_rgba(0,0,0,0.04)] min-h-[112px] flex flex-col @3xl:flex-row @3xl:items-center justify-between gap-4">
      <svg
        className="pointer-events-none absolute right-0 top-0 h-full w-2/3 opacity-30 select-none"
        viewBox="0 0 600 130"
        fill="none"
        preserveAspectRatio="none"
      >
        <path
          d="M120,0 C220,110 340,25 460,80 C520,110 570,60 600,50 L600,0 Z"
          fill="#EAE4D9"
        />
      </svg>

      <div className="relative z-10 flex items-center gap-3.5 min-w-0">
        <div className="flex size-11 items-center justify-center rounded-2xl bg-white border border-[#EAE4D9] text-[#008080] shadow-2xs shrink-0">
          <Icon className="size-5" />
        </div>
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-bold text-[#171717] truncate">{title}</h2>
          <p className="text-xs text-[#6B7280] truncate">{subtitle}</p>
        </div>
      </div>

      <div className="relative z-10 grid grid-cols-2 @md:grid-cols-3 @4xl:flex items-center gap-2.5 sm:gap-4">
        {metrics.map((m) => (
          <div
            key={m.label}
            className="rounded-xl border border-[#EAE4D9] bg-white/80 px-3.5 py-2 backdrop-blur-2xs"
          >
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7280]">
              {m.label}
            </p>
            <p className="mt-0.5 text-lg font-extrabold tabular-nums text-[#171717]">
              {m.value}
            </p>
            {m.hint && <p className="text-[10px] text-[#008080] font-medium">{m.hint}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}

function SuperAdminSidebar({
  collapsed = false,
  onToggleCollapse,
  onNavigate,
}: {
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
}) {
  const { state, ui } = useStore();
  const path = useRouterState({ select: (r) => r.location.pathname });
  const navigate = useNavigate();
  const qc = useQueryClient();

  const isActive = (to: string, exact?: boolean) =>
    exact ? path === to : path === to || path.startsWith(`${to}/`);

  const signOut = async () => {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", search: { redirect: undefined }, replace: true });
  };

  return (
    <div className="flex h-full flex-col bg-gradient-to-b from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7] select-none">
      {/* Header */}
      <div
        className={cn(
          "flex items-center px-3 pt-3 pb-2",
          collapsed ? "flex-col gap-1.5 px-2" : "justify-between gap-2",
        )}
      >
        <Link
          to="/super-admin"
          onClick={onNavigate}
          className={cn(
            "flex items-center gap-2.5 rounded-xl p-1.5 hover:bg-[#EFECE5] transition-colors min-w-0",
            collapsed && "justify-center p-1",
          )}
        >
          <img
            src={askivoMark}
            alt="Askivo"
            className="size-7 rounded-lg object-contain shrink-0"
          />
          {!collapsed && (
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-bold tracking-tight text-[#111111]">ASKIVO</span>
                <span className="rounded-full bg-[#008080]/12 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#008080]">
                  Super Admin
                </span>
              </div>
              <p className="text-[11px] text-[#6B7280] truncate">Platform Control Center</p>
            </div>
          )}
        </Link>

        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="flex size-8 items-center justify-center rounded-xl text-[#666666] hover:text-[#111111] hover:bg-[#EFECE5] transition-colors cursor-pointer shrink-0"
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          </button>
        )}
      </div>

      {/* Quick Return to Workspace */}
      {(state?.workspaces?.length ?? 0) > 0 && (
        <div className={cn("px-3 pb-2", collapsed && "px-2 flex justify-center")}>
          <Button
            asChild
            variant="outline"
            size="sm"
            className={cn(
              "h-8 rounded-xl border-[#E5DEC9] bg-white/80 hover:bg-white text-xs font-medium text-[#171717]",
              collapsed ? "size-9 p-0 justify-center" : "w-full justify-start gap-2",
            )}
          >
            <Link to="/" onClick={onNavigate} title="Switch to assigned company workspace">
              <ArrowLeft className="size-3.5 text-[#008080] shrink-0" />
              {!collapsed && <span className="truncate">Company Workspace</span>}
            </Link>
          </Button>
        </div>
      )}

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-1 space-y-0.5">
        {SUPER_ADMIN_NAV.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.to, "exact" in item ? item.exact : false);
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              title={collapsed ? item.label : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] transition-all",
                collapsed && "justify-center px-0 size-10 mx-auto",
                active
                  ? "bg-white font-semibold text-[#111111] shadow-[0_1px_4px_rgba(0,0,0,0.06)] border border-[#ECE6DB]"
                  : "text-[#555555] hover:bg-[#EFECE5]/70 hover:text-[#111111]",
              )}
            >
              <Icon
                className={cn(
                  "size-4 shrink-0",
                  active ? "text-[#008080]" : "text-[#777777]",
                )}
              />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      {/* Footer Identity */}
      <div className="border-t border-[#E8E3D8] p-2.5 space-y-1.5">
        {!collapsed && (
          <div className="flex items-center gap-2 px-2 py-1">
            <div className="flex size-7 items-center justify-center rounded-full bg-[#008080] text-white text-xs font-bold shrink-0">
              SA
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[#171717] truncate">
                {state?.platformRole === "support_admin" ? "Support Admin" : "Super Admin"}
              </p>
              <p className="text-[10px] text-[#6B7280] truncate">
                {state?.myRole ? `Workspace: ${ROLE_LABEL[state.myRole]}` : "Platform Governance"}
              </p>
            </div>
          </div>
        )}
        <div className={cn("flex gap-1.5", collapsed && "flex-col items-center")}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => ui.setAiOpen(!ui.aiOpen)}
            className={cn(
              "h-8 rounded-xl text-xs text-[#008080] hover:bg-white",
              collapsed ? "size-9 p-0" : "flex-1 justify-start gap-1.5",
            )}
            title="Toggle Platform AI Assistant"
          >
            <Bot className="size-3.5 shrink-0" />
            {!collapsed && <span>Platform AI</span>}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => void signOut()}
            className="size-8 rounded-xl text-[#6B7280] hover:text-rose-600 hover:bg-white shrink-0"
            title="Sign out"
          >
            <LogOut className="size-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}

export function SuperAdminShell({ children }: { children: ReactNode }) {
  const { ui } = useStore();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [mobileAi, setMobileAi] = useState(false);

  const [aiDockWidth, setAiDockWidth] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("nexus_sa_ai_dock_width");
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
        localStorage.setItem("nexus_sa_ai_dock_width", String(aiDockWidth));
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

    const onPointerUp = () => setIsResizingAi(false);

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

  return (
    <div className="fixed inset-0 h-screen w-screen overflow-hidden bg-white p-0 md:p-3.5 text-[#111111] flex gap-0 md:gap-3.5 select-none">
      {/* Main Container */}
      <div className="flex-1 flex h-full min-w-0 overflow-hidden rounded-none md:rounded-[32px] border-0 md:border md:border-[#DDD7CB] bg-gradient-to-b from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7] shadow-none md:shadow-[0_14px_45px_-10px_rgba(0,0,0,0.13),0_6px_18px_-2px_rgba(0,0,0,0.06)]">
        {/* Desktop Sidebar */}
        <aside
          className={cn(
            "hidden md:flex flex-col h-full border-r border-[#E9E4DC] transition-[width] duration-200 shrink-0",
            collapsed ? "w-[68px]" : "w-[260px]",
          )}
        >
          <SuperAdminSidebar
            collapsed={collapsed}
            onToggleCollapse={() => setCollapsed((v) => !v)}
          />
        </aside>

        {/* Mobile Drawer */}
        <Sheet open={mobileNav} onOpenChange={setMobileNav}>
          <SheetContent side="left" hideClose className="w-[270px] p-0 border-r border-[#E9E4DC]">
            <SheetTitle className="sr-only">Super Admin Navigation</SheetTitle>
            <SuperAdminSidebar onNavigate={() => setMobileNav(false)} />
          </SheetContent>
        </Sheet>

        {/* Main Content */}
        <div className="flex-1 flex flex-col h-full min-w-0 bg-white overflow-hidden">
          {/* Mobile Header */}
          <header className="md:hidden flex h-14 shrink-0 items-center justify-between px-3 border-b border-[#E9E4DC] bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]">
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                className="size-9 rounded-xl"
                onClick={() => setMobileNav(true)}
                aria-label="Open menu"
              >
                <Menu className="size-5" />
              </Button>
              <img src={askivoMark} alt="Askivo" className="size-6 rounded-lg object-contain" />
              <span className="text-sm font-bold text-[#171717]">Askivo Super Admin</span>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="h-8 rounded-full text-xs gap-1"
              onClick={() => setMobileAi(true)}
            >
              <Bot className="size-3.5 text-[#008080]" />
              AI
            </Button>
          </header>

          <main className="flex-1 overflow-y-auto overflow-x-hidden select-text bg-white">
            <div className="@container mx-auto max-w-[1360px] px-4 sm:px-6 md:px-8 py-5 sm:py-6">
              {children}
            </div>
          </main>
        </div>
      </div>

      {/* Desktop Super Admin AI Dock */}
      {ui.aiOpen && (
        <div
          style={{ width: `${aiDockWidth}px` }}
          className={cn(
            "relative hidden xl:flex shrink-0 flex-col h-full rounded-[32px] border border-[#DDD7CB] bg-white shadow-[0_14px_45px_-10px_rgba(0,0,0,0.13)] transition-none",
            isResizingAi && "select-none",
          )}
        >
          {/* Draggable resize handle in the gap & border area */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize Platform AI assistant panel"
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
            className="group absolute -left-4 sm:-left-4.5 top-0 bottom-0 w-7 sm:w-8 cursor-col-resize z-40 flex items-center justify-center touch-none select-none"
            title="Drag or touch to resize Platform AI chat (double click to reset)"
          >
            <div
              className={cn(
                "w-1.5 h-10 rounded-full bg-[#DDD7CB] transition-all duration-150 group-hover:bg-[#008080] group-hover:h-16 group-hover:w-2 shadow-2xs",
                isResizingAi && "bg-[#008080] h-20 w-2 shadow-[0_0_12px_rgba(0,128,128,0.6)]",
              )}
            />
          </div>

          <div className="flex-1 flex flex-col h-full overflow-hidden rounded-[31px]">
            <AiPanel
              surface="super_admin"
              onClose={() => ui.setAiOpen(false)}
              className="h-full border-none shadow-none bg-transparent"
            />
          </div>
        </div>
      )}

      {isResizingAi && (
        <div
          className="fixed inset-0 z-50 cursor-col-resize select-none"
          style={{ userSelect: "none", touchAction: "none" }}
        />
      )}

      {/* Floating Platform AI Trigger (Desktop) */}
      {!ui.aiOpen && (
        <button
          type="button"
          onClick={() => ui.setAiOpen(true)}
          aria-label="Open Platform AI Assistant"
          className="hidden xl:flex fixed bottom-6 right-6 z-40 size-12 items-center justify-center rounded-full bg-[#111111] text-white shadow-lg hover:scale-105 transition-transform cursor-pointer"
        >
          <Bot className="size-5" />
        </button>
      )}

      {/* Floating Platform AI Trigger (Tablet md..lg) */}
      <button
        type="button"
        onClick={() => setMobileAi(true)}
        aria-label="Open Platform AI Assistant"
        className="hidden md:flex xl:hidden fixed bottom-6 right-6 z-40 size-12 items-center justify-center rounded-full bg-[#111111] text-white shadow-lg hover:scale-105 transition-transform cursor-pointer"
      >
        <Bot className="size-5" />
      </button>

      {/* Mobile / Tablet AI Drawer */}
      <Sheet open={mobileAi} onOpenChange={setMobileAi}>
        <SheetContent side="right" hideClose className="w-full sm:max-w-md p-0 bg-[#FAF8F5] flex flex-col h-full">
          <SheetTitle className="sr-only">Platform AI Assistant</SheetTitle>
          <AiPanel
            surface="super_admin"
            onClose={() => setMobileAi(false)}
            className="h-full border-none shadow-none bg-transparent"
          />
        </SheetContent>
      </Sheet>
    </div>
  );
}
