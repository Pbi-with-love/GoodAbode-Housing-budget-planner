import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  createHousingOption,
  deleteHousingOption,
  fetchBudget,
  fetchHousingOptions,
  getSessionUserId,
  saveBudget,
  updateHousingOption,
} from "./api";
import { toHousingPayload, emptyHousingForm } from "./housing";
import {
  jsonResponse,
  makeBudget,
  makeOption,
  USER_ID,
} from "../test/fixtures";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const payload = toHousingPayload({
  ...emptyHousingForm(),
  name: "Kaleva studio",
  rent: "650",
  size_m2: "35",
});

describe("session", () => {
  it("fetches the user id once and reuses it", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ user_id: USER_ID }));

    await expect(getSessionUserId()).resolves.toBe(USER_ID);
    await expect(getSessionUserId()).resolves.toBe(USER_ID);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/session", undefined);
  });
});

describe("budget requests", () => {
  it("sends user_id as a query param when reading", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ budget: makeBudget() }));

    await expect(fetchBudget(USER_ID)).resolves.toEqual(makeBudget());
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/budget?user_id=${USER_ID}`,
      undefined,
    );
  });

  it("returns null when no budget is stored", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ budget: null }));

    await expect(fetchBudget(USER_ID)).resolves.toBeNull();
  });

  it("sends user_id and the raw amount when saving", async () => {
    fetchMock.mockResolvedValue(jsonResponse(makeBudget({ amount: 1500 })));

    await saveBudget(USER_ID, "1500");

    const [, init] = fetchMock.mock.calls[0];
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(String(init?.body))).toEqual({
      user_id: USER_ID,
      amount: "1500",
    });
  });
});

describe("housing requests", () => {
  it("reads the options envelope", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ options: [makeOption()] }));

    await expect(fetchHousingOptions(USER_ID)).resolves.toEqual([makeOption()]);
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/housing-option?user_id=${USER_ID}`,
      undefined,
    );
  });

  it("creates an option and returns the first saved record", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ options: [makeOption()] }, 201));

    await expect(createHousingOption(USER_ID, payload)).resolves.toEqual(
      makeOption(),
    );

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`/api/housing-option?user_id=${USER_ID}`);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      name: "Kaleva studio",
      location: { city: "Tampere" },
    });
  });

  it("updates by including the option id in the body", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ options: [makeOption()] }));

    await updateHousingOption(USER_ID, makeOption().id, payload);

    const [, init] = fetchMock.mock.calls[0];
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      id: makeOption().id,
    });
  });

  it("deletes by id in the query string", async () => {
    fetchMock.mockResolvedValue(jsonResponse(null, 204));

    await deleteHousingOption(makeOption().id);

    expect(fetchMock).toHaveBeenCalledWith(
      `/api/housing-option?id=${makeOption().id}`,
      { method: "DELETE" },
    );
  });

  it("surfaces the backend error message", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ error: "Rent must be greater than 0." }, 400),
    );

    await expect(createHousingOption(USER_ID, payload)).rejects.toMatchObject({
      name: "ApiError",
      message: "Rent must be greater than 0.",
      status: 400,
    });
  });

  it("rejects a malformed options envelope instead of showing nothing", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ option: makeOption() }));

    await expect(fetchHousingOptions(USER_ID)).rejects.toBeInstanceOf(ApiError);
  });
});
