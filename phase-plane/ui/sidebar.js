// What the analysis found, written into the sidebar: structure badges, the fixed-point table and the
// reaction network. Rewritten only when its text changes.
import { MathfieldElement } from 'https://cdn.jsdelivr.net/npm/mathlive@0.111.1/mathlive.min.mjs';
import { symHtml, symTex, factorTex, fmt, fpTable } from '../core.js';
import { colors, fpColor } from './plane.js';

const $ = id => document.getElementById(id);

export const fmtEigs = e => {
  if (!e) return 'n/a';
  if (Array.isArray(e[0])) return `${e[0][0] === 0 ? '' : fmt(e[0][0], Math.abs(e[0][1])) + ' '}± ${fmt(Math.abs(e[0][1]), 0)}i`;
  const sc = Math.max(Math.abs(e[0]), Math.abs(e[1]));
  return e.map(v => fmt(v, sc)).join(', ');
};
// a coordinate is small against the window, not against 1: rounding noise prints as 0, and deep zoom still reads
export const fmtXY = (app, p) => `(${fmt(p.x, app.radius())}, ${fmt(p.y, app.radius())})`;

export const badge = (cls, t, s) => `<div class="badge ${cls}">${t}${s ? `<small>${s}</small>` : ''}</div>`;

export function mountSidebar(app) {
  let lastSide = '', lastCRN = '';
  const { state } = app;

  const speciesTex = i => { const n = state.vars[i]; return /^[a-z]$/.test(n) ? n.toUpperCase() : symTex(n); };
  const complexTex = c => c.map((n, i) => n ? (n > 1 ? n : '') + speciesTex(i) : '').filter(Boolean).join('+') || '\\varnothing';
  function rateTex(r) {
    const up = [], down = [];
    for (const [k, p] of Object.entries(r.f)) {
      const t = factorTex(k), a = Math.abs(p);
      (p > 0 ? up : down).push(a === 1 ? t : `${t}^{${+a.toPrecision(4)}}`);
    }
    const n = Math.abs(r.num), num = String(+n.toPrecision(4));
    const top = (n === 1 && up.length ? '' : num) + up.join('');
    return (r.num < 0 ? '-' : '') + (down.length ? `\\frac{${top || 1}}{${down.join('')}}` : top);
  }
  const reactionTex = r => `${complexTex(r.r)}\\xrightarrow{${rateTex(r)}}${complexTex(r.p)}`;

  function renderCRN() {
    const crn = app.an && app.an.crn, box = $('crn');
    const key = !crn ? '' : crn.err ? crn.err : crn.rx.map(reactionTex).join('\n');
    if (key === lastCRN) return;
    lastCRN = key;
    box.innerHTML = '';
    if (!crn) return;
    if (crn.err) { box.innerHTML = `<div class="empty">${crn.err}</div>`; return; }
    for (const t of key.split('\n')) {
      const m = new MathfieldElement();
      m.readOnly = true; m.tabIndex = -1; m.className = 'rx';
      m.value = t;
      box.appendChild(m);
    }
  }

  function render() {
    const { an } = app;
    let badges = '', fps = '';
    if (an) {
      const B = badge;
      if (an.hamiltonian) badges += B('good', 'Conservative: Hamiltonian', `${an.divNote}, so energy H is conserved; H contours drawn, symplectic integrator used`);
      if (an.revY) badges += B('good', `Reversible under t→−t, ${symHtml(state.vars[1])}→−${symHtml(state.vars[1])}`, 'linear centers on the symmetry axis are true centers');
      if (an.revX) badges += B('good', `Reversible under t→−t, ${symHtml(state.vars[0])}→−${symHtml(state.vars[0])}`, 'linear centers on the symmetry axis are true centers');
      if (an.E) {
        const e = an.E;
        // the two tints would mix: while layer D shows the sign of div(B·f), the dE/dt tint is not drawn
        const dOn = app.layers.find(l => l.id === 'dulac')?.enabled, tint = c => dOn ? '' : ` (${c} tint)`;
        if (e.conserved) badges += B('good', 'E is conserved ✓', 'dE/dt = 0 at all sampled points; level sets are orbits');
        else if (e.pos === 0 && e.neg > 0) badges += B('good', 'dE/dt ≤ 0 in view: Lyapunov candidate', `E decreases along every trajectory here${tint('blue')}`);
        else if (e.neg === 0 && e.pos > 0) badges += B('', 'dE/dt ≥ 0 in view', `E increases along trajectories${tint('red')}`);
        else badges += B('bad', 'E is not conserved', dOn ? `its dE/dt tint is hidden while layer D shows the sign of div${state.B.trim() ? '(B·f)' : ' f'}` : 'tint shows where dE/dt > 0 (red) or < 0 (blue)');
      }
      if (!badges) badges = `<div class="empty">No conserved quantity or symmetry detected in view${an.divNote ? ` (${an.divNote})` : ''}.</div>`;
      const C = colors();
      const { rows, curve } = fpTable(an.fps);
      fps = rows.map(([p, i]) => `<tr data-i="${i}"><td><span class="dot" style="border-color:${fpColor(p, C)};background:${p.stab === 'stable' || p.stab === 'saddle' ? fpColor(p, C) : 'transparent'}"></span></td>
      <td>${p.type}${p.note ? `<br><span class="help">${p.note}</span>` : ''}</td>
      <td class="num">${fmtXY(app, p)}<br>λ = ${fmtEigs(p.eig)}</td></tr>`).join('');
      if (curve) fps += `<tr><td><span class="dot" style="border-color:${C['fp-degen']}"></span></td><td colspan="2">curve of fixed points (Δ = 0 everywhere on it)<br><span class="help">${curve} points sampled in view; the linearization is inconclusive along it</span></td></tr>`;
    }
    renderCRN();
    const side = badges + '|' + fps;
    if (side === lastSide) return;
    lastSide = side;
    $('badges').innerHTML = badges;
    $('fps').innerHTML = fps || '<tr><td class="empty">none in view</td></tr>';
    $('fpcount').textContent = an ? `${fpTable(an.fps).count} in view` : '';
  }

  $('fps').addEventListener('click', e => {
    const tr = e.target.closest('tr[data-i]'); if (!tr || !app.an) return;
    const p = app.an.fps[+tr.dataset.i];
    app.view.cx = p.x; app.view.cy = p.y; app.requestDraw(true);
  });

  return { render, invalidate() { lastSide = ''; } };
}
