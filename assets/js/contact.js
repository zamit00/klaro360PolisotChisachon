/* Klaro360 — contact form: validation and WhatsApp hand-off (static site, no backend) */
(function () {
  'use strict';

  const WHATSAPP_NUMBER = '972545287184';
  const MSG_MAX = 800;

  const $ = (sel, ctx = document) => ctx.querySelector(sel);

  /* ---------- Validation ---------- */
  const normalizePhone = (v) => v.replace(/[\s\-().]/g, '').replace(/^\+972/, '0').replace(/^972/, '0');
  // Israeli mobile (05X) or landline (02/03/04/08/09/07X), 9–10 digits.
  const isPhone = (v) => /^0(5\d{8}|7\d{8}|[23489]\d{7})$/.test(normalizePhone(v));
  const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

  const RULES = {
    'cf-name': (el) => el.value.trim().length < 2 ? 'נא להזין שם מלא' : '',
    'cf-phone': (el) => !el.value.trim() ? 'נא להזין מספר טלפון' : !isPhone(el.value) ? 'מספר הטלפון אינו תקין' : '',
    'cf-email': (el) => el.value.trim() && !isEmail(el.value.trim()) ? 'כתובת הדוא״ל אינה תקינה' : '',
    'cf-topic': (el) => !el.value ? 'נא לבחור נושא' : '',
    'cf-consent': (el) => !el.checked ? 'נדרש אישור ליצירת קשר' : '',
  };

  function validateField(el) {
    const rule = RULES[el.id];
    if (!rule) return true;
    const msg = rule(el);
    const err = document.getElementById(el.id + '-err');
    if (err) err.textContent = msg;
    el.setAttribute('aria-invalid', msg ? 'true' : 'false');
    el.closest('.cf-field')?.classList.toggle('has-error', !!msg);
    return !msg;
  }

  function validateAll(form) {
    let firstBad = null;
    Object.keys(RULES).forEach((id) => {
      const el = form.querySelector('#' + id);
      if (el && !validateField(el) && !firstBad) firstBad = el;
    });
    if (firstBad) firstBad.focus();
    return !firstBad;
  }

  /* ---------- Message ---------- */
  function readForm(form) {
    const v = (name) => (form.elements[name]?.value || '').trim();
    return {
      name: v('name'),
      phone: normalizePhone(v('phone')),
      email: v('email'),
      topic: v('topic'),
      amount: v('amount'),
      time: form.querySelector('input[name="time"]:checked')?.value || '',
      message: v('message'),
    };
  }

  function buildWhatsAppUrl(d) {
    const lines = [
      'שלום, הגעתי מאתר Klaro360 ואשמח לייעוץ בנושא פוליסות חיסכון.',
      '',
      `שם: ${d.name}`,
      `טלפון: ${d.phone}`,
      d.email && `דוא״ל: ${d.email}`,
      `נושא: ${d.topic}`,
      d.amount && `היקף חיסכון משוער: ${d.amount}`,
      d.time && `מועד נוח לשיחה: ${d.time}`,
      d.message && `\nהודעה:\n${d.message}`,
    ].filter((line, i) => i === 1 || line); // keep the blank line after the greeting
    return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`;
  }

  /* ---------- UI ---------- */
  function showSuccess(form, data, url) {
    $('#cf-success-name').textContent = data.name.split(' ')[0];
    $('#cf-wa-again').href = url;
    form.hidden = true;
    const ok = $('#cf-success');
    ok.hidden = false;
    ok.focus({ preventScroll: true });
    $('.contact-card').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function resetForm(form) {
    form.reset();
    form.querySelectorAll('.has-error').forEach((f) => f.classList.remove('has-error'));
    form.querySelectorAll('.cf-error').forEach((e) => { e.textContent = ''; });
    form.querySelectorAll('[aria-invalid]').forEach((e) => e.removeAttribute('aria-invalid'));
    updateCounter(form);
    $('#cf-success').hidden = true;
    form.hidden = false;
    form.elements.name.focus();
  }

  function updateCounter(form) {
    const len = form.elements.message.value.length;
    const c = $('#cf-counter');
    c.textContent = `${len}/${MSG_MAX}`;
    c.classList.toggle('is-near', len > MSG_MAX * 0.9);
  }

  function onSubmit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    if (!validateAll(form)) return;
    const data = readForm(form);
    const url = buildWhatsAppUrl(data);
    window.open(url, '_blank', 'noopener');
    showSuccess(form, data, url);
  }

  /** Public: pre-fill the form from a fund (used by the fund detail panel). */
  function prefill({ topic, message } = {}) {
    const form = $('#contact-form');
    if (!form) return;
    if ($('#cf-success') && !$('#cf-success').hidden) resetForm(form);
    if (topic) form.elements.topic.value = topic;
    if (message) form.elements.message.value = message;
    updateCounter(form);
    if (window.KlaroRouter) window.KlaroRouter.goToPage('contact');
    else $('#contact').scrollIntoView({ behavior: 'smooth' });
    setTimeout(() => form.elements.name.focus({ preventScroll: true }), 60);
  }

  function init() {
    const form = $('#contact-form');
    if (!form) return;
    form.addEventListener('submit', onSubmit);
    // Validate on blur; once a field showed an error, re-validate while typing.
    form.addEventListener('focusout', (e) => { if (RULES[e.target.id]) validateField(e.target); });
    form.addEventListener('input', (e) => {
      if (e.target.name === 'message') updateCounter(form);
      if (e.target.closest('.has-error')) validateField(e.target);
    });
    form.addEventListener('change', (e) => { if (e.target.id === 'cf-consent' || e.target.id === 'cf-topic') validateField(e.target); });
    $('#cf-new').addEventListener('click', () => resetForm(form));
  }

  /** Public: a WhatsApp link for a ready-made message (used by other lead forms on the site). */
  const whatsappUrl = (text) => `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;

  window.KlaroContact = { prefill, whatsappUrl, isPhone, normalizePhone };
  document.addEventListener('DOMContentLoaded', init);
})();
