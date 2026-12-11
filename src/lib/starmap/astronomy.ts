import type { Quat, Vec3 } from "./types";

/** Degrees to radians */
const DEG = Math.PI / 180;
/** Radians to degrees */
const RAD = 180 / Math.PI;

// ===== Date / Sidereal Time =====

/** Convert a JS Date to Julian Date */
export function julianDate(date: Date): number {
  return 2440587.5 + date.getTime() / 86400000;
}

/** Greenwich Mean Sidereal Time in degrees (0-360) */
export function gmst(jd: number): number {
  const T = (jd - 2451545.0) / 36525.0;
  let theta =
    280.46061837 +
    360.98564736629 * (jd - 2451545.0) +
    0.000387933 * T * T -
    (T * T * T) / 38710000.0;
  theta = ((theta % 360) + 360) % 360;
  return theta;
}

/** Local Sidereal Time in degrees for a given date and longitude (degrees east) */
export function localSiderealTime(date: Date, longitudeDeg: number): number {
  const jd = julianDate(date);
  const gst = gmst(jd);
  let lst = (gst + longitudeDeg) % 360;
  if (lst < 0) lst += 360;
  return lst;
}

// ===== Coordinate conversions =====

/**
 * Convert equatorial coordinates (RA/Dec) to horizontal (Alt/Az)
 * for an observer at the given latitude and local sidereal time.
 * Returns altitude and azimuth in degrees.
 */
export function equatorialToHorizontal(
  raHours: number,
  decDeg: number,
  latDeg: number,
  lstDeg: number,
): { alt: number; az: number } {
  const ra = raHours * 15 * DEG;
  const dec = decDeg * DEG;
  const lat = latDeg * DEG;
  const ha = lstDeg * DEG - ra;

  const sinAlt =
    Math.sin(dec) * Math.sin(lat) +
    Math.cos(dec) * Math.cos(lat) * Math.cos(ha);
  const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt)));

  const cosAz =
    (Math.sin(dec) - Math.sin(alt) * Math.sin(lat)) /
    (Math.cos(alt) * Math.cos(lat) + 1e-10);
  let az = Math.acos(Math.max(-1, Math.min(1, cosAz)));

  if (Math.sin(ha) > 0) {
    az = 2 * Math.PI - az;
  }

  return { alt: alt * RAD, az: az * RAD };
}

/**
 * Stereographic projection centered on zenith.
 * Maps (alt, az) → (x, y) where zenith = (0,0), horizon = unit circle.
 */
export function stereographicProject(
  altDeg: number,
  azDeg: number,
): { x: number; y: number } {
  const alt = altDeg * DEG;
  const az = azDeg * DEG;
  const r = Math.cos(alt) / (1 + Math.sin(alt));
  return {
    x: r * Math.sin(az),
    y: -r * Math.cos(az),
  };
}

/**
 * Gnomonic (tangent-plane) projection centered on (centralRA, centralDec).
 * Maps any (RA, Dec) onto the plane, returning (x, y) in radians.
 * Stars behind the tangent point (cos(c) <= 0) are marked not visible.
 */
export function gnomonicProject(
  raHours: number,
  decDeg: number,
  centralRAHours: number,
  centralDecDeg: number,
): { x: number; y: number; visible: boolean } {
  const ra = raHours * 15 * DEG;
  const dec = decDeg * DEG;
  const ra0 = centralRAHours * 15 * DEG;
  const dec0 = centralDecDeg * DEG;

  const cosDec = Math.cos(dec);
  const sinDec = Math.sin(dec);
  const cosDec0 = Math.cos(dec0);
  const sinDec0 = Math.sin(dec0);
  const dRA = ra - ra0;
  const cosDRA = Math.cos(dRA);

  const cosC = sinDec0 * sinDec + cosDec0 * cosDec * cosDRA;

  if (cosC <= 0.005) {
    return { x: 0, y: 0, visible: false }; // behind the camera
  }

  const x = (cosDec * Math.sin(dRA)) / cosC;
  const y = (cosDec0 * sinDec - sinDec0 * cosDec * cosDRA) / cosC;

  return { x, y, visible: true };
}

// ===== Star rendering helpers =====

/**
 * Map apparent magnitude to display radius in pixels.
 * Brighter (lower mag) → larger radius.
 */
export function magToRadius(mag: number): number {
  const scale = Math.pow(10, (-mag + 6) / 6.5);
  return Math.max(0.3, Math.min(5.5, scale * 0.7));
}

/**
 * Map B-V color index to an RGB hex string.
 * -0.4 (hot blue) → 0 (white) → 2.0 (cool red)
 */
export function bvToColor(bv: number): string {
  const t = Math.max(-0.4, Math.min(2.0, bv));
  let r: number, g: number, b: number;

  if (t < 0) {
    r = 0.6 + 0.4 * ((t + 0.4) / 0.4);
    g = 0.7 + 0.3 * ((t + 0.4) / 0.4);
    b = 1.0;
  } else if (t < 0.4) {
    r = 1.0;
    g = 1.0 - 0.1 * (t / 0.4);
    b = 1.0 - 0.25 * (t / 0.4);
  } else if (t < 1.0) {
    r = 1.0;
    g = 0.9 - 0.35 * ((t - 0.4) / 0.6);
    b = 0.75 - 0.5 * ((t - 0.4) / 0.6);
  } else {
    r = 1.0;
    g = 0.55 - 0.35 * ((t - 1.0) / 1.0);
    b = 0.25 - 0.25 * ((t - 1.0) / 1.0);
  }

  const hex = (v: number) =>
    Math.round(Math.max(0, Math.min(1, v)) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

// ===== 3D Vector Math =====

/** Convert RA (hours) and Dec (degrees) to a unit 3D vector on the celestial sphere */
export function raDecToVec3(raHours: number, decDeg: number): Vec3 {
  const ra = raHours * 15 * DEG; // hours → degrees → radians
  const dec = decDeg * DEG;
  const cosDec = Math.cos(dec);
  return [
    cosDec * Math.cos(ra), // x: toward RA=0h
    cosDec * Math.sin(ra), // y: toward RA=6h
    Math.sin(dec), // z: toward north celestial pole
  ];
}

/** Convert a unit 3D vector back to RA (hours) and Dec (degrees) */
export function vec3ToRADec(v: Vec3): { ra: number; dec: number } {
  const [x, y, z] = v;
  const dec = Math.asin(Math.max(-1, Math.min(1, z))) * RAD;
  let ra = Math.atan2(y, x) * RAD; // degrees
  if (ra < 0) ra += 360;
  return { ra: ra / 15, dec }; // convert degrees → hours
}

// ===== Quaternion Math =====

/** Identity quaternion (no rotation) */
export function quatIdentity(): Quat {
  return [0, 0, 0, 1];
}

/** Create a quaternion from an axis (unit vector) and angle (radians) */
export function quatFromAxisAngle(axis: Vec3, angle: number): Quat {
  const half = angle / 2;
  const s = Math.sin(half);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(half)];
}

/** Multiply two quaternions: result = a * b */
export function quatMultiply(a: Quat, b: Quat): Quat {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

/** Conjugate (inverse for unit quaternions) */
export function quatConjugate(q: Quat): Quat {
  return [-q[0], -q[1], -q[2], q[3]];
}

/** Normalize a quaternion to unit length */
export function quatNormalize(q: Quat): Quat {
  const len = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
  if (len < 1e-10) return quatIdentity();
  return [q[0] / len, q[1] / len, q[2] / len, q[3] / len];
}

/** Rotate a 3D vector by a unit quaternion */
export function quatRotateVec3(q: Quat, v: Vec3): Vec3 {
  // Optimized quaternion-vector rotation (avoids full quat multiply)
  const qx = q[0],
    qy = q[1],
    qz = q[2],
    qw = q[3];
  const vx = v[0],
    vy = v[1],
    vz = v[2];

  // t = 2 * cross(q.xyz, v)
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);

  return [
    vx + qw * tx + (qy * tz - qz * ty),
    vy + qw * ty + (qz * tx - qx * tz),
    vz + qw * tz + (qx * ty - qy * tx),
  ];
}

/**
 * Create a camera quaternion that looks at the given RA/Dec direction.
 * Convention: default camera looks toward RA=0h, Dec=0° (the +x axis).
 * We build a rotation that takes [1,0,0] to the target direction.
 */
export function quatFromRADec(raHours: number, decDeg: number): Quat {
  // Get the target look direction as a 3D vector
  const target = raDecToVec3(raHours, decDeg);
  const from: Vec3 = [1, 0, 0]; // default look direction

  // Build quaternion from "from" vector to "target" vector
  const dot = from[0] * target[0] + from[1] * target[1] + from[2] * target[2];

  if (dot > 0.9999) {
    // Already aligned
    return quatIdentity();
  }

  if (dot < -0.9999) {
    // Opposite direction — rotate 180° around any perpendicular axis
    // Use Z axis as fallback perpendicular
    return quatNormalize([0, 0, 1, 0]);
  }

  // Cross product gives the rotation axis
  const cx = from[1] * target[2] - from[2] * target[1];
  const cy = from[2] * target[0] - from[0] * target[2];
  const cz = from[0] * target[1] - from[1] * target[0];

  // Quaternion: [cross, 1 + dot] then normalize
  // This is the half-angle formula: q = (sin(θ/2)*axis, cos(θ/2))
  // Using the identity: q = (cross(a,b), 1 + dot(a,b)) / ||...||
  return quatNormalize([cx, cy, cz, 1 + dot]);
}

/**
 * Extract the RA/Dec that the camera quaternion is looking at.
 * The camera default look direction is +x.
 */
export function quatToRADec(q: Quat): { ra: number; dec: number } {
  // Transform the +x unit vector by the quaternion
  const lookDir = quatRotateVec3(q, [1, 0, 0]);
  return vec3ToRADec(lookDir);
}

/**
 * Spherical linear interpolation between two quaternions.
 * t goes from 0 (= a) to 1 (= b).
 */
export function quatSlerp(a: Quat, b: Quat, t: number): Quat {
  let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];

  // If dot is negative, negate one to take the shorter path
  let b2: Quat = b;
  if (dot < 0) {
    b2 = [-b[0], -b[1], -b[2], -b[3]];
    dot = -dot;
  }

  // If very close, use linear interpolation to avoid division by zero
  if (dot > 0.9995) {
    return quatNormalize([
      a[0] + t * (b2[0] - a[0]),
      a[1] + t * (b2[1] - a[1]),
      a[2] + t * (b2[2] - a[2]),
      a[3] + t * (b2[3] - a[3]),
    ]);
  }

  const theta = Math.acos(dot);
  const sinTheta = Math.sin(theta);
  const wa = Math.sin((1 - t) * theta) / sinTheta;
  const wb = Math.sin(t * theta) / sinTheta;

  return [
    wa * a[0] + wb * b2[0],
    wa * a[1] + wb * b2[1],
    wa * a[2] + wb * b2[2],
    wa * a[3] + wb * b2[3],
  ];
}

// ===== Coordinate Formatting =====

/**
 * Format Right Ascension (decimal hours) to "HHh MMm SS.SSs"
 */
export function formatRA(raHours: number): string {
  // Normalize RA to 0-24 range
  const normRA = ((raHours % 24) + 24) % 24;
  const h = Math.floor(normRA);
  const m = Math.floor((normRA - h) * 60);
  const s = ((normRA - h - m / 60) * 3600).toFixed(2);

  const hStr = h.toString().padStart(2, "0");
  const mStr = m.toString().padStart(2, "0");
  // Ensure seconds are padded and handle edge case of toFixed(2) being "10.00"
  const sVal = parseFloat(s);
  const sStr = sVal < 10 ? "0" + s : s;

  return `${hStr}h ${mStr}m ${sStr}s`;
}

/**
 * Format Declination (decimal degrees) to "±DD° MM' SS.S\""
 */
export function formatDec(decDeg: number): string {
  const sign = decDeg >= 0 ? "+" : "-";
  const absDec = Math.abs(decDeg);
  const d = Math.floor(absDec);
  const m = Math.floor((absDec - d) * 60);
  const s = ((absDec - d - m / 60) * 3600).toFixed(1);

  const dStr = d.toString().padStart(2, "0");
  const mStr = m.toString().padStart(2, "0");
  const sVal = parseFloat(s);
  const sStr = sVal < 10 ? "0" + s : s;

  return `${sign}${dStr}° ${mStr}' ${sStr}"`;
}
