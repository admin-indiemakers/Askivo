import { describe, expect, it } from "vitest";
import {
  generateGoogleCalendarUrl,
  generateInstantMeetingUrl,
  generateIcsContent,
  generateOutlookCalendarUrl,
} from "@/lib/calendar-links";

describe("Calendar Links & External Integrations", () => {
  const sampleEvent = {
    title: "Team Sync Meeting",
    description: "Discuss roadmap and launch blockers",
    startTime: "2026-11-16T16:00:00.000Z",
    endTime: "2026-11-16T16:30:00.000Z",
    location: "Virtual",
    meetingUrl: "https://meet.jit.si/nexus-team-sync-123456",
  };

  it("generates a valid Google Calendar template URL with UTC timestamps", () => {
    const url = generateGoogleCalendarUrl(sampleEvent);
    expect(url).toContain("https://calendar.google.com/calendar/render");
    expect(url).toContain("action=TEMPLATE");
    expect(url).toContain("Team+Sync+Meeting");
    expect(url).toContain("20261116T160000Z%2F20261116T163000Z");
    expect(url).toContain("meet.jit.si");
  });

  it("generates a valid Outlook Online calendar deeplink URL", () => {
    const url = generateOutlookCalendarUrl(sampleEvent);
    expect(url).toContain("https://outlook.live.com/calendar/0/deeplink/compose");
    expect(url).toContain("rru=addevent");
    expect(url).toContain("Team+Sync+Meeting");
    expect(url).toContain("2026-11-16T16%3A00%3A00.000Z");
  });

  it("generates RFC 5545 compliant iCalendar (.ics) content", () => {
    const ics = generateIcsContent(sampleEvent);
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("VERSION:2.0");
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).toContain("SUMMARY:Team Sync Meeting");
    expect(ics).toContain("DTSTART:20261116T160000Z");
    expect(ics).toContain("DTEND:20261116T163000Z");
    expect(ics).toContain("URL:https://meet.jit.si/nexus-team-sync-123456");
    expect(ics).toContain("STATUS:CONFIRMED");
    expect(ics).toContain("END:VEVENT");
    expect(ics).toContain("END:VCALENDAR");
  });

  it("generates instant Jitsi video meeting room URL with clean slug", () => {
    const url = generateInstantMeetingUrl("Whole Team Sync @ 4PM");
    expect(url).toContain("https://meet.jit.si/nexus-whole-team-sync-4pm-");
  });
});
