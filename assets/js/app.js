/* Klaro360 — savings policies explorer UI */
(function () {
  'use strict';

  const DATA_URL = 'dataJasonB.json';
  const MAX_COMPARE = 3;
  const HEB_MONTHS_FULL = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  const RISK_ORDER = ['נמוכה מאוד', 'נמוכה', 'נמוכה עד בינונית', 'בינונית', 'בינונית - תלוי בהרכב', 'בינונית עד גבוהה', 'גבוהה', 'לא צוין'];
  const LOWER_IS_BETTER = new Set(['sd36', 'sd60', 'fee']);

  // Display order of tracks, as in the gemelApix reference; unlisted tracks follow.
  const TRACK_ORDER = [
    'כללי', 'עוקב מדד s&p 500', 'מניות', 'אשראי ואג"ח', 'אשראי ואג"ח עם מניות',
    'כספי (שקלי)', 'עוקב מדדים - גמיש', 'אג"ח ממשלות', 'הלכה יהודית', 'משולב סחיר',
    'עוקב מדדי אג"ח', 'עוקב מדדי מניות', 'אג"ח סחיר', 'מניות סחיר',
    'עוקב מדדי אג"ח עם מניות', 'אג"ח סחיר עם מניות', 'אג"ח ממשלתי סחיר',
  ];
  const trackRank = (t) => { const i = TRACK_ORDER.indexOf(t); return i === -1 ? 999 : i; };
  const trackLabel = (t) => (t.includes('עם מניות') ? t + ' (עד 25% מניות)' : t.replace('s&p', 'S&P'));

  const COMPANY_LOGOS = {
    'איילון': 'ayalon', 'כלל': 'clal', 'הפניקס': 'fenix', 'הכשרה': 'hachshara',
    'הראל': 'harel', 'מנורה מבטחים': 'menora', 'מגדל': 'migdal',
  };

  const METRICS = [
    { key: 'lastMonth', label: 'תשואה חודש אחרון', fmt: 'pct' },
    { key: 'y12', label: 'תשואה 12 חודשים', fmt: 'pct' },
    { key: 'ytd', label: 'תשואה מתחילת השנה', fmt: 'pct' },
    { key: 'y36', label: 'תשואה 3 שנים', fmt: 'pct' },
    { key: 'y60', label: 'תשואה 5 שנים', fmt: 'pct' },
    { key: 'sharpe', label: 'מדד שארפ', fmt: 'dec' },
    { key: 'sd36', label: 'סטיית תקן 3 שנים', fmt: 'dec' },
    { key: 'sd60', label: 'סטיית תקן 5 שנים', fmt: 'dec' },
    { key: 'rr36', label: 'תשואה לסטייה 3 שנים', fmt: 'dec' },
    { key: 'rr60', label: 'תשואה לסטייה 5 שנים', fmt: 'dec' },
    { key: 'fee', label: 'דמי ניהול ממוצעים', fmt: 'pct' },
    { key: 'eqExp', label: 'חשיפה למניות', fmt: 'pctPlain' },
    { key: 'fxExp', label: 'חשיפה למט״ח', fmt: 'pctPlain' },
    { key: 'aum', label: 'נכסים (מ׳ ₪)', fmt: 'money' },
  ];

  const state = {
    funds: [],
    byId: new Map(),
    trackAvg: new Map(),
    asOf: 0,
    filters: { search: '', track: '', company: '', risk: '' },
    sort: { key: 'y12', dir: 'desc' },
    compare: new Set(),
    view: [],
    mode: 'grouped',
    insight: { mode: 'bars', metric: 'y12' },
    groupSort: new Map(),
  };

  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const { esc } = window.KlaroCharts;

  /* ---------- Formatting ---------- */
  const nf2 = new Intl.NumberFormat('he-IL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const nf0 = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
  const NA = '<span class="na">—</span>';
  const ltr = (s, cls = '') => `<bdi dir="ltr" class="n ${cls}">${s}</bdi>`;

  function fmtPct(v, signed = true) {
    if (v === null || v === undefined) return NA;
    const cls = !signed ? '' : v > 0 ? 'pos' : v < 0 ? 'neg' : '';
    const sign = signed && v > 0 ? '+' : '';
    return ltr(sign + nf2.format(v) + '%', cls);
  }
  function fmtDec(v) { return v === null || v === undefined ? NA : ltr(nf2.format(v)); }
  function fmtMoney(v) { return v === null || v === undefined ? NA : ltr(nf0.format(v)); }
  function fmtBy(fmt, v) {
    if (fmt === 'pct') return fmtPct(v, true);
    if (fmt === 'pctPlain') return v === null || v === undefined ? NA : ltr(nf2.format(v) + '%');
    if (fmt === 'money') return fmtMoney(v);
    return fmtDec(v);
  }
  const fmtAsOf = (ym) => ym ? `${HEB_MONTHS_FULL[(ym % 100) - 1]} ${Math.floor(ym / 100)}` : '—';

  function companyLogo(company, size = '') {
    const file = COMPANY_LOGOS[company];
    return file
      ? `<span class="co-logo ${size}"><img src="assets/logos/${file}-logo.png" alt="${esc(company)}" loading="lazy"></span>`
      : `<span class="co-logo co-logo-text ${size}" aria-label="${esc(company)}">${esc(company)}</span>`;
  }

  function scoreBadge(f) {
    if (f.score === null) return '';
    const tone = f.score >= 60 ? 'good' : f.score >= 40 ? 'mid' : 'bad';
    return `<span class="score score-${tone}" title="אחוז המדדים שבהם המסלול טוב מממוצע המסלול">${ltr(f.score + '%')} מעל הממוצע</span>`;
  }

  function countBy(funds, key) {
    const m = new Map();
    funds.forEach((f) => m.set(f[key], (m.get(f[key]) || 0) + 1));
    return m;
  }

  /* ---------- Filters ---------- */
  function fillSelect(el, entries, label = (v) => v) {
    el.insertAdjacentHTML('beforeend', entries.map(([v, n]) => `<option value="${esc(v)}">${esc(label(v))} (${n})</option>`).join(''));
  }

  function initFilters() {
    const tracks = [...countBy(state.funds, 'track')].sort((a, b) => trackRank(a[0]) - trackRank(b[0]) || b[1] - a[1]);
    const companies = [...countBy(state.funds, 'company')].sort((a, b) => a[0].localeCompare(b[0], 'he'));
    const risks = [...countBy(state.funds, 'risk')].sort((a, b) => RISK_ORDER.indexOf(a[0]) - RISK_ORDER.indexOf(b[0]));
    fillSelect($('#f-track'), tracks, trackLabel);
    fillSelect($('#f-company'), companies);
    fillSelect($('#f-risk'), risks);

    $('#track-chips').innerHTML =
      `<button type="button" class="chip is-active" data-track="">הכל<span class="chip-count">${state.funds.length}</span></button>` +
      tracks.slice(0, 9).map(([t, n]) => `<button type="button" class="chip" data-track="${esc(t)}"><bdi>${esc(trackLabel(t))}</bdi><span class="chip-count">${n}</span></button>`).join('');

    const form = $('#filters');
    form.addEventListener('input', onFilterInput);
    form.addEventListener('reset', () => setTimeout(() => { readFilters(); render(); }, 0));
    $('#track-chips').addEventListener('click', onChipClick);
  }

  function readFilters() {
    state.filters.search = $('#f-search').value.trim();
    state.filters.track = $('#f-track').value;
    state.filters.company = $('#f-company').value;
    state.filters.risk = $('#f-risk').value;
    syncChips();
  }

  function onFilterInput() { readFilters(); render(); }

  function onChipClick(e) {
    const btn = e.target.closest('.chip');
    if (!btn) return;
    $('#f-track').value = btn.dataset.track;
    readFilters();
    render();
  }

  function syncChips() {
    document.querySelectorAll('#track-chips .chip').forEach((c) => {
      c.classList.toggle('is-active', c.dataset.track === state.filters.track);
    });
  }

  function applyFilters() {
    const { search, track, company, risk } = state.filters;
    const q = search.toLowerCase();
    return state.funds.filter((f) =>
      (!track || f.track === track) &&
      (!company || f.company === company) &&
      (!risk || f.risk === risk) &&
      (!q || f.name.toLowerCase().includes(q) || f.id.includes(q))
    );
  }

  /* ---------- Sorting ---------- */
  function sortFunds(list) {
    const { key, dir } = state.sort;
    const mul = dir === 'asc' ? 1 : -1;
    return list.slice().sort((a, b) => {
      const va = a[key], vb = b[key];
      if (key === 'name') return mul * va.localeCompare(vb, 'he');
      // Missing values always last
      if (va === null && vb === null) return 0;
      if (va === null) return 1;
      if (vb === null) return -1;
      return mul * (va - vb);
    });
  }

  function onSortClick(e) {
    const th = e.target.closest('th[data-sort]');
    if (!th) return;
    const key = th.dataset.sort;
    if (state.sort.key === key) state.sort.dir = state.sort.dir === 'desc' ? 'asc' : 'desc';
    else state.sort = { key, dir: key === 'name' || LOWER_IS_BETTER.has(key) ? 'asc' : 'desc' };
    render();
  }

  function syncSortHeaders() {
    document.querySelectorAll('#funds-table th[data-sort]').forEach((th) => {
      const active = th.dataset.sort === state.sort.key;
      if (active) th.setAttribute('aria-sort', state.sort.dir === 'asc' ? 'ascending' : 'descending');
      else th.removeAttribute('aria-sort');
    });
  }

  /* ---------- Table ---------- */
  function rowHtml(f) {
    const checked = state.compare.has(f.id);
    const disabled = !checked && state.compare.size >= MAX_COMPARE;
    const eq = f.eqExp === null ? NA :
      `<span class="mini-bar">${ltr(nf0.format(f.eqExp) + '%')}<span class="track"><span class="fill" style="width:${Math.max(0, Math.min(100, f.eqExp))}%"></span></span></span>`;
    return `<tr class="fund-row${checked ? ' is-selected' : ''}" data-id="${esc(f.id)}" tabindex="0">
      <td class="col-check"><input type="checkbox" class="check" aria-label="הוסף להשוואה: ${esc(f.name)}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}></td>
      <td class="col-name"><div class="name-cell">${companyLogo(f.company)}<div><span class="fund-name">${esc(f.name)}</span>
        <span class="fund-meta"><span class="tag">${esc(trackLabel(f.track))}</span><span>קופה ${ltr(esc(f.id))}</span>${f.rank ? `<span>מקום ${ltr(f.rank)} מתוך ${ltr(f.rankOf)}</span>` : ''}</span></div></div></td>
      <td class="num hide-sm" data-label="חודש אחרון">${fmtPct(f.lastMonth)}</td>
      <td class="num" data-label="12 חודשים">${fmtPct(f.y12)}</td>
      <td class="num hide-sm" data-label="מתחילת שנה">${fmtPct(f.ytd)}</td>
      <td class="num" data-label="3 שנים">${fmtPct(f.y36)}</td>
      <td class="num" data-label="5 שנים">${fmtPct(f.y60)}</td>
      <td class="num" data-label="שארפ">${fmtDec(f.sharpe)}</td>
      <td class="num hide-sm" data-label="סטיית תקן">${fmtDec(f.sd36)}</td>
      <td class="num" data-label="דמי ניהול">${f.fee === null ? NA : ltr(nf2.format(f.fee) + '%')}</td>
      <td class="num hide-sm" data-label="נכסים">${fmtMoney(f.aum)}</td>
      <td class="num" data-label="מניות">${eq}</td>
    </tr>`;
  }

  /* ---------- Grouped (by track) view ---------- */
  const GROUP_PREVIEW = 5;

  /* Per-card sorting (month / year / 3y / 5y) */
  const G_SORT_COLS = [
    { key: 'lastMonth', label: 'חודש', cls: 'hide-xs' },
    { key: 'y12', label: 'שנה', cls: '' },
    { key: 'y36', label: '3 שנים', cls: '' },
    { key: 'y60', label: '5 שנים', cls: '' },
  ];
  const G_DEFAULT_SORT = { key: 'y12', dir: 'desc' };
  const groupSortOf = (track) => state.groupSort.get(track) || G_DEFAULT_SORT;

  function sortGroup(list, { key, dir }) {
    const mul = dir === 'asc' ? 1 : -1;
    return list.slice().sort((a, b) => {
      const va = a[key], vb = b[key];
      if (va === null && vb === null) return 0;
      if (va === null) return 1; // missing values always last
      if (vb === null) return -1;
      return mul * (va - vb);
    });
  }

  const SORT_ICON = '<svg class="sort-ico" viewBox="0 0 10 14" aria-hidden="true"><path class="up" d="M5 1.5L8.5 5.5h-7z"/><path class="down" d="M5 12.5L1.5 8.5h7z"/></svg>';

  function sortHeader(track, col) {
    const s = groupSortOf(track);
    const active = s.key === col.key;
    const ariaSort = active ? (s.dir === 'asc' ? 'ascending' : 'descending') : 'none';
    const next = active && s.dir === 'desc' ? 'מהנמוך לגבוה' : 'מהגבוה לנמוך';
    return `<th scope="col" class="num ${col.cls}" aria-sort="${ariaSort}">
      <button type="button" class="g-sort${active ? ' is-' + s.dir : ''}" data-gsort="${col.key}" data-track="${esc(track)}" aria-label="מיון לפי ${col.label}, ${next}">${col.label}${SORT_ICON}</button></th>`;
  }

  function groupCardHtml(track, rawList) {
    const avg = state.trackAvg.get(track) || {};
    const list = sortGroup(rawList, groupSortOf(track));
    const limit = state.filters.track ? list.length : GROUP_PREVIEW;
    const top = list.slice(0, limit);
    const rows = top.map((f, i) => `<tr class="fund-row" data-id="${esc(f.id)}" tabindex="0">
        <td class="g-rank">${ltr(i + 1)}</td>
        <td class="g-name">${companyLogo(f.company, 'sm')}<span class="fund-name">${esc(f.name)}</span></td>
        <td class="num hide-xs">${fmtPct(f.lastMonth)}</td>
        <td class="num">${fmtPct(f.y12)}</td>
        <td class="num">${fmtPct(f.y36)}</td>
        <td class="num">${fmtPct(f.y60)}</td>
      </tr>`).join('');
    const more = list.length > limit
      ? `<button type="button" class="g-more" data-track="${esc(track)}">כל ${ltr(list.length)} המסלולים ←</button>` : '';
    return `<article class="g-card">
      <header class="g-head">
        <h3>${esc(trackLabel(track))}</h3>
        <span class="g-avg">ממוצע 12 ח׳: ${fmtPct(avg.y12)}</span>
      </header>
      <table class="g-table">
        <thead><tr><th scope="col">#</th><th scope="col">מסלול</th>${G_SORT_COLS.map((c) => sortHeader(track, c)).join('')}</tr></thead>
        <tbody>${rows}</tbody>
      </table>${more}
    </article>`;
  }

  function renderGrouped(list) {
    const groups = new Map();
    list.slice().sort((a, b) => (b.y12 ?? -Infinity) - (a.y12 ?? -Infinity)).forEach((f) => {
      if (!groups.has(f.track)) groups.set(f.track, []);
      groups.get(f.track).push(f);
    });
    const tracks = [...groups.keys()].sort((a, b) => trackRank(a) - trackRank(b));
    $('#grouped-view').innerHTML = tracks.length
      ? tracks.map((t) => groupCardHtml(t, groups.get(t))).join('')
      : '<p class="empty-state">לא נמצאו מסלולים התואמים לסינון. <button type="button" class="btn btn-ghost btn-sm" data-action="reset">איפוס סינון</button></p>';
  }

  function onGroupedClick(e) {
    if (e.target.closest('[data-action="reset"]')) { $('#filters').reset(); return; }
    const sortBtn = e.target.closest('[data-gsort]');
    if (sortBtn) {
      const track = sortBtn.dataset.track, key = sortBtn.dataset.gsort;
      const cur = groupSortOf(track);
      state.groupSort.set(track, { key, dir: cur.key === key && cur.dir === 'desc' ? 'asc' : 'desc' });
      renderGrouped(state.view);
      // keep keyboard focus on the same header after re-render
      document.querySelector(`[data-gsort="${key}"][data-track="${CSS.escape(track)}"]`)?.focus();
      return;
    }
    const more = e.target.closest('.g-more');
    if (more) {
      $('#f-track').value = more.dataset.track;
      readFilters();
      setView('table');
      $('#explorer').scrollIntoView({ behavior: 'smooth' });
      return;
    }
    const row = e.target.closest('tr.fund-row');
    if (row) openDetail(row.dataset.id, row);
  }

  function setView(view) {
    state.mode = view;
    document.querySelectorAll('.seg').forEach((b) => {
      const on = b.dataset.view === view;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    $('#grouped-view').hidden = view !== 'grouped';
    $('#table-view').hidden = view !== 'table';
    render();
  }

  /* ---------- Track insights (chart beside the data) ---------- */
  const INSIGHT_METRICS = {
    y12: { label: 'תשואה 12 חודשים', fmt: (v) => fmtPct(v) },
    y36: { label: 'תשואה 3 שנים', fmt: (v) => fmtPct(v) },
    y60: { label: 'תשואה 5 שנים', fmt: (v) => fmtPct(v) },
    sharpe: { label: 'מדד שארפ', fmt: (v) => fmtDec(v) },
    fee: { label: 'דמי ניהול', fmt: (v) => ltr(nf2.format(v) + '%'), lowerBetter: true },
  };

  function renderInsights() {
    const track = state.filters.track;
    const panel = $('#insights');
    const show = !!track && state.view.length > 0;
    panel.hidden = !show;
    $('#explorer-body').classList.toggle('has-insights', show);
    if (!show) return;

    const { mode, metric } = state.insight;
    const avg = state.trackAvg.get(track) || {};
    const C = window.KlaroCharts;
    $('#insights-title').textContent = trackLabel(track);
    $('#insights-sub').innerHTML = `${ltr(state.view.length)} מסלולים · ממוצע 12 ח׳ ${fmtPct(avg.y12)} · ממוצע 3 שנים ${fmtPct(avg.y36)}`;
    $('#ins-metrics').hidden = mode !== 'bars';

    if (mode === 'bars') {
      const m = INSIGHT_METRICS[metric];
      const rows = state.view.filter((f) => f[metric] !== null)
        .sort((a, b) => (m.lowerBetter ? a[metric] - b[metric] : b[metric] - a[metric]))
        .map((f) => ({ id: f.id, label: f.name, logo: companyLogo(f.company, 'sm'), val: f[metric], display: m.fmt(f[metric]), text: String(f[metric]) }));
      $('#insights-body').innerHTML = C.rankBars(rows, avg[metric], 'ממוצע המסלול');
      const missing = state.view.length - rows.length;
      $('#insights-foot').innerHTML = `${m.label}. הקו המקווקו – ממוצע המסלול (${m.fmt(avg[metric] ?? 0)}).` +
        (missing ? ` ${ltr(missing)} מסלולים ללא נתון לתקופה אינם מוצגים.` : '');
    } else {
      const pts = state.view.filter((f) => f.y36 !== null && f.sd36 !== null)
        .map((f) => ({ id: f.id, label: f.name, x: f.sd36, y: f.y36 }));
      $('#insights-body').innerHTML = C.scatter(pts, { x: avg.sd36, y: avg.y36 }, 'סטיית תקן (3 שנים)', 'תשואה 3 שנים');
      $('#insights-foot').textContent = 'כל נקודה היא מסלול. בירוק: מסלולים עם תשואה מעל הממוצע וסיכון מתחת לממוצע. לחצו על נקודה לפירוט.';
    }
  }

  function setInsight(patch) {
    Object.assign(state.insight, patch);
    document.querySelectorAll('#ins-mode .seg').forEach((b) => {
      const on = b.dataset.mode === state.insight.mode;
      b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', String(on));
    });
    document.querySelectorAll('#ins-metrics .pill').forEach((b) => {
      const on = b.dataset.metric === state.insight.metric;
      b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', String(on));
    });
    renderInsights();
  }

  function initInsights() {
    $('#ins-mode').addEventListener('click', (e) => { const b = e.target.closest('.seg'); if (b) setInsight({ mode: b.dataset.mode }); });
    $('#ins-metrics').addEventListener('click', (e) => { const b = e.target.closest('.pill'); if (b) setInsight({ metric: b.dataset.metric }); });
    const body = $('#insights-body');
    const openFrom = (e) => { const el = e.target.closest('[data-id]'); if (el) openDetail(el.dataset.id, el); };
    body.addEventListener('click', openFrom);
    body.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openFrom(e); } });
  }

  function render() {
    state.view = sortFunds(applyFilters());
    renderInsights();
    if (state.mode === 'grouped') renderGrouped(state.view);
    const body = $('#funds-body');
    body.innerHTML = state.view.length
      ? state.view.map(rowHtml).join('')
      : '<tr class="state-row"><td colspan="12">לא נמצאו מסלולים התואמים לסינון. <button type="button" class="btn btn-ghost btn-sm" data-action="reset">איפוס סינון</button></td></tr>';
    const aum = state.view.reduce((s, f) => s + (f.aum || 0), 0);
    $('#result-count').innerHTML = `מציג ${ltr(state.view.length)} מתוך ${ltr(state.funds.length)} מסלולים · ${ltr(nf0.format(aum))} מ׳ ₪`;
    syncSortHeaders();
  }

  function onBodyClick(e) {
    if (e.target.closest('[data-action="reset"]')) { $('#filters').reset(); return; }
    const row = e.target.closest('tr.fund-row');
    if (!row) return;
    if (e.target.matches('.check')) { toggleCompare(row.dataset.id, e.target.checked); return; }
    if (e.target.closest('.col-check')) return;
    openDetail(row.dataset.id, row);
  }

  function onBodyKey(e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const row = e.target.closest('tr.fund-row');
    if (!row || e.target !== row) return;
    e.preventDefault();
    openDetail(row.dataset.id, row);
  }

  /* ---------- Compare ---------- */
  function toggleCompare(id, on) {
    if (on && state.compare.size < MAX_COMPARE) state.compare.add(id);
    else state.compare.delete(id);
    render();
    renderTray();
  }

  function renderTray() {
    const tray = $('#compare-tray');
    const n = state.compare.size;
    tray.hidden = n === 0;
    document.body.classList.toggle('has-tray', n > 0);
    $('#compare-items').innerHTML = [...state.compare].map((id) => {
      const f = state.byId.get(id);
      return `<span class="compare-pill"><span title="${esc(f.name)}">${esc(f.name)}</span><button type="button" data-remove="${esc(id)}" aria-label="הסר ${esc(f.name)}">×</button></span>`;
    }).join('');
    $('#compare-open').disabled = n < 2;
    $('#compare-open').textContent = n < 2 ? 'בחרו לפחות 2' : `השווה (${n})`;
  }

  function initCompare() {
    $('#compare-items').addEventListener('click', (e) => {
      const b = e.target.closest('[data-remove]');
      if (b) toggleCompare(b.dataset.remove, false);
    });
    $('#compare-clear').addEventListener('click', () => { state.compare.clear(); render(); renderTray(); });
    $('#compare-open').addEventListener('click', (e) => openCompare(e.currentTarget));
  }

  /* ---------- Drawer ---------- */
  let lastFocus = null;
  function onDrawerKey(e) {
    if (e.key === 'Escape') closeDrawer();
    if (e.key === 'Tab') trapFocus(e);
  }
  function trapFocus(e) {
    const nodes = $('#drawer').querySelectorAll('button, [href], input, select, [tabindex]:not([tabindex="-1"])');
    if (!nodes.length) return;
    const first = nodes[0], last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function showDrawer(html, wide, opener) {
    lastFocus = opener || document.activeElement;
    const drawer = $('#drawer');
    $('#drawer-body').innerHTML = html;
    drawer.classList.toggle('is-wide', !!wide);
    drawer.hidden = false;
    $('#overlay').hidden = false;
    drawer.scrollTop = 0;
    document.body.classList.add('no-scroll');
    document.addEventListener('keydown', onDrawerKey);
    $('#drawer-close').focus();
  }

  function closeDrawer() {
    $('#drawer').hidden = true;
    $('#overlay').hidden = true;
    $('#drawer-body').innerHTML = '';
    document.body.classList.remove('no-scroll');
    document.removeEventListener('keydown', onDrawerKey);
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
  }

  function deltaBadge(key, v, avg) {
    if (v === null || avg === null || avg === undefined) return NA;
    const d = v - avg;
    if (Math.abs(d) < 0.005) return '<span class="delta">=</span>';
    const better = LOWER_IS_BETTER.has(key) ? d < 0 : d > 0;
    return `<span class="delta ${better ? 'good' : 'bad'}">${ltr((d > 0 ? '+' : '') + nf2.format(d))}</span>`;
  }

  function splitBar(title, aLabel, a, bLabel, b) {
    if (a === null && b === null) return '';
    const av = a || 0, bv = b || 0;
    return `<div class="split"><div class="split-head"><span>${esc(aLabel)} ${ltr(nf0.format(av) + '%')}</span><span class="muted">${esc(title)}</span><span>${esc(bLabel)} ${ltr(nf0.format(bv) + '%')}</span></div>
      <div class="split-bar" role="img" aria-label="${esc(title)}"><span style="width:${av}%"></span><span style="width:${bv}%"></span></div></div>`;
  }

  function detailHtml(f) {
    const avg = state.trackAvg.get(f.track) || {};
    const C = window.KlaroCharts;
    const cmpRows = METRICS.filter((m) => m.key !== 'aum').map((m) => `<tr>
        <th scope="row">${esc(m.label)}</th>
        <td class="num">${fmtBy(m.fmt, f[m.key])}</td>
        <td class="num">${fmtBy(m.fmt, avg[m.key])}</td>
        <td class="num">${deltaBadge(m.key, f[m.key], avg[m.key])}</td></tr>`).join('');

    return `
      <header class="d-head">
        <div class="d-brand">${companyLogo(f.company, 'lg')}<p class="eyebrow">${esc(f.product)} · ${esc(f.company)}</p></div>
        <h2 id="drawer-title">${esc(f.name)}</h2>
        <div class="fund-meta"><span class="tag">${esc(trackLabel(f.track))}</span><span class="tag">סיכון: ${esc(f.risk)}</span><span>מספר קופה ${ltr(esc(f.id))}</span></div>
        <div class="d-badges">
          ${f.rank ? `<span class="rank-badge">מקום ${ltr(f.rank)} מתוך ${ltr(f.rankOf)} <small>בתשואה ל-12 חודשים במסלול</small></span>` : ''}
          ${scoreBadge(f)}
        </div>
      </header>

      <div class="d-stats">
        <div class="d-stat"><div class="label">12 חודשים</div><div class="value">${fmtPct(f.y12)}</div></div>
        <div class="d-stat"><div class="label">3 שנים</div><div class="value">${fmtPct(f.y36)}</div></div>
        <div class="d-stat"><div class="label">5 שנים</div><div class="value">${fmtPct(f.y60)}</div></div>
        <div class="d-stat"><div class="label">נכסים (מ׳ ₪)</div><div class="value">${fmtMoney(f.aum)}</div></div>
      </div>

      ${f.description ? `<section class="panel"><h3>אופי מסלול ההשקעה</h3><p class="desc">${esc(f.description)}</p></section>` : ''}

      <section class="panel"><h3>תשואה חודשית (%)${f.monthly.length ? ` <small class="muted">${fmtAsOf(f.monthly[0].ym)} – ${fmtAsOf(f.monthly[f.monthly.length - 1].ym)}</small>` : ''}</h3>${C.monthlyBars(f.monthly)}</section>

      <section class="panel">
        <h3>ביחס לממוצע מסלול “${esc(trackLabel(f.track))}” (${ltr(avg.count || 0)} מסלולים)</h3>
        <div class="cmp-grid-scroll"><table class="cmp-table">
          <thead><tr><th>מדד</th><th class="num">במסלול</th><th class="num">ממוצע</th><th class="num">הפרש</th></tr></thead>
          <tbody>${cmpRows}</tbody></table></div>
      </section>

      <section class="panel"><h3>הרכב נכסים</h3>${C.donut(f.composition)}</section>

      <section class="panel"><h3>חשיפות ופיזור</h3>
        <div class="gauges">
          <div class="gauge">${C.gauge(f.eqExp, '#2563EB')}<div class="label">חשיפה למניות</div></div>
          <div class="gauge">${C.gauge(f.fxAssets, '#14B8A6')}<div class="label">חשיפה לחו״ל</div></div>
          <div class="gauge">${C.gauge(f.fxExp, '#F59E0B')}<div class="label">חשיפה למט״ח</div></div>
        </div>
        <div style="margin-block-start:24px">
          ${splitBar('גיאוגרפיה', 'בארץ', f.domesticPct, 'בחו״ל', f.foreignPct)}
          ${splitBar('סחירות', 'סחיר ונזיל', f.tradablePct, 'לא סחיר', f.nonTradablePct)}
        </div>
      </section>
      <section class="panel advice-panel">
        <div><h3>מתלבטים לגבי המסלול?</h3><p class="muted">קבלו ייעוץ אישי ללא התחייבות.</p></div>
        <button type="button" class="btn btn-primary" data-advice="${esc(f.id)}">לייעוץ על מסלול זה</button>
      </section>
      <p class="table-note muted">נתונים נכונים ל${fmtAsOf(state.asOf)}. תשואות עבר אינן מעידות על תשואות עתידיות.</p>`;
  }

  function onDrawerClick(e) {
    const b = e.target.closest('[data-advice]');
    if (!b || !window.KlaroContact) return;
    const f = state.byId.get(b.dataset.advice);
    closeDrawer();
    window.KlaroContact.prefill({
      topic: 'בחירת מסלול השקעה',
      message: `אשמח לייעוץ לגבי המסלול: ${f.name} (קופה ${f.id}).`,
    });
  }

  /* ---------- Page router (hash based: one page visible at a time) ---------- */
  const PAGES = ['home', 'explorer', 'companies', 'policy', 'calculator', 'tools', 'checkup', 'stars', 'faq', 'guide', 'methodology', 'contact'];
  const DEFAULT_PAGE = 'home';
  let currentPage = null;

  function pageFromHash() {
    const h = decodeURIComponent(location.hash.replace('#', '')).split('/')[0]; // "#tools/loan" → tools
    return PAGES.includes(h) ? h : null;
  }

  function showPage(page, { focus = true } = {}) {
    const changed = page !== currentPage;
    currentPage = page;
    document.querySelectorAll('main [data-page]').forEach((el) => { el.hidden = el.dataset.page !== page; });
    document.querySelectorAll('#main-nav a').forEach((a) => {
      const on = a.getAttribute('href') === '#' + page;
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.body.dataset.currentPage = page;
    if (!changed) return;
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (focus) {
      // Move focus to the new page's main heading for keyboard and screen-reader users.
      const h = document.querySelector(`[data-page="${page}"]:not([hidden]) :is(h1, h2)`);
      if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
    }
  }

  function initRouter() {
    // Clicks on links to the current page scroll within it instead of doing nothing.
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[href^="#"]');
      if (!a) return;
      const target = a.getAttribute('href').slice(1);
      if (!PAGES.includes(target)) return;
      if (target === currentPage) {
        e.preventDefault();
        const el = a.dataset.scroll ? document.getElementById(a.dataset.scroll) : null;
        if (el) el.scrollIntoView({ behavior: 'smooth' }); else window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
    window.addEventListener('hashchange', () => { const p = pageFromHash(); if (p) showPage(p); });
    showPage(pageFromHash() || DEFAULT_PAGE, { focus: false });
  }

  /** Public: navigate to a page by name. */
  function goToPage(page) {
    if (!PAGES.includes(page)) return;
    if (location.hash === '#' + page) showPage(page); else location.hash = page;
  }
  window.KlaroRouter = { goToPage };

  /* ---------- Back to top ---------- */
  function initToTop() {
    const btn = $('#to-top');
    let ticking = false;
    const update = () => {
      ticking = false;
      const y = window.scrollY;
      const nearBottom = y + window.innerHeight >= document.documentElement.scrollHeight - 400;
      btn.hidden = !(y > 800 || (nearBottom && y > 300));
    };
    window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    btn.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      document.querySelector('.brand')?.focus({ preventScroll: true });
    });
    update();
  }

  function openDetail(id, opener) {
    const f = state.byId.get(id);
    if (f) showDrawer(detailHtml(f), false, opener);
  }

  function compareHtml(list) {
    const best = (m) => {
      const vals = list.map((f) => f[m.key]).filter((v) => v !== null);
      if (vals.length < 2 || m.fmt === 'money' || m.key === 'eqExp' || m.key === 'fxExp') return null;
      return LOWER_IS_BETTER.has(m.key) ? Math.min(...vals) : Math.max(...vals);
    };
    const head = list.map((f) => `<th scope="col">${esc(f.name)}<div class="fund-meta" style="justify-content:center"><span class="tag tag-company">${esc(f.company)}</span></div></th>`).join('');
    const rows = METRICS.map((m) => {
      const b = best(m);
      return `<tr><th scope="row">${esc(m.label)}</th>${list.map((f) => `<td class="${b !== null && f[m.key] === b ? 'win' : ''}">${fmtBy(m.fmt, f[m.key])}</td>`).join('')}</tr>`;
    }).join('');
    const extra = [
      ['מסלול', (f) => esc(f.track)],
      ['רמת סיכון', (f) => esc(f.risk)],
    ].map(([l, fn]) => `<tr><th scope="row">${l}</th>${list.map((f) => `<td>${fn(f)}</td>`).join('')}</tr>`).join('');

    return `<header class="d-head"><p class="eyebrow">השוואת מסלולים</p><h2 id="drawer-title">השוואה בין ${list.length} מסלולים</h2></header>
      <section class="panel"><div class="cmp-grid-scroll"><table class="cmp-grid"><thead><tr><th></th>${head}</tr></thead><tbody>${extra}${rows}</tbody></table></div>
      <p class="table-note muted">מודגש בירוק: הערך הטוב ביותר בכל שורה (לסטיית תקן ודמי ניהול – הנמוך ביותר).</p></section>`;
  }

  function openCompare(opener) {
    const list = [...state.compare].map((id) => state.byId.get(id)).filter(Boolean);
    if (list.length >= 2) showDrawer(compareHtml(list), true, opener);
  }

  /* ---------- KPIs / chrome ---------- */
  function renderKpis() {
    const aum = state.funds.reduce((s, f) => s + (f.aum || 0), 0);
    $('#kpi-count').innerHTML = ltr(state.funds.length);
    $('#kpi-companies').innerHTML = ltr(new Set(state.funds.map((f) => f.company)).size);
    $('#kpi-aum').innerHTML = `${ltr('₪' + (aum / 1000).toLocaleString('he-IL', { maximumFractionDigits: 1 }))} <small style="font-size:.55em;font-weight:500">מיליארד</small>`;
    $('#kpi-asof').textContent = fmtAsOf(state.asOf);
    $('#footer-asof').textContent = fmtAsOf(state.asOf);
  }

  function initNav() {
    const btn = $('.nav-toggle'), nav = $('#main-nav');
    btn.addEventListener('click', () => {
      const open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', String(open));
      nav.classList.toggle('is-open', open);
    });
    nav.addEventListener('click', (e) => {
      if (e.target.closest('a')) { btn.setAttribute('aria-expanded', 'false'); nav.classList.remove('is-open'); }
    });
  }

  function showLoadError(err) {
    const fileProto = location.protocol === 'file:';
    $('#funds-body').innerHTML = `<tr class="state-row"><td colspan="12"><div class="error-box">
      <strong>לא ניתן לטעון את הנתונים</strong>
      ${fileProto
        ? 'הדף נפתח ישירות מהקובץ. יש להריץ שרת מקומי בתיקיית הפרויקט, למשל <code>python -m http.server 8000</code>, ולגלוש לכתובת <code>http://localhost:8000</code>.'
        : `אירעה שגיאה בטעינת <code>${esc(DATA_URL)}</code> (${esc(err.message)}). נסו לרענן את הדף.`}
      </div></td></tr>`;
    $('#grouped-view').innerHTML = $('#funds-body .error-box').outerHTML;
    $('#result-count').textContent = '';
    console.error('[Klaro360] data load failed', err);
  }

  /* ---------- Boot ---------- */
  async function boot() {
    $('#year').textContent = new Date().getFullYear();
    initNav();
    $('#funds-table thead').addEventListener('click', onSortClick);
    $('#funds-body').addEventListener('click', onBodyClick);
    $('#funds-body').addEventListener('keydown', onBodyKey);
    $('#grouped-view').addEventListener('click', onGroupedClick);
    $('#grouped-view').addEventListener('keydown', onBodyKey);
    document.querySelector('.segmented').addEventListener('click', (e) => {
      const b = e.target.closest('.seg');
      if (b) setView(b.dataset.view);
    });
    $('#drawer-close').addEventListener('click', closeDrawer);
    $('#overlay').addEventListener('click', closeDrawer);
    initCompare();
    initInsights();
    initRouter();
    initToTop();
    $('#drawer-body').addEventListener('click', onDrawerClick);
    $('#grouped-view').innerHTML = '<div class="loader" aria-label="טוען נתונים"></div>';

    try {
      const { funds, asOf } = await KlaroData.load(DATA_URL);
      state.funds = funds;
      state.asOf = asOf;
      funds.forEach((f) => state.byId.set(f.id, f));
      state.trackAvg = KlaroData.enrich(funds);
      initFilters();
      renderKpis();
      // Share data and helpers with other modules (companies comparison).
      window.Klaro = {
        funds, asOf, trackAvg: state.trackAvg,
        TRACK_ORDER, trackRank, trackLabel, companyLogo, logoFile: (c) => COMPANY_LOGOS[c] || null,
        fmtPct, fmtDec, fmtMoney, ltr, NA, nf2, esc, openDetail,
      };
      document.dispatchEvent(new CustomEvent('klaro:data'));
      render();
    } catch (err) {
      showLoadError(err);
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
