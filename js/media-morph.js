/* Секция 04 «Созданы для сна»: трансформация кадра и шаги истории о комфорте.

   Один элемент [data-morph-media] непрерывно переходит из кадра почти на весь экран в блок сетки [data-morph-slot]
   и обратно при прокрутке вверх. Видимое окно задаёт clip-path: inset(...), положение и масштаб — transform;
   в каждом кадре масштаб — «cover» для текущего окна, поэтому картинка не искажается.
   Внутри медиа — слои [data-morph-layer] (по одному на шаг [data-step]); виден слой текущего шага.
   Слой без <img>/<video> — временный серый кадр с описанием сцены (data-scene); подпись держится в видимом окне.

   Режимы:
   - ширина ≥ 1024 px и высота ≥ 620 px: сцена закреплена (sticky). Заголовок и вводная фраза на фоне страницы,
     кадр раскрывается из линии нулевой высоты на всю ширину до низа экрана, а текст в это время поднимается
     к хедеру; затем кадр сжимается в блок 3:2 слева, текст возвращается на место;
     справа под вводной фразой шаги: текущий раскрыт, кадр слева меняется вместе с ним;
   - уже или ниже: без закрепления сцены; блок кадра закреплён сверху, шаги прокручиваются под ним,
     текущий — шаг у середины экрана;
   - prefers-reduced-motion: без трансформации и плавных переходов, кадр и шаг меняются по прокрутке сразу.
   Всё считается из положения прокрутки, поэтому прокрутка назад проигрывает сцену в обратную сторону.
   Плавность (22.12.2026): сцена следует не за самой прокруткой, а за её мягкой копией — критически
   демпфированное следование с постоянной 90 мс. Ступеньки колеса мыши превращаются в непрерывное движение,
   без отскока и без лишней задержки; при якорном переходе и больших скачках копия встаёт на место сразу. */
(function () {
  'use strict';

  var root = document.querySelector('[data-morph]');
  if (!root) return;
  var slot = root.querySelector('[data-morph-slot]');
  var media = root.querySelector('[data-morph-media]');
  var pin = root.querySelector('.morph__pin');
  var list = root.querySelector('[data-morph-text]');
  var steps = Array.prototype.slice.call(root.querySelectorAll('[data-step]'));
  var layers = Array.prototype.slice.call(root.querySelectorAll('[data-morph-layer]'));
  var heads = Array.prototype.slice.call(root.querySelectorAll('[data-morph-head]'));
  if (!slot || !media || !pin) return;

  // Временные кадры: слой без медиа или с файлом, который не загрузился
  layers.forEach(function (l) {
    var m = l.querySelector('img, video');
    if (!m) { l.classList.add('is-placeholder'); return; }
    m.addEventListener('error', function () { l.classList.add('is-placeholder'); });
  });

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var pinMQ = window.matchMedia('(min-width: 1024px) and (min-height: 620px)');
  /* Мобильный поток (23.12.2026): до 1023 px секция — обычная вертикальная страница: кадр → пункт → описание,
     три раза подряд (css/comfort.css, .morph--flow). Скрипт в этом режиме ничего не считает и не слушает
     прокрутку: нет закрепления, трансформации, слоёв и переключения пунктов. */
  var flowMQ = window.matchMedia('(max-width: 1023px)');
  var flow = false;

  var A = parseFloat(media.getAttribute('data-aspect')) || 16 / 9;   // ширина / высота «полного кадра»
  var FOCUS = [0.5, 0.5];

  // Путь закрепления — PIN экранов (в CSS --pin: 166svh). С 23.12.2026 шагов три (шаг «Держатся до утра» убран),
  // поэтому путь короче на один шаг (было 200svh), а все отметки заданы в долях экрана, как и раньше:
  // раскрытие 0–0,20 экрана, пауза до 0,28, сжатие 0,28–0,68, список раскрывается 0,56–0,72,
  // шаги с 0,60 / 0,94 / 1,28 экрана (интервал 0,34, как раньше), после последнего — 0,38 экрана до конца закрепления.
  var PIN = 1.66;
  function fr(v) { return v / PIN; }                   // доля пути закрепления по длине в экранах
  var AT = [fr(0.60), fr(0.94), fr(1.28)];

  var geo = null, morphing = false, pinned = false, ticking = false, stripOffset = 0, LIFT = 0, DROP = 0;

  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }

  function cssPx(name, fb) {
    var v = parseFloat(getComputedStyle(root).getPropertyValue(name));
    return isNaN(v) ? fb : v;
  }
  // Подъём заголовка и вводной фразы, px: 0 — на месте в сетке, LIFT — у хедера
  function setLift(px) { root.style.setProperty('--lift', px.toFixed(2) + 'px'); }

  function headerSpace() {
    return parseFloat(getComputedStyle(root).getPropertyValue('--header-space')) || 72;
  }

  /* Окна (в координатах блока-слота): start — исходное, end — блок в сетке */
  function measure() {
    var vw = document.documentElement.clientWidth;
    var s = slot.getBoundingClientRect();
    var end = { x: 0, y: 0, w: s.width, h: s.height };
    var start;
    if (pinned) {
      setLift(0);                                         // меряем заголовок на его месте в сетке
      var p = pin.getBoundingClientRect();
      var headTop = heads.reduce(function (m, el) { return Math.min(m, el.getBoundingClientRect().top); }, Infinity);
      // от строки заголовка до низа экрана, на всю ширину: текст остаётся на фоне страницы, на кадр не ложится
      var top = heads.reduce(function (m, el) { return Math.max(m, el.getBoundingClientRect().bottom); }, p.top + headerSpace());
      var gap = parseFloat(getComputedStyle(slot.parentNode).rowGap) || 48;   // отступ в двух колонках (48 px)
      var fullGap = cssPx('--space-24', 24);                // отступ над полным кадром — прежний, кадр не уменьшается
      top += gap;
      // насколько можно поднять текст: до хедера 68 px плюс отступ 24 px из дизайн-системы
      LIFT = Math.max(0, headTop - (p.top + cssPx('--size-header', 68) + cssPx('--space-24', 24)));
      stripOffset = top - p.top;                            // где линия раскрытия относительно верха сцены (текст на месте)
      // полный кадр: от поднятой строки заголовка до низа экрана
      DROP = LIFT + gap - fullGap;                          // на сколько поднимается верх окна за раскрытие
      start = { x: -s.left, y: top - DROP - s.top, w: vw, h: p.bottom - top + DROP };
    } else {
      LIFT = 0; DROP = 0; setLift(0);
      var h = s.height * 1.08;                              // на всю ширину окна, той же высоты, что блок
      start = { x: -s.left, y: (s.height - h) / 2, w: vw, h: h };
    }
    var Wb = Math.max(start.w, start.h * A, end.w, end.h * A);
    geo = { start: start, end: end, W: Wb, H: Wb / A };
    media.style.setProperty('--mw', Wb.toFixed(2) + 'px');
    media.style.setProperty('--mh', (Wb / A).toFixed(2) + 'px');
  }

  /* Поставить медиа в состояние.
     open(o), o ∈ [0, 1] — только в закреплённом режиме: картинка стоит там, где будет полный кадр, и открывается
       маской из линии нулевой высоты. Верх окна поднимается вместе с заголовком, низ уходит к низу экрана;
       оба края ведёт одна кривая g(o), поэтому текст и кадр движутся как одно целое.
     apply(t), t ∈ [0, 1] — полный кадр перестраивается в блок сетки, углы скругляются, текст возвращается на место. */
  var RADIUS = 8;
  function frame(ww, wh, cx, cy, s, cutTop, cutBottom, k) {
    var wE = ww / s, hE = wh / s;
    var l = (geo.W - wE) * FOCUS[0], r = geo.W - wE - l;
    var tp = (geo.H - hE) * FOCUS[1], bt = geo.H - hE - tp;
    var tx = cx - s * (l + wE / 2), ty = cy - s * (tp + hE / 2);
    tp += cutTop / s; bt += cutBottom / s;               // маска раскрытия, px экрана → px кадра
    var rad = (RADIUS * k) / s;
    media.style.clipPath = 'inset(' + tp.toFixed(3) + 'px ' + r.toFixed(2) + 'px ' + bt.toFixed(3) + 'px ' + l.toFixed(2) + 'px round ' + rad.toFixed(2) + 'px)';
    media.style.transform = 'translate3d(' + tx.toFixed(2) + 'px,' + ty.toFixed(2) + 'px,0) scale(' + s.toFixed(5) + ')';
    // подпись временного кадра — в видимом окне, постоянного размера на экране
    media.style.setProperty('--cap-x', (l + 24 / s).toFixed(1) + 'px');
    media.style.setProperty('--cap-y', (tp + 24 / s).toFixed(1) + 'px');
    media.style.setProperty('--cap-w', Math.max(120, ww - 48).toFixed(0) + 'px');
    media.style.setProperty('--cap-s', (1 / s).toFixed(4));
  }
  function open(o) {
    var a = geo.start;
    var g = o * o * (3 - 2 * o);                          // 0 → 1, на старте почти без скорости: сначала 1 px, потом больше
    var top = a.y + DROP * (1 - g);                       // верх окна: от линии под текстом вверх вместе с текстом
    var bottom = top + (a.y + a.h - top) * g;             // низ окна: от той же линии вниз к низу экрана
    var s = Math.max(a.w / geo.W, a.h / geo.H);
    frame(a.w, a.h, a.x + a.w / 2, a.y + a.h / 2, s, top - a.y, a.y + a.h - bottom, 0);
    setLift(-LIFT * g);
  }
  function apply(t) {
    var a = geo.start, b = geo.end;
    var ww = lerp(a.w, b.w, t), wh = lerp(a.h, b.h, t);
    var cx = lerp(a.x + a.w / 2, b.x + b.w / 2, t), cy = lerp(a.y + a.h / 2, b.y + b.h / 2, t);
    frame(ww, wh, cx, cy, Math.max(ww / geo.W, wh / geo.H), 0, 0, t);
    setLift(-LIFT * (1 - t));                             // текст опускается на место вместе со сжатием кадра
  }

  /* Текущий шаг: раскрыт, отмечен линией; кадр — его слой */
  var marked = -2;
  function mark(i) {
    if (i === marked) return;
    marked = i;
    steps.forEach(function (el, k) {
      el.classList.toggle('is-current', k === i);
      if (k === i) el.setAttribute('aria-current', 'step'); else el.removeAttribute('aria-current');
    });
  }
  function showLayers(o) {            // o[i] — прозрачность слоя i (слои выше по порядку накрывают предыдущие)
    layers.forEach(function (l, i) { l.style.setProperty('--o', (i === 0 ? 1 : o[i] || 0).toFixed(3)); });
  }
  // Узкие экраны и «уменьшить движение»: текущий — последний шаг, верх которого прошёл 68 % высоты окна
  // (было 60 %; с тремя шагами последний успевает стать текущим раньше, чем к нему подходит секция 05)
  function byViewport() {
    var line = window.innerHeight * 0.68, cur = 0;
    steps.forEach(function (el, i) { if (el.getBoundingClientRect().top < line) cur = i; });
    return cur;
  }

  /* Мягкая прокрутка для сцены: ys догоняет scrollY по экспоненте (τ = 90 мс) */
  var TAU = 90, ys = window.scrollY, lastT = 0, follow = 0;
  function smoothY(now) {
    var y = window.scrollY, vh = window.innerHeight;
    var snap = document.documentElement.classList.contains('is-nav-scrolling') || Math.abs(y - ys) > vh * 1.5 || !lastT;
    if (snap) ys = y;
    else ys += (y - ys) * (1 - Math.exp(-Math.min(64, now - lastT) / TAU));
    if (Math.abs(y - ys) < 0.3) ys = y;
    lastT = now;
    return y - ys;                       // на сколько сцена отстаёт от фактической прокрутки, px
  }

  function update(now) {
    ticking = false;
    var vh = window.innerHeight;
    var lag = smoothY(typeof now === 'number' ? now : performance.now());
    if (lag !== 0 && !follow) follow = requestAnimationFrame(function (t) { follow = 0; update(t); });
    if (morphing && pinned && geo) {
      var r = root.getBoundingClientRect();
      r = { top: r.top + lag, height: r.height };
      var span = r.height - vh;
      var p = clamp(-r.top / span);
      // Раскрытие: прогресс 0 — линия под текстом впервые у низа окна, высота окна кадра 0 px;
      // прогресс 1 — на 0,10 пути закрепления, полный кадр, текст у хедера. До появления линии — 0 px.
      var travelled = vh - (r.top + stripOffset);           // на сколько линия поднялась от низа окна
      var o = clamp(travelled / (vh - stripOffset + fr(0.20) * span));
      if (o < 1) open(o);
      else apply(easeInOut(clamp((p - fr(0.28)) / fr(0.40))));
      if (list) list.style.setProperty('--t', easeOut(clamp((p - fr(0.56)) / fr(0.16))).toFixed(3));
      var cur = -1;
      AT.forEach(function (a, i) { if (p >= a) cur = i; });
      mark(cur);
      showLayers(AT.map(function (a) { return smooth(a - fr(0.06), a + fr(0.06), p); }));
      return;
    }
    var c = byViewport();
    mark(c);
    showLayers(layers.map(function (l, i) { return i <= c ? 1 : 0; }));
    if (morphing && geo) {
      var sr = slot.getBoundingClientRect();
      // кадр сужается от ширины окна до блока, пока блок поднимается к своему месту
      apply(easeInOut(clamp((vh * 0.95 - (sr.top + lag)) / (vh * 0.6))));
    }
  }

  function onScroll() { if (flow) return; if (!ticking && !follow) { ticking = true; requestAnimationFrame(update); } }
  function onResize() {
    if (flow) return;
    ys = window.scrollY; lastT = 0;
    pinned = morphing && pinMQ.matches;
    root.classList.toggle('morph--pinned', pinned);
    if (morphing) measure();
    update();
  }

  function setMode() {
    flow = flowMQ.matches;
    root.classList.toggle('morph--flow', flow);
    if (flow) {                          // поток: снять всё, что ставил скрипт, и больше ничего не считать
      morphing = false; pinned = false;
      root.classList.remove('is-morphing', 'morph--pinned'); root.classList.add('is-still');
      if (follow) { cancelAnimationFrame(follow); follow = 0; }
      media.style.removeProperty('transform'); media.style.removeProperty('clip-path'); setLift(0);
      ['--mw', '--mh', '--cap-x', '--cap-y', '--cap-w', '--cap-s'].forEach(function (v) { media.style.removeProperty(v); });
      if (list) list.style.removeProperty('--t');
      layers.forEach(function (l) { l.style.removeProperty('--o'); });
      marked = -2;
      steps.forEach(function (el) { el.classList.remove('is-current'); el.removeAttribute('aria-current'); });
      return;
    }
    morphing = !reduce.matches;
    root.classList.toggle('is-morphing', morphing);
    root.classList.toggle('is-still', !morphing);
    if (!morphing) {
      media.style.removeProperty('transform');
      media.style.removeProperty('clip-path');
      setLift(0);
      ['--mw', '--mh', '--cap-x', '--cap-y', '--cap-w', '--cap-s'].forEach(function (v) { media.style.removeProperty(v); });
      if (list) list.style.removeProperty('--t');
    }
    onResize();
  }

  // Точка приземления якорной навигации (js/pending-links.js): первое полноценное состояние сцены —
  // кадр уже в блоке сетки, вводная фраза и список шагов раскрыты, текущий — первый шаг (0,36 пути закрепления).
  // Без закрепления — обычное правило (верх секции под хедером).
  var section = root.closest('section') || root;
  section.dreamLanding = function () {
    if (!(morphing && pinned)) return NaN;
    var r = root.getBoundingClientRect();
    return window.scrollY + r.top + fr(0.72) * (r.height - window.innerHeight);
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);
  var onMQ = function () { setMode(); };
  [reduce, pinMQ, flowMQ].forEach(function (mq) { if (mq.addEventListener) mq.addEventListener('change', onMQ); else if (mq.addListener) mq.addListener(onMQ); });
  setMode();
  // шрифты могут сдвинуть раскладку — пересчитать после загрузки
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(onResize);
  window.addEventListener('load', function () { if (!flow) onResize(); });
  // Высота списка меняется после загрузки (пункты схлопываются с анимацией) и при смене шага;
  // от неё зависит центрированная раскладка, поэтому окна кадра пересчитываются вслед за ней
  if (window.ResizeObserver && list) {
    var roPending = false;
    new ResizeObserver(function () {
      if (roPending || !morphing || flow) return;
      roPending = true;
      requestAnimationFrame(function () { roPending = false; onResize(); });
    }).observe(list);
  }
})();
