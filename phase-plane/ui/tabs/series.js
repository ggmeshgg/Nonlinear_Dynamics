// Dock tab "x(t), y(t)" (key T): the time series of one trajectory, from trajectorySeries in core.js with the
// same integrator, steps and budget as the trajectory drawn on the plane, so the two show the same data.
// Which trajectory: the last one started, or the one clicked (ui/selection.js; the Trajectory tool does the picking).
// The period comes from cycleThrough at the end of the forward part, computed after the inputs have been still for a
// moment, never while a start is being dragged; until then it is shown as pending.
import { trajectorySeries, cycleThrough, fx, gy } from '../../core.js';
import { colors, plainSym, drawPath } from '../plane.js';
import { traj } from '../selection.js';
import { MONO, SERIF, niceTicks, tickText, fitCanvas, rangeIn, padRange, strip, polyline } from './plot.js';

const MAX_STEPS = 6000;   // the budget analyze() in ui/main.js gives a user trajectory
const S = {
  on: false, coord: 'xy',
  cur: null,        // { seed: [x, y], index (−1 while dragging), live }
  data: null,       // trajectorySeries(...) plus ends
  key: '', seedKey: '',
  period: null,     // null (none asked) | 'pending' | cycleThrough result
  timer: 0,
  tv: null,         // [t0, t1] shown, or null: fit
  hover: null,      // { part: 'fwd' | 'bwd', k, from: 'plot' | 'plane' }
  other: -1,        // a different trajectory under the pointer on the plane (a click selects it)
};
let app, cv, c, cp, W = 0, H = 0, ui = {}, map = null, pan = null;

const num = (v, d = 4) => isFinite(v) ? String(+v.toPrecision(d)).replace('-', '−') : String(v);
// a small error as m·10ⁿ
const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const sci = v => { if (!(v > 0) || v >= 1e-3) return num(v, 2); const e = Math.floor(Math.log10(v)), m = v / 10 ** e; return `${+m.toPrecision(2)}·10${String(e).split('').map(ch => SUP[ch]).join('')}`; };
const pt = (x, y) => `(${num(x)}, ${num(y)})`;

// the names of the two plotted quantities
function names() {
  const { state } = app;
  if (state.polar) return S.coord === 'rt' ? ['r', 'θ'] : ['x', 'y'];
  const [a, b] = state.vars.map(plainSym);
  return state.so ? [a, a + '̇'] : [a, b];
}
const series = part => S.coord === 'rt' && part.r ? [part.r, part.theta] : [part.x, part.y];

function current() {
  const seeds = app.state.seeds;
  if (traj.preview) return { seed: traj.preview, index: -1, live: true };
  if (!seeds.length) return null;
  let i = traj.index;
  if (i == null || !(i >= 0 && i < seeds.length)) { i = seeds.length - 1; traj.index = null; }
  return { seed: seeds[i], index: i, live: false };
}

// how a part ended, read off its last point the way trajectory() in core.js stops
function endOf(part, b, closed) {
  const n = part.t.length;
  if (n < 2) return { t: 0, why: 'no step taken: the start is at rest' };
  const x = part.x[n - 1], y = part.y[n - 1], t = part.t[n - 1];
  const span = Math.max(b.x1 - b.x0, b.y1 - b.y0);
  if (x < b.x0 - span || x > b.x1 + span || y < b.y0 - span || y > b.y1 + span) return { t, why: 'left the area around the view' };
  if (closed && x === part.x[0] && y === part.y[0]) return { t, why: 'back at its start, one lap', lap: true };
  if (n - 1 >= MAX_STEPS) return { t, why: `its ${MAX_STEPS}-step budget is used` };
  if (!(Math.hypot(fx(x, y), gy(x, y)) > 1.5e-7 * span)) return { t, why: 'speed ≈ 0: at or next to a fixed point' };
  return { t, why: 'the step size collapsed' };
}

// A run into a stable fixed point need not stop there: trajectory()'s error tolerance is absolute (10⁻⁶ of the view),
// so once the point is about that close, every step passes and the time stamps run on (to t ~ 10⁴) while the point
// stays put to within the tolerance. Such a tail (over 20 samples within 2·10⁻⁵ of the view of the last point) is cut
// where it begins, and the cut is reported with the time the integrator reached.
function cutRest(part, span) {
  const n = part.t.length, r = 2e-5 * span;
  if (n < 30) return null;
  const xe = part.x[n - 1], ye = part.y[n - 1];
  let k = n - 1;
  while (k > 0 && Math.hypot(part.x[k - 1] - xe, part.y[k - 1] - ye) <= r) k--;
  if (n - 1 - k < 20) return null;
  const tEnd = part.t[n - 1];
  for (const a of ['t', 'x', 'y', 'r', 'theta']) if (part[a]) part[a] = part[a].subarray(0, k + 1);
  return { t: part.t[k], why: `at rest near ${pt(...[xe, ye].map(v => Math.abs(v) < 1e-4 * span ? 0 : v))} from t = ${num(part.t[k])} on (the integrator ran to t = ${num(tEnd)} without moving more than 2·10⁻⁵ of the view; not drawn)`, rest: true };
}

function compute() {
  if (!S.on) return;
  const cur = current();
  S.cur = cur;
  if (!app.model || !app.an || !cur) { S.data = null; S.key = ''; S.period = null; clearTimeout(S.timer); render(); return; }
  const b = app.bounds(), px = app.view.s, closed = app.conservative(), symplectic = !!app.an.hamiltonian;
  const seedKey = cur.seed.join(',') + '|' + cur.index;
  const key = [app.modelId, app.model.used.map(n => app.P[n]).join(','), b.x0, b.x1, b.y0, b.y1, px, closed, symplectic, seedKey, cur.live].join('|');
  if (key === S.key) { render(); return; }
  S.key = key;
  if (seedKey !== S.seedKey) { S.tv = S.tvNext || null; S.tvNext = null; S.hover = null; }
  S.seedKey = seedKey;
  const [x0, y0] = cur.seed;
  const d = trajectorySeries(x0, y0, b, px, { maxSteps: MAX_STEPS, closed, symplectic, period: false });
  const span = Math.max(b.x1 - b.x0, b.y1 - b.y0);
  d.ends = {};
  for (const part of ['fwd', 'bwd']) d.ends[part] = cutRest(d[part], span) || endOf(d[part], b, closed);
  d.b = b;
  S.data = d;
  if (S.hover && !(S.hover.k < d[S.hover.part].t.length)) S.hover = null;
  clearTimeout(S.timer);
  S.period = cur.live ? null : 'pending';
  if (!cur.live) S.timer = setTimeout(() => periodOf(key), 350);
  render();
}

// the closed orbit the forward part ends on, if any (core: cycleThrough), computed off the interaction path
function periodOf(key) {
  if (key !== S.key || !S.data) return;
  const f = S.data.fwd, n = f.t.length;
  let p;
  try { p = n ? cycleThrough(f.x[n - 1], f.y[n - 1], S.data.b) : null; } catch (e) { console.error(e); p = null; }
  if (key !== S.key) return;
  S.period = p || { cycle: null, text: 'No period measured.' };
  render();
}

// ---------- the text above the plot ----------

function info() {
  const { cur, data: d } = S, seeds = app.state.seeds;
  if (!app.model) return '<div class="tsline muted">No system.</div>';
  if (!cur) return '<div class="tsline muted">No trajectory yet: click on the plane with the Trajectory tool to start one. Its x(t), y(t) appear here.</div>';
  if (!d) return '<div class="tsline muted">Pending…</div>';
  const [a] = names();
  const head = cur.live ? `Trajectory from ${pt(...cur.seed)}, being placed`
    : `Trajectory from ${pt(...cur.seed)}${seeds.length > 1 ? ` <span class="muted">(${cur.index + 1} of ${seeds.length}; click another one on the plane to show it)</span>` : ''}`;
  const e = d.ends;
  const end = (lbl, q) => q.rest ? `${lbl}: ${q.why}.` : `${lbl}: integration stopped at t = ${num(q.t)} (${q.why}).`;
  const ends = `<div class="tsline muted">${end('t ≥ 0', e.fwd)} ${end('t ≤ 0', e.bwd)}</div>`;
  return `<div class="tsline"><b>${head}</b></div>${ends}<div class="tsline">${periodText(a)}</div>`;
}

function periodText() {
  const p = S.period;
  if (S.cur.live) return '<span class="muted">Period: measured when the start is released.</span>';
  if (p === 'pending' || !p) return '<span class="muted">Period: computing…</span>';
  const c = p.cycle;
  if (!c) return `No period: ${p.text}`;
  const T = `T = ${num(c.period, 6)}${c.periodErr < 1e-9 * c.period ? '' : ` ± ${sci(c.periodErr)}`}`;
  const kind = c.stability === 'stable' ? 'a stable limit cycle'
    : c.stability === 'neutral' ? `a neutral closed orbit, not a limit cycle (${c.note})`
      : `a closed orbit of undecided stability (${c.note})`;
  if (p.settled) return `${S.data.ends.fwd.lap ? 'Lies on' : 'Settles on'} ${kind}: <b>${T}</b>. One period is shaded at the end of the forward part.`;
  return `Approaches ${kind} with ${T}; at the end of the data (t = ${num(S.data.ends.fwd.t)}) it is still ${num(100 * p.distance, 2)} % of the orbit's size away, so this is that orbit's period, not yet this trajectory's.`;
}

let lastInfo = '';
function render() {
  const html = info();
  if (html !== lastInfo) { ui.info.innerHTML = lastInfo = html; resize(); }
  ui.coordWrap.hidden = !app.state.polar;
  readout();
  draw();
  app.requestDraw();
}

function readout() {
  const h = S.hover, d = S.data;
  if (!h || !d) { ui.status.textContent = ''; return; }
  const part = d[h.part], [A, B] = series(part), [a, b] = names();
  ui.status.textContent = `t = ${num(part.t[h.k])}   ${a} = ${num(A[h.k])}   ${b} = ${num(B[h.k])}`;
}

// ---------- the plot: two strips sharing the time axis ----------

// the whole data, or (fit) the forward part with at most a quarter of its length of the backward part before it:
// a backward run that crawls out of a slow fixed point can last far longer than the forward part
function fullRange(all) {
  const d = S.data, f = d.fwd.t, bw = d.bwd.t;
  const tb = bw.length ? bw[bw.length - 1] : 0, tf = f.length ? f[f.length - 1] : 0;
  const t0 = all || tf <= 0 ? tb : Math.max(tb, -0.25 * tf);
  return tf - t0 > 0 ? [t0, tf] : [-1, 1];
}

function draw() {
  if (!S.on || !W || !H) return;
  const C = colors(), DPR = app.DPR;
  c.setTransform(DPR, 0, 0, DPR, 0, 0);
  c.fillStyle = C.canvas; c.fillRect(0, 0, W, H);
  map = null;
  const d = S.data;
  if (!d) return;
  const [t0, t1] = S.tv || fullRange();
  const L = 54, R = 12, T = 8, B = 22, gap = 10, hS = Math.max(20, (H - T - B - gap) / 2);
  const X = t => L + (t - t0) / (t1 - t0) * (W - L - R);
  const boxes = [{ x: L, y: T, w: W - L - R, h: hS }, { x: L, y: T + hS + gap, w: W - L - R, h: hS }];
  const nm = names(), Ys = [];
  map = { X, t0, t1, L, R, boxes, Ys };
  // a period, shaded across both strips: the last one of the forward part, when the trajectory has settled
  const p = S.period, cyc = p && p !== 'pending' && p.cycle && p.settled ? p.cycle : null;
  const tEnd = d.ends.fwd.t;
  for (let s = 0; s < 2; s++) {
    const box = boxes[s];
    const rg = [Infinity, -Infinity];
    for (const part of [d.fwd, d.bwd]) rangeIn(part.t, series(part)[s], t0, t1, rg);
    const [lo, hi] = padRange(rg);
    const Y = strip(c, C, box, lo, hi, Math.max(2, Math.floor(box.h / 28)));
    Ys.push(Y);
    c.save();
    c.beginPath(); c.rect(box.x, box.y, box.w, box.h); c.clip();
    if (cyc) {
      const a = X(tEnd - cyc.period), e = X(tEnd);
      c.fillStyle = C.accent; c.globalAlpha = 0.1; c.fillRect(a, box.y, e - a, box.h); c.globalAlpha = 1;
    }
    // t = 0, the start
    if (t0 < 0 && t1 > 0) { c.strokeStyle = C.axis; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(Math.round(X(0)) + .5, box.y); c.lineTo(Math.round(X(0)) + .5, box.y + box.h); c.stroke(); c.setLineDash([]); }
    // the data: forward solid, backward faint (as on the plane); dots at the samples once they are far apart
    for (const [part, alpha] of [[d.fwd, 1], [d.bwd, 0.5]]) {
      const v = series(part)[s];
      c.globalAlpha = alpha; c.strokeStyle = C.traj; c.lineWidth = 1.6;
      polyline(c, part.t, v, X, Y);
      if (sampleSpacing(part.t, t0, t1, box.w) > 7) {
        c.fillStyle = C.traj;
        for (let k = 0; k < part.t.length; k++) { const tk = part.t[k]; if (tk < t0 || tk > t1) continue; c.beginPath(); c.arc(X(tk), Y(v[k]), 1.8, 0, 2 * Math.PI); c.fill(); }
      }
    }
    c.globalAlpha = 1;
    c.restore();
    c.font = SERIF; c.fillStyle = C.ink; c.textAlign = 'left';
    c.fillText(nm[s], box.x + 6, box.y + 15);
  }
  // time axis
  c.font = MONO; c.fillStyle = C.muted; c.textAlign = 'center';
  const yb = boxes[1].y + boxes[1].h;
  for (const v of niceTicks(t0, t1, Math.max(2, Math.floor((W - L - R) / 70)))) {
    const px = X(v);
    if (px > W - R - 16) continue;   // leave room for the axis name
    c.strokeStyle = C.axis; c.beginPath(); c.moveTo(Math.round(px) + .5, yb); c.lineTo(Math.round(px) + .5, yb + 4); c.stroke();
    c.fillText(tickText(v), px, yb + 15);
  }
  c.font = SERIF; c.fillStyle = C.ink; c.textAlign = 'right'; c.fillText('t', W - R, yb + 16);
  if (cyc) {
    const a = Math.max(L, X(tEnd - cyc.period)), e = Math.min(W - R, X(tEnd));
    c.font = MONO; c.fillStyle = C.accent;
    const tw = c.measureText('one period').width;
    const label = (txt, x) => { const w = c.measureText(txt).width; c.fillStyle = C.canvas; c.globalAlpha = 0.85; c.fillRect(x - w - 3, T + 2, w + 6, 14); c.globalAlpha = 1; c.fillStyle = C.accent; c.textAlign = 'right'; c.fillText(txt, x, T + 12); };
    if (e - a > tw + 8) label('one period', (a + e + tw) / 2);
    else if (e > a && a - tw - 24 > L) label('one period →', a - 3);
  }
  // the cursor
  const h = S.hover;
  if (h) {
    const part = d[h.part], tk = part.t[h.k], px = X(tk);
    if (px >= L && px <= W - R) {
      c.strokeStyle = C.accent; c.lineWidth = 1; c.beginPath(); c.moveTo(Math.round(px) + .5, T); c.lineTo(Math.round(px) + .5, yb); c.stroke();
      series(part).forEach((v, s) => { c.fillStyle = C.accent; c.beginPath(); c.arc(px, Ys[s](v[h.k]), 3.5, 0, 2 * Math.PI); c.fill(); });
    }
  }
}

// ---------- the moving point: the one ui/anim.js runs along this trajectory on the plane, at the same t ----------

// the time in the data (0 … tf) that shows clock t in a plot reaching to t1: t itself while the data and the plot last,
// else the latest time there a whole number of periods T earlier (T = 0: not periodic); null when there is none
export function dataTime(t, tf, t1, T) {
  const top = Math.min(tf, t1);
  if (t <= top) return t;
  const s = T > 0 ? t - Math.ceil((t - top) / T) * T : -1;
  return s >= 0 ? s : null;
}

function clock(now) {
  if (!S.on || !cp) return;
  const o = cp.getContext('2d');
  o.setTransform(1, 0, 0, 1, 0, 0); o.clearRect(0, 0, cp.width, cp.height);
  const d = S.data, me = now && map && d && !S.cur.live && now.of(S.cur.index), f = d && d.fwd, n = d ? f.t.length : 0;
  if (!me || n < 2) return;
  const tf = f.t[n - 1], p = S.period, V = series(f), { X, t0, t1, boxes, Ys } = map;
  const T = d.ends.fwd.lap ? tf : p && p !== 'pending' && p.cycle && p.settled ? p.cycle.period : 0;
  let t, k = n - 1, u = 0;   // the point: between samples k and k + 1, the fraction u of the way
  if (me.rest && now.t > tf) t = now.t;   // at rest: it keeps its last value
  else {
    t = dataTime(now.t, tf, t1, T);
    if (t == null) return;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (f.t[m] <= t) lo = m; else hi = m; }
    k = lo; u = (t - f.t[lo]) / (f.t[hi] - f.t[lo] || 1);
  }
  if (t < t0 || t > t1) return;
  const mix = v => u ? v[k] + u * (v[k + 1] - v[k]) : v[k];
  // a whole number of periods back the state must be the same: not so before the trajectory has settled
  if (t !== now.t && Math.hypot(mix(f.x) - me.p[0], mix(f.y) - me.p[1]) > 4 * app.view.s) return;
  const C = colors();
  o.setTransform(app.DPR, 0, 0, app.DPR, 0, 0);
  o.globalAlpha = now.alpha; o.fillStyle = C.traj; o.strokeStyle = C.canvas; o.lineWidth = 2;
  V.forEach((v, s) => {
    const y = Ys[s](mix(v)), box = boxes[s];
    if (y < box.y || y > box.y + box.h) return;
    o.beginPath(); o.arc(X(t), y, 6, 0, 2 * Math.PI); o.fill(); o.stroke();
  });
}

// mean distance in px between consecutive visible samples
function sampleSpacing(t, t0, t1, w) {
  let n = 0;
  for (let k = 0; k < t.length; k++) if (t[k] >= t0 && t[k] <= t1) n++;
  return n > 1 ? w * (Math.min(t1, Math.max(t[0], t[t.length - 1])) - Math.max(t0, Math.min(t[0], t[t.length - 1]))) / (t1 - t0) / (n - 1) : 0;
}

// the sample nearest in time to t: forward part for t ≥ 0, backward part for t < 0
function nearestT(t) {
  const d = S.data;
  const part = t >= 0 ? 'fwd' : 'bwd', ts = d[part].t, sg = part === 'fwd' ? 1 : -1;
  if (!ts.length) return null;
  let lo = 0, hi = ts.length - 1;
  if (sg * t >= sg * ts[hi]) return { part, k: hi };
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (sg * ts[m] <= sg * t) lo = m; else hi = m; }
  return { part, k: Math.abs(ts[lo] - t) <= Math.abs(ts[hi] - t) ? lo : hi };
}

function onPlot(e) {
  if (!map || !S.data) return;
  const { t0, t1, L, R } = map, tAt = px => t0 + (px - L) / (W - L - R) * (t1 - t0);
  if (pan) {
    const dt = (e.offsetX - pan.x) / (W - L - R) * (pan.t1 - pan.t0);
    S.tv = [pan.t0 - dt, pan.t1 - dt];
  }
  const t = tAt(e.offsetX);
  S.hover = e.offsetX >= L && e.offsetX <= W - R ? { ...nearestT(t), from: 'plot' } : null;
  if (S.hover && S.hover.k == null) S.hover = null;
  readout(); draw(); app.requestDraw();
}

// ---------- on the plane: the shown trajectory highlighted, its start, the cursor ----------

const near = (pts, px, py, r) => {
  for (let k = 0; k < pts.length; k += 2) { const [sx, sy] = app.toS(pts[k], pts[k + 1]); if (Math.abs(sx - px) < r && Math.abs(sy - py) < r && Math.hypot(sx - px, sy - py) < r) return true; }
  return false;
};
// the user trajectory (seed index) passing within 6 px of a screen point, preferring the one shown
function hitSeed(px, py) {
  const u = app.an && app.an.user;
  if (!u) return -1;
  const order = u.map((_, i) => i).sort((p, q) => (q === S.cur?.index) - (p === S.cur?.index));
  for (const i of order) if (near(u[i].f, px, py, 6) || near(u[i].b, px, py, 6)) return i;
  return -1;
}
function onPlaneMove(e) {
  if (!S.on || e.buttons || !S.data || S.cur?.live) return;
  const i = hitSeed(e.offsetX, e.offsetY);
  S.other = i >= 0 && i !== S.cur.index ? i : -1;
  app.canvas.style.cursor = S.other >= 0 ? 'pointer' : '';
  let best = null, bd = 8;
  if (i === S.cur.index) for (const part of ['fwd', 'bwd']) {
    const P = S.data[part];
    for (let k = 0; k < P.t.length; k++) {
      const [sx, sy] = app.toS(P.x[k], P.y[k]), dd = Math.hypot(sx - e.offsetX, sy - e.offsetY);
      if (dd < bd) { bd = dd; best = { part, k, from: 'plane' }; }
    }
  }
  if (best || S.hover?.from === 'plane') { S.hover = best; readout(); draw(); }
  app.requestDraw();
}
function onPlaneLeave() {
  if (!S.on) return;
  S.other = -1; app.canvas.style.cursor = '';
  if (S.hover?.from === 'plane') { S.hover = null; readout(); draw(); }
  app.requestDraw();
}

function drawPlane(ctx, a, C) {
  if (!S.on || !S.data || !a.model) return;
  const d = S.data, toXY = part => { const out = new Float64Array(2 * part.t.length); for (let k = 0; k < part.t.length; k++) { out[2 * k] = part.x[k]; out[2 * k + 1] = part.y[k]; } return out; };
  if (!d.pf) { d.pf = toXY(d.fwd); d.pb = toXY(d.bwd); }
  // the shown trajectory under a wide translucent band
  if (!S.cur.live) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    drawPath(ctx, a, d.pf, 1, C.accent, 6, 0.22, 0); drawPath(ctx, a, d.pb, -1, C.accent, 6, 0.12, 0);
    ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
  }
  if (S.other >= 0 && a.an.user[S.other]) { const o = a.an.user[S.other]; drawPath(ctx, a, o.f, 1, C.muted, 5, 0.25, 0); drawPath(ctx, a, o.b, -1, C.muted, 5, 0.15, 0); }
  // the start (t = 0)
  const [sx, sy] = a.toS(...S.cur.seed);
  ctx.lineWidth = 1.5; ctx.strokeStyle = C.accent; ctx.fillStyle = C.canvas;
  ctx.beginPath(); ctx.arc(sx, sy, 4, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
  // the cursor's state
  const h = S.hover;
  if (h) {
    const P = d[h.part], [qx, qy] = a.toS(P.x[h.k], P.y[h.k]);
    ctx.fillStyle = C.accent; ctx.strokeStyle = C.canvas; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(qx, qy, 5, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
  }
}

function resize() {
  if (!cv) return;
  [W, H] = fitCanvas(cv, app.DPR);
  fitCanvas(cp, app.DPR);
  draw();
}

export default {
  id: 'ts',
  key: 't',
  label: 'x(t), y(t)',
  title: 'Time series of a trajectory: x(t), y(t), its period, a cursor linked to the plane (T)',
  help: 'time series of the last (or clicked) trajectory; wheel zooms t, drag pans, double-click fits',
  icon: '<svg viewBox="0 0 20 20"><path d="M2 3v14h16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M4 10c1.5-6 3-6 4.5 0s3 6 4.5 0 2.5-5 4-3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',

  mount(el, a, bar) {
    app = a;
    bar.innerHTML = `<label class="tscoord" hidden>show <select><option value="xy">x, y</option><option value="rt">r, θ</option></select></label>
      <button type="button" class="mini tsfit" title="Fit: the forward part, and the start of the backward part (double-click the plot)">fit</button>
      <button type="button" class="mini tsall" title="The whole time range computed, backward and forward">all</button>
      <span class="tsstatus"></span>`;
    ui = { coordWrap: bar.querySelector('.tscoord'), coord: bar.querySelector('select'), fit: bar.querySelector('.tsfit'), all: bar.querySelector('.tsall'), status: bar.querySelector('.tsstatus') };
    el.innerHTML = '<div class="tsinfo"></div>';
    ui.info = el.querySelector('.tsinfo');
    cv = document.createElement('canvas');
    cv.className = 'tsplot';
    cp = document.createElement('canvas');
    cp.className = 'tspoint';
    const box = document.createElement('div');
    box.className = 'tsbox';
    box.append(cv, cp);
    el.appendChild(box);
    c = cv.getContext('2d');
    ui.coord.addEventListener('change', () => { S.coord = ui.coord.value; S.hover = null; render(); app.saveURL(); });
    ui.fit.addEventListener('click', () => { S.tv = null; draw(); });
    ui.all.addEventListener('click', () => { if (S.data) { S.tv = fullRange(true); draw(); } });
    cv.addEventListener('dblclick', () => { S.tv = null; draw(); });
    cv.addEventListener('pointerdown', e => {
      if (!map) return;
      cv.setPointerCapture(e.pointerId);
      pan = { x: e.offsetX, t0: map.t0, t1: map.t1 };
    });
    cv.addEventListener('pointermove', onPlot);
    const endPan = () => { pan = null; };
    cv.addEventListener('pointerup', endPan);
    cv.addEventListener('pointercancel', endPan);
    cv.addEventListener('pointerleave', () => { if (pan) return; if (S.hover?.from === 'plot') { S.hover = null; readout(); draw(); app.requestDraw(); } });
    cv.addEventListener('wheel', e => {
      if (!map) return;
      e.preventDefault();
      const k = Math.exp(e.deltaY * (e.deltaMode ? 0.05 : 0.0015)), { t0, t1, L, R } = map;
      const ta = t0 + (e.offsetX - L) / (W - L - R) * (t1 - t0);
      S.tv = [ta - (ta - t0) * k, ta + (t1 - ta) * k];
      draw();
    }, { passive: false });
    a.canvas.addEventListener('pointermove', onPlaneMove);
    a.canvas.addEventListener('pointerleave', onPlaneLeave);
    traj.changed = () => { if (S.on) compute(); };
  },
  show() {
    S.on = true; S.key = '';
    traj.hit = hitSeed;
    ui.coord.value = S.coord;
    app.requestDraw(true);
  },
  hide() {
    S.on = false; clearTimeout(S.timer);
    traj.hit = null; S.hover = null; S.other = -1; app.canvas.style.cursor = '';
    app.requestDraw();
  },
  resize,
  analyzed() { if (S.on) compute(); },
  draw: drawPlane,
  clock,

  // URL "ts": open, then the selected seed's index (empty: the last one) and ":r" for r, θ
  save: () => S.on ? { ts: (traj.index ?? '') + (S.coord === 'rt' ? ':r' : '') } : null,
  load(q) {
    if (!q.has('ts')) return false;
    const [i, k] = q.get('ts').split(':');
    traj.index = i === '' || isNaN(+i) ? null : +i;
    S.coord = k === 'r' ? 'rt' : 'xy';
    return true;
  },
  // a preset may carry trajectories to start (p.seeds) and ask for this tab (p.tab === 'ts')
  preset(p, a) {
    traj.index = null; S.tv = null; S.tvNext = null; S.seedKey = '';
    if (p.tab === 'ts') {
      if (p.seeds) a.state.seeds = p.seeds.map(s => [...s]);
      if (p.tv) S.tvNext = [...p.tv];
      queueMicrotask(() => a.dock.open('ts'));
    }
  },
};
