// Phase Plane Lab interface: state, rebuild and analysis, the draw loop, pointer and keys, boot.
// The mathematics is in ../core.js. Pointer tools, dock tabs and overlay layers are plain objects in
// their own files, registered in the three lists below; README.md ("UI code") describes the contract.
import { MathfieldElement } from 'https://cdn.jsdelivr.net/npm/mathlive@0.111.1/mathlive.min.mjs';
import {
  P, use, symTex, symHtml, compileLatex, buildModel, fmt,
  fx, gy, trajectory, sampleGrid, contour, interpGrid, hamiltonianGrid,
  detectStructure, equilibria, buildCRN,
} from '../core.js';
import { colors, drawGrid, drawPath, drawFP } from './plane.js';
import { PRESETS, applyPreset, encodeState, decodeState } from './state-url.js';
import { mountSidebar, fmtEigs, fmtXY } from './sidebar.js';
import { mountClosedOrbits } from './closed-orbits.js';
import { mountTD } from './td.js';
import { mountAnim, MAX_STEPS } from './anim.js';
import { mountDock } from './dock.js';
import { mountToolbar, mountLayers, closePopovers } from './toolbar.js';
import LAYERS from './layers.js';
import trajectoryTool from './tools/trajectory.js';
import regionTool, { fitAction } from './tools/region.js';
import bifurcationTab from './tabs/bifurcation.js';
import seriesTab from './tabs/series.js';
import averagingTab from './tabs/averaging.js';

// ---------- registration: a new tool, tab or layer is one import and one entry here ----------

const TOOLS = [trajectoryTool, regionTool];   // the first is the default, and Esc returns to it
const ACTIONS = [fitAction];                    // one press each, next to the tools
const TABS = [bifurcationTab, seriesTab, averagingTab];
// LAYERS (ui/layers.js) is in drawing order; push a new layer there or here

MathfieldElement.fontsDirectory = 'https://cdn.jsdelivr.net/npm/mathlive@0.111.1/fonts/';
MathfieldElement.soundsDirectory = null;
const $ = id => document.getElementById(id);

// ---------- state ----------

const state = {
  f: '', g: '', E: '', B: '', vars: ['x', 'y'], so: false, polar: false,   // B: Dulac multiplier (LaTeX)
  params: {},          // name → {v, min, max}
  seeds: [],           // user trajectories [x, y]
};
const view = { cx: 0, cy: 0, s: 0.01 };   // s = world units per CSS px; mutated in place, never replaced
let model = null;                          // { f, g, E, used: [names], ... }; core.js holds it too, via use()
let an = null;                             // the analysis of model in the current view
let modelId = 0;
let multB = null;                          // B compiled (compileLatex), null when empty, undefined when it does not parse
let tool = TOOLS[0];
let dirtyModel = true, frame = 0;   // a new analysis is due; the pending animation frame
const pointers = new Map();
let drag = null;                    // { mode: 'pan' | 'pinch' | 'tool', ... }

const cv = $('plot'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;

const toS = (x, y) => [(x - view.cx) / view.s + W / 2, H / 2 - (y - view.cy) / view.s];
const toW = (px, py) => [view.cx + (px - W / 2) * view.s, view.cy - (py - H / 2) * view.s];
const bounds = () => ({ x0: view.cx - W / 2 * view.s, x1: view.cx + W / 2 * view.s, y0: view.cy - H / 2 * view.s, y1: view.cy + H / 2 * view.s });
const setRadius = (cx, cy, r) => { Object.assign(view, { cx, cy, s: r / (Math.min(W, H) / 2) }); };
const radius = () => view.s * Math.min(W, H) / 2;
// fn sampled every `step` CSS px over the view
const viewGrid = (fn, step) => sampleGrid(fn, bounds(), Math.ceil(W / step) + 1, Math.ceil(H / step) + 1);

const conservative = () => !!(an && (an.hamiltonian || (an.E && an.E.conserved)));
// on-screen trajectories: steps of a few pixels, symplectic when Hamiltonian
const integrate = (x, y, dir, maxSteps, times = null) =>
  trajectory(x, y, dir, maxSteps, bounds(), view.s, { closed: conservative(), symplectic: !!(an && an.hamiltonian), times });
// the fixed point whose marker is under screen point (px, py), if any
const fpAt = (px, py) => an && an.fps.find(p => { const [sx, sy] = toS(p.x, p.y); return Math.hypot(sx - px, sy - py) < 10; });
const layerOn = id => LAYERS.find(l => l.id === id).enabled;

// The one object every tool, tab and layer receives. Read-only views of the live variables are getters.
const app = {
  state, P, view,
  get model() { return model; }, get an() { return an; }, get modelId() { return modelId; }, get B() { return multB; },
  get W() { return W; }, get H() { return H; }, get DPR() { return DPR; },
  canvas: cv, ctx,
  toS, toW, bounds, radius, setRadius,
  toolbarBox: () => {   // the part of the plot the toolbar covers, in plot pixels
    const p = cv.getBoundingClientRect(), r = $('toolbar').getBoundingClientRect();
    return { left: r.left - p.left, right: r.right - p.left, bottom: r.bottom - p.top };
  },
  integrate, conservative, fpAt,
  requestDraw, saveURL, toast, setParam,
  tools: TOOLS, actions: ACTIONS, tabs: TABS, layers: LAYERS,
  get tool() { return tool; }, setTool, toggleLayer,
  dock: null,
  dockChanged() { toolbar.refresh(); requestDraw(true); },
  toolbarChanged() { toolbar.refresh(); },   // a tool changed its own sub-selector state
};

// ---------- equations ----------

// fields are created here so the fonts path above is set before MathLive renders anything
for (const id of ['mf', 'mg', 'mE', 'mB']) {
  const slot = $(id), m = new MathfieldElement();
  m.id = id;
  if (slot.dataset.placeholder) m.placeholder = slot.dataset.placeholder;
  slot.replaceWith(m);
}
const mf = $('mf'), mg = $('mg'), mE = $('mE'), mB = $('mB');
const lab = {};
for (const id of ['lf', 'lg', 'rf', 'rg', 'rE', 'rB']) {   // labels, and under each field how its expression was read
  const m = new MathfieldElement();
  m.readOnly = true; m.tabIndex = -1;
  $(id).appendChild(m); lab[id] = m;
}
for (const el of [mf, mg, mE, mB]) {
  el.smartFence = true;
  el.addEventListener('input', () => { readFields(); rebuild(); });
}

function readFields() {
  if (!state.so) state.f = mf.value;
  state.g = mg.value;
  state.E = mE.value;
  state.B = mB.value;
}

function writeFields() {
  mf.value = state.so ? symTex(state.vars[1]) : state.f;
  mf.readOnly = state.so;
  mf.classList.toggle('locked', state.so);
  mg.value = state.g;
  mE.value = state.E;
  mB.value = state.B;
  if (state.E || state.B) $('testfns').open = true;
  $('v0').value = state.vars[0];
  $('v1').value = state.vars[1];
  $('mode').value = state.polar ? 'polar' : state.so ? 'so' : 'xy';
  $('varbox').hidden = state.polar;
  $('polarnote').hidden = !state.polar;
  updateLabels();
}

function updateLabels() {
  const [a, b] = state.polar ? ['r', '\\theta'] : state.vars.map(symTex);
  lab.lf.value = `\\dot{${a}}=`;
  lab.lg.value = state.so ? `\\ddot{${a}}=` : `\\dot{${b}}=`;
}

for (const id of ['v0', 'v1']) $(id).addEventListener('input', () => {
  state.vars = [$('v0').value.trim() || 'x', $('v1').value.trim() || 'y'];
  if (state.so) mf.value = symTex(state.vars[1]);
  updateLabels(); rebuild();
});
$('mode').addEventListener('change', () => {
  const m = $('mode').value;
  state.so = m === 'so'; state.polar = m === 'polar';
  if (!state.so && !state.f) state.f = state.polar ? 'r' : symTex(state.vars[1]);
  writeFields(); rebuild();
  $('mode').blur();
});

function rebuild() {
  const vars = state.polar ? ['r', 'theta'] : state.vars;
  const out = {};
  for (const [key, latex, el, msg] of [
    ['f', state.so ? symTex(vars[1]) : state.f, mf, 'ef'],
    ['g', state.g, mg, 'eg'],
    ['E', state.E, mE, 'eE'],
    ['B', state.B, mB, 'eB'],
  ]) {
    let tex;
    try {
      out[key] = compileLatex(latex, vars);
      el.classList.remove('err'); $(msg).textContent = '';
      tex = out[key]?.tex;
    } catch (err) {
      out[key] = undefined;
      el.classList.add('err'); $(msg).textContent = err.message;
      tex = err.tex;
    }
    // the tree that is computed, written out in full: a slip in the reading shows here before it shows in the plot
    const show = !!tex && !(key === 'f' && state.so);
    $('r' + key).hidden = !show;
    if (show) lab['r' + key].value = tex;
  }
  // an empty field clears the plot; a half-typed one keeps the last good model
  if (out.f && out.g) { model = buildModel(out.f, out.g, out.E, vars, state.polar); modelId++; }
  else if (out.f === null || out.g === null) model = null;
  use(model);
  multB = out.B;
  // B's symbols are parameters like E's: sliders, values in P (dulac() reads them there), saved with the rest
  if (model && out.B) for (const n of out.B.params) if (!model.used.includes(n)) model.used.push(n);
  if (model) for (const n of model.used) if (!state.params[n]) state.params[n] = { v: 1, min: -2, max: 2 };
  renderParams();
  requestDraw(true);
}

// ---------- parameters ----------

let paramKey = '';
const paramSync = {};
function renderParams() {
  const names = model ? model.used.slice().sort() : [];
  for (const n of names) P[n] = state.params[n].v;
  const key = names.join(',');
  if (key === paramKey) return;
  paramKey = key;
  const box = $('params');
  if (!names.length) { box.innerHTML = '<div class="empty">Any symbol other than the variables becomes a slider.</div>'; return; }
  box.innerHTML = '';
  for (const n of names) {
    const p = state.params[n];
    const row = document.createElement('div');
    row.className = 'param';
    row.innerHTML = `<div class="row1"><span class="name">${symHtml(n)}</span> = <input class="val" type="number" step="any"></div>
      <div class="row2"><input class="min" type="number" step="any" title="min"><input type="range" min="0" max="1000"><input class="max" type="number" step="any" title="max"></div>`;
    const [val, mn, rg, mx] = ['.val', '.min', 'input[type=range]', '.max'].map(s => row.querySelector(s));
    const sync = () => {
      val.value = +p.v.toPrecision(4); mn.value = p.min; mx.value = p.max;
      rg.value = Math.round(1000 * (p.v - p.min) / ((p.max - p.min) || 1));
    };
    rg.addEventListener('input', () => { p.v = +(p.min + (p.max - p.min) * rg.value / 1000).toPrecision(6); P[n] = p.v; val.value = +p.v.toPrecision(4); requestDraw(true); });
    val.addEventListener('input', () => {
      if (val.value === '' || isNaN(+val.value)) return;
      p.v = +val.value; P[n] = p.v;
      if (p.v < p.min) p.min = p.v; if (p.v > p.max) p.max = p.v;
      mn.value = p.min; mx.value = p.max;
      rg.value = Math.round(1000 * (p.v - p.min) / ((p.max - p.min) || 1));
      requestDraw(true);
    });
    for (const [inp, k] of [[mn, 'min'], [mx, 'max']]) inp.addEventListener('change', () => {
      if (inp.value === '' || isNaN(+inp.value)) return;
      p[k] = +inp.value; p.v = Math.min(Math.max(p.v, p.min), p.max); P[n] = p.v; sync(); requestDraw(true);
    });
    sync();
    paramSync[n] = sync;
    box.appendChild(row);
  }
}
// set a parameter from outside its slider (the bifurcation diagram), keeping the slider in step
function setParam(n, v) {
  const p = state.params[n];
  p.v = v; P[n] = v;
  if (paramSync[n]) paramSync[n]();
  requestDraw(true);
}

// ---------- analysis ----------

function analyze() {
  if (!model) { an = null; return; }
  an = { ...detectStructure(bounds()) };
  an.crn = buildCRN();
  Object.assign(an, equilibria(bounds(), Math.ceil(W / 4) + 1, Math.ceil(H / 4) + 1, an));
  const span = 2 * radius();
  // energy
  an.energy = null;
  const Efn = model.E && an.E && an.E.conserved ? (x, y) => model.E(x, y, P) : null;
  if (layerOn('energy') && (an.hamiltonian || model.E)) {
    const usingE = !!model.E && (!!Efn || !an.hamiltonian);
    const G = usingE ? viewGrid((x, y) => model.E(x, y, P), 4) : hamiltonianGrid(viewGrid(null, 4));
    const vals = Array.from(G.v).filter(isFinite).sort((a, b) => a - b);
    const levels = [], sep = [];
    if (vals.length > 10) for (let k = 0; k < 15; k++) levels.push(vals[Math.floor((k + 0.5) / 15 * vals.length)]);
    for (const p of an.fps) if (p.stab === 'saddle') {
      const e = usingE ? model.E(p.x, p.y, P) : interpGrid(G, p.x, p.y);
      if (isFinite(e)) sep.push(e);
    }
    const efn = usingE ? (x, y) => model.E(x, y, P) : null;
    an.energy = {
      segs: levels.map(l => contour(G, l, efn)),
      sep: sep.map(l => contour(G, l, efn)),
      faint: usingE && !an.E.conserved,
    };
  }
  // dE/dt tint when E is not conserved (Lyapunov view)
  an.tint = null;
  if (layerOn('energy') && model.E && an.E && !an.E.conserved) an.tint = edotImage();
  // saddle manifolds
  an.man = [];
  if (layerOn('manifolds')) for (const p of an.fps) if (p.stab === 'saddle' && p.vecs) {
    const d = 1e-3 * span;
    const [vs, vu] = p.vecs;  // eig sorted: [negative, positive]
    for (const sg of [1, -1]) {
      an.man.push({ kind: 'u', pts: integrate(p.x + sg * d * vu[0], p.y + sg * d * vu[1], 1, 4000) });
      an.man.push({ kind: 's', pts: integrate(p.x + sg * d * vs[0], p.y + sg * d * vs[1], -1, 4000) });
    }
  }
  // sample orbits (hidden when energy contours already show the orbits)
  an.auto = [];
  if (layerOn('orbits') && !(an.energy && !an.energy.faint)) {
    const b = bounds();
    for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) {
      const x = b.x0 + (b.x1 - b.x0) * (i + 0.5) / 5, y = b.y0 + (b.y1 - b.y0) * (j + 0.5) / 4;
      an.auto.push({ f: integrate(x, y, 1, 1500), b: integrate(x, y, -1, 1500) });
    }
  }
  // ft: the time of every point of f, for the moving points
  an.user = state.seeds.map(([x, y]) => { const ft = []; return { f: integrate(x, y, 1, MAX_STEPS, ft), ft, b: integrate(x, y, -1, MAX_STEPS) }; });
}

function edotImage() {
  const step = 6, E = model.E, G = viewGrid(null, step), { nx, ny, xs, ys } = G;
  const vals = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = xs[i], y = ys[j], h = 1e-6 * (1 + Math.abs(x) + Math.abs(y));
    const Ex = (E(x + h, y, P) - E(x - h, y, P)) / (2 * h), Ey = (E(x, y + h, P) - E(x, y - h, P)) / (2 * h);
    vals[j * nx + i] = Ex * fx(x, y) + Ey * gy(x, y);
  }
  const mags = Array.from(vals).filter(isFinite).map(Math.abs).sort((a, b) => a - b);
  const ref = mags[Math.floor(0.9 * mags.length)] || 1;
  const off = new OffscreenCanvas(nx, ny), o = off.getContext('2d'), img = o.createImageData(nx, ny);
  const cs = getComputedStyle(document.documentElement);
  const pos = cs.getPropertyValue('--tint-pos').split(',').map(Number), neg = cs.getPropertyValue('--tint-neg').split(',').map(Number);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const v = vals[j * nx + i], k = ((ny - 1 - j) * nx + i) * 4;
    if (!isFinite(v)) continue;
    const c = v > 0 ? pos : neg, a = Math.min(1, Math.abs(v) / ref);
    img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = 70 * Math.sqrt(a);
  }
  o.putImageData(img, 0, 0);
  return off;
}

// ---------- canvas, panels and the draw loop ----------

function resize() {
  const r = cv.getBoundingClientRect(), r0 = W > 1 && H > 1 ? radius() : 0;
  DPR = window.devicePixelRatio || 1;
  W = Math.max(1, r.width); H = Math.max(1, r.height);
  if (r0) view.s = r0 / (Math.min(W, H) / 2);
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  requestDraw(true);
}
new ResizeObserver(resize).observe(cv);

const sidebar = mountSidebar(app);
app.ch7 = mountClosedOrbits(app);   // closed orbits: sidebar section, layers L D G, run after the analysis
const drawTD = mountTD($('td'), app);
const anim = mountAnim($('anim'), app);
app.dock = mountDock($('dock'), TABS, app);
const toolbar = mountToolbar($('toolbar'), $('cards'), $('helppop'), app);
const renderLayers = mountLayers($('layersbtn'), $('layerspop'), app);

function requestDraw(model) { if (model) dirtyModel = true; if (!frame) frame = requestAnimationFrame(draw); }

function draw() {
  frame = 0;
  if (!W) return;
  if (dirtyModel) {
    dirtyModel = false;
    try { analyze(); } catch (e) { console.error(e); an = null; }
    for (const x of [...TOOLS, ...TABS, ...LAYERS]) x.analyzed?.(app);
    app.dock.analyzed();
    anim.analyzed();
    toolbar.refresh();
    sidebar.render();
    app.ch7.analyzed();
    renderLegend();
    saveURL();
  }
  const C = colors();
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = C.canvas; ctx.fillRect(0, 0, W, H);
  drawGrid(ctx, app, C);
  if (model && an) {
    for (const l of LAYERS) if (l.enabled) l.draw(ctx, app, C);
    for (const o of an.user) { drawPath(ctx, app, o.f, 1, C.traj, 1.8, 1); drawPath(ctx, app, o.b, -1, C.traj, 1.8, 0.55); }
    for (const p of an.fps) drawFP(ctx, ...toS(p.x, p.y), p, C, 6);
    for (const t of TOOLS) t.draw?.(ctx, app, C);
    for (const t of TABS) t.draw?.(ctx, app, C);   // a tab's marks on the plane (it draws only while shown)
  }
  drawTD(C);
  toolbar.renderCards();
}

let legendKey = '';
function renderLegend() {
  const C = colors(), [a, b] = state.vars.map(symHtml);
  const html = `<span><i style="background:${C.nx}"></i>${a}&#775;=0</span><span><i style="background:${C.ny}"></i>${b}&#775;=0</span>` +
    (layerOn('manifolds') ? `<span><i style="background:${C.stable}"></i>stable mfd</span><span><i style="background:${C.unstable}"></i>unstable mfd</span>` : '');
  if (html !== legendKey) $('legend').innerHTML = legendKey = html;
}

function toggleLayer(id) {
  const l = LAYERS.find(l => l.id === id);
  l.enabled = !l.enabled;
  renderLayers(); requestDraw(true);
}

function setTool(id) {
  const t = TOOLS.find(t => t.id === id) || TOOLS[0];
  if (t === tool) return;
  if (drag && drag.mode === 'tool') { drag.tool.pointer({ type: 'cancel' }, app); drag = null; }
  tool.deactivate?.(app);
  tool = t;
  tool.activate?.(app);
  toolbar.refresh();
  requestDraw();
}

// ---------- pointer ----------
// Pan (right/middle button or shift), pinch and wheel zoom belong to the plane; everything else goes to
// the active tool as { type: 'down' | 'move' | 'up' | 'cancel' | 'hover', px, py, x, y, e }.

const pev = (type, e) => { const [x, y] = toW(e.offsetX, e.offsetY); return { type, px: e.offsetX, py: e.offsetY, x, y, e }; };

cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, [e.offsetX, e.offsetY]);
  if (pointers.size === 2) {
    if (drag && drag.mode === 'tool') drag.tool.pointer(pev('cancel', e), app);
    drag = { mode: 'pinch', start: pinchState(), view: { ...view } };
    requestDraw();
    return;
  }
  if (e.button === 2 || e.button === 1 || e.shiftKey) drag = { mode: 'pan', x: e.offsetX, y: e.offsetY, view: { ...view } };
  else if (tool.pointer(pev('down', e), app)) drag = { mode: 'tool', tool };
  hideTip();
});
cv.addEventListener('pointermove', e => {
  const [wx, wy] = toW(e.offsetX, e.offsetY);
  $('coords').textContent = `${state.vars[0]} = ${fmt(wx)}   ${state.vars[1]} = ${fmt(wy)}`;
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [e.offsetX, e.offsetY]);
  if (!drag) {
    showTip(e.offsetX, e.offsetY);
    tool.pointer(pev('hover', e), app);
    return;
  }
  if (drag.mode === 'tool') drag.tool.pointer(pev('move', e), app);
  else if (drag.mode === 'pan') {
    view.cx = drag.view.cx - (e.offsetX - drag.x) * view.s;
    view.cy = drag.view.cy + (e.offsetY - drag.y) * view.s;
    requestDraw(true);
  } else if (drag.mode === 'pinch' && pointers.size === 2) {
    const now = pinchState(), st = drag.start, v0 = drag.view;
    const s = v0.s * st.d / Math.max(now.d, 1);
    const [ax, ay] = [v0.cx + (st.x - W / 2) * v0.s, v0.cy - (st.y - H / 2) * v0.s];
    Object.assign(view, { s, cx: ax - (now.x - W / 2) * s, cy: ay + (now.y - H / 2) * s });
    requestDraw(true);
  }
});
const endPointer = (e, type) => {
  pointers.delete(e.pointerId);
  if (drag && drag.mode === 'tool') { drag.tool.pointer(pev(type, e), app); if (type === 'cancel') drag = null; }
  if (pointers.size === 0) drag = null;
  else if (drag && drag.mode === 'pinch') drag = null;
};
cv.addEventListener('pointerup', e => endPointer(e, 'up'));
cv.addEventListener('pointercancel', e => { endPointer(e, 'cancel'); requestDraw(); });
cv.addEventListener('pointerleave', () => { hideTip(); $('coords').textContent = ''; });
cv.addEventListener('wheel', e => {
  e.preventDefault();
  const k = Math.exp(e.deltaY * (e.deltaMode ? 0.05 : 0.0015));
  const [ax, ay] = toW(e.offsetX, e.offsetY);
  view.s *= k;
  view.cx = ax - (e.offsetX - W / 2) * view.s;
  view.cy = ay + (e.offsetY - H / 2) * view.s;
  requestDraw(true);
}, { passive: false });

function pinchState() {
  const [a, b] = [...pointers.values()];
  return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, d: Math.hypot(a[0] - b[0], a[1] - b[1]) };
}

function showTip(px, py) {
  const tip = $('tip');
  if (!an) return hideTip();
  const p = fpAt(px, py);
  if (!p) return hideTip();
  tip.innerHTML = `<b>${p.type}</b>${p.note ? `<br><span style="color:var(--muted)">${p.note}</span>` : ''}
    <div class="num">${fmtXY(app, p)}${p.eig ? `<br>J = [${fmt(p.J[0])}, ${fmt(p.J[1])}; ${fmt(p.J[2])}, ${fmt(p.J[3])}]<br>τ = ${fmt(p.tau)}, Δ = ${fmt(p.det)}, τ²−4Δ = ${fmt(p.disc)}<br>λ = ${fmtEigs(p.eig)}` : ''}</div>`;
  tip.style.display = 'block';
  const r = tip.getBoundingClientRect();
  tip.style.left = Math.min(px + 14, W - r.width - 8) + 'px';
  tip.style.top = Math.min(py + 14, H - r.height - 8) + 'px';
}
const hideTip = () => { $('tip').style.display = 'none'; };

function fit() {
  if (!model) return;
  const pts = an ? an.fps : [];
  if (!pts.length) { setRadius(0, 0, 3); requestDraw(true); return; }
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const r = Math.max(1, 0.75 * Math.max(x1 - x0, y1 - y0));
  view.cx = (x0 + x1) / 2; view.cy = (y0 + y1) / 2;
  view.s = Math.max(2 * r / W, 2 * r / H, (x1 - x0 + 2 * r) / W, (y1 - y0 + 2 * r) / H);
  requestDraw(true);
}

// ---------- keys ----------

document.addEventListener('keydown', e => {
  if (e.target.closest?.('math-field, input, select, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (TOOLS.some(t => t.keydown?.(e, app))) { e.preventDefault(); return; }   // a tool's own keys (Region: P, H, Enter, …)
  const k = e.key.toLowerCase();
  const t = TOOLS.find(t => t.key === k), tab = TABS.find(t => t.key === k), layer = LAYERS.find(l => l.key === k), act = ACTIONS.find(a => a.key === k);
  if (e.key === 'Escape') { if (!closePopovers()) setTool(TOOLS[0].id); }
  else if (k === 'f') fit();
  else if (k === 'c') { state.seeds = []; requestDraw(true); }
  else if (k === 'z') { state.seeds.pop(); requestDraw(true); }
  else if (t) setTool(t === tool ? TOOLS[0].id : t.id);   // a tool's key toggles it
  else if (act) act.run(app);
  else if (tab) app.dock.toggle(tab.id);
  else if (layer) toggleLayer(layer.id);
  else return;
  e.preventDefault();
});

// ---------- presets, URL state, share ----------

const sel = $('preset');
PRESETS.forEach((p, i) => sel.add(new Option(p.name, i)));
sel.addEventListener('change', () => {
  if (sel.value === '') return;
  loadPreset(PRESETS[+sel.value]);
  sel.value = '';
  sel.blur();
});

function loadPreset(p) {
  applyPreset(p, app);
  paramKey = '';
  writeFields();
  rebuild();
}

let saveTimer = 0;
function saveURL() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => history.replaceState(null, '', '#' + encodeState(app)), 250);
}

$('share').addEventListener('click', async () => {
  saveURL();
  setTimeout(async () => {
    try { await navigator.clipboard.writeText(location.href); toast('Link copied'); }
    catch { toast('Copy the address bar to share'); }
  }, 300);
});
let toastTimer = 0;
// ms: how long it stays (a sentence to read needs longer); a new toast replaces the one showing
function toast(t, ms = 1600) { const el = $('toast'); el.textContent = t; el.style.opacity = 1; clearTimeout(toastTimer); toastTimer = setTimeout(() => el.style.opacity = 0, ms); }

// ---------- boot ----------

resize();
const open = decodeState(location.hash.slice(1), app);
renderLayers();
if (open) { writeFields(); rebuild(); for (const id of open) app.dock.open(id); }
else loadPreset(PRESETS[1]);
toolbar.refresh();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { sidebar.invalidate(); legendKey = ''; requestDraw(true); });
