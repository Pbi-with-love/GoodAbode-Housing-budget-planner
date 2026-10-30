import { render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import TampereMap from "./TampereMap";

const emptyMapData = {
  roads: [],
  rails: [],
  waterAreas: [],
  waterLines: [],
  parks: [],
  buildings: [],
  lakesFound: 0,
};

// jsdom doesn't implement SVG measurement APIs — stub them all on SVGElement
beforeAll(() => {
  const proto = SVGElement.prototype as Record<string, unknown>;
  if (!proto.getBBox) {
    proto.getBBox = () => ({ x: 0, y: 0, width: 80, height: 20 });
  }
  if (!proto.getComputedTextLength) {
    proto.getComputedTextLength = () => 60;
  }
  if (!proto.getTotalLength) {
    proto.getTotalLength = () => 200;
  }
  if (!proto.getPointAtLength) {
    proto.getPointAtLength = (d: number) => ({ x: d, y: 100 });
  }

  // SVGSVGElement stubs
  const svgSvgProto = SVGSVGElement.prototype as Record<string, unknown>;
  if (!svgSvgProto.createSVGPoint) {
    svgSvgProto.createSVGPoint = () => ({
      x: 0, y: 0,
      matrixTransform: () => ({ x: 0, y: 0 }),
    });
  }
  if (!svgSvgProto.getScreenCTM) {
    svgSvgProto.getScreenCTM = () => ({
      inverse: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    });
  }
});

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(emptyMapData),
    }),
  );
});

describe("TampereMap", () => {
  test("renders loading state then SVG", async () => {
    render(
      <TampereMap
        options={[]}
        selectedHousingId={null}
        onSelectHousing={() => {}}
      />,
    );
    expect(screen.getByText(/loading map/i)).toBeInTheDocument();
    expect(
      await screen.findByRole("img", { name: /location map/i }),
    ).toBeInTheDocument();
  });

  test("renders without crash when options is empty", async () => {
    render(
      <TampereMap
        options={[]}
        selectedHousingId={null}
        onSelectHousing={() => {}}
      />,
    );
    const svg = await screen.findByRole("img", { name: /location map/i });
    expect(svg).toBeInTheDocument();
  });
});
