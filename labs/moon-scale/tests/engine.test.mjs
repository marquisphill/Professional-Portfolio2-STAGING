// Run: node --test tests/
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, readdirSync } from 'node:fs';
import * as G from '../engine/geometry.mjs'; import * as O from '../engine/object-format.mjs'; import * as Z from '../engine/plan.mjs';
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const load = id => { const r = O.readObject(read(`../objects/${id}.json`)); assert.deepEqual(r.errors, []); return r.object; };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} got ${a}, want ${b}`);
const scene = JSON.parse(read('../objects/scene-default.json'));
const [L, M, S] = [scene.zoom.large, scene.zoom.medium, scene.zoom.small].map(load);

test('projection matches the original Python', () => {
  for (const g of JSON.parse(read('./golden.json')).place) {
    const n = G.pixelToNormal(...g.anchor); n.forEach((v, i) => near(v, g.normal[i], 1e-9));
    G.placeOnMoon(g.km, n).px.forEach((p, i) => { near(p[0], g.px[i][0], 1e-6); near(p[1], g.px[i][1], 1e-6); });
  }
});
test('every bundled object reads cleanly', () => {
  for (const f of readdirSync(new URL('../objects/', import.meta.url))) if (!f.startsWith('scene')) {
    const r = O.readObject(read(`../objects/${f}`)); assert.deepEqual([f, r.errors, r.warnings], [f, [], []]);
  }
});
test('default objects land at the sizes printed in the image', () => {
  const want = { texas: [636, 696], portugal: [173, 336], sicily: [166, 107], 'hawaii-big-island': [74, 89], 'lake-okeechobee': [24, 34] };
  const r = Z.planMoon(scene.moon.map(load), L); assert.equal(r.reflowed, false);
  for (const p of r.placed) { near(p.box.width, want[p.object.id][0], 1.2, p.object.id); near(p.box.height, want[p.object.id][1], 1.2, p.object.id); }
});
test('default zoom matches the image', () => {
  const p = Z.planZoom(L, M, S); assert.equal(p.mode, 'turn'); assert.equal(p.views.length, 40);
  near(p.views[0].widthM / 1000, 369, 4); near(p.views[22].widthM, 1539, 10); near(p.views[39].widthM, 22.8, .5);
  near(p.gapLM, 250, 2); near(p.gapMS, 6, .15); near(p.finale.pxPerM, 172, 3); near(p.finale.zoom, 414000, 10000); near(p.center[0], 1602, .1);
  for (const i of [21, 39]) { const b = Z.nextBox(p, i), v = p.views[i]; assert.ok(b[0][1] >= v.y - 1 && b[2][1] <= v.y + 191, 'box ' + i); }
  assert.equal(Z.nextBox(p, 22), null); assert.ok(Z.firstBoxOnMoon(p).visible);
});
test('other zoom sets hold together', () => {
  const box = (name, w, d, h) => O.readObject({ format: 'moon-scale-object', version: 1, name, kind: h ? 'structure' : 'area', size_m: { width: w, depth: d, height: h },
    top: [{ type: 'rect', x: -w / 2, y: -d / 2, width: w, height: d }], side: h ? [{ type: 'rect', x: -w / 2, y: 0, width: w, height: h }] : [], sources: [{ title: 'test' }] }).object;
  const sets = [[box('city', 30e3, 12e3, 0), box('tower', 60, 60, 828), box('person', .5, .3, 1.75)], [box('island', 90e3, 80e3, 0), box('ship', 366, 65, 72), box('bus', 12, 2.5, 3.2)],
    [box('lake', 57e3, 80e3, 0), box('park', 4e3, 800, 0), box('court', 24, 11, 0)], [L, box('bridge', 2737, 27, 227), box('car', 4.5, 1.8, 1.5)]];
  for (const s of sets) { const r = Z.pickZoomRoles(s); assert.deepEqual(r.errors, []); const p = Z.planZoom(r.large, r.medium, r.small);
    [...p.views, p.finale].forEach((v, i, a) => { assert.ok(Object.values(v).every(x => typeof x !== 'number' || Number.isFinite(x))); if (i) assert.ok(v.pxPerM >= a[i - 1].pxPerM * .9999, `${s[1].name} view ${i + 1} zooms out`); });
    p.views.forEach((v, i) => { const b = Z.nextBox(p, i); if (b) assert.ok(b[0][0] >= (Z.LAYOUT.lineX - 889.2) - .5 && b[2][0] <= (Z.LAYOUT.lineX - 889.2) + 1170.5 && b[0][1] >= v.y - 1 && b[2][1] <= v.y + 191, `${s[1].name} box ${i + 1}: ${b}`); });
    assert.ok(Z.firstBoxOnMoon(p).visible); near(p.center[0], 1602, 60); near(G.placeOnMoon([[p.targetX, p.anchorY]], p.normal).px[0][0], Z.LAYOUT.lineX, .01); }
});
test('files from a chat reply are read, and lon/lat keeps true area', () => {
  const f = { format: 'moon-scale-object', version: 1, name: 'Colorado', kind: 'area', size_m: { width: 620000, depth: 450000, height: 0 }, published_area_km2: 269837,
    top: [{ type: 'geo_polygon', lonlat: [[-109.05, 41], [-106, 41], [-102.05, 41], [-102.05, 37], [-106, 37], [-109.05, 37]] }], sources: [{ title: 'USGS', url: 'https://usgs.gov' }] };
  const r = O.readObject('Here you go!\n```json\n' + JSON.stringify(f) + '\n```\nEnjoy'); assert.deepEqual(r.errors, []); near(r.object.area_km2 / 269837, 1, .01);
  near(O.scaleToPublishedArea(r.object).top.reduce((a, s) => a + G.ringArea(s.points), 0) / 1e6, 269837, 1);
});
test('bad files are refused without crashing', () => {
  const ok = { format: 'moon-scale-object', version: 1, name: 'X', kind: 'area', size_m: { width: 10, depth: 10, height: 0 }, top: [{ type: 'rect', x: 0, y: 0, width: 10, height: 10 }] };
  for (const bad of ['', 'hello', '{', '{}', { ...ok, size_m: null }, { ...ok, top: [] }, { ...ok, top: [null] }, { ...ok, kind: 'structure' }, { ...ok, size_m: { width: 1e8, depth: 1, height: 0 } },
    { ...ok, top: [{ type: 'script' }] }, { ...ok, top: [{ type: 'geo_polygon', lonlat: 'x' }] }, { ...ok, name: 5 }]) assert.ok(O.readObject(bad).errors.length, JSON.stringify(bad));
  const r = O.readObject({ ...ok, color: 'red;}', sources: [{ title: '<b>x', url: 'javascript:alert(1)' }] }).object; assert.equal(r.color, '#8cd9ff'); assert.equal(r.sources[0].url, '');
});
test('an object that cannot fit is reported, not shrunk', () => {
  const big = { ...load('texas'), id: 'texas-2', name: 'Texas 2' }; const r = Z.planMoon([load('texas'), big, load('portugal'), load('sicily')], L);
  assert.ok(r.overflow.length >= 1); assert.ok(r.placed.length >= 2);
});
test('the prompt has exactly one blank to fill', () => {
  const p = read('../prompt/object-prompt.txt'); assert.equal(p.split('NEEDS INPUT').length - 1, 1); assert.match(p, /\[NEEDS INPUT:[^\]]+\]/);
  const ex = [...p.matchAll(/^\{\n[\s\S]*?^\}/gm)].map(m => O.readObject(m[0])); assert.ok(ex.length >= 2); ex.forEach(r => assert.deepEqual([r.errors, r.warnings], [[], []]));
});
test('rectangles and ellipses count towards area and can be matched to it', () => {
  const r = O.readObject({ format: 'moon-scale-object', version: 1, name: 'Crater', kind: 'area', size_m: { width: 2000, depth: 1000, height: 0 }, published_area_km2: 2, top: [{ type: 'ellipse', cx: 5, cy: 5, rx: 1000, ry: 500 }], sources: [{ title: 't' }] });
  near(r.object.area_km2, Math.PI / 2, 1e-9); assert.equal(r.warnings.length, 1);
  const o = O.scaleToPublishedArea(r.object); near(Math.PI * o.top[0].rx * o.top[0].ry / 1e6, 2, 1e-9); near(o.size_m.width, o.top[0].rx * 2, 1e-6);
});
test('zoomable objects are told apart from Moon-only ones', () => {
  const f = (m, extra) => O.readObject({ format: 'moon-scale-object', version: 1, name: 'X', kind: 'area', size_m: { width: m, depth: m, height: 0 }, top: [{ type: 'rect', x: 0, y: 0, width: m, height: m }], sources: [{ title: 't' }], ...extra });
  assert.equal(f(500).object.zoomable, true); assert.equal(f(200e3).object.zoomable, false);
  assert.equal(f(200e3, { zoomable: true }).object.zoomable, true); assert.equal(f(50e3, { zoomable: false }).object.zoomable, false); assert.equal(f(500, { zoomable: 'no' }).object.zoomable, true);
  const big = f(900e3, { zoomable: true }); assert.equal(big.object.zoomable, false); assert.equal(big.warnings.length, 1);
  assert.equal(f(500, { zoomable: false }).warnings.length, 1);
  const p = read('../prompt/object-prompt.txt'), ex = [...p.matchAll(/^\{\n[\s\S]*?^\}/gm)].map(m => JSON.parse(m[0]).zoomable); assert.deepEqual(ex, [false, true]);
});
test('a new zoomable object takes the zoom spot nearest its size', () => {
  const slot = id => Z.zoomSlotFor(load(id), [L, M, S]);
  assert.equal(slot('golden-gate-bridge'), M.id); assert.equal(slot('lake-okeechobee'), L.id); assert.equal(slot('blue-whale'), M.id);
  const person = O.readObject({ format: 'moon-scale-object', version: 1, name: 'P', kind: 'structure', size_m: { width: .5, depth: .3, height: 1.75 }, top: [{ type: 'rect', x: 0, y: 0, width: .5, height: .3 }], side: [{ type: 'rect', x: 0, y: 0, width: .5, height: 1.75 }] }).object;
  assert.equal(Z.zoomSlotFor(person, [L, M, S]), S.id);
  assert.equal(Z.zoomSlotFor(person, [L, M, S], [S.id]), M.id);
});
test('scenes: every built-in scene fits, and the full range always has something big to see', () => {
  const scenes = JSON.parse(read('../objects/scenes.json'));
  for (const [name, s] of Object.entries(scenes)) {
    const r = Z.pickZoomRoles(s.zoom.map(load)); assert.deepEqual([name, r.errors, r.warnings], [name, [], []]);
    const p = Z.planZoom(r.large, r.medium, r.small, r.list), moon = Z.planMoon(s.moon.map(load), r.large, p.center); assert.deepEqual([name, moon.overflow], [name, []]);
    assert.ok(Z.firstBoxOnMoon(p).visible); near(G.placeOnMoon([[p.targetX, p.anchorY]], p.normal).px[0][0], Z.LAYOUT.lineX, .01);
    if (r.list.length === 3) continue;
    [...p.views, p.finale].forEach((v, i, a) => {
      if (i) assert.ok(v.pxPerM >= a[i - 1].pxPerM * .9999, `view ${i + 1} zooms out`);
      const left = v.left ?? -(Z.LAYOUT.lineX - Z.LAYOUT.finale.x) / v.pxPerM;
      const best = Math.max(...r.list.filter(o => v.kind === 'top' || Z.hasSide(o)).map(o => { const c = p.spots.get(o.id), w = Math.min(left + v.widthM, c + o.size_m.width / 2) - Math.max(left, c - o.size_m.width / 2); return w <= 0 ? 0 : Math.max(w / v.widthM, Math.min(1, (v.kind === 'top' ? o.size_m.depth : o.size_m.height) / v.heightM)); }));
      assert.ok(best >= .35, `${name} view ${i + 1}: biggest is ${best}`);
    });
  }
  const l = scenes.full.zoom.map(load), p = Z.planZoom(l[0], l.at(-2), l.at(-1), l); // in a row, never overlapping
  l.slice(1).forEach((o, i, a) => { if (i) assert.ok(p.spots.get(o.id) - o.size_m.width / 2 > p.spots.get(a[i - 1].id) + a[i - 1].size_m.width / 2); });
});
test('odd chains hold together', () => {
  const pick = s => s.split(' ').map(load);
  for (const l of [pick('new-york-city central-park metlife-stadium apollo-flag'), pick('new-york-city central-park golden-gate-bridge burj-khalifa us-quarter'), pick('lake-okeechobee new-york-city titanic metlife-stadium'), pick('new-york-city dinosaur-asteroid eiffel-tower central-park')]) {
    const r = Z.pickZoomRoles(l); assert.deepEqual(r.errors, []); const p = Z.planZoom(r.large, r.medium, r.small, r.list); assert.equal(p.views.length, 40);
    [...p.views, p.finale].forEach((v, i, a) => { assert.ok(Object.values(v).every(x => typeof x !== 'number' || Number.isFinite(x))); if (i) assert.ok(v.pxPerM >= a[i - 1].pxPerM * .9999, `${l.map(o => o.id)} view ${i + 1} zooms out`); });
    p.views.forEach((v, i) => { const b = Z.nextBox(p, i); if (b) assert.ok(b[0][0] >= Z.LAYOUT.lineX - 889.7 && b[2][0] <= Z.LAYOUT.lineX + 281.3 && b[0][1] >= v.y - 1 && b[2][1] <= v.y + 191, `box ${i + 1}`); });
  }
});
test('share of the Moon', () => {
  assert.equal(O.moonShare(load('texas')), '1.8%'); assert.equal(O.moonShare(load('kazakhstan')), '7.1%'); assert.match(O.moonShare(load('boeing-747')), /^1 in \d+ billion$/);
  near(O.footprint(load('basketball')) * 1e6, Math.PI * .119 ** 2, .0005);
  const plate = O.readObject({ format: 'moon-scale-object', version: 1, name: 'P', kind: 'area', size_m: { width: 1000, depth: 1000, height: 0 }, top: [{ type: 'rect', x: 0, y: 0, width: 1000, height: 1000 }, { type: 'rect', x: 200, y: 200, width: 500, height: 500 }], sources: [{ title: 't' }] }).object;
  near(plate.area_km2, 1, .01); // a detail on top doesn't count twice
});
