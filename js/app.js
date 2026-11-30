(function () {
  'use strict';

  const DATA = window.EDU;

  if (!DATA || !Array.isArray(DATA.countries)) {
    document.querySelectorAll('.page').forEach((page) => { page.hidden = true; });
    document.getElementById('main').innerHTML =
      '<div class="wrap page-body"><div class="panel panel--error">' +
        '<h1>EduRadar could not load its data</h1>' +
        '<p>The file <code>countries.js</code> was not found or could not be read.</p>' +
        '<p>Place <code>countries.js</code> in the same folder as <code>index.html</code> and reload the page.</p>' +
      '</div></div>';
    return;
  }

  const COUNTRIES = DATA.countries.slice().sort((a, b) => a.name.localeCompare(b.name));
  const BY_ISO = Object.fromEntries(COUNTRIES.map((c) => [c.iso3, c]));

  const GROUP_ORDER = ['Urgent', 'High priority', 'Watchlist', 'Stable'];
  const GROUP_KEY = { 'Urgent': 'urgent', 'High priority': 'high', 'Watchlist': 'watch', 'Stable': 'stable' };
  const GROUP_RANK = { 'Urgent': 0, 'High priority': 1, 'Watchlist': 2, 'Stable': 3 };

  const ICONS = {
    urgent: '<circle cx="5" cy="5" r="4"></circle>',
    high: '<path d="M5 1 9.6 9H0.4Z"></path>',
    watch: '<rect x="1.2" y="1.2" width="7.6" height="7.6"></rect>',
    stable: '<path d="M5 0.6 9.4 5 5 9.4 0.6 5Z"></path>',
    none: '<rect x="1.5" y="4" width="7" height="2"></rect>'
  };

  const SERIES = [
    {
      key: 'primary',
      name: 'Primary school',
      shape: 'circle',
      text: 'Children enrolled in primary school as a share of the primary-age population. It is usually the highest line, because this is where nearly every child starts.'
    },
    {
      key: 'secondary',
      name: 'Secondary school',
      shape: 'square',
      text: 'Enrolment in secondary school as a share of the secondary-age population. The gap below the primary line shows how many children are lost after primary school.'
    },
    {
      key: 'tertiary',
      name: 'University',
      shape: 'diamond',
      text: 'Enrolment in university or college as a share of the five-year age group that follows secondary school.'
    }
  ];

  const CHART = { w: 680, h: 340, left: 44, right: 88, top: 16, bottom: 34 };

  const MARK_SVG =
    '<svg class="mark" viewBox="0 0 36 36" aria-hidden="true" focusable="false">' +
      '<rect class="mark-bg" x="1" y="1" width="34" height="34" rx="10"></rect>' +
      '<circle class="mark-ring" cx="18" cy="18" r="12"></circle>' +
      '<circle class="mark-ring" cx="18" cy="18" r="6.5"></circle>' +
      '<line class="mark-sweep" x1="18" y1="18" x2="18" y2="6"></line>' +
      '<circle class="mark-blip" cx="25.5" cy="11.5" r="1.8"></circle>' +
      '<circle class="mark-core" cx="18" cy="18" r="1.8"></circle>' +
    '</svg>';

  const RADAR_SVG =
    '<svg class="hero-art" viewBox="0 0 400 400" aria-hidden="true" focusable="false">' +
      '<circle cx="200" cy="200" r="190"></circle>' +
      '<circle cx="200" cy="200" r="140"></circle>' +
      '<circle cx="200" cy="200" r="90"></circle>' +
      '<circle cx="200" cy="200" r="40"></circle>' +
      '<line x1="10" y1="200" x2="390" y2="200"></line>' +
      '<line x1="200" y1="10" x2="200" y2="390"></line>' +
      '<line class="sweep" x1="200" y1="200" x2="334" y2="66"></line>' +
      '<circle class="blip" cx="290" cy="110" r="7"></circle>' +
      '<circle class="blip-dim" cx="120" cy="250" r="5"></circle>' +
      '<circle class="blip-dim" cx="250" cy="300" r="5"></circle>' +
      '<circle class="blip-dim" cx="160" cy="120" r="4"></circle>' +
    '</svg>';

  const esc = (value) => String(value === null || value === undefined ? '' : value)
    .replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  const isNum = (v) => typeof v === 'number' && isFinite(v);
  const byIso = (iso) => (iso && BY_ISO[iso]) || null;
  const pctText = (v, digits = 1) => (isNum(v) ? v.toFixed(digits) + '%' : 'No data');
  const intText = (v) => (isNum(v) ? v.toLocaleString('en-US') : 'No data');
  const live = (message) => { document.getElementById('live').textContent = message; };

  const groupKey = (group) => (group && GROUP_KEY[group]) || 'none';
  const groupLabel = (group) => (group && GROUP_KEY[group] ? group : 'Not classified');

  const groupChip = (group) => {
    const key = groupKey(group);
    return '<span class="chip chip--' + key + '">' +
      '<svg viewBox="0 0 10 10" aria-hidden="true" focusable="false">' + ICONS[key] + '</svg>' +
      esc(groupLabel(group)) + '</span>';
  };

  const groupBadge = (group) => {
    const key = groupKey(group);
    const label = groupLabel(group);
    return '<span class="badge badge--' + key + '" role="img" aria-label="' + esc(label) + '" title="' + esc(label) + '">' +
      '<svg viewBox="0 0 10 10" aria-hidden="true" focusable="false">' + ICONS[key] + '</svg></span>';
  };

  const factRow = (label, value) =>
    '<div class="fact"><dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd></div>';

  const hasAnyData = (c) =>
    !!c.series || !!c.graduates || isNum(c.lays) || isNum(c.dropoff) ||
    isNum(c.primary_net_enrolment) || isNum(c.secondary_net_enrolment);

  const state = {
    page: 'explore',
    country: null,
    rank: { q: '', group: 'all', key: 'name', dir: 1 }
  };

  let lastPage = null;
  let toastTimer = null;


  const PAGES = ['explore', 'countries', 'country', 'about', 'terms', 'privacy'];

  function parseRoute() {
    const raw = location.hash || '';
    if (raw.indexOf('#/') !== 0) { return { page: 'explore', iso: null }; }

    const parts = raw.slice(2).split('/').filter(Boolean).map((part) => {
      try { return decodeURIComponent(part); } catch (err) { return part; }
    });
    const head = parts[0];
    const iso = parts[1] ? String(parts[1]).toUpperCase() : null;

    if (head === 'rankings' || head === 'compare') { return { page: 'countries', iso: null }; }
    if (head === 'explore' && byIso(iso)) { return { page: 'country', iso }; }
    if (head === 'country') {
      return byIso(iso) ? { page: 'country', iso } : { page: 'countries', iso: null };
    }
    return { page: PAGES.indexOf(head) > -1 ? head : 'explore', iso: null };
  }

  function applyRoute() {
    const route = parseRoute();
    state.page = route.page;
    state.country = route.iso;
    render();
  }

  function render() {
    PAGES.forEach((name) => {
      document.getElementById('page-' + name).hidden = name !== state.page;
    });

    const activeNav = state.page === 'country' ? 'countries' : state.page;
    document.querySelectorAll('.site-nav a').forEach((link) => {
      if (link.dataset.nav === activeNav) {
        link.setAttribute('aria-current', 'page');
      } else {
        link.removeAttribute('aria-current');
      }
    });
    moveIndicator(document.querySelector('.site-nav a[aria-current="page"]'));

    const country = byIso(state.country);
    const titles = {
      explore: 'EduRadar | Global Education Radar',
      countries: 'Countries | EduRadar',
      about: 'About | EduRadar',
      terms: 'Terms of Service | EduRadar',
      privacy: 'Privacy Policy | EduRadar',
      country: (country ? country.name : 'Country') + ' | EduRadar'
    };
    document.title = titles[state.page];

    if (state.page === 'explore') { renderExplore(); }
    if (state.page === 'countries') { renderCountries(); }
    if (state.page === 'country') { renderCountry(country); }

    if (lastPage !== state.page || state.page === 'country') {
      window.scrollTo({ top: 0, behavior: 'instant' });
      if (lastPage !== null) {
        const heading = document.querySelector('#page-' + state.page + ' h1');
        if (heading) { heading.focus({ preventScroll: true }); }
      }
    }
    lastPage = state.page;
    refreshReveals();
  }


  function moveIndicator(link) {
    const indicator = document.getElementById('nav-indicator');
    if (!indicator || !link) { return; }
    indicator.style.width = link.offsetWidth + 'px';
    indicator.style.transform = 'translateX(' + link.offsetLeft + 'px)';
  }

  function setMenu(open) {
    const toggle = document.getElementById('nav-toggle');
    document.getElementById('site-nav').classList.toggle('is-open', open);
    document.body.classList.toggle('menu-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  }

  function initHeader() {
    const nav = document.getElementById('site-nav');
    const toggle = document.getElementById('nav-toggle');

    toggle.addEventListener('click', () => {
      setMenu(toggle.getAttribute('aria-expanded') !== 'true');
    });

    nav.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        link.classList.remove('is-pressed');
        void link.offsetWidth;
        link.classList.add('is-pressed');
        moveIndicator(link);
        setMenu(false);
      });
      link.addEventListener('animationend', () => link.classList.remove('is-pressed'));
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
        setMenu(false);
        toggle.focus();
      }
    });

    document.addEventListener('click', (event) => {
      if (!document.getElementById('site-header').contains(event.target)) { setMenu(false); }
    });

    const desktop = window.matchMedia('(min-width: 720px)');
    const sync = () => {
      if (desktop.matches) { setMenu(false); }
      moveIndicator(nav.querySelector('a[aria-current="page"]'));
    };
    desktop.addEventListener('change', sync);
    window.addEventListener('resize', sync);
    if (document.fonts && document.fonts.ready) { document.fonts.ready.then(sync); }
  }


  function worldSectionHTML() {
    const world = DATA.world || {};
    const cards = [
      [world.primary_completion, 'of children complete primary school'],
      [world.lower_secondary_completion, 'complete lower secondary school'],
      [world.upper_secondary_completion, 'complete upper secondary school'],
      [isNum(world.tertiary_enrolment) ? Math.round(world.tertiary_enrolment) : null, 'enrol in university, as a share of the age group']
    ].filter((card) => isNum(card[0]));

    if (!cards.length) { return ''; }

    let html = '<section class="section" aria-labelledby="world-title">';
    html += '<div class="section-head"><h2 class="section-title" id="world-title">The world\'s education pipeline</h2>';
    html += '<p class="section-sub">How far children get at each stage of school, across all countries.</p></div>';
    html += '<div class="world-grid" id="world-grid">';
    cards.forEach((card) => {
      html += '<div class="world-card">' +
        '<div class="world-num">' + card[0] + '%</div>' +
        '<p class="world-label">' + esc(card[1]) + '</p>' +
        '<div class="world-track" aria-hidden="true"><span class="world-fill" style="--w:' + Math.min(100, card[0]) + '%"></span></div>' +
        '</div>';
    });
    html += '</div>';
    html += '<p class="note world-source">Completion rates: UNESCO Institute for Statistics, via the UN SDG Report 2026 (' + esc(world.year) +
      '). University enrolment: World Bank (' + esc(world.tertiary_year || world.year) +
      '). Each country page also shows the share of adults with a degree.</p>';
    html += '</section>';
    return html;
  }

  function leadSectionHTML() {
    const leads = COUNTRIES
      .filter((c) => c.group === 'Urgent' && c.group_basis === 'full' && isNum(c.secondary_net_enrolment))
      .sort((a, b) => a.secondary_net_enrolment - b.secondary_net_enrolment)
      .slice(0, 6);
    if (!leads.length) { return ''; }

    let html = '<section class="section" aria-labelledby="leak-title">';
    html += '<div class="section-head"><h2 class="section-title" id="leak-title">Where the pipeline leaks most</h2>';
    html += '<p class="section-sub">Countries where the fewest children reach secondary school. Select one to open its profile.</p></div>';
    html += '<div class="lead-grid">';
    leads.forEach((c) => {
      html += '<a class="lead-card" href="#/country/' + c.iso3 + '">' +
        '<span class="lead-name">' + esc(c.name) + '</span>' +
        '<span class="lead-num">' + Math.round(c.secondary_net_enrolment) + '%</span>' +
        '<span class="lead-cap">in secondary school</span></a>';
    });
    html += '</div></section>';
    return html;
  }

  function ctaHTML() {
    return '<div class="cta-band"><div>' +
      '<h2>Explore every country</h2>' +
      '<p>Search ' + COUNTRIES.length + ' countries and territories and open any education profile.</p>' +
      '</div><a class="btn" href="#/countries">Browse countries</a></div>';
  }

  function renderExplore() {
    const host = document.getElementById('explore-body');
    host.innerHTML = worldSectionHTML() + leadSectionHTML() + ctaHTML();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const grid = document.getElementById('world-grid');
      if (grid) { grid.classList.add('is-ready'); }
    }));
  }


  function buildFilters() {
    const row = document.getElementById('filter-row');
    let html = '<button type="button" class="filter-btn filter-btn--all" data-group="all" aria-pressed="true">All</button>';
    GROUP_ORDER.forEach((name) => {
      html += '<button type="button" class="filter-btn" data-group="' + esc(name) + '" aria-pressed="false">' +
        groupBadge(name) + esc(name) + '</button>';
    });
    html += '<button type="button" class="filter-btn" data-group="none" aria-pressed="false">' +
      groupBadge(null) + 'Not classified</button>';
    row.innerHTML = html;

    row.querySelectorAll('.filter-btn').forEach((button) => {
      button.addEventListener('click', () => {
        state.rank.group = button.dataset.group;
        syncRankControls();
        updateRankings();
      });
    });

    document.getElementById('legend-note').textContent =
      'Colour shows each country\'s priority group, built from secondary enrolment, learning-adjusted years of school, ' +
      'adults without formal schooling and the drop-off between primary and secondary school. Countries without enough data are not classified.';
  }

  function rankValue(c, key) {
    if (key === 'name') { return c.name; }
    if (key === 'group') { return c.group ? GROUP_RANK[c.group] : 99; }
    if (key === 'dropoff') { return isNum(c.dropoff) ? c.dropoff : null; }
    if (key === 'lays') { return isNum(c.lays) ? c.lays : null; }
    return null;
  }

  function rankComparator(key, dir) {
    return (a, b) => {
      const av = rankValue(a, key);
      const bv = rankValue(b, key);
      if (av === null && bv === null) { return a.name.localeCompare(b.name); }
      if (av === null) { return 1; }
      if (bv === null) { return -1; }
      let result = typeof av === 'string' ? av.localeCompare(bv) : av - bv;
      if (result === 0) { result = a.name.localeCompare(b.name); }
      return result * dir;
    };
  }

  function rankRowHTML(c) {
    const link = '<th scope="row"><a class="row-link" href="#/country/' + c.iso3 + '">' + esc(c.name) + '</a></th>';
    if (!hasAnyData(c)) {
      return '<tr class="is-link" data-iso="' + c.iso3 + '">' + link + '<td colspan="3" class="no-data">No education data available for this country</td></tr>';
    }
    const cell = (value) => (isNum(value) ? value.toFixed(1) : '<span class="muted">No data</span>');
    return '<tr class="is-link" data-iso="' + c.iso3 + '">' + link +
      '<td class="center">' + groupBadge(c.group) + '</td>' +
      '<td class="num">' + cell(c.dropoff) + '</td>' +
      '<td class="num">' + cell(c.lays) + '</td></tr>';
  }

  document.addEventListener('click', (event) => {
    const row = event.target.closest ? event.target.closest('tr[data-iso]') : null;
    if (row && !event.target.closest('a')) { location.hash = '#/country/' + row.getAttribute('data-iso'); }
  });

  document.addEventListener('click', (event) => {
    if (event.target.closest && event.target.closest('[data-print]')) { window.print(); }
  });

  function updateRankings() {
    const query = state.rank.q.trim().toLowerCase();
    const group = state.rank.group;

    const rows = COUNTRIES.filter((c) => {
      if (group === 'none' && c.group) { return false; }
      if (group !== 'all' && group !== 'none' && c.group !== group) { return false; }
      return !query || c.name.toLowerCase().indexOf(query) > -1;
    }).sort(rankComparator(state.rank.key, state.rank.dir));

    document.getElementById('rank-body').innerHTML = rows.length
      ? rows.map(rankRowHTML).join('')
      : '<tr><td colspan="4" class="muted">No countries match your search.</td></tr>';

    document.getElementById('rank-count').textContent =
      'Showing ' + rows.length + ' of ' + COUNTRIES.length + ' countries.';

    document.querySelectorAll('#page-countries thead th').forEach((th) => {
      const button = th.querySelector('.th-btn');
      const active = button && button.dataset.key === state.rank.key;
      th.setAttribute('aria-sort', active ? (state.rank.dir === 1 ? 'ascending' : 'descending') : 'none');
    });
  }

  function syncRankControls() {
    document.getElementById('rank-search').value = state.rank.q;
    document.querySelectorAll('#filter-row .filter-btn').forEach((button) => {
      button.setAttribute('aria-pressed', button.dataset.group === state.rank.group ? 'true' : 'false');
    });
  }

  function renderCountries() {
    syncRankControls();
    updateRankings();
  }

  function initCountries() {
    buildFilters();

    document.getElementById('rank-search').addEventListener('input', (event) => {
      state.rank.q = event.target.value;
      updateRankings();
    });

    document.querySelectorAll('#page-countries .th-btn').forEach((button) => {
      button.addEventListener('click', () => {
        const key = button.dataset.key;
        if (state.rank.key === key) {
          state.rank.dir = -state.rank.dir;
        } else {
          state.rank.key = key;
          state.rank.dir = key === 'name' || key === 'group' ? 1 : -1;
        }
        updateRankings();
      });
    });
  }


  function markerHTML(shape, key, px, py) {
    const x = Number(px);
    const y = Number(py);
    const cls = 'chart-dot chart-dot--' + key;
    if (shape === 'square') {
      return '<rect class="' + cls + '" x="' + (x - 4.5) + '" y="' + (y - 4.5) + '" width="9" height="9" rx="1.5"></rect>';
    }
    if (shape === 'diamond') {
      return '<path class="' + cls + '" d="M' + x + ' ' + (y - 6) + 'L' + (x + 6) + ' ' + y + 'L' + x + ' ' + (y + 6) + 'L' + (x - 6) + ' ' + y + 'Z"></path>';
    }
    return '<circle class="' + cls + '" cx="' + x + '" cy="' + y + '" r="5"></circle>';
  }

  function legendHTML() {
    return '<div class="chart-legend">' + SERIES.map((s) =>
      '<span class="legend-item"><svg viewBox="0 0 22 12" aria-hidden="true" focusable="false">' +
        '<line class="chart-line chart-line--' + s.key + '" x1="0" y1="6" x2="22" y2="6"></line>' +
        markerHTML(s.shape, s.key, 11, 6) + '</svg>' + esc(s.name) + '</span>'
    ).join('') + '</div>';
  }

  const yearRange = () => (DATA.meta && DATA.meta.series_years) || [2000, 2024];

  function dataYearsFor(c) {
    const first = yearRange()[0];
    const years = [];
    for (let yr = first; yr <= yearRange()[1]; yr++) {
      if (SERIES.some((s) => isNum(c.series[s.key][yr - first]))) { years.push(yr); }
    }
    return years;
  }

  function sizeChart(width) {
    const narrow = width < 520;
    CHART.w = Math.max(280, Math.round(width));
    CHART.h = narrow ? 290 : 340;
    CHART.left = narrow ? 38 : 44;
    CHART.right = narrow ? 74 : 88;
  }

  function buildChart(c) {
    const firstYear = yearRange()[0];
    const lastYear = yearRange()[1];
    const plotW = CHART.w - CHART.left - CHART.right;
    const plotH = CHART.h - CHART.top - CHART.bottom;

    const values = [];
    SERIES.forEach((s) => c.series[s.key].forEach((v) => { if (isNum(v)) { values.push(v); } }));
    const peak = values.length ? Math.max.apply(null, values) : 100;
    const yMax = peak <= 100 ? 100 : Math.ceil(peak / 20) * 20;
    const step = yMax > 120 ? 40 : 20;

    const xAt = (year) => CHART.left + ((year - firstYear) / (lastYear - firstYear)) * plotW;
    const yAt = (v) => CHART.top + plotH - (v / yMax) * plotH;

    const points = {};
    SERIES.forEach((s) => {
      points[s.key] = c.series[s.key]
        .map((v, i) => (isNum(v) ? { year: firstYear + i, v, x: xAt(firstYear + i), y: yAt(v) } : null))
        .filter(Boolean);
    });

    let svg = '<svg class="chart-svg" viewBox="0 0 ' + CHART.w + ' ' + CHART.h + '" role="img" tabindex="0" ' +
      'aria-label="Line chart of primary, secondary and university enrolment in ' + esc(c.name) + ', ' + firstYear + ' to ' + lastYear +
      '. Use the arrow keys to move between years. A table of the figures follows the chart.">';

    for (let v = 0; v <= yMax; v += step) {
      const y = yAt(v);
      svg += '<line class="' + (v === 0 ? 'chart-axis' : 'chart-grid') + '" x1="' + CHART.left + '" x2="' + (CHART.w - CHART.right) + '" y1="' + y + '" y2="' + y + '"></line>';
      svg += '<text x="' + (CHART.left - 8) + '" y="' + (y + 4) + '" text-anchor="end">' + v + '%</text>';
    }
    for (let yr = firstYear; yr <= lastYear; yr += 4) {
      svg += '<text x="' + xAt(yr) + '" y="' + (CHART.h - 10) + '" text-anchor="middle">' + yr + '</text>';
    }

    svg += '<line class="chart-cursor" id="chart-cursor" y1="' + CHART.top + '" y2="' + (CHART.top + plotH) + '"></line>';

    SERIES.forEach((s) => {
      const pts = points[s.key];
      if (!pts.length) { return; }
      if (pts.length > 1) {
        const d = pts.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join('');
        svg += '<path class="chart-line chart-line--' + s.key + ' chart-draw" pathLength="1" d="' + d + '"></path>';
      }
      const shown = pts.length <= 10 ? pts : [pts[pts.length - 1]];
      shown.forEach((p) => { svg += markerHTML(s.shape, s.key, p.x.toFixed(1), p.y.toFixed(1)); });
    });

    const labels = SERIES
      .filter((s) => points[s.key].length)
      .map((s) => {
        const last = points[s.key][points[s.key].length - 1];
        return { key: s.key, name: s.name.replace(' school', ''), x: last.x + 10, y: last.y + 4 };
      })
      .sort((a, b) => a.y - b.y);
    for (let i = 1; i < labels.length; i++) {
      if (Math.abs(labels[i].x - labels[i - 1].x) < 80 && labels[i].y - labels[i - 1].y < 15) {
        labels[i].y = labels[i - 1].y + 15;
      }
    }
    labels.forEach((l) => {
      svg += '<text class="chart-label" x="' + l.x.toFixed(1) + '" y="' + l.y.toFixed(1) + '">' + esc(l.name) + '</text>';
    });

    svg += '<g id="chart-hover"></g></svg>';

    return { svg, points, dataYears: dataYearsFor(c), xAt, firstYear, lastYear };
  }

  function attachChart(box, model, c) {
    const svg = box.querySelector('svg');
    const cursor = svg.querySelector('#chart-cursor');
    const hover = svg.querySelector('#chart-hover');
    const tip = box.querySelector('.chart-tip');
    let index = -1;

    const valueAt = (key, year) => c.series[key][year - model.firstYear];

    function show(i) {
      if (i < 0 || i >= model.dataYears.length) { return; }
      index = i;
      const year = model.dataYears[i];
      const x = model.xAt(year);

      cursor.setAttribute('x1', x);
      cursor.setAttribute('x2', x);
      cursor.style.opacity = 1;

      let rings = '';
      let rows = '<strong>' + year + '</strong>';
      SERIES.forEach((s) => {
        const v = valueAt(s.key, year);
        if (isNum(v)) {
          const p = model.points[s.key].find((pt) => pt.year === year);
          rings += markerHTML(s.shape, s.key, p.x.toFixed(1), p.y.toFixed(1));
        }
        rows += '<div class="tip-row"><span><i style="background:var(--line-' + s.key + ')"></i>' + esc(s.name) +
          '</span><b>' + (isNum(v) ? v.toFixed(1) + '%' : 'n/a') + '</b></div>';
      });
      hover.innerHTML = rings;
      tip.innerHTML = rows;

      const rect = svg.getBoundingClientRect();
      const px = (x / CHART.w) * rect.width;
      let left = px + 14;
      if (left + tip.offsetWidth > box.clientWidth) { left = px - tip.offsetWidth - 14; }
      tip.style.left = Math.max(0, left) + 'px';
      tip.style.top = '4px';
      tip.classList.add('is-visible');
    }

    function hide() {
      index = -1;
      cursor.style.opacity = 0;
      hover.innerHTML = '';
      tip.classList.remove('is-visible');
    }

    function nearest(clientX) {
      const rect = svg.getBoundingClientRect();
      const sx = ((clientX - rect.left) / rect.width) * CHART.w;
      let best = 0;
      model.dataYears.forEach((year, i) => {
        if (Math.abs(model.xAt(year) - sx) < Math.abs(model.xAt(model.dataYears[best]) - sx)) { best = i; }
      });
      return best;
    }

    svg.addEventListener('pointermove', (event) => show(nearest(event.clientX)));
    svg.addEventListener('pointerdown', (event) => show(nearest(event.clientX)));
    svg.addEventListener('pointerleave', hide);
    svg.addEventListener('blur', hide);
    svg.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowRight') { event.preventDefault(); show(index < 0 ? 0 : Math.min(index + 1, model.dataYears.length - 1)); }
      if (event.key === 'ArrowLeft') { event.preventDefault(); show(index < 0 ? model.dataYears.length - 1 : Math.max(index - 1, 0)); }
      if (event.key === 'Escape') { hide(); }
    });
  }

  function chartPanelHTML(c) {
    const firstYear = yearRange()[0];
    const range = firstYear + ' to ' + yearRange()[1];
    let html = '<div class="panel chart-panel">';
    html += '<h3 class="panel-title">Enrolment, ' + range + '</h3>';
    html += legendHTML();
    html += '<div class="chart-box" id="chart-box"><div class="chart-tip" aria-hidden="true"></div></div>';

    html += '<div class="line-key">';
    SERIES.forEach((s) => {
      html += '<div class="line-key-item"><svg viewBox="0 0 22 14" aria-hidden="true" focusable="false">' +
        '<line class="chart-line chart-line--' + s.key + '" x1="0" y1="7" x2="22" y2="7"></line>' +
        markerHTML(s.shape, s.key, 11, 7) + '</svg>' +
        '<p><strong>' + esc(s.name) + '.</strong> ' + esc(s.text) + '</p></div>';
    });
    html += '</div>';

    html += '<p class="note note--spaced">Gross enrolment ratios can pass 100% when pupils older or younger than the official age are enrolled. ' +
      'Only years with published data are plotted. Source: World Bank and UNESCO Institute for Statistics.</p>';

    html += '<details class="table-view"><summary>View the figures as a table</summary><div class="table-wrap">' +
      '<table><thead><tr><th scope="col">Year</th>' + SERIES.map((s) => '<th scope="col">' + esc(s.name) + '</th>').join('') + '</tr></thead><tbody>';
    dataYearsFor(c).reverse().forEach((year) => {
      html += '<tr><th scope="row">' + year + '</th>' + SERIES.map((s) => {
        const v = c.series[s.key][year - firstYear];
        return '<td>' + (isNum(v) ? v.toFixed(1) + '%' : 'n/a') + '</td>';
      }).join('') + '</tr>';
    });
    html += '</tbody></table></div></details>';
    html += '</div>';
    return html;
  }

  function figureCard(label, entry, modifier, caption) {
    const hasValue = entry && isNum(entry.v);
    return '<div class="stat stat--' + modifier + '">' +
      '<div class="stat-label">' + esc(label) + '</div>' +
      (hasValue
        ? '<div class="stat-value">' + entry.v.toFixed(1) + '%</div><div class="stat-year">' + esc(caption ? caption + ', ' : '') + entry.y + '</div>'
        : '<div class="stat-value stat-value--muted">No data</div><div class="stat-year">Not published</div>') +
      '</div>';
  }

  function figuresHTML(c) {
    const latest = c.latest || {};
    return '<div class="stat-grid">' +
      figureCard('Primary school', latest.primary, 'primary', 'Enrolment') +
      figureCard('Secondary school', latest.secondary, 'secondary', 'Enrolment') +
      figureCard('University', latest.tertiary, 'tertiary', 'Enrolment') +
      figureCard('Adults with a degree', c.graduates, 'graduates', 'Aged 25 and over') +
      '</div>';
  }

  function paritySentence(c) {
    const g = c.gender_parity_secondary;
    if (!isNum(g)) { return 'Gender parity in secondary school is not reported for this country.'; }
    if (g < 0.97) { return 'Girls are enrolled at lower rates than boys in secondary school (parity ' + g.toFixed(2) + ', where 1.00 means equal).'; }
    if (g > 1.03) { return 'Boys are enrolled at lower rates than girls in secondary school (parity ' + g.toFixed(2) + ', where 1.00 means equal).'; }
    return 'Girls and boys are enrolled at similar rates in secondary school (parity ' + g.toFixed(2) + ', where 1.00 means equal).';
  }

  function detailsHTML(c) {
    let html = '<div class="panel"><h3 class="panel-title">About this education system</h3><dl class="facts">';
    html += factRow('Learning-adjusted years of school', isNum(c.lays) ? c.lays.toFixed(1) + ' years' : 'No data');
    html += factRow('Drop-off, primary to secondary', isNum(c.dropoff) ? c.dropoff.toFixed(1) + ' points' : 'No data');
    html += factRow('Out-of-school children', intText(c.out_of_school_total));
    html += factRow('Girls among them', pctText(c.out_of_school_female_share));
    html += factRow('Gender parity, secondary', isNum(c.gender_parity_secondary) ? c.gender_parity_secondary.toFixed(2) : 'No data');
    html += factRow('Adults with no formal education', pctText(c.no_formal_edu_pct));
    html += '</dl><p class="note note--spaced">' + esc(paritySentence(c)) + '</p></div>';
    return html;
  }

  function actionsHTML(c) {
    const group = DATA.groups.find((g) => g.name === c.group);
    if (!group) { return ''; }
    let html = '<div class="panel"><h3 class="panel-title">What to do first</h3>';
    html += '<p class="note">' + esc(group.description) + ' Suggested priorities from patterns in the data, not proven causes.</p><ol class="actions">';
    group.actions.forEach((action) => {
      html += '<li class="action"><h4 class="action-title">' + esc(action.title) + '</h4>' +
        '<p class="action-reason">' + esc(action.reason) + '</p></li>';
    });
    return html + '</ol></div>';
  }

  function searchLink(query) {
    return 'https://www.google.com/search?q=' + encodeURIComponent(query);
  }

  function helpHTML(c) {
    const n = esc(c.name);
    const ext = ' target="_blank" rel="noopener noreferrer"';
    let html = '<div class="panel panel--dark help">';
    html += '<h3 class="panel-title">Ways to help ' + n + '</h3>';
    html += '<p class="help-lede">A clear path from this data to action. Pick a route, contact the organisation directly and bring the donor brief.</p>';
    html += '<ol class="path">';
    html += '<li class="path-step"><span class="path-num">1</span><div><h4>Know the need</h4><p>' +
      (c.group ? n + ' is in the <strong>' + esc(c.group) + '</strong> group. ' : '') +
      'Review the graph and figures above, then read &ldquo;What to do first&rdquo;.</p></div></li>';
    html += '<li class="path-step"><span class="path-num">2</span><div><h4>Choose who to contact</h4>' +
      '<ul class="route-list">' +
      '<li><strong>Government</strong><span>Ministry of Education of ' + n + '</span>' +
        '<a class="route-link" href="' + searchLink('Ministry of Education ' + c.name + ' official website') + '"' + ext + '>Find official page</a></li>' +
      '<li><strong>UN agency</strong><span>UNICEF country office, ' + n + '</span>' +
        '<a class="route-link" href="' + searchLink('UNICEF ' + c.name + ' country office education') + '"' + ext + '>Find country office</a></li>' +
      '<li><strong>Pooled education funds</strong><span>Fund many schools through one partner</span>' +
        '<span class="route-links"><a class="route-link" href="https://www.globalpartnership.org"' + ext + '>Global Partnership for Education</a>' +
        '<a class="route-link" href="https://www.educationcannotwait.org"' + ext + '>Education Cannot Wait</a></span></li>' +
      '<li><strong>NGO partners</strong><span>Non-governmental organisations that run education programmes</span>' +
        '<span class="route-links"><a class="route-link" href="https://www.savethechildren.org"' + ext + '>Save the Children</a>' +
        '<a class="route-link" href="https://www.planinternational.org"' + ext + '>Plan International</a>' +
        '<a class="route-link" href="https://malala.org"' + ext + '>Malala Fund</a></span></li>' +
      '</ul></div></li>';
    html += '<li class="path-step"><span class="path-num">3</span><div><h4>Bring the donor brief</h4>' +
      '<p>A one-page summary of this country to attach to a proposal or share with your team.</p>' +
      '<button type="button" class="btn btn--gold" data-print>Download donor brief</button></div></li>';
    html += '</ol>';
    html += '<p class="note">EduRadar does not collect or process donations. Links open each organisation&rsquo;s own site; confirm eligibility and partnership directly with them.</p>';
    return html + '</div>';
  }

  function drawChart(c) {
    const box = document.getElementById('chart-box');
    if (!box) { return; }
    const old = box.querySelector('svg');
    if (old) { old.remove(); }
    sizeChart(box.clientWidth);
    const model = buildChart(c);
    box.insertAdjacentHTML('afterbegin', model.svg);
    attachChart(box, model, c);
  }

  function initResize() {
    let width = window.innerWidth;
    let timer = null;
    window.addEventListener('resize', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (Math.abs(window.innerWidth - width) < 8) { return; }
        width = window.innerWidth;
        const country = byIso(state.country);
        if (state.page === 'country' && country && country.series) { drawChart(country); }
      }, 150);
    });
  }

  function renderCountry(c) {
    const hero = document.getElementById('country-hero');
    const body = document.getElementById('country-body');

    if (!c) { return; }

    hero.innerHTML = '<a class="back-link" href="#/countries">&larr; All countries</a>' +
      '<div class="result-head"><h1 id="country-h1" tabindex="-1">' + esc(c.name) + '</h1>' + groupChip(c.group) + '</div>' +
      '<button type="button" class="btn btn--gold btn--sm" data-print>Download donor brief</button>';

    let html = '';
    if (c.group_basis === 'provisional') {
      html += '<p class="note note--provisional">Provisional: some indicators are missing for this country, so its group may change as more data is published.</p>';
    }
    if (!c.group && hasAnyData(c)) {
      html += '<p class="note note--provisional">Not classified: too many indicators are missing to place this country in a priority group.</p>';
    }

    if (c.series) {
      html += chartPanelHTML(c);
      html += figuresHTML(c);
    } else {
      html += '<div class="panel"><h3 class="panel-title">Enrolment</h3>' +
        '<p>We could not find published enrolment data for ' + esc(c.name) + '.</p></div>';
    }

    if (hasAnyData(c)) {
      html += '<div class="split">' + detailsHTML(c) + actionsHTML(c) + '</div>';
    }
    html += helpHTML(c);
    html = '<div class="print-head"><strong>EduRadar</strong> donor brief: ' + esc(c.name) + ' &middot; ' +
      new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) +
      '</div>' + html;

    body.innerHTML = html;
    if (c.series) { drawChart(c); }

    live('Showing education data for ' + c.name + '. ' + (c.group ? 'Priority group ' + c.group + '.' : 'Not classified.'));
  }


  function showToast(message) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.classList.add('is-visible');
    live(message);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2200);
  }

  function initFooter() {
    document.querySelectorAll('[data-social]').forEach((button) => {
      button.addEventListener('click', () => showToast(button.dataset.social + ': coming soon'));
    });
  }

  function initAvatars() {
    document.querySelectorAll('[data-avatar]').forEach((avatar) => {
      const img = avatar.querySelector('img');
      if (!img) { return; }
      const markEmpty = () => avatar.classList.add('is-empty');
      img.addEventListener('error', markEmpty);
      if (img.complete && img.naturalWidth === 0) { markEmpty(); }
    });
  }


  const REVEALS = [
    ['.hero-inner > *', 'up'],
    ['.section-head', 'up'],
    ['.world-card', 'zoom'],
    ['.lead-card', 'up'],
    ['.cta-band', 'zoom'],
    ['.toolbar .field, .filter-row, .legend-note, .table-hint', 'up'],
    ['.chart-panel', 'up'],
    ['.stat', 'zoom'],
    ['.split > .panel:first-child', 'left'],
    ['.split > .panel:last-child', 'right'],
    ['.help', 'up'],
    ['.about-section', 'up'],
    ['.team-head, .team-sub', 'up'],
    ['.member', 'zoom'],
    ['.legal > *', 'up'],
    ['.footer-inner > *', 'up']
  ];

  let revealObserver = null;

  function refreshReveals() {
    if (!revealObserver) { return; }
    REVEALS.forEach((entry) => {
      const groups = new Map();
      document.querySelectorAll(entry[0]).forEach((el) => {
        if (el.dataset.reveal) { return; }
        const siblings = groups.get(el.parentElement) || [];
        siblings.push(el);
        groups.set(el.parentElement, siblings);
      });
      groups.forEach((items) => {
        items.forEach((el, i) => {
          el.dataset.reveal = entry[1];
          el.style.setProperty('--rd', Math.min(i, 5) * 90 + 'ms');
          revealObserver.observe(el);
        });
      });
    });
  }

  function initReveal() {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || !('IntersectionObserver' in window)) { return; }

    revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const el = entry.target;
        if (entry.isIntersecting) {
          el.classList.remove('is-above');
          el.classList.add('is-in');
        } else {
          el.classList.remove('is-in');
          el.classList.toggle('is-above', entry.boundingClientRect.top < 0);
        }
      });
    }, { threshold: 0, rootMargin: '0px 0px -6% 0px' });

    document.documentElement.classList.add('js-reveal');
  }

  function init() {
    document.querySelectorAll('[data-mark]').forEach((slot) => { slot.outerHTML = MARK_SVG; });
    document.querySelectorAll('[data-radar]').forEach((slot) => { slot.innerHTML = RADAR_SVG; });

    initHeader();
    initCountries();
    initFooter();
    initAvatars();
    initResize();
    initReveal();

    window.addEventListener('hashchange', applyRoute);
    applyRoute();
  }

  init();
})();
