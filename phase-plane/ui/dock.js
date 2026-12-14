// The bottom dock: a tab strip and one visible tab. Tabs are the objects in TABS (ui/main.js); see the
// contract in README "UI code". The toolbar's dock buttons and the tabs' keys call toggle(id).
// The top edge is a handle: dragging it sets the dock's height, kept for the session.
const HKEY = 'phase-plane:dock-height';

export function mountDock(root, tabs, app) {
  root.innerHTML = `<div class="dockgrip" role="separator" aria-orientation="horizontal" aria-label="Resize the panel" title="Drag to resize (double-click: default height)"></div><div class="dockbar"><div class="docktabs" role="tablist"></div><div class="dockctl"></div><button class="mini dockclose" title="Close">×</button></div><div class="dockbody"></div>`;
  const strip = root.querySelector('.docktabs'), ctl = root.querySelector('.dockctl'), body = root.querySelector('.dockbody');
  const parts = new Map();
  let active = null;

  for (const tab of tabs) {
    const btn = document.createElement('button');
    btn.className = 'docktab'; btn.type = 'button'; btn.setAttribute('role', 'tab');
    btn.textContent = tab.label; btn.title = tab.title || tab.label;
    btn.addEventListener('click', () => open(tab.id));
    strip.appendChild(btn);
    const bar = document.createElement('div'), el = document.createElement('div');
    bar.className = 'tabbar'; el.className = 'tabpane';
    bar.hidden = el.hidden = true;
    ctl.appendChild(bar); body.appendChild(el);
    tab.mount(el, app, bar);
    parts.set(tab.id, { tab, btn, bar, el });
  }
  root.querySelector('.dockclose').addEventListener('click', () => close());
  new ResizeObserver(() => { if (active) active.tab.resize?.(app); }).observe(body);

  // height: a drag on the grip; the plot above keeps at least 120 px, the dock at least 140 px
  const grip = root.querySelector('.dockgrip');
  const clampH = h => Math.round(Math.max(140, Math.min(h, root.parentElement.clientHeight - 120)));
  const setH = h => { root.style.height = h + 'px'; };
  try { const h = +sessionStorage.getItem(HKEY); if (h > 0) setH(h); } catch { /* storage may be off */ }
  let gdrag = null;
  grip.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    grip.setPointerCapture(e.pointerId);
    gdrag = { y: e.clientY, h: root.getBoundingClientRect().height };
    grip.classList.add('on');
    e.preventDefault();
  });
  grip.addEventListener('pointermove', e => { if (gdrag) setH(clampH(gdrag.h + gdrag.y - e.clientY)); });
  const endGrip = () => {
    if (!gdrag) return;
    gdrag = null; grip.classList.remove('on');
    try { sessionStorage.setItem(HKEY, parseInt(root.style.height, 10)); } catch { /* ignore */ }
  };
  grip.addEventListener('pointerup', endGrip);
  grip.addEventListener('pointercancel', endGrip);
  grip.addEventListener('dblclick', () => { root.style.height = ''; try { sessionStorage.removeItem(HKEY); } catch { /* ignore */ } });

  const available = tab => !tab.available || tab.available(app);

  function open(id) {
    const part = parts.get(id);
    if (!part || !available(part.tab)) return;
    if (active === part) return;
    if (active) hide(active);
    active = part;
    root.hidden = false;
    document.body.classList.add('dock-on');
    part.btn.classList.add('on'); part.btn.setAttribute('aria-selected', 'true');
    part.bar.hidden = part.el.hidden = false;
    part.tab.show?.(app);
    part.tab.resize?.(app);
    app.dockChanged();
  }
  function hide(part) {
    part.tab.hide?.(app);
    part.btn.classList.remove('on'); part.btn.setAttribute('aria-selected', 'false');
    part.bar.hidden = part.el.hidden = true;
  }
  function close() {
    if (!active) return;
    hide(active);
    active = null;
    root.hidden = true;
    document.body.classList.remove('dock-on');
    app.dockChanged();
  }
  const toggle = id => (active && active.tab.id === id ? close() : open(id));

  return {
    open, close, toggle,
    get active() { return active ? active.tab.id : null; },
    available: id => available(parts.get(id).tab),
    // after each analysis: the strip's buttons follow availability, and a tab that is no longer available
    // (the last parameter went away) closes
    analyzed() {
      for (const { tab, btn } of parts.values()) btn.disabled = !available(tab);
      if (active && !available(active.tab)) close();
    },
  };
}
