/* Постоянный хедер (по мотивам Vaonis Atlas).
   1. Тема — по секции под хедером: data-header-theme="dark" | "light".
      Берётся последняя по порядку секция, верх которой прошёл контрольную линию
      (светлая поверхность лежит поверх закреплённого первого экрана).
   2. .is-away — под хедером уже не первый экран: REC скрывается целиком
      (место в раскладке остаётся, логотип и ссылки не сдвигаются), хедер становится компактным.
   Хедер всегда виден: закреплён у верхней границы окна при любом направлении и скорости прокрутки
   (прежнее скрытие при прокрутке вниз отключено). Переход по якорям учитывает его высоту
   (scroll-padding-top в css/hero.css). */
(function () {
  'use strict';
  var header = document.querySelector('.site-header');
  var hero = document.querySelector('.hero');
  var sections = Array.prototype.slice.call(document.querySelectorAll('[data-header-theme]'));
  if (!header || !sections.length) return;

  var LINE = 40;          // px от верха окна — контрольная линия

  var theme = '', away = null;
  var ticking = false;

  function update() {
    ticking = false;

    // 1–2. Тема и «вне первого экрана»
    var best = null;
    for (var i = 0; i < sections.length; i++) {
      var r = sections[i].getBoundingClientRect();
      if (r.top <= LINE && r.bottom > LINE) best = sections[i];
    }
    // полноэкранный слой (плеер записи, js/dream-open.js) может задать тему поверх секций
    var forced = document.documentElement.getAttribute('data-header-force');
    var t = forced || (best ? best.getAttribute('data-header-theme') : 'dark');
    if (t !== theme) { theme = t; header.setAttribute('data-theme', t); }
    var isAway = !!best && best !== hero;
    if (isAway !== away) {
      away = isAway;
      header.classList.toggle('is-away', away);
      header.classList.toggle('is-compact', away);
    }
  }

  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  document.addEventListener('header:refresh', onScroll);
  update();
})();
