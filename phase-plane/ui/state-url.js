// Presets, and the URL that holds the full state, so a link reproduces the view.
// The system, parameters, view, trajectories and layers are written here; every tool and dock tab adds
// its own query parameters through save()/load() (the index circle is "ix", the open diagram "bif").

export const PRESETS = [
  { name: 'Linear system', f: 'ax+by', g: 'cx+dy', params: { a: [-0.5, -3, 3], b: [2, -3, 3], c: [-2, -3, 3], d: [-0.5, -3, 3] }, r: 3 },
  { name: 'Competition (rabbits vs sheep)', f: 'x(3-x-2y)', g: 'y(2-x-y)', view: [1.5, 1.2], r: 1.9 },
  { name: 'Predator–prey with conserved E', f: 'x(a-y)', g: 'y(x-b)', E: 'x-b\\ln x+y-a\\ln y', params: { a: [1, 0.1, 3], b: [1, 0.1, 3] }, view: [1.3, 1.3], r: 1.6 },
  { name: 'Pendulum (damping b)', vars: ['theta', 'v'], so: true, g: '-\\sin\\theta-bv', params: { b: [0, 0, 1] }, r: 3.6 },
  { name: 'Double-well oscillator', so: true, g: 'x-x^3-by', params: { b: [0, 0, 1] }, r: 1.9 },
  { name: 'Van der Pol oscillator', so: true, g: '\\mu(1-x^2)y-x', params: { mu: [1, 0, 5] }, r: 4 },
  { name: 'Hopf bifurcation (supercritical)', f: '\\mu x-y-x(x^2+y^2)', g: 'x+\\mu y-y(x^2+y^2)', params: { mu: [0.2, -1, 1] }, r: 1.4, bif: 'mu' },
  { name: 'Saddle-node bifurcation', f: '\\mu-x^2', g: '-y', params: { mu: [0.5, -1, 1] }, r: 1.8, bif: 'mu' },
  { name: 'Pitchfork bifurcation', f: '\\mu x-x^3', g: '-y', params: { mu: [0.5, -1, 1] }, r: 1.6, bif: 'mu' },
  { name: 'Transcritical bifurcation', f: '\\mu x-x^2', g: '-y', params: { mu: [0.5, -1, 1] }, r: 1.6, bif: 'mu' },
  { name: 'Glycolytic oscillator', f: '-x+ay+x^2y', g: 'b-ay-x^2y', params: { a: [0.08, 0, 0.2], b: [0.6, 0, 1.5] }, view: [1, 1.3], r: 1.6 },
  { name: 'Glycolysis: trapping region (7.3)', f: '-x+ay+x^2y', g: 'b-ay-x^2y', params: { a: [0.08, 0, 0.2], b: [0.6, 0, 1.5] }, view: [4, 3.75], r: 4.3, region: 'glycolysis' },
  { name: 'Lyapunov function check', f: '-x+4y', g: '-x-y^3', E: 'x^2+4y^2', r: 1.6 },
  { name: 'Reversible system', f: 'y-y^3', g: '-x-y^2', view: [-0.4, 0], r: 1.8 },
  { name: 'Hopf, supercritical (polar)', polar: true, f: '\\mu r-r^3', g: '\\omega+br^2', params: { mu: [0.2, -0.5, 0.5], omega: [1, -2, 2], b: [0, -2, 2] }, r: 1.2, bif: 'mu' },
  { name: 'Hopf, subcritical (polar)', polar: true, f: '\\mu r+r^3-r^5', g: '\\omega+br^2', params: { mu: [-0.1, -0.5, 0.3], omega: [1, -2, 2], b: [0, -2, 2] }, r: 1.6, bif: 'mu' },
  { name: 'Infinite-period bifurcation (polar)', polar: true, f: 'r(1-r^2)', g: '\\mu-\\sin\\theta', params: { mu: [1.2, 0, 2] }, r: 1.6, bif: 'mu' },
  { name: 'Linear center, nonlinear spiral', f: '-y+ax(x^2+y^2)', g: 'x+ay(x^2+y^2)', params: { a: [0, -1, 1] }, r: 1.4 },
  // chapter 7: closed orbits ruled out, and limit cycles
  { name: '7.2 Gradient system (no closed orbits)', f: '\\sin y', g: 'x\\cos y', r: 3.2 },
  { name: '7.2.2 Dulac, B = 1/(xy) (competition)', f: 'x(2-x-y)', g: 'y(4x-x^2-3)', B: '\\frac{1}{xy}', view: [1.6, 1.4], r: 0.95 },
  { name: '7.2.3 Dulac, B = e^(−2x)', f: 'y', g: '-x-y+x^2+y^2', B: 'e^{-2x}', view: [0.4, 0], r: 1.6 },
  { name: '8.2 Subcritical Hopf: stable and unstable cycle', f: 'x\\left(\\mu+x^2+y^2-\\left(x^2+y^2\\right)^2\\right)-y', g: 'y\\left(\\mu+x^2+y^2-\\left(x^2+y^2\\right)^2\\right)+x', params: { mu: [-0.1, -0.3, 0.1] }, r: 1.3, bif: 'mu' },
  { name: '7.5 Relaxation oscillation: van der Pol μ = 10', f: '\\mu(y-\\frac{1}{3}x^3+x)', g: '-\\frac{x}{\\mu}', params: { mu: [10, 0.5, 20] }, r: 2.6, tab: 'ts', seeds: [[0.5, 0.2]], tv: [-10, 90] },
  { name: '7.6 Averaging: van der Pol ε = 0.1', so: true, g: '-x-\\epsilon(x^2-1)y', params: { epsilon: [0.1, 0, 5] }, r: 3, tab: 'av' },
  { name: '7.6 Averaging: Duffing', so: true, g: '-x-\\epsilon x^3', params: { epsilon: [0.1, 0, 1] }, r: 3, tab: 'av' },
];

const r6 = v => +v.toPrecision(6);

// a preset replaces the system; tools and tabs reset or take a hint from it (preset.bif names the swept parameter)
export function applyPreset(p, app) {
  const { state } = app;
  state.vars = p.vars ? [...p.vars] : ['x', 'y'];
  state.so = !!p.so; state.polar = !!p.polar;
  state.f = p.so ? '' : p.f;
  state.g = p.g; state.E = p.E || ''; state.B = p.B || '';
  state.seeds = [];
  for (const [n, [v, min, max]] of Object.entries(p.params || {})) state.params[n] = { v, min, max };
  for (const x of [...app.tools, ...app.tabs]) x.preset?.(p, app);
  const [cx, cy] = p.view || [0, 0];
  app.setRadius(cx, cy, p.r || 3);
}

export function encodeState(app) {
  const { state, model, view } = app, q = new URLSearchParams();
  if (!state.so) q.set('f', state.f);
  q.set('g', state.g);
  if (state.E) q.set('E', state.E);
  if (state.B) q.set('B', state.B);
  q.set('vars', state.vars.join(','));
  if (state.so) q.set('so', '1');
  if (state.polar) q.set('mode', 'polar');
  if (model) q.set('p', model.used.map(n => { const p = state.params[n]; return `${n}:${p.v}:${p.min}:${p.max}`; }).join(';'));
  q.set('view', [view.cx, view.cy, app.radius()].map(r6).join(','));
  if (state.seeds.length) q.set('t', state.seeds.map(s => s.map(r6).join(',')).join(';'));
  q.set('L', app.layers.filter(l => l.enabled && l.key).map(l => l.key).join(''));
  for (const x of [...app.tools, ...app.tabs]) {
    const s = x.save?.(app);
    if (s) for (const [k, v] of Object.entries(s)) q.set(k, v);
  }
  return q.toString();
}

// returns null when the hash holds no system, else the ids of the dock tabs to open
export function decodeState(hash, app) {
  if (!hash) return null;
  const q = new URLSearchParams(hash), { state } = app;
  if (!q.has('g')) return null;
  state.vars = (q.get('vars') || 'x,y').split(',');
  state.so = q.get('so') === '1';
  state.polar = q.get('mode') === 'polar';
  state.f = q.get('f') || ''; state.g = q.get('g'); state.E = q.get('E') || ''; state.B = q.get('B') || '';
  for (const s of (q.get('p') || '').split(';').filter(Boolean)) {
    const [n, v, min, max] = s.split(':');
    state.params[n] = { v: +v, min: +min, max: +max };
  }
  state.seeds = (q.get('t') || '').split(';').filter(Boolean).map(s => s.split(',').map(Number));
  if (q.has('L')) { const L = q.get('L'); for (const l of app.layers) if (l.key) l.enabled = L.includes(l.key); }
  for (const t of app.tools) t.load?.(q, app);
  const open = app.tabs.filter(t => t.load?.(q, app)).map(t => t.id);
  const [cx, cy, r] = (q.get('view') || '0,0,3').split(',').map(Number);
  app.setRadius(cx, cy, r);
  return open;
}
