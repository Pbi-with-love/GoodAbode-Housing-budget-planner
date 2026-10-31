#!/usr/bin/env node
/**
 * Pre-process the raw Overpass API export into compact map data
 * for the Tampere poster map component.
 *
 * Usage: node scripts/process-map-data.mjs
 * Output: public/data/tampere-map.json
 */

import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const INPUT = resolve(__dirname, "../public/tampere-map/export.json");
const OUTPUT = resolve(__dirname, "../public/tampere-map/processed.json");

// --- Classification ---

function roadClass(highway) {
  if (/^(motorway|trunk|primary)$/.test(highway)) return "arterial";
  if (
    /^(secondary|tertiary|motorway_link|trunk_link|primary_link|secondary_link)$/.test(
      highway,
    )
  )
    return "minor";
  return "street";
}

// Round to 5 decimal places (~1 m precision)
const rnd = (v) => +Number(v).toFixed(5);
const rnd6 = (p) => [rnd(+p.lon), rnd(+p.lat)];

// --- Ring assembly (for multipolygon relations) ---

function assembleRings(members) {
  const segs = members
    .filter((m) => m.type === "way" && Array.isArray(m.geometry))
    .map((m) => m.geometry.filter(Boolean).map(rnd6))
    .filter((g) => g.length > 1);

  const k = (p) => p[0] + "," + p[1];
  const rings = [];

  while (segs.length) {
    let ring = segs.shift().slice();
    let guard = 0;
    while (k(ring[0]) !== k(ring[ring.length - 1]) && guard++ < 20000) {
      const end = k(ring[ring.length - 1]);
      let idx = segs.findIndex((s) => k(s[0]) === end);
      let rev = false;
      if (idx < 0) {
        idx = segs.findIndex((s) => k(s[s.length - 1]) === end);
        rev = true;
      }
      if (idx < 0) break;
      let s = segs.splice(idx, 1)[0];
      if (rev) s = s.slice().reverse();
      ring = ring.concat(s.slice(1));
    }
    rings.push(ring);
  }
  return rings;
}

// --- Process Overpass JSON ---

function processOverpass(json) {
  const out = {
    roads: [],
    rails: [],
    waterAreas: [],
    waterLines: [],
    parks: [],
    buildings: [],
  };

  for (const e of json.elements || []) {
    const t = e.tags || {};

    if (e.type === "way") {
      const g = (e.geometry || []).filter(Boolean).map(rnd6);
      if (g.length < 2) continue;
      const tunnel = t.tunnel && t.tunnel !== "no";

      if (t.highway) {
        if (tunnel || t.area === "yes") continue;
        out.roads.push({ c: roadClass(t.highway), n: t.name || "", g });
      } else if (t.railway === "rail") {
        if (t.service || tunnel) continue;
        out.rails.push(g);
      } else if (t.building) {
        out.buildings.push(g);
      } else if (t.natural === "water" || t.waterway === "riverbank") {
        out.waterAreas.push([g]);
      } else if (t.waterway) {
        out.waterLines.push(g);
      } else {
        out.parks.push([g]);
      }
    } else if (e.type === "relation") {
      const rings = assembleRings(e.members || []);
      if (!rings.length) continue;
      if (t.natural === "water") out.waterAreas.push(rings);
      else out.parks.push(rings);
    }
  }
  return out;
}

// --- Fetch lake outlines from Nominatim ---

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchLakes() {
  const lakes = [];
  for (const name of ["Näsijärvi", "Pyhäjärvi"]) {
    try {
      const url =
        "https://nominatim.openstreetmap.org/search?format=geojson&polygon_geojson=1&polygon_threshold=0.00015&limit=3" +
        "&bounded=1&viewbox=23.55,61.62,24.05,61.38&q=" +
        encodeURIComponent(name + ", Tampere") +
        "&accept-language=fi,en";

      const res = await fetch(url, {
        headers: { "User-Agent": "tampere-map-build/1.0" },
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const j = await res.json();
      const f = (j.features || []).find(
        (f) => f.geometry && /Polygon/.test(f.geometry.type),
      );

      if (f) {
        const rings =
          f.geometry.type === "Polygon"
            ? f.geometry.coordinates
            : f.geometry.coordinates.flat();
        lakes.push(rings.map((r) => r.map((p) => [rnd(p[0]), rnd(p[1])])));
        console.log(`  ✓ ${name}: ${rings.length} ring(s)`);
      } else {
        console.warn(`  ⚠ ${name}: no polygon found in response`);
      }
    } catch (e) {
      console.warn(`  ⚠ ${name}: ${e.message}`);
    }
    await sleep(1200); // respect Nominatim rate limit
  }
  return lakes;
}

// --- Main ---

async function main() {
  console.log("Reading export.json...");
  const raw = JSON.parse(readFileSync(INPUT, "utf8"));
  console.log(`  ${(raw.elements || []).length} elements`);

  console.log("Processing Overpass data...");
  const data = processOverpass(raw);

  console.log("Fetching lake outlines from Nominatim...");
  const lakes = await fetchLakes();
  data.waterAreas.push(...lakes);
  data.lakesFound = lakes.length;

  console.log("Writing output...");
  const json = JSON.stringify(data);
  writeFileSync(OUTPUT, json);

  const sizeMB = (Buffer.byteLength(json) / 1024 / 1024).toFixed(1);
  console.log(`\nDone! ${OUTPUT}`);
  console.log(`  roads:      ${data.roads.length}`);
  console.log(`  rails:      ${data.rails.length}`);
  console.log(`  waterAreas: ${data.waterAreas.length}`);
  console.log(`  waterLines: ${data.waterLines.length}`);
  console.log(`  parks:      ${data.parks.length}`);
  console.log(`  buildings:  ${data.buildings.length}`);
  console.log(`  lakesFound: ${data.lakesFound}`);
  console.log(`  file size:  ${sizeMB} MB`);
}

main().catch((e) => {
  console.error("Fatal:", e.message);
  process.exit(1);
});
