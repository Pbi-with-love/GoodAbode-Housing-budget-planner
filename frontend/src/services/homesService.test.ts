import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthSession } from "../lib/auth";
import type { HousingOption } from "../lib/housing";
import {
  BROWSE_SORTS,
  HOMES_PAGE_LIMIT,
  buildBrowseUrl,
  fetchHomes,
  isInvalidCursorError,
  readBrowsePage,
} from "./homesService";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const session: AuthSession = {
  access_token: "tok-123",
  token_type: "Bearer",
  expires_at: "2099-01-01T00:00:00Z",
  user: {
    id: "u1",
    name: "Ada",
    email: "ada@example.com",
    created_at: "2026-01-01T00:00:00Z",
  },
};

const listing: HousingOption = {
  id: "housing-1",
  location: {
    id: "location-1",
    address: "Hämeenkatu 12",
    city: "Tampere",
    postal_code: "33100",
    country: "Finland",
    latitude: 61.498,
    longitude: 23.761,
  },
  name: "Hämeenkatu 12 B",
  rent: 890,
  utilities: 150,
  internet: 75,
  bedrooms: 0,
  bathrooms: 1,
  size_m2: 32,
  housing_type: "studio",
  description: null,
  images: [],
  amenities: [],
  total: 1115,
  budget_status: "within",
  owner: {
    id: "owner-1",
    name: "Maria K.",
    avatar_url: null,
    listing_count: 2,
  },
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function parseUrl(url: string): URL {
  return new URL(url, "http://localhost");
}

describe("buildBrowseUrl", () => {
  it("defaults to limit=24 with no optional params", () => {
    expect(HOMES_PAGE_LIMIT).toBe(24);
    expect(BROWSE_SORTS).toEqual(["newest", "price_asc", "price_desc", "size_desc"]);

    const url = buildBrowseUrl({});
    const parsed = parseUrl(url);

    expect(parsed.pathname).toBe("/api/listings/browse");
    expect(parsed.searchParams.get("limit")).toBe("24");
    expect([...parsed.searchParams.keys()]).toEqual(["limit"]);
  });

  it("includes sort, multi-value housing_type, available_by, within_budget, and custom limit", () => {
    const url = buildBrowseUrl(
      {
        sort: "price_asc",
        housingTypes: ["studio", "shared_apartment"],
        availableBy: " 2026-12-05 ",
        withinBudget: true,
      },
      { limit: 12, cursor: "eyJ0eXBlIjoibmV3ZXN0In0" },
    );
    const parsed = parseUrl(url);

    expect(parsed.pathname).toBe("/api/listings/browse");
    expect(parsed.searchParams.get("limit")).toBe("12");
    expect(parsed.searchParams.get("sort")).toBe("price_asc");
    expect(parsed.searchParams.get("housing_type")).toBe("studio,shared_apartment");
    expect(parsed.searchParams.get("available_by")).toBe("2026-12-05");
    expect(parsed.searchParams.get("within_budget")).toBe("true");
    expect(parsed.searchParams.get("cursor")).toBe("eyJ0eXBlIjoibmV3ZXN0In0");
  });

  it("omits empty filters and omits cursor when null, undefined, empty, or whitespace", () => {
    const cases: Array<string | null | undefined> = [undefined, null, "", "   "];

    for (const cursor of cases) {
      const url = buildBrowseUrl(
        {
          housingTypes: [],
          availableBy: "   ",
          withinBudget: false,
        },
        { cursor },
      );
      const parsed = parseUrl(url);

      expect(parsed.searchParams.has("cursor")).toBe(false);
      expect(parsed.searchParams.has("housing_type")).toBe(false);
      expect(parsed.searchParams.has("available_by")).toBe(false);
      expect(parsed.searchParams.has("within_budget")).toBe(false);
      expect(parsed.searchParams.get("limit")).toBe("24");
    }
  });
});

describe("readBrowsePage", () => {
  it("accepts a valid browse page with a string next_cursor", () => {
    const payload = {
      items: [listing],
      next_cursor: "eyJ2IjoxfQ",
      total: 128,
    };

    expect(readBrowsePage(payload)).toEqual(payload);
  });

  it("accepts a valid last page with null next_cursor and zero total", () => {
    const payload = {
      items: [],
      next_cursor: null,
      total: 0,
    };

    expect(readBrowsePage(payload)).toEqual(payload);
  });

  it.each([
    ["null payload", null],
    ["primitive payload", "not-an-object"],
    ["array payload", []],
    ["non-array items", { items: "nope", next_cursor: null, total: 0 }],
    ["invalid HousingOption item", { items: [{ id: "bad" }], next_cursor: null, total: 1 }],
    ["empty string next_cursor", { items: [], next_cursor: "", total: 0 }],
    ["whitespace next_cursor", { items: [], next_cursor: "   ", total: 0 }],
    ["numeric next_cursor", { items: [], next_cursor: 123, total: 0 }],
    ["missing next_cursor", { items: [], total: 0 }],
    ["missing total", { items: [], next_cursor: null }],
    ["negative total", { items: [], next_cursor: null, total: -1 }],
    ["NaN total", { items: [], next_cursor: null, total: Number.NaN }],
    ["Infinity total", { items: [], next_cursor: null, total: Number.POSITIVE_INFINITY }],
    ["string total", { items: [], next_cursor: null, total: "10" }],
  ])("throws on malformed payload: %s", (_label, badPayload) => {
    expect(() => readBrowsePage(badPayload)).toThrow(
      "The server returned an invalid homes response.",
    );
  });
});

describe("isInvalidCursorError", () => {
  it("returns true for a 400 error matching invalid cursor", () => {
    const err = Object.assign(new Error("Invalid cursor."), { status: 400 });
    const lowerErr = Object.assign(new Error("invalid cursor format"), { status: 400 });

    expect(isInvalidCursorError(err)).toBe(true);
    expect(isInvalidCursorError(lowerErr)).toBe(true);
  });

  it("returns false for other statuses, other messages, or non-Error values", () => {
    expect(
      isInvalidCursorError(Object.assign(new Error("Invalid cursor."), { status: 500 })),
    ).toBe(false);
    expect(
      isInvalidCursorError(
        Object.assign(new Error("Limit must be a whole number from 1 to 48."), { status: 400 }),
      ),
    ).toBe(false);
    expect(isInvalidCursorError(new Error("Invalid cursor."))).toBe(false);
    expect(isInvalidCursorError({ status: 400, message: "Invalid cursor." })).toBe(false);
    expect(isInvalidCursorError("Invalid cursor.")).toBe(false);
    expect(isInvalidCursorError(null)).toBe(false);
  });
});

describe("fetchHomes", () => {
  it("uses authenticatedFetch (Authorization Bearer header) when session is passed", async () => {
    const page = { items: [listing], next_cursor: "cur-2", total: 25 };
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(page));
    vi.stubGlobal("fetch", fetchMock);

    const controller = new AbortController();
    const result = await fetchHomes(
      { sort: "price_desc", withinBudget: true },
      { session, cursor: "cur-1", signal: controller.signal },
    );

    expect(result).toEqual(page);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const parsed = parseUrl(url);
    expect(parsed.pathname).toBe("/api/listings/browse");
    expect(parsed.searchParams.get("limit")).toBe("24");
    expect(parsed.searchParams.get("sort")).toBe("price_desc");
    expect(parsed.searchParams.get("within_budget")).toBe("true");
    expect(parsed.searchParams.get("cursor")).toBe("cur-1");
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer tok-123");
    expect(init.signal).toBe(controller.signal);
  });

  it("uses plain fetch without Authorization header when session is omitted or null", async () => {
    const page = { items: [listing], next_cursor: null, total: 1 };
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(page));
    vi.stubGlobal("fetch", fetchMock);

    const controller = new AbortController();
    const result = await fetchHomes(
      { housingTypes: ["studio"] },
      { session: null, signal: controller.signal },
    );

    expect(result).toEqual(page);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(parseUrl(url).searchParams.get("housing_type")).toBe("studio");
    expect(init.headers).toBeUndefined();
    expect(init.signal).toBe(controller.signal);
  });

  it("throws a HomesRequestError with status and API error message on non-OK responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ error: "Invalid cursor." }, 400)),
    );

    let caught: unknown;
    try {
      await fetchHomes({}, { cursor: "stale" });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(Error);
    expect(caught).toMatchObject({
      message: "Invalid cursor.",
      status: 400,
    });
    expect(isInvalidCursorError(caught)).toBe(true);
  });

  it("falls back to default error message when error body is not JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("Gateway Error", { status: 502 })),
    );

    await expect(fetchHomes({})).rejects.toMatchObject({
      message: "That did not work. Please try again.",
      status: 502,
    });
  });

  it("throws when a 200 response contains a malformed payload", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ items: "bad", next_cursor: null, total: 0 })),
    );

    await expect(fetchHomes({})).rejects.toThrow(
      "The server returned an invalid homes response.",
    );
  });
});
