import { describe, expect, it } from "vitest";
import { resolveDestination } from "../data/destinations";
import type { Destination } from "../types/transport";
import {
  estimateCommute,
  formatCommuteSummary,
  haversineKm,
  shortDestinationName,
} from "./commute";

const tamkMain = resolveDestination("tamk-main")!;
const tuniHervanta = resolveDestination("tuni-hervanta")!;

describe("commute estimation", () => {
  it("computes great-circle distance with haversineKm matching backend constants", () => {
    const distance = haversineKm(
      { latitude: 61.45, longitude: 23.86 },
      { latitude: 61.5041, longitude: 23.8088 },
    );
    expect(distance).toBeCloseTo(6.602, 2);
    expect(
      haversineKm(
        { latitude: 61.5041, longitude: 23.8088 },
        { latitude: 61.5041, longitude: 23.8088 },
      ),
    ).toBe(0);
  });

  it("estimates commute times matching backend destination.model.ts formulas", () => {
    const from = { latitude: 61.45, longitude: 23.86 };
    const rawKm = haversineKm(from, {
      latitude: tamkMain.coordinates.lat,
      longitude: tamkMain.coordinates.lng,
    });

    const estimate = estimateCommute(from, tamkMain);

    expect(estimate).toEqual({
      destinationName: "TAMK Main Campus",
      distanceKm: Math.round(rawKm * 100) / 100,
      walkingMinutes: Math.ceil((rawKm / 4.8) * 60),
      cyclingMinutes: Math.ceil((rawKm / 15) * 60),
      transitMinutes: Math.ceil((rawKm / 20) * 60 + 5),
      drivingMinutes: Math.ceil((rawKm / 30) * 60 + 5),
    });
    expect(estimate.distanceKm).toBe(6.6);
    expect(estimate.walkingMinutes).toBe(83);
    expect(estimate.cyclingMinutes).toBe(27);
    expect(estimate.transitMinutes).toBe(25);
    expect(estimate.drivingMinutes).toBe(19);
  });

  it("returns 0 for distance and all travel modes when coordinates match", () => {
    const estimate = estimateCommute(
      {
        latitude: tamkMain.coordinates.lat,
        longitude: tamkMain.coordinates.lng,
      },
      tamkMain,
    );

    expect(estimate).toEqual({
      destinationName: "TAMK Main Campus",
      distanceKm: 0,
      walkingMinutes: 0,
      cyclingMinutes: 0,
      transitMinutes: 0,
      drivingMinutes: 0,
    });
  });

  it("formats fixed campus destination names without em-dash and keeps custom displayName", () => {
    expect(shortDestinationName(tamkMain)).toBe("TAMK Main Campus");
    expect(shortDestinationName(tuniHervanta)).toBe(
      "Tampere University Hervanta Campus",
    );

    const custom: Destination = {
      id: "custom:61.5:23.8:Work%20Office",
      institution: "Selected destination",
      campus: "Work Office",
      displayName: "Work Office",
      coordinates: { lat: 61.5, lng: 23.8 },
    };
    expect(shortDestinationName(custom)).toBe("Work Office");
  });

  it("uses displayName in estimateCommute for custom destinations", () => {
    const custom = resolveDestination("custom:61.5:23.8:Work")!;
    const estimate = estimateCommute(
      { latitude: 61.4978, longitude: 23.761 },
      custom,
    );
    expect(estimate.destinationName).toBe("Work");
    expect(estimate.distanceKm).toBeGreaterThan(0);
  });

  it("formats the commute summary string", () => {
    const summary = formatCommuteSummary({
      destinationName: "TAMK Main Campus",
      distanceKm: 2.4,
      walkingMinutes: 30,
      cyclingMinutes: 8,
      transitMinutes: 12,
      drivingMinutes: 10,
    });

    expect(summary).toBe(
      "2.4 km · ~12 min by transit · 8 min by bike to TAMK Main Campus",
    );
  });
});
