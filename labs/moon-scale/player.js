// Full-screen zoom: starts on the whole Moon and glides through all 41 views in one frame that never changes size.
import { makeCamera, moonLayers, frameOnMoon, drawFrame, frameCaption, el } from './render.js?v=a889f794';

const $ = id => document.getElementById(id);
const HOLD = 900; // ms on the whole Moon before the zoom starts
let push = 0; // panels a second from the zoom lever, minus for out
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
  const end = cam && pos >= cam.end;
  $('p-down').textContent = end && !dir ? '\u21BA\uFE0E Start over' : '\u25BC\uFE0E Thrusters down';
  $('p-down').setAttribute('aria-pressed', dir > 0);
  $('p-up').setAttribute('aria-pressed', dir < 0);
  $('p-up').setAttribute('aria-disabled', !dir && pos <= 0);
  $('p-pause').setAttribute('aria-disabled', !dir);
  $('caption').setAttribute('aria-live', dir || push ? 'off' : 'polite');
}
/** d: 1 zooms in, -1 zooms out, 0 stops. */
function run(d) {
  dir = d; push = 0; cancelAnimationFrame(raf);
  if (d) go(); else settle();
  buttons();
}
function go() { cancelAnimationFrame(raf); last = performance.now(); raf = requestAnimationFrame(tick); }
/** At one point the camera turns from above to the ground. Never stop halfway: the two would show at once. */
function settle() {
  const turn = cam && model.plan.mode === 'turn' ? pos - cam.start - (model.plan.tops - 1) : 0;
  if (turn > 0 && turn < 1) { pos = cam.start + model.plan.tops - 1 + Math.round(turn); draw(); }
}
function tick(now) {
  const dt = Math.min(250, Math.max(0, now - last)); last = now;
  if (hold > 0 && dir > 0 && pos === 0) hold -= dt;
  else {
    const before = pos;
    pos = Math.min(cam.end, Math.max(0, pos + (push || dir * speed()) * dt / 1000));
    if (pos !== before) draw();
    if (dir && (dir > 0 ? pos >= cam.end : pos <= 0)) return run(0);
    if (push && (before <= 0) !== (pos <= 0)) buttons();
  }
  if (dir || push) raf = requestAnimationFrame(tick);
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
  measure(); $('p-pause').focus();
  // Some browsers (iPhone Safari) can't do real full screen. There the player just fills the page.
  try {
    await (p.requestFullscreen ? p.requestFullscreen({ navigationUI: 'hide' }) : p.webkitRequestFullscreen?.());
    wasFull = !!(document.fullscreenElement || document.webkitFullscreenElement);
    if (wasFull && Math.min(screen.width, screen.height) < 600) await screen.orientation?.lock?.('landscape'); // like a video on a phone
  } catch { /* refused: carry on in the page */ }
  if (!isOpen()) return;
  await $('frame-moon').decode().catch(() => {});
  if (isOpen() && !dir && !held && pos === 0) { measure(); forward(); }
}
function closePlayer() {
  if (!isOpen()) return;
  letGo(); run(0);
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

/* ---------- the zoom lever ---------- */
// It rests in the middle. Push it right to zoom in, left to zoom out, further for faster. Let go and it springs back and stops.
const MAX_PUSH = 10, CURVE = [[0, 262], [102, 58], [209, 0]]; // same curve as the paths in index.html
const onCurve = t => [0, 1].map(i => (1 - t) ** 2 * CURVE[0][i] + 2 * t * (1 - t) * CURVE[1][i] + t * t * CURVE[2][i]);
let held = false, knobAt = 0, spring = 0;
function moveKnob(x) { // -1 (out) to 1 (in)
  knobAt = x;
  const t = (x + 1) / 2, [a, b] = [onCurve(Math.max(0, t - .01)), onCurve(Math.min(1, t + .01))], [px, py] = onCurve(t);
  $('knob').setAttribute('transform', `translate(${px.toFixed(1)} ${py.toFixed(1)}) rotate(${(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI).toFixed(1)})`);
}
function pushTo(x) {
  cancelAnimationFrame(spring);
  if (!held) { held = true; run(0); $('lever').classList.add('held'); }
  moveKnob(x);
  const force = Math.max(0, Math.abs(x) - .08) / .92, was = push;
  push = Math.sign(x) * force ** 1.7 * MAX_PUSH;
  if (push && !was) go();
  const lever = $('lever');
  lever.setAttribute('aria-valuenow', Math.round(x * 100));
  lever.setAttribute('aria-valuetext', push > 0 ? 'Zooming in' : push < 0 ? 'Zooming out' : 'Stopped');
}
function letGo() {
  if (!held) return;
  held = false; $('lever').classList.remove('held');
  $('lever').setAttribute('aria-valuenow', 0); $('lever').setAttribute('aria-valuetext', 'Stopped');
  run(0);
  const back = () => { moveKnob(Math.abs(knobAt) < .02 || still() ? 0 : knobAt * .72); if (knobAt) spring = requestAnimationFrame(back); };
  back();
}
function setUpLever() {
  const lever = $('lever'), keys = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 };
  const at = e => { // nearest point on the curve to the finger
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(lever.getScreenCTM().inverse());
    let best = 0, d = Infinity;
    for (let i = 0; i <= 60; i++) { const [x, y] = onCurve(i / 60), q = Math.hypot(x - p.x, y - p.y); if (q < d) { d = q; best = i / 60; } }
    return best * 2 - 1;
  };
  const hit = lever.querySelector('.hit');
  hit.onpointerdown = e => { if (e.button || held) return; e.preventDefault(); hit.setPointerCapture(e.pointerId); pushTo(at(e)); };
  hit.onpointermove = e => { if (hit.hasPointerCapture(e.pointerId)) pushTo(at(e)); };
  hit.onlostpointercapture = letGo;
  hit.oncontextmenu = e => e.preventDefault();
  lever.onkeydown = e => { if (keys[e.key]) { e.preventDefault(); pushTo(keys[e.key] * (e.shiftKey ? 1 : .55)); } };
  lever.onkeyup = e => { if (keys[e.key]) letGo(); };
  lever.onblur = letGo;
  moveKnob(0);
}
export function setUpPlayer(getSpeed) {
  speed = getSpeed;
  $('p-down').onclick = forward;
  $('p-up').onclick = () => { if (pos > 0) run(-1); };
  $('p-pause').onclick = () => { if (dir) run(0); };
  setUpLever();
  $('p-exit').onclick = closePlayer;
  new ResizeObserver(() => { if (isOpen()) { measure(); buttons(); } }).observe($('frame'));
  // Escape or the phone's back button leaves full screen without telling the page first.
  const changed = () => { const on = !!(document.fullscreenElement || document.webkitFullscreenElement); if (wasFull && !on) closePlayer(); wasFull = on; };
  document.addEventListener('fullscreenchange', changed); document.addEventListener('webkitfullscreenchange', changed);
  document.addEventListener('visibilitychange', () => { if (document.hidden && isOpen()) { letGo(); run(0); } });
  $('player').onkeydown = e => {
    if (e.key === 'Escape') return closePlayer();
    if (e.key === ' ' && !e.target.closest('button, input')) { e.preventDefault(); return dir ? run(0) : forward(); }
    if (e.target.id !== 'lever' && e.target.tagName !== 'INPUT' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1); }
  };
}
