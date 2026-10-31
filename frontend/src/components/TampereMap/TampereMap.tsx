import { useEffect, useMemo, useRef, useState } from "react";
import type { HousingOption } from "../../lib/housing";
import "./TampereMap.css";

type TampereMapProps = {
  options: HousingOption[];
  selectedHousingId: string | null;
  onSelectHousing: (id: string) => void;
};

function TampereMap({ options, selectedHousingId, onSelectHousing }: TampereMapProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [mapReady, setMapReady] = useState(false);
  const [showPOI, setShowPOI] = useState(false);

  const optionsKey = useMemo(
    () => options.map((o) => o.id + ":" + o.total).join(","),
    [options],
  );

  // ── Listen for messages from the iframe ───────────────────────────

  useEffect(() => {
    const handler = (e: MessageEvent) => {
      const m = e.data;
      if (!m || typeof m !== "object" || typeof m.type !== "string") return;
      if (m.type === "tampere-map:ready") setMapReady(true);
      if (m.type === "tampere-map:pin-click" && m.sourceId) onSelectHousing(String(m.sourceId));
      if (m.type === "tampere-map:card-closed") onSelectHousing("");
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [onSelectHousing]);

  // ── Send housing options to iframe ────────────────────────────────

  useEffect(() => {
    if (!mapReady) return;
    const w = iframeRef.current?.contentWindow;
    if (!w) return;

    w.postMessage({ type: "tampere-map:clear-locations" }, "*");
    if (options.length === 0) return;

    const locations = options.map((opt) => ({
      id: opt.id,
      address: "€" + opt.total + " · " + opt.location.address,
      city: opt.location.city,
      postal_code: opt.location.postal_code,
      country: opt.location.country,
      latitude: opt.location.latitude,
      longitude: opt.location.longitude,
    }));

    w.postMessage({ type: "tampere-map:add-locations", locations, options: { fit: false } }, "*");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optionsKey, mapReady]);

  // ── Sync POI toggle ───────────────────────────────────────────────

  useEffect(() => {
    if (!mapReady) return;
    const w = iframeRef.current?.contentWindow;
    if (!w) return;
    w.postMessage({ type: "tampere-map:show-poi", show: showPOI }, "*");
  }, [showPOI, mapReady]);

  // ── Focus selected housing — zoom + pulse ring ─────────────────────

  useEffect(() => {
    if (!mapReady) return;
    const w = iframeRef.current?.contentWindow;
    if (!w) return;
    w.postMessage({
      type: "tampere-map:focus-pin",
      id: selectedHousingId ? "loc:" + selectedHousingId : null,
    }, "*");
  }, [selectedHousingId, mapReady]);

  // ── Render ────────────────────────────────────────────────────────

  return (
    <div className="tampere-map">
      <div className="tampere-map__filters">
        <button
          type="button"
          className={`tampere-map__filter-btn${showPOI ? " tampere-map__filter-btn--active" : ""}`}
          onClick={() => setShowPOI((v) => !v)}
          aria-pressed={showPOI}
        >
          {showPOI ? "Hide landmarks" : "Show landmarks"}
        </button>
      </div>
      <iframe
        ref={iframeRef}
        className="tampere-map__iframe"
        src="/tampere-map/index.html"
        title="Location map of central Tampere"
        allow="clipboard-write"
      />
    </div>
  );
}

export default TampereMap;
