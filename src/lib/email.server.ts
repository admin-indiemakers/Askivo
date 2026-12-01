// Server-side transactional email sender via Gmail SMTP (Nodemailer) with Resend fallback
import nodemailer from "nodemailer";
import { generateIcsContent } from "@/lib/calendar-links";

export interface AttendeeInfo {
  id: string;
  name: string;
  email?: string | null | undefined;
}

export interface SendMeetingInviteInput {
  title: string;
  description?: string | null | undefined;
  startTime: string; // ISO datetime
  endTime: string; // ISO datetime
  date: string;
  location?: string | null | undefined;
  meetingUrl?: string | null | undefined;
  organizerName: string;
  attendees: AttendeeInfo[];
}

export interface SendEmailResult {
  ok: boolean;
  sentCount: number;
  skippedCount: number;
  error?: string | undefined;
  emailId?: string | undefined;
}

function formatDisplayTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    return d.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return isoString;
  }
}

function buildHtmlTemplate(input: SendMeetingInviteInput): string {
  const startFormatted = formatDisplayTime(input.startTime);
  const endFormatted = formatDisplayTime(input.endTime);
  const meetingUrl = input.meetingUrl || "";

  const attendeeBadges = input.attendees
    .map(
      (a) =>
        `<span style="display:inline-block;background:#f3f4f6;border-radius:9999px;padding:4px 12px;font-size:12px;color:#374151;margin:2px 4px 2px 0;">${a.name}${a.email ? ` &lt;${a.email}&gt;` : ""}</span>`,
    )
    .join("");

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${input.title}</title>
</head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;line-height:1.5;color:#111827;background-color:#f9fafb;margin:0;padding:24px;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.05);">
    
    <!-- Header -->
    <div style="background:#111827;padding:20px 24px;border-bottom:1px solid #e5e7eb;">
      <div style="display:flex;align-items:center;">
        <span style="color:#ffffff;font-size:16px;font-weight:700;letter-spacing:0.5px;">ASKIVO WORKSPACE</span>
        <span style="display:inline-block;margin-left:8px;background:#374151;color:#9ca3af;font-size:11px;padding:2px 8px;border-radius:4px;text-transform:uppercase;">Meeting Invite</span>
      </div>
    </div>

    <!-- Content -->
    <div style="padding:28px 24px;">
      <h2 style="margin:0 0 8px 0;font-size:20px;font-weight:700;color:#111827;">${input.title}</h2>
      <p style="margin:0 0 20px 0;color:#6b7280;font-size:14px;">Scheduled by <strong style="color:#374151;">${input.organizerName}</strong></p>

      <!-- Details Card -->
      <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:16px;margin-bottom:24px;">
        <div style="margin-bottom:10px;">
          <strong style="font-size:12px;color:#6b7280;text-transform:uppercase;letter-spacing:0.5px;">Date & Time</strong>
          <div style="font-size:15px;color:#111827;font-weight:600;margin-top:2px;">
            ${input.date} · ${startFormatted} – ${endFormatted}
          </div>
        </div>

        ${
          input.location
            ? `
        <div style="margin-bottom:10px;">
          <strong style="font-size:12px;color:#6b7280;text-transform:uppercase;letter-spacing:0.5px;">Location</strong>
          <div style="font-size:14px;color:#111827;margin-top:2px;">${input.location}</div>
        </div>
        `
            : ""
        }

        ${
          input.description
            ? `
        <div>
          <strong style="font-size:12px;color:#6b7280;text-transform:uppercase;letter-spacing:0.5px;">Notes / Agenda</strong>
          <div style="font-size:14px;color:#374151;margin-top:2px;white-space:pre-wrap;">${input.description}</div>
        </div>
        `
            : ""
        }
      </div>

      <!-- Video Call CTA -->
      ${
        meetingUrl
          ? `
      <div style="text-align:center;margin:28px 0;">
        <a href="${meetingUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 24px;border-radius:8px;box-shadow:0 1px 2px rgba(0,0,0,0.05);">
          Join Video Meeting
        </a>
        <div style="margin-top:8px;">
          <span style="font-size:12px;color:#6b7280;">Link: </span>
          <a href="${meetingUrl}" style="font-size:12px;color:#4f46e5;word-break:break-all;">${meetingUrl}</a>
        </div>
      </div>
      `
          : ""
      }

      <!-- Attendees -->
      ${
        input.attendees.length > 0
          ? `
      <div style="margin-top:24px;padding-top:20px;border-top:1px solid #e5e7eb;">
        <strong style="font-size:12px;color:#6b7280;text-transform:uppercase;letter-spacing:0.5px;display:block;margin-bottom:8px;">
          Attendees (${input.attendees.length})
        </strong>
        <div>${attendeeBadges}</div>
      </div>
      `
          : ""
      }
    </div>

    <!-- Footer -->
    <div style="background:#f9fafb;border-top:1px solid #e5e7eb;padding:16px 24px;font-size:12px;color:#6b7280;text-align:center;">
      <p style="margin:0;">An interactive calendar invite is included. You can RSVP directly or add it to your calendar.</p>
    </div>
  </div>
</body>
</html>
  `.trim();
}

/**
 * Sends a transactional meeting invitation email with an attached .ics file.
 * Prioritizes Gmail SMTP when configured; otherwise falls back to Resend API.
 */
export async function sendMeetingInviteEmail(
  input: SendMeetingInviteInput,
): Promise<SendEmailResult> {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const validRecipients = Array.from(
    new Set(
      input.attendees
        .map((a) => a.email?.trim().toLowerCase())
        .filter((e): e is string => !!e && emailRegex.test(e)),
    ),
  );

  if (validRecipients.length === 0) {
    console.info("[nexus-email] No attendee email addresses found to send invite to.");
    return { ok: true, sentCount: 0, skippedCount: input.attendees.length };
  }

  // Generate RFC 5545 .ics content
  const icsContent = generateIcsContent({
    title: input.title,
    description: input.description,
    startTime: input.startTime,
    endTime: input.endTime,
    location: input.location,
    meetingUrl: input.meetingUrl,
  });

  const html = buildHtmlTemplate(input);
  const safeTitle = (input.title || "meeting").replace(/[^a-zA-Z0-9_-]/g, "_");
  const subject = `Invitation: ${input.title} (${input.date} @ ${formatDisplayTime(input.startTime)})`;

  // 1. Check for Gmail SMTP / custom SMTP configuration
  const smtpUser = process.env["SMTP_USER"]?.trim();
  const smtpPass = process.env["SMTP_PASS"]?.trim();

  if (smtpUser && smtpPass) {
    const smtpHost = process.env["SMTP_HOST"]?.trim() || "smtp.gmail.com";
    const smtpPort = parseInt(process.env["SMTP_PORT"]?.trim() || "465", 10);
    const smtpFrom = process.env["SMTP_FROM"]?.trim() || `Askivo Workspace <${smtpUser}>`;

    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      const info = await transporter.sendMail({
        from: smtpFrom,
        to: validRecipients,
        subject,
        html,
        attachments: [
          {
            filename: `${safeTitle}.ics`,
            content: icsContent,
            contentType: "text/calendar; charset=utf-8; method=REQUEST",
          },
        ],
        icalEvent: {
          filename: `${safeTitle}.ics`,
          method: "REQUEST",
          content: icsContent,
        },
      });

      console.info(
        `[nexus-email] Sent via Gmail SMTP (${info.messageId}) to ${validRecipients.length} recipient(s).`,
      );
      return {
        ok: true,
        sentCount: validRecipients.length,
        skippedCount: input.attendees.length - validRecipients.length,
        emailId: info.messageId,
      };
    } catch (smtpErr) {
      const msg = (smtpErr as Error).message || "SMTP error";
      console.error("[nexus-email] Error sending via Gmail SMTP:", msg);
      // Fall through to Resend if available
    }
  }

  // 2. Fallback to Resend API if configured
  const resendKey = process.env["RESEND_API_KEY"]?.trim();
  if (resendKey) {
    const fromEmail = process.env["RESEND_FROM_EMAIL"]?.trim() || "Askivo <onboarding@resend.dev>";
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: validRecipients,
          subject,
          html,
          attachments: [
            {
              filename: `${safeTitle}.ics`,
              content: Buffer.from(icsContent).toString("base64"),
            },
          ],
        }),
      });

      const data = (await res.json()) as { id?: string; message?: string; name?: string };

      if (!res.ok) {
        console.warn("[nexus-email] Resend error:", data.message || res.statusText);
        return {
          ok: false,
          sentCount: 0,
          skippedCount: validRecipients.length,
          error: data.message || `HTTP ${res.status}`,
        };
      }

      console.info(
        `[nexus-email] Sent via Resend (${data.id}) to ${validRecipients.length} recipient(s).`,
      );
      return {
        ok: true,
        sentCount: validRecipients.length,
        skippedCount: input.attendees.length - validRecipients.length,
        emailId: data.id,
      };
    } catch (err) {
      const msg = (err as Error).message || "Unknown error";
      console.error("[nexus-email] Network error sending via Resend:", msg);
      return {
        ok: false,
        sentCount: 0,
        skippedCount: validRecipients.length,
        error: msg,
      };
    }
  }

  console.warn("[nexus-email] Neither SMTP nor Resend is configured. Email skipped.");
  return {
    ok: false,
    sentCount: 0,
    skippedCount: validRecipients.length,
    error: "No email provider configured",
  };
}

export interface SendMemberInviteInput {
  name: string;
  email: string;
  role: string; // Job title
  appRole?: string | null | undefined;
  inviterName: string;
  inviteUrl: string;
  companyName?: string | undefined;
  workspaceName?: string | undefined;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildMemberInviteHtml(input: SendMemberInviteInput): string {
  const workspaceLabel = input.companyName || input.workspaceName || "Askivo Workspace";
  const safeName = escapeHtml(input.name || "there");
  const safeInviter = escapeHtml(input.inviterName);
  const safeWs = escapeHtml(workspaceLabel);
  const safeRole = escapeHtml(input.role);
  const safeAppRole = input.appRole ? ` · ${escapeHtml(input.appRole)}` : "";
  const safeUrl = escapeHtml(input.inviteUrl);
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; margin: 0; padding: 0; background-color: #FAF6EE; color: #171717; }
    .container { max-width: 580px; margin: 36px auto; background: #ffffff; border-radius: 20px; border: 1px solid #E9E4DC; overflow: hidden; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.05); }
    .header { background: #171717; padding: 28px 24px; text-align: center; }
    .header h1 { margin: 0; color: #ffffff; font-size: 18px; font-weight: 700; letter-spacing: 0.02em; }
    .content { padding: 32px 28px; }
    .title { font-size: 22px; font-weight: 700; color: #171717; margin: 0 0 12px 0; }
    .body-text { font-size: 15px; color: #57534E; line-height: 1.6; margin: 0 0 24px 0; }
    .role-card { background: #FAF6EE; border: 1px solid #E9E4DC; border-radius: 14px; padding: 16px 20px; margin-bottom: 28px; }
    .role-label { font-size: 11px; font-weight: 600; text-transform: uppercase; color: #6B7280; letter-spacing: 0.05em; margin-bottom: 4px; }
    .role-value { font-size: 16px; font-weight: 600; color: #171717; }
    .btn-container { text-align: center; margin: 32px 0 24px 0; }
    .btn { display: inline-block; background: #008080; color: #ffffff !important; text-decoration: none; font-size: 15px; font-weight: 600; padding: 14px 32px; border-radius: 9999px; box-shadow: 0 2px 6px rgba(0,128,128,0.22); }
    .footer { border-top: 1px solid #E9E4DC; padding: 20px 28px; text-align: center; font-size: 12px; color: #9ca3af; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>${safeWs.toUpperCase()} · ASKIVO</h1>
    </div>
    <div class="content">
      <h2 class="title">You're invited, ${safeName}!</h2>
      <p class="body-text">
        <strong>${safeInviter}</strong> has invited you to join <strong>${safeWs}</strong> on Askivo.
      </p>
      <div class="role-card">
        <div class="role-label">Assigned Workspace Role</div>
        <div class="role-value">${safeRole}${safeAppRole}</div>
      </div>
      <p class="body-text">
        Click the button below to securely verify your invitation, complete your account setup, and enter your company workspace.
      </p>
      <div class="btn-container">
        <a href="${safeUrl}" class="btn">Accept Invitation & Set Up Account</a>
      </div>
      <p style="font-size: 13px; color: #6B7280; text-align: center; margin-top: 24px;">
        Or copy and paste this link into your browser:<br>
        <a href="${safeUrl}" style="color: #008080; word-break: break-all;">${safeUrl}</a>
      </p>
    </div>
    <div class="footer">
      Sent by Askivo Platform on behalf of ${safeWs}
    </div>
  </div>
</body>
</html>
  `.trim();
}

/**
 * Sends a welcome/invitation email to a newly added team member via Gmail SMTP with Resend fallback.
 */
export async function sendMemberInviteEmail(
  input: SendMemberInviteInput,
): Promise<SendEmailResult> {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const targetEmail = input.email.trim().toLowerCase();
  if (!emailRegex.test(targetEmail)) {
    return { ok: false, sentCount: 0, skippedCount: 1, error: "Invalid email" };
  }

  const wsLabel = input.companyName || input.workspaceName || "Askivo Workspace";
  const subject = `You're invited to join ${wsLabel} on Askivo`;
  const html = buildMemberInviteHtml(input);

  // 1. Try Gmail SMTP (Nodemailer)
  const smtpUser = process.env["SMTP_USER"]?.trim();
  const smtpPass = process.env["SMTP_PASS"]?.trim();
  if (smtpUser && smtpPass) {
    const smtpHost = process.env["SMTP_HOST"]?.trim() || "smtp.gmail.com";
    const smtpPort = parseInt(process.env["SMTP_PORT"]?.trim() || "465", 10);
    const smtpFrom = process.env["SMTP_FROM"]?.trim() || `Askivo Workspace <${smtpUser}>`;

    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: { user: smtpUser, pass: smtpPass },
      });

      const info = await transporter.sendMail({
        from: smtpFrom,
        to: [targetEmail],
        subject,
        html,
      });

      console.info(`[nexus-email] Member invite sent via Gmail SMTP (${info.messageId}) to ${targetEmail}.`);
      return { ok: true, sentCount: 1, skippedCount: 0, emailId: info.messageId };
    } catch (smtpErr) {
      console.error("[nexus-email] Error sending member invite via Gmail SMTP:", smtpErr);
    }
  }

  // 2. Resend fallback
  const resendKey = process.env["RESEND_API_KEY"]?.trim();
  if (resendKey) {
    const fromEmail = process.env["RESEND_FROM_EMAIL"]?.trim() || "Askivo <onboarding@resend.dev>";
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [targetEmail],
          subject,
          html,
        }),
      });
      const data = (await res.json()) as { id?: string; message?: string };
      if (!res.ok) {
        return { ok: false, sentCount: 0, skippedCount: 1, error: data.message };
      }
      return { ok: true, sentCount: 1, skippedCount: 0, emailId: data.id };
    } catch (err) {
      return { ok: false, sentCount: 0, skippedCount: 1, error: (err as Error).message };
    }
  }

  return { ok: false, sentCount: 0, skippedCount: 1, error: "No email provider configured" };
}
