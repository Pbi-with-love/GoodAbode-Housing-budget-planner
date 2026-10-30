/** Types for the Tampere poster map data and rendering engine. */

export type ProcessedMapData = {
  roads: { c: "arterial" | "minor" | "street"; n: string; g: Coord[] }[];
  rails: Coord[][];
  waterAreas: Coord[][][];
  waterLines: Coord[][];
  parks: Coord[][][];
  buildings: Coord[][];
  lakesFound: number;
};

/** [longitude, latitude] */
export type Coord = [number, number];

export type Rect = { x: number; y: number; w: number; h: number };

export type ProjectionParams = {
  s: number;
  cx: number;
  cy: number;
  ox: number;
  oy: number;
};

export type PinDef = {
  id: string;
  name: string;
  category: string;
  lat: number;
  lon: number;
  showOnMap: boolean;
  distance: string | null;
  info: string;
};

export type LocationPin = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  address: string;
  info: string;
  sourceId: string;
};

export type MapColors = {
  bg: string;
  water: string;
  waterEdge: string;
  park: string;
  block: string;
  blockEdge: string;
  roadCasing: string;
  road: string;
  streetCasing: string;
  street: string;
  rail: string;
  pinProject: string;
  pinPoi: string;
  pinLocation: string;
  heading: string;
  body: string;
  separator: string;
  roadLabel: string;
  footerBg: string;
  footerText: string;
};

export type MapSection = {
  title: string;
  category: string;
};

export type MapProject = {
  name: string;
  tagline: string;
  lat: number;
  lon: number;
  addressLines: string[];
  info: string;
};

export type Neighbourhood = {
  name: string;
  lat: number;
  lon: number;
  scope?: "city";
};

export type AreaBounds = {
  s: number;
  w: number;
  n: number;
  e: number;
};

export type MapConfig = {
  project: MapProject;
  sections: MapSection[];
  pins: PinDef[];
  area: AreaBounds;
  neighbourhoods: Neighbourhood[];
  maxRoadLabels: number;
  colors: MapColors;
};

export type PinMeta = {
  straightM: number;
  roadM: number | null;
  durS: number | null;
};
