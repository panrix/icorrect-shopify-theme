/**
 * PostHog CRO instrumentation (ICO-212):
 *  - section_viewed (IntersectionObserver, requires isIntersecting && intersectionRatio >= 0.35, once per section)
 *  - cro_cta_clicked (delegated click tracking with strict allowlisted/redacted labels & paths)
 *  - template_variant & allowlisted AI/UTM attribution via posthog.register_once + cro_page_context
 *
 * Loaded as a deferred static asset and wrapped in try/catch so it has zero LCP impact,
 * never captures PII, and never interferes with quote-wizard events.
 */
(function () {
  'use strict';

  var SAFE_TOKEN_RE = /^[a-zA-Z0-9._-]{1,64}$/;
  var SAFE_ID_RE = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;
  var SAFE_SEGMENT_RE = /^[a-zA-Z0-9._-]+$/;
  var SAFE_LABEL_RE = /^[a-zA-Z0-9\s._&/+'-]{1,48}$/;
  var SAFE_MODEL_RE = /^[a-zA-Z0-9\s"'.\/+-]{1,48}$/;

  var EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
  var UK_POSTCODE_RE = /(?:^|[^A-Z0-9])[A-Z]{1,2}\d[A-Z\d]?[\s._-]*\d[A-Z]{2}(?:$|[^A-Z0-9])/i;
  var PHONE_RE = /(?:\+44[\s.-]?(?:\(0\)[\s.-]?)?|0)(?:7\d{3}|[1238]\d{1,3})[\s.-]?\d{3,4}[\s.-]?\d{3,4}/;

  var AI_REFERRER_MAP = [
    ['chatgpt.com', 'chatgpt.com'],
    ['chat.openai.com', 'chatgpt.com'],
    ['perplexity.ai', 'perplexity.ai'],
    ['claude.ai', 'claude.ai'],
    ['gemini.google.com', 'gemini.google.com']
  ];

  var CTA_LABEL_ALLOWLIST = {
    'get a quote': 'get_a_quote',
    'get your quote': 'get_your_quote',
    'get my quote': 'get_my_quote',
    'get an instant quote': 'get_instant_quote',
    'get instant quote': 'get_instant_quote',
    'start your quote': 'start_your_quote',
    'start quote': 'start_quote',
    'instant quote': 'instant_quote',
    'book a repair': 'book_repair',
    'book repair': 'book_repair',
    'book now': 'book_now',
    'book a diagnostic': 'book_diagnostic',
    'book diagnostic': 'book_diagnostic',
    'check prices': 'check_prices',
    'see prices': 'see_prices',
    'view prices': 'view_prices',
    'view repair prices': 'view_repair_prices',
    'starting prices': 'starting_prices',
    'see starting prices': 'starting_prices',
    'how it works': 'how_it_works',
    'check model': 'check_model',
    'find my model': 'find_my_model',
    'open in quote tool': 'open_in_quote_tool',
    'read all reviews on google': 'read_google_reviews',
    'see all reviews': 'see_all_reviews',
    'compare repairs': 'compare_repairs',
    'whatsapp us': 'whatsapp_link',
    'call us': 'phone_link',
    'contact us': 'contact_us'
  };

  var CTA_TYPE_FALLBACK_LABEL = {
    phone: 'phone_link',
    whatsapp: 'whatsapp_link',
    wizard_help: 'model_help',
    price_chip: 'price_chip',
    quote_jump: 'quote_jump_cta',
    primary: 'primary_cta',
    secondary: 'secondary_cta',
    cta: 'cta_button'
  };

  var CTA_SELECTOR = [
    '.btn-dark',
    '.btn-ghost',
    '.icp-btn-dark',
    '.icp-btn-ghost',
    '.icp-btn-white',
    '.price-chip',
    '.wizard-intro-help',
    'a[href="#quote-section"]',
    'a[href*="#quote-section"]',
    'a[href^="tel:"]',
    'a[href*="wa.me"]',
    'a[href*="whatsapp.com"]'
  ].join(', ');

  var SECTION_SELECTOR = [
    '.ico11-shopify section[id]',
    '.icp-page section[id]',
    '.ic-repair-section[id]',
    '.ic-repair-section section[id]',
    '#quote-section',
    '#starting-prices',
    '#process-strip',
    '#compare',
    '#workshop',
    '#faqs',
    '#prices-by-model',
    '#bench-cases',
    '#closing-cta',
    '#google-reviews',
    '#common-faults',
    '#identify',
    '#prices'
  ].join(', ');

  function safeDecodeUri(raw) {
    var val = String(raw || '');
    for (var i = 0; i < 2; i += 1) {
      try {
        var next = decodeURIComponent(val);
        if (next === val) break;
        val = next;
      } catch (e) {
        break;
      }
    }
    return val;
  }

  function countDigits(str) {
    var matches = String(str || '').match(/\d/g);
    return matches ? matches.length : 0;
  }

  function containsPii(str) {
    var s = String(str || '');
    if (!s) return false;
    if (s.indexOf('@') !== -1) return true;
    if (EMAIL_RE.test(s)) return true;
    if (UK_POSTCODE_RE.test(s)) return true;
    if (PHONE_RE.test(s)) return true;
    return false;
  }

  function sanitiseToken(raw) {
    var decoded = safeDecodeUri(raw).trim();
    if (!decoded || decoded.length > 64) return '';
    if (containsPii(decoded) || countDigits(decoded) >= 6) return '';
    if (!SAFE_TOKEN_RE.test(decoded)) return '';
    return decoded;
  }

  function readTemplateMeta() {
    var name = '';
    var suffix = '';
    try {
      var scriptEl = document.currentScript ||
        document.querySelector('script[src*="posthog-cro-events.js"]');
      if (scriptEl) {
        name = sanitiseToken(scriptEl.getAttribute('data-template-name') || '');
        suffix = sanitiseToken(scriptEl.getAttribute('data-template-suffix') || '');
      }
    } catch (e) {}
    return {
      name: name,
      suffix: suffix,
      full: suffix ? (name + '.' + suffix) : name
    };
  }

  var TEMPLATE_META = readTemplateMeta();
  var SHOPIFY_TEMPLATE = TEMPLATE_META.full;
  var SHOPIFY_TEMPLATE_NAME = TEMPLATE_META.name;

  var pendingEvents = [];
  var pendingRegisters = [];
  var flushTimer = null;
  var flushAttempts = 0;

  function isPostHogReady() {
    try {
      return !!(
        window.posthog &&
        window.posthog.__loaded &&
        typeof window.posthog.capture === 'function'
      );
    } catch (e) {
      return false;
    }
  }

  function flushQueue() {
    try {
      if (!isPostHogReady()) {
        if (flushAttempts < 50) {
          flushAttempts += 1;
          flushTimer = setTimeout(flushQueue, 250);
        }
        return;
      }
      flushTimer = null;

      while (pendingRegisters.length > 0) {
        var reg = pendingRegisters.shift();
        if (reg.once && typeof window.posthog.register_once === 'function') {
          window.posthog.register_once(reg.props);
        } else if (!reg.once && typeof window.posthog.register === 'function') {
          window.posthog.register(reg.props);
        }
      }

      while (pendingEvents.length > 0) {
        var ev = pendingEvents.shift();
        window.posthog.capture(ev.name, ev.props);
      }
    } catch (e) {}
  }

  function scheduleFlush() {
    if (flushTimer !== null) return;
    flushTimer = setTimeout(flushQueue, 200);
  }

  function safeRegister(props, once) {
    try {
      if (!props || typeof props !== 'object') return;
      var keys = Object.keys(props);
      if (keys.length === 0) return;
      if (isPostHogReady()) {
        if (once && typeof window.posthog.register_once === 'function') {
          window.posthog.register_once(props);
          return;
        }
        if (!once && typeof window.posthog.register === 'function') {
          window.posthog.register(props);
          return;
        }
      }
      if (pendingRegisters.length < 20) {
        pendingRegisters.push({ props: props, once: !!once });
      }
      scheduleFlush();
    } catch (e) {}
  }

  function safeCapture(eventName, props) {
    try {
      if (!eventName) return;
      if (isPostHogReady()) {
        window.posthog.capture(eventName, props || {});
        return;
      }
      if (pendingEvents.length < 50) {
        pendingEvents.push({ name: eventName, props: props || {} });
      }
      scheduleFlush();
    } catch (e) {}
  }

  function getViewportInfo() {
    var w = window.innerWidth || document.documentElement.clientWidth || 0;
    var h = window.innerHeight || document.documentElement.clientHeight || 0;
    var bucket = w < 768 ? 'mobile' : (w < 1024 ? 'tablet' : 'desktop');
    return {
      viewport: w + 'x' + h,
      bucket: bucket
    };
  }

  function detectTemplateVariant() {
    try {
      if (document.querySelector('.ico11-shopify')) return 'ico-11';
      if (document.querySelector('.icp-page')) return 'macbook-pillar';
      if (document.querySelector('.ic-repair-section')) return 'ic-repair';
      if (SHOPIFY_TEMPLATE_NAME === 'index') return 'homepage';
      if (SHOPIFY_TEMPLATE_NAME === 'product') return 'product-legacy';
      if (SHOPIFY_TEMPLATE_NAME === 'collection') return 'collection-legacy';
      return 'legacy';
    } catch (e) {
      return 'legacy';
    }
  }

  function detectAiReferrer() {
    try {
      var ref = document.referrer || '';
      if (!ref) return null;
      var host = new URL(ref).hostname.toLowerCase();
      for (var i = 0; i < AI_REFERRER_MAP.length; i += 1) {
        var needle = AI_REFERRER_MAP[i][0];
        if (host === needle || host.slice(-(needle.length + 1)) === '.' + needle) {
          return AI_REFERRER_MAP[i][1];
        }
      }
    } catch (e) {}
    return null;
  }

  function sanitiseUtmValue(rawVal) {
    if (rawVal === null || rawVal === undefined) return null;
    var decoded = safeDecodeUri(String(rawVal)).trim();
    if (!decoded || decoded.length > 64) return null;
    if (containsPii(decoded) || countDigits(decoded) >= 6) return null;
    if (!SAFE_TOKEN_RE.test(decoded)) return null;
    return decoded;
  }

  function readUtmParams() {
    var out = {};
    try {
      var params = new URLSearchParams(window.location.search || '');
      ['utm_source', 'utm_medium', 'utm_campaign'].forEach(function (key) {
        var safeVal = sanitiseUtmValue(params.get(key));
        if (safeVal) out[key] = safeVal;
      });
    } catch (e) {}
    return out;
  }

  var SENSITIVE_PATH_PREFIXES = {
    account: true,
    orders: true,
    checkouts: true,
    customers: true
  };

  function sanitisePath(rawPath) {
    var base = String(rawPath || '/').split('?')[0].split('#')[0].trim();
    if (!base) return '/';
    var parts = base.split('/');
    var safeParts = [];
    for (var i = 0; i < parts.length; i += 1) {
      var seg = parts[i];
      if (!seg) continue;
      var decoded = safeDecodeUri(seg).trim();
      if (!decoded) continue;
      if (safeParts.length > 0 && Object.prototype.hasOwnProperty.call(SENSITIVE_PATH_PREFIXES, safeParts[0].toLowerCase())) {
        safeParts.push('[redacted]');
        continue;
      }
      if (containsPii(decoded) || countDigits(decoded) >= 7 || !SAFE_SEGMENT_RE.test(decoded)) {
        safeParts.push('[redacted]');
      } else {
        safeParts.push(decoded.slice(0, 80));
      }
    }
    return ('/' + safeParts.join('/')).slice(0, 160);
  }

  var ALLOWED_FRAGMENTS = {
    'quote-section': true,
    'starting-prices': true,
    'process-strip': true,
    'compare': true,
    'workshop': true,
    'faqs': true,
    'prices-by-model': true,
    'bench-cases': true,
    'closing-cta': true,
    'google-reviews': true,
    'common-faults': true,
    'identify': true,
    'prices': true,
    'warranty': true
  };

  function sanitiseFragment(rawHash) {
    if (!rawHash) return '';
    var h = String(rawHash).replace(/^#/, '');
    var decoded = safeDecodeUri(h).trim().toLowerCase();
    if (!decoded || !Object.prototype.hasOwnProperty.call(ALLOWED_FRAGMENTS, decoded)) {
      return '';
    }
    return '#' + decoded;
  }

  function sanitiseSectionId(rawId) {
    var decoded = safeDecodeUri(String(rawId || '')).trim();
    if (!decoded || containsPii(decoded) || countDigits(decoded) >= 6) return 'page';
    if (!SAFE_ID_RE.test(decoded)) return 'page';
    return decoded;
  }

  function findSectionId(el) {
    try {
      var node = el;
      var fallbackId = '';
      while (node && node !== document.body && node !== document.documentElement) {
        if (node.id && typeof node.id === 'string') {
          var isSemanticSection = node.tagName === 'SECTION' || node.id === 'quote-section';
          if (isSemanticSection && node.id.indexOf('shopify-section-') !== 0) {
            return sanitiseSectionId(node.id);
          }
          if (!fallbackId) fallbackId = node.id;
        }
        node = node.parentElement;
      }
      return sanitiseSectionId(fallbackId || 'page');
    } catch (e) {
      return 'page';
    }
  }

  function classifyCtaType(el, href) {
    var h = (href || '').toLowerCase();
    if (h.indexOf('wa.me') !== -1 || h.indexOf('whatsapp.com') !== -1) return 'whatsapp';
    if (h.indexOf('tel:') === 0) return 'phone';
    if (el.classList && el.classList.contains('price-chip')) return 'price_chip';
    if (el.classList && el.classList.contains('wizard-intro-help')) return 'wizard_help';
    if (h.indexOf('#quote-section') !== -1) return 'quote_jump';
    if (el.classList && (el.classList.contains('btn-dark') || el.classList.contains('icp-btn-dark'))) return 'primary';
    if (el.classList && (el.classList.contains('btn-ghost') || el.classList.contains('icp-btn-ghost'))) return 'secondary';
    return 'cta';
  }

  function sanitiseHref(rawHref) {
    if (!rawHref) return '';
    var trimmed = String(rawHref).trim();
    var lower = trimmed.toLowerCase();
    if (lower.indexOf('tel:') === 0) return 'tel:[redacted]';
    if (lower.indexOf('mailto:') === 0) return 'mailto:[redacted]';
    if (lower.indexOf('wa.me') !== -1 || lower.indexOf('whatsapp.com') !== -1) {
      return 'whatsapp:[redacted]';
    }
    if (trimmed.indexOf('#') === 0) {
      return sanitiseFragment(trimmed);
    }
    try {
      var u = new URL(trimmed, window.location.origin);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      var cleanPath = sanitisePath(u.pathname);
      if (u.origin === window.location.origin) {
        return (cleanPath + sanitiseFragment(u.hash)).slice(0, 160);
      }
      return (u.origin + cleanPath).slice(0, 160);
    } catch (e) {
      return '';
    }
  }

  function extractStaticElementText(el) {
    if (!el) return '';
    var parts = [];
    function walk(node) {
      if (!node) return;
      if (node.nodeType === 3) {
        parts.push(node.nodeValue || '');
        return;
      }
      if (node.nodeType !== 1) return;
      var tag = (node.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'SCRIPT' || tag === 'STYLE') {
        return;
      }
      var children = node.childNodes;
      for (var i = 0; i < children.length; i += 1) {
        walk(children[i]);
      }
    }
    walk(el);
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  }

  function sanitiseExplicitLabel(rawLabel, pattern) {
    var text = safeDecodeUri(String(rawLabel || '')).replace(/\s+/g, ' ').trim();
    if (!text) return '';
    if (containsPii(text) || countDigits(text) >= 6) return '';
    if (!(pattern || SAFE_LABEL_RE).test(text)) return '';
    return text.slice(0, 48);
  }

  function sanitiseCtaLabel(el, ctaType) {
    if (ctaType === 'phone') return 'phone_link';
    if (ctaType === 'whatsapp') return 'whatsapp_link';
    if (ctaType === 'wizard_help') return 'model_help';

    var explicit = sanitiseExplicitLabel(el.getAttribute('data-cro-label'), SAFE_LABEL_RE);
    if (explicit) return explicit;

    if (ctaType === 'price_chip') {
      var seriesAttr = sanitiseExplicitLabel(el.getAttribute('data-ico11-wizard-series'), SAFE_MODEL_RE);
      if (seriesAttr) return seriesAttr;
      var modelNode = el.querySelector ? el.querySelector('.price-chip-model, .icp-price-chip-model') : null;
      var rawModel = extractStaticElementText(modelNode).replace(/(?:from\s*)?£\d[\d.,]*/gi, '').trim();
      var modelText = sanitiseExplicitLabel(rawModel, SAFE_MODEL_RE);
      return modelText || 'price_chip';
    }

    var rawText = extractStaticElementText(el);
    var normText = rawText.toLowerCase();
    if (normText && Object.prototype.hasOwnProperty.call(CTA_LABEL_ALLOWLIST, normText)) {
      return CTA_LABEL_ALLOWLIST[normText];
    }

    return CTA_TYPE_FALLBACK_LABEL[ctaType] || 'cta_button';
  }

  function bindCtaClicks() {
    document.addEventListener('click', function (event) {
      try {
        var target = event && event.target;
        if (!target || typeof target.closest !== 'function') return;
        var el = target.closest(CTA_SELECTOR);
        if (!el) return;

        var rawHref = el.getAttribute('href') || '';
        var ctaType = classifyCtaType(el, rawHref);
        var label = sanitiseCtaLabel(el, ctaType);
        var href = sanitiseHref(rawHref);
        var variant = detectTemplateVariant();

        safeCapture('cro_cta_clicked', {
          label: label,
          href: href,
          section_id: findSectionId(el),
          page_path: sanitisePath(window.location.pathname),
          template_variant: variant,
          cta_type: ctaType
        });
      } catch (e) {}
    }, true);
  }

  function initSectionObserver(templateVariant) {
    try {
      if (typeof IntersectionObserver !== 'function') return;
      var nodes = document.querySelectorAll(SECTION_SELECTOR);
      if (!nodes || nodes.length === 0) return;

      var seenIds = Object.create(null);
      var observedIds = Object.create(null);

      var observer = new IntersectionObserver(function (entries) {
        try {
          for (var i = 0; i < entries.length; i += 1) {
            var entry = entries[i];
            if (!entry.isIntersecting || typeof entry.intersectionRatio !== 'number' || entry.intersectionRatio < 0.35) {
              continue;
            }
            var el = entry.target;
            var sid = (el && el.id) ? sanitiseSectionId(el.id) : '';
            if (!sid || sid === 'page' || seenIds[sid]) continue;
            seenIds[sid] = true;
            observer.unobserve(el);

            var vp = getViewportInfo();
            safeCapture('section_viewed', {
              section_id: sid,
              page_path: sanitisePath(window.location.pathname),
              template_variant: templateVariant,
              device_viewport: vp.viewport,
              viewport_bucket: vp.bucket
            });
          }
        } catch (e) {}
      }, { threshold: 0.35 });

      for (var j = 0; j < nodes.length; j += 1) {
        var node = nodes[j];
        if (!node || !node.id) continue;
        var cleanId = sanitiseSectionId(node.id);
        if (!cleanId || cleanId === 'page' || observedIds[cleanId]) continue;
        observedIds[cleanId] = true;
        observer.observe(node);
      }
    } catch (e) {}
  }

  function initCroContextAndObservers() {
    try {
      var templateVariant = detectTemplateVariant();
      var vp = getViewportInfo();
      var utms = readUtmParams();
      var aiReferrer = detectAiReferrer();

      var registerOnceProps = {};
      if (utms.utm_source) registerOnceProps.utm_source = utms.utm_source;
      if (utms.utm_medium) registerOnceProps.utm_medium = utms.utm_medium;
      if (utms.utm_campaign) registerOnceProps.utm_campaign = utms.utm_campaign;
      if (aiReferrer) registerOnceProps.ai_referrer = aiReferrer;
      registerOnceProps.first_template_variant = templateVariant;

      safeRegister(registerOnceProps, true);
      safeRegister({ template_variant: templateVariant }, false);

      var pageContextProps = {
        page_path: sanitisePath(window.location.pathname),
        template_variant: templateVariant,
        shopify_template: SHOPIFY_TEMPLATE,
        device_viewport: vp.viewport,
        viewport_bucket: vp.bucket
      };
      if (utms.utm_source) pageContextProps.utm_source = utms.utm_source;
      if (utms.utm_medium) pageContextProps.utm_medium = utms.utm_medium;
      if (utms.utm_campaign) pageContextProps.utm_campaign = utms.utm_campaign;
      if (aiReferrer) pageContextProps.ai_referrer = aiReferrer;

      safeCapture('cro_page_context', pageContextProps);
      initSectionObserver(templateVariant);
    } catch (e) {}
  }

  function scheduleDeferredInit() {
    var run = function () {
      if ('requestIdleCallback' in window) {
        requestIdleCallback(initCroContextAndObservers, { timeout: 2500 });
      } else {
        setTimeout(initCroContextAndObservers, 1);
      }
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', run, { once: true });
    } else {
      run();
    }
  }

  try {
    bindCtaClicks();
    scheduleDeferredInit();
  } catch (e) {}
})();
