import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { parseUserAttachedText, UserMessageBubble } from "@/components/nexus/user-message-bubble";

describe("UserMessageBubble & Document Parsing", () => {
  afterEach(cleanup);

  it("parses normal user prompt without attached documents", () => {
    const raw = "What tasks are assigned to me today?";
    const parsed = parseUserAttachedText(raw);

    expect(parsed.promptText).toBe("What tasks are assigned to me today?");
    expect(parsed.docs).toHaveLength(0);
  });

  it("extracts attached document blocks and separates user prompt from extracted text", () => {
    const raw = `From the attached Deeyam PDF, look specifically at Chapter 12. Create 4 weekly milestones.

[Attached Document: Deeyam_Sweden_Launch_Playbook.pdf]
--- Document Content ---
Chapter 1: Product Vision...
Chapter 12: First 30 Days Launch Roadmap...
(15,000 words of text)
--- End Document ---`;

    const parsed = parseUserAttachedText(raw);

    expect(parsed.promptText).toBe(
      "From the attached Deeyam PDF, look specifically at Chapter 12. Create 4 weekly milestones.",
    );
    expect(parsed.docs).toHaveLength(1);
    expect(parsed.docs[0]?.name).toBe("Deeyam_Sweden_Launch_Playbook.pdf");
    expect(parsed.docs[0]?.text).toContain("Chapter 12: First 30 Days Launch Roadmap");
  });

  it("renders clean prompt and document badge while hiding raw text by default", () => {
    const raw = `Organize my project roadmap:

[Attached Document: Deeyam_Sweden_Launch_Playbook.pdf]
--- Document Content ---
Full 48 pages of sensitive internal marketing and roadmap details
--- End Document ---`;

    render(<UserMessageBubble text={raw} />);

    // Prompt text should be visible
    expect(screen.getByText("Organize my project roadmap:")).toBeInTheDocument();

    // Document chip should be visible
    expect(screen.getByText("Deeyam_Sweden_Launch_Playbook.pdf")).toBeInTheDocument();
    expect(screen.getByText("Attached PDF")).toBeInTheDocument();

    // The raw 48-page content should NOT be rendered in the document
    expect(
      screen.queryByText("Full 48 pages of sensitive internal marketing and roadmap details"),
    ).not.toBeInTheDocument();

    // Toggle button should be present
    const toggleBtn = screen.getByRole("button", { name: /View extracted document text/i });
    expect(toggleBtn).toBeInTheDocument();

    // Expanding disclosure shows text
    fireEvent.click(toggleBtn);
    expect(
      screen.getByText("Full 48 pages of sensitive internal marketing and roadmap details"),
    ).toBeInTheDocument();

    // Collapsing disclosure hides it again
    fireEvent.click(screen.getByRole("button", { name: /Hide extracted text/i }));
    expect(
      screen.queryByText("Full 48 pages of sensitive internal marketing and roadmap details"),
    ).not.toBeInTheDocument();
  });
});
