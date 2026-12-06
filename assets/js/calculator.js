/* Klaro360 — returns calculator for Hachshara savings-policy tracks.
   1 year: compounds the fund's actual monthly returns.
   3 / 5 years: spreads the published cumulative return evenly as a constant monthly rate. */
(function () {
  'use strict';

  const COMPANY = 'הכשרה';
  const MAX_LUMP = 50000000;
  const MAX_MONTHLY = 1000000;
  const MANAGERS = ['אלטשולר שחם', 'אנליסט', 'ילין לפידות', 'מיטב', 'מור'];
  const HEB_MONTHS = ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'];
  const PERIOD_KEY = { 12: 'y12', 36: 'y36', 60: 'y60' };
  const PERIOD_LABEL = { 12: 'שנה', 36: '3 שנים', 60: '5 שנים' };

  const $ = (s, c = document) => c.querySelector(s);
  let K, funds = [], byTrack = new Map();
  const st = { mode: 'both', lump: 100000, monthly: 1000, track: '', fundId: '', period: 12, sim: null, shownFv: 0 };

  /* ---------- formatting ---------- */
  const nf0 = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
  const nf2 = new Intl.NumberFormat('he-IL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = (v) => '₪' + nf0.format(Math.round(v));
  const compact = (v) => v >= 1e6 ? '₪' + (v / 1e6).toLocaleString('he-IL', { maximumFractionDigits: 1 }) + 'M'
    : v >= 1e3 ? '₪' + Math.round(v / 1e3) + 'K' : '₪' + Math.round(v);
  const ltr = (s, cls = '') => `<bdi dir="ltr" class="${cls}">${s}</bdi>`;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const parseMoney = (s) => { const n = parseInt(String(s).replace(/[^\d]/g, ''), 10); return Number.isFinite(n) ? n : 0; };
  const ymAdd = (ym, delta) => { let y = Math.floor(ym / 100), m = (ym % 100) - 1 + delta; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y * 100 + m + 1; };
  const ymLabel = (ym) => `${HEB_MONTHS[(ym % 100) - 1]} ${String(Math.floor(ym / 100)).slice(2)}`;

  function managerOf(f) {
    const m = MANAGERS.find((x) => f.name.includes(x));
    return m ? `בניהול ${m}` : 'ניהול הכשרה';
  }

  /* ---------- simulation ---------- */
  function simulate(f, months, lump, monthly) {
    const R = f[PERIOD_KEY[months]];
    if (R === null || R === undefined) return null;
    let rates;
    if (months === 12 && f.monthly.length >= 12) {
      rates = f.monthly.slice(-12).map((m) => m.val / 100); // actual monthly returns, chronological
    } else {
      const r = Math.pow(1 + R / 100, 1 / months) - 1;
      rates = new Array(months).fill(r);
    }
    const startYm = ymAdd(K.asOf, -(months - 1)); // first month of the period
    let value = lump, deposits = lump;
    const points = [{ i: 0, ym: ymAdd(startYm, -1), value, deposits, label: 'תחילת התקופה' }];
    rates.forEach((r, i) => {
      value += monthly; deposits += monthly;   // deposit at the start of the month
      value *= 1 + r;                           // grow through the month
      const ym = ymAdd(startYm, i);
      points.push({ i: i + 1, ym, value, deposits, label: ymLabel(ym) });
    });
    return { fv: value, deposits, profit: value - deposits, roi: deposits ? (value - deposits) / deposits * 100 : 0, trackReturn: R, points, months };
  }

  /* ---------- chart ---------- */
  // Geometry follows the container: a compact viewBox on phones keeps the labels readable.
  let W = 720, H = 330, PAD = { l: 70, r: 18, t: 22, b: 40 }, compactChart = false;
  function setGeometry() {
    const w = $('#calc-chart')?.clientWidth || Math.min(720, window.innerWidth - 64); // hidden page → estimate from viewport
    compactChart = w < 560;
    if (compactChart) { W = 380; H = 280; PAD = { l: 50, r: 12, t: 18, b: 34 }; }
    else { W = 720; H = 330; PAD = { l: 70, r: 18, t: 22, b: 40 }; }
  }

  function chartSvg(sim) {
    const pts = sim.points;
    const maxV = Math.max(...pts.map((p) => Math.max(p.value, p.deposits))) * 1.06;
    const minV = Math.min(0, ...pts.map((p) => p.value));
    const x = (i) => PAD.l + (i / (pts.length - 1)) * (W - PAD.l - PAD.r);
    const y = (v) => PAD.t + (1 - (v - minV) / (maxV - minV)) * (H - PAD.t - PAD.b);
    const line = (key) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p[key]).toFixed(1)}`).join(' ');
    const area = (key) => `${line(key)} L${x(pts.length - 1).toFixed(1)} ${y(minV).toFixed(1)} L${x(0).toFixed(1)} ${y(minV).toFixed(1)} Z`;

    let grid = '';
    for (let k = 0; k <= 4; k++) {
      const v = minV + ((maxV - minV) * k) / 4;
      grid += `<line x1="${PAD.l}" x2="${W - PAD.r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="cg"/>` +
        `<text x="${PAD.l - 10}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" class="ct">${compact(v)}</text>`;
    }
    const step = compactChart
      ? (pts.length > 40 ? 24 : pts.length > 20 ? 12 : 4)
      : (pts.length > 40 ? 12 : pts.length > 20 ? 6 : 2);
    let xt = '';
    pts.forEach((p, i) => {
      if (i === 0 || i % step !== 0) return;
      xt += `<text x="${x(i).toFixed(1)}" y="${H - 12}" text-anchor="middle" class="ct">${esc(ymLabel(p.ym))}</text>`;
    });
    const last = pts[pts.length - 1];
    return `<svg class="${compactChart ? 'is-compact' : ''}" viewBox="0 0 ${W} ${H}" direction="ltr" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs>
        <linearGradient id="calcGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#BA0C2F" stop-opacity=".32"/>
          <stop offset="100%" stop-color="#BA0C2F" stop-opacity="0"/>
        </linearGradient>
      </defs>
      ${grid}${xt}
      <path d="${area('deposits')}" class="c-dep-area"/>
      <path d="${area('value')}" fill="url(#calcGrad)" class="c-val-area"/>
      <path d="${line('deposits')}" class="c-dep-line"/>
      <path d="${line('value')}" class="c-val-line" pathLength="1"/>
      <circle cx="${x(pts.length - 1).toFixed(1)}" cy="${y(last.value).toFixed(1)}" r="6" class="c-end"/>
      <g class="c-hover" hidden>
        <line class="c-guide" y1="${PAD.t}" y2="${H - PAD.b}"/>
        <circle class="c-dot-dep" r="5"/><circle class="c-dot-val" r="6"/>
      </g>
      <rect class="c-hit" x="${PAD.l}" y="${PAD.t}" width="${W - PAD.l - PAD.r}" height="${H - PAD.t - PAD.b}"/>
    </svg>`;
  }

  function drawChart(sim) {
    const box = $('#calc-chart');
    setGeometry();
    box.innerHTML = chartSvg(sim);
    box.setAttribute('aria-label', `גרף: הפקדות של ${money(sim.deposits)} צמחו ל-${money(sim.fv)} במשך ${PERIOD_LABEL[sim.months]}`);
    box.dataset.idx = '';
  }

  function showPoint(idx) {
    const sim = st.sim; if (!sim) return;
    const box = $('#calc-chart'), svg = box.querySelector('svg'), tip = $('#calc-tip');
    const pts = sim.points;
    idx = Math.max(0, Math.min(pts.length - 1, idx));
    box.dataset.idx = idx;
    const maxV = Math.max(...pts.map((p) => Math.max(p.value, p.deposits))) * 1.06;
    const minV = Math.min(0, ...pts.map((p) => p.value));
    const x = PAD.l + (idx / (pts.length - 1)) * (W - PAD.l - PAD.r);
    const y = (v) => PAD.t + (1 - (v - minV) / (maxV - minV)) * (H - PAD.t - PAD.b);
    const p = pts[idx];
    const g = svg.querySelector('.c-hover'); g.removeAttribute('hidden');
    g.querySelector('.c-guide').setAttribute('x1', x); g.querySelector('.c-guide').setAttribute('x2', x);
    const dv = g.querySelector('.c-dot-val'); dv.setAttribute('cx', x); dv.setAttribute('cy', y(p.value));
    const dd = g.querySelector('.c-dot-dep'); dd.setAttribute('cx', x); dd.setAttribute('cy', y(p.deposits));
    tip.innerHTML = `<b>${esc(p.label)}</b>
      <span><i class="tv"></i>שווי ${ltr(money(p.value))}</span>
      <span><i class="td"></i>הפקדות ${ltr(money(p.deposits))}</span>
      <span class="${p.value >= p.deposits ? 'calc-pos' : 'calc-neg'}">רווח ${ltr(money(p.value - p.deposits))}</span>`;
    tip.hidden = false;
    // position tooltip in CSS pixels
    const rect = svg.getBoundingClientRect(), wrap = box.parentElement.getBoundingClientRect();
    const scale = rect.width / W;
    const px = rect.left - wrap.left + x * scale, py = rect.top - wrap.top + y(p.value) * scale;
    const tw = tip.offsetWidth;
    let left = px - tw / 2;
    left = Math.max(4, Math.min(wrap.width - tw - 4, left));
    tip.style.left = left + 'px';
    tip.style.top = Math.max(4, py - tip.offsetHeight - 14) + 'px';
  }

  function hidePoint() {
    const g = $('#calc-chart svg .c-hover'); if (g) g.setAttribute('hidden', '');
    $('#calc-tip').hidden = true;
  }

  function initChartEvents() {
    const box = $('#calc-chart');
    const idxFromEvent = (e) => {
      const svg = box.querySelector('svg'); if (!svg || !st.sim) return 0;
      const r = svg.getBoundingClientRect();
      const sx = ((e.clientX - r.left) / r.width) * W;
      const t = (sx - PAD.l) / (W - PAD.l - PAD.r);
      return Math.round(t * (st.sim.points.length - 1));
    };
    box.addEventListener('pointermove', (e) => showPoint(idxFromEvent(e)));
    box.addEventListener('pointerdown', (e) => showPoint(idxFromEvent(e)));
    box.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hidePoint(); });
    box.addEventListener('keydown', (e) => {
      if (!st.sim) return;
      const cur = box.dataset.idx === '' ? st.sim.points.length - 1 : Number(box.dataset.idx);
      const map = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity };
      if (!(e.key in map)) { if (e.key === 'Escape') hidePoint(); return; }
      e.preventDefault();
      // chart axis runs left→right in time
      showPoint(map[e.key] === -Infinity ? 0 : map[e.key] === Infinity ? st.sim.points.length - 1 : cur + map[e.key]);
    });
    box.addEventListener('blur', hidePoint);
  }

  /* ---------- animated number ---------- */
  let anim = 0;
  function animateFv(to) {
    const el = $('#calc-fv');
    const from = st.shownFv;
    cancelAnimationFrame(anim);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('a11y-noMotion')) {
      el.textContent = money(to); st.shownFv = to; return;
    }
    const t0 = performance.now(), dur = 650;
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      const v = from + (to - from) * e;
      el.textContent = money(v); st.shownFv = v;
      if (k < 1) anim = requestAnimationFrame(tick);
    };
    anim = requestAnimationFrame(tick);
  }

  /* ---------- inputs ---------- */
  function readAmounts() {
    const lump = st.mode === 'monthly' ? 0 : parseMoney($('#calc-lump').value);
    const monthly = st.mode === 'lump' ? 0 : parseMoney($('#calc-monthly').value);
    let ok = true;
    const setErr = (id, msg) => { $('#' + id + '-err').textContent = msg; $('#' + id).closest('.calc-field').classList.toggle('has-error', !!msg); if (msg) ok = false; };
    setErr('calc-lump', st.mode !== 'monthly' && lump <= 0 ? 'נא להזין סכום חד-פעמי' : lump > MAX_LUMP ? `הסכום המרבי הוא ${money(MAX_LUMP)}` : '');
    setErr('calc-monthly', st.mode !== 'lump' && monthly <= 0 ? 'נא להזין הפקדה חודשית' : monthly > MAX_MONTHLY ? `הסכום המרבי הוא ${money(MAX_MONTHLY)}` : '');
    st.lump = lump; st.monthly = monthly;
    return ok;
  }

  function formatInput(el) {
    const n = parseMoney(el.value);
    const pos = el.value.length - el.selectionStart;
    el.value = n ? nf0.format(n) : '';
    const p = Math.max(0, el.value.length - pos);
    try { el.setSelectionRange(p, p); } catch { /* not focused */ }
  }

  function applyMode() {
    $('#calc-lump-field').hidden = st.mode === 'monthly';
    $('#calc-monthly-field').hidden = st.mode === 'lump';
  }

  function fillTracks() {
    byTrack = new Map();
    funds.forEach((f) => { if (!byTrack.has(f.track)) byTrack.set(f.track, []); byTrack.get(f.track).push(f); });
    const tracks = [...byTrack.keys()].sort((a, b) => K.trackRank(a) - K.trackRank(b));
    $('#calc-track').innerHTML = tracks.map((t) => {
      const n = byTrack.get(t).length;
      return `<option value="${esc(t)}">${esc(K.trackLabel(t))}${n > 1 ? ` · ${n} תתי-מסלולים` : ''}</option>`;
    }).join('');
    st.track = tracks.includes('כללי') ? 'כללי' : tracks[0];
    $('#calc-track').value = st.track;
  }

  function fillSubs() {
    const list = (byTrack.get(st.track) || []).slice().sort((a, b) => (b.y12 ?? -1) - (a.y12 ?? -1));
    if (!list.find((f) => f.id === st.fundId)) st.fundId = list[0]?.id || '';
    $('#calc-sub-field').hidden = list.length < 2;
    $('#calc-subs').innerHTML = list.map((f) => `
      <label class="calc-sub">
        <input type="radio" name="sub" value="${esc(f.id)}" ${f.id === st.fundId ? 'checked' : ''}>
        <span><b>${esc(managerOf(f))}</b><small>קופה ${ltr(esc(f.id))} · שנה ${ltr((f.y12 > 0 ? '+' : '') + nf2.format(f.y12) + '%')}</small></span>
      </label>`).join('');
  }

  function syncPeriods() {
    const f = funds.find((x) => x.id === st.fundId);
    let note = '';
    document.querySelectorAll('#calc-period input').forEach((inp) => {
      const m = Number(inp.value);
      const has = f && f[PERIOD_KEY[m]] !== null;
      inp.disabled = !has;
      inp.closest('label').title = has ? '' : 'למסלול זה אין עדיין נתונים לתקופה זו';
    });
    if (f && f[PERIOD_KEY[st.period]] === null) {
      st.period = [60, 36, 12].find((m) => m < st.period && f[PERIOD_KEY[m]] !== null) || 12;
      note = 'המסלול צעיר מהתקופה שנבחרה, ולכן הוצגה התקופה הארוכה ביותר שיש לה נתונים.';
    }
    document.querySelectorAll('#calc-period input').forEach((inp) => { inp.checked = Number(inp.value) === st.period; });
    const missing = [36, 60].filter((m) => f && f[PERIOD_KEY[m]] === null).map((m) => PERIOD_LABEL[m]);
    $('#calc-period-hint').textContent = note || (missing.length ? `למסלול זה אין עדיין נתונים ל${missing.join(' ול')}.` : '');
  }

  /* ---------- render ---------- */
  function render() {
    if (!readAmounts()) { $('#calc-summary').textContent = 'נא להשלים את פרטי ההפקדה'; return; }
    const f = funds.find((x) => x.id === st.fundId);
    if (!f) return;
    const sim = simulate(f, st.period, st.lump, st.monthly);
    if (!sim) return;
    st.sim = sim;
    animateFv(sim.fv);
    $('#calc-summary').innerHTML = `${esc(K.trackLabel(f.track))} · ${esc(managerOf(f))} · ${PERIOD_LABEL[st.period]}`;
    $('#calc-deposits').innerHTML = ltr(money(sim.deposits));
    $('#calc-profit').innerHTML = ltr((sim.profit >= 0 ? '+' : '') + money(sim.profit));
    $('#calc-roi').innerHTML = ltr((sim.roi >= 0 ? '+' : '') + nf2.format(sim.roi) + '%');
    $('#calc-trackret').innerHTML = ltr((sim.trackReturn >= 0 ? '+' : '') + nf2.format(sim.trackReturn) + '%');
    ['calc-profit', 'calc-roi'].forEach((id) => { $('#' + id).className = sim.profit >= 0 ? 'calc-pos' : 'calc-neg'; });
    hidePoint();
    drawChart(sim);
    renderCompare();
  }

  function renderCompare() {
    const list = byTrack.get(st.track) || [];
    const box = $('#calc-compare');
    if (list.length < 2) { box.hidden = true; return; }
    const rows = list.map((f) => ({ f, sim: simulate(f, st.period, st.lump, st.monthly) }))
      .sort((a, b) => (b.sim ? b.sim.fv : -1) - (a.sim ? a.sim.fv : -1));
    const max = Math.max(...rows.map((r) => (r.sim ? r.sim.fv : 0)));
    const min = Math.min(...rows.filter((r) => r.sim).map((r) => r.sim.deposits));
    box.hidden = false;
    $('#calc-compare-list').innerHTML = rows.map(({ f, sim }) => `
      <button type="button" class="cmp-row${f.id === st.fundId ? ' is-current' : ''}" data-fund="${esc(f.id)}" ${sim ? '' : 'disabled'}>
        <span class="cmp-name">${esc(managerOf(f))}</span>
        <span class="cmp-bar"><span style="width:${sim ? Math.max(4, ((sim.fv - min * 0.9) / (max - min * 0.9)) * 100) : 0}%"></span></span>
        <span class="cmp-val">${sim ? ltr(money(sim.fv)) : 'אין נתון לתקופה'}</span>
      </button>`).join('');
  }

  /* ---------- wiring ---------- */
  function init() {
    K = window.Klaro;
    if (!K || !$('#calculator')) return;
    funds = K.funds.filter((f) => f.company === COMPANY && f.y12 !== null);
    if (!funds.length) return;
    $('#calc-asof').textContent = (() => { const m = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר']; return `${m[(K.asOf % 100) - 1]} ${Math.floor(K.asOf / 100)}`; })();
    fillTracks(); fillSubs(); syncPeriods(); applyMode();

    const form = $('#calc-form');
    form.addEventListener('input', (e) => {
      if (e.target.matches('#calc-lump, #calc-monthly')) { formatInput(e.target); render(); }
    });
    form.addEventListener('change', (e) => {
      const t = e.target;
      if (t.name === 'mode') { st.mode = t.value; applyMode(); render(); }
      else if (t.id === 'calc-track') { st.track = t.value; st.fundId = ''; fillSubs(); syncPeriods(); render(); }
      else if (t.name === 'sub') { st.fundId = t.value; syncPeriods(); render(); }
      else if (t.name === 'period') { st.period = Number(t.value); syncPeriods(); render(); }
    });
    form.addEventListener('click', (e) => {
      const b = e.target.closest('.calc-presets button');
      if (!b) return;
      const input = $('#' + b.parentElement.dataset.target);
      input.value = nf0.format(Number(b.dataset.v));
      render();
    });
    $('#calc-compare-list').addEventListener('click', (e) => {
      const r = e.target.closest('[data-fund]');
      if (!r) return;
      st.fundId = r.dataset.fund;
      fillSubs(); syncPeriods(); render();
    });
    $('#calc-cta').addEventListener('click', () => {
      const f = funds.find((x) => x.id === st.fundId);
      const parts = [
        `הגעתי ממחשבון התשואות ואשמח לשמוע על פוליסת חיסכון בהכשרה.`,
        f && `מסלול: ${K.trackLabel(f.track)} (${managerOf(f)}, קופה ${f.id})`,
        st.lump && `סכום חד-פעמי: ${money(st.lump)}`,
        st.monthly && `הפקדה חודשית: ${money(st.monthly)}`,
      ].filter(Boolean);
      window.KlaroContact?.prefill({ topic: 'פתיחת פוליסת חיסכון חדשה', message: parts.join('\n') });
    });
    initChartEvents();
    let resizeRaf = 0;
    window.addEventListener('resize', () => {
      cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        const box = $('#calc-chart');
        const wasCompact = compactChart;
        setGeometry();
        if (st.sim && wasCompact !== compactChart) { hidePoint(); drawChart(st.sim); return; }
        if (!$('#calc-tip').hidden && box.dataset.idx !== '') showPoint(Number(box.dataset.idx));
      });
    }, { passive: true });
    render();
  }

  document.addEventListener('klaro:data', init);
})();
