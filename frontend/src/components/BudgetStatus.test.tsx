import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import BudgetStatus from "./BudgetStatus";

describe("BudgetStatus", () => {
  it("renders green text with remaining amount for within status", () => {
    const { container } = render(
      <BudgetStatus status="within" remaining={220} />,
    );
    const el = screen.getByText(/€220\.00 left/);
    expect(el).toBeInTheDocument();
    expect(el.className).toContain("card__budget--within");
  });

  it("renders red text with over_by amount for over status", () => {
    render(<BudgetStatus status="over" over_by={50} />);
    const el = screen.getByText(/€50\.00 over/);
    expect(el).toBeInTheDocument();
    expect(el.className).toContain("card__budget--over");
  });

  it("renders nothing for no_budget status", () => {
    const { container } = render(<BudgetStatus status="no_budget" />);
    expect(container.innerHTML).toBe("");
  });
});
