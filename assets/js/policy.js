/* Klaro360 — savings-policy landing page.
   Always features the single highest cumulative return in the whole market (every company, track and
   period), in that company's brand colours and with its logo. The widget simulates a one-time investment
   in any of that company's tracks (simulation and chart: growth.js). */
(function () {
  'use strict';

  const DEFAULT_AMOUNT = 100000;
  const MAX_AMOUNT = 50000000;
  const PERIODS = [60, 36, 12];
  const PERIOD_PHRASE = { 60: 'בחמש השנים האחרונות', 36: 'בשלוש השנים האחרונות', 12: 'ב-12 החודשים האחרונים' };
  const PERIOD_AGO = { 60: 'לפני 5 שנים', 36: 'לפני 3 שנים', 12: 'לפני שנה' };

  /* Brand palettes (approximate, from each company's public identity).
     main: lines, buttons, chart · dark: hover/shadow · light: tints · mark/onMark: headline highlight. */
  const BRANDS = {
    'איילון': { main: '#0B3B8C', dark: '#072763', light: '#E8EEF9', mark: '#FFD100', onMark: '#0B3B8C' },
    'הכשרה': { main: '#BA0C2F', dark: '#5E0618', light: '#FCEEF1', mark: '#BA0C2F', onMark: '#FFFFFF', product: 'BEST INVEST' },
    'הפניקס': { main: '#E8611A', dark: '#9A3C0C', light: '#FEF0E8', mark: '#E8611A', onMark: '#FFFFFF' },
    'מגדל': { main: '#1B3A7A', dark: '#0F2250', light: '#E9EEF8', mark: '#2F80ED', onMark: '#FFFFFF' },
    'הראל': { main: '#0057B8', dark: '#003A7A', light: '#E6F0FB', mark: '#0057B8', onMark: '#FFFFFF' },
    'כלל': { main: '#0E4C92', dark: '#082F5C', light: '#E7EEF7', mark: '#00A3E0', onMark: '#FFFFFF' },
    'מנורה מבטחים': { main: '#8B1E3F', dark: '#561226', light: '#F7E9EE', mark: '#F28C28', onMark: '#FFFFFF' },
    'איי.די.איי': { main: '#D7001C', dark: '#8A0012', light: '#FDE8EA', mark: '#D7001C', onMark: '#FFFFFF' },
    'אקסלנס': { main: '#00539B', dark: '#00335F', light: '#E6EEF7', mark: '#00539B', onMark: '#FFFFFF' },
  };
  const FALLBACK_BRAND = { main: '#2563EB', dark: '#14254F', light: '#EAF1FE', mark: '#2563EB', onMark: '#FFFFFF' };

  const $ = (s, c = document) => c.querySelector(s);
  let K, G, chart, funds = [], byTrack = new Map(), top = null;
  const st = { fundId: '', track: '', period: 60, amount: 0 };

  const fundById = (id) => funds.find((f) => f.id === id);
  const bestIn = (list, p) => list.filter((f) => G.hasPeriod(f, p)).sort((a, b) => G.ret(b, p) - G.ret(a, p))[0] || null;
  const longestPeriod = (f) => PERIODS.find((p) => G.hasPeriod(f, p)) || 12;

  /** The single highest cumulative return across all funds and periods (ties: longer period). */
  function findTop(all) {
    let best = null;
    all.forEach((f) => PERIODS.forEach((p) => {
      if (!G.hasPeriod(f, p)) return;
      const r = G.ret(f, p);
      if (!best || r > best.ret || (r === best.ret && p > best.period)) best = { fund: f, period: p, ret: r };
    }));
    return best;
  }

  /** Short label for a fund within its company and track: the investment house, or what's left of the name. */
  function subLabel(f) {
    if (f.company === 'הכשרה') { const m = G.managerName(f); return m === 'הכשרה' ? 'ניהול הכשרה' : m; }
    // drop the legal suffix and a leading company name (full or first word), never mid-word ("כלל" in "כללי")
    const escRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const lead = f.company === 'איי.די.איי' ? 'איי\\.?\\s*די\\.?\\s*איי\\.?' : `${escRe(f.company)}|${escRe(f.company.split(' ')[0])}`;
    let s = f.name.replace(/חברה לביטוח בע"מ|ביטוח בע"מ|בע"מ/g, ' ').trim()
      .replace(new RegExp(`^(${lead})(?=[\\s\\-–.]|$)`), '')
      .replace(/^[\s\-–.]+/, '').replace(/^מסלול\s+/, '').replace(/[\s\-–]+$/, '').replace(/\s{2,}/g, ' ').trim();
    const bare = (t) => t.replace(/[^א-תa-z0-9&]/gi, '');
    if (!s || bare(s) === bare(f.track)) s = K.trackLabel(f.track);
    return `${s} (${f.id})`;
  }

  /* ---------- brand ---------- */
  function applyBrand(company) {
    const b = BRANDS[company] || FALLBACK_BRAND;
    const sec = $('#policy');
    sec.style.setProperty('--h-red', b.main);
    sec.style.setProperty('--h-red-700', b.dark);
    sec.style.setProperty('--h-red-900', b.dark);
    sec.style.setProperty('--h-red-50', b.light);
    sec.style.setProperty('--b-mark', b.mark);
    sec.style.setProperty('--b-on-mark', b.onMark);
    sec.dataset.company = company;
    const file = K.logoFile(company);
    $('#pol-logo').innerHTML = file
      ? `<img src="assets/logos/${file}-logo.png" alt="${G.esc(company)}">`
      : `<span class="best-logo-text">${G.esc(company)}</span>`;
    return b;
  }

  function renderHeadline() {
    const f = top.fund, c = f.company, b = applyBrand(c);
    const product = b.product ? `${b.product} של ${c}` : `פוליסת החיסכון של ${c}`;
    $('#pol-kicker').textContent = product;
    $('#best-track').textContent = `${K.trackLabel(f.track)} של ${c}`;
    $('#best-ret').textContent = G.pct(top.ret).replace('+', '');
    $('#best-period').textContent = PERIOD_PHRASE[top.period];
    $('#best-src').textContent = `תשואה מצטברת נומינלית, קופה ${f.id}, נכון ל${G.ymFull(K.asOf)}. מקור: ביטוח-נט, רשות שוק ההון.`;
    $('#pol-sub').textContent = 'התשואה הגבוהה ביותר מבין כל מסלולי פוליסות החיסכון בישראל';
    $('#bw-title').textContent = `מה הכסף שלך יכול לעשות ב${b.product ? '-' + b.product : `פוליסה של ${c}`}?`;
    $('#bw-sub-label').textContent = c === 'הכשרה' ? 'מנהל השקעות' : 'תת-מסלול';
    $('#pol-disclaimer').textContent = `עמוד זה מציג אוטומטית את התשואה המצטברת הגבוהה ביותר מבין כל מסלולי פוליסות החיסכון במערכת ביטוח-נט של רשות שוק ההון (כרגע: ${c}). הוא מתעדכן עם הנתונים, ואינו מהווה הצעה, התחייבות או ייעוץ השקעות. תשואות עבר אינן מעידות על תשואות עתידיות. הלוגו הוא סימן מסחר של בעליו.`;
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
    sel.innerHTML = list.map((f) => `<option value="${G.esc(f.id)}">${G.esc(subLabel(f))}</option>`).join('');
    sel.value = st.fundId;
    sel.disabled = list.length < 2; // a single sub-track is selected automatically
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
    st.amount = Math.min(G.parseMoney($('#bw-amount').value), MAX_AMOUNT);
    return st.amount > 0 ? st.amount : DEFAULT_AMOUNT;
  }

  function render(animate = true) {
    const f = fundById(st.fundId);
    if (!f) return;
    const amount = readAmount();
    const sim = G.simulate(f, st.period, amount, 0, K.asOf);
    if (!sim) return;
    $('#bw-result').innerHTML = `השקעה של ${G.ltr(G.money(amount))} ${PERIOD_AGO[st.period]} הייתה שווה היום <strong>${G.ltr(G.money(sim.fv))}</strong>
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
    if (!K || !G || !$('#policy')) return;
    top = findTop(K.funds);
    if (!top) return;
    funds = K.funds.filter((f) => f.company === top.fund.company && PERIODS.some((p) => G.hasPeriod(f, p)));
    funds.forEach((f) => { if (!byTrack.has(f.track)) byTrack.set(f.track, []); byTrack.get(f.track).push(f); });
    renderHeadline();
    chart = G.createChart({ box: $('#bw-chart'), tip: $('#bw-tip') });
    st.period = top.period;
    selectFund(top.fund);

    $('#bw-form').addEventListener('submit', (e) => { e.preventDefault(); render(); });
    $('#bw-amount').addEventListener('input', (e) => { G.formatMoneyInput(e.target); render(false); });
    $('#bw-track').addEventListener('change', (e) => {
      const list = byTrack.get(e.target.value) || [];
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
          `אשמח לשמוע על פוליסת החיסכון של ${top.fund.company}.`,
          f && `מסלול שמעניין אותי: ${K.trackLabel(f.track)} (${subLabel(f)})`,
          st.amount && `סכום השקעה: ${G.money(st.amount)}`,
        ].filter(Boolean).join('\n'),
      });
    });
    render();
  }

  document.addEventListener('klaro:data', init);
})();
