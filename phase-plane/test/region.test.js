// Known answers for regions: the index on polygons and circles (Strogatz 6.8), the flow through a boundary and what
// the Poincaré–Bendixson theorem allows (7.3). Every expected value comes from algebra written here, in the comments,
// or from arithmetic in this file that does not go through core.js; none from what the code happened to print.
// Run: npm test (in phase-plane/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  P, use, compileLatex, buildModel, circleIndex, makeRegion, curveIndex, boundaryFlow, analyzeRegion, pointInRegion,
  boundaryPoint, boundaryFlowAt, boundaryPath, nearestOnBoundary, hitRegion, snapCandidates, holeAround, regionBreaks,
} from '../core.js';

function load(f, g, { polar = false, params = {} } = {}) {
  const v = polar ? ['r', 'theta'] : ['x', 'y'];
  const m = buildModel(compileLatex(f, v), compileLatex(g, v), null, v, polar);
  for (const n of Object.keys(P)) delete P[n];
  for (const n of m.used) P[n] = params[n] ?? 1;
  use(m);
  return m;
}
const useField = (f, g) => use({ f, g, E: null, used: [], vars: ['x', 'y'], polyF: [], polyG: [], crnErr: 'not symbolic', jsonF: 0, jsonG: 0 });
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} vs ${b} (±${tol})`);
const random = seed => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const region = (outer, hole) => { const r = makeRegion(outer, hole); assert.ok(r.ok, r.reason); return r.region; };
const poly = pts => ({ type: 'polygon', pts });
const circle = (cx, cy, r) => ({ type: 'circle', cx, cy, r });
const reversed = pts => pts.slice().reverse();
const kinds = f => f.events.map(e => e.kind + (e.side ? ':' + e.side : ''));
// a pentagon round (0, 0), not regular and not centred, so nothing lines up with the axes
const PENT = [[0.9, -0.2], [0.6, 0.8], [-0.5, 0.9], [-1.0, -0.1], [-0.2, -0.85]];

// ---------- index on polygons ----------

// Each field is written in u = (x − X)/c, w = (y − Y)/c and multiplied by K, so the point sits at (X, Y) and the field
// and the coordinates are scaled; its index does not depend on any of them.
const KINDS = [
  ['stable node', (u, w) => [-u, -2 * w], 1],
  ['unstable spiral', (u, w) => [u - w, u + w], 1],
  ['center', (u, w) => [-w, u], 1],
  ['saddle', (u, w) => [u, -w], -1],
  ['z²', (u, w) => [u * u - w * w, 2 * u * w], 2],
  ['z³', (u, w) => [u ** 3 - 3 * u * w * w, 3 * u * u * w - w ** 3], 3],
  ['conjugate of z²', (u, w) => [u * u - w * w, -2 * u * w], -2],
  ['conjugate of z³', (u, w) => [u ** 3 - 3 * u * w * w, -(3 * u * u * w - w ** 3)], -3],
];
const placed = (F, X, Y, c, K) => useField((x, y) => K * F((x - X) / c, (y - Y) / c)[0], (x, y) => K * F((x - X) / c, (y - Y) / c)[1]);
const scaledPoly = (pts, X, Y, c) => pts.map(([u, w]) => [X + c * u, Y + c * w]);

test('index on a polygon round each kind of point, either orientation, any place and scale', async t => {
  for (const [name, F, want] of KINDS) await t.test(name, () => {
    for (const c of [1e-3, 1, 1e3]) for (const K of [1e-3, 1, 1e3]) for (const [ox, oy] of [[0, 0], [0.3, -0.7], [40, 25]]) {
      const X = ox * c, Y = oy * c, where = `c=${c} K=${K} at (${X}, ${Y})`;
      placed(F, X, Y, c, K);
      for (const pts of [PENT, reversed(PENT)]) assert.equal(curveIndex(region(poly(scaledPoly(pts, X, Y, c))).outer).index, want, where);
      assert.equal(circleIndex(X + 0.1 * c, Y - 0.05 * c, 0.8 * c).index, want, where);   // the circle says the same
    }
  });
});

test('index on a polygon adds up the points inside, and is 0 round none', async t => {
  // rabbits vs sheep: nodes (0,0), (0,2), (3,0), saddle (1,1)
  load('x(3-x-2y)', 'y(2-x-y)');
  await t.test('round all four: 1 + 1 + 1 − 1 = 2', () => {
    const R = region(poly([[-0.5, -0.5], [3.6, -0.4], [2.2, 1.6], [0.2, 2.7], [-0.6, 1.5]]));
    assert.equal(curveIndex(R.outer).index, 2);
    const a = analyzeRegion(R);
    assert.deepEqual([a.fixedPoints.region.fps.length, a.checks.outer.sum, a.checks.outer.agree], [4, 2, true]);
  });
  await t.test('round the saddle alone: −1', () => {
    assert.equal(curveIndex(region(poly([[0.7, 0.8], [1.3, 0.7], [1.2, 1.3], [0.8, 1.2]])).outer).index, -1);
  });
  await t.test('round the two nodes on the axes and the saddle: 1 + 1 − 1 = 1', () => {
    assert.equal(curveIndex(region(poly([[-0.3, 0.5], [0.5, 0.6], [3.3, -0.3], [3.4, 0.4], [0.3, 2.4], [-0.4, 2.3]])).outer).index, 1);
  });
  await t.test('round none: 0', () => {
    assert.equal(curveIndex(region(poly([[4, 4], [5, 4], [5, 6], [4, 5]])).outer).index, 0);
  });
});

test('a polygon through a fixed point or a pole has no index', async t => {
  await t.test('a vertex on the node of ẋ = x, ẏ = y', () => {
    load('x', 'y');
    const r = curveIndex(region(poly([[0, 0], [1, 0.2], [0.3, 1]])).outer);
    assert.equal(r.index, null);
    assert.deepEqual([r.fail.kind, r.fail.x, r.fail.y], ['fixed', 0, 0]);
  });
  await t.test('an edge through (−1, −0.3), a point no vertex is on', () => {
    load('x+1', 'y+0.3');
    // the square's left edge x = −1; the triangle's edge from (−0.5, 0.3) to (−1.5, −0.9), whose midpoint is (−1, −0.3)
    for (const pts of [[[-1, -1], [1, -1], [1, 1], [-1, 1]], [[-1.5, -0.9], [0.5, -1], [-0.5, 0.3]]]) {
      const r = curveIndex(region(poly(pts)).outer);
      assert.equal(r.index, null);
      assert.equal(r.fail.kind, 'fixed');
      close(r.fail.x, -1, 1e-6); close(r.fail.y, -0.3, 1e-6);
    }
  });
  await t.test('a saddle on an edge: ẋ = x, ẏ = −y, the edge y = 0 from (−1, 0) to (1, 0)', () => {
    load('x', '-y');
    const r = curveIndex(region(poly([[-1, 0], [1, 0], [0, 1]])).outer);
    assert.deepEqual([r.index, r.fail.kind], [null, 'fixed']);
  });
  await t.test('a pole on an edge: ẋ = 1/x', () => {
    load('\\frac{1}{x}', '1');
    const r = curveIndex(region(poly([[-1, -1], [1, -1], [1, 1], [-1, 1]])).outer);
    assert.deepEqual([r.index, r.fail.kind], [null, 'singular']);
    close(r.fail.x, 0, 1e-6);
  });
});

// ---------- regions that cannot be ----------

test('invalid regions are refused with a reason', async t => {
  const no = (outer, hole, re) => { const r = makeRegion(outer, hole); assert.equal(r.ok, false); assert.match(r.reason, re); return r; };
  await t.test('a bow tie crosses itself', () => {
    const r = no(poly([[0, 0], [1, 1], [1, 0], [0, 1]]), null, /crosses itself/);
    close(r.where.x, 0.5, 1e-12); close(r.where.y, 0.5, 1e-12);
  });
  await t.test('a vertex on a far edge touches it', () => no(poly([[0, 0], [2, 0], [2, 2], [1, 0], [0, 2]]), null, /crosses itself|folds back/));
  await t.test('collinear vertices have no area', () => no(poly([[0, 0], [1, 1], [3, 3]]), null, /no area|folds back/));
  await t.test('a repeated vertex', () => { const r = no(poly([[0, 0], [1, 0], [1, 1], [1, 0], [0, 1]]), null, /same point/); assert.equal(r.where.vertex, 3); });
  await t.test('the first vertex repeated at the end', () => no(poly([[0, 0], [1, 0], [1, 1], [0, 0]]), null, /same point/));
  await t.test('an edge folding back', () => no(poly([[0, 0], [2, 0], [1, 0], [1, 1]]), null, /folds back|crosses itself/));
  await t.test('too few vertices', () => no(poly([[0, 0], [1, 0]]), null, /at least 3/));
  await t.test('a vertex that is not a number', () => no(poly([[0, 0], [1, NaN], [1, 1]]), null, /not a number/));
  await t.test('a circle of no radius', () => no(circle(0, 0, 0), null, /no radius/));
  await t.test('a hole sticking out of a circle', () => no(circle(0, 0, 1), circle(0.5, 0, 0.6), /strictly inside/));
  await t.test('a hole touching a polygon from inside', () => no(poly([[0, 0], [2, 0], [2, 2], [0, 2]]), circle(1, 1, 1), /strictly inside/));
  await t.test('a polygon hole crossing the outer polygon', () => no(poly([[0, 0], [2, 0], [2, 2], [0, 2]]), poly([[0.5, 0.5], [2.5, 1], [0.5, 1.5]]), /strictly inside/));
  await t.test('a hole wholly outside', () => no(circle(0, 0, 1), circle(5, 0, 0.5), /strictly inside/));
  await t.test('a self-crossing hole', () => no(circle(0, 0, 5), poly([[0, 0], [1, 1], [1, 0], [0, 1]]), /hole polygon crosses itself/));
  await t.test('a vertex in the middle of a straight edge is fine', () => assert.ok(makeRegion(poly([[0, 0], [1, 0], [2, 0], [2, 1]])).ok));
  await t.test('orientation is normalised, and vertices keep their numbers', () => {
    const R = region(poly([[0, 0], [0, 1], [1, 1], [1, 0]]));   // clockwise
    assert.equal(R.outer.reversed, true);
    assert.deepEqual(R.outer.orig, [0, 3, 2, 1]);
    assert.deepEqual(boundaryPoint(R, 'outer', 1).vertex, 3);   // counterclockwise from (0, 0): next is (1, 0), the user's 3
  });
});

// ---------- flow through the boundary ----------

// ṙ = r(1 − r²), θ̇ = 1: in x, y, ẋ = x(1 − r²) − y, ẏ = y(1 − r²) + x. On a circle about 0 of radius ρ, (ẋ, ẏ)·n = ṙ =
// ρ(1 − ρ²): −6 at ρ = 2 (inwards), 0.375 at ρ = 0.5 (out of the small disc, so into an annulus round it), 0 at ρ = 1.
const cycleField = (X = 0, Y = 0, c = 1, K = 1) => useField(
  (x, y) => { const u = (x - X) / c, w = (y - Y) / c; return K * (u * (1 - u * u - w * w) - w); },
  (x, y) => { const u = (x - X) / c, w = (y - Y) / c; return K * (w * (1 - u * u - w * w) + u); });

test('ṙ = r(1 − r²): the annulus 0.5 < r < 2 traps, holds no fixed point, and so holds a closed orbit', async t => {
  for (const c of [1e-3, 1, 1e3]) for (const K of [1e-3, 1, 1e3]) for (const [ox, oy] of [[0, 0], [0.3, -0.7], [50, -20]]) await t.test(`c=${c} K=${K} at ${ox * c}, ${oy * c}`, () => {
    const X = ox * c, Y = oy * c;
    cycleField(X, Y, c, K);
    const R = region(circle(X, Y, 2 * c), circle(X, Y, 0.5 * c)), a = analyzeRegion(R);
    assert.deepEqual(a.flow.outer.arcs.map(r => r.flow), ['in']);
    assert.deepEqual(a.flow.hole.arcs.map(r => r.flow), ['in']);
    assert.deepEqual([a.verdict.trapping, a.verdict.strictlyInward, a.verdict.repelling], [true, true, false]);
    assert.equal(a.fixedPoints.region.fps.length, 0);
    assert.equal(a.fixedPoints.hole.fps.length, 1);
    assert.deepEqual([a.index.outer.index, a.index.hole.index], [1, 1]);
    assert.equal(a.verdict.closedOrbit, 'exists');
    assert.deepEqual(a.verdict.blockers, []);
    // the margin: sin of the crossing angle on r = 2 is |ṙ|/|f| = 6/√(36 + 4) = 0.949; on r = 0.5, 0.375/√(0.375² + 0.25) = 0.6
    close(a.verdict.limits.minMargin.value, 0.6, 1e-9);
  });
});

test('ṙ = r(1 − r²) on the circle r = 1: the flow runs along it, which is not "inward"', () => {
  for (const [X, Y, c] of [[0, 0, 1], [0.3, -0.7, 1], [2e3, 1e3, 1e3], [0, 0, 1e-3]]) {
    cycleField(X, Y, c);
    const a = analyzeRegion(region(circle(X, Y, c)));
    assert.deepEqual(a.flow.outer.arcs.map(r => r.flow), ['along'], `${X}, ${Y}, ${c}`);
    assert.equal(a.verdict.trapping, false);
    assert.equal(a.verdict.closedOrbit, null);
    assert.ok(a.verdict.blockers.some(b => b.kind === 'along'));
    // an annulus with r = 1 as its outer edge is no better
    const b = analyzeRegion(region(circle(X, Y, c), circle(X, Y, 0.5 * c)));
    assert.deepEqual([b.verdict.trapping, b.verdict.closedOrbit], [false, null]);
  }
});

test('ṙ = r(1 − r²) in a square: inward on every edge and corner', () => {
  // on x = 2: ẋ = 2(1 − 4 − y²) − y = −(2y² + y + 6) < 0 for all y (discriminant 1 − 48 < 0); the field turns with the
  // square by 90°, so the same holds on every edge; corners included (ẋ = −16, ẏ = −12 at (2, 2)).
  cycleField();
  for (const pts of [[[-2, -2], [2, -2], [2, 2], [-2, 2]], reversed([[-2, -2], [2, -2], [2, 2], [-2, 2]])]) {
    const a = analyzeRegion(region(poly(pts), circle(0, 0, 0.5)));
    assert.deepEqual([a.verdict.trapping, a.verdict.strictlyInward, a.verdict.closedOrbit], [true, true, 'exists']);
  }
  // a square hole, though, is not crossed outwards everywhere: on x = 0.5, −ẋ = −(0.375 − 0.5y² − y) is positive (the
  // flow enters the hole) for y > −1 + √1.75; by the 90° symmetry, four such arcs, each ending at a corner
  const f = boundaryFlow(region(poly([[-2, -2], [2, -2], [2, 2], [-2, 2]]), poly([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]])), 'hole');
  const y0 = -1 + Math.sqrt(1.75), out = f.arcs.filter(a => a.flow === 'out');
  assert.equal(out.length, 4);
  const crosses = f.events.filter(e => e.kind === 'cross' && e.vertex === undefined);
  assert.equal(crosses.length, 4);
  for (const e of crosses) close(Math.min(Math.abs(e.x), Math.abs(e.y)), y0, 1e-12, `${e.x}, ${e.y}`);
});

// ---------- the glycolysis model, Strogatz 7.3.2 / 7.3.3 ----------
// ẋ = −x + ay + x²y, ẏ = b − ay − x²y. Nullclines: ẋ = 0 on y = x/(a + x²), ẏ = 0 on y = b/(a + x²). The trapping
// region is the pentagon V0 = (0, 0), V1 = (x₁, 0), V2 = (x₁, y₁), V3 = (b, b/a), V4 = (0, b/a), where V2 is where the
// line of slope −1 from V3, y = b/a + b − x, meets the nullcline ẋ = 0. With n the outward normal:
//   V0→V1, y = 0, n = (0, −1):       f·n = −ẏ = −b < 0                       inward, corners included
//   V1→V2, x = x₁, n = (1, 0):       f·n = ẋ = −x₁ + y(a + x₁²) < 0 for y < y₁, = 0 at V2 (on the nullcline)
//   V2→V3, n = (1, 1)/√2:            f·n = (ẋ + ẏ)/√2 = (b − x)/√2 < 0 for x > b, = 0 at V3
//   V3→V4, y = b/a, n = (0, 1):      f·n = ẏ = −x² b/a < 0 for x > 0, = 0 at V4
//   V4→V0, x = 0, n = (−1, 0):       f·n = −ẋ = −ay < 0 for y > 0, = 0 at V0
// So the flow is strictly inward except at V0, V2, V3, V4, where it runs along the edge ending there and is strictly
// inward through the edge starting there: four touches, flow inward on both sides of each. At V1, f·n = −b and −x₁.
// The one fixed point is (b, b/(a + b²)), with τ = −(b⁴ + (2a − 1)b² + (a + a²))/(a + b²) and Δ = a + b² > 0.
function glycolysis(a, b) {
  load('-x+ay+x^2y', 'b-ay-x^2y', { params: { a, b } });
  const h = x => (b / a + b - x) * (a + x * x) - x;   // > 0 for b < x < x₁
  let lo = b, hi = b / a + b;
  for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (h(m) > 0) lo = m; else hi = m; }
  const x1 = (lo + hi) / 2, y1 = b / a + b - x1;
  const pent = [[0, 0], [x1, 0], [x1, y1], [b, b / a], [0, b / a]];
  const fp = { x: b, y: b / (a + b * b) }, tau = -(b ** 4 + (2 * a - 1) * b * b + (a + a * a)) / (a + b * b);
  return { pent, fp, tau };
}

test('glycolysis, a = 0.08, b = 0.6: Strogatz\'s pentagon traps, touching the flow at four corners', async t => {
  const { pent, fp, tau } = glycolysis(0.08, 0.6);
  assert.ok(tau > 0);   // τ = 0.0864/0.44: the fixed point repels
  const R = region(poly(pent)), a = analyzeRegion(R);
  await t.test('flow inward everywhere except touches at V0, V2, V3, V4', () => {
    const f = a.flow.outer;
    assert.ok(f.ok);
    assert.ok(f.arcs.every(r => r.flow === 'in'));
    assert.deepEqual(f.events.map(e => [e.kind, e.side, e.vertex]), [['touch', 'in', 0], ['touch', 'in', 2], ['touch', 'in', 3], ['touch', 'in', 4]]);
    // the edge the field runs along at each: V4→V0 at V0, V1→V2 at V2, V2→V3 at V3, V3→V4 at V4
    assert.deepEqual(f.events.map(e => e.along), [[4, 0], [1, 2], [2, 3], [3, 4]]);
    for (const e of f.events) assert.ok(e.checkedTo < 1e-6, `checked to ${e.checkedTo}`);
  });
  await t.test('trapping, not strictly; the repeller inside, so no closed orbit is claimed', () => {
    assert.deepEqual([a.verdict.trapping, a.verdict.strictlyInward, a.verdict.closedOrbit], [true, false, null]);
    assert.equal(a.verdict.limits.touches.length, 4);
    assert.equal(a.fixedPoints.region.fps.length, 1);
    const p = a.fixedPoints.region.fps[0];
    close(p.x, fp.x, 1e-9); close(p.y, fp.y, 1e-9);
    assert.equal(p.stab, 'unstable');
    assert.deepEqual(a.verdict.blockers.map(b => b.kind), ['fixed-inside']);
    assert.equal(a.index.outer.index, 1);
  });
  await t.test('a small circle round the repeller does not work: the flow enters it on two arcs', () => {
    // On a circle of radius ε about the point, (ẋ, ẏ)·n_circle = ε nᵀJn + O(ε²), n = (cos θ, sin θ). The region's normal
    // points into the hole, so the flow leaves the region (enters the hole) where nᵀJn < 0, between the roots of
    // J₂₂ tan²θ + (J₁₂ + J₂₁) tan θ + J₁₁ = 0. J₂₂ = −(a + b²) < 0, so straight above the point it does.
    const [x, y] = [fp.x, fp.y], A = 0.08;
    const J = [-1 + 2 * x * y, A + x * x, -2 * x * y, -(A + x * x)];
    const eps = 1e-4, b2 = analyzeRegion(region(poly(pent), circle(x, y, eps)));
    assert.equal(b2.verdict.trapping, false);
    assert.equal(b2.verdict.closedOrbit, null);
    const qa = J[3], qb = J[1] + J[2], qc = J[0], d = Math.sqrt(qb * qb - 4 * qa * qc);
    const roots = [(-qb - d) / (2 * qa), (-qb + d) / (2 * qa)].map(Math.atan).flatMap(t0 => [t0, t0 + Math.PI]).map(t0 => (t0 + 2 * Math.PI) % (2 * Math.PI)).sort((p, q) => p - q);
    const crosses = b2.flow.hole.events.filter(e => e.kind === 'cross').map(e => e.s / eps).sort((p, q) => p - q);
    assert.equal(crosses.length, 4);
    crosses.forEach((th, i) => close(th, roots[i], 1e-3, `crossing ${i}`));
    assert.equal(b2.flow.hole.arcs.filter(r => r.flow === 'out').length, 2);
  });
  await t.test('a hole the linearized flow leaves everywhere: closed orbit exists', () => {
    const hole = holeAround({ ...fp, J: null }, 0.05);
    const c = analyzeRegion(region(poly(pent), hole));
    assert.deepEqual([c.verdict.trapping, c.verdict.strictlyInward], [true, false]);
    assert.deepEqual(c.flow.hole.arcs.map(r => r.flow), ['in']);
    assert.equal(c.fixedPoints.region.fps.length, 0);
    assert.equal(c.fixedPoints.hole.fps.length, 1);
    assert.equal(c.verdict.closedOrbit, 'exists');
    assert.deepEqual(c.verdict.blockers, []);
  });
});

test('glycolysis, a = 0.14, b = 0.6: the fixed point attracts, and no hole round it is crossed outwards', () => {
  const { pent, fp, tau } = glycolysis(0.14, 0.6);
  assert.ok(tau < 0);   // τ = −0.03/0.5 = −0.06
  const a = analyzeRegion(region(poly(pent)));
  assert.deepEqual([a.verdict.trapping, a.verdict.closedOrbit], [true, null]);
  assert.equal(a.fixedPoints.region.fps[0].stab, 'stable');
  for (const hole of [circle(fp.x, fp.y, 0.05), holeAround(fp, 0.05)]) {
    const b = analyzeRegion(region(poly(pent), hole));
    assert.equal(b.verdict.trapping, false);
    assert.equal(b.verdict.closedOrbit, null);
    assert.ok(b.verdict.blockers.some(k => k.kind === 'leaves' && k.which === 'hole'));
  }
  // the hole built round an attractor is one the flow enters everywhere: inward to the hole, out of the region
  const h = analyzeRegion(region(poly(pent), holeAround(fp, 0.05)));
  assert.deepEqual(h.flow.hole.arcs.map(r => r.flow), ['out']);
});

// ---------- saddles, nodes ----------

test('no closed curve round a saddle is crossed one way only', () => {
  // A curve the flow crosses one way only has index +1 (the field can be turned into the normal without vanishing);
  // a saddle has −1. Polygons and circles, random, round a saddle at random angle and place.
  const rnd = random(99), U = (a, b) => a + (b - a) * rnd();
  for (let i = 0; i < 25; i++) {
    const th = U(0, Math.PI), C = Math.cos(th), S = Math.sin(th), X = U(-2, 2), Y = U(-2, 2), l1 = U(0.2, 3), l2 = U(0.2, 3);
    useField((x, y) => { const u = C * (x - X) + S * (y - Y), w = -S * (x - X) + C * (y - Y); return C * l1 * u - S * -l2 * w; },
      (x, y) => { const u = C * (x - X) + S * (y - Y), w = -S * (x - X) + C * (y - Y); return S * l1 * u + C * -l2 * w; });
    const n = 3 + (i % 6), pts = [];   // angular gaps below π, so the saddle is inside
    for (let k = 0; k < n; k++) { const a = 2 * Math.PI * (k + U(0.3, 0.7)) / n, r = U(0.4, 1.5); pts.push([X + r * Math.cos(a), Y + r * Math.sin(a)]); }
    for (const R of [region(poly(pts)), region(circle(X + U(-0.2, 0.2), Y + U(-0.2, 0.2), U(0.5, 2)))]) {
      const a = analyzeRegion(R);
      assert.deepEqual([a.verdict.trapping, a.verdict.repelling, a.index.outer.index], [false, false, -1], `case ${i}`);
    }
  }
});

test('a stable node in a circle: trapping, a fixed point inside, no cycle claimed', () => {
  load('-x+y', '-2y');   // λ = −1, −2
  for (const [cx, cy, r] of [[0, 0, 1], [0.3, -0.2, 0.9], [1e3, 0, 1e3 + 1]]) {
    const a = analyzeRegion(region(circle(cx, cy, r)));
    // on any circle containing the node? Only if f·n < 0 all round: on the circle about 0, f·n = (−x² + xy − 2y²)/r < 0
    // (discriminant 1 − 8 < 0). Off-centre circles are checked by the code; it must not claim a cycle either way.
    if (cx === 0) assert.deepEqual([a.verdict.trapping, a.verdict.strictlyInward], [true, true]);
    assert.equal(a.verdict.closedOrbit, null);
    assert.equal(a.fixedPoints.region.fps.length, 1);
    if (a.verdict.trapping) {
      assert.deepEqual(a.verdict.blockers.map(b => b.kind), ['fixed-inside']);
      assert.match(a.verdict.notes.join(' '), /index is \+1/);
    }
  }
});

// ---------- Van der Pol ----------
// ẋ = y, ẏ = (1 − x²)y − x (μ = 1). On a circle about 0, (ẋ, ẏ)·n = (xẋ + yẏ)/r = (1 − x²)y²/r: outwards where
// |x| < 1, inwards where |x| > 1, zero without changing sign where y = 0 and |x| > 1 (a touch), and changing sign at
// x = ±1.

test('Van der Pol on the circle r = 3: crossings at x = ±1, touches at (±3, 0)', () => {
  load('y', '\\mu(1-x^2)y-x', { params: { mu: 1 } });
  const f = boundaryFlow(region(circle(0, 0, 3)), 'outer');
  assert.ok(f.ok);
  const cr = f.events.filter(e => e.kind === 'cross'), to = f.events.filter(e => e.kind === 'touch');
  assert.equal(cr.length, 4);
  for (const e of cr) { close(Math.abs(e.x), 1, 1e-9); close(Math.abs(e.y), Math.sqrt(8), 1e-9); }
  assert.equal(to.length, 2);
  for (const e of to) { assert.equal(e.side, 'in'); close(Math.abs(e.x), 3, 1e-9); close(e.y, 0, 1e-9); }
  assert.equal(f.events.length, 6);
  // out exactly where |x| < 1
  for (const r of f.arcs) { const m = boundaryPoint(region(circle(0, 0, 3)), 'outer', (r.s0 + r.s1) / 2); assert.equal(r.flow, Math.abs(m.x) < 1 ? 'out' : 'in'); }
});

test('Van der Pol in an octagon with a hole: trapping, and a closed orbit exists', () => {
  load('y', '\\mu(1-x^2)y-x', { params: { mu: 1 } });
  const half = [[5.4, -0.2], [3.0, 5.6], [1.6, 7.0], [-1.6, 1.1]], oct = [...half, ...half.map(([x, y]) => [-x, -y])];
  // Independent check that the octagon traps: on each edge, f·n is a cubic in the edge parameter u (ẏ has x²y);
  // its largest value on [0, 1] is at an end or a root of its derivative, found here from four exact samples.
  const F = (x, y) => [y, (1 - x * x) * y - x];
  for (let k = 0; k < 8; k++) {
    const [ax, ay] = oct[k], [bx, by] = oct[(k + 1) % 8], len = Math.hypot(bx - ax, by - ay), nx = (by - ay) / len, ny = -(bx - ax) / len;
    const phi = u => { const [p, q] = F(ax + u * (bx - ax), ay + u * (by - ay)); return p * nx + q * ny; };
    // cubic through u = 0, 1/3, 2/3, 1 (Newton's divided differences), then its derivative's roots
    const v = [0, 1, 2, 3].map(i => phi(i / 3)), h = 1 / 3;
    const d1 = [(v[1] - v[0]) / h, (v[2] - v[1]) / h, (v[3] - v[2]) / h], d2 = [(d1[1] - d1[0]) / (2 * h), (d1[2] - d1[1]) / (2 * h)], d3 = (d2[1] - d2[0]) / (3 * h);
    // φ(u) = v0 + d1₀ u + d2₀ u(u − h) + d3 u(u − h)(u − 2h) → coefficients
    const c3 = d3, c2 = d2[0] - 3 * h * d3, c1 = d1[0] - h * d2[0] + 2 * h * h * d3;
    const crit = [0, 1];
    const A = 3 * c3, B = 2 * c2, Cc = c1, D = B * B - 4 * A * Cc;
    if (Math.abs(A) > 1e-14 && D >= 0) crit.push((-B - Math.sqrt(D)) / (2 * A), (-B + Math.sqrt(D)) / (2 * A));
    else if (Math.abs(A) <= 1e-14 && Math.abs(B) > 0) crit.push(-Cc / B);
    const worst = Math.max(...crit.filter(u => u >= 0 && u <= 1).map(phi));
    assert.ok(worst < 0, `edge ${k}: max f·n = ${worst}`);
  }
  const a = analyzeRegion(region(poly(oct), circle(0, 0, 0.5)));
  assert.deepEqual(a.flow.outer.arcs.map(r => r.flow), ['in']);
  // on the hole r = 0.5: f·n_region = −(1 − x²)y²/r ≤ 0, zero only at y = 0: touches at (±0.5, 0)
  assert.deepEqual(a.flow.hole.events.map(e => [e.kind, e.side]), [['touch', 'in'], ['touch', 'in']]);
  for (const e of a.flow.hole.events) { close(Math.abs(e.x), 0.5, 1e-9); close(e.y, 0, 1e-9); }
  assert.deepEqual([a.verdict.trapping, a.verdict.strictlyInward, a.verdict.closedOrbit], [true, false, 'exists']);
  assert.equal(a.fixedPoints.region.fps.length, 0);
});

// ---------- located crossings against exact ones ----------

test('a uniform field crosses a circle exactly at the two points where it is tangent', () => {
  // f = (cos α, sin α): f·n = cos(θ − α), zero at θ = α ± π/2; outwards for |θ − α| < π/2
  const rnd = random(5), U = (a, b) => a + (b - a) * rnd();
  for (let i = 0; i < 20; i++) {
    const al = U(0, 2 * Math.PI), K = 10 ** U(-3, 3), cx = U(-5, 5), cy = U(-5, 5), r = 10 ** U(-3, 2);
    useField(() => K * Math.cos(al), () => K * Math.sin(al));
    const f = boundaryFlow(region(circle(cx, cy, r)), 'outer');
    const cr = f.events.filter(e => e.kind === 'cross');
    assert.deepEqual(f.events.map(e => e.kind), ['cross', 'cross'], `case ${i}`);
    const want = [al + Math.PI / 2, al - Math.PI / 2].map(t0 => (t0 + 4 * Math.PI) % (2 * Math.PI)).sort((p, q) => p - q);
    cr.map(e => e.s / r).sort((p, q) => p - q).forEach((th, k) => close(th, want[k], 1e-9, `case ${i}`));
    for (const e of cr) assert.equal(e.from === 'in' ? 'out' : 'in', e.to);
  }
});

test('random polygons on random linear fields: every crossing where algebra puts it', () => {
  // f = A(z − z₀) is linear, so on an edge f·n is linear in the edge parameter: it changes sign at most once, at
  // u* = φ(0)/(φ(0) − φ(1)), and at a vertex the flow changes side iff the two edges' f·n there differ in sign.
  const rnd = random(2026), U = (a, b) => a + (b - a) * rnd();
  let crossings = 0;
  for (let i = 0; i < 60; i++) {
    const sc = 10 ** U(-2, 2), K = 10 ** U(-3, 3), [a, b, c, d] = [U(-2, 2), U(-2, 2), U(-2, 2), U(-2, 2)].map(v => K * v);
    const X = U(-3, 3) * sc, Y = U(-3, 3) * sc, x0 = X + U(-1.5, 1.5) * sc, y0 = Y + U(-1.5, 1.5) * sc;
    useField((x, y) => a * (x - x0) + b * (y - y0), (x, y) => c * (x - x0) + d * (y - y0));
    const n = 3 + (i % 7), pts = [];
    for (let k = 0; k < n; k++) { const t0 = 2 * Math.PI * (k + U(0.1, 0.9)) / n, r = U(0.3, 1) * sc; pts.push([X + r * Math.cos(t0), Y + r * Math.sin(t0)]); }
    const user = rnd() < 0.5 ? pts : reversed(pts), R = region(poly(user)), C = R.outer;
    // exact f·n at both ends of each edge, counterclockwise
    const ccw = C.pts, want = [];
    let skip = false;
    const phis = ccw.map((p, k) => {
      const q = ccw[(k + 1) % n], len = Math.hypot(q[0] - p[0], q[1] - p[1]), nx = (q[1] - p[1]) / len, ny = -(q[0] - p[0]) / len;
      const at = ([x, y]) => (a * (x - x0) + b * (y - y0)) * nx + (c * (x - x0) + d * (y - y0)) * ny;
      return [at(p), at(q), len];
    });
    const scale = K * sc;
    let s = 0;
    for (let k = 0; k < n; k++) {
      const [p0, p1, len] = phis[k], prevEnd = phis[(k + n - 1) % n][1];
      if (Math.min(Math.abs(p0), Math.abs(p1)) < 1e-6 * scale) skip = true;   // too close to tangent at a vertex to say
      if (Math.sign(prevEnd) !== Math.sign(p0)) want.push(s);
      if (p0 * p1 < 0) want.push(s + len * p0 / (p0 - p1));
      s += len;
    }
    if (skip) continue;
    const f = boundaryFlow(R, 'outer');
    assert.ok(f.ok, `case ${i}`);
    assert.ok(f.events.every(e => e.kind === 'cross'), `case ${i}: ${kinds(f)}`);
    const got = f.events.map(e => e.s).sort((p, q) => p - q);
    assert.equal(got.length, want.length, `case ${i}`);
    got.forEach((g, k) => close(g, want[k], 1e-9 * C.L, `case ${i}, crossing ${k}`));
    crossings += want.length;
    // the index: sign Δ if the fixed point is inside, else 0 (ray casting written here)
    let inside = false;
    for (let k = 0, j = n - 1; k < n; j = k++) { const [xi, yi] = pts[k], [xj, yj] = pts[j]; if ((yi > y0) !== (yj > y0) && x0 < xj + (y0 - yj) * (xi - xj) / (yi - yj)) inside = !inside; }
    const det = a * d - b * c;
    assert.equal(curveIndex(C).index, inside ? Math.sign(det) : 0, `case ${i}`);
    assert.equal(pointInRegion(R, x0, y0).where, inside ? 'region' : 'outside');
  }
  assert.ok(crossings > 40, `only ${crossings} crossings checked`);
});

// ---------- the borderline cases students draw ----------

test('a population model in a square with two sides on the axes: the axes are trajectories, with fixed points on them', () => {
  // rabbits vs sheep, ẋ = x(3 − x − 2y), ẏ = y(2 − x − y). On y = 0, ẏ = 0: the x-axis is invariant, f·n ≡ 0; likewise
  // x = 0. Fixed points on them: (0, 0), (3, 0), (0, 2). On x = 4, ẋ = −4(1 + 2y) < 0; on y = 4, ẏ = −4(2 + x) < 0.
  load('x(3-x-2y)', 'y(2-x-y)');
  const a = analyzeRegion(region(poly([[0, 0], [4, 0], [4, 4], [0, 4]])));
  const f = a.flow.outer;
  assert.deepEqual(f.arcs.map(r => r.flow), ['along', 'along', 'in', 'along', 'along']);   // in on x = 4 and y = 4, one arc round (4, 4)
  const fixed = f.events.filter(e => e.kind === 'fixed').map(e => [e.x, e.y]);
  assert.deepEqual(fixed, [[0, 0], [3, 0], [0, 2]]);
  assert.equal(f.events.filter(e => e.kind === 'fixed')[0].vertex, 0);
  assert.deepEqual([a.verdict.trapping, a.verdict.closedOrbit], [false, null]);
  assert.ok(a.verdict.blockers.some(b => b.kind === 'along'));
  assert.ok(a.verdict.blockers.some(b => b.kind === 'fixed-on-boundary'));
  assert.equal(a.index.outer.index, null);   // the curve passes through fixed points
});

test('an edge on a straight nullcline and a vertex on a fixed point', () => {
  // ẋ = 1 − x, ẏ = 1 − y + (x − 1)/2. On x = 1, ẋ = 0: the line is a nullcline, and invariant, so f·n ≡ 0 on the
  // edge there. The fixed point (1, 1) is a vertex of the square [0, 1] × [0, 1]. On y = 0, −ẏ = −(1 + (x − 1)/2) < 0;
  // on x = 0, −ẋ = −1; on y = 1, ẏ = (x − 1)/2 ≤ 0, zero only at the corner (1, 1).
  load('1-x', '1-y+\\frac{x-1}{2}');
  const f = boundaryFlow(region(poly([[0, 0], [1, 0], [1, 1], [0, 1]])), 'outer');
  assert.deepEqual(f.arcs.map(r => r.flow), ['along', 'in']);   // in from (1, 1) round to (1, 0), corners included
  const along = f.events.find(e => e.kind === 'along');
  assert.deepEqual([along.x0, along.y0, along.x1, along.y1], [1, 0, 1, 1]);
  const fx = f.events.find(e => e.kind === 'fixed');
  assert.deepEqual([fx.x, fx.y, fx.vertex], [1, 1, 2]);
  assert.equal(curveIndex(region(poly([[0, 0], [1, 0], [1, 1], [0, 1]])).outer).fail.kind, 'fixed');
});

test('a boundary through a saddle: the fixed point is reported where it is, and the flow on each side', () => {
  // ẋ = x, ẏ = −y; the circle of radius 1 about (1, 0) passes through the saddle. With x = 1 + cos θ, y = sin θ and
  // n = (cos θ, sin θ): f·n = (1 + cos θ) cos θ − sin²θ = cos θ + cos 2θ, zero where cos 2θ = −cos θ: θ = π/3, π, 5π/3.
  // At θ = π the circle is at the saddle; there, with θ = π + e, f·n ≈ −3e²/2 < 0 on both sides. At θ = 0 it is 2:
  // out for |θ| < π/3, in elsewhere.
  load('x', '-y');
  const f = boundaryFlow(region(circle(1, 0, 1)), 'outer');
  const fx = f.events.filter(e => e.kind === 'fixed'), cr = f.events.filter(e => e.kind === 'cross');
  assert.equal(fx.length, 1);
  close(fx[0].x, 0, 1e-9); close(fx[0].y, 0, 1e-9);
  assert.deepEqual([fx[0].from, fx[0].to], ['in', 'in']);
  assert.equal(cr.length, 2);
  for (const e of cr) close(Math.abs(Math.atan2(e.y, e.x - 1)), Math.PI / 3, 1e-9);
});

test('a pole inside the region kills the claim, even with the flow inward on the boundary', () => {
  // ṙ = r(1 − r²), θ̇ = 1 plus ε(z − z_p)/|z − z_p|² with ε = 0.01, z_p = (1.2, 0): a source pole of index +1 in the
  // annulus. On r = 2 and r = 0.5 its term is at most ε/0.7 = 0.014 against |ṙ| = 6 and 0.375: still inward. Next to
  // the pole, where the two terms balance, there is a fixed point: a small circle round the pole alone has index +1, a
  // circle a little larger sees the smooth flow, index 0, so a saddle (−1) sits between them. The pole sits on no grid
  // node, and the cell round it turns 0 times (pole + saddle), so only its index against the saddle found gives it away.
  const pole = (x, y) => { const u = x - 1.2, w = y, q = u * u + w * w; return [0.01 * u / q, 0.01 * w / q]; };
  useField((x, y) => x * (1 - x * x - y * y) - y + pole(x, y)[0], (x, y) => y * (1 - x * x - y * y) + x + pole(x, y)[1]);
  const a = analyzeRegion(region(circle(0, 0, 2), circle(0, 0, 0.5)));
  assert.equal(a.verdict.trapping, true);
  assert.equal(a.verdict.closedOrbit, null);
  const b = a.verdict.blockers.find(k => k.kind === 'singular-inside');
  assert.ok(b, a.verdict.blockers.map(k => k.kind).join());
  assert.ok(a.verdict.blockers.some(k => k.kind === 'fixed-inside'));
  assert.ok(b.points.some(p => Math.hypot(p.x - 1.2, p.y) < 0.05), JSON.stringify(b.points));
  // the index inside the outer circle: +1 (repeller) + 1 (pole) − 1 (saddle) = +1, while the fixed points found add to 0
  // in the region: the check between the two curves fails
  assert.equal(a.index.outer.index, 1);
  assert.deepEqual([a.checks.region.index, a.checks.region.sum, a.checks.region.agree], [0, -1, false]);
});

test('the field undefined or jumping on the boundary gives no sign there', () => {
  load('\\frac{1}{x}', '1');
  const a = analyzeRegion(region(poly([[-1, -1], [1, -1], [1, 1], [-1, 1]])));
  const s = a.flow.outer.events.filter(e => e.kind === 'singular');
  assert.equal(s.length, 2);
  for (const e of s) close(e.x, 0, 1e-9);
  assert.deepEqual([a.verdict.trapping, a.verdict.repelling], [false, false]);
  assert.ok(a.verdict.blockers.some(b => b.kind === 'singular-on-boundary'));
  assert.ok(a.breaks.some(p => Math.abs(p.x) < 0.05), JSON.stringify(a.breaks));
  load('\\operatorname{sign}(x)', '1');
  const f = boundaryFlow(region(circle(0, 0.2, 1)), 'outer');
  assert.equal(f.events.filter(e => e.kind === 'singular').length, 2);
  assert.ok(regionBreaks(region(circle(0, 0.2, 1))).some(p => p.kind === 'jump' && Math.abs(p.x) < 0.05));
});

test('a tangency of even order on an edge is a touch, not a crossing', () => {
  // f = (1, (x − 0.3)²) on the bottom edge y = 0 of the square [0, 1]², n = (0, −1): f·n = −(x − 0.3)² ≤ 0, zero only at
  // x = 0.3. Other edges: right x = 1: ẋ = 1 > 0 (out); top: ẏ ≥ 0, out except at x = 0.3 (touch from outside);
  // left: −ẋ = −1 (in).
  useField(() => 1, x => (x - 0.3) ** 2);
  const f = boundaryFlow(region(poly([[0, 0], [1, 0], [1, 1], [0, 1]])), 'outer');
  const t2 = f.events.filter(e => e.kind === 'touch').map(e => [e.side, +e.x.toFixed(6), e.y]);
  assert.deepEqual(t2, [['in', 0.3, 0], ['out', 0.3, 1]]);
  assert.deepEqual(f.events.filter(e => e.kind === 'cross').map(e => [e.vertex, e.from, e.to]), [[1, 'in', 'out'], [3, 'out', 'in']]);
  // and a dip that does cross: (x − 0.3)² − 10⁻⁶ goes negative on 0.299 < x < 0.301
  useField(() => 1, x => (x - 0.3) ** 2 - 1e-6);
  const g = boundaryFlow(region(poly([[0, 0], [1, 0], [1, 1], [0, 1]])), 'outer');
  const bottom = g.events.filter(e => e.kind === 'cross' && e.vertex === undefined && e.y === 0).map(e => e.x).sort((p, q) => p - q);
  assert.equal(bottom.length, 2);
  close(bottom[0], 0.299, 1e-9); close(bottom[1], 0.301, 1e-9);
});

// ---------- helpers for the page ----------

test('points, paths, hits and snapping', async t => {
  const R = region(poly([[0, 0], [2, 0], [2, 1], [0, 1]]), circle(1, 0.5, 0.25));
  await t.test('boundaryPoint and boundaryPath', () => {
    assert.deepEqual([boundaryPoint(R, 'outer', 2.5).x, boundaryPoint(R, 'outer', 2.5).y, boundaryPoint(R, 'outer', 2.5).nx], [2, 0.5, 1]);
    assert.deepEqual(boundaryPoint(R, 'outer', 2).vertex, 1);
    const h = boundaryPoint(R, 'hole', 0);
    assert.deepEqual([h.x, h.y, h.nx, h.ny], [1.25, 0.5, -1, -0]);   // the region's outward normal points into the hole
    assert.deepEqual(boundaryPath(R, 'outer', 1, 3.5), [[1, 0], [2, 0], [2, 1], [1.5, 1]]);
    assert.deepEqual(boundaryPath(R, 'outer', 5.5, 6.5), [[0, 0.5], [0, 0], [0.5, 0]]);   // through the start
  });
  await t.test('pointInRegion', () => {
    assert.equal(pointInRegion(R, 0.3, 0.3).where, 'region');
    assert.equal(pointInRegion(R, 1, 0.5).where, 'hole');
    assert.equal(pointInRegion(R, 3, 0.5).where, 'outside');
    assert.deepEqual(pointInRegion(R, 1, 1e-12), { where: 'boundary', which: 'outer', d: 1e-12 });
    assert.equal(pointInRegion(R, 1, 0.01, 0.02).where, 'boundary');
    assert.equal(pointInRegion(R, 1.26, 0.5, 0.02).which, 'hole');
  });
  await t.test('hitRegion and nearestOnBoundary', () => {
    const v = hitRegion(R, 2.01, 0.99, 0.05);
    assert.deepEqual([v.kind, v.which, v.vertex, v.x, v.y], ['vertex', 'outer', 2, 2, 1]);
    close(v.d, Math.hypot(0.01, 0.01), 1e-15);
    assert.equal(hitRegion(R, 1.01, 0.5, 0.05).kind, 'center');
    const e = hitRegion(R, 1, 1.02, 0.05);
    assert.deepEqual([e.kind, e.edge, e.x, e.y], ['edge', [2, 3], 1, 1]);
    assert.equal(hitRegion(R, 1.24, 0.5, 0.05).kind, 'rim');
    assert.equal(hitRegion(R, 0.4, 0.5, 0.05).kind, 'inside');
    assert.equal(hitRegion(R, 5, 5, 0.05), null);
    const n = nearestOnBoundary(R, 1, 0.8);
    assert.equal(n.which, 'hole'); close(n.y, 0.75, 1e-15);
  });
  await t.test('boundaryFlowAt', () => {
    load('x', '-y');
    const q = boundaryFlowAt(R, 'outer', 2.5);   // (2, 0.5), n = (1, 0): f·n = 2
    assert.deepEqual([q.fn, q.rel], [2, 2 / Math.hypot(2, 0.5)]);
    const v = boundaryFlowAt(R, 'outer', 2);     // the vertex (2, 0): next edge n = (1, 0), previous n = (0, −1)
    assert.deepEqual([v.fn, v.fnPrev], [2, 0]);
  });
  await t.test('snap to a fixed point, the origin, an axis, a nullcline', () => {
    // ẋ = x² + y² − 1 (the unit circle), ẏ = x − 1 (the line x = 1): the nearest points are known exactly
    load('x^2+y^2-1', 'x-1');
    // from (1.1, 0.2): the fixed point (1, 0) at 0.224, the line at 0.1, the circle at √1.25 − 1 = 0.118, the x-axis at 0.2
    const s = snapCandidates(1.1, 0.2, { tol: 0.25, fps: [{ x: 1, y: 0 }] });
    assert.deepEqual(s.map(c => c.kind), ['fixed', 'nullcline-y', 'nullcline-x', 'axis-x']);
    // on the nullcline to rounding, and the nearest point of it to well within a pixel at any zoom
    const nx = s.find(c => c.kind === 'nullcline-x'), r = Math.hypot(1.1, 0.2);
    close(nx.x * nx.x + nx.y * nx.y - 1, 0, 4e-16);
    close(nx.x, 1.1 / r, 1e-9); close(nx.y, 0.2 / r, 1e-9);
    const ny = s.find(c => c.kind === 'nullcline-y');
    assert.equal(ny.x, 1);
    close(ny.y, 0.2, 1e-9);
    const o = snapCandidates(0.01, -0.02, { tol: 0.05, nullclines: false });
    assert.deepEqual(o.map(c => c.kind), ['origin', 'axis-y', 'axis-x']);   // x = 0 is 0.01 away, y = 0 is 0.02
    assert.deepEqual(snapCandidates(5, 5, { tol: 0.1 }), []);
  });
});

test('a flow leaving on every side traps in backward time: ṙ = −r(1 − r²)', () => {
  // the same circles, every sign reversed: out through r = 2, into the small disc through r = 0.5
  load('-r(1-r^2)', '1', { polar: true });
  // A square hole [−0.4, 0.4]² (given clockwise) is no good: ẋ = −x(1 − r²) − y, and on its edge x = 0.4 the region's
  // normal is (−1, 0), so f·n = −ẋ = 0.336 − 0.4y² + y, negative (into the region) for y < (1 − √1.5376)/0.8 = −0.30;
  // the field turns with the square by 90°, so the same on each edge. A circle r = 0.5 is fine: ṙ = −0.375 into the hole.
  const a = analyzeRegion(region(circle(0, 0, 2), poly(reversed([[-0.4, -0.4], [0.4, -0.4], [0.4, 0.4], [-0.4, 0.4]]))));
  assert.equal(a.verdict.repelling, false);
  const ys = (1 - Math.sqrt(1.5376)) / 0.8, cr = a.flow.hole.events.filter(e => e.kind === 'cross' && e.vertex === undefined);
  assert.equal(cr.length, 4);
  for (const e of cr) close(Math.min(Math.abs(e.x), Math.abs(e.y)), -ys, 1e-12);
  assert.ok(a.verdict.blockers.some(k => k.kind === 'enters' && k.which === 'hole'));
  const b = analyzeRegion(region(circle(0, 0, 2), circle(0, 0, 0.5)));
  assert.deepEqual([b.verdict.repelling, b.verdict.strictlyOutward, b.verdict.trapping, b.verdict.direction], [true, true, false, 'out']);
  assert.equal(b.verdict.closedOrbit, 'exists');
  assert.match(b.verdict.notes.join(' '), /backward time/);
});

test('a field turning fast along the boundary is followed or refused, never miscounted', () => {
  // ṙ = cos mθ, θ̇ = sin(mθ)/r: on a circle about 0, f·n = ṙ = cos mθ, which changes sign at θ = (π/2 + kπ)/m: 2m times
  const run = m => { load(`\\cos(${m}\\theta)`, `\\frac{\\sin(${m}\\theta)}{r}`, { polar: true }); return boundaryFlow(region(circle(0, 0, 1)), 'outer'); };
  const f60 = run(60);
  assert.ok(f60.ok);
  const th = f60.events.map(e => e.s).sort((p, q) => p - q);
  assert.equal(th.length, 120);
  th.forEach((t0, k) => close(t0, (Math.PI / 2 + k * Math.PI) / 60, 1e-9));
  // in step with the first pass (719 turns per 720 samples look like one), or beyond: refused, or right
  for (const m of [719, 4999]) {
    const f = run(m);
    if (f.ok) assert.equal(f.events.filter(e => e.kind === 'cross').length, 2 * m, `m = ${m}`);
  }
  assert.equal(run(719).ok, false);
});

test('a pole in a hole smaller than a grid cell does not count against the region', () => {
  // ṙ = r(1 − r²) + 0.1/r, θ̇ = 1: a source pole at the origin. On r = 2, ṙ = −6 + 0.05 < 0; on r = 0.008, ṙ > 12 > 0
  // (out of the hole, into the region). θ̇ = 1 everywhere, so there is no fixed point at all: the annulus traps and holds
  // a closed orbit (the circle where r − r³ + 0.1/r = 0). The hole is far smaller than a cell of the 64 × 64 grid.
  useField((x, y) => { const q = x * x + y * y; return x * (1 - q) - y + 0.1 * x / q; }, (x, y) => { const q = x * x + y * y; return y * (1 - q) + x + 0.1 * y / q; });
  const a = analyzeRegion(region(circle(0, 0, 2), circle(0, 0, 0.008)));
  assert.deepEqual(a.breaks, []);
  assert.deepEqual([a.verdict.trapping, a.verdict.closedOrbit], [true, 'exists']);
  // the same pole with no hole round it is found, and nothing is claimed
  const b = analyzeRegion(region(circle(0, 0, 2), circle(1.2, 0, 0.1)));
  assert.ok(b.breaks.some(p => Math.hypot(p.x, p.y) < 0.1), JSON.stringify(b.breaks));
  assert.equal(b.verdict.closedOrbit, null);
});

test('"trapping" and "out" agree with the flow, integrated with nothing from core.js', () => {
  // Random nonlinear fields round a stable point, random circles and star polygons round it. Whenever the verdict is
  // trapping, trajectories started on the boundary stay in the region; wherever an arc is labelled "out", a trajectory
  // started in its middle is outside a moment later. Geometry and RK4 are written here.
  const rnd = random(31337), U = (a, b) => a + (b - a) * rnd();
  const rk4 = (f, g, x, y, dt) => {
    const a1 = f(x, y), b1 = g(x, y), a2 = f(x + dt * a1 / 2, y + dt * b1 / 2), b2 = g(x + dt * a1 / 2, y + dt * b1 / 2);
    const a3 = f(x + dt * a2 / 2, y + dt * b2 / 2), b3 = g(x + dt * a2 / 2, y + dt * b2 / 2), a4 = f(x + dt * a3, y + dt * b3), b4 = g(x + dt * a3, y + dt * b3);
    return [x + dt / 6 * (a1 + 2 * a2 + 2 * a3 + a4), y + dt / 6 * (b1 + 2 * b2 + 2 * b3 + b4)];
  };
  const inPoly = (pts, x, y) => { let c = false; for (let k = 0, j = pts.length - 1; k < pts.length; j = k++) { const [xi, yi] = pts[k], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < xj + (y - yj) * (xi - xj) / (yi - yj)) c = !c; } return c; };
  let trapped = 0, leaving = 0;
  for (let i = 0; i < 40; i++) {
    const [a, b, c, d] = [U(-2, 0.3), U(-1.5, 1.5), U(-1.5, 1.5), U(-2, 0.3)], p2 = U(-0.5, 0.5), p3 = U(-0.5, 0.5);
    const f = (x, y) => a * x + b * y + p2 * x * y + 0.3 * Math.sin(x * x), g = (x, y) => c * x + d * y + p3 * x * x - 0.2 * y * y * y;
    useField(f, g);
    let shape, inside;
    if (i % 2) { const cx = U(-0.2, 0.2), cy = U(-0.2, 0.2), r = U(0.3, 1.2); shape = circle(cx, cy, r); inside = (x, y) => Math.hypot(x - cx, y - cy) < r; }
    else {
      const n = 3 + (i % 7), pts = [];
      for (let k = 0; k < n; k++) { const t0 = 2 * Math.PI * (k + U(0.3, 0.7)) / n, r = U(0.3, 1.2); pts.push([r * Math.cos(t0), r * Math.sin(t0)]); }
      shape = poly(pts); inside = (x, y) => inPoly(pts, x, y);
    }
    const R = region(shape), fl = boundaryFlow(R, 'outer'), L = R.outer.L, size = R.size;
    if (!fl.ok) continue;
    const trapping = fl.arcs.every(r => r.flow === 'in') && fl.events.every(e => e.kind === 'touch' && e.side === 'in');
    if (trapping) {
      trapped++;
      for (let k = 0; k < 24; k++) {
        const p = boundaryPoint(R, 'outer', L * (k + 0.5) / 24);
        let [x, y] = [p.x, p.y];
        const sp = Math.hypot(f(x, y), g(x, y)), dt = 1e-3 * size / (sp || 1);
        for (let st = 0; st < 400; st++) {
          [x, y] = rk4(f, g, x, y, dt);
          // allowed outside only by the integrator's own error
          if (!inside(x, y)) { const q = nearestOnBoundary(R, x, y); assert.ok(q.d < 1e-9 * size, `case ${i}: left at (${x}, ${y}) by ${q.d}`); }
        }
      }
    }
    for (const r of fl.arcs.filter(r => r.flow === 'out' && r.s1 - r.s0 > 1e-3 * L)) {
      const p = boundaryPoint(R, 'outer', (r.s0 + r.s1) / 2), sp = Math.hypot(f(p.x, p.y), g(p.x, p.y));
      if (Math.abs(boundaryFlowAt(R, 'outer', (r.s0 + r.s1) / 2).rel) < 1e-3) continue;
      const [x, y] = rk4(f, g, p.x, p.y, 1e-4 * size / sp);
      assert.ok(!inside(x, y), `case ${i}: an "out" arc at (${p.x}, ${p.y}) the flow does not leave by`);
      leaving++;
    }
  }
  assert.ok(trapped >= 5 && leaving >= 10, `only ${trapped} trapping and ${leaving} leaving cases checked`);
});
