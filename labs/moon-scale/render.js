// Draws a scene as SVG. No page logic here. Positions and scale come from engine/plan.mjs.
// Object files come from strangers, so their text only ever goes in through textContent.
import { LAYOUT, longest, hasSide, pickZoomRoles, planZoom, planMoon, nextBox, firstBoxOnMoon } from './engine/plan.mjs?v=a889f794';
import { placeOnMoon, bbox } from './engine/geometry.mjs?v=a889f794';
import { extent, moonShare } from './engine/object-format.mjs?v=a889f794';

const NS = 'http://www.w3.org/2000/svg';
const OR = '#ffb833', BLUE = '#8cd9ff', WH = '#ffffff', SOFT = '#ebebeb', ZOOM = '#bfcce0', DIM = '#cccccc';
export const FONT = 'MoonSans, "DejaVu Sans", Verdana, "Segoe UI", sans-serif';
const TX = LAYOUT.lineX, P = LAYOUT.panel, F = LAYOUT.finale, LG = LAYOUT.legend;
export const PANEL_X = TX - P.lineFrac * P.width;

/* ---------- wording kept from the original image for the bundled objects ---------- */
const SHORT = { 'new-york-city': 'NYC', 'metlife-stadium': 'stadium', 'apollo-flag': 'flag' };
const THE_ONES = ['golden-gate-bridge', 'blue-whale', 'dinosaur-asteroid', 'burj-khalifa', 'eiffel-tower', 'titanic', 'saturn-v', 'boeing-747', 't-rex', 'lunar-module', 'giraffe', 'astronaut', 'cat', 'basketball', 'bank-card', 'us-quarter'];
const LOWER = ['blue-whale', 'dinosaur-asteroid', 'giraffe', 'astronaut', 'cat', 'basketball', 'bank-card'];
const MATH = { 'hawaii-big-island': ['Hawaii (Big Island)'], 'metlife-stadium': ['Stadium (MetLife)'], 'apollo-flag': ['Apollo flag', '5 x 3 ft, 8 ft pole'] };
const SPOTS = { 'hawaii-big-island': [1375, 665], 'lake-okeechobee': [1462, 575], 'new-york-city': [1610, 485] };
const INSIDE = { texas: [46, 15, 25], portugal: [28, 0, 12], sicily: [26, 0, 12] };
const CLOTH = { 'apollo-flag': 1.524 }; // the flag's own width, without its pole
const DEFAULT_ZOOM = 'new-york-city,metlife-stadium,apollo-flag';
const THE = { 'metlife-stadium': 'the stadium', 'apollo-flag': 'the flag' };
const short = o => SHORT[o.id] ?? o.name;
const inWords = o => THE[o.id] ?? (THE_ONES.includes(o.id) ? 'the ' + (LOWER.includes(o.id) ? o.name.toLowerCase() : o.name) : o.name); // for the middle of a sentence

/* ---------- small helpers ---------- */
export function el(tag, attrs = {}, ...kids) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
  e.append(...kids.flat(Infinity).filter(k => k != null));
  return e;
}
const r2 = v => Math.round(v * 100) / 100;
const pathOf = (pts, close = true) => pts.length ? 'M' + pts.map(p => r2(p[0]) + ' ' + r2(p[1])).join('L') + (close ? 'Z' : '') : '';
const line = (pts, w = 2, col = WH, op) => el('path', { d: pathOf(pts, false), fill: 'none', stroke: col, 'stroke-width': w, 'stroke-opacity': op });
const rect = (x, y, w, h, a) => el('rect', { x: r2(x), y: r2(y), width: r2(w), height: r2(h), ...a });
const ring = (x, y, r, col = WH, w = 2) => el('circle', { cx: r2(x), cy: r2(y), r, fill: 'none', stroke: col, 'stroke-width': w });

let ctx;
export function textWidth(s, size) {
  ctx ??= document.createElement('canvas').getContext('2d');
  ctx.font = `bold 100px ${FONT}`;
  return ctx.measureText(s).width * size / 100;
}
function text(s, x, y, size = 24, fill = WH, anchor) {
  const t = el('text', { x: r2(x), y: r2(y), 'font-size': size, fill, 'text-anchor': anchor, 'font-family': FONT, 'font-weight': 'bold',
    stroke: '#000', 'stroke-opacity': .75, 'stroke-width': 5, 'paint-order': 'stroke', 'stroke-linejoin': 'round' });
  t.textContent = s;
  return t;
}
/** Shrink text until it fits, but not below `min`. */
const fitSize = (s, max, size, min = 11) => Math.max(min, Math.min(size, size * max / Math.max(1, textWidth(s, size))));
/** Split a name over up to `max` lines so it can be drawn as large as possible in `room`. */
function wrap(s, room, size, max = 3, many = 17) {
  const w = s.split(' '), fit = (rows, z) => Math.min(...rows.map(t => fitSize(t, room, z, 1)));
  let best = [s], sz = fit(best, size);
  const rec = (i, rows) => {
    if (i === w.length) { if (rows.length > 1) { const z = fit(rows, Math.min(size, many)); if (z > sz + .5) { sz = z; best = rows; } } return; }
    if (rows.length < max) for (let j = i + 1; j <= w.length; j++) rec(j, [...rows, w.slice(i, j).join(' ')]);
  };
  if (sz < 15 && w.length <= 12) rec(0, []);
  return { rows: best, size: sz };
}
/** Lighten colours that would vanish on the dark page. */
function readable(hex) {
  let c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  for (let i = 0; i < 12 && c[0] * .3 + c[1] * .59 + c[2] * .11 < 130; i++) c = c.map(v => v + (255 - v) * .15);
  return '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
}
const two = v => +v.toPrecision(2);
const commas = v => v.toLocaleString('en-US', { maximumFractionDigits: 20 });
const width = m => m >= 1e4 ? commas(Math.round(m / 1e3)) + ' km' : m >= 1e3 ? r1(m / 1e3) + ' km' : m >= 10 ? Math.round(m) + ' m' : m >= 1 ? r1(m) + ' m' : m >= .1 ? Math.round(m * 100) + ' cm' : r1(m * 100) + ' cm';
/** A length to three digits, for real sizes: 1.75 m, 828 m, 2.74 km. */
export const dim = m => { const [v, u] = m >= 1e3 ? [m / 1e3, 'km'] : m >= 1 ? [m, 'm'] : [m * 100, 'cm']; return `${commas(v >= 100 ? Math.round(v) : +v.toPrecision(3))} ${u}`; };
const r1 = v => Math.round(v * 10) / 10;
const zoomText = z => `${commas(z >= 100 ? two(z) : z >= 2 ? Math.round(z) : r1(z))}x zoom from the photo`;

/* ---------- shapes ---------- */
function thin(pts, tol = .3) {
  const out = [];
  let q;
  for (const p of pts) if (!q || Math.abs(p[0] - q[0]) >= tol || Math.abs(p[1] - q[1]) >= tol) out.push(q = p);
  return out;
}
/** Clip a closed ring to a rectangle (Sutherland-Hodgman). Cuts are exact, so edges inside the rectangle don't move. */
function clip(pts, [x0, y0, x1, y1]) {
  for (const [ax, lim, s] of [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]]) {
    const out = [], inside = p => s * (p[ax] - lim) >= 0;
    pts.forEach((b, i) => {
      const a = pts[(i || pts.length) - 1];
      if (inside(a) !== inside(b)) { const t = (lim - a[ax]) / (b[ax] - a[ax]), o = a[1 - ax] + t * (b[1 - ax] - a[1 - ax]); out.push(ax ? [o, lim] : [lim, o]); }
      if (inside(b)) out.push(b);
    });
    pts = out;
    if (!pts.length) break;
  }
  return pts;
}
const starPts = s => Array.from({ length: 10 }, (_, j) => { const a = Math.PI / 2 + j * Math.PI / 5, r = s.radius * (j % 2 ? .382 : 1); return [s.cx + r * Math.cos(a), s.cy + r * Math.sin(a)]; });

/** Draw cleaned shapes. ox, oy = where the shape's 0,0 lands; k = units per metre; win = visible rectangle. */
export function drawShapes(shapes, { ox, oy, k, win, recolor }) {
  const M = 200, far = win && [win[0] - M, win[1] - M, win[2] + M, win[3] + M], g = el('g');
  const X = x => ox + x * k, Y = y => oy - y * k;
  const off = (a, b, c, d) => far && (Math.max(a, c) < far[0] || Math.min(a, c) > far[2] || Math.max(b, d) < far[1] || Math.min(b, d) > far[3]);
  for (const s of shapes) {
    if (s.min_px_per_m && k < s.min_px_per_m) continue;
    const a = { fill: recolor ? recolor(s.fill) : s.fill };
    if (s.stroke && s.stroke_width) Object.assign(a, { stroke: s.stroke, 'stroke-width': r2(Math.max(.8, s.stroke_width * k)), 'stroke-linejoin': 'round' });
    if (recolor) Object.assign(a, { stroke: WH, 'stroke-width': .8 });
    if (s.type === 'polygon' || s.type === 'star') {
      const rings = (s.type === 'star' ? [starPts(s)] : [s.points, ...s.holes]).map(r => {
        let q = r.map(([x, y]) => [X(x), Y(y)]);
        if (q.length > 40) q = thin(q);
        return far ? clip(q, far) : q;
      });
      if (rings[0].length > 2) g.append(el('path', { d: rings.filter(r => r.length > 2).map(r => pathOf(r)).join(''), 'fill-rule': 'evenodd', ...a }));
    } else if (s.type === 'rect') {
      let x = X(s.x), y = Y(s.y + s.height), w = s.width * k, h = s.height * k;
      if (off(x, y, x + w, y + h)) continue;
      // Hairlines such as a flagpole stay visible, as in the original.
      if (w < .8 && h > 1.5) { x -= (.8 - w) / 2; w = .8; } else if (h < .8 && w > 1.5) { y -= (.8 - h) / 2; h = .8; }
      if (far) { // huge numbers make some browsers wobble, so trim what can't be seen
        const nx = Math.max(x, far[0] - 1e4), ny = Math.max(y, far[1] - 1e4);
        w = Math.min(x + w, far[2] + 1e4) - nx; h = Math.min(y + h, far[3] + 1e4) - ny; x = nx; y = ny;
      }
      g.append(rect(x, y, w, h, { rx: s.radius ? r2(Math.min(s.radius * k, w / 2, h / 2)) : null, ...a }));
    } else if (s.type === 'ellipse') {
      if (off(X(s.cx - s.rx), Y(s.cy + s.ry), X(s.cx + s.rx), Y(s.cy - s.ry))) continue;
      g.append(el('ellipse', { cx: r2(X(s.cx)), cy: r2(Y(s.cy)), rx: r2(s.rx * k), ry: r2(s.ry * k), ...a }));
    } else if (s.type === 'line') {
      g.append(el('path', { d: pathOf(s.points.map(([x, y]) => [X(x), Y(y)]), false), fill: 'none', stroke: s.stroke, 'stroke-width': r2(Math.max(.8, s.stroke_width * k)), 'stroke-linejoin': 'round' }));
    }
  }
  return g;
}

/** Outline of any object's top view, projected onto the photo. `at` is an offset in km from `normal`. */
function moonShape(o, normal, at, sw, alpha) {
  let d = '', lines = '', visible = true;
  const proj = (r, closed) => {
    const pts = [];
    r.forEach((p, i) => { // long straight edges need extra points to follow the Moon's curve
      const q = r[(i + 1) % r.length], n = closed || i < r.length - 1 ? Math.min(60, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 40000)) || 1 : 1;
      for (let j = 0; j < n; j++) pts.push([(p[0] + (q[0] - p[0]) * j / n) / 1000 + at[0], (p[1] + (q[1] - p[1]) * j / n) / 1000 + at[1]]);
    });
    const out = placeOnMoon(pts, normal);
    visible &&= out.visible;
    return thin(out.px, .25);
  };
  const turn = (r, ccw) => (r.reduce((s, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return s + x * v - u * y; }, 0) > 0) === ccw ? r : [...r].reverse();
  for (const s of o.top) {
    if (s.type === 'line') { lines += pathOf(proj(s.points, false), false); continue; }
    const rings = s.type === 'polygon' ? [s.points, ...s.holes] : s.type === 'star' ? [starPts(s)]
      : s.type === 'rect' ? [[[s.x, s.y], [s.x + s.width, s.y], [s.x + s.width, s.y + s.height], [s.x, s.y + s.height]]]
      : [Array.from({ length: 72 }, (_, i) => [s.cx + s.rx * Math.cos(i * Math.PI / 36), s.cy + s.ry * Math.sin(i * Math.PI / 36)])];
    rings.forEach((r, i) => { const q = proj(turn(r, !i), true); if (q.length > 2) d += pathOf(q); });
  }
  const col = o.color, g = el('g', { stroke: col, 'stroke-width': sw, 'stroke-linejoin': 'round' });
  if (d) g.append(el('path', { d, fill: col, 'fill-opacity': alpha }));
  if (lines) g.append(el('path', { d: lines, fill: 'none' }));
  return { node: g, visible };
}

/* ---------- the plan for a scene ---------- */
/** scene: { moon: [objects], zoom: [three or more objects], hidden: Set of ids in the order they were hidden,
    zoomOff: Set of zoom ids that stay on the Moon but leave the panels } */
export function buildModel({ moon, zoom, hidden, zoomOff = new Set() }) {
  const { large, medium, small, list: all, warnings } = pickZoomRoles(zoom), plan = planZoom(large, medium, small, all);
  // Hidden objects keep their place. They only give it up, in the order they were hidden, when something can't fit.
  let list = [...moon], r = planMoon(list, large, plan.center);
  for (const id of hidden) if (r.overflow.some(o => !hidden.has(o.id)) && list.some(o => o.id === id)) { list = list.filter(o => o.id !== id); r = planMoon(list, large, plan.center); }
  const shown = o => !hidden.has(o.id);
  const pts = extent(large.top).map(([x, y]) => [x / 1000, y / 1000]), onMoon = placeOnMoon(pts, plan.normal), box = bbox(onMoon.px);
  const largeFits = onMoon.visible && box.y1 <= 1215 && box.x0 >= 40;
  return { large, medium, small, all, chain: all.length > 3, plan, warnings, shown, zoomed: o => shown(o) && !zoomOff.has(o.id), panels: !zoom.every(o => zoomOff.has(o.id)), placed: r.placed, visible: r.placed.filter(p => shown(p.object)),
    overflow: [...r.overflow, ...(largeFits ? [] : [large])].filter(shown), largeFits, largeBox: box,
    original: all.map(o => o.id).join() === DEFAULT_ZOOM };
}

/* ---------- label placement ---------- */
const hit = (a, b, m = 3) => a.x0 - m < b.x1 && a.x1 + m > b.x0 && a.y0 - m < b.y1 && a.y1 + m > b.y0;
function segHitsBox([p, q], b, m = 4) {
  let t0 = 0, t1 = 1;
  for (const [d, a, lo, hi] of [[q[0] - p[0], p[0], b.x0 - m, b.x1 + m], [q[1] - p[1], p[1], b.y0 - m, b.y1 + m]]) {
    if (Math.abs(d) < 1e-9) { if (a < lo || a > hi) return false; continue; }
    const u = (lo - a) / d, v = (hi - a) / d;
    t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
  }
  return t0 <= t1;
}
const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
const cross = ([a, b], [c, d]) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
const textBox = (s, x, y, size) => ({ x0: x, x1: x + textWidth(s, size), y0: y - size * .8, y1: y + size * .22 });
/** First candidate { s, x, y, size } that misses the orange box edges and other labels. */
function pickLabel(cands, orange, taken) {
  const edges = orange ? orange.map((p, i) => [p, orange[(i + 1) % 4]]) : [];
  const ok = c => { const b = textBox(c.s, c.x, c.y, c.size); return b.x0 >= PANEL_X + 4 && b.x1 <= PANEL_X + P.width - 4 && !edges.some(e => segHitsBox(e, b, 2)) && !taken.some(t => hit(b, t)); };
  const c = cands.find(ok);
  if (c) taken.push(textBox(c.s, c.x, c.y, c.size));
  return c;
}

/* ---------- the photo area ---------- */
export function drawPhoto(m, moonSrc) {
  const { plan } = m, svg = [], quad = firstBoxOnMoon(plan).px, top = P.top;
  svg.push(el('image', { href: moonSrc, x: 0, y: 0, width: 1920, height: 1280, preserveAspectRatio: 'none' }));
  const boxes = [];
  for (const p of m.visible) {
    const big = m.placed.indexOf(p) < 2;
    svg.push(moonShape(p.object, p.normal, [0, 0], big ? 2.6 : 1.2, big ? .45 : .7).node);
  }
  const photoW = o => o.size_m.width / 1000 * plan.photoPxPerKm;
  if (m.shown(m.large) && m.largeFits) svg.push(moonShape(m.large, plan.normal, [0, 0], .3, .7).node);
  for (const [o, x] of m.chain ? m.all.slice(1).map(o => [o, plan.targetX + plan.spots.get(o.id) / 1000]) : [[m.medium, plan.mediumX], [m.small, plan.targetX + m.small.size_m.width / 2000]])
    if (m.shown(o) && photoW(o) >= .5) svg.push(moonShape(o, plan.normal, [x, plan.anchorY], .3, .7).node);

  const circle = dashedCircle(m);
  if (circle) svg.push(el('path', { d: pathOf(circle.px), fill: 'none', stroke: BLUE, 'stroke-opacity': .8, 'stroke-width': 2, 'stroke-dasharray': '12 8' }));

  // The first beam and box
  if (m.panels) svg.push(...beam(quad, PANEL_X, PANEL_X + P.width, top), orangeBox(quad, 2.6));

  // Names. Big shapes carry their own name; the rest get a label above and a thin line down.
  const labels = [], leads = [], later = [], put = (...n) => svg.push(...n);
  for (const p of m.visible) boxes.push({ id: p.object.id, ...p.box });
  if (m.shown(m.large) && m.largeFits) boxes.push({ id: m.large.id, ...m.largeBox });
  const pair = m.all.slice(1).filter(m.shown);
  if (pair.length) {
    const names = pair.length > 2 ? [`${pair.length} MORE OBJECTS`] : pair.map(o => (o.id in SHORT ? short(o) : o.name).toUpperCase());
    const rows = [];
    for (const t of names.join(' + ').split(' ')) { const last = rows.at(-1); if (last && textWidth(`${last} ${t}`, 24) <= 250) rows[rows.length - 1] = `${last} ${t}`; else rows.push(t); }
    const size = Math.min(...rows.map(s => fitSize(s, 270, 24, 8))), w = Math.max(...rows.map(s => textWidth(s, size)), 100);
    const x = Math.min(1745, 1905 - w / 2), y = 690, start = [TX + 4, placeOnMoon([[plan.targetX, plan.anchorY]], plan.normal).px[0][1] - 3];
    rows.forEach((s, i) => put(text(s, x, y - (rows.length - 1 - i) * 28, size, OR, 'middle')));
    const tiny = pair.every(o => photoW(o) <= 3), note = m.chain ? 'in a row here' : tiny ? 'here, too small to see' : 'here';
    put(text(note, x, y + 26, 18, '#f2f2f2', 'middle'), line([[x - 10, y + 34], start], 1.8, WH, .9));
    labels.push({ x0: x - Math.max(w, textWidth(note, 18)) / 2, x1: x + Math.max(w, textWidth(note, 18)) / 2, y0: y - 20 - (rows.length - 1) * 28, y1: y + 31 });
    leads.push([[x - 10, y + 34], start]);
  }
  for (const p of m.visible) {
    const o = p.object, s = o.name.toUpperCase(), bw = p.box.width, unit = textWidth(s, 1);
    const cx = (p.box.x0 + p.box.x1) / 2, cy = (p.box.y0 + p.box.y1) / 2, preset = INSIDE[o.id];
    const size = Math.min(46, bw * .98 / unit, p.box.height * .3, 14 + bw * .09);
    if (preset || (size >= 25 && bw >= 60)) {
      const [sz, dx, dy] = preset ?? [size, 0, size * .4], w = unit * sz;
      put(text(s, cx + dx, cy + dy, sz, WH, 'middle'));
      const zs = Math.max(15, sz * .5), share = m.chain && [`${moonShare(o)} of the Moon`, moonShare(o)].find(t => textWidth(t, zs) < Math.max(bw * .8, w)); // how much of the Moon it covers
      if (share) put(text(share, cx + dx, cy + dy + zs * 1.35, zs, WH, 'middle'));
      labels.push({ x0: cx + dx - w / 2, x1: cx + dx + w / 2, y0: cy + dy - sz * .8, y1: cy + dy + (share ? zs * 1.6 : 5) });
    } else later.push({ o, box: p.box });
  }
  if (m.shown(m.large) && m.largeFits) later.push({ o: m.large, box: m.largeBox });
  const tries = [later, [...later].reverse()].map(order => {
    const L = [...labels], D = [...leads], out = [];
    let total = 0;
    for (const { o, box } of order) {
      const s = o.name.toUpperCase(), sub = box.width < 1.5 && box.height < 1.5 ? 'too small to see' : m.chain ? `${moonShare(o)} of the Moon` : o.id === 'new-york-city' ? 'five boroughs' : o.subtitle;
      const w = Math.max(textWidth(s, 24), textWidth(sub, 18)), tip = [(box.x0 + box.x1) / 2, box.y0 - 5];
      let best = null;
      const spots = SPOTS[o.id] ? [SPOTS[o.id]] : [];
      for (let y = Math.min(box.y0 - 80, 690); y > 130; y -= 30) for (const dx of [-15, -45, 15, -80, 45, -120, 90, -170, 140, -230]) spots.push([tip[0] + dx, y]);
      for (const [x0, y] of spots) {
        const x = Math.max(50 + w / 2, Math.min(1870 - w / 2, x0)), b = { x0: x - w / 2, x1: x + w / 2, y0: y - 20, y1: y + (sub ? 31 : 6) }, l = [[x, y + (sub ? 34 : 10)], tip];
        const cost = L.filter(t => hit(b, t, 8)).length * 10 + D.filter(t => segHitsBox(t, b, 6)).length * 6 + L.filter(t => segHitsBox(l, t)).length * 6
          + D.filter(t => cross(l, t)).length * 4 + boxes.filter(t => t.id !== o.id && hit(b, t)).length * 3 + boxes.filter(t => t.id !== o.id && segHitsBox(l, t, 1)).length * 2;
        if (!best || cost < best.cost) best = { cost, x, y, b, l };
        if (!cost) break;
      }
      total += best.cost; L.push(best.b); D.push(best.l);
      out.push(line(best.l, 1.8, WH, .9), text(s, best.x, best.y, 24, readable(o.color), 'middle'));
      if (sub) out.push(text(sub, best.x, best.y + 26, 18, '#f2f2f2', 'middle'));
    }
    return { total, out };
  });
  put(...(tries[1].total < tries[0].total ? tries[1] : tries[0]).out);
  if (moonSrc) put(text('Biggest to smallest, left to right. All at one true scale.', 50, 60, 28));
  if (m.panels) put(text('FOLLOW THE LINE', 24, 1262, 30, OR), text('Each box opens into', 24, 1296, 20), text('the view below it', 24, 1322, 20));
  return svg;
}
/** Circle with the same area as the biggest object on the Moon, when that object is an area. */
function dashedCircle(m) {
  const p = m.placed[0];
  if (!p || p.object.kind !== 'area' || !p.object.area_km2 || !m.shown(p.object)) return null;
  const r = Math.sqrt(p.object.area_km2 / Math.PI);
  const c = placeOnMoon(Array.from({ length: 180 }, (_, i) => [r * Math.sin(i * Math.PI / 90), r * Math.cos(i * Math.PI / 90)]), p.normal);
  return c.visible ? { px: c.px, widthKm: 2 * r, object: p.object } : null;
}

/* ---------- track pieces ---------- */
function orangeBox(q, w = 3.2) {
  return el('g', { fill: 'none' }, el('path', { d: pathOf(q), stroke: '#000', 'stroke-opacity': .8, 'stroke-width': w + 3 }), el('path', { d: pathOf(q), stroke: OR, 'stroke-width': w }));
}
/** From a box's bottom corners to the next view's top edge, with the arrow on the line. */
function beam(q, x0, x1, y) {
  const by = (q[2][1] + q[3][1]) / 2;
  return [el('path', { d: pathOf([q[3], q[2], [x1, y], [x0, y]]), fill: OR, 'fill-opacity': .17 }),
    line([q[3], [x0, y]], 1.6, OR, .8), line([q[2], [x1, y]], 1.6, OR, .8),
    line([[TX, by], [TX, Math.max(by, y - 14)]], 5, OR), el('path', { d: pathOf([[TX - 11, y - 17], [TX + 11, y - 17], [TX, y - 1]]), fill: OR })];
}
function scaleBar(x, y, k) { // k = units per metre
  let L = 10 ** Math.floor(Math.log10(120 / k));
  L *= L * 5 * k < 120 ? 5 : L * 2 * k < 120 ? 2 : 1;
  const l = L * k, d = pathOf([[x, y - 5], [x, y], [x + l, y], [x + l, y - 5]], false);
  const s = L >= 1000 ? commas(+(L / 1000).toPrecision(1)) + ' km' : L >= 1 ? +L.toPrecision(1) + ' m' : L >= .01 ? +(L * 100).toPrecision(1) + ' cm' : +(L * 1000).toPrecision(1) + ' mm';
  return { node: el('g', { fill: 'none' }, el('path', { d, stroke: '#000', 'stroke-width': 6 }), el('path', { d, stroke: WH, 'stroke-width': 2.6 }), text(s, x, y - 11, 17)), box: { x0: x, x1: x + l, y0: y - 28, y1: y } };
}

/** Everything inside a view's window except labels. Works for the 40 panels, the finale and the
    full-screen player, which passes its own x for the orange line. */
function drawScene(m, v, win) {
  const { plan } = m, k = v.pxPerM, sideView = v.kind === 'side', tx = v.x ?? TX, ground = v.originY ?? v.y + v.top * k, g = [];
  const M = m.medium.size_m, S = m.small.size_m;
  if (m.chain) {
    g.push(rect(win[0], win[1], win[2] - win[0], win[3] - win[1], { fill: sideView ? '#030305' : '#333336' }));
    if (sideView) g.push(rect(win[0], ground, win[2] - win[0], win[3] - ground, { fill: '#5c5c5e' }));
    for (const { o, x, y } of inRow(m, v, win)) g.push(drawShapes(sideView ? o.side : o.top, { ox: x, oy: y, k, win, recolor: o === m.large && o.kind === 'area' ? f => f === o.color ? '#adbfdb' : f : null }));
    return { nodes: g, ground };
  }
  if (sideView) {
    g.push(rect(win[0], win[1], win[2] - win[0], win[3] - win[1], { fill: '#030305' }), rect(win[0], ground, win[2] - win[0], win[3] - ground, { fill: '#5c5c5e' }));
    if (m.zoomed(m.medium)) g.push(drawShapes(m.medium.side, { ox: tx - (plan.gapMS + M.width / 2) * k, oy: ground, k, win }));
    if (m.zoomed(m.small)) g.push(drawShapes(m.small.side, { ox: tx + S.width / 2 * k, oy: ground, k, win }));
  } else {
    g.push(rect(win[0], win[1], win[2] - win[0], win[3] - win[1], { fill: '#333336' }));
    const L = m.large, area = L.kind === 'area';
    if (m.zoomed(L)) g.push(drawShapes(L.top, { ox: tx - plan.targetX * 1000 * k, oy: ground + plan.anchorY * 1000 * k, k, win, recolor: area ? f => f === L.color ? '#adbfdb' : f : null }));
    if (m.zoomed(m.medium)) g.push(drawShapes(m.medium.top, { ox: tx + (plan.mediumX - plan.targetX) * 1000 * k, oy: ground, k, win }));
    if (m.zoomed(m.small)) g.push(drawShapes(m.small.top, { ox: tx + S.width / 2 * k, oy: ground, k, win }));
  }
  return { nodes: g, ground };
}
/** The objects of a chain that show in a view, biggest first. x, y = where the object's 0,0 lands. box = the whole object, seen = the part in the window. */
function inRow(m, v, win) {
  const k = v.pxPerM, tx = v.x ?? TX, ground = v.originY ?? v.y + v.top * k, sideView = v.kind === 'side', out = [];
  for (const o of m.all) {
    if (!m.zoomed(o) || (sideView && !hasSide(o))) continue;
    const x = tx + m.plan.spots.get(o.id) * k, y = o === m.large && !sideView ? ground + m.plan.anchorY * 1000 * k : ground;
    const e = sizeBox(o, sideView), box = { x0: x + e.x0 * k, x1: x + e.x1 * k, y0: y - e.y1 * k, y1: y - e.y0 * k };
    const seen = (!sideView && o === m.large && largeInView(m, v, win)) || { x0: Math.max(box.x0, win[0]), x1: Math.min(box.x1, win[2]), y0: Math.max(box.y0, win[1]), y1: Math.min(box.y1, win[3]) };
    if (seen.x1 <= seen.x0 || seen.y1 <= seen.y0) continue;
    const w = (seen.x1 - seen.x0) / (win[2] - win[0]), h = (seen.y1 - seen.y0) / (win[3] - win[1]);
    out.push({ o, x, y, box, seen, w, h, shows: (seen.x1 - seen.x0) / (box.x1 - box.x0), big: Math.max(seen.x1 - seen.x0, seen.y1 - seen.y0), whole: box.x0 >= win[0] - .5 && box.x1 <= win[2] + .5 && box.y0 >= win[1] - .5 && box.y1 <= win[3] + .5 });
  }
  return out;
}
const sizeBoxes = new WeakMap();
function sizeBox(o, sideView) {
  if (!sizeBoxes.has(o)) sizeBoxes.set(o, {});
  return sizeBoxes.get(o)[sideView] ??= bbox(extent(sideView ? o.side : o.top));
}
/** Names for a chain, biggest object first, clear of each other and of the orange box. */
function rowNames(m, v, win, q, taken, sizes) {
  const out = [], edges = q ? q.map((p, i) => [p, q[(i + 1) % 4]]) : [];
  for (const { o, seen, box, big, shows } of inRow(m, v, win)) {
    if (big < sizes[0] * .9 || shows < .25) continue; // too small, or nearly gone off the side
    const s = short(o), mid = (seen.x0 + seen.x1) / 2, room = seen.x1 - seen.x0, cands = [];
    for (const z of sizes) {
      const w = textWidth(s, z), put = (x, y) => cands.push({ s, x: Math.min(win[2] - w - 6, Math.max(win[0] + 6, x)), y, size: z });
      if (box.y0 - 7 - z > win[1]) put(mid - w / 2, box.y0 - 7); // above it
      if (room > w + 12) for (const f of [.5, .3, .7]) for (const x of [mid - w / 2, seen.x0 + 8, seen.x1 - w - 8]) put(x, Math.max(win[1] + z + 6, seen.y0 + (seen.y1 - seen.y0) * f + z * .35)); // on it
      if (v.kind === 'top' && box.y1 + z + 6 < win[3]) put(mid - w / 2, box.y1 + z + 2);
      if (room > w * .6) for (const f of [.4, .15, .75]) put(mid - w / 2, Math.max(win[1] + z + 6, seen.y0 + (seen.y1 - seen.y0) * f));
    }
    const c = cands.find(c => { const b = textBox(s, c.x, c.y, c.size); return !taken.some(t => hit(b, t)) && !edges.some(e => segHitsBox(e, b, 2)); });
    if (c) { taken.push(textBox(s, c.x, c.y, c.size)); out.push(text(s, c.x, c.y, r2(c.size))); }
  }
  return out;
}

/** The part of the large object that shows in a top view, as a box, or null. */
function largeInView(m, v, win) {
  const k = v.pxPerM, ox = (v.x ?? TX) - m.plan.targetX * 1000 * k, oy = (v.originY ?? v.y + v.top * k) + m.plan.anchorY * 1000 * k;
  let b = null;
  for (const s of m.large.top) {
    const e = extent([s]), eb = bbox(e), r = s.type === 'polygon' ? s.points : [[eb.x0, eb.y0], [eb.x1, eb.y0], [eb.x1, eb.y1], [eb.x0, eb.y1]];
    const q = clip(r.map(([x, y]) => [ox + x * k, oy - y * k]), win);
    if (q.length > 2) { const c = bbox(q); b = b ? { x0: Math.min(b.x0, c.x0), x1: Math.max(b.x1, c.x1), y0: Math.min(b.y0, c.y0), y1: Math.max(b.y1, c.y1) } : c; }
  }
  return b;
}
const allOfLarge = (m, v) => { // is the whole large object inside this window?
  const b = bbox(extent(m.large.top)), x = m.plan.targetX * 1000, y = m.plan.anchorY * 1000;
  return b.x0 - x >= v.left && b.x1 - x <= v.left + v.widthM && b.y1 - y <= v.top && b.y0 - y >= v.top - v.heightM;
};

/* ---------- captions ---------- */
export function caption(m, i) {
  const { plan } = m;
  if (i === 40) return { number: 41, width: width(plan.finale.widthM) + ' across', see: m.original ? (m.zoomed(m.small) ? 'The flag' : '') : m.zoomed(m.small) ? inWords(m.small)[0].toUpperCase() + inWords(m.small).slice(1) : '', compare: '', zoom: zoomText(plan.finale.zoom) };
  const v = plan.views[i], k = v.pxPerM, [L, M, S] = [m.large, m.medium, m.small], isTop = v.kind === 'top';
  if (m.chain) {
    const win = [PANEL_X, v.y, PANEL_X + P.width, v.y + P.height], row = inRow(m, v, win), turned = !isTop && plan.views[i - 1]?.kind === 'top';
    const most = list => list.reduce((a, r) => !a || Math.max(r.w, r.h) > Math.max(a.w, a.h) ? r : a, null);
    const whole = most(row.filter(r => r.whole)), part = most(row.filter(r => !r.whole && r.shows > .25)), all = whole && (Math.max(whole.w, whole.h) >= .3 || !part) ? whole : null, hero = all ?? part;
    const see = !hero ? isTop ? 'Looking straight down' : 'Looking from the ground' : all ? `All of ${inWords(all.o)}` : `Right beside ${inWords(part.o)}`;
    const pct = hero && Math.max(hero.w, hero.h) * 100;
    return { number: i + 1, width: width(v.widthM) + ' across', see: turned ? 'Now seen from the ground' : see, zoom: zoomText(v.zoom),
      compare: !hero ? '' : pct >= 99 ? `${short(hero.o)} fills the view` : `${short(hero.o)}: ${Math.max(1, Math.round(pct))}% of the view ${hero.h >= hero.w ? 'height' : 'width'}` };
  }
  const firstSide = !isTop && plan.views[i - 1]?.kind === 'top';
  const mw = Math.max(M.size_m.width, isTop ? M.size_m.depth : M.size_m.height) * k, sw = Math.max(S.size_m.width, isTop ? S.size_m.depth : S.size_m.height) * k;
  let see;
  const ok = (...o) => o.every(m.zoomed);
  if (m.original && ok(L, M, S)) see = originalWords(v);
  else if (firstSide) see = 'Same scale, now seen from the ground';
  else {
    const [l, md, sm] = [L, M, S].map(inWords);
    const mFits = M.size_m.width + plan.gapMS <= -v.left && (isTop ? M.size_m.depth <= v.heightM : M.size_m.height <= v.top);
    const list = isTop ? [
      [allOfLarge(m, v), [L], `All of ${l}`],
      [mw < 8, [L], `Closing in on the edge of ${l}`], [mw < 60, [M, L], `${md} appears beside ${l}`], [mw < 200, [M], `${md} takes shape`],
      [mFits && sw < 14, [M, S], `All of ${md}; ${sm} is a dot`], [sw < 14, [M, S], `${sm} is a dot beside ${md}`], [mFits, [M, S], `All of ${md}, with ${sm} beside it`],
      [mw >= 60 && mFits, [M], `All of ${md}`], [mw >= 60, [M], `Closing in on the edge of ${md}`], [sw >= 3, [S], `Closing in on ${sm}`]]
      : [[sw < 3, [S, M], `${sm} is a speck beside ${md}`], [sw < 12, [S], `${sm} starts to show`], [true, [S], `Closing in on ${sm}`], [true, [M], `Closing in beside ${md}`]];
    see = list.find(([test, who]) => test && ok(...who))?.[2] ?? (isTop ? 'Looking straight down' : 'Looking from the ground');
    see = see[0].toUpperCase() + see.slice(1);
  }
  // How big one object is next to the whole view
  let ref = plan.mode === 'turn' ? (isTop ? M : S) : M.size_m.width < v.widthM ? M : S;
  if (!m.zoomed(ref)) ref = null;
  const n = ref && v.widthM / (CLOTH[ref.id] ?? ref.size_m.width);
  const compare = !ref ? '' : n < 1.05 ? `${short(ref)} fills the view width` : `${short(ref)} = 1/${commas(n >= 10 ? two(n) : r1(n))} of the view width`;
  return { number: i + 1, width: width(v.widthM) + ' across', see, compare, zoom: zoomText(v.zoom) };
}
function originalWords(v) {
  const h = v.heightM, pick = (list, last) => list.find(([lim]) => h >= lim * .995)?.[1] ?? last;
  return v.kind === 'top'
    ? pick([[50e3, 'All of New York City'], [9e3, "Closing in on the city's east side"], [2600, 'The city edge; the stadium appears'], [900, 'The stadium beside the city edge'], [300, 'The stadium takes shape']], 'The whole stadium; the flag is a dot')
    : pick([[240, 'Same scale, now seen from the ground'], [110, 'The flag is a speck by the wall'], [45, 'The flag starts to show'], [14, 'The flag beside the stadium wall']], 'Closing in on the flag');
}

/* ---------- one zoom panel (0 to 39) ---------- */
export function drawPanel(m, i, { bare = false } = {}) {
  const { plan } = m, v = plan.views[i], k = v.pxPerM, X = PANEL_X, Y = v.y, out = [];
  const win = [X, Y, X + P.width, Y + P.height], mid = Y + P.height / 2, isTop = v.kind === 'top';
  const q = nextBox(plan, i), atTurn = !q, { nodes, ground } = drawScene(m, v, win), inner = [...nodes], taken = [];
  const M = m.medium.size_m, S = m.small.size_m, mR = TX - plan.gapMS * k, mL = mR - M.width * k, sw = S.width * k;
  const bL = q ? q[0][0] : X + 8, bT = q ? q[0][1] : Y + 4, bR = Math.min(q ? q[1][0] : win[2], win[2]) - 8;
  const say = (c, col = WH) => c && inner.push(text(c.s, c.x, c.y, r2(c.size), col));
  const bar = scaleBar(X + 12, Y + P.height - 14, k);
  taken.push(bar.box);

  // A name to the right of the orange line, with an optional short line pointing at something.
  const nameRight = (o, size, y, from, near) => {
    let right = bR;
    if (right - near < 60) { near = Math.max(near, bR + 18); right = win[2] - 8; } // no room inside the orange box
    if (right - near < 40) return;
    const { rows, size: sz } = wrap(short(o), right - near, size);
    if (from != null) inner.push(line([[near - 6, y], [from, y]], 1.6));
    const ty = Math.min(y, (q ? q[2][1] : win[3]) - 8 - rows.length * sz * .58); // stay above the box's bottom edge
    rows.forEach((t, j) => { const c = { s: t, x: near, y: ty + 7 + (j - (rows.length - 1) / 2) * sz * 1.15, size: sz }; taken.push(textBox(c.s, c.x, c.y, c.size)); say(c); });
  };

  if (m.chain) inner.push(...rowNames(m, v, win, q, taken, [22, 18, 15]));
  else if (isTop) {
    const mw = M.width * k, sBig = Math.max(S.width, S.depth) * k, showS = m.zoomed(m.small) && (atTurn || (plan.mode === 'top' && mw >= 200) || (plan.mode === 'top' && !m.zoomed(m.medium) && sBig >= 3));
    if (showS && sBig < 14) inner.push(ring(atTurn && sBig < 3 ? TX : TX + sw / 2, mid, 8, OR));
    if (showS && sw < 110) { if (atTurn && sBig < 14) nameRight(m.small, 20, mid, null, TX + 18); else nameRight(m.small, 20, mid, TX + Math.max(sw + 5, 12), TX + Math.max(sw, 14) + 28); }
    if (m.zoomed(m.medium)) {
      if (Math.max(mw, M.depth * k) < 14) inner.push(ring((mL + mR) / 2, mid, 11, WH, 2.5));
      if (showS) {
        const s = short(m.medium), w = textWidth(s, 22), cands = [{ s, x: mL - w - 28, y: mid + 8, size: 22 }];
        for (const size of [22, 18, 15]) for (const y of [bT + size + 8, mid + 7, mid + 40, Y + P.height - 40]) for (const x of [Math.max(mL, bL) + 12, X + 16]) cands.push({ s, x, y, size });
        say(pickLabel(cands, q, taken));
      } else if (mw < 120) nameRight(m.medium, 20, mid, (mL + mR) / 2 + Math.max(mw / 2 + 4, 12), TX + 76);
      else nameRight(m.medium, 20, mid, null, TX + 22);
    }
    const lb = m.zoomed(m.large) && largeInView(m, v, win);
    if (lb) {
      const s = short(m.large), w = textWidth(s, 26), lx = lb.x0 - (m.original ? 84 : w + 16);
      const cands = m.original ? [lx > X + 14 ? { s, x: lx, y: Y + 98, size: 26 } : { s, x: X + 16, y: Y + 36, size: 26 }] : [];
      if (lx > X + 14) for (const y of [98, 128, 70]) cands.push({ s, x: lx, y: Y + y, size: 26 });
      for (const size of [26, 21, 17]) for (const y of [bT + size + 8, mid + 9, mid + 45]) cands.push({ s, x: Math.max(bL + 12, lb.x0 + 8), y, size });
      for (const size of [26, 21, 17, 14]) for (const y of [Y + 36, mid - 10, mid + 20]) cands.push({ s, x: X + 16, y, size });
      const onIt = c => c.x < lb.x0 || c.x + textWidth(s, c.size) * .7 < lb.x1; // never print the name away from the object
      const c = m.original ? cands[0] : pickLabel(cands.filter(onIt), q, taken);
      say(c);
    }
  } else {
    const sBig = Math.max(S.width, S.height) * k, near = m.original ? 3 : 14, circled = sBig < near;
    if (m.zoomed(m.small)) {
      if (circled) inner.push(ring(TX + sw / 2, ground - Math.max(S.height * k / 2, .1), 8, OR));
      if (sw < 42) { const y = Math.max(Y + 22, ground - Math.max(.82 * S.height * k, 8)); nameRight(m.small, 20, y, TX + Math.max(sw * 1.05, 3) + (circled ? 10 : 5), TX + 82); }
    }
    if (m.zoomed(m.medium)) {
      const roof = ground - M.height * k, cut = mL <= X, s = cut && m.medium.id === 'metlife-stadium' ? 'stadium wall' : short(m.medium), size = cut ? 22 : 20;
      const y = roof > Y + 56 ? roof - 9 : cut ? Y + 34 : Math.max(roof, Y) + 28, x = cut ? X + 16 : mL + (roof > Y + 56 ? 4 : 14);
      const cands = [{ s, x, y, size }];
      if (Math.max(M.width, M.height) * k < 14) inner.push(ring((mL + mR) / 2, (roof + ground) / 2, 11, WH, 2.5));
      for (const z of [size, 16, 13]) for (const yy of [y, bT + z + 8, bT - 8, Math.min(ground - 12, mid + 20)]) for (const xx of [x, Math.max(bL, mL) + 12, mR - textWidth(s, z) - 12, X + 10]) cands.push({ s, x: xx, y: yy, size: z });
      say(m.original ? cands[0] : pickLabel(cands, q, taken));
    }
  }
  inner.push(bar.node);
  if (q) inner.push(line([[TX, Y], [TX, q[0][1]]], 1.6, OR, .55));
  if (bare && q) inner.push(orangeBox(q));
  out.push(el('svg', { x: X, y: Y, width: P.width, height: P.height, viewBox: `${X} ${Y} ${P.width} ${P.height}`, overflow: 'hidden' }, inner));
  out.push(rect(X, Y, P.width, P.height, { fill: 'none', stroke: WH, 'stroke-width': 2 }));
  if (bare) return out;
  const n = plan.views[i + 1], from = q ?? [[X, Y], [X + P.width, Y], [X + P.width, Y + P.height], [X, Y + P.height]];
  out.push(...(n ? beam(from, X, X + P.width, n.y) : beam(from, F.x, F.x + F.width, F.y)));
  if (q) out.push(orangeBox(q));
  const c = caption(m, i), right = (s, dy, size, col) => s && out.push(text(s, X - 24, Y + dy, r2(fitSize(s, X - 40, size)), col, 'end'));
  right(String(c.number), 46, 42, OR); right(c.width, 84, 30, WH); right(c.see, 114, 22, SOFT); right(c.compare, 142, 20, SOFT); right(c.zoom, 169, 20, ZOOM);
  return out;
}

/* ---------- view 41 ---------- */
export function drawFinale(m) {
  const { plan } = m, v = { ...plan.finale }, k = v.pxPerM, S = m.small.size_m, M = m.medium.size_m, win = [F.x, F.y, F.x + F.width, F.y + F.height];
  const { nodes, ground } = drawScene(m, v, win), g = [...nodes], c = caption(m, 40), sideView = v.kind === 'side';
  const wx = TX - plan.gapMS * k, sw = S.width * k, sh = (sideView ? S.height : S.depth) * k, mh = (sideView ? M.height : M.depth) * k;
  const base = sideView ? ground : ground + sh / 2, top = base - sh, mTop = sideView ? ground - mh : ground - mh / 2, sShown = m.zoomed(m.small), mShown = m.zoomed(m.medium);
  g.push(line([[TX, F.y], [TX, Math.max(F.y, top)]], 1.6, OR, .55));
  if (m.chain) {
    const s = dim(S.width), w = textWidth(s, 24), box = [F.x, F.y, F.x + F.width, F.y + F.height];
    if (sShown) g.push(line([[TX, top - 10], [TX + sw, top - 10]]), line([[TX, top - 16], [TX, top - 4]]), line([[TX + sw, top - 16], [TX + sw, top - 4]]), text(s, Math.min(TX + sw / 2, F.x + F.width - 10 - w / 2), top - 20, 24, WH, 'middle'));
    const b = scaleBar(F.x + 12, F.y + F.height - 14, k), taken = [b.box, { x0: F.x, x1: F.x + 60 + Math.max(textWidth(c.width, 34), textWidth(c.see, 26), textWidth(c.zoom, 22)), y0: F.y, y1: F.y + 215 }];
    if (sShown) taken.push({ x0: TX, x1: TX + sw, y0: top - 46, y1: top });
    g.push(...rowNames(m, v, box, null, taken, [28, 22]), text('41', F.x + 40, F.y + 80, 64, OR), text(c.width, F.x + 40, F.y + 128, 34), text(c.see, F.x + 40, F.y + 166, 26, SOFT), text(c.zoom, F.x + 40, F.y + (c.see ? 200 : 166), 22, ZOOM), b.node);
    return [el('svg', { x: F.x, y: F.y, width: F.width, height: F.height, viewBox: `${F.x} ${F.y} ${F.width} ${F.height}`, overflow: 'hidden' }, g), rect(F.x, F.y, F.width, F.height, { fill: 'none', stroke: WH, 'stroke-width': 2.5 })];
  }
  if (mShown) {
    const s = m.medium.id === 'metlife-stadium' && sideView ? 'stadium wall' : short(m.medium), y = Math.min(F.y + F.height - 80, Math.max(F.y + 44, mTop > F.y + 60 ? mTop - 14 : mTop + 40));
    const x = Math.max(F.x + 20, wx - M.width * k + (mTop > F.y + 60 ? 0 : 14)), size = fitSize(s, Math.max(120, wx - x - 16), 28, 16);
    g.push(text(s, x, y, size));
  }
  const heightText = m.original ? '8 ft' : dim(sideView ? S.height : S.depth), ax = TX - 46;
  if (sShown) {
    g.push(line([[ax, base], [ax, top]]), line([[ax - 8, base], [ax + 8, base]]), line([[ax - 8, top], [ax + 8, top]]), text(heightText, ax - 14, (base + top) / 2 + 9, 26, WH, 'end'));
    if (m.original) g.push(text('3 x 5 ft', TX + 22, ground - (2.438 - .9144) * k + 38, 26), text('nylon flag', TX + 22, ground - (2.438 - .9144) * k + 68, 22, SOFT));
    else {
      const y = Math.max(F.y + 32, top - 12), s = dim(S.width), w = textWidth(s, 20), x = Math.min(Math.max(TX + sw / 2, TX + 6 + w / 2), F.x + F.width - 10 - w / 2);
      g.push(line([[TX, y], [TX + sw, y]]), line([[TX, y - 6], [TX, y + 6]]), line([[TX + sw, y - 6], [TX + sw, y + 6]]), text(s, x, y - 10, 20, WH, 'middle'));
    }
  }
  if (sShown && mShown) {
    const y = sideView ? ground - 34 : F.y + F.height - 50, names = `${inWords(m.medium)} to ${inWords(m.small)}`, dist = m.original ? '6 m' : dim(+plan.gapMS.toPrecision(2));
    const room = ax - wx - 30, s = [m.original ? '6 m from wall to flag' : `${dist} from ${names}`, dist].find(t => textWidth(t, 24) < room);
    g.push(line([[wx, y], [TX, y]]), line([[wx, y - 8], [wx, y + 8]]), line([[TX, y - 8], [TX, y + 8]]));
    g.push(s ? text(s, (wx + (m.original ? TX : ax)) / 2, y - 14, 24, WH, 'middle') : text(`${dist} apart`, wx - 12, y + 8, 22, WH, 'end'));
  }
  // The number block sits beside the medium object, or over it when the gap is narrow.
  const need = Math.max(textWidth(c.width, 34), textWidth(c.see, 26), textWidth(c.zoom, 22)) + 40, room = ax - textWidth(heightText, 26) - 20 - wx;
  const [bx, by] = !mShown ? [F.x + 60, F.y + 80] : need < room ? [wx + 40, F.y + 80] : mTop > F.y + 300 ? [F.x + 40, F.y + 80] : [F.x + 40, F.y + 150];
  g.push(text('41', bx, by, 64, OR), text(c.width, bx, by + 48, 34), text(c.see, bx, by + 86, 26, SOFT), text(c.zoom, bx, by + (c.see ? 120 : 86), 22, ZOOM));
  g.push(scaleBar(F.x + 12, F.y + F.height - 14, k).node);
  return [el('svg', { x: F.x, y: F.y, width: F.width, height: F.height, viewBox: `${F.x} ${F.y} ${F.width} ${F.height}`, overflow: 'hidden' }, g), rect(F.x, F.y, F.width, F.height, { fill: 'none', stroke: WH, 'stroke-width': 2.5 })];
}

/* ---------- the math box ---------- */
export function mathRows(m) {
  const size = o => {
    const s = o.size_m, [w, d] = [s.width, s.depth], u = Math.max(w, d) >= 1000 ? [1000, 'km'] : Math.max(w, d) >= 1 ? [1, 'm'] : [.01, 'cm'];
    const f = v => commas(v / u[0] >= 10 ? Math.round(v / u[0]) : two(v / u[0]));
    const both = Math.min(w, d) / u[0] < .1 ? `${dim(w)} x ${dim(d)}` : `${f(w)} x ${f(d)} ${u[1]}`;
    return MATH[o.id]?.[1] ?? both + (s.height ? `, ${dim(s.height)} tall` : '');
  };
  const tiny = v => v >= 1 ? r1(v) : commas(+v.toPrecision(1));
  const px = (w, h) => Math.max(w, h) >= 10 ? `${Math.round(w)} x ${Math.round(h)} px` : Math.max(w, h) >= 1 ? `${tiny(w)} x ${tiny(h)} px` : +w.toPrecision(1) < 1e-4 ? 'under 0.0001 px' : `about ${commas(+w.toPrecision(1))} px`;
  const row = (o, photo, color) => ({ name: MATH[o.id]?.[0] ?? o.name, size: size(o), photo, share: moonShare(o), color, object: o });
  const rows = m.overflow.filter(o => o !== m.large).map(o => row(o, "doesn't fit at true scale", readable(o.color)));
  for (const p of m.visible) rows.push(row(p.object, px(p.box.width, p.box.height), readable(p.object.color)));
  rows.sort((a, b) => longest(b.object) - longest(a.object));
  if (m.shown(m.large)) rows.push(row(m.large, m.largeFits ? px(m.largeBox.width, m.largeBox.height) : "doesn't fit at true scale", readable(m.large.color)));
  for (const o of m.all.slice(1)) if (m.shown(o)) { const w = o.size_m.width / 1000 * m.plan.photoPxPerKm; rows.push(row(o, px(w, o.size_m.depth / 1000 * m.plan.photoPxPerKm), WH)); }
  return rows;
}
export function mathFacts(m) {
  const c = dashedCircle(m), facts = [['Camera to surface', '6,545 km / 4,067 mi'], ['', '(NASA closest pass)'], ["Check: Earth's size", 'gives about 6,500 km'], ['Moon', '3,474 km wide'], ['Full disk', '1,850 px']];
  if (c) facts.push(['Blue dashed circle', `same area as ${c.object.name},`, BLUE], ['', `${commas(Math.round(c.widthKm))} km wide`, BLUE]);
  const notes = ['px = pixels in the original photo', "Share = part of the Moon's whole surface it covers"];
  if (m.visible.some(p => p.object.id === 'lake-okeechobee')) notes.push('Lake Okeechobee: open water plus the marsh inside its dike');
  return { facts, notes };
}
const mathHeight = m => Math.max(LG.height, 90 + 31 * mathRows(m).length);
export function drawMath(m) {
  const y0 = LG.y, g = [rect(LG.x, y0, LG.width, mathHeight(m), { fill: '#0d0f1a', stroke: WH, 'stroke-opacity': .6, 'stroke-width': 1.5 }), text('THE MATH', 44, y0 + 36, 24)];
  const { facts, notes } = mathFacts(m);
  facts.forEach(([a, b, col = WH], i) => g.push(text(a, 44, y0 + 72 + i * 31, 19, col), text(b, 290, y0 + 72 + i * 31, r2(fitSize(b, 450, 19)), col)));
  notes.forEach((s, i) => g.push(text(s, 44, y0 + 288 + i * 24, 17, DIM)));
  g.push(text('Real width x height', 1080, y0 + 36, 18, DIM), text('Size in the photo', 1400, y0 + 36, 18, DIM), text('Share of the Moon', 1655, y0 + 36, 18, DIM));
  mathRows(m).forEach((r, i) => { const y = y0 + 69 + i * 31; g.push(text(r.name, 760, y, r2(fitSize(r.name, 305, 19)), r.color), text(r.size, 1080, y, r2(fitSize(r.size, 305, 19)), r.color), text(r.photo, 1400, y, r2(fitSize(r.photo, 240, 19)), r.color), text(r.share, 1655, y, r2(fitSize(r.share, 230, 19)), r.color)); });
  return g;
}

/* ---------- blocks ---------- */
/** The page is cut into blocks so each can be drawn when it gets near the screen. y and h are layout units. */
export function blocks(moonSrc) {
  const list = [{ id: 'photo', y: 0, h: 1340, draw: m => drawPhoto(m, moonSrc) }];
  for (let i = 0; i < 40; i++) { const y = P.top + i * P.step; list.push({ id: 'view', index: i, y: y - 2, h: (i < 39 ? P.step : F.y - y) + 2, draw: m => drawPanel(m, i) }); }
  list.push({ id: 'view', index: 40, y: F.y - 2, h: F.height + 4, draw: drawFinale }, { id: 'math', y: LG.y - 2, h: LG.height + 4, draw: drawMath });
  return list;
}
/** The math box grows with the number of objects. */
export const blockHeight = (m, b) => b.id === 'math' ? mathHeight(m) + 4 : b.h;
export const blockSvg = (b, kids, h = b.h) => el('svg', { viewBox: `0 ${b.y} 1920 ${h}`, 'aria-hidden': 'true', focusable: 'false' }, kids);
/** Without the zoom panels, the math box moves up under the photo. */
const MATH_UP = 1300;
export const pageHeight = m => (m.panels ? LG.y : MATH_UP) + mathHeight(m) + 19;
export const blockTop = (m, b) => b.id === 'math' && !m.panels ? MATH_UP - 2 : b.y;
export const blockShown = (m, b) => b.id !== 'view' || m.panels;
/** The whole image as one SVG, for downloads. */
export function wholeSvg(m, moonData, fontData) {
  const H = pageHeight(m), style = el('style');
  style.textContent = `@font-face{font-family:MoonSans;font-weight:bold;src:url(${fontData}) format("woff2")}`;
  return el('svg', { xmlns: NS, viewBox: `0 0 ${LAYOUT.width} ${H}`, width: LAYOUT.width, height: H }, style, rect(0, 0, LAYOUT.width, H, { fill: '#080a0f' }), blocks(moonData).filter(b => blockShown(m, b)).map(b => el('g', { transform: `translate(0 ${blockTop(m, b) - b.y})` }, b.draw(m))));
}
/** A single view for the enlarged window. */
export function enlarged(m, i) {
  const f = i === 40, b = f ? F : { x: PANEL_X, y: P.top + i * P.step, width: P.width, height: P.height };
  return el('svg', { viewBox: `${b.x - 1} ${b.y - 1} ${b.width + 2} ${b.height + 2}`, 'aria-hidden': 'true' }, f ? drawFinale(m) : drawPanel(m, i, { bare: true }));
}
export const lineAt = i => i === 40 ? (TX - F.x) / F.width : P.lineFrac;

/* ---------- the full-screen player: one steady camera from the whole photo to view 41 ---------- */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, u) => a + (b - a) * u;
/** The Moon with its objects and names, in photo pixels. The photo itself is a separate image, so it stays smooth. */
export function moonLayers(m) {
  const { plan } = m, shapes = el('g', { 'pointer-events': 'none' });
  for (const p of m.visible) { const big = m.placed.indexOf(p) < 2; shapes.append(moonShape(p.object, p.normal, [0, 0], big ? 2 : 1.2, big ? .45 : .7).node); }
  if (m.shown(m.large) && m.largeFits) shapes.append(moonShape(m.large, plan.normal, [0, 0], 1, .7).node);
  if (m.chain) for (const o of m.all.slice(1)) if (m.shown(o) && o.size_m.width / 1000 * plan.photoPxPerKm >= .5) shapes.append(moonShape(o, plan.normal, [plan.targetX + plan.spots.get(o.id) / 1000, plan.anchorY], 1, .7).node);
  for (const n of shapes.querySelectorAll('path')) n.setAttribute('vector-effect', 'non-scaling-stroke');
  // Everything drawPhoto adds as writing or a pointer line: names, notes and leads.
  const names = el('g', {}, drawPhoto({ ...m, panels: false }, '').filter(n => n.tagName === 'text' || (n.tagName === 'path' && n.getAttribute('fill') === 'none')));
  return { shapes, names };
}
/**
 * The camera for a screen W x H. Position 0 is the whole photo, `start` is view 1 and `start + 40` is view 41.
 * The frame never changes size: every view is exactly as wide as the screen.
 */
export function makeCamera(m, W, H) {
  const { plan } = m, views = [...plan.views, plan.finale], kOf = v => W / v.widthM;
  const s0 = Math.min(W / 1920, H / 1280), p0 = [(W - 1920 * s0) / 2, Math.max(0, H - 1280 * s0 - .9 * Math.min(330, .46 * H))]; // on tall screens the photo sits above the zoom lever
  const at = placeOnMoon([[plan.targetX, plan.anchorY], [plan.targetX + 1, plan.anchorY], [plan.targetX, plan.anchorY + 1]], plan.normal).px;
  const T = at[0], e = [at[1][0] - T[0], at[1][1] - T[1]], n = [at[2][0] - T[0], at[2][1] - T[1]];
  // Near its edge the Moon is seen at a slant. N straightens the photo at the target, so it ends as the flat view 1.
  const det = e[0] * n[1] - n[0] * e[1], km = plan.photoPxPerKm, N = [n[1] / det * km, e[1] / det * km, -n[0] / det * km, -e[0] / det * km];
  const s1 = kOf(views[0]) * 1000 / km, ratio = Math.log(views[1].zoom / views[0].zoom) || .4;
  const start = clamp(Math.round(Math.log(s1 / s0) / ratio), 4, 12);
  const line = i => i === 40 ? (TX - F.x) / F.width : P.lineFrac;
  const floor = Math.min(.82 * H, .5 * H + .15 * W);
  const flat = (i, u) => { // between view i and i + 1 (0-based)
    const a = views[i], b = views[Math.min(40, i + 1)], k = kOf(a) * (kOf(b) / kOf(a)) ** u;
    const one = (kind, op) => ({ kind, op, v: { kind, pxPerM: k, x: mix(line(i), line(Math.min(40, i + 1)), u) * W, originY: kind === 'side' ? floor : H / 2 } });
    return a.kind === b.kind ? [one(a.kind, 1)] : [one(a.kind, 1), one(b.kind, clamp((u - .35) / .3))].filter(x => x.op);
  };
  return { W, H, start, end: start + 40, at(pos) {
    if (pos >= start) { const i = Math.min(40, Math.floor(pos - start + 1e-9)); return { scenes: flat(i, clamp(pos - start - i)), view: clamp(Math.round(pos - start), 0, 40) }; }
    const u = pos / start, s = s0 * (s1 / s0) ** u, f = (s - s0) / (s1 - s0), w = u * u * (3 - 2 * u);
    const M = [mix(1, N[0], w), mix(0, N[1], w), mix(0, N[2], w), mix(1, N[3], w)].map(v => v * s);
    const px = mix(p0[0] + T[0] * s0, line(0) * W, f), py = mix(p0[1] + T[1] * s0, H / 2, f);
    const fade = clamp((pos - (start - 1.6)) / 1.5);
    return { photo: [...M, px - M[0] * T[0] - M[2] * T[1], py - M[1] * T[0] - M[3] * T[1]], names: clamp(1 - u / .22), // View 1 fades in on the same spot and at the same size as the photo under it.
      scenes: fade ? [{ kind: 'top', op: fade, v: { kind: 'top', pxPerM: s * km / 1000, x: px, originY: py } }] : [], view: -1 };
  } };
}
/** View 1's frame, drawn on the photo at the start so people can see where the zoom is headed. */
export function frameOnMoon(m, W, H) {
  const { plan } = m, w = plan.views[0].widthM / 1000, h = Math.min(w * H / W, 1200), x = plan.targetX - P.lineFrac * w, t = plan.anchorY + h / 2, y = t - h, r = [];
  for (const [a, b] of [[[x, t], [x + w, t]], [[x + w, t], [x + w, y]], [[x + w, y], [x, y]], [[x, y], [x, t]]]) for (let i = 0; i < 8; i++) r.push([mix(a[0], b[0], i / 8), mix(a[1], b[1], i / 8)]);
  return el('path', { d: pathOf(placeOnMoon(r, plan.normal).px), fill: 'none', stroke: OR, 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke' });
}
/** One flat scene with its names, in screen pixels. Names keep one size and glide with their objects. */
export function drawFrame(m, { v, kind, op }, W, H) {
  const win = [0, 0, W, H], k = v.pxPerM, tx = v.x, { nodes, ground } = drawScene(m, v, win), g = el('g', { opacity: op < 1 ? r2(op) : null }, nodes);
  const M = m.medium.size_m, S = m.small.size_m, isTop = kind === 'top', fs = clamp(W * .019, 15, 26), mR = tx - m.plan.gapMS * k, mL = mR - M.width * k, sw = S.width * k;
  const mh = (isTop ? M.depth : M.height) * k, sh = (isTop ? S.depth : S.height) * k, mTop = isTop ? ground - mh / 2 : ground - mh, sTop = isTop ? ground - sh / 2 : ground - sh;
  const say = (s, x, y, o = 1, max = W - 24) => { const z = fitSize(s, max, fs, 9), w = textWidth(s, z), t = text(s, clamp(x, w / 2 + 12, Math.max(w / 2 + 12, W - w / 2 - 12)), y, r2(z), WH, 'middle'); if (o < 1) t.setAttribute('opacity', r2(o)); g.append(t); };
  g.append(line([[tx, 0], [tx, Math.max(0, m.zoomed(m.small) ? sTop : ground)]], 1.6, OR, .55));
  if (m.chain) {
    // Small names first: they sit lowest. A bigger object's name slides up when it would touch one.
    const low = [], roof = (H < 460 ? 114 : 128) + fs;
    for (const { o, box, seen, big, shows } of inRow(m, v, win).reverse()) {
      const s = short(o), z = fitSize(s, W * .5, fs, 9), w = textWidth(s, z), vis = seen.x1 - seen.x0, cut = box.x0 < 0 ? clamp((vis - w * .7) / (w * .5)) : 1;
      const o1 = clamp((big - .035 * W) / (.03 * W)) * cut * clamp((shows - .2) / .12);
      if (!o1) continue;
      const x = clamp((seen.x0 + seen.x1) / 2, w / 2 + 12, W - w / 2 - 12);
      let y = Math.max(roof, box.y0 - 12);
      if (isTop && box.y0 < roof) y = Math.max(roof, mix(seen.y0, seen.y1, .3));
      for (const t of low) { const touch = Math.min(x + w / 2, t.x1) - Math.max(x - w / 2, t.x0) + 14; if (touch > 0 && y > t.y - z * 1.25) y = mix(y, t.y - z * 1.25, clamp(touch / 28)); }
      if (y < fs + 6) continue;
      low.push({ x0: x - w / 2, x1: x + w / 2, y });
      say(s, x, y, o1, W * .5);
    }
    g.append(scaleBar(16, H - 14, k).node);
    return g;
  }
  const lb = isTop && m.zoomed(m.large) && largeInView(m, v, win);
  if (lb) {
    const s = short(m.large), w = textWidth(s, fs), vis = lb.x1 - lb.x0, inside = clamp((Math.min(lb.y1 - lb.y0, vis / 2) - 2 * fs) / (4 * fs));
    // Small: above the object and clear of the medium object's name. Big: inside it, below the caption.
    const y = mix(Math.min(lb.y0 - 12, ground - Math.max(mh / 2, 11) - 23 - fs * 1.3), Math.max(mix(lb.y0, lb.y1, .3), (H < 460 ? 104 : 140) + fs), inside), gone = lb.x0 <= 1 ? clamp((vis - w * .9) / (w * .5)) : 1;
    if (gone) say(s, (lb.x0 + lb.x1) / 2, Math.max(y, fs + 8), gone);
  }
  let smallLeft = W;
  if (m.zoomed(m.small)) {
    const big = Math.max(sw, sh), o = clamp((big - .5) / 1.5), s = short(m.small), z = fitSize(s, W - 24, fs, 9), w = textWidth(s, z), x = clamp(tx + sw / 2, w / 2 + 12, W - w / 2 - 12);
    const r = big < 14 ? 9 : 0, mid = (sTop + (isTop ? ground + sh / 2 : ground)) / 2;
    if (o && r) { const c = ring(tx + sw / 2, mid, r, OR); c.setAttribute('opacity', r2(o)); g.append(c); }
    // From above its name goes underneath; from the ground it goes on top.
    if (o) say(s, x, isTop ? Math.min(H - 12, ground + Math.max(sh / 2, r) + fs + 10) : Math.max(fs + 8, sTop - r - 12), o);
    if (o && !isTop) smallLeft = x - w / 2;
  }
  if (m.zoomed(m.medium) && mR > 0) {
    const big = Math.max(mR - mL, mh), r = big < 14 ? 11 : 0, x0 = Math.max(0, mL), s = kind === 'side' && mL < 0 && m.medium.id === 'metlife-stadium' ? 'stadium wall' : short(m.medium);
    if (r) g.append(ring((mL + mR) / 2, isTop ? ground : ground - mh / 2, r, WH, 2.5));
    const room = isTop ? W : Math.max(mR, smallLeft - 12) - 12, w = textWidth(s, fitSize(s, room, fs, 9)), y = Math.min(mTop, ground - r) - r - 12;
    const crowded = mR < w * .8 && mL < 0; // sliding off the left edge
    if (!crowded) say(s, Math.min((x0 + mR) / 2, isTop ? W : smallLeft - 12 - w / 2), y > fs + 8 ? y : Math.max(fs + 8, mix(0, ground, .45)), 1, room);
  }
  g.append(scaleBar(16, H - 14, k).node);
  return g;
}
/** Caption for the player: -1 is the whole Moon, 0 to 40 are the views. */
export function frameCaption(m, i) {
  if (i < 0) return { count: 'The Moon', width: 'All at one true scale', see: `Zooming in beside ${inWords(m.large)}`, compare: '', zoom: '' };
  const c = caption(m, i), S = m.small.size_m;
  return { ...c, count: `Panel ${c.number} of 41`, compare: i === 40 && m.zoomed(m.small) ? m.plan.mode === 'turn' ? `${dim(S.width)} wide, ${dim(S.height)} tall` : `${dim(S.width)} x ${dim(S.depth)}` : c.compare };
}
