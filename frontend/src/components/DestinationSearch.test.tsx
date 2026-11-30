import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { destinations, resolveDestination } from "../data/destinations";
import { searchDestinations } from "../services/destinationService";
import DestinationSearch from "./DestinationSearch";
vi.mock("../services/destinationService", () => ({ searchDestinations: vi.fn() }));
beforeEach(() => { vi.mocked(searchDestinations).mockReset(); });
it("keeps campuses as keyboard-accessible shortcuts", async () => {
  const onChange = vi.fn(); render(<DestinationSearch value="" campuses={destinations} onChange={onChange} />);
  await userEvent.click(screen.getByLabelText("Destination"));
  await userEvent.click(screen.getByRole("button", { name: "TAMK — Main Campus" }));
  expect(onChange).toHaveBeenCalledWith("tamk-main"); expect(searchDestinations).not.toHaveBeenCalled();
});
it("searches explicitly and selects a coordinate-backed result", async () => {
  const result = { id: "custom:61.5:23.8:Work", displayName: "Work", campus: "Work", institution: "Selected destination", coordinates: { lat: 61.5, lng: 23.8 } };
  vi.mocked(searchDestinations).mockResolvedValue([result]);
  const onChange = vi.fn(); const user = userEvent.setup();
  render(<DestinationSearch value="" campuses={destinations} onChange={onChange} />);
  await user.type(screen.getByLabelText("Destination"), "Work Tampere");
  expect(searchDestinations).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Find destination" }));
  await user.click(await screen.findByRole("button", { name: "Work" }));
  expect(onChange).toHaveBeenCalledWith(result.id); expect(resolveDestination(result.id)?.coordinates).toEqual(result.coordinates);
});
it("shows failures instead of inventing a destination", async () => {
  vi.mocked(searchDestinations).mockRejectedValue(new Error("Search unavailable"));
  const onChange = vi.fn(); const user = userEvent.setup(); render(<DestinationSearch value="" campuses={destinations} onChange={onChange} />);
  await user.type(screen.getByLabelText("Destination"), "Work"); await user.click(screen.getByRole("button", { name: "Find destination" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Search unavailable"); expect(onChange).not.toHaveBeenCalled();
});
it("rejects malformed custom coordinate links", () => {
  expect(resolveDestination("custom:999:23:Invalid")).toBeUndefined();
  expect(resolveDestination("custom:61:23:%zz")).toBeUndefined();
});
