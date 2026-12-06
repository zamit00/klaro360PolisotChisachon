/* Klaro360 — marketing landing page: company logo strip and live figures from the data. */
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

  function renderLogos(K, companies) {
    const list = document.getElementById('home-logos');
    if (!list) return;
    list.innerHTML = companies.map((c) => {
      const file = K.logoFile(c);
      return `<li class="home-logo">${file
        ? `<img src="assets/logos/${file}-logo.png" alt="${K.esc(c)}" loading="lazy">`
        : `<span class="home-logo-text">${K.esc(c)}</span>`}</li>`;
    }).join('');
  }

  function init() {
    const K = window.Klaro;
    if (!K || !document.getElementById('home-logos')) return;
    const companies = companiesByAum(K.funds);
    const n = K.funds.length;
    const floorHundred = Math.floor(n / 100) * 100;
    setAll('.js-co-count', String(companies.length));
    // "More than 100" style wording, rounded down so it is always true.
    setAll('.js-fund-count', floorHundred >= 100 ? `למעלה מ-${floorHundred}` : String(n));
    setAll('.js-fund-num', String(n));
    setAll('.js-track-count', String(new Set(K.funds.map((f) => f.track)).size));
    if (K.asOf) setAll('.js-asof', `, נכונים ל${MONTHS[(K.asOf % 100) - 1]} ${Math.floor(K.asOf / 100)}`);
    renderLogos(K, companies);
  }

  document.addEventListener('klaro:data', init);
})();
