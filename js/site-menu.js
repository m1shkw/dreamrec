/* Меню разделов в хедере (бургер, Figma: Header / Actions / Menu).
   Одно состояние на всё: open + source ('hover' | 'click' | 'key').
   - Мышь (pointerType mouse/pen): наведение на бургер открывает меню ('hover'). Уход курсора из бургера
     и панели закрывает его через 180 мс; возвращение в эти 180 мс закрытие отменяет. Промежуток 12 px между
     хедером и панелью накрыт невидимым «мостиком» (css/hero.css, .site-menu::before).
   - Нажатие на бургер: закрытое меню открывается и остаётся открытым до выбора раздела, Esc, клика вне
     или повторного нажатия ('click'). Если меню только что открылось наведением (< 400 мс), нажатие
     не закрывает его, а закрепляет — без мигания. После закрытия нажатием наведение не откроет меню снова,
     пока курсор не уйдёт с бургера.
   - Сенсорные экраны: только нажатие, наведение не учитывается.
   - Клавиатура: Enter и пробел (у <button>) открывают меню и переводят фокус на первый раздел ('key');
     Esc закрывает и возвращает фокус на бургер; уход фокуса из панели закрывает её.
   Переход к разделу выполняет js/pending-links.js (плавная прокрутка с учётом хедера 68 px). */
(function () {
  'use strict';
  var toggle = document.querySelector('[data-menu-toggle]');
  var panel = document.querySelector('[data-menu]');
  if (!toggle || !panel) return;

  var CLOSE_DELAY = 180;     // мс — задержка закрытия после ухода курсора
  var PIN_WINDOW = 400;      // мс — нажатие сразу после открытия наведением закрепляет меню

  var open = false, source = null, openedAt = 0;
  var closeTimer = 0, suppressHover = false;

  // порядок появления пунктов
  Array.prototype.forEach.call(panel.querySelectorAll('.site-menu__list > li'), function (li, i) {
    li.style.setProperty('--i', i);
  });

  function isMouse(e) { return e.pointerType === 'mouse' || e.pointerType === 'pen'; }
  function cancelClose() { if (closeTimer) { clearTimeout(closeTimer); closeTimer = 0; } }

  function setOpen(next, from) {
    cancelClose();
    if (next === open) { if (next) source = from; return; }
    open = next;
    source = next ? from : null;
    openedAt = next ? performance.now() : 0;
    panel.classList.toggle('is-open', next);
    toggle.setAttribute('aria-expanded', String(next));
    toggle.setAttribute('aria-label', next ? 'Закрыть меню разделов' : 'Открыть меню разделов');
  }

  function closeMenu(returnFocus) {
    if (!open) return;
    var focusInside = panel.contains(document.activeElement);
    setOpen(false);
    if (returnFocus || focusInside) toggle.focus({ preventScroll: true });
  }

  function scheduleClose() {
    cancelClose();
    closeTimer = setTimeout(function () { closeTimer = 0; if (source === 'hover') closeMenu(false); }, CLOSE_DELAY);
  }

  /* ---------- Наведение (только мышь) ---------- */
  function onEnter(e) {
    if (!isMouse(e)) return;
    cancelClose();
    if (!open && !suppressHover && e.currentTarget === toggle) setOpen(true, 'hover');
  }
  function onLeave(e) {
    if (!isMouse(e)) return;
    if (e.currentTarget === toggle) suppressHover = false;
    if (open && source === 'hover') scheduleClose();
  }
  toggle.addEventListener('pointerenter', onEnter);
  toggle.addEventListener('pointerleave', onLeave);
  panel.addEventListener('pointerenter', onEnter);
  panel.addEventListener('pointerleave', onLeave);

  /* ---------- Нажатие и клавиатура ---------- */
  toggle.addEventListener('click', function (e) {
    var byKeyboard = e.detail === 0;                    // Enter / пробел на <button>
    if (!open) {
      setOpen(true, byKeyboard ? 'key' : 'click');
      if (byKeyboard) {
        var first = panel.querySelector('a');
        if (first) first.focus({ preventScroll: true });
      }
      return;
    }
    if (!byKeyboard && source === 'hover' && performance.now() - openedAt < PIN_WINDOW) {
      setOpen(true, 'click');                            // закрепить, а не закрыть
      return;
    }
    setOpen(false);
    if (!byKeyboard) suppressHover = true;               // не открывать снова, пока курсор на бургере
  });

  // выбор раздела: панель закрывается, переход выполняет pending-links.js
  panel.addEventListener('click', function (e) {
    if (e.target.closest('a')) setOpen(false);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && open) { e.preventDefault(); closeMenu(true); }
  });

  document.addEventListener('pointerdown', function (e) {
    if (open && !panel.contains(e.target) && !toggle.contains(e.target)) setOpen(false);
  });

  // фокус ушёл из меню клавиатурой (Tab за последний раздел) — панель закрывается
  panel.addEventListener('focusout', function (e) {
    var next = e.relatedTarget;
    if (open && next && !panel.contains(next) && next !== toggle) setOpen(false);
  });
})();
