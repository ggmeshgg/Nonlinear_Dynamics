// the moving points (ui/anim.js) against closed-form solutions
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildModel, compileLatex, use, trajectory } from '../core.js';
import { stretch, at, loopEnd, rateFor, MAX_STEPS } from '../ui/anim.js';
import { dataTime } from '../ui/tabs/series.js';

const b = { x0: -3, x1: 3, y0: -3, y1: 3 }, px = 6 / 900;
function run(f, g, x, y, opt = {}) {
  const v = ['x', 'y'], times = [];
  use(buildModel(compileLatex(f, v), compileLatex(g, v), null, v, false));
  return stretch(trajectory(x, y, 1, MAX_STEPS, b, px, { ...opt, times }), times, b, px);
}
const near = (p, q, tol) => assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < tol, `${p} vs ${q}`);

test('stable node: on the exact solution at every t, then at rest', () => {
  const S = run('-x', '-2y', 2, 2);
  assert.equal(S.kind, 'rest');
  for (const t of [0, 0.3, 1, 2.5]) near(at(S, t), [2 * Math.exp(-t), 2 * Math.exp(-2 * t)], px);
  assert.ok(Math.abs(S.end - Math.log(2 / (1.5 * px))) < 0.2, `arrives at ${S.end}`);   // 2e^(−t) = 1.5 px
  near(at(S, 1e4), [0, 0], px);
});
test('saddle: gone once it leaves the window, at t = ln 30', () => {
  const S = run('x', '-y', 0.1, 2);
  assert.equal(S.kind, 'gone');
  assert.ok(Math.abs(S.end - Math.log(30)) < 0.01, `leaves at ${S.end}`);
  near(at(S, 2), [0.1 * Math.exp(2), 2 * Math.exp(-2)], px);
  assert.equal(at(S, 4), null);
});
test('a slow pass by a saddle is not an arrival', () => {
  assert.equal(run('x', '-y', 1e-6, 2).kind, 'gone');
});
test('centre: one lap repeats with period 2π', () => {
  const S = run('y', '-x', 1, 0, { closed: true, symplectic: true });
  assert.equal(S.kind, 'lap');
  assert.ok(Math.abs(S.end - 2 * Math.PI) < 0.01, `T = ${S.end}`);
  near(at(S, 5 * S.end + 1), [Math.cos(1), -Math.sin(1)], 0.01);
  assert.equal(loopEnd([S], 1), Infinity);
});
test('limit cycle: the step budget is not an end', () => {
  const S = run('y', '(1-x^2)y-x', 0.5, 0);
  assert.equal(S.kind, 'more');
  assert.equal(at(S, S.end + 1), undefined);
  assert.equal(loopEnd([S], 1), Infinity);
});
test('one clock: the restart waits for the last to end, and for a whole lap', () => {
  const node = run('-x', '-2y', 2, 2), saddle = run('x', '-y', 0.1, 2), lap = run('y', '-x', 1, 0, { closed: true });
  assert.equal(loopEnd([node, saddle], 1), Math.max(node.end, saddle.end));
  assert.equal(loopEnd([saddle, lap], 1), lap.end);
});
test('the rate is 1, or a power of ten for a very slow or fast system', () => {
  assert.equal(rateFor([run('y', '-x', 1, 0, { closed: true })], 6), 1);
  assert.equal(rateFor([run('0.01y', '-0.01x', 1, 0, { closed: true })], 6), 100);
  assert.equal(rateFor([run('1000y', '-1000x', 1, 0, { closed: true })], 6), 0.01);
});
test('the point on x(t), y(t): the clock itself, then whole periods back', () => {
  assert.equal(dataTime(5, 40, 40, 6), 5);
  assert.equal(dataTime(41, 40, 40, 6), 35);
  assert.equal(dataTime(100, 40, 20, 6), 16);     // the plot ends before the data: 100 − 14·6
  assert.equal(dataTime(41, 40, 40, 0), null);    // not periodic
  assert.equal(dataTime(41, 40, 3, 6), null);     // no such time after the start: 41 − 7·6 < 0
});
