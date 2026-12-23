/* Якорная навигация по лендингу: одна система для всех ссылок на разделы (меню хедера, логотип, кнопки,
   ссылки в секциях, подвал), прямых ссылок с #якорем и переходов «назад/вперёд» по истории.

   1. Точка приземления. Для каждого раздела — положение прокрутки, в котором заголовок и основное содержимое уже
      раскрыты (последовательное появление js/seq-reveal.js завершено) и в кадре нет соседних секций:
      - секция может сама сообщить точку: el.dreamLanding() → абсолютный scrollY. Так делают многоэтапные
        закреплённые секции, приземление — их первое полноценное состояние:
          04 «Созданы для сна» (js/media-morph.js) — кадр в блоке сетки, вводная фраза и первый шаг раскрыты;
          05 «Как устроен патч» (js/anatomy.js) — окно раскрыто, заголовок и вводная часть видны, патч разобран;
          06–07 «Сны, которые остаются» (js/library.js) — лента в начале, первая история активна;
      - остальные — верх секции у верха окна (их сцены сами оставляют место под хедером: 01, 02, 03, 09, 10);
        если заголовок секции оказался бы под хедером (08 «Комплект»), секция поднимается так, чтобы над
        заголовком было 32 px под хедером (68 px, --size-header);
      - #main (логотип, «Наверх», вордмарк подвала) — самый верх страницы: первый экран без перекрытия.
   2. Перемещение (rAF, только прокрутка окна, без CSS scroll-behavior):
      - короткий путь (до 2,5 экрана) — целиком, плавный разгон и торможение (ease-in-out), 450 мс + 160 мс на экран,
        не больше 1000 мс;
      - длинный путь — видно направление, но промежуточные сцены не проигрываются на большой скорости:
        страница трогается в нужную сторону (0,6 экрана, 260 мс, разгон), затем одним кадром переносится
        на 1,6 экрана до цели и доезжает с торможением (700 мс). Всего около 1 с при любой длине лендинга;
      - по прибытии раздел раскрыт полностью: js/seq-reveal.js получает dreamSeqComplete(раздел) — его
        последовательное появление завершено, даже если точка приземления раньше конца диапазона
        (так на узких экранах в 06–07 и 08); при уходе раздела из окна — снова обычное поведение;
      - после прибытия прокрутка в точке приземления — все сцены пересчитывают своё состояние по scroll
        (секции 03–06 и 09 считают всё из положения прокрутки, поэтому состояние совпадает с ручной прокруткой);
      - любой ручной ввод (колесо, трекпад, касание, клавиши прокрутки, нажатие мыши) прерывает перемещение;
      - на время перемещения на <html> класс is-nav-scrolling: магнитный переход секции 09 (js/buy.js) не срабатывает;
      - prefers-reduced-motion: мгновенный переход в точку приземления.
   3. Адрес: после перехода в адресной строке #якорь (history.pushState; к первому экрану — адрес без якоря),
      «назад/вперёд» возвращают к разделу. Прямая ссылка с #якорем: встроенный скрипт в <head> снимает якорь,
      чтобы браузер не прыгал сам и закреплённые сцены собрались с первого экрана; после загрузки (и шрифтов)
      страница ставится в точку приземления без анимации, якорь возвращается в адрес.
   4. Фокус: если переход начат с клавиатуры, фокус переходит на раздел (tabindex="-1", без прокрутки).
   5. Ссылка с data-pending на раздел, которого нет на странице, не выполняется, а экранный диктор сообщает,
      что раздел появится позже ([data-pending-status]). */
(function () {
  'use strict';
  var html = document.documentElement;
  var status = document.querySelector('[data-pending-status]');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var raf = 0, token = 0;

  function header() { var h = document.querySelector('.site-header'); return h ? h.offsetHeight : 68; }
  // положение в потоке документа: закреплённая (sticky) секция меряется без закрепления — например, 08 под 09
  function absTop(el) {
    var sticky = getComputedStyle(el).position === 'sticky', prev;
    if (sticky) { prev = el.style.position; el.style.position = 'static'; }   // static: смещение top не применяется
    var y = window.scrollY + el.getBoundingClientRect().top;
    if (sticky) el.style.position = prev;
    return y;
  }
  function maxY() { return Math.max(0, html.scrollHeight - window.innerHeight); }
  function clampY(y) { return Math.max(0, Math.min(maxY(), Math.round(y))); }
  function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeIn(t) { return t * t * t; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }

  /* ---------- Точка приземления ---------- */
  function landing(el) {
    if (el.id === 'main' || el === document.body) return 0;
    if (typeof el.dreamLanding === 'function') {
      var y = el.dreamLanding();
      if (typeof y === 'number' && isFinite(y)) return clampY(y);
    }
    var top = absTop(el);
    var head = el.querySelector('h2, h1');
    if (head) {
      var hTop = absTop(head) - top;                 // заголовок от верха секции
      var need = header() + 32;
      if (hTop < need) top -= need - hTop;          // заголовок не уходит под хедер
    }
    return clampY(top);
  }

  /* ---------- Перемещение ---------- */
  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0; token++;
    html.classList.remove('is-nav-scrolling');
  }
  function jump(y) { window.scrollTo({ top: y, behavior: 'instant' }); }

  function tween(from, to, dur, ease, my, done) {
    var t0 = performance.now();
    var step = function () {
      if (my !== token) return;
      var k = Math.min(1, (performance.now() - t0) / dur);
      jump(from + (to - from) * ease(k));
      if (k < 1) raf = requestAnimationFrame(step); else { raf = 0; done(); }
    };
    raf = requestAnimationFrame(step);
  }

  function travel(el, after) {
    stop();
    var to = landing(el), from = window.scrollY, d = to - from, vh = window.innerHeight;
    var finish = function () {
      html.classList.remove('is-nav-scrolling');
      if (window.dreamSeqComplete) window.dreamSeqComplete(el.id === 'main' ? document.querySelector('.hero') || el : el);
      // раскладка закреплённых секций могла уточниться по дороге (ленивые картинки, шрифты) — довести точно
      var again = landing(el);
      if (Math.abs(again - window.scrollY) > 2) jump(again);
      if (after) after();
    };
    if (Math.abs(d) < 2) { finish(); return; }
    if (reduce.matches) { jump(to); finish(); return; }
    var my = token;
    html.classList.add('is-nav-scrolling');
    var screens = Math.abs(d) / vh, dir = d > 0 ? 1 : -1;
    if (screens <= 2.5) {
      tween(from, to, Math.min(1000, 450 + 160 * screens), easeInOut, my, finish);
      return;
    }
    // длинный путь: тронуться в сторону цели, перенестись, доехать с торможением
    var lead = 0.6 * vh * dir, tail = 1.6 * vh * dir;
    tween(from, from + lead, 260, easeIn, my, function () {
      jump(clampY(to - tail));
      tween(window.scrollY, to, 700, easeOut, my, finish);
    });
  }

  // ручной ввод прерывает перемещение
  ['wheel', 'touchstart'].forEach(function (t) { window.addEventListener(t, function () { if (raf) stop(); }, { passive: true }); });
  window.addEventListener('keydown', function (e) {
    if (raf && /^(Arrow(Up|Down)|Page(Up|Down)|Home|End| |Spacebar)$/.test(e.key)) stop();
  });
  window.addEventListener('pointerdown', function (e) {
    if (raf && !(e.target.closest && e.target.closest('a[href^="#"]'))) stop();
  }, { passive: true });

  function focusSection(el) {
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true });
  }

  /* ---------- Ссылки ---------- */
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var link = e.target.closest && e.target.closest('a[href^="#"]');
    if (!link || link.classList.contains('skip-link')) return;
    var id = decodeURIComponent((link.getAttribute('href') || '').slice(1));
    var target = id && document.getElementById(id);
    if (!target) {
      if (!link.hasAttribute('data-pending')) return;
      e.preventDefault();
      if (status) {
        status.textContent = '';
        setTimeout(function () {
          status.textContent = 'Раздел «' + link.dataset.pending + '» появится на\u00a0следующем этапе.';
        }, 30);
      }
      return;
    }
    e.preventDefault();
    var byKeyboard = e.detail === 0;
    // к первому экрану (#main: логотип, «Наверх») — адрес без якоря
    var url = id === 'main' ? location.pathname + location.search : '#' + id;
    if (location.hash !== (id === 'main' ? '' : '#' + id)) history.pushState(null, '', url);
    travel(target, byKeyboard ? function () { focusSection(target); } : null);
  });

  // «назад/вперёд» и ручная правка адреса
  function fromHash(animated) {
    var id = decodeURIComponent(location.hash.slice(1));
    var target = id ? document.getElementById(id) : document.getElementById('main');
    if (!target) return;
    if (animated) { travel(target); return; }
    stop(); jump(landing(target));
    if (window.dreamSeqComplete) window.dreamSeqComplete(target.id === 'main' ? document.querySelector('.hero') || target : target);
  }
  window.addEventListener('popstate', function () { fromHash(true); });

  // прямая ссылка: якорь снят встроенным скриптом в <head> (window.__dreamHash), страница собрана с первого экрана;
  // когда раскладка готова (load, шрифты), — в точку приземления без анимации и якорь обратно в адрес
  if (window.__dreamHash) {
    var initial = window.__dreamHash, done = 0;
    var settle = function () {
      requestAnimationFrame(function () { requestAnimationFrame(function () {
        if (done++ === 0) history.replaceState(null, '', initial);
        fromHash(false);
        // секции могли досчитать высоты (ленты, закрепления) уже после прыжка — уточнить, если посетитель ещё не крутил
        var at = window.scrollY;
        setTimeout(function () { if (Math.abs(window.scrollY - at) < 2) fromHash(false); }, 600);
      }); });
    };
    if (document.readyState === 'complete') settle(); else window.addEventListener('load', settle);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (done) settle(); });
  }

  /* Отклик на нажатие сразу при касании (iOS Safari иначе не применяет :active) */
  document.addEventListener('touchstart', function () {}, { passive: true });
})();
