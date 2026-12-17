// Phase Plane Lab: the mathematics, kept apart from the page so it can be tested in Node.
// index.html draws and handles input; everything here is a function of the current system and parameters.
// The system is module state, set with use(model) after every rebuild; the sliders write into P.
import { ComputeEngine } from '@cortex-js/compute-engine';

const ce = new ComputeEngine();
export const P = {};                     // live parameter values passed to compiled fns
let model = null;                        // { f, g, E, used: [names], vars, ... }, from buildModel
export const use = m => { model = m; };

// ---------- expressions: LaTeX → MathJSON → plain JS function ----------

const GREEK = 'alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi rho sigma tau upsilon phi varphi chi psi omega Gamma Delta Theta Lambda Xi Sigma Phi Psi Omega'.split(' ');
const symTex = n => GREEK.includes(n) ? '\\' + n : n.replace(/_(\w+)/, '_{$1}');
const symHtml = n => {
  const G = { alpha:'α',beta:'β',gamma:'γ',delta:'δ',epsilon:'ϵ',varepsilon:'ε',zeta:'ζ',eta:'η',theta:'θ',vartheta:'ϑ',iota:'ι',kappa:'κ',lambda:'λ',mu:'μ',nu:'ν',xi:'ξ',rho:'ρ',sigma:'σ',tau:'τ',upsilon:'υ',phi:'ϕ',varphi:'φ',chi:'χ',psi:'ψ',omega:'ω',Gamma:'Γ',Delta:'Δ',Theta:'Θ',Lambda:'Λ',Xi:'Ξ',Sigma:'Σ',Phi:'Φ',Psi:'Ψ',Omega:'Ω' };
  const m = n.match(/^([^_]+)(?:_(.+))?$/);
  return (G[m[1]] ?? m[1]) + (m[2] ? `<sub>${m[2]}</sub>` : '');
};
// a user symbol written like a function, e.g. μ(1−x²), means multiplication
const isUserSym = h => h.length === 1 || GREEK.includes(h) || h.includes('_');

const FN1 = { Sin:'Math.sin', Cos:'Math.cos', Tan:'Math.tan', Arcsin:'Math.asin', Arccos:'Math.acos', Arctan:'Math.atan',
  Sinh:'Math.sinh', Cosh:'Math.cosh', Tanh:'Math.tanh', Arsinh:'Math.asinh', Arcosh:'Math.acosh', Artanh:'Math.atanh',
  Exp:'Math.exp', Ln:'Math.log', Sqrt:'Math.sqrt', Abs:'Math.abs', Sign:'Math.sign', Floor:'Math.floor', Ceil:'Math.ceil', Round:'Math.round' };
const CONST = { Pi:'Math.PI', ExponentialE:'Math.E', Half:'0.5', PositiveInfinity:'Infinity', NegativeInfinity:'-Infinity', NaN:'NaN' };

function toJS(e, sym) {
  if (typeof e === 'number') return `(${e})`;
  if (typeof e === 'string') return CONST[e] ?? sym(e);
  if (!Array.isArray(e)) {
    if (e && 'num' in e) return `(${parseFloat(e.num)})`;
    if (e && 'sym' in e) return toJS(e.sym, sym);
    if (e && 'fn' in e) return toJS(e.fn, sym);
    throw new Error('cannot read expression');
  }
  const [h, ...args] = e;
  const A = args.map(a => toJS(a, sym));
  switch (h) {
    case 'Add': return `(${A.join('+')})`;
    case 'Subtract': return `(${A[0]}-${A[1]})`;
    case 'Multiply': return `(${A.join('*')})`;
    case 'Negate': return `(-${A[0]})`;
    case 'Divide': case 'Rational': return `(${A[0]}/${A[1]})`;
    case 'Power': return args[0] === 'ExponentialE' ? `Math.exp(${A[1]})` : `Math.pow(${A[0]},${A[1]})`;
    case 'Square': return `Math.pow(${A[0]},2)`;
    case 'Root': return `_root(${A[0]},${A[1]})`;
    case 'Log': return A.length > 1 ? `(Math.log(${A[0]})/Math.log(${A[1]}))` : `Math.log10(${A[0]})`;
    case 'Sec': return `(1/Math.cos(${A[0]}))`;
    case 'Csc': return `(1/Math.sin(${A[0]}))`;
    case 'Cot': return `(1/Math.tan(${A[0]}))`;
    case 'Max': return `Math.max(${A.join(',')})`;
    case 'Min': return `Math.min(${A.join(',')})`;
    case 'Delimiter': return A[0];
    case 'Error': throw new Error('incomplete expression');
    case 'Complex': throw new Error('i is read as the imaginary unit');
  }
  if (FN1[h]) return `${FN1[h]}(${A[0]})`;
  if (typeof h === 'string' && isUserSym(h)) return `(${sym(h)}*${A.join('*')})`;
  throw new Error(`unsupported: ${h}`);
}
const _root = (x, n) => (x < 0 && n % 2 === 1) ? -Math.pow(-x, 1 / n) : Math.pow(x, 1 / n);
// user symbols that a parse has read as functions, at any depth
function userHeads(e, out = new Set()) {
  if (e && !Array.isArray(e) && typeof e === 'object' && 'fn' in e) return userHeads(e.fn, out);
  if (!Array.isArray(e)) return [...out];
  if (typeof e[0] === 'string' && isUserSym(e[0]) && !FN1[e[0]]) out.add(e[0]);
  for (const a of e) userHeads(a, out);
  return [...out];
}

// The parsed tree written back as LaTeX, with nothing left implicit: every product gets a dot and every function its
// brackets, so that a misreading (s·i·n(r) for sin r, or a(x−b) as a function a) can be seen. It follows toJS case by case.
const TEX1 = { Sin:'\\sin', Cos:'\\cos', Tan:'\\tan', Arcsin:'\\arcsin', Arccos:'\\arccos', Arctan:'\\arctan',
  Sinh:'\\sinh', Cosh:'\\cosh', Tanh:'\\tanh', Sec:'\\sec', Csc:'\\csc', Cot:'\\cot', Exp:'\\exp', Ln:'\\ln', Log:'\\log',
  Max:'\\max', Min:'\\min' };
const TEXC = { Pi:'\\pi', ExponentialE:'e', Half:'\\frac{1}{2}', PositiveInfinity:'\\infty', NegativeInfinity:'-\\infty', NaN:'\\mathrm{NaN}',
  ImaginaryUnit:'\\mathrm{i}' };
const texName = n => /^[a-zA-Z]$/.test(n) || GREEK.includes(n) || /^[^_]+_\w+$/.test(n) ? symTex(n) : `\\mathrm{${n.replace(/_/g, '\\_')}}`;
const par = t => `\\left(${t}\\right)`;
function toTex(e) {
  if (typeof e === 'number') return String(e);
  if (typeof e === 'string') return TEXC[e] ?? texName(e);
  if (!Array.isArray(e)) {
    if (e && 'num' in e) return String(e.num);
    if (e && 'sym' in e) return toTex(e.sym);
    if (e && 'fn' in e) return toTex(e.fn);
    return '\\mathord{?}';
  }
  const [h, ...args] = e;
  const head = a => Array.isArray(a) ? a[0] : null;
  const neg = a => (typeof a === 'number' && a < 0) || head(a) === 'Negate' || a === 'NegativeInfinity'
    || (head(a) === 'Multiply' && neg(a[1]));
  const sum = a => ['Add', 'Subtract'].includes(head(a));
  const T = a => toTex(a);
  const term = a => sum(a) || neg(a) ? par(T(a)) : T(a);                 // inside a product
  const atom = a => (typeof a === 'string') || (typeof a === 'number' && a >= 0) ? T(a) : par(T(a));
  switch (h) {
    case 'Add': return args.map(T).map((t, i) => i && !t.startsWith('-') ? '+' + t : t).join('');
    case 'Subtract': return `${T(args[0])}-${sum(args[1]) || neg(args[1]) ? par(T(args[1])) : T(args[1])}`;
    case 'Multiply': return args.map((a, i) => i ? term(a) : sum(a) ? par(T(a)) : T(a)).join('\\cdot ');
    case 'Negate': return `-${sum(args[0]) || neg(args[0]) ? par(T(args[0])) : T(args[0])}`;
    case 'Divide': case 'Rational': return `\\frac{${T(args[0])}}{${T(args[1])}}`;
    case 'Power': return `${atom(args[0])}^{${T(args[1])}}`;
    case 'Square': return `${atom(args[0])}^{2}`;
    case 'Sqrt': return `\\sqrt{${T(args[0])}}`;
    case 'Root': return `\\sqrt[${T(args[1])}]{${T(args[0])}}`;
    case 'Abs': return `\\left|${T(args[0])}\\right|`;
    case 'Complex': return args[0] === 0 && args[1] === 1 ? '\\mathrm{i}' : par(`${T(args[0])}+${T(args[1])}\\mathrm{i}`);
    case 'Delimiter': return T(args[0]);
    case 'Error': return '\\mathord{?}';
  }
  const A = par(args.map(T).join(','));
  if (h === 'Log' && args.length > 1) return `\\log_{${T(args[1])}}${par(T(args[0]))}`;
  if (TEX1[h]) return TEX1[h] + A;
  if (typeof h === 'string' && isUserSym(h) && !FN1[h]) return `${texName(h)}\\cdot ${args.map(a => par(T(a))).join('\\cdot ')}`;
  return `\\operatorname{${String(h).toLowerCase()}}${A}`;
}

const FN_NAMES = 'arcsin|arccos|arctan|sinh|cosh|tanh|sin|cos|tan|sec|csc|cot|exp|ln|log';   // longer names first

function compileLatex(latex, vars) {
  // MathLive turns a typed "sin" into \sin, but not when it comes from the virtual keyboard or a paste; bare letters
  // would parse as the product s·i·n with i the imaginary unit. Read a spelled-out function name as the function.
  const rhs = latex.split('=').pop().trim()
    .replace(new RegExp(`\\\\(?:mathrm|operatorname)\\{(${FN_NAMES})\\}`, 'g'), '\\$1 ')
    .replace(new RegExp(`(?<!\\\\[a-zA-Z]*)(${FN_NAMES})`, 'g'), '\\$1 ');
  if (!rhs) return null;
  // CE infers and remembers symbol types (x(a−y) would make x a function), so isolate each parse
  const parse = names => {
    ce.pushScope();
    try {
      for (const v of names) ce.declare(v, 'real');
      const p = ce.parse(rhs);
      return { valid: p.isValid, json: p.json };
    } finally { ce.popScope(); }
  };
  // A parameter CE took for a function is a number too, and that changes the parse: as a function, a(x−b)² is the same
  // tree as (a(x−b))², so it cannot be repaired afterwards. Parse again knowing it is a number, as a variable is.
  let parsed = parse(vars);
  const heads = userHeads(parsed.json).filter(h => !vars.includes(h));
  if (heads.length) parsed = parse([...vars, ...heads]);
  const ex = parsed.json;
  let tex = '';
  if (parsed.valid) try { tex = toTex(ex); } catch { /* a tree too odd to write down gets no reading */ }
  const fail = msg => Object.assign(new Error(msg), { tex });
  if (!parsed.valid) throw fail('incomplete expression');
  const params = new Set();
  const sym = n => {
    if (n === vars[0]) return 'x';
    if (n === vars[1]) return 'y';
    params.add(n);
    return `P[${JSON.stringify(n)}]`;
  };
  let code;
  try { code = toJS(ex, sym); } catch (e) { throw fail(e.message); }
  const fn = new Function('_root', `return (x,y,P) => ${code};`)(_root);
  let poly = null, polyErr = null;
  try { poly = collect(polyOf(ex, vars)); }
  catch (e) { if (!(e instanceof NotPoly)) throw e; polyErr = e.message; }
  return { fn, params: [...params], poly, polyErr, json: ex, tex };
}

// ---------- polynomial form, for the mass-action reaction network ----------
// a monomial is n · Π factor^pow · x^a · y^b, where factors are variable-free (parameters, or opaque subexpressions)

class NotPoly extends Error {}
const hasVar = (e, vars) => typeof e === 'string' ? vars.includes(e)
  : Array.isArray(e) ? e.some((a, i) => (i > 0 || typeof a === 'string') && hasVar(a, vars)) : false;
const numVal = e => typeof e === 'number' ? e
  : e && !Array.isArray(e) && typeof e === 'object' && 'num' in e ? parseFloat(e.num)
  : Array.isArray(e) && e[0] === 'Rational' ? numVal(e[1]) / numVal(e[2])
  : Array.isArray(e) && e[0] === 'Negate' ? -numVal(e[1]) : NaN;
const mono = (n, a = 0, b = 0, f = {}) => [{ n, a, b, f }];
const scale = (P, k) => P.map(m => ({ ...m, n: m.n * k }));
function mul(P, Q) {
  const out = [];
  for (const p of P) for (const q of Q) {
    const f = { ...p.f };
    for (const [k, w] of Object.entries(q.f)) { f[k] = (f[k] || 0) + w; if (!f[k]) delete f[k]; }
    out.push({ n: p.n * q.n, a: p.a + q.a, b: p.b + q.b, f });
  }
  return out;
}
const fkey = f => Object.keys(f).sort().map(k => `${k}^${f[k]}`).join('*');
function collect(P) {
  const m = new Map();
  for (const t of P) {
    const k = `${t.a}|${t.b}|${fkey(t.f)}`;
    if (m.has(k)) m.get(k).n += t.n; else m.set(k, { ...t, key: fkey(t.f) });
  }
  return [...m.values()].filter(t => Math.abs(t.n) > 1e-12);
}
function inv(e, vars) {
  const v = numVal(e);
  if (isFinite(v)) return mono(1 / v);
  if (Array.isArray(e) && e[0] === 'Multiply') return e.slice(1).map(a => inv(a, vars)).reduce(mul);
  if (Array.isArray(e) && e[0] === 'Power' && typeof e[1] === 'string' && isFinite(numVal(e[2]))) return mono(1, 0, 0, { [JSON.stringify(e[1])]: -numVal(e[2]) });
  return mono(1, 0, 0, { [JSON.stringify(e)]: -1 });
}
function polyOf(e, vars) {
  const v = numVal(e);
  if (isFinite(v)) return mono(v);
  if (typeof e === 'string') {
    if (e === vars[0]) return mono(1, 1, 0);
    if (e === vars[1]) return mono(1, 0, 1);
    if (e === 'Pi') return mono(Math.PI);
    if (e === 'ExponentialE') return mono(Math.E);
    return mono(1, 0, 0, { [JSON.stringify(e)]: 1 });
  }
  if (!Array.isArray(e)) throw new NotPoly('unreadable expression');
  const [h, ...A] = e;
  switch (h) {
    case 'Add': return A.flatMap(a => polyOf(a, vars));
    case 'Subtract': return [...polyOf(A[0], vars), ...scale(polyOf(A[1], vars), -1)];
    case 'Negate': return scale(polyOf(A[0], vars), -1);
    case 'Multiply': return A.map(a => polyOf(a, vars)).reduce(mul);
    case 'Delimiter': return polyOf(A[0], vars);
    case 'Divide': if (!hasVar(A[1], vars)) return mul(polyOf(A[0], vars), inv(A[1], vars)); break;
    case 'Power': {
      const p = numVal(A[1]);
      if (hasVar(A[0], vars)) {
        if (Number.isInteger(p) && p >= 0 && p <= 12) { let r = mono(1); const base = polyOf(A[0], vars); for (let k = 0; k < p; k++) r = mul(r, base); return r; }
        throw new NotPoly(p < 0 ? 'a variable appears in a denominator' : 'a variable has a non-integer power');
      }
      if (typeof A[0] === 'string' && !CONST[A[0]] && isFinite(p)) return mono(1, 0, 0, { [JSON.stringify(A[0])]: p });
      break;
    }
  }
  if (typeof h === 'string' && isUserSym(h) && !FN1[h]) return [polyOf(h, vars), ...A.map(a => polyOf(a, vars))].reduce(mul);
  if (!hasVar(e, vars)) return mono(1, 0, 0, { [JSON.stringify(e)]: 1 });
  throw new NotPoly(h === 'Divide' ? 'a variable appears in a denominator' : `${h} of a variable is not polynomial`);
}

const factorFns = {}, factorTexs = {};
const factorVal = k => (factorFns[k] ??= new Function('_root', `return P => ${toJS(JSON.parse(k), n => `P[${JSON.stringify(n)}]`)};`)(_root))(P);
function factorTex(k) {
  if (factorTexs[k]) return factorTexs[k];
  const j = JSON.parse(k);
  let t;
  if (typeof j === 'string') t = symTex(j);
  else { ce.pushScope(); try { t = ce.box(j).latex; } finally { ce.popScope(); } if (/[+\-]/.test(t.replace(/^-/, ''))) t = `\\left(${t}\\right)`; }
  return (factorTexs[k] = t);
}

// ṙ, θ̇ → ẋ = ṙ cos θ − r θ̇ sin θ, ẏ = ṙ sin θ + r θ̇ cos θ
const polarCart = (R, T) => [
  (x, y, P) => { const r = Math.hypot(x, y), t = Math.atan2(y, x); return R(r, t, P) * Math.cos(t) - r * T(r, t, P) * Math.sin(t); },
  (x, y, P) => { const r = Math.hypot(x, y), t = Math.atan2(y, x); return R(r, t, P) * Math.sin(t) + r * T(r, t, P) * Math.cos(t); },
];
const polarScalar = E => (x, y, P) => E(Math.hypot(x, y), Math.atan2(y, x), P);

// a system from right-hand sides compiled by compileLatex (E may be null); polar ones become ẋ, ẏ
function buildModel(f, g, E, vars, polar) {
  const used = new Set([...f.params, ...g.params, ...(E ? E.params : [])]);
  const m = { f: f.fn, g: g.fn, E: E ? E.fn : null, used: [...used], vars,
    polyF: f.poly, polyG: g.poly, crnErr: f.polyErr || g.polyErr, jsonF: f.json, jsonG: g.json, jsonE: E ? E.json : null };
  if (polar) {
    [m.f, m.g] = polarCart(f.fn, g.fn);
    m.polar = true; m.R = f.fn; m.T = g.fn;
    if (m.E) m.E = polarScalar(m.E);
  }
  return m;
}

// ---------- numerics ----------

const fx = (x, y) => model.f(x, y, P);
const gy = (x, y) => model.g(x, y, P);

const jacStep = (x, y) => 1e-6 * (1 + Math.abs(x) + Math.abs(y));
const jacAt = (x, y, h) => [
  (fx(x + h, y) - fx(x - h, y)) / (2 * h), (fx(x, y + h) - fx(x, y - h)) / (2 * h),
  (gy(x + h, y) - gy(x - h, y)) / (2 * h), (gy(x, y + h) - gy(x, y - h)) / (2 * h),
];
const jac = (x, y) => jacAt(x, y, jacStep(x, y));

// A Newton step from (x, y). Where J is exactly singular there is no inverse, so take the regularized least-squares
// step instead. NaN if J vanishes altogether.
function newtonStep(F, G, [a, b, c, d]) {
  const det = a * d - b * c, sq = a * a + b * b + c * c + d * d;
  if (Math.abs(det) > 1e-300) return [(d * F - b * G) / det, (-c * F + a * G) / det];
  const eps = 1e-12 * sq, A = a * a + c * c + eps, B = a * b + c * d, D = b * b + d * d + eps, r = a * F + c * G, t = b * F + d * G, D2 = A * D - B * B;
  return [(D * r - B * t) / D2, (-B * r + A * t) / D2];
}

function findFixedPoints(b, n = 18, extraSeeds = []) {
  const span = Math.max(b.x1 - b.x0, b.y1 - b.y0);
  const pad = 0.25 * span, found = [];
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  // seeds: nullcline crossings first, then a jittered grid (a regular one can sit exactly on singular lines of J), nearest to the centre first
  const seeds = extraSeeds.slice();
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) seeds.push([
    b.x0 - pad + (b.x1 - b.x0 + 2 * pad) * (i + 0.5 + 0.1 * Math.sin(1.7 * j)) / (n + 1),
    b.y0 - pad + (b.y1 - b.y0 + 2 * pad) * (j + 0.5 + 0.1 * Math.cos(2.3 * i)) / (n + 1)]);
  seeds.sort((p, q) => Math.hypot(p[0] - cx, p[1] - cy) - Math.hypot(q[0] - cx, q[1] - cy));
  // what "small" means for this field here: the median over the seeds, since a pole in view would swamp a maximum
  const mags = seeds.map(([x, y]) => Math.hypot(fx(x, y), gy(x, y))).filter(isFinite).sort((p, q) => p - q);
  const fs = mags.length ? mags[mags.length >> 1] : 0;
  for (const seed of seeds) {
    if (found.length >= 200) break;
    let [x, y] = seed;
    let F0 = fx(x, y), G0 = gy(x, y), r0 = Math.hypot(F0, G0), ok = false, last = Infinity, prev = 0, hs = Infinity;
    const steps = [];
    // run to the step floor rather than a residual: at a degenerate root the residual is ~x², so stopping at 1e-12 leaves x ≈ 1e-6 and a fake Δ
    for (let it = 0; it < 80 && isFinite(r0); it++) {
      if (r0 === 0) { ok = true; last = 0; break; }
      // A slope measured over h says nothing about a root nearer than h (x³ at x ≪ h reads as slope h², so the step
      // looks tiny and the run looks finished): whenever the step comes out below h, measure again over that step.
      const h0 = jacStep(x, y), hMin = 1e-8 * h0;
      let h = Math.min(h0, hs), J = jacAt(x, y, h), [dx, dy] = newtonStep(F0, G0, J), len = Math.hypot(dx, dy);
      while (len < h && h > hMin) {
        h = Math.max(len, hMin);
        const J2 = jacAt(x, y, h), [dx2, dy2] = newtonStep(F0, G0, J2), len2 = Math.hypot(dx2, dy2);
        if (!isFinite(len2)) break;
        const same = Math.abs(len2 - len) < 0.5 * len;
        J = J2; dx = dx2; dy = dy2; len = len2;
        if (same) break;
      }
      if (!isFinite(len)) break;
      // the residual cannot see below rounding in x, y: from there on the Newton step is the better judge
      const noise = 8 * Number.EPSILON * (Math.abs(x) + Math.abs(y)) * (Math.abs(J[0]) + Math.abs(J[1]) + Math.abs(J[2]) + Math.abs(J[3]));
      let lam = 1, nx, ny, F1, G1, r1, better = false;
      for (let k = 0; k < 8 && !better; k++) {
        lam = 1 / 2 ** k;
        nx = x - lam * dx; ny = y - lam * dy; F1 = fx(nx, ny); G1 = gy(nx, ny); r1 = Math.hypot(F1, G1);
        better = r1 < r0 || (k === 0 && r0 <= noise);
      }
      if (!better) {
        // no progress: at a corner the slope over h is wrong in a way no step can show, so try finer before giving up
        if (h > hMin) { hs = h * 1e-3; prev = 0; continue; }
        ok = r0 <= noise + 1e-14 * fs; last = len;
        break;
      }
      // Newton only creeps in on a root of multiplicity m: its steps shrink by (m−1)/m, and a step m times as long lands on it
      const ratio = prev ? len / prev : 0;
      if (ratio > 0.4 && ratio < 0.99) {
        const m = Math.round(1 / (1 - ratio)), X = x - m * dx, Y = y - m * dy, Fm = fx(X, Y), Gm = gy(X, Y), rm = Math.hypot(Fm, Gm);
        if (rm < r1 || rm <= noise) { nx = X; ny = Y; F1 = Fm; G1 = Gm; r1 = rm; lam = m; }
      }
      prev = lam === 1 ? len : 0;
      last = len;
      steps.push(len);
      x = nx; y = ny; F0 = F1; G0 = G1; r0 = r1;
      if (lam <= 1 && len < 1e-13 * (1 + Math.abs(x) + Math.abs(y))) { ok = r0 <= noise + 1e-8 * fs; break; }
    }
    // Out of iterations: a small residual alone proves nothing (e^(−x) has one far out and no root), the steps must be dying too
    if (!ok && isFinite(r0) && r0 <= 1e-12 * fs && steps.length > 10 && steps[steps.length - 1] < 0.5 * steps[steps.length - 11]) ok = true;
    if (!ok || !isFinite(x) || !isFinite(y)) continue;
    if (x < b.x0 - pad || x > b.x1 + pad || y < b.y0 - pad || y > b.y1 + pad) continue;
    // Where a run stopped is only known to about its last step, and Newton from elsewhere stops elsewhere: one root, not two
    const u = Math.min(last, 1e-3 * span);
    const same = found.find(p => Math.hypot(p.x - x, p.y - y) < Math.max(1e-5 * span, 30 * Math.max(u, p.u)));
    if (!same) found.push({ x, y, u, r: r0, inView: x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 });
    else if (r0 < same.r) Object.assign(same, { x, y, u, r: r0, inView: x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 });
  }
  const fps = mergeUnresolved(found.map(classify), span);
  if (model.polar) for (const p of fps) if (Math.hypot(p.x, p.y) < 1e-6 * span) polarOrigin(p, span);
  checkIndices(fps, span);
  return fps;
}

// How far from p the field cannot be told from zero: walk out along each direction until the residual rises clear of
// rounding. At a root flat in one direction (u³, −w turned by an angle) Newton from different seeds really does stop in
// different places inside this zone. Infinity if it does not rise across much of the window, as on a curve of equilibria.
function blindRadius(p, span) {
  const [a, b, c, d] = p.J, sc = Math.abs(a) + Math.abs(b) + Math.abs(c) + Math.abs(d);
  const row = Math.hypot(a, b) >= Math.hypot(c, d) ? [a, b] : [c, d], n = Math.hypot(...row);
  const dirs = n > 0 ? [[-row[1] / n, row[0] / n]] : [[1, 0], [0, 1]];   // along the null direction; if J = 0, every way
  const thr = q => 16 * Number.EPSILON * (Math.abs(p.x) + Math.abs(p.y) + q) * sc + 4 * Math.hypot(fx(p.x, p.y), gy(p.x, p.y));
  let out = 0;
  for (const [ex, ey] of dirs) {
    let q = 1e-15 * (1 + Math.abs(p.x) + Math.abs(p.y));
    while (q < 0.3 * span) {
      const t = thr(q), up = Math.hypot(fx(p.x + q * ex, p.y + q * ey), gy(p.x + q * ex, p.y + q * ey)), dn = Math.hypot(fx(p.x - q * ex, p.y - q * ey), gy(p.x - q * ex, p.y - q * ey));
      if (up > t && dn > t) break;
      q *= 2;
    }
    if (q >= 0.3 * span) return Infinity;
    out = Math.max(out, q);
  }
  return out;
}

// Degenerate points inside one another's blind zone, or under one pixel at any usual window size, are one point, at
// their mean. Nothing a linearization can say tells them apart, and two real ones that close look like one at this zoom.
function mergeUnresolved(fps, span) {
  const degen = fps.filter(p => p.stab === 'degen');
  if (degen.length < 2) return fps;
  const zone = new Map(degen.map(p => [p, blindRadius(p, span)])), gone = new Set(), out = [];
  for (const p of fps) {
    if (gone.has(p)) continue;
    if (p.stab !== 'degen' || zone.get(p) === Infinity) { out.push(p); continue; }
    const group = degen.filter(q => !gone.has(q) && zone.get(q) !== Infinity && Math.hypot(q.x - p.x, q.y - p.y) < Math.max(1e-3 * span, 2 * zone.get(p), 2 * zone.get(q)));
    if (group.length < 2) { out.push(p); continue; }
    group.forEach(q => gone.add(q));
    const x = group.reduce((t, q) => t + q.x, 0) / group.length, y = group.reduce((t, q) => t + q.y, 0) / group.length;
    out.push({ ...classify({ x, y, inView: group.some(q => q.inView) }), u: Math.max(...group.map(q => q.u ?? 0)) });
  }
  return out;
}

// The check that does not go through the Jacobian. A node, spiral or center has index +1 and a saddle −1, so count the
// field's turns on a small circle round each point: a label that disagrees is demoted, and a degenerate point gets
// the one thing that can be said about it without a linearization.
function checkIndices(fps, span) {
  for (const p of fps) {
    let near = Infinity;
    for (const q of fps) if (q !== p) near = Math.min(near, Math.hypot(q.x - p.x, q.y - p.y));
    const w = windingOn(p.x, p.y, Math.min(1e-3 * span, 0.4 * near), 48);
    p.index = w.fail ? null : w.index;
    if (p.index === null) continue;
    const claim = p.stab === 'saddle' ? -1 : p.stab === 'degen' ? null : 1;
    if (claim !== null && claim !== p.index) {
      p.note = `the Jacobian looks like a ${p.type}, but that has index ${fmtIndex(claim)}`;
      p.type = 'degenerate'; p.stab = 'degen';
    }
    if (p.stab === 'degen') p.note = `${p.note}; index ${fmtIndex(p.index)} on a small circle`;
  }
}

// a polar system whose θ̇ depends on θ is not C¹ at the origin, so the Jacobian there means nothing;
// the sign of ṙ on a small circle still says whether the origin attracts or repels
function polarOrigin(p, span) {
  const r = 1e-3 * span, R = model.R, T = model.T;
  let tMin = Infinity, tMax = -Infinity, rMin = Infinity, rMax = -Infinity;
  for (let q = 0; q < 64; q++) {
    const th = q * Math.PI / 32, tv = T(r, th, P), rv = R(r, th, P);
    tMin = Math.min(tMin, tv); tMax = Math.max(tMax, tv); rMin = Math.min(rMin, rv); rMax = Math.max(rMax, rv);
  }
  if (!isFinite(tMin) || !isFinite(tMax) || tMax - tMin <= 1e-9 * (1 + Math.abs(tMax))) return;
  p.tau = p.det = p.disc = NaN; p.eig = null; p.vecs = null;
  if (rMin > 0) { p.type = 'repeller (non-smooth)'; p.stab = 'unstable'; }
  else if (rMax < 0) { p.type = 'attractor (non-smooth)'; p.stab = 'stable'; }
  else { p.type = 'degenerate'; p.stab = 'degen'; }
  p.note = 'θ̇ depends on θ: the field is not C¹ at the origin, so there is no linearization; classified by the sign of ṙ near r = 0';
}

// how far the numbers in J can be trusted: the same derivative at other steps (truncation and rounding), and at where
// Newton would go next. At a true simple root that next point is the same point; at a multiple root J ~ x^(m−1) changes
// by at least half, so J is known to be nothing but "small".
function jacError(x, y, F, G, J) {
  const h = jacStep(x, y), e = [0, 0, 0, 0];
  const [dx, dy] = newtonStep(F, G, J);
  if (!isFinite(dx) || !isFinite(dy)) return J.map(() => Infinity);
  const others = [jacAt(x, y, 2 * h), jacAt(x, y, 10 * h)];
  const moved = jacAt(x - dx, y - dy, h);
  for (let k = 0; k < 4; k++) {
    e[k] = Math.max(Math.abs(J[k] - others[0][k]), Math.abs(J[k] - others[1][k])) + Math.abs(J[k] - moved[k]);
    if (!isFinite(e[k])) e[k] = Infinity;
  }
  return e;
}

// a corner in the field: one-sided slopes that differ by the same amount at any step, where for a smooth field the
// difference shrinks with the step
function hasKink(x, y, sc) {
  const jump = h => {
    const f0 = fx(x, y), g0 = gy(x, y);
    return Math.max(
      Math.abs(fx(x + h, y) + fx(x - h, y) - 2 * f0), Math.abs(fx(x, y + h) + fx(x, y - h) - 2 * f0),
      Math.abs(gy(x + h, y) + gy(x - h, y) - 2 * g0), Math.abs(gy(x, y + h) + gy(x, y - h) - 2 * g0)) / h;
  };
  const h = jacStep(x, y), j1 = jump(h);
  return j1 > 1e-3 * sc && jump(10 * h) < 3 * j1;
}

// How sure a sign must be: its size against the propagated error in J, with a safety factor (a multiple root has
// error ≥ half the value), and rounding of the arithmetic itself as a floor.
const SURE = 8;

function classify({ x, y, inView = true }) {
  const F = fx(x, y), G = gy(x, y);
  let J = jac(x, y), [a, b, c, d] = J;
  const err = jacError(x, y, F, G, J), [ea, eb, ec, ed] = err;
  const sc = Math.abs(a) + Math.abs(b) + Math.abs(c) + Math.abs(d);
  let tau = a + d, det = a * d - b * c, disc = tau * tau - 4 * det;
  const eTau = ea + ed;
  const eDet = Math.abs(d) * ea + Math.abs(a) * ed + Math.abs(c) * eb + Math.abs(b) * ec + ea * ed + eb * ec;
  const eDisc = 2 * Math.abs(tau) * eTau + 4 * eDet;
  const p = { x, y, J, tau, det, disc, inView };
  const kink = sc > 0 && hasKink(x, y, sc);
  if (kink || !(sc > 0) || Math.abs(det) <= SURE * eDet + 1e-13 * sc * sc) {
    p.type = 'degenerate'; p.stab = 'degen';
    if (kink) p.note = 'a corner in the field: there is no linearization here';
    else {
      // what is left of J once its noise is taken out is all that can be said: most often J = 0, or one zero eigenvalue
      J = J.map((v, k) => Math.abs(v) <= SURE * err[k] ? 0 : v);
      [a, b, c, d] = J;
      p.J = J; tau = p.tau = a + d; det = p.det = a * d - b * c; disc = p.disc = tau * tau - 4 * det;
      p.note = J.every(v => v === 0) ? 'J = 0: linearization inconclusive' : 'Δ = 0: linearization inconclusive';
    }
  }
  else if (det < 0) { p.type = 'saddle'; p.stab = 'saddle'; }
  else if (Math.abs(tau) <= SURE * eTau + 1e-9 * sc) { p.type = 'linear center'; p.stab = 'center'; p.note = 'τ = 0: nonlinear terms decide'; tau = 0; disc = -4 * det; }
  else {
    const st = tau < 0 ? 'stable' : 'unstable';
    p.stab = st;
    p.type = Math.abs(disc) <= SURE * eDisc + 1e-9 * sc * sc ? `degenerate ${st} node` : disc > 0 ? `${st} node` : `${st} spiral`;
  }
  if (disc >= 0) {
    const s = Math.sqrt(disc);
    p.eig = [(tau - s) / 2, (tau + s) / 2];
    p.vecs = p.eig.map(l => {
      let v = Math.abs(b) > Math.abs(c) ? [b, l - a] : [l - d, c];
      if (Math.hypot(...v) < 1e-14) v = Math.abs(l - a) < 1e-12 ? [1, 0] : [0, 1];
      const n = Math.hypot(...v); return [v[0] / n, v[1] / n];
    });
  } else {
    const im = Math.sqrt(-disc) / 2;
    p.eig = [[tau / 2, -im], [tau / 2, im]];
  }
  return p;
}

// Dormand–Prince 5(4) with a cap on spatial step so curves stay smooth on screen
function integrateDP(x, y, dir, opt) {
  const { box, maxSteps, maxDist, tol, stopSpeed } = opt;
  const pts = [x, y], sx = x, sy = y;
  let h = 0.01, t = 0, left = false;
  // At a stable point the error test passes at any step, so h grows until the method itself is unstable and the
  // point jitters at the size of tol while t runs away. A point that has not left a ball of 50 tol in 200 steps
  // is at rest as far as this integrator can tell: stop, and drop the steps taken inside the ball.
  let ax = x, ay = y, an = 0;
  if (opt.times) opt.times.push(0);
  for (let n = 0, tries = 0; n < maxSteps && tries < maxSteps * 3; tries++) {
    if (Math.hypot(x - ax, y - ay) > 50 * tol) { ax = x; ay = y; an = n; }
    else if (n - an >= 200) { pts.length = 2 * (an + 2); if (opt.times) opt.times.length = an + 2; break; }
    const k1x = dir * fx(x, y), k1y = dir * gy(x, y), sp = Math.hypot(k1x, k1y);
    if (!(sp > stopSpeed)) break;
    h = Math.min(h, maxDist / sp);
    const k2x = dir * fx(x + h * k1x / 5, y + h * k1y / 5), k2y = dir * gy(x + h * k1x / 5, y + h * k1y / 5);
    const x3 = x + h * (3 * k1x + 9 * k2x) / 40, y3 = y + h * (3 * k1y + 9 * k2y) / 40;
    const k3x = dir * fx(x3, y3), k3y = dir * gy(x3, y3);
    const x4 = x + h * (44 / 45 * k1x - 56 / 15 * k2x + 32 / 9 * k3x), y4 = y + h * (44 / 45 * k1y - 56 / 15 * k2y + 32 / 9 * k3y);
    const k4x = dir * fx(x4, y4), k4y = dir * gy(x4, y4);
    const x5 = x + h * (19372 / 6561 * k1x - 25360 / 2187 * k2x + 64448 / 6561 * k3x - 212 / 729 * k4x);
    const y5 = y + h * (19372 / 6561 * k1y - 25360 / 2187 * k2y + 64448 / 6561 * k3y - 212 / 729 * k4y);
    const k5x = dir * fx(x5, y5), k5y = dir * gy(x5, y5);
    const x6 = x + h * (9017 / 3168 * k1x - 355 / 33 * k2x + 46732 / 5247 * k3x + 49 / 176 * k4x - 5103 / 18656 * k5x);
    const y6 = y + h * (9017 / 3168 * k1y - 355 / 33 * k2y + 46732 / 5247 * k3y + 49 / 176 * k4y - 5103 / 18656 * k5y);
    const k6x = dir * fx(x6, y6), k6y = dir * gy(x6, y6);
    const nx = x + h * (35 / 384 * k1x + 500 / 1113 * k3x + 125 / 192 * k4x - 2187 / 6784 * k5x + 11 / 84 * k6x);
    const ny = y + h * (35 / 384 * k1y + 500 / 1113 * k3y + 125 / 192 * k4y - 2187 / 6784 * k5y + 11 / 84 * k6y);
    const k7x = dir * fx(nx, ny), k7y = dir * gy(nx, ny);
    const ex = h * (71 / 57600 * k1x - 71 / 16695 * k3x + 71 / 1920 * k4x - 17253 / 339200 * k5x + 22 / 525 * k6x - 1 / 40 * k7x);
    const ey = h * (71 / 57600 * k1y - 71 / 16695 * k3y + 71 / 1920 * k4y - 17253 / 339200 * k5y + 22 / 525 * k6y - 1 / 40 * k7y);
    const err = Math.hypot(ex, ey);
    if (!isFinite(err)) { h /= 4; if (h < 1e-12) break; continue; }
    if (err <= tol || h < 1e-10) {
      x = nx; y = ny; t += h; n++;
      pts.push(x, y);
      if (opt.times) opt.times.push(t);
      if (x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1) break;
      if (opt.stop && opt.stop(x, y, t)) break;
      if (!opt.noClose && closes(x, y, sx, sy, maxDist, () => left = true, left)) {
        pts.push(sx, sy);
        if (opt.times) opt.times.push(t + Math.hypot(x - sx, y - sy) / (Math.hypot(fx(x, y), gy(x, y)) || Infinity));
        break;
      }
    }
    h *= Math.min(5, Math.max(0.2, 0.9 * Math.pow(tol / (err || 1e-300), 0.2)));
  }
  return pts;
}

// implicit midpoint: symplectic, so orbits of Hamiltonian systems stay closed
function integrateIM(x, y, dir, opt) {
  const { box, maxSteps, maxDist, stopSpeed } = opt;
  const pts = [x, y], sx = x, sy = y;
  let left = false, t = 0;
  if (opt.times) opt.times.push(0);
  for (let n = 0; n < maxSteps; n++) {
    const F = fx(x, y), G = gy(x, y), sp = Math.hypot(F, G);
    if (!(sp > stopSpeed)) break;
    const J = jac(x, y), Jn = Math.abs(J[0]) + Math.abs(J[1]) + Math.abs(J[2]) + Math.abs(J[3]);
    const h = dir * Math.min(1, 0.25 / (Jn + 1e-12), Math.max(1e-5, maxDist / sp));
    let X = x + h * F, Y = y + h * G;
    for (let k = 0; k < 8; k++) {
      const mx = (x + X) / 2, my = (y + Y) / 2;
      X = x + h * fx(mx, my); Y = y + h * gy(mx, my);
    }
    if (!isFinite(X) || !isFinite(Y)) break;
    x = X; y = Y; t += Math.abs(h); pts.push(x, y);
    if (opt.times) opt.times.push(t);
    if (x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1) break;
    if (closes(x, y, sx, sy, maxDist, () => left = true, left)) {
      pts.push(sx, sy);
      if (opt.times) opt.times.push(t + Math.hypot(x - sx, y - sy) / (Math.hypot(fx(x, y), gy(x, y)) || Infinity));
      break;
    }
  }
  return pts;
}

// a trajectory for display in the window b, where one screen pixel is `px` world units.
// `closed`: orbits are known to be closed curves (Hamiltonian, or E conserved), so a returning trajectory is snapped
// shut; that is only honest for level sets, a slow spiral would be drawn as a closed loop.
// `symplectic`: the system is Hamiltonian, so use the implicit midpoint rule.
// `times`: an array that receives the elapsed time |t| of every point (one per x, y pair).
function trajectory(x, y, dir, maxSteps, b, px, { closed = false, symplectic = false, times = null } = {}) {
  const span = Math.max(b.x1 - b.x0, b.y1 - b.y0);
  const opt = {
    box: { x0: b.x0 - span, x1: b.x1 + span, y0: b.y0 - span, y1: b.y1 + span },
    maxSteps, maxDist: 2.5 * px, tol: 1e-6 * span, stopSpeed: 1e-7 * span, noClose: !closed, times,
  };
  return (symplectic ? integrateIM : integrateDP)(x, y, dir, opt);
}

function closes(x, y, sx, sy, maxDist, markLeft, left) {
  const d = Math.hypot(x - sx, y - sy);
  if (!left) { if (d > 6 * maxDist) markLeft(); return false; }
  return d < 0.8 * maxDist;
}

// ---------- grids & contours ----------

// nx × ny samples of fn over the window b (fn null: an empty grid to fill)
function sampleGrid(fn, b, nx, ny) {
  const xs = new Float64Array(nx), ys = new Float64Array(ny), v = new Float64Array(nx * ny);
  for (let i = 0; i < nx; i++) xs[i] = b.x0 + (b.x1 - b.x0) * i / (nx - 1);
  for (let j = 0; j < ny; j++) ys[j] = b.y0 + (b.y1 - b.y0) * j / (ny - 1);
  if (fn) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[j * nx + i] = fn(xs[i], ys[j]);
  return { nx, ny, xs, ys, v };
}

// marching squares; `fn` (optional) rejects false crossings at poles/discontinuities
function contour(G, level, fn) {
  const { nx, ny, xs, ys, v } = G, segs = [];
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = [v[j * nx + i] - level, v[j * nx + i + 1] - level, v[(j + 1) * nx + i + 1] - level, v[(j + 1) * nx + i] - level];
    if (!(isFinite(c[0]) && isFinite(c[1]) && isFinite(c[2]) && isFinite(c[3]))) continue;
    const s = c.map(q => q > 0);
    if (s[0] === s[1] && s[1] === s[2] && s[2] === s[3]) continue;
    const P4 = [[xs[i], ys[j]], [xs[i + 1], ys[j]], [xs[i + 1], ys[j + 1]], [xs[i], ys[j + 1]]];
    const pts = [];
    for (let e = 0; e < 4; e++) {
      const a = e, b = (e + 1) % 4;
      if (s[a] !== s[b]) {
        const t = c[a] / (c[a] - c[b]);
        pts[e] = [P4[a][0] + t * (P4[b][0] - P4[a][0]), P4[a][1] + t * (P4[b][1] - P4[a][1])];
      }
    }
    const e = pts.map((p, k) => p ? k : -1).filter(k => k >= 0);
    let pairs;
    if (e.length === 2) pairs = [[e[0], e[1]]];
    else {
      const center = (c[0] + c[1] + c[2] + c[3]) / 4 > 0;
      pairs = center === s[0] ? [[0, 1], [2, 3]] : [[3, 0], [1, 2]];
    }
    const mag = Math.max(...c.map(Math.abs));
    for (const [p, q] of pairs) {
      const A = pts[p], B = pts[q];
      if (fn) {
        const mid = fn((A[0] + B[0]) / 2, (A[1] + B[1]) / 2) - level;
        if (!(Math.abs(mid) <= 0.5 * mag)) continue;
      }
      segs.push(A[0], A[1], B[0], B[1]);
    }
  }
  return segs;
}

function interpGrid(G, x, y) {
  const { nx, ny, xs, ys, v } = G;
  const fi = (x - xs[0]) / (xs[nx - 1] - xs[0]) * (nx - 1), fj = (y - ys[0]) / (ys[ny - 1] - ys[0]) * (ny - 1);
  if (fi < 0 || fj < 0 || fi > nx - 1 || fj > ny - 1) return NaN;
  const i = Math.min(nx - 2, Math.floor(fi)), j = Math.min(ny - 2, Math.floor(fj)), a = fi - i, b = fj - j;
  return (1 - a) * (1 - b) * v[j * nx + i] + a * (1 - b) * v[j * nx + i + 1] + a * b * v[(j + 1) * nx + i + 1] + (1 - a) * b * v[(j + 1) * nx + i];
}

// intersections of two marching-squares segment sets built on the same grid (bucketed by cell)
function crossings(S1, S2, G) {
  const dx = G.xs[1] - G.xs[0], dy = G.ys[1] - G.ys[0], x0 = G.xs[0], y0 = G.ys[0];
  const key = (x, y) => Math.floor((x - x0) / dx) * 100003 + Math.floor((y - y0) / dy);
  const cells = new Map();
  for (let k = 0; k < S2.length; k += 4) {
    const kk = key((S2[k] + S2[k + 2]) / 2, (S2[k + 1] + S2[k + 3]) / 2);
    if (!cells.has(kk)) cells.set(kk, []);
    cells.get(kk).push(k);
  }
  const out = [];
  for (let k = 0; k < S1.length && out.length < 400; k += 4) {
    const list = cells.get(key((S1[k] + S1[k + 2]) / 2, (S1[k + 1] + S1[k + 3]) / 2));
    if (!list) continue;
    const ax = S1[k], ay = S1[k + 1], bx = S1[k + 2] - ax, by = S1[k + 3] - ay;
    for (const m of list) {
      const cx = S2[m], cy = S2[m + 1], ex = S2[m + 2] - cx, ey = S2[m + 3] - cy;
      const den = bx * ey - by * ex;
      if (Math.abs(den) < 1e-300) continue;
      const t = ((cx - ax) * ey - (cy - ay) * ex) / den, u = ((cx - ax) * by - (cy - ay) * bx) / den;
      if (t >= -0.05 && t <= 1.05 && u >= -0.05 && u <= 1.05) out.push([ax + t * bx, ay + t * by]);
    }
  }
  return out;
}

// H with ∂H/∂y = f, ∂H/∂x = −g, by trapezoid line integrals from the bottom-left corner
function hamiltonianGrid(G) {
  const { nx, ny, xs, ys, v } = G;
  const gRow = new Float64Array(nx);
  for (let i = 0; i < nx; i++) gRow[i] = gy(xs[i], ys[0]);
  for (let i = 1; i < nx; i++) v[i] = v[i - 1] - 0.5 * (xs[i] - xs[i - 1]) * (gRow[i - 1] + gRow[i]);
  for (let i = 0; i < nx; i++) {
    let prev = fx(xs[i], ys[0]);
    for (let j = 1; j < ny; j++) {
      const cur = fx(xs[i], ys[j]);
      v[j * nx + i] = v[(j - 1) * nx + i] + 0.5 * (ys[j] - ys[j - 1]) * (prev + cur);
      prev = cur;
    }
  }
  return G;
}

function samplePoints(b, n) {
  const out = [];
  let s = 12345;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < n; k++) out.push([b.x0 + (b.x1 - b.x0) * rnd(), b.y0 + (b.y1 - b.y0) * rnd()]);
  return out;
}

// div f as a closed form, differentiated by the Compute Engine; null when it cannot be formed. It depends on the
// expressions only, so it is kept per model: the Compute Engine can take a second over a long expression.
const divCache = new WeakMap();
function symbolicDiv() {
  if (!divCache.has(model)) divCache.set(model, symbolicDivOf());
  return divCache.get(model);
}
function symbolicDivOf() {
  const vars = model.vars;
  try {
    let d;
    ce.pushScope();
    try {
      for (const v of vars) ce.declare(v, 'real');
      const F = ce.box(model.jsonF), G = ce.box(model.jsonG);
      // polar: div = (1/r) ∂(r ṙ)/∂r + ∂θ̇/∂θ  (the angular velocity component is r θ̇)
      d = model.polar
        ? ce.box(['Add', ['Divide', ['D', ['Multiply', vars[0], F], vars[0]], vars[0]], ['D', G, vars[1]]])
        : ce.box(['Add', ['D', F, vars[0]], ['D', G, vars[1]]]);
      d = d.evaluate().simplify();
      if (!d.isValid) return null;
      d = d.json;
    } finally { ce.popScope(); }
    if (d === 0 || (d && d.num === '0')) return { zero: true };
    const code = toJS(d, n => n === vars[0] ? 'x' : n === vars[1] ? 'y' : `P[${JSON.stringify(n)}]`);
    let fn = new Function('_root', `return (x,y,P) => ${code};`)(_root);
    if (model.polar) { const f0 = fn; fn = (x, y, P) => f0(Math.hypot(x, y), Math.atan2(y, x), P); }
    return { zero: false, fn };
  } catch { return null; }
}

function detectStructure(b) {
  const pts = samplePoints(b, 300);
  let divMax = 0, scMax = 0, rY = 0, rX = 0, finite = 0;
  for (const [x, y] of pts) {
    const J = jac(x, y);
    if (!J.every(isFinite)) continue;
    finite++;
    divMax = Math.max(divMax, Math.abs(J[0] + J[3]));
    scMax = Math.max(scMax, Math.abs(J[0]) + Math.abs(J[1]) + Math.abs(J[2]) + Math.abs(J[3]));
    const f = fx(x, y), g = gy(x, y), m = Math.abs(f) + Math.abs(g) || 1;
    const a = (Math.abs(fx(x, -y) + f) + Math.abs(gy(x, -y) - g)) / m;
    const c = (Math.abs(fx(-x, y) - f) + Math.abs(gy(-x, y) + g)) / m;
    if (isFinite(a)) rY = Math.max(rY, a); else rY = Infinity;
    if (isFinite(c)) rX = Math.max(rX, c); else rX = Infinity;
  }
  // Hamiltonian ⇔ div f ≡ 0. Prefer the closed form: finite differences cannot tell weak damping from zero in a stiff system.
  const sd = symbolicDiv();
  let hamiltonian, divNote;
  if (sd && sd.zero) { hamiltonian = true; divNote = 'div f ≡ 0 identically'; }
  else if (sd) {
    let m = 0, cnt = 0;
    for (const [x, y] of pts) { const v = sd.fn(x, y, P); if (isFinite(v)) { m = Math.max(m, Math.abs(v)); cnt++; } }
    hamiltonian = cnt > 50 && m <= 1e-12 * (scMax + 1e-12);
    divNote = hamiltonian ? 'div f = 0 at these parameter values' : `max |div f| = ${fmt(m)} in view`;
  } else {
    hamiltonian = finite > 50 && divMax < 1e-8 * (scMax + 1e-12);
    divNote = hamiltonian ? '|div f| < 10⁻⁸ relative, by finite differences' : `max |div f| ≈ ${fmt(divMax)} in view (finite differences)`;
  }
  const res = { hamiltonian, divNote, revY: finite > 50 && rY < 1e-8, revX: finite > 50 && rX < 1e-8 };
  if (model.E) {
    const E = model.E;
    let worst = 0, pos = 0, neg = 0, n = 0;
    for (const [x, y] of pts) {
      const h = 1e-6 * (1 + Math.abs(x) + Math.abs(y));
      const Ex = (E(x + h, y, P) - E(x - h, y, P)) / (2 * h), Ey = (E(x, y + h, P) - E(x, y - h, P)) / (2 * h);
      const f = fx(x, y), g = gy(x, y), d = Ex * f + Ey * g;
      if (!isFinite(d)) continue;
      n++;
      const rel = Math.abs(d) / (Math.hypot(Ex, Ey) * Math.hypot(f, g) || 1);
      worst = Math.max(worst, rel);
      if (rel > 1e-5) { if (d > 0) pos++; else neg++; }
    }
    res.E = { conserved: n > 20 && worst < 1e-5, pos, neg, n };
  }
  return res;
}

// why a linear center is a true center, from the structure st found by detectStructure; null if nothing justifies it
function centerReason(p, st, b) {
  const rad = Math.min(b.x1 - b.x0, b.y1 - b.y0) / 2;
  if (st.hamiltonian) return 'Hamiltonian (div = 0)';
  if (st.revY && Math.abs(p.y) < 1e-6 * rad) return 'reversible, on symmetry line';
  if (st.revX && Math.abs(p.x) < 1e-6 * rad) return 'reversible, on symmetry line';
  if (st.E && st.E.conserved) {
    const E = model.E, h = 1e-4 * (1 + Math.abs(p.x) + Math.abs(p.y)), e0 = E(p.x, p.y, P);
    const exx = (E(p.x + h, p.y, P) - 2 * e0 + E(p.x - h, p.y, P)) / (h * h);
    const eyy = (E(p.x, p.y + h, P) - 2 * e0 + E(p.x, p.y - h, P)) / (h * h);
    const exy = (E(p.x + h, p.y + h, P) - E(p.x + h, p.y - h, P) - E(p.x - h, p.y + h, P) + E(p.x - h, p.y - h, P)) / (4 * h * h);
    if (exx * eyy - exy * exy > 1e-9 * (exx * exx + eyy * eyy)) return 'E conserved, local extremum';
  }
  return null;
}

// ---------- chapter 7: ruling out closed orbits (gradient systems, Dulac and Bendixson, Lyapunov functions) ----------
// Every claim here is "no closed orbit lies entirely in this window", or in the whole plane where that is proved. Each
// rests on a function being single-valued and C¹ where the orbit would be, so a pole, jump or seam found in the window
// blocks it. Closed forms come from the Compute Engine as div f does: "identically" means for every parameter value,
// "at these parameter values" that the closed form vanishes at the sliders' values; finite differences are the fallback.

const isZeroJson = j => j === 0 || (!!j && typeof j === 'object' && !Array.isArray(j) && 'num' in j && parseFloat(j.num) === 0);
const hasHead = (e, h) => Array.isArray(e) && (e[0] === h || e.some(a => hasHead(a, h)));

// a closed form built from the model's expressions by build() (MathJSON in the model's own variables), evaluated and
// simplified: { json, zero, latex }, or null when the Compute Engine cannot form it. It depends on the expressions only,
// not on parameter values, so it is kept per model (the Compute Engine can take a second over a long expression).
const ceCache = new WeakMap();
function ceClosed(build, names = []) {
  let expr;
  try { expr = build(); } catch { return null; }
  const key = JSON.stringify([expr, names]);
  if (!ceCache.has(model)) ceCache.set(model, new Map());
  const cache = ceCache.get(model);
  if (cache.has(key)) return cache.get(key);
  let out = null;
  try {
    ce.pushScope();
    try {
      for (const v of new Set([...model.vars, ...model.used, ...names])) ce.declare(v, 'real');
      const d = ce.box(expr).evaluate().simplify();
      if (d.isValid && !hasHead(d.json, 'D') && !hasHead(d.json, 'Integrate') && !hasHead(d.json, 'Error')) out = { json: d.json, zero: isZeroJson(d.json), latex: d.latex };
    } finally { ce.popScope(); }
  } catch { out = null; }
  cache.set(key, out);
  return out;
}

// MathJSON in the model's variables → (x, y, P) => number taking Cartesian x, y, also for a polar model; throws if unsupported
function closedFn(json) {
  const vars = model.vars;
  const code = toJS(json, n => n === vars[0] ? 'x' : n === vars[1] ? 'y' : `P[${JSON.stringify(n)}]`);
  const fn = new Function('_root', `return (x,y,P) => ${code};`)(_root);
  return model.polar ? (x, y, Q) => fn(Math.hypot(x, y), Math.atan2(y, x), Q) : fn;
}
// The magnitude of the terms a closed form is built from: |a| + |b| for a sum, products of magnitudes, and so on.
// Rounding in evaluating the form is a few ulps of this, however much the terms cancel. In the same coordinates as
// closedFn. Throws if unsupported, like closedFn.
function magJson(e) {
  if (!Array.isArray(e)) return ['Abs', e];
  const [h, ...A] = e;
  switch (h) {
    case 'Add': case 'Subtract': return ['Add', ...A.map(magJson)];
    case 'Negate': case 'Delimiter': return magJson(A[0]);
    case 'Multiply': return ['Multiply', ...A.map(magJson)];
    case 'Divide': case 'Rational': return ['Divide', magJson(A[0]), ['Abs', A[1]]];
    case 'Square': return ['Power', magJson(A[0]), 2];
    case 'Power': return isFinite(numVal(A[1])) ? ['Power', magJson(A[0]), A[1]] : ['Multiply', ['Abs', e], ['Add', 1, magJson(A[1])]];
    case 'Exp': return ['Multiply', ['Abs', e], ['Add', 1, magJson(A[0])]];
  }
  return A.length === 1 ? ['Add', ['Abs', e], magJson(A[0])] : ['Abs', e];
}
const ulpsOf = json => { try { const m = closedFn(magJson(json)); return (x, y) => 64 * Number.EPSILON * m(x, y, P); } catch { return () => 0; } };
const constOf = e => { try { return new Function('_root', 'P', `return ${toJS(e, n => `P[${JSON.stringify(n)}]`)};`)(_root, P); } catch { return NaN; } };

// An entire function of the variables (polynomials, sin, cos, exp, sinh, cosh, and sums, products and compositions of
// them, with variable-free parts finite at the current parameters) has no pole, jump or seam anywhere in the plane:
// nothing needs to be searched for, and a conclusion can hold in the whole plane.
const ENTIRE = new Set(['Sin', 'Cos', 'Exp', 'Sinh', 'Cosh']);
function entire(e, vars) {
  if (!hasVar(e, vars)) return isFinite(constOf(e));
  if (typeof e === 'string') return vars.includes(e);
  if (!Array.isArray(e)) return false;
  const [h, ...A] = e, all = () => A.every(a => entire(a, vars));
  switch (h) {
    case 'Add': case 'Subtract': case 'Multiply': case 'Negate': case 'Delimiter': case 'Square': return all();
    case 'Divide': case 'Rational': return !hasVar(A[1], vars) && all() && constOf(A[1]) !== 0;
    case 'Power': {
      if (A[0] === 'ExponentialE') return entire(A[1], vars);
      if (hasVar(A[0], vars)) { const p = numVal(A[1]); return Number.isInteger(p) && p >= 0 && entire(A[0], vars); }
      return constOf(A[0]) > 0 && entire(A[1], vars);
    }
  }
  if (ENTIRE.has(h)) return all();
  if (typeof h === 'string' && isUserSym(h) && !FN1[h]) return entire(h, vars) && all();
  return false;
}
const fieldEntire = () => !model.polar && entire(model.jsonF, model.vars) && entire(model.jsonG, model.vars);

// grid lines at offsets no simple number hits, so a singularity at 0, on an axis or at an integer never sits on a node
const SILVER = 0.3819660112501051, GOLDEN = 0.6180339887498949;
function jitterAxis(lo, hi, n, frac) {
  const h = (hi - lo) / n, out = [lo];
  for (let k = 0; lo + (frac + k) * h < hi; k++) out.push(lo + (frac + k) * h);
  out.push(hi);
  return out;
}

// How fn behaves along the segment A → B, given fa = fn(A), fb = fn(B): null where it is C¹ at every scale down to
// rounding, else { x, y, kind }. The departure from straightness d = |f(mid) − (f(a) + f(b))/2| is followed into whichever
// of the left, middle and right half-intervals has the largest (the middle one keeps a singularity that sits on a
// midpoint away from the ends). d shrinks like len² where f is C², like len at a corner, stays put at a jump, grows at a pole.
function edgeSingular(fn, ax, ay, bx, by, fa, fb) {
  const at = t => fn(ax + t * (bx - ax), ay + t * (by - ay)), where = t => ({ x: ax + t * (bx - ax), y: ay + t * (by - ay) });
  const L = Math.hypot(bx - ax, by - ay);
  const res = 1e3 * Number.EPSILON * (Math.abs(ax) + Math.abs(ay) + Math.abs(bx) + Math.abs(by) + L) / L;   // finest t that still moves the point
  let lo = 0, hi = 1, flo = fa, fhi = fb, fm = at(0.5);
  const top0 = Math.max(Math.abs(fa), Math.abs(fb)), dev = [];
  for (let k = 0; k < 64; k++) {
    const len = hi - lo, q1 = at(lo + len / 4), q3 = at(lo + 3 * len / 4);
    for (const [v, t] of [[fm, lo + len / 2], [q1, lo + len / 4], [q3, lo + 3 * len / 4]])
      if (!isFinite(v)) return { ...where(t), kind: Number.isNaN(v) ? 'undefined' : 'pole' };
    const d0 = Math.abs(fm - (flo + fhi) / 2);
    const parts = [[lo, lo + len / 2, flo, fm, q1], [lo + len / 4, lo + 3 * len / 4, q1, q3, fm], [lo + len / 2, hi, fm, fhi, q3]];
    let best = parts[0], dB = -1;
    for (const p of parts) { const d = Math.abs(p[4] - (p[2] + p[3]) / 2); if (d > dB) { dB = d; best = p; } }
    const noise = 64 * Number.EPSILON * Math.max(Math.abs(flo), Math.abs(fhi), Math.abs(fm), Math.abs(q1), Math.abs(q3));
    if (dB <= noise) return null;                          // straight to rounding: smooth at this scale
    if (k === 0 && dB < 0.3 * d0) return null;             // shrinking at the C² rate (a quarter per halving) from the start
    dev.push(dB);
    if (dev.length > 3 && dB < 0.03 * dev[dev.length - 4]) return null;   // 1/64 over three halvings: C²
    [lo, hi, flo, fhi, fm] = best;
    if (hi - lo < res) break;
  }
  const n = dev.length;
  if (n < 8) return null;                                  // too near rounding to judge
  const alpha = Math.log2(dev[n - 7] / dev[n - 1]) / 6;    // d ∝ len^alpha over the last six halvings
  const top = Math.max(Math.abs(flo), Math.abs(fhi), Math.abs(fm)), t = (lo + hi) / 2;
  if (alpha < 0.4) return { ...where(t), kind: top > 10 * top0 ? 'pole' : 'jump' };
  if (alpha < 1.6) return { ...where(t), kind: 'notC1' };
  return null;
}

// A pole at an isolated point need not come near any grid edge. Zoom on a local maximum of |f|: a smooth peak levels
// off, a pole keeps growing however far one zooms (a logarithmic one too, by a fixed amount per halving).
function zoomPeak(mag, cx, cy, h, b) {
  const scale0 = Math.abs(cx) + Math.abs(cy) + Math.max(b.x1 - b.x0, b.y1 - b.y0), hist = [];
  for (let k = 0; k < 48; k++) {
    let best = -Infinity, bx = cx, by = cy;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const x = Math.min(b.x1, Math.max(b.x0, cx + i * h / 2)), y = Math.min(b.y1, Math.max(b.y0, cy + j * h / 2)), v = mag(x, y);
      if (!isFinite(v)) return { x, y, kind: Number.isNaN(v) ? 'undefined' : 'pole' };
      if (v > best) { best = v; bx = x; by = y; }
    }
    hist.push(best); cx = bx; cy = by; h /= 2;
    if (h < 1e3 * Number.EPSILON * scale0) break;
  }
  const K = hist.length - 1;
  return K >= 12 && hist[K] - hist[K - 5] > 1e-6 * hist[K] ? { x: cx, y: cy, kind: 'pole' } : null;
}

// Where functions stop being C¹ in the window b. fns: [{ name, fn: (x, y) => number }]. Returns { points: [{ x, y, kind,
// of }], count } with kind 'undefined' (not a number), 'pole' (grows without bound), 'jump', or 'notC1' (continuous, but
// the slope is not: a corner, a cusp). Checked: every edge of a jittered n × n grid (edgeSingular), and the local maxima
// of |f| (zoomPeak). Not seen: a point where f is bounded but not differentiable (a cone), a pole too weak to make a
// peak against the rest of the field, a jump smaller than rounding.
export function singularities(fns, b, { n = 48, max = 12 } = {}) {
  const span = Math.max(b.x1 - b.x0, b.y1 - b.y0);
  const xs = jitterAxis(b.x0, b.x1, n, SILVER), ys = jitterAxis(b.y0, b.y1, n, GOLDEN), NX = xs.length, NY = ys.length;
  const points = [];
  let count = 0;
  const add = (p, of) => {
    count++;
    if (points.length < max && !points.some(q => q.kind === p.kind && q.of === of && Math.hypot(q.x - p.x, q.y - p.y) < 0.05 * span)) points.push({ ...p, of });
  };
  for (const { name, fn } of fns) {
    const v = new Float64Array(NX * NY);
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const val = v[j * NX + i] = fn(xs[i], ys[j]);
      if (!isFinite(val)) add({ x: xs[i], y: ys[j], kind: Number.isNaN(val) ? 'undefined' : 'pole' }, name);
    }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const a = v[j * NX + i];
      if (!isFinite(a)) continue;
      if (i + 1 < NX && isFinite(v[j * NX + i + 1])) { const s = edgeSingular(fn, xs[i], ys[j], xs[i + 1], ys[j], a, v[j * NX + i + 1]); if (s) add(s, name); }
      if (j + 1 < NY && isFinite(v[(j + 1) * NX + i])) { const s = edgeSingular(fn, xs[i], ys[j], xs[i], ys[j + 1], a, v[(j + 1) * NX + i]); if (s) add(s, name); }
    }
    const peaks = [];
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const m = Math.abs(v[j * NX + i]);
      if (!isFinite(m)) continue;
      let top = true, flat = true;
      for (let dj = -1; dj <= 1 && top; dj++) for (let di = -1; di <= 1; di++) {
        const I = i + di, J = j + dj;
        if ((!di && !dj) || I < 0 || J < 0 || I >= NX || J >= NY) continue;
        const q = Math.abs(v[J * NX + I]);
        if (q > m) { top = false; break; }
        if (q < m) flat = false;
      }
      if (top && !flat) peaks.push([m, xs[i], ys[j]]);
    }
    peaks.sort((p, q) => q[0] - p[0]);
    const h = 2 * Math.max((b.x1 - b.x0) / n, (b.y1 - b.y0) / n);
    for (const [, x, y] of peaks.slice(0, 24)) { const s = zoomPeak((X, Y) => Math.abs(fn(X, Y)), x, y, h, b); if (s) add(s, name); }
  }
  return { points, count };
}

// A polar model's x, y field at the origin is continuous and C¹ only if ṙ and θ̇ fit together there, which the grid
// cannot see: the trouble sits at one point, where |field| need not peak. (F(ρe) + F(−ρe) − 2F(0))/ρ shrinks with ρ for
// a C¹ field and does not at a corner or jump.
function polarOriginSingular(b) {
  if (!model.polar || !(b.x0 <= 0 && b.x1 >= 0 && b.y0 <= 0 && b.y1 >= 0)) return null;
  const span = Math.max(b.x1 - b.x0, b.y1 - b.y0), f0 = fx(0, 0), g0 = gy(0, 0);
  if (!isFinite(f0) || !isFinite(g0)) return { x: 0, y: 0, kind: 'undefined', of: 'field' };
  const q = [0, 0], rhos = [1e-4 * span, 1e-5 * span];
  for (let k = 0; k < 2; k++) for (let s = 0; s < 16; s++) {
    const t = s * Math.PI / 8 + 0.1, ex = rhos[k] * Math.cos(t), ey = rhos[k] * Math.sin(t);
    const v = Math.hypot(fx(ex, ey) + fx(-ex, -ey) - 2 * f0, gy(ex, ey) + gy(-ex, -ey) - 2 * g0) / rhos[k];
    if (!isFinite(v)) return { x: 0, y: 0, kind: 'undefined', of: 'field' };
    q[k] = Math.max(q[k], v);
  }
  const r1 = 1e-2 * span, ref = Math.hypot(fx(r1, 0) - f0, gy(r1, 0) - g0) / r1 + Math.hypot(fx(0, r1) - f0, gy(0, r1) - g0) / r1;
  return q[0] > 1e-6 * ref && q[1] > 0.3 * q[0] ? { x: 0, y: 0, kind: q[1] > 3 * q[0] ? 'jump' : 'notC1', of: 'field' } : null;
}

// the field's own singular points in the window (none if it is entire)
function fieldSingular(b) {
  if (fieldEntire()) return [];
  const out = singularities([{ name: 'f', fn: fx }, { name: 'g', fn: gy }], b).points, o = polarOriginSingular(b);
  if (o) out.unshift(o);
  return out;
}
const fmtPt = p => `(${fmt(p.x)}, ${fmt(p.y)})`;
const KIND = { pole: 'a pole', jump: 'a jump', notC1: 'a corner (not C¹)', undefined: 'no value' };
// f and g often share a singular point, and both read as "the field": each sentence once
const singText = s => {
  const t = [...new Set(s.map(p => `${p.of === 'f' || p.of === 'g' ? 'the field' : p.of} has ${KIND[p.kind]} near ${fmtPt(p)}`))];
  return t.slice(0, 2).join('; ') + (t.length > 2 ? ` (and ${t.length - 2} more such point${t.length > 3 ? 's' : ''})` : '');
};

// ±1 when the polynomial json (coefficients at the current parameters) is, term by term, c·x^(2i)·y^(2j) with every c of
// one sign: then that is its sign everywhere, and it vanishes at most on the axes (zero: where). strict: a nonzero
// constant term, so it never vanishes. null when it is not such a polynomial.
function polySign(json) {
  if (model.polar) return null;
  let poly;
  try { poly = collect(polyOf(json, model.vars)); } catch { return null; }
  let s = 0, strict = false, pureX = false, pureY = false;
  for (const m of poly) {
    const c = m.n * Object.entries(m.f).reduce((acc, [k, p]) => acc * Math.pow(factorVal(k), p), 1);
    if (!isFinite(c)) return null;
    if (c === 0) continue;
    if (m.a % 2 || m.b % 2 || (s && Math.sign(c) !== s)) return null;
    s = Math.sign(c);
    if (!m.a && !m.b) strict = true;
    if (m.a && !m.b) pureX = true;
    if (m.b && !m.a) pureY = true;
  }
  if (!s) return null;
  const [X, Y] = model.vars;
  return { sign: s, strict, zero: strict ? 'nowhere' : pureX && pureY ? 'the origin' : pureX ? `${X} = 0` : pureY ? `${Y} = 0` : 'the axes' };
}

// The sign of D over the window, cell by cell on a jittered n × n grid. zeroTol(x, y) is what counts as zero there:
// rounding in D (see ulpsOf), and the scale of what D measures. A cell is certain when its corners and centre share a sign and the least of them exceeds four times
// the centre's departure from the corners' mean (what a smooth D can do between samples); any other cell is searched
// for the opposite sign by zooming on the extreme of D. Returns { status, sign, touch, where }: status 'strict' (one
// sign, certain everywhere), 'weak' (one sign, but D comes down to 0 at the points in touch), 'mixed' (both signs, at
// where), 'zero' (D = 0 at every sample), 'zeroRegion' (D = 0 on a sizeable part), 'undefined' (D has no value at where).
function signScan(D, zeroTol, b, n = 64) {
  const xs = jitterAxis(b.x0, b.x1, n, SILVER), ys = jitterAxis(b.y0, b.y1, n, GOLDEN), NX = xs.length, NY = ys.length;
  const v = new Float64Array(NX * NY), c = new Float64Array((NX - 1) * (NY - 1)), span = Math.max(b.x1 - b.x0, b.y1 - b.y0);
  const cls = (val, x, y) => !isFinite(val) ? NaN : Math.abs(val) <= zeroTol(x, y) ? 0 : Math.sign(val);
  let pos = 0, neg = 0, zero = 0, total = 0;
  const bad = [], posAt = [], negAt = [];
  const tally = (val, x, y) => {
    const k = cls(val, x, y);
    total++;
    if (Number.isNaN(k)) { if (bad.length < 10) bad.push({ x, y }); }
    else if (k > 0) { pos++; if (posAt.length < 10) posAt.push({ x, y }); }
    else if (k < 0) { neg++; if (negAt.length < 10) negAt.push({ x, y }); }
    else zero++;
    return k;
  };
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) tally(v[j * NX + i] = D(xs[i], ys[j]), xs[i], ys[j]);
  for (let j = 0; j + 1 < NY; j++) for (let i = 0; i + 1 < NX; i++) {
    const x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2;
    tally(c[j * (NX - 1) + i] = D(x, y), x, y);
  }
  if (bad.length) return { status: 'undefined', sign: null, where: bad, touch: [] };
  if (!pos && !neg) return { status: 'zero', sign: 0, where: [], touch: [] };
  if (pos && neg) return { status: 'mixed', sign: 0, where: [...posAt.slice(0, 5), ...negAt.slice(0, 5)], pos: posAt, neg: negAt, touch: [] };
  const s = neg ? -1 : 1;
  if (zero > 0.02 * total) return { status: 'zeroRegion', sign: s, where: [], touch: [] };
  const touch = [];
  let searched = 0, unsearched = 0;
  for (let j = 0; j + 1 < NY; j++) for (let i = 0; i + 1 < NX; i++) {
    const q = [v[j * NX + i], v[j * NX + i + 1], v[(j + 1) * NX + i], v[(j + 1) * NX + i + 1]], m = c[j * (NX - 1) + i];
    const dev = Math.abs(m - (q[0] + q[1] + q[2] + q[3]) / 4), least = Math.min(...q.map(t => s * t), s * m);
    if (least > 4 * dev) continue;
    if (touch.some(p => p.x >= xs[i] - 1e-12 * span && p.x <= xs[i + 1] + 1e-12 * span && p.y >= ys[j] - 1e-12 * span && p.y <= ys[j + 1] + 1e-12 * span)) continue;
    if (++searched > 400) { unsearched++; continue; }
    // the most opposite value near this cell: zoom on the maximum of −s·D
    let cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2, hx = xs[i + 1] - xs[i], hy = ys[j + 1] - ys[j], best = -Infinity;
    for (let k = 0; k < 36; k++) {
      let bx = cx, by = cy;
      for (let a = -2; a <= 2; a++) for (let e = -2; e <= 2; e++) {
        const x = Math.min(b.x1, Math.max(b.x0, cx + a * hx / 4)), y = Math.min(b.y1, Math.max(b.y0, cy + e * hy / 4)), w = -s * D(x, y);
        if (!isFinite(w)) return { status: 'undefined', sign: null, where: [{ x, y }], touch: [] };
        if (w > best) { best = w; bx = x; by = y; }
      }
      cx = bx; cy = by; hx /= 2; hy /= 2;
    }
    const tol = zeroTol(cx, cy), cellSize = Math.max(...q.map(Math.abs), Math.abs(m));
    if (best > tol) return { status: 'mixed', sign: 0, where: [{ x: cx, y: cy }, ...(s < 0 ? negAt : posAt).slice(0, 4)], pos: s < 0 ? [{ x: cx, y: cy }] : posAt, neg: s < 0 ? negAt : [{ x: cx, y: cy }], touch: [] };
    if (best < -1e-3 * cellSize) continue;                  // the cell's extreme is clearly of the one sign, against its own values: certain after all
    touch.push({ x: cx, y: cy });
  }
  return { status: touch.length || unsearched ? 'weak' : 'strict', sign: s, touch, where: touch.slice(0, 10), unsearched };
}

// 1. Gradient systems (Strogatz 7.2). ẋ = −∂V/∂x, ẏ = −∂V/∂y exactly when ∂f/∂y = ∂g/∂x (on a simply connected region).
// Then V falls along every non-constant orbit, so there are no closed orbits. The test is the closed form of the curl
// (polar: ∂(r²θ̇)/∂r − ∂ṙ/∂θ, r times the same thing), checked like div f. But V must be single-valued: the field of the
// angle, (y, −x)/(x² + y²), is curl-free and every orbit is a circle. So the field must have no singularity in the window.
// Returns { status, how, curl, singular, scope, noClosedOrbits, potential, text }:
//   status 'gradient' | 'not-gradient' | 'blocked' (curl-free, but the field is singular in the window) | 'undecided';
//   how 'identically' | 'parameters' (closed form, zero at these values) | 'finite-differences';
//   curl: max |∂f/∂y − ∂g/∂x| in view relative to the Jacobian's size; scope 'plane' (the field is entire) | 'window';
//   potential: V from gradientGrid is single-valued here, so its contours mean something.
export function gradientCheck(b) {
  const vars = model.vars, pts = samplePoints(b, 300);
  let sc = 0, finite = 0;
  for (const [x, y] of pts) { const J = jac(x, y); if (J.every(isFinite)) { finite++; sc = Math.max(sc, Math.abs(J[0]) + Math.abs(J[1]) + Math.abs(J[2]) + Math.abs(J[3])); } }
  const sym = ceClosed(() => model.polar
    ? ['Subtract', ['D', ['Multiply', ['Square', vars[0]], model.jsonG], vars[0]], ['D', model.jsonF, vars[1]]]
    : ['Subtract', ['D', model.jsonF, vars[1]], ['D', model.jsonG, vars[0]]]);
  const res = { status: 'not-gradient', how: null, curl: NaN, singular: [], scope: null, noClosedOrbits: false, potential: false, text: '' };
  let ok;
  if (sym && sym.zero) { res.how = 'identically'; res.curl = 0; ok = true; }
  else {
    let fn = null;
    if (sym) try { fn = closedFn(sym.json); } catch { fn = null; }
    let m = 0, cnt = 0;
    for (const [x, y] of pts) {
      const J = fn ? null : jac(x, y), v = fn ? fn(x, y, P) / (model.polar ? Math.hypot(x, y) : 1) : J[1] - J[2];
      if (isFinite(v)) { m = Math.max(m, Math.abs(v)); cnt++; }
    }
    if (cnt <= 50 || finite <= 50) return { ...res, status: 'undecided', text: 'Too few points in view where the field has a value.' };
    res.how = fn ? 'parameters' : 'finite-differences';
    res.curl = m / (sc || 1);
    ok = fn ? m <= 1e-12 * sc : m < 1e-8 * sc;
  }
  const curlName = model.polar ? 'the curl (∂(r²θ̇)/∂r − ∂ṙ/∂θ)/r' : `∂f/∂${vars[1]} − ∂g/∂${vars[0]}`;
  if (!ok) return { ...res, text: `Not a gradient system: ${curlName} reaches ${fmt(res.curl)} of the Jacobian's size in view.` };
  const why = res.how === 'identically' ? `${curlName} ≡ 0 identically` : res.how === 'parameters' ? `${curlName} = 0 at these parameter values` : `${curlName} < 10⁻⁸ relative, by finite differences`;
  const sing = fieldSingular(b);
  if (sing.length) return { ...res, status: 'blocked', singular: sing,
    text: `${why}, but ${singText(sing)}. Round such a point V can be many-valued (the field of an angle is curl-free and its orbits are circles), so nothing follows about closed orbits in this window.` };
  const plane = fieldEntire();
  return { ...res, status: 'gradient', scope: plane ? 'plane' : 'window', noClosedOrbits: true, potential: true,
    text: `Gradient system: ${why}, and the field is smooth ${plane ? 'everywhere' : 'in the window'}. V decreases along every orbit that is not a fixed point, so no closed orbit ${plane ? 'exists' : 'lies entirely in this window'}.` };
}

// V with f = −∂V/∂x, g = −∂V/∂y on the grid G (from sampleGrid(null, ...)): line integrals from the bottom-left corner,
// along the bottom row and then up each column, three-point Gauss–Legendre on each cell (exact for quintics).
// Meaningful only where gradientCheck says potential.
const GL3 = [[-Math.sqrt(0.6), 5 / 9], [0, 8 / 9], [Math.sqrt(0.6), 5 / 9]];
export function gradientGrid(G) {
  const { nx, ny, xs, ys, v } = G, y0 = ys[0];
  const seg = (fn, a, c) => { let s = 0; for (const [t, w] of GL3) s += w * fn((a + c) / 2 + t * (c - a) / 2); return s * (c - a) / 2; };
  v[0] = 0;
  for (let i = 1; i < nx; i++) v[i] = v[i - 1] - seg(x => fx(x, y0), xs[i - 1], xs[i]);
  for (let i = 0; i < nx; i++) {
    const x = xs[i];
    for (let j = 1; j < ny; j++) v[j * nx + i] = v[(j - 1) * nx + i] - seg(y => gy(x, y), ys[j - 1], ys[j]);
  }
  return G;
}

// 2. Dulac's criterion (Strogatz 7.2): if B is C¹ on a simply connected region R and div(B·f) has one sign on R, there is
// no closed orbit lying entirely in R. (Green: ∬ div(Bf) dA over the inside of such an orbit equals ∮ B (f dy − g dx) = 0.)
// The same argument works when div(Bf) ≤ 0 and vanishes only on a curve: any open region still has a strictly negative
// integral. B = 1 (no B given) is Bendixson's criterion on div f.
// B: compileLatex output in the model's variables (r, θ for a polar model), a LaTeX string, or null. Its parameters
// must have values in P. opts.grid = [nx, ny] adds a display grid of div(Bf) and its zero contour.
// Returns { status, sign, proof, scope, noClosedOrbits, how, tex, fn, singular, where, touch, grid, zero, bendixson, text }:
//   status 'strict' (one sign throughout) | 'weak' (one sign, reaching 0 at touch) | 'mixed' (both signs, at where) |
//     'zero' (≡ 0: says nothing) | 'zeroRegion' (0 on part of the window) | 'blocked' (B or the field singular in the
//     window, at singular; sign still says what was seen) | 'undecided' | 'error';
//   sign −1 | 1 | 0 | null; proof 'symbolic' (a polynomial with every term of one sign, even powers) | 'sampled';
//   noClosedOrbits: true only for 'strict', or 'weak' with proof 'symbolic'; scope 'plane' | 'window' when it is;
//   how 'identically' | 'symbolic' | 'finite-differences'; fn(x, y): div(Bf) at the current parameters.
export function dulac(b, B = null, { grid = null } = {}) {
  const vars = model.vars, span = Math.max(b.x1 - b.x0, b.y1 - b.y0);
  const base = { status: 'error', sign: null, proof: null, scope: null, noClosedOrbits: false, how: null, tex: null, fn: null,
    singular: [], where: [], touch: [], grid: null, zero: null, bendixson: !B, text: '' };
  if (typeof B === 'string') {
    try { B = B.trim() ? compileLatex(B, vars) : null; } catch (e) { return { ...base, text: `B: ${e.message}` }; }
    base.bendixson = !B;
  }
  if (B) for (const n of B.params) if (!(n in P) || !isFinite(P[n])) return { ...base, text: `B uses ${n}, which has no value.` };
  const name = B ? 'div(B·f)' : 'div f';
  const Bfn = B ? B.fn : null;
  const Bc = !B ? () => 1 : model.polar ? (x, y) => Bfn(Math.hypot(x, y), Math.atan2(y, x), P) : (x, y) => Bfn(x, y, P);
  const Bj = B ? B.json : 1;
  const sym = ceClosed(() => model.polar
    // polar: div v = (1/r) ∂(r v_r)/∂r + (1/r) ∂v_θ/∂θ with v_r = Bṙ, v_θ = B r θ̇
    ? ['Add', ['Divide', ['D', ['Multiply', vars[0], Bj, model.jsonF], vars[0]], vars[0]], ['D', ['Multiply', Bj, model.jsonG], vars[1]]]
    : ['Add', ['D', ['Multiply', Bj, model.jsonF], vars[0]], ['D', ['Multiply', Bj, model.jsonG], vars[1]]], B ? B.params : []);
  if (sym && sym.zero) return { ...base, status: 'zero', sign: 0, how: 'identically', tex: '0', fn: () => 0,
    text: `${name} ≡ 0 identically: this ${B ? 'B' : 'criterion'} says nothing about closed orbits.` };
  let D = null, how = 'symbolic', ulps = () => 0;
  if (sym) try { const f0 = closedFn(sym.json); D = (x, y) => f0(x, y, P); ulps = ulpsOf(sym.json); } catch { D = null; }
  if (!D) {
    how = 'finite-differences';
    const step = (x, y) => 1e-6 * (span + Math.abs(x) + Math.abs(y));
    D = (x, y) => {
      const h = step(x, y);
      return (Bc(x + h, y) * fx(x + h, y) - Bc(x - h, y) * fx(x - h, y) + Bc(x, y + h) * gy(x, y + h) - Bc(x, y - h) * gy(x, y - h)) / (2 * h);
    };
    ulps = (x, y) => 64 * Number.EPSILON * Math.abs(Bc(x, y)) * (Math.abs(fx(x, y)) + Math.abs(gy(x, y))) / step(x, y);
  }
  // zero at (x, y): rounding in D, or 10⁻⁹ of the size of the terms it is made of, B·div f and ∇B·f
  const zeroTol = (x, y) => {
    const h = 1e-6 * (span + Math.abs(x) + Math.abs(y)), J = jac(x, y), Bv = Bc(x, y);
    const Bx = (Bc(x + h, y) - Bc(x - h, y)) / (2 * h), By = (Bc(x, y + h) - Bc(x, y - h)) / (2 * h);
    return Math.max(ulps(x, y), 1e-9 * (Math.abs(Bv) * (Math.abs(J[0]) + Math.abs(J[3])) + Math.abs(Bx * fx(x, y)) + Math.abs(By * gy(x, y))));
  };
  const out = { ...base, how, tex: sym ? sym.latex : null, fn: D };
  const BEnt = !B || (!model.polar && entire(B.json, vars)), fEnt = fieldEntire();
  const sing = [...fieldSingular(b), ...(BEnt ? [] : singularities([{ name: 'B', fn: Bc }], b).points)];
  const sg = signScan(D, zeroTol, b);
  out.sign = sg.sign; out.where = sg.where; out.touch = sg.touch;
  if (grid) {
    const G = sampleGrid(D, b, grid[0], grid[1]);
    out.grid = G; out.zero = contour(G, 0, D);
  }
  const ps = sym ? polySign(sym.json) : null;
  const lt = sg.sign < 0 ? '<' : '>', le = sg.sign < 0 ? '≤' : '≥';
  if (sing.length || sg.status === 'undefined') {
    const pts = sing.length ? sing : sg.where.map(p => ({ ...p, kind: 'undefined', of: name }));
    return { ...out, status: 'blocked', singular: pts,
      text: `${singText(pts)}. Dulac's criterion needs a simply connected region where B and the field are C¹: move the window off ${pts.length > 1 ? 'these points' : 'it'}${sg.status === 'strict' ? ` (elsewhere ${name} ${lt} 0 throughout)` : ''}.` };
  }
  const where = sg.where.slice(0, 2).map(fmtPt).join(', ');
  switch (sg.status) {
    case 'zero': return { ...out, status: 'zero', sign: 0, text: `${name} = 0 at these parameter values: no conclusion.` };
    case 'zeroRegion': return { ...out, status: 'zeroRegion', text: `${name} vanishes on part of the window: no conclusion.` };
    case 'mixed': return { ...out, status: 'mixed', text: `${name} takes both signs in the window (e.g. near ${where}): this ${B ? 'B' : 'criterion'} says nothing.` };
    case 'strict': {
      const symb = !!ps && ps.sign === sg.sign && ps.strict, scope = symb && fEnt && BEnt ? 'plane' : 'window';
      return { ...out, status: 'strict', proof: symb ? 'symbolic' : 'sampled', scope, noClosedOrbits: true,
        text: `${name} ${lt} 0 ${scope === 'plane' ? 'everywhere' : 'throughout the window'}${symb ? '' : ' (sampled, with a margin)'}: no closed orbit lies entirely in ${scope === 'plane' ? 'the plane' : 'this window'} (${B ? 'Dulac' : 'Bendixson'}).` };
    }
    case 'weak': {
      if (ps && ps.sign === sg.sign) {
        const scope = fEnt && BEnt ? 'plane' : 'window';
        return { ...out, status: 'weak', proof: 'symbolic', scope, noClosedOrbits: true,
          text: `${name} ${le} 0, zero only on ${ps.zero}: still no closed orbit in ${scope === 'plane' ? 'the plane' : 'this window'}, since the integral over the inside of any loop is strictly ${sg.sign < 0 ? 'negative' : 'positive'}.` };
      }
      return { ...out, status: 'weak', proof: 'sampled',
        text: `${name} ${le} 0 at every sample but comes down to 0 near ${where}. If it never turns ${sg.sign < 0 ? 'positive' : 'negative'} there, closed orbits are still ruled out (zero on a curve does not spoil the integral), but sampling cannot certify the sign at those points.` };
    }
  }
  return { ...out, status: 'undecided', text: 'No conclusion.' };
}

// What a Lyapunov-type E says about closed orbits. On a closed orbit E returns to its value, so ∮ dE/dt dt = 0: if
// dE/dt ≤ 0 everywhere in the window, a closed orbit there would have to lie where dE/dt = 0. So: dE/dt < 0 except at
// fixed points ⇒ none (a closed orbit contains no fixed point). dE/dt (either sign, strictly) works the same way.
// fps: the fixed points found (to recognise where dE/dt = 0 because the field is 0).
// Returns { status, sign, proof, noClosedOrbits, how, singular, touch, leaves, text }:
//   status 'strict' (dE/dt of one sign except at fixed points) | 'weak' (also 0 at touch, away from fixed points; leaves:
//     whether orbits through those points do lose E) | 'conserved' | 'mixed' | 'zeroRegion' | 'blocked' | 'noE';
//   noClosedOrbits: 'strict', or 'weak' with a symbolic proof (a polynomial dE/dt with every term of one sign, even
//   powers: zero at most on the axes, which hold no loop). 'weak' sampled makes no claim.
export function lyapunovOrbits(b, fps = []) {
  const base = { status: 'noE', sign: null, proof: null, noClosedOrbits: false, how: null, singular: [], touch: [], leaves: null, text: '' };
  if (!model.E) return { ...base, text: 'No E given.' };
  const vars = model.vars, span = Math.max(b.x1 - b.x0, b.y1 - b.y0), E = (x, y) => model.E(x, y, P);
  // dE/dt = ∂E/∂u u̇ + ∂E/∂v v̇ in the model's own variables (x, y or r, θ), as written
  const sym = model.jsonE ? ceClosed(() => ['Add', ['Multiply', ['D', model.jsonE, vars[0]], model.jsonF], ['Multiply', ['D', model.jsonE, vars[1]], model.jsonG]]) : null;
  if (sym && sym.zero) return { ...base, status: 'conserved', how: 'identically', text: 'dE/dt ≡ 0: E is conserved, and its level curves may well be closed orbits.' };
  const gradE = (x, y) => { const h = 1e-6 * (span + Math.abs(x) + Math.abs(y)); return [(E(x + h, y) - E(x - h, y)) / (2 * h), (E(x, y + h) - E(x, y - h)) / (2 * h)]; };
  let Ed = null, how = 'symbolic', ulps = () => 0;
  if (sym) try { const f0 = closedFn(sym.json); Ed = (x, y) => f0(x, y, P); ulps = ulpsOf(sym.json); } catch { Ed = null; }
  if (!Ed) {
    how = 'finite-differences';
    Ed = (x, y) => { const [a, c] = gradE(x, y); return a * fx(x, y) + c * gy(x, y); };
    ulps = (x, y) => 64 * Number.EPSILON * Math.abs(E(x, y)) * Math.hypot(fx(x, y), gy(x, y)) / (1e-6 * (span + Math.abs(x) + Math.abs(y)));
  }
  const zeroTol = (x, y) => { const [a, c] = gradE(x, y); return Math.max(ulps(x, y), 1e-9 * Math.hypot(a, c) * Math.hypot(fx(x, y), gy(x, y))); };
  const out = { ...base, how };
  const EEnt = !model.polar && model.jsonE && entire(model.jsonE, vars);
  const sing = [...fieldSingular(b), ...(EEnt ? [] : singularities([{ name: 'E', fn: E }], b).points)];
  if (sing.length) return { ...out, status: 'blocked', singular: sing, text: `${singText(sing)}: E must be C¹ in the window for this argument; move the window off it.` };
  const sg = signScan(Ed, zeroTol, b);
  out.sign = sg.sign;
  if (sg.status === 'undefined') return { ...out, status: 'blocked', singular: sg.where.map(p => ({ ...p, kind: 'undefined', of: 'dE/dt' })), text: 'dE/dt has no value somewhere in the window.' };
  if (sg.status === 'zero') return { ...out, status: 'conserved', text: 'dE/dt = 0 at every sample: E is conserved here, and its level curves may be closed orbits.' };
  if (sg.status === 'zeroRegion') return { ...out, status: 'zeroRegion', text: 'dE/dt = 0 on part of the window: no conclusion about closed orbits.' };
  if (sg.status === 'mixed') return { ...out, status: 'mixed', text: `dE/dt takes both signs in the window (e.g. near ${sg.where.slice(0, 2).map(fmtPt).join(', ')}): no conclusion about closed orbits.` };
  const lt = sg.sign < 0 ? '<' : '>', le = sg.sign < 0 ? '≤' : '≥';
  // where dE/dt comes down to 0: at a fixed point that is expected; elsewhere it is a curve a closed orbit might lie in
  const pts = samplePoints(b, 200).map(([x, y]) => Math.hypot(fx(x, y), gy(x, y))).filter(isFinite).sort((p, q) => p - q);
  const fs = pts.length ? pts[pts.length >> 1] : 0;
  const off = sg.touch.filter(p => !(Math.hypot(fx(p.x, p.y), gy(p.x, p.y)) <= 1e-6 * fs || fps.some(q => Math.hypot(q.x - p.x, q.y - p.y) < 1e-3 * span)));
  if (!off.length && !sg.unsearched) return { ...out, status: 'strict', proof: 'sampled', noClosedOrbits: true, touch: sg.touch,
    text: `dE/dt ${lt} 0 throughout the window except at fixed points (sampled, with a margin): no closed orbit lies entirely in this window.` };
  // do orbits through those points lose E? a closed orbit lying in the zero set would keep it
  const opt = { box: { x0: b.x0 - span, x1: b.x1 + span, y0: b.y0 - span, y1: b.y1 + span }, maxSteps: 400, maxDist: 0.002 * span, tol: 1e-9 * span, stopSpeed: 0, noClose: true };
  let leaves = true;
  for (const p of off.slice(0, 20)) {
    let dist = 0, px = p.x, py = p.y;
    const pts2 = integrateDP(p.x, p.y, 1, { ...opt, stop: (x, y) => { dist += Math.hypot(x - px, y - py); px = x; py = y; return dist > 0.05 * span; } });
    const e0 = E(p.x, p.y), e1 = E(pts2[pts2.length - 2], pts2[pts2.length - 1]), [a, c] = gradE(p.x, p.y);
    if (!(sg.sign * (e1 - e0) > 1e-9 * (Math.abs(e0) + Math.hypot(a, c) * span))) { leaves = false; break; }
  }
  const ps = sym ? polySign(sym.json) : null;
  if (ps && ps.sign === sg.sign) return { ...out, status: 'weak', proof: 'symbolic', noClosedOrbits: true, touch: off, leaves,
    text: `dE/dt ${le} 0, zero only on ${ps.zero}, which holds no loop: no closed orbit lies entirely in this window.` };
  return { ...out, status: 'weak', proof: 'sampled', touch: off, leaves,
    text: `dE/dt ${le} 0 in the window but 0 near ${off.slice(0, 2).map(fmtPt).join(', ')}, away from fixed points. A closed orbit would have to lie where dE/dt = 0; ${leaves ? 'orbits through the points found there do lose E, but that is a sample, not a proof' : 'an orbit through such a point keeps E: a closed orbit is not ruled out'}.` };
}

// fixed points in the window b, Newton seeded from the crossings of the nullclines sampled on an nx × ny grid
// (every fixed point in view is such a crossing); linear centers upgraded where the structure st justifies it
function equilibria(b, nx, ny, st) {
  const Gf = sampleGrid(fx, b, nx, ny), Gg = sampleGrid(gy, b, nx, ny);
  const ncf = contour(Gf, 0, fx), ncg = contour(Gg, 0, gy);
  const fps = findFixedPoints(b, 18, crossings(ncf, ncg, Gf));
  for (const p of fps) if (p.stab === 'center') {
    const why = centerReason(p, st, b);
    if (why) { p.type = 'nonlinear center'; p.note = why; }
  }
  return { fps, ncf, ncg };
}

// What the sidebar lists: isolated points in view, with the many Δ = 0 points Newton lands on along a curve
// of equilibria collapsed into one entry. rows keep the index into fps; curve is how many points it stands for.
function fpTable(fps) {
  const inView = fps.map((p, i) => [p, i]).filter(([p]) => p.inView);
  const degen = inView.filter(([p]) => p.stab === 'degen').length;
  const curve = degen >= 6 ? degen : 0;
  const rows = curve ? inView.filter(([p]) => p.stab !== 'degen') : inView;
  return { rows, curve, count: curve ? (rows.length ? `${rows.length} + curve` : 'curve') : `${rows.length}` };
}

// ---------- index of a closed curve ----------
// I = (1/2π) ∮ dφ with φ = atan2(ẏ, ẋ): the net turns of the field on one counterclockwise trip round the curve
// (Strogatz 6.8). It only exists if the field is continuous and nonzero on the curve, so a circle through a fixed
// point or a pole gets no number. Arcs are halved until φ moves by less than IX_STEP on each: a fixed point just
// off the circle turns the field fast over a short arc, and the halving decides which side it is on.

const IX_STEP = 0.5, IX_EVALS = 3e5;

// A closed curve as the index code walks it: at(t) is the point at parameter t ∈ [0, 2π] (2π back at the start),
// nrm(t) the outward unit normal, R = length / 2π the curve's own scale, mag the size of its coordinates (for rounding),
// ts the parameters of its corners, if any. For a circle t is the angle.
const circleCurve = (cx, cy, R) => ({
  R, mag: Math.abs(cx) + Math.abs(cy), ts: [],
  at: t => [cx + R * Math.cos(t), cy + R * Math.sin(t)],
  nrm: t => [Math.cos(t), Math.sin(t)],
});

// What stopped the field at the point q = { t, x, y, f, g, m } of the curve C: 'fixed' if it is small there compared
// with close by, along the curve and off it, and Newton's step says the root is here; null if it is small but the root is
// elsewhere (ẋ = x⁹, ẏ = −y is 10⁻¹⁸ at (0.01, 0) with its root a whole radius away: Newton's step estimates the distance
// to the root, tiny at a real zero, the size of the circle here); 'singular' if it is undefined or not small.
function zeroKind(C, q) {
  if (isFinite(q.m)) {
    const d = 1e-3, R = C.R, [nx, ny] = C.nrm(q.t);
    const around = [C.at(q.t - d), C.at(q.t + d), [q.x - d * R * nx, q.y - d * R * ny], [q.x + d * R * nx, q.y + d * R * ny]]
      .map(([x, y]) => Math.hypot(fx(x, y), gy(x, y))).filter(isFinite);
    if (around.length && q.m <= 1e-2 * Math.max(...around)) {
      const h = Math.min(jacStep(q.x, q.y), 1e-3 * R), [dx, dy] = newtonStep(q.f, q.g, jacAt(q.x, q.y, h));
      return Math.hypot(dx, dy) > 1e-6 * R ? null : 'fixed';
    }
  }
  return 'singular';
}

// one trip round the circle with N starting samples: { index } or { fail: { kind, x, y } }
function windingOn(cx, cy, R, N) { return windingCurve(circleCurve(cx, cy, R), N); }

// one trip round the closed curve C with N starting samples, plus its corners: { index } or { fail: { kind, x, y } }
function windingCurve(C, N) {
  const R = C.R, floor = Math.max(1e-10, 8 * Number.EPSILON * (C.mag + R) / R);
  let evals = 0;
  const at = t => {
    evals++;
    const [x, y] = C.at(t), f = fx(x, y), g = gy(x, y);
    const m = Math.hypot(f, g);
    return { t, x, y, f, g, m, ux: f / m, uy: g / m };
  };
  // the field stopped behaving at q: a fixed point if it is small there compared with close by, off the curve too
  const fail = q => { const k = zeroKind(C, q); return k ? { fail: { kind: k, x: q.x, y: q.y } } : null; };
  // The angle cannot see a zero or pole of even order: ẋ = x², ẏ = y² keeps its direction through the origin.
  // |field| can: golden-section search on each sharp dip (val = m) or peak (val = 1/m) between samples a, b, c.
  const spike = (a, b, c) => {
    for (const val of [q => q.m, q => 1 / q.m]) {
      const near = Math.min(val(a), val(c));
      if (!(val(b) <= near && val(b) * 1.1 < Math.max(val(a), val(c)))) continue;
      const G = (Math.sqrt(5) - 1) / 2;
      let lo = a.t, hi = c.t, p = at(hi - G * (hi - lo)), r = at(lo + G * (hi - lo));
      for (let it = 0; it < 60; it++) {
        for (const q of [p, r]) if (!isFinite(q.m) || q.m === 0) return fail(q) ?? { fail: { kind: 'fast' } };
        if (val(p) < val(r)) { hi = r.t; r = p; p = at(hi - G * (hi - lo)); }
        else { lo = p.t; p = r; r = at(lo + G * (hi - lo)); }
      }
      const best = val(p) < val(r) ? p : r;
      if (val(best) <= 1e-12 * near) { const f = fail(best); if (f) return f; }
    }
    return null;
  };
  const first = at(0);
  if (!isFinite(first.m) || first.m === 0) return fail(first) ?? { fail: { kind: 'fast' } };
  // a polygon's corners are samples of their own, so that a fixed point on one is landed on exactly
  const ts = C.ts.slice();
  for (let k = 1; k < N; k++) { const t = 2 * Math.PI * k / N; if (!C.ts.some(v => Math.abs(v - t) < floor)) ts.push(t); }
  ts.sort((a, b) => a - b);
  ts.push(2 * Math.PI);
  let turned = 0, prev = first, before = null, second = null;
  for (const tk of ts) {
    // the last arc ends on the first sample itself, so the turns add up to a whole number
    const stack = [tk === 2 * Math.PI ? { ...first, t: 2 * Math.PI } : at(tk)];
    while (stack.length) {
      const q = stack[stack.length - 1];
      if (!isFinite(q.m) || q.m === 0) return fail(q) ?? { fail: { kind: 'fast' } };
      // from the cross product, not a difference of angles: nearly opposite vectors have angles exactly π apart in
      // floating point, which loses the sign of the turn, while the cross product still has it
      const cross = prev.ux * q.uy - prev.uy * q.ux, dot = prev.ux * q.ux + prev.uy * q.uy, d = Math.atan2(cross, dot);
      // At the finest arc a large turn is either a real zero or pole on the curve, or the field swinging round a very
      // small but nonzero value; then the angles are good, and so is their difference.
      const atFloor = q.t - prev.t < floor;
      if (atFloor && Math.abs(d) >= IX_STEP) {
        const f = fail(q.m < prev.m ? q : prev);
        if (f) return f;
        if (cross === 0) return { fail: { kind: 'fast' } };   // exactly opposite: which way it turned is lost
      }
      if (Math.abs(d) < IX_STEP || atFloor) {
        if (before) { const s = spike(before, prev, q); if (s) return s; }
        turned += d; before = prev; prev = q; second ??= q; stack.pop();
        continue;
      }
      if (evals > IX_EVALS) return { fail: { kind: 'fast' } };
      stack.push(at((prev.t + q.t) / 2));
    }
    if (evals > IX_EVALS) return { fail: { kind: 'fast' } };
  }
  const s = spike({ ...before, t: before.t - 2 * Math.PI }, first, second);   // the dip at the seam itself
  if (s) return s;
  return { index: Math.round(turned / (2 * Math.PI)) + 0 };
}

// The index on the curve, or index: null and why not (kind 'fixed', 'singular', or 'fast' when the field turns too
// quickly to follow). A field that turns a whole number of times between samples looks constant, so two different
// sample counts must agree.
function indexOn(C) {
  const a = windingCurve(C, 720);
  if (a.fail) return { index: null, fail: a.fail };
  const b = windingCurve(C, 1009);
  if (b.fail) return { index: null, fail: b.fail };
  return a.index === b.index ? { index: a.index, fail: null } : { index: null, fail: { kind: 'fast' } };
}

function circleIndex(cx, cy, R) {
  if (!(R > 0)) return { index: null, fail: null };
  return indexOn(circleCurve(cx, cy, R));
}

const fmtIndex = k => k > 0 ? `+${k}` : k < 0 ? `−${-k}` : '0';

// a fixed point's own index, as measured on a small circle by checkIndices; failing that, from its label; else null
const fpIndex = p => p.index ?? (p.stab === 'saddle' ? -1 : p.stab === 'degen' || !isFinite(p.det) ? null : 1);

// The fixed points inside the circle and the sum of their indices, which the index on the circle must equal
// unless something inside was missed. `unknown` counts those fpIndex cannot say anything about.
function enclosedIndex(cx, cy, R, st = {}) {
  const b = { x0: cx - R, x1: cx + R, y0: cy - R, y1: cy + R };
  const fps = equilibria(b, 65, 65, st).fps.filter(p => Math.hypot(p.x - cx, p.y - cy) < R);
  let sum = 0, unknown = 0;
  for (const p of fps) { const i = fpIndex(p); if (i === null) unknown++; else sum += i; }
  return { fps, sum, unknown };
}

// ---------- regions: the index on any closed curve, flow through the boundary, Poincaré–Bendixson ----------
// (Strogatz 6.8, 7.3.) A region is an outer closed curve, a circle or a simple polygon, optionally minus one hole, a
// circle or simple polygon strictly inside it. Shapes come in as
//   { type: 'circle', cx, cy, r }   or   { type: 'polygon', pts: [[x, y], …] }
// (a polygon in either orientation, at least 3 vertices, the first not repeated at the end; a vertex may be { x, y }).
// makeRegion checks and normalises them. A place on a boundary curve is s, its arc length counterclockwise from the
// curve's start (a circle's point at angle 0, a polygon's vertex 0), in world units, s ∈ [0, L). Vertices are numbered as
// the user gave them, whatever the orientation; an edge is [i, j], from vertex i to vertex j counterclockwise.
// Flow is judged against the region's outward normal n: on the hole's boundary n points into the hole, so "in" always
// means into the region. All checks are numerical: what they found, at the resolution they report, nothing more.

const EPS = Number.EPSILON, TAU = 2 * Math.PI;
const FL_STEP = 0.3, FL_EVALS = 4e5;      // largest turn of the field against the boundary between flow samples; budget

const vtx = p => Array.isArray(p) ? [+p[0], +p[1]] : p && typeof p === 'object' ? [+p.x, +p.y] : [NaN, NaN];
const modL = (s, L) => { const r = s - L * Math.floor(s / L); return r >= L ? 0 : r; };
function segPoint(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const u = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return { d: Math.hypot(px - ax - u * dx, py - ay - u * dy), u };
}
const orient = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function segSeg(a, b, c, d) {
  const o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
  if (o1 * o2 < 0 && o3 * o4 < 0) return 0;
  return Math.min(segPoint(...a, ...c, ...d).d, segPoint(...b, ...c, ...d).d, segPoint(...c, ...a, ...b).d, segPoint(...d, ...a, ...b).d);
}
function inPolygon(pts, x, y) {   // even–odd rule
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < xj + (y - yj) * (xi - xj) / (yi - yj)) inside = !inside;
  }
  return inside;
}

function circleShape(sh, which, sigma) {
  const cx = +sh.cx, cy = +sh.cy, r = +sh.r;
  if (![cx, cy, r].every(Number.isFinite)) return { reason: `The ${which} circle has a centre or radius that is not a number.`, where: { which } };
  if (!(r > 1e-12 * (Math.abs(cx) + Math.abs(cy)))) return { reason: `The ${which} circle has no radius.`, where: { which } };
  return { curve: Object.assign(circleCurve(cx, cy, r), {
    which, type: 'circle', sigma, cx, cy, r, L: TAU * r, D: 2 * r, bbox: { x0: cx - r, x1: cx + r, y0: cy - r, y1: cy + r },
  }) };
}

function polygonShape(sh, which, sigma) {
  const raw = Array.isArray(sh.pts) ? sh.pts.map(vtx) : [];
  if (raw.length < 3) return { reason: `The ${which} polygon needs at least 3 vertices.`, where: { which } };
  const bad = raw.findIndex(p => !isFinite(p[0]) || !isFinite(p[1]));
  if (bad >= 0) return { reason: `Vertex ${bad} of the ${which} polygon is not a number.`, where: { which, vertex: bad } };
  const n = raw.length, xs = raw.map(p => p[0]), ys = raw.map(p => p[1]);
  const bbox = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  const D = Math.hypot(bbox.x1 - bbox.x0, bbox.y1 - bbox.y0), tol = 1e-9 * D;
  if (!(D > 1e-12 * Math.max(...raw.map(p => Math.abs(p[0]) + Math.abs(p[1]))))) return { reason: `The ${which} polygon has all its vertices in one place.`, where: { which } };
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (Math.hypot(raw[i][0] - raw[j][0], raw[i][1] - raw[j][1]) <= tol)
    return { reason: `Vertices ${i} and ${j} of the ${which} polygon are the same point.`, where: { which, vertex: j, x: raw[j][0], y: raw[j][1] } };
  const E = i => [raw[i], raw[(i + 1) % n]];
  for (let i = 0; i < n; i++) {
    // an edge folding back over the one before it: the vertex before lies on this edge, or the next vertex on that one
    const [a, b] = E(i), c = raw[(i + 2) % n];
    if (segPoint(...a, ...b, ...c).d <= tol || segPoint(...c, ...a, ...b).d <= tol)
      return { reason: `The ${which} polygon folds back on itself at vertex ${(i + 1) % n}.`, where: { which, vertex: (i + 1) % n, x: b[0], y: b[1] } };
    for (let j = i + 2; j < n; j++) {
      if ((j + 1) % n === i) continue;   // adjacent through vertex i
      const [p, q] = E(j);
      if (segSeg(a, b, p, q) <= tol) {
        const t = segPoint(...p, ...a, ...b), x = a[0] + t.u * (b[0] - a[0]), y = a[1] + t.u * (b[1] - a[1]);
        return { reason: `The ${which} polygon crosses itself: edge ${i}–${(i + 1) % n} meets edge ${j}–${(j + 1) % n}.`, where: { which, edges: [[i, (i + 1) % n], [j, (j + 1) % n]], x, y } };
      }
    }
  }
  let a2 = 0;
  for (let i = 0; i < n; i++) { const p = raw[i], q = raw[(i + 1) % n]; a2 += p[0] * q[1] - p[1] * q[0]; }
  if (!(Math.abs(a2) / 2 > 1e-12 * D * D)) return { reason: `The ${which} polygon has no area: its vertices lie on one line.`, where: { which } };
  // counterclockwise from the user's vertex 0
  const orig = a2 > 0 ? raw.map((_, i) => i) : raw.map((_, i) => (n - i) % n), pts = orig.map(i => raw[i]);
  const sv = [0], len = [], nv = [];
  for (let k = 0; k < n; k++) {
    const [ax, ay] = pts[k], [bx, by] = pts[(k + 1) % n], l = Math.hypot(bx - ax, by - ay);
    len.push(l); sv.push(sv[k] + l); nv.push([(by - ay) / l, -(bx - ax) / l]);
  }
  const L = sv[n], tk = sv.map(s => TAU * s / L);
  tk[n] = TAU;
  const edgeAt = t => { let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (tk[m] <= t) lo = m; else hi = m - 1; } return lo; };
  const wrap = t => { const r = t - TAU * Math.floor(t / TAU); return r >= TAU ? 0 : r; };
  return { curve: {
    which, type: 'polygon', sigma, pts, orig, reversed: a2 < 0, n, sv, len, nv, L, D, bbox, area: Math.abs(a2) / 2,
    R: L / TAU, mag: Math.max(...pts.map(p => Math.abs(p[0]) + Math.abs(p[1]))), ts: tk.slice(1, n),
    // at a corner t is exactly the corner's parameter, so the corner itself is returned, not a rounded copy
    at: t => {
      t = wrap(t);
      const k = edgeAt(t), u = (t - tk[k]) / (tk[k + 1] - tk[k]), a = pts[k], b = pts[(k + 1) % n];
      return u === 0 ? [a[0], a[1]] : [a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1])];
    },
    nrm: t => nv[edgeAt(wrap(t))],
  } };
}

function shapeCurve(sh, which, sigma) {
  if (!sh || typeof sh !== 'object') return { reason: `No ${which} curve was given.`, where: { which } };
  if (sh.type === 'circle') return circleShape(sh, which, sigma);
  if (sh.type === 'polygon') return polygonShape(sh, which, sigma);
  return { reason: `The ${which} curve must be a circle or a polygon.`, where: { which } };
}

// why the hole H is not strictly inside the outer curve O, or null
function holeOutside(O, H) {
  const tol = 1e-9 * O.D, no = { reason: 'The hole must lie strictly inside the outer curve, without touching it.', where: { which: 'hole' } };
  if (O.type === 'circle') {
    if (H.type === 'circle') return Math.hypot(H.cx - O.cx, H.cy - O.cy) + H.r < O.r - tol ? null : no;
    return H.pts.every(([x, y]) => Math.hypot(x - O.cx, y - O.cy) < O.r - tol) ? null : no;
  }
  const edges = O.pts.map((a, k) => [a, O.pts[(k + 1) % O.n]]);
  if (H.type === 'circle')
    return inPolygon(O.pts, H.cx, H.cy) && edges.every(([a, b]) => segPoint(H.cx, H.cy, ...a, ...b).d > H.r + tol) ? null : no;
  if (!H.pts.every(([x, y]) => inPolygon(O.pts, x, y))) return no;
  for (let k = 0; k < H.n; k++) { const a = H.pts[k], b = H.pts[(k + 1) % H.n]; if (edges.some(([p, q]) => segSeg(a, b, p, q) <= tol)) return no; }
  return null;
}

// Checks and normalises a region. → { ok: true, region } or { ok: false, reason, where: { which, vertex?, edges?, x?, y? } },
// reason a sentence for the page. region = { outer, hole (or null), bbox (of the outer curve), size (its diameter) };
// each curve has which ('outer' | 'hole'), type, L (length), D (diameter), bbox, and for a circle cx, cy, r, for a
// polygon pts (counterclockwise) with orig[k] the user's number of pts[k], sv[k] the arc length at pts[k] and reversed.
// Rejected: fewer than 3 vertices, vertices that are not numbers, two vertices within 10⁻⁹ of the polygon's diameter of
// each other, no area, an edge folding back, edges crossing or touching; a circle of no radius; a hole that is not
// strictly inside the outer curve (closer than 10⁻⁹ of its diameter counts as touching).
export function makeRegion(outer, hole = null) {
  const o = shapeCurve(outer, 'outer', 1);
  if (!o.curve) return { ok: false, reason: o.reason, where: o.where };
  let h = null;
  if (hole) {
    const r = shapeCurve(hole, 'hole', -1);
    if (!r.curve) return { ok: false, reason: r.reason, where: r.where };
    const why = holeOutside(o.curve, r.curve);
    if (why) return { ok: false, ...why };
    h = r.curve;
  }
  return { ok: true, region: { outer: o.curve, hole: h, bbox: o.curve.bbox, size: o.curve.D } };
}

// The index of the field on one counterclockwise trip round a region's curve (region.outer or region.hole), exactly as
// circleIndex: { index } or { index: null, fail: { kind: 'fixed' | 'singular' | 'fast', x, y } }.
export function curveIndex(C) { return indexOn(C); }

// the point at arc length s on curve C with the region's outward normal, the edge it lies on and the vertex it is, if any
function pointAt(C, s) {
  s = modL(s, C.L);
  if (C.type === 'circle') {
    const th = s / C.r, c = Math.cos(th), sn = Math.sin(th);
    return { x: C.cx + C.r * c, y: C.cy + C.r * sn, nx: C.sigma * c, ny: C.sigma * sn, s };
  }
  let lo = 0, hi = C.n - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (C.sv[m] <= s) lo = m; else hi = m - 1; }
  const k = lo, u = (s - C.sv[k]) / C.len[k], a = C.pts[k], b = C.pts[(k + 1) % C.n];
  const out = { x: u === 0 ? a[0] : a[0] + u * (b[0] - a[0]), y: u === 0 ? a[1] : a[1] + u * (b[1] - a[1]),
    nx: C.sigma * C.nv[k][0], ny: C.sigma * C.nv[k][1], s, edge: [C.orig[k], C.orig[(k + 1) % C.n]] };
  if (u === 0) out.vertex = C.orig[k];
  return out;
}

// The point at arc length s on the boundary curve `which` ('outer' | 'hole'):
// { x, y, nx, ny, s, edge?: [i, j], vertex?: i }. n is the region's outward normal (into the hole on the hole); at a
// vertex it is that of the edge starting there.
export function boundaryPoint(region, which, s) { return pointAt(region[which], s); }

// The flow through the boundary at s, for colouring the stroke: { x, y, nx, ny, f, g, fn, rel } with fn = (ẋ, ẏ)·n
// (negative: into the region) and rel = fn / |(ẋ, ẏ)|, the sine of the angle at which the flow crosses. At a vertex also
// fnPrev, relPrev for the edge that ends there.
export function boundaryFlowAt(region, which, s) {
  const C = region[which], p = pointAt(C, s), f = fx(p.x, p.y), g = gy(p.x, p.y), m = Math.hypot(f, g), fn = f * p.nx + g * p.ny;
  const out = { ...p, f, g, fn, rel: fn / m };
  if (p.vertex !== undefined) {
    const k = C.orig.indexOf(p.vertex), [nx, ny] = C.nv[(k + C.n - 1) % C.n];
    out.fnPrev = C.sigma * (f * nx + g * ny); out.relPrev = out.fnPrev / m;
  }
  return out;
}

// Points along the curve `which` from s0 to s1 (s1 ≥ s0; s1 beyond L wraps round), for drawing an arc: on a polygon its
// ends and the vertices between, on a circle a point every `step` world units (default L/360).
export function boundaryPath(region, which, s0, s1, step) {
  const C = region[which], out = [];
  const add = s => { const p = pointAt(C, s); out.push([p.x, p.y]); };
  if (!(s1 >= s0)) return out;
  add(s0);
  if (C.type === 'circle') {
    const n = Math.max(1, Math.ceil((s1 - s0) / (step > 0 ? step : C.L / 360)));
    for (let k = 1; k < n; k++) add(s0 + (s1 - s0) * k / n);
  } else {
    for (let w = Math.floor(s0 / C.L) * C.L; w < s1; w += C.L)
      for (let k = 0; k < C.n; k++) { const s = w + C.sv[k]; if (s > s0 && s < s1) add(s); }
  }
  add(s1);
  return out;
}

// nearest point of curve C to (x, y): { d, inside (of C itself), s, x, y, edge?, vertex? }
function nearestOn(C, x, y) {
  if (C.type === 'circle') {
    const dx = x - C.cx, dy = y - C.cy, r = Math.hypot(dx, dy);
    let th = r > 0 ? Math.atan2(dy, dx) : 0;
    if (th < 0) th += TAU;
    return { d: Math.abs(r - C.r), inside: r < C.r, s: modL(C.r * th, C.L), x: C.cx + C.r * Math.cos(th), y: C.cy + C.r * Math.sin(th) };
  }
  let best = null;
  for (let k = 0; k < C.n; k++) {
    const a = C.pts[k], b = C.pts[(k + 1) % C.n], q = segPoint(x, y, ...a, ...b);
    if (!best || q.d < best.d) best = { d: q.d, k, u: q.u };
  }
  const { k, u } = best, p = pointAt(C, u === 1 ? C.sv[k + 1] : C.sv[k] + u * C.len[k]);
  return { d: best.d, inside: inPolygon(C.pts, x, y), s: p.s, x: p.x, y: p.y, edge: p.edge, ...(p.vertex !== undefined ? { vertex: p.vertex } : {}) };
}

// Where (x, y) is: { where: 'region' | 'hole' | 'outside' | 'boundary', which?: 'outer' | 'hole', d } with d its
// distance to the nearest boundary curve. Within tol world units of a curve, or 10⁻⁹ of that curve's diameter if more,
// it is 'boundary': no verdict on which side.
export function pointInRegion(region, x, y, tol = 0) {
  const o = nearestOn(region.outer, x, y), h = region.hole ? nearestOn(region.hole, x, y) : null;
  const d = h ? Math.min(o.d, h.d) : o.d;
  if (o.d <= Math.max(tol, 1e-9 * region.outer.D)) return { where: 'boundary', which: 'outer', d: o.d };
  if (h && h.d <= Math.max(tol, 1e-9 * region.hole.D)) return { where: 'boundary', which: 'hole', d: h.d };
  if (!o.inside) return { where: 'outside', d };
  if (h && h.inside) return { where: 'hole', d };
  return { where: 'region', d };
}

// The nearest point of the region's boundary: { which, s, x, y, d, edge?, vertex? }.
export function nearestOnBoundary(region, x, y) {
  const o = { which: 'outer', ...nearestOn(region.outer, x, y) };
  const h = region.hole ? { which: 'hole', ...nearestOn(region.hole, x, y) } : null;
  const b = h && h.d < o.d ? h : o;
  delete b.inside;
  return b;
}

// What a press at (x, y) hits, within tol world units, in this order: { kind: 'vertex', which, vertex, x, y, d },
// { kind: 'center', which, x, y, d } (a circle's centre), { kind: 'edge', which, edge: [i, j], s, x, y, d } on a polygon or
// { kind: 'rim', which, s, x, y, d } on a circle; else { kind: 'inside' } in the region, { kind: 'hole' }, or null.
export function hitRegion(region, x, y, tol) {
  const curves = [region.outer, region.hole].filter(Boolean);
  let best = null;
  for (const C of curves) if (C.type === 'polygon') C.pts.forEach((p, k) => {
    const d = Math.hypot(p[0] - x, p[1] - y);
    if (d <= tol && (!best || d < best.d)) best = { kind: 'vertex', which: C.which, vertex: C.orig[k], x: p[0], y: p[1], d };
  });
  if (best) return best;
  for (const C of curves) if (C.type === 'circle') {
    const d = Math.hypot(C.cx - x, C.cy - y);
    if (d <= tol && (!best || d < best.d)) best = { kind: 'center', which: C.which, x: C.cx, y: C.cy, d };
  }
  if (best) return best;
  for (const C of curves) {
    const q = nearestOn(C, x, y);
    if (q.d <= tol && (!best || q.d < best.d))
      best = C.type === 'circle' ? { kind: 'rim', which: C.which, s: q.s, x: q.x, y: q.y, d: q.d } : { kind: 'edge', which: C.which, edge: q.edge, s: q.s, x: q.x, y: q.y, d: q.d };
  }
  if (best) return best;
  const w = pointInRegion(region, x, y).where;
  return w === 'region' ? { kind: 'inside' } : w === 'hole' ? { kind: 'hole' } : null;
}

// nearest point of h = 0 to (x, y) within tol, by Newton projection and sliding along the curve; null if none
function nearestZeroOf(h, x, y, tol) {
  let best = null;
  const starts = [[x, y]];
  for (let k = 0; k < 8; k++) starts.push([x + 0.5 * tol * Math.cos(k * TAU / 8), y + 0.5 * tol * Math.sin(k * TAU / 8)]);
  for (const [sx, sy] of starts) {
    let px = sx, py = sy, ok = true, gn = 0;
    const step = () => {
      const e = Math.max(1e-6 * tol, 1e-9 * (Math.abs(px) + Math.abs(py))), v = h(px, py);
      const gx = (h(px + e, py) - h(px - e, py)) / (2 * e), gyv = (h(px, py + e) - h(px, py - e)) / (2 * e), g2 = gx * gx + gyv * gyv;
      if (!isFinite(v) || !(g2 > 0) || !isFinite(g2)) { ok = false; return null; }
      gn = Math.sqrt(g2);
      px -= v * gx / g2; py -= v * gyv / g2;
      return [gx / gn, gyv / gn];
    };
    for (let it = 0; it < 40 && ok; it++) {
      const n = step();
      if (!n || Math.hypot(px - x, py - y) > 4 * tol) { ok = false; break; }
      const w = (x - px) * -n[1] + (y - py) * n[0];   // slide along the curve towards (x, y)
      px += w * -n[1]; py += w * n[0];
    }
    if (ok) step();
    if (!ok) continue;
    const d = Math.hypot(px - x, py - y), v = h(px, py);
    if (d <= tol && Math.abs(v) <= 1e-9 * gn * tol && (!best || d < best.d)) best = { x: px, y: py, d };
  }
  return best;
}

// Snapping candidates for a vertex at (x, y), within tol world units, best first: fixed points from `fps`
// ({ kind: 'fixed', x, y, d, fp }), the origin ('origin'), then the nearest points of the nullclines ẋ = 0
// ('nullcline-x') and ẏ = 0 ('nullcline-y') and of the axes y = 0 ('axis-x') and x = 0 ('axis-y'), each { kind, x, y, d };
// points before curves, nearer first within each.
export function snapCandidates(x, y, { tol, fps = [], nullclines = true, axes = true } = {}) {
  const out = [];
  for (const p of fps) { const d = Math.hypot(p.x - x, p.y - y); if (d <= tol) out.push({ kind: 'fixed', x: p.x, y: p.y, d, fp: p, rank: 0 }); }
  if (axes) {
    const d0 = Math.hypot(x, y);
    if (d0 <= tol) out.push({ kind: 'origin', x: 0, y: 0, d: d0, rank: 1 });
    if (Math.abs(y) <= tol) out.push({ kind: 'axis-x', x, y: 0, d: Math.abs(y), rank: 2 });
    if (Math.abs(x) <= tol) out.push({ kind: 'axis-y', x: 0, y, d: Math.abs(x), rank: 2 });
  }
  if (nullclines) for (const [kind, h] of [['nullcline-x', fx], ['nullcline-y', gy]]) {
    const q = nearestZeroOf(h, x, y, tol);
    if (q) out.push({ kind, ...q, rank: 2 });
  }
  out.sort((a, b) => a.rank - b.rank || a.d - b.d);
  return out.map(({ rank, ...c }) => c);
}

// A hole round the fixed point p (with p.J, or J measured there) that the linearized flow crosses one way only: a
// polygon whose longest reach from p is about r. Built where the linear part is simplest, z = P w: for a spiral
// J = P [[α, ω], [−ω, α]] P⁻¹, for a node J = P diag(λ₁, λ₂) P⁻¹; there the flow crosses every circle at an angle of at
// least β (sin β = |α|/|λ| for a spiral, 2√(λ₁λ₂)/(λ₁ + λ₂) for a node), so a regular polygon of k ≥ 2π/β sides does too,
// and which side of a line a vector crosses to does not change under z = P w. A circle often will not do: round the
// glycolysis repeller (Strogatz 7.3.2) the flow enters a small circle on two arcs, because J₂₂ < 0.
// → { type: 'polygon', pts } or null (saddle, centre, degenerate, or a node with equal eigenvalues). Only a candidate:
// the nonlinear terms are not in it, and analyzeRegion still checks the flow on it.
export function holeAround(p, r, k = 48) {
  const J = p.J && p.J.every(isFinite) ? p.J : jac(p.x, p.y), [a, b, c, d] = J, tau = a + d, det = a * d - b * c, disc = tau * tau - 4 * det;
  const sc = Math.abs(a) + Math.abs(b) + Math.abs(c) + Math.abs(d);
  if (!(det > 1e-12 * sc * sc) || !(Math.abs(tau) > 1e-9 * sc)) return null;
  let P, sinb;
  if (disc < 0) {
    // J(u + iv) = (α + iω)(u + iv)  ⇒  J [u v] = [u v] [[α, ω], [−ω, α]]
    const al = tau / 2, om = Math.sqrt(-disc) / 2;
    const [u, v] = Math.abs(b) >= Math.abs(c) ? [[b, al - a], [0, om]] : [[al - d, c], [om, 0]];
    P = [u[0], v[0], u[1], v[1]];
    sinb = Math.abs(al) / Math.hypot(al, om);
  } else {
    const s = Math.sqrt(disc), l1 = (tau - s) / 2, l2 = (tau + s) / 2;
    if (!(s > 1e-9 * sc)) return null;
    const vec = l => { const v = Math.abs(b) >= Math.abs(c) ? [b, l - a] : [l - d, c], n = Math.hypot(...v); return [v[0] / n, v[1] / n]; };
    const v1 = vec(l1), v2 = vec(l2);
    P = [v1[0], v2[0], v1[1], v2[1]];
    sinb = 2 * Math.sqrt(l1 * l2) / Math.abs(l1 + l2);
  }
  if (!(sinb > 0) || !P.every(isFinite) || !(Math.abs(P[0] * P[3] - P[1] * P[2]) > 0)) return null;
  const n = Math.min(2000, Math.max(k, Math.ceil(2 * TAU / Math.asin(Math.min(1, sinb)) / 2) * 2));
  // the largest singular value of P: how far the unit circle reaches
  const [p0, p1, p2, p3] = P, A = p0 * p0 + p2 * p2, B = p0 * p1 + p2 * p3, D = p1 * p1 + p3 * p3;
  const smax = Math.sqrt((A + D) / 2 + Math.sqrt(((A - D) / 2) ** 2 + B * B)), w = r / smax, pts = [];
  for (let q = 0; q < n; q++) {
    const cs = w * Math.cos(q * TAU / n), sn = w * Math.sin(q * TAU / n);
    pts.push([p.x + p0 * cs + p1 * sn, p.y + p2 * cs + p3 * sn]);
  }
  return { type: 'polygon', pts };
}

// ----- flow through a boundary curve -----

// the pieces of a curve on which the region's outward normal is continuous: the whole circle, or each edge as a closed
// segment, both its vertices included, each with this edge's normal. u ∈ [0, 1] along a piece.
function piecesOf(C) {
  const sg = C.sigma;
  if (C.type === 'circle') {
    const { cx, cy, r, L } = C;
    return [{ k: 0, len: L, circle: true,
      pt: u => [cx + r * Math.cos(TAU * u), cy + r * Math.sin(TAU * u)],
      nrm: u => [sg * Math.cos(TAU * u), sg * Math.sin(TAU * u)],
      s: u => modL(L * (u - Math.floor(u)), L) }];
  }
  return C.pts.map((a, k) => {
    const b = C.pts[(k + 1) % C.n], nx = sg * C.nv[k][0], ny = sg * C.nv[k][1], len = C.len[k], s0 = C.sv[k], s1 = C.sv[k + 1];
    return { k, len, circle: false,
      pt: u => u === 0 ? [a[0], a[1]] : u === 1 ? [b[0], b[1]] : [a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1])],
      nrm: () => [nx, ny],
      s: u => u === 1 ? s1 : s0 + u * len };
  });
}

const live = c => c === 'in' || c === 'out';

// One scan of curve C at `base` starting samples. Each sample has φ = (ẋ, ẏ)·n with n the region's outward normal and
// an error estimate: φ at the same point moved by a few roundings along n (which also shows rounding noise in the
// field's own formula) plus rounding of the product. Its category: 'in' (φ < −8·error), 'out', 'zero' (within error),
// 'F' (a fixed point: tiny |field| that Newton confirms), 'S' (undefined, or a jump). Arcs between samples are halved
// while the field turns by FL_STEP or more against the boundary; sharp dips of |φ| (touches) and of |field| (fixed points
// of even order) are searched by golden section; sign changes are located by bisection.
function scanCurve(C, base) {
  const pieces = piecesOf(C), R = C.R, L = C.L;
  const floorW = Math.max(1e-10 * R, 8 * EPS * (C.mag + R));
  let evals = 0, M = 0;
  const phiAt = (pc, u) => { evals++; const [x, y] = pc.pt(u), [nx, ny] = pc.nrm(u); return fx(x, y) * nx + gy(x, y) * ny; };
  const mAt = (pc, u) => { evals++; const [x, y] = pc.pt(u); return Math.hypot(fx(x, y), gy(x, y)); };
  const wrapU = (pc, u) => pc.circle ? u - Math.floor(u) : u;
  const mark = q => {
    const k = zeroKind(C, { t: TAU * q.s / L, x: q.x, y: q.y, f: q.f, g: q.g, m: q.m });
    if (k === 'fixed') q.cat = 'F'; else if (k === 'singular') q.cat = 'S';
  };
  const mk = (pc, u) => {
    evals += 3;
    const [x, y] = pc.pt(u), [nx, ny] = pc.nrm(u), f = fx(x, y), g = gy(x, y), m = Math.hypot(f, g);
    const phi = f * nx + g * ny, tau = g * nx - f * ny, d = 8 * EPS * (Math.abs(x) + Math.abs(y) + R);
    let noise = 0;
    for (const sg of [1, -1]) {
      const X = x + sg * d * nx, Y = y + sg * d * ny, v = fx(X, Y) * nx + gy(X, Y) * ny;
      if (isFinite(v)) noise = Math.max(noise, Math.abs(v - phi));
    }
    const err = noise + 8 * EPS * (Math.abs(f) + Math.abs(g));
    const cat = !isFinite(phi) || !isFinite(m) ? 'S' : Math.abs(phi) <= SURE * err ? 'zero' : phi < 0 ? 'in' : 'out';
    const q = { pc, u, s: pc.s(u), x, y, f, g, m, phi, tau, err, cat };
    if (M > 0 && isFinite(m) && m <= 1e-9 * M) mark(q);
    return q;
  };
  // 1. adaptive samples on each piece
  const lists = pieces.map(pc => {
    const n0 = pc.circle ? base : Math.max(16, Math.ceil(base * pc.len / L)), fu = floorW / pc.len, arr = [];
    let prev = mk(pc, 0);
    arr.push(prev);
    for (let i = 1; i <= n0; i++) {
      const stack = [mk(pc, i / n0)];
      while (stack.length) {
        const q = stack[stack.length - 1];
        let turn = 0;
        if (isFinite(prev.m) && isFinite(q.m) && prev.m > 0 && q.m > 0) turn = Math.atan2(prev.phi * q.tau - prev.tau * q.phi, prev.phi * q.phi + prev.tau * q.tau);
        else if (isFinite(prev.m) !== isFinite(q.m)) turn = Infinity;
        const big = !(Math.abs(turn) < FL_STEP);
        if (big && (live(prev.cat) || live(q.cat) || turn === Infinity) && q.u - prev.u > fu && evals < FL_EVALS) { stack.push(mk(pc, (prev.u + q.u) / 2)); continue; }
        // at the finest arc a large turn is a fixed point or a pole or jump on the curve, or the field swinging round a
        // small but nonzero value (then nothing is wrong)
        if (big && isFinite(turn) && q.u - prev.u <= fu) mark(q.m < prev.m ? q : prev);
        arr.push(q); prev = q; stack.pop();
      }
    }
    return arr;
  });
  const all = () => lists.flat();
  // what "small" means for this field on this curve: the median, as for fixed points
  const ms = all().map(q => q.m).filter(isFinite).sort((a, b) => a - b);
  M = ms.length ? ms[ms.length >> 1] : 0;
  for (const q of all()) if (live(q.cat) || q.cat === 'zero') if (isFinite(q.m) && (q.m === 0 || q.m <= 1e-9 * M)) mark(q);
  const extra = pieces.map(() => []);
  const merge = () => pieces.forEach((pc, k) => { if (extra[k].length) { lists[k] = lists[k].concat(extra[k]).sort((a, b) => a.u - b.u); extra[k] = []; } });
  // a circle's samples with the one before the seam put in front, so that a dip at the seam is seen
  const ext = (pc, arr) => pc.circle && arr.length > 2 ? [{ ...arr[arr.length - 2], u: arr[arr.length - 2].u - 1 }, ...arr] : arr;
  const G = (Math.sqrt(5) - 1) / 2;
  const golden = (lo, hi, v) => {
    let p = hi - G * (hi - lo), r = lo + G * (hi - lo), vp = v(p), vr = v(r);
    for (let it = 0; it < 60; it++) {
      if (!isFinite(vp)) return p;
      if (!isFinite(vr)) return r;
      if (vp < vr) { hi = r; r = p; vr = vp; p = hi - G * (hi - lo); vp = v(p); }
      else { lo = p; p = r; vp = vr; r = lo + G * (hi - lo); vr = v(r); }
    }
    return vp < vr ? p : r;
  };
  // 2. |field| dipping to zero (a fixed point of even order, which the angle does not see) or peaking (a pole)
  pieces.forEach((pc, k) => {
    const a3 = ext(pc, lists[k]);
    for (let i = 1; i + 1 < a3.length; i++) {
      const a = a3[i - 1], b = a3[i], c = a3[i + 1];
      if (![a.m, b.m, c.m].every(isFinite) || b.cat === 'F' || b.cat === 'S') continue;
      for (const inv of [false, true]) {
        const val = m => inv ? 1 / m : m, va = val(a.m), vb = val(b.m), vc = val(c.m), near = Math.min(va, vc);
        if (!(vb <= near && vb * 1.1 < Math.max(va, vc))) continue;
        const q = mk(pc, wrapU(pc, golden(a.u, c.u, u => val(mAt(pc, u)))));
        if (q.cat === 'S') { extra[k].push(q); continue; }
        if (!(val(q.m) <= 1e-12 * near)) continue;
        mark(q);
        if (q.cat === 'F' || q.cat === 'S') extra[k].push(q);
      }
    }
  });
  merge();
  // 3. φ dipping towards the other sign between samples: a touch, or two crossings close together
  pieces.forEach((pc, k) => {
    const a3 = ext(pc, lists[k]);
    for (let i = 1; i + 1 < a3.length; i++) {
      const a = a3[i - 1], b = a3[i], c = a3[i + 1];
      if (!(live(b.cat) && a.cat === b.cat && c.cat === b.cat)) continue;
      const sg = b.cat === 'in' ? -1 : 1, va = sg * a.phi, vb = sg * b.phi, vc = sg * c.phi;
      if (!(vb <= Math.min(va, vc) && vb * 1.1 < Math.max(va, vc))) continue;
      const q = mk(pc, wrapU(pc, golden(a.u, c.u, u => sg * phiAt(pc, u))));
      if (q.cat !== b.cat) extra[k].push(q);
    }
  });
  merge();
  // 4. φ within error at neighbouring samples: look between them, so that only a real stretch stays one
  pieces.forEach((pc, k) => {
    const arr = lists[k];
    for (let i = 0; i + 1 < arr.length; i++) {
      const a = arr[i], b = arr[i + 1];
      if (a.cat === 'zero' && b.cat === 'zero' && b.u > a.u) for (let j = 1; j < 5; j++) extra[k].push(mk(pc, a.u + (b.u - a.u) * j / 5));
    }
  });
  merge();
  // 5. an isolated zero: walk towards it from each signed neighbour, halving the distance, while the sign is earned.
  // The sign on the other side of the zero is not assumed: a probe that finds it is kept, and becomes a crossing.
  pieces.forEach((pc, k) => {
    const arr = lists[k], n = arr.length;
    for (let i = 0; i < n; i++) {
      const z = arr[i];
      if (z.cat !== 'zero' || (pc.circle && i === n - 1)) continue;
      z.reach = 0;
      for (const dir of [-1, 1]) {
        let j = i + dir, shift = 0;
        if (pc.circle && j < 0) { j = n - 2; shift = -1; }
        if (j < 0 || j >= n) continue;
        const nb = arr[j], du = nb.u + shift - z.u;
        if (!live(nb.cat) || du === 0) continue;
        let reach = Math.abs(du) * pc.len;
        for (let e = 1; e <= 60 && Math.abs(du) * 2 ** -e * pc.len >= floorW; e++) {
          const q = mk(pc, wrapU(pc, z.u + du * 2 ** -e));
          if (q.cat === nb.cat) { reach = Math.abs(du) * 2 ** -e * pc.len; continue; }
          if (q.cat !== 'zero') extra[k].push(q);
          break;
        }
        z.reach = Math.max(z.reach, reach);
      }
    }
  });
  merge();

  // 6. runs of one category round the curve, starting where one begins
  const seq = [];
  pieces.forEach((pc, k) => { for (const q of lists[k]) if (!(pc.circle && q.u === 1)) seq.push(q); });
  const N = seq.length;
  let i0 = -1;
  for (let i = 0; i < N && i0 < 0; i++) if (live(seq[i].cat) && seq[(i + N - 1) % N].cat !== seq[i].cat) i0 = i;
  for (let i = 0; i < N && i0 < 0; i++) if (seq[(i + N - 1) % N].cat !== seq[i].cat) i0 = i;
  if (i0 < 0) i0 = 0;
  const rot = seq.slice(i0).concat(seq.slice(0, i0)).map((q, j) => ({ q, S: q.s + (j >= N - i0 ? L : 0) }));
  const runs = [];
  for (let j = 0; j < N; j++) {
    const c = rot[j].q.cat;
    if (runs.length && runs[runs.length - 1].cat === c) runs[runs.length - 1].b = j; else runs.push({ cat: c, a: j, b: j });
  }
  for (const r of runs) r.point = rot[r.b].S - rot[r.a].S <= floorW;
  const nr = runs.length, events = [], arcs = [];
  // a place within rounding of a vertex is the vertex
  const snap = S => { const s = modL(S, L); if (C.type === 'polygon') for (const v of C.sv) if (Math.abs(s - v) <= 8 * EPS * L) return v === L ? 0 : v; return s; };
  const at = (S, extraProps = {}) => { const p = pointAt(C, snap(S)); return { which: C.which, s: p.s, x: p.x, y: p.y, ...(p.vertex !== undefined ? { vertex: p.vertex } : { edge: p.edge }), ...extraProps }; };
  const vertexOf = q => C.type === 'polygon' && (q.u === 0 || q.u === 1) ? C.orig[(q.pc.k + q.u) % C.n] : undefined;
  const edgeOf = q => C.type === 'polygon' ? [C.orig[q.pc.k], C.orig[(q.pc.k + 1) % C.n]] : undefined;
  // bisection between samples p and q of one piece on a predicate that holds at p: the place it stops holding
  const bisect = (p, q, holds) => {
    const pc = p.q.pc;
    let ua = p.q.u, ub = q.q.u;
    if (pc.circle && ub <= ua) ub += 1;
    for (let it = 0; it < 64; it++) {
      const um = (ua + ub) / 2;
      if (um === ua || um === ub) break;
      if (holds(wrapU(pc, um))) ua = um; else ub = um;
    }
    const u = (ua + ub) / 2;
    return { S: p.S + (u - p.q.u) * pc.len, u: wrapU(pc, u), pc };
  };
  const runPos = r => { let best = rot[r.a]; for (let j = r.a; j <= r.b; j++) if (Math.abs(rot[j].q.phi) < Math.abs(best.q.phi)) best = rot[j]; return best.S; };
  const B = [];
  for (let j = 1; j <= nr && nr > 1; j++) {
    const X = runs[j - 1], Y = runs[j % nr], p = rot[X.b], q0 = rot[Y.a], q = { q: q0.q, S: q0.S + (j === nr ? L : 0) };
    const sameSpot = q.S - p.S <= floorW;
    if (live(X.cat) && live(Y.cat)) {
      if (sameSpot) { B[j] = p.S; events.push(at(p.S, { kind: 'cross', from: X.cat, to: Y.cat })); continue; }
      const sg = Math.sign(p.q.phi), hit = bisect(p, q, u => Math.sign(phiAt(p.q.pc, u)) === sg);
      const r = mk(hit.pc, hit.u);
      B[j] = hit.S;
      events.push(at(hit.S, r.cat === 'F' ? { kind: 'fixed', from: X.cat, to: Y.cat } : { kind: 'cross', from: X.cat, to: Y.cat }));
    } else if (Y.point && !live(Y.cat)) B[j] = runPos(Y) + (j === nr ? L : 0);
    else if (X.point && !live(X.cat)) B[j] = runPos(X);
    else if (live(X.cat) && Y.cat === 'zero' && !sameSpot) B[j] = bisect(p, q, u => mk(p.q.pc, u).cat !== 'zero').S;
    else if (X.cat === 'zero' && live(Y.cat) && !sameSpot) B[j] = bisect(p, q, u => mk(p.q.pc, u).cat === 'zero').S;
    else B[j] = (p.S + q.S) / 2;
  }
  if (nr === 1) B[1] = L;
  B[0] = B[nr] - L;
  const stretchKind = { zero: 'along', F: 'fixed', S: 'singular' }, arcFlow = { zero: 'along', F: 'fixed', S: 'unknown' };
  for (let j = 0; j < nr; j++) {
    const r = runs[j], s0 = B[j], s1 = B[j + 1];
    if (live(r.cat)) { if (nr === 1) arcs.push({ which: C.which, s0: 0, s1: L, flow: r.cat }); else arcs.push({ which: C.which, s0: snap(s0), s1: snap(s0) + (s1 - s0), flow: r.cat }); continue; }
    if (!r.point || nr === 1) {
      const zeroField = r.cat === 'zero' && rot.slice(r.a, r.b + 1).every(o => o.q.m <= 1e-9 * M);
      const lo = nr === 1 ? 0 : snap(s0), hi = nr === 1 ? L : lo + (s1 - s0), kind = zeroField ? 'F' : r.cat;
      arcs.push({ which: C.which, s0: lo, s1: hi, flow: arcFlow[kind] });
      const a = pointAt(C, lo), b = pointAt(C, hi);
      events.push({ which: C.which, kind: stretchKind[kind], s0: lo, s1: hi, x0: a.x, y0: a.y, x1: b.x, y1: b.y });
      continue;
    }
    // the flow on each side: the nearest signed run, past samples within error of 0 right next to a fixed point
    const side = dir => { for (let k = 1; k < nr; k++) { const o = runs[(j + dir * k + nr * k) % nr]; if (live(o.cat) || !o.point || r.cat === 'zero') return o.cat; } return r.cat; };
    const X = side(-1), Y = side(1), S = s0, samples = rot.slice(r.a, r.b + 1).map(o => o.q);
    const vx = samples.map(vertexOf).find(v => v !== undefined), props = vx !== undefined ? { vertex: vx } : {};
    if (r.cat === 'F') events.push(at(S, { kind: 'fixed', from: X, to: Y, ...props }));
    else if (r.cat === 'S') events.push(at(S, { kind: 'singular', from: X, to: Y, ...props }));
    else if (live(X) && live(Y)) {
      const reach = Math.max(0, ...samples.map(q => q.reach ?? 0));
      if (X === Y) events.push(at(S, { kind: 'touch', side: X, checkedTo: reach, ...props, ...(vx !== undefined ? { along: edgeOf(samples.find(q => vertexOf(q) !== undefined)) } : {}) }));
      else events.push(at(S, { kind: 'cross', from: X, to: Y, ...props }));
    }
  }
  events.sort((a, b) => (a.s ?? a.s0) - (b.s ?? b.s0));
  arcs.sort((a, b) => a.s0 - b.s0);
  const margin = { in: null, out: null };
  for (const q of seq) if (live(q.cat)) {
    const v = Math.abs(q.phi) / q.m, cur = margin[q.cat];
    if (!cur || v < cur.value) margin[q.cat] = { value: v, which: C.which, s: q.s, x: q.x, y: q.y };
  }
  return { which: C.which, ok: evals < FL_EVALS, arcs, events, samples: N, margin };
}

// The flow through one boundary curve ('outer' or 'hole'), scanned at two resolutions that must find the same events.
// → { which, ok, why?, arcs, events, samples, margin }:
//   arcs: [{ which, s0, s1, flow }] covering the curve in order, s1 ≥ s0 (beyond L: through the start); flow 'in' (into
//     the region, earned sign at every sample), 'out', 'along' (φ ≡ 0 within error: the boundary runs along a
//     trajectory), 'fixed' (a stretch of fixed points) or 'unknown' (field undefined).
//   events: point events { which, kind, s, x, y, vertex? | edge? } with kind 'cross' (from, to: the flow changes side;
//     located by bisection, or exactly at a vertex where the two edges disagree), 'touch' (side: the flow is tangent here
//     and on the same side on both sides; checkedTo: the world distance from the point down to which the sign was
//     still checked; at a vertex `along` is the edge [i, j] the field points along), 'fixed' (from, to), 'singular';
//     and stretch events { which, kind: 'along' | 'fixed' | 'singular', s0, s1, x0, y0, x1, y1 }.
//   margin: { in, out }: the smallest |φ|/|field| among the samples on each side, with where.
//   ok false (why) when the two resolutions disagree or the field needs too many samples: then nothing above is a claim.
export function boundaryFlow(region, which) {
  const C = region[which], a = scanCurve(C, 720), b = scanCurve(C, 1009);
  if (!a.ok || !b.ok) return { ...b, ok: false, why: 'the field turns too fast along this curve to follow' };
  const sig = e => [e.kind, e.side, e.from, e.to, e.vertex].join('|'), tol = 1e-6 * C.L;
  const dist = (p, q) => { const d = Math.abs(p - q) % C.L; return Math.min(d, C.L - d); };
  const used = new Set();
  const same = a.events.length === b.events.length && a.events.every(e => {
    const k = b.events.findIndex((o, i) => !used.has(i) && sig(o) === sig(e) && (e.s !== undefined ? dist(e.s, o.s) <= tol : dist(e.s0, o.s0) <= tol && dist(e.s1, o.s1) <= tol));
    if (k < 0) return false;
    used.add(k);
    return true;
  });
  return same ? { ...b, ok: true } : { ...b, ok: false, why: 'two sampling resolutions found different crossings' };
}

// ----- fixed points and singularities inside -----

const sumIdx = fps => {
  let sum = 0, unknown = 0;
  for (const p of fps) { const i = fpIndex(p); if (i === null) unknown++; else sum += i; }
  return { fps, sum, unknown };
};

// The fixed points the app's finder sees in and round the region (Newton seeded from a 65 × 65 grid over the outer
// curve's bounding box and from the nullcline crossings, as for the circle), with `fps` added (e.g. the page's own list).
// → { region, hole, outer: { fps, sum, unknown }, boundary: [{ p, which }], all: [{ p, where, which? }] }: region is
// strictly between the curves,
// hole strictly inside the hole, outer everything inside the outer curve, boundary within 10⁻⁹ of a curve's
// diameter of it. sum adds fpIndex; unknown counts points it cannot say anything about.
export function regionFixedPoints(region, { st = {}, fps = [] } = {}) {
  const all = equilibria(region.bbox, 65, 65, st).fps.slice();
  for (const p of fps) if (!all.some(q => Math.hypot(q.x - p.x, q.y - p.y) <= 1e-7 * region.size)) all.push(p);
  const placed = all.map(p => ({ p, ...pointInRegion(region, p.x, p.y) }));
  const where = w => placed.filter(o => o.where === w).map(o => o.p);
  return {
    region: sumIdx(where('region')), hole: sumIdx(where('hole')), outer: sumIdx([...where('region'), ...where('hole')]),
    boundary: placed.filter(o => o.where === 'boundary').map(o => ({ p: o.p, which: o.which })),
    all: placed.map(o => ({ p: o.p, where: o.where, ...(o.which ? { which: o.which } : {}) })),
  };
}

// Poles, jumps and undefined points of the field inside the region, looked for on a grid of (n + 2)² nodes over its
// bounding box (placed off any symmetric position): a value that is not a number; the direction flipping between
// neighbours by a step that does not shrink when halved 50 times, with |field| not small there (that would be a fixed
// point); |field| peaking without bound between nodes (golden section along the grid line: a pole of even order keeps
// its direction); and, for every cell whose centre is in the region, the field's turns round the cell against the sum
// of the indices of the fixed points `fps` in it (a pole has an index too; so has a fixed point the finder missed),
// measured exactly as curveIndex when the corners alone are not conclusive.
// → [{ kind: 'undefined' | 'pole' | 'jump' | 'index', x, y, index?, sum? }], at most 8.
export function regionBreaks(region, n = 64, fps = []) {
  const { x0, x1, y0, y1 } = region.bbox, hx = (x1 - x0) / n, hy = (y1 - y0) / n, N = n + 2, out = [];
  const X = i => x0 + (i - 0.637) * hx, Y = j => y0 + (j - 0.611) * hy;
  const val = (x, y) => { const f = fx(x, y), g = gy(x, y); return { x, y, f, g, m: Math.hypot(f, g) }; };
  const inside = (x, y) => pointInRegion(region, x, y).where === 'region';
  const node = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const v = node[j * N + i] = val(X(i), Y(j));
    v.in = inside(v.x, v.y);
    if (v.in && !isFinite(v.m)) out.push({ kind: 'undefined', x: v.x, y: v.y });
  }
  const G = (Math.sqrt(5) - 1) / 2, ang = (a, b) => Math.abs(Math.atan2(a.f * b.g - a.g * b.f, a.f * b.f + a.g * b.g));
  let searches = 0;
  const line = get => {
    for (let k = 0; k + 1 < N; k++) {
      const a = get(k), b = get(k + 1);
      if (!a.in || !b.in || !isFinite(a.m) || !isFinite(b.m)) continue;
      // a jump: halve towards the larger turn; at a pole or a jump it never settles
      if (a.m > 0 && b.m > 0 && ang(a, b) >= 1) {
        let p = a, q = b;
        for (let it = 0; it < 50; it++) {
          const c = val((p.x + q.x) / 2, (p.y + q.y) / 2);
          if (!isFinite(c.m)) { p = q = c; break; }
          if (!(c.m > 0)) break;
          if (ang(p, c) >= ang(c, q)) q = c; else p = c;
        }
        const bx = (p.x + q.x) / 2, by = (p.y + q.y) / 2;
        if ((!isFinite(p.m) || (ang(p, q) >= 0.5 && Math.min(p.m, q.m) >= 1e-3 * Math.min(a.m, b.m))) && inside(bx, by))
          out.push({ kind: isFinite(p.m) && Math.max(p.m, q.m) < 1e6 * Math.max(a.m, b.m) ? 'jump' : 'pole', x: bx, y: by });
      }
      // a pole of even order keeps the direction: |field| peaks
      if (k + 2 >= N) continue;
      const c = get(k + 2);
      if (!c.in || !isFinite(c.m) || searches > 2000) continue;
      if (!(b.m >= Math.max(a.m, c.m) && b.m > 1.1 * Math.min(a.m, c.m))) continue;
      searches++;
      const at = t => val(a.x + t * (c.x - a.x), a.y + t * (c.y - a.y));
      let lo = 0, hi = 1, tp = 1 - G, tr = G, p = at(tp), r = at(tr);
      for (let it = 0; it < 60 && isFinite(p.m) && isFinite(r.m); it++) {
        if (p.m > r.m) { hi = tr; tr = tp; r = p; tp = hi - G * (hi - lo); p = at(tp); }
        else { lo = tp; tp = tr; p = r; tr = lo + G * (hi - lo); r = at(tr); }
      }
      const best = !isFinite(p.m) ? p : !isFinite(r.m) ? r : p.m > r.m ? p : r;
      if ((!isFinite(best.m) || best.m >= 1e12 * Math.min(a.m, c.m)) && inside(best.x, best.y)) out.push({ kind: !isFinite(best.m) ? 'undefined' : 'pole', x: best.x, y: best.y });
    }
  };
  for (let j = 0; j < N; j++) line(i => node[j * N + i]);
  for (let i = 0; i < N; i++) line(j => node[j * N + i]);
  // the index of each cell against the fixed points found in it, measured exactly; a cell that disagrees is cut in four,
  // down to 1/16 of its side, so that what is found is in the region and not in a hole the cell reaches into
  let exact = 0;
  const cell = (ax, ay, bx, by, depth) => {
    if (exact >= 400) return;
    const ex = 1e-9 * (bx - ax), ey = 1e-9 * (by - ay);
    let sum = 0;
    for (const p of fps) {
      if (p.x < ax - ex || p.x > bx + ex || p.y < ay - ey || p.y > by + ey) continue;
      const i0 = fpIndex(p);
      if (i0 === null || p.x < ax + ex || p.x > bx - ex || p.y < ay + ey || p.y > by - ey) return;
      sum += i0;
    }
    exact++;
    const r = indexOn(polygonShape({ pts: [[ax, ay], [bx, ay], [bx, by], [ax, by]] }, 'cell', 1).curve);
    if (r.index === sum) return;
    if (r.index === null && !(r.fail && r.fail.kind === 'singular')) return;   // a fixed point on the cell's edge: counted elsewhere
    if (depth < 4) {
      const mx = (ax + bx) / 2, my = (ay + by) / 2;
      for (const [p, q, s, t] of [[ax, ay, mx, my], [mx, ay, bx, my], [ax, my, mx, by], [mx, my, bx, by]])
        if (inside((p + s) / 2, (q + t) / 2) || (r.index === null && inside(r.fail.x, r.fail.y))) cell(p, q, s, t, depth + 1);
      return;
    }
    if (r.index === null) { if (inside(r.fail.x, r.fail.y)) out.push({ kind: 'pole', x: r.fail.x, y: r.fail.y }); return; }
    out.push({ kind: 'index', x: (ax + bx) / 2, y: (ay + by) / 2, index: r.index, sum });
  };
  const wrap = d => d - TAU * Math.round(d / TAU), angle = v => Math.atan2(v.g, v.f);
  for (let j = 0; j + 1 < N; j++) for (let i = 0; i + 1 < N; i++) {
    const cx = X(i) + hx / 2, cy = Y(j) + hy / 2;
    if (!inside(cx, cy)) continue;
    const c = [node[j * N + i], node[j * N + i + 1], node[(j + 1) * N + i + 1], node[(j + 1) * N + i]];
    if (!c.every(v => isFinite(v.m) && v.m > 0)) continue;
    let w = 0, unsure = false;
    for (let k = 0; k < 4; k++) { const d = wrap(angle(c[(k + 1) % 4]) - angle(c[k])); w += d; if (Math.abs(d) > 2 * Math.PI / 3) unsure = true; }
    w = Math.round(w / TAU);
    const ex = 1e-9 * hx, ey = 1e-9 * hy;
    let sum = 0, unknown = false;
    for (const p of fps) {
      if (p.x < X(i) - ex || p.x > X(i + 1) + ex || p.y < Y(j) - ey || p.y > Y(j + 1) + ey) continue;
      const i0 = fpIndex(p);
      if (i0 === null || p.x < X(i) + ex || p.x > X(i + 1) - ex || p.y < Y(j) + ey || p.y > Y(j + 1) - ey) { unknown = true; break; }
      sum += i0;
    }
    if (unknown || (!unsure && w === sum)) continue;
    cell(X(i), Y(j), X(i + 1), Y(j + 1), 0);
  }
  // the same place found along a row, a column or as a cell is one
  const uniq = [];
  for (const b of out) if (!uniq.some(u => Math.hypot(u.x - b.x, u.y - b.y) < 2 * Math.hypot(hx, hy))) uniq.push(b);
  return uniq.slice(0, 8);
}

// ----- everything together -----

const BLOCK_TEXT = {
  leaves: 'The flow leaves the region here.',
  enters: 'The flow enters the region here.',
  along: 'The boundary runs along a trajectory here: the flow neither enters nor leaves (f·n = 0 within rounding).',
  'fixed-on-boundary': 'A fixed point lies on the boundary.',
  'singular-on-boundary': 'The field is undefined or jumps on the boundary.',
  unresolved: 'The flow along this curve could not be resolved: the field turns too fast, or two resolutions disagree.',
  'fixed-inside': 'There are fixed points in the region.',
  'singular-inside': 'The field has a pole or a jump inside the region, or turns round a small square there in a way the fixed points found do not explain (a pole, or a fixed point the finder missed): the theorem cannot be applied.',
  'fixed-point-missing': 'A region with no hole that the flow crosses one way only has index +1, so it must contain a fixed point; none was found. Something was missed: check.',
  'index-contradiction': 'A curve the flow crosses one way only has index +1, and the measured index is not +1. Something is wrong: check.',
  'no-index': 'The index on a boundary curve could not be measured.',
};

// The whole report for a region: index on each curve against the fixed points inside, flow through every curve, poles
// and jumps inside, and what Poincaré–Bendixson allows. opts: st (structure, for the finder), fps (more fixed points to
// count, e.g. the page's), grid (n for regionBreaks, default 64). →
// { index: { outer, hole }        each { index, fail } as curveIndex (hole null without a hole),
//   flow: { outer, hole }         each as boundaryFlow,
//   fixedPoints                   as regionFixedPoints,
//   checks: { outer, hole, region }   each { index, sum, unknown, agree }: the index on the curve (for region: outer
//                                 minus hole) against the sum over the fixed points inside it; agree true / false, or
//                                 null when there is nothing to compare (no index, or points of unknown index),
//   breaks                        as regionBreaks, with the fixed points found,
//   verdict: { trapping, strictlyInward, repelling, strictlyOutward, direction, closedOrbit, blockers, notes, limits } }
// trapping: no sample anywhere on the boundary has the flow leaving, along it, through a fixed point or undefined, every
//   vertex included, and both resolutions agree; the only points allowed where f·n is 0 within error are touches with
//   the flow inward on both sides (by continuity f·n ≤ 0 there, so nothing leaves: Strogatz's own glycolysis pentagon
//   has four, at its corners), listed in limits.touches. strictlyInward: trapping with no touches at all. repelling and
//   strictlyOutward: the same outwards (trapping in backward time).
// direction: 'in' or 'out', the side the blockers are about (trapping or repelling if either holds, else the side with
//   more of the boundary).
// closedOrbit: 'exists' only when trapping or repelling, the region has a hole, no fixed point was found in it or on its
//   boundary, no pole or jump was found inside, and both curves have index +1 as they must; else null.
// blockers: [{ kind, text, which?, s0?, s1?, s?, x?, y?, x0?, y0?, x1?, y1?, fps?, points? }] with kind one of
//   'leaves' | 'enters' (an arc where the flow goes the wrong way), 'along', 'fixed-on-boundary', 'singular-on-boundary',
//   'unresolved', 'fixed-inside' (fps), 'singular-inside' (points), 'fixed-point-missing', 'index-contradiction',
//   'no-index'. Empty when closedOrbit is 'exists'.
// notes: sentences about what was found that is not a blocker.
// limits: { samples, minMargin: { value, which, s, x, y } | null, touches, grid, finder }: the boundary was checked at
//   `samples` points (finer pass, both curves), the flow crossing it at an angle whose sine was at least minMargin.value;
//   fixed points are only those the finder found.
export function analyzeRegion(region, { st = {}, fps = [], grid = 64 } = {}) {
  const index = { outer: curveIndex(region.outer), hole: region.hole ? curveIndex(region.hole) : null };
  const flow = { outer: boundaryFlow(region, 'outer'), hole: region.hole ? boundaryFlow(region, 'hole') : null };
  const fixedPoints = regionFixedPoints(region, { st, fps });
  const breaks = regionBreaks(region, grid, fixedPoints.all.map(o => o.p));
  const cmp = (ix, part) => ({ index: ix, sum: part.sum, unknown: part.unknown, agree: ix === null || part.unknown ? null : ix === part.sum });
  const hi = index.hole ? index.hole.index : 0;
  const checks = {
    outer: cmp(index.outer.index, fixedPoints.outer),
    hole: index.hole ? cmp(index.hole.index, fixedPoints.hole) : null,
    region: cmp(index.outer.index === null || hi === null ? null : index.outer.index - hi, fixedPoints.region),
  };
  return { index, flow, fixedPoints, checks, breaks, verdict: judge(region, index, flow, fixedPoints, breaks, grid) };
}

function judge(region, index, flow, fp, breaks, grid) {
  const fl = [flow.outer, flow.hole].filter(Boolean);
  const only = dir => fl.every(c => c.ok && c.arcs.every(a => a.flow === dir) && c.events.every(e => e.kind === 'touch' && e.side === dir));
  const touches = fl.flatMap(c => c.events.filter(e => e.kind === 'touch'));
  // a fixed point the finder puts on the boundary decides it too, even if no sample landed near it
  const trapping = only('in') && !fp.boundary.length, repelling = only('out') && !fp.boundary.length;
  const length = dir => fl.reduce((t, c) => t + c.arcs.filter(a => a.flow === dir).reduce((u, a) => u + a.s1 - a.s0, 0), 0);
  const direction = trapping ? 'in' : repelling ? 'out' : length('in') >= length('out') ? 'in' : 'out';
  const other = direction === 'in' ? 'out' : 'in';
  const blockers = [], notes = [];
  const block = (kind, props = {}) => blockers.push({ kind, text: BLOCK_TEXT[kind], ...props });
  const ends = (C, a) => { const p = pointAt(C, a.s0), q = pointAt(C, a.s1); return { x0: p.x, y0: p.y, x1: q.x, y1: q.y }; };
  for (const c of fl) {
    const C = region[c.which];
    if (!c.ok) { block('unresolved', { which: c.which }); continue; }
    for (const a of c.arcs) {
      if (a.flow === other) block(direction === 'in' ? 'leaves' : 'enters', { which: c.which, s0: a.s0, s1: a.s1, ...ends(C, a) });
      else if (a.flow === 'along') block('along', { which: c.which, s0: a.s0, s1: a.s1, ...ends(C, a) });
      else if (a.flow === 'fixed') block('fixed-on-boundary', { which: c.which, s0: a.s0, s1: a.s1, ...ends(C, a) });
      else if (a.flow === 'unknown') block('singular-on-boundary', { which: c.which, s0: a.s0, s1: a.s1, ...ends(C, a) });
    }
    for (const e of c.events) {
      if (e.kind === 'fixed' && e.s !== undefined) block('fixed-on-boundary', { which: c.which, s: e.s, x: e.x, y: e.y, ...(e.vertex !== undefined ? { vertex: e.vertex } : {}) });
      if (e.kind === 'singular' && e.s !== undefined) block('singular-on-boundary', { which: c.which, s: e.s, x: e.x, y: e.y });
    }
  }
  for (const b of fp.boundary) if (!blockers.some(k => k.kind === 'fixed-on-boundary' && k.x !== undefined && Math.hypot(k.x - b.p.x, k.y - b.p.y) <= 1e-6 * region.size))
    block('fixed-on-boundary', { which: b.which, x: b.p.x, y: b.p.y });
  const inside = [...fp.region.fps, ...fp.boundary.map(b => b.p)];
  const flowOK = trapping || repelling;
  if (fp.region.fps.length) block('fixed-inside', { fps: fp.region.fps });
  if (breaks.length) block('singular-inside', { points: breaks });
  if (flowOK) {
    const ix = [index.outer, index.hole].filter(Boolean);
    if (ix.some(i => i.index === null)) block('no-index');
    else if (ix.some(i => i.index !== 1)) block('index-contradiction', { index: { outer: index.outer.index, hole: index.hole ? index.hole.index : null } });
    else if (!region.hole) {
      if (!inside.length && !breaks.length) block('fixed-point-missing');
      else notes.push('The flow crosses the boundary one way only, so its index is +1: the fixed points inside must have indices adding up to +1, and there must be at least one.');
    }
  }
  const closedOrbit = flowOK && region.hole && !blockers.length ? 'exists' : null;
  if (closedOrbit) notes.push(`By the Poincaré–Bendixson theorem the region contains a closed orbit${repelling ? ' (the flow leaves the region on every side, so the region traps trajectories in backward time)' : ''}.`);
  if (touches.length) notes.push(`The flow is tangent to the boundary at ${touches.length} point${touches.length > 1 ? 's' : ''}, with the flow going the same way on both sides${touches.length > 1 ? ' of each' : ''}.`);
  let minMargin = null;
  for (const c of fl) { const m = c.margin[direction]; if (m && (!minMargin || m.value < minMargin.value)) minMargin = m; }
  return {
    trapping, strictlyInward: trapping && !touches.length, repelling, strictlyOutward: repelling && !touches.length,
    direction, closedOrbit, blockers, notes,
    limits: {
      samples: fl.reduce((t, c) => t + c.samples, 0), minMargin, touches, grid,
      finder: 'Fixed points are those found by Newton’s method from a 65 × 65 grid over the region and from the nullcline crossings; one the finder misses is not counted.',
    },
  };
}

// ----- fitting a trapping region -----
// A search for a polygon round a fixed point that the flow crosses one way only: a proposer, never a judge. What it
// returns has been through analyzeRegion exactly as a drawn region is, and only that verdict is reported.
// The search: a convex polygon of N vertices containing the fixed point and no other, inside `box`; its cost is the
// worst sine of the angle at which the flow crosses an edge the wrong way (sampled; < 0 means every sample is right),
// lowered by simulated annealing, one vertex at a time. N grows from 3 until the worst sine clears minMargin, so the
// answer is the polygon of fewest vertices with that margin; if none clears it, the one that came nearest.
// Symmetry: a closed orbit round p can only share a symmetry that keeps the sense of rotation, so only the half turn
// about p is looked for, f(2p − z) = −f(z). When the field has it, the intersection of a trapping region with its image
// is a trapping region, so nothing is lost by searching polygons with that symmetry first (N even, half the vertices).
// Free polygons: when no convex polygon does (another fixed point in the hollow of a bent cycle, which every convex
// curve round the cycle would take in), convexity is given up: any polygon that does not cross itself. Such a shape is
// not found from a circle, so this search starts from the flow: a trajectory leaving the point (backwards in time from
// an attractor) is followed until it closes on itself, and the polygon starts as that loop, pushed a little away from
// the point. The loop is only where the search begins; it is not evidence of anything, and without one this class is
// skipped.
// Direction: inward round a repeller (the region traps), outward round an attractor (it traps in backward time).
// Before any polygon, circles centred on the point are tried (one number to choose, and nothing is simpler to read):
// where the flow mostly turns round the point, as in a polar system, a polygon would need very many sides.

const fitRandom = seed => { let s = seed % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
// the largest of sgn · f·n/|f| over the closed edge a → b of a counterclockwise polygon, n its outward normal
function fitEdge(a, b, sgn, m) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy), nx = dy / len, ny = -dx / len;
  let w = -1;
  for (let i = 0; i <= m; i++) {
    const t = i / m, x = a[0] + t * dx, y = a[1] + t * dy, u = fx(x, y), v = gy(x, y), h = Math.hypot(u, v);
    const c = h > 0 && isFinite(h) ? sgn * (u * nx + v * ny) / h : 1;   // a fixed point or a pole on the edge: the worst
    if (c > w) w = c;
  }
  return w;
}
const fitInside = (pts, x, y) => {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < xj + (y - yj) * (xi - xj) / (yi - yj)) c = !c;
  }
  return c;
};
// do the open segments a–b and c–d cross or touch?
function fitCross(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
  return d1 * d2 <= 0 && d3 * d4 <= 0;
}
// counterclockwise, inside the box, round p and round none of the others; and convex, or (free) only not crossing itself
function fitValid(pts, p, others, box, free) {
  const n = pts.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 1) % n], q = pts[i], b = pts[(i + 1) % n];
    if (q[0] < box.x0 || q[0] > box.x1 || q[1] < box.y0 || q[1] > box.y1) return false;
    if (!free) { if (!((q[0] - a[0]) * (b[1] - q[1]) - (q[1] - a[1]) * (b[0] - q[0]) > 0)) return false; continue; }
    area += q[0] * b[1] - b[0] * q[1];
    if (!(Math.hypot(b[0] - q[0], b[1] - q[1]) > 0)) return false;
    for (let j = i + 2; j < n; j++) if (!(i === 0 && j === n - 1) && fitCross(q, b, pts[j], pts[(j + 1) % n])) return false;
  }
  if (free && !(area > 0)) return false;
  return fitInside(pts, p.x, p.y) && !others.some(o => fitInside(pts, o.x, o.y));
}
const fitWorst = (pts, sgn, m) => Math.max(...pts.map((a, i) => fitEdge(a, pts[(i + 1) % pts.length], sgn, m)));
function fitDistance(pts, x, y) {
  let d = Infinity;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const u = l2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0;
    d = Math.min(d, Math.hypot(x - a[0] - u * dx, y - a[1] - u * dy));
  });
  return d;
}
// does the field turn into its opposite under the half turn about p? Sampled round p; a claim about the samples only,
// and one that costs nothing if wrong, since what is found is checked without it.
function fitHalfTurn(p, box, rnd) {
  const r = Math.min(box.x1 - box.x0, box.y1 - box.y0) / 2;
  let n = 0;
  for (let i = 0; i < 40; i++) {
    const dx = r * (2 * rnd() - 1), dy = r * (2 * rnd() - 1);
    const a = [fx(p.x + dx, p.y + dy), gy(p.x + dx, p.y + dy)], b = [fx(p.x - dx, p.y - dy), gy(p.x - dx, p.y - dy)];
    if (![...a, ...b].every(isFinite)) continue;
    const sc = Math.hypot(...a) + Math.hypot(...b);
    if (Math.hypot(a[0] + b[0], a[1] + b[1]) > 1e-9 * sc) return false;
    n++;
  }
  return n >= 20;
}
// The loop a trajectory from next to p settles on, followed by arc length (forwards for sgn > 0): [[x, y], …] round p
// once, or null if it leaves the box, stops, or has not closed to within a hundredth of the box after 400 turns' worth
// of steps.
function fitLoop(p, sgn, box, rnd) {
  const size = Math.min(box.x1 - box.x0, box.y1 - box.y0), h = size / 400, th0 = TAU * rnd();
  const v = (x, y) => { const u = fx(x, y), w = gy(x, y), m = Math.hypot(u, w); return m > 0 && isFinite(m) ? [sgn * u / m, sgn * w / m] : null; };
  let x = p.x + 2 * h * Math.cos(th0), y = p.y + 2 * h * Math.sin(th0), turn = 0, loop = [], prev = null;
  for (let i = 0; i < 400000; i++) {
    const k1 = v(x, y), k2 = k1 && v(x + h * k1[0] / 2, y + h * k1[1] / 2), k3 = k2 && v(x + h * k2[0] / 2, y + h * k2[1] / 2), k4 = k3 && v(x + h * k3[0], y + h * k3[1]);
    if (!k4) return null;
    const nx = x + h / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]), ny = y + h / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
    if (nx < box.x0 || nx > box.x1 || ny < box.y0 || ny > box.y1) return null;
    turn += Math.atan2((x - p.x) * (ny - p.y) - (y - p.y) * (nx - p.x), (x - p.x) * (nx - p.x) + (y - p.y) * (ny - p.y));
    x = nx; y = ny;
    loop.push([x, y]);
    if (Math.abs(turn) >= TAU) {
      // once round: closed if it is back where the last turn ended
      if (prev && Math.hypot(x - prev[0], y - prev[1]) < 0.01 * size && loop.length > 8) return loop;
      prev = [x, y]; turn = 0; loop = [];
    }
  }
  return null;
}
// N points of the loop chosen so that the polygon through them stays as near the loop as it can (start with three,
// then add, each time, the loop's point furthest from the polygon so far: the tight bends get their vertices first),
// each then moved the distance d out of the loop along its normal there. Moving them away from p instead would slide
// a point along the loop wherever the loop runs towards p.
function fitFromLoop(loop, p, N, d, sym) {
  const step = Math.max(1, Math.floor(loop.length / 600)), Q = loop.filter((_, i) => i % step === 0), L = Q.length;
  if (L < 2 * N) return null;
  let area = 0;
  Q.forEach((a, i) => { const b = Q[(i + 1) % L]; area += a[0] * b[1] - b[0] * a[1]; });
  const o = area > 0 ? 1 : -1;
  const idx = [0, Math.floor(L / 3), Math.floor(2 * L / 3)];
  const off = (q, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, u = l2 > 0 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2)) : 0;
    return Math.hypot(q[0] - a[0] - u * dx, q[1] - a[1] - u * dy);
  };
  while (idx.length < N) {
    let far = -1, at = -1, after = 0;
    for (let k = 0; k < idx.length; k++) {
      const i0 = idx[k], i1 = idx[(k + 1) % idx.length], n = (i1 - i0 + L) % L;
      for (let m = 1; m < n; m++) { const e = off(Q[(i0 + m) % L], Q[i0], Q[i1]); if (e > far) { far = e; at = (i0 + m) % L; after = k; } }
    }
    if (at < 0) return null;
    idx.splice(after + 1, 0, at);
  }
  const pts = idx.map(j => {
    const a = Q[(j + L - 2) % L], q = Q[j], b = Q[(j + 2) % L], tx = b[0] - a[0], ty = b[1] - a[1], m = Math.hypot(tx, ty) || 1;
    return [q[0] + o * d * ty / m, q[1] - o * d * tx / m];
  });
  if (o < 0) pts.reverse();   // counterclockwise
  if (sym) for (let i = 0; i < N / 2; i++) pts[i + N / 2] = [2 * p.x - pts[i][0], 2 * p.y - pts[i][1]];
  return pts;
}
function fitAnneal({ p, others, box, N, sym, free, sgn, iters, rnd, init = null, seeded = false }) {
  if (seeded && !init) return null;
  const scale = Math.min(box.x1 - box.x0, box.y1 - box.y0) / 4;
  let R0 = Math.min(scale, 0.9 * Math.min(p.x - box.x0, box.x1 - p.x, p.y - box.y0, box.y1 - p.y));
  for (const o of others) R0 = Math.min(R0, 0.5 * Math.hypot(o.x - p.x, o.y - p.y));
  if (!(R0 > 0)) return null;
  const ph = TAU * rnd(), half = N / 2, wide = init ? 0.15 : 1;   // from a loop: small moves only
  const pts = init || Array.from({ length: N }, (_, i) => [p.x + R0 * Math.cos(ph + TAU * i / N), p.y + R0 * Math.sin(ph + TAU * i / N)]);
  if (!fitValid(pts, p, others, box, free)) return null;
  const edge = i => fitEdge(pts[i], pts[(i + 1) % N], sgn, 24);
  const w = pts.map((_, i) => edge(i));
  let cur = Math.max(...w), best = cur, bestPts = pts.map(q => q.slice());
  for (let it = 0; it < iters; it++) {
    const left = 1 - it / iters, T = 0.05 * wide * left * left, sig = scale * wide * (0.3 * left + 0.01);
    const k = Math.floor(rnd() * N) % N, k2 = (k + half) % N, old = pts[k], old2 = sym ? pts[k2] : null;
    pts[k] = [old[0] + sig * fitGauss(rnd), old[1] + sig * fitGauss(rnd)];
    if (sym) pts[k2] = [2 * p.x - pts[k][0], 2 * p.y - pts[k][1]];
    if (!fitValid(pts, p, others, box, free)) { pts[k] = old; if (sym) pts[k2] = old2; continue; }
    const touched = sym ? [(k + N - 1) % N, k, (k2 + N - 1) % N, k2] : [(k + N - 1) % N, k], was = touched.map(i => w[i]);
    for (const i of touched) w[i] = edge(i);
    const now = Math.max(...w);
    if (now <= cur || rnd() < Math.exp((cur - now) / (T + 1e-9))) {
      cur = now;
      if (cur < best) { best = cur; bestPts = pts.map(q => q.slice()); }
    } else { pts[k] = old; if (sym) pts[k2] = old2; touched.forEach((i, j) => { w[i] = was[j]; }); }
  }
  return { pts: bestPts, worst: best };
}
const fitGauss = rnd => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(TAU * rnd());

// the worst of sgn · f·n/|f| on the circle of radius R round p, 360 samples
function fitCircleWorst(p, R, sgn) {
  let w = -1;
  for (let i = 0; i < 360; i++) {
    const c = Math.cos(TAU * i / 360), s = Math.sin(TAU * i / 360), x = p.x + R * c, y = p.y + R * s, u = fx(x, y), v = gy(x, y), h = Math.hypot(u, v);
    const q = h > 0 && isFinite(h) ? sgn * (u * c + v * s) / h : 1;
    if (q > w) w = q;
  }
  return w;
}
// The circle round p crossed at the largest angle, its radius rounded as the polygon's coordinates are, with a hole
// and analyzeRegion's report, as fitVerify. → { outer, r, margin, a, full } or null.
function fitCircle({ p, others, box, sgn, st, fps, minMargin }) {
  let Rmax = Math.min(p.x - box.x0, box.x1 - p.x, p.y - box.y0, box.y1 - p.y);
  for (const o of others) Rmax = Math.min(Rmax, Math.hypot(o.x - p.x, o.y - p.y));
  if (!(Rmax > 0)) return null;
  let R = 0, worst = 0;
  for (let k = 1; k < 80; k++) { const w = fitCircleWorst(p, Rmax * k / 80, sgn); if (w < worst) { worst = w; R = Rmax * k / 80; } }
  if (!R) return null;
  const unit = 10 ** Math.floor(Math.log10(Rmax)), target = Math.max(worst / 2, -minMargin);
  let partial = null;
  for (const step of [unit, unit / 2, unit / 10, unit / 100, 0]) {
    let r = step ? +(Math.round(R / step) * step).toPrecision(12) : R;
    if (step && r >= Rmax) r = +(Math.floor(R / step) * step).toPrecision(12);
    if (!(r > 0) || r >= Rmax) continue;
    const w = fitCircleWorst(p, r, sgn);
    if (!(w < 0) || w > target) continue;
    // a centre the finder put within rounding of an axis is on it
    const tidy = v => Math.abs(v) < 1e-9 * Rmax ? 0 : v;
    const outer = { type: 'circle', cx: tidy(p.x), cy: tidy(p.y), r };
    for (const k of [0.1, 0.02, 0.004]) {
      const hr = +(k * r).toPrecision(2), hole = holeAround(p, hr), mr = hole ? makeRegion(outer, hole) : null;
      if (!mr || !mr.ok) continue;
      const a = analyzeRegion(mr.region, { st, fps });
      if (a.verdict.closedOrbit === 'exists') return { outer, r: hr, margin: -w, a, full: true };
    }
    if (!partial) {
      const mr = makeRegion(outer), a = mr.ok ? analyzeRegion(mr.region, { st, fps }) : null;
      if (a && (sgn > 0 ? a.verdict.trapping : a.verdict.repelling)) partial = { outer, r: null, margin: -w, a, full: false };
    }
  }
  return partial;
}

// The found polygon with its coordinates rounded to as few digits as still pass, a hole built round p by holeAround,
// and analyzeRegion's report on the two. → { outer, r, margin, a, full } (full: a closed orbit is claimed; otherwise the
// outer curve alone is crossed one way only and no hole round p passed), or null.
function fitVerify(found, { p, others, box, sym, free, sgn, st, fps, minMargin }) {
  const size = Math.min(box.x1 - box.x0, box.y1 - box.y0), unit = 10 ** Math.floor(Math.log10(size / 2));
  const N = found.length;
  let partial = null;
  const mirror = pts => { if (sym) for (let i = 0; i < N / 2; i++) pts[i + N / 2] = [+(2 * p.x - pts[i][0]).toPrecision(12), +(2 * p.y - pts[i][1]).toPrecision(12)]; return pts; };
  const cost = pts => fitValid(pts, p, others, box, free) ? fitWorst(pts, sgn, 96) : 2;
  // rounding may spend the margin down to minMargin, or half of it when there was less than twice that
  const target = Math.max(fitWorst(found, sgn, 96) / 2, -minMargin);
  for (const step of [unit / 10, unit / 100, unit / 1000, 0]) {
    const rd = v => step ? +(Math.round(v / step) * step).toPrecision(12) : v;
    const pts = mirror(found.map(q => [rd(q[0]), rd(q[1])]));
    let worst = cost(pts);
    // on the lattice, each vertex in turn to whichever of its eight neighbours is best, until none helps
    for (let pass = 0, moved = true; step && moved && pass < 6; pass++) {
      moved = false;
      for (let i = 0; i < (sym ? N / 2 : N); i++) {
        const [x0, y0] = pts[i];
        let at = [x0, y0];
        for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
          if (!dx && !dy) continue;
          pts[i] = [rd(x0 + dx * step), rd(y0 + dy * step)]; mirror(pts);
          const c = cost(pts);
          if (c < worst) { worst = c; at = pts[i]; moved = true; }
        }
        pts[i] = at; mirror(pts);
      }
    }
    if (!(worst < 0) || worst > target) continue;
    const outer = { type: 'polygon', pts }, alone = makeRegion(outer);
    if (!alone.ok) continue;
    let room = fitDistance(pts, p.x, p.y);
    for (const o of others) room = Math.min(room, Math.hypot(o.x - p.x, o.y - p.y));
    for (const k of [0.1, 0.02, 0.004]) {
      const r = +(k * room).toPrecision(2), hole = r > 0 ? holeAround(p, r) : null, mr = hole ? makeRegion(outer, hole) : null;
      if (!mr || !mr.ok) continue;
      const a = analyzeRegion(mr.region, { st, fps });
      if (a.verdict.closedOrbit === 'exists') return { outer, r, margin: -worst, a, full: true };
    }
    if (!partial) {
      const a = analyzeRegion(alone.region, { st, fps });
      if (sgn > 0 ? a.verdict.trapping : a.verdict.repelling) partial = { outer, r: null, margin: -worst, a, full: false };
    }
  }
  return partial;
}

// The search, one polygon size at a time, so that a page can draw between steps: yields { x, y, n, symmetric, free } before
// each size (n 0: circles; free: not held convex) and returns the result (see fitRegion).
export function* fitRegionSteps({ box, st = {}, fps = [], maxN = 12, maxFree = 24, minMargin = 0.05, seed = 1, iters = 20000, restarts = 2 } = {}) {
  const rnd = fitRandom(seed), frame = makeRegion({ type: 'polygon', pts: [[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]] });
  if (!frame.ok) return { ok: false, why: 'The window has no area.' };
  const all = regionFixedPoints(frame.region, { st, fps }).all.map(e => e.p);
  if (!all.length) return { ok: false, why: 'No fixed point was found in the window, and a closed orbit has to go round one.' };
  const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
  // round a node or a spiral only: a hole can be built there, and its index is +1
  const cands = all.filter(p => p.x > box.x0 && p.x < box.x1 && p.y > box.y0 && p.y < box.y1 && holeAround(p, 1))
    .sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy)).slice(0, 3);
  if (!cands.length) return { ok: false, why: 'No node or spiral was found in the window to build a region round.' };
  let best = null, partial = null;
  const done = (v, p, sgn, sym, free = false) => ({
    ok: true, outer: v.outer, hole: v.full ? { type: 'around', x: p.x, y: p.y, r: v.r } : null,
    fp: { x: p.x, y: p.y }, direction: sgn > 0 ? 'in' : 'out', symmetric: sym, convex: !free, n: v.outer.pts ? v.outer.pts.length : 0, margin: v.margin,
    closedOrbit: v.a.verdict.closedOrbit, analysis: v.a,
  });
  for (const p of cands) {
    const J = jac(p.x, p.y), sgn = J[0] + J[3] > 0 ? 1 : -1, others = all.filter(q => q !== p);
    const ctx = { p, others, box, sgn, st, fps, minMargin };
    const halfTurn = fitHalfTurn(p, box, rnd);
    yield { x: p.x, y: p.y, n: 0, symmetric: true };
    const c = fitCircle(ctx);
    if (c && c.full && c.margin >= minMargin) return done(c, p, sgn, true);
    if (c && c.full) best = { v: c, p, sgn, sym: true };
    if (c && !c.full && (!partial || c.margin > partial.v.margin)) partial = { v: c, p, sgn, sym: true };
    // convex first, then free; with the half turn first in each
    const classes = [...(halfTurn ? [[true, false]] : []), [false, false], ...(halfTurn ? [[true, true]] : []), [false, true]];
    let skipFree = false, loop;
    for (const [sym, free] of classes) {
      if (!sym && skipFree) { skipFree = false; continue; }
      if (free && loop === undefined) loop = fitLoop(p, sgn, box, rnd);
      if (free && !loop) break;
      let negative = false;
      for (let N = free ? 6 : sym ? 4 : 3; N <= (free ? maxFree : maxN); N += free || sym ? 2 : 1) {
        yield { x: p.x, y: p.y, n: N, symmetric: sym, free };
        let r = null;
        for (let k = 0; k < restarts; k++) {
          if (k && r && r.worst > 0.15 && !free) break;   // nowhere near: a second start is not worth its time
          const q = fitAnneal({ p, others, box, N, sym, free, sgn, iters, rnd, seeded: free, init: free && fitFromLoop(loop, p, N, (k ? 0.06 : 0.025) * Math.min(box.x1 - box.x0, box.y1 - box.y0), sym) });
          if (q && (!r || q.worst < r.worst)) r = q;
        }
        if (!r && free) continue;   // so few points of the loop make a polygon that crosses itself: more may not
        if (!r) break;
        if (r.worst < 0) {
          negative = true;
          const v = fitVerify(r.pts, { ...ctx, sym, free });
          if (v && v.full && v.margin >= minMargin) return done(v, p, sgn, sym, free);
          if (v && v.full && (!best || v.margin > best.v.margin)) best = { v, p, sgn, sym, free };
          if (v && !v.full && (!partial || v.margin > partial.v.margin)) partial = { v, p, sgn, sym, free };
        }
        if (N >= (free ? 16 : sym ? 8 : 6) && !negative) break;   // still crossed the wrong way: more vertices will not turn it
      }
      if (best) break;
      // a convex N-gon that traps gives, cut by its image, a symmetric one of at most 2N sides: none found, none to find
      skipFree = sym && !negative;
    }
    if (best) break;
  }
  const got = best || partial;
  if (got) return done(got.v, got.p, got.sgn, got.sym, got.free);
  return {
    ok: false, tried: cands.map(p => ({ x: p.x, y: p.y })),
    why: `No circle round a fixed point and no convex polygon of up to ${maxN} vertices or other polygon of up to ${maxFree} was found in the window that the flow crosses one way only. That is a search that failed, not a proof: a closed orbit is not ruled out.`,
  };
}

// A region the flow crosses one way only, found by search and checked by analyzeRegion. box { x0, x1, y0, y1 } bounds
// the vertices; st and fps as for analyzeRegion. →
// { ok: true, outer: { type: 'circle', cx, cy, r } | { type: 'polygon', pts }, hole: { type: 'around', x, y, r } | null (the hole holeAround builds
//   round fp with that r; null when none passed, and then no closed orbit is claimed), fp, direction: 'in' | 'out',
//   symmetric (the curve is its own image under the half turn about fp), convex (false: a polygon from the
//   free class), n (vertices; 0 for a circle), margin (the
//   smallest sine of the angle at which the flow crosses the outer curve, over 97 samples an edge or 360 round a circle), closedOrbit and analysis: analyzeRegion's }
// or { ok: false, why }. The same seed gives the same polygon.
export function fitRegion(opts) {
  const it = fitRegionSteps(opts);
  for (;;) { const s = it.next(); if (s.done) return s.value; }
}

// ---------- mass-action reaction network ----------
// Hárs–Tóth: a polynomial system is realizable iff every negative term in ẋ contains x (and likewise for y).
// Signs of parameter-dependent coefficients come from the current slider values.

function buildCRN() {
  if (model.polar) return { err: 'Reaction networks are read from the ẋ, ẏ form; switch the equation form to check one.' };
  if (model.crnErr) return { err: `Not a polynomial system: ${model.crnErr}.` };
  const groups = new Map();
  [model.polyF, model.polyG].forEach((poly, i) => {
    for (const m of poly) {
      const k = `${m.a}|${m.b}|${m.key}`;
      if (!groups.has(k)) groups.set(k, { a: m.a, b: m.b, f: m.f, c: [0, 0] });
      groups.get(k).c[i] += m.n;
    }
  });
  const rx = [], bad = [];
  for (const g of groups.values()) {
    const F = Object.entries(g.f).reduce((acc, [k, p]) => acc * Math.pow(factorVal(k), p), 1);
    if (!isFinite(F)) return { err: 'A coefficient is undefined at these parameter values.' };
    const v = g.c.map(c => c * F);
    if (Math.abs(v[0]) < 1e-12 && Math.abs(v[1]) < 1e-12) continue;
    const merged = mergeReaction(g, v);
    if (merged) { rx.push(merged); continue; }
    for (const i of [0, 1]) {
      if (Math.abs(v[i]) < 1e-12) continue;
      const r = [g.a, g.b], p = [g.a, g.b];
      p[i] += Math.sign(v[i]);
      if (p[i] < 0) { bad.push(i); continue; }
      rx.push({ r, p, num: g.c[i] / Math.sign(v[i]), f: g.f });
    }
  }
  if (bad.length) {
    const i = bad[0], n = symHtml(model.vars[i]);
    return { err: `No mass-action network: the ${n}&#775; equation has a negative term without ${n} (a negative cross-effect).` };
  }
  rx.sort((A, B) => (A.r[0] + A.r[1]) - (B.r[0] + B.r[1]) || B.r[0] - A.r[0]);
  return { rx };
}

// one reaction for a monomial shared by both equations, when the coefficients are in a small integer ratio
function mergeReaction(g, v) {
  if (Math.abs(v[0]) < 1e-12 || Math.abs(v[1]) < 1e-12) return null;
  const ratio = g.c[0] / g.c[1];
  for (let q = 1; q <= 6; q++) {
    const p = Math.round(ratio * q);
    if (!p || Math.abs(p) > 6 || Math.abs(p / q - ratio) > 1e-9 * Math.abs(ratio)) continue;
    const d = v[0] / p > 0 ? [p, q] : [-p, -q];
    const prod = [g.a + d[0], g.b + d[1]];
    if (prod[0] < 0 || prod[1] < 0) return null;
    return { r: [g.a, g.b], p: prod, num: g.c[0] / d[0], f: g.f };
  }
  return null;
}

// `scale`: what the value is small against; rounding noise prints as 0, a tiny true value does not
const fmt = (v, scale = 1) => { if (!isFinite(v)) return String(v); if (Math.abs(v) < 1e-9 * scale) return '0'; return String(+v.toPrecision(3)); };

// ---------- bifurcation diagram ----------
// Sweep one parameter over a range. At each value: fixed points (Newton from a grid over the window), classified;
// branches are linked by nearest neighbour between consecutive values. Stable limit cycles: long forward
// integration, then a Poincaré return map. Polar systems with θ-independent ṙ get exact cycle radii (roots of ṙ).
// `coord` is the plotted coordinate: 'x', 'y' or 'r'.

const project = (coord, x, y) => coord === 'x' ? x : coord === 'y' ? y : Math.hypot(x, y);

// a sweep of `name` over [min, max] in the window box: sample(i) fills the i-th of N values, finish() links branches
function bifSweep(name, min, max, box, { N = 241, coord = 'x', cycles = true, conservative = false } = {}) {
  const span = Math.max(box.x1 - box.x0, box.y1 - box.y0);
  const padX = 0.05 * (box.x1 - box.x0), padY = 0.05 * (box.y1 - box.y0);
  const inBox = q => q.x > box.x0 - padX && q.x < box.x1 + padX && q.y > box.y0 - padY && q.y < box.y1 + padY;
  const polarCycles = cycles ? polarCycleFn(coord) : null;
  // closed orbits of a center's family are not limit cycles: with `conservative` set, do not go looking
  const d = { name, min, max, N, mus: [], fps: [], cyc: [], segs: null, marks: [], box, span, done: false, conservative };
  const sample = i => {
    const mu = min + (max - min) * i / (N - 1), saved = P[name];
    P[name] = mu;
    try {
      const fps = findFixedPoints(box, 12).filter(inBox);
      d.mus[i] = mu; d.fps[i] = fps;
      d.cyc[i] = !cycles || conservative ? [] : polarCycles ? polarCycles(box) : i % 2 === 0 ? findCycles(box, fps, coord) : [];
    } finally { P[name] = saved; }
  };
  const finish = () => { linkBranches(d, coord); d.done = true; };
  return { d, sample, finish };
}

function findCycles(box, fps, coord) {
  const span = Math.max(box.x1 - box.x0, box.y1 - box.y0), w = box.x1 - box.x0, h = box.y1 - box.y0;
  const seeds = fps.filter(q => q.stab === 'unstable').map(q => [q.x + 0.013 * span, q.y + 0.007 * span]);
  seeds.push([box.x0 + 0.27 * w, box.y0 + 0.71 * h], [box.x0 + 0.79 * w, box.y0 + 0.31 * h]);
  const opt = {
    box: { x0: box.x0 - span, x1: box.x1 + span, y0: box.y0 - span, y1: box.y1 + span },
    maxSteps: 2500, maxDist: 0.01 * span, tol: 1e-6 * span, stopSpeed: 1e-5 * span, noClose: true,
  };
  const out = [];
  for (const [sx, sy] of seeds) {
    const pts = integrateDP(sx, sy, 1, opt), n = pts.length / 2;
    if (n < 400) continue;
    const ex = pts[pts.length - 2], ey = pts[pts.length - 1];
    if (ex < opt.box.x0 || ex > opt.box.x1 || ey < opt.box.y0 || ey > opt.box.y1) continue;
    const range = (a, b) => {
      let lo = Infinity, hi = -Infinity;
      for (let k = a; k < b; k++) { const c = project(coord, pts[2 * k], pts[2 * k + 1]); if (c < lo) lo = c; if (c > hi) hi = c; }
      return [lo, hi];
    };
    const k0 = Math.floor(0.6 * n), k1 = Math.floor(0.8 * n), A = range(k0, k1), B = range(k1, n);
    const tol = 0.02 * (B[1] - B[0]) + 1e-4 * span;
    if (Math.abs(A[0] - B[0]) > tol || Math.abs(A[1] - B[1]) > tol) continue;   // still transient
    let xr = [Infinity, -Infinity], yr = [Infinity, -Infinity];
    for (let k = k1; k < n; k++) { const x = pts[2 * k], y = pts[2 * k + 1]; xr = [Math.min(xr[0], x), Math.max(xr[1], x)]; yr = [Math.min(yr[0], y), Math.max(yr[1], y)]; }
    const size = Math.max(xr[1] - xr[0], yr[1] - yr[0]);
    if (size < 2e-3 * span) continue;                                           // collapsed onto a point
    // one exact period from the tail's end, then the Poincaré return map on both sides of the orbit:
    // a point displaced by δ comes back displaced by δ' with |δ'/δ| = Floquet multiplier. A centre's family returns
    // to the same orbit (ratio 1); an attracting cycle pulls both sides in (ratio clearly below 1).
    const loop = returnLoop(ex, ey, opt, size);
    if (!loop) continue;
    const { p, t, sec } = loop, nx = -sec.vy, ny = sec.vx, del = 0.05 * size;
    let mult = 0;
    for (const sg of [1, -1]) {
      const r = returnLoop(ex + sg * del * nx, ey + sg * del * ny, opt, size, sec);
      if (!r) { mult = Infinity; break; }
      const X = r.p[r.p.length - 2], Y = r.p[r.p.length - 1];
      mult = Math.max(mult, ((X - ex) * nx + (Y - ey) * ny) / (sg * del));
    }
    if (!(mult < 0.9)) continue;                                                // not clearly attracting: a centre's family, or too close to a Hopf point
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < t.length; k++) { const c = project(coord, p[2 * k], p[2 * k + 1]); if (c < lo) lo = c; if (c > hi) hi = c; }
    if (!out.some(c => Math.abs(c.lo - lo) < tol && Math.abs(c.hi - hi) < tol)) out.push({ lo, hi, stable: true, period: t[t.length - 1], mult });
  }
  return out;
}

// integrate from (x, y) until the orbit first comes back through the transverse section `sec`
// (default: the section through (x, y) itself); returns points, times and the section
function returnLoop(x, y, opt, size, sec) {
  if (!sec) {
    const f0 = fx(x, y), g0 = gy(x, y), sp = Math.hypot(f0, g0);
    if (!(sp > 0)) return null;
    sec = { ox: x, oy: y, vx: f0 / sp, vy: g0 / sp };
  }
  const { ox, oy, vx, vy } = sec, times = [];
  let left = false, sPrev = 0, hit = false, frac = 1;
  const pts = integrateDP(x, y, 1, { ...opt, maxSteps: 3000, times, stop: (X, Y) => {
    const dx = X - ox, dy = Y - oy, s = dx * vx + dy * vy;
    if (!left) { if (Math.hypot(dx, dy) > 6 * opt.maxDist) left = true; sPrev = s; return false; }
    const cross = sPrev < 0 && s >= 0 && Math.abs(dy * vx - dx * vy) < 0.3 * size;
    if (cross) { hit = true; frac = sPrev / (sPrev - s); }   // where in the last step the section was crossed
    sPrev = s;
    return cross;
  } });
  if (!hit || times.length < 20) return null;
  // cut the last step at the crossing: an overshoot of one step adds div·Δt to the integral, enough to fake a multiplier
  const n = times.length, ax = pts[2 * n - 4], ay = pts[2 * n - 3];
  pts[2 * n - 2] = ax + frac * (pts[2 * n - 2] - ax); pts[2 * n - 1] = ay + frac * (pts[2 * n - 1] - ay);
  times[n - 1] = times[n - 2] + frac * (times[n - 1] - times[n - 2]);
  return { p: pts, t: times, sec };
}

function polarCycleFn(coord) {
  if (!model.polar) return null;
  const R = model.R;
  for (const r of [0.3, 0.7, 1.3]) {
    const a = R(r, 0, P);
    for (const t of [1, 2.5, 4]) if (!(Math.abs(R(r, t, P) - a) <= 1e-9 * (1 + Math.abs(a)))) return null;
  }
  return box => {
    const rmax = Math.max(...[[box.x0, box.y0], [box.x1, box.y0], [box.x0, box.y1], [box.x1, box.y1]].map(([x, y]) => Math.hypot(x, y)));
    const out = [], n = 400;
    let r0 = rmax * 1e-3, v0 = R(r0, 0, P);
    for (let k = 1; k <= n; k++) {
      const r1 = rmax * k / n, v1 = R(r1, 0, P);
      if (isFinite(v0) && isFinite(v1) && v0 * v1 < 0) {
        let a = r0, b = r1, fa = v0;
        for (let it = 0; it < 50; it++) { const m = (a + b) / 2, fm = R(m, 0, P); if (fa * fm <= 0) b = m; else { a = m; fa = fm; } }
        const rs = (a + b) / 2, hh = 1e-6 * (1 + rs), slope = R(rs + hh, 0, P) - R(rs - hh, 0, P);
        // if θ̇ vanishes somewhere on the circle it carries fixed points: an invariant circle, not a limit cycle
        let sg = 0, rotates = true;
        for (let q = 0; q < 64 && rotates; q++) { const sq = Math.sign(model.T(rs, q * Math.PI / 32, P)); if (!sq || (sg && sq !== sg)) rotates = false; sg = sq; }
        if (rotates) out.push(coord === 'r' ? { lo: rs, hi: rs, stable: slope < 0 } : { lo: -rs, hi: rs, stable: slope < 0 });
      }
      r0 = r1; v0 = v1;
    }
    return out;
  };
}

// ---------- chapter 7: limit cycles on the phase plane, and time series ----------
// Stable cycles attract long forward integrations; an unstable cycle is a stable one of the reversed field (−f, −g), so
// the same search runs backwards in time. A semi-stable cycle attracts from one side only and is found by neither as
// a limit cycle: it comes out 'undecided' or 'neutral' at best. Each cycle found is measured through an exact Poincaré
// section crossing: period, amplitude, and the multiplier two ways, as the return map's slope and as exp(∮ div f dt).

// one Dormand–Prince 5(4) step of size h along dir·field: [x, y, error estimate]
function dpStep(x, y, h, dir) {
  const k1x = dir * fx(x, y), k1y = dir * gy(x, y);
  const k2x = dir * fx(x + h * k1x / 5, y + h * k1y / 5), k2y = dir * gy(x + h * k1x / 5, y + h * k1y / 5);
  const x3 = x + h * (3 * k1x + 9 * k2x) / 40, y3 = y + h * (3 * k1y + 9 * k2y) / 40;
  const k3x = dir * fx(x3, y3), k3y = dir * gy(x3, y3);
  const x4 = x + h * (44 / 45 * k1x - 56 / 15 * k2x + 32 / 9 * k3x), y4 = y + h * (44 / 45 * k1y - 56 / 15 * k2y + 32 / 9 * k3y);
  const k4x = dir * fx(x4, y4), k4y = dir * gy(x4, y4);
  const x5 = x + h * (19372 / 6561 * k1x - 25360 / 2187 * k2x + 64448 / 6561 * k3x - 212 / 729 * k4x);
  const y5 = y + h * (19372 / 6561 * k1y - 25360 / 2187 * k2y + 64448 / 6561 * k3y - 212 / 729 * k4y);
  const k5x = dir * fx(x5, y5), k5y = dir * gy(x5, y5);
  const x6 = x + h * (9017 / 3168 * k1x - 355 / 33 * k2x + 46732 / 5247 * k3x + 49 / 176 * k4x - 5103 / 18656 * k5x);
  const y6 = y + h * (9017 / 3168 * k1y - 355 / 33 * k2y + 46732 / 5247 * k3y + 49 / 176 * k4y - 5103 / 18656 * k5y);
  const k6x = dir * fx(x6, y6), k6y = dir * gy(x6, y6);
  const nx = x + h * (35 / 384 * k1x + 500 / 1113 * k3x + 125 / 192 * k4x - 2187 / 6784 * k5x + 11 / 84 * k6x);
  const ny = y + h * (35 / 384 * k1y + 500 / 1113 * k3y + 125 / 192 * k4y - 2187 / 6784 * k5y + 11 / 84 * k6y);
  const k7x = dir * fx(nx, ny), k7y = dir * gy(nx, ny);
  const ex = h * (71 / 57600 * k1x - 71 / 16695 * k3x + 71 / 1920 * k4x - 17253 / 339200 * k5x + 22 / 525 * k6x - 1 / 40 * k7x);
  const ey = h * (71 / 57600 * k1y - 71 / 16695 * k3y + 71 / 1920 * k4y - 17253 / 339200 * k5y + 22 / 525 * k6y - 1 / 40 * k7y);
  return [nx, ny, Math.hypot(ex, ey)];
}

// Dormand–Prince along dir·field with time stamps (elapsed, ≥ 0). Ends ('end') after maxSteps ('steps'), outside box
// ('box'), at rest ('rest'), when the step collapses ('stuck'), or ('event') at the first crossing of the section sec
// { ox, oy, vx, vy, leave, width } in the direction v, after first going `leave` away from (ox, oy) and within `width`
// of it along the line. The crossing is located inside the step by the Illinois method on the step length, so its time
// is as good as the integration itself.
function flow(x, y, dir, opt, sec = null) {
  const { box, maxSteps, maxDist, tol, span } = opt;
  const pts = [x, y], ts = [0];
  let t = 0, h = NaN, left = !sec, sPrev = 0, end = 'steps', hit = null, steps = 0;
  const sOf = (X, Y) => (X - sec.ox) * sec.vx + (Y - sec.oy) * sec.vy;
  const locate = (xa, ya, h0, sa, sb) => {
    let lo = 0, hi = h0, flo = sa, fhi = sb, side = 0, tau = h0, X, Y;
    [X, Y] = dpStep(xa, ya, h0, dir);
    for (let it = 0; it < 60 && fhi !== 0; it++) {
      tau = (lo * fhi - hi * flo) / (fhi - flo);
      [X, Y] = dpStep(xa, ya, tau, dir);
      const s = sOf(X, Y);
      if (s === 0 || hi - lo <= 8 * Number.EPSILON * h0) break;
      if (s < 0) { lo = tau; flo = s; if (side < 0) fhi /= 2; side = -1; }
      else { hi = tau; fhi = s; if (side > 0) flo /= 2; side = 1; }
    }
    return { x: X, y: Y, tau };
  };
  if (sec) sPrev = sOf(x, y);
  for (let tries = 0; steps < maxSteps; tries++) {
    if (tries > 3 * maxSteps) { end = 'stuck'; break; }
    const sp = Math.hypot(fx(x, y), gy(x, y));
    if (!(sp > 0)) { end = 'rest'; break; }
    h = Math.min(h > 0 ? h : maxDist / sp, maxDist / sp);
    const [nx, ny, err] = dpStep(x, y, h, dir);
    if (!isFinite(err) || !isFinite(nx) || !isFinite(ny)) { h /= 4; if (h * sp < 1e-15 * span) { end = 'stuck'; break; } continue; }
    if (err <= tol || h * sp < 1e-13 * span) {
      if (sec) {
        const s = sOf(nx, ny);
        if (!left) { if (Math.hypot(nx - sec.ox, ny - sec.oy) > sec.leave) left = true; }
        else if (sPrev < 0 && s >= 0 && Math.abs((ny - sec.oy) * sec.vx - (nx - sec.ox) * sec.vy) < sec.width) {
          const L = locate(x, y, h, sPrev, s);
          hit = { x: L.x, y: L.y, t: t + L.tau };
          pts.push(L.x, L.y); ts.push(hit.t); steps++; end = 'event';
          break;
        }
        sPrev = s;
      }
      x = nx; y = ny; t += h; steps++;
      pts.push(x, y); ts.push(t);
      if (x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1) { end = 'box'; break; }
    }
    h *= Math.min(5, Math.max(0.2, 0.9 * Math.pow(tol / (err || 1e-300), 0.2)));
  }
  return { pts, ts, end, hit, steps };
}

function distToPolyline(x, y, p) {
  let best = Infinity;
  for (let k = 0; k + 3 < p.length; k += 2) {
    const ax = p[k], ay = p[k + 1], bx = p[k + 2] - ax, by = p[k + 3] - ay, L2 = bx * bx + by * by;
    const u = L2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * bx + (y - ay) * by) / L2)) : 0;
    best = Math.min(best, Math.hypot(x - ax - u * bx, y - ay - u * by));
  }
  return best;
}
// two closed polylines that trace the same curve (each point of one close to the other)
function sameLoop(a, c) {
  if (Math.abs(a.size - c.size) > 0.05 * Math.max(a.size, c.size)) return false;
  const n = c.pts.length / 2, tol = 0.02 * Math.max(a.size, c.size);
  for (let k = 0; k < 24; k++) { const i = Math.floor(k * n / 24); if (distToPolyline(c.pts[2 * i], c.pts[2 * i + 1], a.pts) > tol) return false; }
  return true;
}

function cycleCtx(b, budget) {
  const span = Math.max(b.x1 - b.x0, b.y1 - b.y0), sd = symbolicDiv();
  const div = sd && sd.zero ? () => 0 : sd ? (x, y) => sd.fn(x, y, P) : (x, y) => { const J = jac(x, y); return J[0] + J[3]; };
  return { b, span, budget, div, box: { x0: b.x0 - span, x1: b.x1 + span, y0: b.y0 - span, y1: b.y1 + span }, maxDist: 0.01 * span, tol: 1e-7 * span, loopSteps: 40000 };
}

// Run from (sx, sy) along dir·field in chunks of doubling length until the two halves of the last chunk cover the same
// ranges of x and y (a periodic tail). null if it leaves the box, comes to rest, shrinks onto a point or runs out of
// budget; { known } if it lands on a cycle in `known`; else { x, y, size } at the end of the tail.
function settle(sx, sy, dir, ctx, known) {
  let x = sx, y = sy, used = 0, chunk = 1500;
  const opt = { box: ctx.box, maxDist: ctx.maxDist, tol: ctx.tol, span: ctx.span };
  while (used < ctx.budget) {
    const r = flow(x, y, dir, { ...opt, maxSteps: Math.min(chunk, ctx.budget - used) });
    used += r.steps;
    if (r.end !== 'steps') return null;
    const p = r.pts, n = p.length / 2, half = n >> 1;
    if (n < 40) return null;
    const rng = (a, c) => {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let k = a; k < c; k++) { const X = p[2 * k], Y = p[2 * k + 1]; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; }
      return [x0, x1, y0, y1];
    };
    const A = rng(0, half), B = rng(half, n), size = Math.max(B[1] - B[0], B[3] - B[2]);
    x = p[2 * n - 2]; y = p[2 * n - 1];
    if (size < 2e-3 * ctx.span) return null;
    for (const c of known) if (distToPolyline(x, y, c.pts) < 0.01 * c.size) return { known: c };
    const tl = 0.02 * size + 1e-4 * ctx.span;
    if (A.every((a, k) => Math.abs(a - B[k]) < tl)) return { x, y, size };
    chunk *= 2;
  }
  return null;
}

// extreme of v(t) near sample k: the vertex of the parabola through k − 1, k, k + 1 (samples are a step apart)
function vertex(ts, vs, k, sgn) {
  if (k <= 0 || k >= vs.length - 1) return vs[k];
  const t0 = ts[k - 1], t1 = ts[k], t2 = ts[k + 1], v0 = vs[k - 1], v1 = vs[k], v2 = vs[k + 1];
  const d1 = (v1 - v0) / (t1 - t0), d2 = (v2 - v1) / (t2 - t1), a = (d2 - d1) / (t2 - t0);
  if (!(sgn * a < 0)) return v1;
  const tm = (t0 + t1) / 2 - d1 / (2 * a), b0 = d1 - a * (t0 + t1);   // v = v0 + b0 (t − t0) + a (t² − t0²) form
  const val = v0 + b0 * (tm - t0) + a * (tm * tm - t0 * t0);
  return sgn > 0 ? Math.max(v1, val) : Math.min(v1, val);
}

// Measure the closed orbit through (x, y), a point at the end of a periodic tail found along dir·field. The section is
// the line through it across the flow; u is the position along that line. P(u) is the return map: its slope by central
// difference (m1, and one side at a time), its fixed point by chord-Newton, the orbit through that fixed point traced at
// the base tolerance and 1000 times tighter (the two periods give the error). In the run's own time direction:
//   attracting  — both one-sided slopes and exp(∮ div dt) below 0.95, and the two multiplier estimates agree;
//   neutral     — exp(∮ div dt) within 10⁻³ of 1 and both sides return to within 2 %: a centre's family, or a cycle
//                 too close to non-hyperbolic to tell; never reported as a limit cycle;
//   undecided   — anything else (near a Hopf point; a semi-stable cycle, whose sides disagree).
function measureCycle(x, y, dir, ctx, size) {
  const lopt = { box: ctx.box, maxSteps: ctx.loopSteps, maxDist: Math.min(ctx.maxDist, 0.02 * size), tol: ctx.tol, span: ctx.span };
  const f0 = dir * fx(x, y), g0 = dir * gy(x, y), sp = Math.hypot(f0, g0);
  if (!(sp > 0)) return null;
  const sec = { ox: x, oy: y, vx: f0 / sp, vy: g0 / sp, leave: 0.05 * size, width: 0.3 * size }, nX = -sec.vy, nY = sec.vx;
  const loop = (u, tight = false) => {
    const r = flow(x + u * nX, y + u * nY, dir, tight ? { ...lopt, tol: lopt.tol * 1e-3, maxDist: lopt.maxDist / 4, maxSteps: 4 * lopt.maxSteps } : lopt, sec);
    return r.hit ? { ...r, u: (r.hit.x - x) * nX + (r.hit.y - y) * nY, T: r.hit.t } : null;
  };
  const L0 = loop(0);
  if (!L0) return null;
  const del = 0.01 * size, Lp = loop(del), Lm = loop(-del);
  let m1 = NaN, rp = NaN, rm = NaN;
  if (Lp && Lm) { m1 = (Lp.u - Lm.u) / (2 * del); rp = (Lp.u - L0.u) / del; rm = (L0.u - Lm.u) / del; }
  let u = 0, Pu = L0.u, best = L0;
  if (isFinite(m1) && Math.abs(1 - m1) > 1e-3) for (let it = 0; it < 6 && Math.abs(Pu - u) > 1e-12 * ctx.span; it++) {
    const un = u + Math.max(-3 * del, Math.min(3 * del, (Pu - u) / (1 - m1))), L = loop(un);
    if (!L || Math.abs(L.u - un) >= Math.abs(Pu - u)) break;
    u = un; Pu = L.u; best = L;
  }
  const tight = loop(u, true);
  if (!tight) return null;
  const T = tight.T;
  // the period's error: the tolerance (two runs), plus how far the start may still be from the cycle times dT/du
  const dTdu = Lp ? Math.abs(Lp.T - L0.T) / del : 0, Terr = Math.abs(tight.T - best.T) + dTdu * Math.abs(Pu - u);
  const p = tight.pts, ts = tight.ts, n = ts.length;
  let I = 0;
  for (let k = 1, dPrev = ctx.div(p[0], p[1]); k < n; k++) { const d = ctx.div(p[2 * k], p[2 * k + 1]); I += 0.5 * (dPrev + d) * (ts[k] - ts[k - 1]); dPrev = d; }
  const m2 = Math.exp(dir * I);     // multiplier in the run's time direction
  // (the slope of an orientation-preserving map is ≥ 0; a strongly attracting cycle's comes out as rounding noise about 0)
  const agree = Math.abs(m1 - m2) <= 0.05 + 0.3 * Math.max(m1, m2);
  const attract = rp < 0.95 && rm < 0.95 && m2 < 0.95 && m1 > -0.05 && agree;
  const neutral = Math.abs(m2 - 1) < 1e-3 && Math.abs(rp - 1) < 0.02 && Math.abs(rm - 1) < 0.02;
  const stability = attract ? (dir > 0 ? 'stable' : 'unstable') : neutral ? 'neutral' : 'undecided';
  // forward-time order and numbers
  const pts = new Float64Array(2 * n), tf = new Float64Array(n);
  for (let k = 0; k < n; k++) { const i = dir > 0 ? k : n - 1 - k; pts[2 * k] = p[2 * i]; pts[2 * k + 1] = p[2 * i + 1]; tf[k] = dir > 0 ? ts[k] : T - ts[i]; }
  const ext = coord => {
    const vs = new Float64Array(n);
    for (let k = 0; k < n; k++) vs[k] = coord === 'x' ? pts[2 * k] : coord === 'y' ? pts[2 * k + 1] : Math.hypot(pts[2 * k], pts[2 * k + 1]);
    let iMin = 0, iMax = 0;
    for (let k = 1; k < n; k++) { if (vs[k] < vs[iMin]) iMin = k; if (vs[k] > vs[iMax]) iMax = k; }
    return [vertex(tf, vs, iMin, -1), vertex(tf, vs, iMax, 1)];
  };
  const X = ext('x'), Y = ext('y'), b = ctx.b;
  const inside = X[0] >= b.x0 && X[1] <= b.x1 && Y[0] >= b.y0 && Y[1] <= b.y1;
  const inView = X[1] >= b.x0 && X[0] <= b.x1 && Y[1] >= b.y0 && Y[0] <= b.y1;
  const why = attract ? '' : neutral ? 'returns to itself: a centre\'s family, or a cycle too close to non-hyperbolic to tell'
    : !(rp < 1 === rm < 1) ? 'one side approaches and the other leaves: possibly semi-stable'
    : Math.abs(m2 - 1) < 0.05 || Math.abs(m1 - 1) < 0.05 ? 'multiplier within 5 % of 1: too close to decide (near a Hopf point?)'
    : !agree ? `the two multiplier estimates disagree (${fmt(m1)} and ${fmt(m2)})`
    : 'not clearly attracting from both sides';
  return {
    pts, t: tf, period: T, periodErr: Terr, x: X, y: Y, r: ext('r'), size: Math.max(X[1] - X[0], Y[1] - Y[0]),
    stability, multiplier: Math.pow(m2, dir), mapMultiplier: Math.pow(m1, dir), logMultiplier: I,
    exact: false, found: dir > 0 ? 'forward' : 'backward', inside, inView, note: why,
    section: { x: x + u * nX, y: y + u * nY, nx: nX, ny: nY },
  };
}

// a closed orbit of a reversible system that is its own mirror image cannot attract or repel: it is one of a family
function selfMirror(c, st) {
  const maps = [];
  if (st.revY) maps.push((x, y) => [x, -y]);
  if (st.revX) maps.push((x, y) => [-x, y]);
  const n = c.pts.length / 2;
  return maps.some(R => {
    for (let k = 0; k < 24; k++) { const i = Math.floor(k * n / 24), [X, Y] = R(c.pts[2 * i], c.pts[2 * i + 1]); if (distToPolyline(X, Y, c.pts) > 0.01 * c.size) return false; }
    return true;
  });
}

// Polar form with ṙ independent of θ: cycles are the circles where ṙ changes sign and θ̇ keeps one sign; stability
// from the sign change itself; T = ∮ dθ/|θ̇| by the trapezoid rule (spectrally accurate for a smooth periodic integrand),
// doubled until it settles; multiplier exp(ṙ′(r*)·T). A double root of ṙ (semi-stable) has no sign change: not listed.
function polarExactCycles(b) {
  if (!polarCycleFn('r')) return null;
  const R = model.R, T = model.T, cycles = [];
  const rmax = Math.max(...[[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]].map(([x, y]) => Math.hypot(x, y))), n = 400;
  let r0 = rmax * 1e-3, v0 = R(r0, 0, P);
  for (let k = 1; k <= n; k++) {
    const r1 = rmax * k / n, v1 = R(r1, 0, P);
    if (isFinite(v0) && isFinite(v1) && v0 * v1 < 0) {
      let a = r0, c = r1, fa = v0;
      for (let it = 0; it < 60; it++) { const m = (a + c) / 2, fm = R(m, 0, P); if (fa * fm <= 0) c = m; else { a = m; fa = fm; } }
      const rs = (a + c) / 2, stable = v0 > 0;
      let sg = 0, lo = Infinity, hi = 0, rotates = true;
      for (let q = 0; q < 1024 && rotates; q++) {
        const w = T(rs, 2 * Math.PI * q / 1024, P), s = Math.sign(w);
        if (!s || !isFinite(w) || (sg && s !== sg)) rotates = false;
        sg = s; lo = Math.min(lo, Math.abs(w)); hi = Math.max(hi, Math.abs(w));
      }
      if (rotates && lo > 1e-9 * hi) {
        const per = N => { let s = 0; for (let q = 0; q < N; q++) s += 1 / Math.abs(T(rs, 2 * Math.PI * q / N, P)); return 2 * Math.PI * s / N; };
        let N = 64, Tp = per(N), Tn = per(2 * N);
        while (Math.abs(Tn - Tp) > 1e-12 * Tn && N < 65536) { N *= 2; Tp = Tn; Tn = per(2 * N); }
        const hh = 1e-6 * rs, slope = (R(rs + hh, 0, P) - R(rs - hh, 0, P)) / (2 * hh);
        const pts = new Float64Array(2 * 257);
        for (let q = 0; q <= 256; q++) { const th = sg * 2 * Math.PI * q / 256; pts[2 * q] = rs * Math.cos(th); pts[2 * q + 1] = rs * Math.sin(th); }
        cycles.push({ pts, period: Tn, periodErr: Math.abs(Tn - Tp), x: [-rs, rs], y: [-rs, rs], r: [rs, rs], radius: rs, size: 2 * rs,
          stability: stable ? 'stable' : 'unstable', multiplier: Math.exp(slope * Tn), mapMultiplier: Math.exp(slope * Tn), logMultiplier: slope * Tn,
          exact: true, found: 'roots of ṙ', inside: rs <= Math.min(-b.x0, b.x1, -b.y0, b.y1), inView: true, note: '' });
      }
    }
    r0 = r1; v0 = v1;
  }
  return { status: 'exact', cycles, neutral: [],
    text: 'ṙ does not depend on θ: the cycles are the circles where ṙ changes sign, read exactly. A double root of ṙ (a semi-stable cycle) has no sign change and is not listed.' };
}

// 3. Limit cycles at the current parameter values, in the window b. fps: the fixed points found (equilibria().fps),
// st: detectStructure's result. Seeds: a little off each unstable fixed point (forward) and each stable one (backward),
// points just inside the window's edge and two inside it (both ways), then both sides of every cycle found, run the
// other way: between two nested cycles of one kind lies one of the other kind, or a fixed point.
// Returns { status, cycles, neutral, text }:
//   status 'exact' (polar, ṙ independent of θ) | 'searched' | 'skipped' (Hamiltonian, or E conserved: no limit cycles);
//   cycles: inner to outer, each { pts (closed polyline x0, y0, x1, y1, … in forward time), t (time of each point),
//     period, periodErr, x: [min, max], y: [min, max], r: [min, max] (distance from the origin), size,
//     stability 'stable' | 'unstable' | 'undecided', multiplier (exp ∮ div f dt, forward time), mapMultiplier (slope of
//     the return map), logMultiplier (∮ div f dt), exact, found ('forward' | 'backward' | 'roots of ṙ'), inside (whole
//     cycle in the window), inView (some of it), note, section };
//   neutral: closed orbits that return to themselves (a centre's family, or one we cannot tell from it), not cycles.
// Semi-stable cycles are not found as such (they attract from one side only); an 'undecided' entry may be one.
export function limitCycles(b, fps = [], st = {}, { budget = 60000 } = {}) {
  if (st.hamiltonian) return { status: 'skipped', cycles: [], neutral: [], text: 'div f = 0: the flow keeps areas, so no orbit attracts or repels its neighbours. Closed orbits come in families; none is a limit cycle.' };
  if (st.E && st.E.conserved) return { status: 'skipped', cycles: [], neutral: [], text: 'E is conserved: closed orbits are level curves of E, which come in families; none is a limit cycle.' };
  if (model.polar) { const ex = polarExactCycles(b); if (ex) return ex; }
  const ctx = cycleCtx(b, budget), span = ctx.span, w = b.x1 - b.x0, h = b.y1 - b.y0;
  let queue = [];
  for (const p of fps) {
    if (p.inView === false) continue;
    if (p.stab === 'unstable') queue.push([p.x + 0.013 * span, p.y + 0.007 * span, 1]);
    if (p.stab === 'stable') queue.push([p.x + 0.013 * span, p.y + 0.007 * span, -1]);
  }
  for (const [u, v] of [[0.02, 0.02], [0.5, 0.02], [0.98, 0.02], [0.98, 0.5], [0.98, 0.98], [0.5, 0.98], [0.02, 0.98], [0.02, 0.5], [0.27, 0.71], [0.79, 0.31]])
    for (const dir of [1, -1]) queue.push([b.x0 + u * w, b.y0 + v * h, dir]);
  const cycles = [], neutral = [];
  for (let round = 0; round < 4 && queue.length; round++) {
    const next = [];
    for (const [sx, sy, dir] of queue) {
      const s = settle(sx, sy, dir, ctx, [...cycles, ...neutral]);
      if (!s || s.known) continue;
      const c = measureCycle(s.x, s.y, dir, ctx, s.size);
      if (!c) continue;
      if (c.stability !== 'neutral' && selfMirror(c, st)) { c.stability = 'neutral'; c.note = 'its own mirror image under the time-reversal symmetry: one of a family'; }
      const twin = [...cycles, ...neutral].find(q => sameLoop(q, c));
      if (twin) {
        if (twin.stability !== c.stability && twin.stability !== 'neutral') { twin.stability = 'undecided'; twin.note = 'found both forward and backward in time'; }
        continue;
      }
      (c.stability === 'neutral' ? neutral : cycles).push(c);
      if (c.stability !== 'neutral') for (const sg of [1, -1]) next.push([c.section.x + sg * 0.02 * c.size * c.section.nx, c.section.y + sg * 0.02 * c.size * c.section.ny, -dir]);
    }
    queue = next;
  }
  cycles.sort((p, q) => p.size - q.size);
  const n = cycles.length;
  return { status: 'searched', cycles, neutral,
    text: `${n ? `${n} cycle${n > 1 ? 's' : ''}` : 'No limit cycle'} found by integrating forward (stable) and backward (unstable) in time. Semi-stable cycles cannot be found this way; a cycle with multiplier near 1 is reported as undecided.` };
}

// The closed orbit a trajectory from (x, y) settles on, if any: the trajectory is continued from there until its tail
// is periodic, then measured as in limitCycles (stability 'neutral' for an orbit of a centre's family, which is still a
// closed orbit with a period). Returns { cycle, settled, distance, text }: settled when (x, y) is within 1 % of the
// cycle's size from it; cycle null if no periodic tail was reached.
export function cycleThrough(x, y, b, { budget = 60000 } = {}) {
  const ctx = cycleCtx(b, budget), s = settle(x, y, 1, ctx, []);
  if (!s) return { cycle: null, settled: false, distance: NaN, text: 'Does not settle on a closed orbit (it comes to rest, leaves the view, or is still changing).' };
  const c = measureCycle(s.x, s.y, 1, ctx, s.size);
  if (!c) return { cycle: null, settled: false, distance: NaN, text: 'No clean return through a section: no period measured.' };
  const d = distToPolyline(x, y, c.pts) / c.size;
  return { cycle: c, settled: d < 0.01, distance: d, text: `Period ${fmt(c.period)} ± ${fmt(c.periodErr, c.period)}${d < 0.01 ? '' : ' (of the orbit it is approaching)'}.` };
}

// 4. A trajectory with its time stamps, for x(t), y(t) panels: forward part (t ≥ 0) and backward part (t ≤ 0, in the
// order integrated, from 0 down), each { t, x, y } as Float64Arrays, plus r and θ (θ unwrapped, continuous) for a polar
// model; the same integrator and steps as trajectory(). period: cycleThrough from the end of the forward part (null if
// opts.period is false). Adaptive steps: t is uneven.
export function trajectorySeries(x, y, b, px, { maxSteps = 6000, closed = false, symplectic = false, period = true } = {}) {
  const part = dir => {
    const times = [], pts = trajectory(x, y, dir, maxSteps, b, px, { closed, symplectic, times });
    const n = Math.min(pts.length / 2, times.length), out = { t: new Float64Array(n), x: new Float64Array(n), y: new Float64Array(n) };
    for (let k = 0; k < n; k++) { out.t[k] = dir * times[k]; out.x[k] = pts[2 * k]; out.y[k] = pts[2 * k + 1]; }
    if (model.polar) {
      out.r = new Float64Array(n); out.theta = new Float64Array(n);
      let prev = Math.atan2(y, x), th = prev;
      for (let k = 0; k < n; k++) {
        const a = Math.atan2(out.y[k], out.x[k]);
        let d = a - prev;
        if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI;
        th += k ? d : 0; prev = a;
        out.r[k] = Math.hypot(out.x[k], out.y[k]); out.theta[k] = th;
      }
    }
    return out;
  };
  const fwd = part(1), bwd = part(-1), n = fwd.t.length;
  return { fwd, bwd, polar: !!model.polar, period: period && n ? cycleThrough(fwd.x[n - 1], fwd.y[n - 1], b) : null };
}

// ---------- chapter 7: averaging (7.6) and Liénard systems (7.4) ----------
// Both read a single second-order equation ẍ = F(x, ẋ): typed in that form, or as ẋ = y, ẏ = F(x, y).

const secondOrder = () => !model.polar && model.jsonF === model.vars[1];
const fieldScale = b => {
  const s = samplePoints(b, 200).map(([x, y]) => { const J = jac(x, y); return Math.abs(J[0]) + Math.abs(J[1]) + Math.abs(J[2]) + Math.abs(J[3]); }).filter(isFinite).sort((p, q) => p - q);
  return s.length ? s[s.length >> 1] : 0;
};

// 5. Averaging for ẍ + ω₀²x + h(x, ẋ) = 0 (Strogatz 7.6). ω₀² = −∂F/∂x at the origin; everything else, h = −(F + ω₀²x),
// is the perturbation, whatever symbols it is written with. With τ = ω₀t the equation is x'' + x + h̃ = 0,
// h̃(x, x') = h(x, ω₀x')/ω₀². Strogatz's convention: x = r cos θ, x' = −r sin θ, θ = τ + φ; to first order
// dr/dτ = ⟨h̃ sin θ⟩ and r dφ/dτ = ⟨h̃ cos θ⟩ (eq. 7.6.53, with his ε folded into h̃), averaged over θ ∈ [0, 2π).
// Check: van der Pol h̃ = ε(x² − 1)x' gives dr/dτ = εr(4 − r²)/8; Duffing h̃ = εx³ gives r dφ/dτ = 3εr³/8, a frequency
// that rises with amplitude, as a hardening spring should. In t: ṙ = ω₀⟨h̃ sin θ⟩, frequency ω = ω₀(1 + ⟨h̃ cos θ⟩/r).
// The prediction is only as good as h̃ is small against the linear terms (size r): eps = max over θ of |h̃|/r.
// Returns { ok: false, reason ('form' | 'not-centre' | 'not-equilibrium'), text } or { ok: true, omega0, how, eps (max
// over the radii in view), roots: [{ r (amplitude of x), stable, slope (of ṙ), omega, period, eps }], neutral (ṙ ≡ 0 to
// first order), curve: { r, dr (= ṙ), dphi (= φ̇), eps } over r ∈ (0, rmax], text }.
export function averaging(b, { n = 400, N = 256 } = {}) {
  const v = model.vars, no = (reason, text) => ({ ok: false, reason, text });
  if (model.polar) return no('form', 'Averaging reads ẍ = F(x, ẋ), typed as such or as ẋ = y, ẏ = F(x, y); the polar form is not read.');
  if (!secondOrder()) return no('form', `Averaging reads one second-order equation: ẋ must be ${v[1]}, and ${v[1]}̇ = F(${v[0]}, ${v[1]}).`);
  const F = (x, y) => model.g(x, y, P), span = Math.max(b.x1 - b.x0, b.y1 - b.y0), sc = fieldScale(b);
  let w2 = NaN, how = 'symbolic';
  const sym = ceClosed(() => ['D', model.jsonG, v[0]]);
  if (sym) try { w2 = -closedFn(sym.json)(0, 0, P); } catch { w2 = NaN; }
  if (!isFinite(w2)) { how = 'finite-differences'; const hh = 1e-6 * span; w2 = -(F(hh, 0) - F(-hh, 0)) / (2 * hh); }
  const F0 = F(0, 0);
  if (!isFinite(F0) || Math.abs(F0) > 1e-9 * sc * span) return no('not-equilibrium', `The origin is not an equilibrium (F(0, 0) = ${fmt(F0)}): averaging here expands about x = 0, ẋ = 0.`);
  if (!(w2 > 1e-9 * sc)) return no('not-centre', !(Math.abs(w2) > 1e-9 * sc)
    ? 'No linear restoring force at the origin (∂F/∂x = 0): the unperturbed system ẍ + ω₀²x = 0 would need ω₀² > 0.'
    : `Near the origin ẍ ≈ ${fmt(-w2)}·x: a saddle, not a linear centre, so there is no oscillation to average.`);
  const w0 = Math.sqrt(w2), ht = (x, xp) => -(F(x, w0 * xp) + w2 * x) / w2;
  const avg = (r, M = N) => {
    let s = 0, c = 0, m = 0;
    for (let k = 0; k < M; k++) {
      const th = 2 * Math.PI * k / M, sn = Math.sin(th), cs = Math.cos(th), hv = ht(r * cs, -r * sn);
      s += hv * sn; c += hv * cs; m = Math.max(m, Math.abs(hv));
    }
    return { dr: w0 * s / M, dphi: w0 * c / M / r, eps: m / r, size: w0 * m };
  };
  const rmax = Math.max(...[[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]].map(([x, y]) => Math.hypot(x, y / w0)));
  const curve = { r: new Float64Array(n), dr: new Float64Array(n), dphi: new Float64Array(n), eps: new Float64Array(n) };
  let eps = 0, nonzero = false;
  const zeroAt = a => Math.abs(a.dr) <= 1e-12 * a.size;
  for (let k = 0; k < n; k++) {
    const r = rmax * (k + 1) / n, a = avg(r);
    curve.r[k] = r; curve.dr[k] = a.dr; curve.dphi[k] = a.dphi; curve.eps[k] = a.eps;
    if (isFinite(a.eps)) eps = Math.max(eps, a.eps);
    if (!zeroAt(a)) nonzero = true;
  }
  const roots = [];
  if (nonzero) for (let k = 0; k + 1 < n; k++) {
    const d0 = curve.dr[k], d1 = curve.dr[k + 1];
    if (!(isFinite(d0) && isFinite(d1) && d0 * d1 < 0)) continue;
    let a = curve.r[k], c = curve.r[k + 1], fa = d0;
    for (let it = 0; it < 60; it++) { const m = (a + c) / 2, fm = avg(m).dr; if (fa * fm <= 0) c = m; else { a = m; fa = fm; } }
    const r = (a + c) / 2, at = avg(r, 2 * N), hh = 1e-5 * r, slope = (avg(r + hh).dr - avg(r - hh).dr) / (2 * hh), omega = w0 + at.dphi;
    roots.push({ r, stable: d0 > 0, slope, omega, period: 2 * Math.PI / omega, eps: at.eps });
  }
  const size = eps < 0.1 ? 'small' : eps < 0.5 ? 'moderate' : 'not small';
  return { ok: true, omega0: w0, how, eps, roots, neutral: !nonzero, curve,
    text: `Unperturbed: ẍ + ω₀²x = 0 with ω₀ = ${fmt(w0)}. First-order averaging predicts ${!nonzero ? 'ṙ ≡ 0: the amplitude is neutral at this order' : roots.length ? roots.map(q => `a ${q.stable ? 'stable' : 'unstable'} cycle of amplitude ${fmt(q.r)} and frequency ${fmt(q.omega)} (perturbation ${fmt(q.eps)} of the linear terms there)`).join('; ') : 'no cycle in view'}. The perturbation is ${size} over the view (up to ${fmt(eps)} of the linear terms); the prediction is only as good as that is small.` };
}

// polynomials in one variable as ascending coefficient arrays
const pEval = (c, x) => c.reduceRight((s, a) => s * x + a, 0);
const pDer = c => c.slice(1).map((a, k) => a * (k + 1));
const pInt = c => [0, ...c.map((a, k) => a / (k + 1))];
const pTrim = c => {
  const s = Math.max(0, ...c.map(Math.abs)), out = c.map(a => Math.abs(a) <= 1e-13 * s ? 0 : a);
  while (out.length && out[out.length - 1] === 0) out.pop();
  return out;
};
// coefficients of c(m + t) in t (repeated synthetic division)
function pShift(c, m) {
  const a = c.slice();
  for (let i = 0; i < a.length; i++) for (let k = a.length - 2; k >= i; k--) a[k] += m * a[k + 1];
  return a;
}
// past this bound no real root (Cauchy): the sign is the leading coefficient's
const pBound = c => 1 + Math.max(0, ...c.slice(0, -1).map(a => Math.abs(a / c[c.length - 1])));
// Is c > 0 on [lo, hi]? A polynomial's Taylor expansion is exact, so c(x) ≥ c(m) − Σ |c⁽ᵏ⁾(m)/k!| rᵏ on [m − r, m + r]:
// halve until that bound is positive everywhere ({ ok: true }), or a point where c ≤ 0 shows ({ ok: false, x }), or
// it cannot be decided ({ ok: null, x }: c is 0 to rounding there).
function pPositive(c, lo, hi) {
  const stack = [[lo, hi]], R = Math.max(Math.abs(lo), Math.abs(hi));
  const noise = 1e-12 * c.reduce((s, a, k) => s + Math.abs(a) * Math.pow(R, k), 0);
  for (let budget = 20000; stack.length; budget--) {
    const [a, d] = stack.pop(), m = (a + d) / 2, r = (d - a) / 2;
    if (budget < 0) return { ok: null, x: m };
    const s = pShift(c, m);
    let bound = 0;
    for (let k = 1; k < s.length; k++) bound += Math.abs(s[k]) * Math.pow(r, k);
    if (s[0] - bound > noise) continue;
    if (s[0] < -noise) return { ok: false, x: m };
    if (s[0] <= noise || r < 1e-12 * (Math.abs(m) + R)) return { ok: null, x: m };
    stack.push([a, m], [m, d]);
  }
  return { ok: true };
}

// substitute a number for a symbol in MathJSON
const subst = (e, name, val) => e === name ? val : Array.isArray(e) ? e.map((a, i) => i === 0 && typeof a === 'string' && a !== name ? a : subst(a, name, val)) : e;

// 6. Liénard systems (Strogatz 7.4): ẍ + f(x)ẋ + g(x) = 0, i.e. F(x, ẋ) = −f(x)ẋ − g(x), affine in ẋ with a slope
// that depends on x alone. Liénard's theorem: if f, g are C¹ for all x, g is odd, g(x) > 0 for x > 0, f is even, and
// F(x) = ∫₀ˣ f has exactly one positive zero a, is negative on (0, a), positive and nondecreasing for x > a, and F → ∞
// as x → ∞, then there is a unique limit cycle, stable, surrounding the origin.
// Each condition gets a status: 'proven' (for every x, at these parameter values: symbolically, or for a polynomial
// from exact bounds, Taylor's theorem and the leading term), 'sampled' (holds at the samples of [0, X], X the window's
// reach in x), 'fails' (at: where), 'unknown'. "For all x" and "F → ∞" are never claimed from samples.
// Returns { ok: false, reason ('form' | 'not-lienard'), text } or { ok: true, f, g, F (functions of x), poly: { f, g }
// (coefficient arrays or null), X, conditions: [{ key, label, status, at, note }], status ('theorem' | 'range' |
// 'fails' | 'unknown'), plane: { toW(x, v) = v + F(x), field(x, w) = [w − F(x), −g(x)] }, text }.
export function lienard(b) {
  const v = model.vars, no = (reason, text) => ({ ok: false, reason, text });
  if (!secondOrder()) return no('form', `Liénard's theorem reads ẍ = F(x, ẋ), typed as such or as ẋ = ${v[1]}, ${v[1]}̇ = F; ${model.polar ? 'the polar form is not read' : `here ẋ is not ${v[1]}`}.`);
  const X = Math.max(Math.abs(b.x0), Math.abs(b.x1)), Fm = (x, y) => model.g(x, y, P);
  let fc = null, gc = null, fN, gN, fJ = null, gJ = null;
  // a polynomial F: read f and g off its terms
  try {
    const poly = collect(polyOf(model.jsonG, v)), F1 = [], G0 = [];
    let ok = true;
    for (const m of poly) {
      const c = m.n * Object.entries(m.f).reduce((acc, [k, p]) => acc * Math.pow(factorVal(k), p), 1);
      if (!isFinite(c)) { ok = false; break; }
      if (m.b === 0) G0[m.a] = (G0[m.a] || 0) - c;
      else if (m.b === 1) F1[m.a] = (F1[m.a] || 0) - c;
      else if (c !== 0) return no('not-lienard', `F has a ${v[1]}^${m.b} term: it is not of the form −f(${v[0]})${v[1]} − g(${v[0]}).`);
    }
    if (ok) { fc = pTrim(Array.from(F1, a => a || 0)); gc = pTrim(Array.from(G0, a => a || 0)); }
  } catch (e) { if (!(e instanceof NotPoly)) throw e; }
  if (fc) { fN = x => pEval(fc, x); gN = x => pEval(gc, x); }
  else {
    fJ = ceClosed(() => ['Negate', ['D', model.jsonG, v[1]]]);
    if (fJ && hasVar(fJ.json, [v[1]])) return no('not-lienard', `∂F/∂${v[1]} depends on ${v[1]}: F is not affine in ẋ, so this is not ẍ + f(x)ẋ + g(x) = 0.`);
    gJ = ceClosed(() => ['Negate', subst(model.jsonG, v[1], 0)]);
    try { const f0 = closedFn(fJ.json), g0 = closedFn(gJ.json); fN = x => f0(x, 0, P); gN = x => g0(x, 0, P); }
    catch {
      // no closed forms: affine in ẋ by samples only
      for (const [x, y] of samplePoints(b, 200)) {
        const a = Fm(x, y), a0 = Fm(x, 0), a1 = Fm(x, 1);
        if (isFinite(a) && Math.abs(a - a0 - y * (a1 - a0)) > 1e-9 * (Math.abs(a) + Math.abs(a0) + Math.abs(y * (a1 - a0)))) return no('not-lienard', 'F is not affine in ẋ.');
      }
      fN = x => Fm(x, 0) - Fm(x, 1); gN = x => -Fm(x, 0);
    }
  }
  // F(x) = ∫₀ˣ f: exact for a polynomial, else Gauss–Legendre panels
  const Fc = fc ? pInt(fc) : null;
  const GL = [[-0.9061798459386640, 0.2369268850561891], [-0.5384693101056831, 0.4786286704993665], [0, 0.5688888888888889], [0.5384693101056831, 0.4786286704993665], [0.9061798459386640, 0.2369268850561891]];
  const FN = Fc ? x => pEval(Fc, x) : x => {
    const k = Math.max(1, Math.ceil(64 * Math.abs(x) / (X || 1))), hh = x / k;
    let s = 0;
    for (let i = 0; i < k; i++) { const m = (i + 0.5) * hh; for (const [t, wt] of GL) s += wt * fN(m + t * hh / 2); }
    return s * hh / 2;
  };
  const xs = Array.from({ length: 801 }, (_, k) => X * k / 800);
  const cond = [];
  const put = (key, label, status, at = null, note = '') => cond.push({ key, label, status, at, note });
  const sampledSym = (key, label, test, closed) => {   // odd/even: closed form first, else samples of [0, X]
    if (closed) { put(key, label, 'proven', null, 'identically'); return; }
    let worst = null;
    for (const x of xs.slice(1)) { const [p, q, s] = test(x); if (isFinite(p) && Math.abs(p) > 1e-9 * s) { worst = x; break; } }
    put(key, label, worst === null ? 'sampled' : 'fails', worst);
  };
  // C¹ for all x
  const ent = e => !!e && entire(e, v);
  if (fc || (ent(fJ?.json) && ent(gJ?.json))) put('smooth', 'f, g continuously differentiable', 'proven');
  else {
    let bad = null;
    for (const [name, fn] of [['f', fN], ['g', gN]]) for (let k = 0; k < 400 && !bad; k++) {
      const a = -X + 2 * X * k / 400, c = a + 2 * X / 400, s = edgeSingular((x, _y) => fn(x), a, 0, c, 0, fn(a), fn(c));
      if (s || !isFinite(fn(a))) bad = s ? s.x : a;
    }
    put('smooth', 'f, g continuously differentiable', bad === null ? 'sampled' : 'fails', bad);
  }
  // g odd, f even
  if (gc) { const bad = gc.some((a, k) => k % 2 === 0 && a !== 0); put('gOdd', 'g odd', bad ? 'fails' : 'proven', bad ? 1 : null, bad ? 'g has even powers' : ''); }
  else sampledSym('gOdd', 'g odd', x => [gN(x) + gN(-x), 0, Math.abs(gN(x)) + Math.abs(gN(-x)) + 1e-300], ceClosed(() => ['Add', gJ.json, subst(gJ.json, v[0], ['Negate', v[0]])])?.zero);
  if (fc) { const bad = fc.some((a, k) => k % 2 === 1 && a !== 0); put('fEven', 'f even', bad ? 'fails' : 'proven', bad ? 1 : null, bad ? 'f has odd powers' : ''); }
  else sampledSym('fEven', 'f even', x => [fN(x) - fN(-x), 0, Math.abs(fN(x)) + Math.abs(fN(-x)) + 1e-300], ceClosed(() => ['Subtract', fJ.json, subst(fJ.json, v[0], ['Negate', v[0]])])?.zero);
  // g(x) > 0 for x > 0
  if (gc) {
    if (!gc.length) put('gPos', 'g(x) > 0 for x > 0', 'fails', 1, 'g ≡ 0');
    else {
      const k0 = gc.findIndex(a => a !== 0), q = gc.slice(k0), lead = q[q.length - 1];
      if (q[0] < 0) put('gPos', 'g(x) > 0 for x > 0', 'fails', null, 'g < 0 just right of 0');
      else if (lead < 0) put('gPos', 'g(x) > 0 for x > 0', 'fails', pBound(q), 'g < 0 for large x');
      else { const r = pPositive(q, 0, pBound(q)); put('gPos', 'g(x) > 0 for x > 0', r.ok ? 'proven' : r.ok === false ? 'fails' : 'unknown', r.x ?? null); }
    }
  } else {
    let bad = null;
    for (const x of xs.slice(1)) if (!(gN(x) > 0)) { bad = x; break; }
    put('gPos', 'g(x) > 0 for x > 0', bad === null ? 'sampled' : 'fails', bad);
  }
  // F: one positive zero a, F < 0 on (0, a), F > 0 and nondecreasing beyond, F → ∞
  const L = { zero: 'F has exactly one positive zero a', neg: 'F < 0 on (0, a)', pos: 'F > 0 and nondecreasing for x > a', inf: 'F → ∞ as x → ∞' };
  let a = null;
  if (Fc) {
    const Ft = pTrim(Fc);
    if (!Ft.length) { for (const k of ['zero', 'neg', 'pos', 'inf']) put('F' + k, L[k], 'fails', null, 'F ≡ 0'); }
    else {
      const k0 = Ft.findIndex(c => c !== 0), q = Ft.slice(k0), B = pBound(q), lead = q[q.length - 1];
      // sign changes of q on (0, B], each pinned down by bisection
      const zs = [], M = 4000;
      let x0 = 0, s0 = Math.sign(q[0]);
      for (let k = 1; k <= M; k++) {
        const x1 = B * k / M, s1 = Math.sign(pEval(q, x1));
        if (s1 && s0 && s1 !== s0) { let lo = x0, hi = x1; for (let it = 0; it < 80; it++) { const m = (lo + hi) / 2; if (Math.sign(pEval(q, m)) === s0) lo = m; else hi = m; } zs.push((lo + hi) / 2); }
        if (s1) { s0 = s1; x0 = x1; }
      }
      put('Finf', L.inf, lead > 0 ? 'proven' : 'fails', null, lead > 0 ? 'leading term positive' : 'leading term negative');
      if (!zs.length) {
        const s = Math.sign(q[0]), r = pPositive(q.map(c => s * c), 0, B);
        put('Fzero', L.zero, r.ok ? 'fails' : 'unknown', null, r.ok ? `F ${s > 0 ? '>' : '<'} 0 for every x > 0` : 'could not be decided');
        put('Fneg', L.neg, 'unknown', null, 'no zero a'); put('Fpos', L.pos, 'unknown', null, 'no zero a');
      } else {
        a = zs[0];
        const eta = 1e-6 * a, s = Math.sign(q[0]);
        const before = pPositive(q.map(c => s * c), 0, a - eta);
        const after = zs.length === 1 ? pPositive(q.map(c => s * c * -1), a + eta, Math.max(B, a + 2 * eta)) : { ok: false, x: zs[1] };
        const dq = pDer(q), mono = pPositive(dq.map(c => Math.sign(pEval(dq, a)) * c), a - eta, a + eta);
        const one = before.ok && after.ok && mono.ok;
        put('Fzero', L.zero, zs.length > 1 ? 'fails' : one ? 'proven' : 'unknown', zs.length > 1 ? zs[1] : a, zs.length > 1 ? `zeros at ${zs.slice(0, 3).map(z => fmt(z)).join(', ')}` : `a = ${fmt(a)}`);
        put('Fneg', L.neg, s > 0 ? 'fails' : before.ok ? 'proven' : before.ok === false ? 'fails' : 'unknown', s > 0 ? a / 2 : before.x ?? null);
        // nondecreasing beyond a: f ≥ 0 there (certified f > 0; f only touching 0 cannot be certified this way)
        const fr = fc.length ? (fc[fc.length - 1] > 0 ? pPositive(fc, a, Math.max(pBound(fc), a + 1)) : { ok: false, x: Math.max(pBound(fc), a + 1) }) : { ok: false, x: a };
        let st = 'unknown', at = null;
        if (zs.length > 1 || after.ok === false) { st = 'fails'; at = after.x ?? zs[1]; }
        else if (fr.ok === false) { st = 'fails'; at = fr.x; }
        else if (after.ok && fr.ok) st = 'proven';
        put('Fpos', L.pos, st, at);
      }
    }
  } else {
    const Fs = xs.map(FN), zs = [];
    for (let k = 1; k < xs.length; k++) if (Fs[k - 1] !== 0 && Math.sign(Fs[k]) !== Math.sign(Fs[k - 1]) && Fs[k] !== 0) zs.push(xs[k]);
    else if (Fs[k] === 0 && k > 0 && k < xs.length - 1) zs.push(xs[k]);
    put('Finf', L.inf, 'unknown', null, 'cannot be established by sampling');
    if (zs.length !== 1) {
      put('Fzero', L.zero, zs.length ? 'fails' : 'unknown', zs[1] ?? null, zs.length ? `zeros near ${zs.slice(0, 3).map(z => fmt(z)).join(', ')}` : `no zero in (0, ${fmt(X)}]`);
      put('Fneg', L.neg, 'unknown'); put('Fpos', L.pos, 'unknown');
    } else {
      a = zs[0];
      put('Fzero', L.zero, 'sampled', a, `a ≈ ${fmt(a)}`);
      const negOk = xs.every((x, k) => x === 0 || x >= a || Fs[k] < 0);
      put('Fneg', L.neg, negOk ? 'sampled' : 'fails', negOk ? null : xs.find((x, k) => x > 0 && x < a && !(Fs[k] < 0)));
      let bad = null;
      for (let k = 1; k < xs.length; k++) if (xs[k] > a && xs[k - 1] >= a && (!(Fs[k] > 0) || Fs[k] < Fs[k - 1] - 1e-12 * Math.abs(Fs[k]))) { bad = xs[k]; break; }
      put('Fpos', L.pos, bad === null ? 'sampled' : 'fails', bad);
    }
  }
  const sts = cond.map(c => c.status);
  const status = sts.every(s => s === 'proven') ? 'theorem' : sts.includes('fails') ? 'fails' : sts.every(s => s === 'proven' || s === 'sampled' || s === 'unknown') && cond.filter(c => c.status === 'unknown').every(c => c.key === 'Finf') ? 'range' : 'unknown';
  const failed = cond.filter(c => c.status === 'fails').map(c => c.label + (c.at !== null ? ` (at x ≈ ${fmt(c.at)})` : ''));
  const text = status === 'theorem' ? `Liénard's theorem applies: exactly one limit cycle, stable, surrounding the origin${a ? ` (F changes sign at a = ${fmt(a)})` : ''}.`
    : status === 'fails' ? `Liénard's theorem does not apply: ${failed.join('; ')}.`
    : status === 'range' ? `The conditions hold on [0, ${fmt(X)}] by sampling; "for all x" and F → ∞ cannot be established that way, so the theorem's conclusion is not claimed.`
    : 'Not all conditions could be decided: no conclusion.';
  return { ok: true, f: fN, g: gN, F: FN, poly: { f: fc, g: gc }, X, conditions: cond, status, a,
    plane: { toW: (x, y) => y + FN(x), field: (x, w) => [w - FN(x), -gN(x)] }, text };
}

function linkBranches(d, coord) {
  const segs = [], marks = [], tol = 0.05 * d.span, b = d.box;
  const inner = q => q.x > b.x0 + 0.03 * (b.x1 - b.x0) && q.x < b.x1 - 0.03 * (b.x1 - b.x0) && q.y > b.y0 + 0.03 * (b.y1 - b.y0) && q.y < b.y1 - 0.03 * (b.y1 - b.y0);
  const mark = (mu, q, kind) => marks.push({ mu, c: project(coord, q.x, q.y), kind });
  // signs with the classifier's tolerance: a centre has τ = 0, a degenerate point Δ = 0, whatever the rounding noise says
  const sDet = o => o.stab === 'degen' ? 0 : Math.sign(o.det) || 0;
  const sTau = o => o.stab === 'degen' || o.stab === 'center' ? 0 : Math.sign(o.tau) || 0;
  const near = (i, q) => i >= 0 && i < d.N ? d.fps[i].filter(p => Math.hypot(p.x - q.x, p.y - q.y) < tol) : [];
  // where a branch breaks between samples i−1 and i: count branches near it one sample clear of the break on each side
  // (a sample landing exactly on the bifurcation holds a single merged point). Nothing on one side → fold;
  // branches on both sides → they meet or cross: a branch point; one and one → a gap in the search, not a bifurcation.
  const endKind = (i, q) => {
    const nb = near(i - 2, q).length, na = near(i + 1, q).length;
    return nb === 0 || na === 0 ? 'F' : nb === 1 && na === 1 ? null : 'BP';
  };
  const next = new Map();
  for (let i = 1; i < d.N; i++) {
    const A = d.fps[i - 1], B = d.fps[i], used = new Set();
    for (const q of B) {
      let best = -1, bd = tol;
      A.forEach((p, k) => { const dd = Math.hypot(p.x - q.x, p.y - q.y); if (dd < bd && !used.has(k)) { bd = dd; best = k; } });
      if (best < 0) { const k = inner(q) && endKind(i, q); if (k) mark(d.mus[i], q, k); continue; }
      used.add(best);
      segs.push({ i, p: A[best], q });
      next.set(A[best], q);
    }
    A.forEach((p, k) => { if (!used.has(k) && inner(p)) { const kind = endKind(i, p); if (kind) mark(d.mus[i - 1], p, kind); } });
  }
  // Δ or τ changing sign along a branch, looking through one degenerate or centre sample in between
  for (const sgm of segs) {
    const p = sgm.p;
    let q = sgm.q;
    if ((sDet(q) === 0 || sTau(q) === 0) && next.has(q)) q = next.get(q);
    const mid = { x: (p.x + sgm.q.x) / 2, y: (p.y + sgm.q.y) / 2 }, mu = (d.mus[sgm.i - 1] + d.mus[sgm.i]) / 2;
    if (sDet(p) && sDet(q) && sDet(p) !== sDet(q)) mark(mu, mid, 'BP');
    else if (sDet(p) > 0 && sDet(q) > 0 && sTau(p) && sTau(q) && sTau(p) !== sTau(q)) mark(mu, mid, 'H');
  }
  d.segs = segs; d.marks = marks;
}

export {
  GREEK, symTex, symHtml, compileLatex, factorTex, buildModel, fmt,
  fx, gy, jac, findFixedPoints, classify, integrateDP, integrateIM, trajectory,
  sampleGrid, contour, interpGrid, crossings, hamiltonianGrid,
  symbolicDiv, detectStructure, centerReason, equilibria, fpTable, buildCRN,
  circleIndex, fpIndex, fmtIndex, enclosedIndex, checkIndices,
  project, bifSweep, findCycles, polarCycleFn, linkBranches,
};
