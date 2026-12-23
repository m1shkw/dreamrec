/* Секции 06–07 «Зачем записывать сны»: горизонтальная лента из четырёх ситуаций по Job Stories
   (эксперимент, по принципу ленты Vaonis Atlas). Ниже «запись» = карточка ситуации.

   С 23.12.2026 (карусель v3) истории переключает только посетитель: стрелки, клик по карточке, горизонтальная
   прокрутка трекпадом и свайп. Автопоказа нет. Описание механики — ниже, «Карусель историй (v3)». Раскладка прежняя.
   Десктоп (широкий альбомный экран, без уменьшения движения) — .is-pinned.
     Источник состояния — scrollLeft окна ленты; фокус f = scrollLeft / шаг ленты (0 … n−1, дробный).
     Из f вычисляется всё остальное, поэтому сдвиг, размер и подписи не могут разойтись:
       • активность записи i: a = 1 − |f − i| (0 … 1) — у активной 1, у соседей по переходу дробная;
       • ширина записи: от 3 колонок (S) до 4 колонок (L) пропорционально a; превью 4:3, кадр не обрезается;
       • заголовок ситуации: полная непрозрачность у активной, приглушён у остальных; текст виден только около a = 1;
       • высоты заголовка и текста — по самым длинным (--title-h, --text-h), чтобы низ кадров стоял на одной линии;
       • линия прогресса — f / (n−1);
       • сдвиг ленты: активная запись идёт по сетке от колонки 5 (f = 0) к колонке 9 (f = n−1).
         Промежуток между записями — отступ сетки, поэтому в начале и в конце все края стоят на линиях колонок.
     Сцена закреплена только на время стыка с 05 (holdIn = --enter-hold экрана), затем уходит вверх вместе со страницей.
   Подзаголовок: его прозрачность зависит от расстояния между левым краем первой записи и правым краем
     строк подзаголовка. Текст начинает гаснуть за SAFE + FADE px и полностью скрыт за SAFE px до букв.
   Узкие экраны: закрепления нет, лента листается свайпом и стрелками, подзаголовок стоит над ней; фокус — по фактическим
     положениям карточек в прокрутке.
   Уменьшение движения на десктопе: записи одной ширины, подписи видны все, лента листается свайпом и кнопками;
     правило подзаголовка то же.
   Клавиатура: фокус на карточке делает её активной.
   Видео-превью (<video> в .record__media) играет, только пока карточка под курсором или в фокусе.
   Кадры «до → после»: второй кадр проявляется вместе с ростом карточки (см. frames()). */
(function () {
  'use strict';

  var section = document.querySelector('[data-library]');
  if (!section) return;
  var viewport = section.querySelector('[data-library-viewport]');
  var rail = section.querySelector('[data-library-rail]');
  var subtitle = section.querySelector('.library__subtitle');
  var fill = section.querySelector('[data-library-fill]');
  var recs = Array.prototype.slice.call(section.querySelectorAll('[data-rec]'));
  var wide = window.matchMedia('(min-width: 1024px) and (min-aspect-ratio: 1/1)');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  var SAFE = 40;        // px: запас между записью и буквами, когда текст уже скрыт
  var FADE = 96;        // px: на этом отрезке подхода текст гаснет (не длиннее исходного зазора, см. measureText)

  var stage = section.querySelector('[data-library-stage]');
  var pinned = false, isWide = false, holdIn = 0, length = 0;
  var colW = 0, gut = 0, L = 0, S = 0, slope = 0, steps = recs.length - 1, f = 0;
  var textRight = 0, fade = FADE, lastActive = -1, gap0 = 0;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function smoother(t) { return t * t * t * (t * (6 * t - 15) + 10); }

  // колонка и отступ — из реальной сетки сцены (без полосы прокрутки)
  function measureGrid() {
    var cs = getComputedStyle(stage);
    var inner = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    gut = parseFloat(cs.columnGap) || 0;
    colW = (inner - 11 * gut) / 12;
    L = 4 * colW + 3 * gut;                 // активная запись — ровно 4 колонки
    S = 3 * colW + 2 * gut;                 // остальные — ровно 3 колонки
    // активная запись проходит от колонки 5 к колонке 9: сдвиг ленты на единицу фокуса
    slope = (3 - 4 / Math.max(1, steps)) * (colW + gut);
  }

  // правый край строк подзаголовка (а не всей колонки)
  function measureText() {
    var range = document.createRange();
    range.selectNodeContents(subtitle);
    var right = 0;
    Array.prototype.forEach.call(range.getClientRects(), function (r) { if (r.right > right) right = r.right; });
    textRight = right;
    // на узком десктопе исходный зазор меньше SAFE + FADE: укорачиваем отрезок, чтобы в покое текст был виден полностью
    gap0 = recs[0].getBoundingClientRect().left - textRight;       // layout() уже вернул ленту в начало (x = 0, scrollLeft = 0)
    fade = clamp(gap0 - SAFE - 12, 32, FADE);
  }

  function clearCards() {
    recs.forEach(function (r) {
      r.style.removeProperty('width'); r.style.removeProperty('--a'); r.style.removeProperty('--a-text');
    });
  }

  // Мобильная лента (23.12.2026, правка 04): изменение только высоты окна (адресная строка браузера появляется
  // и прячется) ничего не пересчитывает — лента не возвращается в начало и не перескакивает.
  var lastW = -1;
  function onResize() {
    var w = window.innerWidth;
    if (!pinned && !wide.matches && w === lastW) return;
    layout();
  }
  function layout() {
    lastW = window.innerWidth;
    isWide = wide.matches;
    pinned = isWide && !reduce.matches;
    section.classList.toggle('is-pinned', pinned);
    rail.style.removeProperty('--x');
    viewport.scrollLeft = 0;
    clearCards();
    rail.style.removeProperty('min-height');
    stage.style.removeProperty('--mk');
    buildTrack(false);
    if (pinned) {
      measureGrid();
      buildTrack(true);
      var stageH = stage.clientHeight || window.innerHeight;
      // Сцена закреплена только на время стыка с 05: пока на месте 06 сворачивается кадр и появляются её элементы
      // (--enter-hold в экранах задаёт css/anatomy.css, «Стык с секцией 06»; без него 0). Дополнительных экранов
      // прокрутки для переключения историй нет — их переключает карусель (автопоказ, кнопки, горизонтальный жест).
      var enter = parseFloat(getComputedStyle(section).getPropertyValue('--enter-hold')) || 0;
      holdIn = Math.round(stageH * enter);
      length = holdIn;
      section.style.setProperty('--pin', length + 'px');
      paint(0);                               // ширины начального состояния — до замера текста
      // заголовок (ширина 3 колонки) и текст (ширина активной карточки) не меняют перенос при смене ширины,
      // поэтому их высоты постоянны: берём самые большие и задаём всем карточкам
      section.style.removeProperty('--title-h'); section.style.removeProperty('--text-h');
      var th = 0, xh = 0;
      recs.forEach(function (r) {
        var t = r.querySelector('.record__title'), x = r.querySelector('.record__text');
        if (t) th = Math.max(th, t.offsetHeight);
        if (x) xh = Math.max(xh, x.offsetHeight);
      });
      section.style.setProperty('--title-h', th + 'px');
      section.style.setProperty('--text-h', xh + 'px');
      // Подгонка по высоте: если сцена не помещается в экран (невысокие окна), кадр становится ниже 4:3
      // ровно на перебор (--mk — доля высоты кадра). Ширины и переносы текста не меняются.
      var cs = getComputedStyle(stage);
      // содержимое отцентровано в сцене; если сцена выше окна (минимум 620 px), низ должен остаться в окне
      var avail = 2 * Math.min(window.innerHeight, stageH) - stageH - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      var title = section.querySelector('.library__title');
      var over = (rail.getBoundingClientRect().bottom - title.getBoundingClientRect().top) - avail;
      if (over > 1) {
        var mh = L * 0.75;
        stage.style.setProperty('--mk', Math.max(0.6, (mh - over - 2) / mh).toFixed(4));
      }
      // высота ленты — по активной карточке: между карточками лента не становится ниже и сцена не сдвигается
      rail.style.removeProperty('min-height');
      rail.style.minHeight = rail.offsetHeight + 'px';
    } else {
      section.style.removeProperty('--pin');
      section.style.removeProperty('--title-h'); section.style.removeProperty('--text-h');
    }
    if (isWide) measureText(); else section.style.removeProperty('--sub-o');
    // после перерасчёта — на ту же историю, без анимации
    setPos(cur);
    update();
  }

  // ширины, активность и сдвиг по фокусу
  function paint(fv) {
    rail.style.setProperty('--x', (slope * fv).toFixed(2) + 'px');
    recs.forEach(function (r, i) {
      var a = clamp(1 - Math.abs(fv - i), 0, 1);
      var t = clamp((a - 0.5) / 0.45, 0, 1);                // текст — только около активности; на середине перехода оба скрыты
      r.style.width = (S + (L - S) * a).toFixed(2) + 'px';
      r.style.setProperty('--a', a.toFixed(3));
      r.style.setProperty('--a-text', (t * t * (3 - 2 * t)).toFixed(3));
    });
  }

  function setActive(idx) {
    var a = clamp(idx, 0, recs.length - 1);
    if (a !== lastActive) { lastActive = a; section.setAttribute('data-story', a + 1); recs.forEach(function (r, i) { r.classList.toggle('is-active', i === a); }); }
    frames();
  }

  /* Кадры «до → после» (22.12.2026, ред. вечер). Прозрачность второго кадра привязана к тому же прогрессу,
     что рост карточки: b = smoothstep((a − 0,15) / 0,75), где a — активность карточки (1 − |фокус − i|).
     Второй кадр начинает проявляться, как только карточка начинает расти, и полностью виден к a = 0,9, то есть
     ещё до полного раскрытия; уходящая карточка в это же время уменьшается и возвращается к первому кадру.
     Фокус — тот же, что у ленты: на закреплённой ленте — f из прокрутки (в том числе во время магнитной доводки),
     на узких экранах и с уменьшением движения — положение свайпа (scrollLeft). Таймеров нет: при смене направления
     и быстром пролистывании кадры идут вместе с лентой.
     Исключение — первый вход в секцию: первая карточка уже стоит активной (a = 1), поэтому для неё второй кадр
     проявляется отдельно за 900 мс (gate 0 → 1), когда её кадр виден наполовину, проявился (seq-reveal) и загружен.
     После этого и при входе в секцию сразу на другой карточке gate = 1, и первая карточка подчиняется общему правилу.
     gate сбрасывается, когда секция целиком уходит из окна, — при следующем входе на первой карточке переход повторится. */
  var inView = recs.map(function () { return false; });
  var focus = 0, gate = 0, gateState = 'idle', gateTimer = 0, gateRaf = 0, secVisible = false;
  function smooth01(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function frames() {
    recs.forEach(function (r, i) {
      var a = clamp(1 - Math.abs(focus - i), 0, 1);
      var b = smooth01((a - 0.15) / 0.75) * (i === 0 ? gate : 1);
      var v = b > 0.999 ? '1' : b < 0.001 ? '0' : b.toFixed(3);
      if (r._b !== v) { r._b = v; r.style.setProperty('--b', v); }
    });
    // первая карточка при входе
    if (gateState === 'idle' && secVisible) {
      if (lastActive < 0) return;
      if (lastActive !== 0) { gate = 1; gateState = 'done'; frames(); return; }
      if (inView[0] && !recs[0].hasAttribute('data-seq-off')) {
        gateState = 'wait';
        gateTimer = setTimeout(function () {
          var img = recs[0].querySelector('.record__frame--b img');
          var ready = !img || (img.complete && img.naturalWidth) ? Promise.resolve()
            : (img.decode ? img.decode() : new Promise(function (res) { img.addEventListener('load', res, { once: true }); }));
          ready.catch(function () {}).then(function () {
            if (gateState !== 'wait') return;
            gateState = 'run';
            var t0 = performance.now(), from = gate;
            (function tick(t) {
              var k = clamp((t - t0) / 900, 0, 1);
              gate = from + (1 - from) * (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
              frames();
              if (k < 1) gateRaf = requestAnimationFrame(tick); else { gateRaf = 0; gateState = 'done'; }
            })(t0);
          });
        }, 250);
      }
    }
  }
  function resetGate() {
    clearTimeout(gateTimer); cancelAnimationFrame(gateRaf); gateRaf = 0;
    gate = 0; gateState = 'idle'; frames();
  }
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        var i = recs.indexOf(e.target.closest('[data-rec]'));
        if (i >= 0) inView[i] = e.isIntersecting && e.intersectionRatio >= 0.5;
      });
      frames();
    }, { threshold: [0, 0.5, 1] });
    recs.forEach(function (r) { var m = r.querySelector('[data-rec-media]'); if (m) io.observe(m); });
    new IntersectionObserver(function (entries) {
      var v = entries[entries.length - 1].isIntersecting;
      if (v === secVisible) return;
      secVisible = v;
      // на мобильных состояние ленты от вертикальной прокрутки не зависит: второй кадр первой истории
      // проявляется один раз и при уходе секции из окна не сбрасывается
      if (!v) { if (pinned) resetGate(); } else frames();
    }).observe(section);
  } else { inView = recs.map(function () { return true; }); secVisible = true; gate = 1; gateState = 'done'; }
  if ('MutationObserver' in window) {
    new MutationObserver(function () { frames(); }).observe(rail, { subtree: true, attributes: true, attributeFilter: ['data-seq-off'] });
  }
  // оба кадра каждой карточки загружаются заранее, когда секция подходит к окну (не дожидаясь своей очереди)
  if ('IntersectionObserver' in window) {
    var pre = new IntersectionObserver(function (entries) {
      if (!entries.some(function (e) { return e.isIntersecting; })) return;
      pre.disconnect();
      Array.prototype.forEach.call(section.querySelectorAll('.record__frame img'), function (img) { img.loading = 'eager'; });
    }, { rootMargin: '150% 0px' });
    pre.observe(section);
  }

  /* ---------- Обратный переход 06 → 05 (с 23.12.2026, карусель v3) ----------
     Этапы при прокрутке вверх — по положению закреплённой сцены p (верх секции в долях высоты окна, закрепление
     до −1): −0,88 … −0,6 элементы уходят (js/seq-reveal.js), −0,6 … −0,5 чистая поверхность, −0,5 … 0 окно 05.
     Лента возвращается к первой истории ОДНИМ переходом карусели (тем же, что у стрелок), который запускается,
     когда посетитель идёт вверх и сцена пересекает −0,9 (элементы ещё видны, но вот-вот начнут уходить).
     Положение ленты больше не умножается на коэффициент от прокрутки: в зоне −1 … −0,9, где сцена видна целиком,
     карусель работает полностью (раньше именно там лента «зависала» между карточками, а кнопки и показ молчали).
     */
  var EXIT = -0.9, EXIT_MS = 450;
  var titleEl = section.querySelector('.library__title');
  var lastP = null;
  function exitWatch() {
    if (!pinned) return;
    var p = section.getBoundingClientRect().top / window.innerHeight;
    // посетитель идёт вверх и пересёк −0,9: лента возвращается к первой истории (выбор Play/Pause не меняется)
    if (lastP !== null && p > lastP && lastP <= EXIT && p > EXIT && Math.round(focus) !== 0) goTo(0, EXIT_MS);   // возврат при выходе — прежней быстрой длительности: утверждённый порядок 06 → 05
    lastP = p;
    // содержимое 06 ушло к 05: при следующем входе второй кадр первой карточки проявится заново
    if (p > -0.5 && gateState !== 'idle' && titleEl.hasAttribute('data-seq-off')) resetGate();
  }

  function update() {
    var k;
    var idx;
    if (pinned) {
      // единственный источник состояния — scrollLeft окна ленты: шаг ленты на историю = slope px
      focus = clamp(viewport.scrollLeft / Math.max(1, slope), 0, steps);
      paint(focus);
    } else {
      // фокус свайпа — по фактическим положениям карточек (с учётом того, что последняя упирается в конец ленты)
      var x = viewport.scrollLeft, mx = viewport.scrollWidth - viewport.clientWidth, x0 = recs[0].offsetLeft;
      if (mx < 1) focus = cur;                            // все карточки видны (уменьшение движения на широком экране): ехать некуда, история — выбранная
      else {
        var pos = recs.map(function (r) { return Math.min(mx, r.offsetLeft - x0); });
        focus = steps;
        for (var j = 0; j < steps; j++) {
          if (x <= pos[j + 1]) { focus = j + clamp((x - pos[j]) / Math.max(1, pos[j + 1] - pos[j]), 0, 1); break; }
        }
      }
    }
    k = steps ? focus / steps : 0;
    idx = Math.round(focus);
    if (isWide) {
      // расстояние от левого края первой записи до правого края текста
      // без чтения раскладки в кадре: первая карточка сдвигается ровно на сдвиг ленты (--x или scrollLeft)
      var gap = gap0 - (pinned ? slope * focus : viewport.scrollLeft);
      var o = clamp((gap - SAFE) / fade, 0, 1);
      section.style.setProperty('--sub-o', o.toFixed(3));
    }
    fill.style.setProperty('--k', k.toFixed(3));
    setActive(idx);
  }

  var raf = 0;
  function schedule() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; update(); }); }
  // вертикальная прокрутка страницы карусель не двигает: только следит за выходом к 05 (одно чтение в кадр)
  var exRaf = 0;
  window.addEventListener('scroll', function () { if (pinned && !exRaf) exRaf = requestAnimationFrame(function () { exRaf = 0; exitWatch(); }); }, { passive: true });
  viewport.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', onResize);
  if (wide.addEventListener) wide.addEventListener('change', layout);
  if (reduce.addEventListener) reduce.addEventListener('change', layout);
  window.addEventListener('load', layout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);

  // Точка приземления якорной навигации (js/pending-links.js): на десктопе — конец стыка с 05
  // (holdIn), заголовок и подзаголовок проявились (seq-reveal закончил на −0,5 экрана, holdIn = 0,5 экрана). Без закрепления — верх секции: заголовок под хедером, линия сворачивания 05
  // уже исчезла; появление элементов завершает сама навигация (dreamSeqComplete).
  section.dreamLanding = function () {
    // без закрепления: верх секции у верха окна (+1 px) — сцена 05 над ней уже полностью свернулась
    if (!pinned) return NaN;                              // без закрепления — общее правило js/pending-links.js (правка 05)
    return window.scrollY + section.getBoundingClientRect().top + holdIn;
  };


  // Видео-превью: одно и только по намерению посетителя
  recs.forEach(function (r) {
    var v = r.querySelector('.record__media video');
    if (!v) return;
    var btn = r.querySelector('.record__open');
    function play() { if (!reduce.matches) { var p = v.play(); if (p && p.catch) p.catch(function () {}); } }
    function stop() { v.pause(); }
    btn.addEventListener('pointerenter', play); btn.addEventListener('pointerleave', stop);
    btn.addEventListener('focus', play); btn.addEventListener('blur', stop);
  });

  /* ---------- Карусель историй (v3, 23.12.2026) ----------
     Автопоказа нет (решение 23.12.2026): истории переключает только посетитель. При входе в секцию раскрыта первая.
     Один источник состояния — горизонтальная прокрутка окна ленты (viewport.scrollLeft). Из неё update() считает
     фокус, а из фокуса — сдвиг ленты, ширины карточек, подписи, оба кадра, подзаголовок и линию прогресса.
     Все способы переключения меняют только scrollLeft:
       - трекпад двумя пальцами, колесо с Shift, свайп — нативная прокрутка браузера с его инерцией и привязкой
         к историям (scroll-snap); скрипт жест не перехватывает и физику не имитирует;
       - стрелки (по кругу: «вперёд» на четвёртой ведёт к первой, «назад» на первой — к четвёртой), клик по
         неактивной карточке, фокус с клавиатуры, возврат к первой при выходе к 05 — goTo(i):
         viewport.scrollTo({ left, behavior: 'smooth' }). Плавную прокрутку ведёт браузер, она прерываемая:
         новое нажатие или жест начинается с текущего положения, без скачка.
     Таймеров, собственных анимационных циклов и перехвата колеса у карусели нет. */
  var prevBtn = section.querySelector('[data-library-prev]');
  var nextBtn = section.querySelector('[data-library-next]');
  var n = recs.length;
  var cur = 0;                 // история, на которой лента остановилась
  var target = null;           // куда лента едет по команде (стрелки, клик), пока не остановилась
  var touching = false, scrolling = false;
  var snaps = [];

  // длина прокрутки и точки привязки (десктоп): история i — scrollLeft = i · slope
  function buildTrack(on) {
    snaps.forEach(function (el) { el.remove(); }); snaps = [];
    var track = section.querySelector('[data-library-track]');
    if (!on || !track) { if (track) track.style.removeProperty('--span'); return; }
    track.style.setProperty('--span', (steps * slope).toFixed(2) + 'px');
    for (var i = 0; i <= steps; i++) {
      var m = document.createElement('span'); m.className = 'library__snap'; m.setAttribute('aria-hidden', 'true');
      m.style.left = (i * slope).toFixed(2) + 'px'; track.appendChild(m); snaps.push(m);
    }
  }
  function posOf(i) {
    if (pinned) return i * slope;
    var mx = viewport.scrollWidth - viewport.clientWidth;
    return Math.max(0, Math.min(mx, recs[i].offsetLeft - recs[0].offsetLeft));
  }
  function setPos(i) { stopGlide(); viewport.scrollLeft = posOf(i); cur = i; target = null; }
  function nearest() { return Math.max(0, Math.min(steps, Math.round(focus))); }

  function goTo(i, dur) {
    i = ((i % n) + n) % n;
    target = i;
    var x = posOf(i);
    if (Math.abs(viewport.scrollLeft - x) < 1) { target = null; cur = i; update(); return; }
    if (reduce.matches) { stopGlide(); viewport.scrollTo({ left: x, behavior: 'auto' }); return; }
    glide(x, dur);
  }

  /* Программный переход (стрелки, клик по карточке, фокус, возврат к первой при выходе) — с 23.12.2026, ночь.
     Вместо smooth-прокрутки браузера (≈ 300–500 мс, характер не настраивается) — своя анимация scrollLeft:
     780 мс на соседнюю историю, до 950 мс через несколько (в т. ч. по кругу 4 → 1), кривая cubic-bezier(0.25, 0.1,
     0.25, 1): движение сразу заметно, мягко набирает скорость и деликатно замедляется к цели без резкой остановки.
     Первый шаг — в том же кадре, что и нажатие. Повторное нажатие во время движения стартует из текущего положения с текущей скоростью
     (без провала скорости). Всё остальное (ширины, кадры, подписи, прогресс) по-прежнему считает update() из
     scrollLeft — синхронность прежняя. На время перехода привязка ленты отключена (иначе браузер притягивал бы
     каждый промежуточный кадр к карточке), в конце включается обратно. Жест трекпада или касание прерывают переход. */
  // Кривая: с места — cubic-bezier(0.25, 0.1, 0.25, 1). Если нажатие пришло во время движения (или это возврат
  // к первой при выходе к 05, 450 мс) — полином 5-й степени с начальной скоростью gA и начальным ускорением gJ,
  // в конце скорость и ускорение нулевые: продолжение без провала скорости и разворот без рывка.
  var gRaf = 0, gFrom = 0, gTo = 0, gT0 = 0, gDur = 0, gA = 0, gJ = 0, gBez = false;
  function bez(x) {                                       // cubic-bezier(0.25, 0.1, 0.25, 1): y по x (Ньютон + деление)
    var x1 = 0.25, y1 = 0.1, x2 = 0.25, y2 = 1;
    var cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
    var cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    var t = x, i, d, xt;
    for (i = 0; i < 6; i++) {
      xt = ((ax * t + bx) * t + cx) * t - x;
      d = (3 * ax * t + 2 * bx) * t + cx;
      if (Math.abs(xt) < 1e-6 || Math.abs(d) < 1e-6) break;
      t -= xt / d;
    }
    if (t < 0 || t > 1 || Math.abs(xt) > 1e-4) {         // запасной путь — деление пополам
      var lo = 0, hi = 1; t = x;
      for (i = 0; i < 30; i++) { xt = ((ax * t + bx) * t + cx) * t; if (xt < x) lo = t; else hi = t; t = (lo + hi) / 2; }
    }
    return ((ay * t + by) * t + cy) * t;
  }
  function gPos(k) {
    if (gBez) return bez(k);
    var k2 = k * k, k3 = k2 * k;
    return gA * k + gJ / 2 * k2 + (10 - 6 * gA - 1.5 * gJ) * k3 + (-15 + 8 * gA + 1.5 * gJ) * k3 * k + (6 - 3 * gA - 0.5 * gJ) * k3 * k2;
  }
  function gVel(t) {                                      // текущая скорость перехода, px/мс
    if (!gRaf) return 0;
    var k = Math.min(1, (t - gT0) / gDur), e = 1e-3;
    var k2 = Math.min(1, k + e);
    return (gPos(k2) - gPos(k)) / e * (gTo - gFrom) / gDur;
  }
  function stopGlide() {
    if (!gRaf) return;
    cancelAnimationFrame(gRaf); gRaf = 0;
    viewport.style.removeProperty('scroll-snap-type');
  }
  function glide(x, dur) {
    var t = performance.now(), v0 = gVel(t);
    if (gRaf) cancelAnimationFrame(gRaf);
    gFrom = viewport.scrollLeft; gTo = x;
    var dist = gTo - gFrom, steps = Math.abs(dist) / Math.max(1, posOf(1) - posOf(0));
    gDur = dur || Math.min(950, 780 + Math.max(0, steps - 1) * 170);
    // начальная скорость в долях пути; при смене направления — отрицательная: лента плавно гасит прежнее движение и
    // разворачивается, без «стены» в момент нажатия
    gA = dist ? Math.max(-1, Math.min(1.5, v0 * gDur / dist)) : 0;
    gJ = gA > 0.3 ? 0 : 3;                               // уже едем «по пути» — разгон не нужен
    gBez = !dur && Math.abs(gA) < 0.05;                   // с места — основная кривая
    gT0 = t - 1000 / 60;                                  // первый шаг — сразу, в кадре нажатия
    viewport.style.scrollSnapType = 'none';
    var step = function () {
      var k = Math.min(1, (performance.now() - gT0) / gDur);
      viewport.scrollLeft = gFrom + dist * gPos(k);
      if (k < 1) gRaf = requestAnimationFrame(step);
      else { gRaf = 0; viewport.scrollLeft = gTo; viewport.style.removeProperty('scroll-snap-type'); settled(); }
    };
    step();
  }
  function base() { return target !== null ? target : nearest(); }

  // лента остановилась
  function settled() {
    if (gRaf) return;                                     // идёт программный переход: его конец сам вызовет settled()
    scrolling = false;
    target = null;
    update();                                             // фокус — из положения на сейчас, а не из прошлого кадра
    cur = nearest();
    // привязка могла не сработать (прерванная программная прокрутка) — довести до ближайшей истории
    if (Math.abs(viewport.scrollLeft - posOf(cur)) > 1 && !touching) goTo(cur);
  }
  var endTimer = 0;
  var hasScrollEnd = 'onscrollend' in window;
  viewport.addEventListener('scroll', function () {
    scrolling = true;
    if (!hasScrollEnd) { clearTimeout(endTimer); endTimer = setTimeout(settled, 150); }
  }, { passive: true });
  if (hasScrollEnd) viewport.addEventListener('scrollend', function () { if (!touching) settled(); });
  viewport.addEventListener('touchstart', function () { touching = true; target = null; stopGlide(); }, { passive: true });
  function touchEnd() { touching = false; if (!scrolling) settled(); }
  viewport.addEventListener('touchend', touchEnd, { passive: true });
  viewport.addEventListener('touchcancel', touchEnd, { passive: true });
  // нативный жест прерывает программную прокрутку — дальше считается положение, где её застал жест
  // (вертикальное колесо листает страницу и переход не прерывает — например, возврат к первой истории при выходе к 05)
  viewport.addEventListener('wheel', function (e) {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    target = null; stopGlide();
  }, { passive: true });

  if (prevBtn) prevBtn.addEventListener('click', function () { goTo(base() - 1); });
  if (nextBtn) nextBtn.addEventListener('click', function () { goTo(base() + 1); });
  // Клик по неактивной карточке — она становится активной
  rail.addEventListener('click', function (e) {
    var i = recs.indexOf(e.target.closest('[data-rec]'));
    if (i >= 0 && i !== base()) goTo(i);
  });
  // Клавиатура: фокус на карточке — карусель переходит к ней
  rail.addEventListener('focusin', function (e) {
    var i = recs.indexOf(e.target.closest('[data-rec]'));
    if (i >= 0 && i !== base()) goTo(i);
  });

  // Восстановление после перезагрузки (js/scroll-memory.js)
  section.dreamCarousel = {
    get: function () { return { story: nearest() }; },
    set: function (o) { if (o) { setPos(Math.max(0, Math.min(steps, o.story | 0))); update(); } }
  };
  layout();
})();
