/* Секция 09 «Цена сохранённых снов» и окно заказа (эксперимент). Без библиотек.
   Переход 08 → 09 — js/scroll-transition.js (data-sheet-over), появление блоков — js/seq-reveal.js.

   Раскладка секции — в CSS, по принципу первого экрана: секция не ниже окна, шапка у верха под хедером,
   нижний ряд у низа окна, место под кейс (.buy__gap) забирает остаток. Здесь только кейс (measure, при загрузке,
   смене размера и загрузке шрифтов): --cy — центр места под кейс от верха секции, --w — ширина кадра 16:9
   (десктоп: до 0,86 ширины окна и 2,65 высоты места под кейс, не больше 1480 px; уже 1024 px — ширина окна).
   При раскрытии условий место под кейс фиксируется в пикселях (--gap-row), поэтому секция растёт вниз,
   а кейс, шапка и кнопка остаются на месте; после сворачивания снова работает 1fr.

   «Подробнее об условиях»: раскрытие по образцу FAQ (кнопка с aria-expanded и aria-controls, область
   role="region"); высота 0fr → 1fr в CSS, закрытые условия скрыты. Без JS открыты (класс is-ready ставит этот файл).

   Событие «buy:progress» (detail.p, 0…1 — секция поднимается в окно) для будущего видеорендера:
   <video data-buy-scrub> внутри [data-buy-media] перематывается по этому прогрессу. Reduced motion — первый кадр.

   Окно заказа (<dialog>, showModal) — демонстрационный сценарий учебного концепта:
     1 «Ваш заказ» → 2 «Условия обмена» (кнопка «К доставке» активна только после галочки) →
     3 «Доставка» (демо-поля, проверка заполнения) → «Заказ оформлен».
   Ничего не отправляется и не сохраняется: у формы нет адреса, сети нет, при закрытии окна шаги и поля сбрасываются.
   Внутри открытого окна введённое сохраняется при переходах вперёд и назад.
   Смена шага: старый шаг гаснет (140 мс), высота тела окна плавно меняется под новый (360 мс), новый проявляется
   со сдвигом 12 px по направлению; фокус — на заголовок шага, шаг объявляется диктору.
   Открывают окно «Оформить заказ» и любая кнопка с data-buy-open (например, в подвале). Закрытие — крестик, Esc,
   клик по затемнению, «Вернуться на сайт»; фокус возвращается на кнопку, открывшую окно. */
(function () {
  'use strict';
  var root = document.querySelector('[data-buy]');
  if (!root) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var wide = window.matchMedia('(min-width: 1024px)');

  /* ---------- Раскладка ---------- */
  var media = root.querySelector('[data-buy-media]');
  var inner = root.querySelector('.buy__inner');
  var gap = root.querySelector('[data-buy-gap]');
  var order = document.querySelector('[data-buy-order]');
  var moreBtn = root.querySelector('[data-buy-more-toggle]');
  var morePanel = moreBtn && document.getElementById(moreBtn.getAttribute('aria-controls'));

  // Кадр рендера p09_v05 (16:9). Доли кадра: дуга — по ширине 0,145…0,855, верхняя точка на 0,065 высоты;
  // кейс с отражением заканчивается на 0,8. Полоса, где кадр должен уместиться целиком: от низа шапки (+ запас)
  // до верха нижнего ряда (− запас). Высота кадра — по этой полосе, ширина ограничена так, чтобы дуга с запасом
  // помещалась в окно; кадр не шире 1600 px. Затемнения под текстом (--fade-top, --fade-bot) заканчиваются
  // у границ полосы и на дугу не ложатся. Считается по offsetTop (сдвиги появления на расчёт не влияют).
  var head = root.querySelector('.buy__head');
  var bottom = root.querySelector('.buy__bottom');
  var ARC_TOP = 0.065, CONTENT_BOTTOM = 0.8, ARC_SPAN = 0.71;
  function measure() {
    if (!gap || !head || !bottom) return;
    var vw = document.documentElement.clientWidth;
    var pad = wide.matches ? 20 : 12;
    var a = inner.offsetTop + head.offsetTop + head.offsetHeight + pad;   // верх полосы
    var b = inner.offsetTop + bottom.offsetTop - pad;                     // низ полосы
    var h = Math.max(120, (b - a) / (CONTENT_BOTTOM - ARC_TOP));
    var w = Math.min(h * 16 / 9, (vw - 2 * (wide.matches ? 40 : 16)) / ARC_SPAN, 1600);
    h = w * 9 / 16;
    // центр полосы содержимого кадра (0,065…0,8) — в центре полосы между шапкой и нижним рядом
    var cy = (a + b) / 2 - ((ARC_TOP + CONTENT_BOTTOM) / 2 - 0.5) * h;
    root.style.setProperty('--cy', Math.round(cy) + 'px');
    root.style.setProperty('--w', Math.round(w) + 'px');
    root.style.setProperty('--fade-top', Math.round(Math.max(inner.offsetTop + head.offsetTop + head.offsetHeight, cy - h / 2 + ARC_TOP * h - 4)) + 'px');
    root.style.setProperty('--fade-bot', Math.round(Math.max(160, root.offsetHeight - (cy - h / 2 + CONTENT_BOTTOM * h))) + 'px');
  }

  if (moreBtn && morePanel) {
    root.classList.add('is-ready');
    var more = moreBtn.closest('[data-buy-more]');
    var list = morePanel.querySelector('.buy__more-list');
    var header = document.querySelector('.site-header');
    var unlockTimer = 0, modeTimer = 0;
    var isOpen = function () { return moreBtn.getAttribute('aria-expanded') === 'true'; };

    // поповер вверх — только на десктопе и только если все условия помещаются в окне над переключателем
    function fitsAbove() {
      if (!wide.matches) return false;
      var top = more.getBoundingClientRect().top - 8;
      var room = top - (header ? header.getBoundingClientRect().bottom : 0) - 8;
      return list.offsetHeight + 10 <= room;   // + внутренние отступы и рамка подложки
    }

    function setMore(open) {
      if (open === isOpen()) return;
      clearTimeout(unlockTimer); clearTimeout(modeTimer);
      if (open) {
        var pop = fitsAbove();
        morePanel.style.transition = 'none';  // смена режима — без анимации из прошлого состояния
        more.classList.toggle('is-pop', pop);
        void morePanel.offsetWidth;
        morePanel.style.transition = '';
        // в потоке (узкие и невысокие окна): место под кейс фиксируется в пикселях, нижний ряд растёт вниз,
        // кейс и шапка не двигаются; после сворачивания снова 1fr
        if (!pop) root.style.setProperty('--gap-row', gap.offsetHeight + 'px');
      }
      moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      morePanel.classList.toggle('is-open', open);
      if (!open) {
        var t = reduce.matches ? 0 : 440;
        unlockTimer = setTimeout(function () { root.style.removeProperty('--gap-row'); measure(); }, t);
        modeTimer = setTimeout(function () {
          if (isOpen() || !more.classList.contains('is-pop')) return;
          // выход из режима поповера без анимации: иначе панель в потоке «досворачивается» и секция дёргается
          morePanel.style.transition = 'none';
          more.classList.remove('is-pop');
          void morePanel.offsetWidth;
          morePanel.style.transition = '';
        }, t);
      }
    }

    moreBtn.addEventListener('click', function () { setMore(!isOpen()); });
    // закрытие: клик вне переключателя и условий, Esc (фокус возвращается на переключатель)
    document.addEventListener('pointerdown', function (e) {
      if (isOpen() && !more.contains(e.target)) setMore(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !isOpen() || (order && order.open)) return;
      setMore(false);
      if (more.contains(document.activeElement) || document.activeElement === document.body) moreBtn.focus({ preventScroll: true });
    });
    // поповер не должен оставаться открытым при смене размера окна (меняется место над переключателем)
    window.addEventListener('resize', function () { if (isOpen() && more.classList.contains('is-pop') && !fitsAbove()) setMore(false); });
  }


  /* ---------- Прогресс для будущего видео ---------- */
  var ticking = false, last = -1;
  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function update() {
    ticking = false;
    var p = reduce.matches ? 0 : clamp(1 - root.getBoundingClientRect().top / window.innerHeight);
    if (Math.abs(p - last) < 0.001) return;
    last = p;
    var v = media && media.querySelector('video[data-buy-scrub]');
    if (v && v.duration) v.currentTime = p * v.duration;
    root.dispatchEvent(new CustomEvent('buy:progress', { detail: { p: p } }));
  }
  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }
  function onResize() { measure(); onScroll(); }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);
  window.addEventListener('load', onResize);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(onResize);
  if ('ResizeObserver' in window && gap) new ResizeObserver(measure).observe(gap);   // место под кейс изменилось — кейс следом
  [reduce, wide].forEach(function (m) { if (m.addEventListener) m.addEventListener('change', function () { last = -1; onResize(); }); });
  onResize();

  /* ---------- Окно заказа ---------- */
  var cta = root.querySelector('[data-buy-cta]');
  if (!cta || !order) return;
  var closeBtn = order.querySelector('[data-buy-close]');
  var backBtn = order.querySelector('[data-buy-back]');
  var stepLabel = order.querySelector('[data-buy-step]');
  var bar = order.querySelector('[data-buy-bar]');
  var body = order.querySelector('[data-buy-body]');
  var panes = Array.prototype.slice.call(order.querySelectorAll('[data-pane]'));
  var agree = order.querySelector('[data-buy-agree]');
  var toDelivery = order.querySelector('[data-buy-go="3"]');
  var form = order.querySelector('[data-buy-form]');
  var fill = order.querySelector('[data-buy-fill]');
  var finishBtn = order.querySelector('[data-buy-finish]');
  var step = 1, busy = 0, closeTimer = 0, opener = null;

  var FIELDS = [
    { name: 'name', ok: function (v) { return v.trim().length > 1; } },
    { name: 'email', ok: function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()); } },
    { name: 'address', ok: function (v) { return v.trim().length > 4; } }
  ];
  var TEST = { name: 'Анна Тестова', email: 'anna@example.com', address: 'Москва, ул. Примерная, д. 1, кв. 1' };

  function pane(n) { return panes.filter(function (p) { return +p.getAttribute('data-pane') === n; })[0]; }

  function chrome(n) {
    backBtn.hidden = !(n === 2 || n === 3);
    stepLabel.textContent = n <= 3 ? 'Шаг ' + n + '\u00a0из\u00a03' : 'Готово';
    bar.style.setProperty('--p', (Math.min(n, 3) / 3).toFixed(4));
    var t = pane(n).querySelector('.buyorder__title');
    order.setAttribute('aria-labelledby', t.id);
  }

  function go(n) {
    if (n === step || busy) return;
    var from = pane(step), to = pane(n), dir = n > step ? 1 : -1;
    step = n;
    chrome(n);
    var focusTitle = function () { to.querySelector('.buyorder__title').focus({ preventScroll: true }); };
    if (reduce.matches) {
      from.hidden = true; to.hidden = false; focusTitle();
      return;
    }
    busy = 1;
    var h0 = body.offsetHeight;
    from.classList.add('is-leaving');
    setTimeout(function () {
      from.hidden = true; from.classList.remove('is-leaving');
      to.style.setProperty('--dir', dir);
      to.classList.add('is-entering');
      to.hidden = false;
      var h1 = body.offsetHeight;
      body.style.height = h0 + 'px';
      body.classList.add('is-sizing');
      void body.offsetHeight;
      body.style.height = h1 + 'px';
      requestAnimationFrame(function () {
        to.classList.add('is-entered');
        focusTitle();
      });
      setTimeout(function () {
        body.classList.remove('is-sizing'); body.style.height = '';
        to.classList.remove('is-entering', 'is-entered');
        busy = 0;
      }, 380);
    }, 140);
  }

  function setErr(f, show) {
    var input = form.elements[f.name];
    var err = document.getElementById(input.getAttribute('aria-describedby'));
    if (show) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    err.hidden = !show;
  }

  function reset() {
    panes.forEach(function (p) { p.hidden = +p.getAttribute('data-pane') !== 1; p.classList.remove('is-leaving', 'is-entering', 'is-entered'); });
    body.classList.remove('is-sizing'); body.style.height = '';
    step = 1; busy = 0;
    agree.checked = false; toDelivery.disabled = true;
    form.reset();
    FIELDS.forEach(function (f) { setErr(f, false); });
    chrome(1);
  }

  function openOrder(e) {
    if (order.open) return;
    opener = (e && e.currentTarget) || cta;
    clearTimeout(closeTimer);
    reset();
    document.documentElement.classList.add('is-buyorder-open');
    order.showModal();
    void order.offsetWidth;                    // старт перехода из начального состояния
    order.classList.add('is-open');
    pane(1).querySelector('.buyorder__title').focus({ preventScroll: true });
  }
  function closeOrder() {
    if (!order.open) return;
    order.classList.remove('is-open');
    var finish = function () {
      order.close();
      document.documentElement.classList.remove('is-buyorder-open');
      reset();                                 // демо: ничего не остаётся после закрытия
      (opener || cta).focus({ preventScroll: true });
    };
    clearTimeout(closeTimer);
    if (reduce.matches) finish(); else closeTimer = setTimeout(finish, 240);
  }

  cta.addEventListener('click', openOrder);
  Array.prototype.forEach.call(document.querySelectorAll('[data-buy-open]'), function (btn) {
    btn.addEventListener('click', openOrder);
  });
  closeBtn.addEventListener('click', closeOrder);
  order.addEventListener('cancel', function (e) { e.preventDefault(); closeOrder(); });   // Esc — с анимацией
  order.addEventListener('click', function (e) {               // клик по затемнению
    if (e.target !== order) return;
    var r = order.getBoundingClientRect();
    var inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside) closeOrder();
  });

  Array.prototype.forEach.call(order.querySelectorAll('[data-buy-go]'), function (b) {
    b.addEventListener('click', function () { go(+b.getAttribute('data-buy-go')); });
  });
  backBtn.addEventListener('click', function () { if (step === 2 || step === 3) go(step - 1); });
  agree.addEventListener('change', function () { toDelivery.disabled = !agree.checked; });

  // поля проверяются при подтверждении; исправленное поле сразу снимает ошибку
  FIELDS.forEach(function (f) {
    form.elements[f.name].addEventListener('input', function (e) {
      if (e.target.getAttribute('aria-invalid') === 'true' && f.ok(e.target.value)) setErr(f, false);
    });
  });
  fill.addEventListener('click', function () {
    FIELDS.forEach(function (f) { form.elements[f.name].value = TEST[f.name]; setErr(f, false); });
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();                        // демо: никакой отправки
    var first = null;
    FIELDS.forEach(function (f) {
      var bad = !f.ok(form.elements[f.name].value);
      setErr(f, bad);
      if (bad && !first) first = form.elements[f.name];
    });
    if (first) { first.focus(); return; }
    go(4);
  });
  finishBtn.addEventListener('click', closeOrder);
})();

/* Магнитный переход 08 → 09. Не глобальный scroll snap: мягкое притягивание целого экрана, один раз за переход.
   Версия 22.12.2026, вечер: магнит продолжает собственную прокрутку посетителя, а не запускает отдельную анимацию.
   Запуск: посетитель сам прокручивает вниз (колесо, трекпад, клавиши; ввод за последние 0,6 с), 08 досмотрена —
   секция 09 уже начала накрывать её (верх 09 выше 96 % высоты окна, --cover ≥ 0,04), страница движется вниз.
   Ожидания паузы или конца жеста нет: подхват в том же кадре, где выполнено условие.
   На касании — сразу после отпускания пальца, со скоростью инерции (пока палец на экране, не начинается).
   Скорость: оценивается по последним 100 мс прокрутки (px/мс) и передаётся в доводку как начальная.
   Движение: кривая пятой степени от текущего положения до верха секции с условиями
     x(0) = текущее положение, x'(0) = текущая скорость, x''(0) = 0 (без толчка ускорения),
     x(T) = верх секции, x'(T) = 0, x''(T) = 0 (мягкое замедление без отскока).
   T = 600 мс + 0,75 мс на пиксель пути, от 700 до 1300 мс; если посетитель уже движется быстро, T сокращается
   так, чтобы кривая не перелетала цель (x'(0)·T ≤ 2 · путь). Скорость в момент подхвата непрерывна.
   Конфликт с нативной инерцией: первый же программный шаг прерывает плавную прокрутку колеса в браузере,
   а дальнейшие события колеса/трекпада вниз поглощаются: во время доводки и после неё 350 мс, а если поток
   инерции трекпада ещё идёт — пока он не прервётся на 160 мс (не дольше 1,5 с), чтобы хвост не протолкнул страницу.
   Колесо вверх, клавиши вверх, касание, нажатие мыши (в т. ч. полоса прокрутки) сразу останавливают движение.
   Переход 08 → 09 (уход 08 вглубь и затемнение, js/scroll-transition.js) считается из положения прокрутки и
   просто следует за ней: отдельной анимации, которая могла бы спорить с доводкой, нет.
   Повтор: после доводки или её прерывания эффект выключен, пока секция не уйдёт ниже окна целиком (новый переход
   из 08) или посетитель не прокрутит дальше в неё; так не бывает зацикливания внутри одного перехода.
   Вверх не притягивает. Якорные ссылки и другая программная прокрутка не притягивают (нет ввода посетителя).
   Выключен при prefers-reduced-motion, на окнах ниже 520 px и пока открыто окно заказа или плеер. */
(function () {
  'use strict';
  var root = document.querySelector('[data-buy][data-sheet-over]');
  if (!root) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var tall = window.matchMedia('(min-height: 520px)');
  var START = 0.04, INPUT_WINDOW = 600, SETTLE = 350, V_WINDOW = 100, V_MAX = 6;   // V — px/мс
  var DOWN = { ArrowDown: 1, PageDown: 1, ' ': 1, Spacebar: 1, End: 1 };
  var UP = { ArrowUp: 1, PageUp: 1, Home: 1 };
  var lastInput = -1e9, lastY = window.scrollY;   // не 0: иначе первые 600 мс после загрузки (восстановление позиции) считались бы вводом
  var raf = 0, armed = true, touching = false, settleUntil = 0, settleCap = 0;
  var samples = [];                                   // [время, положение] последних событий прокрутки

  function now() { return performance.now(); }
  function cover() { return 1 - root.getBoundingClientRect().top / window.innerHeight; }
  function busy() {
    var h = document.documentElement;
    return h.classList.contains('is-buyorder-open') || h.classList.contains('is-player-open');
  }
  // во время якорного перемещения (js/pending-links.js, класс is-nav-scrolling) — не вмешиваться
  function enabled() { return !reduce.matches && tall.matches && !busy() && !document.documentElement.classList.contains('is-nav-scrolling'); }
  function moving() { return raf !== 0; }

  function stop() { if (raf) { cancelAnimationFrame(raf); raf = 0; } settleUntil = 0; }

  function sample(t, y) {
    samples.push([t, y]);
    while (samples.length > 2 && t - samples[0][0] > V_WINDOW) samples.shift();
  }
  // текущая скорость прокрутки вниз, px/мс (0, если страница стоит или едет вверх)
  function velocity(t) {
    if (samples.length < 2) return 0;
    var a = samples[0], b = samples[samples.length - 1];
    if (t - b[0] > 80) return 0;                      // давно не было движения
    var dt = b[0] - a[0];
    if (dt < 8) return 0;
    return Math.max(0, Math.min(V_MAX, (b[1] - a[1]) / dt));
  }

  function pull(v0) {
    var from = window.scrollY, dist = root.getBoundingClientRect().top;
    armed = false;
    if (dist <= 1) return;
    var T = Math.max(700, Math.min(1300, 600 + dist * 0.75));
    if (v0 * T > 2 * dist) T = Math.max(300, 2 * dist / v0);   // не перелетать цель
    var a = v0 * T / dist;                              // начальная скорость в долях пути за T
    var c3 = 10 - 6 * a, c4 = -15 + 8 * a, c5 = 6 - 3 * a;
    var t0 = now() - 1000 / 60;                         // первый шаг — уже следующий кадр движения
    var step = function () {
      var k = Math.min(1, (now() - t0) / T);
      var k3 = k * k * k;
      var p = a * k + c3 * k3 + c4 * k3 * k + c5 * k3 * k * k;
      window.scrollTo({ top: from + dist * p, behavior: 'instant' });
      if (k < 1) raf = requestAnimationFrame(step);
      else { raf = 0; settleUntil = now() + SETTLE; settleCap = now() + 1500; }
    };
    step();                                             // в этом же кадре: без паузы между прокруткой и доводкой
  }

  function maybePull() {
    if (moving() || !armed || touching || !enabled()) return;
    if (now() - lastInput > INPUT_WINDOW) return;
    var c = cover();
    if (c >= START && c < 0.995) pull(velocity(now()));
  }

  window.addEventListener('scroll', function () {
    var y = window.scrollY, t = now();
    if (!moving()) {
      sample(t, y);
      var c = cover();
      if (c <= 0.005 || c >= 1.35) armed = true;     // секция снова ниже окна или посетитель ушёл дальше в неё
      if (y > lastY) maybePull();
    } else samples = [];
    lastY = y;
  }, { passive: true });

  // колесо/трекпад: вниз во время доводки (и инерция сразу после) — поглощается, вверх — останавливает
  window.addEventListener('wheel', function (e) {
    var t = now();
    if (moving() || t < settleUntil) {
      if (e.deltaY < 0) { stop(); lastInput = t; return; }
      e.preventDefault();
      // инерция трекпада продолжает приходить после доводки: поглощаем, пока поток не прервётся на 160 мс
      // (но не дольше 1,5 с после доводки), чтобы хвост инерции не протолкнул страницу дальше секции
      if (!moving()) settleUntil = Math.min(settleCap, Math.max(settleUntil, t + 160));
      return;
    }
    lastInput = now();
  }, { passive: false });
  window.addEventListener('keydown', function (e) {
    if (moving()) {
      if (UP[e.key]) { stop(); lastInput = now(); }
      else if (DOWN[e.key]) e.preventDefault();
      return;
    }
    if (DOWN[e.key] || UP[e.key]) lastInput = now();
  });
  window.addEventListener('touchstart', function () { touching = true; stop(); }, { passive: true });
  window.addEventListener('touchend', function () {
    touching = false; lastInput = now();
    requestAnimationFrame(maybePull);
  }, { passive: true });
  window.addEventListener('touchcancel', function () { touching = false; }, { passive: true });
  window.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'touch') stop(); }, { passive: true });
})();
