/* Автопоказ мобильного приложения в секции 02 (по итогам тестирования 19.12.2026).

   Интерфейс внутри телефона — демонстрация: не реагирует на нажатия (inert), касания показывает индикатор.
   Записи (22.12.2026, от самой свежей): «Рыбы в оранжерее» (главная, 28 ноября), «Море за окном» (27 ноября),
   «У бабушки дома» (26 ноября); кадры — assets/img/dreams (из media/0X.2-job-story.png).
   Сценарий одного цикла (≈ 25 с):
     библиотека 2,2 с → касание «…» у «Рыбы в оранжерее» → меню действий → «Читать описание» →
     подробное описание сна 4 с (видео не запускается) → «Закрыть» → касание «Смотреть запись» →
     плеер, позиция идёт 3,2 с → касание «Библиотека» → список прокручивается вверх ко второй записи →
     касание «…» у «Море за окном» (вторая строка) → меню действий → касание «Скачать» → «Запись скачана» 2 с →
     снова «…» → «Удалить из библиотеки» → «Удалить эту запись?» → «Удалить» → строка «Море за окном» исчезает,
     «Запись удалена», остаются «Рыбы в оранжерее» и «У бабушки дома», счётчик «2 записи» → экран коротко гаснет и возвращается к исходной библиотеке → повтор.
   Шапка меню действий показывает запись, у которой нажали «…» (data-head-* у кнопки).
   Цикл всегда заканчивается полным сбросом, поэтому показ не застревает в промежуточном состоянии.

   Когда идёт:
   - старт, когда телефон виден хотя бы на 35 %; вне окна показ останавливается и сбрасывается к началу,
     при возвращении начинается заново (в том числе при прокрутке назад);
   - на скрытой вкладке — пауза с продолжением;
   - компактная кнопка pause / play (.media-btn) — единственный настоящий элемент управления.
   prefers-reduced-motion: автопоказа нет, неподвижный кадр — библиотека с открытым меню действий
   (видны «Читать описание», «Скачать», «Поделиться», «Удалить из библиотеки»); кнопка pause / play скрыта. */
(function () {
  'use strict';

  var root = document.querySelector('[data-app-demo]');
  if (!root) return;
  var app = root.querySelector('[data-app]');
  var screen = root.querySelector('[data-app-screen]');
  var tap = root.querySelector('[data-app-tap]');
  var toastEl = root.querySelector('[data-app-toast]');
  var countEl = root.querySelector('[data-app-count]');
  var progEl = root.querySelector('[data-app-progress]');
  var posEl = root.querySelector('[data-app-pos]');
  var pauseBtn = document.querySelector('[data-app-pause]');
  var pauseUse = pauseBtn ? pauseBtn.querySelector('use') : null;
  if (!app || !screen) return;

  var reduceMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
  var DUR = 24 * 60 + 18;                 // 24:18
  var POS0 = 4 * 60 + 32;                 // 04:32

  /* ---------- Масштаб интерфейса под экран телефона ----------
     Размер экрана берётся дробным (getBoundingClientRect, а не округлённый clientWidth), масштаб считается
     по обеим сторонам и округляется вверх: интерфейс 390 × 844 всегда накрывает экран целиком,
     лишние доли пикселя срезает скругление экрана. */
  function fit() {
    var r = screen.getBoundingClientRect();
    if (!r.width || !r.height) return;
    var k = Math.max(r.width / 390, r.height / 844);
    app.style.setProperty('--app-scale', (Math.ceil(k * 10000) / 10000).toString());
  }
  if ('ResizeObserver' in window) new ResizeObserver(fit).observe(screen);
  window.addEventListener('resize', fit);
  fit();

  /* ---------- Состояния интерфейса ---------- */
  function el(name) { return app.querySelector('[data-tap="' + name + '"]'); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  var curPos = POS0;
  function setPos(sec) {
    curPos = sec;
    if (posEl) posEl.textContent = pad(Math.floor(sec / 60)) + ':' + pad(Math.floor(sec % 60));
    if (progEl) progEl.style.setProperty('--p', (sec / DUR * 100).toFixed(2) + '%');
  }
  function toast(text) {
    if (!toastEl) return;
    toastEl.textContent = text || '';
    toastEl.classList.toggle('is-on', !!text);
  }
  function reset(instant) {
    if (instant) app.classList.add('is-instant');
    app.dataset.state = 'library';
    app.classList.remove('is-sheet', 'is-confirm', 'is-deleted', 'is-desc', 'is-scrolled');
    head(el('more'));
    if (countEl) countEl.textContent = '3\u00a0записи';
        toast('');
    setPos(POS0);
    clipReset();
    hideTap(true);
    Array.prototype.forEach.call(app.querySelectorAll('.is-hit'), function (n) { n.classList.remove('is-hit'); });
    if (instant) { void app.offsetWidth; app.classList.remove('is-instant'); }
  }

  /* Шапка меню действий — запись, у которой нажали «…» */
  var headImg = app.querySelector('[data-head-img]');
  var headTitle = app.querySelector('[data-head-title]:not([data-tap])');
  var headMeta = app.querySelector('[data-head-meta]:not([data-tap])');
  function head(node) {
    if (!node) return;
    if (headImg && headImg.getAttribute('src') !== node.getAttribute('data-head-thumb')) headImg.setAttribute('src', node.getAttribute('data-head-thumb'));
    if (headTitle) headTitle.textContent = node.getAttribute('data-head-title');
    if (headMeta) headMeta.textContent = node.getAttribute('data-head-meta');
  }
  function openSheet(node) { head(node); app.classList.remove('is-desc', 'is-confirm'); app.classList.add('is-sheet'); }

  /* ---------- Индикатор касания ---------- */
  var tapTimers = [];
  function hideTap(now) {
    tapTimers.forEach(clearTimeout); tapTimers = [];
    if (!tap) return;
    tap.classList.remove('is-on', 'is-press');
    if (now) tap.classList.remove('is-out');
  }
  // координаты в системе интерфейса 390 × 844 (без учёта масштаба)
  function centerOf(node) {
    var a = app.getBoundingClientRect(), r = node.getBoundingClientRect();
    var s = a.width / 390 || 1;
    return { x: (r.left - a.left + r.width / 2) / s, y: (r.top - a.top + r.height / 2) / s };
  }
  // касание: индикатор появляется, через 360 мс «нажимает», затем расходится
  function touch(node, then) {
    if (!tap || !node) { then(); return; }
    var c = centerOf(node);
    tap.style.setProperty('--tx', c.x + 'px');
    tap.style.setProperty('--ty', c.y + 'px');
    tap.classList.remove('is-out', 'is-press');
    void tap.offsetWidth;
    tap.classList.add('is-on');
    tapTimers.push(setTimeout(function () {
      tap.classList.add('is-press');
      if (node.classList.contains('app__item')) node.classList.add('is-hit');
      tapTimers.push(setTimeout(function () {
        tap.classList.remove('is-press');
        tap.classList.add('is-out');
        tap.classList.remove('is-on');
        node.classList.remove('is-hit');
        then();
      }, 140));
    }, 360));
  }

  /* ---------- Фрагмент сна в плеере (23.12.2026) ----------
     Ролик (5 с) идёт синхронно с линией прогресса: запускается в том же кадре, что и плеер, и укладывается во время,
     пока плеер открыт (CLIP_WINDOW = 3,2 с показа + 0,5 с касания «Библиотека»): скорость = длительность / окно,
     от 1 до 1,5 (сейчас ≈ 1,36). Хореография показа не меняется. Обложка остаётся под роликом, ролик проявляется
     по событию playing (если браузер не дал воспроизвести, например в режиме энергосбережения iOS, остаётся обложка).
     Пауза показа — пауза ролика, продолжение — с того же места; сброс показа (уход секции из окна, конец цикла) —
     ролик останавливается и возвращается к началу. Источник загружается при первом запуске показа. */
  var clipBox = app.querySelector('[data-app-video]');
  var clip = app.querySelector('[data-app-clip]');
  var CLIP_WINDOW = 3.7;
  function clipRate() {
    if (!clip || !isFinite(clip.duration) || !clip.duration) return 1;
    return Math.min(1.5, Math.max(1, clip.duration / CLIP_WINDOW));
  }
  function clipLoad() {
    if (!clip || clip.getAttribute('src')) return;
    clip.setAttribute('src', clip.getAttribute('data-src'));
    clip.preload = 'auto';
    clip.load();
  }
  if (clip) {
    clip.addEventListener('loadedmetadata', function () { clip.defaultPlaybackRate = clip.playbackRate = clipRate(); });
    clip.addEventListener('playing', function () { if (clipBox) clipBox.classList.add('is-playing'); });
  }
  function clipPlay(resume) {
    if (!clip) return;
    clipLoad();
    if (!resume) { try { clip.currentTime = 0; } catch (e) { /* ещё нет метаданных */ } }
    clip.playbackRate = clipRate();
    var p = clip.play();
    if (p && p.catch) p.catch(function () {});
  }
  function clipPause() { if (clip) clip.pause(); }
  function clipReset() {
    if (!clip) return;
    clip.pause();
    if (clip.readyState > 0) { try { clip.currentTime = 0; } catch (e) {} }
    if (clipBox) clipBox.classList.remove('is-playing');
  }

  /* ---------- Воспроизведение в плеере ---------- */
  var playRaf = 0, playFrom = 0, playStart = 0;
  function play(on, resume) {
    cancelAnimationFrame(playRaf); playRaf = 0;
    if (!on) { clipPause(); return; }
    if (!resume) clipReset();
    clipPlay(resume);
    playStart = performance.now();
    playFrom = resume ? curPos : POS0;
    (function step(now) {
      setPos(playFrom + (now - playStart) / 1000);
      playRaf = requestAnimationFrame(step);
    })(playStart);
  }

  /* ---------- Сценарий: пары «пауза перед шагом, шаг» ---------- */
  var SCRIPT = [
    [2200, function (next) { touch(el('more-main'), function () { openSheet(el('more-main')); next(); }); }],
    [1100, function (next) { touch(el('desc'), function () { app.classList.add('is-desc'); next(); }); }],
    [4000, function (next) { touch(el('desc-close'), function () { app.classList.remove('is-sheet'); next(); }); }],
    [700,  function (next) { app.classList.remove('is-desc'); touch(el('watch'), function () { app.dataset.state = 'player'; play(true); next(); }); }],
    [3200, function (next) { touch(el('back'), function () { play(false); app.dataset.state = 'library'; next(); }); }],
    [700,  function (next) { app.classList.add('is-scrolled'); next(); }],                  // список прокручивается ко второй записи
    [900,  function (next) { touch(el('more'), function () { openSheet(el('more')); next(); }); }],
    [1300, function (next) { touch(el('download'), function () { app.classList.remove('is-sheet'); toast('Запись скачана на\u00a0телефон'); next(); }); }],
    [2000, function (next) { toast(''); next(); }],
    [500,  function (next) { touch(el('more'), function () { openSheet(el('more')); next(); }); }],
    [900,  function (next) { touch(el('delete'), function () { app.classList.add('is-confirm'); next(); }); }],
    [1300, function (next) { touch(el('confirm'), function () {
      app.classList.remove('is-sheet');
      app.classList.add('is-deleted');
      if (countEl) countEl.textContent = '2\u00a0записи';
      toast('Запись удалена');
      next();
    }); }],
    [2400, function (next) { toast(''); app.classList.add('is-resetting'); next(); }],
    [320,  function (next) { reset(true); app.classList.remove('is-resetting'); next(); }],   // проявляется исходная библиотека
    [600,  function (next) { next(); }]
  ];

  var idx = 0, timer = 0, due = 0, left = 0, running = false, inStep = false;
  var userPaused = false, visible = false, pageVisible = document.visibilityState !== 'hidden';

  function schedule(ms) {
    clearTimeout(timer);
    due = performance.now() + ms;
    timer = setTimeout(fire, ms);
  }
  function fire() {
    timer = 0;
    var step = SCRIPT[idx];
    inStep = true;
    step[1](function () {
      inStep = false;
      idx = (idx + 1) % SCRIPT.length;
      if (running) schedule(SCRIPT[idx][0]);
    });
  }
  function start(fromTop) {
    if (running || reduceMQ.matches) return;
    running = true;
    clipLoad();                                      // ролик плеера — заранее, до его очереди в сценарии
    if (playRaf === 0 && app.dataset.state === 'player') play(true, true);
    if (!inStep) schedule(left || SCRIPT[idx][0]);
  }
  function stop() {
    if (!running) return;
    running = false;
    left = timer ? Math.max(0, due - performance.now()) : 0;
    clearTimeout(timer); timer = 0;
    if (playRaf) { cancelAnimationFrame(playRaf); playRaf = 0; }   // позиция в плеере остаётся там, где остановилась
    clipPause();
  }
  function update() {
    var go = visible && pageVisible && !userPaused && !reduceMQ.matches;
    if (go) start(false); else stop();
  }

  /* Вне окна — стоп и сброс к началу; при возвращении — с начала */
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      var v = entries[0].isIntersecting && entries[0].intersectionRatio >= 0.35;
      if (v === visible) return;
      visible = v;
      if (!v) {
        stop(); hideTap(true); play(false);
        idx = 0; left = 0; inStep = false; reset(true); app.classList.remove('is-resetting');
      }
      update();
    }, { threshold: [0, 0.35, 0.6] }).observe(screen);
  } else { visible = true; }

  document.addEventListener('visibilitychange', function () {
    pageVisible = document.visibilityState !== 'hidden';
    update();
  });

  /* Пауза — настоящая кнопка лендинга. Иконка показывает действие, которое выполнит нажатие:
     пока показ идёт — «пауза», после паузы — «продолжить». Состояние задаёт только userPaused:
     уход секции из окна и возвращение показа к началу кнопку не переключают. */
  function syncButton() {
    if (!pauseBtn) return;
    pauseBtn.setAttribute('aria-label', userPaused ? 'Продолжить демонстрацию' : 'Поставить демонстрацию на паузу');
    if (pauseUse) pauseUse.setAttribute('href', userPaused ? '#i-play' : '#i-pause');
    pauseBtn.hidden = reduceMQ.matches;              // без автопоказа управлять нечем
  }
  if (pauseBtn) {
    pauseBtn.addEventListener('click', function () {
      userPaused = !userPaused;
      syncButton();
      update();
    });
  }

  /* Уменьшение движения: неподвижный кадр — меню действий над библиотекой */
  function applyReduced() {
    if (reduceMQ.matches) {
      stop(); hideTap(true); play(false); reset(true);
      app.classList.add('is-instant', 'is-sheet');
    } else {
      reset(true);
      idx = 0; left = 0;
      update();
    }
  }
  if (reduceMQ.addEventListener) reduceMQ.addEventListener('change', function () { applyReduced(); syncButton(); });
  syncButton();
  reset(true);
  if (reduceMQ.matches) applyReduced();
})();
