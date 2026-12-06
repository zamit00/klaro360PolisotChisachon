/* Klaro360 — accessibility toolbar (self-hosted, no third-party scripts).
   Settings persist in localStorage and are applied as classes on <html>. */
(function () {
  'use strict';

  const STORE_KEY = 'klaro-a11y';
  const FONT_STEPS = [100, 112.5, 125, 150];

  const TOGGLES = [
    { key: 'contrast', label: 'ניגודיות גבוהה', icon: '<circle cx="12" cy="12" r="8"/><path d="M12 4v16a8 8 0 000-16z" fill="currentColor"/>' },
    { key: 'invert', label: 'ניגודיות הפוכה', icon: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 20L20 4"/>' },
    { key: 'grayscale', label: 'גווני אפור', icon: '<circle cx="12" cy="12" r="8"/><path d="M12 4v16"/>' },
    { key: 'links', label: 'הדגשת קישורים', icon: '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>' },
    { key: 'headings', label: 'הדגשת כותרות', icon: '<path d="M6 5v14M18 5v14M6 12h12"/>' },
    { key: 'readable', label: 'גופן קריא', icon: '<path d="M5 19L11 5h2l6 14M8 14h8"/>' },
    { key: 'spacing', label: 'ריווח טקסט', icon: '<path d="M4 6h16M4 12h16M4 18h16"/>' },
    { key: 'cursor', label: 'סמן גדול', icon: '<path d="M6 3l12 9-5 1 3 6-2 1-3-6-4 4z"/>' },
    { key: 'noMotion', label: 'עצירת אנימציות', icon: '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>' },
    { key: 'focus', label: 'הדגשת פוקוס', icon: '<path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/>' },
  ];

  const defaults = () => ({ font: 0, ...Object.fromEntries(TOGGLES.map((t) => [t.key, false])) });

  function load() {
    try { return { ...defaults(), ...JSON.parse(localStorage.getItem(STORE_KEY) || '{}') }; }
    catch { return defaults(); }
  }
  function save(s) { try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch { /* private mode */ } }

  let state = load();

  function apply() {
    const root = document.documentElement;
    root.style.fontSize = FONT_STEPS[state.font] === 100 ? '' : FONT_STEPS[state.font] + '%';
    TOGGLES.forEach((t) => root.classList.toggle('a11y-' + t.key, !!state[t.key]));
    // contrast and invert are mutually exclusive
    if (state.contrast && state.invert) root.classList.remove('a11y-invert');
  }
  apply(); // as early as possible to avoid a flash

  const svg = (inner) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;

  function build() {
    const wrap = document.createElement('div');
    wrap.className = 'a11y';
    wrap.innerHTML = `
      <button type="button" class="a11y-fab" aria-haspopup="dialog" aria-expanded="false" aria-controls="a11y-panel" aria-label="תפריט נגישות">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="4.5" r="2" fill="currentColor"/><path d="M5 8.5l7 1.5 7-1.5M12 10v4.5m0 0l-3.5 6M12 14.5l3.5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <div class="a11y-panel" id="a11y-panel" role="dialog" aria-modal="false" aria-labelledby="a11y-title" hidden>
        <div class="a11y-head">
          <h2 id="a11y-title">התאמות נגישות</h2>
          <button type="button" class="a11y-close" aria-label="סגירת תפריט הנגישות">×</button>
        </div>
        <div class="a11y-font" role="group" aria-label="גודל טקסט">
          <span>גודל טקסט</span>
          <div class="a11y-font-ctrl">
            <button type="button" data-font="-1" aria-label="הקטנת טקסט">א-</button>
            <output aria-live="polite"></output>
            <button type="button" data-font="1" aria-label="הגדלת טקסט">א+</button>
          </div>
        </div>
        <div class="a11y-grid">
          ${TOGGLES.map((t) => `<button type="button" class="a11y-opt" data-key="${t.key}" aria-pressed="false">${svg(t.icon)}<span>${t.label}</span></button>`).join('')}
        </div>
        <div class="a11y-foot">
          <button type="button" class="a11y-reset">איפוס הגדרות</button>
          <a href="#" class="a11y-statement-link">הצהרת נגישות</a>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    return wrap;
  }

  function sync(wrap) {
    wrap.querySelectorAll('.a11y-opt').forEach((b) => {
      const on = !!state[b.dataset.key];
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('is-on', on);
    });
    wrap.querySelector('.a11y-font output').textContent = FONT_STEPS[state.font] + '%';
    wrap.querySelector('[data-font="-1"]').disabled = state.font === 0;
    wrap.querySelector('[data-font="1"]').disabled = state.font === FONT_STEPS.length - 1;
    wrap.querySelector('.a11y-fab').classList.toggle('is-active', JSON.stringify(state) !== JSON.stringify(defaults()));
  }

  function init() {
    const wrap = build();
    const fab = wrap.querySelector('.a11y-fab');
    const panel = wrap.querySelector('.a11y-panel');

    const open = () => { panel.hidden = false; fab.setAttribute('aria-expanded', 'true'); panel.querySelector('.a11y-close').focus(); document.addEventListener('keydown', onKey); document.addEventListener('click', onOutside, true); };
    const close = (refocus = true) => { panel.hidden = true; fab.setAttribute('aria-expanded', 'false'); document.removeEventListener('keydown', onKey); document.removeEventListener('click', onOutside, true); if (refocus) fab.focus(); };
    function onKey(e) { if (e.key === 'Escape') close(); }
    function onOutside(e) { if (!wrap.contains(e.target)) close(false); }

    fab.addEventListener('click', () => (panel.hidden ? open() : close()));
    panel.addEventListener('click', (e) => {
      const opt = e.target.closest('.a11y-opt');
      const font = e.target.closest('[data-font]');
      if (opt) {
        const k = opt.dataset.key;
        state[k] = !state[k];
        if (k === 'contrast' && state.contrast) state.invert = false;
        if (k === 'invert' && state.invert) state.contrast = false;
      } else if (font) {
        state.font = Math.max(0, Math.min(FONT_STEPS.length - 1, state.font + Number(font.dataset.font)));
      } else if (e.target.closest('.a11y-reset')) {
        state = defaults();
      } else if (e.target.closest('.a11y-close')) {
        close(); return;
      } else if (e.target.closest('.a11y-statement-link')) {
        e.preventDefault(); close(false); openStatement(); return;
      } else return;
      save(state); apply(); sync(wrap);
    });
    sync(wrap);

    document.querySelectorAll('[data-open-statement]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); openStatement(); }));
  }

  /* ---------- Accessibility statement (native <dialog>) ---------- */
  function openStatement() {
    const dlg = document.getElementById('a11y-statement');
    if (!dlg) return;
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    dlg.querySelector('.a11y-close')?.focus();
  }
  document.addEventListener('click', (e) => {
    const dlg = document.getElementById('a11y-statement');
    if (!dlg || !dlg.open) return;
    if (e.target.closest('[data-close-statement]') || e.target === dlg) dlg.close();
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
