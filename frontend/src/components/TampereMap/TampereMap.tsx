import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { HousingOption } from "../../lib/housing";
import MapEngine, { haversine, fmtKm } from "./mapEngine";
import { MAP_DATA, PRECOMPUTED_DISTANCES, PRECOMPUTED_META, PROJECT_ID } from "./mapData";
import type { LocationPin, ProcessedMapData } from "./mapTypes";
import "./TampereMap.css";

type TampereMapProps = {
  options: HousingOption[];
  selectedHousingId: string | null;
  onSelectHousing: (id: string) => void;
};

const DIRS = [
  "north", "north-east", "east", "south-east",
  "south", "south-west", "west", "north-west",
];

function bearing(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
): number {
  const t = Math.PI / 180;
  const y = Math.sin((b.lon - a.lon) * t) * Math.cos(b.lat * t);
  const x =
    Math.cos(a.lat * t) * Math.sin(b.lat * t) -
    Math.sin(a.lat * t) * Math.cos(b.lat * t) * Math.cos((b.lon - a.lon) * t);
  return (Math.atan2(y, x) / t + 360) % 360;
}

const mins = (s: number): string => {
  const m = Math.max(1, Math.round(s / 60));
  return m < 60 ? m + " min" : Math.floor(m / 60) + " h " + (m % 60) + " min";
};

const gmaps = (p: { lat: number; lon: number }) =>
  "https://www.google.com/maps/search/?api=1&query=" +
  p.lat.toFixed(6) + "," + p.lon.toFixed(6);

const CAT: Record<string, string> = {
  connectivity: "Connectivity",
  hospital: "Hospital",
  landmark: "Landmark",
  location: "Location",
};

function TampereMap({ options, selectedHousingId, onSelectHousing }: TampereMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const engineRef = useRef<MapEngine | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const distRef = useRef<Record<string, string>>({ ...PRECOMPUTED_DISTANCES });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openPinId, setOpenPinId] = useState<string | null>(null);
  const [cardPos, setCardPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const [mapDataLoaded, setMapDataLoaded] = useState(false);

  // Stable key to avoid re-rendering pins when options reference changes
  // but content is the same
  const optionsKey = useMemo(
    () => options.map((o) => o.id + ":" + o.total).join(","),
    [options],
  );

  // ── Fetch map data + initialize engine ────────────────────────────

  useEffect(() => {
    const controller = new AbortController();
    let engine: MapEngine | null = null;

    async function loadMap() {
      try {
        const res = await fetch("/data/tampere-map.json", {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error("Failed to load map data");
        const data: ProcessedMapData = await res.json();

        if (controller.signal.aborted) return;

        const svg = svgRef.current;
        if (!svg) return;

        engine = new MapEngine();
        engine.init(svg);
        engine.renderAll(data, distRef.current);
        engineRef.current = engine;
        setMapDataLoaded(true);
        setLoading(false);
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        setError((e as Error).message);
        setLoading(false);
      }
    }

    void loadMap();

    return () => {
      controller.abort();
      if (engine) engine.destroy();
    };
  }, []);

  // ── Sync housing options → location pins ──────────────────────────

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !mapDataLoaded) return;

    engine.clearLocationPins();

    if (options.length === 0) {
      // Re-render overlays without location pins
      engine.addLocationPins([], distRef.current);
      return;
    }

    const pins: LocationPin[] = options.map((opt) => ({
      id: "housing:" + opt.id,
      // Show price as the pill label (Redfin/Zillow style)
      name: "€" + opt.total,
      lat: opt.location.latitude,
      lon: opt.location.longitude,
      address: opt.location.address,
      info: [
        opt.location.address,
        [opt.location.postal_code, opt.location.city].filter(Boolean).join(" "),
      ].filter(Boolean).join(", "),
      sourceId: opt.id,
    }));

    engine.addLocationPins(pins, distRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optionsKey, mapDataLoaded]);

  // ── Sync selectedHousingId → highlight ────────────────────────────

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !mapDataLoaded) return;

    if (selectedHousingId) {
      engine.setHighlight("housing:" + selectedHousingId);
    } else {
      engine.setHighlight(openPinId);
    }
  }, [selectedHousingId, mapDataLoaded, openPinId]);

  // ── Card positioning ──────────────────────────────────────────────

  const positionCard = useCallback((pinId: string) => {
    const svg = svgRef.current;
    const container = containerRef.current;
    const card = cardRef.current;
    if (!svg || !container || !card) return;

    const anchor =
      svg.querySelector(`.pin[data-id="${CSS.escape(pinId)}"]`) ||
      svg.querySelector(`.srow[data-id="${CSS.escape(pinId)}"]`);
    if (!anchor) return;

    const pr = container.getBoundingClientRect();
    const ar = anchor.getBoundingClientRect();
    const sr = svg.getBoundingClientRect();
    const cw = card.offsetWidth;
    const ch = card.offsetHeight;

    let left = ar.right - pr.left + 14;
    if (ar.right + 14 + cw > sr.right) left = ar.left - pr.left - 14 - cw;
    if (left < sr.left - pr.left + 8)
      left = Math.max(
        sr.left - pr.left + 8,
        Math.min(ar.left - pr.left, sr.right - pr.left - cw - 8),
      );

    let top = ar.top - pr.top + ar.height / 2 - ch / 2;
    top = Math.max(
      sr.top - pr.top + 8,
      Math.min(top, sr.bottom - pr.top - ch - 8),
    );

    setCardPos({ left: Math.round(left), top: Math.round(top) });
  }, []);

  // Re-position on resize
  useEffect(() => {
    if (!openPinId) return;
    const handler = () => positionCard(openPinId);
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, [openPinId, positionCard]);

  // Position card after it renders
  useEffect(() => {
    if (openPinId) {
      requestAnimationFrame(() => positionCard(openPinId));
    }
  }, [openPinId, positionCard]);

  // ── Event handlers ────────────────────────────────────────────────

  const handleSvgClick = useCallback(
    (e: React.MouseEvent) => {
      const target = e.target as Element;
      const node = target.closest?.("[data-id]");
      const svg = svgRef.current;
      if (!node || !svg?.contains(node)) {
        setOpenPinId(null);
        engineRef.current?.setHighlight(null);
        return;
      }

      const id = (node as HTMLElement).dataset.id!;

      // If it's a housing pin, also fire selection
      if (id.startsWith("housing:")) {
        const sourceId = id.slice("housing:".length);
        onSelectHousing(sourceId);
      }

      if (openPinId === id) {
        setOpenPinId(null);
        engineRef.current?.setHighlight(null);
      } else {
        setOpenPinId(id);
        engineRef.current?.setHighlight(id);
      }
    },
    [openPinId, onSelectHousing],
  );

  const handleSvgKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const target = e.target as Element;
      if (!target.classList?.contains("pin")) return;
      e.preventDefault();
      const id = (target as HTMLElement).dataset.id!;
      if (id.startsWith("housing:")) {
        onSelectHousing(id.slice("housing:".length));
      }
      setOpenPinId(id);
      engineRef.current?.setHighlight(id);
    },
    [onSelectHousing],
  );

  const hoverIdRef = useRef<string | null>(null);
  const [showHint, setShowHint] = useState(false);
  const hintTimerRef = useRef(0);

  const handleSvgPointerOver = useCallback(
    (e: React.PointerEvent) => {
      const target = e.target as Element;
      const node = target.closest?.("[data-id]");
      const svg = svgRef.current;
      if (!node || !svg?.contains(node)) return;
      const id = (node as HTMLElement).dataset.id!;
      if (id === hoverIdRef.current) return;
      hoverIdRef.current = id;
      engineRef.current?.setHighlight(id);
    },
    [],
  );

  const handleSvgPointerLeave = useCallback(
    () => {
      hoverIdRef.current = null;
      engineRef.current?.setHighlight(openPinId);
    },
    [openPinId],
  );

  // ── Zoom: Ctrl+scroll ─────────────────────────────────────────────

  useEffect(() => {
    const svg = svgRef.current;
    const engine = engineRef.current;
    if (!svg || !engine || !mapDataLoaded) return;

    const handler = (e: WheelEvent) => {
      const pt = engine.svgPoint(e);
      if (pt.y > 1380) return;
      if (!(e.ctrlKey || e.metaKey)) {
        setShowHint(true);
        clearTimeout(hintTimerRef.current);
        hintTimerRef.current = window.setTimeout(() => setShowHint(false), 1300);
        return;
      }
      e.preventDefault();
      setShowHint(false);
      const unit = e.deltaMode === 1 ? 0.05 : 0.0022;
      engine.zoomAt(pt.x, pt.y, Math.exp(-e.deltaY * unit));
    };

    svg.addEventListener("wheel", handler, { passive: false });
    return () => svg.removeEventListener("wheel", handler);
  }, [mapDataLoaded]);

  // ── Pan: drag ─────────────────────────────────────────────────────

  useEffect(() => {
    const svg = svgRef.current;
    const engine = engineRef.current;
    if (!svg || !engine || !mapDataLoaded) return;

    let pan: { x: number; y: number; tx: number; ty: number; moved: boolean; id: number } | null = null;
    let suppressNextClick = false;

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if ((e.target as Element)?.closest?.("[data-id]")) return; // don't pan from pins
      const pt = engine.svgPoint(e);
      if (pt.y > 1380) return;
      pan = { x: pt.x, y: pt.y, tx: engine.VIEW.tx, ty: engine.VIEW.ty, moved: false, id: e.pointerId };
    };

    const onMove = (e: PointerEvent) => {
      if (!pan || pan.id !== e.pointerId) return;
      const pt = engine.svgPoint(e);
      const dx = pt.x - pan.x;
      const dy = pt.y - pan.y;
      if (!pan.moved && Math.hypot(dx, dy) > 5) {
        pan.moved = true;
        try { svg.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        svg.classList.add("panning");
      }
      if (pan.moved) {
        engine.VIEW.tx = pan.tx + dx;
        engine.VIEW.ty = pan.ty + dy;
        engine.applyView();
      }
    };

    const onUp = (e: PointerEvent) => {
      if (!pan || pan.id !== e.pointerId) return;
      if (pan.moved) {
        suppressNextClick = true;
        setTimeout(() => { suppressNextClick = false; }, 300);
      }
      pan = null;
      svg.classList.remove("panning");
    };

    const onClick = (e: MouseEvent) => {
      if (suppressNextClick) { e.stopPropagation(); suppressNextClick = false; }
    };

    svg.addEventListener("pointerdown", onDown);
    svg.addEventListener("pointermove", onMove);
    svg.addEventListener("pointerup", onUp);
    svg.addEventListener("pointercancel", onUp);
    svg.addEventListener("click", onClick, true); // capture phase

    return () => {
      svg.removeEventListener("pointerdown", onDown);
      svg.removeEventListener("pointermove", onMove);
      svg.removeEventListener("pointerup", onUp);
      svg.removeEventListener("pointercancel", onUp);
      svg.removeEventListener("click", onClick, true);
    };
  }, [mapDataLoaded]);

  // ── Double-click to zoom in ───────────────────────────────────────

  useEffect(() => {
    const svg = svgRef.current;
    const engine = engineRef.current;
    if (!svg || !engine || !mapDataLoaded) return;

    const handler = (e: MouseEvent) => {
      if ((e.target as Element)?.closest?.("[data-id]")) return;
      const pt = engine.svgPoint(e);
      if (pt.y > 1380) return;
      e.preventDefault();
      const k = Math.min(3, engine.VIEW.k * 2);
      const g = k / engine.VIEW.k;
      void engine.animateTo(k, pt.x - (pt.x - engine.VIEW.tx) * g, pt.y - (pt.y - engine.VIEW.ty) * g, 300);
    };

    svg.addEventListener("dblclick", handler);
    return () => svg.removeEventListener("dblclick", handler);
  }, [mapDataLoaded]);

  // Close card on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape" && openPinId) {
        const id = openPinId;
        setOpenPinId(null);
        engineRef.current?.setHighlight(null);
        const pin = svgRef.current?.querySelector(
          `.pin[data-id="${CSS.escape(id)}"]`,
        ) as HTMLElement | null;
        pin?.focus();
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [openPinId]);

  // Close on outside click
  useEffect(() => {
    if (!openPinId) return;
    const handler = (e: PointerEvent) => {
      const target = e.target as Element;
      const card = cardRef.current;
      const svg = svgRef.current;
      if (card?.contains(target) || svg?.contains(target)) return;
      setOpenPinId(null);
      engineRef.current?.setHighlight(null);
    };
    document.addEventListener("pointerdown", handler);
    return () => document.removeEventListener("pointerdown", handler);
  }, [openPinId]);

  // ── Card content ──────────────────────────────────────────────────

  function renderCard() {
    if (!openPinId) return null;

    const pj = MAP_DATA.project;

    // Project pin
    if (openPinId === PROJECT_ID) {
      return (
        <div
          ref={cardRef}
          className="tampere-card"
          style={{ left: cardPos.left, top: cardPos.top }}
          role="dialog"
          aria-label="Place details"
        >
          <div className="tampere-card__top">
            <span className="tampere-card__chip tampere-card__chip--project">
              Project
            </span>
            <button
              className="tampere-card__close"
              type="button"
              onClick={() => { setOpenPinId(null); engineRef.current?.setHighlight(null); }}
              aria-label="Close"
            >
              &times;
            </button>
          </div>
          <h3>{pj.name}</h3>
          <p className="tampere-card__desc">{pj.info}</p>
          <dl>
            <dt>Address</dt>
            <dd>{pj.addressLines.join(", ")}</dd>
            <dt>Coordinates</dt>
            <dd>{pj.lat.toFixed(5)}, {pj.lon.toFixed(5)}</dd>
          </dl>
          <div className="tampere-card__actions">
            <a href={gmaps(pj)} target="_blank" rel="noopener noreferrer">
              Open in Google Maps
            </a>
          </div>
        </div>
      );
    }

    // Housing pin
    if (openPinId.startsWith("housing:")) {
      const optId = openPinId.slice("housing:".length);
      const opt = options.find((o) => o.id === optId);
      if (!opt) return null;
      const loc = opt.location;
      const d = haversine(pj, { lat: loc.latitude, lon: loc.longitude });
      return (
        <div
          ref={cardRef}
          className="tampere-card"
          style={{ left: cardPos.left, top: cardPos.top }}
          role="dialog"
          aria-label="Place details"
        >
          <div className="tampere-card__top">
            <span className="tampere-card__chip tampere-card__chip--location">
              Housing
            </span>
            <button
              className="tampere-card__close"
              type="button"
              onClick={() => { setOpenPinId(null); engineRef.current?.setHighlight(null); }}
              aria-label="Close"
            >
              &times;
            </button>
          </div>
          <h3>{opt.name}</h3>
          <dl>
            <dt>Address</dt>
            <dd>{loc.address}</dd>
            {(loc.postal_code || loc.city) && (
              <>
                <dt>City</dt>
                <dd>{[loc.postal_code, loc.city].filter(Boolean).join(" ")}</dd>
              </>
            )}
            <dt>Distance</dt>
            <dd>~{fmtKm(d)} from project</dd>
            <dt>Monthly cost</dt>
            <dd>{opt.total} &euro; / month</dd>
          </dl>
          <div className="tampere-card__actions">
            <a
              href={gmaps({ lat: loc.latitude, lon: loc.longitude })}
              target="_blank"
              rel="noopener noreferrer"
            >
              Google Maps
            </a>
          </div>
        </div>
      );
    }

    // POI pin
    const pin = MAP_DATA.pins.find((p) => p.id === openPinId);
    if (!pin) return null;
    const meta = PRECOMPUTED_META[pin.id];
    const straight = meta?.straightM ?? haversine(pj, pin);

    const rows: [string, string][] = [];
    if (meta?.roadM != null) rows.push(["By road", fmtKm(meta.roadM)]);
    if (meta?.durS != null) rows.push(["Drive", "about " + mins(meta.durS)]);
    const walkM = meta?.roadM ?? straight * 1.3;
    if (walkM < 6000) rows.push(["Walk", "about " + mins(walkM / 1.33)]);
    rows.push([
      "Straight line",
      fmtKm(straight) +
        " to the " +
        DIRS[Math.round(bearing(pj, pin) / 45) % 8],
    ]);
    rows.push(["Coordinates", pin.lat.toFixed(5) + ", " + pin.lon.toFixed(5)]);

    return (
      <div
        ref={cardRef}
        className="tampere-card"
        style={{ left: cardPos.left, top: cardPos.top }}
        role="dialog"
        aria-label="Place details"
      >
        <div className="tampere-card__top">
          <span className="tampere-card__chip">
            {CAT[pin.category] || pin.category}
          </span>
          <button
            className="tampere-card__close"
            type="button"
            onClick={() => { setOpenPinId(null); engineRef.current?.setHighlight(null); }}
            aria-label="Close"
          >
            &times;
          </button>
        </div>
        <h3>{pin.name}</h3>
        {pin.info && <p className="tampere-card__desc">{pin.info}</p>}
        <dl>
          {rows.map(([label, value]) => (
            <span key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </span>
          ))}
        </dl>
        <div className="tampere-card__actions">
          <button type="button" className="primary" disabled>
            Show route
          </button>
          <a href={gmaps(pin)} target="_blank" rel="noopener noreferrer">
            Google Maps
          </a>
        </div>
      </div>
    );
  }

  // ── Render ────────────────────────────────────────────────────────

  if (error) {
    return <div className="tampere-map__error">Map could not be loaded: {error}</div>;
  }

  return (
    <div className="tampere-map" ref={containerRef}>
      {loading && (
        <div className="tampere-map__loading" role="status">
          Loading map…
        </div>
      )}
      <svg
        ref={svgRef}
        className="tampere-map__svg"
        viewBox="0 0 1200 1380"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-labelledby="tampereMapTitle"
        onClick={handleSvgClick}
        onKeyDown={handleSvgKeyDown}
        onPointerOver={handleSvgPointerOver}
        onPointerLeave={handleSvgPointerLeave}
        tabIndex={0}
        style={loading ? { display: "none" } : { touchAction: "pan-y", cursor: "grab" }}
      >
        <title id="tampereMapTitle">
          Location map of central Tampere
        </title>
        <defs>
          <style>{`
            .h { font-family: Cinzel, "Trajan Pro", Georgia, serif; font-weight: 700; }
            .b { font-family: Montserrat, "Helvetica Neue", Arial, sans-serif; }
            .halo { paint-order: stroke; stroke: #F3EBDD; stroke-width: 6px; stroke-linejoin: round; }
            .halo-w { paint-order: stroke; stroke: #FFFFFF; stroke-width: 5px; stroke-linejoin: round; }
          `}</style>
          <symbol id="pin" viewBox="0 0 36 52" overflow="visible">
            <path
              d="M18 1C8.6 1 1 8.6 1 18c0 12.6 14.2 28.4 16.2 30.6a1.1 1.1 0 0 0 1.6 0C20.8 46.4 35 30.6 35 18 35 8.6 27.4 1 18 1Z"
              fill="currentColor"
            />
            <circle cx="18" cy="18" r="7.5" fill="#F3EBDD" />
            <circle cx="18" cy="18" r="3.2" fill="currentColor" />
          </symbol>
          <symbol id="tree" viewBox="-13 -13 26 26" overflow="visible">
            <g fill="#D8CDB8" stroke="#A99B82" strokeWidth="0.9">
              <circle cx="-4" cy="-2.5" r="6.2" />
              <circle cx="3.8" cy="-3.6" r="6" />
              <circle cx="4.2" cy="3.6" r="5.6" />
              <circle cx="-2.6" cy="4.4" r="6" />
            </g>
            <circle r="1.7" fill="#A99B82" />
          </symbol>
          <clipPath id="mapClip">
            <rect x="0" y="0" width="1200" height="1380" />
          </clipPath>
          <filter id="soft" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="22" />
          </filter>
        </defs>
        <rect width="1200" height="1380" fill="#F3EBDD" />
        <g clipPath="url(#mapClip)" />
      </svg>
      {!loading && (
        <div className="tampere-zoom" role="group" aria-label="Map view">
          <button type="button" aria-label="Zoom in" onClick={() => engineRef.current?.zoomIn()}>+</button>
          <button type="button" aria-label="Zoom out" onClick={() => engineRef.current?.zoomOut()}>&minus;</button>
          <button type="button" onClick={() => engineRef.current?.zoomToCity()}>Whole city</button>
          <button type="button" onClick={() => engineRef.current?.resetView()}>Reset view</button>
        </div>
      )}
      {showHint && (
        <div className="tampere-hint">
          Hold Ctrl ({navigator.platform?.includes("Mac") ? "⌘" : "Ctrl"}) and scroll to zoom. Drag to move.
        </div>
      )}
      {renderCard()}
    </div>
  );
}

export default TampereMap;
