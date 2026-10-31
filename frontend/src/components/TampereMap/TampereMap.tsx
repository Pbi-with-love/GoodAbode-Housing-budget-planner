import { useEffect, useMemo, useRef, useState } from "react";
import type { HousingOption } from "../../lib/housing";
import "./TampereMap.css";

type TampereMapProps = {
  options: HousingOption[];
  selectedHousingId: string | null;
  onSelectHousing: (id: string) => void;
};

/**
 * Embeds the full Tampere poster map prototype (public/tampere-map/index.html)
 * as an iframe. Housing options are sent to the map via postMessage using the
 * TampereMap.addLocations() API built into the prototype.
 */
function TampereMap({ options, selectedHousingId, onSelectHousing }: TampereMapProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [mapReady, setMapReady] = useState(false);

  // Stable key for options
  const optionsKey = useMemo(
    () => options.map((o) => o.id + ":" + o.total).join(","),
    [options],
  );

  // ── Listen for messages from the iframe ───────────────────────────

  useEffect(() => {
    const handler = (e: MessageEvent) => {
      const m = e.data;
      if (!m || typeof m !== "object" || typeof m.type !== "string") return;

      if (m.type === "tampere-map:ready") {
        setMapReady(true);
      }

      if (m.type === "tampere-map:pin-click" && m.sourceId) {
        onSelectHousing(String(m.sourceId));
      }
    };

    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [onSelectHousing]);

  // ── Send housing options to iframe when ready ─────────────────────

  useEffect(() => {
    if (!mapReady) return;
    const iframe = iframeRef.current;
    if (!iframe?.contentWindow) return;

    // Clear existing locations
    iframe.contentWindow.postMessage(
      { type: "tampere-map:clear-locations" },
      "*",
    );

    if (options.length === 0) return;

    // Convert HousingOption[] to Location[] for the map's API
    const locations = options.map((opt) => ({
      id: opt.id,
      address: "€" + opt.total + " · " + opt.location.address,
      city: opt.location.city,
      postal_code: opt.location.postal_code,
      country: opt.location.country,
      latitude: opt.location.latitude,
      longitude: opt.location.longitude,
    }));

    iframe.contentWindow.postMessage(
      { type: "tampere-map:add-locations", locations, options: { fit: false } },
      "*",
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optionsKey, mapReady]);

  // ── Highlight selected housing in the map ─────────────────────────

  useEffect(() => {
    if (!mapReady) return;
    const iframe = iframeRef.current;
    if (!iframe?.contentWindow) return;

    // The map uses "loc:<id>" as the internal pin ID for locations
    // We can send a highlight message
    iframe.contentWindow.postMessage(
      { type: "tampere-map:highlight", id: selectedHousingId ? "loc:" + selectedHousingId : null },
      "*",
    );
  }, [selectedHousingId, mapReady]);

  // ── Render ────────────────────────────────────────────────────────

  return (
    <div className="tampere-map">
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
