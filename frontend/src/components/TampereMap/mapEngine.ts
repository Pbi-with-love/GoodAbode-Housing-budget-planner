/**
 * Tampere poster map SVG rendering engine.
 *
 * Ported from frontend/example/tampere-map/index.html.
 * Imperative SVG DOM construction — designed to run via useEffect + refs.
 */

import { MAP_DATA, PROJECT_ID } from "./mapData";
import type {
  Coord,
  LocationPin,
  ProcessedMapData,
  ProjectionParams,
  Rect,
} from "./mapTypes";

const NS = "http://www.w3.org/2000/svg";
const C = MAP_DATA.colors;
const W = 1200;
const MAP_H = 1380;

// ── Layout zones (SVG units) ──────────────────────────────────────────

const ZONE = {
  pinArea: { x: 90, y: 200, w: 1020, h: 900 },
  footer: { x: 0, y: 1380, w: 1200, h: 120 },
};

// ── Pure math (exported for tests) ────────────────────────────────────

const R_E = 6378137;

export function merc(
  lon: number,
  lat: number,
): [number, number] {
  return [
    R_E * lon * (Math.PI / 180),
    R_E * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)),
  ];
}

export function invMerc(
  x: number,
  y: number,
): [number, number] {
  return [
    (x / R_E) * (180 / Math.PI),
    (2 * Math.atan(Math.exp(y / R_E)) - Math.PI / 2) * (180 / Math.PI),
  ];
}

export function haversine(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
): number {
  const R = 6371e3;
  const t = Math.PI / 180;
  const dLat = (b.lat - a.lat) * t;
  const dLon = (b.lon - a.lon) * t;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export const fmtKm = (m: number): string => (m / 1000).toFixed(1) + " km";

// ── SVG helpers ───────────────────────────────────────────────────────

function el(
  tag: string,
  attrs: Record<string, string | number | undefined | null> = {},
  parent?: Element,
): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null) continue;
    if (k === "text") e.textContent = String(v);
    else e.setAttribute(k, String(v));
  }
  if (parent) parent.appendChild(e);
  return e;
}

function clear(g: Element): Element {
  while (g.firstChild) g.removeChild(g.firstChild);
  return g;
}

function mulberry32(a: number) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r1 = (v: number): number => Math.round(v * 10) / 10;

// ── Geometry ──────────────────────────────────────────────────────────

type ClipRect = { x0: number; y0: number; x1: number; y1: number };
const CLIP: ClipRect = { x0: -40, y0: -40, x1: W + 40, y1: MAP_H + 40 };

function clipRing(
  pts: [number, number][],
  r: ClipRect = CLIP,
): [number, number][] {
  const edges: [
    (p: [number, number]) => boolean,
    (a: [number, number], b: [number, number]) => [number, number],
  ][] = [
    [
      (p) => p[0] >= r.x0,
      (a, b) => {
        const t = (r.x0 - a[0]) / (b[0] - a[0]);
        return [r.x0, a[1] + t * (b[1] - a[1])];
      },
    ],
    [
      (p) => p[0] <= r.x1,
      (a, b) => {
        const t = (r.x1 - a[0]) / (b[0] - a[0]);
        return [r.x1, a[1] + t * (b[1] - a[1])];
      },
    ],
    [
      (p) => p[1] >= r.y0,
      (a, b) => {
        const t = (r.y0 - a[1]) / (b[1] - a[1]);
        return [a[0] + t * (b[0] - a[0]), r.y0];
      },
    ],
    [
      (p) => p[1] <= r.y1,
      (a, b) => {
        const t = (r.y1 - a[1]) / (b[1] - a[1]);
        return [a[0] + t * (b[0] - a[0]), r.y1];
      },
    ],
  ];
  let out = pts;
  for (const [inside, inter] of edges) {
    const inp = out;
    out = [];
    if (!inp.length) break;
    let prev = inp[inp.length - 1];
    for (const cur of inp) {
      if (inside(cur)) {
        if (!inside(prev)) out.push(inter(prev, cur));
        out.push(cur);
      } else if (inside(prev)) {
        out.push(inter(prev, cur));
      }
      prev = cur;
    }
  }
  return out;
}

function clipLine(
  pts: [number, number][],
  r: ClipRect = CLIP,
): [number, number][][] {
  const inside = (p: [number, number]) =>
    p[0] >= r.x0 && p[0] <= r.x1 && p[1] >= r.y0 && p[1] <= r.y1;
  const flags = pts.map(inside);
  const runs: [number, number][][] = [];
  let cur: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) {
    const keep =
      flags[i] ||
      (i > 0 && flags[i - 1]) ||
      (i < pts.length - 1 && flags[i + 1]);
    if (keep) cur.push(pts[i]);
    else if (cur.length) {
      if (cur.length > 1) runs.push(cur);
      cur = [];
    }
  }
  if (cur.length > 1) runs.push(cur);
  return runs;
}

function simplify(pts: [number, number][], eps: number): [number, number][] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [x1, y1] = pts[a],
      [x2, y2] = pts[b],
      dx = x2 - x1,
      dy = y2 - y1,
      L = Math.hypot(dx, dy);
    let max = 0,
      idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d =
        L < 1e-6
          ? Math.hypot(pts[i][0] - x1, pts[i][1] - y1)
          : Math.abs(dy * pts[i][0] - dx * pts[i][1] + x2 * y1 - y2 * x1) /
            L;
      if (d > max) {
        max = d;
        idx = i;
      }
    }
    if (max > eps && idx > 0) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

const toPath = (pts: [number, number][], close?: boolean): string =>
  pts.length
    ? "M" +
      pts.map((p) => r1(p[0]) + "," + r1(p[1])).join("L") +
      (close ? "Z" : "")
    : "";

function pointInRing(pt: [number, number], ring: [number, number][]): boolean {
  let ins = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i],
      [xj, yj] = ring[j];
    if (
      yi > pt[1] !== yj > pt[1] &&
      pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi
    )
      ins = !ins;
  }
  return ins;
}

// ── Collision detection ───────────────────────────────────────────────

const rect = (x: number, y: number, w: number, h: number): Rect => ({
  x,
  y,
  w,
  h,
});
const inflate = (r: Rect, m: number): Rect =>
  rect(r.x - m, r.y - m, r.w + 2 * m, r.h + 2 * m);
const overlap = (a: Rect, b: Rect): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const inBounds = (r: Rect): boolean =>
  r.x >= 12 && r.y >= 12 && r.x + r.w <= W - 12 && r.y + r.h <= MAP_H - 12;

// ── MapEngine class ───────────────────────────────────────────────────

export default class MapEngine {
  private svg!: SVGSVGElement;
  private layers: Record<string, SVGGElement> = {};
  private PROJ!: ProjectionParams;
  private OBST: Rect[] = [];
  private ROADS_PX: { c: string; n: string; pts: [number, number][] }[] = [];
  private locationPins: LocationPin[] = [];

  // ── Public API ────────────────────────────────────────────────────

  init(svg: SVGSVGElement): void {
    this.svg = svg;
    this.setupProjection();
    this.createLayers();
  }

  renderBaseMap(data: ProcessedMapData): void {
    this.drawMap(data);
  }

  renderPins(dist: Record<string, string>): void {
    this.drawParcel(null);
    this.drawPins(dist);
  }

  renderRoadLabels(): void {
    this.drawRoadLabels();
  }

  renderNeighbourhoods(): void {
    this.drawNeighbourhoods();
  }

  renderAll(data: ProcessedMapData, dist: Record<string, string>): void {
    this.drawMap(data);
    this.drawParcel(data);
    this.drawPins(dist);
    this.drawRoadLabels();
    this.drawNeighbourhoods();
  }

  addLocationPins(
    pins: LocationPin[],
    dist: Record<string, string>,
  ): void {
    // Remove existing location pins from MAP_DATA.pins
    this.removeInternalLocationPins();
    this.locationPins = pins;

    // Add location pins to internal data
    for (const pin of pins) {
      const visible = this.isInFrame(pin.lon, pin.lat);
      MAP_DATA.pins.push({
        id: pin.id,
        name: pin.name,
        category: "location",
        lat: pin.lat,
        lon: pin.lon,
        showOnMap: visible,
        distance: null,
        info: pin.info,
      });
      // Compute distance from project
      const d = haversine(MAP_DATA.project, { lat: pin.lat, lon: pin.lon });
      dist[pin.id] = "~" + fmtKm(d);
    }

    // Re-render overlays
    this.OBST = [];
    this.drawPins(dist);
    this.drawRoadLabels();
    this.drawNeighbourhoods();
  }

  clearLocationPins(): void {
    this.removeInternalLocationPins();
    this.locationPins = [];
  }

  private currentHighlight: string | null = null;

  setHighlight(id: string | null): void {
    if (id === this.currentHighlight) return; // no-op if same
    // Remove old highlight
    if (this.currentHighlight) this.setHot(this.currentHighlight, false);
    // Apply new
    this.currentHighlight = id;
    if (id) this.setHot(id, true);
  }

  projectPoint(lon: number, lat: number): [number, number] {
    return this.P(lon, lat);
  }

  isInFrame(lon: number, lat: number): boolean {
    const [x, y] = this.P(lon, lat);
    return x >= 25 && x <= W - 25 && y >= 80 && y <= MAP_H - 15;
  }

  destroy(): void {
    this.removeInternalLocationPins();
  }

  // ── Projection ────────────────────────────────────────────────────

  private setupProjection(): void {
    const pts = [
      MAP_DATA.project,
      ...MAP_DATA.pins.filter((p) => p.showOnMap),
    ].map((p) => merc(p.lon, p.lat));
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1]);
    const minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minY = Math.min(...ys),
      maxY = Math.max(...ys);
    const a = ZONE.pinArea;
    const s = Math.min(
      a.w / Math.max(maxX - minX, 1),
      a.h / Math.max(maxY - minY, 1),
    );
    this.PROJ = {
      s,
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
      ox: a.x + a.w / 2,
      oy: a.y + a.h / 2,
    };
  }

  private P(lon: number, lat: number): [number, number] {
    const [x, y] = merc(lon, lat);
    return [
      this.PROJ.ox + (x - this.PROJ.cx) * this.PROJ.s,
      this.PROJ.oy - (y - this.PROJ.cy) * this.PROJ.s,
    ];
  }

  // ── Layer setup ───────────────────────────────────────────────────

  private createLayers(): void {
    const defs = this.svg.querySelector("defs")!;
    const clip = this.svg.querySelector("[clip-path]")!;

    const layerIds = [
      "lWater",
      "lParks",
      "lBlocks",
      "lRoads",
      "lRail",
      "lRoute",
      "lTrees",
      "lHoods",
      "lRoadLabels",
      "lParcel",
      "lLeaders",
      "lPins",
      "lLabels",
    ];
    for (const id of layerIds) {
      const g = document.createElementNS(NS, "g");
      g.setAttribute("id", id);
      clip.appendChild(g);
      this.layers[id] = g as SVGGElement;
    }

    // Filter + clipPath are defined in the static SVG markup
    // Ensure soft filter exists
    if (!defs.querySelector("#soft")) {
      const filter = document.createElementNS(NS, "filter");
      filter.setAttribute("id", "soft");
      filter.setAttribute("x", "-30%");
      filter.setAttribute("y", "-30%");
      filter.setAttribute("width", "160%");
      filter.setAttribute("height", "160%");
      const blur = document.createElementNS(NS, "feGaussianBlur");
      blur.setAttribute("stdDeviation", "22");
      filter.appendChild(blur);
      defs.appendChild(filter);
    }
  }

  private layer(id: string): SVGGElement {
    return clear(this.layers[id]) as SVGGElement;
  }

  // ── Helpers ───────────────────────────────────────────────────────

  private proj(g: Coord[]): [number, number][] {
    return g.map(([lon, lat]) => this.P(lon, lat));
  }

  private ringsToPath(rings: Coord[][], eps: number): string {
    let d = "";
    for (const ring of rings) {
      if (ring.length < 3) continue;
      const c = simplify(clipRing(this.proj(ring)), eps);
      if (c.length >= 3) d += toPath(c, true);
    }
    return d;
  }

  private linesOf(g: Coord[], eps: number): [number, number][][] {
    return clipLine(this.proj(g))
      .map((run) => simplify(run, eps))
      .filter((r) => r.length > 1);
  }

  private zones(): Rect[] {
    return [ZONE.footer];
  }

  private cost(r: Rect, ignore?: Rect): number {
    let c = inBounds(r) ? 0 : 1e6;
    for (const z of this.zones()) c += overlap(r, z) * 4;
    for (const o of this.OBST) if (o !== ignore) c += overlap(r, o) * 10;
    return c;
  }

  private measure(textEl: SVGTextElement): { w: number; h: number } {
    const b = textEl.getBBox();
    return { w: b.width, h: b.height };
  }

  private setHot(id: string, on: boolean): void {
    this.svg.querySelectorAll(`[data-id="${CSS.escape(id)}"]`).forEach((n) => {
      n.classList.toggle("hot", on);
      if (n.classList.contains("pin")) {
        if (on) {
          const x = +(n as SVGElement).dataset.x!;
          const y = +(n as SVGElement).dataset.y!;
          n.setAttribute(
            "transform",
            `translate(${x} ${y}) scale(1.18) translate(${-x} ${-y})`,
          );
        } else {
          n.removeAttribute("transform");
        }
      }
    });
  }

  private removeInternalLocationPins(): void {
    MAP_DATA.pins = MAP_DATA.pins.filter((p) => p.category !== "location");
  }

  // ── Drawing: base map ─────────────────────────────────────────────

  private drawMap(data: ProcessedMapData): void {
    const water = this.layer("lWater");
    const parks = this.layer("lParks");
    const roads = this.layer("lRoads");
    const rail = this.layer("lRail");

    // Water lines
    for (const g of data.waterLines)
      for (const run of this.linesOf(g, 0.8))
        el(
          "path",
          {
            d: toPath(run),
            fill: "none",
            stroke: C.water,
            "stroke-width": 9,
            "stroke-linecap": "round",
            "stroke-linejoin": "round",
          },
          water,
        );

    // Water areas
    const wd = data.waterAreas
      .map((r) => this.ringsToPath(r, 0.8))
      .filter(Boolean);
    for (const d of wd)
      el(
        "path",
        {
          d,
          fill: C.water,
          stroke: C.waterEdge,
          "stroke-width": 1.2,
          "fill-rule": "evenodd",
        },
        water,
      );

    // Parks
    const pd = data.parks.map((r) => this.ringsToPath(r, 1)).filter(Boolean);
    for (const d of pd)
      el("path", { d, fill: C.park, "fill-rule": "evenodd" }, parks);

    // Roads
    this.ROADS_PX = [];
    for (const r of data.roads)
      for (const run of this.linesOf(r.g, 0.7))
        this.ROADS_PX.push({ c: r.c, n: r.n, pts: run });

    const spec: Record<string, [number, number, string, string]> = {
      street: [5, 3, C.streetCasing, C.street],
      minor: [10, 6, C.roadCasing, C.road],
      arterial: [22, 16, C.roadCasing, C.road],
    };
    const dBy: Record<string, string> = { street: "", minor: "", arterial: "" };
    for (const r of this.ROADS_PX) dBy[r.c] += toPath(r.pts);

    const common = {
      fill: "none",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    };
    for (const c of ["street", "minor", "arterial"])
      if (dBy[c])
        el(
          "path",
          { ...common, d: dBy[c], stroke: spec[c][2], "stroke-width": spec[c][0] },
          roads,
        );
    for (const c of ["street", "minor", "arterial"])
      if (dBy[c])
        el(
          "path",
          { ...common, d: dBy[c], stroke: spec[c][3], "stroke-width": spec[c][1] },
          roads,
        );

    // Rail
    let rd = "";
    for (const g of data.rails)
      for (const run of this.linesOf(g, 0.8)) rd += toPath(run);
    if (rd)
      el(
        "path",
        {
          d: rd,
          fill: "none",
          stroke: C.rail,
          "stroke-width": 3,
          "stroke-dasharray": "10 7",
        },
        rail,
      );

    // Blocks + trees via canvas occupancy
    this.drawBlocksAndTrees(pd, wd, dBy, spec, rd);
  }

  private drawBlocksAndTrees(
    pd: string[],
    wd: string[],
    dBy: Record<string, string>,
    spec: Record<string, [number, number, string, string]>,
    rd: string,
  ): void {
    const S = 0.5,
      MW = W * S,
      MH = MAP_H * S;
    const cv = document.createElement("canvas");
    cv.width = MW;
    cv.height = MH;
    const cx = cv.getContext("2d", { willReadFrequently: true });
    // Canvas not available in test environments (jsdom) — skip blocks/trees
    if (!cx) return;
    cx.scale(S, S);

    // Mark parks green, water+roads red
    cx.fillStyle = "rgb(0,255,0)";
    for (const d of pd) cx.fill(new Path2D(d), "evenodd");
    cx.fillStyle = cx.strokeStyle = "rgb(255,0,0)";
    cx.lineCap = cx.lineJoin = "round";
    for (const d of wd) cx.fill(new Path2D(d), "evenodd");
    for (const c of ["street", "minor", "arterial"])
      if (dBy[c]) {
        cx.lineWidth = spec[c][0] + 6;
        cx.stroke(new Path2D(dBy[c]));
      }
    if (rd) {
      cx.lineWidth = 10;
      cx.stroke(new Path2D(rd));
    }

    const px = cx.getImageData(0, 0, MW, MH).data;
    const occ = new Uint8Array(MW * MH);
    const at = (x: number, y: number): number => {
      const X = Math.floor(x * S),
        Y = Math.floor(y * S);
      if (X < 0 || Y < 0 || X >= MW || Y >= MH) return 9;
      const i = Y * MW + X;
      if (occ[i]) return 9;
      const r = px[i * 4],
        gg = px[i * 4 + 1];
      return r > 128 ? 9 : gg > 128 ? 1 : 0;
    };
    const mark = (x0: number, y0: number, x1: number, y1: number) => {
      for (
        let Y = Math.max(0, Math.floor(y0 * S));
        Y <= Math.min(MH - 1, Math.floor(y1 * S));
        Y++
      )
        for (
          let X = Math.max(0, Math.floor(x0 * S));
          X <= Math.min(MW - 1, Math.floor(x1 * S));
          X++
        )
          occ[Y * MW + X] = 1;
    };

    // Blocks along streets
    const blocks = this.layer("lBlocks");
    const rand = mulberry32(1779);
    let bd = "";
    for (const r of this.ROADS_PX) {
      const half = spec[r.c][0] / 2;
      for (let i = 1; i < r.pts.length; i++) {
        const [ax, ay] = r.pts[i - 1],
          [bx, by] = r.pts[i],
          len = Math.hypot(bx - ax, by - ay);
        if (len < 8) continue;
        const ux = (bx - ax) / len,
          uy = (by - ay) / len,
          nx = -uy,
          ny = ux;
        for (let t = 4 + rand() * 8; t < len - 4; t += 13 + rand() * 9) {
          for (const side of [-1, 1]) {
            if (rand() < 0.3) continue;
            const bw = 10 + rand() * 14,
              bh = 8 + rand() * 10,
              off = half + 5 + bh / 2 + rand() * 3;
            const cxp = ax + ux * t + nx * side * off,
              cyp = ay + uy * t + ny * side * off;
            const ang = Math.atan2(uy, ux) + (rand() - 0.5) * 0.07,
              ca = Math.cos(ang),
              sa = Math.sin(ang);
            const corners: [number, number][] = (
              [
                [-bw / 2, -bh / 2],
                [bw / 2, -bh / 2],
                [bw / 2, bh / 2],
                [-bw / 2, bh / 2],
              ] as [number, number][]
            ).map(([u, v]) => [cxp + u * ca - v * sa, cyp + u * sa + v * ca]);
            if (corners.some((p) => at(p[0], p[1]) !== 0) || at(cxp, cyp) !== 0)
              continue;
            const xs = corners.map((p) => p[0]),
              ys = corners.map((p) => p[1]);
            mark(
              Math.min(...xs) - 2,
              Math.min(...ys) - 2,
              Math.max(...xs) + 2,
              Math.max(...ys) + 2,
            );
            bd += toPath(corners, true);
          }
        }
      }
    }
    if (bd)
      el(
        "path",
        { d: bd, fill: C.block, stroke: C.blockEdge, "stroke-width": 0.8 },
        blocks,
      );

    // Trees
    const trees = this.layer("lTrees");
    const tr = mulberry32(1990);
    const placed: [number, number][] = [];
    const far = (x: number, y: number, m: number) =>
      placed.every(([a, b]) => Math.hypot(a - x, b - y) >= m);

    for (let i = 0; i < 9000 && placed.length < 70; i++) {
      const x = tr() * W,
        y = tr() * MAP_H,
        v = at(x, y);
      if (v === 1 && far(x, y, 20)) placed.push([x, y]);
    }
    for (let i = 0; i < 9000 && placed.length < 45; i++) {
      const x = tr() * W,
        y = tr() * MAP_H;
      if (
        at(x, y) === 0 &&
        at(x + 8, y + 8) === 0 &&
        at(x - 8, y - 8) === 0 &&
        far(x, y, 40)
      )
        placed.push([x, y]);
    }
    for (const [x, y] of placed) {
      const s = 20 + tr() * 12;
      el(
        "use",
        {
          href: "#tree",
          x: r1(x - s / 2),
          y: r1(y - s / 2),
          width: r1(s),
          height: r1(s),
          opacity: (0.5 + tr() * 0.2).toFixed(2),
          transform: `rotate(${Math.round(tr() * 360)} ${r1(x)} ${r1(y)})`,
        },
        trees,
      );
    }
  }

  // ── Drawing: parcel ───────────────────────────────────────────────

  private drawParcel(data: ProcessedMapData | null): void {
    const g = this.layer("lParcel");
    const pj = MAP_DATA.project;
    const pt: [number, number] = [pj.lon, pj.lat];
    let ring: Coord[] | null = null;

    if (data?.buildings?.length) {
      ring = data.buildings.find((b) => pointInRing(pt, b)) ?? null;
      if (!ring) {
        let best = 1e9;
        for (const b of data.buildings) {
          const c = b.reduce(
            (a, p) => [a[0] + p[0] / b.length, a[1] + p[1] / b.length] as Coord,
            [0, 0] as Coord,
          );
          const d = haversine({ lat: c[1], lon: c[0] }, pj);
          if (d < best && d < 30) {
            best = d;
            ring = b;
          }
        }
      }
    }

    const [x, y] = this.P(pj.lon, pj.lat);
    const d = ring
      ? toPath(simplify(this.proj(ring), 0.5), true)
      : `M${x - 22},${y - 16}h44v32h-44Z`;
    el(
      "path",
      {
        d,
        fill: "rgba(198,40,40,0.07)",
        stroke: C.pinProject,
        "stroke-width": 2.5,
        "stroke-dasharray": "8 5",
        "stroke-linejoin": "round",
      },
      g,
    );
  }

  // ── Drawing: pins (real-estate style) ──────────────────────────────

  private drawPins(dist: Record<string, string>): void {
    const pins = this.layer("lPins");
    const labels = this.layer("lLabels");
    clear(this.layers["lLeaders"]);
    this.OBST = [];

    const pj = MAP_DATA.project;
    const poiList = MAP_DATA.pins.filter((p) => p.showOnMap && p.category !== "location");
    const housingList = MAP_DATA.pins.filter((p) => p.showOnMap && p.category === "location");
    const [px, py] = this.P(pj.lon, pj.lat);

    // ── POI landmarks: small subtle dots with large hit area ─────────
    for (const p of poiList) {
      const [x, y] = this.P(p.lon, p.lat);
      const g = el(
        "g",
        {
          class: "pin poi-dot",
          "data-id": p.id,
          "data-x": r1(x),
          "data-y": r1(y),
          tabindex: 0,
          role: "button",
          "aria-label": `${p.name}. Show details`,
        },
        pins,
      );
      // Invisible hit area (24px radius — easy to click/tap)
      el("circle", { cx: r1(x), cy: r1(y), r: 24, fill: "transparent" }, g);
      // Shadow
      el("circle", { cx: r1(x), cy: r1(y + 1), r: 7, fill: "rgba(0,0,0,0.12)" }, g);
      // Dot body
      el("circle", { class: "poi-body", cx: r1(x), cy: r1(y), r: 6, fill: "#8A7E70", stroke: "#FFFFFF", "stroke-width": 2 }, g);
      this.OBST.push(rect(x - 8, y - 8, 16, 16));
    }

    // ── Project pin: keep the red drop pin ──────────────────────────
    const pjBox = rect(px - 18, py - 52, 36, 56);
    this.OBST.push(pjBox);
    const pg = el(
      "g",
      {
        class: "pin",
        "data-id": PROJECT_ID,
        "data-x": r1(px),
        "data-y": r1(py),
        tabindex: 0,
        role: "button",
        "aria-label": `${pj.name} (project). Show details`,
      },
      pins,
    );
    el("ellipse", { cx: r1(px), cy: r1(py), rx: 15, ry: 5, fill: "none", stroke: C.pinProject, "stroke-width": 1.4, opacity: 0.55 }, pg);
    el("ellipse", { cx: r1(px), cy: r1(py), rx: 7, ry: 2.5, fill: "rgba(0,0,0,0.18)" }, pg);
    el("use", { href: "#pin", x: r1(px - 18), y: r1(py - 52), width: 36, height: 52, style: "color:" + C.pinProject }, pg);

    // Project label
    const pl = el(
      "text",
      {
        class: "h halo plabel",
        "data-id": PROJECT_ID,
        "font-size": 28,
        fill: C.pinProject,
        "text-anchor": "middle",
        "letter-spacing": 2,
        text: pj.name.toUpperCase(),
      },
      labels,
    ) as SVGTextElement;
    const pm = this.measure(pl);
    let bestP: { b: Rect; c: number; dx: number } | null = null;
    for (const dx of [0, -60, 60, -120, 120]) {
      const b = rect(px + dx - pm.w / 2, py - 70 - pm.h, pm.w, pm.h);
      const c = this.cost(b, pjBox);
      if (!bestP || c < bestP.c) bestP = { b, c, dx };
      if (c === 0) break;
    }
    pl.setAttribute("x", String(r1(px + bestP!.dx)));
    pl.setAttribute("y", String(r1(bestP!.b.y + pm.h * 0.78)));
    this.OBST.push(bestP!.b);

    // ── Housing markers: Redfin/Zillow price pills ──────────────────
    for (const p of housingList) {
      const [x, y] = this.P(p.lon, p.lat);
      // Find the price from the location pin data
      const locPin = this.locationPins.find((lp) => lp.id === p.id);
      const priceText = locPin ? locPin.info.split(",")[0] || locPin.name : p.name;
      // Use a short label: just the name for now (price added from React side)
      const label = locPin?.name || p.name;

      const g = el(
        "g",
        {
          class: "pin price-pill",
          "data-id": p.id,
          "data-x": r1(x),
          "data-y": r1(y),
          tabindex: 0,
          role: "button",
          "aria-label": `${label}. Show details`,
        },
        pins,
      );

      // Measure text to size the pill
      const tmpText = el("text", {
        class: "b",
        "font-size": 16,
        "font-weight": 700,
        text: label,
        visibility: "hidden",
      }, this.svg) as SVGTextElement;
      const tw = this.measure(tmpText).w;
      tmpText.remove();

      const pillW = Math.max(tw + 20, 60);
      const pillH = 30;
      const pillX = x - pillW / 2;
      const pillY = y - pillH - 8; // pill sits above the point

      // Invisible hit area covering pill + tail + anchor dot (generous padding)
      el("rect", {
        class: "pill-hit",
        x: r1(pillX - 6), y: r1(pillY - 4),
        width: r1(pillW + 12), height: r1(pillH + 20),
        fill: "transparent",
      }, g);

      // Drop shadow
      el("rect", {
        class: "pill-shadow",
        x: r1(pillX + 1), y: r1(pillY + 2),
        width: r1(pillW), height: pillH,
        rx: 15, fill: "rgba(0,0,0,0.15)",
      }, g);

      // Pill body (white)
      el("rect", {
        class: "pill-body",
        x: r1(pillX), y: r1(pillY),
        width: r1(pillW), height: pillH,
        rx: 15,
        fill: "#FFFFFF",
        stroke: "#D6CEC0",
        "stroke-width": 1.2,
      }, g);

      // Tail/arrow pointing down
      const tailX = x;
      const tailY = pillY + pillH;
      el("path", {
        class: "pill-tail",
        d: `M${r1(tailX - 6)},${r1(tailY - 1)}L${r1(tailX)},${r1(tailY + 7)}L${r1(tailX + 6)},${r1(tailY - 1)}Z`,
        fill: "#FFFFFF",
        stroke: "#D6CEC0",
        "stroke-width": 1.2,
        "stroke-linejoin": "round",
      }, g);
      // Cover the tail-body seam
      el("rect", {
        class: "pill-seam",
        x: r1(tailX - 7), y: r1(tailY - 3),
        width: 14, height: 4,
        fill: "#FFFFFF",
      }, g);

      // Price/name text
      el("text", {
        x: r1(x), y: r1(pillY + pillH / 2 + 1),
        class: "b pill-label",
        "font-size": 16,
        "font-weight": 700,
        fill: "#3F372F",
        "text-anchor": "middle",
        "dominant-baseline": "central",
        text: label,
      }, g);

      // Small dot at the actual coordinate
      el("circle", { class: "pill-dot", cx: r1(x), cy: r1(y), r: 4, fill: C.pinLocation, stroke: "#FFFFFF", "stroke-width": 1.5 }, g);

      this.OBST.push(rect(pillX, pillY, pillW, pillH + 10));
    }
  }

  // Info panel removed — real-estate style shows prices directly on pills

  // ── Drawing: road labels ──────────────────────────────────────────

  private drawRoadLabels(): void {
    const g = this.layer("lRoadLabels");
    const named = this.ROADS_PX.filter((r) => r.n && r.c !== "street");
    const byName = new Map<
      string,
      { c: string; parts: [number, number][][] }
    >();

    for (const r of named) {
      if (!byName.has(r.n))
        byName.set(r.n, { c: r.c, parts: [] });
      const o = byName.get(r.n)!;
      o.parts.push(r.pts.slice());
      if (r.c === "arterial") o.c = "arterial";
    }

    const key = (p: [number, number]) =>
      Math.round(p[0] * 2) + "," + Math.round(p[1] * 2);

    const chainsOf = (parts: [number, number][][]) => {
      const segs = parts.slice();
      const out: [number, number][][] = [];
      while (segs.length) {
        let ch = segs.shift()!;
        let grown = true;
        while (grown) {
          grown = false;
          for (let i = 0; i < segs.length; i++) {
            const s = segs[i],
              a = key(ch[0]),
              z = key(ch[ch.length - 1]);
            if (key(s[0]) === z) ch = ch.concat(s.slice(1));
            else if (key(s[s.length - 1]) === z)
              ch = ch.concat(s.slice().reverse().slice(1));
            else if (key(s[s.length - 1]) === a)
              ch = s.concat(ch.slice(1));
            else if (key(s[0]) === a)
              ch = s.slice().reverse().concat(ch.slice(1));
            else continue;
            segs.splice(i, 1);
            grown = true;
            break;
          }
        }
        out.push(ch);
      }
      return out;
    };

    const segVis = (a: [number, number], b: [number, number]) => {
      let t0 = 0,
        t1 = 1;
      const dx = b[0] - a[0],
        dy = b[1] - a[1];
      for (const [p, q] of [
        [-dx, a[0]],
        [dx, W - a[0]],
        [-dy, a[1]],
        [dy, MAP_H - a[1]],
      ] as [number, number][]) {
        if (p === 0) {
          if (q < 0) return 0;
          continue;
        }
        const r = q / p;
        if (p < 0) {
          if (r > t1) return 0;
          if (r > t0) t0 = r;
        } else {
          if (r < t0) return 0;
          if (r < t1) t1 = r;
        }
      }
      return Math.max(0, t1 - t0) * Math.hypot(dx, dy);
    };
    const visLen = (pts: [number, number][]) => {
      let a = 0;
      for (let i = 1; i < pts.length; i++) a += segVis(pts[i - 1], pts[i]);
      return a;
    };

    const cands: {
      name: string;
      c: string;
      pts: [number, number][];
      L: number;
    }[] = [];
    for (const [name, o] of byName) {
      let best: { pts: [number, number][]; L: number } | null = null;
      for (const ch of chainsOf(o.parts)) {
        const L = visLen(ch);
        if (!best || L > best.L) best = { pts: ch, L };
      }
      if (best && best.L > 160) cands.push({ name, c: o.c, ...best });
    }
    cands.sort(
      (a, b) =>
        Number(b.c === "arterial") - Number(a.c === "arterial") || b.L - a.L,
    );

    const defs = this.svg.querySelector("defs")!;
    this.svg.querySelectorAll("[data-roadpath]").forEach((n) => n.remove());

    let placed = 0,
      idn = 0;
    for (const cnd of cands) {
      if (placed >= MAP_DATA.maxRoadLabels) break;
      let pts = simplify(cnd.pts, 5);
      if (pts[pts.length - 1][0] < pts[0][0]) pts = pts.slice().reverse();
      const id = "rp" + idn++;

      const path = el(
        "path",
        { id, d: toPath(pts), "data-roadpath": "1", fill: "none" },
        defs,
      ) as SVGPathElement;
      const text = el(
        "text",
        {
          class:
            "b " + (cnd.c === "arterial" ? "halo-w" : "halo"),
          "font-size": 15,
          "font-weight": 600,
          fill: C.roadLabel,
          "letter-spacing": 1,
          dy: "0.35em",
        },
        g,
      ) as SVGTextElement;
      const tp = el(
        "textPath",
        { startOffset: 0, text: cnd.name },
        text,
      );
      tp.setAttribute("href", "#" + id);

      const TL = text.getComputedTextLength();
      const PL = path.getTotalLength();
      if (TL + 30 > PL) {
        text.remove();
        continue;
      }

      let bestOff: { o: number; v: number; boxes: Rect[] } | null = null;
      for (let o = 15; o <= PL - TL - 15; o += 12) {
        const samples: { x: number; y: number; ang: number }[] = [];
        const N = 8;
        let ok = true;
        for (let i = 0; i <= N; i++) {
          const s = o + (TL * i) / N;
          const a = path.getPointAtLength(s);
          const b2 = path.getPointAtLength(Math.min(PL, s + 3));
          const ang = Math.atan2(b2.y - a.y, b2.x - a.x);
          if (Math.cos(ang) < 0.05) {
            ok = false;
            break;
          }
          samples.push({ x: a.x, y: a.y, ang });
        }
        if (!ok) continue;
        let turn = 0;
        for (let i = 1; i < samples.length; i++) {
          let d = Math.abs(samples[i].ang - samples[i - 1].ang);
          if (d > Math.PI) d = 2 * Math.PI - d;
          turn = Math.max(turn, d);
        }
        if (turn > 0.35) continue;
        const boxes = samples.map((s) => rect(s.x - 9, s.y - 9, 18, 18));
        let c = 0;
        for (const bx of boxes) c += this.cost(bx);
        if (c > 0) continue;
        const v = Math.abs(o + TL / 2 - PL / 2);
        if (!bestOff || v < bestOff.v) bestOff = { o, v, boxes };
      }

      if (!bestOff) {
        text.remove();
        continue;
      }
      tp.setAttribute("startOffset", String(r1(bestOff.o)));
      this.OBST.push(...bestOff.boxes);
      placed++;
    }
  }

  // ── Drawing: neighbourhood labels ─────────────────────────────────

  private drawNeighbourhoods(): void {
    const g = this.layer("lHoods");
    for (const n of MAP_DATA.neighbourhoods) {
      const [x, y] = this.P(n.lon, n.lat);
      const t = el(
        "text",
        {
          x: r1(x),
          y: r1(y),
          class: "b",
          "font-size": 16,
          "font-weight": 600,
          fill: C.body,
          opacity: 0.42,
          "letter-spacing": 5,
          "text-anchor": "middle",
          text: n.name.toUpperCase(),
        },
        g,
      ) as SVGTextElement;
      const b = t.getBBox();
      const box = inflate(rect(b.x, b.y, b.width, b.height), 6);
      if (this.cost(box) > 0) t.remove();
      else this.OBST.push(box);
    }
  }
}
