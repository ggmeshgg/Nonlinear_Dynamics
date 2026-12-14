// The Region tool's card: the index on each curve against the fixed points inside, the flow through the boundary, and
// analyzeRegion's verdict in words, never stronger than the data; then the shape's coordinates, editable.
// While the analysis for the current shapes and system has not finished, the verdict is marked out of date.
import { fpIndex, fmtIndex, fpTable, fmt } from '../../core.js';
import { badge as B } from '../sidebar.js';
import { FLOW_STYLE } from './region-draw.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const pt = p => `(${fmt(p.x)}, ${fmt(p.y)})`;
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

// ---------- the index (a plain circle reads exactly as the index circle always did) ----------

const IX_WHY = {
  fixed: p => `The circle passes through a fixed point near (${fmt(p.x)}, ${fmt(p.y)}). The index is defined only on curves that avoid them.`,
  singular: p => `The field is undefined or jumps near (${fmt(p.x)}, ${fmt(p.y)}) on the circle, so its direction has no continuous angle there.`,
  fast: () => 'The field turns too fast along this circle to count the turns reliably. Try a smaller circle.',
};
const CURVE_WHY = {
  fixed: (p, c) => `The ${c} passes through a fixed point near (${fmt(p.x)}, ${fmt(p.y)}). The index is defined only on curves that avoid them.`,
  singular: (p, c) => `The field is undefined or jumps near (${fmt(p.x)}, ${fmt(p.y)}) on the ${c}, so its direction has no continuous angle there.`,
  fast: (p, c) => `The field turns too fast along the ${c} to count the turns reliably.`,
};
function circleReadout(q, ix) {
  const where = `<span class="num">center (${fmt(q.cx)}, ${fmt(q.cy)}), R = ${fmt(q.r)}</span>`;
  if (ix.index === null)
    return `<span class="ixval none">No index on this circle</span><div class="num" style="margin:0">${where}</div><div class="badges"><div class="badge bad">${IX_WHY[ix.fail.kind](ix.fail)}</div></div>`;
  return `<span class="ixval">I = ${fmtIndex(ix.index)}</span>${where}<div class="badges">${insideBadge(ix.index, ix.inside)}</div>`;
}
// the theorem as a check: the index on the curve is the sum of the indices of the fixed points inside
// → [class, text, detail], rendered as a badge (the circle, as always) or compactly (a region's curves)
function inside(index, { fps, sum, unknown }, label = 'Inside', none = 'No fixed points found inside') {
  if (!fps.length) return index === 0
    ? ['good', none]
    : ['bad', `${none}, yet I = ${fmtIndex(index)}`, 'A point was missed, or the field has a singularity inside: a pole has an index too.'];
  const { rows, curve } = fpTable(fps), kinds = new Map();
  for (const [p] of rows) kinds.set(p.type, { n: (kinds.get(p.type)?.n || 0) + 1, i: fpIndex(p) });
  const list = [...kinds].map(([t, { n, i }]) => `${n > 1 ? `${n} × ` : ''}${t} (${i === null ? '?' : fmtIndex(i)})`);
  if (curve) list.push('a curve of fixed points (?)');
  const text = `${label}: ${list.join(', ')}`;
  if (unknown) return ['', text, `Not a check: the linearization gives no index at ${unknown > 1 ? 'these points' : 'this point'}.${fps.length === 1 ? ' With nothing else inside, the I above is its index.' : ''}`];
  return sum === index
    ? ['good', text, `Sum ${fmtIndex(sum)}, equal to I`]
    : ['bad', text, `Sum ${fmtIndex(sum)}, not I = ${fmtIndex(index)}: a point was missed, or the field has a singularity inside.`];
}
const insideBadge = (...a) => B(...inside(...a));

function indexHtml(app, tool, S, L) {
  if (!S.outer) {
    if (S.draft) return `<div class="empty">Placing the ${S.draft.which === 'hole' ? 'hole' : 'polygon'}: ${plural(S.draft.pts.length, 'vertex', 'vertices')}. Click the first vertex, double-click or press Enter to close; Backspace removes the last vertex, Esc cancels.</div>`;
    return tool.shape === 'polygon'
      ? `<div class="empty">Click to place the vertices of a polygon; click the first vertex, double-click or press Enter to close. Vertices snap to fixed points, the origin, the axes and nullclines (hold Alt not to).</div>`
      : `<div class="empty">With the circle tool on, press at a center and drag out the radius. A press on a fixed point centers on it exactly.</div>`;
  }
  if (!app.model) return '<div class="empty">No system: type ẋ and ẏ.</div>';
  if (!L.mr) return '';
  if (L.circle !== undefined) return L.circle ? circleReadout(S.outer, L.circle) : '';
  if (!L.mr.ok) {
    const w = L.mr.where || {}, marked = w.vertex !== undefined || w.edges || w.x !== undefined;
    return `<span class="ixval none">Not a region</span><div class="badges">${B('bad', esc(L.mr.reason), `Nothing is computed until it is fixed${marked ? ' (the place is marked on the plot)' : ''}: drag the shape, or type its coordinates under Coordinates.`)}</div>`;
  }
  const row = (which, name, part, label, none) => {
    const ix = L.index[which];
    if (!ix) return '';
    if (ix.index === null) return `<div class="rg-curve"><span class="rg-k">${name}</span><span class="ixval none">no index</span></div><div class="badges">${B('bad', CURVE_WHY[ix.fail.kind](ix.fail, name))}</div>`;
    // agreeing: one line, the sum in the tooltip; anything else: the full badge
    const [cls, text, sub] = inside(ix.index, part, label, none);
    if (cls === 'good') return `<div class="rg-curve"><span class="rg-k">${name}</span><span class="ixval">I = ${fmtIndex(ix.index)}</span><span class="rg-ins"${sub ? ` title="${sub}"` : ''}>${text}${sub ? ' ✓' : ''}</span></div>`;
    return `<div class="rg-curve"><span class="rg-k">${name}</span><span class="ixval">I = ${fmtIndex(ix.index)}</span></div><div class="badges">${B(cls, text, sub)}</div>`;
  };
  return row('outer', L.index.hole ? 'outer curve' : (S.outer.type === 'circle' ? 'circle' : 'polygon'), L.fps.outer, 'Inside', 'No fixed points found inside') +
    row('hole', 'hole', L.fps.hole, 'In the hole', 'No fixed points found in the hole') +
    (L.holeWhy ? `<div class="badges">${B('bad', 'No hole round the fixed point', esc(L.holeWhy))}</div>` : '');
}

// ---------- the flow ----------

const swatch = (flow, K) => `<svg class="rg-sw" viewBox="0 0 24 6" aria-hidden="true"><line x1="1" y1="3" x2="23" y2="3" stroke="var(--rg-${FLOW_STYLE[flow].key === 'bad' ? 'bad' : FLOW_STYLE[flow].key})" stroke-width="3" stroke-dasharray="${FLOW_STYLE[flow].dash.join(' ')}"/></svg>`;
const LEGEND = `<div class="rg-legend" title="Flow through the boundary: in = into the region (on a hole: out of the hole), out = out of the region, along = the boundary runs along a trajectory">${swatch('in')}in ${swatch('out')}out ${swatch('along')}along <span title="crossing: the flow changes side">○&#8202;cross</span> <span title="touch: the flow is tangent here and on the same side on both sides">◇&#8202;touch</span> <span title="fixed point or singularity on the boundary">×&#8202;fixed</span></div>`;
function flowLine(name, fl) {
  if (!fl) return '';
  if (!fl.ok) return `<div class="rg-fl"><span class="rg-k">${name}</span> not resolved: ${esc(fl.why)}; nothing on it is a claim.</div>`;
  const n = k => fl.arcs.filter(a => a.flow === k).length, ev = k => fl.events.filter(e => e.kind === k && e.s !== undefined).length;
  const parts = [];
  const one = new Set(fl.arcs.map(a => a.flow)).size === 1 ? fl.arcs[0].flow : null;
  if (one) parts.push({ in: 'inward all round', out: 'outward all round', along: 'along a trajectory all round', fixed: 'fixed points all round', unknown: 'undefined all round' }[one] + (fl.arcs.length > 1 ? ' except at' : ''));
  else for (const [k, w] of [['in', 'in'], ['out', 'out'], ['along', 'along'], ['fixed', 'through fixed points'], ['unknown', 'undefined']]) if (n(k)) parts.push(`${w} on ${plural(n(k), 'arc')}`);
  const evs = [];
  for (const [k, w, ws] of [['cross', 'crossing'], ['touch', 'touch', 'touches'], ['fixed', 'fixed point'], ['singular', 'singular point']]) if (ev(k)) evs.push(plural(ev(k), w, ws));
  return `<div class="rg-fl"><span class="rg-k">${name}</span> ${parts.join(', ')}${one && fl.arcs.length > 1 ? ' ' : evs.length ? '; ' : ''}${evs.join(', ')}</div>`;
}

// ---------- the verdict ----------

const WARN = new Set(['fixed-point-missing', 'index-contradiction']);
const WHERE = { outer: 'Outer curve', hole: 'Hole' };
function placesOf(b, region) {
  if (b.s0 !== undefined) return [{ which: b.which, s0: b.s0, s1: b.s1 }];
  if (b.x !== undefined) return [{ x: b.x, y: b.y }];
  if (b.fps) return b.fps.map(p => ({ x: p.x, y: p.y }));
  if (b.points) return b.points.map(p => ({ x: p.x, y: p.y }));
  if (b.which) return [{ which: b.which }];
  if (b.kind === 'index-contradiction' || b.kind === 'no-index') return ['outer', 'hole'].filter(w => region[w]).map(w => ({ which: w }));
  return [];
}
function verdictHtml(a, L, places) {
  const v = a.verdict, R = L.mr.region, out = [];
  const hl = list => { places.push(list); return places.length - 1; };
  const touches = v.limits.touches, reach = Math.max(0, ...touches.map(t => t.checkedTo || 0));
  const exceptTouches = dir => `The flow crosses the boundary ${dir} except at ${plural(touches.length, 'touch', 'touches')} (◇), tangent there and ${dir} on both sides (sign checked to within ${fmt(reach)}).`;
  // a contradiction is a warning about the data, not a result
  for (const b of v.blockers) if (WARN.has(b.kind)) out.push(`<div class="badge bad rg-warn"><b>Check this:</b> ${esc(b.text)}</div>`);
  if (v.trapping) out.push(B('good', '<b>Trapping region</b>', v.strictlyInward ? 'The flow crosses the boundary inwards at every point checked.' : exceptTouches('inwards')));
  else if (v.repelling) out.push(B('good', '<b>Repelling region</b> (trapping in backward time)', v.strictlyOutward ? 'The flow crosses the boundary outwards at every point checked.' : exceptTouches('outwards')));
  else out.push(B('', '<b>Not shown to trap or repel</b>', 'The flow does not cross the whole boundary one way.'));
  const pb = v.notes.find(n => n.startsWith('By the Poincaré'));
  if (v.closedOrbit === 'exists') {
    const m = v.limits.minMargin;
    out.push(B('good', `<b>${esc(pb || 'By Poincaré–Bendixson there is a closed orbit in this region.')}</b>`,
      `Limits: ${v.limits.samples} boundary points checked${m ? `; crossing at an angle whose sine is at least ${fmt(m.value)}${touches.length ? ' away from the touches' : ''}` : ''}; <span class="rg-at" title="${esc(v.limits.finder)}">fixed points are those the finder found</span>.`));
  }
  // what stands in the way, grouped by kind and curve; each place can be pointed at
  const groups = new Map();
  for (const b of v.blockers) {
    if (WARN.has(b.kind)) continue;
    const k = b.kind + '|' + (b.which || '');
    if (!groups.has(k)) groups.set(k, { b, items: [] });
    groups.get(k).items.push(b);
  }
  if (groups.size) {
    out.push(`<div class="rg-sub">${v.trapping || v.repelling ? 'No closed orbit is claimed:' : 'What the flow test found:'}</div>`);
    for (const { b, items } of groups.values()) {
      const all = items.flatMap(x => placesOf(x, R)), g = all.length ? hl(all) : -1;
      let extra = '';
      if (b.kind === 'fixed-inside') extra = ' ' + b.fps.map(p => `${esc(p.type)} at ${pt(p)}`).join('; ') + '.';
      const chips = items.length > 1 ? `<span class="rg-chips">${items.slice(0, 12).map((x, i) => { const p = placesOf(x, R); return p.length ? `<button type="button" class="rg-chip" data-hl="${hl(p)}">${i + 1}</button>` : ''; }).join('')}${items.length > 12 ? `<span class="rg-more">+${items.length - 12}</span>` : ''}</span>` : '';
      const where = b.which ? `<span class="rg-where">${WHERE[b.which]}${items.length > 1 ? `, ${items.length} places` : ''}:</span> ` : '';
      out.push(`<div class="rg-blk"${g >= 0 ? ` data-hl="${g}" title="Hover to show on the plot, click to keep it shown"` : ''}>${where}${esc(b.text)}${extra}${chips}</div>`);
    }
  }
  const notes = v.notes.filter(n => n !== pb && !(touches.length && n.startsWith('The flow is tangent')));
  for (const n of notes) out.push(`<div class="rg-note">${esc(n)}</div>`);
  if (v.closedOrbit !== 'exists') {
    const m = v.limits.minMargin;
    out.push(`<details class="rg-lim"><summary>Limits of this check</summary><div>The boundary was checked at ${v.limits.samples} points, at two resolutions that must agree.` +
      (m ? ` The flow crossing it ${v.direction === 'in' ? 'inwards' : 'outwards'} at the smallest angle: sine ${fmt(m.value)}, <span data-hl="${hl([{ x: m.x, y: m.y }])}" class="rg-at">at ${pt(m)}</span>.` : '') +
      ` Poles and jumps inside were looked for on a ${v.limits.grid} × ${v.limits.grid} grid. ${esc(v.limits.finder)}</div></details>`);
  }
  return out.join('');
}

// ---------- coordinates ----------

const val = v => String(+(+v).toPrecision(6));
// a number typed into a coordinate: numbers, the parameters by name, pi, + − * / ^ and brackets
export function evalNum(s, P) {
  const src = String(s).replace(/\s+/g, '').replace(/−/g, '-').replace(/π/g, 'pi');
  let i = 0;
  const peek = () => src[i];
  const expr = () => { let v = term(); while (peek() === '+' || peek() === '-') { const o = src[i++], w = term(); v = o === '+' ? v + w : v - w; } return v; };
  const term = () => { let v = factor(); while (peek() === '*' || peek() === '/') { const o = src[i++], w = factor(); v = o === '*' ? v * w : v / w; } return v; };
  const factor = () => { if (peek() === '-') { i++; return -factor(); } if (peek() === '+') { i++; return factor(); } const v = atom(); if (peek() === '^') { i++; return v ** factor(); } return v; };
  const atom = () => {
    if (peek() === '(') { i++; const v = expr(); if (src[i++] !== ')') throw 0; return v; }
    const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(src.slice(i));
    if (m) { i += m[0].length; return +m[0]; }
    const id = /^[A-Za-z_][A-Za-z_0-9]*/.exec(src.slice(i));
    if (id) { i += id[0].length; if (id[0] === 'pi') return Math.PI; if (id[0] in P) return P[id[0]]; throw 0; }
    throw 0;
  };
  try { const v = src ? expr() : NaN; return i === src.length ? v : NaN; } catch { return NaN; }
}

const inp = (w, f, i, v, title) => `<input type="text" inputmode="decimal" spellcheck="false" data-w="${w}" data-f="${f}"${i !== undefined ? ` data-i="${i}"` : ''} value="${val(v)}" title="${title}">`;
const NUM_TITLE = 'A number, or an expression in the parameters (e.g. b/a); Enter to apply';
const AROUND_TITLE = 'A small polygon round this fixed point, shaped by its linearization (core’s holeAround) so that the linearized flow crosses it one way only. A plain small circle often will not do: round the glycolysis repeller (a = 0.08, b = 0.6) the flow enters a small circle on two arcs, because J₂₂ < 0. The nonlinear terms are not in the construction: the flow on this hole is still checked like any other curve; if it fails, try a smaller r.';
function shapeRows(which, sh) {
  if (sh.type === 'circle') return `<div class="rg-xy"><span>c</span>${inp(which, 'cx', undefined, sh.cx, 'centre x. ' + NUM_TITLE)}${inp(which, 'cy', undefined, sh.cy, 'centre y. ' + NUM_TITLE)}<span></span></div><div class="rg-xy"><span>R</span>${inp(which, 'r', undefined, sh.r, 'radius. ' + NUM_TITLE)}<span></span><span></span></div>`;
  if (sh.type === 'around') return `<div class="rg-xy rg-r" title="${AROUND_TITLE}"><span>r</span>${inp(which, 'r', undefined, sh.r, 'How far the hole reaches from the point. ' + NUM_TITLE)}<span class="rg-hint">round the point at ${pt(sh)}</span></div>`;
  return `<div class="rg-pts">${sh.pts.map((p, i) => `<div class="rg-xy"><span>${i}</span>${inp(which, 'x', i, p[0], `vertex ${i}, x. ` + NUM_TITLE)}${inp(which, 'y', i, p[1], `vertex ${i}, y. ` + NUM_TITLE)}<button type="button" class="mini" data-act="del" data-w="${which}" data-i="${i}" title="Remove vertex ${i}"${sh.pts.length <= 3 ? ' disabled' : ''}>×</button></div>`).join('')}</div>`;
}
const offerKey = offers => offers.map(o => `${o.p.x},${o.p.y},${o.r}`).join(';');
const offerButtons = offers => offers.map(o => `<button type="button" class="mini rg-offerb" data-offer="${o.p.x},${o.p.y},${o.r}" title="${AROUND_TITLE}">cut a hole round the ${esc(o.p.type)} at ${pt(o.p)}</button>`).join('');
function editStructure(S, offers) {
  return JSON.stringify([S.outer && [S.outer.type, S.outer.pts?.length], S.hole && [S.hole.type, S.hole.pts?.length], offerKey(offers)]);
}
function editHtml(S, offers) {
  if (!S.outer) return '';
  const hole = S.hole
    ? `<div class="rg-eh"><span>hole${S.hole.type === 'around' ? ' round a fixed point' : ''}</span><button type="button" class="mini" data-act="nohole" title="Remove the hole">remove</button></div>${shapeRows('hole', S.hole)}`
    : `<div class="rg-eh"><span>no hole</span><button type="button" class="mini" data-act="hole" title="Draw a hole strictly inside (H)">draw a hole <kbd>H</kbd></button></div>`;
  return `<div class="rg-eh"><span>${S.outer.type === 'circle' ? 'circle' : 'polygon'}</span></div>${shapeRows('outer', S.outer)}${hole}` +
    (offers.length ? `<div class="rg-offer">${offerButtons(offers)}</div>` : '');
}

// ---------- the card ----------

export function mountCard(tool, S, edit, fullFor) {
  let el = null, app = null, places = [], last = {}, lastStruct = '', lastOffers = '', lastFull = null;
  const set = (k, html) => { if (last[k] !== html) { last[k] = html; el.querySelector('.rg-' + k).innerHTML = html; } };

  function build() {
    el = document.createElement('div');
    el.innerHTML = `<div class="cardhead"><span>Region</span><span class="rg-state"></span><span class="sp"></span><button class="mini" data-act="remove" title="Remove the region">×</button></div>
      <div class="rg-ix"></div><div class="rg-flow"></div><div class="rg-verdict"></div><div class="rg-offer"></div>
      <details class="rg-edit"><summary>Coordinates</summary><div class="rg-editbody"></div></details>`;
    el.addEventListener('click', e => {
      const t = e.target.closest('[data-act], [data-hl], [data-offer]');
      if (!t || !el.contains(t)) return;
      if (t.dataset.offer !== undefined) { const [x, y, r] = t.dataset.offer.split(',').map(Number); edit.holeRound(app, { x, y }, r); return; }
      if (t.dataset.hl !== undefined) { pin(t); return; }
      const a = t.dataset.act;
      if (a === 'remove') edit.removeAll(app);
      else if (a === 'nohole') edit.removeHole(app);
      else if (a === 'hole') tool.pickShape('hole', app);
      else if (a === 'del') edit.deleteVertex(app, t.dataset.w, +t.dataset.i);
    });
    el.addEventListener('mouseover', e => { const t = e.target.closest('[data-hl]'); if (t && el.contains(t) && !t.closest('.rg-old')) edit.highlight(app, places[+t.dataset.hl] || null, false); });
    el.addEventListener('mouseout', e => { const t = e.target.closest('[data-hl]'); if (t && !t.contains(e.relatedTarget)) edit.highlight(app, null, false); });
    el.addEventListener('change', e => {
      const t = e.target;
      if (!t.dataset || !t.dataset.f) return;
      const v = evalNum(t.value, app.P), ok = isFinite(v) && edit.set(app, t.dataset.w, t.dataset.f, t.dataset.i === undefined ? undefined : +t.dataset.i, v);
      t.classList.toggle('bad', !ok);
      if (ok) t.value = val(v);
    });
    el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur(); });
  }
  // a click keeps the place shown, and brings it into view if it is off the plot
  function pin(t) {
    if (t.closest('.rg-old')) return;
    const list = places[+t.dataset.hl];
    if (!list) return;
    edit.highlight(app, list, true);
    const pts = list.filter(p => p.x !== undefined);
    if (pts.length && S.pin) {
      const b = app.bounds(), inView = pts.some(p => p.x > b.x0 && p.x < b.x1 && p.y > b.y0 && p.y < b.y1);
      if (!inView) { app.view.cx = pts[0].x; app.view.cy = pts[0].y; app.requestDraw(true); }
    }
  }

  function render(a, L) {
    app = a;
    if (!el) build();
    el.querySelector('[data-act=remove]').hidden = !S.outer;
    set('ix', indexHtml(app, tool, S, L));
    const ok = S.outer && app.model && L.mr && L.mr.ok;
    set('flow', ok && L.flow ? LEGEND + flowLine(L.flow.hole ? 'outer' : 'boundary', L.flow.outer) + flowLine('hole', L.flow.hole) : '');
    // the verdict: only for exactly these shapes and this system; until then the last one, marked out of date
    const full = ok ? fullFor(L) : null, box = el.querySelector('.rg-verdict');
    // a hole round a fixed point, for each one in the region that can have one: shown up here when it is what stands
    // between a trapping (or repelling) region and Poincaré–Bendixson, and always under Coordinates
    const offers = ok ? (L.offers || []) : [], v = full && full.a && full.a.verdict;
    const top = v && (v.trapping || v.repelling) && v.blockers.some(b => b.kind === 'fixed-inside') ? offers : [];
    if (offerKey(top) !== lastOffers) { lastOffers = offerKey(top); el.querySelector('.rg-offer').innerHTML = offerButtons(top); }
    const state = el.querySelector('.rg-state');
    if (!ok) { set('verdict', ''); state.textContent = ''; box.classList.remove('rg-old'); lastFull = null; }
    else if (!full) {
      state.textContent = 'checking…';
      lastFull = null;
      if (!box.classList.contains('rg-old')) {
        edit.clearHighlights();
        box.classList.add('rg-old');
        box.insertAdjacentHTML('afterbegin', `<div class="rg-stale">${last.verdict ? 'Out of date: checking this shape and system…' : 'Checking the flow, the fixed points and poles inside…'}</div>`);
        last.verdict = box.innerHTML;
      }
    } else if (full !== lastFull) {
      lastFull = full;
      state.textContent = '';
      box.classList.remove('rg-old');
      const lim = box.querySelector('.rg-lim')?.open;
      places = [];
      const html = full.err ? B('bad', 'The analysis failed', esc(full.err)) : verdictHtml(full.a, L, places);
      set('verdict', html);
      if (lim && box.querySelector('.rg-lim')) box.querySelector('.rg-lim').open = true;
    }
    // coordinates: rebuilt when the shapes change kind or vertex count, else only the fields not being typed in
    const body = el.querySelector('.rg-editbody'), struct = editStructure(S, offers);
    el.querySelector('.rg-edit').hidden = !S.outer;
    if (struct !== lastStruct) { lastStruct = struct; body.innerHTML = editHtml(S, offers); }
    else for (const i of body.querySelectorAll('input[data-f]')) {
      if (i === document.activeElement || i.classList.contains('bad')) continue;
      const sh = S[i.dataset.w];
      if (!sh) continue;
      const f = i.dataset.f, v = f === 'x' || f === 'y' ? sh.pts?.[+i.dataset.i]?.[f === 'x' ? 0 : 1] : sh[f];
      if (v !== undefined && i.value !== val(v)) i.value = val(v);
    }
    if (S.hole && S.hole.type === 'around') { const h = body.querySelector('.rg-hint'); if (h) h.textContent = `round the point at ${pt(S.hole)}`; }
    return el;
  }
  return { render };
}
