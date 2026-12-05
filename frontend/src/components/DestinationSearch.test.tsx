import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { destinations, resolveDestination } from "../data/destinations";
import { searchDestinations } from "../services/destinationService";
import DestinationSearch from "./DestinationSearch";

vi.mock("../services/destinationService", () => ({
  searchDestinations: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(searchDestinations).mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

it("shows campus shortcuts on focus and selects without calling searchDestinations", async () => {
  const onChange = vi.fn();
  const user = userEvent.setup();
  render(
    <DestinationSearch value="" campuses={destinations} onChange={onChange} />,
  );

  const combobox = screen.getByRole("combobox", { name: "Commute to" });
  expect(combobox).toHaveAttribute("aria-expanded", "false");

  await user.click(combobox);
  expect(combobox).toHaveAttribute("aria-expanded", "true");

  await user.click(screen.getByRole("option", { name: "TAMK — Main Campus" }));

  expect(onChange).toHaveBeenCalledWith("tamk-main");
  expect(searchDestinations).not.toHaveBeenCalled();
  expect(combobox).toHaveAttribute("aria-expanded", "false");
});

it("triggers debounced search when typing 3+ characters and selects via keyboard ArrowDown + Enter", async () => {
  vi.useFakeTimers();
  const result = {
    id: "custom:61.5:23.8:Work",
    displayName: "Work",
    campus: "Work",
    institution: "Selected destination",
    coordinates: { lat: 61.5, lng: 23.8 },
  };
  vi.mocked(searchDestinations).mockResolvedValue([result]);

  const onChange = vi.fn();
  render(
    <DestinationSearch value="" campuses={destinations} onChange={onChange} />,
  );

  const combobox = screen.getByRole("combobox", { name: "Commute to" });
  fireEvent.focus(combobox);
  fireEvent.change(combobox, { target: { value: "Work" } });

  expect(searchDestinations).not.toHaveBeenCalled();

  await act(async () => {
    vi.advanceTimersByTime(300);
    await Promise.resolve();
  });

  expect(searchDestinations).toHaveBeenCalledTimes(1);
  expect(searchDestinations).toHaveBeenCalledWith("Work", expect.any(AbortSignal));

  expect(screen.getByRole("option", { name: "Work" })).toBeInTheDocument();

  fireEvent.keyDown(combobox, { key: "ArrowDown" });
  expect(combobox).toHaveAttribute(
    "aria-activedescendant",
    screen.getByRole("option", { name: "Work" }).id,
  );

  fireEvent.keyDown(combobox, { key: "Enter" });

  expect(onChange).toHaveBeenCalledWith(result.id);
  expect(resolveDestination(result.id)?.coordinates).toEqual(result.coordinates);
});

it("triggers immediate search on Enter before debounce elapses and allows clicking a result", async () => {
  const result = {
    id: "custom:61.498:23.761:Ratina Office",
    displayName: "Ratina Office",
    campus: "Ratina Office",
    institution: "Selected destination",
    coordinates: { lat: 61.498, lng: 23.761 },
  };
  vi.mocked(searchDestinations).mockResolvedValue([result]);

  const onChange = vi.fn();
  const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
  const user = userEvent.setup();
  render(
    <form onSubmit={onSubmit}>
      <DestinationSearch value="" campuses={destinations} onChange={onChange} />
    </form>,
  );

  const combobox = screen.getByRole("combobox", { name: "Commute to" });
  await user.type(combobox, "Ratina{Enter}");

  expect(onSubmit).not.toHaveBeenCalled();
  expect(searchDestinations).toHaveBeenCalledWith(
    "Ratina",
    expect.any(AbortSignal),
  );

  await user.click(await screen.findByRole("option", { name: "Ratina Office" }));
  expect(onChange).toHaveBeenCalledWith(result.id);
  expect(resolveDestination(result.id)?.coordinates).toEqual(result.coordinates);
});

it("shows failures in role=alert instead of inventing a destination", async () => {
  vi.mocked(searchDestinations).mockRejectedValue(
    new Error("Search unavailable"),
  );
  const onChange = vi.fn();
  const user = userEvent.setup();
  render(
    <DestinationSearch value="" campuses={destinations} onChange={onChange} />,
  );

  const combobox = screen.getByRole("combobox", { name: "Commute to" });
  await user.type(combobox, "Work{Enter}");

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Search unavailable",
  );
  expect(onChange).not.toHaveBeenCalled();
});

it("closes listbox on Escape and clears destination with clear button", async () => {
  const onChange = vi.fn();
  const user = userEvent.setup();
  render(
    <DestinationSearch
      value="tamk-main"
      campuses={destinations}
      onChange={onChange}
    />,
  );

  const combobox = screen.getByRole("combobox", { name: "Commute to" });
  await user.click(combobox);
  expect(combobox).toHaveAttribute("aria-expanded", "true");

  await user.keyboard("{Escape}");
  expect(combobox).toHaveAttribute("aria-expanded", "false");

  await user.click(screen.getByRole("button", { name: "Clear destination" }));
  expect(onChange).toHaveBeenCalledWith("");
  await waitFor(() => expect(combobox).toHaveValue(""));
});

it("rejects malformed custom coordinate links", () => {
  expect(resolveDestination("custom:999:23:Invalid")).toBeUndefined();
  expect(resolveDestination("custom:61:23:%zz")).toBeUndefined();
});

it("cancels pending debounced search on Escape so popup does not reopen", async () => {
  vi.useFakeTimers();
  vi.mocked(searchDestinations).mockResolvedValue([
    {
      id: "custom:61.5:23.8:Work",
      displayName: "Work",
      campus: "Work",
      institution: "Selected destination",
      coordinates: { lat: 61.5, lng: 23.8 },
    },
  ]);

  render(
    <DestinationSearch value="" campuses={destinations} onChange={vi.fn()} />,
  );

  const combobox = screen.getByRole("combobox", { name: "Commute to" });
  fireEvent.focus(combobox);
  fireEvent.change(combobox, { target: { value: "Work" } });
  expect(combobox).toHaveAttribute("aria-expanded", "true");

  fireEvent.keyDown(combobox, { key: "Escape" });
  expect(combobox).toHaveAttribute("aria-expanded", "false");

  await act(async () => {
    vi.advanceTimersByTime(400);
    await Promise.resolve();
  });

  expect(searchDestinations).not.toHaveBeenCalled();
  expect(combobox).toHaveAttribute("aria-expanded", "false");
});

it("clears draft query text when resetKey increments even if value stays empty", async () => {
  const user = userEvent.setup();
  const { rerender } = render(
    <DestinationSearch
      value=""
      campuses={destinations}
      onChange={vi.fn()}
      resetKey={0}
    />,
  );

  const combobox = screen.getByRole("combobox", { name: "Commute to" });
  await user.type(combobox, "Ra");
  expect(combobox).toHaveValue("Ra");

  rerender(
    <DestinationSearch
      value=""
      campuses={destinations}
      onChange={vi.fn()}
      resetKey={1}
    />,
  );

  expect(combobox).toHaveValue("");
});
