import { describe, expect, it } from "vitest";
import { readOptionPage, readOptions } from "./housing";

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
    };
    expect(readOptions({ options: [listing] })).toEqual([listing]);
  });
});

describe("readOptions images", () => {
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
  const message = "The server returned an invalid housing option.";

  it("accepts an option with one new-shape image", () => {
    const withImage = { ...option, images: [image] };
    expect(readOptions({ options: [withImage] })).toEqual([withImage]);
  });

  it("rejects an image without urls.medium", () => {
    const bad = {
      ...option,
      images: [
        { ...image, urls: { thumb: image.urls.thumb, large: image.urls.large } },
      ],
    };
    expect(() => readOptions({ options: [bad] })).toThrow(message);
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
    expect(() => readOptions({ options: [legacy] })).toThrow(message);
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
      "The server returned an invalid housing option.",
    );
  });
});
