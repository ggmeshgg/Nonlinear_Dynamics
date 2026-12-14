// Drawing the Region tool's shapes on the plane: each boundary curve stroked by what the flow does through it
// (boundaryFlow's arcs: in, out, along, fixed, unknown — told apart by dash pattern as well as colour), the field along
// it, crossings and touches, edit handles, the polygon being drawn, the snap hint, f·n/|f| under the pointer, and the
// places the card points at. Reads the state the tool keeps (S) and computes nothing but geometry.
import { fx, gy, fmtIndex, boundaryPath, boundaryPoint, boundaryFlowAt, fmt } from '../../core.js';

const FONT = '600 13px system-ui, -apple-system, "Segoe UI", sans-serif';
const SMALL = '12px system-ui, -apple-system, "Segoe UI", sans-serif';

// the boundary's styles, shared with the card's legend
export const FLOW_STYLE = {
  in: { dash: [], key: 'in' },
  out: { dash: [7, 5], key: 'out' },
  along: { dash: [1.5, 4.5], key: 'along' },
  fixed: { dash: [9, 3, 2, 3], key: 'bad' },
  unknown: { dash: [9, 3, 2, 3], key: 'bad' },
};

export function regionColors(C) {
  const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
  return { in: v('--rg-in') || '#1e8a3c', out: v('--rg-out') || '#c0258f', along: v('--rg-along') || '#6b6b72', hl: v('--rg-hl') || 'rgba(14,116,144,.3)', bad: C.bad };
}

function label(ctx, app, text, x, y, col, C, font = FONT) {
  ctx.font = font; ctx.textAlign = 'left';
  const w = ctx.measureText(text).width + 14, h = 22;
  const lx = Math.min(app.W - w - 6, Math.max(6, x)), ly = Math.min(app.H - h - 6, Math.max(6, y));
  ctx.setLineDash([]); ctx.fillStyle = C.canvas; ctx.strokeStyle = col; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(lx, ly, w, h, 5); ctx.fill(); ctx.stroke();
  ctx.fillStyle = col; ctx.fillText(text, lx + 7, ly + 15.5);
}
function cross(ctx, x, y, r = 6) { ctx.beginPath(); ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x - r, y + r); ctx.lineTo(x + r, y - r); ctx.stroke(); }
function polyPath(ctx, app, pts, close) {
  ctx.beginPath();
  pts.forEach((p, i) => { const [x, y] = app.toS(p[0], p[1]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
  if (close) ctx.closePath();
}
// the raw shape, as the user drew it (also when makeRegion refused it)
function rawPath(ctx, app, sh) {
  if (sh.type === 'circle') { const [x, y] = app.toS(sh.cx, sh.cy); ctx.beginPath(); ctx.arc(x, y, sh.r / app.view.s, 0, 2 * Math.PI); }
  else polyPath(ctx, app, sh.pts, true);
}

export function drawRegion(ctx, app, C, S) {
  const L = S.live, K = regionColors(C), active = app.tool.id === 'region';
  ctx.save();
  ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
  if (L && L.mr && L.mr.ok) drawHighlights(ctx, app, K, S, L.mr.region);
  if (L && L.mr && L.mr.ok) drawValid(ctx, app, C, K, S, L, active);
  else if (L && L.mr) drawInvalid(ctx, app, C, S, L);
  else if (S.outer) {   // no system yet: the shapes, plain
    ctx.strokeStyle = C.accent; ctx.lineWidth = 2;
    for (const sh of [S.outer, S.hole]) if (sh && sh.type !== 'around') { rawPath(ctx, app, sh); ctx.stroke(); }
  }
  if (S.draft) drawDraft(ctx, app, C, S);
  if (S.snap && (S.draft || S.grab)) {
    const [x, y] = app.toS(S.snap.x, S.snap.y);
    ctx.setLineDash([]); ctx.strokeStyle = C.accent; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x, y, 7, 0, 2 * Math.PI); ctx.stroke();
    label(ctx, app, 'snap: ' + S.snap.label, x + 10, y + 8, C.accent, C, SMALL);
  }
  if (S.hover && L && L.mr && L.mr.ok && !S.grab) drawHover(ctx, app, C, K, S, L.mr.region);
  ctx.restore();
}

function drawValid(ctx, app, C, K, S, L, active) {
  const R = L.mr.region, { toS, W, H } = app;
  for (const which of ['outer', 'hole']) {
    const Cv = R[which];
    if (!Cv) continue;
    const fl = L.flow && L.flow[which], step = Math.max(Cv.L / 4000, 1.5 * app.view.s);
    // a halo in the canvas colour sets the boundary off from nullclines and manifolds under it
    ctx.strokeStyle = C.canvas; ctx.lineWidth = 7; ctx.setLineDash([]); ctx.globalAlpha = 0.85;
    polyPath(ctx, app, boundaryPath(R, which, 0, Cv.L, step), true); ctx.stroke();
    ctx.globalAlpha = 1; ctx.lineWidth = 3;
    if (fl && fl.ok) for (const a of fl.arcs) {
      const st = FLOW_STYLE[a.flow] || FLOW_STYLE.unknown;
      ctx.strokeStyle = K[st.key]; ctx.setLineDash(st.dash);
      polyPath(ctx, app, boundaryPath(R, which, a.s0, a.s1, step), false);
      ctx.stroke();
    } else {
      // not resolved: no colour is a claim
      ctx.strokeStyle = C.muted; ctx.setLineDash([2, 3]);
      polyPath(ctx, app, boundaryPath(R, which, 0, Cv.L, step), true);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // the field along the curve: the arrows whose turns the index counts
    const n = Math.min(90, Math.max(8, Math.round(Cv.L / app.view.s / 46)));
    ctx.strokeStyle = C.ink; ctx.globalAlpha = 0.55; ctx.lineWidth = 1.3;
    for (let k = 0; k < n; k++) {
      const q = boundaryPoint(R, which, Cv.L * (k + 0.5) / n), [px, py] = toS(q.x, q.y);
      if (px < -20 || py < -20 || px > W + 20 || py > H + 20) continue;
      const f = fx(q.x, q.y), g = gy(q.x, q.y), m = Math.hypot(f, g);
      if (!isFinite(m) || m === 0) continue;
      const ux = f / m, uy = -g / m, ex = px + 14 * ux, ey = py + 14 * uy;
      ctx.beginPath();
      ctx.moveTo(px, py); ctx.lineTo(ex, ey);
      ctx.moveTo(ex - 5 * ux - 3.3 * uy, ey - 5 * uy + 3.3 * ux); ctx.lineTo(ex, ey); ctx.lineTo(ex - 5 * ux + 3.3 * uy, ey - 5 * uy - 3.3 * ux);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // where the flow changes side (○), touches the boundary (◇), or meets a fixed point or a singularity (×)
    if (fl && fl.ok) for (const e of fl.events) {
      if (e.s === undefined) continue;
      const [x, y] = toS(e.x, e.y);
      ctx.lineWidth = 1.8;
      if (e.kind === 'cross') { ctx.fillStyle = C.canvas; ctx.strokeStyle = C.ink; ctx.beginPath(); ctx.arc(x, y, 4, 0, 2 * Math.PI); ctx.fill(); ctx.stroke(); }
      else if (e.kind === 'touch') { ctx.fillStyle = C.canvas; ctx.strokeStyle = C.ink; ctx.beginPath(); ctx.moveTo(x, y - 5); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 5); ctx.lineTo(x - 5, y); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      else { ctx.strokeStyle = C.bad; ctx.lineWidth = 2.5; cross(ctx, x, y); }
    }
    // a circle's centre (as the index circle always had); a failed index marked where it failed
    if (Cv.type === 'circle') {
      const [sx, sy] = toS(Cv.cx, Cv.cy);
      ctx.strokeStyle = C.accent; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(sx - 5, sy); ctx.lineTo(sx + 5, sy); ctx.moveTo(sx, sy - 5); ctx.lineTo(sx, sy + 5); ctx.stroke();
    }
    const ix = L.index && L.index[which];
    if (ix && ix.fail && 'x' in ix.fail) { const [px, py] = toS(ix.fail.x, ix.fail.y); ctx.strokeStyle = C.bad; ctx.lineWidth = 2.5; cross(ctx, px, py); }
  }
  // edit handles: vertices (square), edge midpoints (small circle; drag one to add a vertex)
  if (active) for (const which of ['outer', 'hole']) {
    const sh = S[which];
    if (!sh || sh.type !== 'polygon') continue;
    drawHandles(ctx, app, C, sh.pts, S.sel && S.sel.which === which ? S.sel.i : -1);
  }
  // a hole too small to see is pointed at
  if (R.hole) {
    const b = R.hole.bbox, [x0, y0] = toS(b.x0, b.y0), [x1, y1] = toS(b.x1, b.y1), size = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    if (size < 14) {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      ctx.strokeStyle = C.muted; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.arc(cx, cy, 15, 0, 2 * Math.PI); ctx.stroke(); ctx.setLineDash([]);
      label(ctx, app, 'hole (zoom in)', cx + 16, cy + 4, C.muted, C, SMALL);
    }
  }
  if (L.holeWhy && L.around && L.around.p) {
    const [x, y] = toS(L.around.p.x, L.around.p.y);
    ctx.strokeStyle = C.bad; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.arc(x, y, 12, 0, 2 * Math.PI); ctx.stroke(); ctx.setLineDash([]);
  }
  // the index on the outer curve, kept on screen
  const ix = L.index && L.index.outer, ok = ix && ix.index !== null, b = R.outer.bbox;
  let ax, ay;
  if (R.outer.type === 'circle') { const [sx, sy] = toS(R.outer.cx, R.outer.cy), r = R.outer.r / app.view.s; ax = sx + r * Math.SQRT1_2 + 6; ay = sy - r * Math.SQRT1_2 - 28; }
  else { [ax, ay] = toS(b.x1, b.y1); ax += 6; ay -= 28; }
  if (ix) label(ctx, app, ok ? `I = ${fmtIndex(ix.index)}` : 'no index', ax, ay, ok ? C.accent : C.bad, C);
}

function drawHandles(ctx, app, C, pts, sel) {
  const sp = pts.map(p => app.toS(p[0], p[1]));
  ctx.setLineDash([]); ctx.lineWidth = 1.5;
  sp.forEach(([x, y], i) => {
    const a = sp[i], b = sp[(i + 1) % sp.length];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 28) {
      ctx.fillStyle = C.canvas; ctx.strokeStyle = C.muted;
      ctx.beginPath(); ctx.arc((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 3, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = i === sel ? C.accent : C.canvas; ctx.strokeStyle = i === sel ? C.accent : C.ink;
    ctx.beginPath(); ctx.rect(x - 4, y - 4, 8, 8); ctx.fill(); ctx.stroke();
  });
}

function drawInvalid(ctx, app, C, S, L) {
  const w = L.mr.where || {}, shapes = { outer: S.outer, hole: L.holeShape || (S.hole && S.hole.type !== 'around' ? S.hole : null) };
  ctx.strokeStyle = C.bad; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
  for (const k of ['outer', 'hole']) if (shapes[k]) { rawPath(ctx, app, shapes[k]); ctx.stroke(); }
  ctx.setLineDash([]);
  const sh = shapes[w.which];
  if (sh && sh.type === 'polygon') {
    if (w.edges) for (const [i, j] of w.edges) {
      ctx.lineWidth = 5; ctx.strokeStyle = C.bad; ctx.globalAlpha = 0.6;
      polyPath(ctx, app, [sh.pts[i], sh.pts[j]], false); ctx.stroke(); ctx.globalAlpha = 1;
    }
    if (w.vertex !== undefined && sh.pts[w.vertex]) {
      const [x, y] = app.toS(...sh.pts[w.vertex]);
      ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 9, 0, 2 * Math.PI); ctx.stroke();
    }
  }
  if (isFinite(w.x) && isFinite(w.y)) { const [x, y] = app.toS(w.x, w.y); ctx.lineWidth = 2.5; ctx.strokeStyle = C.bad; cross(ctx, x, y); }
  if (app.tool.id === 'region') for (const k of ['outer', 'hole']) {
    const s = S[k];
    if (s && s.type === 'polygon') drawHandles(ctx, app, C, s.pts, S.sel && S.sel.which === k ? S.sel.i : -1);
  }
  const b = S.outer.type === 'circle' ? [S.outer.cx + S.outer.r * Math.SQRT1_2, S.outer.cy + S.outer.r * Math.SQRT1_2] : [Math.max(...S.outer.pts.map(p => p[0])), Math.max(...S.outer.pts.map(p => p[1]))];
  const [lx, ly] = app.toS(...b);
  label(ctx, app, 'not a region', lx + 6, ly - 28, C.bad, C);
}

function drawDraft(ctx, app, C, S) {
  const d = S.draft, pts = d.pts;
  ctx.setLineDash([]); ctx.strokeStyle = C.ink; ctx.lineWidth = 2;
  polyPath(ctx, app, pts, false); ctx.stroke();
  if (d.cursor && !S.grab) {
    // the rubber band to the pointer, and faintly the edge that would close the polygon
    ctx.setLineDash([5, 4]);
    polyPath(ctx, app, [pts[pts.length - 1], d.cursor], false); ctx.stroke();
    if (pts.length >= 2) { ctx.globalAlpha = 0.35; polyPath(ctx, app, [d.cursor, pts[0]], false); ctx.stroke(); ctx.globalAlpha = 1; }
    ctx.setLineDash([]);
  }
  drawHandles(ctx, app, C, pts, -1);
  if (pts.length >= 3) {
    const [x, y] = app.toS(...pts[0]);
    ctx.strokeStyle = C.accent; ctx.lineWidth = d.closing ? 3 : 1.5;
    ctx.beginPath(); ctx.arc(x, y, 9, 0, 2 * Math.PI); ctx.stroke();
  }
  const [lx, ly] = app.toS(...pts[pts.length - 1]);
  label(ctx, app, d.which === 'hole' ? 'hole: click the first vertex to close' : 'click the first vertex to close', lx + 12, ly + 12, C.accent, C, SMALL);
}

function drawHover(ctx, app, C, K, S, R) {
  const h = S.hover, q = boundaryFlowAt(R, h.which, h.s), [x, y] = app.toS(q.x, q.y);
  ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(x, y, 3, 0, 2 * Math.PI); ctx.fill();
  const side = v => !isFinite(v) ? 'undefined' : v < 0 ? 'in' : v > 0 ? 'out' : '0';
  const one = v => isFinite(v) ? fmt(v) : 'undefined';
  const text = q.relPrev !== undefined
    ? `vertex: f·n/|f| = ${one(q.relPrev)} before, ${one(q.rel)} after`
    : `f·n/|f| = ${one(q.rel)} (${side(q.rel)})`;
  const col = !isFinite(q.rel) ? C.bad : q.rel < 0 ? K.in : q.rel > 0 ? K.out : C.ink;
  label(ctx, app, text, h.px + 14, h.py + 12, col, C, SMALL);
}

// places the card points at: arcs { which, s0, s1 }, whole curves { which }, points { x, y }
function drawHighlights(ctx, app, K, S, R) {
  for (const list of [S.pin, S.hl]) {
    if (!list) continue;
    ctx.save();
    ctx.strokeStyle = K.hl; ctx.fillStyle = K.hl; ctx.lineWidth = 12; ctx.lineCap = 'round'; ctx.setLineDash([]);
    for (const p of list) {
      if (p.s0 !== undefined && R[p.which]) {
        polyPath(ctx, app, boundaryPath(R, p.which, p.s0, p.s1, Math.max(R[p.which].L / 2000, app.view.s)), false); ctx.stroke();
        // an arc a few pixels long gets a ring as well, so it can be found
        if ((p.s1 - p.s0) / app.view.s < 24) {
          const m = boundaryPoint(R, p.which, (p.s0 + p.s1) / 2), [x, y] = app.toS(m.x, m.y);
          ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 14, 0, 2 * Math.PI); ctx.stroke(); ctx.lineWidth = 12;
        }
      }
      else if (p.x !== undefined) { const [x, y] = app.toS(p.x, p.y); ctx.beginPath(); ctx.arc(x, y, 12, 0, 2 * Math.PI); ctx.fill(); }
      else if (p.which && R[p.which]) { polyPath(ctx, app, boundaryPath(R, p.which, 0, R[p.which].L, Math.max(R[p.which].L / 2000, app.view.s)), true); ctx.stroke(); }
    }
    ctx.restore();
  }
}
