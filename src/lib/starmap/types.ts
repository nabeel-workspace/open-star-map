/** Quaternion as [x, y, z, w] */
export type Quat = [number, number, number, number];

/** 3D vector as [x, y, z] */
export type Vec3 = [number, number, number];

export interface Star {
  id: number;
  name: string | null;
  con: string; // Constellation abbreviation (e.g., "Ori")
  conName?: string; // Full name (e.g., "Orion")
  ra: number;  // Right Ascension in hours (0-24)
  dec: number; // Declination in degrees (-90 to +90)
  mag: number; // Apparent magnitude
  bv: number;  // B-V color index (used for temperature/color)
  referenceId?: string;
  tychoId?: string;
  // Metadata from starnames.json
  desig?: string;  // Bayer/Flamsteed designation
  gl?: string;     // Gliese catalog ID
  hd?: string;     // HD catalog ID
}

export interface ConstellationData {
  id: string;   // Abbreviation (e.g., "Ori")
  name: string; // Full name (e.g., "Orion")
  lines: [number, number][][]; // Array of line segments, each segment is [[ra_hours, dec], [ra_hours, dec], ...]
  labelPosition?: [number, number]; // [ra_hours, dec] for label placement
}

export interface Constellations {
  [abbreviation: string]: ConstellationData;
}

/** Structure of starnames.json entries */
export interface StarNameEntry {
  name: string;
  bayer: string;
  flam: string;
  var: string;
  hd: string;
  gl: string;
  hip: string;
  c: string; // Constellation abbreviation
  desig: string;
}

export interface StarNamesMap {
  [hipId: string]: StarNameEntry;
}

export interface ProjectedStar extends Star {
  sx: number;
  sy: number;
  radius: number;
  color: string;
  alpha: number;
  visible: boolean;
}

export interface MapState {
  latitude: number;
  longitude: number;
  date: Date;
  fov: number; // Field of view in degrees (0.5–120)
  cameraQuat: Quat; // Camera orientation quaternion
  centralRA: number; // Derived display value — RA the camera points at (hours 0-24)
  centralDec: number; // Derived display value — Dec the camera points at (degrees)
  showConstellations: boolean;
  showLabels: boolean;
  showGrid: boolean;
  selectedStar: Star | null;
  // Filters
  magnitudeMin: number; // -1.5 (brightest)
  magnitudeMax: number; // 7.0  (dimmest)
  constellationFilter: string; // "" = all, or abbreviation e.g. "Ori"
  fadeFilter: string; // Used for rendering smooth transitions
  hoveredConstellation: string | null;
  inactiveAlpha: number; // For fading out non-selected stars
}

export interface TooltipInfo {
  star: Star;
  screenX: number;
  screenY: number;
}
