/* Klaro360 — shared savings-growth engine: simulation, formatting and the interactive SVG growth chart.
   Used by the returns calculator and the BEST INVEST landing page.
   Simulation: 1 year compounds the fund's actual monthly returns; 3 / 5 years spread the published
   cumulative return evenly as a constant monthly rate. Lump sum at the start, monthly deposits at the
   start of every month. */
(function () {
  'use strict';

  const MANAGERS = ['אלטשולר שחם', 'אנליסט', 'ילין לפידות', 'מיטב', 'מור'];
  const MONTHS_SHORT = ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'];
  const MONTHS_FULL = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  const PERIOD_KEY = { 12: 'y12', 36: 'y36', 60: 'y60' };
  const PERIOD_LABEL = { 12: 'שנה', 36: '3 שנים', 60: '5 שנים' };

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
  const managerName = (f) => MANAGERS.find((x) => f.name.includes(x)) || 'הכשרה';
  const ret = (f, months) => f[PERIOD_KEY[months]];
  const hasPeriod = (f, months) => ret(f, months) !== null && ret(f, months) !== undefined;

  /** Keep the caret position while re-formatting a money input with thousands separators. */
  function formatMoneyInput(el) {
    const n = parseMoney(el.value);
    const pos = el.value.length - el.selectionStart;
    el.value = n ? nf0.format(n) : '';
    const p = Math.max(0, el.value.length - pos);
    try { el.setSelectionRange(p, p); } catch { /* not focused */ }
  }

  /* ---------- simulation ---------- */
  function simulate(f, months, lump, monthly, asOf) {
    const R = ret(f, months);
    if (R === null || R === undefined) return null;
    const actual = months === 12 && f.monthly.length >= 12;
    const rates = actual
      ? f.monthly.slice(-12).map((m) => m.val / 100) // actual monthly returns, chronological
      : new Array(months).fill(Math.pow(1 + R / 100, 1 / months) - 1);
    const startYm = ymAdd(asOf, -(months - 1)); // first month of the period
    let value = lump, deposits = lump;
    const points = [{ i: 0, ym: ymAdd(startYm, -1), value, deposits, rate: null }];
    rates.forEach((r, i) => {
      value += monthly; deposits += monthly;   // deposit at the start of the month
      value *= 1 + r;                           // grow through the month
      points.push({ i: i + 1, ym: ymAdd(startYm, i), value, deposits, rate: r * 100 });
    });
    return { fv: value, deposits, profit: value - deposits, roi: deposits ? (value - deposits) / deposits * 100 : 0, trackReturn: R, points, months, actual };
  }

  /* ---------- animated number ---------- */
  function createCounter(el) {
    let shown = 0, raf = 0;
    return function set(to) {
      cancelAnimationFrame(raf);
      if (reducedMotion()) { el.textContent = money(to); shown = to; return; }
      const from = shown, t0 = performance.now(), dur = 650;
      const tick = (t) => {
        const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
        shown = from + (to - from) * e;
        el.textContent = money(shown);
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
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
  function linePath(xs, ys) { return xs.map((x, i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${ys[i].toFixed(1)}`).join(''); }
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
  const textWidth = (s, px) => s.length * px * 0.6;

  /* ---------- chart: geometry ---------- */
  function geometry(sim, W, H) {
    const pts = sim.points;
    const bars = sim.actual && H >= 230;          // monthly-return strip only for real monthly data
    const barsH = bars ? Math.round(Math.max(44, Math.min(68, H * 0.17))) : 0;
    const PAD = { t: 18, r: W < 480 ? 10 : 14, b: 26, l: 0 };
    const vals = pts.flatMap((p) => [p.value, p.deposits]).concat(sim.target ? [sim.target] : []);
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
    return { W, H, PAD, plot, x, y, yd, bars: barGeo, pts, target: sim.target || 0 };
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

  function endLabels(g, showDeposits) {
    const last = g.pts[g.pts.length - 1];
    const xEnd = g.x(last.i);
    const up = last.value >= last.deposits;
    const items = [{ cls: 'c-pill-val', text: money(last.value), y: g.y(last.value) + (up ? -18 : 18) }];
    if (showDeposits) items.push({ cls: 'c-pill-dep', text: money(last.deposits), y: g.y(last.deposits) + (up ? 18 : -18) });
    const gap = 26; // keep the two pills from overlapping
    if (items.length === 2 && Math.abs(items[0].y - items[1].y) < gap) {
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

  function chartSvg(g, uid, animate) {
    const pts = g.pts, { plot } = g;
    const id = (n) => `${uid}-${n}`;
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
    const hasDeposits = pts.some((p) => p.deposits !== pts[0].deposits) || pts[0].deposits > 0;
    let target = '';
    if (g.target) { // optional goal line, labelled at the start of the period
      const ty = g.y(g.target).toFixed(1), txt = `יעד ${money(g.target)}`, w = textWidth(txt, 12) + 18;
      target = `<g class="c-target"><line x1="${plot.x0}" x2="${plot.x1}" y1="${ty}" y2="${ty}"/>
        <g transform="translate(${(plot.x0 + 8).toFixed(1)},${(+ty - 11).toFixed(1)})"><rect width="${w.toFixed(1)}" height="22" rx="11"/><text x="${(w / 2).toFixed(1)}" y="15" text-anchor="middle">${esc(txt)}</text></g></g>`;
    }
    return `<svg class="${animate && !reducedMotion() ? 'is-anim' : ''}" width="${g.W}" height="${g.H}" viewBox="0 0 ${g.W} ${g.H}" direction="ltr" aria-hidden="true">
      <defs>
        <linearGradient id="${id('gain')}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--h-red,#BA0C2F)" stop-opacity=".34"/><stop offset="1" style="stop-color:var(--h-red,#BA0C2F)" stop-opacity=".10"/></linearGradient>
        <linearGradient id="${id('val')}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--h-red,#BA0C2F)" stop-opacity=".08"/><stop offset="1" style="stop-color:var(--h-red,#BA0C2F)" stop-opacity="0"/></linearGradient>
        <pattern id="${id('hatch')}" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#F4F0F1"/><line x1="0" y1="0" x2="0" y2="7" stroke="#E4DCDF" stroke-width="2.5"/></pattern>
        <clipPath id="${id('reveal')}"><rect class="c-reveal" x="0" y="0" width="${g.W}" height="${g.H}"/></clipPath>
        <filter id="${id('shadow')}" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="1.5" stdDeviation="1.5" style="flood-color:var(--h-red-900,#5E0618)" flood-opacity=".35"/></filter>
      </defs>
      ${grid}
      <g clip-path="url(#${id('reveal')})">
        <path class="c-val-area" d="${valueArea}" fill="url(#${id('val')})"/>
        <path class="c-dep-area" d="${depArea}" fill="url(#${id('hatch')})"/>
        <path class="c-gain" d="${gainBand}" fill="url(#${id('gain')})"/>
        <path class="c-dep-line" d="${depLine}"/>
        <path class="c-val-line" d="${valueLine}"/>
        ${bars}
      </g>
      ${target}
      ${xl}
      <g class="c-end">
        <circle class="c-end-halo" cx="${ex}" cy="${ey}" r="11"/>
        <circle class="c-end-dot" cx="${ex}" cy="${ey}" r="5"/>
        ${endLabels(g, hasDeposits)}
      </g>
      <g class="c-hover" visibility="hidden">
        <line class="c-guide" y1="${plot.y0 - 4}" y2="${g.bars ? g.bars.bottom : plot.y1}"/>
        <circle class="c-dot-dep" r="4.5"/><circle class="c-dot-val" r="6" filter="url(#${id('shadow')})"/>
      </g>
    </svg>`;
  }

  /* ---------- chart: component ---------- */
  let chartSeq = 0;
  /**
   * Interactive growth chart bound to a box (sized by CSS) and an absolutely positioned tooltip
   * that shares the box's offset parent. Redraws at the real pixel size whenever the box resizes.
   * @param {{box: HTMLElement, tip: HTMLElement, barsLegend?: HTMLElement}} opts
   */
  function createChart({ box, tip, barsLegend }) {
    const uid = `kg${++chartSeq}`;
    let sim = null, geo = null, hover = -1, drawnSize = '';

    function draw(animate) {
      if (!sim) return;
      const W = Math.floor(box.clientWidth), H = Math.floor(box.clientHeight);
      if (W < 50 || H < 50) { drawnSize = ''; return; } // hidden page: drawn by the observer once visible
      geo = geometry(sim, W, H);
      box.innerHTML = chartSvg(geo, uid, animate);
      drawnSize = `${W}x${H}`;
      if (barsLegend) barsLegend.hidden = !geo.bars;
      box.setAttribute('aria-label', sim.ariaLabel || `גרף: הפקדות של ${money(sim.deposits)} צמחו ל-${money(sim.fv)} במשך ${PERIOD_LABEL[sim.months]}. אפשר לעבור בין החודשים עם מקשי החצים.`);
      if (hover >= 0) show(hover);
    }

    function show(idx) {
      const svg = box.querySelector('svg');
      if (!geo || !sim || !svg) return;
      idx = Math.max(0, Math.min(geo.pts.length - 1, idx));
      hover = idx;
      const p = geo.pts[idx], x = geo.x(idx);
      const h = svg.querySelector('.c-hover'); h.setAttribute('visibility', 'visible');
      const guide = h.querySelector('.c-guide'); guide.setAttribute('x1', x); guide.setAttribute('x2', x);
      const dv = h.querySelector('.c-dot-val'); dv.setAttribute('cx', x); dv.setAttribute('cy', geo.y(p.value));
      const dd = h.querySelector('.c-dot-dep'); dd.setAttribute('cx', x); dd.setAttribute('cy', geo.y(p.deposits));
      svg.querySelectorAll('.c-bar').forEach((b) => b.classList.toggle('is-active', Number(b.dataset.i) === idx));
      svg.classList.add('is-hovering');

      const gain = p.value - p.deposits;
      const head = sim.tipTitle ? sim.tipTitle(p, idx) : (idx === 0 ? 'תחילת התקופה' : 'סוף ' + esc(ymFull(p.ym)));
      tip.innerHTML = `<b>${head}</b>
        <span class="tr"><i class="tv"></i>שווי<em>${ltr(money(p.value))}</em></span>
        <span class="tr"><i class="td"></i>הפקדות<em>${ltr(money(p.deposits))}</em></span>
        <span class="tr tr-sum"><i class="tg"></i>רווח<em class="${gain >= 0 ? 'up' : 'down'}">${ltr(signedMoney(gain))}</em></span>
        ${p.rate !== null && sim.actual ? `<span class="tr tr-rate">תשואה בחודש<em class="${p.rate >= 0 ? 'up' : 'down'}">${ltr(pct(p.rate))}</em></span>` : ''}`;
      tip.hidden = false;
      const wrapW = tip.offsetParent ? tip.offsetParent.clientWidth : box.clientWidth;
      const offX = box.offsetLeft, offY = box.offsetTop;
      const tw = tip.offsetWidth, th = tip.offsetHeight;
      // keep the tooltip beside the crosshair, flipping sides near the edge
      let left = offX + x + 16;
      if (left + tw > wrapW - 4) left = offX + x - tw - 16;
      left = Math.max(4, left);
      const top = Math.max(offY + 2, Math.min(offY + geo.plot.y1 - th, offY + geo.y(p.value) - th / 2));
      tip.style.left = `${left}px`; tip.style.top = `${top}px`;
    }

    function hide() {
      hover = -1;
      const svg = box.querySelector('svg');
      if (svg) {
        svg.querySelector('.c-hover')?.setAttribute('visibility', 'hidden');
        svg.classList.remove('is-hovering');
        svg.querySelectorAll('.c-bar.is-active').forEach((b) => b.classList.remove('is-active'));
      }
      tip.hidden = true;
    }

    const idxFromEvent = (e) => {
      if (!geo) return 0;
      const r = box.getBoundingClientRect();
      const t = (e.clientX - r.left - geo.plot.x0) / (geo.plot.x1 - geo.plot.x0);
      return Math.round(t * (geo.pts.length - 1));
    };
    box.addEventListener('pointermove', (e) => show(idxFromEvent(e)));
    box.addEventListener('pointerdown', (e) => show(idxFromEvent(e)));
    box.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
    box.addEventListener('keydown', (e) => {
      if (!geo) return;
      const n = geo.pts.length - 1;
      const cur = hover < 0 ? n : hover;
      const next = { ArrowLeft: cur - 1, ArrowRight: cur + 1, Home: 0, End: n }[e.key]; // time runs left → right
      if (next === undefined) { if (e.key === 'Escape') hide(); return; }
      e.preventDefault();
      show(next);
    });
    box.addEventListener('blur', hide);
    if ('ResizeObserver' in window) {
      let raf = 0;
      new ResizeObserver(() => {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          const size = `${Math.floor(box.clientWidth)}x${Math.floor(box.clientHeight)}`;
          if (size !== drawnSize) draw(!drawnSize);
        });
      }).observe(box);
    } else {
      window.addEventListener('resize', () => draw(false), { passive: true });
    }

    return {
      /** Show a simulation; animate the entrance unless only an amount changed. */
      render(nextSim, animate = true) { sim = nextSim; hide(); draw(animate); },
      hide,
    };
  }

  window.KlaroGrowth = {
    PERIOD_KEY, PERIOD_LABEL, MONTHS_FULL,
    money, signedMoney, pct, ltr, esc, parseMoney, ymFull, ymAdd, reducedMotion,
    managerOf, managerName, ret, hasPeriod, formatMoneyInput,
    simulate, createCounter, createChart,
  };
})();
