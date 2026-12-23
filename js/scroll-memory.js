/* Позиция страницы при перезагрузке (23.12.2026).
   Сохраняет, где находится посетитель: раздел (main > section), смещение внутри него в px и абсолютную
   прокрутку — в sessionStorage этой вкладки (ключ dreamrec:pos:<путь>), плюс активную историю в Job Stories.
   При перезагрузке встроенный скрипт в <head> прячет страницу (html.is-restoring) и передаёт сюда сохранённое.
   Когда раскладка готова (load, шрифты, два кадра — закреплённые сцены уже померены), страница без анимации
   встаёт в то же место: при том же размере окна — на ту же прокрутку, при другом — в тот же раздел на то же смещение; сцены с пошаговой анимацией считают этап из положения прокрутки
   сами. Через два кадра положение уточняется (секции могли досчитать высоты), затем страница показывается.
   Видимого пролистывания от первого экрана нет. Если загрузка затянулась, страница показывается не позже чем
   через 4 с. Первое посещение и переход по ссылке с #якорем (не перезагрузка) обрабатываются как раньше
   (js/pending-links.js): страница открывается сверху или у якоря. При перезагрузке адреса с якорем сохранённое
   место важнее, якорь возвращается в адрес после восстановления. */
(function () {
  'use strict';
  var KEY = 'dreamrec:pos:' + location.pathname;
  var html = document.documentElement;
  var sections = Array.prototype.slice.call(document.querySelectorAll('main > section'));
  var restoring = !!window.__dreamRestore;

  function absTop(el) { return el.getBoundingClientRect().top + window.scrollY; }

  function snapshot() {
    var y = window.scrollY, cur = null;
    // раздел — последний, чей верх уже у верха окна или выше (секции заходят друг под друга, берётся верхняя по порядку)
    sections.forEach(function (s) { if (s.getBoundingClientRect().top <= 1) cur = s; });
    var o = { y: Math.round(y), w: window.innerWidth, h: window.innerHeight, t: Date.now() };
    if (cur) { o.id = cur.id || ''; o.cls = cur.className.split(' ')[0]; o.off = Math.round(-cur.getBoundingClientRect().top); }
    var lib = document.querySelector('[data-library]');
    if (lib && lib.dreamCarousel) o.lib = lib.dreamCarousel.get();
    return o;
  }
  function save() {
    if (restoring) return;
    try { sessionStorage.setItem(KEY, JSON.stringify(snapshot())); } catch (e) {}
  }
  var saveTimer = 0;
  window.addEventListener('scroll', function () {
    if (saveTimer) return;
    saveTimer = setTimeout(function () { saveTimer = 0; save(); }, 250);
  }, { passive: true });
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') save(); });
  // активная история меняется без вертикальной прокрутки
  var libVp = document.querySelector('[data-library-viewport]');
  if (libVp) libVp.addEventListener('scroll', function () { clearTimeout(saveTimer); saveTimer = setTimeout(function () { saveTimer = 0; save(); }, 250); }, { passive: true });

  if (!restoring) return;
  var st = window.__dreamRestore;

  function targetY() {
    var max = document.documentElement.scrollHeight - window.innerHeight;
    // то же окно — та же раскладка: абсолютная прокрутка точнее (у закреплённых и «накрываемых» разделов верх
    // в окне не совпадает с их местом в документе). Окно другого размера — раздел и смещение внутри него.
    if (st.w === window.innerWidth && st.h === window.innerHeight) return Math.max(0, Math.min(max, st.y));
    var sec = null;
    if (st.id) sec = document.getElementById(st.id);
    if (!sec && st.cls) sec = document.querySelector('main > section.' + st.cls);
    var y = sec ? absTop(sec) + (st.off || 0) : st.y;
    return Math.max(0, Math.min(max, y));
  }
  function jump(y) { window.scrollTo({ top: y, left: 0, behavior: 'instant' }); }
  function reveal() {
    if (!restoring) return;
    restoring = false;
    html.classList.add('is-restored');
    html.classList.remove('is-restoring');
    setTimeout(function () { html.classList.remove('is-restored'); }, 400);
    if (window.__dreamRestoreHash) history.replaceState(null, '', window.__dreamRestoreHash);   // якорь — обратно в адрес
    save();
  }
  function frames(n, fn) { if (n <= 0) fn(); else requestAnimationFrame(function () { frames(n - 1, fn); }); }

  function restore() {
    frames(2, function () {
      jump(targetY());
      var lib = document.querySelector('[data-library]');
      if (st.lib && lib && lib.dreamCarousel) lib.dreamCarousel.set(st.lib);
      // сцены пересчитали раскладку по новому положению — уточнить и показать
      frames(3, function () {
        var y = targetY();
        if (Math.abs(window.scrollY - y) > 1) jump(y);
        frames(2, reveal);
      });
    });
  }
  var ready = function () {
    var fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
    fonts.then(restore, restore);
  };
  if (document.readyState === 'complete') ready(); else window.addEventListener('load', ready, { once: true });
  setTimeout(reveal, 4000);
})();
