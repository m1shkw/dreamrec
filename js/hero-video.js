/* Фоновая анимация первого экрана.
   - Видео стартует само, без звука; управления у человека нет.
   - REC-индикатор с таймкодом из хедера убран (19.12.2026); код таймкода оставлен и работает,
     только если в хедере снова появится [data-rec].
   - Пауза, когда первый экран почти ушёл из вида или вкладка неактивна; продолжение с того же места.
   - Цикл через «ночь»: последние 0,6 с ролик гаснет в фон #05070C, начало проявляется из него.
   - prefers-reduced-motion: статичный последний кадр с кольцами, видео не запускается.
   - Кольца записи следуют за обоими патчами по данным js/patch-track.js,
     синхронно с video.currentTime и с учётом object-fit: cover и object-position. */
(function () {
  'use strict';

  var video = document.getElementById('hero-video');
  var media = document.querySelector('.hero__media');
  var hero = document.querySelector('.hero');
  var rings = document.querySelector('[data-hero-rings]');
  var ringsSvg = rings && rings.querySelector('svg');
  var rec = document.querySelector('.site-header [data-rec]');   // не карточки библиотеки
  var recTime = document.querySelector('[data-rec-time]');
  if (!video || !media) return;

  var TRACKS = window.PATCH_TRACKS || {};
  var patches = [];
  if (rings) {
    Array.prototype.forEach.call(rings.querySelectorAll('[data-patch]'), function (g) {
      var rows = TRACKS[g.getAttribute('data-patch')];
      if (rows && rows.length) patches.push({ g: g, rows: rows, core: g.querySelector('.hero__core'), key: '' });
    });
  }
  var reduceMQ = window.matchMedia('(prefers-reduced-motion: reduce)');

  var FRAME_W = 1620, FRAME_H = 1080;   // кадр video-hero
  var DURATION_FALLBACK = 8.65;         // длительность файла, пока нет метаданных
  var DIP = 0.6;                        // секунды затухания перед повтором (совпадает с CSS)
  var VISIBLE_RATIO = 0.2;              // видна хотя бы пятая часть первого экрана

  var still = reduceMQ.matches;         // статичный кадр вместо движения
  var heroVisible = true;
  var heroCovered = false;              // закрыт светлой секцией (js/scroll-transition.js)
  var pageVisible = document.visibilityState !== 'hidden';
  var dipping = false;
  var restarting = false;

  /* ---------- Таймкод ---------- */
  function duration() {
    return isFinite(video.duration) && video.duration > 0 ? video.duration : DURATION_FALLBACK;
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  var recCs = document.querySelector('[data-rec-cs]');
  var lastCs = -1;
  // «мм:сс:сс» — минуты, секунды, сотые доли секунды; не больше фактической длительности
  function renderTime(t) {
    if (!recTime) return;
    var cs = Math.floor(Math.max(0, Math.min(t, duration())) * 100 + 1e-6);
    if (cs === lastCs) return;
    lastCs = cs;
    var sec = Math.floor(cs / 100);
    recTime.textContent = pad(Math.floor(sec / 60)) + ':' + pad(sec % 60);
    if (recCs) recCs.textContent = pad(cs % 100);
  }

  /* ---------- Кольца: кадр → экран с учётом object-fit: cover ---------- */
  function parsePos(v, free) {
    v = String(v).trim();
    if (v.slice(-1) === '%') return free * parseFloat(v) / 100;
    if (v === 'left' || v === 'top') return 0;
    if (v === 'right' || v === 'bottom') return free;
    if (v === 'center') return free / 2;
    return parseFloat(v) || 0;
  }

  // Слой колец повторяет рамку видео, SVG — весь кадр 1620 × 1080 так, как его режет cover
  var boxKey = '';
  function layoutRings() {
    if (!rings) return;
    var cw = video.clientWidth, ch = video.clientHeight;
    if (!cw || !ch) return;
    var scale = Math.max(cw / FRAME_W, ch / FRAME_H);
    var rw = FRAME_W * scale, rh = FRAME_H * scale;
    var pos = getComputedStyle(video).objectPosition.split(/\s+/);
    var x = parsePos(pos[0] || '50%', cw - rw), y = parsePos(pos[1] || '50%', ch - rh);
    var key = [video.offsetLeft, video.offsetTop, cw, ch, x, y, rw].join(',');
    if (key === boxKey) return;
    boxKey = key;
    rings.style.left = video.offsetLeft + 'px';
    rings.style.top = video.offsetTop + 'px';
    rings.style.width = cw + 'px';
    rings.style.height = ch + 'px';
    ringsSvg.style.left = x.toFixed(1) + 'px';
    ringsSvg.style.top = y.toFixed(1) + 'px';
    ringsSvg.style.width = rw.toFixed(1) + 'px';
    ringsSvg.style.height = rh.toFixed(1) + 'px';
  }

  // Строка трека на время t: линейная интерполяция между соседними ключами (шаг 1/30 с)
  function sampleRow(rows, t) {
    if (t < rows[0][0] || t > rows[rows.length - 1][0]) return null;
    var lo = 0, hi = rows.length - 1;
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (rows[mid][0] <= t) lo = mid; else hi = mid; }
    var a = rows[lo], b = rows[hi];
    var k = b[0] > a[0] ? Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))) : 0;
    var r = [];
    for (var i = 0; i < a.length; i++) r.push(a[i] + (b[i] - a[i]) * k);
    return r;
  }

  function placeRings() {
    if (!patches.length) return;
    layoutRings();
    var last = 0;
    patches.forEach(function (p) { last = Math.max(last, p.rows[p.rows.length - 1][0]); });
    var t = still ? last : video.currentTime;
    patches.forEach(function (p) {
      var r = restarting ? null : sampleRow(p.rows, t);
      var o = r ? r[9] : 0;
      if (o <= 0.001) {
        if (p.key !== 'off') { p.g.setAttribute('opacity', '0'); p.key = 'off'; }
        return;
      }
      // r: [t, cx, cy, a, b, c, d, sx, sy, o]; матрица SVG (a c b d cx cy) переводит единичный круг в контур патча
      // круги в разметке — в единицах «радиус патча = 100» (как длинные контуры этапа 03: штрих огня считается одинаково)
      var m = 'matrix(' + (r[3] / 100).toFixed(5) + ' ' + (r[5] / 100).toFixed(5) + ' ' + (r[4] / 100).toFixed(5) + ' ' +
              (r[6] / 100).toFixed(5) + ' ' + r[1].toFixed(2) + ' ' + r[2].toFixed(2) + ')';
      var key = m + o.toFixed(3);
      if (key === p.key) return;
      p.key = key;
      p.g.setAttribute('transform', m);
      p.g.setAttribute('opacity', o.toFixed(3));
      if (p.core) { p.core.setAttribute('cx', (r[7] * 100).toFixed(1)); p.core.setAttribute('cy', (r[8] * 100).toFixed(1)); }
    });
  }
  function setLive(on) { if (rings) rings.classList.toggle('is-live', !!on && !still); }

  /* ---------- Цикл requestAnimationFrame: таймкод, выноска, начало затухания ---------- */
  var looping = false;
  function frame() {
    var t = video.currentTime;
    renderTime(t);
    placeRings();
    if (!dipping && !restarting && duration() - t <= DIP) {
      dipping = true;
      media.classList.add('is-dipped');
    }
    if (!video.paused && !video.ended) schedule(); else looping = false;
  }
  function schedule() {
    looping = true;
    requestAnimationFrame(frame);   // таймкод обновляется с частотой экрана
  }

  /* ---------- Воспроизведение только когда его видно ---------- */
  function shouldPlay() { return !still && heroVisible && !heroCovered && pageVisible; }

  function sync() {
    if (shouldPlay()) {
      if (video.paused && !video.ended) {
        var pr = video.play();
        if (pr && pr.catch) pr.catch(showStill);
      }
    } else if (!video.paused) {
      video.pause();
    }
  }

  function showStill() {
    // уменьшенное движение или автозапуск запрещён браузером: последний кадр с выноской
    still = true;
    if (!video.paused) video.pause();
    video.setAttribute('poster', 'assets/img/hero-poster.jpg');
    media.classList.remove('is-dipped');
    if (rec) rec.dataset.state = 'still';
    renderTime(duration());
    if (rings) rings.classList.add('is-still');
    setLive(false);
    placeRings();
  }

  /* Повтор: ролик доиграл в «ночь» → в начало → проявление, когда пошёл первый кадр */
  video.addEventListener('ended', function () {
    if (still) return;
    renderTime(duration());   // фактическая длительность, затем отсчёт начнётся заново
    restarting = true;
    video.currentTime = 0;
    if (shouldPlay()) {
      var pr = video.play();
      if (pr && pr.catch) pr.catch(showStill);
    }
  });
  video.addEventListener('playing', function () {
    if (rec) rec.dataset.state = 'playing';
    setLive(true);
    if (restarting) {
      restarting = false;
      dipping = false;
      // кадр 0 уже на экране под нулевой прозрачностью — проявляем
      requestAnimationFrame(function () { media.classList.remove('is-dipped'); });
    }
    if (!looping) schedule();
  });
  video.addEventListener('pause', function () {
    if (!video.ended) renderTime(video.currentTime);
    if (rec && !still) rec.dataset.state = 'paused';
    setLive(false);
  });
  video.addEventListener('loadedmetadata', function () {
    if (still) renderTime(duration());
    boxKey = '';
    placeRings();
  });
  video.addEventListener('seeked', placeRings);

  /* Первый экран ушёл из вида — пауза; вернулся — продолжение с текущего места */
  if ('IntersectionObserver' in window && hero) {
    new IntersectionObserver(function (entries) {
      var e = entries[entries.length - 1];
      heroVisible = e.isIntersecting && e.intersectionRatio >= VISIBLE_RATIO;
      sync();
    }, { threshold: [0, VISIBLE_RATIO, 0.5] }).observe(hero);
  }

  /* Первый экран закреплён и закрыт светлой секцией — пауза; открылся — продолжение */
  document.addEventListener('hero:cover', function (e) {
    heroCovered = !!(e.detail && e.detail.covered);
    sync();
  });

  /* Неактивная вкладка — пауза */
  document.addEventListener('visibilitychange', function () {
    pageVisible = document.visibilityState !== 'hidden';
    sync();
  });

  /* Пересчёт колец при изменении размеров окна */
  var raf = 0;
  window.addEventListener('resize', function () {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(function () { boxKey = ''; placeRings(); });
  });

  /* Настройка «уменьшить движение» включена во время просмотра */
  function onReduce(e) { if (e.matches) showStill(); }
  if (reduceMQ.addEventListener) reduceMQ.addEventListener('change', onReduce);
  else if (reduceMQ.addListener) reduceMQ.addListener(onReduce);

  /* ---------- Старт ---------- */
  if (still) {
    showStill();
  } else {
    renderTime(video.currentTime);
    placeRings();
    if (!video.paused) { if (rec) rec.dataset.state = 'playing'; setLive(true); schedule(); }
    sync();
  }
})();
