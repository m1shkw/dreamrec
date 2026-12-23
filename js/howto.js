/* Секция 03 «Как пользоваться»: одна ночь в четырёх этапах.

   Сцена закреплена (position: sticky) на время прокрутки секции. Прогресс p = 0…1 —
   доля пройденного пути закрепления; он один управляет всем и обратим (прокрутка вверх
   проигрывает то же самое назад):
     этапы     — по четверти пути: перед сном, засыпание, быстрый сон, утром. Текущий шаг раскрыт,
                 линия над ним заполняется внутри этапа;
     кадры     — кейс → спящий человек (этапы 02 и 03) → телефон; следующий кадр открывается шторкой слева направо;
                 на засыпании ночной кадр медленно отдаляется, на быстром сне приближается к патчу на виске;
                 утром телефон поднимается в кадр снизу;
     состояние — на ночном кадре: «ожидание» на засыпании, «запись» на быстром сне;
     ночь --n  — фон и текст уходят в ночь на этапах 02–03 и возвращаются к утру; хедер следует за темой.
   Нижней шкалы нет (по итогам тестирования 19.12.2026): порядок показывают номера и раскрытый шаг.
   Меняются только transform, clip-path, opacity, цвета и высота свёрнутого пояснения.
   Пересчёт — в rAF, только пока секция видна.
   prefers-reduced-motion: без шторки, масштаба и подъёма — кадры сменяются прозрачностью по этапам. */
(function () {
  'use strict';

  var section = document.querySelector('[data-howto]');
  if (!section) return;
  var steps = Array.prototype.slice.call(section.querySelectorAll('[data-howto-step]'));
  var layers = Array.prototype.slice.call(section.querySelectorAll('[data-howto-layer]'));
  var bars = steps.map(function (s) { return s.querySelector('.howto__bar > span'); });
  var sensor = section.querySelector('[data-howto-sensor]');
  var device = section.querySelector('[data-howto-device]');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Заглушки: слой без медиа или с файлом, который не загрузился, показывает подпись нужного материала
  layers.forEach(function (fig) {
    var media = fig.querySelector('img, video');
    if (!media) { fig.classList.add('is-placeholder'); return; }
    media.addEventListener('error', function () { fig.classList.add('is-placeholder'); });
    if (media.tagName === 'IMG' && media.complete && media.naturalWidth === 0 && media.currentSrc) fig.classList.add('is-placeholder');
  });

  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function nums(el, name) { return (el.getAttribute(name) || '').trim().split(/\s+/).map(Number); }

  /* ---------- Камера кадра ----------
     .howto__cam — картинка в своих пропорциях; скрипт ставит ей размер и transform (сдвиг + масштаб от угла).
     Три режима:
       data-bbox  — объект (x0 y0 x1 y1 в долях кадра) вписывается целиком и по центру, занимая не больше data-fill
                    ширины и высоты слоя; поля закрашивает фон слоя (стыки --top/--bottom);
       data-cover — обрезка cover: точка (x y в долях картинки) стоит в центре кадра, края картинки в кадр не заходят;
                    движение — как у data-bbox (медленное отдаление 1,08 → 1 в начале этапа);
       data-focus — обрезка cover (как object-position 50% 40%), а при zoom > 0 камера едет к точке focus и
                    увеличивает её так, чтобы патч (радиус data-focus-r) занял ~44 % короткой стороны кадра.
     Кадр можно заменить: достаточно поменять картинку, её width/height и data-атрибуты. */
  var cams = Array.prototype.slice.call(section.querySelectorAll('[data-howto-cam]')).map(function (el) {
    var img = el.querySelector('img');
    return {
      el: el, fig: el.closest('[data-howto-layer]'), img: img,
      iw: +img.getAttribute('width'), ih: +img.getAttribute('height'),
      bbox: el.hasAttribute('data-bbox') ? nums(el, 'data-bbox') : null,
      cover: el.hasAttribute('data-cover') ? nums(el, 'data-cover') : null,
      fill: el.hasAttribute('data-fill') ? nums(el, 'data-fill') : [0.76, 0.72],
      focus: el.hasAttribute('data-focus') ? nums(el, 'data-focus') : null,
      fr: +(el.getAttribute('data-focus-r') || 0.07),
      W: 0, H: 0
    };
  });
  function measure(c) {
    c.W = c.fig.clientWidth; c.H = c.fig.clientHeight;
    if (!c.W || !c.H) return;
    // базовый масштаб картинки: вписать объект (bbox) или обрезать по cover (focus)
    if (c.bbox) {
      var bw = (c.bbox[2] - c.bbox[0]) * c.iw, bh = (c.bbox[3] - c.bbox[1]) * c.ih;
      c.s = Math.min(c.fill[0] * c.W / bw, c.fill[1] * c.H / bh);
    } else {
      c.s = Math.max(c.W / c.iw, c.H / c.ih);
    }
    c.cw = c.iw * c.s; c.ch = c.ih * c.s;
    c.el.style.width = c.cw.toFixed(2) + 'px';
    c.el.style.height = c.ch.toFixed(2) + 'px';
  }
  // z — масштаб относительно базового; t — 0…1 путь камеры от исходной композиции к точке focus
  function shoot(c, z, t) {
    if (!c.W) return;
    var x, y, cw = c.cw * z, ch = c.ch * z;
    if (c.bbox) {
      var ox = (c.bbox[0] + c.bbox[2]) / 2, oy = (c.bbox[1] + c.bbox[3]) / 2;
      x = c.W / 2 - ox * cw; y = c.H / 2 - oy * ch;
      c.fig.style.setProperty('--top', (y / c.H * 100).toFixed(2) + '%');
      c.fig.style.setProperty('--bottom', ((y + ch) / c.H * 100).toFixed(2) + '%');
    } else if (c.cover) {
      x = c.W / 2 - c.cover[0] * cw; y = c.H / 2 - c.cover[1] * ch;
      x = Math.min(0, Math.max(c.W - cw, x));                                           // края картинки не заходят в кадр
      y = Math.min(0, Math.max(c.H - ch, y));
    } else {
      var fx = c.focus ? c.focus[0] : 0.5, fy = c.focus ? c.focus[1] : 0.4;
      var bx = (c.W - c.cw) * 0.5 + fx * c.cw, by = (c.H - c.ch) * 0.4 + fy * c.ch;   // точка на исходной композиции
      var px = bx + (c.W * 0.5 - bx) * t, py = by + (c.H * 0.5 - by) * t;             // и куда она едет
      x = px - fx * cw; y = py - fy * ch;
      x = Math.min(0, Math.max(c.W - cw, x));                                           // края картинки не заходят в кадр
      y = Math.min(0, Math.max(c.H - ch, y));
    }
    c.el.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0) scale(' + z.toFixed(4) + ')';
  }
  function zoomTarget(c) {
    var d = 2 * c.fr * c.iw * c.s;                       // диаметр патча на исходной композиции
    var z = 0.44 * Math.min(c.W, c.H) / d;
    return Math.max(1.6, Math.min(3.2, z));
  }

  /* ---------- Плашка состояния: ширина по текущей надписи ---------- */
  var sensorW = {};
  function measureSensor() {
    if (!sensor) return;
    var cs = getComputedStyle(sensor);
    var pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    Array.prototype.forEach.call(sensor.querySelectorAll('[data-sensor]'), function (s) {
      sensorW[s.getAttribute('data-sensor')] = Math.ceil(s.getBoundingClientRect().width + pad);
    });
  }
  function measureAll() { cams.forEach(measure); measureSensor(); }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }

  var active = -1, dark = false;

  function progress() {
    var r = section.getBoundingClientRect();
    var stage = section.firstElementChild;
    var stageH = stage.offsetHeight;
    var run = r.height - stageH;
    // сцена закрепляется на top (0 на десктопе, высота хедера на мобильных — правка 05)
    var off = parseFloat(getComputedStyle(stage).top) || 0;
    return run > 0 ? clamp((off - r.top) / run) : 0;
  }

  function render() {
    var p = progress();
    var still = reduce.matches;
    section.classList.toggle('is-reduced', still);

    // этап
    var N = steps.length;
    var idx = Math.min(N - 1, Math.floor(p * N));
    if (idx !== active) {
      active = idx;
      steps.forEach(function (s, i) {
        s.classList.toggle('is-active', i === idx);
        if (i === idx) s.setAttribute('aria-current', 'step'); else s.removeAttribute('aria-current');
      });
    }
    bars.forEach(function (b, i) { if (b) b.style.setProperty('--k', clamp((p - i / N) * N).toFixed(3)); });
    var st = idx === 1 ? 'wait' : idx === 2 ? 'rec' : '';
    if (sensor) {
      sensor.setAttribute('data-state', st);
      if (st && sensorW[st]) sensor.style.width = sensorW[st] + 'px';   // вне этапов 02–03 плашка скрыта и держит ширину
    }

    // ночь: к середине темнеет, к утру светлеет
    var n = smooth(0.17, 0.3, p) * (1 - smooth(0.72, 0.82, p));
    section.style.setProperty('--n', n.toFixed(3));
    var d = n > 0.5;
    if (d !== dark) {
      dark = d;
      section.setAttribute('data-header-theme', d ? 'dark' : 'light');
      document.dispatchEvent(new Event('header:refresh'));
    }

    // камеры: вечерний кадр медленно отдаляется 1,08 → 1; ночь на засыпании отдаляется 1,08 → 1,
    // на быстром сне камера едет к патчу и приближает его (первые 40 % этапа, дальше держит крупный план)
    var zoom = still ? (idx >= 2 ? 1 : 0) : smooth(0.5, 0.6, p);
    cams.forEach(function (c) {
      if (c.bbox || c.cover) { shoot(c, still ? 1 : 1.08 - 0.08 * smooth(0, 0.3, p), 0); return; }
      var z0 = still ? 1 : 1.08 - 0.08 * smooth(0.19, 0.5, p);
      shoot(c, z0 + (zoomTarget(c) - z0) * zoom, zoom);
    });
    layers[1].classList.toggle('is-reading', idx === 2 && zoom > 0.85);

    // кадры
    var k1 = smooth(0.19, 0.31, p), k2 = smooth(0.71, 0.83, p);
    if (still) {
      layers[1].style.opacity = idx >= 1 ? '1' : '0';
      layers[2].style.opacity = idx >= 3 ? '1' : '0';
    } else {
      layers[1].style.opacity = '';
      layers[2].style.opacity = '';
      layers[1].style.clipPath = 'inset(0 ' + ((1 - k1) * 100).toFixed(3) + '% 0 0)';
      layers[2].style.clipPath = 'inset(0 ' + ((1 - k2) * 100).toFixed(3) + '% 0 0)';
      if (device) device.style.setProperty('--rise', ((1 - smooth(0.71, 0.97, p)) * device.offsetHeight * 0.45).toFixed(1) + 'px');
    }

  }

  // пересчёт только пока секция рядом с экраном
  var raf = 0, near = false;
  function schedule() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; render(); }); }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      near = es[0].isIntersecting;
      if (near) schedule();
    }, { rootMargin: '200px 0px' }).observe(section);
  } else { near = true; }
  window.addEventListener('scroll', function () { if (near) schedule(); }, { passive: true });
  window.addEventListener('resize', function () { measureAll(); schedule(); });
  if ('ResizeObserver' in window) new ResizeObserver(function () { measureAll(); schedule(); }).observe(section.querySelector('[data-howto-media]'));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { measureSensor(); schedule(); });
  if (reduce.addEventListener) reduce.addEventListener('change', schedule);
  measureAll();
  render();
})();
