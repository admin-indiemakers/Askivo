import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { UIMessage } from "ai";
import {
  AiUnifiedResponse,
  extractUnifiedResponseData,
  groupAssistantMessages,
  humanizeError,
  normalizeMarkdownText,
} from "@/components/nexus/ai-unified-response";

const mockSetOpenTaskId = vi.fn();

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: { children: React.ReactNode;[k: string]: unknown }) => (
    <a href="#" {...props}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
}));

vi.mock("@/lib/store", () => ({
  useStore: () => ({
    state: {
      meId: "u-admin",
      myRole: "admin",
      members: [
        {
          id: "u-admin",
          name: "Hashil",
          email: "hashil@example.com",
          role: "Admin",
          initials: "HA",
          color: "blue",
          availability: "available",
        },
        {
          id: "u-ashk",
          name: "Ashk",
          email: "ashk68799@gmail.com",
          role: "Frontend Engineer",
          initials: "AS",
          color: "emerald",
          availability: "available",
        },
      ],
      projects: [
        {
          id: "p-nextgen",
          name: "NextGen",
          color: "emerald",
          status: "in_progress",
          deadline: "2026-12-20",
        },
      ],
      tasks: [],
      crmCompanies: [],
      crmDeals: [],
    },
    ui: {
      setOpenTaskId: mockSetOpenTaskId,
    },
    refresh: vi.fn(),
  }),
}));

vi.mock("@/lib/ai.functions", () => ({
  getProposalStatus: vi.fn().mockResolvedValue([]),
  confirmMeetingProposal: vi.fn().mockResolvedValue({ ok: true }),
  confirmBulkChanges: vi.fn().mockResolvedValue({ ok: true, applied: 1, failed: 0 }),
  confirmProjectPlan: vi.fn().mockResolvedValue({ ok: true, taskCount: 1 }),
  confirmWorkspaceOnboarding: vi.fn().mockResolvedValue({ ok: true }),
  cancelProposal: vi.fn().mockResolvedValue({ ok: true }),
}));

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("Askivo AI Unified Single Response UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it(
    "1. renders general questions in one unified response container with preserved actions",
    () => {
      const onCopy = vi.fn();
      const onToggleSpeak = vi.fn();
      const onFeedback = vi.fn();
      const onRetry = vi.fn();

      const parts: UIMessage["parts"] = [
        {
          type: "text",
          text: "Focus on **NextGen** today — 2 high-priority tasks are due this week.",
        },
      ];

      renderWithQuery(
        <AiUnifiedResponse
          messageId="m-general"
          parts={parts}
          onCopy={onCopy}
          onToggleSpeak={onToggleSpeak}
          onFeedback={onFeedback}
          onRetry={onRetry}
        />,
      );

      expect(screen.getByTestId("ai-unified-response")).toBeInTheDocument();
      expect(screen.getByText(/Focus on/i)).toBeInTheDocument();
      expect(screen.getByText(/NextGen/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /Copy/i }));
      expect(onCopy).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole("button", { name: /Listen/i }));
      expect(onToggleSpeak).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole("button", { name: "Helpful" }));
      expect(onFeedback).toHaveBeenCalledWith("m-general", "up");

      fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
      expect(onRetry).toHaveBeenCalledTimes(1);
    }, 15000);

  it("2. hides search_members tool calls, reasoning blocks, and pre-tool filler", () => {
    const parts = [
      { type: "reasoning", text: "Internal reasoning chain step 1..." },
      { type: "text", text: "Let me search the workspace members for that email..." },
      {
        type: "tool-search_members",
        toolCallId: "tc-1",
        state: "output-available",
        input: { query: "ashk68799@gmail.com" },
        output: {
          matches: [{ id: "u-ashk", name: "Ashk", email: "ashk68799@gmail.com", role: "Frontend Engineer" }],
        },
      },
      {
        type: "text",
        text: "**Ashk** (`ashk68799@gmail.com`) is a Frontend Engineer with Member access.",
      },
    ] as unknown as UIMessage["parts"];

    renderWithQuery(<AiUnifiedResponse messageId="m-search" parts={parts} />);

    expect(screen.queryByText(/search_members/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Internal reasoning chain/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Let me search the workspace members/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Frontend Engineer with Member access/i)).toBeInTheDocument();
  });

  it("3. renders clean compact summary for add_team_member and avoids repetitive prose", () => {
    const parts = [
      {
        type: "tool-add_team_member",
        toolCallId: "tc-add",
        state: "output-available",
        input: { name: "Ashk", email: "ashk68799@gmail.com", role: "Frontend Engineer" },
        output: {
          saved: true,
          member: {
            id: "u-ashk",
            name: "Ashk",
            email: "ashk68799@gmail.com",
            jobTitle: "Frontend Engineer",
            appRole: "Member",
          },
          inviteSent: true,
        },
      },
      {
        type: "text",
        text: "I have successfully added Ashk (ashk68799@gmail.com) as a Frontend Engineer with Member access to your workspace. An invitation email has been sent.",
      },
    ] as unknown as UIMessage["parts"];

    renderWithQuery(<AiUnifiedResponse messageId="m-add-member" parts={parts} />);

    expect(screen.queryByText(/add_team_member/i)).not.toBeInTheDocument();
    expect(screen.getByText("Successfully added")).toBeInTheDocument();
    expect(screen.getByText("Ashk")).toBeInTheDocument();
    expect(screen.getByText("ashk68799@gmail.com")).toBeInTheDocument();
    expect(screen.getByText("Frontend Engineer")).toBeInTheDocument();
    expect(screen.getByText("Member")).toBeInTheDocument();
    expect(screen.getByText(/Invitation email sent/i)).toBeInTheDocument();
    // Long conversational echo should be deduplicated
    expect(screen.queryByText(/I have successfully added Ashk/i)).not.toBeInTheDocument();
  });

  it("4. renders task creation cleanly without create_task tool card and keeps click-to-open", () => {
    const parts = [
      {
        type: "tool-create_task",
        toolCallId: "tc-task",
        state: "output-available",
        input: { title: "Build onboarding form" },
        output: {
          saved: true,
          task: {
            id: "t-1",
            title: "Build onboarding form",
            assigneeId: "u-ashk",
            dueDate: "2026-11-25",
            projectId: "p-nextgen",
          },
        },
      },
      {
        type: "text",
        text: "Task created and assigned to Ashk in NextGen.",
      },
    ] as unknown as UIMessage["parts"];

    renderWithQuery(<AiUnifiedResponse messageId="m-task" parts={parts} />);

    expect(screen.queryByText(/create_task/i)).not.toBeInTheDocument();
    expect(screen.getByText("Task created and assigned to Ashk in NextGen.")).toBeInTheDocument();

    const taskBtn = screen.getByRole("button", { name: /Build onboarding form/i });
    fireEvent.click(taskBtn);
    expect(mockSetOpenTaskId).toHaveBeenCalledWith("t-1");
  });

  it("5. preserves bulk change confirmation buttons while hiding tool execution cards", () => {
    const parts = [
      {
        type: "tool-search_tasks",
        toolCallId: "tc-st",
        state: "output-available",
        input: {},
        output: { tasks: [{ id: "t-1" }] },
      },
      {
        type: "tool-propose_bulk_changes",
        toolCallId: "tc-bulk",
        state: "output-available",
        input: {},
        output: {
          proposalId: "prop-bulk-1",
          changes: [
            {
              taskId: "t-1",
              title: "Homepage UI",
              status: "in_progress",
              assigneeId: "u-ashk",
              unassign: null,
              dueDate: "2026-11-30",
              priority: "high",
            },
          ],
        },
      },
      {
        type: "text",
        text: "Review the proposed reassignment below and confirm to apply.",
      },
    ] as unknown as UIMessage["parts"];

    renderWithQuery(<AiUnifiedResponse messageId="m-bulk" parts={parts} />);

    expect(screen.queryByText(/propose_bulk_changes/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/search_tasks/i)).not.toBeInTheDocument();
    expect(screen.getByText("1 proposed changes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Confirm & save/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Cancel/i })).toBeInTheDocument();
  });

  it("6. hides workload/project lookup tool cards and renders compact markdown table", () => {
    const parts = [
      {
        type: "tool-get_team_workload",
        toolCallId: "tc-wl",
        state: "output-available",
        input: {},
        output: { members: [] },
      },
      {
        type: "tool-list_projects",
        toolCallId: "tc-lp",
        state: "output-available",
        input: {},
        output: [{ id: "p-nextgen", name: "NextGen", progressPct: 60, health: "on_track", overdue: 0 }],
      },
      {
        type: "text",
        text: "### Team Workload\n\n| Member | Role | Open Tasks |\n| --- | --- | --- |\n| Ashk | Frontend Engineer | 1 |\n\n> **Best match:** Ashk has the lowest workload and is available now.",
      },
    ] as unknown as UIMessage["parts"];

    renderWithQuery(<AiUnifiedResponse messageId="m-workload" parts={parts} />);

    expect(screen.queryByText(/get_team_workload/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/list_projects/i)).not.toBeInTheDocument();
    expect(screen.getByText("Team Workload")).toBeInTheDocument();
    expect(screen.getByText("Ashk")).toBeInTheDocument();
    expect(screen.getByText(/Best match:/i)).toBeInTheDocument();
  });

  it("7. renders meeting proposals cleanly with action buttons and no propose_meeting tool card", () => {
    const parts = [
      {
        type: "tool-propose_meeting",
        toolCallId: "tc-meet",
        state: "output-available",
        input: {},
        output: {
          proposalId: "prop-meet-1",
          meeting: {
            title: "Design Sync",
            date: "2026-11-19",
            startTime: "2026-11-19T10:00:00.000Z",
            endTime: "2026-11-19T10:30:00.000Z",
            attendeeIds: ["u-admin", "u-ashk"],
            meetingUrl: "https://meet.jit.si/nexus-design-sync",
          },
        },
      },
      {
        type: "text",
        text: "I prepared the Design Sync meeting proposal below.",
      },
    ] as unknown as UIMessage["parts"];

    renderWithQuery(<AiUnifiedResponse messageId="m-meet" parts={parts} />);

    expect(screen.queryByText(/propose_meeting/i)).not.toBeInTheDocument();
    expect(screen.getByText("Meeting Proposal")).toBeInTheDocument();
    expect(screen.getByText("Design Sync")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Confirm & Schedule/i })).toBeInTheDocument();
  });

  it("8. renders scheduled meeting confirmation cleanly without schedule_meeting tool card", () => {
    const parts = [
      {
        type: "tool-schedule_meeting",
        toolCallId: "tc-sched",
        state: "output-available",
        input: {},
        output: {
          saved: true,
          event: {
            id: "ev-1",
            title: "Sprint Kickoff",
            description: "Weekly planning",
            date: "2026-11-20",
            startTime: "2026-11-20T09:00:00.000Z",
            endTime: "2026-11-20T09:30:00.000Z",
            attendeeIds: ["u-admin"],
            projectId: null,
            location: "Virtual",
            meetingUrl: "https://meet.jit.si/nexus-sprint",
          },
        },
      },
      {
        type: "text",
        text: "Sprint Kickoff is scheduled on your calendar.",
      },
    ] as unknown as UIMessage["parts"];

    renderWithQuery(<AiUnifiedResponse messageId="m-sched" parts={parts} />);

    expect(screen.queryByText(/schedule_meeting/i)).not.toBeInTheDocument();
    expect(screen.getByText("Meeting Scheduled")).toBeInTheDocument();
    expect(screen.getByText("Sprint Kickoff")).toBeInTheDocument();
    expect(screen.getByText("Join Video Call")).toBeInTheDocument();
  });

  it("9. shows human-readable errors and suppresses intermediate retry failures when later succeeded", () => {
    expect(humanizeError("Failed to execute tool: create_task: Invalid due date")).not.toContain(
      "create_task",
    );

    // Unresolved error shows clean alert
    const failedParts = [
      {
        type: "tool-add_team_member",
        toolCallId: "tc-err",
        state: "output-available",
        input: {},
        output: { saved: false, error: "A member with this email already exists." },
      },
    ] as unknown as UIMessage["parts"];

    const { unmount } = renderWithQuery(
      <AiUnifiedResponse messageId="m-err" parts={failedParts} />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "A member with this email already exists.",
    );
    expect(screen.queryByText(/add_team_member/i)).not.toBeInTheDocument();
    unmount();

    // Intermediate failure followed by success in the same turn is suppressed
    const retriedParts = [
      {
        type: "tool-create_task",
        toolCallId: "tc-fail-1",
        state: "output-available",
        input: {},
        output: { saved: false, error: "Invalid project id" },
      },
      {
        type: "tool-create_task",
        toolCallId: "tc-ok-2",
        state: "output-available",
        input: {},
        output: {
          saved: true,
          task: {
            id: "t-2",
            title: "Retry succeeded task",
            assigneeId: "u-ashk",
            dueDate: "2026-11-28",
            projectId: "p-nextgen",
          },
        },
      },
      { type: "text", text: "Created the task successfully." },
    ] as unknown as UIMessage["parts"];

    const extracted = extractUnifiedResponseData(retriedParts);
    expect(extracted.errors).toHaveLength(0);
    expect(extracted.savedTasks).toHaveLength(1);
  });

  it("groups consecutive assistant messages into a single unified turn", () => {
    const msgs: UIMessage[] = [
      { id: "u1", role: "user", parts: [{ type: "text", text: "Hi" }] },
      { id: "a1", role: "assistant", parts: [{ type: "text", text: "Part 1" }] },
      { id: "a2", role: "assistant", parts: [{ type: "text", text: "Part 2" }] },
    ];
    const grouped = groupAssistantMessages(msgs);
    expect(grouped).toHaveLength(2);
    expect(grouped[1]!.role).toBe("assistant");
    expect(grouped[1]!.parts).toHaveLength(2);
  });

  it("normalizes and structures merged roadmaps and multi-day lists cleanly", () => {
    const rawRunOnRoadmap = [
      "📋 Daily Tasks — Deliverables (as subtasks)",
      "Week 1 — Foundation (Days 1–7)",
      "1. Day 1: Finalise brand messaging — Signed doc",
      "2. Day 2: Prepare website content — Drafted copy",
      "Week 2 — Provider Acquisition (Days 8–14) 8. Day 8: Send first 15 outreach — 15 sent 9. Day 9: Send next 15 — 30 contacted 10. Day 10: Hold provider conversations — Notes in tracker",
      "Week 3 — Audience Building (Days 15–21) 15. Day 15: Publish campaign — Posts live 16. Day 16: Introduce founding providers — Profiles shared",
    ].join("\n");

    const normalized = normalizeMarkdownText(rawRunOnRoadmap);

    // Verifies Week milestone headers are elevated to structured headings
    expect(normalized).toContain("### Week 1 — Foundation (Days 1–7)");
    expect(normalized).toContain("### Week 2 — Provider Acquisition (Days 8–14)");
    expect(normalized).toContain("### Week 3 — Audience Building (Days 15–21)");

    // Verifies each inline numbered day is split onto its own line
    expect(normalized).toMatch(/8\. Day 8: Send first 15 outreach — 15 sent\n9\. Day 9:/);
    expect(normalized).toMatch(/9\. Day 9: Send next 15 — 30 contacted\n10\. Day 10:/);
    expect(normalized).toMatch(/15\. Day 15: Publish campaign — Posts live\n16\. Day 16:/);

    // Verifies a blank line is provided before lists starting at Day 8 so CommonMark parses as a list
    expect(normalized).toMatch(/### Week 2 — Provider Acquisition \(Days 8–14\)\n\n8\. Day 8:/);

    // Ordinary prose numbers remain intact
    const prose = "In 2026. Next year we will launch our v2.0 product.";
    expect(normalizeMarkdownText(prose)).toBe(prose);
  });

  it("extracts and renders navigate_to_view tool output as a navigation pill", () => {
    const parts = [
      {
        type: "tool-navigate_to_view",
        toolCallId: "call-nav-1",
        state: "output-available",
        input: { tab: "tasks", label: "My Tasks" },
        output: { navigated: true, tab: "tasks", label: "My Tasks" },
      },
      {
        type: "text",
        text: "Here are your tasks for today.",
      },
    ] as unknown as UIMessage["parts"];

    const data = extractUnifiedResponseData(parts);
    expect(data.navigationAction).toEqual({
      tab: "tasks",
      projectId: null,
      label: "My Tasks",
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <AiUnifiedResponse messageId="msg-nav" parts={parts} />
      </QueryClientProvider>,
    );

    expect(screen.getByText("My Tasks")).toBeDefined();
    expect(screen.getByText(/Switched view to/i)).toBeDefined();
  });

  it("dynamically renders step-by-step execution progress during multi-operation tool execution while streaming", () => {
    const parts = [
      {
        type: "tool-list_projects",
        toolCallId: "call-proj-1",
        state: "output-available",
        input: { name: "DeeYam" },
        output: [{ id: "p-deeyam", name: "DeeYam" }],
      },
      {
        type: "tool-update_project",
        toolCallId: "call-update-logo",
        state: "call",
        input: { projectId: "p-deeyam", name: "DeeYam", useUploadedImage: true },
      },
    ] as unknown as UIMessage["parts"];

    renderWithQuery(
      <AiUnifiedResponse
        messageId="msg-stream-step"
        parts={parts}
        isStreaming={true}
        hasAttachedImage={true}
      />,
    );

    // Active execution steps widget should be visible
    expect(screen.getByTestId("ai-execution-steps-active")).toBeInTheDocument();
    expect(screen.getByText("Workspace Operations in Progress")).toBeInTheDocument();

    // Verify dynamic steps
    expect(screen.getByText("Processing uploaded image")).toBeInTheDocument();
    expect(screen.getByText("Finding DeeYam project")).toBeInTheDocument();
    expect(screen.getByText("Updating DeeYam logo")).toBeInTheDocument();
    expect(screen.getByText("Verifying changes")).toBeInTheDocument();

    // Expand / collapse control
    const collapseBtn = screen.getByRole("button", { name: /Collapse/i });
    fireEvent.click(collapseBtn);
    expect(screen.queryByText("Finding DeeYam project")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Expand/i }));
    expect(screen.getByText("Finding DeeYam project")).toBeInTheDocument();
  });

  it("hides completed steps pill after final response is complete, but shows during loading and errors", () => {
    const parts = [
      {
        type: "tool-list_projects",
        toolCallId: "call-proj-1",
        state: "output-available",
        input: { name: "DeeYam" },
        output: [{ id: "p-deeyam", name: "DeeYam" }],
      },
      {
        type: "tool-update_project",
        toolCallId: "call-update-logo",
        state: "output-available",
        input: { projectId: "p-deeyam", name: "DeeYam", icon: "data:image/png;base64,abc..." },
        output: { saved: true, project: { id: "p-deeyam", name: "DeeYam" } },
      },
      {
        type: "text",
        text: "I've successfully updated the DeeYam project logo.",
      },
    ] as unknown as UIMessage["parts"];

    // 1. During streaming/loading: active checklist is shown
    const { unmount } = renderWithQuery(
      <AiUnifiedResponse
        messageId="msg-loading-steps"
        parts={parts}
        isStreaming={true}
        hasAttachedImage={true}
      />,
    );
    expect(screen.getByTestId("ai-execution-steps-active")).toBeInTheDocument();
    expect(screen.getByText("Workspace Operations in Progress")).toBeInTheDocument();
    unmount();

    // 2. Once finished with no errors: the completed steps pill is completely hidden
    renderWithQuery(
      <AiUnifiedResponse
        messageId="msg-completed-steps"
        parts={parts}
        isStreaming={false}
        hasAttachedImage={true}
      />,
    );

    // Completed summary pill is hidden
    expect(screen.queryByTestId("ai-execution-steps-completed")).not.toBeInTheDocument();
    expect(screen.queryByText(/Completed \d+ steps/i)).not.toBeInTheDocument();

    // Final response prose is displayed cleanly
    expect(
      screen.getByText("I've successfully updated the DeeYam project logo."),
    ).toBeInTheDocument();
  });

  it("normalizes markdown to strip internal database IDs and raw scratchpad tables", () => {
    const raw = `Risks for Next Gen (project: p-647b4e441b)

| Item | Detail (from tool results) | Why it's a risk |
| Overall | status: completed | conflicts |

Summary of top risks
1. Tight early task deadline - t-910827872d - "Develop AI Agent Architecture" assigned to u-e9c62df6 (SREEHARI)`;

    const normalized = normalizeMarkdownText(raw);
    expect(normalized).not.toContain("project: p-647b4e441b");
    expect(normalized).not.toContain("Detail (from tool results)");
    expect(normalized).not.toContain("t-910827872d");
    expect(normalized).not.toContain("u-e9c62df6");
    expect(normalized).toContain("SREEHARI");
    expect(normalized).toContain("Summary of top risks");
  });

  it("handles failed operation with clear error callout and inline retry button", () => {
    const onRetry = vi.fn();
    const parts = [
      {
        type: "tool-update_project",
        toolCallId: "call-err-logo",
        state: "output-error",
        input: { projectId: "p-deeyam" },
        errorText: "Failed to upload logo image to storage bucket.",
      },
    ] as unknown as UIMessage["parts"];

    renderWithQuery(
      <AiUnifiedResponse
        messageId="msg-fail-retry"
        parts={parts}
        isStreaming={false}
        onRetry={onRetry}
      />,
    );

    // Summary reflects failure
    expect(screen.getByText(/1 operation failed/i)).toBeInTheDocument();

    // Error callout contains humanized error and Retry button
    const retryButtons = screen.getAllByRole("button", { name: /Retry/i });
    expect(retryButtons.length).toBeGreaterThanOrEqual(1);

    fireEvent.click(retryButtons[0]!);
    expect(onRetry).toHaveBeenCalled();
  });
});
