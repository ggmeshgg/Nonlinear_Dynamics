// The trace–determinant inset in the sidebar: every fixed point in view placed by (τ, Δ).
import { drawFP } from './plane.js';

export function mountTD(canvas, app) {
  const resize = () => {
    const r = canvas.getBoundingClientRect(), DPR = window.devicePixelRatio || 1;
    canvas.width = Math.round(r.width * DPR); canvas.height = Math.round(r.height * DPR);
    app.requestDraw();
  };
  new ResizeObserver(resize).observe(canvas);
  resize();
  return C => drawTD(canvas, app, C);
}

function drawTD(t, app, C) {
  const { an, DPR } = app, c = t.getContext('2d'), w = t.width / DPR, h = t.height / DPR;
  c.setTransform(DPR, 0, 0, DPR, 0, 0);
  c.clearRect(0, 0, w, h);
  const fps = an ? an.fps.filter(p => p.inView) : [];
  let R = 1;
  for (const p of fps) if (isFinite(p.tau) && isFinite(p.det)) R = Math.max(R, Math.abs(p.tau) * 1.25, 2 * Math.sqrt(Math.abs(p.det)) * 1.1);
  const D = R * R / 4 * 1.15;
  const X = tau => w / 2 + tau / R * (w / 2 - 12), Y = det => h * 0.62 - det / D * (h * 0.62 - 12);
  c.strokeStyle = C.axis; c.lineWidth = 1; c.beginPath();
  c.moveTo(0, Y(0)); c.lineTo(w, Y(0)); c.moveTo(X(0), 0); c.lineTo(X(0), h); c.stroke();
  c.strokeStyle = C.muted; c.setLineDash([4, 3]); c.beginPath();
  for (let k = 0; k <= 60; k++) { const tau = -R + 2 * R * k / 60; const px = X(tau), py = Y(tau * tau / 4); k ? c.lineTo(px, py) : c.moveTo(px, py); }
  c.stroke(); c.setLineDash([]);
  c.fillStyle = C.muted; c.font = '10.5px system-ui, sans-serif'; c.textAlign = 'center';
  c.fillText('saddles', w / 2, h - 8);
  c.fillText('stable spirals', X(-R * 0.33), 14);
  c.fillText('unstable spirals', X(R * 0.33), 14);
  c.fillText('stable nodes', X(-R * 0.8), Y(D * 0.1) + 3);
  c.fillText('unstable nodes', X(R * 0.8), Y(D * 0.1) + 3);
  c.textAlign = 'left'; c.fillText('τ', w - 12, Y(0) - 4); c.fillText('Δ', X(0) + 4, 26);
  for (const p of fps) if (isFinite(p.tau) && isFinite(p.det)) drawFP(c, X(p.tau), Math.max(4, Math.min(h - 4, Y(p.det))), p, C, 4.5);
}
