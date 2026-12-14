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
- **Index** (the Region tool's circle, key I; the readout floats next to the toolbar). Press at a center and drag out the radius; drag the rim or
  the center to adjust, and a press on a fixed point centers on it exactly. The
  index is the net number of turns of the field on one counterclockwise trip
  round the circle. Arcs are halved until the field's angle moves by less than
  0.5 rad on each, so a fixed point just off the circle counts on the correct
  side. A circle through a fixed point, a pole or a jump gets no number and the
  place is marked; zeros and poles of even order, where the direction does not
  change, are found from sharp dips and peaks in |field|. The result is compared
  with the sum of the indices of the fixed points found inside (saddle −1, other
  nondegenerate points +1). A degenerate point has no index from its
  linearization, so there is no check; a circle round it alone measures it.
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

```sh
npm ci
npm test
```

## UI code

The page has four places. The **sidebar** is the system and what was found about
it: equations, test functions (E), parameters, structure, fixed points, the
trace–determinant plane, the reaction network. The **toolbar** on the plot holds
the pointer tools (what a press on the plane does; one is active), the dock
toggles and help. **Cards** under the toolbar show what a drawn figure measures.
The **dock** under the plot holds tabs such as the bifurcation diagram. Layers
and the legend sit at the bottom left of the plot.

| file | what |
|---|---|
| `ui/main.js` | state, rebuild and analysis, draw loop, pointer and keys, boot; registers tools and tabs |
| `ui/plane.js` | colours and drawing helpers: grid, field, paths, fixed-point markers |
| `ui/layers.js` | the overlay layers, in drawing order |
| `ui/sidebar.js` | structure badges, fixed-point table, reaction network |
| `ui/td.js` | trace–determinant inset |
| `ui/state-url.js` | presets, URL encode/decode |
| `ui/toolbar.js` | toolbar, cards, Layers and help popovers (built from the registries) |
| `ui/dock.js` | the bottom dock and its tab strip |
| `ui/tools/trajectory.js`, `ui/tools/region.js` | pointer tools |
| `ui/tabs/bifurcation.js` | dock tab |

A new feature is a new file and one line: import it in `ui/main.js` and add it
to `TOOLS` or `TABS` (or add a layer to `ui/layers.js`). Every hook receives
`app`, one plain object:

- `app.state` — `{ f, g, E, vars, so, polar, params: {name: {v, min, max}}, seeds }`;
  `app.P` — current parameter values (what the compiled functions read);
  `app.model`, `app.an` (the analysis: `fps`, `ncf`, `ncg`, `hamiltonian`, `E`, …),
  `app.modelId` (changes with the equations); `app.view` `{cx, cy, s}` (mutate in
  place); `app.W`, `app.H`, `app.DPR`; `app.canvas`.
- `app.toS(x, y)`, `app.toW(px, py)`, `app.bounds()`, `app.radius()`,
  `app.setRadius(cx, cy, r)`; `app.integrate(x, y, dir, maxSteps)`,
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
  save?(app) -> { urlKey: string } | null  /* write only while shown */,
  load?(q, app) -> true to open the tab, preset?(p, app) }
```

**Overlay layer** (`ui/layers.js`, list order = drawing order, lowest first):

```js
{ id, key /* one letter: keyboard toggle and its letter in the URL "L" */, label, enabled,
  draw(ctx, app, C), analyzed?(app) }
```

Layers that are off are not drawn; `analyze()` also skips the work for the
built-in ones. URL keys in use: `f g E vars so mode p view t L` (main), `ix`
(Region circle), `bif` (Bifurcation tab). Keys in use: `F C Z Esc Tab`, `I`, `B`,
`E V N O M`. Choose new ones that are free; an old link without a new key must
still open the same view.

## Running

Serve the folder over HTTP: `index.html` loads `ui/main.js` and `core.js` as modules, which
browsers refuse from `file://`. From the repository root, `npm run build` and
`npm run preview` serve the whole site. MathLive and the Compute Engine load
from jsDelivr, so an internet connection is needed.
