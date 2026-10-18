import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ExplorePage from "./ExplorePage";
import { getSessionUserId } from "../lib/api";
import {
  jsonResponse,
  makeBudget,
  makeOption,
  USER_ID,
} from "../test/fixtures";

vi.mock("../components/MapPanel", () => ({
  default: () => <div data-testid="map-panel" />,
}));

vi.mock("../services/transportService", () => ({
  getRoutes: vi.fn().mockResolvedValue([]),
}));

const fetchMock = vi.fn<typeof fetch>();

beforeEach(async () => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);

  // Populate the module-level session cache once; api.test.ts covers the
  // request itself.
  fetchMock.mockResolvedValue(jsonResponse({ user_id: USER_ID }));
  await getSessionUserId();
  fetchMock.mockReset();
});

type Handler = (init: RequestInit | undefined) => Response;

type Routes = {
  budgetGet?: Handler;
  budgetPut?: Handler;
  budgetDelete?: Handler;
  optionsGet?: Handler;
  optionPost?: Handler;
  optionPut?: Handler;
  optionDelete?: Handler;
};

/** Routes requests the way the backend does, with empty defaults for reads. */
function mockApi(routes: Routes = {}) {
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const key = `${method} ${url.split("?")[0]}`;

    const handlers: Record<string, Handler | undefined> = {
      "GET /api/budget": routes.budgetGet ?? (() => jsonResponse({ budget: null })),
      "PUT /api/budget": routes.budgetPut,
      "DELETE /api/budget": routes.budgetDelete,
      "GET /api/housing-option":
        routes.optionsGet ?? (() => jsonResponse({ options: [] })),
      "POST /api/housing-option": routes.optionPost,
      "PUT /api/housing-option": routes.optionPut,
      "DELETE /api/housing-option": routes.optionDelete,
    };

    const handler = handlers[key];
    if (!handler) {
      throw new Error(`Unexpected request: ${key}`);
    }
    return handler(init);
  });
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/explore"]}>
      <ExplorePage />
    </MemoryRouter>,
  );
}

function jsonBody(call: [RequestInfo | URL, RequestInit?]) {
  return JSON.parse(String(call[1]?.body));
}

async function fillRequiredFields(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText("Name"), "Kaleva studio");
  await user.type(screen.getByLabelText("Address"), "Kalevantie 1");
  await user.type(screen.getByLabelText("Postal code"), "33100");
  await user.type(screen.getByLabelText(/^Rent/), "650");
  await user.type(screen.getByLabelText(/^Size/), "35");
}

describe("ExplorePage", () => {
  it("loads the stored budget and option and prefills the form", async () => {
    mockApi({
      budgetGet: () => jsonResponse({ budget: makeBudget() }),
      optionsGet: () => jsonResponse({ options: [makeOption()] }),
    });
    renderPage();

    expect(await screen.findByDisplayValue("1500")).toBeInTheDocument();
    expect(await screen.findByDisplayValue("Kaleva studio")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Kaleva studio" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/730,00/, { selector: ".total" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Save changes" }),
    ).toBeInTheDocument();
  });

  it("saves the budget with the session user and updates the option", async () => {
    const user = userEvent.setup();
    mockApi({ budgetPut: () => jsonResponse(makeBudget({ amount: 1500 })) });

    renderPage();

    const amount = await screen.findByLabelText("Monthly budget (€)");
    await user.type(amount, "1500");
    await user.click(screen.getByRole("button", { name: "Set budget" }));

    expect(await screen.findByText(/Budget set to/)).toBeInTheDocument();

    const put = fetchMock.mock.calls.find(
      ([, init]) => init?.method === "PUT",
    );
    expect(put).toBeDefined();
    expect(jsonBody(put!)).toEqual({ user_id: USER_ID, amount: "1500" });
  });

  it("removes the budget", async () => {
    const user = userEvent.setup();
    mockApi({
      budgetGet: () => jsonResponse({ budget: makeBudget() }),
      budgetDelete: () => jsonResponse(null, 204),
    });

    renderPage();

    await user.click(
      await screen.findByRole("button", { name: "Remove budget" }),
    );

    expect(
      await screen.findByText("Monthly budget removed."),
    ).toBeInTheDocument();

    const remove = fetchMock.mock.calls.find(
      ([, init]) => init?.method === "DELETE",
    );
    expect(jsonBody(remove!)).toEqual({ user_id: USER_ID });
    expect(
      screen.queryByRole("button", { name: "Remove budget" }),
    ).not.toBeInTheDocument();
  });

  it("creates an option with the full backend payload", async () => {
    const user = userEvent.setup();
    mockApi({
      optionPost: () => jsonResponse({ options: [makeOption()] }, 201),
    });

    renderPage();
    await fillRequiredFields(user);
    await user.click(screen.getByRole("button", { name: "Add option" }));

    expect(await screen.findByText("Housing option saved.")).toBeInTheDocument();

    const post = fetchMock.mock.calls.find(
      ([, init]) => init?.method === "POST",
    );
    expect(jsonBody(post!)).toMatchObject({
      name: "Kaleva studio",
      rent: "650",
      utilities: 0,
      internet: 0,
      bedrooms: 0,
      bathrooms: 0,
      size_m2: "35",
      location: {
        address: "Kalevantie 1",
        postal_code: "33100",
        city: "Tampere",
        country: "Finland",
      },
      amenities: [],
      images: [],
    });
  });

  it("updates an existing option instead of creating another one", async () => {
    const user = userEvent.setup();
    mockApi({
      optionsGet: () => jsonResponse({ options: [makeOption()] }),
      optionPut: () =>
        jsonResponse({ options: [makeOption({ name: "Hervanta flat" })] }),
    });

    renderPage();

    const name = await screen.findByLabelText("Name");
    await user.clear(name);
    await user.type(name, "Hervanta flat");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Housing option saved.")).toBeInTheDocument();

    const put = fetchMock.mock.calls.find(
      ([, init]) => init?.method === "PUT",
    );
    expect(jsonBody(put!)).toMatchObject({
      id: makeOption().id,
      name: "Hervanta flat",
    });
    expect(
      screen.queryByRole("button", { name: "Add option" }),
    ).not.toBeInTheDocument();
  });

  it("deletes the option by id", async () => {
    const user = userEvent.setup();
    mockApi({
      optionsGet: () => jsonResponse({ options: [makeOption()] }),
      optionDelete: () => jsonResponse(null, 204),
    });

    renderPage();

    await user.click(
      await screen.findByRole("button", { name: "Remove option" }),
    );

    expect(
      await screen.findByText("Housing option removed."),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/housing-option?id=${makeOption().id}`,
      { method: "DELETE" },
    );
    expect(
      screen.getByRole("button", { name: "Add option" }),
    ).toBeInTheDocument();
  });

  it("shows a validation error and marks the offending field", async () => {
    const user = userEvent.setup();
    mockApi({
      optionPost: () =>
        jsonResponse({ error: "Rent must be greater than 0." }, 400),
    });

    renderPage();
    await fillRequiredFields(user);
    await user.click(screen.getByRole("button", { name: "Add option" }));

    expect(
      await screen.findByText("Rent must be greater than 0."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^Rent/)).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });
});
