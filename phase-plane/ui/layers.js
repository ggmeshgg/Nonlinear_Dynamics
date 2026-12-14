// Overlay layers: what the Layers chips switch. The list order is the drawing order (first is lowest).
// What a layer draws is computed in analyze() (ui/main.js) into app.an, which skips work for layers
// that are off; a new layer can instead compute in its own analyzed(app) hook. See README "UI code".
import { drawField, drawPath, strokeSegs } from './plane.js';

export default [
  // D: the sign of div(B·f) (div f with no B) as a tint, its zero contour dashed, and the points that block the
  // Dulac and gradient arguments (×). Computed in ui/closed-orbits.js after the main analysis.
  { id: 'dulac', key: 'd', label: 'Dulac sign', enabled: false, draw: (ctx, app) => app.ch7.drawTint(ctx) },
  {
    id: 'energy', key: 'e', label: 'energy', enabled: true,
    draw(ctx, app, C) {
      const { an } = app;
      // the dE/dt tint gives way to layer D's sign tint: two tints on top of each other cannot be read
      if (an.tint && !app.layers.find(l => l.id === 'dulac').enabled) { ctx.imageSmoothingEnabled = true; ctx.drawImage(an.tint, 0, 0, app.W, app.H); }
      if (an.energy) {
        ctx.lineWidth = 1; ctx.strokeStyle = C.energy;
        ctx.globalAlpha = an.energy.faint ? 0.3 : 0.55;
        an.energy.segs.forEach(s => strokeSegs(ctx, app, s));
        ctx.globalAlpha = an.energy.faint ? 0.5 : 0.95; ctx.lineWidth = 2;
        an.energy.sep.forEach(s => strokeSegs(ctx, app, s));
        ctx.globalAlpha = 1;
      }
    },
  },
  // G: contours of V for a gradient system (drawn only when gradientCheck says V is single-valued in the window)
  { id: 'potential', key: 'g', label: 'potential V', enabled: true, draw: (ctx, app) => app.ch7.drawPotential(ctx) },
  { id: 'field', key: 'v', label: 'field', enabled: true, draw: drawField },
  {
    id: 'nullclines', key: 'n', label: 'nullclines', enabled: true,
    draw(ctx, app, C) {
      const { an } = app;
      if (!an.ncf) return;
      ctx.lineWidth = 2;
      ctx.strokeStyle = C.nx; strokeSegs(ctx, app, an.ncf);
      ctx.strokeStyle = C.ny; strokeSegs(ctx, app, an.ncg);
    },
  },
  {
    id: 'orbits', key: 'o', label: 'sample orbits', enabled: true,
    draw(ctx, app, C) {
      ctx.lineWidth = 1;
      for (const o of app.an.auto) { drawPath(ctx, app, o.f, 1, C.auto, 1, 0.7, 2); drawPath(ctx, app, o.b, -1, C.auto, 1, 0.7, 2); }
    },
  },
  {
    id: 'manifolds', key: 'm', label: 'manifolds', enabled: true,
    draw(ctx, app, C) {
      for (const m of app.an.man) drawPath(ctx, app, m.pts, m.kind === 'u' ? 1 : -1, m.kind === 'u' ? C.unstable : C.stable, 1.8, 0.95);
    },
  },
  // L: limit cycles found (stable solid, unstable dashed, undecided dotted); families of closed orbits are not drawn
  { id: 'cycles', key: 'l', label: 'limit cycles', enabled: true, draw: (ctx, app) => app.ch7.drawCycles(ctx) },
];
