// What floats on the plot: the toolbar (pointer tools, their shapes, dock toggles, help), the cards
// that show what the drawn figures measure, and the Layers popover next to the legend.
// Everything is built from app.tools, app.actions, app.tabs and app.layers; nothing here knows a particular tool.
// An action is one press, not a mode: { id, key, label, title, icon, run(app), busy() }.

const kbd = k => k ? `<kbd>${k.toUpperCase()}</kbd>` : '';

export function mountToolbar(root, cardsBox, help, app) {
  const { tools, tabs, layers, actions = [] } = app;
  const btn = (attr, x, withKey) => `<button type="button" class="tbb" ${attr} title="${x.title || x.label}" aria-label="${x.label}">${x.icon || ''}<span class="tbl">${x.label}</span>${withKey ? kbd(x.key) : ''}</button>`;
  root.innerHTML =
    `<div class="tbg" role="radiogroup" aria-label="Pointer tool">${tools.map(t => btn(`data-tool="${t.id}" role="radio"`, t, true)).join('')}</div>` +
    `<div class="tbg tbshapes" aria-label="Shape" hidden></div>` +
    (actions.length ? `<div class="tbg" aria-label="Actions">${actions.map(a => btn(`data-action="${a.id}"`, a, true)).join('')}</div>` : '') +
    (tabs.length ? `<div class="tbg" aria-label="Panels">${tabs.map(t => btn(`data-tab="${t.id}"`, t, true)).join('')}</div>` : '') +
    `<div class="tbg"><button type="button" class="tbb tbhelp" data-pop="help" title="Keys and mouse" aria-label="Help" aria-expanded="false">?</button></div>`;
  const shapes = root.querySelector('.tbshapes');

  root.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tool) app.setTool(b.dataset.tool);
    else if (b.dataset.action) actions.find(a => a.id === b.dataset.action).run(app);
    else if (b.dataset.tab) app.dock.toggle(b.dataset.tab);
    else if (b.dataset.shape) { const t = app.tool; if (t.pickShape) t.pickShape(b.dataset.shape, app); else t.shape = b.dataset.shape; refresh(); app.requestDraw(); }
    else if (b.dataset.pop) togglePop(help, b);
  });

  // keys: the navigation that is not a tool, then one line per tool, tab and layer
  help.innerHTML = `<div><kbd>shift</kbd>/<kbd>right</kbd>-drag pan &nbsp; <kbd>wheel</kbd>/pinch zoom</div>
    <div><kbd>F</kbd> fit &nbsp; <kbd>C</kbd> clear trajectories &nbsp; <kbd>Z</kbd> undo &nbsp; <kbd>Tab</kbd> next field</div>` +
    tools.map(t => `<div>${t.key ? kbd(t.key) : '<kbd>Esc</kbd>'} <b>${t.label}</b>: ${t.help || t.title || ''}</div>`).join('') +
    actions.map(a => `<div>${kbd(a.key)} <b>${a.label}</b>: ${a.help || a.title || ''}</div>`).join('') +
    tabs.map(t => `<div>${kbd(t.key)} <b>${t.label}</b>: ${t.help || t.title || ''}</div>`).join('') +
    `<div>${layers.filter(l => l.key).map(l => `${kbd(l.key)} ${l.label}`).join(' &nbsp; ')}: layers</div>`;

  let lastShapes = '';
  function refresh() {
    for (const b of root.querySelectorAll('[data-tool]')) {
      const on = b.dataset.tool === app.tool.id;
      b.classList.toggle('on', on); b.setAttribute('aria-checked', on);
    }
    for (const b of root.querySelectorAll('[data-action]')) {
      const a = actions.find(a => a.id === b.dataset.action), busy = !!a.busy?.();
      b.classList.toggle('on', busy); b.setAttribute('aria-busy', busy);
    }
    for (const b of root.querySelectorAll('[data-tab]')) {
      b.classList.toggle('on', app.dock.active === b.dataset.tab);
      b.disabled = !app.dock.available(b.dataset.tab);
    }
    const t = app.tool, key = t.shapes ? t.id + ':' + (t.shapeKey ? t.shapeKey() : t.shape) : '';
    if (key !== lastShapes) {
      lastShapes = key;
      shapes.hidden = !t.shapes;
      shapes.innerHTML = t.shapes ? t.shapes.map(s => `<button type="button" class="tbb tbshape${(t.shapeOn ? t.shapeOn(s.id) : s.id === t.shape) ? ' on' : ''}" data-shape="${s.id}" title="${s.title || s.label}">${s.label}</button>`).join('') : '';
    }
  }

  // one card per tool that has something to say; card() returns an element, an HTML string or null
  const cards = new Map();
  function renderCards() {
    for (const t of tools) {
      if (!t.card) continue;
      const c = t.card(app);
      let box = cards.get(t.id);
      if (!c) { if (box) { box.remove(); cards.delete(t.id); } continue; }
      if (!box) {
        box = document.createElement('div'); box.className = 'card'; box.dataset.card = t.id;
        // a click on a card's heading folds it to that line, to uncover the plot
        box.addEventListener('click', e => { if (e.target.closest('.cardhead') && !e.target.closest('button')) box.classList.toggle('min'); });
        cardsBox.appendChild(box); cards.set(t.id, box);
      }
      if (typeof c === 'string') { if (box.dataset.html !== c) { box.innerHTML = c; box.dataset.html = c; } }
      else if (box.firstChild !== c || box.childNodes.length !== 1) box.replaceChildren(c);
    }
  }

  return { refresh, renderCards };
}

export function mountLayers(button, pop, app) {
  const render = () => {
    pop.innerHTML = `<div class="chips">${app.layers.map(l => `<span class="chip ${l.enabled ? '' : 'off'}" data-id="${l.id}" role="switch" aria-checked="${l.enabled}">${l.label} ${kbd(l.key)}</span>`).join('')}</div>`;
  };
  pop.addEventListener('click', e => {
    const c = e.target.closest('.chip'); if (!c) return;
    app.toggleLayer(c.dataset.id);
  });
  button.addEventListener('click', () => togglePop(pop, button));
  render();
  return render;
}

// popovers: one open at a time, closed by a click elsewhere or Esc
let openPop = null;
function togglePop(pop, button) {
  const show = pop.hidden;
  closePopovers();
  if (show) { pop.hidden = false; button.setAttribute('aria-expanded', 'true'); openPop = [pop, button]; }
}
export function closePopovers() {
  if (!openPop) return false;
  const [pop, button] = openPop;
  pop.hidden = true; button.setAttribute('aria-expanded', 'false'); openPop = null;
  return true;
}
// (a press on the plot that closes a popover does only that, and starts no trajectory)
document.addEventListener('pointerdown', e => {
  if (!openPop || openPop[0].contains(e.target) || openPop[1].contains(e.target)) return;
  closePopovers();
  if (e.target.id === 'plot') e.stopPropagation();
}, true);
