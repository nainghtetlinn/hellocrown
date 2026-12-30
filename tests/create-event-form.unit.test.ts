import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CreateEventForm } from "@/app/admin/create/create-event-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock("@/app/admin/events/actions", () => ({
  createEventAction: vi.fn(),
}));

describe("CreateEventForm", () => {
  it("renders Basics and Titles sections without voting schedule or datetime inputs", () => {
    const html = renderToStaticMarkup(createElement(CreateEventForm));

    expect(html).toContain("Basics");
    expect(html).toContain("Event name");
    expect(html).toContain("Titles");
    expect(html).toContain("King");
    expect(html).toContain("Add custom");
    expect(html).toContain("Create Event");

    expect(html).not.toContain("Voting schedule");
    expect(html).not.toContain('type="datetime-local"');
    expect(html).not.toContain('name="startsAt"');
    expect(html).not.toContain('name="endsAt"');
    expect(html).not.toContain("Draft");
    expect(html).toContain(">02<");
    expect(html).not.toContain(">03<");
  });
});
