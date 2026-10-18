import { describe, expect, it } from "vitest";
import {
  emptyHousingForm,
  formFromOption,
  invalidOptionField,
  money,
  readBudget,
  readOptions,
  splitList,
  toHousingPayload,
} from "./housing";
import { makeBudget, makeOption } from "../test/fixtures";

describe("money", () => {
  it("formats euro amounts for a Finnish audience", () => {
    expect(money(1500)).toMatch(/^1\s500,00\s€$/u);
    expect(money(0.5)).toMatch(/^0,50\s€$/u);
  });
});

describe("splitList", () => {
  it("splits on commas and newlines and drops blanks", () => {
    expect(splitList("sauna, balcony\n\ndishwasher,")).toEqual([
      "sauna",
      "balcony",
      "dishwasher",
    ]);
  });
});

describe("toHousingPayload", () => {
  it("sends the full backend shape with optional costs as zero", () => {
    const payload = toHousingPayload({
      ...emptyHousingForm(),
      name: "  Kaleva studio  ",
      address: "Kalevantie 1",
      postal_code: "33100",
      rent: "650",
      size_m2: "35.5",
      amenities: "sauna, balcony",
      images: "https://example.com/a.jpg",
    });

    expect(payload.name).toBe("Kaleva studio");
    expect(payload.utilities).toBe(0);
    expect(payload.internet).toBe(0);
    expect(payload.bedrooms).toBe(0);
    expect(payload.amenities).toEqual(["sauna", "balcony"]);
    expect(payload.images).toEqual(["https://example.com/a.jpg"]);
    expect(payload.location).toMatchObject({
      address: "Kalevantie 1",
      postal_code: "33100",
      city: "Tampere",
      country: "Finland",
    });
  });
});

describe("formFromOption", () => {
  it("prefills every field from a stored option", () => {
    const values = formFromOption(makeOption());

    expect(values.name).toBe("Kaleva studio");
    expect(values.rent).toBe("650");
    expect(values.utilities).toBe("60");
    expect(values.size_m2).toBe("35");
    expect(values.amenities).toBe("sauna");
    expect(values.images).toBe("https://example.com/home.jpg");
    expect(values.latitude).toBe("61.4968");
  });
});

describe("invalidOptionField", () => {
  it("maps backend message prefixes to form fields", () => {
    expect(invalidOptionField("Rent must be greater than 0.")).toBe("rent");
    expect(invalidOptionField("Postal code is required.")).toBe("postal_code");
    expect(invalidOptionField("Size must be greater than 0.")).toBe("size_m2");
    expect(invalidOptionField("Location is required.")).toBeNull();
  });
});

describe("response guards", () => {
  it("reads a stored budget and treats an empty one as null", () => {
    expect(readBudget({ budget: makeBudget() })).toEqual(makeBudget());
    expect(readBudget({ budget: null })).toBeNull();
  });

  it("rejects malformed option envelopes and malformed options", () => {
    expect(readOptions({ options: [makeOption()] })).toHaveLength(1);
    expect(readOptions({ option: makeOption() })).toBeNull();
    expect(readOptions({ options: [{ name: "missing fields" }] })).toBeNull();
  });
});
