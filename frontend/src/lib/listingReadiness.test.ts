import { describe, expect, it } from "vitest";
import type { HousingOption } from "./housing";
import { evaluateListingReadiness } from "./listingReadiness";

function makeListing(overrides: Partial<HousingOption> = {}): HousingOption {
  return {
    id: "listing-1",
    location: {
      id: "loc-1",
      address: "Hämeenkatu 1",
      city: "Tampere",
      postal_code: "33100",
      country: "Finland",
      latitude: 61.4978,
      longitude: 23.761,
    },
    name: "Sunny city studio",
    rent: 680,
    utilities: 30,
    internet: 15,
    bedrooms: 1,
    bathrooms: 1,
    size_m2: 32,
    housing_type: "studio",
    description: "Bright studio close to the tram stop.",
    images: [
      {
        id: "img-1",
        urls: {
          thumb: "https://example.com/1-thumb.webp",
          medium: "https://example.com/1-medium.webp",
          large: "https://example.com/1-large.webp",
        },
        width: 1600,
        height: 1200,
        display_order: 0,
      },
    ],
    amenities: [{ id: "am-1", name: "Wi-Fi", key: "wifi", category: "basic" }],
    total: 725,
    budget_status: "within",
    status: "draft",
    deposit: 680,
    available_from: "2027-01-01",
    ...overrides,
  };
}

describe("evaluateListingReadiness", () => {
  it("marks a complete listing Ready 8/8 and publishable", () => {
    const result = evaluateListingReadiness(makeListing());

    expect(result.completed).toBe(8);
    expect(result.total).toBe(8);
    expect(result.isReady).toBe(true);
    expect(result.missing).toEqual([]);
    expect(result.canPublish).toBe(true);
    expect(result.publishBlocker).toBeNull();
    expect(result.checks.map((check) => check.key)).toEqual([
      "photos",
      "description",
      "rent",
      "size_m2",
      "bedrooms",
      "available_from",
      "deposit",
      "amenities",
    ]);
  });

  it("reports Ready 6/8 with named missing items when two non-blocking fields are missing", () => {
    const result = evaluateListingReadiness(
      makeListing({
        available_from: null,
        amenities: [],
      }),
    );

    expect(result.completed).toBe(6);
    expect(result.total).toBe(8);
    expect(result.isReady).toBe(false);
    expect(result.canPublish).toBe(true);
    expect(result.publishBlocker).toBeNull();
    expect(result.missing.map((check) => check.key)).toEqual([
      "available_from",
      "amenities",
    ]);
    expect(result.missing.map((check) => check.label)).toEqual([
      "available from",
      "amenities",
    ]);
  });

  it("blocks publishing when only photos are missing", () => {
    const result = evaluateListingReadiness(makeListing({ images: [] }));

    expect(result.completed).toBe(7);
    expect(result.total).toBe(8);
    expect(result.isReady).toBe(false);
    expect(result.canPublish).toBe(false);
    expect(result.publishBlocker).not.toBeNull();
    expect(result.publishBlocker).toMatch(/photo/i);
    expect(result.missing).toHaveLength(1);
    expect(result.missing[0]).toMatchObject({
      key: "photos",
      label: "photos",
      passed: false,
      blocksPublish: true,
    });
  });

  it("still allows publishing when photos exist even if all 7 other fields are missing", () => {
    const result = evaluateListingReadiness(
      makeListing({
        housing_type: "private_apartment",
        description: null,
        rent: 0,
        size_m2: 0,
        bedrooms: 0,
        available_from: null,
        deposit: null,
        amenities: [],
      }),
    );

    expect(result.completed).toBe(1);
    expect(result.total).toBe(8);
    expect(result.isReady).toBe(false);
    expect(result.canPublish).toBe(true);
    expect(result.publishBlocker).toBeNull();
    expect(result.missing.map((check) => check.key)).toEqual([
      "description",
      "rent",
      "size_m2",
      "bedrooms",
      "available_from",
      "deposit",
      "amenities",
    ]);
    expect(result.missing.every((check) => !check.blocksPublish)).toBe(true);
  });

  it("validates description as non-empty trimmed text", () => {
    expect(
      evaluateListingReadiness(makeListing({ description: "   " })).missing.map(
        (c) => c.key,
      ),
    ).toEqual(["description"]);
    expect(
      evaluateListingReadiness(makeListing({ description: "" })).missing.map(
        (c) => c.key,
      ),
    ).toEqual(["description"]);
    expect(
      evaluateListingReadiness(makeListing({ description: null })).missing.map(
        (c) => c.key,
      ),
    ).toEqual(["description"]);
  });

  it("validates rent, size_m2, and bedrooms as positive finite numbers", () => {
    expect(
      evaluateListingReadiness(makeListing({ rent: 0 })).missing.map((c) => c.key),
    ).toEqual(["rent"]);
    expect(
      evaluateListingReadiness(makeListing({ rent: -50 })).missing.map((c) => c.key),
    ).toEqual(["rent"]);
    expect(
      evaluateListingReadiness(makeListing({ rent: Number.NaN })).missing.map(
        (c) => c.key,
      ),
    ).toEqual(["rent"]);

    expect(
      evaluateListingReadiness(makeListing({ size_m2: 0 })).missing.map(
        (c) => c.key,
      ),
    ).toEqual(["size_m2"]);
    expect(
      evaluateListingReadiness(makeListing({ size_m2: -10 })).missing.map(
        (c) => c.key,
      ),
    ).toEqual(["size_m2"]);

    expect(
      evaluateListingReadiness(
        makeListing({ housing_type: "private_apartment", bedrooms: 0 }),
      ).missing.map((c) => c.key),
    ).toEqual(["bedrooms"]);
    expect(
      evaluateListingReadiness(
        makeListing({ housing_type: "studio", bedrooms: 0 }),
      ).missing,
    ).toEqual([]);
    expect(
      evaluateListingReadiness(makeListing({ bedrooms: -1 })).missing.map(
        (c) => c.key,
      ),
    ).toEqual(["bedrooms"]);
  });

  it("validates available_from as non-empty trimmed text", () => {
    expect(
      evaluateListingReadiness(
        makeListing({ available_from: undefined }),
      ).missing.map((c) => c.key),
    ).toEqual(["available_from"]);
    expect(
      evaluateListingReadiness(
        makeListing({ available_from: "   " }),
      ).missing.map((c) => c.key),
    ).toEqual(["available_from"]);
  });

  it("treats deposit of 0 as set while rejecting null, undefined, negative, and NaN", () => {
    const zeroDeposit = evaluateListingReadiness(makeListing({ deposit: 0 }));
    expect(zeroDeposit.isReady).toBe(true);
    expect(zeroDeposit.missing).toEqual([]);

    expect(
      evaluateListingReadiness(makeListing({ deposit: null })).missing.map(
        (c) => c.key,
      ),
    ).toEqual(["deposit"]);
    expect(
      evaluateListingReadiness(makeListing({ deposit: undefined })).missing.map(
        (c) => c.key,
      ),
    ).toEqual(["deposit"]);
    expect(
      evaluateListingReadiness(makeListing({ deposit: -1 })).missing.map(
        (c) => c.key,
      ),
    ).toEqual(["deposit"]);
    expect(
      evaluateListingReadiness(makeListing({ deposit: Number.NaN })).missing.map(
        (c) => c.key,
      ),
    ).toEqual(["deposit"]);
  });

  it("requires at least one amenity for the amenities check", () => {
    expect(
      evaluateListingReadiness(makeListing({ amenities: [] })).missing.map(
        (c) => c.key,
      ),
    ).toEqual(["amenities"]);
  });
});
