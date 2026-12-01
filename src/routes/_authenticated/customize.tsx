// Admin-only Workspace Customization Control Center
import { useState, useMemo, useRef } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Bot,
  Brain,
  Briefcase,
  Bug,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Eye,
  FileText,
  FolderKanban,
  GanttChart,
  Globe,
  GripVertical,
  HelpCircle,
  History,
  KeyRound,
  Layout,
  LayoutGrid,
  ListChecks,
  Lock,
  MessageSquare,
  Minus,
  Palette,
  PanelLeft,
  Plus,
  RadioTower,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  StickyNote,
  Terminal,
  Trash2,
  Type,
  Upload,
  Users,
  Volume2,
  Wand2,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
import { useStore } from "@/lib/store";
import { pageHead } from "@/lib/head";
import { ROLE_LABEL } from "@/lib/permissions";
import { useWorkspaceSettings } from "@/lib/workspace-settings-hook";
import {
  AI_TOOL_CATEGORIES,
  DEFAULT_WORKSPACE_LAYOUT,
  DEFAULT_WORKSPACE_SETTINGS,
  type AiProvider,
  type ApiMode,
  type DefaultPriority,
  type DefaultProjectStatus,
  type DefaultTaskStatus,
  type RolePermissionMatrix,
  type ThemeMode,
  type WorkspaceLayoutSettings,
  type WorkspaceNavigationItem,
  WORKSPACE_THEME_TEMPLATES,
} from "@/lib/workspace-settings";
import type { Role } from "@/lib/db-map";
import { cn } from "@/lib/utils";
import askivoMark from "@/assets/askivo-mark.png";

export const Route = createFileRoute("/_authenticated/customize")({
  head: pageHead(
    "Customize Workspace",
    "Admin Control Center for workspace branding, navigation, permissions, and layout.",
  ),
  component: CustomizeWorkspacePage,
});

const BRAND_PALETTE = [
  { name: "Teal (Default)", hex: "#008080" },
  { name: "Emerald", hex: "#059669" },
  { name: "Ocean Blue", hex: "#0284C7" },
  { name: "Indigo", hex: "#4F46E5" },
  { name: "Violet", hex: "#7C3AED" },
  { name: "Amber", hex: "#D97706" },
  { name: "Rose", hex: "#E11D48" },
  { name: "Obsidian", hex: "#18181B" },
];

const SIDEBAR_PALETTE = [
  { name: "Cream (Default)", hex: "#FAF6EE" },
  { name: "Crisp White", hex: "#FFFFFF" },
  { name: "Obsidian", hex: "#18181B" },
  { name: "Midnight Slate", hex: "#0F172A" },
  { name: "Dark Forest", hex: "#064E3B" },
  { name: "Teal Velvet", hex: "#004D40" },
  { name: "Soft Stone", hex: "#F5F5F4" },
];

const BUTTON_PALETTE = [
  { name: "Teal (Default)", hex: "#008080" },
  { name: "Obsidian", hex: "#111111" },
  { name: "Emerald", hex: "#10B981" },
  { name: "Ocean Blue", hex: "#0284C7" },
  { name: "Indigo", hex: "#4F46E5" },
  { name: "Violet", hex: "#7C3AED" },
  { name: "Amber", hex: "#D97706" },
  { name: "Rose", hex: "#E11D48" },
];

const PAGE_BACKGROUND_PALETTE = [
  { name: "Crisp White (Default)", hex: "#FAF6EE" },
  { name: "Warm Cream", hex: "#FAF3E6" },
  { name: "Soft Alabaster", hex: "#FAF8F5" },
  { name: "Cool Mist", hex: "#F8FAFC" },
  { name: "Mint Frost", hex: "#ECFDF5" },
  { name: "Sky Ice", hex: "#EFF6FF" },
  { name: "Lavender Mist", hex: "#F5F3FF" },
  { name: "Rose Petal", hex: "#FFF1F2" },
  { name: "Soft Stone", hex: "#F5F5F4" },
  { name: "Dark Slate", hex: "#0F172A" },
  { name: "Obsidian", hex: "#0B0F19" },
];

const CARD_PALETTE = [
  { name: "Cream Gradient (Default)", hex: "#FFFFFF" },
  { name: "Pure White", hex: "#FEFEFE" },
  { name: "Warm Linen", hex: "#FDFBF7" },
  { name: "Soft Cream", hex: "#FAF6EE" },
  { name: "Soft Alabaster", hex: "#FAF8F5" },
  { name: "Slate Mist", hex: "#F8FAFC" },
  { name: "Mint Frost", hex: "#ECFDF5" },
  { name: "Sky Ice", hex: "#EFF6FF" },
  { name: "Lavender Mist", hex: "#EDE9FE" },
  { name: "Rose Petal", hex: "#FFF1F2" },
  { name: "Soft Amber", hex: "#FFFBEB" },
  { name: "Soft Stone", hex: "#F5F5F4" },
  { name: "Dark Slate", hex: "#1E293B" },
  { name: "Obsidian", hex: "#18181B" },
];

const CARD_BORDER_PALETTE = [
  { name: "Warm Sand (Default)", hex: "#E9E4DC" },
  { name: "Soft Slate", hex: "#E2E8F0" },
  { name: "Muted Sand", hex: "#DED8CB" },
  { name: "Subtle Light", hex: "#F1EFE9" },
  { name: "Emerald Tint", hex: "#A7F3D0" },
  { name: "Sky Tint", hex: "#BAE6FD" },
  { name: "Indigo Tint", hex: "#C7D2FE" },
  { name: "Dark Zinc", hex: "#27272A" },
];

const FONT_SIZE_STEPS: Array<{ key: "xs" | "sm" | "md" | "lg" | "xl" | "2xl"; px: string; label: string }> = [
  { key: "xs", px: "12px", label: "Mini" },
  { key: "sm", px: "13px", label: "Compact" },
  { key: "md", px: "14px", label: "Standard" },
  { key: "lg", px: "15px", label: "Spacious" },
  { key: "xl", px: "16px", label: "Large" },
  { key: "2xl", px: "18px", label: "Extra Large" },
];

const FONT_COLOR_PALETTE = [
  { name: "Charcoal (Default)", hex: "#111111" },
  { name: "Obsidian", hex: "#18181B" },
  { name: "Slate Black", hex: "#0F172A" },
  { name: "Deep Navy", hex: "#1E293B" },
  { name: "Warm Espresso", hex: "#292524" },
  { name: "Midnight", hex: "#020617" },
  { name: "Crisp White", hex: "#FFFFFF" },
];

const MUTED_FONT_COLOR_PALETTE = [
  { name: "Muted Sand (Default)", hex: "#666666" },
  { name: "Slate Muted", hex: "#64748B" },
  { name: "Neutral Gray", hex: "#6B7280" },
  { name: "Warm Stone", hex: "#78716C" },
  { name: "Zinc Light", hex: "#94A3B8" },
  { name: "Translucent White", hex: "#A1A1AA" },
];

const TAB_COLOR_PALETTE = [
  { name: "Cream (Default)", hex: "#FAF6EE" },
  { name: "Crisp White", hex: "#FFFFFF" },
  { name: "Brand Teal", hex: "#008080" },
  { name: "Emerald", hex: "#059669" },
  { name: "Mint Green", hex: "#10B981" },
  { name: "Ocean Blue", hex: "#0284C7" },
  { name: "Sky Blue", hex: "#38BDF8" },
  { name: "Electric Indigo", hex: "#4F46E5" },
  { name: "Royal Violet", hex: "#7C3AED" },
  { name: "Purple Orchid", hex: "#9333EA" },
  { name: "Hot Rose", hex: "#E11D48" },
  { name: "Crimson", hex: "#DC2626" },
  { name: "Sunset Amber", hex: "#D97706" },
  { name: "Warm Orange", hex: "#EA580C" },
  { name: "Slate Mist", hex: "#64748B" },
  { name: "Charcoal", hex: "#18181B" },
];

const TAB_CONTAINER_PALETTE = [
  { name: "Crisp White (Default)", hex: "#FFFFFF" },
  { name: "Warm Cream", hex: "#FAF6EE" },
  { name: "Warm Linen", hex: "#FDFBF7" },
  { name: "Soft Stone", hex: "#F5F5F4" },
  { name: "Slate Mist", hex: "#F8FAFC" },
  { name: "Dark Slate", hex: "#0F172A" },
  { name: "Obsidian", hex: "#18181B" },
];

const BANNER_PALETTE = [
  { name: "Cream Gradient (Default)", hex: "" },
  { name: "Warm Sand", hex: "#FAF6EE" },
  { name: "Warm White", hex: "#FDFBF7" },
  { name: "Sage Mint", hex: "#ECFDF5" },
  { name: "Ocean Tint", hex: "#EFF6FF" },
  { name: "Lavender Mist", hex: "#EDE9FE" },
  { name: "Rose Petal", hex: "#FFF1F2" },
  { name: "Soft Amber", hex: "#FFFBEB" },
  { name: "Obsidian", hex: "#18181B" },
];

function isDarkColor(hex?: string): boolean {
  if (!hex || !hex.startsWith("#") || (hex.length !== 7 && hex.length !== 4)) return false;
  let r = 0, g = 0, b = 0;
  if (hex.length === 7) {
    r = parseInt(hex.slice(1, 3), 16);
    g = parseInt(hex.slice(3, 5), 16);
    b = parseInt(hex.slice(5, 7), 16);
  } else {
    r = parseInt(hex[1] + hex[1], 16);
    g = parseInt(hex[2] + hex[2], 16);
    b = parseInt(hex[3] + hex[3], 16);
  }
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return luma < 128;
}

const ICON_MAP: Record<string, any> = {
  LayoutGrid,
  Bot,
  ListChecks,
  FolderKanban,
  Briefcase,
  RadioTower: Bug,
  Bug,
  Users,
  Calendar,
  GanttChart,
  BarChart3,
  FileText,
  StickyNote,
  Bell: Clock,
  Settings,
};

function CustomizeWorkspacePage() {
  const { state } = useStore();
  const isAdmin = state.myRole === "admin";
  const ceiling = state?.ceiling;
  const aiPolicy = ceiling?.aiPolicy;
  const entitlements = ceiling?.entitlements;
  const [activeTab, setActiveTab] = useState<string>("branding");
  const [selectedMemberId, setSelectedMemberId] = useState<string>("");
  const [showPreviewModal, setShowPreviewModal] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string; latency?: number } | null>(null);
  const [isTesting, setIsTesting] = useState(false);

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const faviconInputRef = useRef<HTMLInputElement | null>(null);

  const {
    settings,
    draftSettings,
    updateDraft,
    hasUnsavedChanges,
    resetDraftToSaved,
    newSharedApiKey,
    setNewSharedApiKey,
    previewRole,
    setPreviewRole,
    previewMemberId,
    setPreviewMemberId,
    save,
    isSaving,
    resetToDefaults,
    isResetting,
    testConnection,
    getVisibleNavigation,
  } = useWorkspaceSettings();

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, field: "logoUrl" | "faviconUrl") => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      toast.error("Image file must be under 3 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUri = event.target?.result as string;
      if (dataUri) {
        updateDraft((p) => ({
          ...p,
          branding: { ...p.branding, [field]: dataUri },
        }));
        toast.success(field === "logoUrl" ? "Workspace logo updated." : "Favicon updated.");
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  // Guard: Admin check
  if (!isAdmin && state.loaded) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
        <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 shadow-2xs">
          <ShieldAlert className="size-7" />
        </div>
        <h1 className="text-xl font-bold text-[#111111]">Access Restricted</h1>
        <p className="mt-2 max-w-md text-xs text-[#666666] leading-relaxed">
          The Customize Workspace control center is restricted to workspace administrators. You are currently signed in as a{" "}
          <span className="font-semibold text-[#111111]">{state.myRole ? ROLE_LABEL[state.myRole] : "Member"}</span>.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex h-9 items-center justify-center rounded-full bg-[#111111] px-5 text-xs font-medium text-white hover:bg-[#222222] transition-colors"
          >
            Return to Overview
          </Link>
        </div>
      </div>
    );
  }

  // Handle reordering navigation
  const moveNavItem = (index: number, direction: "up" | "down") => {
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= draftSettings.navigation.items.length) return;

    updateDraft((prev) => {
      const newItems = [...prev.navigation.items];
      const temp = newItems[index];
      newItems[index] = newItems[targetIndex];
      newItems[targetIndex] = temp;
      // Re-index orders
      newItems.forEach((item, i) => {
        item.order = i;
      });
      return {
        ...prev,
        navigation: {
          ...prev.navigation,
          items: newItems,
        },
      };
    });
  };

  // Toggle nav item visibility
  const toggleNavItem = (id: string, enabled: boolean) => {
    updateDraft((prev) => ({
      ...prev,
      navigation: {
        ...prev.navigation,
        items: prev.navigation.items.map((item) =>
          item.id === id ? { ...item, enabled } : item,
        ),
      },
    }));
  };

  // Toggle role allowed for nav item
  const toggleRoleForNavItem = (itemId: string, role: Role) => {
    updateDraft((prev) => ({
      ...prev,
      navigation: {
        ...prev.navigation,
        items: prev.navigation.items.map((item) => {
          if (item.id !== itemId) return item;
          const current = item.rolesAllowed || [];
          const next = current.includes(role)
            ? current.filter((r) => r !== role)
            : [...current, role];
          return { ...item, rolesAllowed: next };
        }),
      },
    }));
  };

  // Handle connection test
  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await testConnection(
        draftSettings.apiManagement.sharedProvider,
        draftSettings.apiManagement.sharedModel,
        newSharedApiKey,
      );
      setTestResult({
        ok: true,
        message: res.message || "Connected successfully!",
        latency: res.latencyMs,
      });
      toast.success(res.message || "API connection verified!");
    } catch (err: any) {
      setTestResult({
        ok: false,
        message: err.message || "Connection failed.",
      });
      toast.error(`Connection failed: ${err.message}`);
    } finally {
      setIsTesting(false);
    }
  };

  const isAiModeAllowedByPlatform = (mode: ApiMode): boolean => {
    if (!aiPolicy) return true;
    if (aiPolicy.mode === "disabled") return false;
    if (mode === "workspace") {
      return aiPolicy.allowCompanyApi !== false && aiPolicy.mode !== "personal_api";
    }
    if (mode === "hybrid") {
      return (
        aiPolicy.allowCompanyApi !== false &&
        aiPolicy.allowPersonalApi !== false &&
        aiPolicy.mode !== "personal_api" &&
        aiPolicy.mode !== "company_api"
      );
    }
    return (
      aiPolicy.allowPersonalApi !== false &&
      aiPolicy.mode !== "company_api" &&
      aiPolicy.mode !== "platform_api"
    );
  };

  const handleSaveSection = async (section: string) => {
    if (!isAiModeAllowedByPlatform(draftSettings.apiManagement.mode)) {
      toast.error(
        `AI key mode "${draftSettings.apiManagement.mode}" is restricted by Super Admin / plan policy.`,
      );
      return;
    }
    if (entitlements?.aiAssistant === false && draftSettings.ai.enabled) {
      toast.error("AI Assistant is disabled at the platform or plan level.");
      return;
    }
    await save(section);
  };

  const FEATURE_TO_ENTITLEMENT: Record<string, keyof NonNullable<typeof entitlements>> = {
    projects: "projects",
    tasks: "tasks",
    team: "team",
    salesCrm: "salesCrm",
    beacon: "testing",
    testing: "testing",
    calendar: "calendar",
    timeline: "timeline",
    reports: "reports",
    documents: "documents",
    notes: "notes",
    notifications: "notifications",
    aiAssistant: "aiAssistant",
    voiceAssistant: "voiceAssistant",
    callAgent: "callAgent",
    githubIntegration: "githubIntegration",
  };

  return (
    <div className="space-y-6 pb-20">
      {state?.multiTenantSetupRequired && (
        <div className="rounded-2xl border border-amber-200 bg-[#FAF6EE] px-4 py-3 text-xs text-[#4B5563]">
          Multi-tenant database migration is pending on Supabase. Platform ceilings and per-company isolation will enforce automatically once{" "}
          <code className="font-mono text-[#171717]">
            supabase/migrations/20261130120000_multi_tenant_super_admin.sql
          </code>{" "}
          is applied.
        </div>
      )}
      {ceiling && (
        <div className="rounded-2xl border border-[#E9E4DC] bg-[#FAF8F5] px-4 py-2.5 text-xs text-[#4B5563] flex flex-wrap items-center justify-between gap-2">
          <span>
            Workspace configuration is governed by your{" "}
            <strong className="text-[#171717] uppercase">
              {state?.activeWorkspace?.planId || "current"}
            </strong>{" "}
            plan and Platform policies. Controls locked by Super Admin cannot be overridden.
          </span>
          <span className="text-[11px] font-medium text-[#008080]">
            AI Policy: {aiPolicy?.mode?.replace(/_/g, " ") || "hybrid"} · Max {ceiling.limits.maxMembers} members
          </span>
        </div>
      )}
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#E9E4DC] pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[#111111]">Customize Workspace</h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-800">
              <Sparkles className="size-3 text-teal-600" />
              Control Center
            </span>
            {hasUnsavedChanges && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 animate-pulse">
                <span className="size-1.5 rounded-full bg-amber-500" />
                Unsaved changes
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[#666666]">
            Configure workspace branding, navigation structure, member permissions, AI engine, and global policies.
          </p>
        </div>

        {/* Global Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowPreviewModal((p) => !p)}
            className="h-9 gap-1.5 rounded-full border-[#E9E4DC] bg-white text-xs font-medium text-[#111111] hover:bg-[#FAF6EE] shadow-2xs"
          >
            <Eye className="size-3.5 text-[#666666]" />
            <span>{showPreviewModal ? "Hide Preview" : "Live Preview"}</span>
          </Button>

          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                disabled={isResetting}
                className="h-9 gap-1.5 rounded-full border-[#E9E4DC] bg-white text-xs font-medium text-red-600 hover:bg-red-50 hover:text-red-700 shadow-2xs"
              >
                <RotateCcw className="size-3.5" />
                <span>Reset</span>
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent className="rounded-2xl border-[#E9E4DC] bg-[#FAF8F5]">
              <AlertDialogHeader>
                <AlertDialogTitle className="text-base font-bold text-[#111111]">
                  Reset to default configuration?
                </AlertDialogTitle>
                <AlertDialogDescription className="text-xs text-[#666666]">
                  This will reset all workspace colors, navigation orders, permissions, AI policies, and layout to system defaults. This action cannot be undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="rounded-full text-xs">Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => resetToDefaults()}
                  className="rounded-full bg-red-600 text-xs font-medium text-white hover:bg-red-700"
                >
                  Reset Workspace
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          <Button
            size="sm"
            onClick={() => void handleSaveSection(activeTab)}
            disabled={!hasUnsavedChanges || isSaving}
            className="h-9 gap-1.5 rounded-full bg-[#008080] px-5 text-xs font-semibold text-white hover:bg-[#006666] shadow-2xs disabled:opacity-50"
          >
            {isSaving ? (
              <RefreshCw className="size-3.5 animate-spin" />
            ) : (
              <Save className="size-3.5" />
            )}
            <span>Save changes</span>
          </Button>
        </div>
      </div>

      {/* Floating Unsaved Changes Bar */}
      {hasUnsavedChanges && (
        <div className="sticky top-2 z-30 flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/95 backdrop-blur-md px-4 py-2.5 shadow-md">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-amber-500 animate-ping" />
            <p className="text-xs font-semibold text-amber-900">
              You have unsaved workspace customizations.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={resetDraftToSaved}
              className="h-8 rounded-full text-xs text-amber-800 hover:bg-amber-100"
            >
              Discard
            </Button>
            <Button
              size="sm"
              onClick={() => void handleSaveSection(activeTab)}
              disabled={isSaving}
              className="h-8 rounded-full bg-[#008080] px-4 text-xs font-semibold text-white hover:bg-[#006666]"
            >
              {isSaving ? "Saving…" : "Save Now"}
            </Button>
          </div>
        </div>
      )}

      {/* Main Tabbed Interface */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        {/* Navigation Tabs Bar */}
        <div className="overflow-x-auto pb-1 no-scrollbar">
          <TabsList className="inline-flex h-auto flex-nowrap items-center gap-1 rounded-full border border-[#E9E4DC] bg-[#FAF6EE] p-1.5 shadow-2xs">
            <TabsTrigger
              value="branding"
              className="rounded-full px-3.5 py-1.5 text-xs font-medium text-[#666666] transition-all data-[state=active]:bg-white data-[state=active]:text-[#111111] data-[state=active]:font-semibold data-[state=active]:shadow-2xs gap-1.5"
            >
              <Palette className="size-3.5" />
              <span>Branding & Appearance</span>
            </TabsTrigger>
            <TabsTrigger
              value="layout"
              className="rounded-full px-3.5 py-1.5 text-xs font-medium text-[#666666] transition-all data-[state=active]:bg-white data-[state=active]:text-[#111111] data-[state=active]:font-semibold data-[state=active]:shadow-2xs gap-1.5"
            >
              <LayoutGrid className="size-3.5" />
              <span>Layout</span>
            </TabsTrigger>
            <TabsTrigger
              value="navigation"
              className="rounded-full px-3.5 py-1.5 text-xs font-medium text-[#666666] transition-all data-[state=active]:bg-white data-[state=active]:text-[#111111] data-[state=active]:font-semibold data-[state=active]:shadow-2xs gap-1.5"
            >
              <PanelLeft className="size-3.5" />
              <span>Navigation</span>
            </TabsTrigger>
            <TabsTrigger
              value="permissions"
              className="rounded-full px-3.5 py-1.5 text-xs font-medium text-[#666666] transition-all data-[state=active]:bg-white data-[state=active]:text-[#111111] data-[state=active]:font-semibold data-[state=active]:shadow-2xs gap-1.5"
            >
              <ShieldCheck className="size-3.5" />
              <span>Members & Permissions</span>
            </TabsTrigger>
            <TabsTrigger
              value="dashboard"
              className="rounded-full px-3.5 py-1.5 text-xs font-medium text-[#666666] transition-all data-[state=active]:bg-white data-[state=active]:text-[#111111] data-[state=active]:font-semibold data-[state=active]:shadow-2xs gap-1.5"
            >
              <Layout className="size-3.5" />
              <span>Dashboard</span>
            </TabsTrigger>
            <TabsTrigger
              value="ai"
              className="rounded-full px-3.5 py-1.5 text-xs font-medium text-[#666666] transition-all data-[state=active]:bg-white data-[state=active]:text-[#111111] data-[state=active]:font-semibold data-[state=active]:shadow-2xs gap-1.5"
            >
              <Bot className="size-3.5" />
              <span>AI Assistant</span>
            </TabsTrigger>
            <TabsTrigger
              value="api"
              className="rounded-full px-3.5 py-1.5 text-xs font-medium text-[#666666] transition-all data-[state=active]:bg-white data-[state=active]:text-[#111111] data-[state=active]:font-semibold data-[state=active]:shadow-2xs gap-1.5"
            >
              <KeyRound className="size-3.5" />
              <span>API Management</span>
            </TabsTrigger>
            <TabsTrigger
              value="features"
              className="rounded-full px-3.5 py-1.5 text-xs font-medium text-[#666666] transition-all data-[state=active]:bg-white data-[state=active]:text-[#111111] data-[state=active]:font-semibold data-[state=active]:shadow-2xs gap-1.5"
            >
              <Sliders className="size-3.5" />
              <span>Features</span>
            </TabsTrigger>
            <TabsTrigger
              value="rules"
              className="rounded-full px-3.5 py-1.5 text-xs font-medium text-[#666666] transition-all data-[state=active]:bg-white data-[state=active]:text-[#111111] data-[state=active]:font-semibold data-[state=active]:shadow-2xs gap-1.5"
            >
              <Zap className="size-3.5" />
              <span>Rules & Automation</span>
            </TabsTrigger>
            <TabsTrigger
              value="audit"
              className="rounded-full px-3.5 py-1.5 text-xs font-medium text-[#666666] transition-all data-[state=active]:bg-white data-[state=active]:text-[#111111] data-[state=active]:font-semibold data-[state=active]:shadow-2xs gap-1.5"
            >
              <History className="size-3.5" />
              <span>Audit History</span>
            </TabsTrigger>
          </TabsList>
        </div>

        {/* 2-Column Grid (Config Cards + Live Preview Box) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Main Config Column */}
          <div className={cn("space-y-6 transition-all", showPreviewModal ? "lg:col-span-7" : "lg:col-span-12")}>

            {/* TAB 1: BRANDING & IDENTITY */}
            <TabsContent value="branding" className="m-0 space-y-6">
              {/* THEME TEMPLATES PRESETS */}
              <div className="rounded-2xl border border-[#E9E4DC] bg-white p-5 sm:p-6 shadow-2xs space-y-4">
                <div className="flex items-center justify-between border-b border-[#E9E4DC] pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Sparkles className="size-4 text-[#008080]" />
                      <h2 className="text-base font-bold text-[#111111]">Workspace Theme Templates</h2>
                    </div>
                    <p className="text-xs text-[#666666] mt-0.5">
                      1-click designer themes. Instantly apply matching sidebars, buttons, tabs, fonts, and card surfaces.
                    </p>
                  </div>
                  <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-800">
                    8 Templates
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                  {WORKSPACE_THEME_TEMPLATES.map((tpl) => {
                    const isCurrent =
                      (draftSettings.branding.primaryColor || "").toLowerCase() ===
                      (tpl.branding.primaryColor || "").toLowerCase() &&
                      (draftSettings.branding.sidebarBackgroundColor || "").toLowerCase() ===
                      (tpl.branding.sidebarBackgroundColor || "").toLowerCase();
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          updateDraft((p) => ({
                            ...p,
                            branding: {
                              ...p.branding,
                              ...tpl.branding,
                            },
                          }));
                          toast.success(`Applied "${tpl.name}" theme template!`);
                        }}
                        className={cn(
                          "group relative flex flex-col justify-between p-3.5 rounded-xl border text-left transition-all cursor-pointer shadow-2xs",
                          isCurrent
                            ? "border-[#111111] bg-[#FAF8F5] ring-2 ring-[#111111]/90 shadow-xs"
                            : "border-[#E9E4DC] bg-white hover:border-[#111111]/40 hover:bg-[#FAF8F5]",
                        )}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-[#111111] truncate">{tpl.name}</span>
                            {isCurrent ? (
                              <span className="rounded-full bg-teal-600 px-1.5 py-0.2 text-[9px] font-bold text-white">
                                Active
                              </span>
                            ) : tpl.badge ? (
                              <span className="rounded-full border border-[#E9E4DC] bg-white px-1.5 py-0.2 text-[9px] font-medium text-[#666666]">
                                {tpl.badge}
                              </span>
                            ) : null}
                          </div>
                          <p className="text-[11px] text-[#666666] line-clamp-2 leading-relaxed">
                            {tpl.description}
                          </p>
                        </div>

                        {/* Color Dots Bar */}
                        <div className="mt-3 flex items-center justify-between pt-2 border-t border-[#E9E4DC]/70">
                          <div className="flex items-center gap-1.5">
                            {tpl.previewColors.map((color, i) => (
                              <span
                                key={i}
                                className="size-3.5 rounded-full border border-black/10 shrink-0 shadow-2xs"
                                style={{ backgroundColor: color }}
                              />
                            ))}
                          </div>
                          <span className="text-[10px] font-semibold text-[#008080] group-hover:underline">
                            {isCurrent ? "Applied" : "Apply"}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-[#E9E4DC] bg-white p-5 sm:p-6 shadow-2xs space-y-6">
                <div>
                  <h2 className="text-base font-bold text-[#111111]">Branding & Identity</h2>
                  <p className="text-xs text-[#666666]">Define workspace name, logos, and visual theme colors.</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-[#111111]">Workspace Name</Label>
                    <Input
                      value={draftSettings.branding.name}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          branding: { ...p.branding, name: e.target.value },
                        }))
                      }
                      placeholder="e.g. Acme Inc. Workspace"
                      className="rounded-xl border-[#E9E4DC] text-xs h-9"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-[#111111]">Workspace Tagline / Description</Label>
                    <Input
                      value={draftSettings.branding.description}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          branding: { ...p.branding, description: e.target.value },
                        }))
                      }
                      placeholder="Short workspace motto"
                      className="rounded-xl border-[#E9E4DC] text-xs h-9"
                    />
                  </div>
                </div>

                {/* Logo & Icon Uploaders */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <input
                    type="file"
                    ref={logoInputRef}
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleFileUpload(e, "logoUrl")}
                  />
                  <input
                    type="file"
                    ref={faviconInputRef}
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleFileUpload(e, "faviconUrl")}
                  />

                  {/* Logo Card */}
                  <div className="rounded-xl border border-[#E9E4DC] bg-[#FAF8F5] p-3.5 space-y-3">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-[#111111]">Workspace Logo</Label>
                      {draftSettings.branding.logoUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, logoUrl: "" },
                            }))
                          }
                          className="text-[10px] text-red-600 hover:text-red-700 font-medium underline"
                        >
                          Reset to Default
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="size-12 rounded-xl border border-[#E9E4DC] bg-white flex items-center justify-center overflow-hidden shrink-0 shadow-2xs">
                        {draftSettings.branding.logoUrl ? (
                          <img src={draftSettings.branding.logoUrl} alt="Logo" className="size-10 object-contain" />
                        ) : (
                          <img src={askivoMark} alt="Default Logo" className="size-8 object-contain" />
                        )}
                      </div>
                      <div className="flex-1 space-y-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => logoInputRef.current?.click()}
                          className="h-8 w-full gap-1.5 rounded-lg border-[#E9E4DC] bg-white text-xs font-medium text-[#111111] hover:bg-[#FAF6EE] shadow-2xs"
                        >
                          <Upload className="size-3.5 text-[#008080]" />
                          <span>Upload Logo File</span>
                        </Button>
                        <p className="text-[10px] text-[#888888]">SVG, PNG, JPG, or WebP (max 3MB)</p>
                      </div>
                    </div>
                    <div className="pt-1">
                      <Input
                        value={draftSettings.branding.logoUrl || ""}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            branding: { ...p.branding, logoUrl: e.target.value },
                          }))
                        }
                        placeholder="Or enter direct image URL"
                        className="rounded-lg border-[#E9E4DC] bg-white text-[11px] h-8"
                      />
                    </div>
                  </div>

                  {/* Favicon Card */}
                  <div className="rounded-xl border border-[#E9E4DC] bg-[#FAF8F5] p-3.5 space-y-3">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-[#111111]">Favicon / App Icon</Label>
                      {draftSettings.branding.faviconUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, faviconUrl: "" },
                            }))
                          }
                          className="text-[10px] text-red-600 hover:text-red-700 font-medium underline"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="size-12 rounded-xl border border-[#E9E4DC] bg-white flex items-center justify-center overflow-hidden shrink-0 shadow-2xs">
                        {draftSettings.branding.faviconUrl ? (
                          <img src={draftSettings.branding.faviconUrl} alt="Favicon" className="size-6 object-contain" />
                        ) : (
                          <div className="size-6 rounded-md bg-[#008080] flex items-center justify-center text-white text-[10px] font-bold">A</div>
                        )}
                      </div>
                      <div className="flex-1 space-y-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => faviconInputRef.current?.click()}
                          className="h-8 w-full gap-1.5 rounded-lg border-[#E9E4DC] bg-white text-xs font-medium text-[#111111] hover:bg-[#FAF6EE] shadow-2xs"
                        >
                          <Upload className="size-3.5 text-[#008080]" />
                          <span>Upload Favicon</span>
                        </Button>
                        <p className="text-[10px] text-[#888888]">32x32px PNG or SVG</p>
                      </div>
                    </div>
                    <div className="pt-1">
                      <Input
                        value={draftSettings.branding.faviconUrl || ""}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            branding: { ...p.branding, faviconUrl: e.target.value },
                          }))
                        }
                        placeholder="Or enter direct favicon URL"
                        className="rounded-lg border-[#E9E4DC] bg-white text-[11px] h-8"
                      />
                    </div>
                  </div>
                </div>

                {/* Theme Palette */}
                <div className="space-y-3 pt-2">
                  <Label className="text-xs font-semibold text-[#111111]">Brand Accent Color</Label>
                  <div className="flex flex-wrap items-center gap-2">
                    {BRAND_PALETTE.map((c) => {
                      const isSelected = draftSettings.branding.primaryColor.toLowerCase() === c.hex.toLowerCase();
                      return (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={() =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, primaryColor: c.hex, accentColor: c.hex },
                            }))
                          }
                          className={cn(
                            "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer",
                            isSelected
                              ? "border-[#111111] bg-white shadow-2xs font-semibold text-[#111111]"
                              : "border-[#E9E4DC] bg-[#FAF8F5] text-[#666666] hover:bg-white",
                          )}
                        >
                          <span className="size-3.5 rounded-full shrink-0" style={{ backgroundColor: c.hex }} />
                          <span>{c.name}</span>
                          {isSelected && <Check className="size-3 text-[#111111]" />}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-3 pt-1">
                    <Label className="text-xs text-[#666666]">Custom Hex:</Label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={draftSettings.branding.primaryColor}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            branding: { ...p.branding, primaryColor: e.target.value, accentColor: e.target.value },
                          }))
                        }
                        className="size-8 rounded-lg border border-[#E9E4DC] cursor-pointer"
                      />
                      <Input
                        value={draftSettings.branding.primaryColor}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            branding: { ...p.branding, primaryColor: e.target.value, accentColor: e.target.value },
                          }))
                        }
                        className="w-28 rounded-lg border-[#E9E4DC] text-xs h-8 uppercase font-mono"
                      />
                    </div>
                  </div>
                </div>

                {/* Theme Mode & Border Radius */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-[#111111]">Theme Mode</Label>
                    <Select
                      value={draftSettings.branding.themeMode}
                      onValueChange={(v: ThemeMode) =>
                        updateDraft((p) => ({
                          ...p,
                          branding: { ...p.branding, themeMode: v },
                        }))
                      }
                    >
                      <SelectTrigger className="rounded-xl border-[#E9E4DC] text-xs h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="light">Light Mode (Cream & White)</SelectItem>
                        <SelectItem value="dark">Dark Mode</SelectItem>
                        <SelectItem value="system">Follow System</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-[#111111]">Corner Radius</Label>
                    <Select
                      value={draftSettings.branding.borderRadius}
                      onValueChange={(v: any) =>
                        updateDraft((p) => ({
                          ...p,
                          branding: { ...p.branding, borderRadius: v },
                        }))
                      }
                    >
                      <SelectTrigger className="rounded-xl border-[#E9E4DC] text-xs h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="sm">Small (4px)</SelectItem>
                        <SelectItem value="md">Medium (8px)</SelectItem>
                        <SelectItem value="lg">Large (12px)</SelectItem>
                        <SelectItem value="xl">Extra Large (16px - Default)</SelectItem>
                        <SelectItem value="full">Pill (Fully Rounded)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              {/* CARD 2: GLOBAL UI & DESIGN SYSTEM CONTROLS */}
              <div className="rounded-2xl border border-[#E9E4DC] bg-white p-5 sm:p-6 shadow-2xs space-y-6">
                <div className="flex items-center justify-between border-b border-[#E9E4DC] pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <Sliders className="size-4 text-[#008080]" />
                      <h2 className="text-base font-bold text-[#111111]">Global UI & Design System Controls</h2>
                    </div>
                    <p className="text-xs text-[#666666] mt-0.5">
                      Customize sidebar colors, button styles, typography, card tones, and navigation tabs across the entire project.
                    </p>
                  </div>
                  <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-800">
                    Live UI System
                  </span>
                </div>

                {/* 1. SIDEBAR COLOR & APPEARANCE */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <Label className="text-xs font-semibold text-[#111111]">Sidebar Background Color</Label>
                      <p className="text-[11px] text-[#666666]">Controls the left navigation sidebar background tone.</p>
                    </div>
                    {isDarkColor(draftSettings.branding.sidebarBackgroundColor) ? (
                      <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-white">
                        Dark Sidebar (Auto White Text)
                      </span>
                    ) : (
                      <span className="rounded-full bg-[#FAF6EE] border border-[#E9E4DC] px-2 py-0.5 text-[10px] font-medium text-[#666666]">
                        Light Sidebar (Standard Slate Text)
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {SIDEBAR_PALETTE.map((c) => {
                      const isSelected =
                        (draftSettings.branding.sidebarBackgroundColor || "#FAF6EE").toLowerCase() ===
                        c.hex.toLowerCase();
                      return (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={() =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, sidebarBackgroundColor: c.hex },
                            }))
                          }
                          className={cn(
                            "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer",
                            isSelected
                              ? "border-[#111111] bg-white shadow-2xs font-semibold text-[#111111]"
                              : "border-[#E9E4DC] bg-[#FAF8F5] text-[#666666] hover:bg-white",
                          )}
                        >
                          <span
                            className="size-3.5 rounded-full shrink-0 border border-black/10"
                            style={{ backgroundColor: c.hex }}
                          />
                          <span>{c.name}</span>
                          {isSelected && <Check className="size-3 text-[#111111]" />}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-3 pt-1">
                    <Label className="text-xs text-[#666666]">Custom Hex:</Label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={draftSettings.branding.sidebarBackgroundColor || "#FAF6EE"}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            branding: { ...p.branding, sidebarBackgroundColor: e.target.value },
                          }))
                        }
                        className="size-8 rounded-lg border border-[#E9E4DC] cursor-pointer"
                      />
                      <Input
                        value={draftSettings.branding.sidebarBackgroundColor || "#FAF6EE"}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            branding: { ...p.branding, sidebarBackgroundColor: e.target.value },
                          }))
                        }
                        className="w-28 rounded-lg border-[#E9E4DC] text-xs h-8 uppercase font-mono"
                      />
                    </div>
                  </div>
                </div>

                {/* 1B. MAIN PAGE BACKGROUND COLOR */}
                <div className="space-y-4 pt-4 border-t border-[#E9E4DC]">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <Label className="text-xs font-semibold text-[#111111]">Main Page Background Color</Label>
                      <p className="text-[11px] text-[#666666]">
                        Controls the main workspace canvas background behind your cards and tables across all pages.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          branding: { ...p.branding, backgroundColor: "#FAF6EE" },
                        }))
                      }
                      className="text-[11px] text-[#666666] underline hover:text-[#111111] shrink-0 cursor-pointer"
                    >
                      Reset to Default
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {PAGE_BACKGROUND_PALETTE.map((c) => {
                      const isSelected =
                        (draftSettings.branding.backgroundColor || "#FAF6EE").toLowerCase() ===
                        c.hex.toLowerCase();
                      return (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={() =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, backgroundColor: c.hex },
                            }))
                          }
                          className={cn(
                            "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer",
                            isSelected
                              ? "border-[#111111] bg-white shadow-2xs font-semibold text-[#111111]"
                              : "border-[#E9E4DC] bg-[#FAF8F5] text-[#666666] hover:bg-white",
                          )}
                        >
                          <span
                            className="size-3.5 rounded-full shrink-0 border border-black/10"
                            style={{ backgroundColor: c.hex === "#FAF6EE" ? "#FFFFFF" : c.hex }}
                          />
                          <span>{c.name}</span>
                          {isSelected && <Check className="size-3 text-[#111111]" />}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-3 pt-1">
                    <Label className="text-xs text-[#666666]">Custom Page Canvas Hex:</Label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={draftSettings.branding.backgroundColor === "#FAF6EE" ? "#FFFFFF" : draftSettings.branding.backgroundColor || "#FFFFFF"}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            branding: { ...p.branding, backgroundColor: e.target.value },
                          }))
                        }
                        className="size-8 rounded-lg border border-[#E9E4DC] cursor-pointer"
                      />
                      <Input
                        value={draftSettings.branding.backgroundColor || "#FAF6EE"}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            branding: { ...p.branding, backgroundColor: e.target.value },
                          }))
                        }
                        className="w-28 rounded-lg border-[#E9E4DC] text-xs h-8 uppercase font-mono"
                      />
                    </div>
                  </div>
                </div>

                {/* 2. BUTTON COLORS & SHAPE */}
                <div className="space-y-4 pt-4 border-t border-[#E9E4DC]">
                  <div>
                    <Label className="text-xs font-semibold text-[#111111]">Primary Button Color & Shape</Label>
                    <p className="text-[11px] text-[#666666]">
                      Defines the action button color and corner rounding across forms and toolbars.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {BUTTON_PALETTE.map((c) => {
                      const isSelected =
                        (draftSettings.branding.buttonColor || draftSettings.branding.primaryColor || "#008080").toLowerCase() ===
                        c.hex.toLowerCase();
                      return (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={() =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, buttonColor: c.hex },
                            }))
                          }
                          className={cn(
                            "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer",
                            isSelected
                              ? "border-[#111111] bg-white shadow-2xs font-semibold text-[#111111]"
                              : "border-[#E9E4DC] bg-[#FAF8F5] text-[#666666] hover:bg-white",
                          )}
                        >
                          <span
                            className="size-3.5 rounded-full shrink-0 border border-black/10"
                            style={{ backgroundColor: c.hex }}
                          />
                          <span>{c.name}</span>
                          {isSelected && <Check className="size-3 text-[#111111]" />}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                    <div className="flex items-center gap-3">
                      <Label className="text-xs text-[#666666]">Custom Hex:</Label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={draftSettings.branding.buttonColor || draftSettings.branding.primaryColor || "#008080"}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, buttonColor: e.target.value },
                            }))
                          }
                          className="size-8 rounded-lg border border-[#E9E4DC] cursor-pointer"
                        />
                        <Input
                          value={draftSettings.branding.buttonColor || draftSettings.branding.primaryColor || "#008080"}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, buttonColor: e.target.value },
                            }))
                          }
                          className="w-28 rounded-lg border-[#E9E4DC] text-xs h-8 uppercase font-mono"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-[#111111]">Button Corner Radius</Label>
                      <Select
                        value={draftSettings.branding.buttonRadius || "full"}
                        onValueChange={(v: any) =>
                          updateDraft((p) => ({
                            ...p,
                            branding: { ...p.branding, buttonRadius: v },
                          }))
                        }
                      >
                        <SelectTrigger className="rounded-xl border-[#E9E4DC] text-xs h-9">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Sharp / Square (0px)</SelectItem>
                          <SelectItem value="sm">Small (6px)</SelectItem>
                          <SelectItem value="md">Medium (8px)</SelectItem>
                          <SelectItem value="lg">Large (12px)</SelectItem>
                          <SelectItem value="xl">Extra Large (16px)</SelectItem>
                          <SelectItem value="full">Pill / Full Rounded (Default)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Live Button Preview */}
                  <div className="flex items-center justify-between p-3 rounded-xl border border-[#E9E4DC] bg-[#FAF8F5]">
                    <div className="text-xs text-[#666666]">
                      <span className="font-semibold text-[#111111]">Interactive Sample:</span> Click to test appearance
                    </div>
                    <button
                      type="button"
                      style={{
                        backgroundColor: draftSettings.branding.buttonColor || draftSettings.branding.primaryColor || "#008080",
                        borderRadius:
                          draftSettings.branding.buttonRadius === "none"
                            ? "0px"
                            : draftSettings.branding.buttonRadius === "sm"
                              ? "6px"
                              : draftSettings.branding.buttonRadius === "md"
                                ? "8px"
                                : draftSettings.branding.buttonRadius === "lg"
                                  ? "12px"
                                  : draftSettings.branding.buttonRadius === "xl"
                                    ? "16px"
                                    : "9999px",
                      }}
                      className="px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:opacity-90 transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <Check className="size-3.5" />
                      <span>Primary Action Button</span>
                    </button>
                  </div>
                </div>

                {/* 3. TYPOGRAPHY & FONT */}
                <div className="space-y-4 pt-4 border-t border-[#E9E4DC]">
                  <div>
                    <Label className="text-xs font-semibold text-[#111111]">Typography & Font System</Label>
                    <p className="text-[11px] text-[#666666]">
                      Select the primary font family and baseline font scale used across the workspace.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-[#111111]">Font Family</Label>
                      <Select
                        value={draftSettings.branding.fontFamily || "plus-jakarta"}
                        onValueChange={(v: any) =>
                          updateDraft((p) => ({
                            ...p,
                            branding: { ...p.branding, fontFamily: v },
                          }))
                        }
                      >
                        <SelectTrigger className="rounded-xl border-[#E9E4DC] text-xs h-9">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="plus-jakarta">Plus Jakarta Sans (Default - Modern Sans)</SelectItem>
                          <SelectItem value="inter">Inter (Neutral & Legible)</SelectItem>
                          <SelectItem value="outfit">Outfit (Geometric & Friendly)</SelectItem>
                          <SelectItem value="system">System Sans-Serif (Native OS UI)</SelectItem>
                          <SelectItem value="serif">Newsreader Serif (Editorial & Classic)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-[#111111]">Font Scale / Base Size (Increase / Decrease)</Label>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          title="Decrease font size"
                          disabled={(draftSettings.branding.fontSize || "md") === "xs"}
                          onClick={() => {
                            const cur = draftSettings.branding.fontSize || "md";
                            const idx = FONT_SIZE_STEPS.findIndex((s) => s.key === cur);
                            if (idx > 0) {
                              updateDraft((p) => ({
                                ...p,
                                branding: { ...p.branding, fontSize: FONT_SIZE_STEPS[idx - 1].key },
                              }));
                            }
                          }}
                          className="h-9 px-2.5 rounded-xl border-[#E9E4DC] text-xs font-bold shrink-0"
                        >
                          <Minus className="size-3 mr-1" /> A
                        </Button>
                        <Select
                          value={draftSettings.branding.fontSize || "md"}
                          onValueChange={(v: any) =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, fontSize: v },
                            }))
                          }
                        >
                          <SelectTrigger className="rounded-xl border-[#E9E4DC] text-xs h-9 flex-1">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="xs">Mini (12px Base - Ultra Compact)</SelectItem>
                            <SelectItem value="sm">Compact (13px Base - Dense Data)</SelectItem>
                            <SelectItem value="md">Standard (14px Base - Default Balanced)</SelectItem>
                            <SelectItem value="lg">Spacious (15px Base - High Readability)</SelectItem>
                            <SelectItem value="xl">Large (16px Base - Accessibility)</SelectItem>
                            <SelectItem value="2xl">Extra Large (18px Base - Max Accessibility)</SelectItem>
                          </SelectContent>
                        </Select>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          title="Increase font size"
                          disabled={(draftSettings.branding.fontSize || "md") === "2xl"}
                          onClick={() => {
                            const cur = draftSettings.branding.fontSize || "md";
                            const idx = FONT_SIZE_STEPS.findIndex((s) => s.key === cur);
                            if (idx >= 0 && idx < FONT_SIZE_STEPS.length - 1) {
                              updateDraft((p) => ({
                                ...p,
                                branding: { ...p.branding, fontSize: FONT_SIZE_STEPS[idx + 1].key },
                              }));
                            }
                          }}
                          className="h-9 px-2.5 rounded-xl border-[#E9E4DC] text-xs font-bold shrink-0"
                        >
                          <Plus className="size-3 mr-1" /> A
                        </Button>
                      </div>
                    </div>
                  </div>

                  {/* Primary Heading Font Color */}
                  <div className="space-y-3 pt-1">
                    <Label className="text-xs font-semibold text-[#111111]">Heading & Primary Font Color</Label>
                    <div className="flex flex-wrap items-center gap-2">
                      {FONT_COLOR_PALETTE.map((c) => {
                        const isSelected =
                          (draftSettings.branding.fontColor || "#111111").toLowerCase() === c.hex.toLowerCase();
                        return (
                          <button
                            key={c.hex}
                            type="button"
                            onClick={() =>
                              updateDraft((p) => ({
                                ...p,
                                branding: { ...p.branding, fontColor: c.hex },
                              }))
                            }
                            className={cn(
                              "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer",
                              isSelected
                                ? "border-[#111111] bg-white shadow-2xs font-semibold text-[#111111]"
                                : "border-[#E9E4DC] bg-[#FAF8F5] text-[#666666] hover:bg-white",
                            )}
                          >
                            <span
                              className="size-3.5 rounded-full shrink-0 border border-black/10"
                              style={{ backgroundColor: c.hex }}
                            />
                            <span>{c.name}</span>
                            {isSelected && <Check className="size-3 text-[#111111]" />}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-3 pt-1">
                      <Label className="text-xs text-[#666666]">Custom Hex:</Label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={draftSettings.branding.fontColor || "#111111"}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, fontColor: e.target.value },
                            }))
                          }
                          className="size-8 rounded-lg border border-[#E9E4DC] cursor-pointer"
                        />
                        <Input
                          value={draftSettings.branding.fontColor || "#111111"}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, fontColor: e.target.value },
                            }))
                          }
                          className="w-28 rounded-lg border-[#E9E4DC] text-xs h-8 uppercase font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Secondary Muted Text Color */}
                  <div className="space-y-3 pt-1">
                    <Label className="text-xs font-semibold text-[#111111]">Body & Secondary Muted Text Color</Label>
                    <div className="flex flex-wrap items-center gap-2">
                      {MUTED_FONT_COLOR_PALETTE.map((c) => {
                        const isSelected =
                          (draftSettings.branding.mutedFontColor || "#666666").toLowerCase() === c.hex.toLowerCase();
                        return (
                          <button
                            key={c.hex}
                            type="button"
                            onClick={() =>
                              updateDraft((p) => ({
                                ...p,
                                branding: { ...p.branding, mutedFontColor: c.hex },
                              }))
                            }
                            className={cn(
                              "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer",
                              isSelected
                                ? "border-[#111111] bg-white shadow-2xs font-semibold text-[#111111]"
                                : "border-[#E9E4DC] bg-[#FAF8F5] text-[#666666] hover:bg-white",
                            )}
                          >
                            <span
                              className="size-3.5 rounded-full shrink-0 border border-black/10"
                              style={{ backgroundColor: c.hex }}
                            />
                            <span>{c.name}</span>
                            {isSelected && <Check className="size-3 text-[#111111]" />}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-3 pt-1">
                      <Label className="text-xs text-[#666666]">Custom Hex:</Label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={draftSettings.branding.mutedFontColor || "#666666"}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, mutedFontColor: e.target.value },
                            }))
                          }
                          className="size-8 rounded-lg border border-[#E9E4DC] cursor-pointer"
                        />
                        <Input
                          value={draftSettings.branding.mutedFontColor || "#666666"}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, mutedFontColor: e.target.value },
                            }))
                          }
                          className="w-28 rounded-lg border-[#E9E4DC] text-xs h-8 uppercase font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Typography Live Preview Box */}
                  <div
                    className="p-3.5 rounded-xl border border-[#E9E4DC] bg-[#FAF8F5] space-y-1"
                    style={{
                      fontFamily:
                        draftSettings.branding.fontFamily === "inter"
                          ? '"Inter", sans-serif'
                          : draftSettings.branding.fontFamily === "outfit"
                            ? '"Outfit", sans-serif'
                            : draftSettings.branding.fontFamily === "serif"
                              ? '"Newsreader", serif'
                              : draftSettings.branding.fontFamily === "system"
                                ? "system-ui, sans-serif"
                                : '"Plus Jakarta Sans", sans-serif',
                      fontSize:
                        draftSettings.branding.fontSize === "xs"
                          ? "12px"
                          : draftSettings.branding.fontSize === "sm"
                            ? "13px"
                            : draftSettings.branding.fontSize === "lg"
                              ? "15px"
                              : draftSettings.branding.fontSize === "xl"
                                ? "16px"
                                : draftSettings.branding.fontSize === "2xl"
                                  ? "18px"
                                  : "14px",
                    }}
                  >
                    <p
                      className="font-bold transition-colors"
                      style={{ color: draftSettings.branding.fontColor || "#111111" }}
                    >
                      Live Typography Preview: Askivo AI Workspace
                    </p>
                    <p
                      className="text-xs transition-colors"
                      style={{ color: draftSettings.branding.mutedFontColor || "#666666" }}
                    >
                      The quick brown fox jumps over the lazy dog. Real-time project tracking, AI tasks, and team collaboration.
                    </p>
                  </div>
                </div>

                {/* 4. CARDS & SURFACES */}
                <div className="space-y-4 pt-4 border-t border-[#E9E4DC]">
                  <div>
                    <Label className="text-xs font-semibold text-[#111111]">Cards & Surface Tones</Label>
                    <p className="text-[11px] text-[#666666]">
                      Control container card background, card border color, and corner rounding.
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs font-medium text-[#666666]">Card Background Tone (Tables, Lists & Content Cards):</Label>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((p) => ({
                            ...p,
                            branding: { ...p.branding, cardBackgroundColor: "#FFFFFF" },
                          }))
                        }
                        className="text-[11px] text-[#666666] underline hover:text-[#111111] cursor-pointer"
                      >
                        Reset to Default
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {CARD_PALETTE.map((c) => {
                        const isSelected =
                          (draftSettings.branding.cardBackgroundColor || "#FFFFFF").toLowerCase() ===
                          c.hex.toLowerCase();
                        return (
                          <button
                            key={c.hex}
                            type="button"
                            onClick={() =>
                              updateDraft((p) => ({
                                ...p,
                                branding: { ...p.branding, cardBackgroundColor: c.hex },
                              }))
                            }
                            className={cn(
                              "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer",
                              isSelected
                                ? "border-[#111111] bg-white shadow-2xs font-semibold text-[#111111]"
                                : "border-[#E9E4DC] bg-[#FAF8F5] text-[#666666] hover:bg-white",
                            )}
                          >
                            <span
                              className="size-3.5 rounded-full shrink-0 border border-black/10"
                              style={{
                                background:
                                  c.hex === "#FFFFFF"
                                    ? "linear-gradient(to right, #FAF6EE, #FDFBF7, #F7F2E7)"
                                    : c.hex,
                              }}
                            />
                            <span>{c.name}</span>
                            {isSelected && <Check className="size-3 text-[#111111]" />}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-3 pt-1">
                      <Label className="text-xs text-[#666666]">Custom Card Color Hex:</Label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={draftSettings.branding.cardBackgroundColor || "#FFFFFF"}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, cardBackgroundColor: e.target.value },
                            }))
                          }
                          className="size-8 rounded-lg border border-[#E9E4DC] cursor-pointer"
                        />
                        <Input
                          value={draftSettings.branding.cardBackgroundColor || "#FFFFFF"}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, cardBackgroundColor: e.target.value },
                            }))
                          }
                          className="w-28 rounded-lg border-[#E9E4DC] text-xs h-8 uppercase font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3 pt-1">
                    <Label className="text-xs font-medium text-[#666666]">Card Border Tone:</Label>
                    <div className="flex flex-wrap items-center gap-2">
                      {CARD_BORDER_PALETTE.map((c) => {
                        const isSelected =
                          (draftSettings.branding.cardBorderColor || "#E9E4DC").toLowerCase() ===
                          c.hex.toLowerCase();
                        return (
                          <button
                            key={c.hex}
                            type="button"
                            onClick={() =>
                              updateDraft((p) => ({
                                ...p,
                                branding: { ...p.branding, cardBorderColor: c.hex },
                              }))
                            }
                            className={cn(
                              "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer",
                              isSelected
                                ? "border-[#111111] bg-white shadow-2xs font-semibold text-[#111111]"
                                : "border-[#E9E4DC] bg-[#FAF8F5] text-[#666666] hover:bg-white",
                            )}
                          >
                            <span
                              className="size-3.5 rounded-full shrink-0 border border-black/10"
                              style={{ backgroundColor: c.hex }}
                            />
                            <span>{c.name}</span>
                            {isSelected && <Check className="size-3 text-[#111111]" />}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-3 pt-1">
                      <Label className="text-xs text-[#666666]">Custom Border Hex:</Label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={draftSettings.branding.cardBorderColor || "#E9E4DC"}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, cardBorderColor: e.target.value },
                            }))
                          }
                          className="size-8 rounded-lg border border-[#E9E4DC] cursor-pointer"
                        />
                        <Input
                          value={draftSettings.branding.cardBorderColor || "#E9E4DC"}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, cardBorderColor: e.target.value },
                            }))
                          }
                          className="w-28 rounded-lg border-[#E9E4DC] text-xs h-8 uppercase font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Live Sample Card Preview */}
                  <div
                    className="p-4 shadow-2xs transition-colors space-y-1.5"
                    style={{
                      backgroundColor: draftSettings.branding.cardBackgroundColor || "#FFFFFF",
                      borderColor: draftSettings.branding.cardBorderColor || "#E9E4DC",
                      borderWidth: "1px",
                      borderRadius:
                        draftSettings.branding.borderRadius === "none"
                          ? "0px"
                          : draftSettings.branding.borderRadius === "sm"
                            ? "4px"
                            : draftSettings.branding.borderRadius === "md"
                              ? "8px"
                              : draftSettings.branding.borderRadius === "lg"
                                ? "12px"
                                : draftSettings.branding.borderRadius === "xl"
                                  ? "16px"
                                  : "9999px",
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#111111]">Sample Workspace Card</span>
                      <span
                        className="size-2 rounded-full"
                        style={{ backgroundColor: draftSettings.branding.primaryColor }}
                      />
                    </div>
                    <p className="text-[11px] text-[#666666]">
                      Displays how project cards, task summaries, and metric containers will render in this workspace.
                    </p>
                  </div>
                </div>

                {/* 5. TABS & SWITCHERS */}
                <div className="space-y-4 pt-4 border-t border-[#E9E4DC]">
                  <div className="flex items-center justify-between">
                    <div>
                      <Label className="text-xs font-semibold text-[#111111]">Navigation Tabs Style & Colors</Label>
                      <p className="text-[11px] text-[#666666]">
                        Choose active tab highlight colors, container background tones, and tab shape styles.
                      </p>
                    </div>
                    <span className="rounded-full bg-[#FAF6EE] border border-[#E9E4DC] px-2 py-0.5 text-[10px] font-medium text-[#666666]">
                      16 Color Presets
                    </span>
                  </div>

                  {/* Tab Style Switcher (Pill, Rounded, Minimal) */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                      {
                        id: "pill",
                        label: "Pill (Default)",
                        desc: "Rounded capsule with smooth container",
                      },
                      {
                        id: "rounded",
                        label: "Rounded",
                        desc: "Soft curved tab buttons with borders",
                      },
                      {
                        id: "minimal",
                        label: "Minimal",
                        desc: "Underline indicator with clean spacing",
                      },
                    ].map((tabOption) => {
                      const isSelected = (draftSettings.branding.tabStyle || "pill") === tabOption.id;
                      return (
                        <button
                          key={tabOption.id}
                          type="button"
                          onClick={() =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, tabStyle: tabOption.id as any },
                            }))
                          }
                          className={cn(
                            "p-3 rounded-xl border text-left transition-all cursor-pointer",
                            isSelected
                              ? "border-[#111111] bg-white shadow-2xs ring-1 ring-[#111111]"
                              : "border-[#E9E4DC] bg-[#FAF8F5] hover:bg-white",
                          )}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-[#111111]">{tabOption.label}</span>
                            {isSelected && <Check className="size-3 text-[#111111]" />}
                          </div>
                          <p className="text-[10px] text-[#666666] mt-0.5">{tabOption.desc}</p>
                        </button>
                      );
                    })}
                  </div>

                  {/* Active Tab Highlight Color */}
                  <div className="space-y-3 pt-2">
                    <Label className="text-xs font-semibold text-[#111111]">Active Tab Color (16 Palettes)</Label>
                    <div className="flex flex-wrap items-center gap-2">
                      {TAB_COLOR_PALETTE.map((c) => {
                        const isSelected =
                          (draftSettings.branding.tabColor || "#FAF6EE").toLowerCase() === c.hex.toLowerCase();
                        return (
                          <button
                            key={c.hex}
                            type="button"
                            onClick={() =>
                              updateDraft((p) => ({
                                ...p,
                                branding: { ...p.branding, tabColor: c.hex },
                              }))
                            }
                            className={cn(
                              "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer",
                              isSelected
                                ? "border-[#111111] bg-white shadow-2xs font-semibold text-[#111111]"
                                : "border-[#E9E4DC] bg-[#FAF8F5] text-[#666666] hover:bg-white",
                            )}
                          >
                            <span
                              className="size-3.5 rounded-full shrink-0 border border-black/10"
                              style={{ backgroundColor: c.hex }}
                            />
                            <span>{c.name}</span>
                            {isSelected && <Check className="size-3 text-[#111111]" />}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-3 pt-1">
                      <Label className="text-xs text-[#666666]">Custom Hex:</Label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={draftSettings.branding.tabColor || "#FAF6EE"}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, tabColor: e.target.value },
                            }))
                          }
                          className="size-8 rounded-lg border border-[#E9E4DC] cursor-pointer"
                        />
                        <Input
                          value={draftSettings.branding.tabColor || "#FAF6EE"}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, tabColor: e.target.value },
                            }))
                          }
                          className="w-28 rounded-lg border-[#E9E4DC] text-xs h-8 uppercase font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Tab Container Background Color */}
                  <div className="space-y-3 pt-2">
                    <Label className="text-xs font-semibold text-[#111111]">Tab Bar Container Background</Label>
                    <div className="flex flex-wrap items-center gap-2">
                      {TAB_CONTAINER_PALETTE.map((c) => {
                        const isSelected =
                          (draftSettings.branding.tabContainerColor || "#FFFFFF").toLowerCase() ===
                          c.hex.toLowerCase();
                        return (
                          <button
                            key={c.hex}
                            type="button"
                            onClick={() =>
                              updateDraft((p) => ({
                                ...p,
                                branding: { ...p.branding, tabContainerColor: c.hex },
                              }))
                            }
                            className={cn(
                              "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer",
                              isSelected
                                ? "border-[#111111] bg-white shadow-2xs font-semibold text-[#111111]"
                                : "border-[#E9E4DC] bg-[#FAF8F5] text-[#666666] hover:bg-white",
                            )}
                          >
                            <span
                              className="size-3.5 rounded-full shrink-0 border border-black/10"
                              style={{ backgroundColor: c.hex }}
                            />
                            <span>{c.name}</span>
                            {isSelected && <Check className="size-3 text-[#111111]" />}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-3 pt-1">
                      <Label className="text-xs text-[#666666]">Custom Hex:</Label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={draftSettings.branding.tabContainerColor || "#FFFFFF"}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, tabContainerColor: e.target.value },
                            }))
                          }
                          className="size-8 rounded-lg border border-[#E9E4DC] cursor-pointer"
                        />
                        <Input
                          value={draftSettings.branding.tabContainerColor || "#FFFFFF"}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, tabContainerColor: e.target.value },
                            }))
                          }
                          className="w-28 rounded-lg border-[#E9E4DC] text-xs h-8 uppercase font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Live Tab Switcher Preview */}
                  <div className="p-3.5 rounded-xl border border-[#E9E4DC] bg-[#FAF8F5] space-y-2">
                    <p className="text-[10px] font-semibold text-[#888888] uppercase tracking-wider">
                      Live Sample Tab Row:
                    </p>
                    {draftSettings.branding.tabStyle === "minimal" ? (
                      <div className="flex items-center gap-6 border-b border-[#E9E4DC]">
                        <button
                          type="button"
                          className="pb-2 text-xs font-semibold border-b-2"
                          style={{
                            borderColor: draftSettings.branding.tabColor || draftSettings.branding.primaryColor,
                            color: draftSettings.branding.tabColor || draftSettings.branding.primaryColor,
                          }}
                        >
                          Overview
                        </button>
                        <button type="button" className="pb-2 text-xs font-medium text-[#666666] hover:text-[#111111]">
                          Tasks
                        </button>
                        <button type="button" className="pb-2 text-xs font-medium text-[#666666] hover:text-[#111111]">
                          Timeline
                        </button>
                      </div>
                    ) : draftSettings.branding.tabStyle === "rounded" ? (
                      <div
                        className="inline-flex items-center gap-1.5 p-1 rounded-xl border border-[#E9E4DC]"
                        style={{ backgroundColor: draftSettings.branding.tabContainerColor || "#FFFFFF" }}
                      >
                        <button
                          type="button"
                          className={cn(
                            "px-3 py-1.5 rounded-lg text-xs font-semibold shadow-2xs border border-[#E9E4DC]/60 transition-colors",
                            isDarkColor(draftSettings.branding.tabColor) ? "text-white" : "text-[#111111]",
                          )}
                          style={{ backgroundColor: draftSettings.branding.tabColor || "#FAF6EE" }}
                        >
                          Overview
                        </button>
                        <button
                          type="button"
                          className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#666666] hover:bg-[#FAF6EE]"
                        >
                          Tasks
                        </button>
                        <button
                          type="button"
                          className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#666666] hover:bg-[#FAF6EE]"
                        >
                          Timeline
                        </button>
                      </div>
                    ) : (
                      <div
                        className="inline-flex items-center gap-1 rounded-full border border-[#E9E4DC] p-1 transition-colors"
                        style={{ backgroundColor: draftSettings.branding.tabContainerColor || "#FFFFFF" }}
                      >
                        <button
                          type="button"
                          className={cn(
                            "rounded-full px-3 py-1 text-xs font-semibold shadow-2xs border border-[#E9E4DC]/60 transition-colors",
                            isDarkColor(draftSettings.branding.tabColor) ? "text-white" : "text-[#111111]",
                          )}
                          style={{ backgroundColor: draftSettings.branding.tabColor || "#FAF6EE" }}
                        >
                          Overview
                        </button>
                        <button
                          type="button"
                          className="rounded-full px-3 py-1 text-xs font-medium text-[#666666] hover:text-[#111111]"
                        >
                          Tasks
                        </button>
                        <button
                          type="button"
                          className="rounded-full px-3 py-1 text-xs font-medium text-[#666666] hover:text-[#111111]"
                        >
                          Timeline
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* 6. OVERVIEW & BANNER CARD COLOR */}
                <div className="space-y-4 pt-4 border-t border-[#E9E4DC]">
                  <div>
                    <Label className="text-xs font-semibold text-[#111111]">Overview & Banner Card Color</Label>
                    <p className="text-[11px] text-[#666666] mt-0.5">
                      Controls the hero summary cards at the top of My Tasks, Overview, Projects, and other workspace pages.
                    </p>
                  </div>

                  {/* Banner palette */}
                  <div className="flex flex-wrap items-center gap-2">
                    {BANNER_PALETTE.map((c) => {
                      const isSelected =
                        (draftSettings.branding.bannerBackgroundColor ?? "") === c.hex;
                      return (
                        <button
                          key={c.hex === "" ? "__default__" : c.hex}
                          type="button"
                          onClick={() =>
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, bannerBackgroundColor: c.hex },
                            }))
                          }
                          className={cn(
                            "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer",
                            isSelected
                              ? "border-[#111111] bg-white shadow-2xs font-semibold text-[#111111]"
                              : "border-[#E9E4DC] bg-[#FAF8F5] text-[#666666] hover:bg-white",
                          )}
                        >
                          <span
                            className="size-3.5 rounded-full shrink-0 border border-black/10"
                            style={{
                              background: c.hex
                                ? c.hex
                                : "linear-gradient(to right, #FAF6EE, #FDFBF7, #F7F2E7)",
                            }}
                          />
                          <span>{c.name}</span>
                          {isSelected && <Check className="size-3 text-[#111111]" />}
                        </button>
                      );
                    })}
                  </div>

                  {/* Custom hex + color picker */}
                  <div className="flex flex-wrap items-center gap-3">
                    <Label className="text-xs text-[#666666]">Custom Color:</Label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={draftSettings.branding.bannerBackgroundColor || "#FAF6EE"}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            branding: { ...p.branding, bannerBackgroundColor: e.target.value },
                          }))
                        }
                        className="size-8 rounded-lg border border-[#E9E4DC] cursor-pointer p-0.5 bg-white"
                      />
                      <input
                        type="text"
                        value={draftSettings.branding.bannerBackgroundColor || ""}
                        placeholder="#FAF6EE (or empty for gradient)"
                        maxLength={7}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === "" || /^#[0-9A-Fa-f]{0,6}$/.test(v)) {
                            updateDraft((p) => ({
                              ...p,
                              branding: { ...p.branding, bannerBackgroundColor: v },
                            }));
                          }
                        }}
                        className="w-36 rounded-lg border border-[#E9E4DC] px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-[#008080]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          branding: { ...p.branding, bannerBackgroundColor: "" },
                        }))
                      }
                      className="text-[11px] text-[#666666] underline hover:text-[#111111] cursor-pointer"
                    >
                      Reset to Gradient
                    </button>
                  </div>

                  {/* Live banner preview */}
                  <div
                    className={cn(
                      "rounded-xl border border-[#E9E4DC] p-4 flex items-center gap-3 transition-colors",
                      !draftSettings.branding.bannerBackgroundColor &&
                      "bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]",
                    )}
                    style={
                      draftSettings.branding.bannerBackgroundColor
                        ? { backgroundColor: draftSettings.branding.bannerBackgroundColor }
                        : undefined
                    }
                  >
                    <div
                      className="size-9 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: draftSettings.branding.primaryColor || "#008080" + "20" }}
                    >
                      <LayoutGrid
                        className="size-4"
                        style={{ color: draftSettings.branding.primaryColor || "#008080" }}
                      />
                    </div>
                    <div>
                      <p
                        className="text-sm font-bold"
                        style={{ color: draftSettings.branding.fontColor || "#111111" }}
                      >
                        Workspace Overview
                      </p>
                      <p
                        className="text-[11px]"
                        style={{ color: draftSettings.branding.mutedFontColor || "#666666" }}
                      >
                        Your projects, tasks, and progress at a glance.
                      </p>
                    </div>
                    <div className="ml-auto flex items-center gap-4">
                      <div className="text-center">
                        <p className="text-sm font-bold" style={{ color: draftSettings.branding.fontColor || "#111111" }}>6</p>
                        <p className="text-[10px]" style={{ color: draftSettings.branding.mutedFontColor || "#666666" }}>Projects</p>
                      </div>
                      <div className="text-center">
                        <p className="text-sm font-bold" style={{ color: draftSettings.branding.fontColor || "#111111" }}>3</p>
                        <p className="text-[10px]" style={{ color: draftSettings.branding.mutedFontColor || "#666666" }}>Tasks</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </TabsContent>

            {/* TAB 1B: LAYOUT */}
            <TabsContent value="layout" className="m-0 space-y-6">
              {(() => {
                const layoutCfg: WorkspaceLayoutSettings = {
                  ...DEFAULT_WORKSPACE_LAYOUT,
                  ...(draftSettings.layout || {}),
                };
                const setLayout = (patch: Partial<WorkspaceLayoutSettings>) =>
                  updateDraft((p) => ({
                    ...p,
                    layout: { ...DEFAULT_WORKSPACE_LAYOUT, ...(p.layout || {}), ...patch },
                  }));
                return (
                  <div className="rounded-2xl border border-[#E9E4DC] bg-white p-5 sm:p-6 shadow-2xs space-y-6">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div>
                        <h2 className="text-base font-bold text-[#111111]">Workspace & Dashboard Layout</h2>
                        <p className="text-xs text-[#666666]">
                          Customize sidebar placement, page width, density, dashboard grid columns, and default page views.
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setLayout(DEFAULT_WORKSPACE_LAYOUT)}
                        className="rounded-full border-[#E9E4DC] text-xs h-8 shrink-0"
                      >
                        <RotateCcw className="size-3 mr-1.5" />
                        Reset Layout
                      </Button>
                    </div>

                    {/* 1. Shell & Sidebar Layout */}
                    <div className="space-y-4 pt-2 border-t border-[#E9E4DC]">
                      <Label className="text-xs font-semibold text-[#111111]">Workspace Shell & Sidebar</Label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label className="text-xs text-[#666666]">Sidebar Position</Label>
                          <div className="grid grid-cols-2 gap-2">
                            {(["left", "right"] as const).map((pos) => (
                              <button
                                key={pos}
                                type="button"
                                onClick={() => setLayout({ sidebarPosition: pos })}
                                className={cn(
                                  "p-2.5 rounded-xl border text-xs font-medium capitalize transition-all cursor-pointer",
                                  layoutCfg.sidebarPosition === pos
                                    ? "border-[#111111] bg-white font-semibold text-[#111111] ring-1 ring-[#111111]"
                                    : "border-[#E9E4DC] bg-[#FAF8F5] text-[#666666] hover:bg-white",
                                )}
                              >
                                {pos === "left" ? "Left (Default)" : "Right"}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <Label className="text-xs text-[#666666]">Sidebar Width</Label>
                          <Select
                            value={layoutCfg.sidebarWidth}
                            onValueChange={(v: any) => setLayout({ sidebarWidth: v })}
                          >
                            <SelectTrigger className="rounded-xl border-[#E9E4DC] text-xs h-9">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="compact">Compact (210px)</SelectItem>
                              <SelectItem value="standard">Standard (240px - Default)</SelectItem>
                              <SelectItem value="wide">Wide (280px)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1.5">
                          <Label className="text-xs text-[#666666]">Content Container Width</Label>
                          <Select
                            value={layoutCfg.contentWidth}
                            onValueChange={(v: any) => setLayout({ contentWidth: v })}
                          >
                            <SelectTrigger className="rounded-xl border-[#E9E4DC] text-xs h-9">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="compact">Compact (1024px Centered)</SelectItem>
                              <SelectItem value="standard">Standard (1280px - Default)</SelectItem>
                              <SelectItem value="wide">Wide (1536px)</SelectItem>
                              <SelectItem value="full">Full Width (100%)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1.5">
                          <Label className="text-xs text-[#666666]">Page Spacing & Density</Label>
                          <Select
                            value={layoutCfg.pageDensity}
                            onValueChange={(v: any) => setLayout({ pageDensity: v })}
                          >
                            <SelectTrigger className="rounded-xl border-[#E9E4DC] text-xs h-9">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="compact">Compact (Tight Padding)</SelectItem>
                              <SelectItem value="comfortable">Comfortable (Default)</SelectItem>
                              <SelectItem value="spacious">Spacious (Airy Padding)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    </div>

                    {/* 2. Dashboard Grid & Card Layout */}
                    <div className="space-y-4 pt-4 border-t border-[#E9E4DC]">
                      <Label className="text-xs font-semibold text-[#111111]">Dashboard Grid & Cards</Label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label className="text-xs text-[#666666]">Dashboard Grid Columns</Label>
                          <div className="grid grid-cols-3 gap-2">
                            {(["2", "3", "4"] as const).map((cols) => (
                              <button
                                key={cols}
                                type="button"
                                onClick={() => setLayout({ dashboardGridColumns: cols })}
                                className={cn(
                                  "p-2 rounded-xl border text-xs font-medium transition-all cursor-pointer",
                                  layoutCfg.dashboardGridColumns === cols
                                    ? "border-[#111111] bg-white font-semibold text-[#111111] ring-1 ring-[#111111]"
                                    : "border-[#E9E4DC] bg-[#FAF8F5] text-[#666666] hover:bg-white",
                                )}
                              >
                                {cols} Cols {cols === "3" ? "(Default)" : ""}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <Label className="text-xs text-[#666666]">Card Gap / Spacing</Label>
                          <div className="grid grid-cols-3 gap-2">
                            {(["tight", "normal", "relaxed"] as const).map((sp) => (
                              <button
                                key={sp}
                                type="button"
                                onClick={() => setLayout({ cardSpacing: sp })}
                                className={cn(
                                  "p-2 rounded-xl border text-xs font-medium capitalize transition-all cursor-pointer",
                                  layoutCfg.cardSpacing === sp
                                    ? "border-[#111111] bg-white font-semibold text-[#111111] ring-1 ring-[#111111]"
                                    : "border-[#E9E4DC] bg-[#FAF8F5] text-[#666666] hover:bg-white",
                                )}
                              >
                                {sp}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <div className="flex items-center justify-between p-3.5 rounded-xl border border-[#E9E4DC] bg-[#FAF8F5]">
                          <div>
                            <p className="text-xs font-semibold text-[#111111]">Show Overview Hero Banners</p>
                            <p className="text-[11px] text-[#666666]">Display KPI summary banners at top of pages</p>
                          </div>
                          <Switch
                            checked={layoutCfg.showOverviewBanner}
                            onCheckedChange={(c) => setLayout({ showOverviewBanner: c })}
                          />
                        </div>
                        <div className="flex items-center justify-between p-3.5 rounded-xl border border-[#E9E4DC] bg-[#FAF8F5]">
                          <div>
                            <p className="text-xs font-semibold text-[#111111]">Show Quick Action Buttons</p>
                            <p className="text-[11px] text-[#666666]">Display quick Ask AI & New buttons in headers</p>
                          </div>
                          <Switch
                            checked={layoutCfg.showQuickActions}
                            onCheckedChange={(c) => setLayout({ showQuickActions: c })}
                          />
                        </div>
                      </div>
                    </div>

                    {/* 3. Default Page Views */}
                    <div className="space-y-4 pt-4 border-t border-[#E9E4DC]">
                      <Label className="text-xs font-semibold text-[#111111]">Default Page View Modes</Label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label className="text-xs text-[#666666]">Default Tasks View</Label>
                          <Select
                            value={layoutCfg.defaultTasksView}
                            onValueChange={(v: any) => setLayout({ defaultTasksView: v })}
                          >
                            <SelectTrigger className="rounded-xl border-[#E9E4DC] text-xs h-9">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="list">List Table (Default)</SelectItem>
                              <SelectItem value="board">Kanban Board</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs text-[#666666]">Default Projects View</Label>
                          <Select
                            value={layoutCfg.defaultProjectsView}
                            onValueChange={(v: any) => setLayout({ defaultProjectsView: v })}
                          >
                            <SelectTrigger className="rounded-xl border-[#E9E4DC] text-xs h-9">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="grid">Card Grid (Default)</SelectItem>
                              <SelectItem value="list">List Table</SelectItem>
                              <SelectItem value="board">Kanban Board</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </TabsContent>

            {/* TAB 2: NAVIGATION */}
            <TabsContent value="navigation" className="m-0 space-y-6">
              <div className="rounded-2xl border border-[#E9E4DC] bg-white p-5 sm:p-6 shadow-2xs space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-[#111111]">Navigation Management</h2>
                    <p className="text-xs text-[#666666]">
                      Reorder pages, toggle page visibility, customize labels, and set role visibility.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Label className="text-xs font-medium text-[#666666]">Default Landing Page:</Label>
                    <Select
                      value={draftSettings.navigation.defaultLandingPage}
                      onValueChange={(v) =>
                        updateDraft((p) => ({
                          ...p,
                          navigation: { ...p.navigation, defaultLandingPage: v },
                        }))
                      }
                    >
                      <SelectTrigger className="w-36 rounded-xl border-[#E9E4DC] text-xs h-8">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {draftSettings.navigation.items.map((item) => (
                          <SelectItem key={item.id} value={item.path}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Navigation Items List */}
                <div className="divide-y divide-[#E9E4DC] rounded-xl border border-[#E9E4DC] overflow-hidden">
                  {draftSettings.navigation.items.map((item, index) => {
                    const IconComp = ICON_MAP[item.icon] || LayoutGrid;
                    return (
                      <div
                        key={item.id}
                        className={cn(
                          "flex items-center justify-between gap-3 p-3 transition-colors",
                          item.enabled ? "bg-white hover:bg-[#FAF8F5]" : "bg-gray-50/60 opacity-60",
                        )}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {/* Reorder Up/Down */}
                          <div className="flex flex-col gap-0.5">
                            <button
                              type="button"
                              onClick={() => moveNavItem(index, "up")}
                              disabled={index === 0}
                              className="p-0.5 text-[#888888] hover:text-[#111111] disabled:opacity-30 cursor-pointer"
                              title="Move up"
                            >
                              <ArrowUp className="size-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveNavItem(index, "down")}
                              disabled={index === draftSettings.navigation.items.length - 1}
                              className="p-0.5 text-[#888888] hover:text-[#111111] disabled:opacity-30 cursor-pointer"
                              title="Move down"
                            >
                              <ArrowDown className="size-3" />
                            </button>
                          </div>

                          <div className="size-8 rounded-lg bg-[#FAF6EE] border border-[#E9E4DC] flex items-center justify-center shrink-0">
                            <IconComp className="size-4 text-[#111111]" />
                          </div>

                          <div className="min-w-0">
                            <input
                              type="text"
                              value={item.label}
                              onChange={(e) =>
                                updateDraft((prev) => ({
                                  ...prev,
                                  navigation: {
                                    ...prev.navigation,
                                    items: prev.navigation.items.map((it) =>
                                      it.id === item.id ? { ...it, label: e.target.value } : it,
                                    ),
                                  },
                                }))
                              }
                              className="text-xs font-semibold text-[#111111] bg-transparent border-b border-transparent hover:border-[#CCCCCC] focus:border-[#008080] outline-none px-1"
                            />
                            <p className="text-[11px] text-[#888888] px-1 truncate">{item.path}</p>
                          </div>
                        </div>

                        {/* Role Pills & Toggle */}
                        <div className="flex items-center gap-3 shrink-0">
                          <div className="hidden sm:flex items-center gap-1">
                            {(["admin", "manager", "member"] as Role[]).map((r) => {
                              const active = item.rolesAllowed?.includes(r);
                              return (
                                <button
                                  key={r}
                                  type="button"
                                  onClick={() => toggleRoleForNavItem(item.id, r)}
                                  className={cn(
                                    "px-2 py-0.5 rounded-full text-[10px] font-medium transition-colors cursor-pointer border",
                                    active
                                      ? "border-teal-300 bg-teal-50 text-teal-800"
                                      : "border-gray-200 bg-white text-gray-400 hover:text-gray-700",
                                  )}
                                >
                                  {r === "admin" ? "Admin" : r === "manager" ? "Manager" : "Member"}
                                </button>
                              );
                            })}
                          </div>

                          <Switch
                            checked={item.enabled}
                            onCheckedChange={(checked) => toggleNavItem(item.id, checked)}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </TabsContent>

            {/* TAB 3: MEMBERS & PERMISSIONS */}
            <TabsContent value="permissions" className="m-0 space-y-6">
              <div className="rounded-2xl border border-[#E9E4DC] bg-white p-5 sm:p-6 shadow-2xs space-y-6">
                <div>
                  <h2 className="text-base font-bold text-[#111111]">Member Access & Permissions</h2>
                  <p className="text-xs text-[#666666]">
                    Configure default permissions for each workspace role, with granular member overrides.
                  </p>
                </div>

                {/* Role Matrix */}
                <div className="space-y-4">
                  {(["admin", "manager", "member"] as Role[]).map((role) => {
                    const matrix = draftSettings.permissions.roleDefaults[role];
                    return (
                      <div key={role} className="rounded-xl border border-[#E9E4DC] bg-[#FAF8F5] p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-xs uppercase tracking-wider text-[#111111]">
                              {ROLE_LABEL[role]}
                            </span>
                            <span className="text-[11px] text-[#777777]">
                              {role === "admin"
                                ? "Full workspace ownership & administrative rights"
                                : role === "manager"
                                  ? "Project oversight, team management & task delegation"
                                  : "Individual contributor with assigned work access"}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                          <label className="flex items-center gap-2 text-xs text-[#333333] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={matrix?.projects.create}
                              disabled={role === "admin"}
                              onChange={(e) =>
                                updateDraft((p) => ({
                                  ...p,
                                  permissions: {
                                    ...p.permissions,
                                    roleDefaults: {
                                      ...p.permissions.roleDefaults,
                                      [role]: {
                                        ...matrix,
                                        projects: { ...matrix.projects, create: e.target.checked },
                                      },
                                    },
                                  },
                                }))
                              }
                              className="rounded border-[#CCCCCC] text-[#008080]"
                            />
                            <span>Create Projects</span>
                          </label>

                          <label className="flex items-center gap-2 text-xs text-[#333333] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={matrix?.tasks.assignOthers}
                              disabled={role === "admin"}
                              onChange={(e) =>
                                updateDraft((p) => ({
                                  ...p,
                                  permissions: {
                                    ...p.permissions,
                                    roleDefaults: {
                                      ...p.permissions.roleDefaults,
                                      [role]: {
                                        ...matrix,
                                        tasks: { ...matrix.tasks, assignOthers: e.target.checked },
                                      },
                                    },
                                  },
                                }))
                              }
                              className="rounded border-[#CCCCCC] text-[#008080]"
                            />
                            <span>Assign Tasks to Others</span>
                          </label>

                          <label className="flex items-center gap-2 text-xs text-[#333333] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={matrix?.crm.create}
                              disabled={role === "admin"}
                              onChange={(e) =>
                                updateDraft((p) => ({
                                  ...p,
                                  permissions: {
                                    ...p.permissions,
                                    roleDefaults: {
                                      ...p.permissions.roleDefaults,
                                      [role]: {
                                        ...matrix,
                                        crm: { ...matrix.crm, create: e.target.checked },
                                      },
                                    },
                                  },
                                }))
                              }
                              className="rounded border-[#CCCCCC] text-[#008080]"
                            />
                            <span>Manage Sales CRM</span>
                          </label>

                          <label className="flex items-center gap-2 text-xs text-[#333333] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={matrix?.ai.callAgent}
                              disabled={role === "admin"}
                              onChange={(e) =>
                                updateDraft((p) => ({
                                  ...p,
                                  permissions: {
                                    ...p.permissions,
                                    roleDefaults: {
                                      ...p.permissions.roleDefaults,
                                      [role]: {
                                        ...matrix,
                                        ai: { ...matrix.ai, callAgent: e.target.checked },
                                      },
                                    },
                                  },
                                }))
                              }
                              className="rounded border-[#CCCCCC] text-[#008080]"
                            />
                            <span>Call Agent & Voice AI</span>
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Per-Member Access, Features, Pages & AI Overrides */}
                <div className="space-y-4 pt-5 border-t border-[#E9E4DC]">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-[#111111]">Per-Member Access & Feature Overrides</h3>
                      <p className="text-[11px] text-[#666666]">
                        Turn specific features, pages, Full AI Assistant, or Side AI Chat on or off for an individual member.
                      </p>
                    </div>
                    <Select
                      value={selectedMemberId || state.members[0]?.id || ""}
                      onValueChange={setSelectedMemberId}
                    >
                      <SelectTrigger className="w-full sm:w-64 rounded-xl border-[#E9E4DC] text-xs h-9 bg-[#FAF8F5]">
                        <SelectValue placeholder="Select a team member..." />
                      </SelectTrigger>
                      <SelectContent>
                        {state.members.map((m) => (
                          <SelectItem key={m.id} value={m.id}>
                            {m.name} ({ROLE_LABEL[m.role]})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {(() => {
                    const targetMemberId = selectedMemberId || state.members[0]?.id || "";
                    const targetMember = state.members.find((m) => m.id === targetMemberId);
                    if (!targetMember) {
                      return (
                        <p className="text-xs text-[#888888] py-4 text-center rounded-xl border border-dashed border-[#E9E4DC]">
                          No workspace members found.
                        </p>
                      );
                    }
                    const override = draftSettings.permissions.memberOverrides?.[targetMember.id] || {};
                    const setMemberOverride = (patch: Partial<typeof override>) =>
                      updateDraft((p) => ({
                        ...p,
                        permissions: {
                          ...p.permissions,
                          memberOverrides: {
                            ...(p.permissions.memberOverrides || {}),
                            [targetMember.id]: {
                              ...(p.permissions.memberOverrides?.[targetMember.id] || {}),
                              ...patch,
                            },
                          },
                        },
                      }));

                    const featureList: Array<{ key: string; label: string }> = [
                      { key: "projects", label: "Projects" },
                      { key: "tasks", label: "My Tasks" },
                      { key: "salesCrm", label: "Sales CRM" },
                      { key: "beacon", label: "Testing" },
                      { key: "calendar", label: "Calendar" },
                      { key: "timeline", label: "Timeline" },
                      { key: "reports", label: "Reports & Analytics" },
                      { key: "documents", label: "Documents" },
                      { key: "notes", label: "Notes" },
                    ];

                    return (
                      <div className="rounded-xl border border-[#E9E4DC] bg-[#FAF8F5] p-4 space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E9E4DC]">
                          <div>
                            <p className="text-xs font-bold text-[#111111]">
                              {targetMember.name}{" "}
                              <span className="ml-1.5 rounded-full bg-white border border-[#E9E4DC] px-2 py-0.5 text-[10px] font-medium text-[#666666]">
                                {ROLE_LABEL[targetMember.role]}
                              </span>
                            </p>
                            <p className="text-[11px] text-[#666666]">{targetMember.email}</p>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              updateDraft((p) => {
                                const nextOverrides = { ...(p.permissions.memberOverrides || {}) };
                                delete nextOverrides[targetMember.id];
                                return {
                                  ...p,
                                  permissions: { ...p.permissions, memberOverrides: nextOverrides },
                                };
                              })
                            }
                            className="rounded-full border-[#E9E4DC] text-[11px] h-7"
                          >
                            <RotateCcw className="size-3 mr-1" />
                            Reset Member Overrides
                          </Button>
                        </div>

                        {/* AI Access (Full AI Page vs Side AI Chat) */}
                        <div className="space-y-2.5">
                          <Label className="text-xs font-semibold text-[#111111]">AI Assistant & Chat Access</Label>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="flex items-center justify-between p-3 rounded-xl border border-[#E9E4DC] bg-white">
                              <div>
                                <p className="text-xs font-semibold text-[#111111]">Full AI Assistant (/ai Page)</p>
                                <p className="text-[10px] text-[#666666]">Allow opening the dedicated AI workspace page</p>
                              </div>
                              <Switch
                                checked={override.aiAccess !== false}
                                onCheckedChange={(c) => setMemberOverride({ aiAccess: c })}
                              />
                            </div>
                            <div className="flex items-center justify-between p-3 rounded-xl border border-[#E9E4DC] bg-white">
                              <div>
                                <p className="text-xs font-semibold text-[#111111]">Side AI Chat (Floating Icon & Dock)</p>
                                <p className="text-[10px] text-[#666666]">Show floating AI chat icon and side drawer</p>
                              </div>
                              <Switch
                                checked={override.sideAiChat !== false}
                                onCheckedChange={(c) => setMemberOverride({ sideAiChat: c })}
                              />
                            </div>
                          </div>
                        </div>

                        {/* Per-Member Feature Toggles */}
                        <div className="space-y-2.5">
                          <Label className="text-xs font-semibold text-[#111111]">Member Feature Toggles</Label>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                            {featureList.map((feat) => {
                              const enabled = override.features?.[feat.key] !== false;
                              return (
                                <div
                                  key={feat.key}
                                  className="flex items-center justify-between px-3 py-2 rounded-xl border border-[#E9E4DC] bg-white"
                                >
                                  <span className="text-xs font-medium text-[#111111] truncate">{feat.label}</span>
                                  <Switch
                                    checked={enabled}
                                    onCheckedChange={(c) =>
                                      setMemberOverride({
                                        features: { ...(override.features || {}), [feat.key]: c },
                                      })
                                    }
                                  />
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Per-Member Page Visibility */}
                        <div className="space-y-2.5">
                          <Label className="text-xs font-semibold text-[#111111]">Member Page Visibility</Label>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                            {draftSettings.navigation.items.map((nav) => {
                              const allowed = override.pages?.[nav.id] !== false;
                              return (
                                <div
                                  key={nav.id}
                                  className="flex items-center justify-between px-3 py-2 rounded-xl border border-[#E9E4DC] bg-white"
                                >
                                  <span className="text-xs font-medium text-[#111111] truncate">{nav.label}</span>
                                  <Switch
                                    checked={allowed}
                                    onCheckedChange={(c) =>
                                      setMemberOverride({
                                        pages: { ...(override.pages || {}), [nav.id]: c },
                                      })
                                    }
                                  />
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            </TabsContent>

            {/* TAB 4: DASHBOARD LAYOUT */}
            <TabsContent value="dashboard" className="m-0 space-y-6">
              <div className="rounded-2xl border border-[#E9E4DC] bg-white p-5 sm:p-6 shadow-2xs space-y-6">
                <div>
                  <h2 className="text-base font-bold text-[#111111]">Dashboard Layout</h2>
                  <p className="text-xs text-[#666666]">Customize widgets, card order, and default overview metrics.</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl border border-[#E9E4DC] p-3.5 space-y-2 bg-[#FAF8F5]">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-[#111111]">Overdue Tasks Card</Label>
                      <Switch
                        checked={draftSettings.dashboard.showOverdueCard}
                        onCheckedChange={(c) =>
                          updateDraft((p) => ({
                            ...p,
                            dashboard: { ...p.dashboard, showOverdueCard: c },
                          }))
                        }
                      />
                    </div>
                    <p className="text-[11px] text-[#666666]">Displays urgent warnings for overdue milestones.</p>
                  </div>

                  <div className="rounded-xl border border-[#E9E4DC] p-3.5 space-y-2 bg-[#FAF8F5]">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-[#111111]">Reports Summary</Label>
                      <Switch
                        checked={draftSettings.dashboard.showReportsCard}
                        onCheckedChange={(c) =>
                          updateDraft((p) => ({
                            ...p,
                            dashboard: { ...p.dashboard, showReportsCard: c },
                          }))
                        }
                      />
                    </div>
                    <p className="text-[11px] text-[#666666]">Shows portfolio delivery health on the overview page.</p>
                  </div>

                  <div className="rounded-xl border border-[#E9E4DC] p-3.5 space-y-2 bg-[#FAF8F5]">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-[#111111]">Side AI Assistant Dock</Label>
                      <Switch
                        checked={draftSettings.dashboard.enableAiPanel}
                        onCheckedChange={(c) =>
                          updateDraft((p) => ({
                            ...p,
                            dashboard: { ...p.dashboard, enableAiPanel: c },
                          }))
                        }
                      />
                    </div>
                    <p className="text-[11px] text-[#666666]">Enables the collapsible side assistant on desktop.</p>
                  </div>
                </div>

                {/* Dashboard Widgets List */}
                <div className="space-y-2">
                  <Label className="text-xs font-semibold text-[#111111]">Dashboard Widget Arrangement</Label>
                  <div className="divide-y divide-[#E9E4DC] rounded-xl border border-[#E9E4DC] overflow-hidden">
                    {draftSettings.dashboard.widgets.map((widget, i) => (
                      <div key={widget.id} className="flex items-center justify-between p-3 bg-white">
                        <div className="flex items-center gap-2.5">
                          <GripVertical className="size-4 text-[#AAAAAA]" />
                          <span className="text-xs font-medium text-[#111111]">{widget.title}</span>
                        </div>
                        <Switch
                          checked={widget.enabled}
                          onCheckedChange={(checked) =>
                            updateDraft((p) => ({
                              ...p,
                              dashboard: {
                                ...p.dashboard,
                                widgets: p.dashboard.widgets.map((w) =>
                                  w.id === widget.id ? { ...w, enabled: checked } : w,
                                ),
                              },
                            }))
                          }
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </TabsContent>

            {/* TAB 5: AI ASSISTANT */}
            <TabsContent value="ai" className="m-0 space-y-6">
              <div className="rounded-2xl border border-[#E9E4DC] bg-white p-5 sm:p-6 shadow-2xs space-y-6">
                <div>
                  <h2 className="text-base font-bold text-[#111111]">AI Assistant Control Center</h2>
                  <p className="text-xs text-[#666666]">
                    Configure AI availability, tool execution permissions, voice capabilities, and workspace prompts.
                  </p>
                </div>

                <div className="flex items-center justify-between p-4 rounded-xl border border-[#E9E4DC] bg-[#FAF8F5]">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-semibold text-[#111111]">Workspace AI Assistant Master Switch</p>
                      {(entitlements?.aiAssistant === false || aiPolicy?.mode === "disabled") && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                          <Lock className="size-2.5" />
                          Locked by Super Admin
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#666666]">
                      When disabled, Askivo AI is turned off for all non-admin members across chat and shortcuts.
                    </p>
                  </div>
                  <Switch
                    checked={
                      entitlements?.aiAssistant === false || aiPolicy?.mode === "disabled"
                        ? false
                        : draftSettings.ai.enabled
                    }
                    disabled={entitlements?.aiAssistant === false || aiPolicy?.mode === "disabled"}
                    onCheckedChange={(c) =>
                      updateDraft((p) => ({ ...p, ai: { ...p.ai, enabled: c } }))
                    }
                  />
                </div>

                {/* Side AI Chat Floating Icon Customization */}
                <div className="rounded-xl border border-[#E9E4DC] bg-[#FAF8F5] p-4 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-[#111111]">Side AI Chat Floating Icon</p>
                      <p className="text-[11px] text-[#666666]">
                        Show or hide the bottom-right floating AI chat button, and customize its icon and colors.
                      </p>
                    </div>
                    <Switch
                      checked={draftSettings.ai.launcherEnabled !== false}
                      onCheckedChange={(c) =>
                        updateDraft((p) => ({ ...p, ai: { ...p.ai, launcherEnabled: c } }))
                      }
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                    {/* Icon Selector */}
                    <div className="space-y-2">
                      <Label className="text-xs font-semibold text-[#111111]">Launcher Icon</Label>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { id: "bot", label: "Bot", Icon: Bot },
                            { id: "sparkles", label: "Sparkles", Icon: Sparkles },
                            { id: "message", label: "Chat", Icon: MessageSquare },
                            { id: "zap", label: "Bolt", Icon: Zap },
                            { id: "brain", label: "Brain", Icon: Brain },
                            { id: "wand", label: "Magic", Icon: Wand2 },
                          ] as const
                        ).map(({ id, label, Icon }) => {
                          const selected = (draftSettings.ai.launcherIcon || "bot") === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() =>
                                updateDraft((p) => ({ ...p, ai: { ...p.ai, launcherIcon: id } }))
                              }
                              className={cn(
                                "flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium transition-all cursor-pointer",
                                selected
                                  ? "border-[#111111] bg-white font-semibold text-[#111111] ring-1 ring-[#111111]"
                                  : "border-[#E9E4DC] bg-white/60 text-[#666666] hover:bg-white",
                              )}
                            >
                              <Icon className="size-3.5 shrink-0" />
                              <span>{label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Live Launcher Preview + Status Dot */}
                    <div className="space-y-2">
                      <Label className="text-xs font-semibold text-[#111111]">Live Button Preview</Label>
                      <div className="flex items-center justify-between p-3 rounded-xl border border-[#E9E4DC] bg-white">
                        <div className="flex items-center gap-3">
                          {(() => {
                            const iconMap = {
                              bot: Bot,
                              sparkles: Sparkles,
                              message: MessageSquare,
                              zap: Zap,
                              brain: Brain,
                              wand: Wand2,
                            };
                            const LauncherIconComp = iconMap[draftSettings.ai.launcherIcon || "bot"] || Bot;
                            return (
                              <div
                                className={cn(
                                  "relative flex size-12 items-center justify-center rounded-full shadow-md transition-all",
                                  draftSettings.ai.launcherEnabled === false && "opacity-35",
                                )}
                                style={{
                                  backgroundColor: draftSettings.ai.launcherColor || "#111111",
                                  color: draftSettings.ai.launcherIconColor || "#FFFFFF",
                                }}
                              >
                                <LauncherIconComp className="size-5" />
                                {draftSettings.ai.launcherShowStatusDot !== false && (
                                  <span className="absolute -top-0.5 -right-0.5 size-3 rounded-full border-2 border-white bg-emerald-500" />
                                )}
                              </div>
                            );
                          })()}
                          <div>
                            <p className="text-xs font-semibold text-[#111111]">
                              {draftSettings.ai.launcherEnabled === false ? "Hidden" : "Visible"}
                            </p>
                            <p className="text-[10px] text-[#666666]">Bottom-right floating launcher</p>
                          </div>
                        </div>
                        <label className="flex items-center gap-2 text-[11px] text-[#555555] cursor-pointer">
                          <Switch
                            checked={draftSettings.ai.launcherShowStatusDot !== false}
                            onCheckedChange={(c) =>
                              updateDraft((p) => ({ ...p, ai: { ...p.ai, launcherShowStatusDot: c } }))
                            }
                          />
                          <span>Status Dot</span>
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Launcher Colors */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                    <div className="space-y-1.5">
                      <Label className="text-xs text-[#666666]">Button Background Color</Label>
                      <div className="flex items-center gap-2 flex-wrap">
                        {["#111111", "#008080", "#059669", "#0284C7", "#4F46E5", "#7C3AED", "#E11D48", "#FFFFFF"].map(
                          (hex) => (
                            <button
                              key={hex}
                              type="button"
                              onClick={() =>
                                updateDraft((p) => ({ ...p, ai: { ...p.ai, launcherColor: hex } }))
                              }
                              className={cn(
                                "size-6 rounded-full border transition-transform cursor-pointer",
                                (draftSettings.ai.launcherColor || "#111111").toLowerCase() === hex.toLowerCase()
                                  ? "ring-2 ring-offset-1 ring-[#111111] scale-110"
                                  : "border-black/15",
                              )}
                              style={{ backgroundColor: hex }}
                              title={hex}
                            />
                          ),
                        )}
                        <input
                          type="color"
                          value={draftSettings.ai.launcherColor || "#111111"}
                          onChange={(e) =>
                            updateDraft((p) => ({ ...p, ai: { ...p.ai, launcherColor: e.target.value } }))
                          }
                          className="size-7 rounded-lg border border-[#E9E4DC] cursor-pointer"
                        />
                        <Input
                          value={draftSettings.ai.launcherColor || "#111111"}
                          onChange={(e) =>
                            updateDraft((p) => ({ ...p, ai: { ...p.ai, launcherColor: e.target.value } }))
                          }
                          className="w-24 rounded-lg border-[#E9E4DC] text-xs h-7 uppercase font-mono"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs text-[#666666]">Icon Color</Label>
                      <div className="flex items-center gap-2 flex-wrap">
                        {["#FFFFFF", "#111111", "#008080", "#10B981", "#F59E0B", "#38BDF8"].map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() =>
                              updateDraft((p) => ({ ...p, ai: { ...p.ai, launcherIconColor: hex } }))
                            }
                            className={cn(
                              "size-6 rounded-full border transition-transform cursor-pointer",
                              (draftSettings.ai.launcherIconColor || "#FFFFFF").toLowerCase() === hex.toLowerCase()
                                ? "ring-2 ring-offset-1 ring-[#111111] scale-110"
                                : "border-black/15",
                            )}
                            style={{ backgroundColor: hex }}
                            title={hex}
                          />
                        ))}
                        <input
                          type="color"
                          value={draftSettings.ai.launcherIconColor || "#FFFFFF"}
                          onChange={(e) =>
                            updateDraft((p) => ({ ...p, ai: { ...p.ai, launcherIconColor: e.target.value } }))
                          }
                          className="size-7 rounded-lg border border-[#E9E4DC] cursor-pointer"
                        />
                        <Input
                          value={draftSettings.ai.launcherIconColor || "#FFFFFF"}
                          onChange={(e) =>
                            updateDraft((p) => ({ ...p, ai: { ...p.ai, launcherIconColor: e.target.value } }))
                          }
                          className="w-24 rounded-lg border-[#E9E4DC] text-xs h-7 uppercase font-mono"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-[#111111]">Default AI Model</Label>
                    <Select
                      value={draftSettings.ai.defaultModel}
                      onValueChange={(v) =>
                        updateDraft((p) => ({ ...p, ai: { ...p.ai, defaultModel: v } }))
                      }
                    >
                      <SelectTrigger className="rounded-xl border-[#E9E4DC] text-xs h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="gemini-2.5-flash">Gemini 2.5 Flash (Fastest, Recommended)</SelectItem>
                        <SelectItem value="gemini-3.5-flash">Gemini 3.5 Flash</SelectItem>
                        <SelectItem value="gpt-4o">OpenAI GPT-4o</SelectItem>
                        <SelectItem value="gpt-4o-mini">OpenAI GPT-4o Mini</SelectItem>
                        <SelectItem value="openrouter-free">OpenRouter Free Router</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-[#111111]">Sensitive Actions Confirmation</Label>
                    <div className="flex items-center justify-between h-9 px-3 rounded-xl border border-[#E9E4DC] bg-[#FAF8F5]">
                      <span className="text-xs text-[#333333]">Require confirmation for deletions</span>
                      <Switch
                        checked={draftSettings.ai.requireConfirmationForSensitive}
                        onCheckedChange={(c) =>
                          updateDraft((p) => ({
                            ...p,
                            ai: { ...p.ai, requireConfirmationForSensitive: c },
                          }))
                        }
                      />
                    </div>
                  </div>
                </div>

                {/* AI Tool Permissions Organized by 6 Functional Areas */}
                <div className="space-y-4 pt-1">
                  <div>
                    <Label className="text-xs font-semibold text-[#111111]">
                      Authorized AI Operations by Functional Area (29 Tools)
                    </Label>
                    <p className="text-[11px] text-[#666666]">
                      Enable or disable tools across the 6 core operational capabilities. Unchecking a tool strictly blocks the AI from executing it.
                    </p>
                  </div>

                  <div className="space-y-4">
                    {AI_TOOL_CATEGORIES.map((cat, idx) => {
                      const totalTools = cat.tools.length;
                      const activeTools = cat.tools.filter((t) => draftSettings.ai.tools[t.id] !== false).length;
                      const allActive = activeTools === totalTools;

                      const toggleCategory = (enable: boolean) => {
                        updateDraft((p) => {
                          const nextTools = { ...p.ai.tools };
                          cat.tools.forEach((t) => {
                            nextTools[t.id] = enable;
                          });
                          return {
                            ...p,
                            ai: { ...p.ai, tools: nextTools },
                          };
                        });
                      };

                      return (
                        <div
                          key={cat.id}
                          className="rounded-xl border border-[#E9E4DC] bg-[#FAF8F5] p-4 space-y-3"
                        >
                          {/* Category Header */}
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-[#E9E4DC]/70 pb-2.5">
                            <div className="flex items-center gap-2">
                              <span className="flex size-5 items-center justify-center rounded-full bg-[#111111] text-white text-[10px] font-bold shrink-0">
                                {idx + 1}
                              </span>
                              <div>
                                <h3 className="text-xs font-bold text-[#111111]">{cat.name}</h3>
                                <p className="text-[10px] text-[#777777]">{cat.description}</p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                              <span className="text-[10px] font-medium text-[#666666] bg-white px-2 py-0.5 rounded-full border border-[#E9E4DC]">
                                {activeTools}/{totalTools} active
                              </span>
                              <Switch
                                checked={allActive}
                                onCheckedChange={(c) => toggleCategory(c)}
                                aria-label={`Toggle all ${cat.name}`}
                              />
                            </div>
                          </div>

                          {/* Individual Tools Grid */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                            {cat.tools.map((t) => {
                              const isChecked = draftSettings.ai.tools[t.id] !== false;
                              return (
                                <label
                                  key={t.id}
                                  className={cn(
                                    "flex items-start gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors",
                                    isChecked
                                      ? "border-[#E9E4DC] bg-white hover:border-[#008080]/50"
                                      : "border-gray-200/80 bg-gray-50/60 opacity-60 hover:opacity-80",
                                  )}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={(e) =>
                                      updateDraft((p) => ({
                                        ...p,
                                        ai: {
                                          ...p.ai,
                                          tools: { ...p.ai.tools, [t.id]: e.target.checked },
                                        },
                                      }))
                                    }
                                    className="mt-0.5 rounded border-[#CCCCCC] text-[#008080] shrink-0"
                                  />
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-semibold text-[#111111] text-[11px] leading-tight">
                                        {t.name}
                                      </span>
                                      <code className="text-[9px] text-[#888888] font-mono bg-gray-100 px-1 py-0.2 rounded">
                                        {t.id}
                                      </code>
                                      {t.isDestructive && (
                                        <span className="text-[9px] font-semibold text-amber-700 bg-amber-100/70 border border-amber-200 px-1.5 py-0.2 rounded-full">
                                          Destructive
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[10px] text-[#666666] leading-snug">{t.description}</p>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </TabsContent>

            {/* TAB 6: API MANAGEMENT */}
            <TabsContent value="api" className="m-0 space-y-6">
              <div className="rounded-2xl border border-[#E9E4DC] bg-white p-5 sm:p-6 shadow-2xs space-y-6">
                <div>
                  <h2 className="text-base font-bold text-[#111111]">Centralized AI API Management</h2>
                  <p className="text-xs text-[#666666]">
                    Configure shared workspace API keys, select fallback providers, and test live connectivity.
                  </p>
                </div>

                {/* Configuration Mode */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    {
                      id: "workspace" as ApiMode,
                      title: "Workspace API",
                      desc: "All members use the shared workspace API key configured below.",
                    },
                    {
                      id: "hybrid" as ApiMode,
                      title: "Hybrid (Default)",
                      desc: "Shared API is default, but members may use personal keys if allowed.",
                    },
                    {
                      id: "personal" as ApiMode,
                      title: "Personal Keys Only",
                      desc: "Each member enters their own personal API key in Settings.",
                    },
                  ].map((mode) => {
                    const isSelected = draftSettings.apiManagement.mode === mode.id;
                    const modeAllowed = isAiModeAllowedByPlatform(mode.id);
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        disabled={!modeAllowed}
                        onClick={() => {
                          if (!modeAllowed) return;
                          updateDraft((p) => ({
                            ...p,
                            apiManagement: { ...p.apiManagement, mode: mode.id },
                          }));
                        }}
                        className={cn(
                          "p-3.5 rounded-xl border text-left transition-all space-y-1",
                          !modeAllowed
                            ? "opacity-55 cursor-not-allowed border-[#E9E4DC] bg-[#F5F2EC]"
                            : isSelected
                              ? "cursor-pointer border-[#008080] bg-teal-50/50 shadow-2xs"
                              : "cursor-pointer border-[#E9E4DC] bg-[#FAF8F5] hover:bg-white",
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#111111]">{mode.title}</span>
                          {!modeAllowed ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-800">
                              <Lock className="size-3" />
                              Locked
                            </span>
                          ) : (
                            isSelected && <Check className="size-3.5 text-[#008080]" />
                          )}
                        </div>
                        <p className="text-[11px] text-[#666666] leading-relaxed">{mode.desc}</p>
                      </button>
                    );
                  })}
                </div>

                {/* Shared Key & Provider Config */}
                <div className="rounded-xl border border-[#E9E4DC] bg-[#FAF8F5] p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-[#111111]">Shared Workspace AI Key</p>
                      <p className="text-[11px] text-[#666666]">
                        Encrypted with AES-256-GCM. Never leaked to frontend responses or browsers.
                      </p>
                    </div>
                    {draftSettings.apiManagement.hasSharedKey && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                        <CheckCircle2 className="size-3" />
                        Key saved
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-[#111111]">AI Provider</Label>
                      <Select
                        value={draftSettings.apiManagement.sharedProvider}
                        onValueChange={(v: AiProvider) =>
                          updateDraft((p) => ({
                            ...p,
                            apiManagement: { ...p.apiManagement, sharedProvider: v },
                          }))
                        }
                      >
                        <SelectTrigger className="rounded-xl border-[#E9E4DC] bg-white text-xs h-9">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="gemini">Google Gemini</SelectItem>
                          <SelectItem value="openai">OpenAI</SelectItem>
                          <SelectItem value="openrouter">OpenRouter</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-[#111111]">Model Identifier</Label>
                      <Input
                        value={draftSettings.apiManagement.sharedModel}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            apiManagement: { ...p.apiManagement, sharedModel: e.target.value },
                          }))
                        }
                        placeholder="e.g. gemini-2.5-flash or gpt-4o"
                        className="rounded-xl border-[#E9E4DC] bg-white text-xs h-9"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-[#111111]">
                      {draftSettings.apiManagement.hasSharedKey
                        ? "Update Shared API Key (Leave blank to keep existing key)"
                        : "Enter Shared API Key"}
                    </Label>
                    <div className="flex gap-2">
                      <Input
                        type="password"
                        value={newSharedApiKey}
                        onChange={(e) => setNewSharedApiKey(e.target.value)}
                        placeholder={
                          draftSettings.apiManagement.hasSharedKey
                            ? draftSettings.apiManagement.sharedKeyMasked || "••••••••••••••••••••••••"
                            : "Enter provider API key (e.g. AIzaSy... or sk-...)"
                        }
                        className="rounded-xl border-[#E9E4DC] bg-white text-xs h-9 font-mono"
                      />
                      <Button
                        type="button"
                        onClick={handleTestConnection}
                        disabled={isTesting || (!newSharedApiKey && !draftSettings.apiManagement.hasSharedKey)}
                        className="h-9 gap-1.5 rounded-xl border border-[#E9E4DC] bg-white text-xs font-medium text-[#111111] hover:bg-[#FAF6EE] shadow-2xs shrink-0 cursor-pointer"
                      >
                        {isTesting ? <RefreshCw className="size-3.5 animate-spin" /> : <Terminal className="size-3.5" />}
                        <span>Test Connection</span>
                      </Button>
                    </div>
                  </div>

                  {testResult && (
                    <div
                      className={cn(
                        "p-3 rounded-xl border text-xs flex items-center gap-2",
                        testResult.ok
                          ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                          : "border-red-200 bg-red-50 text-red-900",
                      )}
                    >
                      {testResult.ok ? (
                        <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />
                      ) : (
                        <AlertCircle className="size-4 text-red-600 shrink-0" />
                      )}
                      <span>{testResult.message}</span>
                    </div>
                  )}
                </div>
              </div>
            </TabsContent>

            {/* TAB 7: FEATURES */}
            <TabsContent value="features" className="m-0 space-y-6">
              <div className="rounded-2xl border border-[#E9E4DC] bg-white p-5 sm:p-6 shadow-2xs space-y-6">
                <div>
                  <h2 className="text-base font-bold text-[#111111]">Workspace Feature Toggles</h2>
                  <p className="text-xs text-[#666666]">
                    Enable or disable entire modules for the workspace. Disabled modules will not appear in navigation or be accessible via routes.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {Object.entries(draftSettings.features).map(([feat, enabled]) => {
                    const label =
                      feat === "beacon"
                        ? "Testing"
                        : feat
                            .replace(/([A-Z])/g, " $1")
                            .replace(/^./, (str) => str.toUpperCase());
                    const entKey = FEATURE_TO_ENTITLEMENT[feat];
                    const lockedOff = Boolean(
                      entitlements && entKey && entitlements[entKey] === false,
                    );
                    return (
                      <div
                        key={feat}
                        className={cn(
                          "flex items-center justify-between p-3.5 rounded-xl border border-[#E9E4DC]",
                          lockedOff ? "bg-[#F5F2EC] opacity-75" : "bg-[#FAF8F5]",
                        )}
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="text-xs font-semibold text-[#111111]">{label}</p>
                            {lockedOff && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                                <Lock className="size-2.5" />
                                Plan / Platform Locked
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-[#777777]">
                            {lockedOff
                              ? "Disabled at the platform or subscription plan level"
                              : enabled
                                ? "Active across the workspace"
                                : "Disabled across the workspace"}
                          </p>
                        </div>
                        <Switch
                          checked={lockedOff ? false : enabled}
                          disabled={lockedOff}
                          onCheckedChange={(c) => {
                            if (lockedOff) return;
                            updateDraft((p) => ({
                              ...p,
                              features: { ...p.features, [feat]: c },
                            }));
                          }}
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Testing & QA Governance Rules */}
                <div className="space-y-4 pt-5 border-t border-[#E9E4DC]">
                  <div>
                    <h3 className="text-sm font-bold text-[#111111]">Testing &amp; QA Workspace Controls</h3>
                    <p className="text-[11px] text-[#666666]">
                      Configure issue reporting rules, assignment requirements, GitHub sync, and AI issue reporting.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {[
                      {
                        key: "requireAssigneeOnCreate" as const,
                        label: "Require Assignee on Issue Report",
                        desc: "Force reporters to pick a developer before submitting",
                        value: Boolean(draftSettings.testing?.requireAssigneeOnCreate),
                      },
                      {
                        key: "allowMemberEditStatus" as const,
                        label: "Allow Members to Update Issue Status",
                        desc: "Let team members transition issue workflow states",
                        value: draftSettings.testing?.allowMemberEditStatus !== false,
                      },
                      {
                        key: "allowGithubSync" as const,
                        label: "Enable GitHub Issue Synchronization",
                        desc: "Allow project workspaces to connect GitHub repositories",
                        value: draftSettings.testing?.allowGithubSync !== false,
                      },
                      {
                        key: "enableAiReporting" as const,
                        label: "Enable AI Issue Reporting",
                        desc: "Allow Askivo AI to create & update Testing issues",
                        value: draftSettings.testing?.enableAiReporting !== false,
                      },
                    ].map((item) => (
                      <div
                        key={item.key}
                        className="flex items-center justify-between p-3.5 rounded-xl border border-[#E9E4DC] bg-[#FAF8F5]"
                      >
                        <div>
                          <p className="text-xs font-semibold text-[#111111]">{item.label}</p>
                          <p className="text-[10px] text-[#777777]">{item.desc}</p>
                        </div>
                        <Switch
                          checked={item.value}
                          onCheckedChange={(c) =>
                            updateDraft((p) => ({
                              ...p,
                              testing: {
                                enabled: p.testing?.enabled ?? true,
                                requireAssigneeOnCreate: p.testing?.requireAssigneeOnCreate ?? false,
                                allowMemberReport: p.testing?.allowMemberReport ?? true,
                                allowMemberEditStatus: p.testing?.allowMemberEditStatus ?? true,
                                qaVerificationRoles: p.testing?.qaVerificationRoles ?? ["admin", "manager", "member"],
                                allowGithubSync: p.testing?.allowGithubSync ?? true,
                                enableAiReporting: p.testing?.enableAiReporting ?? true,
                                defaultPriority: p.testing?.defaultPriority ?? "P2",
                                allowedStatuses: p.testing?.allowedStatuses ?? [],
                                categories: p.testing?.categories ?? [],
                                [item.key]: c,
                              },
                            }))
                          }
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </TabsContent>

            {/* TAB 8: RULES & AUTOMATION */}
            <TabsContent value="rules" className="m-0 space-y-6">
              <div className="rounded-2xl border border-[#E9E4DC] bg-white p-5 sm:p-6 shadow-2xs space-y-6">
                <div>
                  <h2 className="text-base font-bold text-[#111111]">Workspace Rules & Preferences</h2>
                  <p className="text-xs text-[#666666]">
                    Set default task priorities, status workflows, assignment policies, and date formats.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-[#111111]">Default Task Priority</Label>
                    <Select
                      value={draftSettings.rules.defaultTaskPriority}
                      onValueChange={(v: DefaultPriority) =>
                        updateDraft((p) => ({
                          ...p,
                          rules: { ...p.rules, defaultTaskPriority: v },
                        }))
                      }
                    >
                      <SelectTrigger className="rounded-xl border-[#E9E4DC] text-xs h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="low">Low</SelectItem>
                        <SelectItem value="medium">Medium</SelectItem>
                        <SelectItem value="high">High</SelectItem>
                        <SelectItem value="urgent">Urgent</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-[#111111]">Default Task Status</Label>
                    <Select
                      value={draftSettings.rules.defaultTaskStatus}
                      onValueChange={(v: DefaultTaskStatus) =>
                        updateDraft((p) => ({
                          ...p,
                          rules: { ...p.rules, defaultTaskStatus: v },
                        }))
                      }
                    >
                      <SelectTrigger className="rounded-xl border-[#E9E4DC] text-xs h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="backlog">Backlog</SelectItem>
                        <SelectItem value="todo">To Do</SelectItem>
                        <SelectItem value="in_progress">In Progress</SelectItem>
                        <SelectItem value="in_review">In Review</SelectItem>
                        <SelectItem value="done">Done</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-[#111111]">Default Project Status</Label>
                    <Select
                      value={draftSettings.rules.defaultProjectStatus}
                      onValueChange={(v: DefaultProjectStatus) =>
                        updateDraft((p) => ({
                          ...p,
                          rules: { ...p.rules, defaultProjectStatus: v },
                        }))
                      }
                    >
                      <SelectTrigger className="rounded-xl border-[#E9E4DC] text-xs h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="planning">Planning</SelectItem>
                        <SelectItem value="in_progress">In Progress</SelectItem>
                        <SelectItem value="paused">Paused</SelectItem>
                        <SelectItem value="completed">Completed</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="flex items-center justify-between p-3.5 rounded-xl border border-[#E9E4DC] bg-[#FAF8F5]">
                    <div>
                      <p className="text-xs font-semibold text-[#111111]">Require Assignee on Tasks</p>
                      <p className="text-[10px] text-[#666666]">Tasks cannot be saved without an assigned member.</p>
                    </div>
                    <Switch
                      checked={draftSettings.rules.requireTaskAssignee}
                      onCheckedChange={(c) =>
                        updateDraft((p) => ({
                          ...p,
                          rules: { ...p.rules, requireTaskAssignee: c },
                        }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between p-3.5 rounded-xl border border-[#E9E4DC] bg-[#FAF8F5]">
                    <div>
                      <p className="text-xs font-semibold text-[#111111]">Project Approval Requirements</p>
                      <p className="text-[10px] text-[#666666]">Admins must review projects before launch.</p>
                    </div>
                    <Switch
                      checked={draftSettings.rules.projectApprovalRequired}
                      onCheckedChange={(c) =>
                        updateDraft((p) => ({
                          ...p,
                          rules: { ...p.rules, projectApprovalRequired: c },
                        }))
                      }
                    />
                  </div>
                </div>
              </div>
            </TabsContent>

            {/* TAB 9: AUDIT HISTORY */}
            <TabsContent value="audit" className="m-0 space-y-6">
              <div className="rounded-2xl border border-[#E9E4DC] bg-white p-5 sm:p-6 shadow-2xs space-y-5">
                <div>
                  <h2 className="text-base font-bold text-[#111111]">Configuration Audit History</h2>
                  <p className="text-xs text-[#666666]">
                    Chronological record of customization adjustments and administrative changes.
                  </p>
                </div>

                <div className="divide-y divide-[#E9E4DC] rounded-xl border border-[#E9E4DC] overflow-hidden">
                  {draftSettings.auditLogs && draftSettings.auditLogs.length > 0 ? (
                    draftSettings.auditLogs.map((log) => (
                      <div key={log.id} className="p-3.5 bg-white hover:bg-[#FAF8F5] transition-colors">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-[#111111]">{log.description}</span>
                          <span className="text-[10px] text-[#888888]">
                            {new Date(log.timestamp).toLocaleString()}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-[11px] text-[#666666]">
                          <span>Actor: {log.actorName}</span>
                          <span>•</span>
                          <span className="capitalize">Section: {log.section}</span>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="p-6 text-center text-xs text-[#888888]">No configuration logs found.</div>
                  )}
                </div>
              </div>
            </TabsContent>
          </div>

          {/* Right Live Workspace Preview Box */}
          {showPreviewModal && (
            <div className="lg:col-span-5 sticky top-20 rounded-2xl border border-[#E9E4DC] bg-white p-4 shadow-md space-y-4">
              <div className="flex items-center justify-between border-b border-[#E9E4DC] pb-3">
                <div className="flex items-center gap-2">
                  <Eye className="size-4 text-[#008080]" />
                  <span className="text-xs font-bold text-[#111111]">Live Workspace Preview</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-[#777777]">Preview as:</span>
                  <Select
                    value={previewRole}
                    onValueChange={(v: any) => setPreviewRole(v)}
                  >
                    <SelectTrigger className="h-7 w-28 rounded-lg text-[10px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="actual">Actual (Admin)</SelectItem>
                      <SelectItem value="manager">Project Manager</SelectItem>
                      <SelectItem value="member">Team Member</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Detailed Mini App Shell Mockup */}
              {(() => {
                const b = draftSettings.branding;
                const l = { ...DEFAULT_WORKSPACE_LAYOUT, ...(draftSettings.layout || {}) };
                const pageBg = !b.backgroundColor || b.backgroundColor === "#FAF6EE" ? "#FFFFFF" : b.backgroundColor;
                const isDarkPage = isDarkColor(pageBg);
                const sidebarBg = b.sidebarBackgroundColor || "#FAF6EE";
                const isDarkSide = isDarkColor(sidebarBg);
                const cardBg = b.cardBackgroundColor && b.cardBackgroundColor !== "#FFFFFF" ? b.cardBackgroundColor : "";
                const cardBorder = b.cardBorderColor || "#E9E4DC";
                const headingColor = b.fontColor || (isDarkPage ? "#F8FAFC" : "#111111");
                const mutedColor = b.mutedFontColor || (isDarkPage ? "#94A3B8" : "#666666");
                const fontFam =
                  b.fontFamily === "inter"
                    ? '"Inter", sans-serif'
                    : b.fontFamily === "outfit"
                      ? '"Outfit", sans-serif'
                      : b.fontFamily === "serif"
                        ? '"Newsreader", serif'
                        : b.fontFamily === "system"
                          ? "system-ui, sans-serif"
                          : '"Plus Jakarta Sans", sans-serif';
                const btnRad =
                  b.buttonRadius === "none"
                    ? "0px"
                    : b.buttonRadius === "sm"
                      ? "4px"
                      : b.buttonRadius === "md"
                        ? "6px"
                        : b.buttonRadius === "lg"
                          ? "8px"
                          : b.buttonRadius === "xl"
                            ? "12px"
                            : "9999px";
                const cardRad =
                  b.borderRadius === "none"
                    ? "0px"
                    : b.borderRadius === "sm"
                      ? "4px"
                      : b.borderRadius === "md"
                        ? "6px"
                        : b.borderRadius === "lg"
                          ? "8px"
                          : b.borderRadius === "xl"
                            ? "14px"
                            : "20px";
                const fontStep = FONT_SIZE_STEPS.find((s) => s.key === (b.fontSize || "md")) || FONT_SIZE_STEPS[2];
                const visibleNav = getVisibleNavigation(previewRole === "actual" ? "admin" : previewRole);

                const sidebarEl = (
                  <div
                    className="w-[108px] shrink-0 p-2 flex flex-col justify-between gap-2 border-[#E9E4DC] transition-colors"
                    style={{
                      backgroundColor: sidebarBg,
                      borderRightWidth: l.sidebarPosition === "left" ? "1px" : "0px",
                      borderLeftWidth: l.sidebarPosition === "right" ? "1px" : "0px",
                      borderColor: isDarkSide ? "rgba(255,255,255,0.12)" : "#E8E3D8",
                      color: isDarkSide ? "#FFFFFF" : "#111111",
                    }}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5 pb-1 border-b border-black/10">
                        <img
                          src={b.logoUrl || askivoMark}
                          alt="Logo"
                          className="size-4 rounded object-contain shrink-0"
                        />
                        <span className="font-bold text-[9px] truncate">
                          {b.name || "Askivo"}
                        </span>
                      </div>
                      <div className="space-y-0.5">
                        {visibleNav.slice(0, 6).map((nav, i) => {
                          const IconComp = ICON_MAP[nav.icon] || LayoutGrid;
                          const isActive = i === 0;
                          return (
                            <div
                              key={nav.id}
                              className={cn(
                                "flex items-center gap-1 px-1.5 py-1 rounded text-[8.5px] truncate",
                                isActive
                                  ? isDarkSide
                                    ? "bg-white/15 font-semibold text-white"
                                    : "bg-white font-semibold text-[#111111] shadow-2xs"
                                  : isDarkSide
                                    ? "text-white/75"
                                    : "text-[#555555]",
                              )}
                            >
                              <IconComp className="size-2.5 shrink-0" />
                              <span className="truncate">{nav.label}</span>
                            </div>
                          );
                        })}
                        {visibleNav.length > 6 && (
                          <p className="text-[7.5px] opacity-60 px-1.5 pt-0.5">
                            +{visibleNav.length - 6} more pages
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 pt-1 border-t border-black/10">
                      <span
                        className="size-3.5 rounded-full flex items-center justify-center text-[7px] font-bold text-white shrink-0"
                        style={{ backgroundColor: b.primaryColor || "#008080" }}
                      >
                        A
                      </span>
                      <span className="text-[8px] truncate opacity-80">
                        {previewRole === "actual" ? "Admin" : previewRole === "manager" ? "Manager" : "Member"}
                      </span>
                    </div>
                  </div>
                );

                return (
                  <div className="space-y-3">
                    <div
                      className="rounded-xl border border-[#DDD7CB] overflow-hidden shadow-inner flex min-h-[280px] transition-all"
                      style={{ fontFamily: fontFam }}
                    >
                      {l.sidebarPosition === "left" && sidebarEl}

                      {/* Main Page Canvas */}
                      <div
                        className="flex-1 p-2.5 space-y-2.5 min-w-0 transition-colors"
                        style={{ backgroundColor: pageBg }}
                      >
                        {/* Top Bar */}
                        <div className="flex items-center justify-between gap-1">
                          <div>
                            <p className="font-bold text-[11px] leading-tight" style={{ color: headingColor }}>
                              My Tasks
                            </p>
                            <p className="text-[8px] truncate" style={{ color: mutedColor }}>
                              Scale: {fontStep.label} ({fontStep.px}) · {l.contentWidth}
                            </p>
                          </div>
                          <div className="flex items-center gap-1">
                            {l.showQuickActions && (
                              <span
                                className="px-1.5 py-0.5 text-[8px] font-medium border"
                                style={{
                                  borderRadius: btnRad,
                                  borderColor: cardBorder,
                                  color: headingColor,
                                }}
                              >
                                Ask AI
                              </span>
                            )}
                            <button
                              type="button"
                              style={{
                                backgroundColor: b.buttonColor || b.primaryColor || "#008080",
                                borderRadius: btnRad,
                              }}
                              className="px-2 py-0.5 text-[8.5px] font-semibold text-white shadow-2xs"
                            >
                              + New task
                            </button>
                          </div>
                        </div>

                        {/* Hero Overview Banner */}
                        {l.showOverviewBanner && (
                          <div
                            className={cn(
                              "p-2 border flex items-center justify-between gap-2 transition-colors",
                              !b.bannerBackgroundColor &&
                              "bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]",
                            )}
                            style={{
                              borderRadius: cardRad,
                              borderColor: cardBorder,
                              background: b.bannerBackgroundColor || undefined,
                            }}
                          >
                            <div>
                              <p className="text-[9px] font-bold" style={{ color: headingColor }}>
                                Tasks Overview
                              </p>
                              <p className="text-[7.5px]" style={{ color: mutedColor }}>
                                3 Open · 1 Overdue
                              </p>
                            </div>
                            <span
                              className="px-1.5 py-0.5 rounded-full text-[7.5px] font-semibold text-white"
                              style={{ backgroundColor: b.primaryColor || "#008080" }}
                            >
                              Active
                            </span>
                          </div>
                        )}

                        {/* Sample Tab Row */}
                        <div
                          className="inline-flex items-center gap-1 p-0.5 border"
                          style={{
                            backgroundColor: b.tabContainerColor || "#FFFFFF",
                            borderColor: cardBorder,
                            borderRadius: b.tabStyle === "rounded" ? "8px" : "9999px",
                          }}
                        >
                          <span
                            className={cn(
                              "px-2 py-0.5 text-[8px] font-semibold",
                              isDarkColor(b.tabColor) ? "text-white" : "text-[#111111]",
                            )}
                            style={{
                              backgroundColor: b.tabColor || "#FAF6EE",
                              borderRadius: b.tabStyle === "rounded" ? "6px" : "9999px",
                            }}
                          >
                            All
                          </span>
                          <span className="px-1.5 py-0.5 text-[8px]" style={{ color: mutedColor }}>
                            In Progress
                          </span>
                          <span className="px-1.5 py-0.5 text-[8px]" style={{ color: mutedColor }}>
                            Done
                          </span>
                        </div>

                        {/* Content / Table Card */}
                        <div
                          className={cn(
                            "p-2 border space-y-1.5 transition-colors",
                            !cardBg && "bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]",
                          )}
                          style={{
                            background: cardBg || undefined,
                            borderColor: cardBorder,
                            borderRadius: cardRad,
                          }}
                        >
                          <div className="flex items-center justify-between text-[8px] font-semibold pb-1 border-b" style={{ borderColor: cardBorder, color: mutedColor }}>
                            <span>TASK</span>
                            <span>STATUS</span>
                          </div>
                          {draftSettings.dashboard.widgets
                            .filter((w) => w.enabled)
                            .slice(0, 3)
                            .map((w) => (
                              <div key={w.id} className="flex items-center justify-between text-[8.5px]">
                                <span className="font-medium truncate" style={{ color: headingColor }}>
                                  {w.title}
                                </span>
                                <span
                                  className="px-1.5 py-0.5 rounded-full text-[7px] font-semibold text-white shrink-0"
                                  style={{ backgroundColor: b.primaryColor || "#008080" }}
                                >
                                  Active
                                </span>
                              </div>
                            ))}
                        </div>
                      </div>

                      {l.sidebarPosition === "right" && sidebarEl}
                    </div>

                    {/* Active Theme & Layout Spec Summary */}
                    <div className="rounded-xl border border-[#E9E4DC] bg-[#FAF8F5] p-2.5 grid grid-cols-2 gap-2 text-[10px]">
                      <div>
                        <span className="text-[#888888]">Font:</span>{" "}
                        <span className="font-semibold text-[#111111]">{fontStep.label} ({fontStep.px})</span>
                      </div>
                      <div>
                        <span className="text-[#888888]">Grid:</span>{" "}
                        <span className="font-semibold text-[#111111]">{l.dashboardGridColumns} Columns</span>
                      </div>
                      <div>
                        <span className="text-[#888888]">Sidebar:</span>{" "}
                        <span className="font-semibold text-[#111111] capitalize">{l.sidebarPosition} ({l.sidebarWidth})</span>
                      </div>
                      <div>
                        <span className="text-[#888888]">Density:</span>{" "}
                        <span className="font-semibold text-[#111111] capitalize">{l.pageDensity}</span>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      </Tabs>
    </div>
  );
}
