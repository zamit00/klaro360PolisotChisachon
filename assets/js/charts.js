/* Klaro360 — lightweight SVG charts (no dependencies) */
(function (root) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const PALETTE = ['#2563EB', '#06B6D4', '#14B8A6', '#22C55E', '#84CC16', '#EAB308', '#F59E0B', '#F97316', '#1E3A8A', '#94A3B8'];
  const HEB_MONTHS = ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'];

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const monthLabel = (ym) => HEB_MONTHS[(ym % 100) - 1] + ' ' + String(Math.floor(ym / 100)).slice(2);

  /** Monthly returns bar chart. Chronological left → right (LTR axis, standard for time series). */
  function monthlyBars(points) {
    if (!points.length) return '<p class="muted">אין נתוני תשואה חודשית.</p>';
    const W = 480, H = 220, padT = 26, padB = 36, padX = 4;
    const vals = points.map((p) => p.val);
    const max = Math.max(0.5, ...vals.map(Math.abs));
    const plotH = H - padT - padB;
    const zeroY = padT + plotH / 2;
    const scale = (plotH / 2) / max;
    const step = (W - padX * 2) / points.length;
    const bw = Math.min(28, step * 0.66);

    let bars = '';
    points.forEach((p, i) => {
      const x = padX + i * step + (step - bw) / 2;
      const h = Math.max(1, Math.abs(p.val) * scale);
      const y = p.val >= 0 ? zeroY - h : zeroY;
      const cls = p.val >= 0 ? 'bar bar-pos' : 'bar bar-neg';
      const ty = p.val >= 0 ? y - 6 : y + h + 13;
      bars += `<g><title>${esc(monthLabel(p.ym))}: ${p.val.toFixed(2)}%</title>` +
        `<rect class="${cls}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="3"/>` +
        `<text x="${(x + bw / 2).toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="middle" style="font-size:14px;font-weight:600;fill:${p.val >= 0 ? '#047857' : '#B91C1C'}">${p.val.toFixed(1)}</text>` +
        `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 10}" text-anchor="middle" style="font-size:14px">${esc(HEB_MONTHS[(p.ym % 100) - 1])}</text></g>`;
    });
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" direction="ltr" role="img" aria-label="תשואה חודשית ב-12 החודשים האחרונים">` +
      `<line class="axis" x1="0" x2="${W}" y1="${zeroY}" y2="${zeroY}"/>${bars}</svg>`;
  }

  /** Donut chart + legend for asset composition. */
  function donut(items) {
    if (!items.length) return '<p class="muted">אין נתוני הרכב נכסים.</p>';
    const R = 80, r = 52, C = 100;
    const total = items.reduce((a, b) => a + b.pct, 0) || 1;
    let angle = -Math.PI / 2;
    let paths = '';
    items.forEach((it, i) => {
      const frac = it.pct / total;
      const a2 = angle + frac * Math.PI * 2;
      const large = frac > 0.5 ? 1 : 0;
      const p = (rad, ang) => `${(C + rad * Math.cos(ang)).toFixed(2)} ${(C + rad * Math.sin(ang)).toFixed(2)}`;
      const d = frac >= 0.9999
        ? `M ${C} ${C - R} A ${R} ${R} 0 1 1 ${C - 0.01} ${C - R} L ${C - 0.01} ${C - r} A ${r} ${r} 0 1 0 ${C} ${C - r} Z`
        : `M ${p(R, angle)} A ${R} ${R} 0 ${large} 1 ${p(R, a2)} L ${p(r, a2)} A ${r} ${r} 0 ${large} 0 ${p(r, angle)} Z`;
      paths += `<path d="${d}" fill="${PALETTE[i % PALETTE.length]}"><title>${esc(it.label)}: ${it.pct.toFixed(1)}%</title></path>`;
      angle = a2;
    });
    const legend = items.map((it, i) =>
      `<li><i style="background:${PALETTE[i % PALETTE.length]}"></i><span>${esc(it.label)}</span><b><bdi dir="ltr">${it.pct.toFixed(1)}%</bdi></b></li>`
    ).join('');
    return `<div class="donut-wrap"><svg class="chart" viewBox="0 0 200 200" role="img" aria-label="הרכב נכסים">${paths}</svg><ul class="legend">${legend}</ul></div>`;
  }

  /** Semi-circular gauge, 0–100%. */
  function gauge(pct, color) {
    const v = pct === null || pct === undefined ? null : Math.max(0, Math.min(100, pct));
    const R = 40, len = Math.PI * R;
    const dash = v === null ? 0 : (v / 100) * len;
    return `<svg class="chart" direction="ltr" viewBox="0 0 100 60" role="img" aria-label="${v === null ? 'אין נתון' : v.toFixed(1) + '%'}">` +
      `<path d="M10 55 A40 40 0 0 1 90 55" fill="none" stroke="#EEF2F7" stroke-width="10" stroke-linecap="round"/>` +
      `<path d="M10 55 A40 40 0 0 1 90 55" fill="none" stroke="${color}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${dash.toFixed(1)} ${len.toFixed(1)}"/>` +
      `<text x="50" y="52" text-anchor="middle" style="font-size:15px;font-weight:700;fill:#14254F">${v === null ? '—' : v.toFixed(0) + '%'}</text></svg>`;
  }

  /**
   * Ranked horizontal bars (HTML, RTL-friendly). rows: [{id, label, logo, val, display}]
   * Bars grow from a shared zero line; an optional average marker is drawn across all rows.
   */
  function rankBars(rows, avgVal, avgLabel) {
    if (!rows.length) return '<p class="muted">אין נתונים לתקופה זו.</p>';
    const vals = rows.map((r) => r.val);
    const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
    const range = hi - lo || 1;
    const pos = (v) => ((v - lo) / range) * 100; // % from inline-start
    const zero = pos(0);
    const items = rows.map((r) => {
      const start = r.val >= 0 ? zero : pos(r.val);
      const width = Math.max(0.6, Math.abs(r.val) / range * 100);
      return `<li class="rb-row" data-id="${esc(r.id)}" tabindex="0" role="button" aria-label="${esc(r.label)}: ${esc(r.text)}">
        <span class="rb-label">${r.logo}<span class="rb-name" title="${esc(r.label)}">${esc(r.label)}</span></span>
        <span class="rb-track"><span class="rb-bar ${r.val < 0 ? 'neg' : ''}" style="inset-inline-start:${start.toFixed(2)}%;width:${width.toFixed(2)}%"></span></span>
        <span class="rb-val">${r.display}</span>
      </li>`;
    }).join('');
    const avgMark = avgVal === null || avgVal === undefined ? '' :
      `<span class="rb-avg" style="inset-inline-start:${pos(avgVal).toFixed(2)}%" title="${esc(avgLabel)}"></span>`;
    return `<div class="rank-bars"><div class="rb-overlay" aria-hidden="true"><span class="rb-zero" style="inset-inline-start:${zero.toFixed(2)}%"></span>${avgMark}</div><ol class="rb-list">${items}</ol></div>`;
  }

  /** Risk (x) vs return (y) scatter. points: [{id, label, x, y}] */
  function scatter(points, avg, xLabel, yLabel) {
    if (points.length < 2) return '<p class="muted">אין מספיק מסלולים עם נתוני 3 שנים להצגת הגרף.</p>';
    const W = 480, H = 320, L = 48, R = 16, T = 16, B = 44;
    const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
    const pad = (a, b) => { const d = (b - a) || 1; return [a - d * 0.08, b + d * 0.08]; };
    const [x0, x1] = pad(Math.min(...xs), Math.max(...xs));
    const [y0, y1] = pad(Math.min(0, ...ys), Math.max(...ys));
    const sx = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
    const sy = (v) => H - B - ((v - y0) / (y1 - y0)) * (H - T - B);
    const ticks = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

    let grid = '';
    ticks(y0, y1, 4).forEach((v) => {
      grid += `<line x1="${L}" x2="${W - R}" y1="${sy(v).toFixed(1)}" y2="${sy(v).toFixed(1)}" stroke="#EEF2F7"/>` +
        `<text x="${L - 6}" y="${(sy(v) + 4).toFixed(1)}" text-anchor="end" style="font-size:12px">${v.toFixed(0)}%</text>`;
    });
    ticks(x0, x1, 4).forEach((v) => {
      grid += `<text x="${sx(v).toFixed(1)}" y="${H - B + 18}" text-anchor="middle" style="font-size:12px">${v.toFixed(1)}</text>`;
    });
    const avgLines = avg && avg.x !== null && avg.y !== null
      ? `<line x1="${sx(avg.x).toFixed(1)}" x2="${sx(avg.x).toFixed(1)}" y1="${T}" y2="${H - B}" stroke="#94A3B8" stroke-dasharray="4 4"/>` +
        `<line x1="${L}" x2="${W - R}" y1="${sy(avg.y).toFixed(1)}" y2="${sy(avg.y).toFixed(1)}" stroke="#94A3B8" stroke-dasharray="4 4"/>` +
        `<text x="${L + 8}" y="${T + 12}" text-anchor="start" style="font-size:12px;font-weight:600;fill:#047857">תשואה גבוהה · סיכון נמוך</text>`
      : '';
    const dots = points.map((p) => {
      const good = avg && p.y >= avg.y && p.x <= avg.x;
      return `<g class="sc-dot" data-id="${esc(p.id)}" tabindex="0" role="button"><title>${esc(p.label)}\nתשואה: ${p.y.toFixed(2)}% · סטיית תקן: ${p.x.toFixed(2)}</title>` +
        `<circle cx="${sx(p.x).toFixed(1)}" cy="${sy(p.y).toFixed(1)}" r="7" fill="${good ? '#22C55E' : '#2563EB'}" fill-opacity=".8" stroke="#fff" stroke-width="2"/></g>`;
    }).join('');
    return `<svg class="chart scatter" viewBox="0 0 ${W} ${H}" direction="ltr" role="img" aria-label="${esc(yLabel)} מול ${esc(xLabel)}">${grid}` +
      `<line class="axis" x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}"/>${avgLines}${dots}` +
      `<text x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle" style="font-size:12px;font-weight:600">${esc(xLabel)}</text>` +
      `<text x="12" y="${(T + H - B) / 2}" text-anchor="middle" transform="rotate(-90 12 ${(T + H - B) / 2})" style="font-size:12px;font-weight:600">${esc(yLabel)}</text></svg>`;
  }

  root.KlaroCharts = { monthlyBars, donut, gauge, rankBars, scatter, monthLabel, esc };
})(window);
