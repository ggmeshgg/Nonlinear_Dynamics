// Strogatz chapter 7 (limit cycles): known answers for the mathematics in core.js. As in core.test.js, every expected
// value comes from the analysis written next to it, or from an integration written here, independently of core.js
// (classical RK4 with a fixed step), never from what the code printed. Systems are checked at several windows, offsets
// and scales, judged against their own size.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  P, use, compileLatex, buildModel, detectStructure, equilibria, trajectorySeries,
  singularities, gradientCheck, gradientGrid, dulac, lyapunovOrbits, limitCycles, cycleThrough, averaging, lienard,
  sampleGrid,
} from '../core.js';

function load(f, g, { E = '', vars = ['x', 'y'], polar = false, params = {} } = {}) {
  const v = polar ? ['r', 'theta'] : vars;
  const m = buildModel(compileLatex(f, v), compileLatex(g, v), E ? compileLatex(E, v) : null, v, polar);
  for (const n of Object.keys(P)) delete P[n];
  for (const n of m.used) P[n] = params[n] ?? 1;
  for (const [n, val] of Object.entries(params)) P[n] = val;   // B's parameters too
  use(m);
  return m;
}
const win = (cx, cy, r) => ({ x0: cx - r, x1: cx + r, y0: cy - r, y1: cy + r });
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} vs ${b} (±${tol})`);
function analyze(b) {
  const st = detectStructure(b);
  return { st, ...equilibria(b, 101, 101, st) };
}
const cyclesIn = (b, opts) => { const { st, fps } = analyze(b); return limitCycles(b, fps, st, opts); };
let seed = 7;
const rnd = () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// ---------- an integrator of our own, for reference values ----------
// Classical RK4 with a fixed step on (f, g) given as plain JS. period(): time between successive upward crossings of
// x = xc, located by cubic Hermite interpolation of the step; amp: max of x over the last period.
function rk4(f, g, x, y, h, n, each) {
  for (let k = 0; k < n; k++) {
    const k1x = f(x, y), k1y = g(x, y);
    const k2x = f(x + h / 2 * k1x, y + h / 2 * k1y), k2y = g(x + h / 2 * k1x, y + h / 2 * k1y);
    const k3x = f(x + h / 2 * k2x, y + h / 2 * k2y), k3y = g(x + h / 2 * k2x, y + h / 2 * k2y);
    const k4x = f(x + h * k3x, y + h * k3y), k4y = g(x + h * k3x, y + h * k3y);
    const nx = x + h / 6 * (k1x + 2 * k2x + 2 * k3x + k4x), ny = y + h / 6 * (k1y + 2 * k2y + 2 * k3y + k4y);
    if (each && each(x, y, nx, ny, k * h, h, k1x, f(nx, ny))) break;
    x = nx; y = ny;
  }
  return [x, y];
}
function refCycle(f, g, x0, y0, h, transient, periods = 2, Tmax = 100, xc = 0) {
  let [x, y] = rk4(f, g, x0, y0, h, Math.round(transient / h));
  const ups = [];
  let amp = -Infinity, t0 = 0;
  rk4(f, g, x, y, h, Math.round((periods + 1) * Tmax / h), (xa, ya, xb, yb, t, hh, da, db) => {
    if (ups.length > periods) return true;
    if (ups.length) amp = Math.max(amp, xb);
    if (xa < xc && xb >= xc) {
      // Hermite cubic on [0, 1] for x − xc, root by bisection
      const p = s => { const h00 = 2 * s ** 3 - 3 * s ** 2 + 1, h10 = s ** 3 - 2 * s ** 2 + s, h01 = -2 * s ** 3 + 3 * s ** 2, h11 = s ** 3 - s ** 2; return h00 * (xa - xc) + h10 * hh * da + h01 * (xb - xc) + h11 * hh * db; };
      let lo = 0, hi = 1;
      for (let it = 0; it < 60; it++) { const m = (lo + hi) / 2; if (p(m) < 0) lo = m; else hi = m; }
      ups.push(t0 + t + lo * hh);
    }
  });
  const T = (ups[ups.length - 1] - ups[0]) / (ups.length - 1);
  return { T, amp };
}

// ---------- singular points: the check every claim below rests on ----------

test('singularities: poles, jumps and corners are found, smooth fields are not flagged', async t => {
  const b = win(0, 0, 2);
  const kinds = fn => singularities([{ name: 'u', fn }], b).points.map(p => p.kind);
  await t.test('1/x: a pole along x = 0', () => {
    const pts = singularities([{ name: 'u', fn: x => 1 / x }], b).points;
    assert.ok(pts.length && pts.every(p => p.kind === 'pole' && Math.abs(p.x) < 1e-6), JSON.stringify(pts));
  });
  await t.test('sign(x − 0.3): a jump; |x − 0.3|: a corner; |x − 0.3|·(x − 0.3) is C¹', () => {
    assert.ok(kinds(x => Math.sign(x - 0.3)).includes('jump'));
    assert.deepEqual([...new Set(kinds(x => Math.abs(x - 0.3)))], ['notC1']);
    assert.deepEqual(kinds(x => Math.abs(x - 0.3) * (x - 0.3)), []);
  });
  await t.test('1/(x² + y²) and ln(x² + y²): isolated poles at the origin, off every grid line', () => {
    for (const fn of [(x, y) => 1 / (x * x + y * y), (x, y) => Math.log(x * x + y * y)]) {
      const pts = singularities([{ name: 'u', fn }], b).points;
      assert.ok(pts.length && pts.every(p => p.kind === 'pole' && Math.hypot(p.x, p.y) < 1e-6), JSON.stringify(pts));
    }
  });
  await t.test('√x: no value for x < 0', () => assert.ok(kinds(x => Math.sqrt(x)).includes('undefined')));
  await t.test('smooth fields at any zoom: sin 50x, x⁹, e^(10x), 1/(x² + y² + 10⁻⁶), and a pole just outside', () => {
    for (const [fn, bb] of [
      [(x, y) => Math.sin(50 * x) * Math.cos(30 * y), b], [x => x ** 9, win(3, -2, 40)], [x => Math.exp(10 * x), b],
      [(x, y) => 1 / (x * x + y * y + 1e-6), b], [x => 1 / (x - 2.001), b], [(x, y) => x * y, win(1e6, -1e6, 1e-3)],
    ]) assert.deepEqual(singularities([{ name: 'u', fn }], bb).points, []);
  });
});

// ---------- 1. gradient systems ----------

test('gradient: ẋ = sin y, ẏ = x cos y is −∇V with V = −x sin y; V is recovered', () => {
  // −∂V/∂x = sin y, −∂V/∂y = x cos y. Entire field: the conclusion holds in the whole plane.
  load('\\sin y', 'x\\cos y');
  for (const b of [win(0, 0, 3), win(7, -4, 0.01), win(-300, 200, 50)]) {
    const r = gradientCheck(b);
    assert.equal(r.status, 'gradient'); assert.equal(r.how, 'identically'); assert.equal(r.scope, 'plane');
    assert.equal(r.noClosedOrbits, true);
    // 201 × 201: the page's grid of 4 px on 800 px; the widest window holds 16 periods of sin y
    const G = gradientGrid(sampleGrid(null, b, 201, 201)), V = (x, y) => -x * Math.sin(y);
    let lo = Infinity, hi = -Infinity, err = 0;
    const c0 = V(b.x0, b.y0);
    for (let j = 0; j < 201; j++) for (let i = 0; i < 201; i++) {
      const want = V(G.xs[i], G.ys[j]) - c0; lo = Math.min(lo, want); hi = Math.max(hi, want);
      err = Math.max(err, Math.abs(G.v[j * 201 + i] - want));
    }
    assert.ok(err <= 1e-6 * (hi - lo), `V error ${err} of range ${hi - lo}`);
  }
});

test('gradient: a rotation is not (∂f/∂y − ∂g/∂x = −2)', () => {
  load('-y', 'x');
  for (const b of [win(0, 0, 2), win(50, 50, 1e-3)]) {
    const r = gradientCheck(b);
    assert.equal(r.status, 'not-gradient'); assert.equal(r.noClosedOrbits, false);
  }
});

test('gradient: ẋ = ay, ẏ = x is one only at a = 1 (curl a − 1), and is said to be so at these values', () => {
  load('ay', 'x', { params: { a: 1 } });
  const r = gradientCheck(win(0, 0, 2));
  assert.equal(r.status, 'gradient'); assert.equal(r.how, 'parameters');
  load('ay', 'x', { params: { a: 1.001 } });
  assert.equal(gradientCheck(win(0, 0, 2)).status, 'not-gradient');
});

test('gradient: the angle field (y, −x)/(x² + y²) is curl-free, but has circles for orbits: blocked when the origin is in view', () => {
  // f = y/r², g = −x/r²: ∂f/∂y = (x² − y²)/r⁴ = ∂g/∂x. Orbits: circles about the origin (ṙ = 0, θ̇ = −1/r²).
  // V = θ (up to sign) is many-valued round the origin, so the gradient argument fails exactly there.
  load('\\frac{y}{x^2+y^2}', '\\frac{-x}{x^2+y^2}');
  for (const b of [win(0, 0, 3), win(0.2, -0.1, 0.5), win(0, 0, 1e-4), win(1e-5, 2e-5, 1e-4)]) {
    const r = gradientCheck(b);
    assert.equal(r.status, 'blocked', JSON.stringify(b)); assert.equal(r.noClosedOrbits, false); assert.equal(r.potential, false);
    assert.ok(r.singular.some(p => Math.hypot(p.x, p.y) < 1e-3 * (b.x1 - b.x0)), JSON.stringify(r.singular));
  }
  // A window clear of the origin is simply connected and the field is smooth there: V = θ is single-valued.
  for (const b of [win(5, 5, 2), win(-3, 0, 2.9), win(1e3, -1e3, 10), win(0, 1e-3, 5e-4)]) {
    const r = gradientCheck(b);
    assert.equal(r.status, 'gradient', JSON.stringify(b)); assert.equal(r.scope, 'window'); assert.equal(r.noClosedOrbits, true);
  }
  // f and g are both singular at the origin: the text names it once, not once per component
  const t = gradientCheck(win(0, 0, 2)).text;
  assert.equal(t.split('the field has a pole near (0, 0)').length - 1, 1, t);
  // the same field typed in polar form: ṙ = 0, θ̇ = −1/r²
  load('0', '-\\frac{1}{r^2}', { polar: true });
  assert.equal(gradientCheck(win(0, 0, 2)).status, 'blocked');
  assert.equal(gradientCheck(win(4, 0, 1)).status, 'gradient');
  // the text names the polar curl, not ∂f/∂θ − ∂g/∂r (f = ṙ, g = θ̇ there, and that difference is not the curl)
  assert.match(gradientCheck(win(4, 0, 1)).text, /∂\(r²θ̇\)\/∂r − ∂ṙ\/∂θ/);
  load('r', '1', { polar: true });
  assert.doesNotMatch(gradientCheck(win(0, 0, 2)).text, /∂theta/);
});

test('gradient: random polynomial V → detected, V recovered up to a constant; a small non-gradient part → not', () => {
  const tex = terms => terms.map(([c, i, j]) => `${c < 0 ? '-' : '+'}${Math.abs(c)}${i ? `x^{${i}}` : ''}${j ? `y^{${j}}` : ''}`).join('').replace(/^\+/, '') || '0';
  for (let k = 0; k < 6; k++) {
    const V = [];
    for (let i = 0; i <= 4; i++) for (let j = 0; i + j <= 4; j++) if (i + j && rnd() < 0.6) V.push([+(2 * rnd() - 1).toFixed(3), i, j]);
    // f = −∂V/∂x, g = −∂V/∂y, differentiated here term by term
    const f = V.filter(([, i]) => i).map(([c, i, j]) => [+(-c * i).toFixed(6), i - 1, j]);
    const g = V.filter(([, , j]) => j).map(([c, i, j]) => [+(-c * j).toFixed(6), i, j - 1]);
    const Vf = (x, y) => V.reduce((s, [c, i, j]) => s + c * x ** i * y ** j, 0);
    load(tex(f), tex(g));
    const s = 10 ** (4 * rnd() - 2), b = win((rnd() - 0.5) * 6 * s, (rnd() - 0.5) * 6 * s, s);
    const r = gradientCheck(b);
    assert.equal(r.status, 'gradient', `${tex(f)} | ${tex(g)}`); assert.equal(r.scope, 'plane');
    const G = gradientGrid(sampleGrid(null, b, 41, 41)), c0 = Vf(b.x0, b.y0);
    let lo = Infinity, hi = -Infinity, err = 0;
    for (let j = 0; j < 41; j++) for (let i = 0; i < 41; i++) {
      const want = Vf(G.xs[i], G.ys[j]) - c0; lo = Math.min(lo, want); hi = Math.max(hi, want);
      err = Math.max(err, Math.abs(G.v[j * 41 + i] - want));
    }
    assert.ok(err <= 1e-6 * (hi - lo) + 1e-12 * Math.abs(c0), `V error ${err} of range ${hi - lo}`);
    // add 0.01·x to g: ∂g/∂x changes by 0.01, ∂f/∂y does not
    load(tex(f), tex([...g, [0.01, 1, 0]]));
    assert.equal(gradientCheck(b).status, 'not-gradient');
  }
});

// ---------- 2. Dulac and Bendixson ----------

test('Dulac, Strogatz example 7.2.2: B = 1/(xy) gives div = −1/y < 0 in x, y > 0; a window over an axis is blocked', () => {
  // Bf = (2 − x − y)/y, Bg = (4x − x² − 3)/x: ∂/∂x(Bf) = −1/y, ∂/∂y(Bg) = 0.
  load('x(2-x-y)', 'y(4x-x^2-3)');
  for (const b of [win(2, 2, 1.5), win(0.5, 3, 0.45), { x0: 1e-3, x1: 3, y0: 1e-3, y1: 5 }, win(40, 20, 15)]) {
    const r = dulac(b, '\\frac{1}{xy}');
    assert.equal(r.status, 'strict', JSON.stringify(b) + r.text); assert.equal(r.sign, -1); assert.equal(r.noClosedOrbits, true);
    assert.equal(r.scope, 'window');
    for (const [x, y] of [[0.7, 1.3], [2.5, 0.2], [9, 4]]) close(r.fn(x, y), -1 / y, 1e-12 / y);
  }
  // B has a pole on the axes: Dulac needs B to be C¹ on the region
  for (const b of [win(1, 1, 1.5), win(0, 0, 2), { x0: -0.1, x1: 3, y0: 0.5, y1: 3 }, { x0: 0, x1: 3, y0: 0.5, y1: 3 }]) {
    const r = dulac(b, '\\frac{1}{xy}');
    assert.equal(r.status, 'blocked', JSON.stringify(b)); assert.equal(r.noClosedOrbits, false);
    assert.ok(r.singular.some(p => Math.abs(p.x) < 1e-6 || Math.abs(p.y) < 1e-6), JSON.stringify(r.singular));
  }
});

test('Dulac, Strogatz example 7.2.3: ẋ = y, ẏ = −x − y + x² + y², B = e^(−2x): div = −e^(−2x) < 0', () => {
  // Bf = e^(−2x) y → −2e^(−2x) y; Bg = e^(−2x)(−x − y + x² + y²) → e^(−2x)(−1 + 2y); sum −e^(−2x).
  load('y', '-x-y+x^2+y^2');
  for (const b of [win(0, 0, 3), win(-5, 4, 2), win(0.1, 0.1, 1e-4), win(0, 0, 12)]) {
    const r = dulac(b, 'e^{-2x}');
    assert.equal(r.status, 'strict', JSON.stringify(b)); assert.equal(r.noClosedOrbits, true);
    for (const [x, y] of [[0.3, -1], [-2, 2], [1.5, 0.4]]) close(r.fn(x, y), -Math.exp(-2 * x), 1e-12 * Math.exp(-2 * x));
  }
});

test('Dulac with B = xᵃyᵇ (exercises 7.2.x): the closed form, and the competition model with a = b = −1', () => {
  // Competition ẋ = x(p − x − qy), ẏ = y(u − wx − y). With B = xᵃyᵇ, by hand:
  // div(Bf)/(xᵃyᵇ) = (a + 1)(p − x − qy) − x + (b + 1)(u − wx − y) − y.
  load('x(p-x-qy)', 'y(u-wx-y)', { params: { p: 3, q: 2, u: 2, w: 1, a: 0.37, b: -1.6 } });
  const B = compileLatex('x^{a}y^{b}', ['x', 'y']);
  const r = dulac({ x0: 0.2, x1: 3, y0: 0.3, y1: 2 }, B);
  for (const [x, y] of [[0.5, 0.7], [2.2, 1.1], [1, 1.9]]) {
    const want = x ** 0.37 * y ** -1.6 * ((1.37) * (3 - x - 2 * y) - x + (-0.6) * (2 - x - y) - y);
    close(r.fn(x, y), want, 1e-11 * Math.abs(want));
  }
  // a = b = −1: div = −1/y − 1/x < 0 in the open quadrant: no closed orbits there (Strogatz 7.2)
  for (const k of [[0, 1], [1, 1]]) {
    P.a = -1; P.b = -1;
    const b = k[0] ? win(5, 5, 4.9) : { x0: 0.01, x1: 4, y0: 0.01, y1: 4 };
    const s = dulac(b, B);
    assert.equal(s.status, 'strict'); assert.equal(s.noClosedOrbits, true);
    close(s.fn(0.5, 2), -1 / 0.5 - 1 / 2, 1e-12);
  }
  // x^a with a non-integer has no value for x < 0: a window there is blocked
  P.a = 0.5; P.b = 1;
  assert.equal(dulac(win(0, 1, 1), B).status, 'blocked');
});

test('Bendixson (no B): damped oscillator div = −b < 0 everywhere; ẍ + x + ẋ³ = 0 has div = −3ẋ² ≤ 0, zero on a line', () => {
  load('y', '-x-by', { params: { b: 0.4 } });
  for (const b of [win(0, 0, 3), win(100, -50, 0.01)]) {
    const r = dulac(b);
    assert.equal(r.status, 'strict'); assert.equal(r.bendixson, true); assert.equal(r.proof, 'symbolic'); assert.equal(r.scope, 'plane');
    close(r.fn(1, 2), -0.4, 1e-12);
  }
  // div = −3y²: negative except on y = 0, a curve of measure zero. The integral over any region is still < 0.
  load('y', '-x-y^3');
  const r = dulac(win(0.3, -0.2, 2));
  assert.equal(r.status, 'weak'); assert.equal(r.sign, -1); assert.equal(r.proof, 'symbolic'); assert.equal(r.noClosedOrbits, true);
  assert.match(r.text, /zero only on y = 0/);
  // undamped pendulum: div ≡ 0 at b = 0 says nothing
  load('v', '-\\sin\\theta-bv', { vars: ['theta', 'v'], params: { b: 0 } });
  assert.equal(dulac(win(0, 0, 3)).status, 'zero');
  // the weak status from sampling alone: div = −(x − y)² written so that no polynomial sign rule applies
  load('-\\frac{1}{3}(x-y)^3', '\\sin(1)');
  const w = dulac(win(0, 0, 2));
  assert.equal(w.status, 'weak'); assert.equal(w.proof, 'sampled'); assert.equal(w.noClosedOrbits, false);
});

test('van der Pol has a limit cycle: no multiplier B and no window containing it may claim "no closed orbits"', () => {
  // The cycle (amplitude 2.01 in x, about 2.7 in y at μ = 1) lies in every window below. By Green's theorem the
  // integral of div(Bf) over its inside is 0, so div(Bf) cannot have one sign there, whatever B is: a 'strict' claim
  // (or any noClosedOrbits) would be false.
  load('y', '\\mu(1-x^2)y-x', { params: { mu: 1 } });
  const fam = [
    () => { const [a, b, c, d] = [0, 0, 0, 0].map(() => +(2 * rnd() - 1).toFixed(2)); return `e^{${a}x+${b}y+${c}x^2+${d}y^2}`; },
    () => `1+${(2 * rnd()).toFixed(2)}x^2+${(2 * rnd()).toFixed(2)}y^2`,
    () => `\\frac{1}{1+${(3 * rnd()).toFixed(2)}x^2+${(3 * rnd()).toFixed(2)}y^2}`,
    () => `(x^2+y^2)^{${(4 * rnd() - 2).toFixed(2)}}`,
    () => `e^{${(2 * rnd() - 1).toFixed(2)}x y}`,
    () => '',
  ];
  let n = 0;
  for (let k = 0; k < 18; k++) {
    const Btex = fam[k % fam.length](), R = 3.5 + 6 * rnd(), cx = (rnd() - 0.5) * (R - 3.2), cy = (rnd() - 0.5) * (R - 3.2);
    const r = dulac(win(cx, cy, R), Btex || null);
    assert.ok(!r.noClosedOrbits && r.status !== 'strict', `B = ${Btex}: ${r.status} ${r.text}`);
    n++;
  }
  assert.equal(n, 18);
});

test('Lyapunov E: strict decrease away from fixed points rules closed orbits out; a sign change or conservation does not', async t => {
  await t.test('ẋ = −x + 4y, ẏ = −x − y³, E = x² + 4y²: dE/dt = −2x² − 8y⁴ < 0 except at the origin', () => {
    load('-x+4y', '-x-y^3', { E: 'x^2+4y^2' });
    for (const b of [win(0, 0, 2), win(0.5, -0.3, 1e-3), win(30, 30, 50)]) {
      const r = lyapunovOrbits(b, analyze(b).fps);
      assert.equal(r.noClosedOrbits, true, r.text); assert.equal(r.sign, -1);
    }
  });
  await t.test('damped oscillator, E = x² + y²: dE/dt = −2by², zero on y = 0, which holds no loop', () => {
    load('y', '-x-by', { E: 'x^2+y^2', params: { b: 0.3 } });
    const b = win(0.2, 0.1, 2), r = lyapunovOrbits(b, analyze(b).fps);
    assert.equal(r.status, 'weak'); assert.equal(r.proof, 'symbolic'); assert.equal(r.noClosedOrbits, true); assert.equal(r.leaves, true);
  });
  await t.test('van der Pol, E = x² + y²: dE/dt = 2μ(1 − x²)y² takes both signs: no claim', () => {
    load('y', '\\mu(1-x^2)y-x', { E: 'x^2+y^2', params: { mu: 1 } });
    const r = lyapunovOrbits(win(0, 0, 3));
    assert.equal(r.status, 'mixed'); assert.equal(r.noClosedOrbits, false);
  });
  await t.test('E = (r² − 1)² for ṙ = r(1 − r²), θ̇ = 1: dE/dt = −4r²(1 − r²)² ≤ 0, but zero on the cycle r = 1 itself', () => {
    // the zero set of dE/dt is the closed orbit: nothing may be claimed, and it must not be read as a sign change either
    for (const [f, g, E, polar] of [['r(1-r^2)', '1', '(r^2-1)^2', true], ['x(1-x^2-y^2)-y', 'y(1-x^2-y^2)+x', '(x^2+y^2-1)^2', false]]) {
      load(f, g, { E, polar });
      const b = win(0.1, 0, 2), r = lyapunovOrbits(b, analyze(b).fps);
      assert.equal(r.status, 'weak', r.text); assert.equal(r.leaves, false); assert.equal(r.noClosedOrbits, false);
      assert.ok(r.touch.some(p => Math.abs(Math.hypot(p.x, p.y) - 1) < 1e-3), JSON.stringify(r.touch));
    }
  });
  await t.test('harmonic oscillator, E = x² + y²: conserved, closed orbits everywhere', () => {
    load('y', '-x', { E: 'x^2+y^2' });
    const r = lyapunovOrbits(win(0, 0, 3));
    assert.equal(r.status, 'conserved'); assert.equal(r.noClosedOrbits, false);
  });
});

// ---------- 3. limit cycles on the phase plane ----------

test('van der Pol μ = 1: one stable cycle, amplitude 2.0086, period 6.6633, the same at other offsets and scales', () => {
  // Reference values from the RK4 integration below; the literature has T = 6.66329, max x = 2.00862.
  const ref = refCycle((x, y) => y, (x, y) => (1 - x * x) * y - x, 0.5, 0, 1e-3, 60);
  close(ref.T, 6.66329, 1e-4); close(ref.amp, 2.00862, 1e-4);
  // the system moved to (p, q), stretched by s and sped up by k: X = p + s x, Y = q + s y, t' = t / k
  for (const [p, q, s, k] of [[0, 0, 1, 1], [30, -7, 1000, 1], [-0.2, 0.1, 1e-3, 1], [5, 5, 2, 50], [0, 0, 1, 1e-3]]) {
    const U = '\\left(\\frac{x-p}{s}\\right)', V = '\\left(\\frac{y-q}{s}\\right)';
    load(`ks${V}`, `ks\\left(\\mu\\left(1-${U}^2\\right)${V}-${U}\\right)`, { params: { mu: 1, p, q, s, k } });
    const lc = cyclesIn(win(p, q, 4 * s));
    assert.equal(lc.cycles.length, 1, `${[p, q, s, k]}: ${lc.cycles.map(c => c.stability)}`);
    const c = lc.cycles[0];
    assert.equal(c.stability, 'stable');
    close((c.x[1] - p) / s, ref.amp, 2e-5, 'amplitude'); close((p - c.x[0]) / s, ref.amp, 2e-5, 'amplitude');
    close(c.period * k, ref.T, 1e-5 * ref.T, 'period');
    assert.ok(c.periodErr * k < 1e-5 && Math.abs(c.period * k - ref.T) <= Math.max(10 * c.periodErr * k, 1e-8), `error bar ${c.periodErr}`);
    // Floquet multiplier two ways: exp(∮ div f dt) and the slope of the return map
    assert.ok(c.multiplier < 0.01 && Math.abs(c.mapMultiplier - c.multiplier) < 0.05, `${c.multiplier} ${c.mapMultiplier}`);
  }
});

test('van der Pol, small μ: amplitude → 2, T → 2π(1 + μ²/16), multiplier → e^(−2πμ)', () => {
  for (const mu of [0.1, 0.2]) {
    load('y', '\\mu(1-x^2)y-x', { params: { mu } });
    const c = cyclesIn(win(0, 0, 3)).cycles[0];
    assert.equal(c.stability, 'stable');
    const ref = refCycle((x, y) => y, (x, y) => mu * (1 - x * x) * y - x, 2, 0, 1e-3, 150);
    close(c.period, ref.T, 1e-6 * ref.T); close(c.x[1], ref.amp, 1e-5);
    // the asymptotic results: the next terms are O(μ⁴) in T and O(μ²) in the amplitude
    close(c.period, 2 * Math.PI * (1 + mu * mu / 16), 2 * Math.PI * mu ** 4);
    close(c.x[1], 2, mu * mu);
    // ∮ div f dt = μ∮(1 − x²)dt with x ≈ 2 cos t: μ(2π − 4π) = −2πμ, up to O(μ²)
    close(Math.log(c.multiplier), -2 * Math.PI * mu, 3 * mu * mu);
  }
});

// ṙ = r(1 − r²)(r² − 4), θ̇ = 1 + r², typed in x, y so the polar shortcut is not used. ṙ > 0 on (1, 2), < 0 on (0, 1)
// and beyond 2: the circle r = 1 is unstable, r = 2 stable. On a circle of radius ρ, θ̇ = 1 + ρ², T = 2π/(1 + ρ²): π and
// 2π/5. The multiplier is exp(ṙ′(ρ)T), since div f = ṙ′ on the circle: ṙ′(1) = 6, ṙ′(2) = −24.
const ringF = (U, V) => `${U}\\left(1-${U}^2-${V}^2\\right)\\left(${U}^2+${V}^2-4\\right)-${V}\\left(1+${U}^2+${V}^2\\right)`;
const ringG = (U, V) => `${V}\\left(1-${U}^2-${V}^2\\right)\\left(${U}^2+${V}^2-4\\right)+${U}\\left(1+${U}^2+${V}^2\\right)`;

test('two nested cycles in x, y: unstable r = 1 (found backward in time), stable r = 2, exact radii and periods', () => {
  for (const [p, q, s, k] of [[0, 0, 1, 1], [-40, 25, 1e3, 1], [0.3, 0.3, 1e-3, 1e3], [2, -1, 1, 0.01]]) {
    const U = '\\left(\\frac{x-p}{s}\\right)', V = '\\left(\\frac{y-q}{s}\\right)';
    load(`ks\\left(${ringF(U, V)}\\right)`, `ks\\left(${ringG(U, V)}\\right)`, { params: { p, q, s, k } });
    const lc = cyclesIn(win(p, q, 3 * s));
    assert.equal(lc.cycles.length, 2, `${[p, q, s, k]}: ${lc.cycles.map(c => `${c.stability} ${c.size}`)}`);
    const [inner, outer] = lc.cycles;
    assert.equal(inner.stability, 'unstable'); assert.equal(outer.stability, 'stable');
    assert.equal(inner.found, 'backward');
    for (const [c, rho, T, dr] of [[inner, 1, Math.PI, 6], [outer, 2, 2 * Math.PI / 5, -24]]) {
      close((c.x[1] - c.x[0]) / (2 * s), rho, 1e-6 * rho, 'radius'); close((c.y[1] - c.y[0]) / (2 * s), rho, 1e-6 * rho, 'radius');
      close((c.x[1] + c.x[0]) / 2, p, 1e-6 * s, 'centre');
      close(c.period * k, T, 1e-7 * T, 'period');
      assert.ok(Math.abs(c.period * k - T) <= Math.max(10 * c.periodErr * k, 1e-9 * T), `error bar ${c.periodErr * k} vs ${c.period * k - T}`);
      close(c.logMultiplier, dr * T, 1e-4 * Math.abs(dr * T), 'log multiplier');
    }
  }
});

test('subcritical Hopf in x, y: for −1/4 < μ < 0, unstable r² = (1 − √(1 + 4μ))/2 inside stable r² = (1 + √(1 + 4μ))/2', () => {
  // ṙ = μr + r³ − r⁵ = r(μ + r² − r⁴), θ̇ = 1: ẋ = x(μ + x² + y² − (x² + y²)²) − y and likewise.
  for (const mu of [-0.1, -0.2, -0.03]) {
    load('x\\left(\\mu+x^2+y^2-\\left(x^2+y^2\\right)^2\\right)-y', 'y\\left(\\mu+x^2+y^2-\\left(x^2+y^2\\right)^2\\right)+x', { params: { mu } });
    const lc = cyclesIn(win(0, 0, 1.5));
    const rIn = Math.sqrt((1 - Math.sqrt(1 + 4 * mu)) / 2), rOut = Math.sqrt((1 + Math.sqrt(1 + 4 * mu)) / 2);
    assert.equal(lc.cycles.length, 2, `μ = ${mu}: ${lc.cycles.map(c => c.stability)}`);
    assert.equal(lc.cycles[0].stability, 'unstable'); assert.equal(lc.cycles[1].stability, 'stable');
    close(lc.cycles[0].r[1], rIn, 1e-6); close(lc.cycles[0].r[0], rIn, 1e-6);
    close(lc.cycles[1].r[1], rOut, 1e-6); close(lc.cycles[1].r[0], rOut, 1e-6);
    for (const c of lc.cycles) close(c.period, 2 * Math.PI, 1e-7);
  }
});

test('a semi-stable cycle (ṙ = r(1 − r)², θ̇ = 1) is never reported as stable or unstable', () => {
  // inside r = 1 orbits approach it, outside they leave: it attracts from one side only.
  load('x\\left(1-\\sqrt{x^2+y^2}\\right)^2-y', 'y\\left(1-\\sqrt{x^2+y^2}\\right)^2+x');
  for (const b of [win(0, 0, 2), win(0.2, -0.1, 1.6)]) {
    const lc = cyclesIn(b);
    assert.ok(lc.cycles.every(c => c.stability === 'undecided'), lc.cycles.map(c => c.stability).join());
  }
  // the polar shortcut has the same rule: a double root of ṙ has no sign change and is not listed
  load('r(1-r)^2', '1', { polar: true });
  assert.deepEqual(cyclesIn(win(0, 0, 2)).cycles, []);
});

test('near a supercritical Hopf point: radius √μ and multiplier e^(−4πμ), "undecided" within 5 % of 1, nothing below μ = 0', () => {
  // ṙ = μr − r³, θ̇ = 1: cycle at r = √μ, ṙ′(√μ) = μ − 3μ = −2μ, T = 2π, multiplier e^(−4πμ).
  for (const mu of [0.05, 0.01, 0.002, 0.0005, -0.002, -0.01]) {
    load('\\mu x-y-x(x^2+y^2)', 'x+\\mu y-y(x^2+y^2)', { params: { mu } });
    const lc = cyclesIn(win(0, 0, 1)), m = Math.exp(-4 * Math.PI * mu);
    if (mu < 0) { assert.deepEqual(lc.cycles, [], `μ = ${mu}`); continue; }
    assert.equal(lc.cycles.length, 1, `μ = ${mu}`);
    const c = lc.cycles[0];
    close(c.r[0], Math.sqrt(mu), 1e-6 * Math.sqrt(mu)); close(c.r[1], Math.sqrt(mu), 1e-6 * Math.sqrt(mu));
    close(c.multiplier, m, 1e-4);
    assert.equal(c.stability, m < 0.95 ? 'stable' : 'undecided', `μ = ${mu}, multiplier ${m}`);
  }
});

test('refusals: B with a parameter that has no value, a B that does not parse, no E', () => {
  load('y', '-x-y');
  assert.equal(dulac(win(0, 0, 1), 'e^{kx}').status, 'error');
  assert.equal(dulac(win(0, 0, 1), '\\frac{1}{').status, 'error');
  assert.equal(lyapunovOrbits(win(0, 0, 1)).status, 'noE');
  // an E with a pole in view cannot carry the argument there
  load('-x', '-y', { E: '\\frac{1}{x^2+y^2}' });
  assert.equal(lyapunovOrbits(win(0, 0, 1)).status, 'blocked');
});

test('centres have no limit cycles: harmonic oscillator, Lotka–Volterra, a reversible centre', async t => {
  await t.test('ẋ = y, ẏ = −x: skipped as Hamiltonian, and the search itself finds only a family', () => {
    load('y', '-x');
    assert.equal(cyclesIn(win(0, 0, 2)).status, 'skipped');
    const b = win(0, 0, 2), { fps } = analyze(b), lc = limitCycles(b, fps, {});
    assert.deepEqual(lc.cycles, []); assert.ok(lc.neutral.length >= 1);
  });
  await t.test('Lotka–Volterra ẋ = x(3 − y), ẏ = y(x − 2): not Hamiltonian in x, y, but every orbit round (2, 3) is closed', () => {
    // E = x − 2 ln x + y − 3 ln y is conserved; without E typed, the search must still not call an orbit a limit cycle
    load('x(3-y)', 'y(x-2)');
    for (const b of [win(2, 3, 2), win(2.5, 3.5, 2.6)]) {
      const lc = cyclesIn(b);
      assert.equal(lc.status, 'searched'); assert.deepEqual(lc.cycles.map(c => c.stability), []);
    }
  });
  await t.test('reversible ẋ = y − y³, ẏ = −x − y²: symmetric orbits round the origin are a family', () => {
    load('y-y^3', '-x-y^2');
    const lc = cyclesIn(win(-0.4, 0, 1.8));
    assert.deepEqual(lc.cycles.map(c => c.stability), []);
  });
});

test('polar form with ṙ independent of θ: exact radii, and T = ∮ dθ/θ̇', () => {
  // ṙ = r(1 − r²)(r² − 4) as above, θ̇ = 2 + cos θ: T = ∫₀^2π dθ/(2 + cos θ) = 2π/√3 on every circle
  load('r(1-r^2)(r^2-4)', '2+\\cos\\theta', { polar: true });
  const lc = cyclesIn(win(0, 0, 3));
  assert.equal(lc.status, 'exact');
  assert.deepEqual(lc.cycles.map(c => [c.stability, +c.radius.toFixed(9)]), [['unstable', 1], ['stable', 2]]);
  for (const c of lc.cycles) { close(c.period, 2 * Math.PI / Math.sqrt(3), 1e-10); assert.ok(c.periodErr < 1e-9); }
  close(lc.cycles[1].logMultiplier, -24 * 2 * Math.PI / Math.sqrt(3), 1e-4);
});

// ---------- 4. time series, relaxation oscillations ----------

test('time series: t with every point, forward t ≥ 0 and backward t ≤ 0, matching the exact solution', async t => {
  await t.test('ẋ = y, ẏ = −x from (1, 0): x = cos t, y = −sin t; period 2π measured through the orbit', () => {
    load('y', '-x');
    for (const [closed, symplectic] of [[false, false], [true, true]]) {
      const s = trajectorySeries(1, 0, win(0, 0, 2), 4 / 800, { maxSteps: 3000, closed, symplectic });
      for (const [part, sg] of [[s.fwd, 1], [s.bwd, -1]]) {
        assert.equal(part.t.length, part.x.length);
        for (let k = 1; k < part.t.length; k++) assert.ok(sg * (part.t[k] - part.t[k - 1]) > 0);
        const k = part.t.length >> 1;
        close(part.x[k], Math.cos(part.t[k]), symplectic ? 1e-3 : 1e-5); close(part.y[k], -Math.sin(part.t[k]), symplectic ? 1e-3 : 1e-5);
      }
      const c = s.period.cycle;
      assert.equal(c.stability, 'neutral'); close(c.period, 2 * Math.PI, 1e-7); assert.equal(s.period.settled, true);
    }
  });
  await t.test('polar ṙ = r(1 − r²), θ̇ = 1 from r = 0.5: r = (1 + 3e^(−2t))^(−1/2), θ = t unwrapped', () => {
    load('r(1-r^2)', '1', { polar: true });
    const s = trajectorySeries(0.5, 0, win(0, 0, 2), 4 / 800, { maxSteps: 6000 });
    const n = s.fwd.t.length;
    assert.ok(s.fwd.theta[n - 1] > 4 * Math.PI, 'several turns, unwrapped');
    for (const k of [n >> 2, n >> 1, n - 1]) {
      const tt = s.fwd.t[k];
      close(s.fwd.r[k], 1 / Math.sqrt(1 + 3 * Math.exp(-2 * tt)), 1e-5); close(s.fwd.theta[k], tt, 1e-5);
    }
    const k = s.bwd.t.length >> 1, tb = s.bwd.t[k];
    assert.ok(tb < 0); close(s.bwd.r[k], 1 / Math.sqrt(1 + 3 * Math.exp(-2 * tb)), 1e-5);
    assert.equal(s.period.cycle.stability, 'stable'); close(s.period.cycle.period, 2 * Math.PI, 1e-7);
  });
  await t.test('second-order form ẍ = −sin x (variables x, v): the same machinery, pendulum period from x = 2', () => {
    // T = 4K(k) with k = sin(1): the complete elliptic integral by the arithmetic–geometric mean
    load('v', '-\\sin x', { vars: ['x', 'v'] });
    let a = 1, g = Math.cos(1);
    for (let i = 0; i < 30; i++) [a, g] = [(a + g) / 2, Math.sqrt(a * g)];
    const s = trajectorySeries(2, 0, win(0, 0, 3), 6 / 800, { maxSteps: 4000 });
    close(s.period.cycle.period, 2 * Math.PI / a, 1e-7);
  });
});

test('relaxation oscillations: van der Pol at μ = 10 and 50 within the step budget; T against the asymptotic formula', () => {
  for (const [mu, R, h] of [[10, 16, 2e-4], [50, 75, 1e-4]]) {
    const f = (x, y) => y, g = (x, y) => mu * (1 - x * x) * y - x;
    const ref = refCycle(f, g, 2, 0, h, 3 * mu, 2);
    const ref2 = refCycle(f, g, 2, 0, 2 * h, 3 * mu, 2);
    close(ref.T, ref2.T, 1e-7 * ref.T, 'reference converged');
    // T ≈ μ(3 − 2 ln 2) + 3α μ^(−1/3), 3α = 7.014 (α: first zero of Ai); the next term is O(ln μ / μ)
    const asym = mu * (3 - 2 * Math.log(2)) + 7.014 * mu ** (-1 / 3);
    close(ref.T, asym, 2 * Math.log(mu) / mu, 'asymptotic');
    load('y', '\\mu(1-x^2)y-x', { params: { mu } });
    const b = win(0, 0, R);
    // the on-screen trajectory: 6000 steps, as the page gives a clicked one, from (2, 0)
    const s = trajectorySeries(2, 0, b, 2 * R / 800, { maxSteps: 6000 });
    const n = s.fwd.t.length;
    assert.equal(n, 6001, 'the whole step budget is used and nothing blows up');
    assert.ok(s.fwd.x.every(x => Math.abs(x) < 2.1), 'x stays within the cycle');
    const c = s.period.cycle;
    assert.equal(c.stability, 'stable');
    close(c.period, ref.T, 1e-6 * ref.T, 'period'); close(c.x[1], ref.amp, 1e-4, 'amplitude');
    close(c.period, asym, 2 * Math.log(mu) / mu);
    // and the plane-wide search finds the same single cycle
    const lc = cyclesIn(b);
    assert.equal(lc.cycles.length, 1); close(lc.cycles[0].period, ref.T, 1e-6 * ref.T);
  }
});

// ---------- 5. averaging ----------

test('averaging: van der Pol, Duffing, linear damping, and other cases worked by hand', async t => {
  const r2 = (tex, eps = 0.1, extra = {}) => { load('y', tex, { params: { epsilon: eps, ...extra } }); return averaging(win(0, 0, 3)); };
  await t.test('h = ε(x² − 1)ẋ: ṙ = εr(4 − r²)/8, root 2 stable, φ̇ = 0', () => {
    const a = r2('-x-\\epsilon(x^2-1)y');
    assert.equal(a.ok, true); close(a.omega0, 1, 1e-12);
    for (let k = 0; k < a.curve.r.length; k += 37) { const r = a.curve.r[k]; close(a.curve.dr[k], 0.1 * r * (4 - r * r) / 8, 1e-12 * (1 + r ** 3)); close(a.curve.dphi[k], 0, 1e-12 * (1 + r ** 2)); }
    assert.equal(a.roots.length, 1); close(a.roots[0].r, 2, 1e-10); assert.equal(a.roots[0].stable, true);
    close(a.roots[0].omega, 1, 1e-12); close(a.roots[0].slope, -0.1, 1e-6);   // d/dr εr(4 − r²)/8 at 2 = ε(4 − 12)/8
  });
  await t.test('Duffing h = εx³: ṙ ≡ 0, φ̇ = 3εr²/8 (frequency rises with amplitude)', () => {
    const a = r2('-x-\\epsilon x^3');
    assert.equal(a.neutral, true); assert.deepEqual(a.roots, []);
    for (let k = 0; k < a.curve.r.length; k += 41) close(a.curve.dphi[k], 3 * 0.1 * a.curve.r[k] ** 2 / 8, 1e-12 * (1 + a.curve.r[k] ** 2));
  });
  await t.test('linear damping h = εẋ: ṙ = −εr/2', () => {
    const a = r2('-x-\\epsilon y');
    for (let k = 0; k < a.curve.r.length; k += 53) close(a.curve.dr[k], -0.05 * a.curve.r[k], 1e-12);
    assert.deepEqual(a.roots, []);
  });
  await t.test('h = ε(x⁴ − 1)ẋ: ṙ = ε(r/2 − r⁵/16), stable cycle at r = 8^(1/4)', () => {
    // ⟨cos⁴ sin²⟩ = 1/16, ⟨sin²⟩ = 1/2
    const a = r2('-x-\\epsilon(x^4-1)y');
    assert.equal(a.roots.length, 1); close(a.roots[0].r, 8 ** 0.25, 1e-9); assert.equal(a.roots[0].stable, true);
  });
  await t.test('h = ε(x² − 1)ẋ³: ṙ = −εr³(r²/16 − 3/8), stable at r = √6', () => {
    // ⟨cos² sin⁴⟩ = 1/16, ⟨sin⁴⟩ = 3/8
    const a = r2('-x-\\epsilon(x^2-1)y^3');
    assert.equal(a.roots.length, 1); close(a.roots[0].r, Math.sqrt(6), 1e-9); assert.equal(a.roots[0].stable, true);
  });
  await t.test('h = ε(1.5 − 16x² + 16x⁴)ẋ: ṙ = −εr(r² − 1/2)(r² − 3/2): unstable at √½, stable at √(3/2)', () => {
    // ⟨(a + b r²cos² + c r⁴cos⁴)(−r sin)sin⟩ = −r(a/2 + br²/8 + cr⁴/16) = −r(r⁴ − 2r² + 3/4) for a, b, c = 1.5, −16, 16
    const a = r2('-x-\\epsilon(1.5-16x^2+16x^4)y', 0.01);
    assert.deepEqual(a.roots.map(q => [+q.r.toFixed(9), q.stable]), [[+Math.sqrt(0.5).toFixed(9), false], [+Math.sqrt(1.5).toFixed(9), true]]);
  });
  await t.test('van der Pol + Duffing: root 2 stable, ω = 1 + 3εr²/8 there', () => {
    const a = r2('-x-\\epsilon(x^2-1)y-\\epsilon x^3');
    close(a.roots[0].r, 2, 1e-10); close(a.roots[0].omega, 1 + 3 * 0.1 * 4 / 8, 1e-12);
  });
  await t.test('ω₀ = 2: ẍ + 4x + ε(x² − 1)ẋ = 0 is rescaled: ṙ = εr(4 − r²)/8 still, frequency 2', () => {
    // x = r cos(2t + φ), ẋ = −2r sin: ṙ = (ε/2)⟨(r²cos² − 1)(−2r sin)(sin)⟩... = εr(4 − r²)/8
    const a = r2('-4x-\\epsilon(x^2-1)y');
    close(a.omega0, 2, 1e-12); close(a.roots[0].r, 2, 1e-10); close(a.roots[0].omega, 2, 1e-12);
    for (let k = 0; k < a.curve.r.length; k += 37) { const r = a.curve.r[k]; close(a.curve.dr[k], 0.1 * r * (4 - r * r) / 8, 1e-12 * (1 + r ** 3)); }
  });
  await t.test('refused: a saddle (ẍ = x − x³), no linear term (ẍ = −x³), the origin not at rest, polar or non-second-order input', () => {
    assert.equal(r2('x-x^3').reason, 'not-centre');
    assert.equal(r2('-x^3').reason, 'not-centre');
    assert.equal(r2('-x+1').reason, 'not-equilibrium');
    load('-y+x', 'x'); assert.equal(averaging(win(0, 0, 2)).reason, 'form');
    load('r', '1', { polar: true }); assert.equal(averaging(win(0, 0, 2)).reason, 'form');
  });
  await t.test('the smallness measure: max over θ of |h|/r, here at the root of van der Pol with ε = 0.1', () => {
    const a = r2('-x-\\epsilon(x^2-1)y');
    let m = 0;
    for (let k = 0; k < 100000; k++) { const th = 2 * Math.PI * k / 100000; m = Math.max(m, Math.abs(0.1 * (4 * Math.cos(th) ** 2 - 1) * -2 * Math.sin(th)) / 2); }
    close(a.roots[0].eps, m, 1e-3 * m);
  });
});

test('averaging against the cycle the integration finds, ε = 0.1: amplitude and frequency agree to O(ε)', () => {
  for (const [tex, om] of [['-x-\\epsilon(x^2-1)y', 1], ['-4x-\\epsilon(x^2-1)y', 2], ['-x-\\epsilon(x^4-1)y', 1], ['-x-\\epsilon(x^2-1)y-\\epsilon x^3', 1]]) {
    load('y', tex, { params: { epsilon: 0.1 } });
    const b = win(0, 0, 3 * om), pred = averaging(b).roots[0], c = cyclesIn(b).cycles[0];
    assert.equal(c.stability, 'stable');
    close(c.x[1], pred.r, 0.1 * pred.r, `${tex}: amplitude`);
    close(2 * Math.PI / c.period, pred.omega, 0.1 * pred.omega, `${tex}: frequency`);
  }
});

// ---------- 6. Liénard ----------

test('Liénard: van der Pol satisfies every condition, proven for all x', () => {
  // f = μ(x² − 1) even, g = x odd and positive, F = μ(x³/3 − x): one positive zero √3, negative before, increasing after
  for (const mu of [0.5, 3]) {
    load('y', '-\\mu(x^2-1)y-x', { params: { mu } });
    const L = lienard(win(0, 0, 2));
    assert.equal(L.status, 'theorem', L.text);
    assert.ok(L.conditions.every(c => c.status === 'proven'));
    close(L.a, Math.sqrt(3), 1e-9);
    close(L.F(2), mu * (8 / 3 - 2), 1e-12);
    const [u, w] = L.plane.field(1.5, 0.7); close(u, 0.7 - mu * (1.125 - 1.5), 1e-12); close(w, -1.5, 1e-12);
  }
});

test('Liénard: what fails, and why', async t => {
  await t.test('ẍ + ẋ + x = 0: f ≡ 1, F = x has no positive zero', () => {
    load('y', '-y-x');
    const L = lienard(win(0, 0, 2));
    assert.equal(L.status, 'fails');
    const z = L.conditions.find(c => c.key === 'Fzero');
    assert.equal(z.status, 'fails'); assert.match(z.note, /F > 0 for every x > 0/);
  });
  await t.test('g = x + x² is not odd', () => {
    load('y', '-(x^2-1)y-x-x^2');
    const L = lienard(win(0, 0, 2));
    assert.equal(L.conditions.find(c => c.key === 'gOdd').status, 'fails'); assert.equal(L.status, 'fails');
  });
  await t.test('μ < 0: F = μ(x³/3 − x) is positive before √3 and → −∞', () => {
    load('y', '-\\mu(x^2-1)y-x', { params: { mu: -1 } });
    const L = lienard(win(0, 0, 2));
    assert.equal(L.conditions.find(c => c.key === 'Fneg').status, 'fails');
    assert.equal(L.conditions.find(c => c.key === 'Finf').status, 'fails');
  });
  await t.test('F with two positive zeros: f = 5x⁴ − 9x² + 2, F = x⁵ − 3x³ + 2x = x(x² − 1)(x² − 2)', () => {
    load('y', '-(5x^4-9x^2+2)y-x');
    const z = lienard(win(0, 0, 2)).conditions.find(c => c.key === 'Fzero');
    assert.equal(z.status, 'fails'); close(z.at, Math.sqrt(2), 1e-9);
  });
  await t.test('ẋ² term: not a Liénard equation', () => {
    load('y', '-y^2-x');
    assert.equal(lienard(win(0, 0, 2)).reason, 'not-lienard');
  });
});

test('Liénard, non-polynomial g = x + sin x: holds on the sampled range only, no theorem claimed', () => {
  // g odd (symbolically: sin is odd), g > 0 for x > 0 (x > |sin x|), but only samples of [0, X] back that,
  // and F → ∞ cannot be sampled
  load('y', '-(x^2-1)y-x-\\sin x');
  const L = lienard(win(0, 0, 3));
  assert.equal(L.status, 'range', L.text);
  const s = Object.fromEntries(L.conditions.map(c => [c.key, c.status]));
  assert.equal(s.gOdd, 'proven'); assert.equal(s.fEven, 'proven'); assert.equal(s.gPos, 'sampled'); assert.equal(s.Finf, 'unknown');
  assert.match(L.text, /\[0, 3\]/);
});

test('a trajectory that reaches a stable point stops there: time does not run on while the point stands still', () => {
  // ẋ = −x + y, ẏ = −x − y: r = e^(−t) from (1, 0). The speed test (10⁻⁷ of the view) is met at t = ln(10⁷/4) ≈ 14.7;
  // whatever stops the integration, r(t_end) = e^(−t_end) cannot be below rounding, so t_end < 40, and the
  // last point must still lie on the exact solution to the tolerance (10⁻⁶ of the view, with room: 10⁻⁴).
  for (const [f, g, r0] of [['-x+y', '-x-y', 1], ['-x', '-3y', 1], ['-1000x+1000y', '-1000x-1000y', 1]]) {
    load(f, g);
    const s = trajectorySeries(r0, 0.5, win(0, 0, 2), 4 / 800, { maxSteps: 6000, period: false });
    const n = s.fwd.t.length, rate = f.startsWith('-1000') ? 1000 : 1, tEnd = s.fwd.t[n - 1] * rate;
    assert.ok(tEnd > 5 && tEnd < 40, `${f}: ended at t = ${tEnd}`);
    assert.ok(Math.hypot(s.fwd.x[n - 1], s.fwd.y[n - 1]) < 1e-4 * 4, `${f}: ends at the fixed point`);
    for (let k = 1; k < n; k++) assert.ok(s.fwd.t[k] > s.fwd.t[k - 1]);
  }
});
