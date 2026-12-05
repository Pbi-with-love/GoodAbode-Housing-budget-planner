import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthSession } from "../lib/auth";
import type { HousingOption } from "../lib/housing";
import type { HousingDraft } from "./housingService";

type HousingService = typeof import("./housingService");

let service: HousingService;

// Each test gets a fresh module so the amenity catalogue cache does not leak
// between cases.
beforeEach(async () => {
  vi.resetModules();
  service = await import("./housingService");
});

afterEach(() => vi.unstubAllGlobals());

const session: AuthSession = {
  access_token: "tok",
  token_type: "Bearer",
  expires_at: "2099-01-01T00:00:00Z",
  user: { id: "u1", name: "S", email: "s@example.com", created_at: "2026-01-01" },
};

const listing: HousingOption = {
  id: "housing-1",
  location: {
    id: "location-1",
    address: "Insinoorinkatu 1",
    city: "Tampere",
    postal_code: "33720",
    country: "Finland",
    latitude: 61.45,
    longitude: 23.86,
  },
  name: "Hervanta apartment",
  rent: 620,
  utilities: 40,
  internet: 20,
  bedrooms: 1,
  bathrooms: 1,
  size_m2: 35,
  housing_type: "studio",
  description: null,
  images: [],
  amenities: [],
  total: 680,
  budget_status: "within",
};

const draft: HousingDraft = {
  location: {
    address: "Insinoorinkatu 1",
    city: "Tampere",
    postal_code: "33720",
    country: "Finland",
    latitude: 61.45,
    longitude: 23.86,
  },
  name: "Hervanta apartment",
  rent: 620,
  utilities: 40,
  internet: 20,
  bedrooms: 1,
  bathrooms: 1,
  size_m2: 35,
  housing_type: "studio",
  amenities: ["Sauna"],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

function page(items: unknown[], total = items.length, pageNo = 1): Response {
  return json({ items, page: pageNo, page_size: 100, total });
}

describe("listing requests", () => {
  it("reads published listings from the v2 endpoint with the bearer token", async () => {
    const fetchMock = vi.fn().mockResolvedValue(page([]));
    vi.stubGlobal("fetch", fetchMock);

    await expect(service.listHousingOptions(session)).resolves.toEqual([]);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/listings?page=1&page_size=100");
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer tok");
  });

  it("keeps anonymous housing browsing available", async () => {
    const fetchMock = vi.fn().mockResolvedValue(page([]));
    vi.stubGlobal("fetch", fetchMock);

    await service.listHousingOptions();

    expect(fetchMock.mock.calls[0]).toHaveLength(1);
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/listings?page=1&page_size=100");
  });

  it("follows the page links until every listing is loaded", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(page([listing, listing], 3, 1))
      .mockResolvedValueOnce(page([listing], 3, 2));
    vi.stubGlobal("fetch", fetchMock);

    await expect(service.listHousingOptions(session)).resolves.toHaveLength(3);
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      "/api/listings?page=1&page_size=100",
      "/api/listings?page=2&page_size=100",
    ]);
  });

  it("creates a draft listing with amenity ids instead of names", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        json([
          { id: "amenity-1", key: "sauna", name: "Sauna", category: "building", icon: null },
        ]),
      )
      .mockResolvedValueOnce(json(listing, 201));
    vi.stubGlobal("fetch", fetchMock);

    await service.createHousingOption(session, draft);

    expect(fetchMock.mock.calls[0]![0]).toBe("/api/amenities");
    const [url, init] = fetchMock.mock.calls[1]!;
    expect(url).toBe("/api/listings");
    expect(init.method).toBe("POST");
    const body = JSON.parse(init.body as string);
    expect(body.amenity_ids).toEqual(["amenity-1"]);
    expect(body).not.toHaveProperty("amenities");
  });

  it("rejects an amenity that is not in the catalogue", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json([]));
    vi.stubGlobal("fetch", fetchMock);

    await expect(service.createHousingOption(session, draft)).rejects.toThrow(
      "Unknown amenity: Sauna.",
    );
  });

  it("patches a listing by id", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(json({ ...listing, name: "Hervanta penthouse" }));
    vi.stubGlobal("fetch", fetchMock);

    // No amenities to resolve, so the catalogue is not fetched again.
    await service.updateHousingOption(session, {
      id: "housing-1",
      ...draft,
      amenities: [],
    });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/listings/housing-1");
    expect(init.method).toBe("PATCH");
    const body = JSON.parse(init.body as string);
    expect(body).not.toHaveProperty("id");
    expect(body.amenity_ids).toEqual([]);
  });

  it("deletes a listing by id", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    await service.deleteHousingOption(session, "housing-1");

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/listings/housing-1");
    expect(init.method).toBe("DELETE");
  });

  it("surfaces the backend error message", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        json({ error: "Listing was not found.", code: "listing_not_found" }, 404),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(service.deleteHousingOption(session, "housing-1")).rejects.toThrow(
      "Listing was not found.",
    );
  });
});

describe("listing lifecycle requests", () => {
  it.each(["publish", "mark-rented", "archive"] as const)(
    "posts %s to the listing's transition endpoint",
    async (action) => {
      const updated: HousingOption = { ...listing, status: "published" };
      const fetchMock = vi.fn().mockResolvedValue(json(updated));
      vi.stubGlobal("fetch", fetchMock);

      await expect(
        service.transitionListing(session, "housing-1", action),
      ).resolves.toEqual(updated);

      const [url, init] = fetchMock.mock.calls[0]!;
      expect(url).toBe(`/api/listings/housing-1/${action}`);
      expect(init.method).toBe("POST");
      expect(new Headers(init.headers).get("Authorization")).toBe("Bearer tok");
    },
  );

  it("surfaces a listing without images as text with its 409 status", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        json(
          { error: "Add at least one image before publishing.", code: "listing_has_no_images" },
          409,
        ),
      ),
    );

    await expect(
      service.transitionListing(session, "housing-1", "publish"),
    ).rejects.toMatchObject({
      message: "Add at least one image before publishing.",
      status: 409,
    });
  });

  it("surfaces an invalid status transition as text with its 409 status", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        json(
          { error: "Listing cannot go from archived to published.", code: "invalid_status_transition" },
          409,
        ),
      ),
    );

    await expect(
      service.transitionListing(session, "housing-1", "publish"),
    ).rejects.toMatchObject({
      message: "Listing cannot go from archived to published.",
      status: 409,
    });
  });

  it("reads the caller's own listings page by page", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(page([listing, listing], 3, 1))
      .mockResolvedValueOnce(page([listing], 3, 2));
    vi.stubGlobal("fetch", fetchMock);

    await expect(service.fetchMyListings(session)).resolves.toHaveLength(3);

    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      "/api/me/listings?page=1&page_size=100",
      "/api/me/listings?page=2&page_size=100",
    ]);
    const [, init] = fetchMock.mock.calls[0]!;
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer tok");
  });

  it("filters the caller's listings by status", async () => {
    const fetchMock = vi.fn().mockResolvedValue(page([], 0));
    vi.stubGlobal("fetch", fetchMock);

    await expect(service.fetchMyListings(session, "draft")).resolves.toEqual([]);

    expect(fetchMock.mock.calls[0]![0]).toBe(
      "/api/me/listings?page=1&page_size=100&status=draft",
    );
  });

  it("keeps the 403 status so the page can fall back to the public search", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(json({ error: "Not a landlord or admin.", code: "forbidden" }, 403)),
    );

    await expect(service.fetchMyListings(session)).rejects.toMatchObject({
      message: "Not a landlord or admin.",
      status: 403,
    });
  });

  it("loads landlord listing interest stats when the endpoint is available", async () => {
    const items = [
      { listing_id: "housing-1", saves: 4, enquiries: 2, unread_enquiries: 1 },
    ];
    const fetchMock = vi.fn().mockResolvedValue(json({ items }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(service.fetchMyListingStats(session)).resolves.toEqual(items);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/me/listings/stats");
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer tok");
  });

  it("returns null when listing stats endpoint returns 404 or fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(json({ error: "Not found" }, 404)),
    );
    await expect(service.fetchMyListingStats(session)).resolves.toBeNull();

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Network error")));
    await expect(service.fetchMyListingStats(session)).resolves.toBeNull();

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ wrong: true })));
    await expect(service.fetchMyListingStats(session)).resolves.toBeNull();
  });
});
