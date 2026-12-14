// Pointer tool "Region" (key I): a closed curve drawn on the plane and what the field does on it.
// Today the only shape is the circle, which measures the index; more shapes (polygon, hole) go in
// SHAPES and get their own branch in pointer/draw/card.
// The number comes from circleIndex in core.js; here it is placed, drawn and explained.
import { circleIndex, enclosedIndex, fpIndex, fmtIndex, fpTable, fmt, fx, gy } from '../../core.js';
import { badge as B } from '../sidebar.js';

const SHAPES = [{ id: 'circle', label: 'circle', title: 'Circle: press at the center, drag out the radius' }];

let ring = null;      // the index circle {x, y, r}, world coordinates (URL "ix")
let ix = null;        // circleIndex result plus .inside, from enclosedIndex
let dirty = true;
let grab = null;      // the press in progress: { kind: 'new' | 'move' | 'size', prev }
let cardEl = null, cardHtml = '';

function changed(app) { dirty = true; app.saveURL(); app.requestDraw(); }

function current(app) {
  if (dirty) {
    dirty = false;
    const q = ring;
    ix = q && app.model && q.r > 0 ? { ...circleIndex(q.x, q.y, q.r), inside: enclosedIndex(q.x, q.y, q.r, app.an || {}) } : null;
  }
  return ix;
}

// a press near a fixed point's marker means that point, exactly
function snapToFP(app, px, py) {
  const p = app.fpAt(px, py);
  return p ? [p.x, p.y] : app.toW(px, py);
}
// which part of the circle is under the pointer: its center moves it, its rim resizes it
function ringHit(app, px, py) {
  const q = ring;
  if (!q) return null;
  const [sx, sy] = app.toS(q.x, q.y), d = Math.hypot(px - sx, py - sy), r = q.r / app.view.s;
  return d < Math.min(10, r / 2) ? 'move' : Math.abs(d - r) < 8 ? 'size' : null;
}
// a press with no stretch is a slip, and leaves the old circle in place
function abandon(app) { ring = grab.prev; changed(app); }

const IX_WHY = {
  fixed: p => `The circle passes through a fixed point near (${fmt(p.x)}, ${fmt(p.y)}). The index is defined only on curves that avoid them.`,
  singular: p => `The field is undefined or jumps near (${fmt(p.x)}, ${fmt(p.y)}) on the circle, so its direction has no continuous angle there.`,
  fast: () => 'The field turns too fast along this circle to count the turns reliably. Try a smaller circle.',
};
function readout(q, ix) {
  if (!q || !ix) return `<div class="empty">With the circle tool on, press at a center and drag out the radius. A press on a fixed point centers on it exactly.</div>`;
  const where = `<span class="num">center (${fmt(q.x)}, ${fmt(q.y)}), R = ${fmt(q.r)}</span>`;
  if (ix.index === null)
    return `<span class="ixval none">No index on this circle</span><div class="num" style="margin:0">${where}</div><div class="badges"><div class="badge bad">${IX_WHY[ix.fail.kind](ix.fail)}</div></div>`;
  return `<span class="ixval">I = ${fmtIndex(ix.index)}</span>${where}<div class="badges">${insideBadge(ix)}</div>`;
}
// the theorem as a check: the index on the circle is the sum of the indices of the fixed points inside
function insideBadge({ index, inside: { fps, sum, unknown } }) {
  if (!fps.length) return index === 0
    ? B('good', 'No fixed points found inside')
    : B('bad', `No fixed points found inside, yet I = ${fmtIndex(index)}`, 'A point was missed, or the field has a singularity inside: a pole has an index too.');
  const { rows, curve } = fpTable(fps), kinds = new Map();
  for (const [p] of rows) kinds.set(p.type, { n: (kinds.get(p.type)?.n || 0) + 1, i: fpIndex(p) });
  const list = [...kinds].map(([t, { n, i }]) => `${n > 1 ? `${n} × ` : ''}${t} (${i === null ? '?' : fmtIndex(i)})`);
  if (curve) list.push('a curve of fixed points (?)');
  const text = `Inside: ${list.join(', ')}`;
  if (unknown) return B('', text, `Not a check: the linearization gives no index at ${unknown > 1 ? 'these points' : 'this point'}.${fps.length === 1 ? ' With nothing else inside, the I above is its index.' : ''}`);
  return sum === index
    ? B('good', text, `Sum ${fmtIndex(sum)}, equal to I`)
    : B('bad', text, `Sum ${fmtIndex(sum)}, not I = ${fmtIndex(index)}: a point was missed, or the field has a singularity inside.`);
}

export default {
  id: 'region',
  key: 'i',
  label: 'Region',
  title: 'Region: draw a circle and count the turns of the field along it (I)',
  help: 'index circle: press at the center, drag out the radius; drag the rim or the center to adjust',
  icon: '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="6.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-dasharray="3.2 2.2"/><path d="M8 10h4M10 8v4" stroke="currentColor" stroke-width="1.5"/></svg>',
  shapes: SHAPES,
  shape: 'circle',

  activate(app) { app.toast('Press at the center, drag out the radius'); },
  deactivate(app) { app.canvas.style.cursor = ''; },

  pointer(ev, app) {
    const { px, py } = ev;
    if (ev.type === 'hover') {
      const h = ringHit(app, px, py);
      app.canvas.style.cursor = h === 'move' ? 'move' : h === 'size' ? 'nwse-resize' : '';
    } else if (ev.type === 'down') {
      const kind = ringHit(app, px, py) || 'new', prev = ring;
      if (kind === 'new') { const [x, y] = snapToFP(app, px, py); ring = { x, y, r: 0 }; }
      grab = { kind, prev };
      changed(app);
      return true;
    } else if (ev.type === 'move' && grab) {
      const q = ring;
      if (grab.kind === 'move') [q.x, q.y] = snapToFP(app, px, py);
      else {
        const [sx, sy] = app.toS(q.x, q.y), d = Math.hypot(px - sx, py - sy);
        q.r = (grab.kind === 'size' ? Math.max(d, 2) : d) * app.view.s;
      }
      changed(app);
    } else if (ev.type === 'up' && grab) {
      if (grab.kind === 'new' && ring.r < 3 * app.view.s) abandon(app);
      grab = null;
    } else if (ev.type === 'cancel' && grab) {
      abandon(app); grab = null;
    }
    return false;
  },

  analyzed() { dirty = true; },

  draw(ctx, app, C) {
    const q = ring;
    if (!q) return;
    const ix = current(app), { toS, W, H } = app;
    const [sx, sy] = toS(q.x, q.y), r = q.r / app.view.s, ok = ix && ix.index !== null, col = ix && !ok ? C.bad : C.accent;
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(sx - 5, sy); ctx.lineTo(sx + 5, sy); ctx.moveTo(sx, sy - 5); ctx.lineTo(sx, sy + 5); ctx.stroke();
    if (!ix) return;
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, 2 * Math.PI); ctx.stroke();
    // the field along the circle: the arrows whose turns are being counted
    const n = Math.min(72, Math.max(8, Math.round(2 * Math.PI * r / 44)));
    ctx.lineWidth = 1.6;
    for (let k = 0; k < n; k++) {
      const t = 2 * Math.PI * k / n, x = q.x + q.r * Math.cos(t), y = q.y + q.r * Math.sin(t), [px, py] = toS(x, y);
      if (px < -20 || py < -20 || px > W + 20 || py > H + 20) continue;
      const f = fx(x, y), g = gy(x, y), m = Math.hypot(f, g);
      if (!isFinite(m) || m === 0) continue;
      const ux = f / m, uy = -g / m, ex = px + 15 * ux, ey = py + 15 * uy;
      ctx.beginPath();
      ctx.moveTo(px, py); ctx.lineTo(ex, ey);
      ctx.moveTo(ex - 5 * ux - 3.5 * uy, ey - 5 * uy + 3.5 * ux); ctx.lineTo(ex, ey); ctx.lineTo(ex - 5 * ux + 3.5 * uy, ey - 5 * uy - 3.5 * ux);
      ctx.stroke();
    }
    // where the index breaks down
    if (ix.fail && 'x' in ix.fail) {
      const [px, py] = toS(ix.fail.x, ix.fail.y);
      ctx.lineWidth = 2.5; ctx.beginPath();
      ctx.moveTo(px - 6, py - 6); ctx.lineTo(px + 6, py + 6); ctx.moveTo(px - 6, py + 6); ctx.lineTo(px + 6, py - 6);
      ctx.stroke();
    }
    // the number on the circle, kept on screen when the rim is not
    const label = ok ? `I = ${fmtIndex(ix.index)}` : 'no index';
    ctx.font = '600 14px system-ui, -apple-system, "Segoe UI", sans-serif'; ctx.textAlign = 'left';
    const w = ctx.measureText(label).width + 14, h = 22;
    const lx = Math.min(W - w - 6, Math.max(6, sx + r * Math.SQRT1_2 + 6));
    const ly = Math.min(H - h - 6, Math.max(6, sy - r * Math.SQRT1_2 - h - 6));
    ctx.fillStyle = C.canvas; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(lx, ly, w, h, 5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col; ctx.fillText(label, lx + 7, ly + 16);
  },

  // the readout belongs to the drawn circle: shown while there is one, or while the tool is on
  card(app) {
    if (!ring && app.tool !== this) return null;
    if (!cardEl) {
      cardEl = document.createElement('div');
      cardEl.innerHTML = `<div class="cardhead"><span>Index</span><span class="sp"></span><button class="mini" title="Remove the circle">×</button></div><div id="ixout"></div>`;
      cardEl.querySelector('button').addEventListener('click', () => { ring = null; changed(app); });
    }
    cardEl.querySelector('button').hidden = !ring;
    const html = readout(ring, current(app));
    if (html !== cardHtml) { cardEl.querySelector('#ixout').innerHTML = cardHtml = html; }
    return cardEl;
  },

  save() { return ring && ring.r > 0 ? { ix: [ring.x, ring.y, ring.r].map(v => +v.toPrecision(6)).join(',') } : null; },
  load(q) {
    const [x, y, r] = (q.get('ix') || '').split(',').map(Number);
    ring = isFinite(x) && isFinite(y) && r > 0 ? { x, y, r } : null;
    dirty = true;
  },
  preset() { ring = null; dirty = true; },
};
