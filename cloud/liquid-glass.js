/* YUFA Finance — Liquid Glass entrance stagger (tema saja, tanpa logika data). */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  var reduced = typeof window !== 'undefined' && window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) return;
  function enter() {
    var cards = document.querySelectorAll(
      '.yufa-dashboard-card, .yufa-menu-tile, .yufa-auth-panel');
    var count = 0;
    cards.forEach(function (card) {
      if (card.classList.contains('yufa-glass-enter')) return;
      card.style.setProperty('--yufa-glass-delay', Math.min(count, 8) * 45 + 'ms');
      card.classList.add('yufa-glass-enter');
      count += 1;
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', enter, { once: true });
  } else {
    enter();
  }
  // Kartu yang dirender ulang aplikasi ikut masuk halus, dibatasi agar ringan di HP.
  var scheduled = false;
  var observer = new MutationObserver(function () {
    if (scheduled) return;
    scheduled = true;
    window.setTimeout(function () { scheduled = false; enter(); }, 120);
  });
  function observe() {
    if (document.body) observer.observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) observe();
  else document.addEventListener('DOMContentLoaded', observe, { once: true });
})();
