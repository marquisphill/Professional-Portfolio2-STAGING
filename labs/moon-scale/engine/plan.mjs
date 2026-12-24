// Works out where everything goes: the line-up on the Moon and the 41 zoom panels.
// Layout positions are fixed; only the objects and the zoom widths change.
import { pixelToNormal, placeOnMoon, pxPerKm, bbox } from './geometry.mjs?v=a889f794';
import { extent } from './object-format.mjs?v=a889f794';

export const LAYOUT = {
  width: 1920, height: 10885,
  slots: [[505, 800], [1010, 745], [1235, 770], [1412, 800], [1524, 832]], // centres, biggest object first
  largeSlot: [1602, 862],            // centre of the large zoom object
  lineX: 1611.48,                    // the orange line never moves; planZoom shifts the large object to meet it
  panel: { width: 1170, height: 190, top: 1235, step: 218, lineFrac: 0.76 },
  topPanels: 23, sidePanels: 17,     // the original picture; 40 panels + the finale = 41
  finale: { x: 24, y: 9963, width: 1872, height: 540, groundY: 10425 },
  legend: { x: 24, y: 10540, width: 1872, height: 326 },
};
const P = LAYOUT.panel, ASPECT = P.height / P.width, N = LAYOUT.topPanels + LAYOUT.sidePanels;
export const longest = o => Math.max(o.size_m.width, o.size_m.depth, o.size_m.height);
const topPointsKm = o => extent(o.top).map(([x, y]) => [x / 1000, y / 1000]);

export const MAX_ZOOM = 24;
/** Sort the zoom objects and say if they won't work well. Three make the original zoom. More make a chain,
    where "medium" is the one next to the smallest and `list` has them all, biggest first. */
export function pickZoomRoles(objects) {
  const list = [...objects].sort((a, b) => longest(b) - longest(a)), [large] = list, medium = list.at(-2), small = list.at(-1);
  const errors = [], warnings = [];
  if (objects.length < 3) errors.push('The zoom needs at least three objects.');
  else if (objects.length > MAX_ZOOM) errors.push(`The zoom holds up to ${MAX_ZOOM} objects.`);
  else if (longest(large) < 1000) errors.push('The largest zoom object must be at least 1 km across.');
  else if (list.length > 3) {
    list.slice(1).forEach((o, i) => { if (longest(list[i]) / longest(o) > 12) warnings.push(`There is a big jump in size from ${list[i].name} to ${o.name}, so some views between them will look empty.`); });
  } else {
    if (large.size_m.depth > 100_000) warnings.push(`${large.name} is too tall to fit in the first zoom view, so only part of it will show there.`);
    if (longest(large) / longest(medium) < 5) warnings.push(`${large.name} and ${medium.name} are close in size, so the first zooms will look alike.`);
    if (longest(medium) / longest(small) < 5) warnings.push(`${medium.name} and ${small.name} are close in size, so the last zooms will look alike.`);
  }
  return { large, medium, small, list, errors, warnings };
}

/**
 * Which zoom object a new zoomable object should replace: the one closest to it in size,
 * skipping sets that don't work and avoiding sets that zoom badly. `own` lists the visitor's
 * own objects, which are replaced last. Returns an id, or null.
 */
export function zoomSlotFor(object, zoom, own = []) {
  let best = null;
  if (zoom.length > 3) return null; // a chain has room, so nothing has to go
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

/** Where the zoom meets the large object: its easternmost point, and its edge around there. */
function anchor(large, depth) {
  const pts = topPointsKm(large);
  const y = large.zoom_anchor_y_m != null ? large.zoom_anchor_y_m / 1000 : pts.reduce((a, b) => b[0] > a[0] ? b : a)[1];
  let edge = -Infinity;
  for (let i = 0; i <= 30; i++) edge = Math.max(edge, eastEdgeAt(large, y + (i * .09 - 1.35) * depth / 1000));
  return { y, edge: edge === -Infinity ? bbox(pts).x1 : edge };
}

/**
 * Plan the zoom track. All positions are km in the large object's frame unless noted.
 * mode "turn": the first views (1-23 in the original) look straight down, the rest look from the ground.
 * mode "top": everything looks straight down (used when the medium or small object has no side view).
 */
export function planZoom(large, medium, small, list = [large, medium, small]) {
  if (list.length > 3) return planChain(list);
  const m = medium.size_m, s = small.size_m;
  const mode = medium.side.length && small.side.length && m.height > 0 && s.height > 0 ? 'turn' : 'top';
  // The medium object sits just right of the large one, the small one just right of the medium one.
  const { y, edge } = anchor(large, m.depth);
  const gapLM = 0.9 * m.width / 1000, gapMS = 3.94 * s.width;   // 250 m and 6 m in the original
  const mediumX = edge + gapLM + m.width / 2000;
  const targetX = mediumX + m.width / 2000 + gapMS / 1000;       // the orange line = left edge of the small object

  // View heights shrink by a steady ratio. Width = height / ASPECT.
  const roomLeft = P.lineFrac / ASPECT;                          // km left of the line per km of view height
  const first = Math.min(130, Math.max(1.288 * large.size_m.depth / 1000, 1.05 * large.size_m.width / 1000 / roomLeft));
  const turnTop = Math.max(1.11 * m.depth, 1.25 * m.height, 1.1 * (m.width + gapMS) / roomLeft, 0); // metres
  return track({ mode, large, small, first, turnTop, y, edge, targetX, topPanels: () => LAYOUT.topPanels, more: { gapLM: gapLM * 1000, gapMS, mediumX } });
}

/**
 * A chain of four or more objects. They stand in a row, smallest at the orange line and each bigger one further left,
 * so something big is in view at every zoom level. `spots` gives each object's middle, in metres left (minus) of the line.
 */
function planChain(list) {
  const large = list[0], small = list.at(-1), spots = new Map([[small.id, small.size_m.width / 2]]);
  let x = 0;
  for (const o of list.slice(1, -1).reverse()) { x -= .2 * longest(o); spots.set(o.id, x - o.size_m.width / 2); x -= o.size_m.width; }
  const { y, edge } = anchor(large, Math.max(...list.slice(1).map(o => o.size_m.depth))), gap = .06 * longest(list[1]) - x;
  const targetX = edge + gap / 1000;
  spots.set(large.id, -targetX * 1000);
  // Look from the ground as soon as the biggest object with a side view fits, but not before a flat one has had its turn.
  const mode = hasSide(small) ? 'turn' : 'top', tall = list.slice(1).find(hasSide), flat = list.slice(1).filter(o => !hasSide(o)).at(-1), roomLeft = P.lineFrac / ASPECT;
  const first = Math.min(130, Math.max(1.288 * large.size_m.depth, 1.05 * (large.size_m.width + gap) / roomLeft) / 1000);
  let turnTop = 0;
  if (mode === 'turn') turnTop = Math.max(1.11 * tall.size_m.depth, 1.25 * tall.size_m.height, 1.02 * (tall.size_m.width / 2 - spots.get(tall.id)) / roomLeft);
  if (flat) turnTop = Math.min(turnTop, .5 * Math.max(flat.size_m.depth, flat.size_m.width / 3));
  const M = list.at(-2), topPanels = (start, turn, last) => Math.min(N - 2, Math.max(2, 1 + Math.round((N - 1) * Math.log(start / turn) / Math.log(start / last))));
  return track({ mode, large, small, first, turnTop, y, edge, targetX, topPanels, more: { spots, gapMS: .2 * longest(M), gapLM: 0, mediumX: targetX + spots.get(M.id) / 1000 } });
}
export const hasSide = o => o.side.length > 0 && o.size_m.height > 0;

/** The 41 views from a start, a turn and an end. */
function track({ mode, large, small, first, turnTop, y, edge, targetX, topPanels, more }) {
  const s = small.size_m, sFoot = mode === 'turn' ? s.height : s.depth;
  // Finale: full width, small object as large as it fits right of the line.
  const f = LAYOUT.finale, pxPerM = Math.min(262 / s.width, (mode === 'turn' ? 420 : 460) / sFoot);
  const originY = mode === 'turn' ? f.groundY : f.y + f.height / 2;
  // View 40 must be big enough to hold the finale's window with a small margin.
  const upFrac = mode === 'turn' ? 0.86 : 0.5, fit = 0.97 * pxPerM;
  const last = Math.max(1.518 * sFoot,
    (LAYOUT.lineX - f.x) / fit / P.lineFrac * ASPECT, (f.x + f.width - LAYOUT.lineX) / fit / (1 - P.lineFrac) * ASPECT,
    (originY - f.y) / fit / upFrac, (f.y + f.height - originY) / pxPerM / 0.99 / (1 - upFrac));
  const turn = Math.max(turnTop, last), start = Math.max(first * 1000, turn);
  const heights = [], tops = mode === 'turn' ? topPanels(start, turn, last) : N; // views that look straight down
  if (mode === 'turn') {
    for (let i = 0; i < tops; i++) heights.push(start * (turn / start) ** (i / (tops - 1)));
    for (let i = 0; i < N - tops; i++) heights.push(turn * (last / turn) ** (i / (N - tops - 1)));
  } else for (let i = 0; i < N; i++) heights.push(start * (last / start) ** (i / (N - 1)));

  const views = heights.map((h, i) => {
    const side = mode === 'turn' && i >= tops, w = h / ASPECT;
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
  return { mode, tops, anchorY: y, edge, ...more, targetX, views, finale, center, normal, photoPxPerKm };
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
  // First on the usual curve, then starting further left and lifting big objects clear of the bottom edge.
  for (const [from, lift] of [[200, 0], [46, 420]]) for (let gap = 60; gap >= 8; gap -= lift ? 13 : 4) {
    let x = from; placed = [];
    for (const o of list) {
      let p = null;
      const half = o.size_m.width / 1000 * .2; // it can't start closer than this, so skip ahead
      for (let c = lift ? x + half : x; c < right && !p; c += lift ? 10 : 4) for (let up = 0; up <= (longest(o) > 7e5 ? lift : 0) && !p; up += 30) { const q = at(o, [c, curve(c) - up]); if (q && q.box.x0 >= x && q.box.y0 > 60) p = q; }
      if (!p) { placed = null; break; }
      placed.push(p); x = p.box.x1 + gap;
    }
    if (placed && clear(placed, 8)) return { placed, overflow: [], reflowed: true };
  }
  const rest = list.slice(1), without = rest.length ? planMoon(rest, large, largeCenter) : { placed: [], overflow: [] };
  return { placed: without.placed, overflow: [list[0], ...without.overflow], reflowed: true };
}
