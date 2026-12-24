# Phase Plane Lab

A general phase-plane explorer for 2D autonomous systems ẋ = f(x, y), ẏ = g(x, y).
Type the right-hand sides; everything else is derived from them.

Site: https://ggmeshgg.github.io/Nonlinear_Dynamics/phase-plane/

## What it computes

- **Parameters.** Every symbol other than the two variables becomes a slider. It
  is a number wherever it is written, so a(x − b)² means a·(x − b)²; brackets are
  needed for (a(x − b))².
- **Field and nullclines.** Direction field; ẋ = 0 and ẏ = 0 by marching squares.
- **Fixed points.** Newton's method seeded from the crossings of the two
  nullclines and from a grid over the window. Only points inside the window are
  listed and counted. Many Δ = 0 points along a line are reported as a curve of
  fixed points rather than listed.
- **Fixed-point labels.** Each comes from the Jacobian (τ, Δ, τ² − 4Δ), shown in
  the trace–determinant plane, but a sign has to be earned. The error in J is
  measured, by repeating the derivative at other steps and at the point where
  Newton would go next; a sign smaller than eight times the error it inherits is
  not read. At a simple root the next point is the same point; at a multiple root
  J changes by at least half, so J is known only to be small, and the point is
  "degenerate" (J = 0 or Δ = 0) whichever side Newton came from. So is a corner in
  the field, where one-sided slopes differ at every step. Independently of J, the
  field's turns are counted on a small circle round each point: a label that
  contradicts this index (node, spiral, center +1, saddle −1) is demoted, and a
  degenerate point is given its measured index.
- **Saddle manifolds.** Integrated from the eigenvectors, forward and backward.
- **Trajectories.** Click or drag. Adaptive Dormand–Prince RK45, bounded by
  step count and screen distance, not by elapsed time, so slow systems are
  followed to the end. For divergence-free (Hamiltonian) systems the symplectic
  implicit midpoint rule keeps closed orbits closed. A trajectory is snapped
  shut on returning to its start only when orbits are known to be closed curves
  (Hamiltonian, or conserved E); otherwise a slow spiral is drawn as a spiral.
  At a stable point the error test passes at any step and time would run on while
  the point stands still, so a trajectory that has not left a ball of 50
  tolerances in 200 steps ends there.
- **Moving points.** On every trajectory you start, a point leaves the start at
  t = 0 and runs forward, all on one clock: 1 s is 1 unit of t, or a power of ten
  of it, the same for all, when the system is very slow or fast. Closed orbits
  repeat without a seam, and a trajectory cut only by its step budget (towards a
  limit cycle) is integrated further. A point that reaches a fixed point to
  within 1.5 px stays there; one that leaves the view is gone. When all of these
  have ended, all points restart together after a fade. Off when the system asks
  for reduced motion.
- **Structure.** div f is differentiated symbolically (Compute Engine) and
  checked for identical zero, or zero at the current parameter values; finite
  differences are the fallback when no closed form exists. The badge says which.
  Hamiltonian systems get H contours built by line integration. Time-reversal
  symmetry is tested numerically. A linear center is called a nonlinear center
  only when one of these, or a conserved E with an extremum there, justifies it.
- **E field.** Optional. Checks dE/dt = ∇E·f numerically: conserved → level sets;
  dE/dt ≤ 0 → Lyapunov candidate; otherwise a tint shows the sign of dE/dt.
- **Equation forms.** ẋ, ẏ; a single second-order equation ẍ = …; or polar
  ṙ, θ̇, converted with ẋ = ṙ cos θ − r θ̇ sin θ, ẏ = ṙ sin θ + r θ̇ cos θ and
  plotted in the x, y plane.
- **Bifurcation diagram** (key B, a tab in the bottom dock). Sweeps one parameter over its slider range.
  Fixed points are found at 241 values and linked into branches (solid stable,
  dashed unstable, dotted saddle). Markers use the classifier's labels, not raw
  signs, so a centre branch (τ = 0 up to rounding) gets no markers: H where a
  branch goes stable → unstable with Δ > 0 (Hopf), BP where Δ changes sign along
  a branch or where branches meet or cross (transcritical, pitchfork), F where a
  branch ends with nothing on the other side (fold). Stable limit cycles come
  from long forward integration: the tail must be periodic, then one exact
  return through a Poincaré section is taken and points displaced to either side
  must come back closer (return-map multiplier below 0.9). A centre's family
  returns to itself and is rejected; cycle searching is skipped altogether when
  the system is Hamiltonian or E is conserved. Cycle max/min are plotted. In
  polar form with ṙ independent of θ, cycle radii are the roots of ṙ, provided
  θ̇ keeps one sign on that circle (otherwise it is an invariant circle carrying
  fixed points, not a cycle); unstable cycles are shown too. Dragging in the
  diagram sets the parameter.
- **Region** (key I; the readout floats next to the toolbar). A circle (press at
  the center, drag out the radius; drag the rim or the center, and a press on a
  fixed point centers on it exactly) or a polygon (P: click the vertices; click
  the first one, double-click or Enter to close; drag a vertex, an edge's midpoint
  or the inside; Delete removes a selected vertex). One that crosses itself, folds
  back or has no area is refused. Vertices snap to fixed points, the origin, the
  axes and the nullclines (Alt: no snapping), and every coordinate can be typed,
  also as an expression in the parameters, so a corner can sit at exactly
  (0, b/a). H cuts a hole: a second shape strictly inside, or a hole built round a
  fixed point from its linearization, because a plain small circle round a spiral
  is often crossed both ways (round the glycolysis repeller the flow enters it on
  two arcs).
  - *The wand* (Trap in the toolbar, key W) looks for a trapping region itself and
    puts it in place of the one drawn. It is a search, and proves nothing: what it
    finds is checked and reported exactly as a region drawn by hand, and when it
    finds nothing that is said to be a failed search, not the absence of a closed
    orbit. Round a node or a spiral in the window (inward round a repeller,
    outward round an attractor) it tries first a circle centred on the point, then
    convex polygons of 3, 4, … 12 vertices, moving one vertex at a time (simulated
    annealing) to lower the worst sine of the angle at which the flow crosses the
    wrong way, and stops at the first that is crossed at 0.05 (about 3°) or more:
    the fewest vertices, not the best margin. If the field is unchanged by the
    half turn about the point (van der Pol), polygons with that symmetry are tried
    first; no other symmetry is, since a reflection reverses the sense of
    rotation. If no convex polygon does (a bent cycle with another fixed point in
    its hollow, which every convex curve round the cycle would take in), polygons
    that are only kept from crossing themselves are tried, up to 24 vertices; these
    start from the loop that a trajectory leaving the point settles on, pushed a
    little outwards, with vertices first where the loop bends most. The loop is
    only where the search begins, and is no part of the evidence. Coordinates are
    rounded to as few digits as still pass, and the hole
    is the one built round the fixed point. If the window holds no such region, or
    only one crossed at a smaller angle, one 2.5 and then 6 times as large is
    searched and the view zooms out to what is found there. Only outer
    curves round a single fixed point are tried, so a cycle round several
    points, or one that needs a hole larger than the built one (the outer of two
    nested cycles), is not found.
  - *Index.* The net number of turns of the field on one counterclockwise trip
    round each curve. Arcs are halved until the field's angle moves by less than
    0.5 rad on each, so a fixed point just off the curve counts on the correct
    side; a polygon's corners are sampled exactly. A curve through a fixed point,
    a pole or a jump gets no number and the place is marked; zeros and poles of
    even order, where the direction does not change, are found from sharp dips
    and peaks in |field|. The result is compared with the sum of the indices of
    the fixed points found in the hole, between the curves and inside the outer
    one (saddle −1, other nondegenerate points +1). A degenerate point has no
    index from its linearization, so there is no check; a curve round it alone
    measures it.
  - *Flow through the boundary.* Along each curve the sign of f·n is read, with n
    the region's outward normal (into the hole on the hole's edge), and a sign
    has to be earned: f·n within eight times its error, measured by moving the
    point a few roundings along n, is "zero". Each edge is a closed segment with
    its own normal, so a corner is inward only if both edges are. Crossings are
    located by bisection; a dip of |f·n| that does not change sign is a touch,
    checked down to a stated distance; a stretch with f·n ≡ 0 is the boundary
    running along a trajectory, as on an invariant axis. The boundary is drawn by
    what the flow does through it: inward solid, outward dashed, along a
    trajectory dotted, with crossings ○, touches ◇ and fixed points ×; hovering
    it shows f·n/|f|.
  - *Trapping and Poincaré–Bendixson.* Trapping means inward everywhere except
    such touches (by continuity f·n ≤ 0 there, so nothing leaves; Strogatz's
    glycolysis pentagon has four, at its corners); "strictly inward" means no
    touches either. Outward everywhere is trapping in backward time. A closed
    orbit is claimed only for a region with a hole that traps in forward or
    backward time, with no fixed point found in it or on it, no pole or jump
    found inside, and index +1 on both curves; the limits of the check are
    printed with it. Otherwise the card lists what stands in the way, and each
    place can be shown on the plot. A trapping region without a hole must contain
    a fixed point; if none is found that is reported as a contradiction, not a
    cycle. Until the check for the current shape and system has finished, the
    verdict is marked out of date.
- **Closed orbits** (sidebar). Every argument the program has, one line each,
  with what it rests on. A claim is about orbits lying entirely in the window
  unless it says "in the plane", and is tagged "proved" (closed form, every term
  of one sign) or "sampled".
  - *Bendixson and Dulac.* div(B·f) in closed form, for a B typed under Test
    functions or B = 1 with none, and its sign over the window cell by cell, each
    cell certified only when its smallest value clears what a smooth function can
    do between samples. A sign that touches 0 along a curve still rules out closed
    orbits, but only a polynomial with every term of one sign and even powers
    proves it; from samples alone nothing is claimed. A pole, jump or corner of B
    or of the field in the window blocks the argument, since Dulac needs a simply
    connected region where both are C¹, and is marked × on the plot.
  - *Gradient systems.* ∂f/∂y = ∂g/∂x is checked like div f (identically, at
    these parameter values, or by finite differences), and V comes from line
    integration. The field of an angle, (y, −x)/(x² + y²), is curl-free and its
    orbits are circles, which is why a singularity in the window blocks this
    argument too.
  - *Lyapunov E.* dE/dt of one sign except at fixed points rules out closed
    orbits in the window.
  - *Liénard.* ẍ + f(x)ẋ + g(x) = 0 is recognised; each condition of Liénard's
    theorem is reported as proved (for all x at these parameter values:
    symbolically, or for polynomials from exact Taylor bounds and the leading
    term), holding on the samples of [0, X], or failing at a given x. The unique
    stable cycle is claimed only when every condition is proved.
  - *Limit cycles.* Stable cycles come from long forward integration, unstable
    ones from the same search run backward in time, seeded off fixed points,
    inside the window's edge, and on both sides of every cycle found. Each is
    measured through an exact section crossing: the period with an error from a
    second pass 1000 times tighter, the amplitude, and the multiplier twice, as
    exp(∮ div f dt) and as the slope of the return map. Stable needs both below
    0.95, from both sides; a multiplier within 5 % of 1 is "undecided"; an orbit
    that returns to itself is a centre's family, not a limit cycle, and is not
    listed. Semi-stable cycles are not found, and "none found" is not "none
    exist". In polar form with ṙ independent of θ the radii are exact, and
    T = ∮ dθ/θ̇.
  - If an argument says there is no closed orbit in the window and a cycle inside
    it is found, both are shown with a warning. The checks run after the plot,
    once the system and window are still; until then they show "…".
- **x(t), y(t)** (key T, a dock tab). The time series of the last trajectory
  started, or of one clicked on the plane while the tab is open, from the same
  integrator, steps and budget as the plane: forward solid (t ≥ 0), backward
  faint (t ≤ 0), ending where the integration ended, with the reason. Hovering
  links the plot and the plane both ways. The period is that of the closed orbit
  the trajectory has settled on, named as a stable limit cycle, a neutral closed
  orbit (not a limit cycle) or undecided; if the trajectory has not settled it is
  quoted as the period of the orbit being approached. The moving point of the
  trajectory shown runs along both curves at the same t; past the end of the data
  it goes back a whole number of periods, if the state there is the same. In polar form the plot can
  show r, θ.
- **Averaging** (key A, a dock tab; Strogatz 7.6). For ẍ = F(x, ẋ), typed so or
  as ẋ = y: ω₀² = −∂F/∂x at the origin, everything else is the perturbation h,
  whatever symbols it uses. With x = r cos θ, ẋ = −ω₀ r sin θ: ṙ(r) and
  ω(r) = ω₀ + φ̇(r) from the averages ⟨h sin θ⟩, ⟨h cos θ⟩, the predicted
  amplitudes as roots of ṙ with stability from its sign change. The size of h
  against the linear terms is stated first (≤ 0.1 small, ≤ 0.3 moderate,
  otherwise not to be trusted) and everything is labelled a first-order
  prediction. Each root is set beside the nearest cycle found numerically, with
  the differences; when ṙ ≡ 0, predicted and measured frequencies are compared at
  three amplitudes. Not a linear centre at the origin: no answer, with the reason.
- **Layers.** Besides field, nullclines, sample orbits, manifolds and the E tint:
  L (limit cycles: stable solid, unstable dashed, undecided dotted), D (sign of
  div(B·f), or div f with no B, with its zero curve; replaces the dE/dt tint
  while on), G (contours of V for a gradient system).
- **Reaction network.** For polynomial systems, the mass-action network that
  produces the equations, when one exists (Hárs–Tóth: no negative term in ẋ
  without x, likewise for y).

The URL holds the full state, so a link reproduces the view.

## Assumptions and limits

Apart from the symbolic divergence, checks are numerical and sampled in the
visible window. Sizes are judged against the field's own scale here and the
window, not against 1, so units and zoom do not change an answer. A window smaller
than about 10⁻⁵ is below the step used for derivatives: labels there err towards
"degenerate". Degenerate points closer than about a pixel are shown as one. A
field that is only C¹ can make a node read as "degenerate node", since the second
derivative's jump shows up as error in J. Fixed points outside the window are not listed, and the
bifurcation diagram covers only what the window shows. Newton from a finite set
of seeds has no completeness guarantee for arbitrary expressions, though
nullcline crossings cover everything visible at pixel resolution.
Integration-based cycles can be missed close to a Hopf point, where the
multiplier is near 1, and unstable cycles are found only in the polar case. In
polar form with θ̇ depending on θ the field is not C¹ at the origin; the origin is
then classified by the sign of ṙ, without eigenvalues. Reaction-network signs
use the current slider values. The index samples the circle at two different
resolutions and refuses to answer if they disagree or if the field needs too
many samples, but a field that wiggles faster than both can still be misread.
A curve closer than about 10⁻¹⁰ R to a fixed point counts as passing through it.

The flow through a boundary is sampled at two resolutions (720 and 1009 starting
points per curve, refined where the field turns against it) that must find the
same crossings; a blip narrower than both, or two crossings closer than a touch's
stated distance, can still be misread. Inside a region, poles and jumps are looked
for on a 64 × 64 grid, where each cell's index must also match the fixed points
found in it; a missed point or pole of index 0 is not seen. The fixed points a
region is checked against are those the finder found.

The search for poles, jumps and corners that can block a "no closed orbits" claim
samples the window: a point where a function stays finite but loses its
derivative (a cone), or a pole too weak to stand out from the field, can be
missed; in polar form only the origin is checked for corners. A sign certified by
sampling could still miss a change narrower than a grid cell. Limit cycles are
found only from the seeds tried: two cycles closer than about 2 % of their size, a
cycle under 0.2 % of the window, or one that needs more than about 60 000 steps to
settle can be missed, and a cycle with multiplier within 10⁻³ of 1 is listed with
the centres' families. Averaging is first order, and a double root of ṙ(r) is not
listed. "Proved" in the Liénard conditions means for the current slider values;
F → ∞ is never taken from samples.

## Code and tests

`core.js` holds the mathematics: parsing, fixed points and their classification,
integrators, contours, structure checks, reaction networks, limit cycles and
the bifurcation sweep. The interface is plain ES modules in `ui/` (below), with
`index.html` for the markup and `styles.css`. The Compute Engine is imported by
package name: an import map in `index.html` points it at jsDelivr, and in Node it
comes from `node_modules`.

`test/core.test.js` checks known answers, each from the analysis of a system
rather than from the program's own output: what expressions mean (random ones
built together with their values), equilibria and their types, which
systems are Hamiltonian or reversible, Van der Pol's cycle (amplitude 2.01,
period 6.663 at μ = 1), the √μ Hopf branch, fold, branch and Hopf points at
their exact parameter values, no limit cycles in conservative systems, labels
that hold at every zoom and offset (from algebra, on random fields too, and against
trajectories integrated separately from `core.js`), the index
of each kind of point and of zⁿ, its sum across a bifurcation, and no number on a
circle through a fixed point or a pole. A change
to the mathematics comes with a test of this kind.

`test/region.test.js` checks regions the same way: the index on polygons round
each kind of point at 10⁻³ and 10³, both orientations; crossings on random
polygons in random linear fields where algebra puts them; Strogatz's glycolysis
pentagon (inward but for four corner touches), Van der Pol, the annulus of
ṙ = r(1 − r²), and trapping verdicts against trajectories integrated in the test.

`test/fit.test.js` checks the wand against what it never saw: the region found
for van der Pol holds the limit cycle integrated in the test (amplitude 2.0086)
and has the field's half-turn symmetry; the one for glycolysis holds its
repeller; for ṙ = r(r² − 1) and the subcritical Hopf pair it is a circle with
the unstable cycle, known in closed form, inside; for a horseshoe-shaped cycle
with two fixed points in its hollow, where no convex curve can do, it is a dented
polygon round the cycle and not round them; trajectories started on every
boundary never leave; and linear spirals, a saddle and a field with no fixed
point get no region.

`test/ch7.test.js` checks chapter 7 against algebra or an RK4 integration written
in the test: gradient systems and the angle field, Strogatz examples 7.2.2 and
7.2.3, B = xᵃyᵇ, and that no B ever claims "no closed orbits" over van der Pol's
cycle; cycle radii, periods and multipliers at several offsets and scales, the
subcritical Hopf pair, the semi-stable cycle and centres; relaxation periods at
μ = 10 and 50; averaged equations worked by hand; Liénard's conditions; and that
a trajectory reaching a stable point stops there.

```sh
npm ci
npm test
```

## UI code

The page has four places. The **sidebar** is the system and what was found about
it: equations, test functions (E, B), parameters, structure, closed orbits, fixed points, the
trace–determinant plane, the reaction network. The **toolbar** on the plot holds
the pointer tools (what a press on the plane does; one is active), the dock
toggles and help. **Cards** under the toolbar show what a drawn figure measures.
The **dock** under the plot holds tabs such as the bifurcation diagram. Layers
and the legend sit at the bottom left of the plot.

| file | what |
|---|---|
| `ui/main.js` | state, rebuild and analysis, draw loop, pointer and keys, boot; registers tools and tabs |
| `ui/plane.js` | colours and drawing helpers: grid, field, paths, fixed-point markers |
| `ui/anim.js` | the points moving along the user's trajectories |
| `ui/layers.js` | the overlay layers, in drawing order |
| `ui/sidebar.js` | structure badges, fixed-point table, reaction network |
| `ui/closed-orbits.js` | the Closed orbits section and its analyses, run after the plot |
| `ui/td.js` | trace–determinant inset |
| `ui/state-url.js` | presets, URL encode/decode |
| `ui/toolbar.js` | toolbar, cards, Layers and help popovers (built from the registries) |
| `ui/dock.js` | the bottom dock and its tab strip |
| `ui/tools/trajectory.js`, `ui/tools/region.js` | pointer tools |
| `ui/tabs/bifurcation.js`, `ui/tabs/series.js`, `ui/tabs/averaging.js` | dock tabs (`ui/tabs/plot.js`: their axes) |
| `ui/selection.js` | which trajectory is selected |

A new feature is a new file and one line: import it in `ui/main.js` and add it
to `TOOLS` or `TABS` (or add a layer to `ui/layers.js`). Every hook receives
`app`, one plain object:

- `app.state` — `{ f, g, E, vars, so, polar, params: {name: {v, min, max}}, seeds }`;
  `app.P` — current parameter values (what the compiled functions read);
  `app.model`, `app.an` (the analysis: `fps`, `ncf`, `ncg`, `hamiltonian`, `E`, …),
  `app.modelId` (changes with the equations); `app.view` `{cx, cy, s}` (mutate in
  place); `app.W`, `app.H`, `app.DPR`; `app.canvas`.
- `app.toS(x, y)`, `app.toW(px, py)`, `app.bounds()`, `app.radius()`,
  `app.setRadius(cx, cy, r)`; `app.integrate(x, y, dir, maxSteps, times?)`,
  `app.conservative()`, `app.fpAt(px, py)` (fixed point under a screen point).
- `app.requestDraw(reanalyze)`, `app.saveURL()`, `app.toast(text)`,
  `app.setParam(name, value)`, `app.setTool(id)`, `app.toggleLayer(id)`,
  `app.tool` (active tool), `app.dock.open(id) / close() / toggle(id) / active`.

`requestDraw(true)` reanalyses (model, parameters or view changed); `requestDraw()`
only repaints. Fixed-point and drawing helpers are in `ui/plane.js`; the
mathematics stays in `core.js`.

**Pointer tool** (`TOOLS`; the first is the default, `Esc` returns to it):

```js
{ id, key /* one letter or null; toggles the tool */, label, title, help, icon /* inline SVG */,
  shapes?: [{ id, label, title }], shape /* current shape id; the toolbar shows a sub-selector */,
  activate(app), deactivate(app),
  pointer(ev, app) /* ev = { type: 'down'|'move'|'up'|'cancel'|'hover', px, py, x, y, e };
                      return true from 'down' to own the drag: then move/up/cancel come to this tool */,
  analyzed?(app)   /* after every analysis */,
  draw?(ctx, app, C) /* every frame, above trajectories and fixed points, active or not; C = colours */,
  card?(app)       /* Element, HTML string or null: the card under the toolbar */,
  keydown?(e, app) /* before the global keys; return true if handled */,
  pickShape?(id, app), shapeOn?(id), shapeKey?() /* for the shape sub-selector */,
  save?(app) -> { urlKey: string } | null, load?(q /* URLSearchParams */, app), preset?(p, app) }
```

Pan (right or middle button, shift-drag), pinch and wheel belong to the plane and
never reach a tool. A second finger sends `cancel`.

**Dock tab** (`TABS`):

```js
{ id, key, label, title, help, icon,
  mount(el, app, bar) /* once: el is the pane, bar the space in the tab strip for controls */,
  available?(app)  /* false disables the toolbar button and closes the tab */,
  show(app), hide(app), resize(app), analyzed?(app),
  clock?(now) /* every frame of the moving points: { t, alpha, of(seedIndex) → { p, rest } | null }, or null */,
  draw?(ctx, app, C) /* on the plane, every frame */,
  save?(app) -> { urlKey: string } | null  /* write only while shown */,
  load?(q, app) -> true to open the tab, preset?(p, app) }
```

**Overlay layer** (`ui/layers.js`, list order = drawing order, lowest first):

```js
{ id, key /* one letter: keyboard toggle and its letter in the URL "L" */, label, enabled,
  draw(ctx, app, C), analyzed?(app) }
```

Layers that are off are not drawn; `analyze()` also skips the work for the
built-in ones. URL keys in use: `f g E B vars so mode p view t L` (main), `ix`
(a plain Region circle), `rg` (any other region), `bif`, `ts`, `av` (dock tabs).
Keys in use: `F C Z Esc Tab`, `I P H` (Region), `W` (the wand), `B T A` (dock tabs),
`E V N O M L D G` (layers). Choose new ones that are free; an old link without a
new key must still open the same view.

## Running

Serve the folder over HTTP: `index.html` loads `ui/main.js` and `core.js` as modules, which
browsers refuse from `file://`. From the repository root, `npm run build` and
`npm run preview` serve the whole site. MathLive and the Compute Engine load
from jsDelivr, so an internet connection is needed.
