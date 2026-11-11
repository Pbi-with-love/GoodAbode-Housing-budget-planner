import { describe, expect, it } from "vitest";
import { readOptions } from "./housing";

const option = {
  id: "h1",
  location: {
    id: "l1",
    address: "Hämeenkatu 1",
    city: "Tampere",
    postal_code: "33100",
    country: "Finland",
    latitude: 61.4978,
    longitude: 23.761,
  },
  name: "Central studio",
  rent: 600,
  utilities: 20,
  internet: 10,
  bedrooms: 1,
  bathrooms: 1,
  size_m2: 25,
  housing_type: "studio",
  description: null,
  images: [],
  amenities: [],
  total: 630,
  budget_status: "within",
  remaining: 70,
};

describe("readOptions", () => {
  it("accepts an option with budget_status", () => {
    expect(readOptions({ options: [option] })).toEqual([option]);
  });

  it("rejects the legacy status field", () => {
    const legacy: Record<string, unknown> = { ...option };
    delete legacy.budget_status;
    legacy.status = "within";
    expect(() => readOptions({ options: [legacy] })).toThrow(
      "The server returned an invalid housing option.",
    );
  });
});
