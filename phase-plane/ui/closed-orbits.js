// Closed orbits (Strogatz chapter 7): every argument core.js has for or against closed orbits, and the limit cycles
// found, in the sidebar section "Closed orbits"; the data for the layers L (limit cycles), D (sign of div(B·f)) and
// G (contours of a gradient system's potential V).
// The analyses take tens of ms each (a first symbolic call can take a second), so they run after the main analysis,
// one per idle slot, once the system and the window have been still for a moment. Each result belongs to one system,
// parameter values and window; anything not computed for the current ones is shown as pending, never stale.
// The wording only restates what core.js returns (status, scope, proof), never something stronger.
import { MathfieldElement } from 'https://cdn.jsdelivr.net/npm/mathlive@0.111.1/mathlive.min.mjs';
import { P, fmt, symHtml, gradientCheck, gradientGrid, dulac, lyapunovOrbits, limitCycles, lienard, sampleGrid, contour } from '../core.js';
import { strokeSegs } from './plane.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const idle = fn => window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 300 }) : setTimeout(fn, 0);
const QUIET = 250;   // ms of no change in system or window before the analyses start

// colours of this module's layers (CSS variables in the "closed orbits" block of styles.css)
function colors7() {
  const cs = getComputedStyle(document.documentElement), v = k => cs.getPropertyValue(k).trim();
  return { cyc: v('--cyc'), pot: v('--pot'), pos: v('--dtint-pos').split(',').map(Number), neg: v('--dtint-neg').split(',').map(Number), bad: v('--bad'), ink: v('--ink') };
}
const DASH = { stable: [], unstable: [7, 5], undecided: [1.5, 4] };

// a number with as many digits as its error bar supports (at most 6), and the error to one digit
function withErr(v, e) {
  if (!isFinite(v)) return String(v);
  const d = e > 0 && isFinite(e) ? Math.min(6, Math.max(2, Math.ceil(Math.log10(Math.abs(v) / e)) + 1)) : 6;
  const ev = e > 0 && isFinite(e) ? ` ± ${e >= 1e-3 && e < 1e5 ? +e.toPrecision(1) : e.toExponential(0).replace(/e([+-]\d+)/, (m, x) => `·10${SUP(x)}`).replace(/^1·/, '')}` : '';
  return `${minus(String(+v.toPrecision(d)))}${ev}`;
}
const SUP = s => [...s].map(c => c === '-' ? '⁻' : c === '+' ? '' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]).join('');
const minus = s => s.replace(/^-/, '−');
const num = v => !isFinite(v) ? String(v) : Math.abs(v) < 1e-3 || Math.abs(v) >= 1e5
  ? minus(v.toExponential(2).replace(/e([+-]\d+)/, (m, x) => `·10${SUP(x)}`)) : minus(String(+v.toPrecision(4)));

// Two answers that cannot both be right, from one result set c = { bend, dul, grad, lyap, lien, lc }: shown, never
// resolved quietly. A claim about the window conflicts with a closed orbit found lying inside it; a claim about the
// plane with any closed orbit found; Liénard's theorem (exactly one closed orbit, stable) with more, an unstable one,
// or "no limit cycles" because the flow is conservative.
export function disagreements(c) {
  const msgs = [];
  const claims = [['Bendixson', c.bend, c.bend?.scope], ['Dulac', c.dul, c.dul?.scope], ['Gradient', c.grad, c.grad?.scope], ['Lyapunov E', c.lyap, 'window']]
    .filter(([, r]) => r && r.noClosedOrbits);
  const theorem = c.lien?.status === 'theorem';
  for (const [name, , scope] of claims) if (theorem && scope === 'plane') msgs.push(`${name} rules out closed orbits in the plane, but Liénard's theorem proves a limit cycle exists.`);
  if (!c.lc || !c.lc.cycles) return msgs;
  const orbits = [...c.lc.cycles, ...c.lc.neutral];
  for (const [name, , scope] of claims) {
    const hit = orbits.filter(o => scope === 'plane' || o.inside);
    if (hit.length) msgs.push(`${name} says there is no closed orbit ${scope === 'plane' ? 'in the plane' : 'lying entirely in this window'}, but the search found ${hit.length === 1 ? 'one' : hit.length}${scope === 'plane' ? '' : ' inside it'} (T ≈ ${hit.map(o => fmt(o.period)).join(', ')}).`);
  }
  if (theorem && c.lc.status === 'skipped') msgs.push(`Liénard's theorem proves a limit cycle exists, but the flow was found conservative (no limit cycles).`);
  if (theorem && (orbits.length > 1 || c.lc.cycles.some(o => o.stability === 'unstable')))
    msgs.push(`Liénard's theorem gives exactly one closed orbit, a stable one, but the search found ${orbits.map(o => o.stability).join(', ')}.`);
  return msgs;
}

export function mountClosedOrbits(app) {
  const { state } = app;
  let cur = null;          // { key, sys, b, W, H, ...pieces }: the results for one system + window
  let carry = {};          // pieces from earlier windows of the same system: drawn while the current ones are pending
  let job = 0, timer = 0, lastHtml = '', lastLegend = '', hover = -1;
  const open = new Set();  // ids of the explanations the user has opened

  const sysKey = () => app.model ? [app.modelId, state.B, state.E, ...app.model.used.map(n => `${n}=${P[n]}`)].join('|') : '';
  const winKey = () => { const b = app.bounds(); return [b.x0, b.x1, b.y0, b.y1, app.W, app.H].join(','); };
  const fresh = () => cur && cur.key === sysKey() + '#' + winKey();
  // a piece for drawing: the current one, else the last one of the same system (true pointwise; only the window moved)
  const piece = name => cur ? (cur[name] !== undefined ? cur[name] : carry[name]) : undefined;

  // ---------- running ----------

  function analyzed() {
    if (!app.model || !app.an) { cur = null; carry = {}; job++; clearTimeout(timer); render(); return; }
    const sys = sysKey(), key = sys + '#' + winKey();
    if (cur && cur.key === key) { renderLegend(); return; }
    if (cur && cur.sys === sys) { for (const k of ['cycles', 'tint', 'pot', 'sing']) if (cur[k] !== undefined) carry[k] = cur[k]; }
    else carry = {};
    cur = { key, sys, b: app.bounds() };
    job++; clearTimeout(timer);
    const my = job;
    timer = setTimeout(() => step(my, 0), QUIET);
    render();
  }

  // one analysis per idle slot; a change of system or window (key) abandons the run, and analyzed() starts another
  const STEPS = ['grad', 'bend', 'dul', 'lyap', 'lien', 'lc'];
  function step(my, i) {
    if (my !== job || !cur || !fresh() || !app.model || !app.an) return;
    const name = STEPS[i], b = cur.b, an = app.an;
    try { run(name, b, an); }
    catch (e) { console.error(e); cur[name] = { status: 'error', text: `internal error: ${e.message}` }; }
    if (i + 1 < STEPS.length) idle(() => step(my, i + 1));
    else cur.done = true;
    render();
    app.requestDraw();
  }

  function run(name, b, an) {
    const gx = Math.ceil(app.W / 6) + 1, gy = Math.ceil(app.H / 6) + 1;
    if (name === 'grad') {
      const r = cur.grad = gradientCheck(b);
      cur.pot = r.potential ? potential(b) : null;
    } else if (name === 'bend') {
      cur.bend = dulac(b, null, { grid: [gx, gy] });
    } else if (name === 'dul') {
      if (!state.B.trim()) cur.dul = null;
      else if (!app.B) cur.dul = { status: 'error', text: `B does not parse: ${$('eB').textContent || 'incomplete expression'}.` };
      else cur.dul = dulac(b, app.B, { grid: [gx, gy] });
      const d = cur.dul && cur.dul.grid ? cur.dul : cur.bend;
      cur.tint = d && d.grid ? { grid: d.grid, img: null, ck: '', zero: d.zero, b, B: d === cur.dul } : null;
      cur.sing = [...(cur.bend?.status === 'blocked' ? cur.bend.singular : []), ...(cur.dul?.status === 'blocked' ? cur.dul.singular : []),
        ...(cur.grad?.status === 'blocked' ? cur.grad.singular : [])];
    } else if (name === 'lyap') {
      cur.lyap = app.model.E ? lyapunovOrbits(b, an.fps) : null;
      if (cur.lyap?.status === 'blocked') cur.sing = [...(cur.sing || []), ...cur.lyap.singular];
    } else if (name === 'lien') {
      const L = lienard(b);
      // shown only for one second-order equation: for a first-order system "the form does not apply" is noise
      cur.lien = L.ok || L.reason === 'not-lienard' ? L : null;
    } else if (name === 'lc') {
      cur.lc = limitCycles(b, an.fps, an);
      cur.cycles = cur.lc.cycles;
    }
  }

  // contours of V for a gradient system, on a grid of 4 px, at 15 levels spread over its values in view
  function potential(b) {
    const G = gradientGrid(sampleGrid(null, b, Math.ceil(app.W / 4) + 1, Math.ceil(app.H / 4) + 1));
    const vals = Array.from(G.v).filter(isFinite).sort((p, q) => p - q);
    if (vals.length < 10) return null;
    const segs = [];
    for (let k = 0; k < 15; k++) segs.push(contour(G, vals[Math.floor((k + 0.5) / 15 * vals.length)]));
    return { segs };
  }

  function tintImage(G) {
    const { nx, ny, v } = G, C = colors7();
    const mags = Array.from(v).filter(isFinite).map(Math.abs).sort((p, q) => p - q);
    const ref = mags[Math.floor(0.9 * mags.length)] || 1;
    const off = new OffscreenCanvas(nx, ny), o = off.getContext('2d'), img = o.createImageData(nx, ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const val = v[j * nx + i], k = ((ny - 1 - j) * nx + i) * 4;
      if (!isFinite(val) || val === 0) continue;
      const c = val > 0 ? C.pos : C.neg, a = Math.min(1, Math.abs(val) / ref);
      img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = 20 + 50 * Math.sqrt(a);
    }
    o.putImageData(img, 0, 0);
    return off;
  }

  // ---------- drawing (called by the layers in ui/layers.js) ----------

  function drawCycles(ctx) {
    const cycles = piece('cycles'), C = colors7();
    if (cycles) cycles.forEach((c, i) => {
      const n = c.pts.length / 2;
      ctx.beginPath();
      for (let k = 0; k <= n; k++) { const [px, py] = app.toS(c.pts[2 * (k % n)], c.pts[2 * (k % n) + 1]); k ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
      ctx.setLineDash(DASH[c.stability] || []);
      ctx.strokeStyle = C.cyc; ctx.lineWidth = i === hover ? 5 : 2.6; ctx.globalAlpha = i === hover ? 1 : 0.9;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = 1; ctx.lineCap = 'butt';
    });
    if (!app.layers.find(l => l.id === 'dulac')?.enabled) drawSingular(ctx, C);   // else the D layer has drawn them
  }
  // points where B or the field is not C¹ (they block an argument): an × each
  function drawSingular(ctx, C) {
    const s = piece('sing');
    if (!s) return;
    ctx.strokeStyle = C.bad; ctx.lineWidth = 2;
    for (const p of s) {
      const [x, y] = app.toS(p.x, p.y);
      ctx.beginPath(); ctx.moveTo(x - 5, y - 5); ctx.lineTo(x + 5, y + 5); ctx.moveTo(x + 5, y - 5); ctx.lineTo(x - 5, y + 5); ctx.stroke();
    }
  }
  function drawTint(ctx) {
    const t = piece('tint'), C = colors7();
    if (t) {
      const ck = C.pos.join() + C.neg.join();   // the colour scheme may have changed since the image was made
      if (t.ck !== ck) { t.img = tintImage(t.grid); t.ck = ck; }
      const [ax, ay] = app.toS(t.b.x0, t.b.y1), [bx, by] = app.toS(t.b.x1, t.b.y0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(t.img, ax, ay, bx - ax, by - ay);
      if (t.zero && t.zero.length) {
        ctx.setLineDash([4, 3]); ctx.lineWidth = 1.3; ctx.strokeStyle = C.ink; ctx.globalAlpha = 0.55;
        strokeSegs(ctx, app, t.zero);
        ctx.setLineDash([]); ctx.globalAlpha = 1;
      }
    }
    drawSingular(ctx, C);
  }
  function drawPotential(ctx) {
    const p = piece('pot');
    if (!p) return;
    ctx.lineWidth = 1; ctx.strokeStyle = colors7().pot; ctx.globalAlpha = 0.6;
    for (const s of p.segs) strokeSegs(ctx, app, s);
    ctx.globalAlpha = 1;
  }

  // ---------- hover: a row of the table and its cycle on the plot ----------

  function setHover(i) {
    if (i === hover) return;
    hover = i;
    for (const tr of document.querySelectorAll('#orbbody tr[data-i]')) tr.classList.toggle('hl', +tr.dataset.i === i);
    app.requestDraw();
  }
  $('orbbody').addEventListener('pointerover', e => { const tr = e.target.closest('tr[data-i]'); setHover(tr ? +tr.dataset.i : -1); });
  $('orbbody').addEventListener('pointerleave', () => setHover(-1));
  $('orbbody').addEventListener('toggle', e => { const d = e.target; if (d.dataset?.id) d.open ? open.add(d.dataset.id) : open.delete(d.dataset.id); }, true);
  app.canvas.addEventListener('pointermove', e => {
    const cycles = piece('cycles'), layer = app.layers.find(l => l.id === 'cycles');
    if (e.buttons || !cycles || !layer?.enabled) { if (hover >= 0 && !e.buttons) setHover(-1); return; }
    let best = -1, bd = 7;
    cycles.forEach((c, i) => {
      const n = c.pts.length / 2;
      let [ax, ay] = app.toS(c.pts[0], c.pts[1]);
      for (let k = 1; k <= n; k++) {
        const [bx, by] = app.toS(c.pts[2 * (k % n)], c.pts[2 * (k % n) + 1]), dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
        const t = L ? Math.max(0, Math.min(1, ((e.offsetX - ax) * dx + (e.offsetY - ay) * dy) / L)) : 0;
        const d = Math.hypot(ax + t * dx - e.offsetX, ay + t * dy - e.offsetY);
        if (d < bd) { bd = d; best = i; }
        ax = bx; ay = by;
      }
    });
    setHover(best);
  });
  app.canvas.addEventListener('pointerleave', () => setHover(-1));

  // a B typed where there was none turns the D layer on; so does an example that has a B
  // A layer turned on this way goes off again when the B goes.
  let hadB = !!state.B.trim(), autoD = false;
  const dLayer = () => app.layers.find(l => l.id === 'dulac');
  const dLayerOn = () => { const l = dLayer(); if (l && !l.enabled) { app.toggleLayer('dulac'); autoD = true; } };
  const dLayerOff = () => { const l = dLayer(); if (autoD && l?.enabled) app.toggleLayer('dulac'); autoD = false; };
  const seeB = () => { const has = !!state.B.trim(); if (has && !hadB) dLayerOn(); else if (!has && hadB) dLayerOff(); hadB = has; };
  $('mB').addEventListener('input', seeB);
  // (this listener is added before main.js's, which loads the example: look once that is done)
  $('preset').addEventListener('change', () => setTimeout(() => { const has = !!state.B.trim(); if (has) dLayerOn(); else dLayerOff(); hadB = has; }));

  // ---------- the sidebar section ----------

  const V = () => state.polar ? ['r', 'θ'] : state.vars.map(symHtml);

  // one line per argument: { id, name, cls ('good' rules closed orbits out | 'exists' proves one | 'none' no conclusion |
  // 'warn' blocked | 'bad' error | 'pend'), verdict, tag (kind of evidence), more (HTML, the explanation), tex }
  function lines() {
    const out = [], c = cur;
    const pend = (id, name) => out.push({ id, name, cls: 'pend', verdict: '…' });
    const where = s => s === 'plane' ? 'in the plane' : 'lying entirely in this window';

    // Bendixson and Dulac
    const dulacLine = (id, r, name, fname) => {
      if (r === undefined) return pend(id, name);
      if (!r) return;
      const le = r.sign < 0 ? '≤' : '≥', lt = r.sign < 0 ? '<' : '>';
      const how = r.how === 'finite-differences' ? 'by finite differences (no closed form)' : r.how === 'identically' ? 'identically, from the closed form' : 'from its closed form';
      const proof = r.proof === 'symbolic' ? `proved: every term of ${fname} has the same sign and even powers` : `the sign is sampled on a grid in the window, with a margin, and searched between samples`;
      let cls = 'none', verdict, tag = '';
      switch (r.status) {
        case 'strict':
          cls = 'good'; verdict = `${fname} ${lt} 0: no closed orbit ${where(r.scope)}`;
          tag = r.proof === 'symbolic' ? 'proved' : 'sampled'; break;
        case 'weak':
          if (r.noClosedOrbits) { cls = 'good'; verdict = `${fname} ${le} 0: no closed orbit ${where(r.scope)}`; tag = 'proved'; }
          else { verdict = `${fname} ${le} 0 at samples but reaches 0: no conclusion`; tag = 'sampled'; }
          break;
        case 'mixed': verdict = `${fname} changes sign: no conclusion`; break;
        case 'zero': verdict = `${fname} = 0: says nothing`; break;
        case 'zeroRegion': verdict = `${fname} = 0 on part of the window: no conclusion`; break;
        case 'blocked': cls = 'warn'; verdict = `blocked: ${r.singular.length ? `not C¹ near ${pt(r.singular[0])}` : 'no value somewhere'} (× on the plot); move the window off it`; break;
        case 'error': cls = 'bad'; verdict = r.text; break;
        default: verdict = 'no conclusion';
      }
      const more = (r.tex ? `<div class="texrow">${fname} = <span class="tex" data-tex="${esc(r.tex)}"></span></div>` : '')
        + `<div>${esc(r.text)}</div>`
        + (r.status !== 'error' && r.how ? `<div class="how">Computed ${how}${r.status === 'strict' || r.status === 'weak' ? `; ${proof}` : ''}. ${r.scope === 'plane' ? 'The field' + (id === 'dul' ? ' and B are' : ' is') + ' smooth everywhere, so this holds in the whole plane.' : 'A claim about this window only: pan or zoom and it is checked again.'}</div>` : '');
      out.push({ id, name, cls, verdict, tag, more });
    };
    dulacLine('bend', c.bend, 'Bendixson', 'div f');
    if (state.B.trim()) dulacLine('dul', c.dul === undefined ? undefined : c.dul || { status: 'error', text: 'B is empty.' }, 'Dulac', 'div(B·f)');

    // gradient system
    if (c.grad === undefined) pend('grad', 'Gradient');
    else {
      const r = c.grad, how = { identically: 'identically', parameters: 'at these parameter values', 'finite-differences': 'by finite differences' }[r.how] || '';
      let cls = 'none', verdict, tag = '';
      if (r.status === 'gradient') { cls = 'good'; verdict = `gradient system: no closed orbit ${where(r.scope)}`; tag = r.how === 'finite-differences' ? 'sampled' : 'proved'; }
      else if (r.status === 'blocked') { cls = 'warn'; verdict = `curl-free, but the field is singular near ${pt(r.singular[0])} (×): no conclusion; move the window off it`; }
      else if (r.status === 'not-gradient') verdict = 'not a gradient system: no conclusion from this';
      else if (r.status === 'error') { cls = 'bad'; verdict = r.text; }
      else verdict = 'undecided';
      out.push({ id: 'grad', name: 'Gradient', cls, verdict, tag, more: `<div>${esc(r.text)}</div>${how && r.status !== 'not-gradient' ? `<div class="how">Curl ${how}.${r.potential ? ' The contours of V are drawn (layer G).' : ''}</div>` : ''}` });
    }

    // Lyapunov-type E
    if (app.model.E) {
      if (c.lyap === undefined) pend('lyap', 'Lyapunov E');
      else if (c.lyap) {
        const r = c.lyap, lt = r.sign < 0 ? '<' : '>', le = r.sign < 0 ? '≤' : '≥';
        let cls = 'none', verdict, tag = '';
        switch (r.status) {
          case 'strict': cls = 'good'; verdict = `dE/dt ${lt} 0 except at fixed points: no closed orbit lying entirely in this window`; tag = 'sampled'; break;
          case 'weak':
            if (r.noClosedOrbits) { cls = 'good'; verdict = `dE/dt ${le} 0: no closed orbit lying entirely in this window`; tag = 'proved'; }
            else { verdict = `dE/dt ${le} 0 but 0 away from fixed points: no conclusion`; tag = 'sampled'; }
            break;
          case 'conserved': verdict = 'E is conserved: its level curves may be closed orbits (a family)'; break;
          case 'mixed': verdict = 'dE/dt changes sign: no conclusion'; break;
          case 'zeroRegion': verdict = 'dE/dt = 0 on part of the window: no conclusion'; break;
          case 'blocked': cls = 'warn'; verdict = `blocked: not C¹ near ${r.singular.length ? pt(r.singular[0]) : '?'} (×); move the window off it`; break;
          case 'error': cls = 'bad'; verdict = r.text; break;
          default: verdict = 'no conclusion';
        }
        out.push({ id: 'lyap', name: 'Lyapunov E', cls, verdict, tag, more: `<div>${esc(r.text)}</div>${r.how ? `<div class="how">dE/dt ${r.how === 'finite-differences' ? 'by finite differences' : 'from its closed form'}; the sign is sampled in the window${r.proof === 'symbolic' ? ', and proved from the polynomial\'s terms' : ''}.</div>` : ''}` });
      }
    }

    // Liénard
    if (c.lien === undefined) { if (state.so || (app.model && app.model.jsonF === app.model.vars[1])) pend('lien', 'Liénard'); }
    else if (c.lien) {
      const L = c.lien;
      if (L.status === 'error') out.push({ id: 'lien', name: 'Liénard', cls: 'bad', verdict: L.text });
      else if (!L.ok) out.push({ id: 'lien', name: 'Liénard', cls: 'none', verdict: 'not of the form ẍ + f(x)ẋ + g(x) = 0', more: `<div>${esc(L.text)}</div>` });
      else {
        const word = q => q.status === 'proven' ? 'proved for all x'
          : q.status === 'sampled' ? `holds at samples, ${q.key === 'smooth' ? '|x|' : '0 < x'} ≤ ${fmt(L.X)}`
          : q.status === 'fails' ? `fails${q.at !== null && q.at !== undefined ? ` at x ≈ ${fmt(q.at)}` : ''}` : 'unknown';
        const icon = q => ({ proven: '✓', sampled: '~', fails: '✗', unknown: '?' })[q.status];
        const conds = `<ul class="conds">${L.conditions.map(q => `<li class="c-${q.status}"><span class="mk">${icon(q)}</span><span>${esc(q.label)}: ${word(q)}${q.note ? ` <span class="help">(${esc(q.note)})</span>` : ''}</span></li>`).join('')}</ul>`;
        const failed = L.conditions.find(q => q.status === 'fails');
        const verdict = L.status === 'theorem' ? 'theorem applies: exactly one limit cycle, stable, round the origin'
          : L.status === 'fails' ? `does not apply: “${failed.label}” fails${failed.at !== null && failed.at !== undefined ? ` at x ≈ ${fmt(failed.at)}` : ''}`
          : L.status === 'range' ? `conditions hold at samples of [0, ${fmt(L.X)}] only: not claimed` : 'undecided';
        out.push({ id: 'lien', name: 'Liénard', cls: L.status === 'theorem' ? 'exists' : 'none', verdict, tag: L.status === 'theorem' ? 'proved' : '', more: conds + `<div>${esc(L.text)}</div><div class="how">Checked at the current parameter values.</div>` });
      }
    }
    return out;
  }

  const pt = p => p ? `(${fmt(p.x, app.radius())}, ${fmt(p.y, app.radius())})` : '?';

  // the first argument that rules closed orbits out, preferring one for the whole plane
  function ruledOut() {
    const c = cur, all = [['Bendixson', c.bend], ['Dulac', c.dul], ['Gradient', c.grad], ['Lyapunov E', c.lyap && { ...c.lyap, scope: 'window' }]]
      .filter(([, r]) => r && r.noClosedOrbits).map(([name, r]) => ({ name, scope: r.scope }));
    return all.find(a => a.scope === 'plane') || all[0] || null;
  }

  function cyclesBlock() {
    const c = cur;
    if (c.lc === undefined) return `<div class="arg pend"><span class="mk">…</span><span class="nm">Limit cycles</span><span class="vd">searching…</span></div>`;
    const lc = c.lc;
    if (lc.status === 'error') return `<div class="arg bad"><span class="mk">✗</span><span class="nm">Limit cycles</span><span class="vd">${esc(lc.text)}</span></div>`;
    if (lc.status === 'skipped') return `<details class="arg none" data-id="lc"${open.has('lc') ? ' open' : ''}><summary><span class="mk">–</span><span class="nm">Limit cycles</span><span class="vd">none: ${app.an.hamiltonian ? 'div f = 0' : 'E is conserved'}, so any closed orbits come in families</span></summary><div class="more"><div>${esc(lc.text)}</div></div></details>`;
    const n = lc.cycles.length, nn = lc.neutral.length;
    // with none found, say so next to the argument that rules them out, if there is one (one story, not two)
    const proof = ruledOut();
    const none = proof ? `none found; none ${proof.scope === 'plane' ? 'exist in the plane' : 'lie entirely in this window'} (${proof.name})` : `none found${lc.status === 'exact' ? '' : ' in this search'}`;
    const head = `<div class="arg ${n ? 'exists' : 'none'}"><span class="mk">${n ? '○' : '–'}</span><span class="nm">Limit cycles</span><span class="vd">${n ? `${n} found${lc.status === 'exact' ? ' (exact: roots of ṙ)' : ' in this search'}` : none}</span></div>`;
    const polarish = q => q.exact || (q.r[1] - q.r[0] <= 1e-3 * q.r[1] && Math.abs(q.x[0] + q.x[1]) <= 1e-3 * q.r[1]);
    // a range symmetric about 0 as |x| ≤ a, else [lo, hi]
    const rng = (n, [lo, hi]) => Math.abs(lo + hi) <= 1e-4 * (hi - lo) ? `|${n}| ≤ ${num(hi)}` : `${n} ∈ [${num(lo)}, ${num(hi)}]`;
    const amp = q => polarish(q) ? `r = ${num((q.r[0] + q.r[1]) / 2)}` : `${rng(V()[0], q.x)}<br>${rng(V()[1], q.y)}`;
    const sw = q => `<svg class="lsw" viewBox="0 0 22 6"><line x1="1" y1="3" x2="21" y2="3" stroke-dasharray="${(DASH[q.stability] || []).join(' ')}" stroke-linecap="round"/></svg>`;
    const rows = lc.cycles.map((q, i) => `<tr data-i="${i}"${i === hover ? ' class="hl"' : ''}><td><span class="st">${sw(q)} ${q.stability}</span>${q.note ? `<br><span class="help">${esc(q.note)}</span>` : ''}${q.inside ? '' : '<br><span class="help">not entirely in view</span>'}</td>
      <td class="num">${withErr(q.period, q.periodErr).replace(' ± ', '<br>± ')}</td><td class="num">${amp(q)}</td><td class="num">${num(q.multiplier)}</td></tr>`).join('');
    const table = n ? `<table class="lc"><tr><th></th><th>period T</th><th>amplitude</th><th title="Floquet multiplier exp(∮ div f dt): below 1 attracting, above 1 repelling">mult.</th></tr>${rows}</table>` : '';
    const fam = nn ? `<div class="lcnote">${nn} closed orbit${nn > 1 ? 's' : ''} that return${nn > 1 ? '' : 's'} to ${nn > 1 ? 'themselves' : 'itself'}: a family (as round a centre), not limit cycles; not drawn.</div>` : '';
    const caveat = lc.status === 'exact'
      ? 'ṙ does not depend on θ: cycles are the circles where ṙ changes sign. A double root (semi-stable cycle) is not listed.'
      : 'Only cycles reached from the seeds tried in this window; semi-stable ones are missed. None found is not none exist.';
    return head + table + fam + `<div class="lcnote">${caveat}</div>`;
  }

  function render() {
    renderLegend();
    let html = '', stat = '';
    if (app.model && app.an && cur) {
      const ls = lines(), busy = ls.some(l => l.cls === 'pend') || cur.lc === undefined;
      stat = busy ? 'checking…' : 'in this window';
      const warn = disagreements(cur);
      if (warn.length) html += `<div class="orbwarn"><b>These disagree: one of them is wrong. Please report this.</b>${warn.map(w => `<div>${esc(w)}</div>`).join('')}</div>`;
      const mk = { good: '✓', exists: '○', none: '–', warn: '!', bad: '✗', pend: '…' };
      for (const l of ls) {
        const sum = `<span class="mk">${mk[l.cls]}</span><span class="nm">${l.name}</span><span class="vd">${esc(l.verdict)}${l.tag ? ` <span class="tag">${l.tag}</span>` : ''}</span>`;
        html += l.more ? `<details class="arg ${l.cls}" data-id="${l.id}"${open.has(l.id) ? ' open' : ''}><summary>${sum}</summary><div class="more">${l.more}</div></details>`
          : `<div class="arg ${l.cls}">${sum}</div>`;
      }
      html += cyclesBlock();
    }
    $('orbstat').textContent = stat;
    if (html === lastHtml) return;
    lastHtml = html;
    const box = $('orbbody');
    box.innerHTML = html || '<div class="empty">No system.</div>';
    for (const s of box.querySelectorAll('.tex')) {
      const m = new MathfieldElement();
      m.readOnly = true; m.tabIndex = -1; m.value = s.dataset.tex;
      s.replaceWith(m);
    }
  }

  function renderLegend() {
    const C = colors7(), on = id => app.layers.find(l => l.id === id)?.enabled;
    let h = '';
    const cycles = piece('cycles');
    if (on('cycles') && cycles && cycles.length) for (const s of ['stable', 'unstable', 'undecided']) if (cycles.some(q => q.stability === s))
      h += `<span><svg class="lsw" viewBox="0 0 22 6" style="stroke:${C.cyc}"><line x1="1" y1="3" x2="21" y2="3" stroke-dasharray="${DASH[s].join(' ')}" stroke-linecap="round"/></svg>${s} cycle</span>`;
    const t = piece('tint');
    if (on('dulac') && t) {
      const n = t.B ? 'div(B·f)' : 'div f';
      h += `<span><i style="background:rgba(${C.pos},.45)"></i>${n} &gt; 0</span><span><i style="background:rgba(${C.neg},.45)"></i>${n} &lt; 0</span>`;
    }
    if (on('potential') && piece('pot')) h += `<span><i style="background:${C.pot}"></i>V contours</span>`;
    const s = piece('sing');
    if ((on('cycles') || on('dulac')) && s && s.length) h += `<span><b style="color:${C.bad}">×</b>not C¹ (blocks an argument)</span>`;
    if (h !== lastLegend) $('legend2').innerHTML = lastLegend = h;
  }

  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { lastLegend = ''; lastHtml = ''; });

  return { analyzed, drawCycles, drawTint, drawPotential, get hover() { return hover; } };
}
