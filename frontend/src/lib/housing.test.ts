import { describe, expect, it } from "vitest";
import { readListing, readOptionPage } from "./housing";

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

function pageWith(items: unknown[]) {
  return { items, page: 1, page_size: 100, total: items.length };
}

const invalidOption = "The server returned an invalid housing option.";

describe("readListing", () => {
  it("accepts an option with budget_status", () => {
    expect(readListing(option)).toEqual(option);
  });

  it("rejects the legacy status field", () => {
    const legacy: Record<string, unknown> = { ...option };
    delete legacy.budget_status;
    legacy.status = "within";
    expect(readListing(legacy)).toBeNull();
  });

  it("accepts the listing lifecycle and owner fields", () => {
    const listing = {
      ...option,
      status: "published",
      owner: { id: "u1", name: "Aino", avatar_url: null, listing_count: 1 },
      deposit: 650,
      available_from: "2027-01-01",
      published_at: "2026-01-03T00:00:00.000Z",
      created_at: "2026-01-02T03:04:05.000Z",
      updated_at: "2026-01-02T03:04:05.000Z",
      cost_per_m2: 25.2,
    };
    expect(readListing(listing)).toEqual(listing);
  });

  it("rejects an unknown lifecycle status", () => {
    expect(readListing({ ...option, status: "sold" })).toBeNull();
  });

  it("accepts a commute estimate", () => {
    const listing = {
      ...option,
      commute: {
        destination: {
          id: "tuni",
          institution: "Tampere University",
          campus: "Hervanta",
          display_name: "Hervanta campus",
          address: "Korkeakoulunkatu 1",
          latitude: 61.449,
          longitude: 23.856,
        },
        distance_km: 2.1,
        walking_minutes: 26,
        cycling_minutes: 9,
        transit_minutes: 12,
        driving_minutes: 9,
      },
    };
    expect(readListing(listing)).toEqual(listing);
  });
});

describe("readListing images", () => {
  const image = {
    id: "image-1",
    urls: {
      thumb: "https://example.com/1-thumb.webp",
      medium: "https://example.com/1-medium.webp",
      large: "https://example.com/1-large.webp",
    },
    width: 1920,
    height: 1080,
    display_order: 0,
  };

  it("accepts an option with one new-shape image", () => {
    const withImage = { ...option, images: [image] };
    expect(readListing(withImage)).toEqual(withImage);
  });

  it("rejects an image without urls.medium", () => {
    const bad = {
      ...option,
      images: [
        { ...image, urls: { thumb: image.urls.thumb, large: image.urls.large } },
      ],
    };
    expect(() => readOptionPage(pageWith([bad]))).toThrow(invalidOption);
  });

  it("rejects the legacy image_url-only shape", () => {
    const legacy = {
      ...option,
      images: [
        {
          id: "image-1",
          housing_id: "h1",
          image_url: "https://example.com/1.jpg",
          display_order: 0,
        },
      ],
    };
    expect(() => readOptionPage(pageWith([legacy]))).toThrow(invalidOption);
  });
});

describe("readOptionPage", () => {
  const pageBody = { items: [option], page: 1, page_size: 100, total: 1 };

  it("accepts a page of options", () => {
    expect(readOptionPage(pageBody)).toEqual(pageBody);
  });

  it("rejects the old options shape and non-numeric totals", () => {
    const message = "The server returned an invalid housing options response.";
    expect(() => readOptionPage({ options: [option] })).toThrow(message);
    expect(() => readOptionPage({ ...pageBody, total: "1" })).toThrow(message);
  });

  it("rejects an invalid item", () => {
    const bad: Record<string, unknown> = { ...option };
    delete bad.budget_status;
    expect(() => readOptionPage({ ...pageBody, items: [bad] })).toThrow(
      invalidOption,
    );
  });
});
