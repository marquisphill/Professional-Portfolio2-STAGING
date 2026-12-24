// Works out where everything goes: the line-up on the Moon and the 41 zoom panels.
// Layout positions are fixed; only the objects and the zoom widths change.
import { pixelToNormal, placeOnMoon, pxPerKm, bbox } from './geometry.mjs?v=0ac558e7';
import { extent } from './object-format.mjs?v=0ac558e7';

export const LAYOUT = {
  width: 1920, height: 10885,
  slots: [[505, 800], [1010, 745], [1235, 770], [1412, 800], [1524, 832]], // centres, biggest object first
  largeSlot: [1602, 862],            // centre of the large zoom object
  lineX: 1611.48,                    // the orange line never moves; planZoom shifts the large object to meet it
  panel: { width: 1170, height: 190, top: 1235, step: 218, lineFrac: 0.76 },
  topPanels: 23, sidePanels: 17,     // 40 panels + the finale = 41
  finale: { x: 24, y: 9963, width: 1872, height: 540, groundY: 10425 },
  legend: { x: 24, y: 10540, width: 1872, height: 326 },
};
const P = LAYOUT.panel, ASPECT = P.height / P.width, N = LAYOUT.topPanels + LAYOUT.sidePanels;
export const longest = o => Math.max(o.size_m.width, o.size_m.depth, o.size_m.height);
const topPointsKm = o => extent(o.top).map(([x, y]) => [x / 1000, y / 1000]);

/** Sort three zoom objects into large, medium and small, and say if they won't work well. */
export function pickZoomRoles(objects) {
  const [large, medium, small] = [...objects].sort((a, b) => longest(b) - longest(a));
  const errors = [], warnings = [];
  if (objects.length !== 3) errors.push('Pick exactly three objects for the zoom.');
  else {
    if (longest(large) < 1000) errors.push('The largest zoom object must be at least 1 km across.');
    if (large.size_m.depth > 100_000) warnings.push(`${large.name} is too tall to fit in the first zoom view, so only part of it will show there.`);
    if (longest(large) / longest(medium) < 5) warnings.push(`${large.name} and ${medium.name} are close in size, so the first zooms will look alike.`);
    if (longest(medium) / longest(small) < 5) warnings.push(`${medium.name} and ${small.name} are close in size, so the last zooms will look alike.`);
  }
  return { large, medium, small, errors, warnings };
}

/**
 * Which zoom object a new zoomable object should replace: the one closest to it in size,
 * skipping sets that don't work and avoiding sets that zoom badly. `own` lists the visitor's
 * own objects, which are replaced last. Returns an id, or null.
 */
export function zoomSlotFor(object, zoom, own = []) {
  let best = null;
  for (const old of zoom) {
    const r = pickZoomRoles(zoom.map(o => o === old ? object : o));
    if (r.errors.length) continue;
    const cost = Math.abs(Math.log(longest(object) / longest(old))) + 3 * r.warnings.length + (own.includes(old.id) ? 20 : 0);
    if (!best || cost < best.cost) best = { cost, id: old.id };
  }
  return best?.id ?? null;
}

/** Easternmost x (km) of the object's outline where it crosses height y (km). */
function eastEdgeAt(o, y) {
  let m = -Infinity;
  for (const s of o.top) {
    const r = s.type === 'polygon' ? s.points : rectRing(s);
    r.forEach(([x1, y1], i) => {
      const [x2, y2] = r[(i + 1) % r.length], Y = y * 1000;
      if ((y1 - Y) * (y2 - Y) < 0) m = Math.max(m, (x1 + (Y - y1) / (y2 - y1) * (x2 - x1)) / 1000);
    });
  }
  return m;
}
const rectRing = s => { const b = bbox(extent([s])); return [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]]; };

/**
 * Plan the zoom track. All positions are km in the large object's frame unless noted.
 * mode "turn": views 1-23 look straight down, view 24 onward looks from the ground.
 * mode "top": everything looks straight down (used when the medium or small object has no side view).
 */
export function planZoom(large, medium, small) {
  const m = medium.size_m, s = small.size_m;
  const mode = medium.side.length && small.side.length && m.height > 0 && s.height > 0 ? 'turn' : 'top';
  // The medium object sits just right of the large one, the small one just right of the medium one.
  const pts = topPointsKm(large);
  const y = large.zoom_anchor_y_m != null ? large.zoom_anchor_y_m / 1000 : pts.reduce((a, b) => b[0] > a[0] ? b : a)[1];
  const halfDepth = m.depth / 2000;
  let edge = -Infinity;
  for (let i = 0; i <= 30; i++) edge = Math.max(edge, eastEdgeAt(large, y - 1.35 * halfDepth * 2 + i * 0.09 * halfDepth * 2));
  if (edge === -Infinity) edge = bbox(pts).x1;
  const gapLM = 0.9 * m.width / 1000, gapMS = 3.94 * s.width;   // 250 m and 6 m in the original
  const mediumX = edge + gapLM + m.width / 2000;
  const targetX = mediumX + m.width / 2000 + gapMS / 1000;       // the orange line = left edge of the small object

  // View heights shrink by a steady ratio. Width = height / ASPECT.
  const roomLeft = P.lineFrac / ASPECT;                          // km left of the line per km of view height
  const first = Math.min(130, Math.max(1.288 * large.size_m.depth / 1000, 1.05 * large.size_m.width / 1000 / roomLeft));
  const turnTop = Math.max(1.11 * m.depth, 1.25 * m.height, 1.1 * (m.width + gapMS) / roomLeft, 0); // metres
  const sFoot = mode === 'turn' ? s.height : s.depth;
  // Finale: full width, small object as large as it fits right of the line.
  const f = LAYOUT.finale, pxPerM = Math.min(262 / s.width, (mode === 'turn' ? 420 : 460) / sFoot);
  const originY = mode === 'turn' ? f.groundY : f.y + f.height / 2;
  // View 40 must be big enough to hold the finale's window with a small margin.
  const upFrac = mode === 'turn' ? 0.86 : 0.5, fit = 0.97 * pxPerM;
  const last = Math.max(1.518 * sFoot,
    (LAYOUT.lineX - f.x) / fit / P.lineFrac * ASPECT, (f.x + f.width - LAYOUT.lineX) / fit / (1 - P.lineFrac) * ASPECT,
    (originY - f.y) / fit / upFrac, (f.y + f.height - originY) / pxPerM / 0.99 / (1 - upFrac));
  const turn = Math.max(turnTop, last), start = Math.max(first * 1000, turn);
  const heights = [];
  if (mode === 'turn') {
    for (let i = 0; i < LAYOUT.topPanels; i++) heights.push(start * (turn / start) ** (i / (LAYOUT.topPanels - 1)));
    for (let i = 0; i < LAYOUT.sidePanels; i++) heights.push(turn * (last / turn) ** (i / (LAYOUT.sidePanels - 1)));
  } else for (let i = 0; i < N; i++) heights.push(start * (last / start) ** (i / (N - 1)));

  const views = heights.map((h, i) => {
    const side = mode === 'turn' && i >= LAYOUT.topPanels, w = h / ASPECT;
    return { number: i + 1, kind: side ? 'side' : 'top', y: P.top + i * P.step,
      widthM: w, heightM: h, pxPerM: P.width / w,
      // Window in metres. Origin: x = 0 on the orange line. Top views: y = 0 at the anchor row. Side views: y = 0 at the ground.
      left: -P.lineFrac * w, top: side ? 0.86 * h : h / 2 };
  });
  const finale = { number: N + 1, kind: mode === 'turn' ? 'side' : 'top', y: f.y, pxPerM, originY, widthM: f.width / pxPerM, heightM: f.height / pxPerM };

  // Slide the large object sideways so the small one sits exactly on the orange line.
  const center = [...LAYOUT.largeSlot];
  for (let i = 0; i < 12; i++) center[0] += LAYOUT.lineX - placeOnMoon([[targetX, y]], pixelToNormal(...center)).px[0][0];
  const normal = pixelToNormal(...center);
  const photoPxPerKm = pxPerKm(normal, [targetX, y]);
  [...views, finale].forEach(v => { v.zoom = v.pxPerM * 1000 / photoPxPerKm; });
  return { mode, anchorY: y, edge, gapLM: gapLM * 1000, gapMS, mediumX, targetX, views, finale, center, normal, photoPxPerKm };
}

/** The next view's window drawn inside view i (layout units, corners clockwise from top left), or null at the turn. */
export function nextBox(plan, i) {
  const trackX = LAYOUT.lineX;
  const v = plan.views[i], n = plan.views[i + 1], k = v.pxPerM;
  if (n && n.kind !== v.kind) return null;
  const f = LAYOUT.finale, F = plan.finale;
  const w = n ? { l: n.left, t: n.top, w: n.widthM, h: n.heightM }
    : { l: -(trackX - f.x) / F.pxPerM, t: (F.originY - f.y) / F.pxPerM, w: F.widthM, h: F.heightM };
  const x = trackX + w.l * k, y = v.y + (v.top - w.t) * k;
  return [[x, y], [x + w.w * k, y], [x + w.w * k, y + w.h * k], [x, y + w.h * k]];
}

/** View 1's window as a quadrilateral on the photo. */
export function firstBoxOnMoon(plan) {
  const v = plan.views[0], w = v.widthM / 1000, h = v.heightM / 1000, x = plan.targetX - P.lineFrac * w, t = plan.anchorY + h / 2;
  return placeOnMoon([[x, t], [x + w, t], [x + w, t - h], [x, t - h]], plan.normal);
}

/**
 * Place the line-up (up to five objects, any order) left of the large zoom object.
 * Pass plan.center from planZoom as `largeCenter`.
 * Uses the fixed slots when everything fits; otherwise spreads the objects evenly on the same curve.
 * Scale never changes. If they can't all fit, `overflow` lists what to hide or swap.
 */
export function planMoon(objects, large, largeCenter = LAYOUT.largeSlot) {
  const list = [...objects].sort((a, b) => longest(b) - longest(a)).slice(0, LAYOUT.slots.length);
  const at = (o, pos) => {
    const normal = pixelToNormal(...pos); if (!normal) return null;
    const r = placeOnMoon(topPointsKm(o), normal); if (!r.visible) return null;
    const box = bbox(r.px);
    return box.y1 > 1215 || box.x0 < 40 ? null : { object: o, center: pos, normal, box };
  };
  const right = at(large, largeCenter)?.box.x0 ?? 1595;
  const clear = (a, gap) => a.every(Boolean) && a.every((p, i) => p.box.x1 + gap <= (a[i + 1]?.box.x0 ?? right));
  let placed = list.map((o, i) => at(o, LAYOUT.slots[i]));
  if (clear(placed, 12)) return { placed, overflow: [], reflowed: false };
  // Spread: walk left to right with an equal gap, narrowing the gap until it fits.
  const curve = x => { const c = [...LAYOUT.slots, LAYOUT.largeSlot]; let i = 0; while (i < c.length - 2 && x > c[i + 1][0]) i++;
    const [[x0, y0], [x1, y1]] = [c[i], c[i + 1]]; return Math.min(870, Math.max(720, y0 + (y1 - y0) * (x - x0) / (x1 - x0))); };
  for (let gap = 60; gap >= 8; gap -= 4) {
    let x = 200; placed = [];
    for (const o of list) {
      let p = null;
      for (let c = x; c < right && !p; c += 4) { const q = at(o, [c, curve(c)]); if (q && q.box.x0 >= x) p = q; }
      if (!p) { placed = null; break; }
      placed.push(p); x = p.box.x1 + gap;
    }
    if (placed && clear(placed, 8)) return { placed, overflow: [], reflowed: true };
  }
  const rest = list.slice(1), without = rest.length ? planMoon(rest, large, largeCenter) : { placed: [], overflow: [] };
  return { placed: without.placed, overflow: [list[0], ...without.overflow], reflowed: true };
}
