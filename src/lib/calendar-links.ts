/**
 * Helpers for external calendar integration (Google Calendar, Outlook)
 * and standard .ics file generation/download, plus instant video room links.
 */

export interface CalendarEventLinkInput {
  title: string;
  description?: string | null | undefined;
  startTime: string | Date;
  endTime: string | Date;
  location?: string | null | undefined;
  meetingUrl?: string | null | undefined;
}

function toDate(d: string | Date): Date {
  return typeof d === "string" ? new Date(d) : d;
}

function formatUtcCompact(d: Date): string {
  return d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

/**
 * Builds a 1-click Google Calendar web event creation URL.
 */
export function generateGoogleCalendarUrl(input: CalendarEventLinkInput): string {
  const start = toDate(input.startTime);
  const end = toDate(input.endTime);
  const dates = `${formatUtcCompact(start)}/${formatUtcCompact(end)}`;

  const detailsParts: string[] = [];
  if (input.description) detailsParts.push(input.description);
  if (input.meetingUrl) detailsParts.push(`Video call link: ${input.meetingUrl}`);
  detailsParts.push("Scheduled via Askivo Workspace");

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: input.title,
    dates,
    details: detailsParts.join("\n\n"),
    location: input.location || input.meetingUrl || "",
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/**
 * Builds a 1-click Outlook Online web event creation URL.
 */
export function generateOutlookCalendarUrl(input: CalendarEventLinkInput): string {
  const start = toDate(input.startTime);
  const end = toDate(input.endTime);

  const detailsParts: string[] = [];
  if (input.description) detailsParts.push(input.description);
  if (input.meetingUrl) detailsParts.push(`Video call link: ${input.meetingUrl}`);
  detailsParts.push("Scheduled via Askivo Workspace");

  const params = new URLSearchParams({
    path: "/calendar/action/compose",
    rru: "addevent",
    subject: input.title,
    startdt: start.toISOString(),
    enddt: end.toISOString(),
    body: detailsParts.join("\n\n"),
    location: input.location || input.meetingUrl || "",
  });

  return `https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`;
}

/**
 * Generates RFC 5545 compliant iCalendar (.ics) content for Apple Calendar, Outlook, Google, etc.
 */
export function generateIcsContent(input: CalendarEventLinkInput): string {
  const start = toDate(input.startTime);
  const end = toDate(input.endTime);
  const now = new Date();
  const uid = `askivo-${Date.now()}-${Math.random().toString(36).slice(2, 9)}@askivo.workspace`;

  const detailsParts: string[] = [];
  if (input.description) detailsParts.push(input.description.replace(/\n/g, "\\n"));
  if (input.meetingUrl) detailsParts.push(`Video call: ${input.meetingUrl}`);

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Askivo Workspace//Calendar Events//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${formatUtcCompact(now)}`,
    `DTSTART:${formatUtcCompact(start)}`,
    `DTEND:${formatUtcCompact(end)}`,
    `SUMMARY:${input.title.replace(/[,;]/g, " ")}`,
    `DESCRIPTION:${detailsParts.join("\\n\\n")}`,
    `LOCATION:${(input.location || input.meetingUrl || "").replace(/[,;]/g, " ")}`,
    input.meetingUrl ? `URL:${input.meetingUrl}` : "",
    "STATUS:CONFIRMED",
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean);

  return lines.join("\r\n");
}

/**
 * Triggers a browser download of an .ics file for the given event.
 */
export function downloadIcsFile(input: CalendarEventLinkInput, filename?: string): void {
  if (typeof window === "undefined") return;
  const ics = generateIcsContent(input);
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const safeName = (filename || input.title || "meeting").replace(/[^a-zA-Z0-9._-]/g, "_");
  a.download = `${safeName}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Generates an instant, zero-setup, secure video call room via Jitsi Meet.
 * Can be replaced by custom video link or Google Meet.
 */
export function generateInstantMeetingUrl(title?: string): string {
  const cleanTitle = (title ?? "team-sync")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 24);
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  return `https://meet.jit.si/nexus-${cleanTitle || "room"}-${randomSuffix}`;
}
