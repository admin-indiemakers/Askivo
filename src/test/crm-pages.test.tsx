import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SalesCrmShell } from "@/components/nexus/crm-shell";
import { SalesPipelinePage } from "@/routes/_authenticated/sales.pipeline";
import { SalesCompaniesPage } from "@/routes/_authenticated/sales.companies";
import { SalesContactsPage } from "@/routes/_authenticated/sales.contacts";
import { SalesActivitiesPage } from "@/routes/_authenticated/sales.activities";
import { DEFAULT_WORKSPACE_SETTINGS } from "@/lib/workspace-settings";

vi.mock("@/lib/workspace-settings-hook", () => ({
  useWorkspaceSettings: () => ({
    settings: DEFAULT_WORKSPACE_SETTINGS,
    draftSettings: DEFAULT_WORKSPACE_SETTINGS,
  }),
}));

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  refresh: vi.fn().mockResolvedValue(undefined),
  updateCrmDeal: vi.fn().mockResolvedValue(true),
  updateCrmActivity: vi.fn().mockResolvedValue(true),
  deleteCrmCompany: vi.fn().mockResolvedValue(true),
  deleteCrmContact: vi.fn().mockResolvedValue(true),
  state: {
    meId: "u-admin",
    myRole: "admin" as const,
    roles: {},
    loaded: true,
    crmSetupRequired: false,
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
    ],
    projects: [
      {
        id: "p-termjobs",
        name: "TermJobs",
        description: "Hiring platform",
        ownerId: "u-admin",
        memberIds: ["u-admin"],
        status: "in_progress" as const,
        priority: "high" as const,
        startDate: "2026-10-01",
        deadline: "2026-12-31",
        color: "primary",
        milestones: [],
      },
      {
        id: "p-ai",
        name: "AI Platform",
        description: "Serving",
        ownerId: "u-admin",
        memberIds: ["u-admin"],
        status: "in_progress" as const,
        priority: "urgent" as const,
        startDate: "2026-10-01",
        deadline: "2026-12-31",
        color: "chart-1",
        milestones: [],
      },
    ],
    tasks: [],
    activity: [],
    notifications: [],
    docs: [],
    crmCompanies: [
      {
        id: "c1",
        name: "Alpha Tech",
        industry: "IT Services",
        companySize: "51-200",
        website: "",
        projectId: "p-termjobs",
        ownerId: "u-admin",
        primaryContactId: "cnt1",
        onboardingStatus: "in_progress" as const,
        onboardingProgress: 50,
        onboardingChecklist: [{ id: "s1", title: "Kickoff", done: true }],
        notes: "",
        lastActivityAt: new Date().toISOString(),
        createdBy: "u-admin",
        createdAt: new Date().toISOString(),
      },
      {
        id: "c2",
        name: "Beta AI",
        industry: "AI",
        companySize: "11-50",
        website: "",
        projectId: "p-ai",
        ownerId: "u-admin",
        primaryContactId: "cnt2",
        onboardingStatus: "onboarded" as const,
        onboardingProgress: 100,
        onboardingChecklist: [],
        notes: "",
        lastActivityAt: new Date().toISOString(),
        createdBy: "u-admin",
        createdAt: new Date().toISOString(),
      },
    ],
    crmContacts: [
      {
        id: "cnt1",
        name: "Rahul Mehta",
        companyId: "c1",
        projectId: "p-termjobs",
        designation: "HR Head",
        email: "rahul@alphatech.test",
        phone: "+91 9999999991",
        status: "active" as const,
        ownerId: "u-admin",
        lastContactedAt: new Date().toISOString(),
        notes: "",
        createdBy: "u-admin",
        createdAt: new Date().toISOString(),
      },
      {
        id: "cnt2",
        name: "Priya Menon",
        companyId: "c2",
        projectId: "p-ai",
        designation: "CEO",
        email: "priya@betaai.test",
        phone: "+91 9999999992",
        status: "customer" as const,
        ownerId: "u-admin",
        lastContactedAt: new Date().toISOString(),
        notes: "",
        createdBy: "u-admin",
        createdAt: new Date().toISOString(),
      },
    ],
    crmDeals: [
      {
        id: "deal1",
        title: "Job Platform Integration",
        kind: "deal" as const,
        stage: "new_lead" as const,
        value: 250000,
        currency: "INR",
        companyId: "c1",
        contactId: "cnt1",
        projectId: "p-termjobs",
        assigneeId: "u-admin",
        reporterId: "u-admin",
        followUpDate: "2026-11-15",
        priority: "high" as const,
        source: "Inbound",
        notes: "",
        closedAt: null,
        createdAt: new Date().toISOString(),
      },
      {
        id: "deal2",
        title: "Model Inference Plan",
        kind: "deal" as const,
        stage: "closed_won" as const,
        value: 400000,
        currency: "INR",
        companyId: "c2",
        contactId: "cnt2",
        projectId: "p-ai",
        assigneeId: "u-admin",
        reporterId: "u-admin",
        followUpDate: "2026-11-12",
        priority: "urgent" as const,
        source: "Referral",
        notes: "",
        closedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      },
    ],
    crmActivities: [
      {
        id: "act1",
        type: "call" as const,
        title: "Call with Alpha Tech",
        description: "Discussed pricing",
        projectId: "p-termjobs",
        companyId: "c1",
        contactId: "cnt1",
        dealId: "deal1",
        ownerId: "u-admin",
        activityAt: new Date().toISOString(),
        dueDate: null,
        reminderAt: null,
        isReminder: false,
        completed: false,
        completedAt: null,
        outcome: "",
        createdAt: new Date().toISOString(),
      },
      {
        id: "act2",
        type: "follow_up" as const,
        title: "Follow up with Beta AI",
        description: "Check onboarding",
        projectId: "p-ai",
        companyId: "c2",
        contactId: "cnt2",
        dealId: "deal2",
        ownerId: "u-admin",
        activityAt: new Date().toISOString(),
        dueDate: new Date().toISOString(),
        reminderAt: new Date().toISOString(),
        isReminder: true,
        completed: false,
        completedAt: null,
        outcome: "",
        createdAt: new Date().toISOString(),
      },
    ],
  },
}));

vi.mock("@tanstack/react-router", async () => {
  const actual =
    await vi.importActual<typeof import("@tanstack/react-router")>("@tanstack/react-router");
  return {
    ...actual,
    Link: ({
      children,
      to,
      className,
    }: {
      children: React.ReactNode;
      to: string;
      className?: string;
    }) => (
      <a href={to} className={className}>
        {children}
      </a>
    ),
    useNavigate: () => mocks.navigate,
    useRouterState: () => "/sales/pipeline",
  };
});

vi.mock("@/lib/store", () => ({
  uid: (p: string) => `${p}-test`,
  useStore: () => ({ state: mocks.state, refresh: mocks.refresh }),
  useActions: () => ({
    addCrmCompany: vi.fn(),
    updateCrmCompany: vi.fn(),
    deleteCrmCompany: mocks.deleteCrmCompany,
    addCrmContact: vi.fn(),
    updateCrmContact: vi.fn(),
    deleteCrmContact: mocks.deleteCrmContact,
    addCrmDeal: vi.fn(),
    updateCrmDeal: mocks.updateCrmDeal,
    deleteCrmDeal: vi.fn(),
    addCrmActivity: vi.fn(),
    updateCrmActivity: mocks.updateCrmActivity,
    deleteCrmActivity: vi.fn(),
  }),
}));

vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PieChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Pie: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Cell: () => null,
  Tooltip: () => null,
}));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.crmSetupRequired = false;
});

function renderInShell(projectId: string, ui: React.ReactNode) {
  return render(
    <SalesCrmShell projectId={projectId} range="30d">
      {ui}
    </SalesCrmShell>,
  );
}

describe("Sales CRM pages", () => {
  it("renders Pipeline board scoped by project and supports search, List view toggle & Sales Overview", () => {
    renderInShell("p-termjobs", <SalesPipelinePage />);
    expect(screen.getByText("Sales Overview")).toBeInTheDocument();
    expect(screen.getByText("Job Platform Integration")).toBeInTheDocument();
    expect(screen.queryByText("Model Inference Plan")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("List view"));
    expect(screen.getByRole("table")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Board view"));

    fireEvent.click(screen.getByText("Job Platform Integration"));
    expect(screen.getByText("Pipeline Stage")).toBeInTheDocument();
    expect(screen.getByText("Open TermJobs")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });

    fireEvent.change(screen.getByLabelText("Search deals"), {
      target: { value: "nonexistent" },
    });
    expect(screen.queryByText("Job Platform Integration")).not.toBeInTheDocument();
  });

  it("renders Companies directory, filters by search, and supports Grid view toggle", () => {
    renderInShell("all", <SalesCompaniesPage />);
    expect(screen.getByText("Alpha Tech")).toBeInTheDocument();
    expect(screen.getByText("Beta AI")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Search companies"), { target: { value: "Alpha" } });
    expect(screen.getByText("Alpha Tech")).toBeInTheDocument();
    expect(screen.queryByText("Beta AI")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Grid view"));
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByText("Onboarding")).toBeInTheDocument();
    expect(screen.getAllByText("50%").length).toBeGreaterThanOrEqual(1);
  });

  it("renders Contacts directory scoped by project and filters by search", () => {
    renderInShell("p-ai", <SalesContactsPage />);
    expect(screen.getByText("Priya Menon")).toBeInTheDocument();
    expect(screen.queryByText("Rahul Mehta")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Search contacts"), { target: { value: "priya@" } });
    expect(screen.getByText("Priya Menon")).toBeInTheDocument();
  });

  it("renders Activities timeline and allows completing a reminder", () => {
    renderInShell("all", <SalesActivitiesPage />);
    expect(screen.getByText("Call with Alpha Tech")).toBeInTheDocument();
    expect(screen.getAllByText("Follow up with Beta AI").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByLabelText("Reminder Follow up with Beta AI"));
    expect(mocks.updateCrmActivity).toHaveBeenCalledWith("act2", { completed: true });
  });

  it("shows non-blocking setup banner when CRM tables are missing", () => {
    mocks.state.crmSetupRequired = true;
    renderInShell("all", <SalesPipelinePage />);
    expect(screen.getByText("Sales CRM database setup required")).toBeInTheDocument();
  });
});
