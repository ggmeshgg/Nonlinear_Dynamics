// Drawing on the phase plane: colours, grid, field arrows, paths and fixed-point markers.
// Every function takes the 2D context and the app (for toS/toW, W, H); nothing here holds state.
import { fx, gy, symHtml } from '../core.js';

const COLOR_KEYS = ['canvas', 'grid', 'axis', 'field', 'nx', 'ny', 'traj', 'auto', 'stable', 'unstable', 'energy',
  'fp-stable', 'fp-unstable', 'fp-saddle', 'fp-center', 'fp-degen', 'muted', 'ink', 'line', 'accent', 'bad'];

// the CSS colour variables, read fresh so a change of colour scheme shows at the next frame
export function colors() {
  const cs = getComputedStyle(document.documentElement), c = {};
  for (const k of COLOR_KEYS) c[k] = cs.getPropertyValue('--' + k).trim();
  return c;
}
export const fpColor = (p, C) => ({ stable: C['fp-stable'], unstable: C['fp-unstable'], saddle: C['fp-saddle'], center: C['fp-center'], degen: C['fp-degen'] })[p.stab];
export const plainSym = n => symHtml(n).replace(/<sub>(.*)<\/sub>/, '_$1');

export function drawGrid(ctx, app, C) {
  const { toS, W, H } = app, b = app.bounds(), span = Math.max(b.x1 - b.x0, b.y1 - b.y0);
  const raw = span / 10, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 5, 10].map(m => m * mag).find(s => s >= raw);
  ctx.lineWidth = 1; ctx.strokeStyle = C.grid; ctx.beginPath();
  for (let x = Math.ceil(b.x0 / step) * step; x <= b.x1; x += step) { const [px] = toS(x, 0); ctx.moveTo(Math.round(px) + .5, 0); ctx.lineTo(Math.round(px) + .5, H); }
  for (let y = Math.ceil(b.y0 / step) * step; y <= b.y1; y += step) { const [, py] = toS(0, y); ctx.moveTo(0, Math.round(py) + .5); ctx.lineTo(W, Math.round(py) + .5); }
  ctx.stroke();
  const [ox, oy] = toS(0, 0);
  ctx.strokeStyle = C.axis; ctx.beginPath();
  ctx.moveTo(0, Math.round(oy) + .5); ctx.lineTo(W, Math.round(oy) + .5);
  ctx.moveTo(Math.round(ox) + .5, 0); ctx.lineTo(Math.round(ox) + .5, H);
  ctx.stroke();
  ctx.fillStyle = C.muted; ctx.font = '11px ui-monospace, "SF Mono", Menlo, Consolas, monospace';
  const lx = Math.min(Math.max(ox + 4, 4), W - 40), ly = Math.min(Math.max(oy - 4, 14), H - 4);
  const fmtT = v => +v.toPrecision(3);
  ctx.textAlign = 'center';
  for (let x = Math.ceil(b.x0 / step) * step; x <= b.x1; x += step) if (Math.abs(x) > step / 2) ctx.fillText(fmtT(x), toS(x, 0)[0], ly);
  ctx.textAlign = 'left';
  for (let y = Math.ceil(b.y0 / step) * step; y <= b.y1; y += step) if (Math.abs(y) > step / 2) ctx.fillText(fmtT(y), lx, toS(0, y)[1] + 4);
  ctx.font = 'italic 15px "Times New Roman", serif'; ctx.fillStyle = C.ink;
  ctx.fillText(plainSym(app.state.vars[0]), W - 18, ly - 12);
  // the y name stands left of its axis (right of the numbers when there is no room), below the toolbar if that covers it
  const yn = plainSym(app.state.vars[1]), w = ctx.measureText(yn).width, left = lx - 10 - w, yx = left >= 4 ? left : lx + 36;
  const tb = app.toolbarBox();
  ctx.fillText(yn, yx, yx < tb.right + 4 && yx + w > tb.left - 4 ? tb.bottom + 18 : 18);
}

// line segments [x0, y0, x1, y1, ...] in world coordinates, as contour() returns them
export function strokeSegs(ctx, app, s) {
  const { toS } = app;
  ctx.beginPath();
  for (let k = 0; k < s.length; k += 4) {
    const [a, b] = toS(s[k], s[k + 1]), [c, d] = toS(s[k + 2], s[k + 3]);
    ctx.moveTo(a, b); ctx.lineTo(c, d);
  }
  ctx.stroke();
}

export function drawField(ctx, app, C) {
  const { toW, W, H } = app, sp = 30, L = 11;
  const items = [];
  let maxLog = -Infinity, minLog = Infinity;
  for (let py = sp / 2; py < H; py += sp) for (let px = sp / 2; px < W; px += sp) {
    const [x, y] = toW(px, py), f = fx(x, y), g = gy(x, y), m = Math.hypot(f, g);
    if (!isFinite(m) || m === 0) continue;
    const lg = Math.log(m);
    maxLog = Math.max(maxLog, lg); minLog = Math.min(minLog, lg);
    items.push([px, py, f / m, -g / m, lg]);
  }
  ctx.strokeStyle = C.field; ctx.lineWidth = 1.2;
  for (const [px, py, ux, uy, lg] of items) {
    ctx.globalAlpha = 0.35 + 0.6 * (maxLog > minLog ? (lg - minLog) / (maxLog - minLog) : 1);
    const x0 = px - ux * L / 2, y0 = py - uy * L / 2, x1 = px + ux * L / 2, y1 = py + uy * L / 2;
    ctx.beginPath();
    ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
    ctx.lineTo(x1 - ux * 4 - uy * 3, y1 - uy * 4 + ux * 3);
    ctx.moveTo(x1, y1); ctx.lineTo(x1 - ux * 4 + uy * 3, y1 - uy * 4 - ux * 3);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// path in world coords; dir = −1 means points run backward in time (arrows flipped)
export function drawPath(ctx, app, pts, dir, color, width, alpha, maxArrows = 12) {
  if (!pts || pts.length < 4) return;
  const { toS, W, H } = app;
  ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width;
  ctx.beginPath();
  let [px, py] = toS(pts[0], pts[1]);
  ctx.moveTo(px, py);
  let acc = 0;
  const arrows = [];
  for (let k = 2; k < pts.length; k += 2) {
    const [qx, qy] = toS(pts[k], pts[k + 1]);
    const d = Math.hypot(qx - px, qy - py);
    if (d > 2000) { ctx.moveTo(qx, qy); px = qx; py = qy; continue; }
    ctx.lineTo(qx, qy);
    acc += d;
    if (acc > 110 && d > 0.01 && arrows.length < maxArrows) { acc = 0; arrows.push([qx, qy, (qx - px) / d * dir, (qy - py) / d * dir]); }
    px = qx; py = qy;
  }
  ctx.stroke();
  for (const [x, y, ux, uy] of arrows) {
    if (x < -10 || y < -10 || x > W + 10 || y > H + 10) continue;
    const s = 3 + width * 1.5;
    ctx.beginPath();
    ctx.moveTo(x + ux * s, y + uy * s);
    ctx.lineTo(x - ux * s - uy * s * 0.7, y - uy * s + ux * s * 0.7);
    ctx.lineTo(x - ux * s + uy * s * 0.7, y - uy * s - ux * s * 0.7);
    ctx.closePath(); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// a fixed point's marker at screen position (x, y), on any canvas (plane, trace–determinant inset, bifurcation diagram)
export function drawFP(c, x, y, p, C, r) {
  const col = fpColor(p, C);
  c.lineWidth = 2; c.strokeStyle = col; c.fillStyle = col;
  c.beginPath();
  if (p.stab === 'saddle') {
    c.moveTo(x, y - r - 1); c.lineTo(x + r + 1, y); c.lineTo(x, y + r + 1); c.lineTo(x - r - 1, y); c.closePath();
    c.fillStyle = C.canvas; c.fill(); c.stroke();
    c.beginPath(); c.moveTo(x, y - r - 1); c.lineTo(x, y + r + 1); c.lineTo(x + r + 1, y); c.closePath(); c.fillStyle = col; c.fill();
    return;
  }
  c.arc(x, y, r, 0, 2 * Math.PI);
  if (p.stab === 'stable') c.fill();
  else { c.fillStyle = C.canvas; c.fill(); c.stroke(); }
  if (p.stab === 'center') { c.beginPath(); c.arc(x, y, 2, 0, 2 * Math.PI); c.fillStyle = col; c.fill(); }
}
