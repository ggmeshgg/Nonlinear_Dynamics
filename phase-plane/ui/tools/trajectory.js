// Pointer tool "Trajectory" (the default): a press starts a trajectory, dragging moves its start,
// release keeps it. The kept starts are app.state.seeds (URL "t"); they are integrated in analyze().
import { drawPath } from '../plane.js';

let preview = null;   // { seed: [x, y], f, b } while the pointer is down

function setPreview(app, x, y) {
  if (!app.model || !app.an) return;
  preview = { seed: [x, y], f: app.integrate(x, y, 1, 6000), b: app.integrate(x, y, -1, 6000) };
  app.requestDraw();
}

export default {
  id: 'trajectory',
  key: null,                  // Esc returns here
  label: 'Trajectory',
  title: 'Trajectory: click or drag on the plane to start one (Esc)',
  help: '<kbd>click</kbd>/<kbd>drag</kbd> on the plane starts a trajectory',
  icon: '<svg viewBox="0 0 20 20"><path d="M3 16c2-7 6-11 14-12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M12.5 2.6 17 4l-3 3.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',

  activate() {},
  deactivate() { preview = null; },

  pointer(ev, app) {
    if (ev.type === 'down') { setPreview(app, ev.x, ev.y); return true; }
    if (ev.type === 'move') setPreview(app, ev.x, ev.y);
    else if (ev.type === 'up') { if (preview) { app.state.seeds.push(preview.seed); preview = null; app.requestDraw(true); } }
    else if (ev.type === 'cancel') preview = null;
    return false;
  },

  draw(ctx, app, C) {
    if (preview) { drawPath(ctx, app, preview.f, 1, C.traj, 2, 1); drawPath(ctx, app, preview.b, -1, C.traj, 2, 0.55); }
  },
};
