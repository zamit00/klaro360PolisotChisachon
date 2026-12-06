/* Klaro360 — BEST INVEST (Hachshara) landing page.
   The headline always shows Hachshara's single highest cumulative return, across all tracks and periods;
   the widget simulates a one-time investment in any Hachshara track (simulation and chart: growth.js). */
(function () {
  'use strict';

  const COMPANY = 'הכשרה';
  const DEFAULT_AMOUNT = 100000;
  const MAX_AMOUNT = 50000000;
  const PERIOD_PHRASE = { 60: 'בחמש השנים האחרונות', 36: 'בשלוש השנים האחרונות', 12: 'ב-12 החודשים האחרונים' };
  const PERIOD_AGO = { 60: 'לפני 5 שנים', 36: 'לפני 3 שנים', 12: 'לפני שנה' };
  const PERIODS = [60, 36, 12];

  const $ = (s, c = document) => c.querySelector(s);
  let K, G, chart, funds = [], byTrack = new Map(), top = null;
  const st = { fundId: '', track: '', period: 60, amount: 0 };

  const fundById = (id) => funds.find((f) => f.id === id);
  const bestIn = (list, p) => list.filter((f) => G.hasPeriod(f, p)).sort((a, b) => G.ret(b, p) - G.ret(a, p))[0] || null;
  const longestPeriod = (f) => PERIODS.find((p) => G.hasPeriod(f, p)) || 12;

  /** Hachshara's single highest cumulative return across every track and every period (ties: longer period). */
  function findTop() {
    let best = null;
    funds.forEach((f) => PERIODS.forEach((p) => {
      if (!G.hasPeriod(f, p)) return;
      const r = G.ret(f, p);
      if (!best || r > best.ret || (r === best.ret && p > best.period)) best = { fund: f, period: p, ret: r };
    }));
    return best;
  }

  function renderHeadline() {
    if (!top) return;
    const f = top.fund;
    $('#best-track').textContent = `${K.trackLabel(f.track)} ${G.managerOf(f)}`;
    $('#best-ret').textContent = G.pct(G.ret(f, top.period)).replace('+', '');
    $('#best-period').textContent = PERIOD_PHRASE[top.period];
    $('#best-src').textContent = `תשואה מצטברת נומינלית, קופה ${f.id}, נכון ל${G.ymFull(K.asOf)}. מקור: ביטוח-נט, רשות שוק ההון.`;
    const managers = new Set(funds.map((x) => G.managerName(x)));
    $('#best-mgr-count').textContent = String(managers.size);
    const n = funds.length;
    $('#best-fund-count').textContent = n > 20 ? `יותר מ-${Math.floor(n / 10) * 10}!` : `${n} מסלולים`;
  }

  /* ---------- selectors ---------- */
  function fillTracks() {
    const tracks = [...byTrack.keys()].sort((a, b) => K.trackRank(a) - K.trackRank(b));
    $('#bw-track').innerHTML = tracks.map((t) => `<option value="${G.esc(t)}">${G.esc(K.trackLabel(t))}</option>`).join('');
    $('#bw-track').value = st.track;
  }

  function fillSubs() {
    const list = (byTrack.get(st.track) || []).slice()
      .sort((a, b) => (G.hasPeriod(b, st.period) ? G.ret(b, st.period) : -Infinity) - (G.hasPeriod(a, st.period) ? G.ret(a, st.period) : -Infinity));
    const sel = $('#bw-sub');
    sel.innerHTML = list.map((f) => `<option value="${G.esc(f.id)}">${G.esc(G.managerName(f))}</option>`).join('');
    sel.value = st.fundId;
    sel.disabled = list.length < 2; // a single manager is selected automatically
  }

  function syncPeriods() {
    const f = fundById(st.fundId);
    document.querySelectorAll('#bw-periods input').forEach((inp) => {
      const p = Number(inp.value), ok = G.hasPeriod(f, p);
      inp.disabled = !ok;
      inp.closest('label').title = ok ? '' : 'אין עדיין נתונים לתקופה זו';
      inp.checked = p === st.period;
    });
  }

  /** Select a fund; if it has no data for the current period, move to its longest available period. */
  function selectFund(f) {
    st.fundId = f.id; st.track = f.track;
    if (!G.hasPeriod(f, st.period)) st.period = longestPeriod(f);
    fillTracks(); fillSubs(); syncPeriods();
  }

  /* ---------- render ---------- */
  function readAmount() {
    const v = G.parseMoney($('#bw-amount').value);
    st.amount = Math.min(v, MAX_AMOUNT);
    return st.amount > 0 ? st.amount : DEFAULT_AMOUNT;
  }

  function render(animate = true) {
    const f = fundById(st.fundId);
    if (!f) return;
    const amount = readAmount();
    const sim = G.simulate(f, st.period, amount, 0, K.asOf);
    if (!sim) return;
    const word = sim.profit >= 0 ? 'הייתה שווה היום' : 'הייתה שווה היום רק';
    $('#bw-result').innerHTML = `השקעה של ${G.ltr(G.money(amount))} ${PERIOD_AGO[st.period]} ${word} <strong>${G.ltr(G.money(sim.fv))}</strong>
      <span class="${sim.profit >= 0 ? 'calc-pos' : 'calc-neg'}">(${G.ltr(G.signedMoney(sim.profit))})</span>`;
    chart.render(sim, animate);
  }

  function reset() {
    $('#bw-amount').value = '';
    st.period = top.period;
    selectFund(top.fund);
    render();
  }

  /* ---------- wiring ---------- */
  function init() {
    K = window.Klaro; G = window.KlaroGrowth;
    if (!K || !G || !$('#best-invest')) return;
    funds = K.funds.filter((f) => f.company === COMPANY && (f.y12 !== null || f.y36 !== null || f.y60 !== null));
    if (!funds.length) return;
    funds.forEach((f) => { if (!byTrack.has(f.track)) byTrack.set(f.track, []); byTrack.get(f.track).push(f); });
    top = findTop();
    if (!top) return;
    renderHeadline();
    chart = G.createChart({ box: $('#bw-chart'), tip: $('#bw-tip') });
    st.period = top.period;
    selectFund(top.fund);

    $('#bw-form').addEventListener('submit', (e) => { e.preventDefault(); render(); });
    $('#bw-amount').addEventListener('input', (e) => { G.formatMoneyInput(e.target); render(false); });
    $('#bw-track').addEventListener('change', (e) => {
      st.track = e.target.value;
      const list = byTrack.get(st.track) || [];
      selectFund(bestIn(list, st.period) || bestIn(list, PERIODS.find((m) => list.some((f) => G.hasPeriod(f, m)))) || list[0]);
      render();
    });
    $('#bw-sub').addEventListener('change', (e) => { selectFund(fundById(e.target.value)); render(); });
    $('#bw-periods').addEventListener('change', (e) => {
      if (e.target.name !== 'bw-period') return;
      st.period = Number(e.target.value);
      fillSubs(); syncPeriods(); render();
    });
    $('#bw-reset').addEventListener('click', reset);
    $('#best-join').addEventListener('click', () => {
      const f = fundById(st.fundId);
      window.KlaroContact?.prefill({
        topic: 'פתיחת פוליסת חיסכון חדשה',
        message: [
          'אשמח לשמוע על פוליסת החיסכון BEST INVEST של הכשרה.',
          f && `מסלול שמעניין אותי: ${K.trackLabel(f.track)} ${G.managerOf(f)} (קופה ${f.id})`,
          st.amount && `סכום השקעה: ${G.money(st.amount)}`,
        ].filter(Boolean).join('\n'),
      });
    });
    render();
  }

  document.addEventListener('klaro:data', init);
})();
