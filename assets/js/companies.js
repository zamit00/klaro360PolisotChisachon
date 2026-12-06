/* Klaro360 — company comparison (savings policies only).
   Logic follows gemelApix hashMenahalot: (1) companies within one track, (2) head-to-head
   between two companies across all tracks, by each company's best 12-month fund per track. */
(function () {
  'use strict';

  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  let K; // shared helpers from app.js (window.Klaro)

  const GROUPS = {
    returns: {
      label: 'תשואות',
      cols: [
        { key: 'lastMonth', label: 'חודש אחרון', kind: 'pct', opt: true },
        { key: 'y12', label: '12 חודשים', kind: 'pct' },
        { key: 'y36', label: '3 שנים', kind: 'pct' },
        { key: 'y60', label: '5 שנים', kind: 'pct' },
      ],
    },
    exposure: {
      label: 'חשיפות',
      cols: [
        { key: 'eqExp', label: 'חשיפה למניות', kind: 'plain', neutral: true },
        { key: 'fxAssets', label: 'חשיפה לחו״ל', kind: 'plain', neutral: true },
        { key: 'fxExp', label: 'חשיפה למט״ח', kind: 'plain', neutral: true },
      ],
    },
    risk: {
      label: 'סיכון ועלות',
      cols: [
        { key: 'sd36', label: 'סטיית תקן 3ש׳', kind: 'dec', lower: true },
        { key: 'sd60', label: 'סטיית תקן 5ש׳', kind: 'dec', lower: true, opt: true },
        { key: 'sharpe', label: 'שארפ', kind: 'dec' },
        { key: 'fee', label: 'דמי ניהול', kind: 'plain', lower: true },
      ],
    },
  };
  const CHART_PERIODS = { y12: '12 חודשים', y36: '3 שנים', y60: '5 שנים' };

  const st = { track: 'כללי', companies: new Set(), leadersOnly: false, group: 'returns', period: 'y12' };

  /* ---------- helpers ---------- */
  const fmt = (kind, v) => {
    if (v === null || v === undefined) return K.NA;
    if (kind === 'pct') return K.fmtPct(v);
    if (kind === 'plain') return K.ltr(K.nf2.format(v) + '%');
    return K.fmtDec(v);
  };
  const byY12 = (a, b) => (b.y12 ?? -Infinity) - (a.y12 ?? -Infinity);
  const fundsIn = (track) => K.funds.filter((f) => f.track === track);
  const companiesIn = (list) => {
    const m = new Map();
    list.forEach((f) => m.set(f.company, (m.get(f.company) || 0) + 1));
    return [...m].sort((a, b) => a[0].localeCompare(b[0], 'he'));
  };
  /** A company's leading fund in a track = highest 12-month return (as in the reference). */
  const leaderOf = (list, company) => list.filter((f) => f.company === company && f.y12 !== null).sort(byY12)[0] || null;

  /* ======================================================================
     1) Companies within a track
     ====================================================================== */
  function initTrackTab() {
    const tracks = [...new Set(K.funds.map((f) => f.track))]
      .filter((t) => companiesIn(fundsIn(t)).length >= 2)
      .sort((a, b) => K.trackRank(a) - K.trackRank(b));
    $('#co-track').innerHTML = tracks.map((t) => `<option value="${K.esc(t)}">${K.esc(K.trackLabel(t))}</option>`).join('');
    if (!tracks.includes(st.track)) st.track = tracks[0];
    $('#co-track').value = st.track;

    $('#co-track').addEventListener('change', (e) => { st.track = e.target.value; st.companies.clear(); renderCompanyChips(); renderTrack(); });
    $('#co-companies').addEventListener('change', onCompanyToggle);
    $('#co-track-result').addEventListener('click', onTrackResultClick);
    $('#co-track-result').addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-id]')) { e.preventDefault(); K.openDetail(e.target.dataset.id, e.target); }
    });
    renderCompanyChips();
    renderTrack();
  }

  function renderCompanyChips() {
    const list = companiesIn(fundsIn(st.track));
    if (!st.companies.size) list.forEach(([c]) => st.companies.add(c));
    const all = list.every(([c]) => st.companies.has(c));
    $('#co-companies').innerHTML =
      `<label class="co-chip co-chip-all"><input type="checkbox" value="__all" ${all ? 'checked' : ''}><span>כל החברות</span></label>` +
      list.map(([c, n]) => `<label class="co-chip"><input type="checkbox" value="${K.esc(c)}" ${st.companies.has(c) ? 'checked' : ''}><span>${K.esc(c)} <small>${n}</small></span></label>`).join('');
  }

  function onCompanyToggle(e) {
    const v = e.target.value;
    const list = companiesIn(fundsIn(st.track)).map(([c]) => c);
    if (v === '__all') {
      st.companies = new Set(e.target.checked ? list : []);
    } else if (e.target.checked) st.companies.add(v);
    else st.companies.delete(v);
    renderCompanyChips();
    renderTrack();
  }

  function onTrackResultClick(e) {
    const g = e.target.closest('[data-group]');
    if (g) { st.group = g.dataset.group; renderTrack(); return; }
    const p = e.target.closest('[data-period]');
    if (p) { st.period = p.dataset.period; renderTrack(); return; }
    if (e.target.closest('#co-leaders')) { st.leadersOnly = e.target.checked; renderTrack(); return; }
    const row = e.target.closest('[data-id]');
    if (row) K.openDetail(row.dataset.id, row);
  }

  function selectedFunds() {
    const list = fundsIn(st.track).filter((f) => st.companies.has(f.company));
    if (!st.leadersOnly) return list.sort(byY12);
    return [...st.companies].map((c) => leaderOf(list, c)).filter(Boolean).sort(byY12);
  }

  function bestOf(list, col) {
    if (col.neutral) return null;
    const vals = list.map((f) => f[col.key]).filter((v) => v !== null);
    if (vals.length < 2) return null;
    return col.lower ? Math.min(...vals) : Math.max(...vals);
  }

  function trackTableHtml(list) {
    const g = GROUPS[st.group];
    const best = Object.fromEntries(g.cols.map((c) => [c.key, bestOf(list, c)]));
    const head = g.cols.map((c) => `<th scope="col" class="num${c.opt ? ' co-opt' : ''}">${c.label}</th>`).join('');
    const rows = list.map((f) => `<tr class="fund-row" data-id="${K.esc(f.id)}" tabindex="0">
        <td class="co-name">${K.companyLogo(f.company, 'sm')}<div><strong>${K.esc(f.company)}</strong><span>${K.esc(f.name)}</span></div></td>
        ${g.cols.map((c) => `<td class="num${c.opt ? ' co-opt' : ''}${best[c.key] !== null && f[c.key] === best[c.key] ? ' is-best' : ''}">${fmt(c.kind, f[c.key])}</td>`).join('')}
      </tr>`).join('');
    return `<div class="co-table-wrap"><table class="co-table">
      <thead><tr><th scope="col">חברה ומסלול</th>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function trackChartHtml(list) {
    const key = st.period;
    const rows = list.filter((f) => f[key] !== null)
      .sort((a, b) => b[key] - a[key])
      .map((f) => ({ id: f.id, label: `${f.company} · ${f.name}`, logo: K.companyLogo(f.company, 'sm'), val: f[key], display: K.fmtPct(f[key]), text: String(f[key]) }));
    const avg = K.trackAvg.get(st.track)?.[key];
    return window.KlaroCharts.rankBars(rows, avg, 'ממוצע המסלול');
  }

  function renderTrack() {
    const out = $('#co-track-result');
    if (!st.companies.size) { out.innerHTML = '<p class="co-empty">בחרו לפחות חברה אחת להשוואה.</p>'; return; }
    const list = selectedFunds();
    const avg = K.trackAvg.get(st.track) || {};
    const leaders = [...st.companies].map((c) => leaderOf(fundsIn(st.track), c)).filter(Boolean).sort(byY12);
    const top = leaders[0];

    out.innerHTML = `
      <div class="co-summary">
        <div class="co-stat"><span>מסלולים מוצגים</span><b>${K.ltr(list.length)}</b></div>
        <div class="co-stat"><span>ממוצע 12 ח׳ במסלול</span><b>${K.fmtPct(avg.y12)}</b></div>
        ${top ? `<div class="co-stat co-stat-wide"><span>המוביל ל-12 חודשים</span><b class="co-leader">${K.companyLogo(top.company, 'sm')}${K.esc(top.company)} ${K.fmtPct(top.y12)}</b></div>` : ''}
      </div>
      <div class="co-toolbar">
        <div class="segmented seg-sm" role="group" aria-label="קבוצת נתונים">
          ${Object.entries(GROUPS).map(([k, g]) => `<button type="button" class="seg${st.group === k ? ' is-active' : ''}" data-group="${k}" aria-pressed="${st.group === k}">${g.label}</button>`).join('')}
        </div>
        <label class="co-toggle"><input type="checkbox" id="co-leaders" ${st.leadersOnly ? 'checked' : ''}><span>רק המסלול המוביל של כל חברה</span></label>
      </div>
      <div class="co-split">
        <div class="co-card">${trackTableHtml(list)}
          <p class="co-note muted">בירוק: הערך הטוב ביותר בעמודה${st.group === 'exposure' ? ' (בחשיפות אין "טוב" או "רע", ולכן אין הדגשה)' : ''}. לחצו על שורה לפירוט המסלול.</p>
        </div>
        <div class="co-card">
          <div class="co-chart-head"><h3>דירוג לפי תשואה</h3>
            <div class="ins-metrics">${Object.entries(CHART_PERIODS).map(([k, l]) => `<button type="button" class="pill${st.period === k ? ' is-active' : ''}" data-period="${k}" aria-pressed="${st.period === k}">${l}</button>`).join('')}</div>
          </div>
          ${trackChartHtml(list)}
        </div>
      </div>`;
  }

  /* ======================================================================
     2) Head to head
     ====================================================================== */
  function initH2H() {
    const totals = new Map();
    K.funds.forEach((f) => totals.set(f.company, (totals.get(f.company) || 0) + (f.aum || 0)));
    const byName = [...totals.keys()].sort((a, b) => a.localeCompare(b, 'he'));
    const opts = byName.map((c) => `<option value="${K.esc(c)}">${K.esc(c)}</option>`).join('');
    $('#h2h-a').innerHTML = opts;
    $('#h2h-b').innerHTML = opts;
    const [first, second] = [...totals].sort((a, b) => b[1] - a[1]).map(([c]) => c); // two largest by assets
    $('#h2h-a').value = first;
    $('#h2h-b').value = second;
    $('#h2h-a').addEventListener('change', renderH2H);
    $('#h2h-b').addEventListener('change', renderH2H);
    $('#h2h-result').addEventListener('click', (e) => { const r = e.target.closest('[data-id]'); if (r) K.openDetail(r.dataset.id, r); });
    renderH2H();
  }

  function computeH2H(a, b) {
    const tracks = [...new Set(K.funds.map((f) => f.track))].sort((x, y) => K.trackRank(x) - K.trackRank(y));
    const winsA = [], winsB = [], ties = [], onlyA = [], onlyB = [];
    tracks.forEach((t) => {
      const list = fundsIn(t);
      const fa = leaderOf(list, a), fb = leaderOf(list, b);
      if (fa && fb) {
        const row = { track: t, A: fa, B: fb };
        if (fa.y12 > fb.y12) winsA.push(row); else if (fb.y12 > fa.y12) winsB.push(row); else ties.push(row);
      } else if (fa) onlyA.push(t);
      else if (fb) onlyB.push(t);
    });
    return { winsA, winsB, ties, onlyA, onlyB };
  }

  function duelCard(row, leadName) {
    const cols = [['y12', '12 ח׳'], ['y36', '3 שנים'], ['y60', '5 שנים']];
    const line = (f, other) => `<tr class="fund-row${f.company === leadName ? ' is-lead' : ''}" data-id="${K.esc(f.id)}" tabindex="0">
        <td class="co-name">${K.companyLogo(f.company, 'sm')}<div><strong>${K.esc(f.company)}</strong><span>${K.esc(f.name)}</span></div></td>
        ${cols.map(([k]) => `<td class="num${f[k] !== null && (other[k] === null || f[k] > other[k]) ? ' is-best' : ''}">${K.fmtPct(f[k])}</td>`).join('')}
      </tr>`;
    return `<article class="duel">
      <h4>${K.esc(K.trackLabel(row.track))}</h4>
      <table class="co-table duel-table">
        <thead><tr><th scope="col">חברה</th>${cols.map(([, l]) => `<th scope="col" class="num">${l}</th>`).join('')}</tr></thead>
        <tbody>${line(row.A, row.B)}${line(row.B, row.A)}</tbody>
      </table></article>`;
  }

  function renderH2H() {
    const a = $('#h2h-a').value, b = $('#h2h-b').value;
    const out = $('#h2h-result');
    if (a === b) { out.innerHTML = '<p class="co-empty">נדרש לבחור שתי חברות שונות.</p>'; return; }
    const r = computeH2H(a, b);
    const total = r.winsA.length + r.winsB.length + r.ties.length;
    if (!total) { out.innerHTML = '<p class="co-empty">אין מסלולים משותפים לשתי החברות.</p>'; return; }
    const pctA = Math.round((r.winsA.length / total) * 100);
    const pctB = Math.round((r.winsB.length / total) * 100);

    const section = (title, rows, lead) => rows.length
      ? `<div class="duel-col"><h3>${title} <span class="muted">(${K.ltr(rows.length)})</span></h3>${rows.map((x) => duelCard(x, lead)).join('')}</div>`
      : `<div class="duel-col"><h3>${title}</h3><p class="co-empty">אין מסלולים.</p></div>`;
    const only = (name, list) => list.length ? `<p><strong>רק ל${K.esc(name)}:</strong> ${list.map((t) => K.esc(K.trackLabel(t))).join(' · ')}</p>` : '';

    out.innerHTML = `
      <div class="score">
        <div class="score-side">${K.companyLogo(a, 'lg')}<b>${K.ltr(r.winsA.length)}</b><span>מסלולים ש${K.esc(a)} מובילה</span></div>
        <div class="score-mid">
          <div class="score-bar" role="img" aria-label="${K.esc(a)} מובילה ב-${r.winsA.length} מסלולים, ${K.esc(b)} ב-${r.winsB.length}, מתוך ${total}">
            <span class="sa" style="width:${pctA}%"></span><span class="st" style="width:${100 - pctA - pctB}%"></span><span class="sb" style="width:${pctB}%"></span>
          </div>
          <p class="muted">מתוך ${K.ltr(total)} מסלולים משותפים${r.ties.length ? ` · ${K.ltr(r.ties.length)} בתיקו` : ''}</p>
        </div>
        <div class="score-side">${K.companyLogo(b, 'lg')}<b>${K.ltr(r.winsB.length)}</b><span>מסלולים ש${K.esc(b)} מובילה</span></div>
      </div>
      <p class="co-note muted">בכל מסלול מושווה המסלול המוביל של כל חברה (התשואה הגבוהה ביותר ל-12 חודשים). המוביל נקבע לפי 12 חודשים, ובירוק מסומן הערך הגבוה בכל תקופה.</p>
      <div class="duels">
        ${section(`היכן ${K.esc(a)} מובילה`, r.winsA, a)}
        ${section(`היכן ${K.esc(b)} מובילה`, r.winsB, b)}
      </div>
      ${r.onlyA.length || r.onlyB.length ? `<div class="co-only">${only(a, r.onlyA)}${only(b, r.onlyB)}</div>` : ''}`;
  }

  /* ---------- tabs ---------- */
  function initTabs() {
    $('#co-tabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (!b) return;
      document.querySelectorAll('#co-tabs .seg').forEach((x) => {
        const on = x === b;
        x.classList.toggle('is-active', on);
        x.setAttribute('aria-selected', String(on));
      });
      $('#co-panel-track').hidden = b.dataset.tab !== 'track';
      $('#co-panel-h2h').hidden = b.dataset.tab !== 'h2h';
    });
  }

  document.addEventListener('klaro:data', () => {
    K = window.Klaro;
    if (!K || !$('#companies')) return;
    initTabs();
    initTrackTab();
    initH2H();
  });
})();
