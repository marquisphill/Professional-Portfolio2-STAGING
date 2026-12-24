// Full-screen zoom: starts on the whole Moon and glides through all 41 views in one frame that never changes size.
import { makeCamera, moonLayers, frameOnMoon, drawFrame, frameCaption, el } from './render.js';

const $ = id => document.getElementById(id);
const HOLD = 900; // ms on the whole Moon before the zoom starts
let model, cam, layers, box, svg, shot, pos = 0, dir = 0, raf = 0, last = 0, hold = 0, opener, speed, shownView, wasFull;

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const isOpen = () => !$('player').hidden;

function measure() {
  const r = $('frame').getBoundingClientRect(), W = Math.round(r.width), H = Math.round(r.height);
  if (!W || !H || (cam && cam.W === W && cam.H === H)) return;
  const old = cam;
  cam = makeCamera(model, W, H);
  if (old) pos = pos >= old.start ? pos - old.start + cam.start : pos / old.start * cam.start; // same view, new screen shape
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  box?.remove(); box = frameOnMoon(model, W, H); layers.shapes.append(box);
  draw();
}
function draw() {
  // Reduced motion: whole steps, no gliding.
  const f = cam.at(still() ? Math.round(pos) : pos), img = $('frame-moon');
  img.style.visibility = f.photo ? '' : 'hidden';
  if (f.photo) {
    const t = `matrix(${f.photo.map(v => +v.toFixed(5)).join(' ')})`;
    img.style.transform = t.replaceAll(' ', ',');
    layers.shapes.setAttribute('transform', t); layers.names.setAttribute('transform', t); layers.names.setAttribute('opacity', f.names);
  }
  shot.replaceChildren(...(f.photo ? [layers.shapes, ...(f.names ? [layers.names] : [])] : []), ...f.scenes.map(s => drawFrame(model, s, cam.W, cam.H)));
  if (f.view !== shownView) {
    shownView = f.view;
    const c = frameCaption(model, f.view);
    for (const k of ['count', 'width', 'see', 'compare', 'zoom']) { $('cap-' + k).textContent = c[k]; $('cap-' + k).hidden = !c[k]; }
  }
}
function buttons() {
  $('p-play').textContent = dir ? '\u275A\u275A Pause' : pos >= cam.end ? '\u25B6\uFE0E Play again' : '\u25B6\uFE0E Play';
  $('p-reverse').setAttribute('aria-pressed', dir < 0);
  $('p-reverse').setAttribute('aria-disabled', !dir && pos <= 0);
  $('caption').setAttribute('aria-live', dir ? 'off' : 'polite');
}
function run(d) {
  dir = d; cancelAnimationFrame(raf);
  if (d) { last = performance.now(); raf = requestAnimationFrame(tick); }
  buttons();
}
function tick(now) {
  const dt = Math.min(250, Math.max(0, now - last)); last = now;
  if (hold > 0 && dir > 0 && pos === 0) hold -= dt;
  else {
    pos = Math.min(cam.end, Math.max(0, pos + dir * dt / 1000 * speed()));
    draw();
    if (dir > 0 ? pos >= cam.end : pos <= 0) return run(0);
  }
  raf = requestAnimationFrame(tick);
}
function forward() { if (pos >= cam.end) { pos = 0; draw(); } if (pos === 0) hold = HOLD; run(1); }
/** Stop on the next whole view in that direction. */
function step(d) { run(0); pos = Math.min(cam.end, Math.max(0, d > 0 ? Math.floor(pos + 1.001) : Math.ceil(pos - 1.001))); draw(); buttons(); }

export async function openPlayer(m, from) {
  if (isOpen()) return;
  const p = $('player');
  model = m; opener = from; pos = 0; dir = 0; cam = null; box = null; shownView = null; wasFull = false;
  layers = moonLayers(m);
  svg = el('svg', { 'aria-hidden': 'true' }); shot = el('g'); svg.append(shot);
  $('frame-svg').replaceChildren(svg);
  p.hidden = false;
  for (const n of document.body.children) if (n !== p && n.tagName !== 'SCRIPT') n.inert = true;
  document.documentElement.classList.add('playing');
  measure(); $('p-play').focus();
  // Some browsers (iPhone Safari) can't do real full screen. There the player just fills the page.
  try {
    await (p.requestFullscreen ? p.requestFullscreen({ navigationUI: 'hide' }) : p.webkitRequestFullscreen?.());
    wasFull = !!(document.fullscreenElement || document.webkitFullscreenElement);
    if (wasFull && Math.min(screen.width, screen.height) < 600) await screen.orientation?.lock?.('landscape'); // like a video on a phone
  } catch { /* refused: carry on in the page */ }
  if (!isOpen()) return;
  await $('frame-moon').decode().catch(() => {});
  if (isOpen() && !dir && pos === 0) { measure(); forward(); }
}
function closePlayer() {
  if (!isOpen()) return;
  run(0);
  $('player').hidden = true;
  for (const n of document.body.children) n.inert = false;
  document.documentElement.classList.remove('playing');
  try { screen.orientation?.unlock?.(); } catch { /* not supported */ }
  const back = () => (opener?.isConnected && opener.offsetParent ? opener : $('full-open')).focus({ preventScroll: true });
  back();
  // The browser won't move focus until it has really left full screen, so ask again then.
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {}).then(() => { if (!isOpen()) back(); });
  else if (document.webkitFullscreenElement) document.webkitExitFullscreen();
}
export function setUpPlayer(getSpeed) {
  speed = getSpeed;
  $('p-play').onclick = () => dir ? run(0) : forward();
  $('p-reverse').onclick = () => { if (pos > 0) run(-1); };
  $('p-exit').onclick = closePlayer;
  new ResizeObserver(() => { if (isOpen()) { measure(); buttons(); } }).observe($('frame'));
  // Escape or the phone's back button leaves full screen without telling the page first.
  const changed = () => { const on = !!(document.fullscreenElement || document.webkitFullscreenElement); if (wasFull && !on) closePlayer(); wasFull = on; };
  document.addEventListener('fullscreenchange', changed); document.addEventListener('webkitfullscreenchange', changed);
  document.addEventListener('visibilitychange', () => { if (document.hidden && isOpen()) run(0); });
  $('player').onkeydown = e => {
    if (e.key === 'Escape') return closePlayer();
    if (e.key === ' ' && !e.target.closest('button, input')) { e.preventDefault(); return $('p-play').click(); }
    if (e.target.tagName !== 'INPUT' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1); }
  };
}
