/* Klaro360 — investor risk questionnaire (6 questions, answers scored 1–3).
   Scoring as in gemelApix: total ≤7 low, ≤12 medium, otherwise high.
   Inline, keyboard-friendly stepper: one fieldset per question, focus moves to each new question.
   KlaroRiskQuiz.mount(container, { onDone({ level, score }), onCancel }) → { destroy } */
(function () {
  'use strict';

  const QUESTIONS = [
    { q: 'מה המטרה העיקרית של החיסכון?', a: ['לשמור על הקרן, גם במחיר תשואה נמוכה', 'צמיחה מתונה עם סיכון נמוך', 'תשואה גבוהה, גם במחיר של תנודות'] },
    { q: 'בעוד כמה זמן תצטרכו את הכסף?', a: ['בתוך פחות משנה', 'בעוד שנה עד חמש שנים', 'בעוד יותר מחמש שנים'] },
    { q: 'החיסכון ירד ב-20% בתוך כמה חודשים. מה תעשו?', a: ['מוכרים מיד כדי לעצור את ההפסד', 'מחכים ורואים מה יקרה', 'מפקידים עוד, זו הזדמנות'] },
    { q: 'מה הניסיון שלכם בהשקעות?', a: ['אין לנו ניסיון', 'ניסיון בסיסי', 'ניסיון רב'] },
    { q: 'באיזה אפיק הייתם מעדיפים להשקיע?', a: ['פיקדון בנקאי בריבית קבועה', 'קרן נאמנות ברמת סיכון בינונית', 'מניות בשוק ההון'] },
    { q: 'איזה חלק מהכסף הפנוי שלכם מושקע?', a: ['חלק קטן מאוד', 'בערך חצי', 'רוב הכסף'] },
  ];

  const RESULTS = {
    'נמוך': {
      title: 'משקיעים סולידיים',
      text: 'לפי התשובות, חשוב לכם לשמור על הכסף ותנודות חדות לא מתאימות לכם. מתאימים לכם מסלולים בתנודתיות נמוכה ועם חשיפה נמוכה למניות, כמו כספי (שקלי), אג״ח ממשלות או אשראי ואג״ח.',
    },
    'בינוני': {
      title: 'משקיעים מאוזנים',
      text: 'לפי התשובות, אתם מוכנים לקחת סיכון במידה, כדי להשיג תשואה גבוהה מזו של פיקדון, ויכולים לשאת ירידות עד גבול מסוים. מתאימים לכם מסלולים בתנודתיות בינונית, כמו מסלול כללי או מסלול לבני 50 עד 60.',
    },
    'גבוה': {
      title: 'משקיעים לטווח ארוך',
      text: 'לפי התשובות, אתם מחפשים תשואה גבוהה ויכולים לשאת ירידות חדות ותקופות משבר. מתאימים לכם מסלולים בחשיפה גבוהה למניות, כמו מסלול מניות, עוקב מדד S&P 500 או עוקבי מדדי מניות, בתנאי שטווח ההשקעה ארוך.',
    },
  };

  const levelOf = (score) => (window.KlaroMislaka ? window.KlaroMislaka.riskFromScore(score) : score <= 7 ? 'נמוך' : score <= 12 ? 'בינוני' : 'גבוה');

  function mount(container, { onDone, onCancel } = {}) {
    const answers = new Array(QUESTIONS.length).fill(0);
    let step = 0;
    const uid = 'rq' + Math.random().toString(36).slice(2, 7);

    container.innerHTML = `
      <div class="rq" role="group" aria-label="שאלון הערכת סיכון">
        <div class="rq-progress" aria-hidden="true"><span class="rq-progress-fill"></span></div>
        <p class="rq-count" aria-live="polite"></p>
        <form class="rq-form" novalidate>
          ${QUESTIONS.map((item, i) => `
            <fieldset class="rq-q" data-q="${i}" ${i ? 'hidden' : ''}>
              <legend tabindex="-1">${item.q}</legend>
              <div class="rq-options">
                ${item.a.map((label, j) => `
                  <label class="rq-opt">
                    <input type="radio" name="${uid}-${i}" value="${j + 1}">
                    <span class="rq-opt-dot" aria-hidden="true"></span>
                    <span>${label}</span>
                  </label>`).join('')}
              </div>
            </fieldset>`).join('')}
          <div class="rq-nav">
            <button type="button" class="rq-btn rq-back">→ הקודם</button>
            <button type="submit" class="rq-btn rq-next" disabled>הבא ←</button>
          </div>
        </form>
      </div>`;

    const form = container.querySelector('.rq-form');
    const fill = container.querySelector('.rq-progress-fill');
    const count = container.querySelector('.rq-count');
    const back = container.querySelector('.rq-back');
    const next = container.querySelector('.rq-next');

    function show(i, focus = true) {
      step = i;
      form.querySelectorAll('.rq-q').forEach((fs) => { fs.hidden = Number(fs.dataset.q) !== i; });
      fill.style.inlineSize = `${(i / QUESTIONS.length) * 100}%`;
      count.textContent = `שאלה ${i + 1} מתוך ${QUESTIONS.length}`;
      back.textContent = i === 0 ? 'ביטול' : '→ הקודם';
      next.textContent = i === QUESTIONS.length - 1 ? 'לתוצאה ←' : 'הבא ←';
      next.disabled = !answers[i];
      if (focus) form.querySelector(`.rq-q[data-q="${i}"] legend`).focus();
    }

    function onChange(e) {
      const fs = e.target.closest('.rq-q');
      if (!fs) return;
      answers[Number(fs.dataset.q)] = Number(e.target.value);
      next.disabled = false;
    }

    function onSubmit(e) {
      e.preventDefault();
      if (!answers[step]) return;
      if (step < QUESTIONS.length - 1) { show(step + 1); return; }
      const score = answers.reduce((s, v) => s + v, 0);
      fill.style.inlineSize = '100%';
      if (onDone) onDone({ level: levelOf(score), score });
    }

    function onBack() {
      if (step === 0) { if (onCancel) onCancel(); return; }
      show(step - 1);
    }

    form.addEventListener('change', onChange);
    form.addEventListener('submit', onSubmit);
    back.addEventListener('click', onBack);
    show(0, true);

    return {
      destroy() {
        form.removeEventListener('change', onChange);
        form.removeEventListener('submit', onSubmit);
        back.removeEventListener('click', onBack);
        container.innerHTML = '';
      },
    };
  }

  window.KlaroRiskQuiz = { mount, RESULTS, QUESTIONS };
})();
