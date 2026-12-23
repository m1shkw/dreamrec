/* Переход от первого экрана к светлой секции (эксперимент).
   Без библиотек: один обработчик scroll → requestAnimationFrame, меняются только CSS-переменные,
   а через них — transform и opacity. GSAP для этого не нужен.

   - [data-sheet]       светлая поверхность; пока поднимается, у неё скруглён верх;
   - .hero              закреплён (sticky), отступает вглубь и темнеет по мере закрытия;
                        когда закрыт полностью — скрывается и сообщает видео «hero:cover» (пауза);
   - [data-reveal]      текст появляется один раз при входе в экран.
   prefers-reduced-motion: всё стоит на месте, текст виден сразу, первый экран не закреплён. */
(function () {
  'use strict';

  var root = document.documentElement;
  var hero = document.querySelector('.hero');
  var sheet = document.querySelector('[data-sheet]');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (!hero || !sheet) return;

  var SHEET_RADIUS = 28;   // px, верх светлой поверхности в начале подъёма
  var covered = false;

  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function ease(t) { return 1 - Math.pow(1 - t, 3); }   // мягкое замедление к концу

  function setCovered(next) {
    if (next === covered) return;
    covered = next;
    hero.classList.toggle('is-covered', covered);
    document.dispatchEvent(new CustomEvent('hero:cover', { detail: { covered: covered } }));
  }

  function update() {
    ticking = false;
    var vh = window.innerHeight;

    // 0 — верх секции у нижнего края окна, 1 — секция дошла до верха окна
    var top = sheet.getBoundingClientRect().top;
    var p = clamp(1 - top / vh);
    hero.style.setProperty('--cover', p.toFixed(4));
    sheet.style.setProperty('--cover', p.toFixed(4));
    sheet.style.setProperty('--sheet-radius', (SHEET_RADIUS * (1 - ease(p))).toFixed(2) + 'px');
    setCovered(p >= 0.999);

  }

  var ticking = false;
  function onScroll() {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }

  /* Появление текста */
  function initReveal() {
    var items = document.querySelectorAll('[data-reveal]');
    if (!('IntersectionObserver' in window)) {
      items.forEach(function (el) { el.classList.add('is-in'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.15 });
    items.forEach(function (el) { io.observe(el); });
  }

  function enable() {
    root.classList.add('js-motion');
    initReveal();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    update();
  }

  function disable() {
    root.classList.remove('js-motion');
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onScroll);
    hero.style.removeProperty('--cover');
    sheet.style.removeProperty('--cover');
    sheet.style.removeProperty('--sheet-radius');
    hero.classList.remove('is-covered');
    // без закрепления первый экран просто уезжает вверх; видео паузит его собственный IntersectionObserver
    setCovered(false);
  }

  if (reduce.matches) disable(); else enable();
  var onChange = function (e) { if (e.matches) disable(); else enable(); };
  if (reduce.addEventListener) reduce.addEventListener('change', onChange);
  else if (reduce.addListener) reduce.addListener(onChange);
})();

/* Тот же переход между другими секциями (сейчас 08 → 09). Секция с атрибутом data-sheet-over поднимается поверх
   предыдущей: у неё скруглён верх (28 px → 0, то же замедление) и тень, а предыдущая секция закрепляется
   (sticky, когда её низ доходит до низа окна), отступает вглубь (содержимое 1 → 0,94) и темнеет (ночь 0 → 0,55),
   как первый экран под секцией 02. --cover: 0 — верх поверхности у нижнего края окна, 1 — у верха окна.
   Предыдущая секция получает класс is-sheet-under (стили — css/base.css), закрытая полностью — is-covered.
   prefers-reduced-motion и окна ниже 520 px: без закрепления и движения. */
(function () {
  'use strict';
  var sheets = Array.prototype.slice.call(document.querySelectorAll('[data-sheet-over]'));
  if (!sheets.length) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var tall = window.matchMedia('(min-height: 520px)');
  var SHEET_RADIUS = 28;
  var pairs = sheets.map(function (s) { return { sheet: s, under: s.previousElementSibling, covered: false }; })
    .filter(function (p) { return p.under; });
  var ticking = false, on = false;

  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function ease(t) { return 1 - Math.pow(1 - t, 3); }

  function measure() {
    var vh = window.innerHeight;
    pairs.forEach(function (p) {
      var h = p.under.offsetHeight;
      // закрепление начинается, когда низ секции доходит до низа окна
      p.under.style.setProperty('--under-top', Math.min(0, vh - h) + 'px');
      // центр отступания — середина видимой части секции (у первого экрана — 30 % высоты)
      var oy = Math.max(0, h - vh) + vh * 0.5;
      Array.prototype.forEach.call(p.under.children, function (c) {
        c.style.transformOrigin = '50% ' + (oy - c.offsetTop) + 'px';
      });
    });
  }
  function update() {
    ticking = false;
    var vh = window.innerHeight;
    pairs.forEach(function (p) {
      var c = clamp(1 - p.sheet.getBoundingClientRect().top / vh);
      p.under.style.setProperty('--cover', c.toFixed(4));
      p.sheet.style.setProperty('--cover', c.toFixed(4));
      p.sheet.style.setProperty('--sheet-radius', (SHEET_RADIUS * (1 - ease(c))).toFixed(2) + 'px');
      var cov = c >= 0.999;
      if (cov !== p.covered) { p.covered = cov; p.under.classList.toggle('is-covered', cov); }
    });
  }
  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }
  function onResize() { measure(); onScroll(); }

  function apply() {
    var next = !reduce.matches && tall.matches;
    if (next === on) { if (on) onResize(); return; }
    on = next;
    pairs.forEach(function (p) {
      p.under.classList.toggle('is-sheet-under', on);
      if (!on) {
        ['--cover', '--under-top'].forEach(function (n) { p.under.style.removeProperty(n); });
        ['--cover', '--sheet-radius'].forEach(function (n) { p.sheet.style.removeProperty(n); });
        Array.prototype.forEach.call(p.under.children, function (c) { c.style.transformOrigin = ''; });
        p.under.classList.remove('is-covered'); p.covered = false;
      }
    });
    if (on) {
      window.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('resize', onResize);
      window.addEventListener('load', onResize);
      onResize();
    } else {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
    }
  }
  [reduce, tall].forEach(function (m) { if (m.addEventListener) m.addEventListener('change', apply); });
  apply();
})();
