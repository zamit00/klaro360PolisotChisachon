/* Klaro360 — returns calculator for Hachshara savings-policy tracks (simulation and chart: growth.js). */
(function () {
  'use strict';

  const COMPANY = 'הכשרה';
  const MAX_LUMP = 50000000;
  const MAX_MONTHLY = 1000000;
  const PERIOD_FOR = { 12: 'לשנה', 36: 'ל-3 שנים', 60: 'ל-5 שנים' };
  const PREFERRED_TRACK = 'כללי';

  const $ = (s, c = document) => c.querySelector(s);
  let K, G, chart, setFv, funds = [], byTrack = new Map();
  const st = { lump: 100000, monthly: 1000, track: '', fundId: '', period: 12 };

  const ret = (f, p = st.period) => G.ret(f, p);
  const hasPeriod = (f, p = st.period) => G.hasPeriod(f, p);
  const currentFund = () => funds.find((x) => x.id === st.fundId);

  /* ---------- inputs ---------- */
  /** Either amount may be empty or zero, but not both. */
  function readAmounts() {
    const lump = G.parseMoney($('#calc-lump').value);
    const monthly = G.parseMoney($('#calc-monthly').value);
    const setErr = (id, msg) => {
      $('#' + id + '-err').textContent = msg;
      const input = $('#' + id);
      if (input) { input.closest('.calc-field').classList.toggle('has-error', !!msg); input.setAttribute('aria-invalid', msg ? 'true' : 'false'); }
      return !msg;
    };
    const none = lump <= 0 && monthly <= 0;
    let ok = setErr('calc-amounts', none ? 'נא להזין סכום חד-פעמי, הפקדה חודשית או את שניהם' : '');
    ok = setErr('calc-lump', lump > MAX_LUMP ? `עד ${G.money(MAX_LUMP)}` : '') && ok;
    ok = setErr('calc-monthly', monthly > MAX_MONTHLY ? `עד ${G.money(MAX_MONTHLY)}` : '') && ok;
    if (none) ['calc-lump', 'calc-monthly'].forEach((id) => $('#' + id).closest('.calc-field').classList.add('has-error')); // mark both fields
    st.lump = lump; st.monthly = monthly;
    return ok;
  }

  const fundsOf = (track) => (byTrack.get(track) || []).slice()
    .sort((a, b) => (hasPeriod(b) ? ret(b) : -Infinity) - (hasPeriod(a) ? ret(a) : -Infinity));
  const trackHasPeriod = (track) => (byTrack.get(track) || []).some((f) => hasPeriod(f));

  /** Rebuild the track and sub-track selects for the current period, keeping exactly one valid fund selected. */
  function syncSelectors() {
    const notes = [];
    const tracks = [...byTrack.keys()].sort((a, b) => K.trackRank(a) - K.trackRank(b));
    if (!trackHasPeriod(st.track)) {
      const prev = st.track;
      st.track = trackHasPeriod(PREFERRED_TRACK) ? PREFERRED_TRACK : tracks.find(trackHasPeriod);
      notes.push(`למסלול ${K.trackLabel(prev)} אין עדיין נתונים ${PERIOD_FOR[st.period]}, ולכן מוצג מסלול ${K.trackLabel(st.track)}.`);
    }
    $('#calc-track').innerHTML = tracks.map((t) => {
      const ok = trackHasPeriod(t);
      return `<option value="${G.esc(t)}"${ok ? '' : ' disabled'}>${G.esc(K.trackLabel(t))}${ok ? '' : ` (אין נתון ${PERIOD_FOR[st.period]})`}</option>`;
    }).join('');
    $('#calc-track').value = st.track;

    const list = fundsOf(st.track);
    const firstOk = list.find((f) => hasPeriod(f));
    const cur = list.find((f) => f.id === st.fundId);
    if (!cur || !hasPeriod(cur)) {
      if (cur) notes.push(`לתת-המסלול ${G.managerOf(cur)} אין עדיין נתונים ${PERIOD_FOR[st.period]}, ולכן נבחר תת-המסלול ${G.managerOf(firstOk)}.`);
      st.fundId = firstOk.id;
    }
    $('#calc-sub').disabled = list.length < 2; // a single sub-track is selected automatically
    $('#calc-sub').innerHTML = list.map((f) => {
      const ok = hasPeriod(f);
      return `<option value="${G.esc(f.id)}"${ok ? '' : ' disabled'}>${G.esc(G.managerOf(f))} · ${ok ? `‎${G.pct(ret(f))}‎` : 'אין נתון לתקופה'}</option>`;
    }).join('');
    $('#calc-sub').value = st.fundId;
    $('#calc-note').textContent = notes.join(' ');
  }

  /* ---------- render ---------- */
  function render(animate = true) {
    const valid = readAmounts();
    $('.calc-results').classList.toggle('is-stale', !valid); // dim the last result instead of showing it as current
    if (!valid) { $('#calc-summary').textContent = 'נא להזין סכום הפקדה'; chart.hide(); return; }
    const f = currentFund();
    if (!f) return;
    const sim = G.simulate(f, st.period, st.lump, st.monthly, K.asOf);
    if (!sim) return;
    setFv(sim.fv);
    $('#calc-summary').textContent = `${K.trackLabel(f.track)} · ${G.managerOf(f)} · קופה ${f.id} · ${G.PERIOD_LABEL[st.period]}`;
    const setKpi = (id, html, cls = '') => { const el = $('#' + id); el.innerHTML = html; el.className = cls; };
    setKpi('calc-deposits', G.ltr(G.money(sim.deposits)));
    setKpi('calc-profit', G.ltr(G.signedMoney(sim.profit)), sim.profit >= 0 ? 'calc-pos' : 'calc-neg');
    setKpi('calc-roi', G.ltr(G.pct(sim.roi)), sim.roi >= 0 ? 'calc-pos' : 'calc-neg');
    setKpi('calc-trackret', G.ltr(G.pct(sim.trackReturn)));
    chart.render(sim, animate);
  }

  /* ---------- wiring ---------- */
  function init() {
    K = window.Klaro; G = window.KlaroGrowth;
    if (!K || !G || !$('#calculator')) return;
    funds = K.funds.filter((f) => f.company === COMPANY && f.y12 !== null);
    if (!funds.length) return;
    byTrack = new Map();
    funds.forEach((f) => { if (!byTrack.has(f.track)) byTrack.set(f.track, []); byTrack.get(f.track).push(f); });
    st.track = byTrack.has(PREFERRED_TRACK) ? PREFERRED_TRACK : [...byTrack.keys()][0];
    $('#calc-asof').textContent = G.ymFull(K.asOf);
    chart = G.createChart({ box: $('#calc-chart'), tip: $('#calc-tip'), barsLegend: $('#calc-lg-bars') });
    setFv = G.createCounter($('#calc-fv'));
    syncSelectors();

    const form = $('#calc-form');
    form.addEventListener('input', (e) => {
      if (e.target.matches('#calc-lump, #calc-monthly')) { G.formatMoneyInput(e.target); render(false); }
    });
    form.addEventListener('change', (e) => {
      const t = e.target;
      if (t.name === 'period') { st.period = Number(t.value); syncSelectors(); render(); }
      else if (t.id === 'calc-track') { st.track = t.value; st.fundId = ''; syncSelectors(); render(); }
      else if (t.id === 'calc-sub') { st.fundId = t.value; $('#calc-note').textContent = ''; render(); }
    });
    $('#calc-cta').addEventListener('click', () => {
      const f = currentFund();
      const parts = [
        'הגעתי ממחשבון התשואות ואשמח לשמוע על פוליסת חיסכון בהכשרה.',
        f && `מסלול: ${K.trackLabel(f.track)} (${G.managerOf(f)}, קופה ${f.id})`,
        st.lump && `סכום חד-פעמי: ${G.money(st.lump)}`,
        st.monthly && `הפקדה חודשית: ${G.money(st.monthly)}`,
      ].filter(Boolean);
      window.KlaroContact?.prefill({ topic: 'פתיחת פוליסת חיסכון חדשה', message: parts.join('\n') });
    });
    // "How is it calculated?" scrolls within the page without going through the hash router.
    document.addEventListener('click', (e) => {
      const a = e.target.closest('[data-calc-how]');
      if (!a) return;
      e.preventDefault();
      const notes = $('#calc-how');
      notes.scrollIntoView({ behavior: G.reducedMotion() ? 'auto' : 'smooth', block: 'start' });
      notes.focus({ preventScroll: true });
    });
    render();
  }

  document.addEventListener('klaro:data', init);
})();
