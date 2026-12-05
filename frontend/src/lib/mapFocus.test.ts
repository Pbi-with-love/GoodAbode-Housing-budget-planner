import { describe, expect, it } from "vitest";
import { mapFocus } from "./mapFocus";
import type { HousingOption } from "./housing";
import type { Destination } from "../types/transport";

const home = (id: string, latitude: number, longitude: number) =>
  ({ id, location: { latitude, longitude } }) as HousingOption;
const campus: Destination = {
  id: "tuni-city-centre", institution: "Tampere University", campus: "City Centre Campus",
  displayName: "Tampere University — City Centre Campus", coordinates: { lat: 61.4938, lng: 23.7799 },
};
const pispala = home("pispala", 61.506, 23.705);
// Latitude and longitude swapped: lands in the Indian Ocean.
const swapped = home("swapped", 23.761, 61.4978);

describe("mapFocus", () => {
  it("frames the selected home and the destination together", () => {
    const focus = mapFocus([pispala], pispala, campus, []);
    expect(focus).toMatchObject({ kind: "fit", bounds: [[23.705, 61.4938], [23.7799, 61.506]] });
  });

  it("ignores a selected home with implausible coordinates instead of zooming out to the world", () => {
    const focus = mapFocus([swapped, pispala], swapped, campus, []);
    expect(focus).toEqual({ kind: "fit", bounds: [[23.705, 61.4938], [23.7799, 61.506]], padding: 56, maxZoom: 14 });
  });

  it("frames only the homes near the destination when no home is selected", () => {
    const focus = mapFocus([swapped, pispala], undefined, campus, []);
    expect(focus && focus.kind === "fit" && focus.bounds).toEqual([[23.705, 61.4938], [23.7799, 61.506]]);
  });

  it("flies to the selected home when there is no destination", () => {
    expect(mapFocus([pispala], pispala, undefined, [])).toEqual({ kind: "fly", center: [23.705, 61.506], zoom: 14 });
  });
});
