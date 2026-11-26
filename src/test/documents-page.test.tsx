import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Doc } from "@/lib/types";
import { DocsPage } from "@/routes/_authenticated/documents";

const now = new Date().toISOString();

const makeBaseState = () => ({
  userId: "auth-1",
  meId: "u-admin",
  myRole: "admin" as const,
  roles: {},
  loaded: true,
  crmSetupRequired: false,
  notesSetupRequired: false,
  docsSetupRequired: false,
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
      id: "p-web",
      name: "Website Redesign",
      description: "Marketing site",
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
      description: "Inference",
      ownerId: "u-admin",
      memberIds: ["u-admin"],
      status: "in_progress" as const,
      priority: "high" as const,
      startDate: "2026-10-01",
      deadline: "2026-12-31",
      color: "chart-1",
      milestones: [],
    },
  ],
  tasks: [],
  activity: [],
  notifications: [],
  crmCompanies: [],
  crmContacts: [],
  crmDeals: [],
  crmActivities: [],
  notes: [],
  docs: [
    {
      id: "doc-1",
      title: "Brand guidelines v2",
      projectId: "p-web",
      authorId: "u-admin",
      updatedAt: now,
      docType: "doc" as const,
      category: "Design",
      description: "Typography and palette",
      content: "## Palette\n- Cream sidebar\n- Green accents",
    },
    {
      id: "doc-2",
      title: "Architecture Spec PDF",
      projectId: "p-ai",
      authorId: "u-admin",
      updatedAt: now,
      docType: "file" as const,
      category: "Specs",
      fileName: "arch-spec.pdf",
      filePath: "p-ai/arch-spec.pdf",
      mimeType: "application/pdf",
      fileSize: 204800,
    },
  ] as Doc[],
});

const mocks = vi.hoisted(() => ({
  refresh: vi.fn().mockResolvedValue(undefined),
  uploadDocumentFile: vi.fn(),
  createDocument: vi.fn(),
  updateDocument: vi.fn().mockResolvedValue(true),
  deleteDocument: vi.fn().mockResolvedValue(true),
  getDocumentUrl: vi.fn().mockResolvedValue("https://example.com/signed/arch-spec.pdf"),
  state: {} as ReturnType<typeof makeBaseState>,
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
  };
});

vi.mock("@/components/ai-elements/message", () => ({
  MessageResponse: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="markdown-preview">{children}</div>
  ),
}));

vi.mock("@/lib/store", () => ({
  useStore: () => ({ state: mocks.state, refresh: mocks.refresh }),
  useActions: () => ({
    uploadDocumentFile: mocks.uploadDocumentFile,
    createDocument: mocks.createDocument,
    updateDocument: mocks.updateDocument,
    deleteDocument: mocks.deleteDocument,
    getDocumentUrl: mocks.getDocumentUrl,
  }),
}));

describe("DocsPage", () => {
  beforeEach(() => {
    mocks.state = makeBaseState();
    mocks.uploadDocumentFile.mockReset();
    mocks.createDocument.mockReset();
    mocks.updateDocument.mockClear();
    mocks.deleteDocument.mockClear();
    mocks.getDocumentUrl.mockClear();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders workspace documents with metadata and filters by search", () => {
    render(<DocsPage />);

    expect(screen.getByText("Brand guidelines v2")).toBeTruthy();
    expect(screen.getByText("Architecture Spec PDF")).toBeTruthy();
    expect(screen.getByText("PDF")).toBeTruthy();
    expect(screen.getAllByText("200.0 KB").length).toBeGreaterThan(0);

    const searchInput = screen.getByPlaceholderText(/Search documents/i);
    fireEvent.change(searchInput, { target: { value: "Architecture" } });

    expect(screen.queryByText("Brand guidelines v2")).toBeNull();
    expect(screen.getByText("Architecture Spec PDF")).toBeTruthy();
  });

  it("queues and uploads a file through Upload Documents dialog", async () => {
    const file = new File(["hello pdf"], "q4-contract.pdf", { type: "application/pdf" });
    const uploadedDoc: Doc = {
      id: "doc-uploaded",
      title: "q4-contract",
      projectId: "",
      authorId: "u-admin",
      updatedAt: now,
      docType: "file",
      category: "General",
      fileName: "q4-contract.pdf",
      filePath: "workspace/123-q4-contract.pdf",
      mimeType: "application/pdf",
      fileSize: file.size,
    };
    mocks.uploadDocumentFile.mockResolvedValueOnce(uploadedDoc);

    render(<DocsPage />);

    const input = screen.getByTestId("doc-file-input");
    fireEvent.change(input, { target: { files: [file] } });

    expect(screen.getByText("Upload Documents")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Upload 1 file\(s\)/i }));

    await waitFor(() => {
      expect(mocks.uploadDocumentFile).toHaveBeenCalledWith(
        expect.objectContaining({
          file,
          title: "q4-contract",
          category: "General",
        }),
      );
    });
  });

  it("creates a new written markdown document via New document dialog", async () => {
    const createdDoc: Doc = {
      id: "doc-created",
      title: "Launch Checklist RFC",
      projectId: "",
      authorId: "u-admin",
      updatedAt: now,
      docType: "doc",
      category: "General",
      description: "",
      content: "## Steps\n- Ship",
    };
    mocks.createDocument.mockResolvedValueOnce(createdDoc);

    render(<DocsPage />);

    fireEvent.click(screen.getByRole("button", { name: /New document/i }));

    const titleInput = screen.getByPlaceholderText(/Q4 Architecture RFC/i);
    fireEvent.change(titleInput, { target: { value: "Launch Checklist RFC" } });

    fireEvent.click(screen.getByRole("button", { name: /Create document/i }));

    await waitFor(() => {
      expect(mocks.createDocument).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Launch Checklist RFC",
        }),
      );
    });
  });

  it("shows the non-blocking setup banner when storage/docs schema migration is required", () => {
    mocks.state.docsSetupRequired = true;

    render(<DocsPage />);

    expect(screen.getByText(/Documents Upload & Storage Setup Required/i)).toBeTruthy();
    expect(screen.getByText("Brand guidelines v2")).toBeTruthy();
  });
});
