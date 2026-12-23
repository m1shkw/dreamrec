/* Последовательное появление элементов при входе в окно (по принципу Vaonis Atlas).
   Версия 22.12.2026 (вечер): прокрутка только запускает появление, само движение идёт по времени.

   Разметка: контейнер [data-seq-scope], внутри элементы [data-seq] — появляются в порядке документа
   (заголовок → пояснение → дополнительные элементы → CTA).

   Когда элемент запускается. Прогресс контейнера p (0…1) считается из положения его верха относительно экрана,
   в долях высоты окна:
     --seq-from  где стоит верх контейнера, когда начинается появление (например 0.9 — верх только вошёл снизу);
     --seq-to    где он стоит, когда запущены все элементы (отрицательные значения работают для закреплённых сцен);
     --seq-dur   доля p на один элемент (по умолчанию 0.35); элемент i запускается, когда p прошёл начало его отрезка.
   data-seq-ref="<селектор предка>" и --seq-ref: 0 — как раньше: считать положение предка (закреплённые сцены).
   --seq-scrub: 1 — закреплённая сцена: элементы стоят на месте, движется только прокрутка; при обратной прокрутке
     элемент уходит, как только p вернулся до начала его отрезка (с запасом 0,02, без дрожания на границе).
   Обычный режим: элемент запускается, когда p дошёл до его отрезка и сам элемент уже вошёл в окно снизу
     (длинные списки раскрываются по мере входа строк, а не все сразу). При обратной прокрутке (с 22.12.2026, ночь)
     элемент проходит появление в обратную сторону — опускается и гаснет, — когда p вернулся до начала его отрезка
     (запас REV = 0,04, без мерцания на границе) или элемент ушёл за нижний край. Порядок ухода — обратный порядку
     появления; при следующем входе появление проигрывается снова.

   Как элемент появляется (css/base.css, [data-seq] и [data-seq-in]): подъём на --seq-shift (48 px на десктопе,
   28 px на телефоне) и прозрачность 0 → 1, длительность 900 мс для движения и 700 мс для прозрачности,
   выразительное замедление в конце (cubic-bezier(0.16, 1, 0.3, 1)). Элементы, запущенные в одном кадре,
   идут с шагом 90 мс (--seq-delay, не больше 360 мс). Переходы CSS перенацеливаются с текущего значения,
   поэтому обратный ход и повторный вход без скачков.

   Элемент получает --seq: 0 или 1 (состояние, для CSS вроде масштаба кадра в 09) и атрибут data-seq-in.
   Невидимый элемент — data-seq-off: в CSS у него pointer-events: none, невидимую кнопку нельзя нажать случайно.
   Из обхода с клавиатуры он не выпадает.
   prefers-reduced-motion: скрипт ничего не делает, элементы видны сразу.
   --seq-off: 1 на контейнере (с 23.12.2026, например 06 на мобильных): контейнер выключен — без класса .is-seq,
     элементы видны сразу, в кадре прокрутки он не обрабатывается. Значение перечитывается при изменении размера.
   Подключение к новой секции: атрибуты в разметке и переменные в CSS, код не меняется. */
(function () {
  'use strict';
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var STAGGER = 90, STAGGER_MAX = 360, REV = 0.04;
  var scopes = Array.prototype.slice.call(document.querySelectorAll('[data-seq-scope]')).map(function (el) {
    var ref = el.getAttribute('data-seq-ref');
    return { el: el, ref: (ref && el.closest(ref)) || el,
             items: Array.prototype.slice.call(el.querySelectorAll('[data-seq]')), from: 0, to: -1, dur: 0.35, on: [], off: false };
  });
  if (!scopes.length) return;

  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function num(cs, name, fb) { var v = parseFloat(cs.getPropertyValue(name)); return isNaN(v) ? fb : v; }

  function measure() {
    scopes.forEach(function (s) {
      var cs = getComputedStyle(s.el);
      s.from = num(cs, '--seq-from', 0.5);
      s.to = num(cs, '--seq-to', -0.5);
      s.dur = Math.min(1, Math.max(0.05, num(cs, '--seq-dur', 0.35)));
      s.useRef = s.ref !== s.el && num(cs, '--seq-ref', 1) !== 0;
      s.scrub = num(cs, '--seq-scrub', 0) === 1;
      var off = num(cs, '--seq-off', 0) === 1;
      if (off !== s.off) { s.off = off; reset(s); }
    });
  }

  function set(it, on, delay) {
    if (on) {
      it.style.setProperty('--seq-delay', delay + 'ms');
      it.style.setProperty('--seq', '1');
      it.setAttribute('data-seq-in', '');
      it.removeAttribute('data-seq-off');
    } else {
      it.style.setProperty('--seq-delay', '0ms');
      it.style.setProperty('--seq', '0');
      it.removeAttribute('data-seq-in');
      it.setAttribute('data-seq-off', '');
    }
  }

  function paint() {
    raf = 0;
    if (reduce.matches) return;
    var vh = window.innerHeight;
    scopes.forEach(function (s) {
      if (s.off) return;
      var rect = (s.useRef ? s.ref : s.el).getBoundingClientRect(), top = rect.top / vh;
      var p = clamp((s.from - top) / (s.from - s.to || 1));
      // после якорного перехода (dreamSeqComplete) контейнер раскрыт полностью, пока остаётся в окне
      if (s.floor) {
        var box = s.el.getBoundingClientRect();
        if (s.floorTop === undefined) s.floorTop = rect.top;
        // граница снимается: раздел ушёл из окна, прокрутка сама дошла до конца диапазона или посетитель
        // повёл страницу вверх от точки приземления (тогда элементы уходят обычным обратным ходом)
        if (box.top > vh || box.bottom < 0 || p >= s.floor || rect.top > s.floorTop + 0.03 * vh) { s.floor = 0; s.floorTop = undefined; }
        else p = Math.max(p, s.floor);
      }
      var n = s.items.length, step = n > 1 ? (1 - s.dur) / (n - 1) : 0, k = 0;
      s.items.forEach(function (it, i) {
        var start = i * step, was = !!s.on[i], on;
        if (s.scrub) on = was ? p > Math.max(0, start - 0.02) : p > start + 0.001;
        else {
          // вход: прогресс контейнера дошёл до элемента и сам элемент уже в окне.
          // Обратная прокрутка (22.12.2026, ночь): элемент уходит тем же движением в обратную сторону, как только
          // прогресс вернулся до начала его отрезка (запас REV — без дрожания на границе), или ушёл за нижний край
          var below = it.getBoundingClientRect().top >= vh;
          on = was ? !below && p > Math.max(0, start - REV) : p > start + 0.001 && !below;
        }
        if (s.last === undefined || on !== was) {
          s.on[i] = on;
          set(it, on, on ? Math.min(STAGGER_MAX, (k++) * STAGGER) : 0);
        }
      });
      s.last = p;
    });
  }

  function reset(s) {
    s.el.classList.toggle('is-seq', !reduce.matches && !s.off);
    s.on = []; s.last = undefined; s.floor = 0; s.floorTop = undefined;
    s.items.forEach(function (it) {
      ['--seq', '--seq-delay'].forEach(function (v) { it.style.removeProperty(v); });
      it.removeAttribute('data-seq-in'); it.removeAttribute('data-seq-off');
    });
  }
  function toggle() {
    scopes.forEach(reset);
    measure(); schedule();
  }

  var raf = 0;
  function schedule() { if (!raf) raf = requestAnimationFrame(paint); }

  /* Якорная навигация (js/pending-links.js): раздел, к которому перешли, должен быть раскрыт сразу, даже если
     точка приземления раньше конца диапазона его появления (например, 06–07 на узких экранах, где диапазон
     рассчитан на заход под сворачивающуюся сцену 05). Все контейнеры внутри раздела получают нижнюю границу
     прогресса 1; она снимается, как только контейнер целиком уходит из окна, дальше — обычное поведение. */
  window.dreamSeqComplete = function (root) {
    scopes.forEach(function (s) { if (root === s.el || root.contains(s.el)) { s.floor = 1; s.floorTop = undefined; } });
    if (!raf) paint();
  };
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', function () { measure(); schedule(); });
  reduce.addEventListener && reduce.addEventListener('change', toggle);
  window.addEventListener('load', function () { measure(); schedule(); });
  toggle();
})();
