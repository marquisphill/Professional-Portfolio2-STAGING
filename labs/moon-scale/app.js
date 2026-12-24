// The page: which objects are where, the Objects panel, adding objects, saving and downloads.
import { readObject, scaleToPublishedArea, extent, moonShare } from './engine/object-format.mjs?v=a889f794';
import { pickZoomRoles, zoomSlotFor, longest, MAX_ZOOM } from './engine/plan.mjs?v=a889f794';
import { bbox } from './engine/geometry.mjs?v=a889f794';
import { buildModel, blocks, blockSvg, blockHeight, caption, mathRows, mathFacts, enlarged, lineAt, wholeSvg, pageHeight, blockTop, blockShown, drawShapes, dim, el as svgEl } from './render.js?v=a889f794';

const BUNDLED = ['texas', 'portugal', 'sicily', 'hawaii-big-island', 'lake-okeechobee', 'new-york-city', 'metlife-stadium', 'apollo-flag', 'iceland', 'lake-superior', 'golden-gate-bridge', 'blue-whale',
  'kazakhstan', 'mongolia', 'egypt', 'france', 'colorado', 'phobos', 'dinosaur-asteroid', 'central-park', 'burj-khalifa', 'eiffel-tower', 'titanic', 'saturn-v', 'boeing-747', 't-rex', 'lunar-module', 'giraffe', 'astronaut', 'cat', 'basketball', 'bank-card', 'us-quarter'];
import { openPlayer, setUpPlayer } from './player.js?v=a889f794';
const MOON = 'assets/moon.jpg', FONT_FILE = 'assets/moon-sans-bold.woff2', KEY = 'moon-scale-v1', MAX_MOON = 5;
const $ = id => document.getElementById(id);
const library = new Map(), mine = new Set(); // every object by id; ids the visitor added
let scenes, before = null, state, model;                      // state: { moon: [ids], zoom: [three or more ids], hidden: Set of ids, zoomOff: Set of zoom ids shown on the Moon only }

/** Build an HTML element. Strings become text, never markup. */
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const k in props) k.startsWith('aria-') || k === 'for' ? e.setAttribute(k, props[k]) : e[k] = props[k];
  e.append(...kids.flat().filter(k => k != null && k !== ''));
  return e;
}
let toastTimer;
function say(msg) {
  clearTimeout(toastTimer);
  $('toast').textContent = '';
  requestAnimationFrame(() => { $('toast').textContent = msg; });
  toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 6000);
}
const get = id => library.get(id);
const sizeText = o => o.kind === 'area' ? `${dim(o.size_m.width)} x ${dim(o.size_m.depth)}` : `${dim(o.size_m.width)} x ${dim(o.size_m.depth)}, ${dim(o.size_m.height)} tall`;

/* ---------- state ---------- */
const copyState = s => ({ moon: [...s.moon], zoom: [...s.zoom], hidden: new Set(s.hidden), zoomOff: new Set(s.zoomOff) });
/** Check a scene and make it the current one. Returns an error message, or null when it worked. */
function apply(next) {
  const ids = [...next.moon, ...next.zoom];
  if (next.moon.length > MAX_MOON || new Set(ids).size !== ids.length || !ids.every(id => library.has(id))) return 'That scene has missing or repeated objects.';
  const roles = pickZoomRoles(next.zoom.map(get));
  if (roles.errors.length) return roles.errors.join(' ');
  let m;
  for (const x of [...next.zoomOff]) if (!next.zoom.includes(x)) next.zoomOff.delete(x);
  try { m = buildModel({ moon: next.moon.map(get), zoom: next.zoom.map(get), hidden: next.hidden, zoomOff: next.zoomOff }); } catch (e) { console.error(e); return 'Those objects could not be drawn together.'; }
  next.zoom = roles.list.map(o => o.id);
  next.moon.sort((a, b) => longest(get(b)) - longest(get(a)));
  state = next; model = m;
  redraw(); renderPanel(); save();
  return null;
}
/** Put object `id` where `old` is. If it's already in the scene, the two trade places. */
function swapIn(old, id) {
  const next = copyState(state), put = (list, a, b) => list.map(x => x === a ? b : x === b ? a : x);
  if (!state.moon.includes(old) && !state.zoom.includes(old)) return 'That spot is gone.';
  next.moon = put(next.moon, old, id); next.zoom = put(next.zoom, old, id);
  if (next.zoomOff.delete(old)) next.zoomOff.add(id); // the spot keeps its zoom setting
  for (const x of [...next.hidden]) if (![...next.moon, ...next.zoom].includes(x)) next.hidden.delete(x);
  return apply(next);
}
const plain = () => ({ format: 'moon-scale-scene', version: 1, moon: state.moon, zoom: { large: state.zoom[0], medium: state.zoom[1], small: state.zoom.at(-1) }, zoom_more: state.zoom.slice(2, -1), hidden: [...state.hidden], zoom_off: [...state.zoomOff] });
let storageWorks = true;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ ...plain(), before: before && { ...before, hidden: [...before.hidden], zoomOff: [...before.zoomOff] }, objects: [...mine].map(get) })); storageWorks = true; }
  catch { if (storageWorks && mine.size) say("This browser can't keep your objects between visits. Use Save scene to keep a file."); storageWorks = false; }
}
const near = (a, b) => typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1e-3 + 1e-6 * Math.abs(a)
  : a && b && typeof a === 'object' && typeof b === 'object' ? Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => near(a[k], b[k])) : a === b;
/** Add an object to the library. Bundled objects are never replaced. Returns the id it got. */
function addToLibrary(o) {
  let id = o.id;
  for (let n = 2; library.has(id); n++) { if (near({ ...o, id: 0 }, { ...get(id), id: 0 })) return id; id = `${o.id}-${n}`; }
  library.set(id, { ...o, id }); mine.add(id);
  return id;
}
/** Read a scene file or saved scene. Everything is checked before anything changes. */
function openScene(raw) {
  if (!raw || raw.format !== 'moon-scale-scene' || raw.version !== 1 || !Array.isArray(raw.moon) || !raw.zoom || typeof raw.zoom !== 'object') return 'That is not a Moon scale scene file.';
  const objects = (Array.isArray(raw.objects) ? raw.objects : []).slice(0, 60).map(x => { try { return readObject(x); } catch { return { object: null, errors: ['could not be read.'] }; } });
  const bad = objects.find(r => !r.object);
  if (bad) return `An object in that scene has a problem: ${bad.errors[0]}`;
  const before = new Set(mine), map = new Map();
  for (const { object } of objects) map.set(object.id, addToLibrary(object));
  const id = x => typeof x === 'string' ? map.get(x) ?? x : '';
  const error = apply({ moon: raw.moon.map(id), zoom: [raw.zoom.large, raw.zoom.medium, raw.zoom.small, ...(Array.isArray(raw.zoom_more) ? raw.zoom_more : [])].map(id), hidden: new Set((Array.isArray(raw.hidden) ? raw.hidden : []).map(id)), zoomOff: new Set((Array.isArray(raw.zoom_off) ? raw.zoom_off : []).map(id)) });
  if (error) for (const x of [...mine]) if (!before.has(x)) { mine.delete(x); library.delete(x); }
  return error;
}

/* ---------- the image ---------- */
const stageBlocks = [], close = new Set();
let watcher;
function buildStage() {
  $('loading').remove();
  watcher = new IntersectionObserver(list => {
    for (const e of list) { const b = e.target.block; if (e.isIntersecting) { close.add(b); draw(b); } else close.delete(b); }
  }, { rootMargin: '900px 0px' });
  for (const b of blocks(MOON)) {
    const node = h(b.id === 'photo' ? 'div' : 'button', { className: 'block' });
    if (b.id === 'photo') node.setAttribute('role', 'img'); else { node.type = 'button'; node.onclick = () => openViewer(b.index ?? 41); }
    b.node = node; node.block = b; stageBlocks.push(b);
    $('stage').append(node); watcher.observe(node);
  }
}
function draw(b) {
  if (b.drawn === model) return;
  b.drawn = model;
  b.node.replaceChildren(blockSvg(b, b.draw(model), blockHeight(model, b)));
}
function describe(b) {
  if (b.id === 'math') return 'The math: real sizes and sizes in the photo. Open as text.';
  if (b.id === 'view') { const c = caption(model, b.index); return `View ${c.number}: ${[c.width, c.see, c.compare, c.zoom].filter(Boolean).join('. ')}. Open larger.`; }
  const names = model.visible.map(p => p.object.name), z = model.all.filter(model.shown).map(o => o.name);
  return `Photo of the Moon with objects drawn on it at true scale, biggest to smallest: ${names.join(', ') || 'none'}. ${z.length ? `At the right${model.panels ? ', where the zoom starts' : ''}: ${z.join(', ')}.` : ''}`;
}
function redraw() {
  if (!stageBlocks.length) buildStage();
  const H = pageHeight(model);
  $('full-row').hidden = !model.panels;
  $('stage').style.aspectRatio = `1920 / ${H}`;
  for (const b of stageBlocks) { b.node.hidden = !blockShown(model, b); b.node.style.top = blockTop(model, b) / H * 100 + '%'; b.node.style.height = blockHeight(model, b) / H * 100 + '%'; }
  for (const b of stageBlocks) { b.node.setAttribute('aria-label', describe(b)); if (close.has(b)) draw(b); }
  const no = model.overflow, box = $('notice');
  box.hidden = !no.length;
  box.textContent = no.length ? `Doesn't fit at true scale: ${no.map(o => o.name).join(', ')}. Nothing gets shrunk to fit, so hide or swap an object on the Moon.` : '';
}

/* ---------- the enlarged view ---------- */
let current = 0;
const viewText = c => [h('p', { className: 'big' }, c.width), c.see && h('p', {}, c.see), c.compare && h('p', {}, c.compare), h('p', { className: 'hint' }, c.zoom), h('p', { className: 'hint', id: 'swipe' }, 'Swipe the picture sideways to see all of it.')].filter(Boolean);

/* Play: steps through the views by itself and stops on view 41. */
const LAST = 40, SPEED_KEY = 'moon-scale-speed';
let timer = 0, playing = false, due = 0, ready = null; // ready: the next picture, drawn early so fast speeds keep time
const speed = () => +document.querySelector('[name=speed]:checked').value;
function showPlay() {
  $('play-bar').hidden = !model.panels;
  $('play').textContent = playing ? '\u275A\u275A Pause' : current >= LAST ? '\u25B6\uFE0E Play again' : '\u25B6\uFE0E Play';
}
function stop() {
  if (!playing) return;
  playing = false; clearTimeout(timer); ready = null;
  $('viewer-text').setAttribute('aria-live', 'polite');
  showPlay();
}
function play() {
  if (!model.panels) return;
  const body = $('viewer-text');
  playing = true;
  body.setAttribute('aria-live', 'off'); // don't read out every view while it runs
  // Hold room for the longest caption, so the buttons stay put.
  let tallest = 0;
  body.style.minHeight = '';
  for (let i = 0; i <= LAST; i++) { body.replaceChildren(...viewText(caption(model, i))); tallest = Math.max(tallest, body.offsetHeight); }
  body.style.minHeight = tallest + 'px';
  openViewer(current >= LAST ? 0 : current);
  due = performance.now(); queue();
}
function queue() {
  clearTimeout(timer);
  const wait = 1000 / speed();
  due = Math.max(due + wait, performance.now()); // running late: carry on from now, never skip a view
  if (!ready) ready = { i: current + 1, model, svg: enlarged(model, current + 1) };
  timer = setTimeout(() => {
    openViewer(current + 1);
    current >= LAST ? stop() : queue();
  }, Math.max(0, due - performance.now()));
}
function openViewer(i) {
  current = i;
  const dlg = $('viewer'), pic = $('viewer-pic'), body = $('viewer-text');
  if (i === 41) {
    const { facts, notes } = mathFacts(model), rows = mathRows(model);
    $('viewer-title').textContent = 'The math';
    pic.replaceChildren();
    const lines = [];
    for (const [a, b] of facts) a ? lines.push([a, b]) : lines.at(-1)[1] += ' ' + b;
    body.replaceChildren(
      h('table', {}, h('thead', {}, h('tr', {}, ...['Object', 'Real width x height', 'Size in the photo', 'Share of the Moon'].map(t => h('th', { scope: 'col' }, t)))), h('tbody', {}, rows.map(r => h('tr', {}, h('td', {}, r.name), h('td', {}, r.size), h('td', {}, r.photo), h('td', {}, r.share))))),
      h('table', {}, h('tbody', {}, lines.map(([a, b]) => h('tr', {}, h('td', {}, a), h('td', {}, b))))), ...notes.map(t => h('p', { className: 'hint' }, t)));
  } else {
    const c = caption(model, i);
    $('viewer-title').textContent = `View ${c.number} of 41`;
    pic.replaceChildren(ready?.i === i && ready.model === model ? ready.svg : enlarged(model, i));
    ready = null;
    pic.style.setProperty('--w', i === 40 ? '1100px' : '1240px');
    body.replaceChildren(...viewText(c));
  }
  $('viewer-count').textContent = i === 41 ? '' : `${i + 1} / 41`;
  $('prev').disabled = i === 0 || !model.panels; $('next').disabled = i === 41;
  showPlay();
  if (!dlg.open) { dlg.showModal(); $('viewer-title').focus(); }
  if (i < 41) pic.scrollLeft = pic.scrollWidth * lineAt(i) - pic.clientWidth * .6;
}
function setUpViewer() {
  const dlg = $('viewer'), go = d => { stop(); const n = current + d; if (n >= 0 && n <= 41 && (model.panels || n === 41)) openViewer(n); };
  $('viewer-close').onclick = () => dlg.close();
  $('prev').onclick = () => go(-1); $('next').onclick = () => go(1);
  $('play').onclick = () => playing ? stop() : play();
  const both = v => document.querySelectorAll(`[name$=speed][value="${+v}"]`).forEach(r => { r.checked = true; }); // the player has its own copy
  try { both(localStorage.getItem(SPEED_KEY)); } catch { /* storage is blocked */ }
  setUpPlayer(speed);
  $('full-open').onclick = () => openPlayer(model, $('full-open'));
  $('full').onclick = () => { const b = stageBlocks.find(x => x.index === current)?.node; dlg.close(); openPlayer(model, b); };
  for (const r of document.querySelectorAll('[name$=speed]')) r.onchange = () => {
    both(r.value);
    try { localStorage.setItem(SPEED_KEY, r.value); } catch { /* storage is blocked */ }
    if (playing) { due = performance.now(); queue(); }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  addEventListener('resize', () => { if (!playing) $('viewer-text').style.minHeight = ''; });
  dlg.onclick = e => { if (e.target === dlg) dlg.close(); };
  dlg.onkeydown = e => {
    if (e.key === ' ' && !e.target.closest('button, input') && model.panels) { e.preventDefault(); return $('play').click(); }
    if (e.target.name === 'speed') return; // arrow keys change the speed there
    if (e.target !== $('viewer-pic') && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); go(e.key === 'ArrowRight' ? 1 : -1); }
  };
  dlg.onclose = () => { stop(); $('viewer-text').style.minHeight = ''; const b = stageBlocks.find(x => (x.index ?? (x.id === 'math' ? 41 : -1)) === current); b?.node.focus({ preventScroll: true }); b?.node.scrollIntoView({ block: 'nearest' }); };
}

/* ---------- the Objects panel ---------- */
function picture(o, view, w, hgt, pad = 6) {
  const shapes = view === 'side' ? o.side : o.top, b = bbox(extent(shapes)), k = Math.min((w - 2 * pad) / b.width, (hgt - 2 * pad) / Math.max(b.height, 1e-9));
  const s = svgEl('svg', { viewBox: `0 0 ${w} ${hgt}`, 'aria-hidden': 'true' });
  s.append(drawShapes(shapes, { ox: w / 2 - (b.x0 + b.x1) / 2 * k, oy: hgt / 2 + (b.y0 + b.y1) / 2 * k, k }));
  return s;
}
function row(id, role) {
  const o = get(id), off = state.hidden.has(id), inMoon = state.moon.includes(id);
  const thumb = picture(o, o.kind === 'structure' ? 'side' : 'top', 44, 44, 3); thumb.setAttribute('class', 'thumb');
  const pick = h('select', { id: 'pick-' + id });
  for (const x of [...library.values()].sort((a, b) => longest(b) - longest(a))) {
    const where = state.moon.includes(x.id) ? 'Moon' : state.zoom.includes(x.id) ? 'zoom' : '';
    if (x.id !== id && where === (inMoon ? 'Moon' : 'zoom')) continue; // same list: trading places would change nothing
    pick.append(h('option', { value: x.id, selected: x.id === id }, x.name + (x.id !== id && where ? ` (trade with the ${where})` : '')));
  }
  pick.onchange = () => {
    const to = pick.value, error = swapIn(id, to);
    if (error) { pick.value = id; say(error); } else { say(`${get(to).name} replaced ${o.name}.`); $('pick-' + to)?.focus(); }
  };
  const hide = h('button', { className: 'wbtn', id: 'hide-' + id, 'aria-label': `${off ? 'Show' : 'Hide'} ${o.name}` }, off ? 'Show' : 'Hide');
  hide.onclick = () => {
    const next = copyState(state);
    off ? next.hidden.delete(id) : next.hidden.add(id);
    say(apply(next) ?? `${o.name} is ${off ? 'showing' : 'hidden'}.`); $('hide-' + id)?.focus();
  };
  let zoomButton = '';
  if (!inMoon) {
    const out = state.zoomOff.has(id);
    zoomButton = h('button', { className: 'wbtn', id: 'zoom-' + id, disabled: off, 'aria-label': out ? `Show ${o.name} in the zoom panels` : `Hide ${o.name} in the zoom panels and keep it on the Moon` }, out ? 'Show zoom' : 'Hide zoom');
    zoomButton.onclick = () => {
      const next = copyState(state);
      out ? next.zoomOff.delete(id) : next.zoomOff.add(id);
      say(apply(next) ?? (out ? `${o.name} is back in the zoom panels.` : model.panels ? `${o.name} left the zoom panels. It's still on the Moon.` : 'The zoom panels are hidden. The objects are still on the Moon.'));
      $('zoom-' + id)?.focus();
    };
  }
  const label = h('label', { for: pick.id }, [role, sizeText(o), `Moon share ${moonShare(o)}`].filter(Boolean).join(' · '), off ? h('span', { className: 'state' }, ' · Hidden') : state.zoomOff.has(id) ? h('span', { className: 'state' }, ' · Moon only') : '', model.overflow.includes(o) ? h('span', { className: 'state' }, " · Doesn't fit at true scale") : '');
  let take = null;
  if (inMoon ? state.moon.length > 1 : state.zoom.length > 3) {
    take = h('button', { className: 'wbtn', 'aria-label': `Take ${o.name} out of the scene` }, 'Take out');
    take.onclick = () => {
      const next = copyState(state), list = inMoon ? 'moon' : 'zoom', at = next[list].indexOf(id);
      next[list].splice(at, 1); next.hidden.delete(id);
      const error = apply(next);
      say(error ?? `${o.name} is out. You can add it back below the list.`);
      if (!error) ($('pick-' + state[list][Math.min(at, state[list].length - 1)]) ?? $('panel-title')).focus();
    };
  }
  return h('li', { className: off ? 'off' : '' }, thumb, h('div', {}, label, pick), h('div', { className: 'acts' }, zoomButton, hide, take));
}
/** A list of objects that aren't in the scene, to add one more. */
function addMore(list, max) {
  const free = [...library.values()].filter(o => !state.moon.includes(o.id) && !state.zoom.includes(o.id) && (list === 'moon' ? o.kind === 'area' : o.zoomable)).sort((a, b) => longest(b) - longest(a));
  if (state[list].length >= max || !free.length) return [];
  const pick = h('select', { id: 'more-' + list }, h('option', { value: '' }, 'Choose an object'), ...free.map(o => h('option', { value: o.id }, `${o.name} (${dim(longest(o))}, Moon share ${moonShare(o)})`)));
  const label = h('label', { for: pick.id }, list === 'moon' ? 'Add one to the Moon' : 'Add one to the zoom');
  pick.onchange = () => {
    const id = pick.value; if (!id) return;
    const next = copyState(state), wasHidden = !model.panels; next[list].push(id); if (list === 'zoom' && wasHidden) next.zoomOff.add(id);
    const error = apply(next);
    if (error) { pick.value = ''; return say(error); }
    say(model.overflow.some(o => o.id === id) ? `${get(id).name} was added, but it doesn't fit at true scale. Take something out to make room.` : `${get(id).name} was added.`);
    $('pick-' + id)?.focus();
  };
  return [h('div', { className: 'more' }, label, pick)];
}
/** Same objects in the same places? */
const same = (a, b) => [...a.moon].sort().join() === [...b.moon].sort().join() && [...a.zoom].sort().join() === [...b.zoom].sort().join() && !a.hidden.size && !a.zoomOff.size;
function openPreset(key) {
  const own = !Object.values(scenes).some(s => same(state, s)) ? copyState(state) : before;
  const error = apply(copyState(key === 'mine' ? before : scenes[key]));
  if (error) return say(error);
  before = key === 'mine' && own === before ? null : own;
  renderPanel(); save();
  say(key === 'mine' ? 'Your own scene is back.' : before === own && own ? 'Scene changed. Tap My scene to get yours back.' : 'Scene changed.');
}
function showPresets() {
  for (const b of document.querySelectorAll('[data-scene]')) {
    const mineToo = b.dataset.scene === 'mine';
    if (mineToo) b.hidden = !before; else b.setAttribute('aria-pressed', same(state, scenes[b.dataset.scene]));
  }
}
function renderPanel() {
  showPresets();
  $('moon-more').replaceChildren(...addMore('moon', MAX_MOON)); $('zoom-more').replaceChildren(...addMore('zoom', MAX_ZOOM));
  $('moon-rows').replaceChildren(...state.moon.map(id => row(id, '')));
  $('zoom-rows').replaceChildren(...state.zoom.map((id, i) => row(id, model.chain ? '' : ['Large', 'Medium', 'Small'][i])));
  $('all-zoom').textContent = model.panels ? 'Hide the zoom panels' : 'Show the zoom panels';
  $('zoom-warn').replaceChildren(...model.warnings.map(w => h('p', { className: 'msg' }, w)));
  $('sources').replaceChildren(...[...library.values()].map(o => h('div', { className: 'src' }, h('b', {}, o.name),
    ...o.sources.map(s => h('div', {}, s.url ? h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.title) : s.title)),
    o.sources.length ? '' : h('div', {}, 'No sources were listed.'), o.accuracy_note && h('p', {}, o.accuracy_note))));
  const own = [...mine].map(get);
  $('mine').replaceChildren(...(own.length ? [h('h4', {}, 'Objects you added'), ...own.map(o => {
    const used = [state, before].some(s => s && (s.moon.includes(o.id) || s.zoom.includes(o.id)));
    const b = h('button', { className: 'wbtn', disabled: used, 'aria-label': `Remove ${o.name}` }, used ? 'In use' : 'Remove');
    b.onclick = () => { mine.delete(o.id); library.delete(o.id); renderPanel(); save(); say(`${o.name} was removed.`); };
    return h('div', { className: 'btns', style: 'align-items:center;justify-content:space-between' }, o.name, b);
  })] : []));
}
function togglePanel(open) {
  $('panel').hidden = !open;
  $('open-objects').setAttribute('aria-expanded', open);
  (open ? $('panel-title') : $('open-objects')).focus({ preventScroll: true });
}

/* ---------- adding an object ---------- */
async function copy(text, field) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch { if (field) { const d = field.closest('details'); if (d) d.open = true; field.focus(); field.select(); } return false; }
}
function check(input) {
  let r;
  try { r = readObject(input); } catch (e) { console.error(e); r = { object: null, errors: ['That file could not be read.'], warnings: [] }; }
  r.object ? showPreview(r.object, r.warnings) : showErrors(r.errors);
  $('result').focus(); $('result').scrollIntoView({ block: 'nearest' });
}
function showErrors(errors) {
  const list = errors.slice(0, 12), note = h('textarea', { readOnly: true, rows: 6, hidden: true, 'aria-label': 'Message for your AI' });
  note.value = `The app could not use your moon-scale-object file. Problems:\n${list.map(e => '- ' + e).join('\n')}\n\nPlease fix them, keep to the same file rules, and send the whole file again.`;
  const b = h('button', { className: 'wbtn default' }, 'Copy for your AI');
  b.onclick = async () => { const ok = await copy(note.value); if (!ok) { note.hidden = false; note.focus(); note.select(); } say(ok ? 'Copied. Paste it to your AI.' : 'Copying is blocked here. The text is selected, so copy it yourself.'); };
  $('result').replaceChildren(h('h4', {}, "That file can't be used yet"), h('ul', { className: 'list' }, list.map(e => h('li', {}, e))), h('p', { className: 'hint' }, 'Nothing in your scene changed.'), h('div', { className: 'btns' }, b), note);
}
function showPreview(o, warnings) {
  const box = $('result'), off = o.area_km2 && o.published_area_km2 && Math.abs(o.area_km2 / o.published_area_km2 - 1) > .05;
  const kids = [h('h4', {}, o.name + (o.subtitle ? ` (${o.subtitle})` : '')), h('p', {}, sizeText(o)), picture(o, 'top', 360, 180, 12)];
  if (o.side.length) kids.push(picture(o, 'side', 360, 180, 12), h('p', { className: 'hint' }, 'Seen from above, then from the ground.'));
  if (warnings.length) kids.push(h('b', {}, 'Worth checking'), h('ul', { className: 'list' }, warnings.map(w => h('li', {}, w))));
  if (off) {
    const b = h('button', { className: 'wbtn' }, 'Match published area');
    b.onclick = () => { showPreview(scaleToPublishedArea(o), warnings.filter(w => !w.includes('published area'))); say('The outline now matches the published area.'); box.focus(); };
    kids.push(h('div', { className: 'btns' }, b));
  }
  kids.push(h('b', {}, 'Sources'), h('ul', { className: 'list' }, o.sources.length ? o.sources.map(s => h('li', {}, s.url ? h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.title) : s.title)) : h('li', {}, 'None listed')));
  if (o.accuracy_note) kids.push(h('p', { className: 'hint' }, o.accuracy_note));
  const where = h('select', { id: 'where', style: 'width:100%;min-height:44px;font:inherit;padding:4px 8px' });
  const zoomSpots = state.zoom.map(id => h('option', { value: id }, `Moon and zoom panels, in place of ${get(id).name}`));
  const moonSpots = state.moon.map(id => h('option', { value: id }, `Moon only, in place of ${get(id).name}`));
  if (state.moon.length < MAX_MOON) moonSpots.unshift(h('option', { value: '+moon' }, 'Moon only, in the empty spot'));
  if (o.zoomable && state.zoom.length < MAX_ZOOM) zoomSpots.unshift(h('option', { value: '+zoom' }, 'Moon and zoom panels, as one more object'));
  where.append(...(o.zoomable ? [...zoomSpots, ...moonSpots] : [...moonSpots, ...zoomSpots]));
  // Start on the best spot: zoomable objects take the zoom spot nearest their size, others the Moon spot nearest their size.
  // Built-in objects go first, so a new object doesn't push out one the visitor made.
  const own = [...state.moon, ...state.zoom].filter(id => !BUNDLED.includes(id));
  const gap = id => Math.abs(Math.log(longest(get(id)) / longest(o))) + (own.includes(id) ? 20 : 0);
  const best = (o.zoomable && (model.chain && state.zoom.length < MAX_ZOOM ? '+zoom' : zoomSlotFor(o, state.zoom.map(get), own) ?? [...state.zoom].sort((a, b) => gap(a) - gap(b))[0])) || (state.moon.length < MAX_MOON ? '+moon' : [...state.moon].sort((a, b) => gap(a) - gap(b))[0]);
  const plan = h('p', { className: 'msg' }, o.zoomable ? 'Zoomable: it goes on the Moon and in the zoom panels. You can hide the zoom later and keep it on the Moon.' : 'Moon only: it is big enough to see without the zoom panels.');
  where.append(h('option', { value: '' }, 'Nowhere yet, just keep it'));
  where.value = best;
  const add = h('button', { className: 'wbtn default' }, 'Add it'), no = h('button', { className: 'wbtn' }, 'Cancel');
  no.onclick = () => { box.replaceChildren(); $('paste').focus(); };
  add.onclick = () => {
    const had = new Set(mine), id = addToLibrary(o), spot = where.value;
    const used = state.moon.includes(id) || state.zoom.includes(id);
    let error = null;
    if (spot === '+zoom' && !used) error = apply({ ...copyState(state), zoom: [...state.zoom, id] });
    else if (spot === '+moon' && !used) error = apply({ ...copyState(state), moon: [...state.moon, id] });
    else if (spot && spot[0] !== '+' && spot !== id) error = swapIn(spot, id);
    else { renderPanel(); save(); }
    if (!error && state.zoom.includes(id) && state.zoomOff.has(id)) { // a new zoomable object always arrives with its zoom showing
      const next = copyState(state); model.panels ? next.zoomOff.delete(id) : next.zoomOff.clear(); error = apply(next);
    }
    if (error) { if (!had.has(id) && mine.has(id)) { mine.delete(id); library.delete(id); } return say(error); }
    box.replaceChildren(); $('paste').value = '';
    const n = get(id).name;
    say(!spot ? `${n} is ready to swap in.` : model.overflow.some(x => x.id === id) ? `${n} was added, but it doesn't fit at true scale.` : state.zoom.includes(id) ? `${n} is on the Moon and in the zoom panels.` : `${n} is on the Moon.`);
    ($('pick-' + id) ?? $('paste')).focus();
  };
  box.replaceChildren(...kids, plan, h('label', { for: 'where' }, h('b', {}, 'Where should it go?')), where, h('div', { className: 'btns' }, add, no));
}
async function readFile(file, limit, use) {
  if (!file) return;
  if (file.size > limit) return use(null, `The file is too big (limit ${limit >= 1e6 ? limit / 1e6 + ' MB' : limit / 1e3 + ' KB'}).`);
  try { use(await file.text()); } catch { use(null, 'That file could not be opened.'); }
}
const takeObject = file => readFile(file, 400_000, (t, err) => { if (err) { showErrors([err]); $('result').focus(); } else check(t); });

/* ---------- downloads ---------- */
function download(blob, name) {
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function dataUrl(path, type) {
  const r = await fetch(path); if (!r.ok) throw new Error(path);
  const blob = new Blob([await r.arrayBuffer()], { type });
  return new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(blob); });
}
const imageBlob = async () => new Blob([new XMLSerializer().serializeToString(wholeSvg(model, await dataUrl(MOON, 'image/jpeg'), await dataUrl(FONT_FILE, 'font/woff2')))], { type: 'image/svg+xml' });
async function downloadPng() {
  const url = URL.createObjectURL(await imageBlob()), img = new Image();
  try {
    img.src = url; await img.decode();
    for (const s of [1.5, 1.2, 1, .85, .7, .5]) {
      const c = h('canvas', { width: Math.round(1920 * s), height: Math.round(pageHeight(model) * s) }), x = c.getContext('2d');
      if (x) {
        x.drawImage(img, 0, 0, c.width, c.height);
        let drawn = false;
        try { drawn = x.getImageData(c.width >> 1, c.height - 4, 1, 1).data[3] === 255; } catch { /* too large for this device */ }
        const blob = drawn && await new Promise(ok => c.toBlob(ok, 'image/png'));
        if (blob) { const size = `${c.width} x ${c.height}`; c.width = c.height = 0; download(blob, 'moon-scale.png'); return say(`Your PNG is ${size} pixels.`); }
      }
      c.width = c.height = 0;
    }
    say("This device can't make a picture that large. Try the SVG.");
  } finally { URL.revokeObjectURL(url); }
}
const busy = (id, work, fail) => { const b = $(id); b.onclick = async () => { b.disabled = true; say('Making your image…'); try { await work(); } catch (e) { console.error(e); say(fail); } b.disabled = false; }; };

/* ---------- start ---------- */
function wire() {
  $('open-objects').onclick = () => togglePanel($('panel').hidden);
  $('close-objects').onclick = () => togglePanel(false);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('panel').hidden && !$('viewer').open) togglePanel(false); });
  $('copy-prompt').onclick = async () => say(await copy($('prompt-text').value, $('prompt-text')) ? 'Copied. Replace the NEEDS INPUT part with your object.' : 'Copying is blocked here. The prompt is selected, so copy it yourself.');
  $('all-zoom').onclick = () => {
    const hide = model.panels;
    say(apply({ ...copyState(state), zoomOff: new Set(hide ? state.zoom : []) }) ?? (hide ? 'The zoom panels are hidden. The objects are still on the Moon.' : 'The zoom panels are back.'));
  };
  $('read-paste').onclick = () => check($('paste').value);
  $('choose-file').onclick = () => $('file').click();
  $('file').onchange = e => { takeObject(e.target.files[0]); e.target.value = ''; };
  const drop = $('drop');
  for (const t of ['dragover', 'drop']) window.addEventListener(t, e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  drop.ondragover = () => drop.classList.add('over'); drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { drop.classList.remove('over'); if (e.dataTransfer.files[0]) { e.preventDefault(); takeObject(e.dataTransfer.files[0]); } };
  for (const b of document.querySelectorAll('[data-scene]')) b.onclick = () => openPreset(b.dataset.scene);
  $('save-scene').onclick = () => { download(new Blob([JSON.stringify({ ...plain(), objects: [...state.moon, ...state.zoom].map(get) })], { type: 'application/json' }), 'moon-scale-scene.json'); say('Scene saved as a file.'); };
  $('load-scene').onclick = () => $('scene-file').click();
  $('scene-file').onchange = e => {
    readFile(e.target.files[0], 8_000_000, (t, err) => {
      let raw; try { raw = err ? null : JSON.parse(t); } catch { err = 'That file is not a valid scene file.'; }
      say(err ?? openScene(raw) ?? 'Scene loaded.');
    });
    e.target.value = '';
  };
  busy('dl-svg', async () => { download(await imageBlob(), 'moon-scale.svg'); say('Your SVG is ready. It stays sharp at any size.'); }, 'The image could not be made. Try again.');
  busy('dl-png', downloadPng, 'The image could not be made. Try the SVG.');
  setUpViewer();
}
async function main() {
  const text = async p => { const r = await fetch(p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.text(); };
  const [scene, prompt, ...files] = await Promise.all([text('objects/scenes.json'), text('prompt/object-prompt.txt'), ...BUNDLED.map(id => text(`objects/${id}.json`)), document.fonts.load('bold 20px MoonSans').catch(() => {})]);
  BUNDLED.forEach((id, i) => { const r = readObject(files[i]); if (!r.object) throw new Error(`${id}: ${r.errors}`); library.set(id, r.object); });
  $('prompt-text').value = prompt;
  scenes = JSON.parse(scene);
  for (const s of Object.values(scenes)) Object.assign(s, { hidden: new Set(), zoomOff: new Set() });
  wire();
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { /* storage is blocked or damaged: start fresh */ }
  if (!saved || openScene(saved)) apply(copyState(scenes.full));
  const b = saved?.before, all = x => Array.isArray(x) && x.every(id => library.has(id));
  if (b && all(b.moon) && all(b.zoom)) { before = { moon: b.moon, zoom: b.zoom, hidden: new Set(b.hidden ?? []), zoomOff: new Set(b.zoomOff ?? []) }; showPresets(); save(); }
  $('open-objects').disabled = false;
}
main().catch(e => { console.error(e); const p = $('loading') ?? $('notice'); p.hidden = false; p.textContent = "The scene couldn't load. Check your connection and refresh the page."; });
