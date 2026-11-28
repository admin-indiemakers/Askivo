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
    expect(parsed.images).toHaveLength(0);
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

  it("extracts attached project logo / image and cleans out internal instructions and Base64 data", () => {
    const raw = `i uploaded deeyam project logo here

[Attached Project Logo / Image: WhatsApp Image 2026-11-27 at 3.19.39 PM.jpeg (245 KB)]
Image URL / Data:
data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEBA==
Please use this image URL or data to update the project logo/icon using the update_project tool.`;

    const parsed = parseUserAttachedText(raw);

    expect(parsed.promptText).toBe("i uploaded deeyam project logo here");
    expect(parsed.images).toHaveLength(1);
    expect(parsed.images[0]?.name).toBe("WhatsApp Image 2026-11-27 at 3.19.39 PM.jpeg");
    expect(parsed.images[0]?.size).toBe("245 KB");
    expect(parsed.images[0]?.url).toContain("data:image/jpeg;base64");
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
    expect(screen.getByText("PDF")).toBeInTheDocument();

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

  it("renders small clickable image preview and opens full image lightbox, never rendering base64 data", () => {
    const raw = `i uploaded deeyam project logo here

[Attached Project Logo / Image: deeyam-logo.png]
Image URL / Data:
data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==
Please use this image URL or data to update the project logo/icon using the update_project tool.`;

    render(<UserMessageBubble text={raw} />);

    // 1. Only clean prompt should be rendered as prose
    expect(screen.getByText("i uploaded deeyam project logo here")).toBeInTheDocument();

    // 2. Base64 and tool prompt must NOT appear in DOM
    expect(
      screen.queryByText(/iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ/i),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Please use this image URL or data/i)).not.toBeInTheDocument();

    // 3. Image thumbnail and filename should be visible
    const imgEl = screen.getByAltText("deeyam-logo.png");
    expect(imgEl).toBeInTheDocument();
    expect(screen.getByText("deeyam-logo.png")).toBeInTheDocument();

    // 4. Clicking image thumbnail opens full-size lightbox preview modal
    fireEvent.click(imgEl);
    const dialog = screen.getByRole("dialog", { name: /Image preview/i });
    expect(dialog).toBeInTheDocument();

    // 5. Closing lightbox removes dialog
    const closeBtn = screen.getByRole("button", { name: /Close preview/i });
    fireEvent.click(closeBtn);
    expect(screen.queryByRole("dialog", { name: /Image preview/i })).not.toBeInTheDocument();
  });
});
