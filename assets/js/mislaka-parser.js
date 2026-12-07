/* Klaro360 — pension clearing-house (המסלקה הפנסיונית) XML parser, "ממשק אחזקות" unified structure.
   Ported from gemelApix (mislakaParser.js) with: per-account provider, age from the full birth date,
   numeric balances, and encoding-aware file reading (the XML prolog decides the charset).

   Pure: parseMislakaFiles([{ name, text }]) → data + a diagnostic report. A broken file or an
   unsupported product never stops the run: it is skipped, logged in the report, and the rest is shown.
   Works in the browser (window.MislakaParser) and in Node (module.exports, for tests). */
(function (root) {
  'use strict';

  /** SUG-MUTZAR codes (XSD 1–10). Code 2 splits into 2_1 (old pension fund) / 2_2 (new). */
  const PRODUCT_NAMES = Object.freeze({
    '1': 'ביטוח מנהלים / ביטוח חיים משולב חיסכון',
    '2': 'קרן פנסיה',
    '2_1': 'קרן פנסיה ותיקה',
    '2_2': 'קרן פנסיה חדשה',
    '3': 'קופת גמל',
    '4': 'קרן השתלמות',
    '5': 'פוליסת חיסכון',
    '6': 'ביטוח סיכון טהור',
    '7': 'ביטוח חיים למשכנתא',
    '8': 'ביטוח סיכון קולקטיבי',
    '9': 'קופת גמל להשקעה',
    '10': 'חיסכון לכל ילד',
  });
  const SUPPORTED_CODES = new Set(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  const SUM_KEYS = ['1', '2', '2_1', '2_2', '3', '4', '5', '6', '7', '8', '9', '10'];
  const NIL_ATTRS = ['xsi:nil', 'p2:nil', 'p3:nil', 'p4:nil', 'p5:nil', 'p6:nil', 'p7:nil', 'p8:nil'];
  const MAX_FILE_CHARS = 50 * 1024 * 1024;

  class MislakaFileError extends Error {}

  /* ---------- XML helpers ---------- */
  const first = (parent, tag) => (parent && parent.getElementsByTagName ? parent.getElementsByTagName(tag)[0] || null : null);
  const all = (parent, tag) => (parent && parent.getElementsByTagName ? Array.from(parent.getElementsByTagName(tag)) : []);

  /** Trimmed text of the first <tag> under parent; null when missing, empty or nil. */
  function text(parent, tag) {
    const el = first(parent, tag);
    if (!el) return null;
    for (const attr of NIL_ATTRS) if (el.getAttribute && el.getAttribute(attr) === 'true') return null;
    const s = el.textContent == null ? '' : String(el.textContent).trim();
    return s || null;
  }
  const num = (parent, tag) => { const n = parseFloat(text(parent, tag)); return Number.isFinite(n) ? n : 0; };
  /** "YYYYMMDD…" → "DD/MM/YYYY" */
  const fmtDate8 = (s) => (s && s.length >= 8 ? `${s.slice(6, 8)}/${s.slice(4, 6)}/${s.slice(0, 4)}` : null);
  const last9Digits = (s) => { const d = String(s || '').replace(/\D+/g, ''); return d ? d.slice(-9) : ''; };

  /** Whole years between a YYYYMMDD birth date and `now`; '' when unknown. */
  function ageFrom(birth, now) {
    const s = String(birth || '').replace(/\D/g, '');
    if (s.length < 8) return '';
    const y = +s.slice(0, 4), m = +s.slice(4, 6), d = +s.slice(6, 8);
    if (!y || !m || !d) return '';
    let age = now.getFullYear() - y;
    if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age--;
    return age > 0 && age < 120 ? age : '';
  }

  function parseXml(xmlText, DOMParserImpl) {
    const doc = new DOMParserImpl().parseFromString(xmlText, 'text/xml');
    if (!doc || !doc.documentElement || doc.getElementsByTagName('parsererror').length) {
      throw new MislakaFileError('הקובץ אינו XML תקין (ייתכן שהוא חתוך או פגום)');
    }
    return doc;
  }

  /* ---------- Main ---------- */

  /**
   * @param {{name:string, text:string}[]} files
   * @param {{DOMParser?: any, now?: Date}} [options]
   */
  function parseMislakaFiles(files, options = {}) {
    const DOMParserImpl = options.DOMParser || root.DOMParser;
    const now = options.now || new Date();
    const state = {
      personal: { firstName: '', lastName: '', id: '', phone: '', email: '', birth: '' },
      reportDate: '',
      retirementAge: '',
      sums: Object.fromEntries(SUM_KEYS.map((k) => [k, [0, 0, 0, 0, 0]])),
      accounts: [],
      status: [],
    };
    const report = { totalFiles: files.length, processedFiles: [], skippedFiles: [], unsupportedProducts: [] };

    for (const file of files) {
      try {
        if (!file || typeof file.text !== 'string' || !file.text.trim()) throw new MislakaFileError(file && file.readError || 'הקובץ ריק');
        if (file.text.length > MAX_FILE_CHARS) throw new MislakaFileError('הקובץ גדול מדי לעיבוד');
        const doc = parseXml(file.text, DOMParserImpl);
        const mimshak = first(doc, 'Mimshak');
        if (!mimshak) throw new MislakaFileError('אינו קובץ מסלקה (חסר רכיב Mimshak)');
        const yatzran = first(mimshak, 'YeshutYatzran');
        if (!yatzran) throw new MislakaFileError('חסרים פרטי היצרן (YeshutYatzran)');

        const provider = text(yatzran, 'SHEM-YATZRAN') || '';
        const products = all(first(yatzran, 'Mutzarim'), 'Mutzar');
        if (!products.length) { report.skippedFiles.push({ file: file.name, provider, reason: 'לא נמצאו מוצרים בקובץ' }); continue; }

        let used = 0;
        for (const mutzar of products) {
          const out = parseProduct(mutzar, provider, state, now);
          if (out.unsupported) report.unsupportedProducts.push({ file: file.name, provider, code: out.code, reason: out.reason });
          else used++;
        }
        if (used) report.processedFiles.push({ file: file.name, provider });
      } catch (err) {
        report.skippedFiles.push({ file: file && file.name, reason: err instanceof MislakaFileError ? err.message : 'שגיאה לא צפויה בקריאת הקובץ' });
      }
    }

    const p = state.personal;
    const severance = state.accounts.filter((a) => a.severance).map((a) => a.severance);
    return {
      personal: { ...p, age: ageFrom(p.birth, now), birthDisplay: fmtDate8(p.birth) },
      reportDate: state.reportDate,
      retirementAge: state.retirementAge ? Number(state.retirementAge) : 67,
      sums: state.sums,
      accounts: state.accounts,
      activeAccounts: state.accounts.filter((a) => a.balance > 0),
      status: state.status,
      severance,
      report,
    };
  }

  function parseProduct(mutzar, provider, state, now) {
    const netunei = first(mutzar, 'NetuneiMutzar');
    const code = text(netunei, 'SUG-MUTZAR');
    if (!code) return { unsupported: true, code: null, reason: 'סוג המוצר חסר בקובץ' };
    if (!SUPPORTED_CODES.has(code)) return { unsupported: true, code, reason: `סוג מוצר ${code} אינו נתמך` };

    readPersonal(first(netunei, 'YeshutLakoach'), state);

    // employers: SUG-MEZAHE (6 = self) · MPR-MAASIK-BE-YATZRAN (provider's employer code) · name
    const employers = all(netunei, 'YeshutMaasik').map((m) => ({
      type: text(m, 'SUG-MEZAHE-MAASIK') || '',
      code: text(m, 'MPR-MAASIK-BE-YATZRAN') || '',
      name: text(m, 'SHEM-MAASIK') || '',
    }));

    for (const heshbon of all(first(mutzar, 'HeshbonotOPolisot'), 'HeshbonOPolisa')) {
      const vatika = code === '2' ? text(heshbon, 'PENSIA-VATIKA-O-HADASHA') || '' : '';
      parseAccount(heshbon, { code, vatika, employers, provider }, state);
    }
    return { unsupported: false };
  }

  function readPersonal(el, state) {
    if (!el) return;
    const p = state.personal;
    const fill = (key, tag, fn = (v) => v) => { if (!p[key]) p[key] = fn(text(el, tag) || ''); };
    fill('firstName', 'SHEM-PRATI');
    fill('lastName', 'SHEM-MISHPACHA');
    fill('phone', 'MISPAR-CELLULARI');
    fill('email', 'E-MAIL');
    fill('id', 'MISPAR-ZIHUY-LAKOACH', last9Digits);
    fill('birth', 'TAARICH-LEYDA');
  }

  function parseAccount(heshbon, ctx, state) {
    const { code, vatika, employers, provider } = ctx;
    const sumKey = code !== '2' ? code : vatika === '1' ? '2_1' : '2_2';
    const sums = state.sums[sumKey];

    if (!state.reportDate) state.reportDate = fmtDate8(text(heshbon, 'TAARICH-NECHONUT')) || '';
    const accountStatus = text(heshbon, 'STATUS-POLISA-O-CHESHBON');
    const allocations = all(heshbon, 'PirteiTaktziv');

    /* last deposit (active accounts only) + balance per product */
    let lastDeposit = null;
    for (const t of allocations) {
      const block = first(t, 'PirteiHafkadaAchrona');
      if (accountStatus === '1' && block) {
        for (const d of all(block, 'PerutPirteiHafkadaAchrona')) {
          const date = text(d, 'TAARICH-ERECH-HAFKADA');
          if (date && (!lastDeposit || Number(lastDeposit.date) < Number(date))) {
            lastDeposit = { date, display: fmtDate8(date), amount: num(d, 'TOTAL-HAFKADA'), type: text(d, 'SUG-HAFKADA') };
          }
        }
      }
      for (const y of all(first(first(t, 'BlockItrot'), 'Yitrot'), 'PerutYitrot')) sums[0] += num(y, 'TOTAL-ERKEI-PIDION');
    }

    /* projections at retirement (managers' insurance / new pension) */
    let annuityFactor = '';
    if (code === '1' || sumKey === '2_2') {
      const r = first(heshbon, 'YitraLefiGilPrisha');
      if (r) {
        const kupa = first(first(r, 'Kupot'), 'Kupa');
        sums[1] += num(r, 'TZVIRAT-CHISACHON-CHAZUYA-LELO-PREMIYOT');
        sums[2] += num(r, 'TOTAL-CHISACHON-MITZTABER-TZAFUY');
        sums[3] += num(r, 'KITZVAT-HODSHIT-TZFUYA');
        sums[4] += kupa ? num(kupa, 'SCHUM-KITZVAT-ZIKNA') : 0;
        annuityFactor = text(r, 'MEKADEM-MOVTACH-LEPRISHA') || '';
        if (!state.retirementAge) state.retirementAge = text(r, 'GIL-PRISHA') || '';
      }
    }

    const number = text(heshbon, 'MISPAR-POLISA-O-HESHBON') || '';
    const plan = text(heshbon, 'SHEM-TOCHNIT') || '';
    const lien = first(heshbon, 'PerutShiabudIkul'), loan = first(heshbon, 'Halvaa'), claim = first(heshbon, 'PirteyTvia');
    state.status.push({
      code: sumKey, provider, number, plan,
      lien: lien ? text(lien, 'HUTAL-SHIABUD') : null,
      garnish: lien ? text(lien, 'HUTAL-IKUL') : null,
      loan: loan ? text(loan, 'YESH-HALVAA-BAMUTZAR') : null,
      claim: claim ? text(claim, 'YESH-TVIA') : null,
    });

    const joined = text(heshbon, 'TAARICH-HITZTARFUT-MUTZAR');
    for (const t of allocations) {
      const yitrot = first(first(t, 'BlockItrot'), 'Yitrot');
      let balance = 0;
      for (const y of all(yitrot, 'PerutYitrot')) balance += num(y, 'TOTAL-ERKEI-PIDION');

      const empCode = text(first(t, 'PirteiOved'), 'MPR-MAASIK-BE-YATZRAN');
      const emp = empCode ? employers.find((e) => e.code === empCode && Number(e.type) !== 6) : null;
      const salary = num(first(t, 'PirteiHaasaka'), 'SACHAR-POLISA');

      state.accounts.push({
        provider,
        number,
        code: sumKey,
        product: PRODUCT_NAMES[sumKey],
        plan,
        status: accountStatus,               // '1' = active
        active: accountStatus === '1',
        joined: fmtDate8(joined),
        employer: emp ? emp.name : '',
        salary,
        balance,
        annuityFactor,
        lastDeposit,
        tracks: parseTracks(t, balance),
        severance: parseSeverance(first(yitrot, 'YitrotShonot'), sumKey, number),
      });
    }
  }

  const SEVERANCE_FIELDS = [
    ['exemptPrevEmployers', 'TZVIRAT-PITZUIM-PTURIM-MAAVIDIM-KODMIM'],
    ['annuityPrevEmployers', 'ERECH-PIDION-PITZUIM-LEKITZBA-MAAVIDIM-KODMIM'],
    ['continuityAnnuity', 'TZVIRAT-PITZUIM-MAAVIDIM-KODMIM-BERETZEF-KITZBA'],
    ['continuityRights', 'TZVIRAT-PITZUIM-MAAVIDIM-KODMIM-BERETZEF-ZECHUYOT'],
    ['before2000Annuity', 'TZVIRAT-PITZUIM-31-12-1999-LEKITZBA'],
    ['currentEmployer', 'ERECH-PIDION-PITZUIM-MAASIK-NOCHECHI'],
    ['currentEmployerTax', 'ERECH-PIDION-MARKIV-PITZUIM-LEMAS-NOCHECHI'],
    ['prevContinuityRights', 'ERECH-PIDION-PITZUIM-MAAVIDIM-KODMIM-RETZEF-ZEHUYUT'],
    ['prevCapital', 'ERECH-PIDION-PITZUIM-LEHON-MAAVIDIM-KODMIM'],
    ['unsettled', 'YITRAT-PITZUIM-LELO-HITCHASHBENOT'],
  ];

  function parseSeverance(block, code, number) {
    if (!block) return null;
    const rec = { code, number };
    for (const [key, tag] of SEVERANCE_FIELDS) { rec[key] = num(block, tag); }
    return SEVERANCE_FIELDS.some(([k]) => rec[k] > 0) ? rec : null;
  }

  /** Investment tracks of one allocation, merged by track code. Fees: % of deposit / % of balance. */
  function parseTracks(allocation, balance) {
    let feeDeposit = 0, feeBalance = 0;
    for (const d of all(first(first(allocation, 'PerutHotzaot'), 'MivneDmeiNihul'), 'PerutMivneDmeiNihul')) {
      if (text(d, 'DMEI-NIHUL-ACHIDIM') !== '1') continue; // percentage fees only
      const type = text(d, 'SUG-HOTZAA'), rate = num(d, 'SHEUR-DMEI-NIHUL');
      if (type === '1') feeBalance = rate; else if (type === '2') feeDeposit = rate;
    }
    const byCode = new Map();
    for (const m of all(allocation, 'PerutMasluleiHashkaa')) {
      const code = text(m, 'KOD-MASLUL-HASHKAA') || '';
      const amount = num(m, 'SCHUM-TZVIRA-BAMASLUL');
      if (!amount || balance <= 0) continue;
      const t = byCode.get(code);
      if (t) { t.amount += amount; continue; }
      byCode.set(code, {
        code,
        name: text(m, 'SHEM-MASLUL-HASHKAA') || '',
        amount,
        feeDeposit: feeDeposit || num(m, 'SHEUR-DMEI-NIHUL-HAFKADA-MIVNE'),
        feeBalance: feeBalance || num(m, 'SHEUR-DMEI-NIHUL-HISACHON-MIVNE'),
        netReturn: text(m, 'TSUA-NETO'),
      });
    }
    return [...byCode.values()];
  }

  /* ---------- Reading files (browser) ---------- */

  /** The charset declared in the XML prolog (or a BOM); utf-8 by default. */
  function sniffEncoding(bytes) {
    if (bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) return 'utf-8';
    if (bytes[0] === 0xFF && bytes[1] === 0xFE) return 'utf-16le';
    if (bytes[0] === 0xFE && bytes[1] === 0xFF) return 'utf-16be';
    const head = String.fromCharCode.apply(null, bytes.subarray(0, 200));
    const m = /encoding\s*=\s*["']([\w.:-]+)["']/i.exec(head);
    return m ? m[1].toLowerCase() : 'utf-8';
  }

  function decode(buffer) {
    const bytes = new Uint8Array(buffer);
    const enc = sniffEncoding(bytes);
    try { return new TextDecoder(enc).decode(bytes); } catch (e) { return new TextDecoder('utf-8').decode(bytes); }
  }

  /** Read a File as text, honouring its declared encoding; times out so a stuck read never hangs the UI. */
  function readFileAsText(file, timeoutMs = 20000) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      const timer = setTimeout(() => { reader.abort(); reject(new MislakaFileError('קריאת הקובץ ארכה זמן רב מדי')); }, timeoutMs);
      reader.onload = (e) => { clearTimeout(timer); resolve(decode(e.target.result)); };
      reader.onerror = () => { clearTimeout(timer); reject(new MislakaFileError('לא ניתן לקרוא את הקובץ')); };
      reader.readAsArrayBuffer(file);
    });
  }

  const api = { parseMislakaFiles, readFileAsText, decode, PRODUCT_NAMES, MislakaFileError };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MislakaParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
