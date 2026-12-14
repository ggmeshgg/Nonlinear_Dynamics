// Dock tab "Bifurcation" (key B). The sweep itself is bifSweep in core.js, over the slider range and
// the current view; here it runs in slices of ~14 ms so the page stays responsive, and the result is drawn.
import { bifSweep, project, fmt } from '../../core.js';
import { colors, drawFP, plainSym } from '../plane.js';

const bif = { on: false, param: null, coord: 'x', cycles: true, data: null, job: 0, key: '', timer: 0, map: null, marks: [], names: '' };
let cv, bctx, BW = 0, BH = 0, app, ui = {};

const coordOf = (x, y) => project(bif.coord, x, y);
const MARK_INFO = { H: 'Hopf: τ crosses 0 with Δ > 0', BP: 'branch point: Δ crosses 0 (transcritical / pitchfork)', F: 'fold: a branch ends (saddle-node)' };

function syncControls() {
  const names = app.model ? app.model.used.slice().sort() : [];
  bif.names = names.join(',') + '|' + app.state.vars.join(',');
  if (!names.length) return;
  if (!names.includes(bif.param)) bif.param = names.includes('mu') ? 'mu' : names[0];
  ui.p.innerHTML = names.map(n => `<option value="${n}"${n === bif.param ? ' selected' : ''}>${plainSym(n)}</option>`).join('');
  const [a, b] = app.state.vars.map(plainSym);
  ui.c.options[0].text = a; ui.c.options[1].text = b;
  ui.c.options[2].text = `r = √(${a}²+${b}²)`;
  ui.c.value = bif.coord;
  ui.cyc.checked = bif.cycles;
}

function maybeStart() {
  const p = app.state.params[bif.param];
  if (!p) return;
  const b = app.bounds(), P = app.P;
  const others = app.model.used.filter(n => n !== bif.param).map(n => `${n}=${P[n]}`).join(',');
  const key = [app.modelId, bif.param, p.min, p.max, bif.coord, bif.cycles, others, b.x0, b.x1, b.y0, b.y1].join('|');
  if (key === bif.key) return;
  bif.key = key;
  clearTimeout(bif.timer);
  bif.timer = setTimeout(start, 200);
}

function start() {
  if (!bif.on || !app.model || !app.state.params[bif.param]) return;
  const job = ++bif.job, name = bif.param, { min, max } = app.state.params[name];
  if (!(max > min)) return;
  const N = 241, sw = bifSweep(name, min, max, app.bounds(), { N, coord: bif.coord, cycles: bif.cycles, conservative: app.conservative() });
  bif.data = sw.d;
  let i = 0;
  const step = () => {
    if (job !== bif.job) return;
    const t0 = performance.now();
    while (i < N && performance.now() - t0 < 14) sw.sample(i++);
    ui.status.textContent = i < N ? `computing ${Math.round(100 * i / N)}%` : '';
    if (i >= N) sw.finish();
    draw();
    if (i < N) setTimeout(step, 0);
  };
  step();
}

function niceTicks(lo, hi, n) {
  const raw = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 5, 10].map(m => m * mag).find(s => s >= raw);
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-12; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}

function draw() {
  if (!bif.on || !BW || !BH) return;
  const C = colors(), c = bctx, d = bif.data, DPR = app.DPR, { state, an } = app;
  c.setTransform(DPR, 0, 0, DPR, 0, 0);
  c.fillStyle = C.canvas; c.fillRect(0, 0, BW, BH);
  ui.legend.innerHTML = `<span><i style="border-color:${C['fp-stable']}"></i>stable</span><span><i style="border-color:${C['fp-unstable']};border-top-style:dashed"></i>unstable</span><span><i style="border-color:${C['fp-saddle']};border-top-style:dotted"></i>saddle</span>` +
    (bif.cycles ? (d && d.conservative ? `<span title="div f = 0 or E is conserved: closed orbits come in families and are not limit cycles">no limit cycles: conservative system</span>` : `<span style="color:${C.energy}">● cycle max/min</span>`) : '');
  if (!d || d.name !== bif.param) return;
  const L = 52, Rm = 14, T = 12, B = 28;
  let lo = Infinity, hi = -Infinity;
  for (const arr of d.fps) if (arr) for (const q of arr) { const v = coordOf(q.x, q.y); lo = Math.min(lo, v); hi = Math.max(hi, v); }
  for (const arr of d.cyc) if (arr) for (const cy of arr) { lo = Math.min(lo, cy.lo); hi = Math.max(hi, cy.hi); }
  if (!isFinite(lo)) { lo = -1; hi = 1; }
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const pad = 0.08 * (hi - lo); lo -= pad; hi += pad;
  const X = mu => L + (mu - d.min) / (d.max - d.min) * (BW - L - Rm);
  const Y = v => T + (hi - v) / (hi - lo) * (BH - T - B);
  bif.map = { X, Y, L, Rm, d };
  // axes and ticks
  c.font = '11px ui-monospace, "SF Mono", Menlo, Consolas, monospace';
  c.strokeStyle = C.grid; c.lineWidth = 1; c.fillStyle = C.muted;
  c.textAlign = 'center';
  for (const v of niceTicks(d.min, d.max, 8)) { const px = Math.round(X(v)) + .5; c.beginPath(); c.moveTo(px, T); c.lineTo(px, BH - B); c.stroke(); c.fillText(+v.toPrecision(3), px, BH - B + 14); }
  c.textAlign = 'right';
  for (const v of niceTicks(lo, hi, 5)) { const py = Math.round(Y(v)) + .5; c.beginPath(); c.moveTo(L, py); c.lineTo(BW - Rm, py); c.stroke(); c.fillText(+v.toPrecision(3), L - 6, py + 4); }
  c.strokeStyle = C.axis;
  if (lo < 0 && hi > 0) { c.beginPath(); c.moveTo(L, Math.round(Y(0)) + .5); c.lineTo(BW - Rm, Math.round(Y(0)) + .5); c.stroke(); }
  c.strokeRect(L + .5, T + .5, BW - L - Rm, BH - T - B);
  c.font = 'italic 14px "Times New Roman", serif'; c.fillStyle = C.ink;
  c.textAlign = 'right'; c.fillText(plainSym(d.name), BW - Rm, BH - 4);
  c.textAlign = 'left'; c.fillText(bif.coord === 'r' ? 'r' : plainSym(state.vars[bif.coord === 'x' ? 0 : 1]), 6, T + 12);
  // fixed-point branches
  c.save();
  c.beginPath(); c.rect(L, T, BW - L - Rm, BH - T - B); c.clip();
  const styles = {
    stable: [C['fp-stable'], 2.4, []], unstable: [C['fp-unstable'], 1.6, [6, 4]],
    saddle: [C['fp-saddle'], 1.6, [2, 3]], center: [C['fp-center'], 1.6, [6, 4]], degen: [C['fp-degen'], 1.4, [2, 3]],
  };
  if (d.segs) {
    for (const [stab, [col, w, dash]] of Object.entries(styles)) {
      // chain segments into one polyline per branch so dash patterns run continuously
      const chains = [], tail = new Map();
      for (const s of d.segs) if (s.q.stab === stab) {
        let ch = tail.get(s.p);
        if (!ch) { ch = [[X(d.mus[s.i - 1]), Y(coordOf(s.p.x, s.p.y))]]; chains.push(ch); }
        tail.delete(s.p);
        ch.push([X(d.mus[s.i]), Y(coordOf(s.q.x, s.q.y))]);
        tail.set(s.q, ch);
      }
      c.strokeStyle = col; c.lineWidth = w; c.setLineDash(dash); c.beginPath();
      for (const ch of chains) ch.forEach(([px, py], k) => k ? c.lineTo(px, py) : c.moveTo(px, py));
      c.stroke();
    }
    c.setLineDash([]);
  } else {
    d.fps.forEach((arr, i) => arr && arr.forEach(q => { c.fillStyle = styles[q.stab][0]; c.fillRect(X(d.mus[i]) - 1, Y(coordOf(q.x, q.y)) - 1, 2, 2); }));
  }
  // limit cycles
  c.lineWidth = 1.2;
  d.cyc.forEach((arr, i) => arr && arr.forEach(cy => {
    for (const v of cy.lo === cy.hi ? [cy.lo] : [cy.lo, cy.hi]) {
      c.beginPath(); c.arc(X(d.mus[i]), Y(v), 2, 0, 2 * Math.PI);
      if (cy.stable) { c.fillStyle = C.energy; c.fill(); } else { c.strokeStyle = C.energy; c.stroke(); }
    }
  }));
  c.restore();
  // bifurcation markers (deduplicated on screen, H and BP before F)
  const placed = [];
  bif.marks = [];
  for (const m of [...(d.marks || [])].sort((a, b) => (a.kind === 'F') - (b.kind === 'F'))) {
    const px = X(m.mu), py = Y(m.c);
    if (placed.some(([qx, qy]) => Math.hypot(qx - px, qy - py) < 14)) continue;
    placed.push([px, py]); bif.marks.push({ ...m, px, py });
    c.fillStyle = C.canvas; c.strokeStyle = C.ink; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(px, py - 5); c.lineTo(px + 5, py); c.lineTo(px, py + 5); c.lineTo(px - 5, py); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = C.ink; c.font = '600 11px system-ui, sans-serif'; c.textAlign = 'left';
    c.fillText(m.kind, px + 7, py - 6);
  }
  // current parameter value and its fixed points
  const v = state.params[d.name] ? state.params[d.name].v : NaN;
  if (v >= d.min && v <= d.max) {
    const px = X(v);
    c.strokeStyle = C.accent || C.ink; c.globalAlpha = 0.6; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(px, T); c.lineTo(px, BH - B); c.stroke(); c.globalAlpha = 1;
    if (an && an.fps) for (const q of an.fps) { const py = Y(coordOf(q.x, q.y)); if (py > T && py < BH - B) drawFP(c, px, py, q, C, 4.5); }
  }
}

// hovering names the parameter value or the marker; dragging sets the parameter
function onPointer(e) {
  const m = bif.map;
  if (!m || !bif.data) return;
  const d = m.d, mu = d.min + (e.offsetX - m.L) / (BW - m.L - m.Rm) * (d.max - d.min);
  const near = (bif.marks || []).find(k => Math.hypot(k.px - e.offsetX, k.py - e.offsetY) < 9);
  ui.status.textContent = near ? `${near.kind} at ${plainSym(d.name)} ≈ ${fmt(near.mu)}: ${MARK_INFO[near.kind]}` : `${plainSym(d.name)} = ${fmt(mu)}`;
  if (!(e.buttons & 1)) return;
  app.setParam(d.name, +Math.min(d.max, Math.max(d.min, mu)).toPrecision(5));
}

export default {
  id: 'bif',
  key: 'b',
  label: 'Bifurcation',
  title: 'Bifurcation diagram: sweep a parameter for fixed-point branches, limit cycles and bifurcation points (B)',
  help: 'bifurcation diagram; dragging in it sets the parameter',
  icon: '<svg viewBox="0 0 20 20"><path d="M2 10h7c3 0 4-5 9-6M9 10c3 0 4 5 9 6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M9 10h9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2 2"/></svg>',

  mount(el, a, bar) {
    app = a;
    bar.innerHTML = `<label>sweep <select></select></label>
      <label>plot <select><option value="x">x</option><option value="y">y</option><option value="r">r = √(x²+y²)</option></select></label>
      <label><input type="checkbox" checked> limit cycles</label>
      <span class="bifstatus"></span><span class="sp"></span><span class="biflegend"></span>`;
    const [p, c] = bar.querySelectorAll('select');
    ui = { p, c, cyc: bar.querySelector('input'), status: bar.querySelector('.bifstatus'), legend: bar.querySelector('.biflegend') };
    cv = document.createElement('canvas');
    cv.className = 'bif';
    el.appendChild(cv);
    bctx = cv.getContext('2d');
    p.addEventListener('change', () => { bif.param = p.value; app.requestDraw(true); });
    c.addEventListener('change', () => { bif.coord = c.value; bif.key = ''; app.requestDraw(true); });
    ui.cyc.addEventListener('change', () => { bif.cycles = ui.cyc.checked; app.requestDraw(true); });
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); onPointer(e); });
    cv.addEventListener('pointermove', onPointer);
    cv.addEventListener('pointerleave', () => { if (bif.data && bif.data.done) ui.status.textContent = ''; });
  },
  // a sweep needs a parameter
  available: a => !!(a.model && a.model.used.length),
  show() { bif.on = true; syncControls(); bif.key = ''; },
  hide() { bif.on = false; clearTimeout(bif.timer); bif.job++; },
  resize() {
    const r = cv.getBoundingClientRect();
    BW = r.width; BH = r.height;
    cv.width = Math.round(BW * app.DPR); cv.height = Math.round(BH * app.DPR);
    draw();
  },
  analyzed() {
    if (!bif.on || !app.model) return;
    if (bif.names !== app.model.used.slice().sort().join(',') + '|' + app.state.vars.join(',')) syncControls();
    maybeStart();
    if (app.an) draw();
  },

  save: () => bif.on ? { bif: `${bif.param}:${bif.coord}` } : null,
  // an open diagram in the URL opens the dock
  load(q) {
    if (!q.has('bif')) return false;
    const [bp, bc] = q.get('bif').split(':');
    bif.param = bp; bif.coord = bc || 'x';
    return true;
  },
  preset(p) { if (p.bif) bif.param = p.bif; bif.coord = p.polar ? 'r' : 'x'; },
};
