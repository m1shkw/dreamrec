/* Секция 10 «Часто задаваемые вопросы» (эксперимент). Аккордеон по образцу WAI-ARIA APG:
   кнопка вопроса внутри h3 (aria-expanded, aria-controls) и область ответа (role="region", aria-labelledby).
   - открыт не больше одного вопроса: открытие нового закрывает предыдущий, повторное нажатие закрывает
     открытый, все вопросы могут быть закрыты;
   - мышь, касание, Enter, пробел; ↑/↓ — к соседнему вопросу, Home/End — к первому и последнему;
   - закрытый ответ скрыт (visibility: hidden) — его не читает диктор и не достигает Tab;
   - без JS все ответы открыты (класс is-ready ставится только здесь).
   Высота анимируется в CSS (grid-template-rows 0fr → 1fr). Если закрывается ответ выше нажатого вопроса,
   страница над ним укорачивается — пока идёт переход, прокрутка каждый кадр компенсирует сдвиг,
   и нажатый вопрос остаётся на месте на экране (родное scroll anchoring отключено в CSS, чтобы не
   компенсировать дважды). prefers-reduced-motion: без перехода, компенсация одним шагом. */
(function () {
  'use strict';
  var root = document.querySelector('[data-faq]');
  if (!root) return;
  var toggles = Array.prototype.slice.call(root.querySelectorAll('[data-faq-toggle]'));
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var DURATION = 460;            // чуть дольше перехода высоты в css/faq.css (420 мс)
  var raf = 0;

  function panelOf(btn) { return document.getElementById(btn.getAttribute('aria-controls')); }
  function isOpen(btn) { return btn.getAttribute('aria-expanded') === 'true'; }
  function set(btn, open) {
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    panelOf(btn).classList.toggle('is-open', open);
  }

  // держит верх нажатого вопроса на том же месте экрана, пока меняются высоты над ним
  function hold(btn) {
    cancelAnimationFrame(raf);
    var y0 = btn.getBoundingClientRect().top;
    var t0 = performance.now();
    function step(now) {
      var dy = btn.getBoundingClientRect().top - y0;
      if (Math.abs(dy) >= 0.5) window.scrollBy(0, dy);
      if (now - t0 < DURATION) raf = requestAnimationFrame(step);
    }
    if (reduce.matches) { step(t0 + DURATION); return; }
    raf = requestAnimationFrame(step);
  }

  function toggle(btn) {
    var opening = !isOpen(btn);
    var above = false;
    toggles.forEach(function (other) {
      if (other !== btn && isOpen(other)) {
        if (toggles.indexOf(other) < toggles.indexOf(btn)) above = true;
        set(other, false);
      }
    });
    set(btn, opening);
    if (above) hold(btn);
  }

  toggles.forEach(function (btn, i) {
    set(btn, false);
    btn.addEventListener('click', function () { toggle(btn); });
    btn.addEventListener('keydown', function (e) {
      var to = -1;
      if (e.key === 'ArrowDown') to = (i + 1) % toggles.length;
      else if (e.key === 'ArrowUp') to = (i - 1 + toggles.length) % toggles.length;
      else if (e.key === 'Home') to = 0;
      else if (e.key === 'End') to = toggles.length - 1;
      if (to < 0) return;
      e.preventDefault();
      toggles[to].focus();
    });
  });

  root.classList.add('is-ready');
})();
