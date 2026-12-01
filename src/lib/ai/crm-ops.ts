// Sales CRM operations performed by Nexus AI on behalf of the signed-in user.
// Runs under the user's RLS-scoped Supabase client and records every write to ai_actions + activity.
import { addDays, formatISO } from "date-fns";
import type { Database, Json } from "@/integrations/supabase/types";
import { toCrmActivity, toCrmCompany, toCrmContact, toCrmDeal } from "@/lib/db-map";
import { canAssignTo, canEditCrmActivity, canEditCrmDeal } from "@/lib/permissions";
import type {
  CrmActivity,
  CrmActivityType,
  CrmCompany,
  CrmCompanyStatus,
  CrmContact,
  CrmContactStatus,
  CrmDeal,
  CrmDealKind,
  CrmDealStage,
  Priority,
} from "@/lib/types";
import type { OpResult, OpsContext } from "./workspace-ops";

const rid = (p: string) => `${p}-${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
const isoDate = (d: Date) => formatISO(d, { representation: "date" });

const getWsId = (ctx: OpsContext) => ctx.workspaceId || "ws-default";

async function crmAudit(
  ctx: OpsContext,
  tool: string,
  status: "executed" | "failed",
  summary: string,
  input: unknown,
  result: unknown,
) {
  const { data, error } = await ctx.sb
    .from("ai_actions")
    .insert({
      workspace_id: getWsId(ctx),
      user_id: ctx.userId,
      member_id: ctx.meId || null,
      thread_id: ctx.threadId,
      tool,
      status,
      summary,
      input: input as Json,
      result: (result ?? null) as Json,
    })
    .select("id")
    .single();
  if (error) console.error("[nexus-ai] CRM audit write failed", error.message);
  return data?.id ?? null;
}

async function logCrmAiActivity(ctx: OpsContext, text: string, projectId: string | null) {
  const { error } = await ctx.sb.from("activity").insert({
    workspace_id: getWsId(ctx),
    actor_id: "ai",
    on_behalf_of: ctx.meId,
    text: `${text} (for ${ctx.meName})`,
    project_id: projectId,
  });
  if (error) console.error("[nexus-ai] CRM activity write failed", error.message);
}

export async function loadCrmSnapshot(ctx: OpsContext) {
  const wsId = ctx.workspaceId;
  let qComp = ctx.sb.from("crm_companies").select("*").order("last_activity_at", { ascending: false });
  let qCont = ctx.sb.from("crm_contacts").select("*").order("created_at", { ascending: false });
  let qDeal = ctx.sb.from("crm_deals").select("*").order("created_at", { ascending: false });
  let qAct = ctx.sb.from("crm_activities").select("*").order("activity_at", { ascending: false }).limit(80);
  if (wsId) {
    qComp = qComp.eq("workspace_id", wsId);
    qCont = qCont.eq("workspace_id", wsId);
    qDeal = qDeal.eq("workspace_id", wsId);
    qAct = qAct.eq("workspace_id", wsId);
  }
  const [cc, ccnt, cd, ca] = await Promise.all([qComp, qCont, qDeal, qAct]);
  const missing = [cc.error, ccnt.error, cd.error, ca.error].some(
    (e) =>
      e && (e.code === "42P01" || e.code === "PGRST205" || e.message.includes("does not exist")),
  );
  if (missing) {
    return {
      available: false,
      companies: [] as CrmCompany[],
      contacts: [] as CrmContact[],
      deals: [] as CrmDeal[],
      activities: [] as CrmActivity[],
    };
  }
  const err = [cc, ccnt, cd, ca].find((x) => x.error)?.error;
  if (err) throw new Error(err.message);
  return {
    available: true,
    companies: (cc.data ?? []).map(toCrmCompany),
    contacts: (ccnt.data ?? []).map(toCrmContact),
    deals: (cd.data ?? []).map(toCrmDeal),
    activities: (ca.data ?? []).map(toCrmActivity),
  };
}

export async function createCrmCompanyOp(
  ctx: OpsContext,
  input: {
    name: string;
    industry?: string | null | undefined;
    companySize?: string | null | undefined;
    projectId?: string | null | undefined;
    onboardingStatus?: CrmCompanyStatus | null | undefined;
    website?: string | null | undefined;
    notes?: string | null | undefined;
  },
): Promise<OpResult<CrmCompany>> {
  const fail = async (error: string) => ({
    ok: false as const,
    error,
    auditId: await crmAudit(
      ctx,
      "create_crm_company",
      "failed",
      `Could not add company “${input.name}”`,
      input,
      { error },
    ),
  });
  if (!ctx.meId) return fail("Your account isn’t linked to a team member yet.");
  const { data, error } = await ctx.sb
    .from("crm_companies")
    .insert({
      id: rid("comp"),
      workspace_id: getWsId(ctx),
      name: input.name.trim(),
      industry: input.industry?.trim() || "Technology",
      company_size: input.companySize?.trim() || "11-50",
      website: input.website?.trim() || "",
      project_id: input.projectId ?? null,
      owner_id: ctx.meId,
      created_by: ctx.meId,
      onboarding_status: input.onboardingStatus ?? "new_lead",
      notes: input.notes?.trim() || "",
      last_activity_at: new Date().toISOString(),
    })
    .select("*")
    .single();
  if (error || !data) return fail(error?.message ?? "Could not save CRM company.");
  const company = toCrmCompany(data);
  await logCrmAiActivity(ctx, `added CRM company “${company.name}”`, company.projectId);
  return {
    ok: true,
    data: company,
    auditId: await crmAudit(
      ctx,
      "create_crm_company",
      "executed",
      `Added CRM company “${company.name}”`,
      input,
      { companyId: company.id },
    ),
  };
}

export async function createCrmContactOp(
  ctx: OpsContext,
  input: {
    name: string;
    companyId?: string | null | undefined;
    projectId?: string | null | undefined;
    designation?: string | null | undefined;
    email?: string | null | undefined;
    phone?: string | null | undefined;
    status?: CrmContactStatus | null | undefined;
    notes?: string | null | undefined;
  },
): Promise<OpResult<CrmContact>> {
  const fail = async (error: string) => ({
    ok: false as const,
    error,
    auditId: await crmAudit(
      ctx,
      "create_crm_contact",
      "failed",
      `Could not add contact “${input.name}”`,
      input,
      { error },
    ),
  });
  if (!ctx.meId) return fail("Your account isn’t linked to a team member yet.");
  const { data, error } = await ctx.sb
    .from("crm_contacts")
    .insert({
      id: rid("cnt"),
      workspace_id: getWsId(ctx),
      name: input.name.trim(),
      company_id: input.companyId ?? null,
      project_id: input.projectId ?? null,
      designation: input.designation?.trim() || "",
      email: input.email?.trim() || "",
      phone: input.phone?.trim() || "",
      status: input.status ?? "active",
      owner_id: ctx.meId,
      created_by: ctx.meId,
      notes: input.notes?.trim() || "",
    })
    .select("*")
    .single();
  if (error || !data) return fail(error?.message ?? "Could not save CRM contact.");
  const contact = toCrmContact(data);
  await logCrmAiActivity(ctx, `added CRM contact “${contact.name}”`, contact.projectId);
  return {
    ok: true,
    data: contact,
    auditId: await crmAudit(
      ctx,
      "create_crm_contact",
      "executed",
      `Added CRM contact “${contact.name}”`,
      input,
      { contactId: contact.id },
    ),
  };
}

export async function createCrmDealOp(
  ctx: OpsContext,
  input: {
    title: string;
    kind?: CrmDealKind | null | undefined;
    stage?: CrmDealStage | null | undefined;
    value?: number | null | undefined;
    currency?: string | null | undefined;
    companyId?: string | null | undefined;
    contactId?: string | null | undefined;
    projectId?: string | null | undefined;
    assigneeId?: string | null | undefined;
    followUpDate?: string | null | undefined;
    priority?: Priority | null | undefined;
    notes?: string | null | undefined;
  },
): Promise<OpResult<CrmDeal>> {
  const fail = async (error: string) => ({
    ok: false as const,
    error,
    auditId: await crmAudit(
      ctx,
      "create_crm_deal",
      "failed",
      `Could not create deal “${input.title}”`,
      input,
      { error },
    ),
  });
  if (!ctx.meId) return fail("Your account isn’t linked to a team member yet.");
  const assignee = input.assigneeId ?? ctx.meId;
  if (!canAssignTo(ctx.role, ctx.meId, assignee)) {
    return fail("Only admins and project managers can assign deals to other teammates.");
  }
  const stage = input.stage ?? "new_lead";
  const now = new Date().toISOString();
  const closedAt = stage === "closed_won" || stage === "closed_lost" ? now : null;
  const { data, error } = await ctx.sb
    .from("crm_deals")
    .insert({
      id: rid("deal"),
      workspace_id: getWsId(ctx),
      title: input.title.trim(),
      kind: input.kind ?? "deal",
      stage,
      value: Math.max(0, Number(input.value ?? 0) || 0),
      currency: input.currency || "INR",
      company_id: input.companyId ?? null,
      contact_id: input.contactId ?? null,
      project_id: input.projectId ?? null,
      assignee_id: assignee,
      reporter_id: ctx.meId,
      follow_up_date: input.followUpDate ?? isoDate(addDays(new Date(), 3)),
      priority: input.priority ?? "medium",
      notes: input.notes?.trim() || "",
      closed_at: closedAt,
    })
    .select("*")
    .single();
  if (error || !data) return fail(error?.message ?? "Could not save CRM deal.");
  const deal = toCrmDeal(data);
  if (deal.companyId) {
    await ctx.sb.from("crm_companies").update({ last_activity_at: now }).eq("id", deal.companyId);
  }
  await logCrmAiActivity(ctx, `added ${deal.kind} “${deal.title}”`, deal.projectId);
  return {
    ok: true,
    data: deal,
    auditId: await crmAudit(
      ctx,
      "create_crm_deal",
      "executed",
      `Created ${deal.kind} “${deal.title}” (${deal.stage})`,
      input,
      { dealId: deal.id },
    ),
  };
}

export async function updateCrmDealOp(
  ctx: OpsContext,
  input: {
    dealId: string;
    stage?: CrmDealStage | null | undefined;
    value?: number | null | undefined;
    assigneeId?: string | null | undefined;
    followUpDate?: string | null | undefined;
    priority?: Priority | null | undefined;
    title?: string | null | undefined;
  },
): Promise<OpResult<CrmDeal>> {
  const fail = async (error: string) => ({
    ok: false as const,
    error,
    auditId: await crmAudit(
      ctx,
      "update_crm_deal",
      "failed",
      `Could not update deal ${input.dealId}`,
      input,
      { error },
    ),
  });
  let dealLookup = ctx.sb.from("crm_deals").select("*").eq("id", input.dealId);
  if (ctx.workspaceId) dealLookup = dealLookup.eq("workspace_id", ctx.workspaceId);
  const { data: row } = await dealLookup.maybeSingle();
  if (!row) return fail(`Deal ${input.dealId} does not exist.`);
  const before = toCrmDeal(row);
  if (!canEditCrmDeal(ctx.role, ctx.meId, before)) {
    return fail(`You don’t have permission to update “${before.title}”.`);
  }
  if (
    input.assigneeId !== undefined &&
    input.assigneeId !== before.assigneeId &&
    !canAssignTo(ctx.role, ctx.meId, input.assigneeId)
  ) {
    return fail("Only admins and project managers can reassign deals to other teammates.");
  }
  const patch: Database["public"]["Tables"]["crm_deals"]["Update"] = {};
  const parts: string[] = [];
  if (input.stage && input.stage !== before.stage) {
    patch.stage = input.stage;
    patch.closed_at =
      input.stage === "closed_won" || input.stage === "closed_lost"
        ? new Date().toISOString()
        : null;
    parts.push(`stage → ${input.stage}`);
  }
  if (input.value != null && input.value !== before.value) {
    patch.value = Math.max(0, Number(input.value) || 0);
    parts.push(`value → ${input.value}`);
  }
  if (input.assigneeId !== undefined && input.assigneeId !== before.assigneeId) {
    patch.assignee_id = input.assigneeId;
    parts.push("reassigned");
  }
  if (input.followUpDate && input.followUpDate !== before.followUpDate) {
    patch.follow_up_date = input.followUpDate;
    parts.push(`follow-up → ${input.followUpDate}`);
  }
  if (input.priority && input.priority !== before.priority) {
    patch.priority = input.priority;
    parts.push(`priority → ${input.priority}`);
  }
  if (input.title && input.title !== before.title) {
    patch.title = input.title;
    parts.push(`renamed → “${input.title}”`);
  }
  if (!parts.length) {
    return {
      ok: true,
      data: before,
      auditId: await crmAudit(
        ctx,
        "update_crm_deal",
        "executed",
        `“${before.title}” already matched`,
        input,
        { dealId: before.id },
      ),
    };
  }
  const { data, error } = await ctx.sb
    .from("crm_deals")
    .update(patch)
    .eq("id", input.dealId)
    .select("*")
    .single();
  if (error || !data) return fail(error?.message ?? "Could not update CRM deal.");
  const deal = toCrmDeal(data);
  const summary = `updated CRM deal “${deal.title}”: ${parts.join(", ")}`;
  await logCrmAiActivity(ctx, summary, deal.projectId);
  return {
    ok: true,
    data: deal,
    auditId: await crmAudit(ctx, "update_crm_deal", "executed", summary, input, {
      dealId: deal.id,
    }),
  };
}

export async function logCrmActivityOp(
  ctx: OpsContext,
  input: {
    type: CrmActivityType;
    title: string;
    description?: string | null | undefined;
    projectId?: string | null | undefined;
    companyId?: string | null | undefined;
    contactId?: string | null | undefined;
    dealId?: string | null | undefined;
    dueDate?: string | null | undefined;
    isReminder?: boolean | null | undefined;
    completed?: boolean | null | undefined;
    outcome?: string | null | undefined;
  },
): Promise<OpResult<CrmActivity>> {
  const fail = async (error: string) => ({
    ok: false as const,
    error,
    auditId: await crmAudit(
      ctx,
      "log_crm_activity",
      "failed",
      `Could not log activity “${input.title}”`,
      input,
      { error },
    ),
  });
  if (!ctx.meId) return fail("Your account isn’t linked to a team member yet.");
  const now = new Date().toISOString();
  const completed = Boolean(input.completed);
  const isReminder = Boolean(input.isReminder || input.type === "follow_up");
  const { data, error } = await ctx.sb
    .from("crm_activities")
    .insert({
      id: rid("act"),
      workspace_id: getWsId(ctx),
      type: input.type,
      title: input.title.trim(),
      description: input.description?.trim() || "",
      project_id: input.projectId ?? null,
      company_id: input.companyId ?? null,
      contact_id: input.contactId ?? null,
      deal_id: input.dealId ?? null,
      owner_id: ctx.meId,
      activity_at: now,
      due_date: input.dueDate ?? null,
      reminder_at: isReminder ? (input.dueDate ?? now) : null,
      is_reminder: isReminder,
      completed,
      completed_at: completed ? now : null,
      outcome: input.outcome?.trim() || "",
    })
    .select("*")
    .single();
  if (error || !data) return fail(error?.message ?? "Could not save CRM activity.");
  const act = toCrmActivity(data);
  if (act.companyId) {
    await ctx.sb.from("crm_companies").update({ last_activity_at: now }).eq("id", act.companyId);
  }
  if (act.contactId) {
    await ctx.sb.from("crm_contacts").update({ last_contacted_at: now }).eq("id", act.contactId);
  }
  await logCrmAiActivity(ctx, `logged ${act.type.replace("_", " ")} “${act.title}”`, act.projectId);
  return {
    ok: true,
    data: act,
    auditId: await crmAudit(
      ctx,
      "log_crm_activity",
      "executed",
      `Logged CRM ${act.type.replace("_", " ")} “${act.title}”`,
      input,
      { activityId: act.id },
    ),
  };
}

export async function completeCrmActivityOp(
  ctx: OpsContext,
  input: { activityId: string; completed: boolean; outcome?: string | null | undefined },
): Promise<OpResult<CrmActivity>> {
  const fail = async (error: string) => ({
    ok: false as const,
    error,
    auditId: await crmAudit(
      ctx,
      "complete_crm_activity",
      "failed",
      `Could not update CRM activity ${input.activityId}`,
      input,
      { error },
    ),
  });
  let actLookup = ctx.sb.from("crm_activities").select("*").eq("id", input.activityId);
  if (ctx.workspaceId) actLookup = actLookup.eq("workspace_id", ctx.workspaceId);
  const { data: row } = await actLookup.maybeSingle();
  if (!row) return fail(`CRM activity ${input.activityId} does not exist.`);
  const before = toCrmActivity(row);
  if (!canEditCrmActivity(ctx.role, ctx.meId, before)) {
    return fail(`You don’t have permission to update “${before.title}”.`);
  }
  const { data, error } = await ctx.sb
    .from("crm_activities")
    .update({
      completed: input.completed,
      completed_at: input.completed ? new Date().toISOString() : null,
      ...(input.outcome ? { outcome: input.outcome } : {}),
    })
    .eq("id", input.activityId)
    .select("*")
    .single();
  if (error || !data) return fail(error?.message ?? "Could not update CRM activity.");
  const act = toCrmActivity(data);
  const summary = `${act.completed ? "completed" : "reopened"} CRM activity “${act.title}”`;
  await logCrmAiActivity(ctx, summary, act.projectId);
  return {
    ok: true,
    data: act,
    auditId: await crmAudit(ctx, "complete_crm_activity", "executed", summary, input, {
      activityId: act.id,
    }),
  };
}
