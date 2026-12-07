/* Klaro360 — clearing-house portfolio analysis (summary, risk fit, fees, returns, gaps).
   The logic follows gemelApix's advanced analysis, with its inconsistencies fixed:
   - one product→market table (savings policies are benchmarked against Bituach-Net data);
   - one standard-deviation weighting (5y 60% + 3y 40%) for both the track and the product thresholds;
   - fee checks read the fields the parser actually produces;
   - relative return gaps divide by |average| (a negative average no longer flips the verdict);
   - client and market tracks are classified by the same function.
   Pure functions over plain data; market JSON is fetched lazily, only when a file is analysed.
   Browser: window.KlaroMislaka · Node: module.exports (tests). */
(function (root) {
  'use strict';

  /* ---------- Products ---------- */
  // kind: capital (הוני) | annuity (קצבה) | risk (ביטוח בלבד). mozar/set: market benchmark, when one exists.
  const PRODUCTS = {
    '1': { kind: 'annuity', mozar: 'פוליסות חסכון', set: 'B', short: 'ביטוח מנהלים' },
    '2': { kind: 'annuity', mozar: 'קרנות חדשות', set: 'P', short: 'קרן פנסיה' },
    '2_1': { kind: 'annuity', mozar: null, set: null, short: 'פנסיה ותיקה' },
    '2_2': { kind: 'annuity', mozar: 'קרנות חדשות', set: 'P', short: 'פנסיה חדשה' },
    '3': { kind: 'annuity', mozar: 'תגמולים ואישית לפיצויים', set: 'M', short: 'קופת גמל' },
    '4': { kind: 'capital', mozar: 'קרנות השתלמות', set: 'M', short: 'קרן השתלמות' },
    '5': { kind: 'capital', mozar: 'פוליסות חסכון', set: 'B', short: 'פוליסת חיסכון' },
    '6': { kind: 'risk', mozar: null, set: null, short: 'ביטוח סיכון' },
    '7': { kind: 'risk', mozar: null, set: null, short: 'ביטוח משכנתא' },
    '8': { kind: 'risk', mozar: null, set: null, short: 'סיכון קולקטיבי' },
    '9': { kind: 'capital', mozar: 'קופת גמל להשקעה', set: 'M', short: 'גמל להשקעה' },
    '10': { kind: 'capital', mozar: 'קופת גמל להשקעה - חסכון לילד', set: 'M', short: 'חיסכון לכל ילד' },
  };
  const DATA_FILES = { M: 'dataJasonM.json', P: 'dataJasonP.json', B: 'dataJasonB.json' };
  const GENERAL_POPULATION = 'כלל האוכלוסיה';
  // New pension funds publish no fee data; a common market benchmark is used and labelled as such.
  const PENSION_FEE_BENCHMARK = { deposit: 1.6, balance: 0.16 };
  // Fallback risk by track type (gemelApix ofihashkaa.xml), used when no deviation data exists.
  const TYPE_RISK_TEXT = {
    'כללי': 'בינונית', 'מניות': 'גבוהה', 'עוקב מדד s&p 500': 'גבוהה', 'אשראי ואג"ח': 'נמוכה עד בינונית',
    'כספי (שקלי)': 'נמוכה מאוד', 'עוקב מדדים - גמיש': 'בינונית עד גבוהה', 'אג"ח ממשלות': 'נמוכה',
    'הלכה יהודית': 'בינונית', 'עוקב מדדי אג"ח': 'נמוכה עד בינונית', 'עוקב מדדי מניות': 'גבוהה',
    'אג"ח סחיר': 'נמוכה עד בינונית', 'מניות סחיר': 'גבוהה', 'משולב סחיר': 'בינונית',
    'עד 50': 'גבוהה', '50-60': 'בינונית', '60 ומעלה': 'נמוכה',
    'סיכון מועט': 'נמוכה', 'סיכון בינוני': 'בינונית', 'סיכון מוגבר': 'גבוהה',
  };
  const RISK_LEVELS = ['נמוך', 'בינוני', 'גבוה'];

  /* ---------- Track classification ----------
     Market funds carry a curated type (`mas`). Track names in clearing-house files do not, so they are
     classified here. Based on gemelApix getMaslulType, fixed for "לבני 50 ומטה" (was 50-60), "פנסיה כללית"
     (the fund kind, not the "כללי" track), unquoted אגח, index trackers without the word עוקב, and more.
     Checked against `mas` on every public fund name (see README). */
  function getMaslulType(name) {
    if (!name) return 'כללי';
    const n = ' ' + String(name).replace(/[״”“]/g, '"').replace(/אגח/g, 'אג"ח').replace(/\s+/g, ' ').trim() + ' ';
    const has = (s) => n.includes(s);
    const re = (r) => r.test(n);
    const kids = re(/לילד|חוסכים המעדיפים/);
    if (kids && has('מועט')) return 'סיכון מועט';
    if (kids && has('מוגבר')) return 'סיכון מוגבר';
    if (kids && has('בינוני')) return 'סיכון בינוני';
    if (re(/50\s*ומטה|עד\s*(גיל\s*)?50(?!\d)/)) return 'עד 50';
    if (re(/50\s*(עד|-|–)\s*60/)) return '50-60';
    if (re(/60\s*ומעלה|מגיל\s*60/)) return '60 ומעלה';
    if (has('שריעה') || has('איסלאמ')) return 'הלכה איסלאמית';
    if (has('הלכ')) return 'הלכה יהודית';
    if (has('קיימות')) return 'קיימות';
    if (re(/S&P\s*500|s&p\s*500|500/i)) return 'עוקב מדד s&p 500';
    if (has('גמיש') && (has('עוקב') || has('מדד'))) return 'עוקב מדדים - גמיש';
    if (has('משולב סחיר')) return 'משולב סחיר';
    if (has('ממשלות')) return 'אג"ח ממשלות';
    if (re(/כספי|שקלי|שיקלי/) && !has('מניות')) return 'כספי (שקלי)';
    const bond = has('אג"ח'), stock = has('מניות') && !has('ללא מניות'), traded = has('סחיר'), index = has('עוקב') || has('מדד') || has('מחקה');
    const capped = re(/(25|15|10)\s*%?\s*(אחוז\s*)?מניות|עד\s*(25|15|10)/);
    if (bond && stock && traded) return 'אג"ח סחיר עם מניות';
    if (bond && stock && index) return 'עוקב מדדי אג"ח עם מניות';
    if ((bond || has('אשראי')) && (stock || capped)) return 'אשראי ואג"ח עם מניות';
    if (bond && traded && has('ממשלתי')) return 'אג"ח ממשלתי סחיר';
    if (bond && traded) return 'אג"ח סחיר';
    if (bond && index) return 'עוקב מדדי אג"ח';
    if (has('אשראי') || bond) return 'אשראי ואג"ח';
    if (stock && index) return 'עוקב מדדי מניות';
    if (stock && traded) return 'מניות סחיר';
    if (stock) return 'מניות';
    return 'כללי';
  }

  /** Market fund id from KOD-MASLUL-HASHKAA (30 chars; the track number is positions 24–30). */
  function trackIdOf(code) {
    const d = String(code || '').replace(/\D/g, '');
    if (!d) return '';
    if (d.length >= 30) return String(Number(d.slice(23, 30)));
    return String(Number(d.length > 7 ? d.slice(-7) : d));
  }

  /* ---------- Market data ---------- */
  const numOrNull = (v) => { const n = parseFloat(v); return Number.isFinite(n) && n !== 0 ? n : null; };

  function buildMarket(raw) {
    const items = [];
    const byId = { M: new Map(), P: new Map(), B: new Map() };
    let asOf = 0;
    for (const set of Object.keys(DATA_FILES)) {
      for (const x of raw[set] || []) {
        if (!x || !x.mh || String(x.menahelet || '').includes('סלייס')) continue;
        const pop = x.ochlosiyayaad || GENERAL_POPULATION;
        const it = {
          set, id: String(x.mh), name: String(x.shemkupa || '').trim(), mozar: x.mozar,
          manager: String(x.menahelet || '').trim(),
          type: x.mas || getMaslulType(x.shemkupa),
          general: pop === GENERAL_POPULATION,
          population: pop,
          y12: numOrNull(x.tesuam), ytd: numOrNull(x.tesuaMitchilatshana), y36: numOrNull(x.tesuam36), y60: numOrNull(x.tesuam60),
          sd36: numOrNull(x.stiya36), sd60: numOrNull(x.stiya60),
          fee: numOrNull(x.dmeyNihul),
          // a policy's deposit fee of 0 is a real value (many charge none); blank means unknown
          feeDep: set === 'B' && x.dmeyNihulHafkad !== null && x.dmeyNihulHafkad !== '' && x.dmeyNihulHafkad !== undefined && Number.isFinite(+x.dmeyNihulHafkad) ? +x.dmeyNihulHafkad : numOrNull(x.dmeyNihulHafkad),
        };
        const ym = Number(String(x.tesua12 || '').split('=')[1]);
        if (ym > asOf) asOf = ym;
        items.push(it);
        byId[set].set(it.id, it);
      }
    }
    return { items, byId, asOf, cache: new Map() };
  }

  let marketPromise = null;
  /** Fetch the three market files once; a missing file degrades the analysis instead of failing it. */
  function loadMarket(base = '') {
    if (!marketPromise) {
      const get = (f) => fetch(base + f, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      marketPromise = Promise.all(Object.entries(DATA_FILES).map(([k, f]) => get(f).then((d) => [k, d])))
        .then((pairs) => {
          const raw = Object.fromEntries(pairs);
          if (!pairs.some(([, d]) => Array.isArray(d))) throw new Error('market data unavailable');
          return buildMarket(raw);
        })
        .catch((e) => { marketPromise = null; throw e; });
    }
    return marketPromise;
  }

  const mean = (arr) => (arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : null);
  /** Weighted deviation: 5y 60% + 3y 40%; whichever exists alone otherwise. */
  const sdOf = (o) => (o.sd36 && o.sd60 ? o.sd60 * 0.6 + o.sd36 * 0.4 : o.sd36 || o.sd60 || null);

  /** Averages of general-population funds of one product and track type (zero/blank values excluded). */
  function indicator(market, mozar, type) {
    const key = mozar + '|' + type;
    if (market.cache.has(key)) return market.cache.get(key);
    const peers = market.items.filter((i) => i.mozar === mozar && i.type === type && i.general);
    let out = null;
    if (peers.length) {
      out = { n: peers.length };
      for (const f of ['y12', 'ytd', 'y36', 'y60', 'sd36', 'sd60', 'fee', 'feeDep']) {
        out[f] = mean(peers.map((p) => p[f]).filter((v) => v !== null));
      }
      out.sd = sdOf(out);
    }
    market.cache.set(key, out);
    return out;
  }

  /** Product-level risk cut-offs: the deviation band around the average of its track types. */
  function riskBands(market, mozar) {
    const key = 'bands|' + mozar;
    if (market.cache.has(key)) return market.cache.get(key);
    const types = [...new Set(market.items.filter((i) => i.mozar === mozar && i.general).map((i) => i.type))];
    const sds = types.map((t) => indicator(market, mozar, t)).map((ind) => ind && ind.sd).filter((v) => v);
    let out = null;
    if (sds.length >= 3) {
      const lo = Math.min(...sds), hi = Math.max(...sds), avg = mean(sds);
      out = { low: lo + (avg - lo) * 0.66, high: hi - (hi - avg) * 0.66 };
    }
    market.cache.set(key, out);
    return out;
  }

  function riskFromText(t) {
    if (!t) return null;
    if (t.includes('נמוכ')) return 'נמוך';
    if (t.includes('בינונ')) return 'בינוני';
    if (t.includes('גבוה')) return 'גבוה';
    return null;
  }

  /* ---------- Comparisons ---------- */
  function compareFees(client, bench) {
    const diffPct = bench > 0 ? ((client - bench) / bench) * 100 : 0;
    if (diffPct <= -10) return { tone: 'good', label: 'נמוכים מהממוצע', diffPct };
    if (diffPct < 5) return { tone: 'ok', label: 'סבירים', diffPct };
    if (diffPct < 15) return { tone: 'warn', label: 'מעט גבוהים', diffPct };
    return { tone: 'bad', label: 'גבוהים', diffPct };
  }

  function compareReturns(client, avg) {
    if (client === null || avg === null || client === undefined || avg === undefined || !avg) return { tone: 'na', label: 'אין נתון להשוואה', noData: true };
    const diff = client - avg;
    const rel = (diff / Math.abs(avg)) * 100;
    const r = rel <= -10 ? ['bad', 'חלש'] : rel <= -5 ? ['warn', 'טעון שיפור'] : rel <= 5 ? ['ok', 'סביר'] : rel <= 10 ? ['good', 'טוב'] : ['great', 'טוב מאוד'];
    return { tone: r[0], label: r[1], diff, rel, noData: false };
  }

  function riskMatch(client, track) {
    if (!client || !track) return null;
    if (client === track) return { ok: true, tone: 'good', label: 'מתאים לפרופיל שלכם' };
    if (client === 'נמוך' && track === 'גבוה') return { ok: false, tone: 'bad', label: 'סיכון גבוה מדי עבורכם' };
    if (client === 'גבוה' && track === 'נמוך') return { ok: false, tone: 'warn', label: 'סיכון נמוך מדי: פוטנציאל צמיחה מוגבל' };
    return { ok: false, tone: 'warn', label: RISK_LEVELS.indexOf(track) > RISK_LEVELS.indexOf(client) ? 'מעט מעל הסיכון שבחרתם' : 'מעט מתחת לסיכון שבחרתם' };
  }

  /* ---------- Summary (no market data needed) ---------- */
  function summarize(parsed) {
    const products = Object.entries(parsed.sums)
      .map(([code, v]) => ({ code, name: PRODUCTS[code] ? PRODUCTS[code].short : code, full: '', kind: PRODUCTS[code] && PRODUCTS[code].kind, balance: v[0], projectedNoPremium: v[1], projected: v[2], pension: v[3], oldAge: v[4] }))
      .filter((p) => p.balance > 0)
      .sort((a, b) => b.balance - a.balance);
    const total = products.reduce((s, p) => s + p.balance, 0);
    const capital = products.filter((p) => p.kind === 'capital').reduce((s, p) => s + p.balance, 0);
    const annuity = products.filter((p) => p.kind === 'annuity').reduce((s, p) => s + p.balance, 0);
    const projected = products.reduce((s, p) => s + p.projected, 0);
    const pension = products.reduce((s, p) => s + p.pension, 0);

    const byProvider = new Map(), byType = new Map();
    for (const a of parsed.accounts) {
      if (a.balance <= 0) continue;
      byProvider.set(a.provider || 'לא ידוע', (byProvider.get(a.provider || 'לא ידוע') || 0) + a.balance);
      for (const t of a.tracks) byType.set(getMaslulType(t.name), (byType.get(getMaslulType(t.name)) || 0) + t.amount);
    }
    const sortEntries = (m) => [...m].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
    const age = parsed.personal.age;
    return {
      products, total, capital, annuity, projected, pension,
      providers: sortEntries(byProvider),
      trackTypes: sortEntries(byType),
      accounts: parsed.accounts.filter((a) => a.balance > 0).length,
      inactive: parsed.accounts.filter((a) => a.balance > 0 && !a.active).length,
      age, retirementAge: parsed.retirementAge,
      yearsToRetirement: age !== '' ? Math.max(0, parsed.retirementAge - age) : null,
    };
  }

  /* ---------- Per-track analysis ---------- */
  function trackRows(parsed) {
    const rows = new Map();
    for (const a of parsed.accounts) {
      for (const t of a.tracks) {
        const key = `${a.provider}|${a.number}|${a.code}|${t.code || t.name}`;
        const r = rows.get(key);
        if (r) { r.amount += t.amount; continue; }
        rows.set(key, {
          key, provider: a.provider, number: a.number, code: a.code, plan: a.plan, active: a.active,
          employer: a.employer, lastDeposit: a.lastDeposit,
          trackCode: t.code, trackName: t.name, amount: t.amount, feeDeposit: t.feeDeposit, feeBalance: t.feeBalance,
        });
      }
    }
    return [...rows.values()].filter((r) => r.amount > 0).sort((a, b) => b.amount - a.amount);
  }

  const GENERIC_WORDS = new Set(['פנסיה', 'גמל', 'ופנסיה', 'וגמל', 'ביטוח', 'לביטוח', 'חברה', 'בע"מ', 'קופות', 'קרנות', 'ניהול', 'השתלמות', 'מסלול', 'כללי', 'בית', 'השקעות']);
  const words = (s) => String(s || '').replace(/[-–.,()"]/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !GENERIC_WORDS.has(w));
  /** An id hit is trusted only if the track type or the managing company agrees, so a misread id never
      shows another fund's numbers as the client's. */
  function plausible(f, row) {
    if (f.type === getMaslulType(row.trackName)) return true;
    const a = new Set(words(row.provider));
    return words(f.manager + ' ' + f.name).some((w) => a.has(w));
  }

  /** Find the client's market fund: by id within the product's dataset, then the other datasets, then by name. */
  function matchFund(market, prod, row) {
    const id = trackIdOf(row.trackCode);
    const sets = [prod.set, ...['M', 'P', 'B'].filter((s) => s !== prod.set)];
    for (const s of sets) {
      const f = id && market.byId[s].get(id);
      if (f && (s === prod.set || !prod.mozar || f.mozar === prod.mozar) && plausible(f, row)) return f;
    }
    const nm = row.trackName.replace(/\s+/g, ' ').trim();
    if (!nm) return null;
    return market.items.find((i) => i.mozar === prod.mozar && i.name === nm) || null;
  }

  function analyzeTrack(row, market, clientRisk) {
    const prod = PRODUCTS[row.code] || {};
    const type = getMaslulType(row.trackName);
    const out = { ...row, product: prod.short || row.code, kind: prod.kind, type, benchmarked: !!(prod.mozar && market) };
    if (!out.benchmarked) {
      out.risk = row.code === '2_1' ? null : riskFromText(TYPE_RISK_TEXT[type]);
      out.riskSource = out.risk ? 'type' : null;
      out.match = riskMatch(clientRisk, out.risk);
      return out;
    }
    const fund = matchFund(market, prod, row);
    const special = fund && !fund.general;
    // compare a sector-specific fund against "50-60" when it is a gemel fund (as in gemelApix)
    const benchType = special && prod.mozar === 'תגמולים ואישית לפיצויים' ? '50-60' : type;
    const ind = indicator(market, prod.mozar, benchType);
    out.fund = fund; out.special = special; out.indicator = ind; out.benchType = benchType;

    /* risk: the fund's own deviation, else its type's; cut-offs from its product */
    const bands = riskBands(market, prod.mozar);
    const sd = (fund && sdOf(fund)) || (ind && ind.sd) || null;
    if (bands && sd) { out.risk = sd < bands.low ? 'נמוך' : sd <= bands.high ? 'בינוני' : 'גבוה'; out.riskSource = 'sd'; out.sd = sd; }
    else { out.risk = riskFromText(TYPE_RISK_TEXT[type]); out.riskSource = out.risk ? 'type' : null; }
    out.match = riskMatch(clientRisk, out.risk);

    /* fees */
    const benchBal = prod.set === 'P' ? PENSION_FEE_BENCHMARK.balance : ind && ind.fee;
    const benchDep = prod.set === 'P' ? PENSION_FEE_BENCHMARK.deposit : prod.set === 'B' && ind ? ind.feeDep : null;
    out.fees = { deposit: row.feeDeposit, balance: row.feeBalance, benchDeposit: benchDep, benchBalance: benchBal, benchLabel: prod.set === 'P' ? 'בנצ׳מרק שוק' : 'ממוצע השוק' };
    if (special) out.fees.verdict = { tone: 'na', label: 'קופה ייעודית, ללא השוואה' };
    else if (benchBal) {
      const withDep = benchDep !== null && benchDep !== undefined;
      const c = withDep ? row.feeDeposit / 10 + row.feeBalance : row.feeBalance;
      const b = withDep ? benchDep / 10 + benchBal : benchBal;
      out.fees.verdict = compareFees(c, b);
      out.fees.weighted = withDep;
      let excess = row.feeBalance > benchBal ? (row.amount * (row.feeBalance - benchBal)) / 100 : 0;
      if (withDep && row.active && row.lastDeposit && row.lastDeposit.amount > 0 && row.feeDeposit > benchDep) {
        excess += (row.lastDeposit.amount * 12 * (row.feeDeposit - benchDep)) / 100;
      }
      out.fees.excessYearly = out.fees.verdict.tone === 'warn' || out.fees.verdict.tone === 'bad' ? excess : 0;
    } else out.fees.verdict = { tone: 'na', label: 'אין נתון להשוואה' };

    /* returns: the fund's published returns against its type's average */
    out.returns = ['ytd', 'y12', 'y36', 'y60'].map((p) => ({
      period: p, client: fund ? fund[p] : null, avg: ind ? ind[p] : null,
      cmp: compareReturns(fund ? fund[p] : null, ind ? ind[p] : null),
    }));
    if (fund && fund.y12 !== null && !special) {
      const peers = market.items.filter((i) => i.mozar === prod.mozar && i.type === type && i.general && i.y12 !== null).sort((a, b) => b.y12 - a.y12);
      const rank = peers.findIndex((p) => p.set === fund.set && p.id === fund.id) + 1;
      out.ranking = { rank: rank || null, of: peers.length, top: peers.slice(0, 3) };
    }
    return out;
  }

  /* ---------- Gaps ---------- */
  function findGaps(parsed, tracks, summary) {
    const risk = tracks.filter((t) => t.match && !t.match.ok);
    const fees = tracks.filter((t) => t.fees && t.fees.verdict && (t.fees.verdict.tone === 'warn' || t.fees.verdict.tone === 'bad'));
    const returns = tracks.filter((t) => t.returns && t.returns[1].cmp && !t.returns[1].cmp.noData && t.returns[1].cmp.rel <= -5);
    const feeExcess = fees.reduce((s, t) => s + (t.fees.excessYearly || 0), 0);

    const notes = [];
    if (summary.accounts >= 2) {
      for (const p of summary.providers) {
        const share = p.value / summary.total;
        if (share > 0.5) notes.push({ kind: 'concentration', tone: share > 0.7 ? 'bad' : 'warn', title: 'ריכוזיות אצל גוף אחד', text: `${Math.round(share * 100)}% מהחיסכון מנוהל אצל ${p.name}.`, value: p.value });
      }
    }
    const inactive = parsed.accounts.filter((a) => a.balance > 0 && !a.active && PRODUCTS[a.code] && PRODUCTS[a.code].kind !== 'risk');
    if (inactive.length) {
      notes.push({ kind: 'inactive', tone: 'warn', title: 'חשבונות לא פעילים', text: `${inactive.length} חשבונות ללא הפקדות שוטפות, בסך ${Math.round(inactive.reduce((s, a) => s + a.balance, 0)).toLocaleString('he-IL')} ₪. בחשבון לא פעיל דמי הניהול עלולים לעלות. כדאי לבדוק איחוד.`, value: inactive.reduce((s, a) => s + a.balance, 0) });
    }
    const flagged = parsed.status.filter((s) => [s.lien, s.garnish, s.loan, s.claim].some((v) => v === '1'));
    if (flagged.length) notes.push({ kind: 'status', tone: 'warn', title: 'שעבוד, עיקול, הלוואה או תביעה', text: `נמצאו ${flagged.length} חשבונות עם סימון פעיל. כדאי לוודא שהם מעודכנים.` });

    return { risk, fees, returns, feeExcess, notes, count: risk.length + fees.length + returns.length + notes.length };
  }

  /** Full analysis. market may be null (then only type-based risk is shown). */
  function analyze(parsed, market, clientRisk) {
    const summary = summarize(parsed);
    const tracks = trackRows(parsed).map((r) => analyzeTrack(r, market, clientRisk));
    const dist = { 'נמוך': 0, 'בינוני': 0, 'גבוה': 0, 'לא ידוע': 0 };
    tracks.forEach((t) => { dist[t.risk || 'לא ידוע'] += t.amount; });
    return { summary, tracks, riskDistribution: dist, gaps: findGaps(parsed, tracks, summary), marketAsOf: market ? market.asOf : 0 };
  }

  /** Questionnaire: six answers of 1–3 → risk level (gemelApix bands: ≤7 low, ≤12 medium, else high). */
  const riskFromScore = (score) => (score <= 7 ? 'נמוך' : score <= 12 ? 'בינוני' : 'גבוה');

  const api = {
    PRODUCTS, PENSION_FEE_BENCHMARK, getMaslulType, trackIdOf, loadMarket, buildMarket,
    summarize, analyze, riskFromScore, compareReturns, compareFees, indicator, riskBands,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KlaroMislaka = api;
})(typeof window !== 'undefined' ? window : globalThis);
