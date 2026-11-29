import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_WORKSPACE_SETTINGS } from "@/lib/workspace-settings";
import {
  needsAttentionIssues,
  nextTestingIssueKey,
  projectTestingStats,
  workspaceTestingStats,
} from "@/lib/selectors";
import type { TestingIssue } from "@/lib/types";
import { TestingHubPage } from "@/routes/_authenticated/testing.index";

const mocks = vi.hoisted(() => ({
  state: {
    meId: "u-admin",
    myRole: "admin" as const,
    roles: {},
    loaded: true,
    testingSetupRequired: false,
    members: [
      {
        id: "u-admin",
        name: "Hashil",
        role: "Admin",
        initials: "H",
        color: "primary",
        availability: "available" as const,
        userId: "auth-1",
        email: "hashil@askivo.test",
      },
    ],
    projects: [
      {
        id: "p-1",
        name: "TermJobs",
        description: "Job platform",
        ownerId: "u-admin",
        memberIds: ["u-admin"],
        status: "in_progress" as const,
        priority: "high" as const,
        startDate: "2026-10-01",
        deadline: "2026-12-31",
        color: "primary",
        milestones: [],
      },
    ],
    tasks: [],
    testingIssues: [
      {
        id: "iss-1",
        issueKey: "TER-1",
        projectId: "p-1",
        title: "Login button unresponsive on Safari",
        description: "Tapping login does nothing",
        category: "UI/UX",
        priority: "P0" as const,
        severity: "Critical" as const,
        status: "open" as const,
        assigneeId: "u-admin",
        reporterId: "u-admin",
        dueDate: null,
        stepsToReproduce: "1. Open /auth\n2. Click Login",
        expectedResult: "Signs in",
        actualResult: "No response",
        reproducibility: "Always",
        environment: "Production",
        browser: "Safari 18",
        device: "iPhone 15",
        os: "iOS 18",
        appVersion: "1.0.0",
        affectedModule: "Auth",
        url: "",
        labels: ["auth"],
        attachments: [],
        relatedTaskIds: [],
        relatedIssueIds: [],
        duplicateOfId: null,
        githubIssueNumber: null,
        githubIssueUrl: null,
        githubSyncStatus: "not_linked" as const,
        githubPrUrl: null,
        githubBranch: null,
        statusReason: "",
        archived: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      {
        id: "iss-2",
        issueKey: "TER-2",
        projectId: "p-1",
        title: "Header alignment fixed",
        description: "",
        category: "Frontend",
        priority: "P2" as const,
        severity: "Minor" as const,
        status: "qa_passed" as const,
        assigneeId: "u-admin",
        reporterId: "u-admin",
        dueDate: null,
        stepsToReproduce: "",
        expectedResult: "",
        actualResult: "",
        reproducibility: "Always",
        environment: "Staging",
        browser: "",
        device: "",
        os: "",
        appVersion: "",
        affectedModule: "",
        url: "",
        labels: [],
        attachments: [],
        relatedTaskIds: [],
        relatedIssueIds: [],
        duplicateOfId: null,
        githubIssueNumber: 42,
        githubIssueUrl: "https://github.com/org/repo/issues/42",
        githubSyncStatus: "synced" as const,
        githubPrUrl: null,
        githubBranch: null,
        statusReason: "",
        archived: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ] satisfies TestingIssue[],
    testingComments: [],
    testingHistory: [],
    testingGithubConnections: [],
  },
}));

vi.mock("@tanstack/react-router", async () => {
  const actual = await vi.importActual<typeof import("@tanstack/react-router")>("@tanstack/react-router");
  return {
    ...actual,
    Link: ({ children, to, className }: { children: React.ReactNode; to: string; className?: string }) => (
      <a href={to} className={className}>
        {children}
      </a>
    ),
  };
});

vi.mock("@/lib/store", () => ({
  uid: (p: string) => `${p}-test`,
  useStore: () => ({ state: mocks.state, ui: { aiOpen: false, askAI: vi.fn() } }),
  useActions: () => ({
    addTestingIssue: vi.fn(),
    updateTestingIssue: vi.fn(),
    deleteTestingIssue: vi.fn(),
    addTestingComment: vi.fn(),
    saveTestingGithubConnection: vi.fn(),
  }),
}));

vi.mock("@/lib/workspace-settings-hook", () => ({
  useWorkspaceSettings: () => ({
    settings: DEFAULT_WORKSPACE_SETTINGS,
    draftSettings: DEFAULT_WORKSPACE_SETTINGS,
  }),
}));

afterEach(cleanup);

describe("Testing Workspace & Selectors", () => {
  it("computes workspace, project stats, attention queue, and next issue key accurately", () => {
    const ws = workspaceTestingStats(mocks.state.testingIssues);
    expect(ws.total).toBe(2);
    expect(ws.open).toBe(1);
    expect(ws.critical).toBe(1);
    expect(ws.resolved).toBe(1);
    expect(ws.resolutionRate).toBe(50);

    const ps = projectTestingStats("p-1", mocks.state.testingIssues);
    expect(ps.activeOpen).toBe(1);
    expect(ps.qaVerified).toBe(1);

    const att = needsAttentionIssues(mocks.state.testingIssues);
    expect(att).toHaveLength(1);
    expect(att[0]?.issueKey).toBe("TER-1");

    const nextKey = nextTestingIssueKey(mocks.state.projects[0], mocks.state.testingIssues);
    expect(nextKey).toBe("TER-3");
  });

  it("renders Testing Hub with Testing Overview and existing Askivo project cards", () => {
    render(<TestingHubPage />);
    expect(screen.getByText("Testing")).toBeInTheDocument();
    expect(screen.getByText("Testing Overview")).toBeInTheDocument();
    expect(screen.getByText("TermJobs")).toBeInTheDocument();
    expect(screen.getByText("Open Issue Workspace")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Search testing projects"), {
      target: { value: "nonexistent" },
    });
    expect(screen.queryByText("TermJobs")).not.toBeInTheDocument();
  });
});
