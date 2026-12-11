// ---------- shared helpers ----------
window.gei = {
  rowOf(src, el) {
    const d = dash.data(src);
    if (d.status !== 'ok') return { status: d.status };
    if (!Array.isArray(d.data)) return { status: 'ok', value: d.data };
    const w = el.dataset.where;
    let row;
    if (w) {
      const i = w.indexOf('=');
      const k = decodeURIComponent(w.slice(0, i)), v = decodeURIComponent(w.slice(i + 1));
      row = d.data.find((r) => String(r[k]) === v);
    } else row = d.data[+(el.dataset.row || 0)];
    if (!row) return { status: 'missing' };
    return { status: 'ok', value: row[el.dataset.field] };
  },
  fmt(v, f) {
    if (v === null || v === undefined || v === '') return '—';
    const n = +v;
    if (f === 'num') return d3.format(',')(n);
    if (f === 'short') return n >= 1e6 ? d3.format('.3~s')(n).replace('G', 'B') : d3.format(',')(n);
    if (f === 'pct') return (n > 0 ? '+' : '') + d3.format('.1f')(n) + '%';
    if (f === 'pct1') return d3.format('.1f')(n) + '%';
    if (f === 'dec1') return d3.format('.1f')(n);
    return String(v);
  },
  tip(box) {
    let t = box.querySelector('.gei-tip');
    if (!t) { t = document.createElement('div'); t.className = 'gei-tip'; t.hidden = true; box.appendChild(t); }
    return {
      show(html, ev) {
        t.textContent = html; t.hidden = false;
        const r = box.getBoundingClientRect();
        let x = ev.clientX - r.left + 12, y = ev.clientY - r.top - 28;
        x = Math.min(x, box.clientWidth - t.offsetWidth - 4);
        t.style.left = Math.max(0, x) + 'px'; t.style.top = Math.max(0, y) + 'px';
      },
      hide() { t.hidden = true; }
    };
  },
  fail(el, status) {
    el.replaceChildren();
    if (status !== 'loading') {
      const p = document.createElement('p'); p.className = 'gei-note';
      p.textContent = status === 'error' ? "This chart's data didn't load." : '';
      el.appendChild(p);
    }
  }
};

// ---------- calcs ----------
dash.calc('ca_new_change', {
  inputs: ['canada_targets'],
  fn: (targets) => {
    const a = targets.find((r) => String(r.year) === '2026'), b = targets.find((r) => String(r.year) === '2027');
    return a && b ? Math.round(((+b.new_students - +a.new_students) / +a.new_students) * 1000) / 10 : null;
  }
});
dash.calc('uk_change', {
  inputs: ['uk_visas'],
  fn: (visas) => {
    const a = visas.find((r) => r.period === 'YE Dec 2025'), b = visas.find((r) => r.period === 'YE Sep 2026');
    return a && b ? Math.round(((+b.grants - +a.grants) / +a.grants) * 1000) / 10 : null;
  }
});

// ---------- figures ----------
dash.draw('fig', (el) => {
  const r = gei.rowOf(el.dataset.source, el);
  if (r.status !== 'ok') { el.textContent = '—'; return; }
  el.textContent = gei.fmt(r.value, el.dataset.fmt);
  if (el.dataset.fmt === 'pct' && r.value !== null) {
    el.classList.toggle('gei-up', +r.value > 0);
    el.classList.toggle('gei-down', +r.value < 0);
  }
});

dash.draw('sw0', (el) => { el.style.background = dash.colors[0]; });
dash.draw('sw1', (el) => { el.style.background = dash.colors[1]; });

// ---------- lede ----------
dash.draw('lede', (el) => {
  const d = dash.data('destinations');
  if (d.status !== 'ok') { el.textContent = '—'; return; }
  const rows = d.data.filter((r) => r.change_pct !== null && r.change_pct !== '');
  const nm = (c) => (c === 'United States' || c === 'United Kingdom' || c === 'Netherlands' ? 'the ' + c : c);
  const up = rows.filter((r) => +r.change_pct > 0).map((r) => nm(r.country));
  const down = rows.filter((r) => +r.change_pct < 0).map((r) => nm(r.country));
  const list = (a) => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  const parts = [];
  if (down.length) parts.push('International student numbers are falling in ' + list(down));
  if (up.length) parts.push((down.length ? 'while ' : 'Numbers are growing in ') + list(up) + (down.length ? ' keep growing' : ''));
  el.textContent = parts.join(' ') + '. Latest official figures for each country, with sector outlooks to guide course choices.';
});

// ---------- destinations chart ----------
dash.draw('dest-chart', (el) => {
  const d = dash.data('destinations');
  if (d.status !== 'ok') { gei.fail(el, d.status); return; }
  const rows = d.data.slice().sort((a, b) => +b.students - +a.students);
  const W = el.clientWidth || 600, bh = 26, gap = 10;
  const svg = d3.create('svg').attr('role', 'img').attr('aria-label', 'International students by destination country');
  const probe = svg.append('g');
  el.replaceChildren(svg.node());
  let lw = 0;
  rows.forEach((r) => { const t = probe.append('text').text(r.country); lw = Math.max(lw, t.node().getComputedTextLength()); });
  probe.remove();
  const left = lw + 12, right = 120, H = rows.length * (bh + gap);
  svg.attr('viewBox', `0 0 ${W} ${H}`).attr('height', H);
  const x = d3.scaleLinear().domain([0, d3.max(rows, (r) => +r.students)]).range([0, Math.max(40, W - left - right)]);
  const tip = gei.tip(el);
  const g = svg.selectAll('g.row').data(rows).join('g').attr('transform', (r, i) => `translate(0,${i * (bh + gap)})`);
  g.append('text').attr('x', left - 8).attr('y', bh / 2).attr('dy', '0.35em').attr('text-anchor', 'end').text((r) => r.country);
  g.append('rect').attr('x', left).attr('height', bh).attr('rx', 3).attr('width', (r) => x(+r.students)).style('fill', dash.colors[0])
    .on('pointermove', (ev, r) => tip.show(`${r.country}: ${d3.format(',')(+r.students)} · ${r.period} · ${r.measure}`, ev))
    .on('pointerleave', () => tip.hide());
  g.append('text').attr('class', 'gei-val').attr('x', (r) => left + x(+r.students) + 6).attr('y', bh / 2).attr('dy', '0.35em')
    .text((r) => d3.format('.3~s')(+r.students) + (r.change_pct === null || r.change_pct === '' ? '' : '  ' + gei.fmt(r.change_pct, 'pct')));
});

// ---------- PAL chart ----------
dash.draw('pal-chart', (el) => {
  const d = dash.data('canada_pal');
  if (d.status !== 'ok') { gei.fail(el, d.status); return; }
  const rows = d.data.filter((r) => +r.allocation > 0).sort((a, b) => +b.allocation - +a.allocation);
  const W = el.clientWidth || 500, bh = 20, gap = 6;
  const svg = d3.create('svg').attr('role', 'img').attr('aria-label', '2027 study permit application allocations by province');
  el.replaceChildren(svg.node());
  const probe = svg.append('g'); let lw = 0;
  rows.forEach((r) => { lw = Math.max(lw, probe.append('text').text(r.province).node().getComputedTextLength()); });
  probe.remove();
  const left = lw + 10, right = 70, H = rows.length * (bh + gap);
  svg.attr('viewBox', `0 0 ${W} ${H}`).attr('height', H);
  const x = d3.scaleLinear().domain([0, d3.max(rows, (r) => +r.allocation)]).range([0, Math.max(30, W - left - right)]);
  const tip = gei.tip(el);
  const g = svg.selectAll('g').data(rows).join('g').attr('transform', (r, i) => `translate(0,${i * (bh + gap)})`);
  g.append('text').attr('x', left - 6).attr('y', bh / 2).attr('dy', '0.35em').attr('text-anchor', 'end').text((r) => r.province);
  g.append('rect').attr('x', left).attr('height', bh).attr('rx', 3).attr('width', (r) => x(+r.allocation)).style('fill', dash.colors[0])
    .on('pointermove', (ev, r) => tip.show(`${r.province}: ${d3.format(',')(+r.allocation)} applications`, ev))
    .on('pointerleave', () => tip.hide());
  g.append('text').attr('class', 'gei-val').attr('x', (r) => left + x(+r.allocation) + 5).attr('y', bh / 2).attr('dy', '0.35em').text((r) => d3.format(',')(+r.allocation));
});

// ---------- column chart (shared) ----------
window.gei.columns = (el, rows, labelKey, valKey, aria, tipFmt) => {
  const W = el.clientWidth || 500, H = 220, m = { t: 24, r: 8, b: 28, l: 8 };
  const svg = d3.create('svg').attr('role', 'img').attr('aria-label', aria).attr('viewBox', `0 0 ${W} ${H}`).attr('height', H);
  el.replaceChildren(svg.node());
  const x = d3.scaleBand().domain(rows.map((r) => r[labelKey])).range([m.l, W - m.r]).padding(0.35);
  const y = d3.scaleLinear().domain([0, d3.max(rows, (r) => +r[valKey]) * 1.1]).range([H - m.b, m.t]);
  const tip = gei.tip(el);
  svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', H - m.b).attr('y2', H - m.b).style('stroke', 'var(--cds-chart-axis)');
  const g = svg.selectAll('g.c').data(rows).join('g');
  g.append('rect').attr('x', (r) => x(r[labelKey])).attr('width', x.bandwidth()).attr('y', (r) => y(+r[valKey])).attr('height', (r) => y(0) - y(+r[valKey])).attr('rx', 3).style('fill', dash.colors[0])
    .on('pointermove', (ev, r) => tip.show(tipFmt(r), ev)).on('pointerleave', () => tip.hide());
  g.append('text').attr('class', 'gei-val').attr('text-anchor', 'middle').attr('x', (r) => x(r[labelKey]) + x.bandwidth() / 2).attr('y', (r) => y(+r[valKey]) - 6).text((r) => d3.format('.3~s')(+r[valKey]));
  g.append('text').attr('text-anchor', 'middle').attr('x', (r) => x(r[labelKey]) + x.bandwidth() / 2).attr('y', H - 8).text((r) => r[labelKey]);
};
dash.draw('holders-chart', (el) => {
  const d = dash.data('canada_holders');
  if (d.status !== 'ok') { gei.fail(el, d.status); return; }
  const rows = d.data.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  gei.columns(el, rows, 'label', 'holders', 'Study permit holders in Canada over time', (r) => `${r.label}: ${d3.format(',')(+r.holders)} holders`);
});
dash.draw('uk-chart', (el) => {
  const d = dash.data('uk_visas');
  if (d.status !== 'ok') { gei.fail(el, d.status); return; }
  const rows = d.data.slice().sort((a, b) => +a.order - +b.order);
  gei.columns(el, rows, 'period', 'grants', 'UK sponsored study visas granted over rolling years', (r) => `${r.period}: ${d3.format(',')(+r.grants)} visas`);
});

// ---------- GDP chart ----------
dash.draw('gdp-chart', (el) => {
  const d = dash.data('gdp');
  if (d.status !== 'ok') { gei.fail(el, d.status); return; }
  const rows = d.data.slice().sort((a, b) => +b.g2026 - +a.g2026);
  const W = el.clientWidth || 600, bh = 11, gap = 10;
  const svg = d3.create('svg').attr('role', 'img').attr('aria-label', 'IMF real GDP growth forecasts for 2026 and 2027 by economy');
  el.replaceChildren(svg.node());
  const probe = svg.append('g'); let lw = 0;
  rows.forEach((r) => { lw = Math.max(lw, probe.append('text').text(r.economy).node().getComputedTextLength()); });
  probe.remove();
  const left = lw + 10, right = 44, rowH = bh * 2 + 2 + gap, H = rows.length * rowH;
  svg.attr('viewBox', `0 0 ${W} ${H}`).attr('height', H);
  const x = d3.scaleLinear().domain([0, d3.max(rows, (r) => Math.max(+r.g2026, +r.g2027))]).range([0, Math.max(30, W - left - right)]);
  const tip = gei.tip(el);
  const g = svg.selectAll('g').data(rows).join('g').attr('transform', (r, i) => `translate(0,${i * rowH})`);
  g.append('text').attr('x', left - 6).attr('y', bh + 1).attr('dy', '0.35em').attr('text-anchor', 'end').text((r) => r.economy);
  [['g2026', 0, '2026'], ['g2027', 1, '2027']].forEach(([k, i, yr]) => {
    g.append('rect').attr('x', left).attr('y', i * (bh + 2)).attr('height', bh).attr('rx', 2).attr('width', (r) => x(Math.max(0, +r[k]))).style('fill', dash.colors[i])
      .on('pointermove', (ev, r) => tip.show(`${r.economy} ${yr}: ${(+r[k]).toFixed(1)}%`, ev)).on('pointerleave', () => tip.hide());
    g.append('text').attr('class', 'gei-val').attr('x', (r) => left + x(Math.max(0, +r[k])) + 4).attr('y', i * (bh + 2) + bh / 2).attr('dy', '0.35em').text((r) => (+r[k]).toFixed(1) + '%');
  });
});

// ---------- sector lists ----------
dash.draw('sector-list', (el) => {
  const d = dash.data('sectors');
  el.replaceChildren();
  if (d.status !== 'ok') { const li = document.createElement('li'); li.textContent = d.status === 'error' ? "This list didn't load." : '—'; el.appendChild(li); return; }
  d.data.filter((r) => r.sector === el.dataset.sector).forEach((r) => {
    const li = document.createElement('li');
    const a = document.createElement('span'); a.className = 'gei-ind'; a.textContent = r.indicator;
    const v = document.createElement('span'); v.className = 'gei-v'; v.textContent = r.value;
    li.append(a, v); el.appendChild(li);
  });
});

// ---------- Asia regions ----------
dash.draw('region-chart', (el) => {
  const d = dash.data('asia_markets');
  if (d.status !== 'ok') { gei.fail(el, d.status); return; }
  const rows = d.data.filter((r) => r.subregion === el.dataset.region && (r.outbound !== null || r.inbound !== null))
    .sort((a, b) => Math.max(+b.outbound || 0, +b.inbound || 0) - Math.max(+a.outbound || 0, +a.inbound || 0));
  const W = el.clientWidth || 600, bh = 12, gap = 12;
  const svg = d3.create('svg').attr('role', 'img').attr('aria-label', 'Students studying abroad and international students hosted, ' + el.dataset.region);
  el.replaceChildren(svg.node());
  const probe = svg.append('g'); let lw = 0;
  rows.forEach((r) => { lw = Math.max(lw, probe.append('text').text(r.country).node().getComputedTextLength()); });
  probe.remove();
  const left = lw + 10, right = 60, rowH = bh * 2 + 2 + gap, H = Math.max(rowH, rows.length * rowH);
  svg.attr('viewBox', `0 0 ${W} ${H}`).attr('height', H);
  const max = d3.max(rows, (r) => Math.max(+r.outbound || 0, +r.inbound || 0)) || 1;
  const x = d3.scaleLinear().domain([0, max]).range([0, Math.max(30, W - left - right)]);
  const tip = gei.tip(el);
  const g = svg.selectAll('g').data(rows).join('g').attr('transform', (r, i) => `translate(0,${i * rowH})`);
  g.append('text').attr('x', left - 6).attr('y', bh + 1).attr('dy', '0.35em').attr('text-anchor', 'end').text((r) => r.country);
  [['outbound', 0, 'studying abroad', 'out_period'], ['inbound', 1, 'hosted', 'in_period']].forEach(([k, i, lab, per]) => {
    const has = g.filter((r) => r[k] !== null && r[k] !== '');
    has.append('rect').attr('x', left).attr('y', i * (bh + 2)).attr('height', bh).attr('rx', 2).attr('width', (r) => x(+r[k])).style('fill', dash.colors[i])
      .on('pointermove', (ev, r) => tip.show(`${r.country}: ${d3.format(',')(+r[k])} ${lab} (${r[per]})`, ev)).on('pointerleave', () => tip.hide());
    has.append('text').attr('class', 'gei-val').attr('x', (r) => left + x(+r[k]) + 4).attr('y', i * (bh + 2) + bh / 2).attr('dy', '0.35em').text((r) => d3.format('.3~s')(+r[k]));
  });
});
dash.draw('region-rows', (tb) => {
  const d = dash.data('asia_markets');
  tb.replaceChildren();
  if (d.status !== 'ok') { const tr = tb.insertRow(); const td = tr.insertCell(); td.colSpan = 9; td.textContent = d.status === 'error' ? "This table didn't load." : '—'; return; }
  const f = (v, p) => (v === null || v === '' || v === undefined ? '—' : p ? (+v).toFixed(1) + '%' : d3.format(',')(+v));
  d.data.filter((r) => r.subregion === tb.dataset.region).forEach((r) => {
    const tr = tb.insertRow();
    const cell = (txt, cls) => { const td = tr.insertCell(); if (cls) td.className = cls; td.textContent = txt; return td; };
    cell(r.country, 'c');
    const rc = tr.insertCell(); const sp = document.createElement('span'); sp.className = 'gei-role'; sp.textContent = r.role; rc.appendChild(sp);
    cell(f(r.outbound), 'n'); cell(r.out_period || '—'); cell(f(r.inbound), 'n'); cell(r.in_period || '—');
    cell(f(r.gdp2026, 1), 'n'); cell(f(r.gdp2027, 1), 'n'); cell(r.note, 'w');
  });
});

// ---------- LUCT pilot ----------
dash.calc('luct_count', { inputs: ['luct_programs'], fn: (programs) => programs.length });
dash.calc('luct_min_fee', { inputs: ['luct_programs'], fn: (programs) => (programs.length ? d3.min(programs, (p) => +p.tuition_after_50) : null) });
dash.calc('luct_min_ielts', { inputs: ['luct_programs'], fn: (programs) => (programs.length ? d3.min(programs, (p) => +p.ielts) : null) });
window.geiLuctLevel = '';
document.querySelectorAll('#luct-level').forEach((sel) => sel.addEventListener('change', () => { window.geiLuctLevel = sel.value; dash.draw('luct-cards'); }));
dash.draw('luct-cards', (el) => {
  const d = dash.data('luct_programs');
  el.replaceChildren();
  if (d.status !== 'ok') { if (d.status === 'error') { const p = document.createElement('p'); p.className = 'gei-note'; p.textContent = "Program data didn't load."; el.appendChild(p); } return; }
  const money = (v) => 'RM ' + d3.format(',')(+v);
  const lvl = window.geiLuctLevel || '';
  d.data.filter((p) => !lvl || p.level === lvl).sort((a, b) => +a.order - +b.order).forEach((p) => {
    const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text; return e; };
    const card = document.createElement('article'); card.className = 'gei-card luct-card';
    const meta = document.createElement('span'); meta.className = 'gei-meta';
    meta.append(mk('span', '', p.level), document.createTextNode(' · '), mk('span', '', p.duration));
    card.append(meta, mk('h3', '', p.program));
    const t = document.createElement('table'); t.className = 'luct-fees';
    const row = (label, val, extra) => { const tr = t.insertRow(); tr.insertCell().textContent = label; const td = tr.insertCell(); td.appendChild(mk('span', '', money(val))); if (extra) { const s = document.createElement('span'); s.className = 'luct-tbc'; s.textContent = ' ' + extra; td.appendChild(s); } };
    row('Tuition, full program (incl. 6% tax)', p.tuition_with_sst);
    row('With 50% scholarship', p.tuition_after_50, p.scholarship_confirmed ? '' : '(to be confirmed)');
    row('Resource fees (incl. 6% tax)', p.resource_with_sst);
    const tr = t.insertRow(); tr.insertCell().textContent = 'English (IELTS)'; tr.insertCell().appendChild(mk('span', '', (+p.ielts).toFixed(1)));
    card.appendChild(t);
    const ul = document.createElement('ul'); ul.className = 'luct-bands';
    [['green', 'var(--color-ok)'], ['amber', 'var(--color-warn)'], ['blue', dash.colors[0]]].forEach(([f, c]) => {
      const li = document.createElement('li'); const dot = document.createElement('span'); dot.className = 'luct-dot'; dot.style.background = c;
      li.append(dot, mk('span', '', p[f])); ul.appendChild(li);
    });
    card.appendChild(ul);
    const car = document.createElement('p'); car.className = 'gei-note'; car.append(document.createTextNode('Careers: '), mk('span', '', p.careers));
    card.appendChild(car);
    el.appendChild(card);
  });
});
dash.draw('luct-once', (el) => {
  const d = dash.data('luct_once');
  el.replaceChildren();
  if (d.status !== 'ok') { const li = document.createElement('li'); li.textContent = d.status === 'error' ? "Fees didn't load." : '—'; el.appendChild(li); return; }
  d.data.forEach((r) => {
    const li = document.createElement('li');
    const a = document.createElement('span'); a.className = 'gei-ind';
    const n = document.createElement('span'); n.textContent = r.item;
    const note = document.createElement('span'); note.textContent = r.note;
    a.append(n, document.createElement('br'), note);
    const v = document.createElement('span'); v.className = 'gei-v'; v.textContent = 'RM ' + d3.format(',')(+r.amount_with_sst);
    li.append(a, v); el.appendChild(li);
  });
});

// ---------- Study to Work ----------
window.geiSwFilter = '';
document.querySelectorAll('#sw-filter').forEach((sel) => sel.addEventListener('change', () => { window.geiSwFilter = sel.value; dash.draw('sw-cards'); }));
dash.draw('sw-rows', (tb) => {
  const d = dash.data('study_work');
  tb.replaceChildren();
  if (d.status !== 'ok') { const tr = tb.insertRow(); const td = tr.insertCell(); td.colSpan = 5; td.textContent = d.status === 'error' ? "This table didn't load." : '—'; return; }
  d.data.slice().sort((a, b) => +a.order - +b.order).forEach((r) => {
    const tr = tb.insertRow();
    const cell = (txt, cls) => { const td = tr.insertCell(); if (cls) td.className = cls; td.textContent = txt; return td; };
    cell(r.country, 'c'); cell(r.during, 'w'); cell(r.after, 'w'); cell(r.demand, 'w'); cell(r.route);
  });
});
dash.draw('sw-cards', (el) => {
  const d = dash.data('study_work');
  el.replaceChildren();
  if (d.status !== 'ok') { if (d.status === 'error') { const p = document.createElement('p'); p.className = 'gei-note'; p.textContent = "Country data didn't load."; el.appendChild(p); } return; }
  const f = window.geiSwFilter || '';
  d.data.filter((r) => !f || r.tag === f).sort((a, b) => +a.order - +b.order).forEach((r) => {
    const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text; return e; };
    const card = document.createElement('article'); card.className = 'gei-card sw-card';
    card.append(mk('span', 'sw-tag ' + (r.tag === 'Start now' ? 'now' : 'hub'), r.tag), mk('h3', '', r.country), mk('p', 'sw-role', r.role), mk('p', 'sw-demand', r.demand));
    const block = (label, text) => { const div = document.createElement('div'); div.className = 'sw-block'; const b = document.createElement('b'); b.textContent = label; div.append(b, mk('span', '', text)); return div; };
    card.append(block('Opportunity', r.opportunity), block('Industries hiring', r.industries), block('Work while studying', r.during), block('After you graduate', r.after));
    const plan = document.createElement('div'); plan.className = 'sw-block'; const pb = document.createElement('b'); pb.textContent = 'What to plan for'; const ul = document.createElement('ul');
    (r.plan || []).forEach((t) => { const li = document.createElement('li'); li.textContent = t; ul.appendChild(li); });
    plan.append(pb, ul); card.appendChild(plan);
    const route = document.createElement('div'); route.className = 'sw-route'; const rb = document.createElement('b'); rb.textContent = 'Best route now: '; route.append(rb, mk('span', '', r.route)); card.appendChild(route);
    const src = document.createElement('p'); src.className = 'sw-src'; src.append(document.createTextNode('Sources: '));
    (r.sources || []).forEach((s, i) => { if (!/^https?:\/\//.test(s[1])) return; if (i) src.append(document.createTextNode(' · ')); const a = document.createElement('a'); a.href = s[1]; a.target = '_blank'; a.rel = 'noopener'; a.textContent = s[0]; src.appendChild(a); });
    card.appendChild(src);
    el.appendChild(card);
  });
});

// ---------- Policy watch + case studies ----------
function geiCard(r, kind) {
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const card = mk('article', 'gei-card pw-card');
  const top = mk('div', 'pw-top');
  if (kind === 'policy') {
    const lab = { up: '▲ Opportunity', down: '▼ Tightening', mixed: '◆ Mixed' }[r.signal] || '◆ Mixed';
    top.append(mk('span', 'pw-sig ' + (r.signal || 'mixed'), lab), mk('span', 'gei-meta', r.region + ' · ' + new Date(r.date).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })));
  } else {
    top.append(mk('span', 'pw-sig ' + (r.type === 'Real story' ? 'up' : 'mixed'), r.type), mk('span', 'gei-meta', r.who));
  }
  card.append(top, mk('h3', '', r.headline || r.title));
  const block = (label, text, cls) => { const d = mk('div', 'pw-block' + (cls ? ' ' + cls : '')); d.append(mk('b', '', label), mk('span', '', text)); return d; };
  if (kind === 'policy') {
    const f = block('What happened', r.fact);
    if (/^https?:\/\//.test(r.url || '')) { const a = mk('a', '', ' Source: ' + r.source + ' ↗'); a.href = r.url; a.target = '_blank'; a.rel = 'noopener'; a.style.color = 'inherit'; f.appendChild(a); }
    card.append(f, block('Our analysis: what it means for students', r.analysis, 'pw-analysis'));
  } else {
    card.append(block('The story', r.story), block('The lesson', r.lesson, 'pw-analysis'));
  }
  const lo = mk('div', 'pw-block'); lo.append(mk('b', '', 'What to look out for')); const ul = mk('ul');
  (r.lookout || []).forEach(t => ul.appendChild(mk('li', '', t))); lo.appendChild(ul); card.appendChild(lo);
  return card;
}
dash.draw('policy-cards', (el) => { const d = dash.data('policy'); el.replaceChildren(); if (d.status === 'ok') d.data.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).forEach(r => el.appendChild(geiCard(r, 'policy'))); });
dash.draw('case-cards', (el) => { const d = dash.data('cases'); el.replaceChildren(); if (d.status === 'ok') d.data.forEach(r => el.appendChild(geiCard(r, 'case'))); });

// ---------- Source registry ----------
dash.draw('source-list', (el) => {
  const d = dash.data('sources'); el.replaceChildren(); if (d.status !== 'ok') return;
  const tiers = [...new Set(d.data.map(s => s.tier))];
  tiers.forEach(t => {
    const card = document.createElement('div'); card.className = 'gei-card'; card.style.marginBottom = 'var(--cds-gap-md)';
    const h = document.createElement('h3'); h.textContent = t; card.appendChild(h);
    const wrap = document.createElement('div'); wrap.className = 'gei-tablewrap';
    const tb = document.createElement('table'); tb.className = 'gei-table';
    tb.innerHTML = '<thead><tr><th>Source</th><th>Region</th><th>What it covers</th><th>Updated</th></tr></thead>';
    const body = tb.createTBody();
    d.data.filter(s => s.tier === t).forEach(s => {
      const tr = body.insertRow();
      const c0 = tr.insertCell(); c0.className = 'c';
      if (/^https?:\/\//.test(s.url)) { const a = document.createElement('a'); a.href = s.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = s.name; a.style.color = 'inherit'; c0.appendChild(a); } else c0.textContent = s.name;
      tr.insertCell().textContent = s.region; const c2 = tr.insertCell(); c2.className = 'w'; c2.textContent = s.covers; tr.insertCell().textContent = s.frequency;
    });
    wrap.appendChild(tb); card.appendChild(wrap); el.appendChild(card);
  });
});

// ---------- tabs ----------
(function () {
  const tabs = Array.from(document.querySelectorAll('.gei-tab'));
  const secs = Array.from(document.querySelectorAll('.gei-sec'));
  function open(id, initial) {
    if (!secs.some((s) => s.id === id)) id = 'overview';
    secs.forEach((s) => { s.hidden = s.id !== id; });
    tabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === id)));
    if (!(initial && window.GEI_PATH)) dash.setLink(id);
    dash.redraw();
  }
  tabs.forEach((t) => t.addEventListener('click', () => open(t.dataset.tab)));
  const h = (location.hash || '').replace('#', '') || window.GEI_TAB || '';
  if (h) open(h, true);
})();
