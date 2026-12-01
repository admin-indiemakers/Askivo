import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  applyBulkProposal,
  applyMeetingProposal,
  applyPlanProposal,
  applyWorkspaceOnboarding,
  cleanAndSeedCandidateProfiles,
  rejectProposal,
  removeHardcodedWorkspaceData,
  resolveContext,
  type PlanInput,
} from "@/lib/ai/workspace-ops";
import { sendMeetingInviteEmail } from "@/lib/email.server";

export const listThreads = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d?: { workspaceId?: string }) => d || {})
  .handler(async ({ context, data }) => {
    const workspaceId = data?.workspaceId || "ws-default";
    let q = context.supabase
      .from("ai_threads")
      .select("id, title, updated_at, workspace_id")
      .order("updated_at", { ascending: false })
      .limit(50);
    if (workspaceId) q = q.eq("workspace_id", workspaceId);
    const { data: rows, error } = await q;
    if (error) {
      // Pre-migration fallback without workspace_id column
      if (error.message.includes("workspace_id") || error.code === "42703") {
        const fallback = await context.supabase
          .from("ai_threads")
          .select("id, title, updated_at")
          .order("updated_at", { ascending: false })
          .limit(50);
        if (fallback.error) throw new Error(fallback.error.message);
        return fallback.data;
      }
      throw new Error(error.message);
    }
    return rows;
  });

export const createThread = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d?: { workspaceId?: string }) => d || {})
  .handler(async ({ context, data }) => {
    const workspaceId = data?.workspaceId || "ws-default";
    if (workspaceId === "ws-platform") {
      const { requirePlatformStaff } = await import("@/lib/saas.server");
      await requirePlatformStaff(context.supabase, context.userId, "platform AI thread");
    }
    const { data: row, error } = await context.supabase
      .from("ai_threads")
      .insert({ user_id: context.userId, workspace_id: workspaceId })
      .select("id, title, updated_at")
      .single();
    if (error) {
      if (error.message.includes("workspace_id") || error.code === "42703") {
        const fb = await context.supabase
          .from("ai_threads")
          .insert({ user_id: context.userId })
          .select("id, title, updated_at")
          .single();
        if (fb.error) throw new Error(fb.error.message);
        return fb.data;
      }
      throw new Error(error.message);
    }
    return row;
  });

export const deleteThread = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { id: string }) => d)
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.from("ai_threads").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getThreadMessages = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d: { id: string; workspaceId?: string }) => d)
  .handler(async ({ context, data }) => {
    let tq = context.supabase.from("ai_threads").select("id").eq("id", data.id);
    if (data.workspaceId) tq = tq.eq("workspace_id", data.workspaceId);
    const { data: thread } = await tq.maybeSingle();
    if (!thread) return { found: false, messagesJson: "[]" };
    const { data: rows, error } = await context.supabase
      .from("ai_messages")
      .select("message")
      .eq("thread_id", data.id)
      .order("created_at");
    if (error) throw new Error(error.message);
    return { found: true, messagesJson: JSON.stringify((rows ?? []).map((r) => r.message)) };
  });

export const confirmBulkChanges = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { proposalId: string; workspaceId?: string }) => d)
  .handler(async ({ context, data }) =>
    applyBulkProposal(
      await resolveContext(context.supabase, context.userId, null, data.workspaceId || "ws-default"),
      data.proposalId,
    ),
  );

export const confirmProjectPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { proposalId: string; plan: PlanInput; workspaceId?: string }) => d)
  .handler(async ({ context, data }) =>
    applyPlanProposal(
      await resolveContext(context.supabase, context.userId, null, data.workspaceId || "ws-default"),
      data.proposalId,
      data.plan,
    ),
  );

export const confirmMeetingProposal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { proposalId: string; workspaceId?: string }) => d)
  .handler(async ({ context, data }) =>
    applyMeetingProposal(
      await resolveContext(context.supabase, context.userId, null, data.workspaceId || "ws-default"),
      data.proposalId,
    ),
  );

export const confirmWorkspaceOnboarding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (d: {
      proposalId: string;
      workspaceId?: string;
      appUrl?: string | undefined;
      cleanPreviousData?: boolean | undefined;
    }) => d,
  )
  .handler(async ({ context, data }) =>
    applyWorkspaceOnboarding(
      await resolveContext(context.supabase, context.userId, null, data.workspaceId || "ws-default"),
      data.proposalId,
      data.appUrl,
      Boolean(data.cleanPreviousData),
    ),
  );

export const cleanAndSeedWorkspace = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { appUrl?: string | undefined; workspaceId?: string }) => d)
  .handler(async ({ context, data }) =>
    cleanAndSeedCandidateProfiles(
      await resolveContext(context.supabase, context.userId, null, data.workspaceId || "ws-default"),
      data.appUrl,
    ),
  );

export const removeHardcodedData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d?: { workspaceId?: string }) => d || {})
  .handler(async ({ context, data }) =>
    removeHardcodedWorkspaceData(
      await resolveContext(context.supabase, context.userId, null, data?.workspaceId || "ws-default"),
    ),
  );

export const cancelProposal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { proposalId: string; workspaceId?: string }) => d)
  .handler(async ({ context, data }) => {
    if (data.workspaceId === "ws-platform") {
      const { requirePlatformStaff } = await import("@/lib/saas.server");
      await requirePlatformStaff(context.supabase, context.userId, "cancel platform AI proposal");
      const { error } = await context.supabase
        .from("ai_actions")
        .update({ status: "rejected", resolved_at: new Date().toISOString() })
        .eq("id", data.proposalId)
        .eq("workspace_id", "ws-platform");
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }
    return rejectProposal(
      await resolveContext(context.supabase, context.userId, null, data.workspaceId || "ws-default"),
      data.proposalId,
    );
  });

export const listAiActions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d?: { workspaceId?: string }) => d || {})
  .handler(async ({ context, data }) => {
    const workspaceId = data?.workspaceId || "ws-default";
    const { data: rows, error } = await context.supabase
      .from("ai_actions")
      .select("id, tool, status, summary, member_id, created_at, resolved_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    return rows;
  });

export const getProposalStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d: { ids: string[] }) => d)
  .handler(async ({ context, data }) => {
    if (!data.ids.length) return [];
    const { data: rows } = await context.supabase
      .from("ai_actions")
      .select("id, status, result")
      .in("id", data.ids);
    return (rows ?? []).map((r) => ({
      id: r.id,
      status: r.status,
      resultJson: JSON.stringify(r.result ?? null),
    }));
  });

export const sendCalendarEventEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { eventId: string; workspaceId?: string }) => d)
  .handler(async ({ context, data }) => {
    let evQ = context.supabase.from("calendar_events").select("*").eq("id", data.eventId);
    if (data.workspaceId) evQ = evQ.eq("workspace_id", data.workspaceId);
    const { data: event, error: evErr } = await evQ.maybeSingle();

    if (evErr || !event) return { ok: false, error: "Event not found" };

    const wsId = event.workspace_id || data.workspaceId || "ws-default";
    const { data: me } = await context.supabase
      .from("members")
      .select("name")
      .eq("workspace_id", wsId)
      .eq("user_id", context.userId)
      .maybeSingle();

    const attendeeIds = event.attendee_ids ?? [];
    const { data: memberRows } = attendeeIds.length
      ? await context.supabase
          .from("members")
          .select("id, name, email")
          .eq("workspace_id", wsId)
          .in("id", attendeeIds)
      : { data: [] };

    const emailAttendees = (memberRows ?? []).map((m) => ({
      id: m.id,
      name: m.name,
      email: m.email,
    }));

    return sendMeetingInviteEmail({
      title: event.title,
      description: event.description,
      startTime: event.start_time,
      endTime: event.end_time,
      date: event.date,
      location: event.location,
      meetingUrl: event.meeting_url,
      organizerName: me?.name || "Askivo User",
      attendees: emailAttendees,
    });
  });

// ---------------- Super Admin AI Proposal Confirmations ----------------

export const confirmSuperAdminProposalFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { actionId: string }) => d)
  .handler(async ({ context, data }): Promise<{ ok: boolean; result: Record<string, any> }> => {
    const {
      requireSuperAdmin,
      provisionWorkspaceServer,
      createWorkspaceInvitationServer,
      writePlatformAuditLog,
      getOptionalAdminClient,
    } = await import("@/lib/saas.server");
    const { email } = await requireSuperAdmin(
      context.supabase,
      context.userId,
      "confirm super admin AI action",
    );

    const { data: act } = await context.supabase
      .from("ai_actions")
      .select("*")
      .eq("id", data.actionId)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!act) throw new Error("Proposal not found.");
    if (act.status !== "pending") throw new Error(`Proposal already ${act.status}.`);

    const db = (await getOptionalAdminClient()) || context.supabase;
    const input = (act.input || {}) as Record<string, any>;
    let result: Record<string, any> = {};

    try {
      if (act.tool === "sa_create_workspace") {
        const cleanStr = (v: unknown): string | undefined => {
          if (typeof v !== "string") return undefined;
          const t = v.trim();
          if (!t || ["null", "undefined", "none", "n/a"].includes(t.toLowerCase())) return undefined;
          return t;
        };
        const origin = process.env["APP_URL"] || "https://askivo.in";
        const companyName = cleanStr(input["companyName"]) || "";
        const workspaceName = cleanStr(input["workspaceName"]) || `${companyName} Workspace`;
        const industry = cleanStr(input["industry"]);
        const description = cleanStr(input["description"]);
        const companyEmail = cleanStr(input["companyEmail"]);
        const country = cleanStr(input["country"]);
        const timezone = cleanStr(input["timezone"]);
        const logoUrl = cleanStr(input["logoUrl"]);

        const created = await provisionWorkspaceServer(context.supabase, context.userId, origin, {
          companyName,
          workspaceName,
          slug: cleanStr(input["slug"]) || "",
          planId: cleanStr(input["planId"]) || "free",
          adminName: cleanStr(input["adminName"]) || "Admin",
          adminEmail: cleanStr(input["adminEmail"]) || "",
          ...(industry ? { industry } : {}),
          ...(description ? { description } : {}),
          ...(companyEmail ? { companyEmail } : {}),
          ...(country ? { country } : {}),
          ...(timezone ? { timezone } : {}),
          ...(logoUrl ? { logoUrl } : {}),
          sendInviteEmail: true,
        });
        result = { workspaceId: created.workspace.id, slug: created.workspace.slug, emailSent: created.emailSent };
      } else if (act.tool === "sa_invite_members") {
        const origin = process.env["APP_URL"] || "https://askivo.in";
        const wsId = String(input["workspaceId"] || "");
        const membersList = Array.isArray(input["members"])
          ? (input["members"] as Array<{ name?: string; email?: string; role?: string; jobTitle?: string }>)
          : [];
        const results: Array<{ email: string; role: string; status: string; error?: string }> = [];
        for (const m of membersList) {
          const mEmail = String(m.email || "").trim().toLowerCase();
          const mName = String(m.name || "").trim() || mEmail.split("@")[0] || "Member";
          const mRole = m.role === "admin" || m.role === "manager" ? m.role : "member";
          try {
            await createWorkspaceInvitationServer(context.supabase, context.userId, origin, {
              workspaceId: wsId,
              email: mEmail,
              name: mName,
              role: mRole,
              ...(m.jobTitle ? { jobTitle: String(m.jobTitle) } : {}),
              sendEmail: true,
            });
            results.push({ email: mEmail, role: mRole, status: "invited" });
          } catch (err) {
            results.push({
              email: mEmail,
              role: mRole,
              status: "error",
              error: err instanceof Error ? err.message : "Failed to invite",
            });
          }
        }
        const invitedCount = results.filter((r) => r.status === "invited").length;
        if (invitedCount === 0 && results.length > 0) {
          throw new Error(results[0]?.error || "Failed to send invitations.");
        }
        result = { workspaceId: wsId, invitedCount, results };
      } else if (act.tool === "sa_assign_plan") {
        const wsId = String(input["workspaceId"]);
        const planId = String(input["planId"]);
        await db.from("workspaces").update({ plan_id: planId }).eq("id", wsId);
        await db.from("workspace_subscriptions").upsert(
          { workspace_id: wsId, plan_id: planId, status: "active", billing_cycle: "manual", payment_status: "manual" },
          { onConflict: "workspace_id" },
        );
        result = { workspaceId: wsId, planId };
      } else if (act.tool === "sa_set_workspace_status") {
        const wsId = String(input["workspaceId"]);
        const status = String(input["status"]);
        await db.from("workspaces").update({
          status,
          suspension_reason: String(input["reason"] || ""),
          suspended_at: status === "suspended" ? new Date().toISOString() : null,
        } as never).eq("id", wsId);
        result = { workspaceId: wsId, status };
      } else if (act.tool === "sa_toggle_feature") {
        const wsId = String(input["workspaceId"]);
        const feature = String(input["feature"]);
        const enabled = Boolean(input["enabled"]);
        const { data: ws } = await db.from("workspaces").select("feature_overrides").eq("id", wsId).single();
        const ov = { ...((ws?.feature_overrides || {}) as Record<string, any>), [feature]: enabled };
        await db.from("workspaces").update({ feature_overrides: ov as never }).eq("id", wsId);
        result = { workspaceId: wsId, feature, enabled };
      } else {
        throw new Error(`Unsupported Super Admin proposal tool: ${act.tool}`);
      }

      await context.supabase
        .from("ai_actions")
        .update({ status: "applied", result: result as never, resolved_at: new Date().toISOString() })
        .eq("id", act.id);

      await writePlatformAuditLog(context.supabase, {
        actorUserId: context.userId,
        actorEmail: email,
        actorRole: "super_admin",
        workspaceId: (result["workspaceId"] as string) || null,
        category: "ai",
        action: `Executed confirmed Super Admin AI action: ${act.tool}`,
        details: result,
      });

      return { ok: true, result };
    } catch (err) {
      await context.supabase
        .from("ai_actions")
        .update({ status: "failed", result: { error: (err as Error).message } as never })
        .eq("id", act.id);
      throw err;
    }
  });
