// The bottom dock: a tab strip and one visible tab. Tabs are the objects in TABS (ui/main.js); see the
// contract in README "UI code". The toolbar's dock buttons and the tabs' keys call toggle(id).
export function mountDock(root, tabs, app) {
  root.innerHTML = `<div class="dockbar"><div class="docktabs" role="tablist"></div><div class="dockctl"></div><button class="mini dockclose" title="Close">×</button></div><div class="dockbody"></div>`;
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

  const available = tab => !tab.available || tab.available(app);

  function open(id) {
    const part = parts.get(id);
    if (!part || !available(part.tab)) return;
    if (active && active !== part) hide(active);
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
    // after each analysis: a tab that is no longer available (the last parameter went away) closes
    analyzed() { if (active && !available(active.tab)) close(); },
  };
}
