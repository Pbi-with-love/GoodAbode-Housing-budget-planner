import { describe, expect, it } from "vitest";
import type { HousingOption } from "../lib/housing";
import { affordabilityLabel } from "../lib/affordability";

describe("affordabilityLabel", () => {
  it("describes the backend's exact-budget rule without calling zero an overspend", () => {
    expect(affordabilityLabel({ budget_status: "over", over_by: 0 } as HousingOption))
      .toBe("Exactly matches your housing budget");
  });
  it("does not display an invalid or missing backend difference as money", () => {
    expect(affordabilityLabel({ budget_status: "within" } as HousingOption)).toBe("Budget comparison unavailable");
    expect(affordabilityLabel({ budget_status: "over", over_by: NaN } as HousingOption)).toBe("Budget comparison unavailable");
  });
});
