/* Klaro360 — returns calculator for Hachshara savings-policy tracks.
   1 year: compounds the fund's actual monthly returns.
   3 / 5 years: spreads the published cumulative return evenly as a constant monthly rate. */
(function () {
  'use strict';

  const COMPANY = 'הכשרה';
  const MAX_LUMP = 50000000;
  const MAX_MONTHLY = 1000000;
  const MANAGERS = ['אלטשולר שחם', 'אנליסט', 'ילין לפידות', 'מיטב', 'מור'];
  const MONTHS_SHORT = ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'];
  const MONTHS_FULL = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  const PERIOD_KEY = { 12: 'y12', 36: 'y36', 60: 'y60' };
  const PERIOD_LABEL = { 12: 'שנה', 36: '3 שנים', 60: '5 שנים' };
  const PERIOD_FOR = { 12: 'לשנה', 36: 'ל-3 שנים', 60: 'ל-5 שנים' };
  const PREFERRED_TRACK = 'כללי';

  const $ = (s, c = document) => c.querySelector(s);
  let K, funds = [], byTrack = new Map();
  const st = { lump: 100000, monthly: 1000, track: '', fundId: '', period: 12, sim: null, shownFv: 0, geo: null, hover: -1 };

  /* ---------- formatting ---------- */
  const nf0 = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
  const nf2 = new Intl.NumberFormat('he-IL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = (v) => (v < 0 ? '-' : '') + '₪' + nf0.format(Math.round(Math.abs(v)));
  const signedMoney = (v) => (v >= 0 ? '+' : '') + money(v);
  const pct = (v) => (v > 0 ? '+' : '') + nf2.format(v) + '%';
  const axisMoney = (v) => {
    const a = Math.abs(v);
    if (a >= 1e6) return '₪' + (v / 1e6).toLocaleString('he-IL', { maximumFractionDigits: a >= 1e7 ? 0 : 2 }) + 'M';
    if (a >= 1e3) return '₪' + (v / 1e3).toLocaleString('he-IL', { maximumFractionDigits: a >= 1e5 ? 0 : 1 }) + 'K';
    return '₪' + Math.round(v);
  };
  const ltr = (s) => `<bdi dir="ltr">${s}</bdi>`;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const parseMoney = (s) => { const n = parseInt(String(s).replace(/[^\d]/g, ''), 10); return Number.isFinite(n) ? n : 0; };
  const ymAdd = (ym, delta) => { let y = Math.floor(ym / 100), m = (ym % 100) - 1 + delta; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y * 100 + m + 1; };
  const ymShort = (ym) => `${MONTHS_SHORT[(ym % 100) - 1]} ${String(Math.floor(ym / 100)).slice(2)}`;
  const ymFull = (ym) => `${MONTHS_FULL[(ym % 100) - 1]} ${Math.floor(ym / 100)}`;
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('a11y-noMotion');

  const managerOf = (f) => { const m = MANAGERS.find((x) => f.name.includes(x)); return m ? `בניהול ${m}` : 'ניהול הכשרה'; };
  const ret = (f, p = st.period) => f[PERIOD_KEY[p]];
  const hasPeriod = (f, p = st.period) => ret(f, p) !== null && ret(f, p) !== undefined;
  const currentFund = () => funds.find((x) => x.id === st.fundId);

  /* ---------- simulation ---------- */
  function simulate(f, months, lump, monthly) {
    const R = ret(f, months);
    if (R === null || R === undefined) return null;
    const actual = months === 12 && f.monthly.length >= 12;
    const rates = actual
      ? f.monthly.slice(-12).map((m) => m.val / 100) // actual monthly returns, chronological
      : new Array(months).fill(Math.pow(1 + R / 100, 1 / months) - 1);
    const startYm = ymAdd(K.asOf, -(months - 1)); // first month of the period
    let value = lump, deposits = lump;
    const points = [{ i: 0, ym: ymAdd(startYm, -1), value, deposits, rate: null }];
    rates.forEach((r, i) => {
      value += monthly; deposits += monthly;   // deposit at the start of the month
      value *= 1 + r;                           // grow through the month
      points.push({ i: i + 1, ym: ymAdd(startYm, i), value, deposits, rate: r * 100 });
    });
    return { fv: value, deposits, profit: value - deposits, roi: deposits ? (value - deposits) / deposits * 100 : 0, trackReturn: R, points, months, actual };
  }

  /* ---------- chart: scale helpers ---------- */
  function niceStep(span, count) {
    const raw = span / Math.max(1, count);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / mag;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  }
  function niceDomain(lo, hi, count) {
    if (hi <= lo) hi = lo + 1;
    const step = niceStep(hi - lo, count);
    const min = Math.floor(lo / step) * step, max = Math.ceil(hi / step) * step;
    const ticks = [];
    for (let v = min; v <= max + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
    return { min, max, ticks };
  }
  // Monotone cubic interpolation (Fritsch–Carlson): smooth, never overshoots the data.
  function monotonePath(xs, ys) {
    const n = xs.length;
    if (n < 3) return linePath(xs, ys);
    const dx = [], m = [], t = new Array(n);
    for (let i = 0; i < n - 1; i++) { dx[i] = xs[i + 1] - xs[i]; m[i] = (ys[i + 1] - ys[i]) / dx[i]; }
    t[0] = m[0]; t[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
    let d = `M${xs[0].toFixed(1)},${ys[0].toFixed(1)}`;
    for (let i = 0; i < n - 1; i++) {
      const h = dx[i] / 3;
      d += `C${(xs[i] + h).toFixed(1)},${(ys[i] + t[i] * h).toFixed(1)} ${(xs[i + 1] - h).toFixed(1)},${(ys[i + 1] - t[i + 1] * h).toFixed(1)} ${xs[i + 1].toFixed(1)},${ys[i + 1].toFixed(1)}`;
    }
    return d;
  }
  function linePath(xs, ys) { return xs.map((x, i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${ys[i].toFixed(1)}`).join(''); }
  const textWidth = (s, px) => s.length * px * 0.6;

  /* ---------- chart: geometry ---------- */
  function geometry(sim, W, H) {
    const pts = sim.points;
    const bars = sim.actual && H >= 230;          // monthly-return strip only for real monthly data
    const barsH = bars ? Math.round(Math.max(44, Math.min(68, H * 0.17))) : 0;
    const PAD = { t: 18, r: W < 480 ? 10 : 14, b: 26, l: 0 };
    const vals = pts.flatMap((p) => [p.value, p.deposits]);
    const hi = Math.max(...vals), lo = Math.min(...vals);
    const fromZero = lo <= hi * 0.35;             // growth from little: show the whole story from ₪0
    const yd = niceDomain(fromZero ? 0 : lo - (hi - lo) * 0.15, hi + (hi - lo) * 0.1, H < 300 ? 4 : 5);
    PAD.l = Math.ceil(Math.max(...yd.ticks.map((v) => textWidth(axisMoney(v), 12))) + 14);
    const plot = { x0: PAD.l, x1: W - PAD.r, y0: PAD.t, y1: H - PAD.b - (bars ? barsH + 16 : 0) };
    const x = (i) => plot.x0 + (i / (pts.length - 1)) * (plot.x1 - plot.x0);
    const y = (v) => plot.y1 - ((v - yd.min) / (yd.max - yd.min)) * (plot.y1 - plot.y0);
    let barGeo = null;
    if (bars) {
      const amp = Math.max(0.5, ...pts.slice(1).map((p) => Math.abs(p.rate)));
      const top = plot.y1 + 16, bottom = top + barsH, mid = top + barsH / 2;
      const bw = Math.max(3, Math.min(22, ((plot.x1 - plot.x0) / (pts.length - 1)) * 0.5));
      barGeo = { top, bottom, mid, bw, by: (r) => mid - (r / amp) * (barsH / 2 - 2) };
    }
    return { W, H, PAD, plot, x, y, yd, bars: barGeo, pts };
  }

  /* ---------- chart: drawing ---------- */
  function xLabels(g) {
    const pts = g.pts, out = [];
    const maxLabels = Math.max(2, Math.floor((g.plot.x1 - g.plot.x0) / 66));
    if (pts.length <= 13) {
      const step = Math.ceil((pts.length - 1) / maxLabels);
      for (let i = pts.length - 1; i >= 1; i -= step) out.push({ i, t: ymShort(pts[i].ym) });
    } else {
      // long periods: one label per January (year boundary), thinned to fit
      const jans = pts.filter((p) => p.ym % 100 === 1 && p.i > 0);
      const step = Math.ceil(jans.length / maxLabels);
      jans.forEach((p, k) => { if (k % step === 0) out.push({ i: p.i, t: String(Math.floor(p.ym / 100)) }); });
    }
    return out;
  }

  function endLabels(g) {
    const last = g.pts[g.pts.length - 1];
    const xEnd = g.x(last.i);
    const up = last.value >= last.deposits;
    const items = [
      { cls: 'c-pill-val', text: money(last.value), y: g.y(last.value) + (up ? -18 : 18) },
      { cls: 'c-pill-dep', text: money(last.deposits), y: g.y(last.deposits) + (up ? 18 : -18) },
    ];
    const gap = 26; // keep the two pills from overlapping
    if (Math.abs(items[0].y - items[1].y) < gap) {
      const midY = (items[0].y + items[1].y) / 2;
      items[0].y = midY + (up ? -gap / 2 : gap / 2); items[1].y = midY + (up ? gap / 2 : -gap / 2);
    }
    return items.map((it) => {
      const w = textWidth(it.text, 12) + 18;
      const cy = Math.max(g.plot.y0 + 11, Math.min(g.plot.y1 - 11, it.y));
      return `<g class="c-pill ${it.cls}" transform="translate(${(xEnd - w - 12).toFixed(1)},${(cy - 11).toFixed(1)})">
        <rect width="${w.toFixed(1)}" height="22" rx="11"/><text x="${(w / 2).toFixed(1)}" y="15" text-anchor="middle">${esc(it.text)}</text></g>`;
    }).join('');
  }

  function chartSvg(g, animate) {
    const pts = g.pts, { plot } = g;
    const xs = pts.map((p) => g.x(p.i));
    const vY = pts.map((p) => g.y(p.value)), dY = pts.map((p) => g.y(p.deposits));
    const valueLine = monotonePath(xs, vY);
    const depLine = linePath(xs, dY);
    const base = g.y(g.yd.min).toFixed(1), xa = xs[0].toFixed(1), xb = xs[xs.length - 1].toFixed(1);
    const depArea = `${depLine}L${xb},${base}L${xa},${base}Z`;
    const valueArea = `${valueLine}L${xb},${base}L${xa},${base}Z`;
    const gainBand = valueLine + xs.map((x, i) => [x, dY[i]]).reverse().map(([x, yy]) => `L${x.toFixed(1)},${yy.toFixed(1)}`).join('') + 'Z';

    const grid = g.yd.ticks.map((v) => {
      const yy = g.y(v).toFixed(1);
      return `<line class="cg${v === g.yd.min ? ' cg-base' : ''}" x1="${plot.x0}" x2="${plot.x1}" y1="${yy}" y2="${yy}"/>` +
        `<text class="ct" x="${plot.x0 - 10}" y="${(+yy + 4).toFixed(1)}" text-anchor="end">${esc(axisMoney(v))}</text>`;
    }).join('');
    const xl = xLabels(g).map(({ i, t }) => {
      const xx = g.x(i).toFixed(1);
      const yTick = g.bars ? g.bars.bottom : plot.y1;
      return `<line class="c-tick" x1="${xx}" x2="${xx}" y1="${yTick}" y2="${yTick + 4}"/><text class="ct" x="${xx}" y="${g.H - 7}" text-anchor="middle">${esc(t)}</text>`;
    }).join('');

    let bars = '';
    if (g.bars) {
      const b = g.bars;
      bars = `<g class="c-bars">
        <text class="ct ct-cap" x="${plot.x0}" y="${(b.top - 4).toFixed(1)}">תשואה חודשית</text>
        <line class="c-bars-zero" x1="${plot.x0}" x2="${plot.x1}" y1="${b.mid.toFixed(1)}" y2="${b.mid.toFixed(1)}"/>
        ${pts.slice(1).map((p) => {
          const yy = b.by(p.rate), top = Math.min(yy, b.mid), h = Math.max(1, Math.abs(yy - b.mid));
          return `<rect class="c-bar ${p.rate >= 0 ? 'is-up' : 'is-down'}" data-i="${p.i}" x="${(g.x(p.i) - b.bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${b.bw.toFixed(1)}" height="${h.toFixed(1)}" rx="2"/>`;
        }).join('')}
      </g>`;
    }
    const last = pts[pts.length - 1];
    const ex = g.x(last.i).toFixed(1), ey = g.y(last.value).toFixed(1);
    return `<svg class="${animate && !reducedMotion() ? 'is-anim' : ''}" width="${g.W}" height="${g.H}" viewBox="0 0 ${g.W} ${g.H}" direction="ltr" aria-hidden="true">
      <defs>
        <linearGradient id="calcGain" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#BA0C2F" stop-opacity=".34"/><stop offset="1" stop-color="#BA0C2F" stop-opacity=".10"/></linearGradient>
        <linearGradient id="calcVal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#BA0C2F" stop-opacity=".08"/><stop offset="1" stop-color="#BA0C2F" stop-opacity="0"/></linearGradient>
        <pattern id="calcHatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#F4F0F1"/><line x1="0" y1="0" x2="0" y2="7" stroke="#E4DCDF" stroke-width="2.5"/></pattern>
        <clipPath id="calcReveal"><rect class="c-reveal" x="0" y="0" width="${g.W}" height="${g.H}"/></clipPath>
        <filter id="calcShadow" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="1.5" stdDeviation="1.5" flood-color="#5E0618" flood-opacity=".35"/></filter>
      </defs>
      ${grid}
      <g clip-path="url(#calcReveal)">
        <path class="c-val-area" d="${valueArea}" fill="url(#calcVal)"/>
        <path class="c-dep-area" d="${depArea}" fill="url(#calcHatch)"/>
        <path class="c-gain" d="${gainBand}" fill="url(#calcGain)"/>
        <path class="c-dep-line" d="${depLine}"/>
        <path class="c-val-line" d="${valueLine}"/>
        ${bars}
      </g>
      ${xl}
      <g class="c-end">
        <circle class="c-end-halo" cx="${ex}" cy="${ey}" r="11"/>
        <circle class="c-end-dot" cx="${ex}" cy="${ey}" r="5"/>
        ${endLabels(g)}
      </g>
      <g class="c-hover" visibility="hidden">
        <line class="c-guide" y1="${plot.y0 - 4}" y2="${g.bars ? g.bars.bottom : plot.y1}"/>
        <circle class="c-dot-dep" r="4.5"/><circle class="c-dot-val" r="6" filter="url(#calcShadow)"/>
      </g>
    </svg>`;
  }

  function drawChart(animate) {
    const box = $('#calc-chart'), sim = st.sim;
    if (!box || !sim) return;
    const W = Math.floor(box.clientWidth), H = Math.floor(box.clientHeight);
    if (W < 50 || H < 50) return; // hidden page: the resize observer draws it once visible
    st.geo = geometry(sim, W, H);
    box.innerHTML = chartSvg(st.geo, animate);
    box.dataset.size = `${W}x${H}`;
    $('#calc-lg-bars').hidden = !st.geo.bars;
    box.setAttribute('aria-label', `גרף: הפקדות של ${money(sim.deposits)} צמחו ל-${money(sim.fv)} במשך ${PERIOD_LABEL[sim.months]}. אפשר לעבור בין החודשים עם מקשי החצים.`);
    if (st.hover >= 0) showPoint(st.hover);
  }

  /* ---------- chart: interaction ---------- */
  function showPoint(idx) {
    const g = st.geo, sim = st.sim;
    const svg = $('#calc-chart svg');
    if (!g || !sim || !svg) return;
    idx = Math.max(0, Math.min(g.pts.length - 1, idx));
    st.hover = idx;
    const p = g.pts[idx], x = g.x(idx);
    const h = svg.querySelector('.c-hover'); h.setAttribute('visibility', 'visible');
    const guide = h.querySelector('.c-guide'); guide.setAttribute('x1', x); guide.setAttribute('x2', x);
    const dv = h.querySelector('.c-dot-val'); dv.setAttribute('cx', x); dv.setAttribute('cy', g.y(p.value));
    const dd = h.querySelector('.c-dot-dep'); dd.setAttribute('cx', x); dd.setAttribute('cy', g.y(p.deposits));
    svg.querySelectorAll('.c-bar').forEach((b) => b.classList.toggle('is-active', Number(b.dataset.i) === idx));
    svg.classList.add('is-hovering');

    const gain = p.value - p.deposits;
    const tip = $('#calc-tip');
    tip.innerHTML = `<b>${idx === 0 ? 'תחילת התקופה' : 'סוף ' + esc(ymFull(p.ym))}</b>
      <span class="tr"><i class="tv"></i>שווי<em>${ltr(money(p.value))}</em></span>
      <span class="tr"><i class="td"></i>הפקדות<em>${ltr(money(p.deposits))}</em></span>
      <span class="tr tr-sum"><i class="tg"></i>רווח<em class="${gain >= 0 ? 'up' : 'down'}">${ltr(signedMoney(gain))}</em></span>
      ${p.rate !== null && sim.actual ? `<span class="tr tr-rate">תשואה בחודש<em class="${p.rate >= 0 ? 'up' : 'down'}">${ltr(pct(p.rate))}</em></span>` : ''}`;
    tip.hidden = false;
    const box = $('#calc-chart'), wrap = box.parentElement;
    const offX = box.offsetLeft, offY = box.offsetTop;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    // keep the tooltip beside the crosshair, flipping sides near the edge
    let left = offX + x + 16;
    if (left + tw > wrap.clientWidth - 4) left = offX + x - tw - 16;
    left = Math.max(4, left);
    const top = Math.max(offY + 2, Math.min(offY + g.plot.y1 - th, offY + g.y(p.value) - th / 2));
    tip.style.left = `${left}px`; tip.style.top = `${top}px`;
  }

  function hidePoint() {
    st.hover = -1;
    const svg = $('#calc-chart svg');
    if (svg) {
      svg.querySelector('.c-hover')?.setAttribute('visibility', 'hidden');
      svg.classList.remove('is-hovering');
      svg.querySelectorAll('.c-bar.is-active').forEach((b) => b.classList.remove('is-active'));
    }
    $('#calc-tip').hidden = true;
  }

  function initChartEvents() {
    const box = $('#calc-chart');
    const idxFromEvent = (e) => {
      const g = st.geo; if (!g) return 0;
      const r = box.getBoundingClientRect();
      const t = (e.clientX - r.left - g.plot.x0) / (g.plot.x1 - g.plot.x0);
      return Math.round(t * (g.pts.length - 1));
    };
    box.addEventListener('pointermove', (e) => showPoint(idxFromEvent(e)));
    box.addEventListener('pointerdown', (e) => showPoint(idxFromEvent(e)));
    box.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hidePoint(); });
    box.addEventListener('keydown', (e) => {
      if (!st.geo) return;
      const n = st.geo.pts.length - 1;
      const cur = st.hover < 0 ? n : st.hover;
      const next = { ArrowLeft: cur - 1, ArrowRight: cur + 1, Home: 0, End: n }[e.key]; // time runs left → right
      if (next === undefined) { if (e.key === 'Escape') hidePoint(); return; }
      e.preventDefault();
      showPoint(next);
    });
    box.addEventListener('blur', hidePoint);
    // Redraw at the real pixel size whenever the box changes (window resize, page shown, a11y text size).
    if ('ResizeObserver' in window) {
      let raf = 0;
      new ResizeObserver(() => {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          const size = `${Math.floor(box.clientWidth)}x${Math.floor(box.clientHeight)}`;
          if (size !== box.dataset.size) drawChart(!box.dataset.size);
        });
      }).observe(box);
    } else {
      window.addEventListener('resize', () => drawChart(false), { passive: true });
    }
  }

  /* ---------- animated number ---------- */
  let anim = 0;
  function animateFv(to) {
    const el = $('#calc-fv');
    const from = st.shownFv;
    cancelAnimationFrame(anim);
    if (reducedMotion()) { el.textContent = money(to); st.shownFv = to; return; }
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
  /** Either amount may be empty or zero, but not both. */
  function readAmounts() {
    const lump = parseMoney($('#calc-lump').value);
    const monthly = parseMoney($('#calc-monthly').value);
    const setErr = (id, msg) => {
      $('#' + id + '-err').textContent = msg;
      const input = $('#' + id);
      if (input) { input.closest('.calc-field').classList.toggle('has-error', !!msg); input.setAttribute('aria-invalid', msg ? 'true' : 'false'); }
      return !msg;
    };
    const none = lump <= 0 && monthly <= 0;
    let ok = setErr('calc-amounts', none ? 'נא להזין סכום חד-פעמי, הפקדה חודשית או את שניהם' : '');
    ok = setErr('calc-lump', lump > MAX_LUMP ? `עד ${money(MAX_LUMP)}` : '') && ok;
    ok = setErr('calc-monthly', monthly > MAX_MONTHLY ? `עד ${money(MAX_MONTHLY)}` : '') && ok;
    if (none) ['calc-lump', 'calc-monthly'].forEach((id) => $('#' + id).closest('.calc-field').classList.add('has-error')); // mark both fields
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
      return `<option value="${esc(t)}"${ok ? '' : ' disabled'}>${esc(K.trackLabel(t))}${ok ? '' : ` (אין נתון ${PERIOD_FOR[st.period]})`}</option>`;
    }).join('');
    $('#calc-track').value = st.track;

    const list = fundsOf(st.track);
    const firstOk = list.find((f) => hasPeriod(f));
    const cur = list.find((f) => f.id === st.fundId);
    if (!cur || !hasPeriod(cur)) {
      if (cur) notes.push(`לתת-המסלול ${managerOf(cur)} אין עדיין נתונים ${PERIOD_FOR[st.period]}, ולכן נבחר תת-המסלול ${managerOf(firstOk)}.`);
      st.fundId = firstOk.id;
    }
    $('#calc-sub').disabled = list.length < 2; // a single sub-track is selected automatically
    $('#calc-sub').innerHTML = list.map((f) => {
      const ok = hasPeriod(f);
      return `<option value="${esc(f.id)}"${ok ? '' : ' disabled'}>${esc(managerOf(f))} · ${ok ? `‎${pct(ret(f))}‎` : 'אין נתון לתקופה'}</option>`;
    }).join('');
    $('#calc-sub').value = st.fundId;
    $('#calc-note').textContent = notes.join(' ');
  }

  /* ---------- render ---------- */
  function render(animate = true) {
    const valid = readAmounts();
    $('.calc-results').classList.toggle('is-stale', !valid); // dim the last result instead of showing it as current
    if (!valid) { $('#calc-summary').textContent = 'נא להזין סכום הפקדה'; hidePoint(); return; }
    const f = currentFund();
    if (!f) return;
    const sim = simulate(f, st.period, st.lump, st.monthly);
    if (!sim) return;
    st.sim = sim;
    animateFv(sim.fv);
    $('#calc-summary').textContent = `${K.trackLabel(f.track)} · ${managerOf(f)} · קופה ${f.id} · ${PERIOD_LABEL[st.period]}`;
    const setKpi = (id, html, cls = '') => { const el = $('#' + id); el.innerHTML = html; el.className = cls; };
    setKpi('calc-deposits', ltr(money(sim.deposits)));
    setKpi('calc-profit', ltr(signedMoney(sim.profit)), sim.profit >= 0 ? 'calc-pos' : 'calc-neg');
    setKpi('calc-roi', ltr(pct(sim.roi)), sim.roi >= 0 ? 'calc-pos' : 'calc-neg');
    setKpi('calc-trackret', ltr(pct(sim.trackReturn)));
    hidePoint();
    drawChart(animate);
  }

  /* ---------- wiring ---------- */
  function init() {
    K = window.Klaro;
    if (!K || !$('#calculator')) return;
    funds = K.funds.filter((f) => f.company === COMPANY && f.y12 !== null);
    if (!funds.length) return;
    byTrack = new Map();
    funds.forEach((f) => { if (!byTrack.has(f.track)) byTrack.set(f.track, []); byTrack.get(f.track).push(f); });
    st.track = byTrack.has(PREFERRED_TRACK) ? PREFERRED_TRACK : [...byTrack.keys()][0];
    $('#calc-asof').textContent = ymFull(K.asOf);
    syncSelectors();

    const form = $('#calc-form');
    form.addEventListener('input', (e) => {
      if (e.target.matches('#calc-lump, #calc-monthly')) { formatInput(e.target); render(false); }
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
        f && `מסלול: ${K.trackLabel(f.track)} (${managerOf(f)}, קופה ${f.id})`,
        st.lump && `סכום חד-פעמי: ${money(st.lump)}`,
        st.monthly && `הפקדה חודשית: ${money(st.monthly)}`,
      ].filter(Boolean);
      window.KlaroContact?.prefill({ topic: 'פתיחת פוליסת חיסכון חדשה', message: parts.join('\n') });
    });
    // "How is it calculated?" scrolls within the page without going through the hash router.
    document.addEventListener('click', (e) => {
      const a = e.target.closest('[data-calc-how]');
      if (!a) return;
      e.preventDefault();
      const notes = $('#calc-how');
      notes.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
      notes.focus({ preventScroll: true });
    });
    initChartEvents();
    render();
  }

  document.addEventListener('klaro:data', init);
})();
