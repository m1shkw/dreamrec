/* Раскрытие записи сна: K3 → K4 → K5 и обратно (эксперимент, по мотивам Vaonis Atlas).
   С 19.12.2026 в секции 02 вместо статичного телефона — автопоказ приложения (js/app-demo.js),
   превью и кнопки «Смотреть запись» там больше нет. Скрипт работает для карточек секции 06
   ([data-dream-card]); если в секции 02 снова появятся [data-demo] и [data-demo-origin], заработает и она.

   Сценарий: прокрутка приводит к K3 (телефон с библиотекой). Только нажатие
   «Смотреть видео» или карточки записи на экране телефона раскрывает запись:
     K3  кадр сна стоит точно на месте превью внутри приложения;
     K4  он выходит за пределы экрана и становится самостоятельным блоком,
         телефон, заголовок и кнопка гаснут;
     K5  тот же кадр раскрывается на весь экран, фон уходит в ночь, появляется управление.
   «К библиотеке» или Esc проигрывают путь обратно — в текущее положение превью.

   Как устроено:
   - один элемент [data-dream-media] (position: fixed) на весь путь, не пересоздаётся;
     его размер — «полный кадр» изображения, видимое окно задаёт clip-path, положение и масштаб — transform;
     масштаб в каждом кадре — «cover» для текущего окна, поэтому кадрирование меняется непрерывно, без скачков;
   - прямоугольник окна идёт по квадратичной кривой Безье через три опорных: превью (K3) → блок (K4) → экран (K5),
     поэтому в K4 нет излома скорости; K4 — точка на пути, а не отдельная фаза:
     вся геометрия и прозрачности считаются из одного прогресса, который ведёт одна пружина;
     прогресс равномерен по воспринимаемому изменению (логарифм размера), см. buildLut();
   - прогресс ведёт критически задемпфированная пружина (Apple: damping 1.0), она прерываема:
     закрытие посреди раскрытия разворачивает движение из текущего положения и с текущей скоростью;
   - меняются только transform, clip-path и opacity.
   prefers-reduced-motion: плеер просто проявляется поверх страницы и так же исчезает. */
(function () {
  'use strict';

  var html = document.documentElement;
  var stage = document.querySelector('[data-demo]');
  var player = document.querySelector('[data-dream-player]');
  if (!player) return;

  var media = player.querySelector('[data-dream-media]');
  var origin = stage ? stage.querySelector('[data-demo-origin]') : null;   // превью в секции 02 (если есть)
  var closeBtn = player.querySelector('[data-demo-close]');
  var openers = Array.prototype.slice.call(document.querySelectorAll('[data-demo-open]'));
  var main = document.getElementById('main');
  var header = document.querySelector('.site-header');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (!media || !closeBtn) return;

  // Источник раскрытия по умолчанию — превью в секции 02. Карточки записей ([data-dream-card], секция 06)
  // подставляют своё превью, подпись и кадр, но пользуются тем же медиаобъектом и той же пружиной.
  var demoOrigin = origin;
  var fadeHost = stage || document.body;   // где гаснет окружение во время раскрытия (--o-phone, --o-text)
  var card = null;                  // карточка, из которой открыта запись (null — секция 02)

  var A = 2432 / 1792;              // пропорция кадра сна (ширина / высота)
  var PREVIEW_R = 6.795 / 223.4;    // скругление превью в приложении относительно его высоты (Figma)
  var K4_RADIUS = 12;               // скругление самостоятельного блока K4, px
  var K4_HEIGHT = 0.8;              // высота блока K4 — доля высоты окна
  var RESPONSE = 1.2;               // с; отклик пружины при раскрытии — ощущается около секунды
  var RESPONSE_BACK = 0.95;         // с; возврат быстрее раскрытия
  var response = RESPONSE;
  var DARK_FROM = 0.7;              // с этого места хедер переключается в тёмную тему

  var p = 0, v = 0, target = 0;     // прогресс 0 (K3) … 1 (K5), скорость, цель
  var raf = 0, last = 0;
  var open = false;                 // плеер на экране (включая обратный путь)
  var returnFocus = null;
  var box = null;                   // размер «полного кадра» медиа

  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }
  function bez(a, b, c, t) { var m = 2 * b - (a + c) / 2; return (1 - t) * (1 - t) * a + 2 * t * (1 - t) * m + t * t * c; }

  function viewport() { return { w: html.clientWidth, h: window.innerHeight }; }

  function measureBox() {
    var vp = viewport();
    var W = Math.max(vp.w, vp.h * A);
    box = { W: W, H: W / A };
    media.style.setProperty('--mw', W.toFixed(2) + 'px');
    media.style.setProperty('--mh', box.H.toFixed(2) + 'px');
  }

  function rects() {
    var vp = viewport();
    var o = origin.getBoundingClientRect();
    var rr = origin.hasAttribute('data-radius') ? parseFloat(origin.getAttribute('data-radius')) : o.height * PREVIEW_R;
    var r0 = { x: o.left, y: o.top, w: o.width, h: o.height, r: rr };
    var pad = parseFloat(getComputedStyle(fadeHost).paddingLeft) || 20;
    var h1 = Math.min(vp.h * K4_HEIGHT, (vp.w - 2 * pad) / A);
    var w1 = h1 * A;
    var r1 = { x: (vp.w - w1) / 2, y: (vp.h - h1) / 2, w: w1, h: h1, r: K4_RADIUS };
    var r2 = { x: 0, y: 0, w: vp.w, h: vp.h, r: 0 };
    return [r0, r1, r2];
  }

  /* Равномерный по восприятию путь.
     Глаз оценивает увеличение в долях, а не в пикселях: превью до K4 растёт в ~3,3 раза,
     после K4 — в ~1,5 раза. При прогрессе, равномерном по ширине, почти всё видимое
     движение сжималось в начало, и остаток читался как вторая, медленная фаза.
     Поэтому прогресс p переводится в параметр кривой t так, чтобы одинаковые шаги p давали
     одинаковое воспринимаемое изменение: по логарифму размера и по сдвигу в долях текущего размера.
     Таблица строится из текущих опорных прямоугольников (они зависят от окна и положения превью). */
  var LUT_N = 160, lutT = new Float64Array(LUT_N + 1), lutS = new Float64Array(LUT_N + 1);
  function pathAt(R, t) {
    return {
      x: bez(R[0].x, R[1].x, R[2].x, t), y: bez(R[0].y, R[1].y, R[2].y, t),
      w: bez(R[0].w, R[1].w, R[2].w, t), h: bez(R[0].h, R[1].h, R[2].h, t)
    };
  }
  function buildLut(R) {
    var prev = pathAt(R, 0), acc = 0;
    lutT[0] = 0; lutS[0] = 0;
    for (var i = 1; i <= LUT_N; i++) {
      var t = i / LUT_N, q = pathAt(R, t);
      var dlw = Math.log(q.w / prev.w), dlh = Math.log(q.h / prev.h);
      var mw = (q.w + prev.w) / 2, mh = (q.h + prev.h) / 2;
      var dcx = (q.x + q.w / 2 - prev.x - prev.w / 2) / mw, dcy = (q.y + q.h / 2 - prev.y - prev.h / 2) / mh;
      acc += Math.sqrt(dlw * dlw + dlh * dlh + dcx * dcx + dcy * dcy);
      lutT[i] = t; lutS[i] = acc; prev = q;
    }
    for (var j = 1; j <= LUT_N; j++) lutS[j] /= acc || 1;
  }
  function paramFor(u) {                       // воспринимаемый прогресс → параметр кривой
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    var lo = 0, hi = LUT_N;                    // двоичный поиск отрезка
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (lutS[mid] < u) lo = mid; else hi = mid; }
    // кубическая эрмитова интерполяция по соседним наклонам — без изломов скорости на стыках отрезков
    var s0 = lutS[lo], s1 = lutS[hi], t0 = lutT[lo], t1 = lutT[hi];
    var d = s1 - s0; if (d <= 0) return t0;
    var k = (u - s0) / d;
    function slope(i) {
      var a = Math.max(0, i - 1), b = Math.min(LUT_N, i + 1);
      return (lutT[b] - lutT[a]) / ((lutS[b] - lutS[a]) || 1) * d;
    }
    var m0 = slope(lo), m1 = slope(hi), k2 = k * k, k3 = k2 * k;
    return (2 * k3 - 3 * k2 + 1) * t0 + (k3 - 2 * k2 + k) * m0 + (-2 * k3 + 3 * k2) * t1 + (k3 - k2) * m1;
  }

  function render() {
    var u = clamp(p);                          // один прогресс на весь путь K3 → K5, без отдельных участков
    var R = rects();
    buildLut(R);
    var t = paramFor(u);
    var x = bez(R[0].x, R[1].x, R[2].x, t), y = bez(R[0].y, R[1].y, R[2].y, t);
    var w = bez(R[0].w, R[1].w, R[2].w, t), h = bez(R[0].h, R[1].h, R[2].h, t);
    var rad = Math.max(0, bez(R[0].r, R[1].r, R[2].r, t));

    // «cover» для окна w × h; окно в координатах кадра — по центру кадра
    var s = Math.max(w / box.W, h / box.H);
    var wE = w / s, hE = h / s;
    var l = (box.W - wE) / 2, tp = (box.H - hE) / 2;
    media.style.clipPath = 'inset(' + tp.toFixed(2) + 'px ' + l.toFixed(2) + 'px ' + tp.toFixed(2) + 'px ' + l.toFixed(2) + 'px round ' + (rad / s).toFixed(2) + 'px)';
    media.style.transform = 'translate3d(' + (x + w / 2 - s * box.W / 2).toFixed(2) + 'px,' + (y + h / 2 - s * box.H / 2).toFixed(2) + 'px,0) scale(' + s.toFixed(5) + ')';

    // всё остальное — производные того же прогресса u; затемнение идёт через весь путь,
    // а не включается после K4, чтобы не отмечать середину отдельным событием
    fadeHost.style.setProperty('--o-phone', (1 - smooth(0.04, 0.4, u)).toFixed(3));
    fadeHost.style.setProperty('--o-text', (1 - smooth(0, 0.28, u)).toFixed(3));
    player.style.setProperty('--o-back', smooth(0.2, 0.95, u).toFixed(3));
    player.style.setProperty('--o-ui', smooth(0.86, 1, u).toFixed(3));
    setHeaderDark(u > DARK_FROM);
  }

  var dark = false;
  function setHeaderDark(on) {
    if (on === dark) return;
    dark = on;
    if (on) html.setAttribute('data-header-force', 'dark'); else html.removeAttribute('data-header-force');
    document.dispatchEvent(new Event('header:refresh'));
  }

  /* Пружина: x'' = −ω²(x − цель) − 2ω·x', демпфирование 1.0 — без перелёта */
  function step() {
    var now = performance.now();               // одни часы со стартом (метка rAF бывает в другой шкале)
    var dt = Math.min(0.064, (now - last) / 1000 || 0.016);
    last = now;
    var omega = 2 * Math.PI / response;
    var n = Math.ceil(dt / 0.004), h = dt / n;
    for (var i = 0; i < n; i++) {
      var a = -omega * omega * (p - target) - 2 * omega * v;
      v += a * h;
      p += v * h;
    }
    // остаток меньше пикселя — завершить без долгого хвоста пружины
    if (Math.abs(p - target) < 0.002 && Math.abs(v) < 0.02) { p = target; v = 0; }
    render();
    if (p === target && v === 0) { raf = 0; settle(); return; }
    raf = requestAnimationFrame(step);
  }
  function run() {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(step);
  }

  function setExpanded(on) {
    var list = card ? [card] : openers;
    list.forEach(function (b) { b.setAttribute('aria-expanded', on ? 'true' : 'false'); });
  }

  /* Кадр декодируется заранее: первый кадр раскрытия должен совпасть с превью, без пустой подложки */
  var img = media.querySelector('img');
  var decoded = null;
  function ready() {
    if (!decoded) decoded = (img && img.decode ? img.decode() : Promise.resolve()).catch(function () {});
    return decoded;
  }
  window.addEventListener('load', function () { setTimeout(ready, 300); });

  /* Запись, которую показывает плеер: по умолчанию — «Рыбы в оранжерее» (главная запись приложения в 02).
     Карточка задаёт: data-dream-title, data-dream-dur, data-dream-src ("default" — тот же кадр, что в 02;
     путь — другой кадр; пусто — заглушка с подписью data-dream-placeholder). */
  var titleEl = player.querySelector('.player__meta');
  var posEl = player.querySelector('.player__time > span:first-child');
  var durEl = player.querySelector('.player__dur');
  var trackEl = player.querySelector('.player__track');
  var progEl = player.querySelector('.player__progress');
  var source = media.querySelector('source');
  var defSrcset = source ? source.getAttribute('srcset') : null;
  var defSrc = img ? img.getAttribute('src') : null;
  var defaults = { title: titleEl.textContent, dur: durEl.textContent };
  var POS = 0.1866;                                  // положение шкалы, как в 02: 04:32 из 24:18
  function secs(t) { var a = t.split(':').map(Number); return a[0] * 60 + a[1]; }
  function mmss(n) { n = Math.round(n); var m = Math.floor(n / 60), x = n % 60; return (m < 10 ? '0' : '') + m + ':' + (x < 10 ? '0' : '') + x; }
  function useSrc(url) {
    var want = url || defSrc;
    if (source) { if (url) source.removeAttribute('srcset'); else if (defSrcset) source.setAttribute('srcset', defSrcset); }
    if (img && (img.getAttribute('src') !== want || (url && img.hasAttribute('srcset')))) { img.setAttribute('src', want); decoded = null; }
  }
  function configure(c) {
    if (open) return;                              // во время показа источник не меняется
    card = c || null;
    origin = c ? (c.querySelector('[data-dream-origin]') || c) : demoOrigin;
    fadeHost = c ? (c.closest('section') || stage || document.body) : (stage || document.body);
    var src = c ? (c.getAttribute('data-dream-src') || '') : 'default';
    var empty = src === '';
    media.classList.toggle('is-empty', empty);
    media.setAttribute('data-placeholder', empty && c ? (c.getAttribute('data-dream-placeholder') || '') : '');
    if (!empty) useSrc(src === 'default' ? null : src);
    var title = c ? c.getAttribute('data-dream-title') : defaults.title;
    var dur = c ? c.getAttribute('data-dream-dur') : defaults.dur;
    titleEl.textContent = title;
    durEl.textContent = dur;
    posEl.textContent = mmss(secs(dur) * POS);
    trackEl.setAttribute('aria-label', 'Позиция ' + posEl.textContent + ' из ' + dur);
    progEl.style.width = (POS * 100).toFixed(2) + '%';
  }

  /* Открыть */
  var pending = false;
  function show(trigger) {
    if (open && target === 1) return;
    returnFocus = trigger || returnFocus;
    if (!open) {
      if (pending) return;
      pending = true;
      ready().then(function () { pending = false; begin(); });
      return;
    }
    begin();
  }
  /* Страница под плеером: заблокирована, пока запись открыта или открывается */
  function lock(on) {
    html.classList.toggle('is-player-open', on);
    player.classList.toggle('is-leaving', !on);   // на обратном пути плеер пропускает нажатия к странице
    if (main) main.inert = on;
    if (header) header.inert = on;
  }

  function begin() {
    if (!open) {
      open = true;
      player.hidden = false;
      measureBox();
    }
    lock(true);
    setExpanded(true);
    target = 1;
    response = RESPONSE;
    if (reduce.matches) return fade(true);
    render();                                  // первый кадр — точно на месте превью
    run();
    closeBtn.focus({ preventScroll: true });
  }

  /* Закрыть — обратно в текущее положение превью.
     Страница освобождается сразу: фокус возвращается, прокрутка и кнопки доступны,
     а кадр догоняет превью (его положение читается в каждом кадре). Повторное нажатие
     во время возврата снова раскрывает запись из текущего положения. */
  function hide() {
    if (!open || target === 0) return;
    target = 0;
    response = RESPONSE_BACK;
    setExpanded(false);
    lock(false);
    if (returnFocus) returnFocus.focus({ preventScroll: true });
    if (reduce.matches) return fade(false);
    run();
  }

  /* Конец движения */
  function settle() {
    if (target === 0 && open) {
      open = false;
      player.hidden = true;
      player.classList.remove('is-leaving');
      fadeHost.style.removeProperty('--o-phone');
      fadeHost.style.removeProperty('--o-text');
      setHeaderDark(false);
    }
  }

  /* Уменьшение движения: плеер в положении K5 проявляется и исчезает, страница под ним не меняется */
  var fadeTimer = 0;
  function fade(on) {
    clearTimeout(fadeTimer);
    v = 0;
    p = 1; render();                           // геометрия сразу конечная (K5), прозрачность — переходом
    p = on ? 1 : 0;
    fadeHost.style.removeProperty('--o-phone');
    fadeHost.style.removeProperty('--o-text');
    player.classList.add('is-fade');
    if (on) {
      player.style.opacity = '0';
      void player.offsetWidth;
      player.style.opacity = '1';
      closeBtn.focus({ preventScroll: true });
    } else {
      player.style.opacity = '0';
      fadeTimer = setTimeout(function () {
        player.classList.remove('is-fade');
        player.style.removeProperty('opacity');
        settle();
      }, 260);
    }
    setHeaderDark(on);
  }

  /* Если превью не целиком в окне, сначала коротко выровнять сцену, затем раскрыть */
  function openFrom(trigger) {
    if (!demoOrigin) return;
    configure(null);
    var o = origin.getBoundingClientRect();
    var vh = window.innerHeight;
    var visible = o.top >= 0 && o.bottom <= vh;
    if (visible || open) return show(trigger);
    var top = window.scrollY + stage.getBoundingClientRect().top;
    var done = false;
    function go() { if (done) return; done = true; window.removeEventListener('scrollend', go); show(trigger); }
    window.addEventListener('scrollend', go, { once: true });
    window.scrollTo({ top: top, behavior: reduce.matches ? 'auto' : 'smooth' });
    setTimeout(go, reduce.matches ? 0 : 700);
  }

  openers.forEach(function (b) {
    b.addEventListener('click', function () { openFrom(b); });
  });
  // Карточки записей (секция 06): раскрытие из своего превью, без выравнивания страницы
  Array.prototype.forEach.call(document.querySelectorAll('[data-dream-card]'), function (c) {
    c.addEventListener('click', function () {
      if (open) return;
      configure(c);
      show(c);
    });
  });
  closeBtn.addEventListener('click', hide);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && open && target === 1) { e.preventDefault(); hide(); }
    // фокус не выходит из диалога: в нём одна кнопка
    if (e.key === 'Tab' && open && target === 1) { e.preventDefault(); closeBtn.focus(); }
  });
  window.addEventListener('resize', function () {
    if (!open) return;
    measureBox();
    if (!raf) render();
  });
})();
