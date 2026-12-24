// The moving points: one per trajectory the user started, all on one clock. Each leaves its start at t = 0 and
// follows the forward half, so how fast it goes on screen is how fast the system goes there.
// A closed orbit is run round and round; a trajectory that only used up its step budget is integrated further as
// the clock gets there. The others end: at rest at a fixed point (the point stays there), or out of the view.
// When all that end have ended, every point fades and the clock starts again; with none that end it never does.
// The open dock tab hears the clock too (tab.clock), so that x(t), y(t) shows the same moment.
// They are drawn on a canvas of their own, so that the plane is not repainted at every frame.
import { fx, gy } from '../core.js';
import { colors } from './plane.js';

export const MAX_STEPS = 6000;
const HOLD = 1, FADE = 0.3;   // seconds: from the last end to the restart, and the fade on either side of it
const LONGEST = 30;           // seconds an endless trajectory may keep the ones that end waiting

// One stretch of a trajectory: pts [x0, y0, x1, y1, ...], times (from 0), t0 the clock at its first point.
// kind: 'lap' (closed), 'more' (step budget used up), 'rest' (stopped at a fixed point), 'gone' (left, or broke off).
// end: the clock at which a 'rest' or 'gone' point has arrived (within 1.5 px) or was last in the window b.
export function stretch(pts, times, b, px, t0 = 0) {
  const n = times.length, x = pts[2 * n - 2], y = pts[2 * n - 1], span = Math.max(b.x1 - b.x0, b.y1 - b.y0);
  const S = { pts, times, t0, k: 0 }, till = k => t0 + times[Math.max(0, Math.min(n - 1, k))];
  if (n > 2 && x === pts[0] && y === pts[1]) return { ...S, kind: 'lap', end: till(n - 1) };
  if (n > MAX_STEPS) return { ...S, kind: 'more', end: till(n - 1) };
  const inView = k => pts[2 * k] >= b.x0 && pts[2 * k] <= b.x1 && pts[2 * k + 1] >= b.y0 && pts[2 * k + 1] <= b.y1;
  let k = n - 1;
  if (inView(k) && !(Math.hypot(fx(x, y), gy(x, y)) > 1e-3 * span)) {
    while (k > 0 && Math.hypot(pts[2 * k - 2] - x, pts[2 * k - 1] - y) <= 1.5 * px) k--;
    return { ...S, kind: 'rest', end: till(k) };
  }
  while (k >= 0 && !inView(k)) k--;
  return { ...S, kind: 'gone', end: k < 0 ? t0 : till(k + 1) };
}

// where the point is at clock t: [x, y], null when it is gone, undefined when the stretch does not reach t
export function at(S, t) {
  const { pts, times, kind } = S, n = times.length, T = times[n - 1];
  let s = t - S.t0;
  if (kind === 'gone' && t > S.end) return null;
  if (s > T) {
    if (kind === 'more') return undefined;
    s = kind === 'lap' ? s % T : T;
  }
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (times[m] <= s) lo = m; else hi = m; }
  const h = times[hi] - times[lo], u = h > 0 ? (s - times[lo]) / h : 0;
  return [pts[2 * lo] + u * (pts[2 * hi] - pts[2 * lo]), pts[2 * lo + 1] + u * (pts[2 * hi + 1] - pts[2 * lo + 1])];
}

const ends = S => S.kind === 'rest' || S.kind === 'gone';

// the clock at which every trajectory that ends has ended; Infinity when none does
export function loopEnd(runs, rate) {
  const last = Math.max(0, ...runs.filter(ends).map(S => S.end));
  if (!(last > 0)) return Infinity;
  return Math.max(last, ...runs.filter(S => !ends(S)).map(S => S.kind === 'lap' ? S.end : Math.min(S.end, LONGEST * rate)));
}

// units of t per second, the same for all: 1, or the power of ten that has a point cross a window's size
// (`size`, world units) in 0.3 to 30 seconds on average
export function rateFor(runs, size) {
  let T = 0, L = 0;
  for (const { pts, times, end } of runs) for (let k = 1; k < times.length && times[k] <= end; k++) {
    T += times[k] - times[k - 1]; L += Math.hypot(pts[2 * k] - pts[2 * k - 2], pts[2 * k + 1] - pts[2 * k - 1]);
  }
  const pace = T * size / L;
  if (!(pace > 0 && isFinite(pace))) return 1;
  return pace > 30 ? 10 ** Math.ceil(Math.log10(pace / 30)) : pace < 0.3 ? 10 ** Math.floor(Math.log10(pace / 0.3)) : 1;
}

export function mountAnim(cv, app) {
  const c = cv.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)');
  let first = [], runs = [], seed = [], t = 0, rate = 1, last = 0, frame = 0, key = '', C = null;

  // after every analysis: the same clock on the new curves; a change of system or of the starts restarts it
  function analyzed() {
    const b = app.bounds(), k = app.modelId + JSON.stringify(app.state.seeds);
    const user = app.an?.user || [];
    seed = user.map((_, i) => i).filter(i => user[i].ft.length > 1);   // runs[j] is the trajectory of seed[j]
    first = seed.map(i => stretch(user[i].f, user[i].ft, b, app.view.s));
    runs = [...first];
    rate = rateFor(first, 2 * app.radius());
    if (k !== key) { key = k; t = 0; }
    C = colors();
    const w = Math.round(app.W * app.DPR), h = Math.round(app.H * app.DPR);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    if (!frame) { last = 0; frame = requestAnimationFrame(tick); }
  }

  // the position of trajectory i now, integrating on when the clock has passed what is there
  function where(i) {
    let p = at(runs[i], t);
    for (let n = 0; p === undefined && n < 3; n++) {
      const S = runs[i], m = S.times.length - 1, ft = [];
      const f = app.integrate(S.pts[2 * m], S.pts[2 * m + 1], 1, MAX_STEPS, ft);
      runs[i] = stretch(f, ft, app.bounds(), app.view.s, S.t0 + S.times[m]);
      p = at(runs[i], t);
    }
    return p;
  }

  function tick(now) {
    frame = 0;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
    if (!runs.length || still.matches) { tell(null); return; }
    frame = requestAnimationFrame(tick);
    t += rate * (last ? Math.min(0.1, (now - last) / 1000) : 0);   // a tab in the background does not run ahead
    last = now;
    let pos = runs.map((_, i) => where(i));
    const stop = loopEnd(runs, rate) + HOLD * rate;
    if (t >= stop || pos.includes(undefined)) { t = 0; runs = [...first]; pos = runs.map((_, i) => where(i)); }
    c.setTransform(app.DPR, 0, 0, app.DPR, 0, 0);
    const alpha = c.globalAlpha = Math.max(0, Math.min(1, t / rate / FADE, (stop - t) / rate / FADE));
    c.fillStyle = C.traj; c.strokeStyle = C.canvas; c.lineWidth = 2;
    for (const p of pos) if (p) { c.beginPath(); c.arc(...app.toS(...p), 7.5, 0, 2 * Math.PI); c.fill(); c.stroke(); }
    tell({ t, alpha, of: i => { const j = seed.indexOf(i); return j < 0 || !pos[j] ? null : { p: pos[j], rest: runs[j].kind === 'rest' }; } });
  }
  const tell = now => { for (const x of app.tabs) x.clock?.(now); };
  still.addEventListener('change', () => { if (!frame) { last = 0; frame = requestAnimationFrame(tick); } });

  return { analyzed };
}
