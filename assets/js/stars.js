/* Klaro360 — "Our stars" / Breakout Index.
   For a chosen track and period: the market average (simple mean of every track with at least ₪50M in
   assets), the "stars" that broke away from it (≥ 1 standard deviation or ≥ 15% relative above the mean,
   at most three), a race chart of every fund against the average, a "missed return" calculator and a short
   lead form. When a track has no real breakout (everyone hugs the average) the page says so and turns the
   focus to management fees instead of forcing stars. */
(function () {
  'use strict';

  const MIN_AUM = 50;        // ₪ millions — smaller tracks neither move the average nor become stars
  const MIN_FUNDS = 4;       // a track needs at least this many eligible funds to be compared
  const STAR_SD = 1;         // breakout: at least one standard deviation above the mean…
  const STAR_REL = 0.15;     // …or at least 15% above it in relative terms
  const STAR_MIN_GAP = 0.5;  // and never less than half a percentage point
  const MAX_STARS = 3;
  const KEY = { 12: 'y12', 36: 'y36', 60: 'y60' };
  const PERIOD_TXT = { 12: 'ל-12 חודשים', 36: 'ל-3 שנים', 60: 'ל-5 שנים' };
  const PERIOD_AGO = { 12: 'לפני שנה', 36: 'לפני 3 שנים', 60: 'לפני 5 שנים' };
  const STAR_COLORS = ['#FBBF24', '#22D3EE', '#C084FC'];
  const MONTHS_SHORT = ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'];

  const $ = (s, c = document) => c.querySelector(s);
  let K, G, counters = {};
  const st = { track: 'כללי', period: 36, amount: 250000, lead: null };
  let view = null;

  const ret = (f, p = st.period) => f[KEY[p]];
  const pctTxt = (v, sign = false) => `${sign && v > 0 ? '+' : ''}${K.nf2.format(v)}%`;
  const ppTxt = (v) => `${v >= 0 ? '+' : ''}${K.nf2.format(v)}%`;
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  /* ---------- data ---------- */
  const eligible = (track, period) => K.funds.filter((f) => f.track === track && ret(f, period) !== null && f.aum !== null && f.aum >= MIN_AUM);

  function tracksFor(period) {
    const counts = new Map();
    K.funds.forEach((f) => { if (!counts.has(f.track)) counts.set(f.track, eligible(f.track, period).length); });
    return [...counts].filter(([, n]) => n >= MIN_FUNDS).map(([t, n]) => ({ track: t, n }))
      .sort((a, b) => K.trackRank(a.track) - K.trackRank(b.track));
  }

  function analyse() {
    const list = eligible(st.track, st.period).sort((a, b) => ret(b) - ret(a));
    const rs = list.map((f) => ret(f));
    const avg = rs.reduce((a, b) => a + b, 0) / rs.length;
    const sd = Math.sqrt(rs.reduce((a, r) => a + (r - avg) ** 2, 0) / rs.length);
    const isStar = (f) => {
      const gap = ret(f) - avg;
      return gap >= STAR_MIN_GAP && (gap >= STAR_SD * sd || (avg > 0 && gap >= avg * STAR_REL));
    };
    const tightMarket = sd < 1.5 && rs[0] - avg < 3;
    const stars = tightMarket ? [] : list.filter(isStar).slice(0, MAX_STARS);
    const cheapest = list.filter((f) => f.fee !== null).sort((a, b) => a.fee - b.fee).slice(0, MAX_STARS);
    return { list, avg, sd, stars, tight: !stars.length, cheapest, spread: rs[0] - avg };
  }

  /** "Hachshara · managed by Meitav", "Clal · שקלי טווח קצר" — never repeats the company or legal suffix. */
  function subName(f) {
    if (f.company === 'הכשרה') { const m = G.managerName(f); return m === 'הכשרה' ? 'ניהול הכשרה' : `בניהול ${m}`; }
    // drop the legal suffix and a leading company name (full or first word, e.g. "מנורה"), never mid-word
    const lead = f.company === 'איי.די.איי' ? 'איי\\.?\\s*די\\.?\\s*איי\\.?' : `${escRe(f.company)}|${escRe(f.company.split(' ')[0])}`;
    let s = f.name.replace(/חברה לביטוח בע"מ|ביטוח בע"מ|בע"מ/g, ' ').trim()
      .replace(new RegExp(`^(${lead})(?=[\\s\\-–.]|$)`), '')
      .replace(/^[\s\-–.]+/, '').replace(/^מסלול\s+/, '').replace(/[\s\-–]+$/, '').replace(/\s{2,}/g, ' ').trim();
    const bare = (t) => t.replace(/[^א-תa-z0-9&]/gi, '');
    if (!s || bare(s) === bare(f.track)) s = K.trackLabel(f.track);
    return s;
  }
  const logoHtml = (c) => {
    const file = K.logoFile(c);
    return file ? `<img src="assets/logos/${file}-logo.png" alt="" loading="lazy">` : `<span>${K.esc(c)}</span>`;
  };

  /* ---------- controls ---------- */
  function renderTracks() {
    const tracks = tracksFor(st.period);
    if (!tracks.some((t) => t.track === st.track)) st.track = tracks.some((t) => t.track === 'כללי') ? 'כללי' : tracks[0].track;
    $('#st-tracks').innerHTML = tracks.map(({ track, n }) => `<label class="st-pill"><input type="radio" name="st-track" value="${K.esc(track)}"${track === st.track ? ' checked' : ''}>
      <span>${K.esc(K.trackLabel(track).replace(' (עד 25% מניות)', ''))}<small>${n}</small></span></label>`).join('');
  }

  /* ---------- hook + compass ---------- */
  function renderHook() {
    const v = view, label = K.trackLabel(st.track), n = v.stars.length;
    $('#st-hook').innerHTML = v.tight
      ? `במסלול <b>${K.esc(label)}</b> ${PERIOD_TXT[st.period]} כל החברות רצות צמוד: הפער בין המוביל לממוצע הוא <b>${pctTxt(v.spread)}</b> בלבד. כאן מה שקובע הוא דמי הניהול והשירות.`
      : `הממוצע בשוק עשה <b>${pctTxt(v.avg)}</b>. אבל בזמן שרוב השוק הסתפק בבינוניות, ${n === 1 ? 'מסלול אחד פתח פער וברח' : `<b>${n}</b> מסלולים פתחו פער וברחו`} קדימה. <span class="st-hook-q">איפה הכסף שלכם נמצא?</span>`;
    $('#st-avg-label').textContent = `ממוצע השוק במסלול ${label} ${PERIOD_TXT[st.period]}`;
    counters.avg(v.avg);
    $('#st-avg-meta').textContent = `ממוצע פשוט של ${v.list.length} מסלולים בהיקף של ₪50 מיליון ומעלה · נכון ל${G.ymFull(K.asOf)}`;
  }

  /** Dot plot: every eligible fund as a dot on one return axis (beeswarm, no overlaps). */
  function renderSwarm() {
    const box = $('#st-swarm'), W = Math.floor(box.clientWidth);
    if (W < 60 || !view) return;
    const H = 84, pad = 10, mid = 32, v = view;
    const rs = v.list.map((f) => ret(f));
    let lo = Math.min(...rs, v.avg), hi = Math.max(...rs, v.avg);
    const span = Math.max(hi - lo, 1); lo -= span * 0.04; hi += span * 0.04;
    const x = (r) => pad + ((r - lo) / (hi - lo)) * (W - 2 * pad);
    const starIdx = new Map(v.stars.map((f, i) => [f.id, i]));
    const placed = [];
    const dots = v.list.slice().sort((a, b) => ret(a) - ret(b)).map((f) => {
      const r = starIdx.has(f.id) ? 6 : 4.5, cx = x(ret(f));
      let cy = mid;
      for (let k = 0; k < 40; k++) {
        const off = Math.ceil(k / 2) * 10 * (k % 2 ? -1 : 1);
        cy = mid + off;
        if (!placed.some((p) => Math.hypot(p.cx - cx, p.cy - cy) < p.r + r + 1.5)) break;
      }
      cy = Math.max(r + 2, Math.min(H - 22 - r, cy));
      placed.push({ cx, cy, r });
      const s = starIdx.get(f.id);
      return `<circle class="${s === undefined ? 'sw-herd' : 'sw-star'}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}"${s === undefined ? '' : ` style="--c:${STAR_COLORS[s]}"`}><title>${K.esc(`${f.company} · ${subName(f)}: ${pctTxt(ret(f))}`)}</title></circle>`;
    });
    const ax = x(v.avg);
    box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" direction="ltr" aria-hidden="true">
      <line class="sw-axis" x1="${pad}" x2="${W - pad}" y1="${H - 18}" y2="${H - 18}"/>
      <line class="sw-avg" x1="${ax.toFixed(1)}" x2="${ax.toFixed(1)}" y1="4" y2="${H - 18}"/>
      ${dots.join('')}
      <text class="sw-t" x="${pad}" y="${H - 3}" text-anchor="start">${K.esc(pctTxt(Math.min(...rs)))}</text>
      <text class="sw-t sw-t-avg" x="${ax.toFixed(1)}" y="${H - 3}" text-anchor="middle">ממוצע ${K.esc(pctTxt(v.avg))}</text>
      <text class="sw-t" x="${W - pad}" y="${H - 3}" text-anchor="end">${K.esc(pctTxt(Math.max(...rs)))}</text>
    </svg>`;
    // keep the edge labels from colliding with the average label
    const t = box.querySelectorAll('.sw-t');
    if (Math.abs(ax - pad) < 64) t[0].setAttribute('visibility', 'hidden');
    if (Math.abs(W - pad - ax) < 64) t[2].setAttribute('visibility', 'hidden');
    box.setAttribute('aria-label', `פיזור ${v.list.length} מסלולים: מ-${pctTxt(Math.min(...rs))} עד ${pctTxt(Math.max(...rs))}, ממוצע ${pctTxt(v.avg)}.`);
  }

  /* ---------- breakout cards ---------- */
  const extra = (f) => st.amount * (ret(f) - view.avg) / 100;

  function renderCards() {
    const v = view, label = K.trackLabel(st.track);
    $('#st-zone-title').textContent = v.tight ? 'כאן משחקים על דמי הניהול' : 'אזור הבריחה';
    $('#st-zone-sub').textContent = v.tight
      ? `במסלול שבו כולם צמודים זה לזה, כל עשירית אחוז בדמי הניהול היא כסף שנשאר אצלכם. אלה המסלולים עם דמי הניהול הנמוכים ביותר במסלול ${label}.`
      : `${v.stars.length === 1 ? 'המסלול שעבר' : 'המסלולים שעברו'} את ממוצע השוק בפער המשמעותי ביותר ${PERIOD_TXT[st.period]}.`;
    const items = v.tight ? v.cheapest : v.stars;
    $('#st-cards').style.setProperty('--n', Math.max(2, items.length));
    $('#st-cards').innerHTML = items.map((f, i) => {
      const gap = ret(f) - v.avg, color = STAR_COLORS[i];
      const money = `על השקעה של <b>${K.ltr(G.money(st.amount))}</b> ${PERIOD_AGO[st.period]}, `;
      const moneyLine = gap > 0
        ? `${money}הבחירה הזו הייתה שווה לכם עוד <b class="st-green">${K.ltr(G.money(extra(f)))}</b> בכיס לעומת הממוצע.`
        : `${money}התשואה כאן ${K.ltr(ppTxt(gap))} מהממוצע, אבל דמי הניהול נמוכים יותר.`;
      return `<article class="st-card${v.tight ? ' is-fee' : ''}" style="--c:${color}; --i:${i}">
        <div class="st-card-top">
          <span class="st-badge">${v.tight ? `דמי ניהול #${i + 1}` : `<span aria-hidden="true">✦</span> פורץ דרך #${i + 1}`}</span>
          <span class="st-gap">${v.tight ? `${K.nf2.format(f.fee)}% דמי ניהול` : `${ppTxt(gap)} מעל הממוצע`}</span>
        </div>
        <div class="st-card-id">
          <span class="st-logo">${logoHtml(f.company)}</span>
          <div><p class="st-co">${K.esc(f.company)}</p><p class="st-fund">${K.esc(subName(f))} · קופה ${K.esc(f.id)}</p></div>
        </div>
        <div class="st-card-num">
          <p class="st-ret"><bdi dir="ltr">${pctTxt(ret(f))}</bdi></p>
          <p class="st-ret-cap">תשואה מצטברת ${PERIOD_TXT[st.period]}</p>
          ${gap > 0 ? `<p class="st-above"><bdi dir="ltr">${ppTxt(gap)}</bdi> מעל ממוצע השוק</p>` : ''}
        </div>
        <p class="st-money">${moneyLine}</p>
        <button type="button" class="st-btn st-btn-card" data-st-lead="${K.esc(f.id)}">בדקו התאמה למסלול הזה ←</button>
      </article>`;
    }).join('');
  }

  /* ---------- race chart ---------- */
  /** Cumulative-return path (in %) for one fund: actual months for 12, an even monthly pace for 36 / 60. */
  function pathOf(f) {
    const n = st.period, R = ret(f) / 100, out = [0];
    const months = st.period === 12 && f.monthly.length >= 12 ? f.monthly.slice(-12).map((m) => m.val / 100) : null;
    const pace = Math.pow(1 + R, 1 / n) - 1;
    let idx = 1;
    for (let t = 1; t <= n; t++) { idx *= 1 + (months ? months[t - 1] : pace); out.push((idx - 1) * 100); }
    return out;
  }

  function niceTicks(lo, hi, count) {
    const raw = (hi - lo) / count, mag = Math.pow(10, Math.floor(Math.log10(raw))), r = raw / mag;
    const step = (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * mag;
    const min = Math.floor(lo / step) * step, max = Math.ceil(hi / step) * step, ticks = [];
    for (let v = min; v <= max + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
    return { min, max, ticks };
  }
  const smooth = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');

  const race = { lines: null, geo: null, hover: -1, drawn: '' };
  function buildRace() {
    const v = view, starIdx = new Map(v.stars.map((f, i) => [f.id, i]));
    const lines = v.list.map((f) => ({ f, vals: pathOf(f), star: starIdx.has(f.id) ? starIdx.get(f.id) : -1 }));
    const n = st.period, avg = [];
    for (let t = 0; t <= n; t++) avg.push(lines.reduce((a, l) => a + l.vals[t], 0) / lines.length);
    race.lines = lines; race.avg = avg;
  }

  function drawRace(animate) {
    const box = $('#st-chart'), W = Math.floor(box.clientWidth), H = Math.floor(box.clientHeight);
    if (!race.lines || W < 60 || H < 60) { race.drawn = ''; return; }
    const n = st.period, wide = W >= 640;
    const all = race.lines.flatMap((l) => l.vals);
    const yd = niceTicks(Math.min(0, ...all), Math.max(...all) * 1.04, H < 300 ? 4 : 5);
    const padL = 48, padR = wide ? 150 : 14, padT = 14, padB = 28;
    const x = (t) => padL + (t / n) * (W - padL - padR), y = (val) => padT + (1 - (val - yd.min) / (yd.max - yd.min)) * (H - padT - padB);
    const pts = (vals) => vals.map((val, t) => [x(t), y(val)]);
    const startYm = G.ymAdd(K.asOf, -n);
    const labelAt = (t) => { const ym = G.ymAdd(startYm, t); return n === 12 ? `${MONTHS_SHORT[(ym % 100) - 1]}` : String(Math.floor(ym / 100)); };
    const xTicks = [];
    if (n === 12) for (let t = 0; t <= n; t += W < 480 ? 3 : 2) xTicks.push(t);
    else for (let t = 0; t <= n; t++) { if (G.ymAdd(startYm, t) % 100 === 1) xTicks.push(t); }
    race.geo = { x, y, n, padL, padR, W };

    const herd = race.lines.filter((l) => l.star < 0), stars = race.lines.filter((l) => l.star >= 0).sort((a, b) => b.star - a.star);
    // end labels for the stars (wide screens), pushed apart vertically
    let labels = '';
    if (wide) {
      const items = stars.map((l) => ({ l, yy: y(l.vals[n]) })).concat([{ avg: true, yy: y(race.avg[n]) }]).sort((a, b) => a.yy - b.yy);
      for (let i = 1; i < items.length; i++) if (items[i].yy - items[i - 1].yy < 30) items[i].yy = items[i - 1].yy + 30;
      labels = items.map((it) => it.avg
        ? `<g class="rl rl-avg" transform="translate(${(x(n) + 12).toFixed(1)},${it.yy.toFixed(1)})"><text y="-2">ממוצע השוק</text><text y="13" class="rl-v">${K.esc(pctTxt(race.avg[n]))}</text></g>`
        : `<g class="rl" style="--c:${STAR_COLORS[it.l.star]}" transform="translate(${(x(n) + 12).toFixed(1)},${it.yy.toFixed(1)})"><text y="-2">${K.esc(it.l.f.company)}</text><text y="13" class="rl-v">${K.esc(pctTxt(it.l.vals[n]))}</text></g>`).join('');
    }
    box.innerHTML = `<svg class="${animate && !G.reducedMotion() ? 'is-anim' : ''}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" direction="ltr" aria-hidden="true">
      <defs><filter id="st-glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
      ${yd.ticks.map((t) => `<line class="rg${t === 0 ? ' rg-0' : ''}" x1="${padL}" x2="${W - padR}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"/><text class="rt" x="${padL - 8}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${t}%</text>`).join('')}
      ${xTicks.map((t) => `<text class="rt" x="${x(t).toFixed(1)}" y="${H - 8}" text-anchor="middle">${labelAt(t)}</text>`).join('')}
      <g class="r-herd">${herd.map((l) => `<path class="r-line" data-id="${K.esc(l.f.id)}" d="${smooth(pts(l.vals))}"/>`).join('')}</g>
      <path class="r-avg" d="${smooth(pts(race.avg))}"/>
      <g class="r-stars">${stars.map((l) => `<path class="r-star" style="--c:${STAR_COLORS[l.star]}" pathLength="1" filter="url(#st-glow)" d="${smooth(pts(l.vals))}"/>
        <circle class="r-end" style="--c:${STAR_COLORS[l.star]}" cx="${x(n).toFixed(1)}" cy="${y(l.vals[n]).toFixed(1)}" r="4.5"/>`).join('')}</g>
      ${labels}
      <g class="r-hover" visibility="hidden"><line class="r-guide" y1="${padT}" y2="${H - padB}"/></g>
    </svg>`;
    race.drawn = `${W}x${H}`;
    box.setAttribute('aria-label', `גרף המרוץ: ${race.lines.length} מסלולים במסלול ${K.trackLabel(st.track)}. ממוצע השוק ${pctTxt(race.avg[n])}${view.stars.length ? `, המוביל ${view.stars[0].company} ${pctTxt(ret(view.stars[0]))}` : ''}. אפשר לעבור בין החודשים עם מקשי החצים.`);
    if (race.hover >= 0) showRace(race.hover);
  }

  function showRace(t, py = null) {
    const g = race.geo, box = $('#st-chart'), svg = box.querySelector('svg'), tip = $('#st-tip');
    if (!g || !svg) return;
    t = Math.max(0, Math.min(g.n, t)); race.hover = t;
    const xx = g.x(t), h = svg.querySelector('.r-hover');
    h.setAttribute('visibility', 'visible');
    const guide = h.querySelector('.r-guide'); guide.setAttribute('x1', xx); guide.setAttribute('x2', xx);
    // the herd line nearest to the pointer lights up
    let hot = null;
    if (py !== null) {
      let best = 18;
      race.lines.forEach((l) => { const d = Math.abs(g.y(l.vals[t]) - py); if (d < best) { best = d; hot = l; } });
    }
    svg.querySelectorAll('.r-line').forEach((p) => p.classList.toggle('is-hot', !!hot && hot.star < 0 && p.dataset.id === hot.f.id));
    const ym = G.ymAdd(G.ymAdd(K.asOf, -st.period), t);
    const row = (name, val, cls, color) => `<span class="tr ${cls}"${color ? ` style="--c:${color}"` : ''}><i></i>${K.esc(name)}<em>${K.ltr(pctTxt(val))}</em></span>`;
    const starRows = race.lines.filter((l) => l.star >= 0).sort((a, b) => a.star - b.star).map((l) => row(l.f.company, l.vals[t], 'tr-star', STAR_COLORS[l.star]));
    tip.innerHTML = `<b>${t === 0 ? 'נקודת הזינוק' : K.esc(G.ymFull(ym))}</b>${starRows.join('')}${row('ממוצע השוק', race.avg[t], 'tr-avg')}${hot && hot.star < 0 ? row(`${hot.f.company} · ${subName(hot.f)}`, hot.vals[t], 'tr-hot') : ''}`;
    tip.hidden = false;
    const wrapW = tip.offsetParent ? tip.offsetParent.clientWidth : box.clientWidth, tw = tip.offsetWidth;
    let left = box.offsetLeft + xx + 14; if (left + tw > wrapW - 4) left = box.offsetLeft + xx - tw - 14;
    tip.style.left = `${Math.max(4, left)}px`; tip.style.top = `${box.offsetTop + 8}px`;
  }
  function hideRace() {
    race.hover = -1; $('#st-tip').hidden = true;
    const svg = $('#st-chart svg');
    if (svg) { svg.querySelector('.r-hover')?.setAttribute('visibility', 'hidden'); svg.querySelectorAll('.r-line.is-hot').forEach((p) => p.classList.remove('is-hot')); }
  }

  /* ---------- FOMO calculator ---------- */
  function renderFomo() {
    const v = view, lead = v.list[0];
    const avgVal = st.amount * (1 + v.avg / 100), topVal = st.amount * (1 + ret(lead) / 100);
    $('#st-fomo-sub').textContent = `השקעה חד-פעמית ${PERIOD_AGO[st.period]} במסלול ${K.trackLabel(st.track)}.`;
    $('#st-o-star-label').textContent = v.tight ? `אם הייתם במסלול המוביל (${lead.company})` : `אם הייתם בכוכב #1 (${lead.company})`;
    counters.oAvg(avgVal); counters.oStar(topVal); counters.oAlpha(Math.max(0, topVal - avgVal)); counters.miss(Math.max(0, topVal - avgVal));
    $('#st-miss-label').textContent = v.tight ? 'הפער בין המוביל לממוצע:' : 'נשארתם בממוצע? פספסתם';
  }

  /* ---------- lead form ---------- */
  function openLead(fundId) {
    const f = fundId ? K.funds.find((x) => x.id === fundId) : null;
    st.lead = f;
    const note = $('#st-interest');
    note.hidden = !f;
    if (f) note.innerHTML = `המסלול שבחרתם לבדוק: <b>${K.esc(f.company)} · ${K.esc(subName(f))}</b> (${K.esc(K.trackLabel(f.track))}, ${pctTxt(ret(f))} ${PERIOD_TXT[st.period]})`;
    if (!$('#st-done').hidden) { $('#st-done').hidden = true; $('#st-form').hidden = false; }
    $('#st-lead').scrollIntoView({ behavior: G.reducedMotion() ? 'auto' : 'smooth', block: 'center' });
    setTimeout(() => $('#st-name').focus({ preventScroll: true }), G.reducedMotion() ? 0 : 450);
  }

  function setErr(id, msg) {
    $(`#${id}-err`).textContent = msg;
    const el = $(`#${id}`);
    el.setAttribute('aria-invalid', msg ? 'true' : 'false');
    el.closest('.st-field, .st-consent')?.classList.toggle('has-error', !!msg);
    return !msg;
  }
  function validateLead() {
    const C = window.KlaroContact || {};
    const name = $('#st-name').value.trim(), phone = $('#st-phone').value.trim();
    const okPhone = C.isPhone ? C.isPhone(phone) : /^0\d{8,9}$/.test(phone.replace(/\D/g, ''));
    const checks = [
      ['st-name', name.length < 2 ? 'נא להזין שם מלא' : ''],
      ['st-phone', !phone ? 'נא להזין מספר טלפון' : !okPhone ? 'מספר הטלפון אינו תקין' : ''],
      ['st-consent', !$('#st-consent').checked ? 'נדרש אישור ליצירת קשר' : ''],
    ];
    let first = null;
    checks.forEach(([id, msg]) => { if (!setErr(id, msg) && !first) first = id; });
    if (first) $(`#${first}`).focus();
    return !first;
  }
  function submitLead(e) {
    e.preventDefault();
    if (!validateLead()) return;
    const C = window.KlaroContact;
    const f = st.lead, company = $('#st-company').value;
    const phone = C && C.normalizePhone ? C.normalizePhone($('#st-phone').value.trim()) : $('#st-phone').value.trim();
    const text = [
      'שלום, הגעתי מעמוד "הכוכבים שלנו" ב-Klaro360 ואשמח לבדיקת פוליסה ללא עלות.',
      '',
      `שם: ${$('#st-name').value.trim()}`,
      `טלפון: ${phone}`,
      company && `החברה שלי היום: ${company}`,
      f && `מסלול שמעניין אותי: ${f.company} · ${subName(f)} (קופה ${f.id})`,
      `בדקתי: מסלול ${K.trackLabel(st.track)} ${PERIOD_TXT[st.period]}`,
    ].filter((l, i) => i === 1 || l).join('\n');
    const url = C && C.whatsappUrl ? C.whatsappUrl(text) : '#';
    window.open(url, '_blank', 'noopener');
    $('#st-wa-again').href = url;
    $('#st-form').hidden = true;
    const done = $('#st-done'); done.hidden = false; done.focus({ preventScroll: true });
  }

  /* ---------- render all ---------- */
  function render(animate = true) {
    renderTracks();
    view = analyse();
    renderHook(); renderSwarm(); renderCards(); renderFomo();
    buildRace(); hideRace(); drawRace(animate);
    $('#st-race-note').textContent = st.period === 12
      ? 'הקווים מבוססים על התשואות החודשיות בפועל ב-12 החודשים האחרונים.'
      : 'בתקופות של 3 ו-5 שנים כל קו מציג צמיחה בקצב חודשי ממוצע שמגיע לתשואה המצטברת המדווחת לתקופה.';
    $('#st-race-sub').textContent = view.tight
      ? 'כולם יוצאים מאותה נקודה, וכמעט כולם מגיעים לאותו מקום.'
      : 'כולם יוצאים מאותה נקודה. רק חלק מגיעים רחוק.';
  }

  /* ---------- wiring ---------- */
  function init() {
    K = window.Klaro; G = window.KlaroGrowth;
    if (!K || !G || !$('#stars')) return;
    const pctCounter = (el) => {
      let shown = 0, raf = 0;
      return (to) => {
        cancelAnimationFrame(raf);
        if (G.reducedMotion()) { el.textContent = pctTxt(to); shown = to; return; }
        const from = shown, t0 = performance.now();
        const tick = (now) => { const k = Math.min(1, (now - t0) / 700), e = 1 - Math.pow(1 - k, 3); shown = from + (to - from) * e; el.textContent = pctTxt(shown); if (k < 1) raf = requestAnimationFrame(tick); };
        raf = requestAnimationFrame(tick);
      };
    };
    counters = { avg: pctCounter($('#st-avg')), oAvg: G.createCounter($('#st-o-avg')), oStar: G.createCounter($('#st-o-star')), oAlpha: G.createCounter($('#st-o-alpha')), miss: G.createCounter($('#st-miss')) };

    $('#st-company').insertAdjacentHTML('beforeend', [...new Set(K.funds.map((f) => f.company))].sort((a, b) => a.localeCompare(b, 'he'))
      .map((c) => `<option>${K.esc(c)}</option>`).join('') + '<option>לא יודע/ת</option>');
    $('#st-disclaimer').textContent = `הנתונים מבוססים על תשואות עבר נומינליות מצטברות כפי שדווחו למערכת ביטוח-נט של רשות שוק ההון, נכון ל${G.ymFull(K.asOf)}. התשואות לפני מס, ואינן מביאות בחשבון את דמי הניהול האישיים בפוליסה שלכם. "ממוצע השוק" הוא ממוצע פשוט של המסלולים בהיקף נכסים של ₪50 מיליון ומעלה; מסלולים קטנים יותר אינם נכללים בממוצע ובבחירת הכוכבים. "כוכב" הוא מסלול שתשואתו גבוהה מהממוצע בסטיית תקן אחת לפחות או ב-15% יחסית לפחות (עד שלושה מסלולים). תשואות עבר אינן מעידות על תשואות עתידיות, והמידע אינו מהווה ייעוץ השקעות או המלצה.`;

    $('#st-tracks').addEventListener('change', (e) => { if (e.target.name === 'st-track') { st.track = e.target.value; render(); } });
    $('#st-periods').addEventListener('change', (e) => { if (e.target.name === 'st-period') { st.period = Number(e.target.value); render(); } });

    const amountInput = $('#st-amount'), range = $('#st-amount-range');
    const setAmount = (v, fromRange) => {
      st.amount = Math.max(0, Math.min(50000000, v));
      if (fromRange) amountInput.value = G.money(st.amount).replace('₪', '');
      const p = Math.max(0, Math.min(1, (Math.min(st.amount, 2000000) - 50000) / 1950000));
      range.value = Math.min(2000000, Math.max(50000, st.amount));
      range.style.setProperty('--p', `${p * 100}%`);
      if (view) { renderFomo(); renderCards(); }
    };
    range.addEventListener('input', () => setAmount(Number(range.value), true));
    amountInput.addEventListener('input', () => { G.formatMoneyInput(amountInput); setAmount(G.parseMoney(amountInput.value), false); });

    document.addEventListener('click', (e) => {
      const b = e.target.closest('#stars [data-st-lead]');
      if (b) openLead(b.dataset.stLead || null);
      if (e.target.closest('#stars [data-st-amount]')) {
        amountInput.scrollIntoView({ behavior: G.reducedMotion() ? 'auto' : 'smooth', block: 'center' });
        setTimeout(() => { amountInput.focus({ preventScroll: true }); amountInput.select(); }, G.reducedMotion() ? 0 : 450);
      }
    });
    $('#st-form').addEventListener('submit', submitLead);
    $('#st-form').addEventListener('input', (e) => { if (e.target.closest('.has-error')) validateLead(); });

    const box = $('#st-chart');
    const tFrom = (e) => { const g = race.geo, r = box.getBoundingClientRect(); return Math.round(((e.clientX - r.left - g.padL) / (g.W - g.padL - g.padR)) * g.n); };
    box.addEventListener('pointermove', (e) => { if (race.geo) showRace(tFrom(e), e.clientY - box.getBoundingClientRect().top); });
    box.addEventListener('pointerdown', (e) => { if (race.geo) showRace(tFrom(e), e.clientY - box.getBoundingClientRect().top); });
    box.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hideRace(); });
    box.addEventListener('blur', hideRace);
    box.addEventListener('keydown', (e) => {
      if (!race.geo) return;
      const cur = race.hover < 0 ? race.geo.n : race.hover;
      const next = { ArrowLeft: cur - 1, ArrowRight: cur + 1, Home: 0, End: race.geo.n }[e.key];
      if (next === undefined) { if (e.key === 'Escape') hideRace(); return; }
      e.preventDefault(); showRace(next);
    });
    new ResizeObserver(() => requestAnimationFrame(() => {
      if (`${Math.floor(box.clientWidth)}x${Math.floor(box.clientHeight)}` !== race.drawn) drawRace(!race.drawn);
    })).observe(box);
    new ResizeObserver(() => requestAnimationFrame(renderSwarm)).observe($('#st-swarm'));

    setAmount(st.amount, true);
    render();
  }

  document.addEventListener('klaro:data', init);
})();
