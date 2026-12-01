import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import type { ReactNode } from "react";

const mockState = {
  loaded: true,
  meId: "m-admin",
  myRole: "admin" as "admin" | "manager" | "member",
  platformRole: null as "super_admin" | "support_admin" | null,
  accountStatus: "active" as "active" | "suspended",
  workspaceId: "ws-default",
  workspaces: [],
  activeWorkspace: null,
  projects: [],
  tasks: [],
  members: [],
  notifications: [],
  multiTenantSetupRequired: false,
};

vi.mock("@/lib/store", () => ({
  useStore: () => ({
    state: mockState,
    ui: {
      aiOpen: false,
      setAiOpen: vi.fn(),
      mobileNav: false,
      setMobileNav: vi.fn(),
      sidebarOpen: true,
      setSidebarOpen: vi.fn(),
    },
    refresh: vi.fn(),
  }),
  StoreProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: { component: any }) => ({ ...opts, useParams: () => ({}), useSearch: () => ({}) }),
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
  Outlet: () => <div data-testid="sa-outlet">Super Admin Content</div>,
  useNavigate: () => vi.fn(),
  useRouterState: ({ select }: { select: (s: any) => any }) =>
    select({ location: { pathname: "/super-admin" } }),
}));

vi.mock("@tanstack/react-start", () => {
  const middlewareChain = {
    middleware: () => middlewareChain,
    validator: () => middlewareChain,
    handler: () => vi.fn(),
    server: () => vi.fn(),
  };
  return {
    createMiddleware: () => ({ server: () => vi.fn() }),
    createServerFn: () => middlewareChain,
    useServerFn: (fn: unknown) => fn,
  };
});

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ cancelQueries: vi.fn(), clear: vi.fn(), invalidateQueries: vi.fn() }),
  useQuery: ({ queryKey }: { queryKey: unknown[] }) => {
    const key = queryKey?.[0];
    if (key === "sa-overview") {
      return {
        isLoading: false,
        error: null,
        data: {
          stats: {
            totalWorkspaces: 2,
            activeWorkspaces: 2,
            trialWorkspaces: 0,
            suspendedWorkspaces: 0,
            archivedWorkspaces: 0,
            totalUsers: 5,
            activeUsers: 5,
            suspendedUsers: 0,
            activeSubscriptions: 2,
            expiredSubscriptions: 0,
            aiRequests30d: 42,
            aiTokens30d: 18500,
            aiErrors30d: 0,
            aiCostCents30d: 120,
            pendingInvitationsCount: 1,
            openSupportTicketsCount: 1,
            securityAlertsCount: 0,
          },
          recentWorkspaces: [
            {
              workspace: {
                id: "ws-asimovs",
                companyName: "Asimovs Robotics",
                slug: "asimovs",
                status: "active",
                planId: "pro",
                createdAt: "2026-11-30T00:00:00Z",
              },
              planName: "Pro",
              memberCount: 4,
              projectCount: 3,
              aiRequests: 42,
            },
          ],
          suspendedWorkspaces: [],
          companiesApproachingLimits: [],
          aiByProvider: [],
          pendingInvitations: [],
          supportTickets: [],
          securityAlerts: [],
          recentAuditLogs: [],
        },
      };
    }
    if (key === "sa-plans") {
      return {
        isLoading: false,
        error: null,
        data: [
          {
            id: "pro",
            name: "Pro",
            slug: "pro",
            description: "Growth tier",
            monthly_price_cents: 4900,
            annual_price_cents: 49000,
            is_active: true,
            is_default: false,
            sort_order: 30,
            max_members: 50,
            max_projects: 40,
            max_storage_mb: 10000,
            monthly_ai_requests: 5000,
            monthly_ai_tokens: 5000000,
            ai_spend_limit_cents: 10000,
            entitlements: { salesCrm: true, testing: true },
          },
        ],
      };
    }
    return { data: undefined, isLoading: false, error: null };
  },
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { signOut: vi.fn(), getSession: vi.fn() } },
}));

vi.mock("@/components/nexus/ai-panel", () => ({
  AiPanel: ({ surface }: { surface?: string }) => (
    <div data-testid="ai-panel-mock" data-surface={surface} />
  ),
}));

import { Route as SuperAdminRoute } from "@/routes/_authenticated/super-admin/route";
import { Route as SuperAdminOverviewRoute } from "@/routes/_authenticated/super-admin/index";
import { Route as SuperAdminPlansRoute } from "@/routes/_authenticated/super-admin/plans";

describe("Super Admin authorization & core pages", () => {
  beforeEach(() => {
    mockState.loaded = true;
    mockState.myRole = "admin";
    mockState.platformRole = null;
  });

  it("blocks a Company Admin who does not hold Super Admin privileges", () => {
    const Comp = (SuperAdminRoute as any).component;
    render(<Comp />);
    expect(screen.getByText(/Super Admin Access Required/i)).toBeTruthy();
    expect(screen.queryByTestId("sa-outlet")).toBeNull();
  });

  it("allows an authorized Platform Super Admin and renders Super Admin branding", () => {
    mockState.platformRole = "super_admin";
    const Comp = (SuperAdminRoute as any).component;
    render(<Comp />);
    expect(screen.queryByText(/Super Admin Access Required/i)).toBeNull();
    expect(screen.getByTestId("sa-outlet")).toBeTruthy();
    expect(screen.getByText("Platform Control Center")).toBeTruthy();
  });

  it("renders Platform Overview with live multi-tenant workspace stats", () => {
    mockState.platformRole = "super_admin";
    const Comp = (SuperAdminOverviewRoute as any).component;
    render(<Comp />);
    expect(screen.getByText("Platform Overview")).toBeTruthy();
    expect(screen.getByText("Asimovs Robotics")).toBeTruthy();
    expect(screen.getByText("Total Workspaces")).toBeTruthy();
  });

  it("renders SaaS Plans & Entitlements management page", () => {
    mockState.platformRole = "super_admin";
    const Comp = (SuperAdminPlansRoute as any).component;
    render(<Comp />);
    expect(screen.getByText("Plans & Features")).toBeTruthy();
    expect(screen.getByText("Growth tier")).toBeTruthy();
  });
});
