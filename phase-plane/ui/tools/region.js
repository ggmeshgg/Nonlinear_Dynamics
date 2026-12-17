// Pointer tool "Region" (key I): a closed curve, or two (a hole inside), drawn on the plane, and what the field does on
// them: the index (Strogatz 6.8), the flow through the boundary and what Poincaré–Bendixson allows (7.3).
// Shapes: a circle (press at the centre, drag out the radius, as the index circle always was) and a polygon (P); a hole
// (H) is a second shape strictly inside the first, or a hole built round a fixed point by core's holeAround.
// The mathematics is in core.js (makeRegion … analyzeRegion); here shapes are placed, edited, checked and explained.
// Drawing is in region-draw.js, the card in region-card.js. Shapes live in S and survive a change of the system.
import {
  circleIndex, enclosedIndex, fpIndex, makeRegion, curveIndex, boundaryFlow, analyzeRegion, regionFixedPoints,
  pointInRegion, nearestOnBoundary, snapCandidates, holeAround, fitRegionSteps, fmt,
} from '../../core.js';
import { drawRegion } from './region-draw.js';
import { mountCard } from './region-card.js';

const SHAPES = [
  { id: 'circle', label: 'circle', title: 'Circle: press at the centre, drag out the radius' },
  { id: 'polygon', label: 'polygon', title: 'Polygon (P): click to place vertices; click the first one, double-click or Enter to close' },
  { id: 'hole', label: 'hole', title: 'Hole (H): the next shape you draw is cut out of the region; it must lie strictly inside' },
];

// everything the tool knows; shapes in world coordinates
//   outer, hole: { type: 'circle', cx, cy, r } | { type: 'polygon', pts: [[x, y], …] }; hole also { type: 'around', x, y, r }
//   (a hole built by holeAround round the fixed point nearest (x, y), regenerated whenever the system changes)
export const S = {
  outer: null, hole: null,
  draft: null,        // an unfinished polygon { which, pts, cursor }
  holeMode: false,    // the next new shape is the hole
  sel: null,          // selected vertex { which, i } (Delete removes it)
  grab: null,         // the press in progress
  snap: null,         // what the last placed or dragged point snapped to { kind, x, y }
  hover: null,        // the boundary point under the pointer { which, s, px, py }
  hl: null, pin: null, // places to highlight on the plot (from the card): hovered, clicked
  live: null,         // what is cheap, for the current shapes and system (see compute)
  full: null,         // { key, a } : analyzeRegion for live.fullKey, or { key, err }
};
const tool = {};      // the exported tool object, filled below (pointer/key handlers need it)

// ---------- small helpers ----------

const PX = 8;                                           // snapping and hit tolerance, CSS px
const clone = sh => sh && JSON.parse(JSON.stringify(sh));
const sysKey = app => app.model ? app.modelId + ':' + app.model.used.map(n => app.P[n]).join(',') : 'none';
const changed = app => { app.saveURL(); app.requestDraw(); };
// a pointer position rounded to the pixel, so that what is placed by hand has short, readable coordinates
function roundPx(app, v) {
  const st = 10 ** Math.floor(Math.log10(app.view.s));
  return +(Math.round(v / st) * st).toPrecision(12);
}
// a press near a fixed point's marker means that point, exactly (the circle's centre, as always)
function snapToFP(app, px, py) {
  const p = app.fpAt(px, py);
  return p ? [p.x, p.y] : app.toW(px, py);
}
const SNAP_LABEL = { fixed: 'fixed point', origin: 'origin', 'axis-x': 'x-axis', 'axis-y': 'y-axis', 'nullcline-x': 'ẋ = 0', 'nullcline-y': 'ẏ = 0' };
// a vertex placed or dragged: snapped to a fixed point, the origin, an axis or a nullcline within PX pixels, unless Alt
function snapVertex(app, ev) {
  S.snap = null;
  if (!ev.e?.altKey && app.model) {
    const c = snapCandidates(ev.x, ev.y, { tol: PX * app.view.s, fps: app.an ? app.an.fps : [] })[0];
    if (c) {
      S.snap = { kind: c.kind, label: SNAP_LABEL[c.kind] || c.kind, x: c.x, y: c.y };
      // a snap to an axis keeps the other coordinate rounded to the pixel
      if (c.kind === 'axis-x') return [roundPx(app, c.x), 0];
      if (c.kind === 'axis-y') return [0, roundPx(app, c.y)];
      return [c.x, c.y];
    }
  }
  return [roundPx(app, ev.x), roundPx(app, ev.y)];
}
// two presses within 350 ms and 6 px: a double click (the canvas gets pointer events only)
let lastDown = { t: 0, px: 0, py: 0 };
function isDouble(px, py) {
  const now = performance.now(), d = now - lastDown.t < 350 && Math.hypot(px - lastDown.px, py - lastDown.py) < 6;
  lastDown = { t: d ? 0 : now, px, py };
  return d;
}

// ---------- what is computed ----------
// live (every change, synchronously, a few ms to some tens): the region, the index on each curve, the fixed points the
// finder sees inside, the flow through each curve. full (debounced, 30–300 ms): analyzeRegion, whose verdict the card
// shows only while full.key is live.fullKey, i.e. for exactly these shapes and this system; otherwise "checking…".

let fpCache = { key: '', v: null };
let timer = 0;

function compute(app) {
  const key = sysKey(app) + '|' + JSON.stringify([S.outer, S.hole]);
  if (S.live && S.live.key === key) return S.live;
  const L = S.live = { key };
  if (!app.model || !S.outer) return L;
  const st = app.an || {}, extra = app.an ? app.an.fps : [];
  // a circle being pulled out from its centre has no radius yet: nothing to say
  if (S.outer.type === 'circle' && !(S.outer.r > 0)) return L;
  const plainCircle = S.outer.type === 'circle' && (!S.hole || (S.hole.type === 'circle' && !(S.hole.r > 0)));
  if (plainCircle) {
    // exactly the index circle as it always was
    const q = S.outer;
    L.circle = q.r > 0 ? { ...circleIndex(q.cx, q.cy, q.r), inside: enclosedIndex(q.cx, q.cy, q.r, st) } : null;
  }
  const o = makeRegion(S.outer);
  if (!o.ok) { L.mr = o; return L; }
  // the fixed points inside the outer curve, kept while only the hole changes
  const fk = sysKey(app) + '|' + JSON.stringify(S.outer);
  if (fpCache.key !== fk) fpCache = { key: fk, v: regionFixedPoints(o.region, { st, fps: extra }) };
  const fpo = fpCache.v;
  let hole = S.hole && !(S.hole.type === 'circle' && !(S.hole.r > 0)) ? S.hole : null;
  if (hole && hole.type === 'around') {
    // the fixed point inside nearest to where the hole was: it follows the point as the parameters move
    const cands = fpo.all.filter(e => e.where === 'region').map(e => e.p);
    let p = null;
    for (const c of cands) if (!p || Math.hypot(c.x - hole.x, c.y - hole.y) < Math.hypot(p.x - hole.x, p.y - hole.y)) p = c;
    L.around = { p, spec: hole };
    if (!p) { L.holeWhy = 'No fixed point was found inside the outer curve to build the hole round.'; hole = null; }
    else {
      S.hole.x = p.x; S.hole.y = p.y;
      const sh = holeAround(p, hole.r);
      if (!sh) { L.holeWhy = `The fixed point at (${fmt(p.x)}, ${fmt(p.y)}) is a ${p.type}: holeAround is built only round a node with unequal eigenvalues or a spiral.`; hole = null; }
      else hole = sh;
    }
  }
  L.holeShape = hole;
  L.mr = hole ? makeRegion(S.outer, hole) : o;
  L.fullKey = sysKey(app) + '|' + JSON.stringify([S.outer, hole && hole.type === 'polygon' && L.around ? ['a', L.around.p.x, L.around.p.y, S.hole.r] : hole]);
  if (!L.mr.ok) return L;
  const R = L.mr.region;
  L.index = { outer: plainCircle && L.circle ? { index: L.circle.index, fail: L.circle.fail } : curveIndex(R.outer), hole: R.hole ? curveIndex(R.hole) : null };
  // the same points, placed against the region with its hole
  const parts = { region: [], hole: [], boundary: [] };
  for (const e of fpo.all) {
    const w = R.hole ? pointInRegion(R, e.p.x, e.p.y) : e;
    if (w.where === 'region') parts.region.push(e.p);
    else if (w.where === 'hole') parts.hole.push(e.p);
    else if (w.where === 'boundary') parts.boundary.push({ p: e.p, which: w.which });
  }
  const sum = fps => { let s = 0, u = 0; for (const p of fps) { const i = fpIndex(p); if (i === null) u++; else s += i; } return { fps, sum: s, unknown: u }; };
  L.fps = { region: sum(parts.region), hole: sum(parts.hole), outer: sum([...parts.region, ...parts.hole]), boundary: parts.boundary };
  L.flow = { outer: boundaryFlow(R, 'outer'), hole: R.hole ? boundaryFlow(R, 'hole') : null };
  // a hole round each fixed point in the region that holeAround can build one for: r a tenth of the room it has
  L.offers = [];
  for (const p of parts.region) {
    if (L.around && L.around.p === p) continue;
    let room = nearestOnBoundary(R, p.x, p.y).d;
    for (const q of fpo.all) if (q.p !== p) room = Math.min(room, Math.hypot(q.p.x - p.x, q.p.y - p.y));
    const r = +(0.1 * room).toPrecision(2);
    if (r > 0 && holeAround(p, r)) L.offers.push({ p, r });
  }
  schedule(app, S.grab ? 450 : 120);
  return L;
}

function schedule(app, delay) {
  clearTimeout(timer);
  timer = setTimeout(() => runFull(app), delay);
}
function runFull(app) {
  const L = compute(app);
  if (!L.mr || !L.mr.ok || !app.model || (S.full && S.full.key === L.fullKey)) return;
  if (S.grab && S.grab.kind !== 'idle') { schedule(app, 300); return; }   // still moving: wait for a pause or the release
  try { S.full = { key: L.fullKey, a: analyzeRegion(L.mr.region, { st: app.an || {}, fps: app.an ? app.an.fps : [] }) }; }
  catch (e) { console.error(e); S.full = { key: L.fullKey, err: e.message }; }
  app.requestDraw();
}
// the analysis for the current shapes and system, or null while it is being redone
export function fullFor(L) { return L && L.fullKey && S.full && S.full.key === L.fullKey ? S.full : null; }

// ---------- hit testing, in screen pixels, on the shapes as drawn (valid or not) ----------

const editable = () => [['hole', S.hole], ['outer', S.outer]].filter(([, sh]) => sh);
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, u = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return { d: Math.hypot(px - ax - u * dx, py - ay - u * dy), u };
}
function inPoly(pts, x, y) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < xj + (y - yj) * (xi - xj) / (yi - yj)) c = !c;
  }
  return c;
}
function hit(app, px, py) {
  const { toS } = app;
  // handles first: vertices, edge midpoints, circle centres; then edges and rims; then insides
  for (const [which, sh] of editable()) {
    if (sh.type === 'polygon') {
      const sp = sh.pts.map(p => toS(...p));
      for (let i = 0; i < sp.length; i++) if (Math.hypot(sp[i][0] - px, sp[i][1] - py) < PX) return { kind: 'vertex', which, i };
      for (let i = 0; i < sp.length; i++) {
        const a = sp[i], b = sp[(i + 1) % sp.length];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 28 && Math.hypot((a[0] + b[0]) / 2 - px, (a[1] + b[1]) / 2 - py) < 6) return { kind: 'mid', which, i };
      }
    } else if (sh.type === 'circle') {
      const [sx, sy] = toS(sh.cx, sh.cy), d = Math.hypot(px - sx, py - sy), r = sh.r / app.view.s;
      if (d < Math.min(10, r / 2)) return { kind: 'center', which };
    }
  }
  for (const [which, sh] of editable()) {
    if (sh.type === 'polygon') {
      const sp = sh.pts.map(p => toS(...p));
      for (let i = 0; i < sp.length; i++) {
        const a = sp[i], b = sp[(i + 1) % sp.length], q = segDist(px, py, ...a, ...b);
        if (q.d < 6) return { kind: 'edge', which, i, u: q.u };
      }
    } else if (sh.type === 'circle') {
      const [sx, sy] = toS(sh.cx, sh.cy), d = Math.hypot(px - sx, py - sy), r = sh.r / app.view.s;
      if (Math.abs(d - r) < PX) return { kind: 'rim', which };
    } else if (sh.type === 'around' && S.live && S.live.holeShape) {
      // the built hole is scaled, not edited: its rim, or anywhere inside it (it is often only a few pixels across)
      const sp = S.live.holeShape.pts.map(p => toS(...p));
      const [fx0, fy0] = toS(sh.x, sh.y), far = Math.max(...sp.map(p => Math.hypot(p[0] - fx0, p[1] - fy0)));
      const onRim = sp.some((a, i) => segDist(px, py, ...a, ...sp[(i + 1) % sp.length]).d < 6);
      const tiny = far < 10 && Math.hypot(px - fx0, py - fy0) < 10;
      if (inPoly(sp, px, py) || onRim || tiny) return { kind: 'scale', which };
    }
  }
  const [x, y] = app.toW(px, py);
  for (const [which, sh] of editable()) if (sh.type === 'polygon' && inPoly(sh.pts, x, y)) return { kind: 'inside', which };
  return null;
}

// ---------- editing ----------

function snapshot() { return { outer: clone(S.outer), hole: clone(S.hole) }; }
function restore(s) { S.outer = s.outer; S.hole = s.hole; }

function finishDraft(app) {
  const d = S.draft;
  if (!d || d.pts.length < 3) { app.toast('A polygon needs at least 3 vertices'); return; }
  const sh = { type: 'polygon', pts: d.pts };
  if (d.which === 'outer') { S.outer = sh; S.hole = null; } else { S.hole = sh; S.holeMode = false; }
  S.draft = null; S.sel = null;
  app.toolbarChanged?.();
  changed(app);
}
function cancelDraft(app) { S.draft = null; S.snap = null; app.requestDraw(); }

function deleteVertex(app, which, i) {
  const sh = S[which];
  if (!sh || sh.type !== 'polygon') return;
  if (sh.pts.length <= 3) { app.toast('A polygon needs at least 3 vertices'); return; }
  sh.pts.splice(i, 1);
  S.sel = null;
  changed(app);
}

function setHoleMode(app, on) {
  if (on && !S.outer) { app.toast('Draw the outer curve first, then H for a hole'); on = false; }
  S.holeMode = on;
  if (S.draft && S.draft.which !== (on ? 'hole' : 'outer')) S.draft = null;
  if (on) app.toast(`Hole: draw a ${tool.shape} strictly inside the region${S.hole ? ' (it replaces the hole there is)' : ''}`);
  app.toolbarChanged?.();
  app.requestDraw();
}

// a hole built by holeAround round fixed point p
function holeRound(app, p, r) {
  S.hole = { type: 'around', x: p.x, y: p.y, r };
  S.holeMode = false; S.draft = S.draft && S.draft.which === 'hole' ? null : S.draft;
  app.toolbarChanged?.();
  changed(app);
}

// what the card may change: a coordinate, the hole's r, removals
export const edit = {
  set(app, which, field, i, v) {
    const sh = S[which];
    if (!sh || !isFinite(v)) return false;
    if (field === 'x' || field === 'y') { if (sh.type !== 'polygon' || !sh.pts[i]) return false; sh.pts[i][field === 'x' ? 0 : 1] = v; }
    else if (field === 'r') { if (!(v > 0)) return false; sh.r = v; }
    else if (field === 'cx' || field === 'cy') sh[field] = v;
    else return false;
    changed(app);
    return true;
  },
  deleteVertex,
  removeHole(app) { S.hole = null; S.holeMode = false; app.toolbarChanged?.(); changed(app); },
  removeAll(app) { S.outer = S.hole = S.draft = null; S.holeMode = false; S.sel = null; app.toolbarChanged?.(); changed(app); },
  holeRound,
  // places to show on the plot: while hovered, or kept (a second click on the same one lets go)
  highlight(app, places, pinned) {
    if (pinned) S.pin = S.pin === places ? null : places; else S.hl = places;
    app.requestDraw();
  },
  clearHighlights() { S.pin = S.hl = null; },
};

// ---------- the tool ----------

Object.assign(tool, {
  id: 'region',
  key: 'i',
  label: 'Region',
  title: 'Region: draw a circle or polygon (and a hole); index, flow through the boundary, trapping regions (I)',
  help: 'press at the centre and drag out the radius, or <kbd>P</kbd> polygon: click vertices, click the first one / double-click / <kbd>Enter</kbd> to close, <kbd>Backspace</kbd> undoes a vertex; drag vertices, edge midpoints or the inside, <kbd>Delete</kbd> a selected vertex; <kbd>H</kbd> hole; hold <kbd>Alt</kbd> not to snap',
  icon: '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="6.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-dasharray="3.2 2.2"/><path d="M8 10h4M10 8v4" stroke="currentColor" stroke-width="1.5"/></svg>',
  shapes: SHAPES,
  shape: 'circle',
  // the toolbar's sub-selector: circle / polygon pick the shape, hole toggles hole mode
  pickShape(id, app) {
    if (id === 'hole') return setHoleMode(app, !S.holeMode);
    if (id !== this.shape && S.draft) S.draft = null;
    this.shape = id;
  },
  shapeOn(id) { return id === 'hole' ? S.holeMode : id === this.shape; },
  shapeKey() { return `${this.shape}:${S.holeMode}`; },

  activate(app) { app.toast(this.shape === 'polygon' ? 'Click to place vertices; click the first one to close' : 'Press at the center, drag out the radius'); },
  deactivate(app) { app.canvas.style.cursor = ''; S.draft = null; S.holeMode = false; S.hover = null; S.snap = null; S.sel = null; },

  pointer(ev, app) {
    if (ev.type === 'hover') return hover(ev, app), false;
    if (ev.type === 'down') return down(ev, app);
    if (ev.type === 'move' && S.grab) move(ev, app);
    else if (ev.type === 'up' && S.grab) {
      const g = S.grab;
      if (g.kind === 'new' && S[g.which] && S[g.which].r < 3 * app.view.s) { restore(g.prev); if (g.which === 'hole') S.holeMode = true; }
      else if (g.kind === 'new' && g.which === 'hole') { S.holeMode = false; app.toolbarChanged?.(); }
      S.grab = null; S.snap = null;
      changed(app);
      schedule(app, 30);
    } else if (ev.type === 'cancel' && S.grab) {
      if (S.grab.prev) restore(S.grab.prev);
      if (S.grab.kind === 'draftv') S.draft = null;
      S.grab = null; S.snap = null;
      changed(app);
    }
    return false;
  },

  keydown(e, app) {
    const k = e.key, lk = k.toLowerCase();
    if (e.shiftKey && (lk === 'p' || lk === 'h')) return false;
    if (lk === 'p') {
      if (app.tool !== this) app.setTool(this.id);
      if (this.shape !== 'polygon') { this.shape = 'polygon'; S.draft = null; }
      app.toolbarChanged?.();
      app.toast('Polygon: click to place vertices; click the first one, double-click or Enter to close');
      return true;
    }
    if (lk === 'h') {
      if (app.tool !== this) app.setTool(this.id);
      setHoleMode(app, !S.holeMode);
      return true;
    }
    if (app.tool !== this) return false;
    if (k === 'Escape') {
      if (S.draft) { cancelDraft(app); return true; }
      if (S.holeMode) { setHoleMode(app, false); return true; }
      if (S.sel) { S.sel = null; app.requestDraw(); return true; }
      return false;
    }
    if (k === 'Enter' && S.draft) { finishDraft(app); return true; }
    if (k === 'Backspace' && S.draft) {
      S.draft.pts.pop();
      if (!S.draft.pts.length) S.draft = null;
      app.requestDraw();
      return true;
    }
    if ((k === 'Delete' || k === 'Backspace') && S.sel) { deleteVertex(app, S.sel.which, S.sel.i); return true; }
    return false;
  },

  analyzed(app) { compute(app); },

  draw(ctx, app, C) { compute(app); drawRegion(ctx, app, C, S); },

  // the card belongs to the drawn region: shown while there is one, or while the tool is on
  card(app) {
    if (!S.outer && !S.draft && app.tool !== this) return null;
    const L = compute(app);
    return card.render(app, L);
  },

  // a plain circle is written as it always was ("ix"); anything else as "rg"
  save() {
    const o = S.outer;
    if (!o) return null;
    if (o.type === 'circle' && !S.hole) return o.r > 0 ? { ix: [o.cx, o.cy, o.r].map(v => +v.toPrecision(6)).join(',') } : null;
    return { rg: encodeShape(o) + (S.hole ? '|' + encodeShape(S.hole) : '') };
  },
  load(q) {
    S.outer = S.hole = S.draft = null; S.full = null; S.live = null; S.holeMode = false;
    if (q.has('rg')) {
      const [a, b] = q.get('rg').split('|');
      S.outer = decodeShape(a, false);
      S.hole = S.outer && b ? decodeShape(b, true) : null;
      if (S.outer && S.outer.type === 'polygon') this.shape = 'polygon';
      return;
    }
    const [x, y, r] = (q.get('ix') || '').split(',').map(Number);
    S.outer = isFinite(x) && isFinite(y) && r > 0 ? { type: 'circle', cx: x, cy: y, r } : null;
  },
  preset(p) {
    S.outer = S.hole = S.draft = null; S.full = null; S.live = null; S.holeMode = false; S.sel = null; S.pin = S.hl = null;
    const make = p.region && REGION_PRESETS[p.region];
    if (make) {
      Object.assign(S, make(Object.fromEntries(Object.entries(p.params || {}).map(([n, [v]]) => [n, v]))));
      if (S.outer.type === 'polygon') this.shape = 'polygon';
    }
  },
});
const card = mountCard(tool, S, edit, fullFor);

// ---------- the wand ----------
// One press: core's fitRegionSteps looks in the window for a circle or a polygon the flow crosses one way only, round a
// node or a spiral (convex first; then any polygon, started from the loop a trajectory settles on), with a hole round that point, and what it finds replaces the region. If the window holds none, or
// only one crossed at less than 0.05 (3°), a window 2.5 and then 6 times as large is searched, and the view zooms out to show what was found there. It is drawn and judged like any region
// drawn by hand: the card's verdict is analyzeRegion's. The search runs a polygon size at a time, between frames.

let fitJob = null;   // { key } while a search is running
export const fitAction = {
  id: 'fit-region',
  key: 'w',
  label: 'Trap',
  title: 'Find a trapping region (W): searches this window, then a larger one, for a circle or a polygon the flow crosses one way only, with a hole round the fixed point inside; the Region card then checks it as it checks one drawn by hand',
  help: 'find a trapping region: a circle, or the polygon of fewest vertices, that the flow crosses one way only',
  icon: '<svg viewBox="0 0 20 20"><path d="M3.5 16.5 12 8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M14.5 2.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9zM6 3l.5 1.2 1.2.5-1.2.5L6 6.4l-.5-1.2-1.2-.5 1.2-.5zM16 11.5l.5 1.2 1.2.5-1.2.5-.5 1.2-.5-1.2-1.2-.5 1.2-.5z" fill="currentColor"/></svg>',
  busy: () => !!fitJob,
  run(app) {
    if (fitJob) return;
    if (!app.model) { app.toast('Nothing to fit: the equations do not parse'); return; }
    // the window less a margin, then larger ones about the same centre
    const b = app.bounds(), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, hw = 0.46 * (b.x1 - b.x0), hh = 0.46 * (b.y1 - b.y0);
    const ZOOMS = [1, 2.5, 6], search = z => fitRegionSteps({ box: { x0: cx - z * hw, x1: cx + z * hw, y0: cy - z * hh, y1: cy + z * hh }, st: app.an || {}, fps: app.an ? app.an.fps : [] });
    const job = fitJob = { key: sysKey(app) };
    let zi = 0, steps = search(ZOOMS[0]), thin = null;   // thin: a region crossed at less than 0.05, kept while a larger window is tried
    const end = text => { fitJob = null; app.toolbarChanged?.(); app.toast(text, 7000); };
    app.toolbarChanged?.();
    app.toast('Looking for a trapping region…', 60000);
    const next = () => {
      if (fitJob !== job) return;
      // the search reads the field core holds: a change of the system under it ends it
      if (sysKey(app) !== job.key) return end('The system changed: the search was stopped');
      let s;
      try { s = steps.next(); } catch (e) { console.error(e); return end('The search failed: ' + e.message); }
      if (!s.done) { app.toast(`Looking for a trapping region… ${s.value.n ? `${s.value.n} vertices${s.value.symmetric ? ', symmetric' : ''}${s.value.free ? ', not convex' : ''}` : 'circles'}${zi ? `, window × ${ZOOMS[zi]}` : ''}`, 60000); setTimeout(next, 0); return; }
      let r = s.value;
      if (r.ok && r.margin < 0.05 && !thin) thin = { r, zi };
      if (!(r.ok && r.margin >= 0.05) && zi + 1 < ZOOMS.length) { steps = search(ZOOMS[++zi]); setTimeout(next, 0); return; }
      if (!(r.ok && r.margin >= 0.05) && thin) ({ r, zi } = thin);
      if (!r.ok) return end(r.why.replace('in the window', `in the window or one ${ZOOMS[ZOOMS.length - 1]} times as large`));
      S.outer = r.outer; S.hole = r.hole;
      S.draft = null; S.holeMode = false; S.sel = null; S.pin = S.hl = null;
      tool.shape = r.outer.type;
      if (app.tool !== tool) app.setTool(tool.id);
      if (zi) {
        // found outside the window: show all of it
        const o = r.outer, xs = o.pts ? o.pts.map(q => q[0]) : [o.cx - o.r, o.cx + o.r], ys = o.pts ? o.pts.map(q => q[1]) : [o.cy - o.r, o.cy + o.r];
        const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), k = 1.45 * Math.max((x1 - x0) / app.W, (y1 - y0) / app.H);
        app.setRadius((x0 + x1) / 2, (y0 + y1) / 2, k * Math.min(app.W, app.H) / 2);
        app.requestDraw(true);
      }
      changed(app);
      const deg = (Math.asin(Math.min(1, r.margin)) * 180 / Math.PI).toPrecision(2);
      end(`${r.n ? `${r.n} vertices${r.convex ? '' : ', not convex'}${r.symmetric ? ', symmetric under a half turn' : ''}` : `A circle of radius ${fmt(r.outer.r)}`}${zi ? ' (zoomed out to show it)' : ''}; the flow crosses ${r.direction === 'in' ? 'inwards' : 'outwards'} at ${deg}° or more${r.hole ? '' : '. No hole round the fixed point passed: no closed orbit is claimed'}`);
    };
    setTimeout(next, 30);   // after the button and the toast have been painted
  },
};

// ---------- pointer details ----------

function hover(ev, app) {
  const { px, py } = ev;
  if (S.draft) {
    S.draft.cursor = snapVertex(app, ev);
    const f = S.draft.pts[0], [fx0, fy0] = f ? app.toS(...f) : [Infinity, Infinity];
    S.draft.closing = S.draft.pts.length >= 3 && Math.hypot(px - fx0, py - fy0) < PX + 2;
    app.canvas.style.cursor = S.draft.closing ? 'pointer' : 'crosshair';
    app.requestDraw();
    return;
  }
  const h = hit(app, px, py);
  app.canvas.style.cursor = !h ? '' : h.kind === 'center' || h.kind === 'inside' || h.kind === 'edge' ? 'move'
    : h.kind === 'rim' || h.kind === 'scale' ? 'nwse-resize' : h.kind === 'vertex' || h.kind === 'mid' ? 'grab' : '';
  // f·n/|f| where the pointer is on a boundary curve
  const prev = S.hover;
  S.hover = null;
  const L = S.live;
  if (L && L.mr && L.mr.ok) {
    const nb = nearestOnBoundary(L.mr.region, ev.x, ev.y);
    if (nb.d / app.view.s < 7) S.hover = { which: nb.which, s: nb.s, px, py };
  }
  if (S.hover || prev) app.requestDraw();
}

function down(ev, app) {
  const { px, py } = ev, dbl = isDouble(px, py);
  S.hover = null;
  // placing a polygon's vertices
  if (S.draft) {
    const d = S.draft, f = app.toS(...d.pts[0]), l = app.toS(...d.pts[d.pts.length - 1]);
    if (d.pts.length >= 3 && (dbl || Math.hypot(px - f[0], py - f[1]) < PX + 2)) { finishDraft(app); return false; }
    if (Math.hypot(px - l[0], py - l[1]) < 4) return false;
    d.pts.push(snapVertex(app, ev));
    S.grab = { kind: 'draftv' };
    app.requestDraw();
    return true;
  }
  // in hole mode every press starts the hole (a press inside the region would otherwise move it)
  const h = S.holeMode && S.outer ? null : hit(app, px, py);
  S.sel = null;
  const prev = snapshot();
  if (h && h.kind === 'edge' && dbl) {
    // a double click on an edge puts a vertex there
    const sh = S[h.which], a = sh.pts[h.i], b = sh.pts[(h.i + 1) % sh.pts.length];
    sh.pts.splice(h.i + 1, 0, [roundPx(app, a[0] + h.u * (b[0] - a[0])), roundPx(app, a[1] + h.u * (b[1] - a[1]))]);
    S.sel = { which: h.which, i: h.i + 1 };
    S.grab = { kind: 'vertex', which: h.which, i: h.i + 1, prev };
  } else if (h && h.kind === 'vertex') {
    S.sel = { which: h.which, i: h.i };
    S.grab = { kind: 'vertex', which: h.which, i: h.i, prev };
  } else if (h && h.kind === 'mid') {
    const sh = S[h.which], a = sh.pts[h.i], b = sh.pts[(h.i + 1) % sh.pts.length];
    sh.pts.splice(h.i + 1, 0, [roundPx(app, (a[0] + b[0]) / 2), roundPx(app, (a[1] + b[1]) / 2)]);
    S.sel = { which: h.which, i: h.i + 1 };
    S.grab = { kind: 'vertex', which: h.which, i: h.i + 1, prev };
  } else if (h && (h.kind === 'center' || h.kind === 'rim')) {
    S.grab = { kind: h.kind === 'center' ? 'move-circle' : 'size', which: h.which, prev };
  } else if (h && h.kind === 'scale') {
    const sh = S.hole, d0 = Math.hypot(ev.x - sh.x, ev.y - sh.y);
    S.grab = { kind: 'scale', which: 'hole', prev, r0: sh.r, d0: Math.max(d0, 2 * app.view.s) };
  } else if (h && (h.kind === 'inside' || h.kind === 'edge')) {
    // drag the polygon; dragging the region (between the curves) takes a drawn hole along
    const withHole = h.which === 'outer' && S.hole && S.hole.type !== 'around';
    S.grab = { kind: 'move', which: h.which, withHole, x0: ev.x, y0: ev.y, prev };
  } else {
    // a new shape: the outer curve (the hole goes with the old one), or the hole in hole mode
    const which = S.holeMode && S.outer ? 'hole' : 'outer';
    if (tool.shape === 'polygon') {
      S.draft = { which, pts: [snapVertex(app, ev)], cursor: null };
      S.grab = { kind: 'draftv' };
      app.requestDraw();
      return true;
    }
    const [x, y] = snapToFP(app, px, py);
    S[which] = { type: 'circle', cx: x, cy: y, r: 0 };
    if (which === 'outer') S.hole = null;
    S.grab = { kind: 'new', which, prev };
  }
  changed(app);
  return true;
}

function move(ev, app) {
  const g = S.grab, { px, py } = ev;
  if (g.kind === 'draftv') { const d = S.draft; if (d) d.pts[d.pts.length - 1] = snapVertex(app, ev); app.requestDraw(); return; }
  const sh = S[g.which];
  if (!sh) return;
  if (g.kind === 'vertex') sh.pts[g.i] = snapVertex(app, ev);
  else if (g.kind === 'move-circle') [sh.cx, sh.cy] = snapToFP(app, px, py);
  else if (g.kind === 'new' || g.kind === 'size') {
    const [sx, sy] = app.toS(sh.cx, sh.cy), d = Math.hypot(px - sx, py - sy);
    sh.r = (g.kind === 'size' ? Math.max(d, 2) : d) * app.view.s;
  } else if (g.kind === 'scale') sh.r = +Math.max(g.r0 * Math.hypot(ev.x - sh.x, ev.y - sh.y) / g.d0, 1e-9).toPrecision(3);
  else if (g.kind === 'move') {
    const dx = roundPx(app, ev.x - g.x0), dy = roundPx(app, ev.y - g.y0);
    const shift = (cur, orig) => { if (orig.type === 'polygon') cur.pts = orig.pts.map(([x, y]) => [+(x + dx).toPrecision(12), +(y + dy).toPrecision(12)]); else if (orig.type === 'circle') { cur.cx = orig.cx + dx; cur.cy = orig.cy + dy; } };
    shift(sh, g.prev[g.which]);
    if (g.withHole) shift(S.hole, g.prev.hole);
  }
  changed(app);
}

// ---------- URL ----------
// rg = outer[|hole]; a shape is c<cx>,<cy>,<r> | p<x>,<y>;<x>,<y>;… | a<x>,<y>,<r> (the hole round the fixed point
// nearest (x, y)). Numbers are written exactly, so a corner placed on a nullcline is still on it after a round trip.

const num = v => String(v);
function encodeShape(sh) {
  if (sh.type === 'circle') return 'c' + [sh.cx, sh.cy, sh.r].map(num).join(',');
  if (sh.type === 'around') return 'a' + [sh.x, sh.y, sh.r].map(num).join(',');
  return 'p' + sh.pts.map(p => p.map(num).join(',')).join(';');
}
function decodeShape(s, isHole) {
  if (!s) return null;
  const t = s[0], body = s.slice(1);
  if (t === 'c' || t === 'a') {
    const [x, y, r] = body.split(',').map(Number);
    if (![x, y, r].every(isFinite) || !(r > 0)) return null;
    return t === 'c' ? { type: 'circle', cx: x, cy: y, r } : isHole ? { type: 'around', x, y, r } : null;
  }
  if (t === 'p') {
    const pts = body.split(';').map(v => v.split(',').map(Number));
    return pts.length && pts.every(p => p.length === 2) ? { type: 'polygon', pts } : null;
  }
  return null;
}

// ---------- presets ----------
// A preset names its region; the region is built from the preset's parameter values.

const REGION_PRESETS = {
  // Strogatz 7.3.2–7.3.3. The pentagon V0 = (0, 0), V1 = (x₁, 0), V2 = (x₁, y₁), V3 = (b, b/a), V4 = (0, b/a), where V2 is
  // where the line of slope −1 from V3, y = b/a + b − x, meets the nullcline ẋ = 0, y = x/(a + x²) (as built and
  // checked edge by edge in test/region.test.js), minus the hole holeAround builds round the fixed point (b, b/(a + b²)).
  glycolysis({ a, b }) {
    const h = x => (b / a + b - x) * (a + x * x) - x;   // > 0 for b < x < x₁
    let lo = b, hi = b / a + b;
    for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (h(m) > 0) lo = m; else hi = m; }
    const x1 = (lo + hi) / 2, y1 = b / a + b - x1;
    return {
      outer: { type: 'polygon', pts: [[0, 0], [x1, 0], [x1, y1], [b, b / a], [0, b / a]] },
      hole: { type: 'around', x: b, y: b / (a + b * b), r: 0.05 },
    };
  },
};

export default tool;
