// Dock tab "Averaging" (key A): first-order averaging for a weakly nonlinear oscillator ẍ + ω₀²x + h(x, ẋ) = 0
// (Strogatz 7.6), from averaging() in core.js: ṙ(r) with its roots, the frequency ω(r) = ω₀ + φ̇(r), and how small the
// perturbation is. Predictions are labelled as such and compared with the closed orbits the integration finds
// (limitCycles, or cycleThrough at a few amplitudes when ṙ ≡ 0), computed after the inputs have been still for a moment;
// until then the comparison is shown as pending. The predicted circles x² + (ẋ/ω₀)² = r² are drawn on the plane.
import { averaging, limitCycles, cycleThrough, fmt } from '../../core.js';
import { colors, plainSym } from '../plane.js';
import { MONO, SERIF, niceTicks, tickText, fitCanvas, padRange, strip, polyline } from './plot.js';

// how small |h| is against the linear terms (core's eps); averaging is first order, so only "small" is a prediction
// to lean on. Conservative thresholds.
const SMALL = 0.1, MODERATE = 0.3;
const sizeOf = e => !(e <= MODERATE) ? 'bad' : e <= SMALL * (1 + 1e-9) ? 'small' : 'moderate';
const SIZE_TEXT = {
  small: 'small',
  moderate: 'moderate: expect differences of this order',
  bad: 'not small: do not trust the prediction',
};

const A = { on: false, overlay: true, res: null, key: '', num: null, timer: 0, hoverR: null };
let app, cv, c, W = 0, H = 0, ui = {}, map = null;

const num = (v, d = 4) => isFinite(v) ? String(+v.toPrecision(d)).replace('-', '−') : String(v);
const pct = (a, b) => `${a - b >= 0 ? '+' : '−'}${num(Math.abs(a - b), 2)} (${num(100 * Math.abs(a - b) / Math.abs(b), 2)} %)`;
const vname = () => app.state.polar ? 'x' : plainSym(app.state.vars[0]);

function compute() {
  if (!A.on) return;
  if (!app.model || !app.an) { A.res = null; A.key = ''; render(); return; }
  const b = app.bounds();
  const key = [app.modelId, app.model.used.map(n => app.P[n]).join(','), b.x0, b.x1, b.y0, b.y1].join('|');
  if (key === A.key) { render(); return; }
  A.key = key;
  try { A.res = averaging(b); } catch (e) { console.error(e); A.res = { ok: false, reason: 'error', text: 'The averaging could not be computed for this system.' }; }
  A.num = A.res.ok ? 'pending' : null;
  clearTimeout(A.timer);
  if (A.res.ok) A.timer = setTimeout(() => numerical(key), 500);
  render();
}

// closed orbits found by integration, for comparison; off the interaction path
function numerical(key) {
  if (key !== A.key || !A.res || !A.res.ok || !app.an) return;
  const b = app.bounds(), res = A.res, out = { lc: null, freq: [] };
  try { out.lc = limitCycles(b, app.an.fps, app.an); } catch (e) { console.error(e); }
  if (res.neutral) {
    // ṙ ≡ 0: compare the frequency at a few amplitudes, along the orbit through (r, 0)
    const w0 = res.omega0, R = Math.min(b.x1, -b.x0, b.y1 / w0, -b.y0 / w0);
    if (R > 0) for (const f of [0.3, 0.6, 0.9]) {
      const r = +(f * R).toPrecision(2);
      let p = null;
      try { p = cycleThrough(r, 0, b); } catch (e) { console.error(e); }
      out.freq.push({ r, p, pred: omegaAt(r) });
    }
  }
  if (key !== A.key) return;
  A.num = out;
  render();
}

// ω₀ + φ̇ at r, interpolated in the curve (for the readout and the ṙ ≡ 0 table)
function omegaAt(r) {
  const cu = A.res.curve, n = cu.r.length;
  if (r <= cu.r[0]) return A.res.omega0 + cu.dphi[0];
  for (let k = 1; k < n; k++) if (cu.r[k] >= r) {
    const u = (r - cu.r[k - 1]) / (cu.r[k] - cu.r[k - 1]);
    return A.res.omega0 + cu.dphi[k - 1] + u * (cu.dphi[k] - cu.dphi[k - 1]);
  }
  return NaN;
}

// |h|/(linear terms) at r, from the nearest curve sample
function epsAt(r) {
  const cu = A.res.curve, n = cu.r.length;
  return cu.eps[Math.max(0, Math.min(n - 1, Math.round(r / cu.r[n - 1] * n) - 1))];
}

// the r below which the perturbation stays under a threshold (from the curve's samples)
function reach(thr) {
  const cu = A.res.curve;
  let r = 0;
  for (let k = 0; k < cu.r.length; k++) { if (!(cu.eps[k] <= thr * (1 + 1e-9))) break; r = cu.r[k]; }
  return r;
}

// ---------- text ----------

const LEAD = { form: 'Not of the form ẍ = F(x, ẋ).', 'not-centre': 'No linear centre at the origin.', 'not-equilibrium': 'The origin is not an equilibrium.', error: 'No result.' };

function info() {
  const res = A.res;
  if (!app.model) return '<p class="muted">No system.</p>';
  if (!res) return '<p class="muted">Pending…</p>';
  if (!res.ok) return `<p class="avrefuse"><b>${LEAD[res.reason] || 'Not applicable.'}</b> ${res.text}</p>
    <p class="muted">Averaging (Strogatz 7.6) is for ẍ + ω₀²x + h(x, ẋ) = 0 with h small: a linear centre at the origin, weakly perturbed. Type the equation as ẍ = … (2nd order), or as ẋ = y, ẏ = F(x, y).</p>`;
  const x = vname(), w0 = res.omega0;
  const out = [];
  out.push(`<p>Read as ${x}̈ + ω₀²${x} + h(${x}, ${x}̇) = 0 with <b>ω₀ = ${num(w0, 6)}</b> <span class="muted">(ω₀² = −∂F/∂${x} at the origin, ${res.how === 'symbolic' ? 'symbolic' : 'by finite differences'}); h is everything else.</span></p>`);
  // smallness, first: it decides how much the rest is worth
  const sm = [];
  if (res.roots.length) for (const q of res.roots) {
    const s = sizeOf(q.eps);
    sm.push(`<div class="avsize ${s}">At r = ${num(q.r)}: |h| ≤ <b>${num(q.eps, 2)}</b> × the linear terms — ${SIZE_TEXT[s]}.</div>`);
  } else {
    const rs = reach(SMALL), rm = reach(MODERATE), rmax = res.curve.r[res.curve.r.length - 1];
    const t = rs >= rmax ? `≤ ${SMALL} × the linear terms for every r in view (r ≤ ${num(rmax, 3)}) — small`
      : rm >= rmax ? `≤ ${SMALL} × the linear terms for r < ${num(rs, 3)}, ≤ ${MODERATE} up to r = ${num(rmax, 3)} (the view)`
        : rs > 0 ? `≤ ${SMALL} × the linear terms for r < ${num(rs, 3)}${rm > rs ? `, ≤ ${MODERATE} for r < ${num(rm, 3)}` : ''}; not small beyond`
          : rm > 0 ? `between ${SMALL} and ${MODERATE} × the linear terms for r < ${num(rm, 3)}; not small beyond`
            : `more than ${MODERATE} × the linear terms at every r in view — not small: do not trust the prediction`;
    sm.push(`<div class="avsize ${rs >= rmax ? 'small' : rs > 0 || rm > 0 ? 'moderate' : 'bad'}">|h| ${t}.</div>`);
  }
  out.push(`<div class="avsizes">${sm.join('')}</div>`);
  out.push('<p class="muted">Averaging is first order in h: what follows are predictions, only as good as h is small (shaded on the plot where it is not).</p>');
  // the prediction
  const cu = res.curve, d0 = cu.dr[0];
  if (res.neutral) {
    out.push(`<p><b>ṙ ≡ 0: every amplitude persists at first order</b> (no isolated cycle is predicted). The frequency depends on the amplitude: ω(r) = ω₀ + φ̇(r), plotted below.</p>`);
  } else {
    const origin = Math.abs(d0) > 0 ? (d0 > 0 ? 'r = 0: ṙ > 0 just above it, so small oscillations grow (first order).' : 'r = 0: ṙ < 0 just above it, so small oscillations decay (first order).') : '';
    if (!res.roots.length) out.push(`<p><b>No root of ṙ with r > 0 in view.</b> ${origin} No cycle is predicted in the view.</p>`);
    else out.push(`<p class="muted">${origin}</p>`);
  }
  // per root: prediction, then the numerical cycle next to it
  const nm = A.num, lc = nm && nm !== 'pending' ? nm.lc : null, used = new Set();
  for (const q of res.roots) {
    const s = sizeOf(q.eps);
    let numHtml;
    if (nm === 'pending') numHtml = '<span class="muted">numerically: computing…</span>';
    else if (!lc) numHtml = '<span class="muted">numerically: no result</span>';
    else if (lc.status === 'skipped') numHtml = `<span class="muted">numerically: ${lc.text}</span>`;
    else {
      let best = null, bd = Infinity;
      for (const cy of lc.cycles) { const amp = (cy.x[1] - cy.x[0]) / 2, dd = Math.abs(amp - q.r); if (dd < bd) { bd = dd; best = cy; } }
      if (best && bd <= 0.5 * q.r) {
        used.add(best);
        const amp = (best.x[1] - best.x[0]) / 2;
        numHtml = `numerically: a ${best.stability === 'undecided' ? 'closed orbit (stability undecided)' : best.stability + ' limit cycle'}, amplitude ${num(amp)} <span class="muted">(half its ${vname()}-range)</span>, T = ${num(best.period, 5)}.
          <span class="muted">Differences: amplitude ${pct(amp, q.r)}, T ${pct(best.period, q.period)}.</span>`;
      } else numHtml = '<span class="muted">numerically: not found near this amplitude in this window</span>';
    }
    out.push(`<div class="avroot${s === 'bad' ? ' grey' : ''}">
      <div><span class="avdot ${q.stable ? 'st' : 'un'}"></span><b>r ≈ ${num(q.r)}</b>, ${q.stable ? 'stable' : 'unstable'}; ω ≈ ${num(q.omega, 5)}, T ≈ ${num(q.period, 5)} <span class="muted">— first-order prediction${s === 'bad' ? ', not to be trusted here' : ''}</span></div>
      <div>${numHtml}</div></div>`);
  }
  if (lc && lc.status === 'searched') {
    const extra = lc.cycles.filter(cy => !used.has(cy));
    if (extra.length) out.push(`<p class="muted">Found numerically but not predicted: ${extra.map(cy => `${cy.stability} cycle of amplitude ${num((cy.x[1] - cy.x[0]) / 2)}, T = ${num(cy.period, 5)}`).join('; ')}.</p>`);
    if (!res.roots.length && !res.neutral) out.push(`<p class="muted">Numerically: ${lc.text}</p>`);
  } else if (lc && !res.roots.length) out.push(`<p class="muted">Numerically: ${lc.text}</p>`);
  else if (nm === 'pending' && !res.roots.length) out.push('<p class="muted">Numerically: computing…</p>');
  if (res.neutral && nm && nm !== 'pending') {
    if (nm.freq.length) out.push(`<div class="avroot"><div><b>Frequency against amplitude</b></div>${nm.freq.map(({ r, p, pred }) => {
      const cy = p && p.cycle;
      if (!cy) return `<div>r = ${num(r)}: predicted ω ≈ ${num(pred, 5)}; <span class="muted">numerically no period (${p ? p.text : 'no result'})</span></div>`;
      const w = 2 * Math.PI / cy.period, e = epsAt(r), sz = sizeOf(e);
      return `<div${sz === 'bad' ? ' class="grey"' : ''}>r = ${num(r)}: predicted ω ≈ ${num(pred, 5)}; numerically ω = ${num(w, 5)} <span class="muted">(orbit through (${num(r)}, 0), ${cy.stability}; difference ${pct(w, pred)}; |h| ≤ ${num(e, 2)} × linear there, ${sz === 'bad' ? 'not small' : sz})</span></div>`;
    }).join('')}</div>`);
  }
  return out.join('');
}

let lastInfo = '';
function render() {
  const html = info();
  if (html !== lastInfo) ui.info.innerHTML = lastInfo = html;
  readout();
  draw();
  app.requestDraw();
}

function readout() {
  const r = A.hoverR, res = A.res;
  if (r == null || !res || !res.ok) { ui.status.textContent = ''; return; }
  const cu = res.curve, k = Math.max(0, Math.min(cu.r.length - 1, Math.round(r / cu.r[cu.r.length - 1] * cu.r.length) - 1));
  ui.status.textContent = `r = ${num(cu.r[k])}   ṙ = ${fmt(cu.dr[k]).replace("-", "−")}   ω = ${num(res.omega0 + cu.dphi[k], 5)}   |h|/lin = ${num(cu.eps[k], 2)}`;
}

// ---------- the plot: ṙ(r) above, ω(r) below ----------

function draw() {
  if (!A.on || !W || !H) return;
  const C = colors(), DPR = app.DPR, res = A.res;
  c.setTransform(DPR, 0, 0, DPR, 0, 0);
  c.fillStyle = C.canvas; c.fillRect(0, 0, W, H);
  map = null;
  if (!res || !res.ok) return;
  const cu = res.curve, n = cu.r.length, rmax = cu.r[n - 1];
  const L = 58, R = 12, T = 8, B = 22, gap = 10, h1 = Math.max(30, (H - T - B - gap) * 0.62), h2 = Math.max(20, H - T - B - gap - h1);
  const X = r => L + r / rmax * (W - L - R);
  const top = { x: L, y: T, w: W - L - R, h: h1 }, bot = { x: L, y: T + h1 + gap, w: W - L - R, h: h2 };
  map = { X, L, R, rmax };
  // value ranges: around the roots when there are any (ṙ grows fast past them), else the whole curve
  const rLim = res.roots.length ? Math.min(rmax, 1.6 * res.roots[res.roots.length - 1].r) : rmax;
  let lo = 0, hi = 0, wlo = res.omega0, whi = res.omega0;
  for (let k = 0; k < n; k++) if (cu.r[k] <= rLim) {
    if (isFinite(cu.dr[k])) { lo = Math.min(lo, cu.dr[k]); hi = Math.max(hi, cu.dr[k]); }
    const w = res.omega0 + cu.dphi[k];
    if (isFinite(w)) { wlo = Math.min(wlo, w); whi = Math.max(whi, w); }
  }
  const flat = res.neutral || !(hi - lo > 0);
  const [ylo, yhi] = flat ? [-1, 1] : padRange([lo, hi]);
  const [wl, wh] = padRange([wlo, whi]);
  for (const [box] of [[top], [bot]]) {
    // where the perturbation is not small: shaded, darker where it is not to be trusted
    // runs of equal size drawn as one rectangle each (no seams between samples)
    c.fillStyle = C.muted;
    for (let k = 0; k < n;) {
      const s = sizeOf(cu.eps[k]);
      let j = k;
      while (j + 1 < n && sizeOf(cu.eps[j + 1]) === s) j++;
      if (s !== 'small') {
        const a = k ? X((cu.r[k - 1] + cu.r[k]) / 2) : L, e = j < n - 1 ? X((cu.r[j] + cu.r[j + 1]) / 2) : W - R;
        c.globalAlpha = s === 'bad' ? 0.16 : 0.07;
        c.fillRect(a, box.y, e - a, box.h);
      }
      k = j + 1;
    }
    c.globalAlpha = 1;
  }
  const Y1 = flat ? (v => top.y + (yhi - v) / (yhi - ylo) * top.h) : strip(c, C, top, ylo, yhi, Math.max(2, Math.floor(h1 / 30)));
  if (flat) { c.strokeStyle = C.axis; c.strokeRect(top.x + .5, top.y + .5, top.w - 1, top.h - 1); }
  const Y2 = strip(c, C, bot, wl, wh, Math.max(1, Math.floor(h2 / 26)));
  c.save(); c.beginPath(); c.rect(top.x, top.y, top.w, top.h); c.clip();
  c.strokeStyle = C.axis; c.beginPath(); c.moveTo(L, Math.round(Y1(0)) + .5); c.lineTo(W - R, Math.round(Y1(0)) + .5); c.stroke();
  c.strokeStyle = C.traj; c.lineWidth = 1.8;
  polyline(c, cu.r, flat ? cu.dr.map(() => 0) : cu.dr, X, Y1);
  c.restore();
  c.save(); c.beginPath(); c.rect(bot.x, bot.y, bot.w, bot.h); c.clip();
  c.strokeStyle = C.axis; c.setLineDash([4, 3]); c.beginPath(); c.moveTo(L, Y2(res.omega0)); c.lineTo(W - R, Y2(res.omega0)); c.stroke(); c.setLineDash([]);
  c.strokeStyle = C.traj; c.lineWidth = 1.6;
  polyline(c, cu.r, cu.dphi.map(v => res.omega0 + v), X, Y2);
  c.restore();
  // labels
  c.font = SERIF; c.fillStyle = C.ink; c.textAlign = 'left';
  c.fillText('ṙ', top.x + 12, top.y + 15);
  c.font = MONO; c.fillStyle = C.muted; c.fillText('(ω₀ dashed)', bot.x + 26, bot.y + 14);
  c.fillText('ω', bot.x + 12, bot.y + 15);
  c.font = MONO; c.fillStyle = C.muted; c.textAlign = 'right';
  if (W > 460) c.fillText('first-order prediction', W - R - 6, top.y + 13);
  if (flat && res.neutral) { c.textAlign = 'center'; c.fillStyle = C.ink; c.fillText('ṙ ≡ 0: every amplitude persists (first order)', (L + W - R) / 2, Y1(0) - 8); }
  // r axis
  const yb = bot.y + bot.h;
  c.font = MONO; c.fillStyle = C.muted; c.textAlign = 'center';
  for (const v of niceTicks(0, rmax, Math.max(2, Math.floor((W - L - R) / 70)))) {
    const px = X(v);
    if (px > W - R - 16) continue;   // leave room for the axis name
    c.strokeStyle = C.axis; c.beginPath(); c.moveTo(Math.round(px) + .5, yb); c.lineTo(Math.round(px) + .5, yb + 4); c.stroke();
    c.fillText(tickText(v), px, yb + 15);
  }
  c.font = SERIF; c.fillStyle = C.ink; c.textAlign = 'right'; c.fillText('r', W - R, yb + 16);
  // roots: stable filled, unstable hollow; the origin from the sign of ṙ just above it
  const mark = (px, py, stable, col) => {
    c.lineWidth = 2; c.strokeStyle = col; c.fillStyle = stable ? col : C.canvas;
    c.beginPath(); c.arc(px, py, 4.5, 0, 2 * Math.PI); c.fill(); c.stroke();
  };
  if (!res.neutral && cu.dr[0] !== 0) mark(L, Y1(0), cu.dr[0] < 0, C.ink);
  for (const q of res.roots) {
    const px = X(q.r), col = sizeOf(q.eps) === 'bad' ? C.muted : C.accent;
    c.strokeStyle = col; c.globalAlpha = 0.5; c.setLineDash([2, 3]); c.lineWidth = 1;
    c.beginPath(); c.moveTo(px, Y1(0)); c.lineTo(px, Y2(q.omega)); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
    mark(px, Y1(0), q.stable, col);
    mark(px, Y2(q.omega), q.stable, col);
    c.font = MONO; c.fillStyle = col; c.textAlign = px > W - 120 ? 'right' : 'left';
    const dx = px > W - 120 ? -8 : 8;
    c.fillText(`r ≈ ${num(q.r, 3)}`, px + dx, Y1(0) - 8);
    c.fillText(`ω ≈ ${num(q.omega, 4)}, T ≈ ${num(q.period, 4)}`, px + dx, Math.max(bot.y + 12, Y2(q.omega) - 7));
  }
  // hover
  if (A.hoverR != null) {
    const px = X(A.hoverR);
    c.strokeStyle = C.accent; c.lineWidth = 1; c.globalAlpha = 0.7;
    c.beginPath(); c.moveTo(Math.round(px) + .5, T); c.lineTo(Math.round(px) + .5, yb); c.stroke(); c.globalAlpha = 1;
  }
}

function onPlot(e) {
  if (!map) return;
  const r = (e.offsetX - map.L) / (W - map.L - map.R) * map.rmax;
  A.hoverR = r > 0 && r <= map.rmax ? r : null;
  readout(); draw(); app.requestDraw();
}

// ---------- on the plane: the predicted circles x² + (ẋ/ω₀)² = r² ----------

function ellipse(ctx, a, r, w0) {
  ctx.beginPath();
  for (let k = 0; k <= 128; k++) {
    const th = 2 * Math.PI * k / 128, [px, py] = a.toS(r * Math.cos(th), -w0 * r * Math.sin(th));
    if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.stroke();
}
function drawPlane(ctx, a, C) {
  const res = A.res;
  if (!A.on || !res || !res.ok || !a.model) return;
  if (A.overlay) for (const q of res.roots) {
    const bad = sizeOf(q.eps) === 'bad';
    ctx.strokeStyle = bad ? C.muted : C.accent; ctx.lineWidth = 1.5; ctx.globalAlpha = bad ? 0.5 : 0.75;
    ctx.setLineDash(q.stable ? [7, 5] : [2, 4]);
    ellipse(ctx, a, q.r, res.omega0);
    ctx.setLineDash([]);
    const [px, py] = a.toS(q.r * Math.SQRT1_2, res.omega0 * q.r * Math.SQRT1_2);
    ctx.font = MONO; ctx.fillStyle = ctx.strokeStyle; ctx.textAlign = 'left';
    ctx.fillText(`averaging r ≈ ${num(q.r, 3)}`, px + 6, py - 6);
    ctx.globalAlpha = 1;
  }
  if (A.hoverR != null) {
    ctx.strokeStyle = C.accent; ctx.lineWidth = 1; ctx.globalAlpha = 0.45; ctx.setLineDash([1, 3]);
    ellipse(ctx, a, A.hoverR, res.omega0);
    ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
}

function resize() {
  if (!cv) return;
  [W, H] = fitCanvas(cv, app.DPR);
  draw();
}

export default {
  id: 'av',
  key: 'a',
  label: 'Averaging',
  title: 'Averaging (Strogatz 7.6): first-order amplitude and frequency of a weakly nonlinear oscillator, compared with the numerical cycles (A)',
  help: 'first-order averaging for ẍ + ω₀²x + h(x, ẋ) = 0, compared with the cycles found numerically',
  icon: '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 2.2"/><path d="M10 10h6.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',

  mount(el, a, bar) {
    app = a;
    bar.innerHTML = `<label title="Draw the predicted circles x² + (ẋ/ω₀)² = r² on the plane"><input type="checkbox" checked> circles on the plane</label><span class="tsstatus"></span>`;
    ui = { overlay: bar.querySelector('input'), status: bar.querySelector('.tsstatus') };
    el.classList.add('avpane');
    cv = document.createElement('canvas');
    cv.className = 'avplot';
    el.appendChild(cv);
    ui.info = document.createElement('div');
    ui.info.className = 'avinfo';
    el.appendChild(ui.info);
    c = cv.getContext('2d');
    ui.overlay.addEventListener('change', () => { A.overlay = ui.overlay.checked; app.requestDraw(); app.saveURL(); });
    cv.addEventListener('pointermove', onPlot);
    cv.addEventListener('pointerdown', onPlot);
    cv.addEventListener('pointerleave', () => { A.hoverR = null; readout(); draw(); app.requestDraw(); });
  },
  show() { A.on = true; A.key = ''; ui.overlay.checked = A.overlay; app.requestDraw(true); },
  hide() { A.on = false; clearTimeout(A.timer); A.hoverR = null; app.requestDraw(); },
  resize,
  analyzed() { if (A.on) compute(); },
  draw: drawPlane,

  // URL "av": open; "0" when the circles are off
  save: () => A.on ? { av: A.overlay ? '1' : '0' } : null,
  load(q) {
    if (!q.has('av')) return false;
    A.overlay = q.get('av') !== '0';
    return true;
  },
  preset(p, a) { if (p.tab === 'av') { A.overlay = true; queueMicrotask(() => a.dock.open('av')); } },
};
