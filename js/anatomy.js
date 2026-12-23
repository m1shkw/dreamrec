/* Секция 05 «Как устроен патч» (эксперимент).
   Основа — ролик pxa_anatomy_v01 из Blender (16:9, 360 кадров, 30 fps, 12 с). Время ролика ведёт прокрутка.

   Одна шкала. u — пройденная часть закрепления в экранах (0…U). Из u в одном render() считаются окно маски,
   время ролика и видимость текста, поэтому они не расходятся ни вперёд, ни назад:
     0–0,7      раскрытие из линии по центру. Неподвижные первые 0,62 с ролика пропущены: с первого пикселя окна
                патч начинает разделяться, к 30–40 % раскрытия слои уже заметно разошлись (1,4–1,6 с)
     0,7–1,2    разбор доходит до конца, патч разобран, номера 01–04 на кромках (2,45 → 3,3 с)
     1,2–4,35   камера проходит слои 01–04; пояснение слоя 04 читают, пока камера тормозит у слоя (10,9 → 11,4 с)
     4,35–4,5   пояснение и подложка гаснут
     4,45–4,95  окно сворачивается к линии по центру, а ролик доигрывает последний участок (11,5 → 11,97 с):
                последний кадр приходит вместе с полным закрытием
   Опорные времена — из pxa_anatomy_v01_timing.md.
   Вход из 04: сцена 05 заходит под конец секции 04 (entryLayout()): закрепление 05 начинается, когда нижняя
   кромка содержимого 04 ([data-handoff-edge]) поднимается на 24 px выше центральной линии маски. Линия появляется
   сразу под уходящим содержимым 04 и, раскрываясь, его не догоняет (край окна движется медленнее прокрутки).
   Заголовок и вводная часть проявляются вместе, по одному коэффициенту: диапазон TEXT_IN (во второй половине
   раскрытия), умноженный на entryClear (место заголовка уже свободно от содержимого 04).
   Переход к 06: секция 06 заходит под последний экран закреплённой сцены (css/anatomy.css, «Стык с секцией 06»),
   поэтому её содержимое появляется на месте сворачивающегося кадра (js/seq-reveal.js), без пустого экрана.

   Маска. Ролик и продолжение кадра закреплены на экране (position: fixed) и не двигаются и не масштабируются.
   clip-path: inset(…) стоит на них самих, а не на sticky-сцене: окно задано в координатах экрана, его центр —
   середина области под хедером, верх и низ считаются из одной половины высоты (C − h и C + h), поэтому края
   идут симметрично, а центр неподвижен. Раскрытие и закрытие идут только пока сцена закреплена.

   Перемотка. Цель (target) считается из прокрутки; показываемое время (shown) догоняет её со сглаживанием
   в requestAnimationFrame. Новый currentTime ставится, только когда браузер закончил прошлую перемотку
   (video.seeking === false), поэтому запросы не копятся и обратная прокрутка остаётся плавной.
   Пояснения слоёв следуют за показываемым временем (LAYER_T), а не за прокруткой, и всегда совпадают с кадром.

   Кадр. Ролик на всю сцену без растушёвки, 16:9 (layout()). Поля без ролика закрывает продолжение кадра на canvas
   (drawVeil). Пояснение слоя лежит на светлой подложке (--plate).

   prefers-reduced-motion: ролик не загружается, секция без закрепления — разобранный вид (постер C)
   с номерами и все четыре пояснения (стили .is-reduced). */
(function () {
  'use strict';
  var section = document.querySelector('[data-anatomy]');
  if (!section) return;
  var stage = section.querySelector('[data-anatomy-stage]');
  var veil = section.querySelector('[data-anatomy-veil]');
  var media = section.querySelector('[data-anatomy-media]');
  var video = section.querySelector('[data-anatomy-video]');
  var stillImg = section.querySelector('.anatomy__still img');
  var area = section.querySelector('[data-anatomy-area]');
  var intro = section.querySelector('[data-anatomy-intro]');
  var title = section.querySelector('.anatomy__title');
  var cards = Array.prototype.slice.call(section.querySelectorAll('.anatomy__card'));
  var index = Array.prototype.slice.call(section.querySelectorAll('.anatomy__index li'));
  var badges = Array.prototype.slice.call(section.querySelectorAll('.anatomy__badge')).map(function (b) {
    return { el: b, a: b.getAttribute('data-anchor').split(/\s+/).map(Number) };
  });
  if (!stage || !media || !video) return;

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var wide = window.matchMedia('(min-width: 1024px) and (min-aspect-ratio: 1/1)');
  /* Мобильный режим (23.12.2026, правка 03): узкие и портретные экраны. Сцена закреплена, прокрутка ведёт разборку
     и пояснения слоёв так же, как на десктопе, но без раскрытия из линии и закрытия к ней. Заголовок на светлом фоне
     страницы, ролик — в отдельном медиаблоке по сетке со скруглением 8 px (рамка .anatomy__area, её место и размер
     от текста не зависят), пояснения под ним без подложки (класс .is-flat, css/anatomy.css).
     Не считаются маска, продолжение кадра на canvas, стык с 04 (отрицательный отступ и замеры её кромки в каждом
     кадре), ожидание заголовка 06 и высота подложки; 06 идёт обычным потоком после сцены. */
  var flat = false;
  var PIN_TOP = 0;                                   // где сцена закрепляется: 0, на мобильных — под хедером (правка 05)
  function isFlat() { return !wide.matches && !reduce.matches; }

  var VW = 1920, VH = 1080;                         // кадр ролика
  var BBOX = [0.272, 0.070, 0.728, 0.930];          // габарит разобранного патча (состояние C), доли кадра
  var U = 4.95;                                      // длина закрепления в экранах (в CSS --pin: 495vh)
  var MAP = [                                        // [u, время ролика, с]
    [0.00, 0.62], [0.30, 1.60], [0.70, 2.45], [0.95, 2.80], [1.20, 3.30], [1.55, 4.80], [2.00, 5.80],
    [2.30, 6.97], [2.80, 7.97], [3.10, 9.13], [3.60, 10.13], [3.85, 10.90], [4.35, 11.40], [4.45, 11.50], [U, 11.97]
  ];
  var REVEAL = [0, 0.7], TEXT_IN = [0.4, 0.7], TEXT_OUT = [4.35, 4.5], CLOSE = [4.45, U];
  var LAYER_T = [4.3, 6.4, 8.55, 10.7];             // с какого времени объясняется слой 01…04
  var END = 11.97;
  // кривая окна: smoothstep с линейной долей — окно откликается с первого пикселя прокрутки и мягко доходит до края
  function ease(v) { return 0.4 * v + 0.6 * v * v * (3 - 2 * v); }

  function clamp(v, a, b) { return Math.min(b === undefined ? 1 : b, Math.max(a === undefined ? 0 : a, v)); }
  function smooth(a, b, v) { var t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }
  function timeAt(p) {
    if (p <= MAP[0][0]) return MAP[0][1];
    for (var i = 1; i < MAP.length; i++) {
      if (p <= MAP[i][0]) {
        var a = MAP[i - 1], b = MAP[i];
        return a[1] + (b[1] - a[1]) * ((p - a[0]) / (b[0] - a[0] || 1));
      }
    }
    return END;
  }
  function layerAt(t) { var k = -1; LAYER_T.forEach(function (v, i) { if (t >= v) k = i; }); return k; }
  function px(name, fb) { var v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)); return isNaN(v) ? fb : v; }

  /* ---------- Источник ролика: 1920 на десктопе, 1280 уже 1024 px ---------- */
  var still_ = false;
  function pickSource() {
    if (reduce.matches) {
      if (video.getAttribute('src')) { video.removeAttribute('src'); video.load(); }
      return;
    }
    var isWide = window.innerWidth >= 1024;
    var src = video.getAttribute(isWide ? 'data-src-wide' : 'data-src-narrow');
    var poster = isWide ? 'assets/img/anatomy/poster-a-1920.jpg' : 'assets/img/anatomy/poster-a-1280.jpg';
    if (video.getAttribute('src') !== src) {
      video.setAttribute('poster', poster);
      video.src = src;
      video.load();
      shown = -1;                                   // после загрузки поставить кадр заново
    }
  }

  /* ---------- Геометрия: ролик на всю сцену ----------
     Десктоп: масштаб — наименьший, при котором ролик закрывает окно под хедером; по ширине кадр по центру
     (обрезка по бокам 1–9 %), по высоте прижат к низу окна, а поле сверху (не больше высоты хедера) — за хедером.
     Колонка текста (--copy-w) подбирается так, чтобы строки кончались левее разобранного патча; если места мало,
     кадр в разобранном состоянии сдвигается вправо в пределах своей обрезки (pan), к крупным планам сдвиг уходит.
     Узкие экраны: ролик во всю ширину между заголовком и текстом, масштаб — чтобы разобранный патч был виден целиком.
     Уменьшение движения: статичный кадр в рамке 16:9. */
  var G = null, HEAD = 68;
  function layout() {
    PIN_TOP = parseFloat(getComputedStyle(stage).top) || 0;
    if (!isFlat()) { section.style.removeProperty('--tail'); document.documentElement.style.removeProperty('--anatomy-tail'); }
    if (!isFlat()) ['left', 'top', 'width', 'height'].forEach(function (k) { media.style.removeProperty(k); });
    var S = stage.getBoundingClientRect(), W = S.width, H = S.height;
    var head = px('--size-header', 68);
    HEAD = head;
    entryLayout();
    var isWide = wide.matches && !reduce.matches;
    var s, w, h, x, y, pan = 0;
    if (reduce.matches) {
      var M = media.getBoundingClientRect();
      s = M.width / VW; w = M.width; h = VH * s; x = 0; y = (M.height - h) / 2;
    } else if (isWide) {
      s = Math.max(W / VW, (H - head) / VH);
      w = VW * s; h = VH * s;
      x = (W - w) / 2;
      y = h <= H ? H - h : clamp(head + (H - head - h) / 2, H - h, 0);
      // колонка текста: от левого края сетки до разобранного патча с отступом 40 px, но не уже 260 и не шире 4 колонок
      var A = area.getBoundingClientRect(), gl = A.left - S.left;
      var col4 = (A.width - 11 * px('--grid-gutter', 8)) / 12 * 4 + 3 * px('--grid-gutter', 8);
      var bl0 = x + BBOX[0] * w, panMax = -x;
      var copyW = clamp(bl0 + panMax - gl - 40, 220, col4);
      section.style.setProperty('--copy-w', Math.round(copyW) + 'px');
      pan = clamp(gl + copyW + 40 - bl0, 0, panMax);
    } else if (isFlat()) {
      // медиаблок: ролик заполняет рамку, разобранный патч целиком в кадре (если рамка не слишком узкая)
      section.style.removeProperty('--copy-w');
      var F = area.getBoundingClientRect(), fw = F.width, fh = F.height;
      media.style.left = (F.left - S.left).toFixed(1) + 'px'; media.style.top = (F.top - S.top).toFixed(1) + 'px';
      media.style.width = fw.toFixed(1) + 'px'; media.style.height = fh.toFixed(1) + 'px';
      // свободное место под пояснениями в сцене — для нижнего отступа секции (css/anatomy.css, правка 05)
      // считается от низа последнего пояснения (слой 04): оно на экране, когда сцена уезжает
      var lastCard = cards[cards.length - 1];
      if (lastCard && lastCard.offsetParent) {           // без сдвига появления (translateY у неактивного пояснения)
        var cardBottom = lastCard.offsetParent.getBoundingClientRect().top + lastCard.offsetTop + lastCard.offsetHeight;
        var tail = Math.max(0, S.bottom - cardBottom).toFixed(1) + 'px';
        section.style.setProperty('--tail', tail);
        document.documentElement.style.setProperty('--anatomy-tail', tail);
      }
      var cover = Math.max(fw / VW, fh / VH);
      var fit = Math.min(fw / ((BBOX[2] - BBOX[0] + 0.06) * VW), fh / ((BBOX[3] - BBOX[1] + 0.04) * VH));
      s = Math.max(cover, fit);
      w = VW * s; h = VH * s;
      x = (fw - w) / 2; y = (fh - h) / 2;
    } else {
      section.style.removeProperty('--copy-w');
      var B = area.getBoundingClientRect();
      var ax = B.left - S.left, ay = B.top - S.top, aw = B.width, ah = B.height;
      s = Math.min(aw / ((BBOX[2] - BBOX[0] + 0.06) * VW), ah / ((BBOX[3] - BBOX[1] + 0.04) * VH));
      s = Math.max(s, W / VW);                       // не уже окна: по бокам ролик всегда до края
      w = VW * s; h = VH * s;
      x = (W - w) / 2; y = ay + (ah - h) / 2;
    }
    G = { x: x, y: y, w: w, h: h, s: s, pan: pan, wide: isWide, cx: x, cy: y };
    media.style.setProperty('--v-w', w.toFixed(1) + 'px');
    media.style.setProperty('--v-h', h.toFixed(1) + 'px');
    place(reduce.matches ? 0 : Math.max(shown, 0));
  }
  /* ---------- Стык с секцией 04 ----------
     B — расстояние от нижней кромки содержимого 04 до низа секции 04 в момент, когда её закрепление кончается
     (у sticky-сцены — от кромки до низа сцены плюс остаток секции под ней; без закрепления — просто до низа секции).
     Отступ сверху −(E0 + B) ставит начало закрепления 05 ровно туда, где кромка 04 стоит на E0 = C − 24 px. */
  var edgeEls = [], ENTRY_GAP = 24;
  function entryLayout() {
    section.style.marginTop = '';
    if (isFlat()) { edgeEls = []; return; }
    var prev = section.previousElementSibling;
    edgeEls = prev ? Array.prototype.slice.call(prev.querySelectorAll('[data-handoff-edge]')) : [];
    if (reduce.matches || !edgeEls.length) return;
    var edge = 0, pin = null;
    edgeEls.forEach(function (e) { edge = Math.max(edge, e.getBoundingClientRect().bottom); });
    for (var n = edgeEls[0].parentElement; n && n !== prev; n = n.parentElement) {
      if (getComputedStyle(n).position === 'sticky') { pin = n; break; }
    }
    var pb = prev.getBoundingClientRect().bottom, B;
    if (pin && pin.parentElement) B = (pin.getBoundingClientRect().bottom - edge) + (pb - pin.parentElement.getBoundingClientRect().bottom);
    else B = pb - edge;
    var vh = window.innerHeight, C = HEAD + (vh - HEAD) / 2;
    var m = Math.max(0, C - ENTRY_GAP + B);
    section.style.marginTop = (-m).toFixed(1) + 'px';
  }
  // заголовок 05 виден, когда кромка 04 ушла выше его верха с запасом (0 — место ещё занято, 1 — свободно)
  function entryClear() {
    if (!edgeEls.length || reduce.matches) return 1;
    var edge = -1e9;
    edgeEls.forEach(function (e) { edge = Math.max(edge, e.getBoundingClientRect().bottom); });
    var t = titleEl.getBoundingClientRect().top;
    return smooth(0, 56, t - 16 - edge);
  }

  // положение кадра и номеров на кромках в момент t (сдвиг pan уходит, пока камера идёт к слою 01)
  function place(t) {
    if (!G) return;
    var k = reduce.matches ? 0 : 1 - smooth(3.3, 4.8, t);
    var x = G.x + G.pan * k, y = G.y;
    if (Math.abs(x - G.cx) < 0.05 && G.placed) return;
    G.cx = x; G.cy = y; G.placed = true;
    media.style.setProperty('--v-x', x.toFixed(1) + 'px');
    media.style.setProperty('--v-y', y.toFixed(1) + 'px');
    badges.forEach(function (b) {
      var bx = x + b.a[0] * G.w, by = y + b.a[1] * G.h;
      b.el.style.transform = 'translate3d(' + bx.toFixed(1) + 'px,' + by.toFixed(1) + 'px,0)';
    });
  }

  /* ---------- Продолжение кадра (canvas за роликом) ----------
     Текущий кадр рисуется там, где стоит ролик; его крайние строки и столбцы вытягиваются до краёв окна.
     Холст в 8 раз меньше окна и размыт CSS-фильтром: на стыке цвет совпадает с краем кадра по каждому столбцу. */
  var vc = null;
  try { vc = veil.getContext('2d'); } catch (e) { vc = null; }
  var VS = 8, veilKey = '';
  function drawVeil(force) {
    if (!vc || !G || reduce.matches || flat || video.readyState < 2) return;
    // ролик закреплён на экране (position: fixed), поэтому его координаты — сразу координаты окна
    var key = Math.round(G.cx) + ':' + Math.round(G.cy) + ':' + video.currentTime.toFixed(3) + ':' + window.innerWidth + 'x' + window.innerHeight;
    if (!force && key === veilKey) return;
    veilKey = key;
    var cw = Math.ceil((window.innerWidth + 96) / VS), ch = Math.ceil((window.innerHeight + 96) / VS);
    if (veil.width !== cw || veil.height !== ch) { veil.width = cw; veil.height = ch; }
    var rx = (G.cx + 48) / VS, ry = (G.cy + 48) / VS, rw = G.w / VS, rh = G.h / VS;
    var nw = video.videoWidth, nh = video.videoHeight, e = 24;   // край — полоса в 24 px кадра, не одна строка
    vc.imageSmoothingEnabled = true; vc.imageSmoothingQuality = 'high';
    if (!nw || !nh) return;
    try {
      vc.drawImage(video, 0, 0, nw, nh, rx, ry, rw, rh);
      if (ry > 0) vc.drawImage(video, 0, 0, nw, e, rx, 0, rw, ry + 1);                       // вверх
      if (ry + rh < ch) vc.drawImage(video, 0, nh - e, nw, e, rx, ry + rh - 1, rw, ch - ry - rh + 1);   // вниз
      if (rx > 0) vc.drawImage(video, 0, 0, e, nh, 0, ry, rx + 1, rh);                       // влево
      if (rx + rw < cw) vc.drawImage(video, nw - e, 0, e, nh, rx + rw - 1, ry, cw - rx - rw + 1, rh);  // вправо
      if (rx > 0 && ry > 0) vc.drawImage(video, 0, 0, e, e, 0, 0, rx + 1, ry + 1);
      if (rx + rw < cw && ry > 0) vc.drawImage(video, nw - e, 0, e, e, rx + rw - 1, 0, cw - rx - rw + 1, ry + 1);
      if (rx > 0 && ry + rh < ch) vc.drawImage(video, 0, nh - e, e, e, 0, ry + rh - 1, rx + 1, ch - ry - rh + 1);
      if (rx + rw < cw && ry + rh < ch) vc.drawImage(video, nw - e, nh - e, e, e, rx + rw - 1, ry + rh - 1, cw - rx - rw + 1, ch - ry - rh + 1);
    } catch (err) { /* кадр ещё не готов */ }
  }

  /* ---------- Перемотка ---------- */
  var target = 0, shown = -1, ticking = false, near = false;
  function tick() {
    ticking = false;
    if (reduce.matches) return;
    if (shown < 0) shown = target;
    var d = target - shown;
    shown = Math.abs(d) < 0.004 ? target : shown + d * 0.18;
    if (video.readyState >= 1 && !video.seeking && Math.abs(video.currentTime - shown) >= 0.5 / 30) {
      try { video.currentTime = shown; } catch (e) { /* ещё нет метаданных */ }
    }
    showTime(shown);
    place(shown);
    if (shown !== target || video.seeking) kick();
  }
  function kick() { if (!ticking) { ticking = true; requestAnimationFrame(tick); } }
  video.addEventListener('seeked', function () { drawVeil(false); });
  video.addEventListener('loadeddata', function () { drawVeil(true); kick(); });
  video.addEventListener('loadedmetadata', kick);

  /* ---------- Высота подложки по текущему пояснению ---------- */
  var layersEl = section.querySelector('.anatomy__layers');
  function fitPlate() {
    if (!layersEl) return;
    if (reduce.matches || flat || layerNow < 0) { layersEl.style.removeProperty('--plate-h'); return; }
    var cs = getComputedStyle(layersEl);
    var h = cards[layerNow].offsetHeight + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    layersEl.style.setProperty('--plate-h', Math.ceil(h) + 'px');
  }

  /* ---------- Текст и номера по показываемому времени ---------- */
  var layerNow = -2;
  function showTime(t) {
    var k = layerAt(t);
    if (k !== layerNow) {
      layerNow = k;
      intro.classList.toggle('is-current', k < 0);
      section.style.setProperty('--plate', k < 0 ? '0' : '1');   // светлая подложка — только под пояснениями слоёв
      fitPlate();
      cards.forEach(function (c, i) {
        var on = i === k;
        c.classList.toggle('is-current', on);
        if (on) c.setAttribute('aria-current', 'step'); else c.removeAttribute('aria-current');
      });
    }
    // перечень слоёв появляется вместе с разбором, по одному сверху вниз
    index.forEach(function (li, i) { li.style.setProperty('--o', smooth(1.5 + i * 0.25, 2.1 + i * 0.25, t).toFixed(3)); });
    // номера на кромках — пока патч разобран и камера ещё не двинулась
    var ob = smooth(2.25, 2.63, t) * (1 - smooth(3.3, 3.7, t));
    badges.forEach(function (b) { b.el.style.opacity = ob.toFixed(3); });
  }

  /* ---------- Кадр прокрутки ---------- */
  // заголовок следующей секции (06): уходит последним из её элементов
  var nextSec = section.nextElementSibling;
  var nextTitle = nextSec && nextSec.querySelector('[data-seq]');
  var gShown = 0, gLast = 0, gateEase = false, GATE_TAU = 70;
  var titleEl = title, slotEl = section.querySelector('[data-anatomy-slot]');
  var lastClip = '', lastOT = '', lastOS = '', lastVis = '';
  function setMask(top, bottom, vis) {
    // окно в координатах экрана; ролик — fixed inset 0, продолжение кадра — fixed inset −48 px
    var vh = window.innerHeight;
    var key = vis ? top.toFixed(2) + ':' + bottom.toFixed(2) + ':' + vh : 'off';
    if (key === lastClip) return;
    lastClip = key;
    var v = vis ? 'visible' : 'hidden';
    media.style.visibility = v; veil.style.visibility = v;
    if (!vis) return;
    media.style.clipPath = 'inset(' + top.toFixed(2) + 'px 0px ' + (vh - bottom).toFixed(2) + 'px 0px)';
    veil.style.clipPath = 'inset(' + (top + 48).toFixed(2) + 'px 0px ' + (vh - bottom + 48).toFixed(2) + 'px 0px)';
  }
  function setText(ot, os) {
    var a = ot.toFixed(3), b = os.toFixed(3);
    if (a !== lastOT) { lastOT = a; titleEl.style.setProperty('--o-title', a); titleEl.style.visibility = ot <= 0 ? 'hidden' : ''; }
    if (b !== lastOS) { lastOS = b; slotEl.style.setProperty('--o-slot', b); slotEl.style.visibility = os <= 0 ? 'hidden' : ''; }
  }
  function render() {
    var vh = window.innerHeight;
    var still = reduce.matches;
    if (still !== still_) {
      still_ = still;
      section.classList.toggle('is-reduced', still);
      pickSource(); layout();
      lastClip = lastOT = lastOS = '';
    }
    if (still) {
      stage.style.clipPath = '';
      media.style.clipPath = ''; media.style.visibility = ''; veil.style.visibility = '';
      titleEl.style.visibility = ''; slotEl.style.visibility = '';
      intro.classList.add('is-current');
      cards.forEach(function (c) { c.classList.add('is-current'); });
      badges.forEach(function (b) { b.el.style.opacity = '1'; });
      return;
    }
    var fl = isFlat();
    if (fl !== flat) {
      flat = fl;
      section.classList.toggle('is-flat', fl);
      media.style.clipPath = ''; veil.style.clipPath = ''; media.style.visibility = ''; veil.style.visibility = '';
      stage.style.pointerEvents = '';
      lastClip = lastOT = lastOS = '';
      layout(); fitPlate(); if (!fl) drawVeil(true);
    }
    // единственное чтение геометрии за кадр
    var r = section.getBoundingClientRect();
    var run = Math.max(1, r.height - stage.offsetHeight);
    var u = (PIN_TOP - r.top) / run * U;                                   // < 0 — сцена ещё въезжает, > U — уже уезжает
    if (flat) {                                                 // мобильный режим: только время ролика и пояснения
      setText(1, 1);
      target = timeAt(clamp(u, 0, U));
      kick();
      return;
    }
    var head = HEAD;
    var open = ease(clamp((u - REVEAL[0]) / (REVEAL[1] - REVEAL[0])));
    var shut = ease(clamp((u - CLOSE[0]) / (CLOSE[1] - CLOSE[0])));
    var g = (u <= 0 || u >= U) ? 0 : open * (1 - shut);         // доля открытой высоты, только пока сцена закреплена
    // Обратный переход из 06 (22.12.2026, ночь): окно раскрывается только на чистой поверхности. По прокрутке
    // содержимое 06 уходит раньше (css/anatomy.css), но при быстрой прокрутке его уход (переход CSS) может
    // отставать — тогда окно ждёт: доля раскрытия умножается на «чистоту» (1 − видимость заголовка 06, который уходит
    // последним). Пока заголовок гаснет, кадр перерисовывается каждый кадр.
    // После ожидания окно не прыгает к положению прокрутки, а догоняет его за ~0,15 с (GATE_TAU).
    var now = performance.now(), gT = g;
    if (g > 0 && u > CLOSE[0] && nextTitle) {
      var vis = +getComputedStyle(nextTitle).opacity;
      if (vis > 0.002) { gT = g * (1 - smooth(0, 0.4, vis)); gateEase = true; }
    }
    if (gateEase) {
      gShown += (gT - gShown) * (1 - Math.exp(-Math.min(64, now - gLast) / GATE_TAU));
      if (Math.abs(gT - gShown) < 0.002 || gT === 0) { gShown = gT; gateEase = gT > 0 && gShown !== g; }
      if (gateEase || gShown !== g) schedule();
      g = gShown;
    } else gShown = g;
    gLast = now;
    var C = head + (vh - head) / 2, half = g * (vh - head) / 2;  // центр области под хедером и половина окна
    setMask(C - half, C + half, g > 0);
    // сцена перекрывает конец 04 и начало 06; текста для клика в ней нет (pointer-events: none в CSS)
    var pe = u >= CLOSE[0] ? 'none' : '';
    if (stage.style.pointerEvents !== pe) stage.style.pointerEvents = pe;
    // текст отдельно от маски: заголовок виден с входа, вводная часть и пояснения — с конца раскрытия;
    // перед закрытием гаснет всё вместе с подложкой, поэтому под сворачивающимся окном текста не остаётся
    var out = 1 - smooth(TEXT_OUT[0], TEXT_OUT[1], u);
    // заголовок и вводная часть — одно условие и один диапазон: до него оба полностью скрыты (visibility: hidden)
    var textIn = smooth(TEXT_IN[0], TEXT_IN[1], u) * (u < 1 ? entryClear() : 1) * out;
    setText(textIn, textIn);
    target = timeAt(clamp(u, 0, U));
    drawVeil(false);
    kick();
  }

  var raf = 0;
  function schedule() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; render(); }); }
  function onResize() { pickSource(); layout(); lastClip = ''; schedule(); drawVeil(true); fitPlate(); }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      near = es[0].isIntersecting;
      if (near) schedule(); else if (!flat) { setMask(0, 0, false); }
    }, { rootMargin: '50% 0px' }).observe(section);
  } else { near = true; }
  window.addEventListener('scroll', function () { if (near) schedule(); }, { passive: true });
  window.addEventListener('resize', onResize);
  wide.addEventListener && wide.addEventListener('change', onResize);
  reduce.addEventListener && reduce.addEventListener('change', function () { still_ = !reduce.matches; schedule(); });
  if (stillImg) stillImg.addEventListener('load', function () { layout(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { layout(); schedule(); fitPlate(); });
  window.addEventListener('load', function () { layout(); schedule(); });

  still_ = !reduce.matches;                          // первый render() переключит режим и расставит всё
  if (!reduce.matches) intro.classList.add('is-current');
  render();
  // Точка приземления якорной навигации (js/pending-links.js): первое полноценное состояние —
  // окно раскрыто, заголовок и вводная часть видны, патч разобран и номера 01–04 на кромках (u = 1,2 из 4,95),
  // дальше посетитель сам ведёт камеру по слоям. При уменьшении движения — обычное правило (верх секции).
  section.dreamLanding = function () {
    if (reduce.matches) return NaN;
    var r = section.getBoundingClientRect();
    var run = Math.max(1, r.height - stage.offsetHeight);
    return window.scrollY + r.top - PIN_TOP + 1.2 / U * run;
  };
})();
