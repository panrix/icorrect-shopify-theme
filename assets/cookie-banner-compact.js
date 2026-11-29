/*
  cookie-banner-compact.js (GRO-3)
  Shopify draws the cookie banner and its preferences dialog. The theme cannot
  change their wording in Liquid, so this file does two small jobs:

  1. Shortens the visible banner sentence and the "Manage preferences" label
     on every Shopify Customer Privacy banner, including a remounted banner
     or a second dialog (.shopify-pc__banner__dialog-2).
     The meaning is kept (analytics, ads and personalisation only if accepted),
     the Privacy Policy link is kept, and the full label stays on the button
     for screen readers.
  2. Makes sure the optional boxes in the preferences dialog start unticked
     while the banner is still showing (the visitor has not chosen yet). It
     never touches a box the visitor ticked themselves, and never runs once
     the banner has gone, so a saved choice is never overwritten.

  It does not read, set or change any consent value, and it does not decide
  which tags load. It never calls any Customer
  Privacy write API. Analytics gating is a separate decision (see the PR notes).
*/
(function () {
  'use strict';

  var BANNER_SEL = '#shopify-pc__banner, .shopify-pc__banner__dialog, .shopify-pc__banner__dialog-2';
  var SHORT_TEXT = 'We use cookies for analytics, ads and personalisation, only if you accept. ';
  var MANAGE_SHORT = 'Manage';
  var MANAGE_FULL = 'Manage cookie preferences';
  var OPTIONAL_IDS = [
    'shopify-pc__prefs__preferences-input',
    'shopify-pc__prefs__marketing-input',
    'shopify-pc__prefs__analytics-input'
  ];

  function isPrefsNode(el) {
    if (!el) return false;
    var id = el.id || '';
    var cls = typeof el.className === 'string' ? el.className : String(el.className || '');
    return id.indexOf('prefs') !== -1 || cls.indexOf('prefs') !== -1;
  }

  function bannerRoots() {
    var list = document.querySelectorAll(BANNER_SEL);
    var out = [];
    var seen = [];
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (!el || isPrefsNode(el)) continue;
      if (seen.indexOf(el) !== -1) continue;
      seen.push(el);
      out.push(el);
    }
    return out;
  }

  function firstIn(banner, selectors) {
    for (var i = 0; i < selectors.length; i++) {
      var found = banner.querySelector(selectors[i]);
      if (found) return found;
    }
    return null;
  }

  function shortenOne(banner) {
    if (!banner || banner.getAttribute('data-ic-compact') === '1') return;

    var p = firstIn(banner, ['.shopify-pc__banner__body p', '.shopify-pc__banner__body-text p', 'p']);
    var link = firstIn(banner, [
      '#shopify-pc__banner__body-policy-link',
      '[id$="body-policy-link"]',
      'a[href*="privacy"]',
      'a[href*="Privacy"]'
    ]);
    var manage = firstIn(banner, [
      '#shopify-pc__banner__btn-manage-prefs',
      '[id$="btn-manage-prefs"]',
      '.shopify-pc__banner__btn-manage-prefs'
    ]);
    // Wait until Shopify has drawn all the parts, so a half drawn banner is never marked done.
    if (!p || !link || !manage) return;

    p.textContent = '';
    p.appendChild(document.createTextNode(SHORT_TEXT));
    p.appendChild(link);

    var label = manage.querySelector('span');
    if (label) label.textContent = MANAGE_SHORT; else manage.textContent = MANAGE_SHORT;
    manage.setAttribute('aria-label', MANAGE_FULL);

    banner.setAttribute('data-ic-compact', '1');
  }

  function shortenBanner() {
    var roots = bannerRoots();
    for (var i = 0; i < roots.length; i++) shortenOne(roots[i]);
  }

  // The banner is only on screen while the visitor has not chosen. Once they choose,
  // Shopify removes it, so a visible banner means "no choice yet".
  function consentNotAnswered() {
    var roots = bannerRoots();
    for (var i = 0; i < roots.length; i++) {
      var banner = roots[i];
      var cs = window.getComputedStyle ? window.getComputedStyle(banner) : null;
      if (cs && cs.display !== 'none' && cs.visibility !== 'hidden') return true;
    }
    return false;
  }

  function untickOptionalBoxes() {
    if (!consentNotAnswered()) return;
    for (var i = 0; i < OPTIONAL_IDS.length; i++) {
      var box = document.getElementById(OPTIONAL_IDS[i]);
      if (box && box.checked && box.getAttribute('data-ic-user-set') !== '1') box.checked = false;
    }
  }

  // If the visitor ticks a box themselves, never undo it.
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t && t.id && OPTIONAL_IDS.indexOf(t.id) !== -1) t.setAttribute('data-ic-user-set', '1');
  }, true);

  function run() {
    shortenBanner();
    if (document.getElementById('shopify-pc__prefs__dialog') || document.querySelector('.shopify-pc__prefs__dialog')) {
      untickOptionalBoxes();
    }
  }

  var scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    var raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
    raf(function () { scheduled = false; run(); });
  }

  function start() {
    run();
    if (typeof MutationObserver === 'function' && document.body) {
      new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
})();
