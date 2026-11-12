import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthSession } from "../lib/auth";
import type { Collection } from "../lib/favorites";
import type { HousingOption } from "../lib/housing";
import {
  addFavorite,
  addToCollection,
  createCollection,
  deleteCollection,
  fetchCollectionItems,
  fetchCollections,
  fetchFavoriteIds,
  fetchFavorites,
  removeFavorite,
  removeFromCollection,
  renameCollection,
} from "./favoritesService";

const session: AuthSession = {
  user: {
    id: "user-1",
    name: "Test User",
    email: "test@example.com",
    created_at: "2026-01-01T00:00:00Z",
  },
  access_token: "secret-token",
  token_type: "Bearer",
  expires_at: "2026-02-01T00:00:00Z",
};

const collection: Collection = {
  id: "col-1",
  name: "Near TAMK",
  created_at: "2026-01-01T00:00:00Z",
  item_count: 1,
};

const option: HousingOption = {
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
  remaining: 220,
};

function mockFetch(body: unknown, status = 200): void {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(body === null ? null : JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
    ),
  );
}

function mockPages(...bodies: unknown[]): void {
  const fn = vi.fn();
  for (const body of bodies) {
    fn.mockResolvedValueOnce(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
  }
  vi.stubGlobal("fetch", fn);
}

const pageOf = (items: HousingOption[], page: number, total: number) => ({
  items,
  page,
  page_size: 100,
  total,
});

describe("favoritesService", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("fetches the list of favorite ids", async () => {
    mockFetch({ housing_ids: ["housing-1", "housing-2"] });

    await expect(fetchFavoriteIds(session)).resolves.toEqual([
      "housing-1",
      "housing-2",
    ]);

    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/favorites/ids");
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer secret-token",
    );
  });

  it("reads every page of saved housing options", async () => {
    const a = { ...option, id: "a" };
    const b = { ...option, id: "b" };
    mockPages(pageOf([a], 1, 2), pageOf([b], 2, 2));

    await expect(fetchFavorites(session)).resolves.toEqual([a, b]);
    expect(vi.mocked(fetch).mock.calls.map((call) => call[0])).toEqual([
      "/api/favorites?page=1&page_size=100",
      "/api/favorites?page=2&page_size=100",
    ]);
  });

  it("makes one request when everything fits in the first page", async () => {
    mockPages(pageOf([option], 1, 1));

    await expect(fetchFavorites(session)).resolves.toEqual([option]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("stops on an empty page even if total is larger", async () => {
    mockPages(pageOf([option], 1, 5), pageOf([], 2, 5));

    await expect(fetchFavorites(session)).resolves.toEqual([option]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("adds a favorite with the housing_id contract", async () => {
    mockFetch(null, 204);

    await addFavorite(session, "housing-1");

    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/favorites");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ housing_id: "housing-1" });
  });

  it("removes a favorite by id", async () => {
    mockFetch(null, 204);

    await removeFavorite(session, "housing-1");

    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/favorites/housing-1");
    expect(init?.method).toBe("DELETE");
  });
});

describe("favoritesService collections", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("fetches collections", async () => {
    mockFetch({ collections: [collection] });

    await expect(fetchCollections(session)).resolves.toEqual([collection]);
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe("/api/collections");
  });

  it("creates a collection with the name contract", async () => {
    mockFetch(collection);

    await expect(createCollection(session, "Near TAMK")).resolves.toEqual(
      collection,
    );

    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/collections");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ name: "Near TAMK" });
  });

  it("renames a collection", async () => {
    mockFetch({ ...collection, name: "Campus" });

    await expect(
      renameCollection(session, "col-1", "Campus"),
    ).resolves.toMatchObject({ name: "Campus" });

    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/collections/col-1");
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(String(init?.body))).toEqual({ name: "Campus" });
  });

  it("deletes a collection", async () => {
    mockFetch(null, 204);

    await deleteCollection(session, "col-1");

    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/collections/col-1");
    expect(init?.method).toBe("DELETE");
  });

  it("fetches a collection's items", async () => {
    mockPages(pageOf([option], 1, 1));

    await expect(fetchCollectionItems(session, "col-1")).resolves.toEqual([
      option,
    ]);
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe(
      "/api/collections/col-1/items?page=1&page_size=100",
    );
  });

  it("adds an item to a collection", async () => {
    mockFetch(null, 204);

    await addToCollection(session, "col-1", "housing-1");

    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/collections/col-1/items");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ housing_id: "housing-1" });
  });

  it("removes an item from a collection", async () => {
    mockFetch(null, 204);

    await removeFromCollection(session, "col-1", "housing-1");

    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/collections/col-1/items/housing-1");
    expect(init?.method).toBe("DELETE");
  });
});
