// Pointer tool "Trajectory" (the default): a press starts a trajectory, dragging moves its start,
// release keeps it. The kept starts are app.state.seeds (URL "t"); they are integrated in analyze().
// While the time-series tab is open, a click on an existing trajectory selects it for that tab instead
// (a drag from it still starts a new one); see ui/selection.js.
import { drawPath } from '../plane.js';
import { traj } from '../selection.js';

let preview = null;   // { seed: [x, y], f, b } while the pointer is down
let pick = null;      // { i, px, py }: pressed on trajectory i; a click selects it, a drag starts a new one

function setPreview(app, x, y) {
  if (!app.model || !app.an) return;
  preview = { seed: [x, y], f: app.integrate(x, y, 1, 6000), b: app.integrate(x, y, -1, 6000) };
  traj.preview = preview.seed;
  traj.changed?.();
  app.requestDraw();
}
function clearPreview() { preview = null; pick = null; if (traj.preview) { traj.preview = null; traj.changed?.(); } }

export default {
  id: 'trajectory',
  key: null,                  // Esc returns here
  label: 'Trajectory',
  title: 'Trajectory: click or drag on the plane to start one (Esc)',
  help: '<kbd>click</kbd>/<kbd>drag</kbd> on the plane starts a trajectory; with x(t), y(t) open, a click on one selects it',
  icon: '<svg viewBox="0 0 20 20"><path d="M3 16c2-7 6-11 14-12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M12.5 2.6 17 4l-3 3.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',

  activate() {},
  deactivate() { clearPreview(); },

  pointer(ev, app) {
    if (ev.type === 'down') {
      const i = traj.hit ? traj.hit(ev.px, ev.py) : -1;
      if (i >= 0) { pick = { i, px: ev.px, py: ev.py }; return true; }
      setPreview(app, ev.x, ev.y);
      return true;
    }
    if (ev.type === 'move') {
      if (pick) { if (Math.hypot(ev.px - pick.px, ev.py - pick.py) < 4) return false; pick = null; }
      setPreview(app, ev.x, ev.y);
    } else if (ev.type === 'up') {
      if (pick) { traj.index = pick.i; pick = null; traj.changed?.(); app.requestDraw(); app.saveURL(); }
      else if (preview) {
        app.state.seeds.push(preview.seed);
        traj.index = null;            // the tab follows the trajectory just started
        clearPreview();
        app.requestDraw(true);
      }
    } else if (ev.type === 'cancel') clearPreview();
    return false;
  },

  draw(ctx, app, C) {
    if (preview) { drawPath(ctx, app, preview.f, 1, C.traj, 2, 1); drawPath(ctx, app, preview.b, -1, C.traj, 2, 0.55); }
  },
};
