// Small helpers for the line plots in the dock tabs (x(t), y(t) and averaging): ticks, strips with axes,
// a polyline through the actual samples. Nothing here holds state.

export const MONO = '11px ui-monospace, "SF Mono", Menlo, Consolas, monospace';
export const SERIF = 'italic 14px "Times New Roman", serif';

export function niceTicks(lo, hi, n) {
  if (!(hi > lo) || !isFinite(lo) || !isFinite(hi)) return [];
  const raw = (hi - lo) / Math.max(1, n), mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const steps = [0.5, 1, 2, 5, 10].map(m => m * mag);
  let i = steps.findIndex(s => s >= raw);
  // at least two ticks, so a strip always shows its scale
  while (i > 0 && Math.floor(hi / steps[i]) - Math.ceil(lo / steps[i]) < 1) i--;
  const step = steps[i];
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9 * step; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}
export const tickText = v => String(+v.toPrecision(4)).replace('-', '−');

// the canvas's CSS size, with its backing store matched to it
export function fitCanvas(cv, DPR) {
  const r = cv.getBoundingClientRect(), W = Math.max(1, r.width), H = Math.max(1, r.height);
  const w = Math.round(W * DPR), h = Math.round(H * DPR);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  return [W, H];
}

// value range of v[k] for t[k] in [t0, t1] (one sample beyond each end, so lines that leave the edge count)
export function rangeIn(t, v, t0, t1, out = [Infinity, -Infinity]) {
  const n = t.length;
  for (let k = 0; k < n; k++) {
    const tk = t[k];
    const inside = (tk >= t0 && tk <= t1) || (k > 0 && (t[k - 1] - t0) * (tk - t0) < 0) || (k > 0 && (t[k - 1] - t1) * (tk - t1) < 0);
    if (!inside || !isFinite(v[k])) continue;
    if (v[k] < out[0]) out[0] = v[k];
    if (v[k] > out[1]) out[1] = v[k];
  }
  return out;
}
// pad a range by 8 %, and give a flat one a height
export function padRange([lo, hi]) {
  if (!isFinite(lo) || !isFinite(hi)) return [-1, 1];
  if (hi - lo < 1e-12 * (Math.abs(lo) + Math.abs(hi)) || hi - lo === 0) { const d = Math.abs(lo) * 0.1 || 1; return [lo - d, hi + d]; }
  const p = 0.08 * (hi - lo);
  return [lo - p, hi + p];
}

// a strip: the box { x, y, w, h } with value range [lo, hi], grid lines and value ticks on the left
export function strip(c, C, box, lo, hi, nTicks) {
  const Y = v => box.y + (hi - v) / (hi - lo) * box.h;
  c.font = MONO; c.lineWidth = 1; c.textAlign = 'right';
  for (const v of niceTicks(lo, hi, nTicks)) {
    const py = Math.round(Y(v)) + .5;
    c.strokeStyle = C.grid; c.beginPath(); c.moveTo(box.x, py); c.lineTo(box.x + box.w, py); c.stroke();
    c.fillStyle = C.muted; c.fillText(tickText(v), box.x - 5, py + 4);
  }
  if (lo < 0 && hi > 0) { c.strokeStyle = C.axis; c.beginPath(); c.moveTo(box.x, Math.round(Y(0)) + .5); c.lineTo(box.x + box.w, Math.round(Y(0)) + .5); c.stroke(); }
  c.strokeStyle = C.axis; c.strokeRect(box.x + .5, box.y + .5, box.w - 1, box.h - 1);
  return Y;
}

// polyline through (t[k], v[k]) with X, Y maps, skipping non-finite samples
export function polyline(c, t, v, X, Y) {
  c.beginPath();
  let pen = false;
  for (let k = 0; k < t.length; k++) {
    if (!isFinite(v[k])) { pen = false; continue; }
    const px = X(t[k]), py = Y(v[k]);
    if (pen) c.lineTo(px, py); else { c.moveTo(px, py); pen = true; }
  }
  c.stroke();
}
