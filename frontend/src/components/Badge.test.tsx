import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Badge from "./Badge";

describe("Badge", () => {
  it("renders housing type badge with dark background class", () => {
    render(<Badge variant="type" label="Studio" />);
    const badge = screen.getByText("Studio");
    expect(badge).toBeInTheDocument();
    expect(badge.className).toContain("badge");
    expect(badge.className).toContain("badge--type");
  });

  it("renders within-budget badge", () => {
    render(<Badge variant="within" label="Within budget" />);
    const badge = screen.getByText("Within budget");
    expect(badge.className).toContain("badge--within");
  });

  it("renders over-budget badge", () => {
    render(<Badge variant="over" label="Over budget" />);
    const badge = screen.getByText("Over budget");
    expect(badge.className).toContain("badge--over");
  });

  it("renders amenity badge", () => {
    render(<Badge variant="amenity" label="Sauna" />);
    const badge = screen.getByText("Sauna");
    expect(badge.className).toContain("badge--amenity");
  });
});
