/* Klaro360 — financial calculators: future value, monthly deposit for a target amount, loan simulator.
   Calculation logic follows the gemelApix calculators (ribit.js, hafkada.html, loan.html):
   - Future value: lump sum + monthly deposits at the start of each month; every month the balance earns
     rate/12 and then pays fee/12 of itself in management fees.
   - Target: net monthly rate (rate − fee)/12; the existing amount compounds from the start and deposits are
     made at the end of each month (ordinary annuity); the deposit is rounded up to a whole shekel.
   - Loan: Spitzer (fixed payment). During a grace period interest is added to the principal every month.
   Growth charts reuse growth.js; the loan bars and donut are drawn here. */
(function () {
  'use strict';

  const G = window.KlaroGrowth;
  const $ = (s, c = document) => c.querySelector(s);
  if (!G || !$('#tools')) return;

  const STORE_KEY = 'klaro-tools-v1';
  const CALCS = ['fv', 'goal', 'loan'];
  const nf0 = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
  const nf2 = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 2 });
  const money = G.money, ltr = G.ltr, esc = G.esc;
  const now = new Date();
  const NOW_YM = now.getFullYear() * 100 + now.getMonth() + 1;
  const ymAt = (i) => G.ymAdd(NOW_YM, i);                       // the month that ends after i months
  const ymNum = (ym) => `${String(ym % 100).padStart(2, '0')}/${Math.floor(ym / 100)}`;

  /* ---------- fields ---------- */
  const FIELDS = {
    fv: [
      { k: 'lump', label: 'סכום חד-פעמי', kind: 'money', def: 50000, min: 0, max: 50000000, sMax: 1000000, step: 5000, hint: 'מופקד בתחילת התקופה' },
      { k: 'monthly', label: 'הפקדה חודשית', kind: 'money', def: 1000, min: 0, max: 1000000, sMax: 20000, step: 100, hint: 'בתחילת כל חודש' },
      { k: 'years', label: 'תקופת החיסכון', kind: 'int', unit: 'שנים', def: 10, min: 1, max: 50, sMax: 50, step: 1 },
      { k: 'rate', label: 'תשואה שנתית צפויה', kind: 'pct', def: 4, min: 0, max: 20, sMax: 15, step: 0.1 },
      { k: 'fee', label: 'דמי ניהול מהצבירה', kind: 'pct', def: 1, min: 0, max: 3, sMax: 2, step: 0.05, hint: 'שנתיים' },
    ],
    goal: [
      { k: 'target', label: 'סכום היעד', kind: 'money', def: 1000000, min: 1, max: 100000000, sMax: 5000000, step: 10000, hint: 'בסוף התקופה' },
      { k: 'initial', label: 'סכום קיים', kind: 'money', def: 0, min: 0, max: 50000000, sMax: 1000000, step: 5000, hint: 'לא חובה' },
      { k: 'years', label: 'תקופת החיסכון', kind: 'int', unit: 'שנים', def: 20, min: 1, max: 50, sMax: 50, step: 1 },
      { k: 'rate', label: 'תשואה שנתית צפויה', kind: 'pct', def: 5, min: 0, max: 20, sMax: 15, step: 0.1 },
      { k: 'fee', label: 'דמי ניהול מהצבירה', kind: 'pct', def: 0.5, min: 0, max: 3, sMax: 2, step: 0.05, hint: 'שנתיים' },
    ],
    loan: [
      { k: 'amount', label: 'סכום ההלוואה', kind: 'money', def: 200000, min: 1, max: 50000000, sMax: 2000000, step: 5000 },
      { k: 'term', label: 'תקופת ההחזר', kind: 'int', unit: 'חודשים', def: 60, min: 1, max: 360, sMax: 360, step: 1 },
      { k: 'rate', label: 'ריבית שנתית', kind: 'pct', def: 5.5, min: 0, max: 20, sMax: 15, step: 0.1 },
      { k: 'grace', label: 'דחיית התשלום הראשון', kind: 'int', unit: 'חודשים', def: 0, min: 0, max: 24, sMax: 24, step: 1, hint: 'הריבית מצטרפת לקרן' },
    ],
  };
  const vals = {};
  const valid = {};

  const fmtField = (f, v) => (f.kind === 'pct' ? nf2.format(v).replace(/,/g, '') : nf0.format(v));
  function parseField(f, s) {
    const t = String(s).trim();
    if (!t) return f.kind === 'money' && f.min === 0 ? 0 : NaN;
    if (f.kind === 'pct') { const n = Number(t.replace(',', '.').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : NaN; }
    return G.parseMoney(t);
  }

  function fieldHtml(calc, f) {
    const id = `tl-${calc}-${f.k}`;
    const unit = f.kind === 'money' ? '₪' : f.kind === 'pct' ? '%' : f.unit;
    return `<div class="tl-field" data-k="${f.k}">
      <div class="tl-field-head"><label for="${id}">${esc(f.label)}</label><span class="tl-hint" id="${id}-hint">${esc(f.hint || '')}</span></div>
      <div class="tl-input tl-${f.kind}"><input id="${id}" type="text" inputmode="${f.kind === 'pct' ? 'decimal' : 'numeric'}" autocomplete="off"
        aria-describedby="${id}-hint ${id}-err"><span class="tl-unit" aria-hidden="true">${esc(unit)}</span></div>
      <input class="tl-range" type="range" min="${f.min}" max="${f.sMax}" step="${f.step}" aria-label="${esc(f.label)}: מחוון" data-for="${id}">
      <p class="tl-err" id="${id}-err" aria-live="polite"></p>
    </div>`;
  }

  const fieldEl = (calc, k) => $(`[data-fields="${calc}"] [data-k="${k}"]`);
  const fieldDef = (calc, k) => FIELDS[calc].find((f) => f.k === k);

  function syncRange(calc, f) {
    const range = fieldEl(calc, f.k).querySelector('.tl-range');
    const v = Number.isFinite(vals[calc][f.k]) ? Math.min(f.sMax, Math.max(f.min, vals[calc][f.k])) : f.min;
    range.value = v;
    range.style.setProperty('--p', `${((v - f.min) / (f.sMax - f.min)) * 100}%`);
  }

  function setField(calc, f, v, { text = true } = {}) {
    vals[calc][f.k] = v;
    if (text) fieldEl(calc, f.k).querySelector('input[type="text"]').value = Number.isFinite(v) ? fmtField(f, v) : '';
    syncRange(calc, f);
  }

  /** Validate every field of a calculator; show messages; return true when all are usable. */
  function validate(calc) {
    let ok = true;
    FIELDS[calc].forEach((f) => {
      const v = vals[calc][f.k];
      let msg = '';
      if (!Number.isFinite(v)) msg = 'נא להזין מספר';
      else if (v < f.min || v > f.max) msg = `ערך בין ${fmtField(f, f.min)} ל-${fmtField(f, f.max)}`;
      const el = fieldEl(calc, f.k);
      el.classList.toggle('has-error', !!msg);
      el.querySelector('input[type="text"]').setAttribute('aria-invalid', msg ? 'true' : 'false');
      el.querySelector('.tl-err').textContent = msg;
      if (msg) ok = false;
    });
    if (calc === 'fv' && ok && vals.fv.lump === 0 && vals.fv.monthly === 0) {
      ['lump', 'monthly'].forEach((k) => fieldEl('fv', k).classList.add('has-error'));
      fieldEl('fv', 'monthly').querySelector('.tl-err').textContent = 'נא להזין סכום חד-פעמי, הפקדה חודשית או את שניהם';
      ok = false;
    }
    valid[calc] = ok;
    $(`#tl-panel-${calc} .tl-results`).classList.toggle('is-stale', !ok);
    return ok;
  }

  /* ---------- pure calculations ---------- */
  function futureValue({ lump, monthly, years, rate, fee }) {
    const n = years * 12, grow = 1 + rate / 1200, feeRate = fee / 1200;
    let value = lump, deposits = lump, fees = 0;
    const points = [{ i: 0, ym: ymAt(-1), value, deposits, rate: null }];
    for (let i = 1; i <= n; i++) {
      const gross = (value + monthly) * grow;
      const f = gross * feeRate;
      value = gross - f; fees += f; deposits += monthly;
      points.push({ i, ym: ymAt(i - 1), value, deposits, rate: null });
    }
    return { fv: value, deposits, profit: value - deposits, fees, points, months: n };
  }

  function goalDeposit({ target, initial, years, rate, fee }) {
    const r = (rate - fee) / 1200, n = years * 12, grow = Math.pow(1 + r, n), fromInitial = initial * grow;
    if (fromInitial >= target) return 0;
    const raw = r === 0 ? (target - initial) / n : ((target - fromInitial) * r) / (grow - 1);
    return Math.ceil(raw - 1e-9);
  }

  function goalPath({ target, initial, years, rate, fee }, pmt) {
    const r = (rate - fee) / 1200, n = years * 12;
    let value = initial, deposits = initial;
    const points = [{ i: 0, ym: ymAt(-1), value, deposits, rate: null }];
    let reachedAt = initial >= target ? 0 : -1;
    for (let i = 1; i <= n; i++) {
      value = value * (1 + r) + pmt; deposits += pmt;
      if (reachedAt < 0 && value >= target) reachedAt = i;
      points.push({ i, ym: ymAt(i - 1), value, deposits, rate: null });
    }
    return { fv: value, deposits, profit: value - deposits, points, months: n, target, reachedAt };
  }

  function loanPlan({ amount, term, rate, grace }) {
    const i = rate / 1200;
    let principal = amount;
    if (grace > 0 && rate > 0) for (let k = 0; k < grace; k++) principal += principal * i; // interest joins the principal
    const pmt = rate === 0 ? principal / term : (principal * i * Math.pow(1 + i, term)) / (Math.pow(1 + i, term) - 1);
    const rows = [];
    let balance = principal;
    for (let k = 1; k <= term; k++) {
      const interest = balance * i, part = pmt - interest;
      balance -= part;
      rows.push({ k, ym: ymAt(grace + k - 1), pay: pmt, principal: part, interest, balance: Math.max(0, balance) });
    }
    const total = pmt * term;
    return { pmt, principal, capitalized: principal - amount, total, interest: total - amount, rows, i };
  }

  /** Total paid when the monthly payment is raised: the loan simply ends earlier. */
  function payoffWith(principal, i, payment) {
    let balance = principal, paid = 0, months = 0;
    while (balance > 0.005 && months < 1200) {
      const due = balance * (1 + i), pay = Math.min(payment, due);
      paid += pay; balance = due - pay; months++;
    }
    return { paid, months };
  }

  /* ---------- text helpers ---------- */
  const yearsText = (y) => (y === 1 ? 'שנה' : y === 2 ? 'שנתיים' : `${y} שנים`);
  function durationText(months) {
    const y = Math.floor(months / 12), m = months % 12;
    const ys = y ? yearsText(y) : '', ms = m === 1 ? 'חודש' : m === 2 ? 'חודשיים' : m ? `${m} חודשים` : '';
    return ys && ms ? `${ys} ו${ms}` : ys || ms || '0 חודשים';
  }
  const kpi = (label, html, cls = '') => `<div><dt>${esc(label)}</dt><dd class="${cls}">${html}</dd></div>`;
  const insight = (icon, title, value, text, tone = '') =>
    `<div class="tl-insight ${tone}"><span class="tl-insight-ic" aria-hidden="true">${icon}</span><div><p class="tl-insight-t">${esc(title)}</p><p class="tl-insight-v">${value}</p><p class="tl-insight-d">${text}</p></div></div>`;
  const IC = {
    fee: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M9 15l6-6M9.5 9.5h.01M14.5 14.5h.01"/></svg>',
    double: '<svg viewBox="0 0 24 24"><path d="M4 18h16M7 18V12M12 18V8M17 18V4"/></svg>',
    time: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    up: '<svg viewBox="0 0 24 24"><path d="M4 16l6-6 4 4 6-6M15 8h5v5"/></svg>',
    down: '<svg viewBox="0 0 24 24"><path d="M4 8l6 6 4-4 6 6M15 16h5v-5"/></svg>',
    coin: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/></svg>',
    fast: '<svg viewBox="0 0 24 24"><path d="M13 3L5 14h6l-1 7 8-11h-6z"/></svg>',
  };
  const tipTitle = (p, idx) => (idx === 0 ? 'היום' : `אחרי ${esc(durationText(idx))} · ${esc(G.ymFull(p.ym))}`);

  /* ---------- renderers ---------- */
  const charts = {}, counters = {};

  function renderFv(animate) {
    if (!validate('fv')) { charts.fv.hide(); return; }
    const v = vals.fv, sim = futureValue(v);
    const noFee = v.fee > 0 ? futureValue({ ...v, fee: 0 }).fv : sim.fv;
    const feeCost = noFee - sim.fv;
    counters.fv(sim.fv);
    $('#fv-label').textContent = `ערך עתידי בעוד ${yearsText(v.years)}`;
    const parts = [v.lump && `${money(v.lump)} חד-פעמי`, v.monthly && `${money(v.monthly)} בחודש`].filter(Boolean).join(' + ');
    $('#fv-summary').innerHTML = `${parts} · תשואה ${nf2.format(v.rate)}% · דמי ניהול ${nf2.format(v.fee)}%`;
    const roi = sim.deposits ? (sim.profit / sim.deposits) * 100 : 0;
    $('#fv-kpis').innerHTML =
      kpi('סך ההפקדות', ltr(money(sim.deposits))) +
      kpi('רווח נטו', ltr(G.signedMoney(sim.profit)), sim.profit >= 0 ? 'calc-pos' : 'calc-neg') +
      kpi('תשואה על ההפקדות', ltr(G.pct(roi)), roi >= 0 ? 'calc-pos' : 'calc-neg') +
      kpi('דמי ניהול שנגבו', ltr(money(sim.fees)));
    sim.tipTitle = tipTitle;
    sim.ariaLabel = `גרף: הפקדות של ${money(sim.deposits)} צומחות ל-${money(sim.fv)} בתוך ${yearsText(v.years)}. אפשר לעבור בין החודשים עם מקשי החצים.`;
    charts.fv.render(sim, animate);

    const net = (1 + v.rate / 1200) * (1 - v.fee / 1200);
    const cards = [];
    if (v.fee > 0) cards.push(insight(IC.fee, 'עלות דמי הניהול', ltr(money(feeCost)),
      `${nf0.format((feeCost / noFee) * 100)}% מהסכום שהיה נצבר בלי דמי ניהול (${ltr(money(noFee))}).`, 'is-warn'));
    if (net > 1) {
      const yrs = Math.log(2) / Math.log(net) / 12;
      cards.push(insight(IC.double, 'הכסף מכפיל את עצמו', `כל ${nf2.format(Math.round(yrs * 10) / 10)} שנים`, 'בתשואה נטו אחרי דמי ניהול, בלי הפקדות נוספות.'));
    }
    if (v.years + 5 <= 50) {
      const more = futureValue({ ...v, years: v.years + 5 }).fv;
      cards.push(insight(IC.time, `אם תמשיכו עוד 5 שנים`, ltr(money(more)), `${ltr(G.signedMoney(more - sim.fv))} יותר מאשר בעוד ${yearsText(v.years)}.`, 'is-good'));
    }
    $('#fv-insights').innerHTML = cards.join('');
  }

  function renderGoal(animate) {
    if (!validate('goal')) { charts.goal.hide(); return; }
    const v = vals.goal, pmt = goalDeposit(v), sim = goalPath(v, pmt);
    counters.goal(pmt);
    if (pmt === 0) {
      $('#goal-summary').textContent = sim.reachedAt === 0
        ? 'הסכום הקיים כבר גבוה מסכום היעד, ואין צורך בהפקדות.'
        : `הסכום הקיים צפוי להגיע ליעד ${sim.reachedAt > 0 ? `תוך ${durationText(sim.reachedAt)}` : 'עד סוף התקופה'}, בלי הפקדות נוספות.`;
    } else {
      $('#goal-summary').innerHTML = `כדי להגיע ל-${ltr(money(v.target))} בתוך ${yearsText(v.years)}, בתשואה נטו של ${nf2.format(v.rate - v.fee)}% בשנה`;
    }
    const share = sim.fv > 0 ? (sim.profit / sim.fv) * 100 : 0;
    $('#goal-kpis').innerHTML =
      kpi('סך ההפקדות', ltr(money(sim.deposits))) +
      kpi('רווח מתשואה', ltr(G.signedMoney(sim.profit)), sim.profit >= 0 ? 'calc-pos' : 'calc-neg') +
      kpi('שווי בסוף התקופה', ltr(money(sim.fv))) +
      kpi('חלק התשואה ביעד', `${nf0.format(share)}%`);
    sim.tipTitle = tipTitle;
    sim.ariaLabel = `גרף: הדרך ליעד של ${money(v.target)} בהפקדה חודשית של ${money(pmt)} במשך ${yearsText(v.years)}.`;
    charts.goal.render(sim, animate);

    const alt = (label, icon, change) => {
      const next = { ...v, ...change };
      if (next.years < 1 || next.years > 50 || next.rate < 0 || next.rate > 20) return '';
      const p = goalDeposit(next), d = p - pmt;
      const tone = d > 0 ? 'is-warn' : d < 0 ? 'is-good' : '';
      const diff = d === 0 ? 'ללא שינוי' : `${ltr(G.signedMoney(d))} בחודש`;
      return insight(icon, label, `${ltr(money(p))} <small>בחודש</small>`, diff, tone);
    };
    $('#goal-insights').innerHTML = `<p class="tl-insights-title">מה אם…</p>` + [
      alt('מתחילים 5 שנים מאוחר יותר', IC.time, { years: v.years - 5 }),
      alt('חוסכים 5 שנים יותר', IC.time, { years: v.years + 5 }),
      alt('תשואה גבוהה ב-1%', IC.up, { rate: v.rate + 1 }),
      alt('תשואה נמוכה ב-1%', IC.down, { rate: v.rate - 1 }),
    ].join('');
  }

  let loanState = null;
  function renderLoan(animate) {
    if (!validate('loan')) { loanState = null; return; }
    const v = vals.loan, plan = loanPlan(v);
    loanState = { v, plan };
    counters.loan(plan.pmt);
    const termTxt = durationText(v.term);
    $(`#tl-loan-term-hint`).textContent = v.term >= 12 ? termTxt : '';
    $('#loan-summary').innerHTML = `${ltr(money(v.amount))} ל-${v.term} חודשים${v.term >= 12 ? ` (${termTxt})` : ''}, בריבית שנתית של ${nf2.format(v.rate)}%` +
      (v.grace ? `. התשלום הראשון בעוד ${durationText(v.grace + 1)}` : '');
    const last = plan.rows[plan.rows.length - 1];
    $('#loan-kpis').innerHTML =
      kpi('סך כל התשלומים', ltr(money(plan.total))) +
      kpi('סך הריבית', ltr(money(plan.interest)), 'calc-neg') +
      kpi('הריבית ביחס להלוואה', `${nf2.format(Math.round((plan.interest / v.amount) * 1000) / 10)}%`) +
      (plan.capitalized > 0.5 ? kpi('ריבית שנצברה בדחייה', ltr(money(plan.capitalized))) : kpi('תשלום אחרון', ymNum(last.ym)));
    renderDonut(v.amount, plan.interest);
    loanChart.render(plan, animate);
    renderSchedule();

    const cards = [insight(IC.coin, 'כל שקל שלווים עולה', ltr(`₪${(plan.total / v.amount).toFixed(2)}`), `כלומר ${ltr(money(plan.interest))} ריבית על ${ltr(money(v.amount))}.`)];
    if (plan.i > 0 && v.term > 1) {
      const fast = payoffWith(plan.principal, plan.i, plan.pmt * 1.1);
      const saved = plan.total - fast.paid, shorter = v.term - fast.months;
      if (shorter > 0) cards.push(insight(IC.fast, 'הגדלת ההחזר ב-10%', `${ltr(money(plan.pmt * 1.1))} <small>בחודש</small>`,
        `מקצרת את ההלוואה ב${durationText(shorter)} וחוסכת ${ltr(money(saved))} ריבית.`, 'is-good'));
    }
    if (v.rate >= 1) {
      const low = loanPlan({ ...v, rate: v.rate - 1 });
      cards.push(insight(IC.down, 'ריבית נמוכה ב-1%', `${ltr(money(low.pmt))} <small>בחודש</small>`,
        `חיסכון של ${ltr(money(plan.total - low.total))} לאורך כל ההלוואה.`, 'is-good'));
    }
    $('#loan-insights').innerHTML = cards.join('');
  }

  /* ---------- loan: donut ---------- */
  function renderDonut(principal, interest) {
    const total = principal + Math.max(0, interest), C = 2 * Math.PI * 52;
    const pShare = total ? principal / total : 1, iLen = C * (1 - pShare);
    $('#loan-donut').innerHTML = `<svg viewBox="0 0 140 140" role="img" aria-label="קרן ${Math.round(pShare * 100)}%, ריבית ${100 - Math.round(pShare * 100)}% מסך התשלומים">
        <circle cx="70" cy="70" r="52" class="d-base"/>
        <circle cx="70" cy="70" r="52" class="d-int" stroke-dasharray="${iLen.toFixed(2)} ${C.toFixed(2)}" transform="rotate(-90 70 70)"/>
        <text x="70" y="66" text-anchor="middle" class="d-num">${100 - Math.round(pShare * 100)}%</text>
        <text x="70" y="86" text-anchor="middle" class="d-cap">ריבית</text>
      </svg>
      <figcaption><span class="lg-principal">קרן ${ltr(money(principal))}</span><span class="lg-interest">ריבית ${ltr(money(interest))}</span></figcaption>`;
  }

  /* ---------- loan: principal/interest bars ---------- */
  function niceMax(v) {
    if (v <= 0) return 1;
    const mag = Math.pow(10, Math.floor(Math.log10(v))), n = v / mag;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  }
  const axisShort = (v) => (v >= 1e6 ? `₪${nf2.format(v / 1e6)}M` : v >= 1e3 ? `₪${nf0.format(v / 1e3)}K` : `₪${nf0.format(v)}`);

  /** Sum the schedule by month (short loans) or by loan year. */
  function groupRows(plan, monthly = plan.rows.length <= 36) {
    const out = [];
    plan.rows.forEach((r) => {
      const gi = monthly ? r.k - 1 : Math.floor((r.k - 1) / 12);
      if (!out[gi]) out[gi] = { label: monthly ? String(r.k) : String(gi + 1), from: r, principal: 0, interest: 0, pay: 0, balance: 0, to: r };
      const g = out[gi];
      g.principal += r.principal; g.interest += r.interest; g.pay += r.pay; g.balance = r.balance; g.to = r;
    });
    return { monthly, groups: out };
  }

  const loanChart = (function () {
    const box = $('#loan-chart'), tip = $('#loan-tip');
    let plan = null, geo = null, hover = -1, drawn = '';
    function draw(animate) {
      if (!plan) return;
      const W = Math.floor(box.clientWidth), H = Math.floor(box.clientHeight);
      if (W < 50 || H < 50) { drawn = ''; return; }
      const { monthly, groups } = groupRows(plan);
      const max = niceMax(Math.max(...groups.map((g) => g.pay)) * 1.05), ticks = [0, max / 4, max / 2, (3 * max) / 4, max];
      const padL = Math.ceil(Math.max(...ticks.map((t) => axisShort(t).length)) * 7.2) + 12, padR = 8, padT = 12, padB = 24;
      const pw = W - padL - padR, ph = H - padT - padB, n = groups.length, slot = pw / n;
      const bw = Math.max(2, Math.min(34, slot * 0.66));
      const y = (v) => padT + ph - (v / max) * ph, x = (k) => padL + slot * k + slot / 2;
      const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(pw / 34))));
      geo = { padL, pw, slot, n, groups, monthly, x, y };
      box.innerHTML = `<svg class="${animate && !G.reducedMotion() ? 'is-anim' : ''}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" direction="ltr" aria-hidden="true">
        ${ticks.map((t) => `<line class="cg${t === 0 ? ' cg-base' : ''}" x1="${padL}" x2="${W - padR}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"/><text class="ct" x="${padL - 8}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${axisShort(t)}</text>`).join('')}
        <g class="c-bars-g">${groups.map((g, k) => {
          const xb = (x(k) - bw / 2).toFixed(1), yp = y(g.principal), yi = y(g.principal + g.interest);
          return `<g class="lb" data-k="${k}" style="--d:${Math.min(k * 18, 600)}ms"><rect class="lb-p" x="${xb}" y="${yp.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, y(0) - yp).toFixed(1)}" rx="2"/>
            <rect class="lb-i" x="${xb}" y="${yi.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, yp - yi).toFixed(1)}" rx="2"/></g>`;
        }).join('')}</g>
        ${groups.map((g, k) => (k % every === 0 || k === n - 1) && !(k !== n - 1 && n - 1 - k < every) ? `<text class="ct" x="${x(k).toFixed(1)}" y="${H - 6}" text-anchor="middle">${g.label}</text>` : '').join('')}
      </svg>`;
      drawn = `${W}x${H}`;
      $('#loan-chart-unit').textContent = monthly ? 'לפי חודש' : 'לפי שנת הלוואה';
      box.setAttribute('aria-label', `גרף: תשלומי קרן וריבית לפי ${monthly ? 'חודש' : 'שנה'}. אפשר לעבור בין העמודות עם מקשי החצים.`);
      if (hover >= 0) show(hover);
    }
    function show(k) {
      if (!geo) return;
      k = Math.max(0, Math.min(geo.n - 1, k)); hover = k;
      const g = geo.groups[k], svg = box.querySelector('svg');
      svg.classList.add('is-hovering');
      svg.querySelectorAll('.lb').forEach((b) => b.classList.toggle('is-active', Number(b.dataset.k) === k));
      const head = geo.monthly ? `תשלום ${g.label} · ${ymNum(g.from.ym)}` : `שנה ${g.label} · ${ymNum(g.from.ym)}–${ymNum(g.to.ym)}`;
      tip.innerHTML = `<b>${head}</b>
        <span class="tr"><i class="tp"></i>קרן<em>${ltr(money(g.principal))}</em></span>
        <span class="tr"><i class="ti"></i>ריבית<em>${ltr(money(g.interest))}</em></span>
        <span class="tr tr-sum">סה״כ תשלומים<em>${ltr(money(g.pay))}</em></span>
        <span class="tr tr-rate">יתרת קרן בסוף<em>${ltr(money(g.balance))}</em></span>`;
      tip.hidden = false;
      const wrapW = tip.offsetParent ? tip.offsetParent.clientWidth : box.clientWidth;
      const tw = tip.offsetWidth, cx = box.offsetLeft + geo.x(k);
      let left = cx + 14; if (left + tw > wrapW - 4) left = cx - tw - 14;
      tip.style.left = `${Math.max(4, left)}px`; tip.style.top = `${box.offsetTop + 8}px`;
    }
    function hide() {
      hover = -1; tip.hidden = true;
      const svg = box.querySelector('svg');
      if (svg) { svg.classList.remove('is-hovering'); svg.querySelectorAll('.lb.is-active').forEach((b) => b.classList.remove('is-active')); }
    }
    const kFromEvent = (e) => { const r = box.getBoundingClientRect(); return Math.floor((e.clientX - r.left - geo.padL) / geo.slot); };
    box.addEventListener('pointermove', (e) => { if (geo) show(kFromEvent(e)); });
    box.addEventListener('pointerdown', (e) => { if (geo) show(kFromEvent(e)); });
    box.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
    box.addEventListener('blur', hide);
    box.addEventListener('keydown', (e) => {
      if (!geo) return;
      const cur = hover < 0 ? 0 : hover;
      const next = { ArrowLeft: cur - 1, ArrowRight: cur + 1, Home: 0, End: geo.n - 1 }[e.key];
      if (next === undefined) { if (e.key === 'Escape') hide(); return; }
      e.preventDefault(); show(next);
    });
    new ResizeObserver(() => requestAnimationFrame(() => {
      if (`${Math.floor(box.clientWidth)}x${Math.floor(box.clientHeight)}` !== drawn) draw(!drawn);
    })).observe(box);
    return { render(p, animate) { plan = p; hide(); draw(animate); } };
  })();

  /* ---------- loan: amortization schedule ---------- */
  let schedView = 'year';
  function renderSchedule() {
    if (!loanState) return;
    const { plan } = loanState, m = (v) => ltr(money(v));
    const yearly = schedView === 'year';
    $('#sched-col').textContent = yearly ? 'שנה' : 'תשלום';
    const rows = yearly
      ? groupRows(plan, false).groups.map((g) => `<tr><th scope="row">${g.label}<small>${ymNum(g.from.ym)}–${ymNum(g.to.ym)}</small></th><td>${m(g.pay)}</td><td>${m(g.principal)}</td><td>${m(g.interest)}</td><td>${m(g.balance)}</td></tr>`)
      : plan.rows.map((r) => `<tr><th scope="row">${r.k}<small>${ymNum(r.ym)}</small></th><td>${m(r.pay)}</td><td>${m(r.principal)}</td><td>${m(r.interest)}</td><td>${m(r.balance)}</td></tr>`);
    $('#sched-body').innerHTML = rows.join('');
    const sumP = plan.rows.reduce((s, r) => s + r.principal, 0), sumI = plan.rows.reduce((s, r) => s + r.interest, 0);
    $('#sched-foot').innerHTML = `<tr><th scope="row">סה״כ</th><td>${m(plan.total)}</td><td>${m(sumP)}</td><td>${m(sumI)}</td><td></td></tr>`;
  }
  function downloadCsv() {
    if (!loanState) return;
    const { plan } = loanState, f = (n) => n.toFixed(2);
    const lines = [['מס׳ תשלום', 'חודש', 'תשלום', 'קרן', 'ריבית', 'יתרת קרן'].join(',')]
      .concat(plan.rows.map((r) => [r.k, ymNum(r.ym), f(r.pay), f(r.principal), f(r.interest), f(r.balance)].join(',')));
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'לוח-סילוקין.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /* ---------- tabs ---------- */
  const RENDER = { fv: renderFv, goal: renderGoal, loan: renderLoan };
  const CTA_TITLE = {
    fv: 'רוצים לדעת איזה מסלול מתאים לחיסכון שלכם?',
    goal: 'רוצים תוכנית חיסכון שתביא אתכם ליעד?',
    loan: 'מתלבטים בין הלוואה למשיכה מהחיסכון?',
  };
  let active = 'fv';
  function selectTab(calc, { focus = false, updateHash = true } = {}) {
    if (!CALCS.includes(calc)) calc = 'fv';
    active = calc;
    document.querySelectorAll('#tools [role="tab"]').forEach((t) => {
      const on = t.dataset.calc === calc;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    });
    CALCS.forEach((c) => { $(`#tl-panel-${c}`).hidden = c !== calc; });
    $('#tl-cta').dataset.cta = calc;
    $('#tl-cta-title').textContent = CTA_TITLE[calc];
    if (updateHash && location.hash.startsWith('#tools')) history.replaceState(null, '', `#tools/${calc}`);
  }
  const calcFromHash = () => { const m = /^#tools\/(\w+)/.exec(location.hash); return m && CALCS.includes(m[1]) ? m[1] : null; };

  /* ---------- persistence ---------- */
  function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(vals)); } catch (e) { /* private mode */ } }
  function load() { try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; } }

  /* ---------- wiring ---------- */
  function init() {
    const stored = load();
    CALCS.forEach((calc) => {
      $(`[data-fields="${calc}"]`).innerHTML = FIELDS[calc].map((f) => fieldHtml(calc, f)).join('');
      vals[calc] = {};
      FIELDS[calc].forEach((f) => {
        const s = stored[calc] && stored[calc][f.k];
        setField(calc, f, Number.isFinite(s) && s >= f.min && s <= f.max ? s : f.def);
      });
      charts[calc] = calc === 'loan' ? null : G.createChart({ box: $(`#${calc}-chart`), tip: $(`#${calc}-tip`) });
      counters[calc] = G.createCounter($(`#${calc}-big`));

      const form = $(`[data-fields="${calc}"]`).closest('form');
      form.addEventListener('input', (e) => {
        const el = e.target, wrap = el.closest('.tl-field');
        if (!wrap) return;
        const f = fieldDef(calc, wrap.dataset.k);
        if (el.type === 'range') {
          setField(calc, f, Number(el.value));
        } else {
          if (f.kind !== 'pct') G.formatMoneyInput(el);
          vals[calc][f.k] = parseField(f, el.value);
          syncRange(calc, f);
        }
        RENDER[calc](false); save();
      });
      form.addEventListener('change', (e) => { // tidy the typed text once the user leaves the field
        const wrap = e.target.closest('.tl-field');
        if (!wrap || e.target.type === 'range') return;
        const f = fieldDef(calc, wrap.dataset.k), v = vals[calc][f.k];
        if (Number.isFinite(v)) e.target.value = fmtField(f, v);
      });
    });

    document.querySelectorAll('#tools [data-reset]').forEach((btn) => btn.addEventListener('click', () => {
      const calc = btn.dataset.reset;
      FIELDS[calc].forEach((f) => setField(calc, f, f.def));
      RENDER[calc](true); save();
    }));

    const tablist = $('#tools [role="tablist"]');
    tablist.addEventListener('click', (e) => { const t = e.target.closest('[role="tab"]'); if (t) selectTab(t.dataset.calc); });
    tablist.addEventListener('keydown', (e) => {
      const i = CALCS.indexOf(active);
      // RTL: ArrowLeft moves forward
      const next = { ArrowLeft: i + 1, ArrowRight: i - 1, Home: 0, End: CALCS.length - 1 }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      selectTab(CALCS[(next + CALCS.length) % CALCS.length], { focus: true });
    });
    window.addEventListener('hashchange', () => { const c = calcFromHash(); if (c) selectTab(c, { updateHash: false }); });

    document.querySelectorAll('#tools input[name="sched-view"]').forEach((r) => r.addEventListener('change', () => { schedView = r.value; renderSchedule(); }));
    $('#sched-csv').addEventListener('click', downloadCsv);

    $('#tl-cta').addEventListener('click', (e) => {
      const c = e.currentTarget.dataset.cta, v = vals[c];
      const msg = {
        fv: `בדקתי במחשבון הערך העתידי: ${money(v.lump)} חד-פעמי ו-${money(v.monthly)} בחודש ל-${yearsText(v.years)}. אשמח להתייעץ על מסלול חיסכון מתאים.`,
        goal: `אני רוצה להגיע ל-${money(v.target)} בתוך ${yearsText(v.years)}. אשמח לבנות תוכנית חיסכון.`,
        loan: `בדקתי בסימולטור ההלוואה ${money(v.amount)} ל-${v.term} חודשים בריבית ${nf2.format(v.rate)}%. אשמח להתייעץ.`,
      }[c];
      window.KlaroContact?.prefill({ topic: c === 'loan' ? 'אחר' : 'פתיחת פוליסת חיסכון חדשה', message: msg });
    });

    selectTab(calcFromHash() || 'fv', { updateHash: false });
    CALCS.forEach((c) => RENDER[c](true));
  }

  init();
})();
