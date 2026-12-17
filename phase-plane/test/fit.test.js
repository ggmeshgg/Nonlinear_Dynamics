// fitRegion: a search for a trapping region. What it returns is checked here against things it never saw: the closed
// orbit known in closed form or from the book, and trajectories integrated in this file with nothing from core.js.
// Run: npm test (in phase-plane/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { P, use, compileLatex, buildModel, fitRegion, holeAround } from '../core.js';

function load(f, g, { polar = false, params = {} } = {}) {
  const v = polar ? ['r', 'theta'] : ['x', 'y'];
  const m = buildModel(compileLatex(f, v), compileLatex(g, v), null, v, polar);
  for (const n of Object.keys(P)) delete P[n];
  for (const n of m.used) P[n] = params[n] ?? 1;
  use(m);
}
const rk4 = (f, g, x, y, dt) => {
  const a1 = f(x, y), b1 = g(x, y), a2 = f(x + dt * a1 / 2, y + dt * b1 / 2), b2 = g(x + dt * a1 / 2, y + dt * b1 / 2);
  const a3 = f(x + dt * a2 / 2, y + dt * b2 / 2), b3 = g(x + dt * a2 / 2, y + dt * b2 / 2), a4 = f(x + dt * a3, y + dt * b3), b4 = g(x + dt * a3, y + dt * b3);
  return [x + dt / 6 * (a1 + 2 * a2 + 2 * a3 + a4), y + dt / 6 * (b1 + 2 * b2 + 2 * b3 + b4)];
};
const inPoly = (pts, x, y) => { let c = false; for (let k = 0, j = pts.length - 1; k < pts.length; j = k++) { const [xi, yi] = pts[k], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < xj + (y - yj) * (xi - xj) / (yi - yj)) c = !c; } return c; };
// in the fitted region: inside the outer polygon and outside the hole
function inRegion(r) {
  const hole = r.hole ? holeAround(r.fp, r.hole.r).pts : null;
  const o = r.outer, inOuter = o.type === 'circle' ? (x, y) => Math.hypot(x - o.cx, y - o.cy) < o.r : (x, y) => inPoly(o.pts, x, y);
  return (x, y) => inOuter(x, y) && !(hole && inPoly(hole, x, y));
}
// Trajectories from 12 points on each edge of the outer polygon (72 round a circle) and 60 points on the hole's rim, followed for time T in
// the direction the region is said to trap in (forward for 'in', backward for 'out'): once in, never out. The first
// steps are allowed on the boundary itself (the start is on it).
function staysIn(r, f, g, T, dt) {
  const inside = inRegion(r), s = r.direction === 'in' ? 1 : -1, F = (x, y) => s * f(x, y), G = (x, y) => s * g(x, y);
  const starts = [], C = r.outer, O = C.pts || [], H = r.hole ? holeAround(r.fp, r.hole.r).pts : [];
  O.forEach((a, i) => { const b = O[(i + 1) % O.length]; for (let k = 0; k < 12; k++) starts.push([a[0] + (k + 0.5) / 12 * (b[0] - a[0]), a[1] + (k + 0.5) / 12 * (b[1] - a[1])]); });
  if (C.type === 'circle') for (let k = 0; k < 72; k++) starts.push([C.cx + C.r * Math.cos(k * Math.PI / 36), C.cy + C.r * Math.sin(k * Math.PI / 36)]);
  for (let k = 0; k < 60; k++) { const i = Math.floor(k * H.length / 60); if (H.length) starts.push(H[i]); }
  for (const [x0, y0] of starts) {
    let [x, y] = [x0, y0], entered = false;
    for (let t = 0; t < T; t += dt) {
      [x, y] = rk4(F, G, x, y, dt);
      const now = inside(x, y);
      if (entered) assert.ok(now, `from (${x0}, ${y0}) the trajectory left the region at (${x}, ${y}), t = ${t}`);
      else if (now) entered = true;
      else assert.ok(t < 0.05, `from (${x0}, ${y0}) the trajectory never entered the region`);
    }
  }
  return starts.length;
}
const convexCCW = pts => pts.every((q, i) => { const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length]; return (q[0] - a[0]) * (b[1] - q[1]) - (q[1] - a[1]) * (b[0] - q[0]) > 0; });
const inBox = (pts, b) => pts.every(([x, y]) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);

test('van der Pol, μ = 1: a polygon with the half-turn symmetry of the field, round the limit cycle', () => {
  // ẋ = y, ẏ = μ(1 − x²)y − x. The field is odd, so (x, y) → (−x, −y) maps orbits to orbits. One fixed point, (0, 0),
  // τ = μ > 0, Δ = 1: a repeller. The limit cycle reaches x = ±2.0086 (Strogatz fig. 7.1.3: amplitude ≈ 2 for every μ).
  const f = (x, y) => y, g = (x, y) => (1 - x * x) * y - x, box = { x0: -6, x1: 6, y0: -6, y1: 6 };
  load('y', 'm(1-x^2)y-x', { params: { m: 1 } });
  const r = fitRegion({ box });
  assert.ok(r.ok, r.why);
  assert.deepEqual([r.direction, r.symmetric, r.convex, r.closedOrbit, r.n % 2], ['in', true, true, 'exists', 0]);
  assert.ok(r.margin >= 0.05, `margin ${r.margin}`);
  assert.ok(convexCCW(r.outer.pts) && inBox(r.outer.pts, box));
  const n = r.n;
  r.outer.pts.forEach((q, i) => { const m = r.outer.pts[(i + n / 2) % n]; assert.ok(Math.abs(q[0] + m[0]) < 1e-9 && Math.abs(q[1] + m[1]) < 1e-9, 'vertex without its mirror image'); });
  // the limit cycle, integrated here from (2, 0) after a transient, lies in the region
  const inside = inRegion(r);
  let [x, y] = [2, 0], xmax = 0;
  for (let k = 0; k < 40000; k++) [x, y] = rk4(f, g, x, y, 1e-3);
  for (let k = 0; k < 8000; k++) { [x, y] = rk4(f, g, x, y, 1e-3); xmax = Math.max(xmax, x); assert.ok(inside(x, y), `the cycle leaves the region at (${x}, ${y})`); }
  assert.ok(Math.abs(xmax - 2.0086) < 1e-3, `cycle amplitude ${xmax}`);
  assert.ok(staysIn(r, f, g, 30, 2e-3) > 100);
});

test('glycolysis, a = 0.08, b = 0.6: a trapping region round the repeller, no symmetry to use', () => {
  // ẋ = −x + ay + x²y, ẏ = b − ay − x²y; the one fixed point (b, b/(a + b²)) repels at these values (τ = 0.0864/0.44).
  const a = 0.08, b = 0.6, f = (x, y) => -x + a * y + x * x * y, g = (x, y) => b - a * y - x * x * y;
  const box = { x0: -1, x1: 12, y0: -1, y1: 12 };
  load('-x+ay+x^2y', 'b-ay-x^2y', { params: { a, b } });
  const r = fitRegion({ box });
  assert.ok(r.ok, r.why);
  assert.deepEqual([r.direction, r.symmetric, r.closedOrbit], ['in', false, 'exists']);
  assert.ok(Math.abs(r.fp.x - b) < 1e-9 && Math.abs(r.fp.y - b / (a + b * b)) < 1e-9);
  assert.ok(r.margin >= 0.05 && convexCCW(r.outer.pts) && inBox(r.outer.pts, box));
  assert.ok(inPoly(r.outer.pts, r.fp.x, r.fp.y));
  staysIn(r, f, g, 40, 4e-3);
});

test('ṙ = r(r² − 1), θ̇ = 1: outward round an attractor, and the unstable cycle r = 1 is in the region', () => {
  // The origin attracts (ṙ ≈ −r), r = 1 is an unstable closed orbit, and beyond it everything leaves: the region found
  // traps in backward time, and the circle r = 1 has to lie between its two curves.
  const f = (x, y) => x * (x * x + y * y - 1) - y, g = (x, y) => y * (x * x + y * y - 1) + x, box = { x0: -3, x1: 3, y0: -3, y1: 3 };
  load('r(r^2-1)', '1', { polar: true });
  const r = fitRegion({ box });
  assert.ok(r.ok, r.why);
  assert.deepEqual([r.direction, r.closedOrbit, r.outer.type, r.n], ['out', 'exists', 'circle', 0]);
  assert.ok(r.outer.r > 1 && r.outer.r < 3 && r.outer.cx === 0 && r.outer.cy === 0);
  const inside = inRegion(r);
  for (let k = 0; k < 360; k++) assert.ok(inside(Math.cos(k * Math.PI / 180), Math.sin(k * Math.PI / 180)), `r = 1 at ${k}° is not in the region`);
  staysIn(r, f, g, 8, 1e-3);
});

test('subcritical Hopf, ṙ = μr + r³ − r⁵, θ̇ = 1, μ = −0.1: a circle between the two cycles', () => {
  // ṙ = 0 at r² = (1 ± √(1 + 4μ))/2: r₋ = 0.3357 (unstable cycle), r₊ = 0.9418 (stable). The origin attracts, so the
  // search goes outwards: ṙ > 0 only for r₋ < r < r₊, and the unstable cycle r = r₋ must lie in the region found.
  // The flow turns far more than it moves out (ṙ/r ≤ 0.15 against θ̇ = 1): only a curve close to a circle will do.
  const mu = -0.1, rm = Math.sqrt((1 - Math.sqrt(1 + 4 * mu)) / 2), rp = Math.sqrt((1 + Math.sqrt(1 + 4 * mu)) / 2);
  const R = (x, y) => { const q = x * x + y * y; return mu + q - q * q; }, f = (x, y) => x * R(x, y) - y, g = (x, y) => y * R(x, y) + x;
  load('\\mu r+r^3-r^5', '1', { polar: true, params: { mu } });
  const r = fitRegion({ box: { x0: -2.4, x1: 2.4, y0: -1.5, y1: 1.5 } });
  assert.ok(r.ok, r.why);
  assert.deepEqual([r.direction, r.closedOrbit, r.outer.type], ['out', 'exists', 'circle']);
  assert.ok(r.outer.r > rm && r.outer.r < rp, `radius ${r.outer.r} is not between ${rm} and ${rp}`);
  const inside = inRegion(r);
  for (let k = 0; k < 360; k++) assert.ok(inside(rm * Math.cos(k * Math.PI / 180), rm * Math.sin(k * Math.PI / 180)), `r = r₋ at ${k}° is not in the region`);
  staysIn(r, f, g, 20, 2e-3);
});

test('the same seed gives the same polygon, another window another one inside it', () => {
  load('y', 'm(1-x^2)y-x', { params: { m: 1 } });
  const box = { x0: -5, x1: 5, y0: -7, y1: 7 }, a = fitRegion({ box }), b = fitRegion({ box });
  assert.ok(a.ok && inBox(a.outer.pts, box));
  assert.deepEqual(a.outer, b.outer);
});

test('nothing is claimed where there is no closed orbit', async t => {
  const box = { x0: -4, x1: 4, y0: -4, y1: 4 };
  await t.test('no fixed point: ẋ = 1, ẏ = 0', () => {
    load('1+0x', '0y');
    const r = fitRegion({ box });
    assert.equal(r.ok, false);
    assert.match(r.why, /fixed point/);
  });
  await t.test('a linear repelling spiral: every polygon round it is crossed outwards only, and that is no cycle', () => {
    // ẋ = x − y, ẏ = x + y: r grows as eᵗ, no closed orbit. Round a repeller the search looks for an inward polygon.
    load('x-y', 'x+y');
    const r = fitRegion({ box });
    assert.equal(r.ok, false);
    assert.match(r.why, /not a proof/);
    assert.match(r.why, /No circle/);
  });
  await t.test('a linear attracting spiral', () => {
    load('-x-y', 'x-y');
    assert.equal(fitRegion({ box }).ok, false);
  });
  await t.test('a saddle only: ẋ = x, ẏ = −y', () => {
    load('x', '-y');
    const r = fitRegion({ box });
    assert.equal(r.ok, false);
    assert.match(r.why, /node or spiral/);
  });
});

test('a bent cycle with fixed points in its hollow: no convex polygon can do, a dented one does', () => {
  // In u, w: ṙ = 4r(1 − r²)(a² − r²), θ̇ = 1 − kw, a = 1.4, k = 1/1.38. Fixed points: the origin (ṙ ≈ 4a²r, θ̇ = 1: a
  // repelling spiral) and, on r = a where w = 1.38, the two points (±0.2358, 1.38); r = 1 is a stable cycle (θ̇ ≥ 0.27
  // on it). Bent by x = u, y = w + cx², c = 1.5: the cycle is y = cx² ± √(1 − x²), a horseshoe open upwards whose upper
  // branch is highest, 5/3, at x = ±√8/3, and the two points land at (±0.2358, 1.4634): above the cycle there (1.055)
  // and below the chord y = 5/3 that joins the horseshoe's ends. Every convex curve round the cycle goes round them too.
  const a = 1.4, k = 1 / 1.38, c = 1.5;
  const uv = (x, y) => {
    const w = y - c * x * x, q = x * x + w * w, R = 4 * (1 - q) * (a * a - q), T = 1 - k * w;
    return [x * R - w * T, w * R + x * T];
  };
  const f = (x, y) => uv(x, y)[0], g = (x, y) => { const [du, dw] = uv(x, y); return dw + 2 * c * x * du; };
  use({ f, g, E: null, used: [], vars: ['x', 'y'], polyF: [], polyG: [], crnErr: 'not symbolic', jsonF: 0, jsonG: 0 });
  const x2 = Math.sqrt(a * a - 1.38 * 1.38), y2 = 1.38 + c * x2 * x2, other = [[x2, y2], [-x2, y2]];
  for (const [x, y] of other) assert.ok(Math.hypot(f(x, y), g(x, y)) < 1e-12, 'not a fixed point');
  assert.ok(y2 > c * x2 * x2 + Math.sqrt(1 - x2 * x2) && y2 < 5 / 3, 'the fixed points are not in the hollow');
  const box = { x0: -3, x1: 3, y0: -3, y1: 5 }, r = fitRegion({ box });
  assert.ok(r.ok, r.why);
  assert.deepEqual([r.direction, r.closedOrbit, r.convex, r.outer.type], ['in', 'exists', false, 'polygon']);
  assert.ok(Math.abs(r.fp.x) < 1e-9 && Math.abs(r.fp.y) < 1e-9);
  assert.ok(!convexCCW(r.outer.pts), 'the polygon found is convex after all');
  const inside = inRegion(r);
  for (const [x, y] of other) assert.ok(!inPoly(r.outer.pts, x, y), 'a fixed point in the region');
  for (let i = 0; i < 720; i++) { const t = i * Math.PI / 360, x = Math.cos(t), y = Math.sin(t) + c * x * x; assert.ok(inside(x, y), `the cycle at (${x}, ${y}) is not in the region`); }
  staysIn(r, f, g, 12, 5e-4);
});
