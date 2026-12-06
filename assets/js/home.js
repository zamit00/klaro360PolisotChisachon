/* Klaro360 — marketing landing page: moving logo ribbon of every investment body and live figures from the data. */
(function () {
  'use strict';

  const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  const setAll = (sel, text) => document.querySelectorAll(sel).forEach((el) => { el.textContent = text; });

  /** Companies ordered by total assets under management (largest first). */
  function companiesByAum(funds) {
    const aum = new Map();
    funds.forEach((f) => aum.set(f.company, (aum.get(f.company) || 0) + (f.aum || 0)));
    return [...aum.keys()].sort((a, b) => aum.get(b) - aum.get(a));
  }

  /** Investment houses that manage tracks for insurers (matched by name in the fund names). */
  const MANAGERS = [
    { name: 'ילין לפידות', file: 'yalin' },
    { name: 'אלטשולר שחם', file: 'altshuler' },
    { name: 'מיטב', file: 'meitav' },
    { name: 'מור', file: 'mor', match: /מור[\s-]+בית השקעות|- מור |מור בית/ },
    { name: 'אנליסט', file: 'analist' },
  ];
  const managersIn = (funds) => MANAGERS.filter((m) => funds.some((f) => (m.match ? m.match.test(f.name) : f.name.includes(m.name))));

  const logoItem = (K, name, file, hidden) => `<li class="home-logo"${hidden ? ' aria-hidden="true"' : ''}>${file
    ? `<img src="assets/logos/${file}-logo.png" alt="${hidden ? '' : K.esc(name)}" decoding="async">`
    : `<span class="home-logo-text">${K.esc(name)}</span>`}</li>`;

  /** Endless ribbon: the list is rendered twice and slides by exactly one copy, so the loop is seamless. */
  function renderLogos(K, bodies) {
    const track = document.getElementById('home-logos');
    if (!track) return;
    const once = (hidden) => bodies.map((b) => logoItem(K, b.name, b.file, hidden)).join('');
    track.innerHTML = once(false) + once(true);
    track.style.setProperty('--marquee-duration', `${Math.max(20, bodies.length * 3.2)}s`);
  }

  function init() {
    const K = window.Klaro;
    if (!K || !document.getElementById('home-logos')) return;
    const companies = companiesByAum(K.funds);
    const n = K.funds.length;
    const floorHundred = Math.floor(n / 100) * 100;
    const managers = managersIn(K.funds);
    setAll('.js-co-count', String(companies.length));
    setAll('.js-body-count', String(companies.length + managers.length));
    // "More than 100" style wording, rounded down so it is always true.
    setAll('.js-fund-count', floorHundred >= 100 ? `למעלה מ-${floorHundred}` : String(n));
    setAll('.js-fund-num', String(n));
    setAll('.js-track-count', String(new Set(K.funds.map((f) => f.track)).size));
    if (K.asOf) setAll('.js-asof', `, נכונים ל${MONTHS[(K.asOf % 100) - 1]} ${Math.floor(K.asOf / 100)}`);
    renderLogos(K, [
      ...companies.map((c) => ({ name: c, file: K.logoFile(c) })),
      ...managers.map((m) => ({ name: m.name, file: m.file })),
    ]);
  }

  document.addEventListener('klaro:data', init);
})();
