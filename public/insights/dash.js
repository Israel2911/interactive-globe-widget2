// Minimal stand-in for the dashboard runtime: loads JSON datasets and runs draw/calc functions.
(function () {
  const SOURCES = ['asia_markets','canada_holders','canada_pal','canada_targets','destinations','facts','gdp','sectors','study_work','uk_visas','luct_programs','luct_once','policy','cases','sources'];
  const store = {}, calcs = {}, draws = {};
  let ready = false;
  function data(id) {
    if (calcs[id]) {
      const ins = calcs[id].inputs.map(data);
      if (ins.some(i => i.status !== 'ok')) return { status: ins.find(i => i.status !== 'ok').status };
      try { return { status: 'ok', data: calcs[id].fn(...ins.map(i => i.data)) }; } catch (e) { return { status: 'error' }; }
    }
    if (!ready) return { status: 'loading' };
    return id in store ? { status: 'ok', data: store[id] } : { status: 'error' };
  }
  function run(name) {
    const fn = draws[name]; if (!fn) return;
    document.querySelectorAll(`[data-draw="${name}"]`).forEach(el => { try { fn(el); } catch (e) { console.error('[insights]', name, e); } });
  }
  window.dash = {
    colors: ['#2563eb', '#f59e0b', '#10b981', '#ef4444'],
    data,
    calc(id, def) { calcs[id] = def; },
    draw(name, fn) { if (fn) { draws[name] = fn; } run(name); },
    redraw() { Object.keys(draws).forEach(run); },
    setLink(id) { try { history.replaceState(null, '', '/insights/' + (id === 'overview' ? '' : id + '/')); } catch (e) {} }
  };
  Promise.all(SOURCES.map(s => fetch('data/' + s + '.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(j => { if (j !== null) store[s] = j; }).catch(() => {})))
    .then(() => { ready = true; window.dash.redraw(); });
  let t; window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => window.dash.redraw(), 200); });
})();
