import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MeetingProposalCard } from "@/components/nexus/ai-cards";
import { Route } from "@/routes/_authenticated/calendar";

const createTestQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

function renderWithClient(ui: React.ReactElement) {
  const queryClient = createTestQueryClient();
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

const now = new Date();
const todayDate = now.toISOString().slice(0, 10);

const makeBaseState = () => ({
  userId: "auth-1",
  meId: "u-admin",
  myRole: "admin" as const,
  roles: {},
  loaded: true,
  crmSetupRequired: false,
  notesSetupRequired: false,
  docsSetupRequired: false,
  eventsSetupRequired: false,
  members: [
    {
      id: "u-admin",
      name: "Alex Morgan",
      role: "Product Lead",
      initials: "AM",
      color: "primary",
      availability: "available" as const,
      userId: "auth-1",
      email: "alex@nexus.test",
    },
    {
      id: "u-sam",
      name: "Sam Rivera",
      role: "Engineer",
      initials: "SR",
      color: "chart-1",
      availability: "available" as const,
      userId: "auth-2",
      email: "sam@nexus.test",
    },
  ],
  projects: [
    {
      id: "p-web",
      name: "Website Redesign",
      description: "Marketing site",
      ownerId: "u-admin",
      memberIds: ["u-admin", "u-sam"],
      status: "in_progress" as const,
      priority: "high" as const,
      startDate: "2026-10-01",
      deadline: "2026-12-31",
      color: "primary",
      milestones: [],
    },
  ],
  tasks: [],
  activity: [],
  notifications: [],
  docs: [],
  notes: [],
  crmCompanies: [],
  crmContacts: [],
  crmDeals: [],
  crmActivities: [],
  events: [
    {
      id: "event-1",
      title: "Team Sync Meeting",
      description: "Sprint alignment",
      startTime: `${todayDate}T16:00:00.000Z`,
      endTime: `${todayDate}T16:30:00.000Z`,
      date: todayDate,
      projectId: "p-web",
      createdBy: "u-admin",
      attendeeIds: ["u-admin", "u-sam"],
      location: "Virtual",
      meetingUrl: "https://meet.jit.si/nexus-team-sync-test",
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    },
  ],
});

const mocks = vi.hoisted(() => ({
  refresh: vi.fn().mockResolvedValue(undefined),
  createCalendarEvent: vi.fn(),
  updateCalendarEvent: vi.fn().mockResolvedValue(true),
  deleteCalendarEvent: vi.fn().mockResolvedValue(true),
  confirmMeetingProposal: vi.fn().mockResolvedValue({ ok: true, eventId: "event-123" }),
  cancelProposal: vi.fn().mockResolvedValue({ ok: true }),
  getProposalStatus: vi.fn().mockResolvedValue([]),
  state: {} as ReturnType<typeof makeBaseState>,
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/lib/ai.functions", () => ({
  confirmMeetingProposal: mocks.confirmMeetingProposal,
  cancelProposal: mocks.cancelProposal,
  getProposalStatus: mocks.getProposalStatus,
  sendCalendarEventEmail: vi.fn().mockResolvedValue({ ok: true }),
  confirmBulkChanges: vi.fn(),
  confirmProjectPlan: vi.fn(),
}));

vi.mock("@/lib/store", () => ({
  useStore: () => ({
    state: mocks.state,
    refresh: mocks.refresh,
    ui: {
      setCreateTaskOpen: vi.fn(),
      setOpenTaskId: vi.fn(),
    },
  }),
  useActions: () => ({
    createCalendarEvent: mocks.createCalendarEvent,
    updateCalendarEvent: mocks.updateCalendarEvent,
    deleteCalendarEvent: mocks.deleteCalendarEvent,
  }),
}));

describe("Calendar & Meeting Proposals", () => {
  beforeEach(() => {
    mocks.state = makeBaseState();
    mocks.createCalendarEvent.mockReset();
    mocks.updateCalendarEvent.mockClear();
    mocks.deleteCalendarEvent.mockClear();
    mocks.confirmMeetingProposal.mockClear();
    mocks.cancelProposal.mockClear();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders MeetingProposalCard with date, attendees, video call, and external calendar links", () => {
    const meeting = {
      title: "Team Sync Meeting at 4PM",
      description: "Weekly sync with whole team",
      date: todayDate,
      startTime: `${todayDate}T16:00:00.000Z`,
      endTime: `${todayDate}T16:30:00.000Z`,
      attendeeIds: ["u-admin", "u-sam"],
      location: "Virtual",
      meetingUrl: "https://meet.jit.si/nexus-test-sync",
    };

    renderWithClient(<MeetingProposalCard proposalId="prop-123" meeting={meeting} />);

    expect(screen.getByText("Meeting Proposal")).toBeTruthy();
    expect(screen.getByText("Team Sync Meeting at 4PM")).toBeTruthy();
    expect(screen.getByText(/Alex Morgan/i)).toBeTruthy();
    expect(screen.getByText(/Sam Rivera/i)).toBeTruthy();
    expect(screen.getByText("Google Calendar")).toBeTruthy();
    expect(screen.getByText("Outlook")).toBeTruthy();
    expect(screen.getByText(".ics")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Confirm & Schedule/i })).toBeTruthy();
  });

  it("confirms a meeting proposal on click", async () => {
    const meeting = {
      title: "Team Sync Meeting at 4PM",
      date: todayDate,
      startTime: `${todayDate}T16:00:00.000Z`,
      endTime: `${todayDate}T16:30:00.000Z`,
      attendeeIds: ["u-admin"],
      meetingUrl: "https://meet.jit.si/nexus-test-sync",
    };

    renderWithClient(<MeetingProposalCard proposalId="prop-456" meeting={meeting} />);

    fireEvent.click(screen.getByRole("button", { name: /Confirm & Schedule/i }));

    await waitFor(() => {
      expect(mocks.confirmMeetingProposal).toHaveBeenCalledWith({
        data: { proposalId: "prop-456" },
      });
    });
  });

  it("renders meetings on the Calendar page with time badge and click-to-view details", () => {
    const CalendarComponent = Route.options.component!;
    render(<CalendarComponent />);

    const meetingButton = screen.getAllByText("Team Sync Meeting")[0];
    expect(meetingButton).toBeTruthy();

    fireEvent.click(meetingButton);
    expect(screen.getByText("Video Meeting Room")).toBeTruthy();
    expect(screen.getByText("https://meet.jit.si/nexus-team-sync-test")).toBeTruthy();
    expect(screen.getByText("Join Call")).toBeTruthy();
  });
});
