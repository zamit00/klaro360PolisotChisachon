/* Klaro360 — demo clearing-house files for a fictional saver (no real person's data).
   Built in the unified "ממשק אחזקות" structure so the real parser and analysis run on them.
   Track ids are real public fund numbers, so the market comparison works as it would on real files. */
(function (root) {
  'use strict';

  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const tag = (name, inner) => `<${name}>${inner}</${name}>`;
  const fields = (obj) => Object.entries(obj).map(([k, v]) => tag(k, esc(v))).join('');
  /** KOD-MASLUL-HASHKAA: 30 digits, the public track number in the last 7. */
  const trackCode = (id) => '512267592' + '0'.repeat(14) + String(id).padStart(7, '0');

  const PERSON = {
    'SHEM-PRATI': 'דנה', 'SHEM-MISHPACHA': 'לדוגמה', 'MISPAR-ZIHUY-LAKOACH': '000000018',
    'TAARICH-LEYDA': '19790512', 'MISPAR-CELLULARI': '0500000000', 'E-MAIL': 'demo@example.com',
  };
  const REPORT_DATE = '20261031';

  function account(a) {
    const deposit = a.active ? tag('PirteiHafkadaAchrona', tag('PerutPirteiHafkadaAchrona',
      fields({ 'TAARICH-ERECH-HAFKADA': '20261001', 'SUG-HAFKADA': '1', 'TOTAL-HAFKADA': a.deposit || 0 }))) : '';
    const fees = tag('PerutHotzaot', tag('MivneDmeiNihul',
      tag('PerutMivneDmeiNihul', fields({ 'SUG-HOTZAA': '2', 'SHEUR-DMEI-NIHUL': a.feeDep, 'DMEI-NIHUL-ACHIDIM': '1' })) +
      tag('PerutMivneDmeiNihul', fields({ 'SUG-HOTZAA': '1', 'SHEUR-DMEI-NIHUL': a.feeBal, 'DMEI-NIHUL-ACHIDIM': '1' }))));
    const tracks = a.tracks.map((t) => tag('PerutMasluleiHashkaa',
      fields({ 'KOD-MASLUL-HASHKAA': trackCode(t.id), 'SHEM-MASLUL-HASHKAA': t.name, 'SCHUM-TZVIRA-BAMASLUL': t.amount }))).join('');
    const severance = a.severance ? tag('YitrotShonot', fields({ 'ERECH-PIDION-PITZUIM-MAASIK-NOCHECHI': a.severance, 'ERECH-PIDION-PITZUIM-LEHON-MAAVIDIM-KODMIM': 0 })) : '';
    const balance = a.tracks.reduce((s, t) => s + t.amount, 0);
    const retire = a.retire ? tag('YitraLefiGilPrisha', fields({
      'GIL-PRISHA': '67', 'TZVIRAT-CHISACHON-CHAZUYA-LELO-PREMIYOT': a.retire.noPremium,
      'TOTAL-CHISACHON-MITZTABER-TZAFUY': a.retire.total, 'KITZVAT-HODSHIT-TZFUYA': a.retire.pension, 'MEKADEM-MOVTACH-LEPRISHA': '200',
    }) + tag('Kupot', tag('Kupa', fields({ 'SCHUM-KITZVAT-ZIKNA': a.retire.oldAge || 0 })))) : '';
    return tag('HeshbonOPolisa',
      fields({
        'MISPAR-POLISA-O-HESHBON': a.number, 'SHEM-TOCHNIT': a.plan, 'STATUS-POLISA-O-CHESHBON': a.active ? '1' : '2',
        'TAARICH-NECHONUT': REPORT_DATE, 'TAARICH-HITZTARFUT-MUTZAR': a.joined, ...(a.vatika ? { 'PENSIA-VATIKA-O-HADASHA': a.vatika } : {}),
      }) + retire +
      tag('PerutShiabudIkul', fields({ 'HUTAL-SHIABUD': '2', 'HUTAL-IKUL': '2' })) +
      tag('Halvaa', fields({ 'YESH-HALVAA-BAMUTZAR': a.loan ? '1' : '2' })) +
      tag('PirteyTvia', fields({ 'YESH-TVIA': '2' })) +
      tag('PirteiTaktziv',
        tag('PirteiOved', fields({ 'MPR-MAASIK-BE-YATZRAN': a.employer ? '77' : '' })) +
        tag('PirteiHaasaka', fields({ 'SACHAR-POLISA': a.salary || 0 })) +
        deposit +
        tag('BlockItrot', tag('Yitrot', tag('PerutYitrot', fields({ 'TOTAL-ERKEI-PIDION': balance })) + severance)) +
        fees + tracks));
  }

  function file(provider, products) {
    const body = products.map((p) => tag('Mutzar',
      tag('NetuneiMutzar', fields({ 'SUG-MUTZAR': p.code }) + tag('YeshutLakoach', fields(PERSON)) +
        (p.employer ? tag('YeshutMaasik', fields({ 'SUG-MEZAHE-MAASIK': '1', 'MPR-MAASIK-BE-YATZRAN': '77', 'SHEM-MAASIK': p.employer })) : '')) +
      tag('HeshbonotOPolisot', p.accounts.map(account).join('')))).join('');
    return '<?xml version="1.0" encoding="utf-8"?>' +
      tag('Mimshak', tag('YeshutYatzran', fields({ 'SHEM-YATZRAN': provider }) + tag('Mutzarim', body)));
  }

  function files() {
    return [
      { name: 'demo-menora-pension.xml', text: file('מנורה מבטחים פנסיה וגמל', [{
        code: '2', employer: 'הייטק לדוגמה בע"מ',
        accounts: [{ number: '40012345', plan: 'מנורה מבטחים פנסיה מקיפה', active: true, vatika: '2', joined: '20120301', employer: true, salary: 21000, deposit: 3906,
          feeDep: 2.5, feeBal: 0.22, severance: 84000, retire: { noPremium: 2410000, total: 2650000, pension: 13250, oldAge: 0 },
          tracks: [{ id: 2015, name: 'מנורה מבטחים פנסיה - מסלול לבני 50-60', amount: 512000 }] }],
      }]) },
      { name: 'demo-altshuler.xml', text: file('אלטשולר שחם גמל ופנסיה', [
        { code: '4', employer: 'הייטק לדוגמה בע"מ', accounts: [{ number: '90055123', plan: 'אלטשולר שחם השתלמות', active: true, joined: '20150601', employer: true, deposit: 2100,
          feeDep: 0, feeBal: 0.8, tracks: [{ id: 1093, name: 'אלטשולר שחם השתלמות כללי', amount: 236500 }] }] },
        { code: '3', accounts: [{ number: '90031877', plan: 'אלטשולר שחם גמל', active: false, joined: '20080901',
          feeDep: 0, feeBal: 1.05, tracks: [{ id: 9951, name: 'אלטשולר שחם גמל לבני 50 עד 60', amount: 61800 }] }] },
      ]) },
      { name: 'demo-clal-policy.xml', text: file('כלל חברה לביטוח', [
        { code: '5', accounts: [{ number: '7700451', plan: 'כלל פוליסת חיסכון פרימיום', active: true, joined: '20210201', deposit: 1000,
          feeDep: 0, feeBal: 1.1, tracks: [{ id: 99, name: 'כלל חברה לביטוח בע"מ כללי', amount: 148200 }] }] },
      ]) },
    ];
  }

  const api = { files };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KlaroMislakaDemo = api;
})(typeof window !== 'undefined' ? window : globalThis);
