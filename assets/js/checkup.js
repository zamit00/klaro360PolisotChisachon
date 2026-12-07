/* Klaro360 — "ניתוח מסלקה" page: upload clearing-house XML files and get a full portfolio check.
   Flow: upload → overview → risk profile (manual or questionnaire) → per-track analysis → gaps & next steps.
   Privacy: files are read and analysed in this browser only. Nothing is sent or stored (no localStorage /
   sessionStorage); "מחיקת הנתונים" clears memory, the file input and the rendered results.
   Parsing: mislaka-parser.js · analysis: mislaka-analysis.js · questionnaire: risk-quiz.js. */
(function () {
  'use strict';

  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf0 = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
  const nf2 = new Intl.NumberFormat('he-IL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const n = (s) => `<bdi dir="ltr" class="n">${s}</bdi>`;
  const ils = (v) => n('₪' + nf0.format(Math.round(v || 0)));
  const pctTxt = (v, signed = false) => (v === null || v === undefined ? '—' : (signed && v > 0 ? '+' : '') + nf2.format(v) + '%');
  const share = (v, total) => (total > 0 ? Math.round((v / total) * 1000) / 10 : 0);
  const MAX_FILES = 40;
  const STEPS = ['overview', 'risk', 'tracks', 'gaps'];
  const RISK_TONE = { 'נמוך': 'low', 'בינוני': 'mid', 'גבוה': 'high', 'לא ידוע': 'na' };
  const TONE_ICON = { good: '✓', great: '✓', ok: '•', warn: '!', bad: '!', na: '–' };
  const PERIOD_LABEL = { ytd: 'מתחילת השנה', y12: '12 חודשים', y36: '3 שנים', y60: '5 שנים' };
  const HEB_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

  const state = { files: [], parsed: null, demo: false, risk: null, market: null, marketError: false, analysis: null, step: 'overview', quiz: null, busy: false };
  let root, A, P;

  /* =================== Upload =================== */
  const fileKey = (f) => `${f.name}|${f.size}|${f.lastModified}`;

  function addFiles(list) {
    const rejected = [];
    for (const f of list) {
      if (!/\.xml$/i.test(f.name)) { rejected.push(f.name); continue; }
      if (state.files.length >= MAX_FILES) break;
      if (!state.files.some((x) => fileKey(x) === fileKey(f))) state.files.push(f);
    }
    renderFileList();
    setStatus(rejected.length ? `לא נוספו ${rejected.length} קבצים שאינם XML: ${rejected.slice(0, 3).join(', ')}` : '', rejected.length ? 'warn' : '');
  }

  function renderFileList() {
    const ul = $('#ck-files');
    ul.innerHTML = state.files.map((f, i) => `
      <li class="ck-file">
        <span class="ck-file-ic" aria-hidden="true">XML</span>
        <span class="ck-file-name" dir="ltr">${esc(f.name)}</span>
        <span class="ck-file-size">${n(Math.max(1, Math.round(f.size / 1024)) + ' KB')}</span>
        <button type="button" class="ck-file-x" data-remove="${i}" aria-label="הסרת ${esc(f.name)}">✕</button>
      </li>`).join('');
    ul.hidden = !state.files.length;
    $('#ck-run').disabled = !state.files.length || state.busy;
    $('#ck-run-count').textContent = state.files.length ? `(${state.files.length})` : '';
  }

  function setStatus(msg, tone = '') {
    const el = $('#ck-status');
    el.className = 'ck-status' + (tone ? ' is-' + tone : '');
    el.innerHTML = msg ? (tone === 'busy' ? '<span class="ck-spin" aria-hidden="true"></span>' : '') + `<span>${esc(msg)}</span>` : '';
  }

  async function readAll(files) {
    const out = [];
    for (let i = 0; i < files.length; i++) {
      setStatus(`קורא קובץ ${i + 1} מתוך ${files.length}…`, 'busy');
      try { out.push({ name: files[i].name, text: await P.readFileAsText(files[i]) }); }
      catch (e) { out.push({ name: files[i].name, text: '', readError: e.message }); }
    }
    return out;
  }

  async function run(fromDemo = false) {
    if (state.busy) return;
    state.busy = true;
    renderFileList();
    try {
      const texts = fromDemo ? window.KlaroMislakaDemo.files() : await readAll(state.files);
      setStatus('מנתח את הנתונים…', 'busy');
      await new Promise((r) => setTimeout(r, 0));
      const parsed = P.parseMislakaFiles(texts);
      if (!parsed.report.processedFiles.length) {
        setStatus('לא נמצאו בקבצים נתונים שאפשר להציג. ודאו שאלה קובצי ה-XML המקוריים מהמסלקה הפנסיונית.', 'error');
        $('#ck-problems').innerHTML = problemsHtml(parsed.report);
        return;
      }
      $('#ck-problems').innerHTML = '';
      state.parsed = parsed; state.demo = fromDemo; state.risk = null; state.step = 'overview';
      setStatus('');
      showResults();
      loadMarket();
    } catch (e) {
      setStatus('אירעה שגיאה בעיבוד הקבצים. נסו שוב.', 'error');
    } finally {
      state.busy = false;
      renderFileList();
    }
  }

  function problemsHtml(report) {
    const items = [
      ...report.skippedFiles.map((s) => `<li><b dir="ltr">${esc(s.file)}</b>: ${esc(s.reason)}</li>`),
      ...report.unsupportedProducts.map((u) => `<li><b dir="ltr">${esc(u.file)}</b>${u.provider ? ` (${esc(u.provider)})` : ''}: ${esc(u.reason)}</li>`),
    ];
    return items.length ? `<ul class="ck-problems">${items.join('')}</ul>` : '';
  }

  function loadMarket() {
    state.market = null; state.marketError = false;
    A.loadMarket()
      .then((m) => { state.market = m; })
      .catch(() => { state.marketError = true; })
      .then(() => { if (state.parsed) { analyse(); renderTracks(); renderGaps(); } });
  }

  /* =================== Results shell =================== */
  function analyse() {
    state.analysis = A.analyze(state.parsed, state.market, state.risk && state.risk.level);
  }

  function showResults() {
    analyse();
    $('#ck-upload').hidden = true;
    $('#ck-results').hidden = false;
    root.classList.add('has-results');
    renderHeader();
    renderOverview();
    renderRisk();
    renderTracks();
    renderGaps();
    goStep('overview', false);
    $('#ck-results-title').focus({ preventScroll: true });
    root.scrollIntoView({ behavior: 'auto', block: 'start' });
  }

  function maskId(id) { return id ? '•'.repeat(Math.max(0, id.length - 3)) + id.slice(-3) : '—'; }

  function renderHeader() {
    const p = state.parsed.personal, s = state.analysis.summary;
    const name = [p.firstName, p.lastName].filter(Boolean).join(' ');
    $('#ck-person').innerHTML = `
      <span class="ck-avatar" aria-hidden="true">${esc((p.firstName || '?').slice(0, 1))}</span>
      <span class="ck-person-txt">
        <b>${name ? esc(name) : 'התיק שלכם'}${state.demo ? ' <span class="ck-demo-tag">תיק לדוגמה</span>' : ''}</b>
        <small>${p.age !== '' ? `גיל ${n(p.age)} · ` : ''}ת״ז ${n(esc(maskId(p.id)))}${state.parsed.reportDate ? ` · נכון ל-${n(esc(state.parsed.reportDate))}` : ''}</small>
      </span>`;
    $('#ck-notice').innerHTML = noticeHtml(state.parsed.report);
    $('#ck-results-sub').textContent = `${s.accounts} חשבונות אצל ${s.providers.length} גופים מנהלים`;
  }

  function noticeHtml(report) {
    const list = problemsHtml(report);
    if (!list) return '';
    return `<div class="ck-notice" role="note"><span class="ck-notice-ic" aria-hidden="true">!</span>
      <div><b>חלק מהנתונים לא נכללו</b><p>שאר הנתונים מוצגים כרגיל.</p>${list}</div></div>`;
  }

  /* ---------- Steps (tabs) ---------- */
  function goStep(step, focus = true) {
    state.step = step;
    $$('.ck-step', root).forEach((b) => {
      const on = b.dataset.step === step;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
    STEPS.forEach((s) => { $('#ck-panel-' + s).hidden = s !== step; });
    if (focus) $('#ck-steps').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }

  function onStepKey(e) {
    const i = STEPS.indexOf(state.step);
    let j = null;
    if (e.key === 'ArrowLeft') j = Math.min(STEPS.length - 1, i + 1);       // RTL: left = next
    else if (e.key === 'ArrowRight') j = Math.max(0, i - 1);
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = STEPS.length - 1;
    if (j !== null) { e.preventDefault(); goStep(STEPS[j]); }
  }

  /* =================== Charts (HTML bars; values labelled, tooltip on hover/focus) =================== */
  function bars(rows, { total, cls = '', label = (r) => ils(r.value) } = {}) {
    const max = Math.max(...rows.map((r) => r.value), 1);
    return `<ul class="ck-bars ${cls}">${rows.map((r) => `
      <li class="ck-bar" tabindex="0" data-tip="${esc(r.name)}: ₪${nf0.format(Math.round(r.value))}${total ? ` (${share(r.value, total)}%)` : ''}">
        <span class="ck-bar-name">${esc(r.name)}</span>
        <span class="ck-bar-track"><span class="ck-bar-fill" style="--w:${((r.value / max) * 100).toFixed(2)}%"></span></span>
        <span class="ck-bar-val">${label(r)}</span>
      </li>`).join('')}</ul>`;
  }

  function pairedBars(rows) {
    const max = Math.max(...rows.flatMap((r) => [r.a, r.b]), 1);
    return `<ul class="ck-legend" aria-hidden="true"><li><i class="s1"></i>היום</li><li><i class="s2"></i>צפי בגיל פרישה</li></ul>
      <ul class="ck-bars ck-bars-pair">${rows.map((r) => `
      <li class="ck-bar" tabindex="0" data-tip="${esc(r.name)}: היום ₪${nf0.format(r.a)}, בגיל פרישה ₪${nf0.format(r.b)}">
        <span class="ck-bar-name">${esc(r.name)}</span>
        <span class="ck-bar-pair">
          <span class="ck-bar-track"><span class="ck-bar-fill s1" style="--w:${((r.a / max) * 100).toFixed(2)}%"></span></span>
          <span class="ck-bar-track"><span class="ck-bar-fill s2" style="--w:${((r.b / max) * 100).toFixed(2)}%"></span></span>
        </span>
        <span class="ck-bar-val ck-bar-val-pair"><span>${ils(r.a)}</span><span>${ils(r.b)}</span></span>
      </li>`).join('')}</ul>`;
  }

  function riskStack(dist) {
    const order = ['נמוך', 'בינוני', 'גבוה', 'לא ידוע'];
    const total = order.reduce((s, k) => s + dist[k], 0);
    const segs = order.filter((k) => dist[k] > 0);
    return `<div class="ck-stack" role="img" aria-label="${segs.map((k) => `סיכון ${k}: ${share(dist[k], total)}%`).join(', ')}">
        ${segs.map((k) => `<span class="ck-seg lvl-${RISK_TONE[k]}" style="flex-grow:${dist[k]}" data-tip="סיכון ${k}: ₪${nf0.format(Math.round(dist[k]))} (${share(dist[k], total)}%)"></span>`).join('')}
      </div>
      <ul class="ck-stack-legend">${segs.map((k) => `<li><i class="lvl-${RISK_TONE[k]}" aria-hidden="true"></i><span>סיכון ${k}</span><b>${n(share(dist[k], total) + '%')}</b><small>${ils(dist[k])}</small></li>`).join('')}</ul>`;
  }

  function initTooltip() {
    const tip = $('#ck-tip');
    const show = (el, x, y) => {
      tip.textContent = el.dataset.tip;
      tip.hidden = false;
      const r = root.getBoundingClientRect(), w = tip.offsetWidth;
      const left = Math.min(Math.max(8, x - r.left - w / 2), r.width - w - 8);
      tip.style.left = left + 'px';
      tip.style.top = (y - r.top - tip.offsetHeight - 12) + 'px';
    };
    root.addEventListener('pointermove', (e) => {
      const el = e.target.closest('[data-tip]');
      if (el) show(el, e.clientX, e.clientY); else tip.hidden = true;
    });
    root.addEventListener('pointerleave', () => { tip.hidden = true; });
    root.addEventListener('focusin', (e) => {
      const el = e.target.closest('[data-tip]');
      if (!el) { tip.hidden = true; return; }
      const b = el.getBoundingClientRect();
      show(el, b.left + b.width / 2, b.top);
    });
    root.addEventListener('focusout', () => { tip.hidden = true; });
  }

  /* =================== 1. Overview =================== */
  function kpi(label, value, note = '', tone = '') {
    return `<div class="ck-kpi${tone ? ' ck-kpi-' + tone : ''}"><span>${label}</span><b>${value}</b>${note ? `<small>${note}</small>` : ''}</div>`;
  }

  function renderOverview() {
    const s = state.analysis.summary, parsed = state.parsed;
    const kpis = [
      kpi('סך החיסכון היום', ils(s.total), `${s.accounts} חשבונות · ${s.providers.length} גופים מנהלים`, 'primary'),
      kpi('מוצרים הוניים', ils(s.capital), 'השתלמות, גמל להשקעה, פוליסות חיסכון'),
      kpi('מוצרים לקצבה', ils(s.annuity), 'פנסיה, קופות גמל, ביטוח מנהלים'),
      s.projected > 0 ? kpi('צבירה צפויה בגיל פרישה', ils(s.projected), 'לפי דיווח הגופים, כולל הפקדות עתידיות') : '',
      s.pension > 0 ? kpi('קצבה חודשית צפויה', ils(s.pension), `בגיל ${s.retirementAge}, לפי דיווח הגופים`) : '',
      s.yearsToRetirement !== null ? kpi('שנים עד הפרישה', n(s.yearsToRetirement), `גיל פרישה ${s.retirementAge}`) : '',
    ].join('');

    const products = s.products.map((p) => ({ name: p.name, value: p.balance }));
    const projected = s.products.filter((p) => p.projected > 0).map((p) => ({ name: p.name, a: p.balance, b: p.projected }));
    const providers = s.providers.slice(0, 8);
    const types = s.trackTypes.slice(0, 8).map((t) => ({ name: t.name.replace('s&p', 'S&P'), value: t.value }));

    $('#ck-panel-overview').innerHTML = `
      <div class="ck-kpis">${kpis}</div>
      <div class="ck-charts">
        <section class="ck-card"><h3>החיסכון לפי מוצר</h3><p class="ck-sub">סכומים בש״ח ושיעור מסך החיסכון</p>
          ${bars(products, { total: s.total, label: (r) => `${ils(r.value)} <small>${n(share(r.value, s.total) + '%')}</small>` })}</section>
        ${projected.length ? `<section class="ck-card"><h3>היום מול גיל פרישה</h3><p class="ck-sub">הצבירה היום והצבירה הצפויה, לפי דיווח הגופים</p>${pairedBars(projected)}</section>` : ''}
        <section class="ck-card"><h3>לפי גוף מנהל</h3><p class="ck-sub">כמה מהחיסכון מנוהל אצל כל גוף</p>
          ${bars(providers, { total: s.total, label: (r) => `${ils(r.value)} <small>${n(share(r.value, s.total) + '%')}</small>` })}</section>
        ${types.length ? `<section class="ck-card"><h3>לפי סוג מסלול השקעה</h3><p class="ck-sub">בכל המוצרים יחד</p>
          ${bars(types, { total: s.total, label: (r) => `${n(share(r.value, s.total) + '%')}` })}</section>` : ''}
      </div>
      <section class="ck-card ck-card-wide"><h3>כל החשבונות</h3><p class="ck-sub">כפי שדווחו במסלקה</p>${accountsTable(parsed.accounts)}</section>
      ${severanceHtml(parsed.severance)}
      ${statusHtml(parsed.status)}
      <div class="ck-panel-foot"><button type="button" class="ck-btn" data-go="risk">המשך: פרופיל הסיכון שלכם ←</button></div>`;
  }

  function accountsTable(accounts) {
    const rows = accounts.filter((a) => a.balance > 0 || A.PRODUCTS[a.code]?.kind === 'risk').sort((a, b) => b.balance - a.balance);
    const fee = (v) => (v ? n(pctTxt(v)) : '—');
    return `<div class="ck-table-wrap"><table class="ck-table">
      <thead><tr><th scope="col">מוצר</th><th scope="col">גוף מנהל</th><th scope="col">תוכנית</th><th scope="col">סטטוס</th><th scope="col">צבירה</th><th scope="col">ד״נ מהפקדה</th><th scope="col">ד״נ מצבירה</th><th scope="col">הפקדה אחרונה</th></tr></thead>
      <tbody>${rows.map((a) => {
        const t = a.tracks[0] || {};
        return `<tr>
          <td data-label="מוצר"><b>${esc(A.PRODUCTS[a.code]?.short || a.product)}</b></td>
          <td data-label="גוף מנהל">${esc(a.provider) || '—'}</td>
          <td data-label="תוכנית">${esc(a.plan) || '—'}${a.employer ? `<small class="ck-muted">מעסיק: ${esc(a.employer)}</small>` : ''}</td>
          <td data-label="סטטוס"><span class="ck-pill ${a.active ? 'is-on' : 'is-off'}">${a.active ? 'פעיל' : 'לא פעיל'}</span></td>
          <td data-label="צבירה">${ils(a.balance)}</td>
          <td data-label="ד״נ מהפקדה">${fee(t.feeDeposit)}</td>
          <td data-label="ד״נ מצבירה">${fee(t.feeBalance)}</td>
          <td data-label="הפקדה אחרונה">${a.lastDeposit ? `${n(esc(a.lastDeposit.display))}<small class="ck-muted">${ils(a.lastDeposit.amount)}</small>` : '—'}</td>
        </tr>`;
      }).join('')}</tbody></table></div>`;
  }

  const SEVERANCE_LABELS = [
    ['currentEmployer', 'פיצויים ממעסיק נוכחי'],
    ['prevCapital', 'ממעסיקים קודמים (הון)'],
    ['annuityPrevEmployers', 'ממעסיקים קודמים (לקצבה)'],
    ['exemptPrevEmployers', 'פטורים ממעסיקים קודמים'],
    ['continuityRights', 'ברצף זכויות'],
    ['continuityAnnuity', 'ברצף קצבה'],
    ['unsettled', 'ללא התחשבנות'],
  ];

  function severanceHtml(list) {
    if (!list.length) return '';
    const cols = SEVERANCE_LABELS.filter(([k]) => list.some((r) => r[k] > 0));
    return `<section class="ck-card ck-card-wide"><h3>יתרות פיצויים</h3><p class="ck-sub">כספי פיצויים שהצטברו בחשבונות, לפי סוג</p>
      <div class="ck-table-wrap"><table class="ck-table"><thead><tr><th scope="col">חשבון</th>${cols.map(([, l]) => `<th scope="col">${l}</th>`).join('')}</tr></thead>
      <tbody>${list.map((r) => `<tr><td data-label="חשבון"><b>${esc(A.PRODUCTS[r.code]?.short || '')}</b> ${n(esc(r.number))}</td>${cols.map(([k, l]) => `<td data-label="${l}">${r[k] > 0 ? ils(r[k]) : '—'}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`;
  }

  function statusHtml(list) {
    const flagged = list.filter((s) => [s.lien, s.garnish, s.loan, s.claim].some((v) => v === '1'));
    if (!flagged.length) {
      return `<p class="ck-ok-line"><span aria-hidden="true">✓</span> לא דווחו שעבודים, עיקולים, הלוואות או תביעות באף חשבון.</p>`;
    }
    const yes = (v) => (v === '1' ? '<span class="ck-pill is-warn">כן</span>' : v === '2' ? 'לא' : '—');
    return `<section class="ck-card ck-card-wide"><h3>שעבודים, עיקולים, הלוואות ותביעות</h3>
      <div class="ck-table-wrap"><table class="ck-table"><thead><tr><th scope="col">חשבון</th><th scope="col">שעבוד</th><th scope="col">עיקול</th><th scope="col">הלוואה</th><th scope="col">תביעה</th></tr></thead>
      <tbody>${flagged.map((s) => `<tr><td data-label="חשבון"><b>${esc(A.PRODUCTS[s.code]?.short || '')}</b> · ${esc(s.provider)} ${n(esc(s.number))}</td><td data-label="שעבוד">${yes(s.lien)}</td><td data-label="עיקול">${yes(s.garnish)}</td><td data-label="הלוואה">${yes(s.loan)}</td><td data-label="תביעה">${yes(s.claim)}</td></tr>`).join('')}</tbody></table></div></section>`;
  }

  /* =================== 2. Risk profile =================== */
  const LEVEL_HINT = {
    'נמוך': 'שמירה על הכסף קודמת לתשואה',
    'בינוני': 'איזון בין תשואה לתנודתיות',
    'גבוה': 'תשואה לטווח ארוך, גם עם תנודות',
  };

  function renderRisk() {
    const r = state.risk;
    const res = r ? window.KlaroRiskQuiz.RESULTS[r.level] : null;
    $('#ck-panel-risk').innerHTML = `
      <div class="ck-risk">
        <section class="ck-card ck-risk-pick">
          <h3>מה רמת הסיכון שמתאימה לכם?</h3>
          <p class="ck-sub">בחרו ישירות, או ענו על שאלון קצר של 6 שאלות. נשתמש בבחירה כדי לבדוק את המסלולים שלכם.</p>
          <div class="ck-levels" role="radiogroup" aria-label="בחירת רמת סיכון">
            ${['נמוך', 'בינוני', 'גבוה'].map((l) => `
              <button type="button" role="radio" class="ck-level lvl-${RISK_TONE[l]}" data-level="${l}" aria-checked="${r && r.level === l ? 'true' : 'false'}" tabindex="${(r ? r.level === l : l === 'נמוך') ? 0 : -1}">
                <i aria-hidden="true"></i><b>סיכון ${l}</b><small>${LEVEL_HINT[l]}</small>
              </button>`).join('')}
          </div>
          <div class="ck-or"><span>או</span></div>
          <div id="ck-quiz-host">${state.quiz ? '' : `<button type="button" class="ck-btn ck-btn-ghost" id="ck-quiz-start">מילוי שאלון סיכון (כדקה)</button>`}</div>
        </section>
        <section class="ck-card ck-risk-result${r ? ' has-result lvl-' + RISK_TONE[r.level] : ''}" aria-live="polite">
          ${r ? `
            <p class="ck-eyebrow">${r.source === 'quiz' ? `לפי השאלון · ציון ${n(r.score)} מתוך 18` : 'בחירה ידנית'}</p>
            <h3>סיכון ${r.level}: ${res.title}</h3>
            <p>${res.text}</p>
            <p class="ck-muted">זו הערכה כללית ואינה ייעוץ השקעות. את ההחלטה כדאי לקבל עם בעל רישיון.</p>
            <button type="button" class="ck-btn" data-go="tracks">לבדיקת המסלולים שלכם ←</button>` : `
            <p class="ck-eyebrow">עדיין לא נבחרה רמת סיכון</p>
            <h3>למה זה חשוב?</h3>
            <p>מסלול שמתאים לכם צריך להתאים לגיל, לטווח ההשקעה ולתחושה שלכם מול ירידות. בלי רמת סיכון נציג את ניתוח דמי הניהול והתשואות, אבל לא את בדיקת ההתאמה.</p>
            <button type="button" class="ck-btn ck-btn-ghost" data-go="tracks">דלגו לניתוח המסלולים ←</button>`}
        </section>
      </div>`;
  }

  function setRisk(level, source, score = null) {
    state.risk = { level, source, score };
    if (state.quiz) { state.quiz.destroy(); state.quiz = null; }
    analyse();
    renderRisk();
    renderTracks();
    renderGaps();
    $('.ck-risk-result h3', root)?.setAttribute('tabindex', '-1');
    $('.ck-risk-result h3', root)?.focus();
  }

  function startQuiz() {
    const host = $('#ck-quiz-host');
    state.quiz = window.KlaroRiskQuiz.mount(host, {
      onDone: ({ level, score }) => setRisk(level, 'quiz', score),
      onCancel: () => { state.quiz.destroy(); state.quiz = null; renderRisk(); $('#ck-quiz-start')?.focus(); },
    });
  }

  function onLevelKey(e) {
    const btn = e.target.closest('.ck-level');
    if (!btn || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const all = $$('.ck-level', root), i = all.indexOf(btn);
    const d = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? 1 : -1;
    const next = all[(i + d + all.length) % all.length];
    next.focus();
  }

  /* =================== 3. Tracks =================== */
  function badge(tone, text) {
    return `<span class="ck-badge tone-${tone}"><i aria-hidden="true">${TONE_ICON[tone] || '•'}</i>${text}</span>`;
  }

  function trackCard(t, total) {
    const typeLabel = t.type.replace('s&p', 'S&P');
    const riskCell = `
      <section class="ck-cell">
        <h5>רמת סיכון</h5>
        <p class="ck-risk-level lvl-${RISK_TONE[t.risk || 'לא ידוע']}"><i aria-hidden="true"></i>${t.risk ? 'סיכון ' + t.risk : 'לא ידוע'}</p>
        ${t.match ? badge(t.match.tone, t.match.label) : state.risk ? '' : `<button type="button" class="ck-link" data-go="risk">בחרו פרופיל סיכון לבדיקת התאמה</button>`}
        <small class="ck-muted">${t.riskSource === 'sd' ? `לפי סטיית התקן של המסלול (${n(nf2.format(t.sd))}) מול מסלולי ${esc(t.product)}` : t.riskSource === 'type' ? 'לפי סוג המסלול' : t.code === '2_1' ? 'קרן ותיקה: לא נבדקת' : ''}</small>
      </section>`;

    let feeCell = '';
    if (t.fees) {
      const f = t.fees;
      const row = (label, c, b) => `<tr><th scope="row">${label}</th><td>${n(pctTxt(c))}</td><td>${b === null || b === undefined ? '<span class="ck-muted">אין נתון</span>' : n(pctTxt(b))}</td></tr>`;
      feeCell = `
      <section class="ck-cell">
        <h5>דמי ניהול</h5>
        <table class="ck-mini"><thead><tr><th></th><th scope="col">שלכם</th><th scope="col">${f.benchLabel}</th></tr></thead>
          <tbody>${row('מהפקדה', f.deposit, f.benchDeposit)}${row('מהצבירה', f.balance, f.benchBalance)}</tbody></table>
        ${badge(f.verdict.tone, f.verdict.label + (f.verdict.diffPct !== undefined && f.verdict.tone !== 'ok' ? ` · ${n((f.verdict.diffPct > 0 ? '+' : '') + Math.round(f.verdict.diffPct) + '%')}` : ''))}
        ${f.excessYearly > 0 ? `<small class="ck-muted">כ-${ils(f.excessYearly)} בשנה מעל ${f.benchLabel === 'ממוצע השוק' ? 'הממוצע' : 'הבנצ׳מרק'}</small>` : ''}
      </section>`;
    }

    let retCell = '';
    if (t.returns) {
      const has = t.returns.some((r) => r.client !== null);
      retCell = `
      <section class="ck-cell ck-cell-wide">
        <h5>תשואה מול מסלולי ${esc(typeLabel)} ב${esc(t.product)}</h5>
        ${has ? `<table class="ck-mini ck-mini-ret"><thead><tr><th></th><th scope="col">שלכם</th><th scope="col">ממוצע</th><th scope="col">הערכה</th></tr></thead>
          <tbody>${t.returns.map((r) => `<tr><th scope="row">${PERIOD_LABEL[r.period]}</th><td>${n(pctTxt(r.client, true))}</td><td>${n(pctTxt(r.avg, true))}</td><td>${r.cmp.noData ? '<span class="ck-muted">—</span>' : badge(r.cmp.tone, r.cmp.label)}</td></tr>`).join('')}</tbody></table>
          ${t.ranking && t.ranking.rank ? `<p class="ck-rank">מקום <b>${n(t.ranking.rank)}</b> מתוך ${n(t.ranking.of)} בתשואה ל-12 חודשים</p>` : ''}
          ${t.ranking && t.ranking.top.length ? `<details class="ck-top3"><summary>3 המובילים בקטגוריה</summary><ol>${t.ranking.top.map((x) => `<li${t.fund && x.id === t.fund.id ? ' class="is-you"' : ''}><span>${esc(x.name)}</span>${n(pctTxt(x.y12, true))}</li>`).join('')}</ol></details>` : ''}`
        : `<p class="ck-muted">${t.special ? 'קופה ייעודית למגזר או למעסיק: אין לה מקבילה בנתוני השוק.' : 'המסלול לא נמצא בנתונים הציבוריים (למשל מסלול סגור או ניהול אישי), ולכן אין השוואת תשואות.'}</p>`}
      </section>`;
    } else if (!t.benchmarked) {
      retCell = `<section class="ck-cell ck-cell-wide"><h5>השוואה לשוק</h5><p class="ck-muted">${state.marketError ? 'נתוני השוק לא נטענו כרגע. נסו לרענן מאוחר יותר.' : t.kind === 'risk' ? 'ביטוח בלבד, ללא רכיב חיסכון להשוואה.' : t.code === '2_1' ? 'קרנות ותיקות אינן מתפרסמות להשוואה.' : 'אין נתוני שוק להשוואה.'}</p></section>`;
    }

    return `<article class="ck-track">
      <header class="ck-track-head">
        <span class="ck-chip">${esc(t.product)}</span>
        <div class="ck-track-title"><h4>${esc(t.trackName || typeLabel)}</h4><p>${esc(t.provider)}${t.plan ? ' · ' + esc(t.plan) : ''}${t.active ? '' : ' · <span class="ck-pill is-off">לא פעיל</span>'}</p></div>
        <div class="ck-track-amt">${ils(t.amount)}<small>${n(share(t.amount, total) + '%')} מהחיסכון</small></div>
      </header>
      <div class="ck-track-grid">${riskCell}${feeCell}${retCell}</div>
    </article>`;
  }

  function renderTracks() {
    const host = $('#ck-panel-tracks');
    if (!host || !state.analysis) return;
    const a = state.analysis;
    const loading = !state.market && !state.marketError;
    host.innerHTML = `
      ${loading ? `<p class="ck-status is-busy"><span class="ck-spin" aria-hidden="true"></span><span>טוען את נתוני השוק להשוואה…</span></p>` : ''}
      ${state.marketError ? `<div class="ck-notice" role="note"><span class="ck-notice-ic" aria-hidden="true">!</span><div><b>נתוני השוק לא נטענו</b><p>מוצגת רק הערכת סיכון לפי סוג המסלול. נסו לרענן את הדף מאוחר יותר.</p></div></div>` : ''}
      <section class="ck-card ck-card-wide">
        <div class="ck-card-head"><div><h3>פיזור החיסכון לפי רמת סיכון</h3><p class="ck-sub">כל המסלולים יחד${state.risk ? `, מול הפרופיל שבחרתם: <b>סיכון ${state.risk.level}</b>` : ''}</p></div>
        ${state.risk ? '' : '<button type="button" class="ck-btn ck-btn-sm ck-btn-ghost" data-go="risk">בחירת פרופיל סיכון</button>'}</div>
        ${riskStack(a.riskDistribution)}
      </section>
      <h3 class="ck-h3">המסלולים שלכם <small>${n(a.tracks.length)} מסלולים, מהגדול לקטן</small></h3>
      <div class="ck-tracks">${a.tracks.map((t) => trackCard(t, a.summary.total)).join('')}</div>
      <p class="ck-foot-note">${state.market ? `נתוני השוק: גמל-נט, פנסיה-נט וביטוח-נט, רשות שוק ההון, נכון ל${HEB_MONTHS[(state.market.asOf % 100) - 1] || ''} ${Math.floor(state.market.asOf / 100) || ''}. ` : ''}הממוצע מחושב ממסלולים מאותו סוג באותו מוצר, הפתוחים לכלל הציבור. לקרנות פנסיה חדשות לא מתפרסמים דמי ניהול, ולכן ההשוואה היא לבנצ׳מרק מקובל (${n('1.6%')} מהפקדה, ${n('0.16%')} מהצבירה). תשואות עבר אינן מבטיחות תשואות בעתיד.</p>
      <div class="ck-panel-foot"><button type="button" class="ck-btn" data-go="gaps">לסיכום הפערים וההמלצות ←</button></div>`;
  }

  /* =================== 4. Gaps =================== */
  function gapItem(t, text, tone) {
    return `<li class="ck-gap tone-${tone}"><i aria-hidden="true">${TONE_ICON[tone]}</i><div><b>${esc(t.trackName || t.type)}</b><small>${esc(t.product)} · ${esc(t.provider)} · ${ils(t.amount)}</small><p>${text}</p></div></li>`;
  }

  function renderGaps() {
    const host = $('#ck-panel-gaps');
    if (!host || !state.analysis) return;
    const g = state.analysis.gaps, s = state.analysis.summary;
    const loading = !state.market && !state.marketError;
    const groups = [];
    if (g.risk.length) groups.push(`<section class="ck-card"><h3>התאמה לפרופיל הסיכון</h3><ul class="ck-gaps">${g.risk.map((t) => gapItem(t, `המסלול ברמת סיכון ${t.risk}, והפרופיל שלכם ${state.risk.level}. ${t.match.label}.`, t.match.tone)).join('')}</ul></section>`);
    if (g.fees.length) groups.push(`<section class="ck-card"><h3>דמי ניהול</h3><ul class="ck-gaps">${g.fees.map((t) => gapItem(t, `דמי ניהול ${t.fees.verdict.label}: ${n((Math.round(t.fees.verdict.diffPct) > 0 ? '+' : '') + Math.round(t.fees.verdict.diffPct) + '%')} ביחס ל${t.fees.benchLabel === 'ממוצע השוק' ? 'ממוצע' : 'בנצ׳מרק'}.${t.fees.excessYearly > 0 ? ` כ-${ils(t.fees.excessYearly)} בשנה.` : ''} אפשר לבקש הפחתה או לעבור.`, t.fees.verdict.tone)).join('')}</ul></section>`);
    if (g.returns.length) groups.push(`<section class="ck-card"><h3>תשואות</h3><ul class="ck-gaps">${g.returns.map((t) => { const r = t.returns[1]; return gapItem(t, `תשואה ל-12 חודשים ${n(pctTxt(r.client, true))} מול ממוצע ${n(pctTxt(r.avg, true))} במסלולים דומים: ${r.cmp.label}.${t.ranking && t.ranking.rank ? ` מקום ${n(t.ranking.rank)} מתוך ${n(t.ranking.of)}.` : ''}`, r.cmp.tone); }).join('')}</ul></section>`);
    if (g.notes.length) groups.push(`<section class="ck-card"><h3>נקודות נוספות</h3><ul class="ck-gaps">${g.notes.map((x) => `<li class="ck-gap tone-${x.tone}"><i aria-hidden="true">${TONE_ICON[x.tone]}</i><div><b>${esc(x.title)}</b><p>${esc(x.text)}</p></div></li>`).join('')}</ul></section>`);

    const headline = g.feeExcess > 0
      ? `<div class="ck-hero-num"><span>פוטנציאל חיסכון בדמי ניהול</span><b>${ils(g.feeExcess)}</b><small>בשנה, בערך. הערכה של דמי הניהול שמעל ממוצע השוק, לפי הצבירה וההפקדות הנוכחיות.</small></div>`
      : '';

    host.innerHTML = `
      ${loading ? `<p class="ck-status is-busy"><span class="ck-spin" aria-hidden="true"></span><span>טוען את נתוני השוק…</span></p>` : ''}
      <div class="ck-gaps-top">
        <div class="ck-gaps-score ${g.count ? 'has-gaps' : 'no-gaps'}">
          <b>${n(g.count)}</b><span>${g.count === 1 ? 'נקודה לבדיקה' : 'נקודות לבדיקה'}</span>
          <small>${g.count ? 'מתוך הבדיקות: התאמת סיכון, דמי ניהול, תשואות, ריכוזיות וחשבונות לא פעילים' : 'לא מצאנו פערים מהותיים. כדאי לחזור על הבדיקה פעם בשנה.'}</small>
        </div>
        ${headline}
      </div>
      ${!state.risk ? `<p class="ck-note-line">בדיקת התאמת הסיכון לא בוצעה. <button type="button" class="ck-link" data-go="risk">בחרו פרופיל סיכון</button></p>` : ''}
      <div class="ck-gap-groups">${groups.join('')}</div>
      <section class="ck-lead">
        <div><h3>רוצים שנעבור על הממצאים יחד?</h3>
          <p>נבדוק איתכם את המסלולים, דמי הניהול והאפשרויות לשיפור. שיחה אישית, בלי עלות ובלי התחייבות.</p></div>
        <button type="button" class="ck-btn ck-btn-gold" id="ck-lead">לתיאום שיחת ייעוץ ←</button>
      </section>
      <p class="ck-foot-note">הניתוח מבוסס על הנתונים שבקבצים ועל נתונים ציבוריים, והוא אינו מהווה ייעוץ השקעות או ייעוץ פנסיוני ואינו תחליף לייעוץ אישי בהתאם לצרכים שלכם. סך החיסכון: ₪${nf0.format(Math.round(s.total))}.</p>`;
  }

  function openLead() {
    const s = state.analysis.summary, g = state.analysis.gaps;
    const round = (v) => '₪' + nf0.format(Math.round(v / 10000) * 10000);
    const lines = [
      'ביצעתי ניתוח מסלקה באתר ואשמח לעבור על הממצאים.',
      `סך החיסכון: כ-${round(s.total)} ב-${s.accounts} חשבונות.`,
      state.risk ? `פרופיל סיכון: ${state.risk.level}.` : '',
      g.count ? `נקודות לבדיקה: ${[g.fees.length && `דמי ניהול (${g.fees.length})`, g.returns.length && `תשואות (${g.returns.length})`, g.risk.length && `התאמת סיכון (${g.risk.length})`, g.notes.length && `נוספות (${g.notes.length})`].filter(Boolean).join(', ')}.` : '',
    ].filter(Boolean);
    window.KlaroContact?.prefill({ topic: 'ניתוח תיק פנסיוני (מסלקה)', message: lines.join('\n') });
  }

  /* =================== Delete =================== */
  function clearAll(confirmFirst = true) {
    if (confirmFirst && !window.confirm('למחוק את כל הנתונים מהמסך? הקבצים במחשב שלכם לא יימחקו.')) return;
    if (state.quiz) state.quiz.destroy();
    Object.assign(state, { files: [], parsed: null, demo: false, risk: null, analysis: null, step: 'overview', quiz: null });
    $('#ck-input').value = '';
    STEPS.forEach((s) => { $('#ck-panel-' + s).innerHTML = ''; });
    $('#ck-person').innerHTML = ''; $('#ck-notice').innerHTML = ''; $('#ck-problems').innerHTML = '';
    $('#ck-results').hidden = true;
    $('#ck-upload').hidden = false;
    root.classList.remove('has-results');
    renderFileList();
    setStatus('הנתונים נמחקו מהמסך.', 'ok');
    $('#ck-drop').focus();
  }

  /* =================== Wiring =================== */
  function init() {
    root = $('#checkup');
    A = window.KlaroMislaka; P = window.MislakaParser;
    if (!root || !A || !P) return;

    const input = $('#ck-input'), drop = $('#ck-drop');
    $('#ck-pick').addEventListener('click', () => input.click());
    drop.addEventListener('keydown', (e) => { if (e.target === drop && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); input.click(); } });
    input.addEventListener('change', () => { addFiles(input.files); input.value = ''; });
    ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('is-over'); }));
    ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('is-over'); }));
    drop.addEventListener('drop', (e) => { if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files); });
    $('#ck-files').addEventListener('click', (e) => {
      const b = e.target.closest('[data-remove]');
      if (!b) return;
      state.files.splice(Number(b.dataset.remove), 1);
      renderFileList();
      (($('#ck-files [data-remove]')) || $('#ck-pick')).focus();
    });
    $('#ck-run').addEventListener('click', () => run(false));
    $('#ck-demo').addEventListener('click', () => run(true));
    $('#ck-clear').addEventListener('click', () => clearAll(true));
    $('#ck-print').addEventListener('click', () => window.print());

    const steps = $('#ck-steps');
    steps.addEventListener('click', (e) => { const b = e.target.closest('.ck-step'); if (b) goStep(b.dataset.step); });
    steps.addEventListener('keydown', onStepKey);

    // delegated actions inside the results
    $('#ck-results').addEventListener('click', (e) => {
      const go = e.target.closest('[data-go]');
      if (go) { goStep(go.dataset.go); return; }
      const lvl = e.target.closest('.ck-level');
      if (lvl) { setRisk(lvl.dataset.level, 'manual'); return; }
      if (e.target.closest('#ck-quiz-start')) { startQuiz(); return; }
      if (e.target.closest('#ck-lead')) openLead();
    });
    $('#ck-results').addEventListener('keydown', onLevelKey);
    initTooltip();
    renderFileList();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
