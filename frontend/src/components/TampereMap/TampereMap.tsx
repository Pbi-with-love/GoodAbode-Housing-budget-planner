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
      // Re-render without location pins
      engine.renderPins(distRef.current);
      engine.renderRoadLabels();
      engine.renderNeighbourhoods();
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

  const handleSvgPointerOver = useCallback(
    (e: React.PointerEvent) => {
      const target = e.target as Element;
      const node = target.closest?.("[data-id]");
      const svg = svgRef.current;
      if (!node || !svg?.contains(node)) return;
      const id = (node as HTMLElement).dataset.id!;
      if (id !== openPinId) engineRef.current?.setHighlight(id);
    },
    [openPinId],
  );

  const handleSvgPointerOut = useCallback(
    (e: React.PointerEvent) => {
      const target = e.target as Element;
      const node = target.closest?.("[data-id]");
      const svg = svgRef.current;
      if (!node || !svg?.contains(node)) return;
      const id = (node as HTMLElement).dataset.id!;
      if (id !== openPinId) {
        // Restore open pin highlight or clear
        engineRef.current?.setHighlight(openPinId);
      }
    },
    [openPinId],
  );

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
        onPointerOut={handleSvgPointerOut}
        style={loading ? { display: "none" } : undefined}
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
      {renderCard()}
    </div>
  );
}

export default TampereMap;
