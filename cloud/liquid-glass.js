/* YUFA Finance — Liquid Glass UI/UX Pro Max micro-interactions (v1.4.27).
   Tema saja: ripple/shine tombol, indikator dock meluncur, stagger kartu,
   floating-label login, shake saat error auth. Tanpa logika data/auth. */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  var reduced = typeof window !== 'undefined' && window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* --- Ripple + shine di titik sentuh (pratinjau) --- */
  if (!reduced) {
    document.addEventListener('pointerdown', function (event) {
      var el = event.target && event.target.closest
        ? event.target.closest('button, a[role="button"], .yufa-menu-tile')
        : null;
      if (!el || el.disabled) return;
      if (el.classList.contains('yufa-btn-primary') ||
          el.classList.contains('yufa-auth-google') ||
          (el.parentElement && el.parentElement.classList.contains('yufa-auth-form'))) {
        el.classList.remove('yufa-shining');
        void el.offsetWidth;
        el.classList.add('yufa-shining');
      }
      var style = window.getComputedStyle(el);
      if (style.position === 'static') el.style.position = 'relative';
      if (style.overflow !== 'hidden') el.style.overflow = 'hidden';
      var rect = el.getBoundingClientRect();
      var size = Math.max(rect.width, rect.height) * 2.1;
      var ripple = document.createElement('span');
      ripple.className = 'yufa-ripple';
      ripple.setAttribute('aria-hidden', 'true');
      ripple.style.width = size + 'px';
      ripple.style.height = size + 'px';
      ripple.style.left = (event.clientX - rect.left) + 'px';
      ripple.style.top = (event.clientY - rect.top) + 'px';
      el.appendChild(ripple);
      window.setTimeout(function () { ripple.remove(); }, 600);
    }, { passive: true });
  }

  /* --- Indikator dock meluncur mengikuti tab aktif --- */
  function setupDock() {
    var nav = document.querySelector('.yufa-nav-bar');
    if (!nav || nav.querySelector('.yufa-dock-ind')) return;
    var track = nav.querySelector(':scope > div') || nav;
    var indicator = document.createElement('span');
    indicator.className = 'yufa-dock-ind';
    indicator.setAttribute('aria-hidden', 'true');
    track.insertBefore(indicator, track.firstChild);
    function move() {
      var active = nav.querySelector('[data-nav-page].text-yufa-emerald') ||
        nav.querySelector('[data-nav-page][aria-current="page"]');
      nav.querySelectorAll('[data-nav-page]').forEach(function (button) {
        if (button === active) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
      });
      if (!active) { indicator.style.opacity = '0'; return; }
      indicator.style.width = active.offsetWidth + 'px';
      indicator.style.transform = 'translateX(' + active.offsetLeft + 'px)';
      indicator.style.opacity = '1';
    }
    move();
    window.addEventListener('resize', move, { passive: true });
    new MutationObserver(move).observe(nav, {
      attributes: true, attributeFilter: ['class'], subtree: true
    });
  }

  /* --- Floating label: placeholder kosong agar :placeholder-shown bekerja --- */
  function prepareAuthFields() {
    document.querySelectorAll('.yufa-auth-panel .yufa-auth-field input')
      .forEach(function (input) {
        if (!input.getAttribute('placeholder')) input.setAttribute('placeholder', ' ');
      });
    document.querySelectorAll('.yufa-auth-panel .yufa-auth-status')
      .forEach(function (status) {
        if (status.dataset.yufaShakeBound) return;
        status.dataset.yufaShakeBound = '1';
        new MutationObserver(function () {
          if (status.getAttribute('data-state') !== 'error' || !status.textContent) return;
          var panel = status.closest('.yufa-auth-panel');
          if (!panel || reduced) return;
          panel.classList.remove('yufa-shake');
          void panel.offsetWidth;
          panel.classList.add('yufa-shake');
        }).observe(status, { attributes: true, childList: true, characterData: true, subtree: true });
      });
  }

  /* --- Stagger kartu/tile masuk (40ms, dibatasi 10) --- */
  function enter() {
    if (reduced) return;
    var cards = document.querySelectorAll(
      '.yufa-dashboard-hero, .yufa-dashboard-card, .yufa-menu-tile, .yufa-auth-panel');
    var count = 0;
    cards.forEach(function (card) {
      if (card.classList.contains('yufa-glass-enter')) return;
      card.style.setProperty('--yufa-glass-delay', Math.min(count, 10) * 40 + 'ms');
      card.classList.add('yufa-glass-enter');
      count += 1;
    });
  }

  function init() { setupDock(); prepareAuthFields(); enter(); }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
  var scheduled = false;
  var observer = new MutationObserver(function () {
    if (scheduled) return;
    scheduled = true;
    window.setTimeout(function () {
      scheduled = false;
      setupDock(); prepareAuthFields(); enter();
    }, 120);
  });
  function observe() {
    if (document.body) observer.observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) observe();
  else document.addEventListener('DOMContentLoaded', observe, { once: true });
})();
