import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WorkspaceOnboardingCard } from "@/components/nexus/ai-cards";
import {
  normalizeProjectStatus,
  normalizeTaskPriority,
  normalizeTaskStatus,
  removeHardcodedWorkspaceData,
  safeDateString,
  type WorkspaceOnboardingInput,
} from "@/lib/ai/workspace-ops";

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

const mockOnboarding: WorkspaceOnboardingInput = {
  summary: "Engineering & Design Team Onboarding",
  members: [
    {
      name: "Rohit Verma",
      email: "rohit@example.com",
      role: "Lead Fullstack Engineer",
      appRole: "member",
    },
    {
      name: "Ananya Iyer",
      email: "ananya@example.com",
      role: "Product Designer",
      appRole: "member",
    },
  ],
  projects: [
    {
      name: "Mobile App 2.0",
      description: "Redesigning iOS and Android client apps",
      status: "active",
      deadline: "2026-12-31",
      memberEmails: ["rohit@example.com", "ananya@example.com"],
    },
  ],
  tasks: [
    {
      title: "Set up design tokens in Figma",
      projectName: "Mobile App 2.0",
      assigneeEmail: "ananya@example.com",
      priority: "high",
      status: "todo",
      dueDate: "2026-11-25",
    },
    {
      title: "Scaffold React Native repository",
      projectName: "Mobile App 2.0",
      assigneeEmail: "rohit@example.com",
      priority: "urgent",
      status: "in_progress",
      dueDate: "2026-11-28",
    },
  ],
};

const mockConfirmWorkspaceOnboarding = vi.fn();
const mockCancelProposal = vi.fn();

vi.mock("@/lib/ai.functions", () => ({
  confirmWorkspaceOnboarding: (...args: unknown[]) => mockConfirmWorkspaceOnboarding(...args),
  cancelProposal: (...args: unknown[]) => mockCancelProposal(...args),
  getProposalStatus: () => async () => [
    {
      id: "prop-onboarding-1",
      status: "pending",
      resultJson: null,
    },
  ],
  confirmBulkChanges: () => async () => ({ ok: true }),
  confirmMeetingProposal: () => async () => ({ ok: true }),
  confirmProjectPlan: () => async () => ({ ok: true }),
}));

vi.mock("@/lib/store", () => ({
  useStore: () => ({
    state: {
      meId: "u-admin",
      members: [],
      projects: [],
      tasks: [],
    },
    refresh: vi.fn(),
  }),
}));

describe("Workspace Onboarding Card & Engine", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders onboarding card summary, metric counts, and members tab", async () => {
    renderWithClient(
      <WorkspaceOnboardingCard
        proposalId="prop-onboarding-1"
        onboarding={mockOnboarding}
      />,
    );

    // Summary and metrics
    expect(screen.getByText("Engineering & Design Team Onboarding")).toBeInTheDocument();
    expect(screen.getByText("AI Workspace Ingestion")).toBeInTheDocument();
    expect(screen.getByText("Ready to Launch")).toBeInTheDocument();

    // Check members list
    expect(screen.getByText("Rohit Verma")).toBeInTheDocument();
    expect(screen.getByText("rohit@example.com")).toBeInTheDocument();
    expect(screen.getByText("Lead Fullstack Engineer")).toBeInTheDocument();
    expect(screen.getByText("Ananya Iyer")).toBeInTheDocument();
    expect(screen.getByText("ananya@example.com")).toBeInTheDocument();
  });

  it("switches to Projects and Tasks tabs smoothly", async () => {
    renderWithClient(
      <WorkspaceOnboardingCard
        proposalId="prop-onboarding-1"
        onboarding={mockOnboarding}
      />,
    );

    // Click Projects tab
    fireEvent.click(screen.getByText("Projects (1)"));
    expect(screen.getByText("Mobile App 2.0")).toBeInTheDocument();
    expect(screen.getByText("Redesigning iOS and Android client apps")).toBeInTheDocument();

    // Click Tasks tab
    fireEvent.click(screen.getByText("Tasks (2)"));
    expect(screen.getByText("Set up design tokens in Figma")).toBeInTheDocument();
    expect(screen.getByText("Scaffold React Native repository")).toBeInTheDocument();
  });

  it("submits confirmation and triggers launch workflow", async () => {
    mockConfirmWorkspaceOnboarding.mockResolvedValueOnce({
      ok: true,
      result: {
        createdMembers: 2,
        createdProjects: 1,
        createdTasks: 2,
        emailsSent: 2,
      },
    });

    renderWithClient(
      <WorkspaceOnboardingCard
        proposalId="prop-onboarding-1"
        onboarding={mockOnboarding}
      />,
    );

    const launchBtn = screen.getByRole("button", { name: /Launch Workspace/i });
    expect(launchBtn).toBeInTheDocument();

    fireEvent.click(launchBtn);

    await waitFor(() => {
      expect(mockConfirmWorkspaceOnboarding).toHaveBeenCalled();
    });
  });

  it("allows cancelling the onboarding proposal", async () => {
    mockCancelProposal.mockResolvedValueOnce({ ok: true });

    renderWithClient(
      <WorkspaceOnboardingCard
        proposalId="prop-onboarding-1"
        onboarding={mockOnboarding}
      />,
    );

    const cancelBtn = screen.getByRole("button", { name: /Cancel/i });
    fireEvent.click(cancelBtn);

    await waitFor(() => {
      expect(mockCancelProposal).toHaveBeenCalled();
    });
  });

  it("safely sanitizes non-date strings to fallbacks and preserves valid dates", () => {
    const fallback = "2026-12-17";

    expect(safeDateString("Not yet decided", fallback)).toBe(fallback);
    expect(safeDateString("TBD", fallback)).toBe(fallback);
    expect(safeDateString("unspecified", fallback)).toBe(fallback);
    expect(safeDateString("", fallback)).toBe(fallback);
    expect(safeDateString(null, fallback)).toBe(fallback);
    expect(safeDateString(undefined, fallback)).toBe(fallback);

    // Valid YYYY-MM-DD
    expect(safeDateString("2026-11-20", fallback)).toBe("2026-11-20");

    // Valid ISO datetime format converts to YYYY-MM-DD
    expect(safeDateString("2026-11-25T14:30:00Z", fallback)).toBe("2026-11-25");
  });

  it("normalizes project status strictly to PostgreSQL projects_status_check values", () => {
    // Valid DB check constraint values: 'planning' | 'in_progress' | 'completed' | 'at_risk'
    expect(normalizeProjectStatus("active")).toBe("in_progress");
    expect(normalizeProjectStatus("planned")).toBe("planning");
    expect(normalizeProjectStatus("planning")).toBe("planning");
    expect(normalizeProjectStatus("in_progress")).toBe("in_progress");
    expect(normalizeProjectStatus("in-progress")).toBe("in_progress");
    expect(normalizeProjectStatus("completed")).toBe("completed");
    expect(normalizeProjectStatus("done")).toBe("completed");
    expect(normalizeProjectStatus("on-hold")).toBe("at_risk");
    expect(normalizeProjectStatus("at_risk")).toBe("at_risk");
    expect(normalizeProjectStatus("unknown")).toBe("in_progress");
    expect(normalizeProjectStatus(null)).toBe("in_progress");
  });

  it("normalizes task status and priority strictly to PostgreSQL check constraints", () => {
    expect(normalizeTaskStatus("todo")).toBe("todo");
    expect(normalizeTaskStatus("in_progress")).toBe("in_progress");
    expect(normalizeTaskStatus("done")).toBe("done");
    expect(normalizeTaskStatus("qa")).toBe("in_review");
    expect(normalizeTaskStatus("unknown")).toBe("todo");

    expect(normalizeTaskPriority("high")).toBe("high");
    expect(normalizeTaskPriority("critical")).toBe("urgent");
    expect(normalizeTaskPriority("low")).toBe("low");
    expect(normalizeTaskPriority("unknown")).toBe("medium");
  });

  it("removeHardcodedWorkspaceData removes hardcoded demo data and preserves real projects and members", async () => {
    const deletedTableCalls: {
      projects: Array<{ col: string; ids: string[] }>;
      members: Array<{ col: string; ids: string[] }>;
      tasks: Array<{ col: string; ids: string[] }>;
      activity: Array<{ col: string; ids: string[] }>;
      docs: Array<{ col: string; ids: string[] }>;
    } = {
      projects: [],
      members: [],
      tasks: [],
      activity: [],
      docs: [],
    };

    const mockSb: any = {
      from: vi.fn((table: string) => {
        if (table === "projects") {
          return {
            select: vi.fn().mockResolvedValue({
              data: [
                { id: "p-web", name: "Website Redesign" },
                { id: "p-ai", name: "AI Platform" },
                { id: "p-mkt", name: "Marketing Campaign" },
                { id: "p-api", name: "Backend API" },
                {
                  id: "p-nextgen-hotel",
                  name: "NextGen",
                  description: "A hotel management system for employee attendance, staff shift scheduling, and salary",
                },
                {
                  id: "p-nextgen-real",
                  name: "Next Gen",
                  description: "Restaurant Employee Management System with an AI agent capable of executing tasks",
                },
                { id: "p-deeyam", name: "DeeYam" },
                { id: "p-termjobs", name: "TermJobs" },
              ],
            }),
            delete: vi.fn().mockReturnValue({
              in: vi.fn((col: string, ids: string[]) => {
                deletedTableCalls.projects.push({ col, ids });
                return {
                  select: vi.fn().mockResolvedValue({ data: ids.map((id) => ({ id })) }),
                };
              }),
            }),
          };
        }
        if (table === "members") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: { id: "u-admin" } }),
              }),
              then: vi.fn((cb: any) =>
                Promise.resolve(
                  cb({
                    data: [
                      { id: "u-sarah", name: "Sarah Chen", email: "sarah@example.com", user_id: "auth-sarah" },
                      { id: "u-mishab", name: "Mishab V N K", email: "vnkmishab2020@gmail.com", user_id: null },
                      { id: "u-admin", name: "Hashil Admin", email: "ashk68799@gmail.com", user_id: "auth-admin" },
                    ],
                  }),
                ),
              ),
            }),
            delete: vi.fn().mockReturnValue({
              in: vi.fn((col: string, ids: string[]) => {
                deletedTableCalls.members.push({ col, ids });
                return {
                  select: vi.fn().mockResolvedValue({ data: ids.map((id) => ({ id })) }),
                };
              }),
            }),
          };
        }
        if (table === "tasks") {
          return {
            delete: vi.fn().mockReturnValue({
              in: vi.fn((col: string, ids: string[]) => {
                deletedTableCalls.tasks.push({ col, ids });
                return {
                  select: vi.fn().mockResolvedValue({ data: ids.map((id) => ({ id })) }),
                };
              }),
            }),
          };
        }
        if (table === "activity" || table === "docs" || table === "notifications") {
          return {
            delete: vi.fn().mockReturnValue({
              in: vi.fn((col: string, ids: string[]) => {
                if (deletedTableCalls[table]) deletedTableCalls[table].push({ col, ids });
                return {
                  select: vi.fn().mockResolvedValue({ data: [] }),
                };
              }),
            }),
          };
        }
        return {
          select: vi.fn().mockResolvedValue({ data: [] }),
          delete: vi.fn().mockResolvedValue({ data: [] }),
        };
      }),
    };

    const ctx: any = {
      sb: mockSb,
      role: "admin",
      userId: "auth-admin",
      meId: "u-admin",
    };

    const res = await removeHardcodedWorkspaceData(ctx);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    // Must delete p-web, p-ai, p-mkt, p-api, and duplicate p-nextgen-hotel
    expect(res.result.deletedProjects).toBe(5);
    // Must preserve real projects Next Gen, DeeYam, and TermJobs
    expect(res.result.preservedProjects).toContain("Next Gen");
    expect(res.result.preservedProjects).toContain("DeeYam");
    expect(res.result.preservedProjects).toContain("TermJobs");
    expect(res.result.preservedProjects).not.toContain("Website Redesign");
    expect(res.result.preservedProjects).not.toContain("Marketing Campaign");
    expect(res.result.preservedProjects).not.toContain("Backend API");

    // Must delete u-sarah, but preserve u-mishab and u-admin
    expect(res.result.deletedMembers).toBe(1);
    expect(res.result.preservedMembers).toContain("Mishab V N K");
    expect(res.result.preservedMembers).toContain("Hashil Admin");
    expect(res.result.preservedMembers).not.toContain("Sarah Chen");
  });
});

