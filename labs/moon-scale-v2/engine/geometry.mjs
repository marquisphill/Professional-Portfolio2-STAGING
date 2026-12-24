// Moon geometry for the Artemis II photo. Pure functions, no DOM.
// Distances are km. Pixels are layout units: pixels of the original 1920 x 1280 photo.
export const PHOTO = { width: 1920, height: 1280 };
export const MOON_R = 1737.4;                 // Moon radius, km
export const CAMERA_ALT = 6545;               // NASA closest approach, km above the surface
const D = MOON_R + CAMERA_ALT;
const F = 4310.76854109;                      // focal length in photo pixels, fitted to the Moon's edge
const CENTER = [961.23023634, 1129.00933664]; // photo pixel where the Moon's centre projects

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => scale(a, 1 / Math.hypot(...a));

const MOON = scale(unit([CENTER[0] - PHOTO.width / 2, CENTER[1] - PHOTO.height / 2, F]), D);

/** Photo pixel -> unit normal of the surface point under it, or null if the pixel is off the Moon. */
export function pixelToNormal(px, py) {
  const v = unit([px - PHOTO.width / 2, py - PHOTO.height / 2, F]);
  const t = dot(v, MOON), q = t * t - D * D + MOON_R * MOON_R;
  return q < 0 ? null : scale(sub(scale(v, t - Math.sqrt(q)), MOON), 1 / MOON_R);
}

/**
 * Wrap flat points (km east, km north of the object's centre) onto the Moon around `normal`,
 * keeping area true, then project to photo pixels. North is up in the photo.
 * Returns { px: [[x, y], ...], visible } where visible is false if any point is over the horizon.
 */
export function placeOnMoon(pointsKm, normal) {
  let n = [0, -1, 0];
  n = unit(sub(n, scale(normal, dot(n, normal))));
  let e = cross(n, normal);
  if (e[0] < 0) e = scale(e, -1);
  let visible = true;
  const px = pointsKm.map(([x, y]) => {
    const rho = Math.hypot(x, y);
    if (rho > 2 * MOON_R) { visible = false; return [NaN, NaN]; }
    const z = 2 * Math.asin(rho / 2 / MOON_R), az = Math.atan2(x, y);
    const dir = add(scale(n, Math.cos(az)), scale(e, Math.sin(az)));
    const q = add(scale(normal, Math.cos(z)), scale(dir, Math.sin(z)));
    const p = add(MOON, scale(q, MOON_R));
    if (-dot(q, p) <= 0) visible = false;
    return [p[0] / p[2] * F + PHOTO.width / 2, p[1] / p[2] * F + PHOTO.height / 2];
  });
  return { px, visible };
}

/** Photo pixels per km, measured eastward at an offset (km) from `normal`. */
export function pxPerKm(normal, at = [0, 0]) {
  const { px: [a, b] } = placeOnMoon([at, [at[0] + 1, at[1]]], normal);
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

export function bbox(points) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of points) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1, width: x1 - x0, height: y1 - y0 };
}

export const ringArea = r => Math.abs(r.reduce((s, [x, y], i) => {
  const [u, v] = r[(i + 1) % r.length]; return s + x * v - u * y;
}, 0)) / 2;

/** Lon/lat degrees -> flat metres around `center`, keeping area true (Earth radius 6371 km). */
export function lonLatToMetres(ring, [lon0, lat0]) {
  const k = Math.PI / 180, p0 = lat0 * k;
  return ring.map(([lon, lat]) => {
    const p = lat * k, dl = (lon - lon0) * k;
    const c = Math.sqrt(2 / (1 + Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(dl)));
    return [6371000 * c * Math.cos(p) * Math.sin(dl),
            6371000 * c * (Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(dl))];
  });
}
