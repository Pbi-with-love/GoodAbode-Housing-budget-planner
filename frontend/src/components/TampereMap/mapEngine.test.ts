import { describe, expect, test } from "vitest";
import { merc, invMerc, haversine, fmtKm } from "./mapEngine";

describe("projection math", () => {
  test("merc/invMerc roundtrip preserves coordinates", () => {
    const [x, y] = merc(23.77, 61.494);
    const [lon, lat] = invMerc(x, y);
    expect(lon).toBeCloseTo(23.77, 4);
    expect(lat).toBeCloseTo(61.494, 4);
  });

  test("merc/invMerc roundtrip at different coordinates", () => {
    const [x, y] = merc(24.94, 60.17); // Helsinki
    const [lon, lat] = invMerc(x, y);
    expect(lon).toBeCloseTo(24.94, 4);
    expect(lat).toBeCloseTo(60.17, 4);
  });
});

describe("haversine", () => {
  test("returns known distance between Tampere station and Nokia Arena", () => {
    const d = haversine(
      { lat: 61.4986, lon: 23.7736 },
      { lat: 61.4939, lon: 23.7772 },
    );
    expect(d).toBeGreaterThan(400);
    expect(d).toBeLessThan(700);
  });

  test("returns zero for same point", () => {
    const d = haversine(
      { lat: 61.494, lon: 23.77 },
      { lat: 61.494, lon: 23.77 },
    );
    expect(d).toBe(0);
  });
});

describe("fmtKm", () => {
  test("formats meters as km", () => {
    expect(fmtKm(1500)).toBe("1.5 km");
    expect(fmtKm(600)).toBe("0.6 km");
    expect(fmtKm(14400)).toBe("14.4 km");
  });
});
