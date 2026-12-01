import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { getToolName, isToolUIPart, type TextUIPart, type UIMessage } from "ai";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Copy,
  ExternalLink,
  Loader2,
  RotateCcw,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Volume2,
} from "lucide-react";
import type { Components } from "streamdown";
import { MessageResponse } from "@/components/ai-elements/message";
import type { PlanInput, WorkspaceOnboardingInput } from "@/lib/ai/workspace-ops";
import type { CalendarEvent } from "@/lib/types";
import askivoMark from "@/assets/askivo-mark.png";
import {
  AddedMemberSummary,
  BulkChangesCard,
  CrmDealsMini,
  MeetingProposalCard,
  PlanCard,
  ProjectsMini,
  SavedCrmActivityCard,
  SavedCrmCompanyCard,
  SavedCrmContactCard,
  SavedCrmDealCard,
  SavedMeetingCard,
  SavedTaskCard,
  SuperAdminProposalCard,
  TaskRows,
  TeamWorkloadMini,
  WorkspaceOnboardingCard,
} from "./ai-cards";
import { cn } from "@/lib/utils";

// ============================================================================
// Shared Message Grouping Helper
// ============================================================================
export interface GroupedChatMessage {
  id: string;
  role: "user" | "assistant";
  parts: UIMessage["parts"];
}

export function groupAssistantMessages(messages: UIMessage[]): GroupedChatMessage[] {
  const grouped: GroupedChatMessage[] = [];
  for (const m of messages) {
    if (m.role !== "user" && m.role !== "assistant") continue;
    const prev = grouped[grouped.length - 1];
    if (prev && prev.role === "assistant" && m.role === "assistant") {
      prev.parts = [...prev.parts, ...m.parts];
    } else {
      grouped.push({
        id: m.id,
        role: m.role,
        parts: [...m.parts],
      });
    }
  }
  return grouped;
}

// ============================================================================
// Tool Output Extraction & Frontend Presentation Normalizer (UI-Only)
// ============================================================================
interface RawToolOut {
  saved?: boolean;
  ok?: boolean;
  error?: string;
  message?: string;
  member?: {
    id?: string;
    name: string;
    email: string;
    jobTitle?: string;
    role?: string;
    appRole?: string;
  };
  inviteSent?: boolean;
  task?: {
    id: string;
    title: string;
    assigneeId: string | null;
    dueDate: string;
    projectId: string;
  };
  deal?: {
    id: string;
    title: string;
    stage: string;
    value: number;
    currency?: string;
    companyId?: string | null;
    projectId?: string | null;
  };
  company?: {
    id: string;
    name: string;
    industry: string;
    onboardingStatus: string;
  };
  contact?: {
    id: string;
    name: string;
    designation?: string;
    email?: string;
  };
  activity?: {
    id: string;
    title: string;
    type: string;
    completed?: boolean;
  };
  proposalId?: string;
  changes?: {
    taskId: string;
    title: string;
    status: string | null;
    assigneeId: string | null;
    unassign: boolean | null;
    dueDate: string | null;
    priority: string | null;
  }[];
  plan?: PlanInput;
  meeting?: {
    title: string;
    description?: string | null;
    date: string;
    startTime: string;
    endTime: string;
    attendeeIds: string[];
    projectId?: string | null;
    location?: string | null;
    meetingUrl?: string | null;
  };
  event?: CalendarEvent;
  onboarding?: WorkspaceOnboardingInput;
  requiresConfirmation?: boolean;
  actionId?: string | null;
  tool?: string;
  summary?: string;
  input?: Record<string, unknown>;
  tasks?: { id: string }[];
  deals?: {
    id: string;
    title: string;
    stage: string;
    value: number;
    currency?: string;
    company?: string | null;
  }[];
  result?: {
    createdMembers?: number;
    createdProjects?: number;
    createdTasks?: number;
    emailsSent?: number;
    deletedProjects?: number;
    deletedMembers?: number;
    deletedTasks?: number;
    preservedProjects?: string[];
  };
}

export type ProposalItem =
  | { kind: "bulk_changes"; proposalId: string; changes: NonNullable<RawToolOut["changes"]> }
  | { kind: "project_plan"; proposalId: string; plan: PlanInput }
  | { kind: "meeting"; proposalId: string; meeting: NonNullable<RawToolOut["meeting"]> }
  | { kind: "workspace_onboarding"; proposalId: string; onboarding: WorkspaceOnboardingInput }
  | {
      kind: "super_admin_proposal";
      proposalId: string;
      tool: string;
      summary: string;
      input?: Record<string, unknown> | undefined;
    };

export interface UnifiedResponseData {
  displayText: string;
  copyText: string;
  suppressTextForStructuredMember: boolean;
  addedMembers: Array<{
    member: NonNullable<RawToolOut["member"]>;
    inviteSent: boolean;
  }>;
  savedTasks: Array<NonNullable<RawToolOut["task"]>>;
  savedMeetings: CalendarEvent[];
  savedCrmDeals: Array<NonNullable<RawToolOut["deal"]>>;
  savedCrmCompanies: Array<NonNullable<RawToolOut["company"]>>;
  savedCrmContacts: Array<NonNullable<RawToolOut["contact"]>>;
  savedCrmActivities: Array<NonNullable<RawToolOut["activity"]>>;
  seededSummary: RawToolOut["result"] | null;
  proposals: ProposalItem[];
  errors: string[];
  fallbackProjects: Array<{
    id: string;
    name: string;
    progressPct: number;
    health: string;
    overdue: number;
  }>;
  fallbackTaskIds: string[];
  fallbackDeals: NonNullable<RawToolOut["deals"]>;
  fallbackMembers: Array<{
    id: string;
    name: string;
    jobTitle?: string;
    availabilityStatus?: string;
    openTasks: number;
    activeTasks?: number;
    overdue?: number;
    hasNothingAssigned?: boolean;
  }>;
  navigationAction: {
    tab: string;
    projectId?: string | null;
    label?: string | null;
  } | null;
  statusBadge: { label: string; tone: "success" | "pending" | "error" } | null;
  hasInFlightTools: boolean;
}

const KNOWN_TOOL_NAME_RE =
  /\b(get_team_workload|search_members|add_team_member|propose_workspace_onboarding|clean_and_seed_candidates|remove_hardcoded_data|list_projects|search_tasks|get_recent_activity|create_task|update_task|propose_bulk_changes|propose_project_plan|list_crm_pipeline|list_crm_companies|list_crm_contacts|list_crm_activities|create_crm_company|create_crm_contact|create_crm_deal|update_crm_deal|log_crm_activity|complete_crm_activity|propose_meeting|schedule_meeting|list_calendar_events|navigate_to_view)\b/gi;

export function humanizeError(raw: string): string {
  let clean = raw
    .replace(/^(tool\s+error|failed\s+to\s+execute\s+tool|error)\s*:\s*/i, "")
    .replace(KNOWN_TOOL_NAME_RE, "workspace action")
    .replace(/\s+/g, " ")
    .trim();

  if (!clean) return "Something went wrong while completing that request.";
  clean = clean.charAt(0).toUpperCase() + clean.slice(1);
  return clean;
}

function getToolArgs(part: any): any {
  return part?.args ?? part?.input ?? {};
}

export function getHumanToolStep(toolName: string, args?: any): string {
  const safeArgs = args || {};
  switch (toolName) {
    case "update_project": {
      const projName = safeArgs.name || safeArgs.projectId;
      if (safeArgs.icon || safeArgs.useUploadedImage) {
        return projName ? `Updating ${projName} logo` : "Updating project logo";
      }
      if (safeArgs.status) {
        return projName ? `Updating ${projName} status` : "Updating project status";
      }
      return projName ? `Updating project "${projName}"` : "Updating project details";
    }
    case "list_projects": {
      const proj = safeArgs.name || safeArgs.projectId;
      return proj ? `Finding ${proj} project` : "Finding projects in workspace";
    }
    case "search_tasks":
      return safeArgs.query ? `Finding tasks matching "${safeArgs.query}"` : "Searching workspace tasks";
    case "create_task":
      return safeArgs.title ? `Creating task "${safeArgs.title}"` : "Creating task";
    case "update_task":
      return safeArgs.title ? `Updating task "${safeArgs.title}"` : "Updating task details";
    case "propose_bulk_changes":
      return "Preparing bulk task updates";
    case "propose_project_plan":
      return "Drafting project plan";
    case "search_members":
      return safeArgs.query ? `Finding team member "${safeArgs.query}"` : "Looking up team members";
    case "get_team_workload":
      return "Reviewing team workload and availability";
    case "add_team_member":
      return safeArgs.name ? `Adding team member "${safeArgs.name}"` : "Adding team member";
    case "list_crm_pipeline":
      return "Loading Sales CRM deals";
    case "list_crm_companies":
      return "Loading CRM companies";
    case "list_crm_contacts":
      return "Loading CRM contacts";
    case "list_crm_activities":
      return "Loading CRM activities";
    case "create_crm_deal":
    case "update_crm_deal":
      return safeArgs.title ? `Updating CRM deal "${safeArgs.title}"` : "Updating CRM deal";
    case "create_crm_company":
      return safeArgs.name ? `Saving company "${safeArgs.name}"` : "Saving company record";
    case "create_crm_contact":
      return safeArgs.name ? `Saving contact "${safeArgs.name}"` : "Saving contact record";
    case "log_crm_activity":
    case "complete_crm_activity":
      return safeArgs.title ? `Logging CRM activity "${safeArgs.title}"` : "Logging CRM activity";
    case "schedule_meeting":
    case "propose_meeting":
      return safeArgs.title ? `Scheduling meeting "${safeArgs.title}"` : "Scheduling team meeting";
    case "clean_and_seed_candidates":
    case "remove_hardcoded_data":
      return "Updating workspace demo data";
    case "navigate_to_view":
      return safeArgs.tab ? `Switching view to ${safeArgs.tab}` : "Switching workspace view";
    default:
      return humanizeError(toolName);
  }
}

export interface ExecutionStep {
  id: string;
  title: string;
  status: "completed" | "active" | "pending" | "failed";
  error?: string | undefined;
}

export function extractExecutionSteps(
  parts: UIMessage["parts"],
  options?: {
    isStreaming?: boolean;
    userPrompt?: string | undefined;
    hasAttachedImage?: boolean | undefined;
    hasAttachedDoc?: boolean | undefined;
  },
): ExecutionStep[] {
  const steps: ExecutionStep[] = [];
  const isStreaming = Boolean(options?.isStreaming);

  // Check if user attached an image or doc or tool called with icon
  const hasImage =
    Boolean(options?.hasAttachedImage) ||
    parts.some(
      (p) =>
        isToolUIPart(p) &&
        getToolName(p) === "update_project" &&
        (Boolean(getToolArgs(p)?.icon) || Boolean(getToolArgs(p)?.useUploadedImage)),
    );
  const hasDoc = Boolean(options?.hasAttachedDoc);

  if (hasImage) {
    steps.push({
      id: "step-image-upload",
      title: "Processing uploaded image",
      status: "completed",
    });
  } else if (hasDoc) {
    steps.push({
      id: "step-doc-upload",
      title: "Processing attached document",
      status: "completed",
    });
  }

  let hasActiveTool = false;
  let toolCount = 0;

  parts.forEach((p, idx) => {
    if (!isToolUIPart(p)) return;
    toolCount++;
    const name = getToolName(p);
    const args = getToolArgs(p);
    const title = getHumanToolStep(name, args);

    let status: ExecutionStep["status"] = "completed";
    let error: string | undefined = undefined;

    if (p.state === "output-error") {
      status = "failed";
      error = humanizeError((p as any).errorText || "Action could not be completed.");
    } else if ((p.state as string) === "call") {
      status = "active";
      hasActiveTool = true;
    } else if (p.state === "output-available") {
      const out = (p as any).output;
      if (out && typeof out === "object" && (out.saved === false || out.ok === false) && out.error) {
        status = "failed";
        error = humanizeError(String(out.error));
      } else {
        status = "completed";
      }
    }

    steps.push({
      id: (p as any).toolCallId || `step-tool-${idx}`,
      title,
      status,
      error,
    });
  });

  if (isStreaming && toolCount > 0) {
    if (hasActiveTool) {
      steps.push({
        id: "step-pending-verify",
        title: "Verifying changes",
        status: "pending",
      });
    } else {
      steps.push({
        id: "step-active-verify",
        title: "Verifying changes",
        status: "active",
      });
    }
  }

  return steps;
}

export function normalizeMarkdownText(raw: string): string {
  let text = raw.replace(/\r\n/g, "\n");

  // 1. Strip raw database IDs from headers and parentheticals:
  // e.g. "Risks for Next Gen (project: p-647b4e441b)" -> "Risks for Next Gen"
  text = text.replace(/\s*\((?:project|task|user|member):\s*[a-z0-9_-]+\)/gi, "");
  // e.g. "- t-910827872d - "Develop..." -> "- "Develop..."
  text = text.replace(/([*-]\s+)[ptuc]-[a-f0-9]{8,12}\s*[-—–:]\s*/gi, "$1");
  // e.g. "assignee u-e9c62df6 (SREEHARI)" -> "assigned to Sreehari"
  text = text.replace(/assignee\s+[ptuc]-[a-f0-9]{8,12}\s*\(([^)]+)\)/gi, (_m, name) => `assignee: ${name.trim()}`);
  text = text.replace(/\b[ptuc]-[a-f0-9]{8,12}\s*\(([^)]+)\)/gi, "$1");

  // 2. Strip internal debug tool dump tables when a human summary is provided:
  // e.g. table with header containing "Detail (from tool results)" or similar scratchpads
  if (/\|\s*Detail\s*\(from\s+tool\s+results\)/i.test(text) && /(?:Summary|Top Risks|Key Risks|Recommendations)/i.test(text)) {
    text = text.replace(/^[^\n]*\(from\s+tool\s+results\)[\s\S]*?(?=(?:^[#*•\d]|Summary|Top Risks|Key Risks))/mi, "");
  }

  // 3. Remove raw metadata artifacts dumped from tools like `hasAccount: false` and `||`
  text = text.replace(/\[\s*hasAccount:\s*(?:false|true)[^\]]*\]/gi, "");
  text = text.replace(/\bhasAccount:\s*(?:false|true)\s*for\s+/gi, "");
  text = text.replace(/\s*\|\|\s*/g, "\n- ");

  // 4. Break before Week / Phase / Milestone / Sprint headers that introduce a section:
  // e.g. "Week 2 — Provider Acquisition (Days 8–14) 8. Day 8: Send first 15..."
  text = text.replace(
    /(?:^|\n)\s*(#{0,6}\s*)?((?:Week|Phase|Milestone|Sprint)\s+\d+\s*(?:[—–-]|[(])[^\n]+?)(?=\s*\n|\s+\d+\.|$)/gi,
    (_match, _hashes, title: string) => `\n\n### ${title.trim()}\n\n`,
  );

  // 5. Break before inline numbered items (1-3 digits) that got merged onto one line:
  // e.g. "...15 messages sent 9. Day 9: Send next 15 messages" -> "...15 messages sent\n9. Day 9: Send next 15 messages"
  text = text.replace(
    /([^\n])\s+(\b\d{1,3}\.\s+(?=[A-Z0-9"“'‘(]|(?:Day|Week|Phase|Step|Task|Milestone|Deliverable)\b))/g,
    "$1\n$2",
  );

  // 6. Break before inline bullet items (e.g. "item 1 • item 2" -> "item 1\n- item 2")
  text = text.replace(/([^\n])\s+[•●]\s+/g, "$1\n- ");

  // 7. Ensure any non-heading, non-list line before a numbered list item has an empty blank line
  // CommonMark requires a blank line before a list if it starts with a number > 1 (e.g. "8. Day 8:")
  text = text.replace(/([^\n\d.\-*#])\n(\d{1,3}\.\s+)/g, "$1\n\n$2");

  // 8. Keep numbered list items tight (avoid loose double-spaced lists between consecutive numbered items)
  text = text.replace(/(\d{1,3}\.\s+[^\n]+)\n\n+(?=\d{1,3}\.\s+)/g, "$1\n");

  // 9. Clean up duplicate markdown headings (e.g. ### ###)
  text = text.replace(/###\s*###+/g, "###");

  // 10. Strip leading and trailing divider lines & trim excess newlines
  text = text
    .replace(/^(?:\s*---+|\s*===+)\s*\n+/g, "")
    .replace(/\n+(?:\s*---+|\s*===+)\s*$/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return text;
}

function isPreToolFiller(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  // Keep anything containing a table or substantial multi-line content
  if (trimmed.includes("|---") || trimmed.includes("| ---")) return false;
  const nonEmptyLines = trimmed.split("\n").filter((l) => l.trim().length > 0);
  if (nonEmptyLines.length >= 3 || trimmed.length > 260) return false;
  return true;
}

function isPureMemberConfirmationEcho(
  text: string,
  member: NonNullable<RawToolOut["member"]>,
): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (trimmed.includes("|---") || trimmed.includes("| ---")) return false;
  // Preserve prose if the assistant asked a follow-up question for missing input or clarification
  if (trimmed.includes("?") && trimmed.length > 180) return false;
  if (trimmed.length > 750) return false;

  const lower = trimmed.toLowerCase();
  const mentionsMember =
    (member.email && lower.includes(member.email.toLowerCase())) ||
    (member.name && lower.includes(member.name.toLowerCase()));
  const mentionsAdded =
    /\b(added|invited|invitation|created|onboarded|workspace)\b/i.test(trimmed);

  return Boolean(mentionsMember && mentionsAdded);
}

export function extractUnifiedResponseData(parts: UIMessage["parts"]): UnifiedResponseData {
  let lastToolIndex = -1;
  let hasInFlightTools = false;

  parts.forEach((p, idx) => {
    if (isToolUIPart(p)) {
      lastToolIndex = idx;
      if (p.state !== "output-available" && p.state !== "output-error") {
        hasInFlightTools = true;
      }
    }
  });

  const hasPostToolText = parts.some(
    (p, idx) => idx > lastToolIndex && p.type === "text" && Boolean(p.text?.trim()),
  );

  // Collect clean displayable text parts (skipping short intermediate pre-tool narration)
  const keptTextSegments: string[] = [];
  parts.forEach((p, idx) => {
    if (p.type !== "text") return;
    const text = (p as TextUIPart).text?.trim() ?? "";
    if (!text) return;
    if (idx < lastToolIndex && hasPostToolText && isPreToolFiller(text)) {
      return;
    }
    keptTextSegments.push(text);
  });

  const displayText = normalizeMarkdownText(keptTextSegments.join("\n\n"));

  // Track succeeded tools so resolved intermediate retry errors are suppressed
  const succeededTools = new Set<string>();
  const addedMembers: UnifiedResponseData["addedMembers"] = [];
  const savedTasks: UnifiedResponseData["savedTasks"] = [];
  const savedMeetings: CalendarEvent[] = [];
  const savedCrmDeals: UnifiedResponseData["savedCrmDeals"] = [];
  const savedCrmCompanies: UnifiedResponseData["savedCrmCompanies"] = [];
  const savedCrmContacts: UnifiedResponseData["savedCrmContacts"] = [];
  const savedCrmActivities: UnifiedResponseData["savedCrmActivities"] = [];
  let seededSummary: RawToolOut["result"] | null = null;
  const proposals: ProposalItem[] = [];
  const seenProposalIds = new Set<string>();
  const rawErrors: Array<{ toolName: string; message: string }> = [];

  let fallbackProjects: UnifiedResponseData["fallbackProjects"] = [];
  let fallbackTaskIds: string[] = [];
  let fallbackDeals: NonNullable<RawToolOut["deals"]> = [];
  let fallbackMembers: UnifiedResponseData["fallbackMembers"] = [];
  let navigationAction: UnifiedResponseData["navigationAction"] = null;

  for (const part of parts) {
    if (!isToolUIPart(part)) continue;
    const name = getToolName(part);

    if (part.state === "output-error") {
      rawErrors.push({
        toolName: name,
        message: humanizeError(part.errorText || "Action could not be completed."),
      });
      continue;
    }

    if (part.state !== "output-available") continue;

    // Handle array outputs (e.g., list_projects, search_members)
    if (name === "list_projects" && Array.isArray(part.output)) {
      succeededTools.add(name);
      fallbackProjects = part.output as UnifiedResponseData["fallbackProjects"];
      continue;
    }
    if ((name === "get_team_workload" || name === "search_members") && Array.isArray(part.output)) {
      succeededTools.add(name);
      fallbackMembers = part.output as UnifiedResponseData["fallbackMembers"];
      continue;
    }

    const out =
      part.output && typeof part.output === "object" && !Array.isArray(part.output)
        ? (part.output as RawToolOut)
        : null;

    if (!out) {
      succeededTools.add(name);
      continue;
    }

    if ((out.saved === false || out.ok === false) && out.error) {
      rawErrors.push({
        toolName: name,
        message: humanizeError(String(out.error)),
      });
      continue;
    }

    succeededTools.add(name);

    if (name === "add_team_member" && out.saved && out.member) {
      addedMembers.push({
        member: out.member,
        inviteSent: out.inviteSent !== false,
      });
    } else if ((name === "create_task" || name === "update_task") && out.saved && out.task) {
      savedTasks.push(out.task);
    } else if (name === "schedule_meeting" && out.saved && out.event) {
      savedMeetings.push(out.event);
    } else if (
      (name === "create_crm_deal" || name === "update_crm_deal") &&
      out.saved &&
      out.deal
    ) {
      savedCrmDeals.push(out.deal);
    } else if (name === "create_crm_company" && out.saved && out.company) {
      savedCrmCompanies.push(out.company);
    } else if (name === "create_crm_contact" && out.saved && out.contact) {
      savedCrmContacts.push(out.contact);
    } else if (
      (name === "log_crm_activity" || name === "complete_crm_activity") &&
      out.saved &&
      out.activity
    ) {
      savedCrmActivities.push(out.activity);
    } else if (
      (name === "clean_and_seed_candidates" || name === "remove_hardcoded_data") &&
      out.ok &&
      out.result
    ) {
      seededSummary = out.result;
    } else if (name === "propose_bulk_changes" && out.proposalId && out.changes) {
      const pid = String(out.proposalId);
      if (!seenProposalIds.has(pid)) {
        seenProposalIds.add(pid);
        proposals.push({ kind: "bulk_changes", proposalId: pid, changes: out.changes });
      }
    } else if (name === "propose_project_plan" && out.proposalId && out.plan) {
      const pid = String(out.proposalId);
      if (!seenProposalIds.has(pid)) {
        seenProposalIds.add(pid);
        proposals.push({ kind: "project_plan", proposalId: pid, plan: out.plan });
      }
    } else if (name === "propose_meeting" && out.proposalId && out.meeting) {
      const pid = String(out.proposalId);
      if (!seenProposalIds.has(pid)) {
        seenProposalIds.add(pid);
        proposals.push({ kind: "meeting", proposalId: pid, meeting: out.meeting });
      }
    } else if (name === "propose_workspace_onboarding" && out.proposalId && out.onboarding) {
      const pid = String(out.proposalId);
      if (!seenProposalIds.has(pid)) {
        seenProposalIds.add(pid);
        proposals.push({
          kind: "workspace_onboarding",
          proposalId: pid,
          onboarding: out.onboarding,
        });
      }
    } else if (out.requiresConfirmation === true && out.actionId) {
      const pid = String(out.actionId);
      if (!seenProposalIds.has(pid)) {
        seenProposalIds.add(pid);
        proposals.push({
          kind: "super_admin_proposal",
          proposalId: pid,
          tool: String(out.tool || name || "platform_action"),
          summary: String(out.summary || "Confirm platform action"),
          input: out.input,
        });
      }
    } else if (name === "search_tasks" && Array.isArray(out.tasks)) {
      fallbackTaskIds = out.tasks.map((t) => t.id);
    } else if (name === "list_crm_pipeline" && Array.isArray(out.deals)) {
      fallbackDeals = out.deals;
    } else if (
      (name === "get_team_workload" || name === "search_members") &&
      (Array.isArray((out as any).members) || Array.isArray((out as any)?.result?.members))
    ) {
      fallbackMembers = ((out as any).members || (out as any)?.result?.members) as UnifiedResponseData["fallbackMembers"];
    } else if (name === "navigate_to_view") {
      const rawOut = out as { tab?: string; projectId?: string | null; label?: string } | null;
      if (rawOut?.tab) {
        navigationAction = {
          tab: rawOut.tab,
          projectId: rawOut.projectId ?? null,
          label: rawOut.label ?? rawOut.tab,
        };
      }
    }
  }

  // Deduplicate unresolved errors (suppressing intermediate errors resolved by a later retry of the same tool)
  const seenErrors = new Set<string>();
  const errors: string[] = [];
  for (const err of rawErrors) {
    if (succeededTools.has(err.toolName)) continue;
    const key = err.message.toLowerCase();
    if (!seenErrors.has(key)) {
      seenErrors.add(key);
      errors.push(err.message);
    }
  }

  const savedCrmCount =
    savedCrmDeals.length +
    savedCrmCompanies.length +
    savedCrmContacts.length +
    savedCrmActivities.length;
  const hasActionOutcomes =
    addedMembers.length > 0 ||
    savedTasks.length > 0 ||
    savedMeetings.length > 0 ||
    savedCrmCount > 0 ||
    Boolean(seededSummary);

  const suppressTextForStructuredMember =
    addedMembers.length === 1 &&
    savedTasks.length === 0 &&
    savedMeetings.length === 0 &&
    savedCrmCount === 0 &&
    proposals.length === 0 &&
    errors.length === 0 &&
    !seededSummary &&
    isPureMemberConfirmationEcho(displayText, addedMembers[0]!.member);

  // Build clean text for Copy & Listen actions
  let copyText = displayText;
  if (!copyText || suppressTextForStructuredMember) {
    const summaryLines: string[] = [];
    for (const item of addedMembers) {
      summaryLines.push(
        [
          "Status: Successfully added.",
          `Name: ${item.member.name}.`,
          `Email: ${item.member.email}.`,
          `Role: ${item.member.jobTitle || item.member.role || "Team Member"}.`,
          `Workspace access: ${item.member.appRole || "Member"}.`,
          item.inviteSent ? "Next step: Invitation email sent." : null,
        ]
          .filter(Boolean)
          .join("\n"),
      );
    }
    if (savedTasks.length > 0) {
      summaryLines.push(
        savedTasks.map((t) => `Saved task: ${t.title} (due ${t.dueDate})`).join("\n"),
      );
    }
    if (savedMeetings.length > 0) {
      summaryLines.push(
        savedMeetings.map((ev) => `Scheduled meeting: ${ev.title} on ${ev.date}`).join("\n"),
      );
    }
    if (errors.length > 0) {
      summaryLines.push(errors.join("\n"));
    }
    if (summaryLines.length > 0) {
      copyText = summaryLines.join("\n\n");
    }
  }

  // Only show read-only fallback lists if the assistant returned no text, no actions, no proposals, and no errors
  const shouldShowFallbackRead =
    !displayText && !hasActionOutcomes && proposals.length === 0 && errors.length === 0;

  let statusBadge: UnifiedResponseData["statusBadge"] = null;
  if (errors.length > 0 && !hasActionOutcomes && proposals.length === 0) {
    statusBadge = { label: "Issue", tone: "error" };
  } else if (proposals.length > 0) {
    statusBadge = { label: "Review & confirm", tone: "pending" };
  } else if (hasActionOutcomes) {
    statusBadge = { label: "Completed", tone: "success" };
  }

  return {
    displayText,
    copyText,
    suppressTextForStructuredMember,
    addedMembers,
    savedTasks,
    savedMeetings,
    savedCrmDeals,
    savedCrmCompanies,
    savedCrmContacts,
    savedCrmActivities,
    seededSummary,
    proposals,
    errors,
    fallbackProjects: shouldShowFallbackRead ? fallbackProjects : [],
    fallbackTaskIds: shouldShowFallbackRead ? fallbackTaskIds : [],
    fallbackDeals: shouldShowFallbackRead ? fallbackDeals : [],
    fallbackMembers: shouldShowFallbackRead ? fallbackMembers : [],
    navigationAction,
    statusBadge,
    hasInFlightTools,
  };
}

// ============================================================================
// Compact, Nexus-Styled Markdown Renderers (Replaces Streamdown Dark Table Box)
// ============================================================================
const UNIFIED_MARKDOWN_COMPONENTS: Components = {
  table: ({ children }) => (
    <div className="my-2 w-full overflow-x-auto rounded-xl border border-[#EAE6DF] dark:border-border/60 bg-white dark:bg-card/40 shadow-2xs">
      <table className="w-full min-w-full border-collapse text-left text-[12px]">{children}</table>
    </div>
  ),
  thead: ({ children }) => (
    <thead className="border-b border-[#EAE6DF] dark:border-border/60 bg-[#FAF8F4] dark:bg-muted/30 font-medium text-[#4B5563] dark:text-stone-300">{children}</thead>
  ),
  tbody: ({ children }) => <tbody className="divide-y divide-[#F2EFE9] dark:divide-border/40">{children}</tbody>,
  tr: ({ children }) => (
    <tr className="transition-colors hover:bg-[#FAF8F5]/70 dark:hover:bg-muted/20">{children}</tr>
  ),
  th: ({ children }) => (
    <th className="px-2.5 py-1.5 text-[11px] font-semibold text-[#5C5852] dark:text-stone-300 whitespace-nowrap">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="px-2.5 py-1.5 align-top text-[12px] leading-relaxed text-[#222222] dark:text-stone-200 break-words">{children}</td>
  ),
  h1: ({ children }) => (
    <h2 className="mt-3 mb-1.5 first:mt-0 text-[14.5px] font-semibold tracking-tight text-[#111111] dark:text-foreground">
      {children}
    </h2>
  ),
  h2: ({ children }) => (
    <h3 className="mt-2.5 mb-1.5 first:mt-0 text-[13.5px] font-semibold tracking-tight text-[#111111] dark:text-foreground">
      {children}
    </h3>
  ),
  h3: ({ children }) => (
    <div className="mt-2.5 mb-1 first:mt-1 flex items-center gap-2">
      <h4 className="inline-flex items-center gap-1.5 rounded-lg border border-[#EAE6DF] dark:border-border/60 bg-[#FAF8F5] dark:bg-muted/30 px-2 py-0.5 text-[12px] font-semibold text-[#1F2937] dark:text-foreground shadow-2xs">
        <span className="size-1.5 rounded-full bg-emerald-500" />
        <span>{children}</span>
      </h4>
      <div className="h-px flex-1 bg-[#F0ECE1] dark:bg-border/40" />
    </div>
  ),
  h4: ({ children }) => (
    <h5 className="mt-2 mb-1 first:mt-0 text-[12.5px] font-semibold text-[#1F2937] dark:text-foreground">
      {children}
    </h5>
  ),
  p: ({ children }) => (
    <p className="mb-2 last:mb-0 text-[13px] leading-[1.6] text-[#262626] dark:text-stone-200 break-words">{children}</p>
  ),
  ul: ({ children }) => (
    <ul className="my-2 list-disc space-y-1 pl-4 text-[13px] leading-relaxed text-[#262626] dark:text-stone-200 marker:text-[#A8A29E]">
      {children}
    </ul>
  ),
  ol: ({ children, start }) => (
    <ol
      start={start}
      className="my-2 list-decimal space-y-1 pl-4 text-[13px] leading-relaxed text-[#262626] dark:text-stone-200 marker:font-medium marker:text-[#78716C]"
    >
      {children}
    </ol>
  ),
  li: ({ children }) => (
    <li className="pl-0.5 text-[13px] leading-relaxed text-[#262626] dark:text-stone-200 [&>p]:inline [&>p]:mb-0 break-words">
      {children}
    </li>
  ),
  strong: ({ children }) => <strong className="font-semibold text-stone-900 dark:text-foreground">{children}</strong>,
  em: ({ children }) => (
    <em className="italic text-[#4B5563] dark:text-stone-400 font-normal">{children}</em>
  ),
  blockquote: ({ children }) => (
    <blockquote className="my-2 rounded-r-lg border-l-2 border-emerald-500 bg-emerald-50/45 dark:bg-emerald-950/20 py-1.5 pl-3 pr-2.5 text-[12.5px] leading-relaxed text-[#1F2937] dark:text-stone-300 [&>p]:mb-0">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-2.5 border-[#EFECE5] dark:border-border/40" />,
  a: ({ href, children }) => (
    <a
      href={href}
      target={href?.startsWith("mailto:") ? undefined : "_blank"}
      rel={href?.startsWith("mailto:") ? undefined : "noreferrer"}
      className="break-words font-medium text-emerald-700 underline decoration-emerald-500/40 underline-offset-2 hover:text-emerald-800 hover:decoration-emerald-600 dark:text-emerald-400"
    >
      {children}
    </a>
  ),
};

const UNIFIED_CONTROLS = { table: false } as const;

// ============================================================================
// Unified Single Assistant Response Component
// ============================================================================
export interface AiUnifiedResponseProps {
  messageId: string;
  parts: UIMessage["parts"];
  isStreaming?: boolean | undefined;
  compact?: boolean | undefined;
  userPrompt?: string | undefined;
  hasAttachedImage?: boolean | undefined;
  hasAttachedDoc?: boolean | undefined;
  copiedId?: string | null | undefined;
  onCopy?: ((text: string, id: string) => void) | undefined;
  currentSpeakingId?: string | null | undefined;
  onToggleSpeak?: ((text: string, id: string) => void) | undefined;
  feedback?: "up" | "down" | undefined;
  onFeedback?: ((id: string, type: "up" | "down") => void) | undefined;
  onRetry?: (() => void) | undefined;
}

const TAB_LABELS: Record<string, string> = {
  overview: "Overview",
  tasks: "My Tasks",
  projects: "Projects",
  sales: "Sales CRM",
  calendar: "Calendar",
  timeline: "Timeline",
  reports: "Reports & Analytics",
  team: "Team",
  documents: "Documents",
  notes: "Notes",
  settings: "Settings",
  beacon: "Beacon",
};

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

function NavigationPill({
  tab,
  projectId,
  label,
}: {
  tab: string;
  projectId?: string | null | undefined;
  label?: string | null | undefined;
}) {
  const navigate = useNavigate();
  const displayLabel = label || TAB_LABELS[tab.toLowerCase()] || tab;
  let targetPath = TAB_ROUTES[tab.toLowerCase()] || "/";
  if (tab.toLowerCase() === "projects" && projectId) {
    targetPath = `/projects/${projectId}`;
  }

  return (
    <button
      type="button"
      onClick={() => void navigate({ to: targetPath as any })}
      className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/5 px-2.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/10 transition-colors cursor-pointer"
      title={`Click to navigate to ${displayLabel}`}
    >
      <Compass className="size-3 text-primary shrink-0" />
      <span>Switched view to <strong className="font-semibold">{displayLabel}</strong></span>
      <ExternalLink className="size-2.5 opacity-60 ml-0.5" />
    </button>
  );
}

export function AiUnifiedResponse({
  messageId,
  parts,
  isStreaming = false,
  compact = false,
  userPrompt,
  hasAttachedImage,
  hasAttachedDoc,
  copiedId,
  onCopy,
  currentSpeakingId,
  onToggleSpeak,
  feedback,
  onFeedback,
  onRetry,
}: AiUnifiedResponseProps) {
  const data = useMemo(() => extractUnifiedResponseData(parts), [parts]);
  const executionSteps = useMemo(
    () =>
      extractExecutionSteps(parts, {
        isStreaming,
        userPrompt,
        hasAttachedImage,
        hasAttachedDoc,
      }),
    [parts, isStreaming, userPrompt, hasAttachedImage, hasAttachedDoc],
  );

  const [userStepsExpanded, setUserStepsExpanded] = useState<boolean | null>(null);
  const isStepsExpanded = userStepsExpanded !== null ? userStepsExpanded : isStreaming;

  const completedStepsCount = executionSteps.filter((s) => s.status === "completed").length;
  const failedStepsCount = executionSteps.filter((s) => s.status === "failed").length;

  const hasSavedItems =
    data.addedMembers.length > 0 ||
    data.savedTasks.length > 0 ||
    data.savedMeetings.length > 0 ||
    data.savedCrmDeals.length > 0 ||
    data.savedCrmCompanies.length > 0 ||
    data.savedCrmContacts.length > 0 ||
    data.savedCrmActivities.length > 0 ||
    Boolean(data.seededSummary);

  const hasProposals = data.proposals.length > 0;
  const hasErrors = data.errors.length > 0;
  const hasFallbackRead =
    data.fallbackProjects.length > 0 ||
    data.fallbackTaskIds.length > 0 ||
    data.fallbackDeals.length > 0 ||
    data.fallbackMembers.length > 0;

  const shouldRenderProse = Boolean(data.displayText) && !data.suppressTextForStructuredMember;
  const hasExecutionSteps = executionSteps.length > 0;
  const hasVisibleContent =
    shouldRenderProse ||
    hasSavedItems ||
    hasProposals ||
    hasErrors ||
    hasFallbackRead ||
    hasExecutionSteps ||
    Boolean(data.navigationAction);

  const showToolbar = !isStreaming && (Boolean(data.copyText) || Boolean(onFeedback) || Boolean(onRetry));
  const isSpeakingThis = currentSpeakingId === messageId;

  if (isStreaming && !hasVisibleContent) {
    return (
      <AskivoLoadingIndicator
        compact={compact}
        statusMessage={
          hasAttachedImage
            ? "Processing uploaded image..."
            : hasAttachedDoc
              ? "Processing attached document..."
              : undefined
        }
      />
    );
  }

  return (
    <div
      data-testid="ai-unified-response"
      className={cn(
        "group/assistant w-full animate-in fade-in duration-200 pl-2 sm:pl-2.5",
        compact ? "max-w-full" : "max-w-3xl",
      )}
    >
      {/* One Unified Response Container */}
      <div className="w-full transition-colors py-0.5">
        {/* Minimal Integrated Header */}
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src={askivoMark}
              alt="Askivo AI"
              className="size-5.5 shrink-0 object-contain rounded-md"
            />
            <span className="text-xs font-semibold tracking-tight text-[#111111] dark:text-foreground">
              Askivo AI
            </span>
            {isStreaming ? (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-teal-700 dark:text-teal-400">
                <span className="size-1.5 rounded-full bg-teal-500 animate-pulse" />
                Updating…
              </span>
            ) : (
              data.statusBadge && (
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium",
                    data.statusBadge.tone === "success" &&
                      "border-emerald-200/80 bg-emerald-50 text-emerald-700",
                    data.statusBadge.tone === "pending" &&
                      "border-amber-200/80 bg-amber-50 text-amber-800",
                    data.statusBadge.tone === "error" &&
                      "border-rose-200/80 bg-rose-50 text-rose-700",
                  )}
                >
                  {data.statusBadge.label}
                </span>
              )
            )}
          </div>
        </div>

        {/* Navigation Indicator Pill */}
        {data.navigationAction && (
          <div className="mb-2">
            <NavigationPill
              tab={data.navigationAction.tab}
              projectId={data.navigationAction.projectId}
              label={data.navigationAction.label}
            />
          </div>
        )}

        {/* Unified Content Flow */}
        <div className="space-y-3">
          {/* Dynamic Step-by-Step Progress & Collapsed Summary */}
          {hasExecutionSteps && (
            isStreaming ? (
              /* State 1: Active In-Progress Execution Steps Checklist */
              <div
                data-testid="ai-execution-steps-active"
                className="rounded-2xl border border-[#EAE6DF] dark:border-border/60 bg-[#FAF8F5]/90 dark:bg-card/50 p-3 shadow-2xs backdrop-blur-xs transition-all"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="relative flex size-2 shrink-0">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-teal-400 opacity-75" />
                      <span className="relative inline-flex size-2 rounded-full bg-teal-600" />
                    </span>
                    <span className="text-xs font-semibold text-[#1F2937] dark:text-foreground truncate">
                      Workspace Operations in Progress
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUserStepsExpanded(!isStepsExpanded)}
                    className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200 transition-colors cursor-pointer"
                  >
                    <span>{isStepsExpanded ? "Collapse" : "Expand"}</span>
                    {isStepsExpanded ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
                  </button>
                </div>

                {isStepsExpanded && (
                  <div className="mt-2.5 space-y-2 pt-2 border-t border-[#EFECE5] dark:border-border/40">
                    {executionSteps.map((step) => (
                      <div key={step.id} className="flex items-center gap-2.5 text-xs">
                        {step.status === "completed" && (
                          <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-500 shrink-0" />
                        )}
                        {step.status === "active" && (
                          <Loader2 className="size-3.5 text-teal-600 dark:text-teal-400 animate-spin shrink-0" />
                        )}
                        {step.status === "pending" && (
                          <div className="flex size-3.5 items-center justify-center shrink-0">
                            <span className="size-2 rounded-full border border-stone-300 dark:border-stone-600" />
                          </div>
                        )}
                        {step.status === "failed" && (
                          <AlertCircle className="size-3.5 text-rose-600 shrink-0" />
                        )}
                        <span
                          className={cn(
                            "leading-snug truncate",
                            step.status === "completed" && "text-[#374151] dark:text-stone-300 font-medium",
                            step.status === "active" && "text-teal-800 dark:text-teal-300 font-semibold",
                            step.status === "pending" && "text-stone-400 dark:text-stone-500",
                            step.status === "failed" && "text-rose-700 dark:text-rose-400 font-medium",
                          )}
                        >
                          {step.title}
                        </span>
                        {step.error && (
                          <span className="text-[11px] text-rose-600 dark:text-rose-400 ml-1 truncate">
                            ({step.error})
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : failedStepsCount > 0 ? (
              /* State 2: Error Summary Pill with Details Disclosure (only shown on failure) */
              <div data-testid="ai-execution-steps-completed" className="mb-1">
                <button
                  type="button"
                  onClick={() => setUserStepsExpanded(!isStepsExpanded)}
                  className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all cursor-pointer group shadow-2xs border-rose-200/80 bg-rose-50/80 text-rose-800 hover:bg-rose-100/70 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-300"
                >
                  <AlertCircle className="size-3 text-rose-600 shrink-0" />
                  <span>
                    {`${failedStepsCount} operation${failedStepsCount === 1 ? "" : "s"} failed`}
                  </span>
                  <span className="text-[10px] opacity-70 group-hover:opacity-100 ml-0.5">
                    {isStepsExpanded ? "Hide details" : "Show details"}
                  </span>
                  {isStepsExpanded ? (
                    <ChevronUp className="size-2.5 opacity-70" />
                  ) : (
                    <ChevronDown className="size-2.5 opacity-70" />
                  )}
                </button>

                {isStepsExpanded && (
                  <div className="mt-2 rounded-2xl border border-rose-200/70 dark:border-rose-900/40 bg-rose-50/40 dark:bg-card/40 p-3 space-y-2 animate-in fade-in duration-150 shadow-2xs">
                    {executionSteps.map((step) => (
                      <div key={step.id} className="flex items-center gap-2.5 text-xs">
                        {step.status === "completed" ? (
                          <CheckCircle2 className="size-3.5 text-emerald-600 shrink-0" />
                        ) : step.status === "failed" ? (
                          <AlertCircle className="size-3.5 text-rose-600 shrink-0" />
                        ) : (
                          <span className="size-2 rounded-full border border-stone-300 dark:border-stone-600" />
                        )}
                        <span
                          className={cn(
                            "leading-snug truncate",
                            step.status === "completed" && "text-[#374151] dark:text-stone-300",
                            step.status === "failed" && "text-rose-700 dark:text-rose-400 font-medium",
                          )}
                        >
                          {step.title}
                        </span>
                        {step.error && (
                          <span className="text-[11px] text-rose-600 dark:text-rose-400 ml-1 truncate">
                            ({step.error})
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null
          )}

          {/* Main Unified Prose / Compact Tables / Lists */}
          {shouldRenderProse && (
            <div className="min-w-0 text-[13px] text-[#262626] dark:text-stone-200 [&_code]:rounded [&_code]:bg-[#F4F2ED] dark:[&_code]:bg-muted [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[11.5px] [&_code]:text-[#1F2937] dark:[&_code]:text-foreground [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:bg-[#18181B] [&_pre]:p-3 [&_pre]:text-xs [&_pre]:text-white [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:text-inherit">
              <MessageResponse
                components={UNIFIED_MARKDOWN_COMPONENTS}
                controls={UNIFIED_CONTROLS}
                isAnimating={isStreaming}
              >
                {data.displayText}
              </MessageResponse>
            </div>
          )}

          {/* Structured Action Outcomes (Members Added, Saved Tasks, Scheduled Meetings, CRM) */}
          {hasSavedItems && (
            <div
              className={cn(
                "space-y-2",
                shouldRenderProse && "border-t border-[#F2EFE9] pt-2.5",
              )}
            >
              {data.addedMembers.map((item, idx) => (
                <AddedMemberSummary
                  key={item.member.id ?? `member-${idx}`}
                  member={item.member}
                  inviteSent={item.inviteSent}
                />
              ))}

              {data.savedTasks.length > 0 && (
                <div className="space-y-1.5">
                  {data.savedTasks.map((task) => (
                    <SavedTaskCard key={task.id} task={task} />
                  ))}
                </div>
              )}

              {data.savedMeetings.map((ev) => (
                <SavedMeetingCard key={ev.id} event={ev} />
              ))}

              {data.savedCrmDeals.map((deal) => (
                <SavedCrmDealCard key={deal.id} deal={deal} />
              ))}

              {data.savedCrmCompanies.map((company) => (
                <SavedCrmCompanyCard key={company.id} company={company} />
              ))}

              {data.savedCrmContacts.map((contact) => (
                <SavedCrmContactCard key={contact.id} contact={contact} />
              ))}

              {data.savedCrmActivities.map((activity) => (
                <SavedCrmActivityCard key={activity.id} activity={activity} />
              ))}

              {data.seededSummary && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/60 px-3 py-2 text-xs text-emerald-900">
                  <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" />
                  <span>
                    {"deletedProjects" in data.seededSummary ? (
                      <>
                        Hardcoded demo data removed: {data.seededSummary.deletedProjects ?? 0} demo projects ·{" "}
                        {data.seededSummary.deletedMembers ?? 0} demo members ·{" "}
                        {data.seededSummary.deletedTasks ?? 0} demo tasks
                        {Array.isArray(data.seededSummary.preservedProjects) && data.seededSummary.preservedProjects.length > 0
                          ? ` (Preserved real projects: ${data.seededSummary.preservedProjects.join(", ")})`
                          : " (Real projects preserved)"}
                      </>
                    ) : (
                      <>
                        Workspace updated: {data.seededSummary.createdMembers ?? 0} members ·{" "}
                        {data.seededSummary.createdProjects ?? 0} projects ·{" "}
                        {data.seededSummary.createdTasks ?? 0} tasks
                        {data.seededSummary.emailsSent
                          ? ` · ${data.seededSummary.emailsSent} invitations sent`
                          : ""}
                      </>
                    )}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Interactive Proposals (Meeting, Bulk Changes, Project Plan, Onboarding) */}
          {hasProposals && (
            <div
              className={cn(
                "space-y-2.5",
                (shouldRenderProse || hasSavedItems) && "border-t border-[#F2EFE9] pt-2.5",
              )}
            >
              {data.proposals.map((prop) => {
                if (prop.kind === "meeting") {
                  return (
                    <MeetingProposalCard
                      key={prop.proposalId}
                      proposalId={prop.proposalId}
                      meeting={prop.meeting}
                    />
                  );
                }
                if (prop.kind === "bulk_changes") {
                  return (
                    <BulkChangesCard
                      key={prop.proposalId}
                      proposalId={prop.proposalId}
                      changes={prop.changes}
                    />
                  );
                }
                if (prop.kind === "project_plan") {
                  return (
                    <PlanCard
                      key={prop.proposalId}
                      proposalId={prop.proposalId}
                      plan={prop.plan}
                    />
                  );
                }
                if (prop.kind === "super_admin_proposal") {
                  return (
                    <SuperAdminProposalCard
                      key={prop.proposalId}
                      actionId={prop.proposalId}
                      tool={prop.tool}
                      summary={prop.summary}
                      input={prop.input}
                    />
                  );
                }
                return (
                  <WorkspaceOnboardingCard
                    key={prop.proposalId}
                    proposalId={prop.proposalId}
                    onboarding={prop.onboarding}
                  />
                );
              })}
            </div>
          )}

          {/* User-Friendly Error Callouts (Only for unresolved failures, never raw tool logs) */}
          {hasErrors && (
            <div className="space-y-1.5">
              {data.errors.map((errMsg, idx) => (
                <div
                  key={idx}
                  role="alert"
                  className="flex items-start justify-between gap-3 rounded-2xl border border-rose-200/80 bg-rose-50/70 p-3 text-xs text-rose-800"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-rose-600" />
                    <span className="leading-relaxed">{errMsg}</span>
                  </div>
                  {onRetry && (
                    <button
                      type="button"
                      onClick={onRetry}
                      className="ml-auto inline-flex items-center gap-1 rounded-lg border border-rose-300/80 bg-white dark:bg-card px-2 py-1 text-[11px] font-semibold text-rose-700 shadow-2xs hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                    >
                      <RotateCcw className="size-3" />
                      <span>Retry</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Graceful Read-Only Fallback (only if model returned no text at all) */}
          {hasFallbackRead && (
            <div className="space-y-2">
              {data.fallbackProjects.length > 0 && (
                <ProjectsMini items={data.fallbackProjects} />
              )}
              {data.fallbackMembers.length > 0 && (
                <TeamWorkloadMini members={data.fallbackMembers} />
              )}
              {data.fallbackTaskIds.length > 0 && <TaskRows ids={data.fallbackTaskIds} />}
              {data.fallbackDeals.length > 0 && <CrmDealsMini deals={data.fallbackDeals} />}
            </div>
          )}
          {data.navigationAction && !shouldRenderProse && (
            <p className="text-xs text-muted-foreground py-0.5">
              Navigated to the {data.navigationAction.label || data.navigationAction.tab} view.
            </p>
          )}
          {!hasVisibleContent && !isStreaming && (
            <p className="text-xs text-muted-foreground italic py-1">
              Workspace request completed. You can ask a follow-up or assign tasks below.
            </p>
          )}
        </div>

        {/* Preserved Subtle Response Action Bar */}
        {showToolbar && (
          <div className="mt-3 flex items-center gap-1 border-t border-[#F4F1EA] pt-2">
            {data.copyText && onCopy && (
              <button
                type="button"
                onClick={() => onCopy(data.copyText, messageId)}
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[#6B6760] transition-colors hover:bg-[#FAF8F5] hover:text-[#111111] cursor-pointer"
                title="Copy response"
              >
                {copiedId === messageId ? (
                  <>
                    <Check className="size-3 text-emerald-600" />
                    <span className="font-medium text-emerald-700">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="size-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            )}

            {data.copyText && onToggleSpeak && (
              <button
                type="button"
                onClick={() => onToggleSpeak(data.copyText, messageId)}
                className={cn(
                  "flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] transition-colors cursor-pointer",
                  isSpeakingThis
                    ? "bg-emerald-50 font-medium text-emerald-700"
                    : "text-[#6B6760] hover:bg-[#FAF8F5] hover:text-[#111111]",
                )}
                title={isSpeakingThis ? "Stop speaking" : "Listen to response"}
              >
                <Volume2 className={cn("size-3", isSpeakingThis && "animate-pulse text-emerald-600")} />
                <span>{isSpeakingThis ? "Speaking…" : "Listen"}</span>
              </button>
            )}

            {onFeedback && (
              <>
                <button
                  type="button"
                  onClick={() => onFeedback(messageId, "up")}
                  className={cn(
                    "rounded-lg p-1.5 transition-colors cursor-pointer",
                    feedback === "up"
                      ? "bg-emerald-50 text-emerald-600"
                      : "text-[#8A857B] hover:bg-[#FAF8F5] hover:text-[#111111]",
                  )}
                  title="Helpful"
                  aria-label="Helpful"
                >
                  <ThumbsUp className={cn("size-3", feedback === "up" && "fill-emerald-600")} />
                </button>
                <button
                  type="button"
                  onClick={() => onFeedback(messageId, "down")}
                  className={cn(
                    "rounded-lg p-1.5 transition-colors cursor-pointer",
                    feedback === "down"
                      ? "bg-amber-50 text-amber-600"
                      : "text-[#8A857B] hover:bg-[#FAF8F5] hover:text-[#111111]",
                  )}
                  title="Not helpful"
                  aria-label="Not helpful"
                >
                  <ThumbsDown className={cn("size-3", feedback === "down" && "fill-amber-600")} />
                </button>
              </>
            )}

            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="ml-0.5 flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[#6B6760] transition-colors hover:bg-[#FAF8F5] hover:text-[#111111] cursor-pointer"
                title="Regenerate answer"
              >
                <RotateCcw className="size-3" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// Unified Loading Placeholder (Shown before first assistant stream chunk)
// ============================================================================
export function AskivoLoadingIndicator({
  compact = false,
  statusMessage,
}: {
  compact?: boolean | undefined;
  statusMessage?: string | undefined;
}) {
  return (
    <div
      data-testid="ai-unified-loading"
      className={cn("w-full animate-in fade-in duration-200 pl-2 sm:pl-2.5", compact ? "max-w-full" : "max-w-3xl")}
    >
      <div className="w-full py-1">
        {/* Header with Askivo Logo & Title */}
        <div className="flex items-center gap-2">
          <img
            src={askivoMark}
            alt="Askivo AI"
            className="size-5.5 shrink-0 object-contain rounded-md"
          />
          <span className="text-xs font-semibold tracking-tight text-[#111111] dark:text-foreground">
            Askivo AI
          </span>
        </div>

        {/* Status Line with 3 Soft Teal Animated Dots */}
        <div className="mt-2.5 flex items-center gap-2 text-xs font-normal text-[#374151] dark:text-[#D1D5DB]">
          <span>{statusMessage || "Analyzing your workspace..."}</span>
          <span className="inline-flex items-center gap-1.5 ml-0.5">
            <span className="size-1.5 rounded-full bg-[#14b8a6] animate-pulse" />
            <span className="size-1.5 rounded-full bg-[#14b8a6] animate-pulse [animation-delay:200ms]" />
            <span className="size-1.5 rounded-full bg-[#14b8a6] animate-pulse [animation-delay:400ms]" />
          </span>
        </div>

        {/* Two Soft Rounded Skeleton Placeholders */}
        <div className="mt-3 space-y-2">
          <div className="h-3.5 w-full max-w-[340px] rounded-full bg-[#EFECE5] dark:bg-muted/70 animate-pulse" />
          <div className="h-3.5 w-[65%] max-w-[220px] rounded-full bg-[#EFECE5] dark:bg-muted/70 animate-pulse [animation-delay:150ms]" />
        </div>
      </div>
    </div>
  );
}

export function AiUnifiedLoading({
  compact = false,
  statusMessage,
}: {
  compact?: boolean | undefined;
  statusMessage?: string | undefined;
}) {
  return <AskivoLoadingIndicator compact={compact} statusMessage={statusMessage} />;
}
