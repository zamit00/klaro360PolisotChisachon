/* Klaro360 — data layer: loads and normalizes Bituach-Net style JSON */
(function (root) {
  'use strict';

  // Ordered: more specific prefixes first.
  const COMPANY_RULES = [
    [/^(אי\.?\s?די\.?\s?אי|איי\.?\s?די\.?\s?איי)/, 'איי.די.איי'],
    [/^הפניקס/, 'הפניקס'],
    [/^אקסלנס/, 'אקסלנס'],
    [/^איילון/, 'איילון'],
    [/^הכשרה/, 'הכשרה'],
    [/^הראל/, 'הראל'],
    [/^כלל/, 'כלל'],
    [/^מגדל/, 'מגדל'],
    [/^מנורה/, 'מנורה מבטחים'],
  ];

  function companyOf(name) {
    const n = String(name || '').trim();
    for (const [re, c] of COMPANY_RULES) if (re.test(n)) return c;
    return 'אחר';
  }

  const num = (v) => {
    if (v === null || v === undefined || v === '') return null;
    const f = parseFloat(v);
    return Number.isFinite(f) ? f : null;
  };
  // In the source, 0 means "no data" for these fields.
  const numNZ = (v) => { const f = num(v); return f === 0 ? null : f; };

  const COMPOSITION_RANGE = [4701, 4710]; // asset classes, sum ≈ 100%

  function normalize(raw) {
    const groups = {};
    let maxYm = 0;

    const funds = raw.map((r) => {
      const monthly = [];
      for (let i = 1; i <= 12; i++) {
        const s = r['tesua' + i];
        if (!s) continue;
        const [v, ym] = String(s).split('=');
        const val = num(v), y = parseInt(ym, 10);
        if (val === null || !y) continue;
        monthly.push({ ym: y, val });
        if (y > maxYm) maxYm = y;
      }
      monthly.sort((a, b) => a.ym - b.ym);

      const assets = {};
      Object.keys(r).forEach((k) => {
        const m = k.match(/^kvutzaSug(\d+)$/);
        if (!m) return;
        const code = +m[1];
        const pct = num(r['kvutzaAhuz' + code]);
        const amt = num(r['kvutzaSchum' + code]);
        assets[code] = { code, label: String(r[k]).trim(), pct, amt };
        groups[code] = String(r[k]).trim();
      });

      const composition = Object.values(assets)
        .filter((a) => a.code >= COMPOSITION_RANGE[0] && a.code <= COMPOSITION_RANGE[1] && a.pct)
        .sort((a, b) => b.pct - a.pct);

      const y36 = numNZ(r.tesuam36), s36 = numNZ(r.stiya36);
      const y60 = numNZ(r.tesuam60), s60 = numNZ(r.stiya60);

      return {
        id: String(r.mh),
        name: String(r.shemkupa || '').replace(/\s+/g, ' ').trim(),
        company: companyOf(r.shemkupa),
        track: r.mas || 'אחר',
        risk: (r.ramatsikon || '').trim() || 'לא צוין',
        description: r.masOfi || '',
        product: r.mozar || '',
        y12: numNZ(r.tesuam),
        ytd: num(r.tesuaMitchilatshana),
        last: num(r.tusaAharona),
        y36, y60,
        sd36: s36, sd60: s60,
        sharpe: numNZ(r.sharp),
        fee: numNZ(r.dmeyNihul),
        aum: num(r.yitra), // ₪ millions
        rr36: y36 !== null && s36 ? y36 / s36 : null,
        rr60: y60 !== null && s60 ? y60 / s60 : null,
        eqExp: num(r.kvutzaAhuz4751),
        fxAssets: num(r.kvutzaAhuz4752),
        fxExp: num(r.kvutzaAhuz4753),
        domesticPct: num(r.kvutzaAhuz4731),
        foreignPct: num(r.kvutzaAhuz4732),
        tradablePct: num(r.kvutzaAhuz4721),
        nonTradablePct: num(r.kvutzaAhuz4722),
        monthly,
        assets,
        composition,
      };
    });

    // Last-month return only when the fund reported for the latest period.
    funds.forEach((f) => {
      const lastPt = f.monthly[f.monthly.length - 1];
      f.lastMonth = lastPt && lastPt.ym === maxYm ? lastPt.val : null;
    });

    return { funds, asOf: maxYm, groups };
  }

  // Metrics used for the "% above track average" score (as in the gemelApix reference).
  const SCORE_HIGHER = ['y12', 'ytd', 'lastMonth', 'y36', 'y60', 'sharpe', 'rr36', 'rr60'];
  const SCORE_LOWER = ['sd36', 'sd60'];

  /** Adds per-track averages, rank by 12m return and above-average score to every fund. */
  function enrich(funds) {
    const byTrack = new Map();
    funds.forEach((f) => { if (!byTrack.has(f.track)) byTrack.set(f.track, []); byTrack.get(f.track).push(f); });

    const keys = [...SCORE_HIGHER, ...SCORE_LOWER, 'fee', 'eqExp', 'fxExp', 'aum'];
    const averages = new Map();
    byTrack.forEach((list, track) => {
      const a = { count: list.length };
      keys.forEach((k) => { a[k] = avg(list, k); });
      averages.set(track, a);

      const ranked = list.filter((f) => f.y12 !== null).sort((x, y) => y.y12 - x.y12);
      ranked.forEach((f, i) => { f.rank = i + 1; f.rankOf = ranked.length; });
      list.forEach((f) => {
        if (f.rank === undefined) { f.rank = null; f.rankOf = ranked.length; }
        let above = 0, total = 0;
        SCORE_HIGHER.forEach((k) => { if (f[k] !== null && a[k] !== null) { total++; if (f[k] > a[k]) above++; } });
        SCORE_LOWER.forEach((k) => { if (f[k] !== null && a[k] !== null) { total++; if (f[k] < a[k]) above++; } });
        f.score = total >= 3 ? Math.round((above / total) * 100) : null;
        f.scoreBase = total;
      });
    });
    return averages;
  }

  // Average of a metric over a set of funds, ignoring missing values.
  function avg(funds, key) {
    const v = funds.map((f) => f[key]).filter((x) => x !== null && x !== undefined);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }

  async function load(url) {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return normalize(await res.json());
  }

  const api = { normalize, enrich, load, avg, companyOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KlaroData = api;
})(typeof window !== 'undefined' ? window : globalThis);
