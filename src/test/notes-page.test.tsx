import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Note } from "@/lib/types";
import { NotesPage } from "@/routes/_authenticated/notes";

const now = new Date().toISOString();

const makeBaseState = () => ({
  userId: "auth-1",
  meId: "u-admin",
  myRole: "admin" as const,
  roles: {},
  loaded: true,
  crmSetupRequired: false,
  notesSetupRequired: false,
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
      id: "u-dev",
      name: "Sam Rivera",
      role: "Engineer",
      initials: "SR",
      color: "chart-2",
      availability: "available" as const,
      userId: "auth-2",
      email: "sam@nexus.test",
    },
  ],
  projects: [
    {
      id: "p-ai",
      name: "AI Platform",
      description: "Inference",
      ownerId: "u-admin",
      memberIds: ["u-admin", "u-dev"],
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
  crmCompanies: [],
  crmContacts: [],
  crmDeals: [],
  crmActivities: [],
  notes: [
    {
      id: "note-1",
      userId: "auth-1",
      title: "Alex Private Roadmap",
      content: "## Sprint Notes\n- [ ] Ship Notes page\n- [x] Verify RLS",
      folder: "Work",
      tags: ["roadmap", "sprint"],
      color: "green" as const,
      pinned: true,
      archived: false,
      projectId: "p-ai",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "note-2",
      userId: "auth-1",
      title: "Weekend Errands",
      content: "Pick up coffee beans",
      folder: "Personal",
      tags: ["errands"],
      color: "amber" as const,
      pinned: false,
      archived: false,
      projectId: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "note-other",
      userId: "auth-2",
      title: "Sam Secret Draft",
      content: "Only Sam should ever see this note",
      folder: "Personal",
      tags: ["private"],
      color: "slate" as const,
      pinned: true,
      archived: false,
      projectId: null,
      createdAt: now,
      updatedAt: now,
    },
  ] as Note[],
});

const mocks = vi.hoisted(() => ({
  refresh: vi.fn().mockResolvedValue(undefined),
  addNote: vi.fn(),
  updateNote: vi.fn().mockResolvedValue(true),
  deleteNote: vi.fn().mockResolvedValue(true),
  state: {} as ReturnType<typeof makeBaseState>,
}));

vi.mock("@/components/ai-elements/message", () => ({
  MessageResponse: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="markdown-preview">{children}</div>
  ),
}));

vi.mock("@/lib/store", () => ({
  useStore: () => ({ state: mocks.state, refresh: mocks.refresh }),
  useActions: () => ({
    addNote: mocks.addNote,
    updateNote: mocks.updateNote,
    deleteNote: mocks.deleteNote,
  }),
}));

describe("NotesPage", () => {
  beforeEach(() => {
    mocks.state = makeBaseState();
    mocks.addNote.mockReset();
    mocks.updateNote.mockClear();
    mocks.deleteNote.mockClear();
    mocks.refresh.mockClear();
  });

  afterEach(() => {
    cleanup();
  });

  it("isolates notes to the signed-in profile and hides other users' notes", () => {
    render(<NotesPage />);

    expect(screen.getByText("Private to Alex Morgan")).toBeTruthy();
    expect(screen.getAllByText("Alex Private Roadmap").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Weekend Errands").length).toBeGreaterThan(0);
    expect(screen.queryByText("Sam Secret Draft")).toBeNull();
  });

  it("creates a new private note via New Note button", async () => {
    const created: Note = {
      id: "note-new",
      userId: "auth-1",
      title: "Untitled note",
      content: "",
      folder: "Personal",
      tags: [],
      color: "slate",
      pinned: false,
      archived: false,
      projectId: null,
      createdAt: now,
      updatedAt: now,
    };
    mocks.addNote.mockResolvedValueOnce(created);

    render(<NotesPage />);

    fireEvent.click(screen.getByRole("button", { name: /New Note/i }));

    await waitFor(() => {
      expect(mocks.addNote).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Untitled note",
          folder: "Personal",
          archived: false,
        }),
      );
    });
  });

  it("filters notes by search query and toggles pin + checklist persistence", async () => {
    render(<NotesPage />);

    const searchInput = screen.getByPlaceholderText(/Search title, markdown/i);
    fireEvent.change(searchInput, { target: { value: "coffee" } });

    expect(screen.queryByText("Alex Private Roadmap")).toBeNull();
    expect(screen.getAllByText("Weekend Errands").length).toBeGreaterThan(0);

    fireEvent.change(searchInput, { target: { value: "" } });
    fireEvent.click(screen.getAllByText("Alex Private Roadmap")[0]!);

    const checkboxes = screen.getAllByRole("checkbox");
    expect(checkboxes.length).toBe(2);
    fireEvent.click(checkboxes[0]!);

    await waitFor(() => {
      expect(mocks.updateNote).toHaveBeenCalledWith(
        "note-1",
        expect.objectContaining({
          content: expect.stringContaining("- [x] Ship Notes page"),
        }),
      );
    });

    const saveBtn = screen.getByRole("button", { name: /^Save$/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(mocks.updateNote).toHaveBeenCalledWith(
        "note-1",
        expect.objectContaining({ title: "Alex Private Roadmap" }),
      );
    });
  });

  it("shows the non-blocking setup banner when public.notes table is not created yet", () => {
    mocks.state.notesSetupRequired = true;
    mocks.state.notes = [];

    render(<NotesPage />);

    expect(screen.getByText("Personal Notes Table Setup Required")).toBeTruthy();
    expect(screen.getByRole("button", { name: /New Note/i })).toHaveProperty("disabled", true);
  });
});
