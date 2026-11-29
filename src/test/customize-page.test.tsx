import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Route } from "@/routes/_authenticated/customize";

const mocks = vi.hoisted(() => ({
  state: {
    userId: "u-1",
    meId: "m-1",
    myRole: "member" as const,
    loaded: true,
    members: [],
    projects: [],
    tasks: [],
    activity: [],
    notifications: [],
    docs: [],
    crmCompanies: [],
    crmContacts: [],
    crmDeals: [],
    crmActivities: [],
    notes: [],
    events: [],
    roles: {},
    docsSetupRequired: false,
    crmSetupRequired: false,
    notesSetupRequired: false,
    eventsSetupRequired: false,
  },
}));

vi.mock("@/lib/store", () => ({
  useStore: () => ({
    state: mocks.state,
    ui: { aiOpen: false },
  }),
}));

vi.mock("@tanstack/react-router", async () => {
  const actual = await vi.importActual<typeof import("@tanstack/react-router")>("@tanstack/react-router");
  return {
    ...actual,
    Link: ({ children, to, className }: any) => (
      <a href={to} className={className}>
        {children}
      </a>
    ),
    useNavigate: () => vi.fn(),
  };
});

describe("Customize Workspace Page Access & UI", () => {
  beforeEach(() => {
    mocks.state.myRole = "member";
  });

  afterEach(() => {
    cleanup();
  });

  it("strictly blocks non-admin members from accessing Customize Workspace", () => {
    mocks.state.myRole = "member";
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const CustomizeComponent = Route.options.component!;
    render(
      <QueryClientProvider client={qc}>
        <CustomizeComponent />
      </QueryClientProvider>,
    );

    expect(screen.getByText("Access Restricted")).toBeDefined();
    expect(
      screen.getByText(/The Customize Workspace control center is restricted to workspace administrators/i),
    ).toBeDefined();
    expect(screen.getByText("Return to Overview")).toBeDefined();
  });

  it("renders the full control center for administrators", () => {
    mocks.state.myRole = "admin";
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const CustomizeComponent = Route.options.component!;
    render(
      <QueryClientProvider client={qc}>
        <CustomizeComponent />
      </QueryClientProvider>,
    );

    expect(screen.getByText("Customize Workspace")).toBeDefined();
    expect(screen.getByText("Control Center")).toBeDefined();
    expect(screen.getByText("Branding & Appearance")).toBeDefined();
    expect(screen.getByText("Layout")).toBeDefined();
    expect(screen.getByText("Navigation")).toBeDefined();
    expect(screen.getByText("Members & Permissions")).toBeDefined();
    expect(screen.getByText("AI Assistant")).toBeDefined();
    expect(screen.getByText("API Management")).toBeDefined();
    expect(screen.getByText("Live Preview")).toBeDefined();
    expect(screen.getByText("Save changes")).toBeDefined();
  });

  it("renders the global UI & design system controls and logo upload buttons", () => {
    mocks.state.myRole = "admin";
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const CustomizeComponent = Route.options.component!;
    render(
      <QueryClientProvider client={qc}>
        <CustomizeComponent />
      </QueryClientProvider>,
    );

    // Verify Logo & Favicon Upload buttons
    expect(screen.getByText("Upload Logo File")).toBeDefined();
    expect(screen.getByText("Upload Favicon")).toBeDefined();

    // Verify Global UI & Design System Controls Section
    expect(screen.getByText("Workspace Theme Templates")).toBeDefined();
    expect(screen.getByText("Global UI & Design System Controls")).toBeDefined();
    expect(screen.getByText("Sidebar Background Color")).toBeDefined();
    expect(screen.getByText("Main Page Background Color")).toBeDefined();
    expect(screen.getByText("Primary Button Color & Shape")).toBeDefined();
    expect(screen.getByText("Typography & Font System")).toBeDefined();
    expect(screen.getByText("Heading & Primary Font Color")).toBeDefined();
    expect(screen.getByText("Body & Secondary Muted Text Color")).toBeDefined();
    expect(screen.getByText("Cards & Surface Tones")).toBeDefined();
    expect(screen.getByText("Navigation Tabs Style & Colors")).toBeDefined();
    expect(screen.getByText("Active Tab Color (16 Palettes)")).toBeDefined();
    expect(screen.getByText("Tab Bar Container Background")).toBeDefined();
    expect(screen.getByText("Overview & Banner Card Color")).toBeDefined();
    expect(screen.getByText("Primary Action Button")).toBeDefined();
  });
});
