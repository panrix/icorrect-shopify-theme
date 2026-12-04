/**
 * PostHog CRO instrumentation (ICO-212):
 *  - section_viewed (IntersectionObserver, requires isIntersecting && intersectionRatio >= 0.35, once per section)
 *  - cro_cta_clicked (delegated click tracking with strict closed allowlists for labels, paths, fragments, and sections)
 *  - template_variant & closed-allowlist AI/UTM attribution via posthog.register_once + cro_page_context
 *  - before_send helper (window.__icorrectSanitisePostHogEvent) that scrubs SDK-added URL, referrer,
 *    UTM, and heatmap keys on CRO and $$heatmap payloads
 *
 * Loaded as a deferred static asset and wrapped in try/catch so it has zero LCP impact,
 * never captures PII, and never interferes with quote-wizard events.
 */
(function () {
  'use strict';

  var SAFE_TOKEN_RE = /^[a-zA-Z0-9._-]{1,64}$/;
  var MODEL_CODE_RE = /^a\d{4}$/;
  var CHIP_GEN_RE = /^m[1-9]$/;
  var YEAR_TOKEN_RE = /^20[12]\d$/;
  var QUARTER_TOKEN_RE = /^q[1-4]$/;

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

  var UTM_SOURCE_ALLOWLIST = {
    google: 'google',
    bing: 'bing',
    duckduckgo: 'duckduckgo',
    yahoo: 'yahoo',
    facebook: 'facebook',
    instagram: 'instagram',
    meta: 'meta',
    tiktok: 'tiktok',
    youtube: 'youtube',
    linkedin: 'linkedin',
    x: 'x',
    twitter: 'twitter',
    reddit: 'reddit',
    trustpilot: 'trustpilot',
    chatgpt: 'chatgpt',
    perplexity: 'perplexity',
    claude: 'claude',
    gemini: 'gemini',
    email: 'email',
    newsletter: 'newsletter',
    klaviyo: 'klaviyo',
    whatsapp: 'whatsapp',
    direct: 'direct',
    referral: 'referral',
    organic: 'organic',
    ads: 'ads',
    google_ads: 'google_ads',
    meta_ads: 'meta_ads',
    gbp: 'gbp',
    google_business_profile: 'google_business_profile',
    apple_maps: 'apple_maps',
    maps: 'maps'
  };

  var UTM_MEDIUM_ALLOWLIST = {
    cpc: 'cpc',
    ppc: 'ppc',
    paid: 'paid',
    paid_social: 'paid_social',
    paid_search: 'paid_search',
    organic: 'organic',
    social: 'social',
    email: 'email',
    referral: 'referral',
    display: 'display',
    video: 'video',
    affiliate: 'affiliate',
    local: 'local',
    maps: 'maps',
    ai: 'ai',
    llm: 'llm',
    direct: 'direct',
    sms: 'sms',
    whatsapp: 'whatsapp',
    retargeting: 'retargeting',
    remarketing: 'remarketing',
    brand: 'brand',
    nonbrand: 'nonbrand'
  };

  var UTM_CAMPAIGN_TOKENS = {
    macbook: true, air: true, pro: true, iphone: true, ipad: true, watch: true, imac: true,
    apple: true, screen: true, battery: true, logic: true, board: true, liquid: true,
    damage: true, charging: true, port: true, keyboard: true, trackpad: true, glass: true,
    diagnostic: true, diagnostics: true, repair: true, repairs: true, prices: true, pricing: true,
    brand: true, nonbrand: true, london: true, fitzrovia: true, uk: true, search: true,
    pmax: true, shopping: true, retargeting: true, remarketing: true, promo: true,
    cro: true, seo: true, gbp: true, google: true, meta: true, bing: true, maps: true,
    courier: true, mailin: true, walkin: true, quote: true, spring: true, summer: true,
    autumn: true, winter: true
  };

  var STOREFRONT_PUBLIC_PREFIXES = {
    collections: true,
    pages: true,
    products: true,
    blogs: true,
    cart: true,
    search: true
  };

  var SENSITIVE_PATH_PREFIXES = {
    account: true,
    orders: true,
    checkouts: true,
    customers: true
  };

  var STOREFRONT_SLUG_TOKENS = {
    macbook: true, air: true, pro: true, iphone: true, ipad: true, mini: true,
    apple: true, watch: true, imac: true, ultra: true, se: true, plus: true,
    max: true, xr: true, xs: true, inch: true, screen: true, display: true,
    lcd: true, oled: true, battery: true, charging: true, port: true, logic: true,
    board: true, liquid: true, water: true, damage: true, keyboard: true,
    trackpad: true, speaker: true, camera: true, glass: true, back: true,
    housing: true, hinge: true, no: true, power: true, not: true, turning: true,
    on: true, repair: true, repairs: true, replacement: true, price: true,
    prices: true, pricing: true, cost: true, service: true, services: true,
    diagnostic: true, diagnostics: true, advanced: true, london: true,
    fitzrovia: true, uk: true, mail: true, in: true, courier: true, walk: true,
    book: true, booking: true, quote: true, contact: true, about: true, us: true,
    faq: true, faqs: true, warranty: true, reviews: true, how: true, it: true,
    works: true, terms: true, privacy: true, policy: true, shipping: true,
    returns: true, business: true, education: true, bulk: true, data: true,
    recovery: true, upgrade: true, ssd: true, ram: true, flexgate: true,
    dustgate: true, backlight: true, touch: true, bar: true, id: true, face: true,
    usb: true, c: true, hdmi: true, audio: true, mic: true, microphone: true,
    fan: true, thermal: true, overheating: true, slow: true, boot: true,
    stuck: true, logo: true, black: true, cracked: true, broken: true,
    smashed: true, dead: true, swollen: true, drain: true, draining: true,
    series: true, gen: true, generation: true, all: true, for: true, and: true,
    or: true, the: true, to: true, of: true, with: true, your: true, my: true,
    our: true, testing: true, process: true, team: true, story: true,
    location: true, locations: true, areas: true, covered: true, express: true,
    same: true, day: true, turnaround: true, mac: true, studio: true,
    airpods: true, accessories: true, true: true, tone: true, waterproof: true,
    seal: true, parts: true, original: true, genuine: true, oem: true,
    quality: true, standards: true, sustainability: true, recycling: true,
    trade: true, corporate: true, schools: true, universities: true,
    insurance: true, report: true, valuation: true,
    a: true, model: true, models: true, finder: true, check: true, status: true,
    track: true, help: true, support: true, blog: true, blogs: true, news: true,
    guides: true, guide: true, case: true, studies: true, study: true,
    '1': true, '2': true, '3': true, '4': true, '5': true, '6': true, '7': true,
    '8': true, '9': true, '10': true, '11': true, '12': true, '13': true,
    '14': true, '15': true, '16': true, '17': true,
    '1st': true, '2nd': true, '3rd': true, '4th': true, '5th': true,
    '6th': true, '7th': true, '8th': true, '9th': true, '10th': true
  };

  var ALLOWED_SECTION_IDS = {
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
    'warranty': true,
    'hero': true,
    'reviews': true,
    'page': true
  };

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

  var ALLOWED_TEMPLATE_NAMES = {
    index: 'index',
    collection: 'collection',
    product: 'product',
    page: 'page',
    blog: 'blog',
    article: 'article',
    cart: 'cart',
    search: 'search',
    '404': '404'
  };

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

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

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

  function isAllowedSlugToken(tok) {
    if (!tok) return false;
    if (hasOwn(STOREFRONT_SLUG_TOKENS, tok)) return true;
    if (MODEL_CODE_RE.test(tok) || CHIP_GEN_RE.test(tok) || YEAR_TOKEN_RE.test(tok)) return true;
    return false;
  }

  function isAllowedSlug(decodedSeg) {
    var low = String(decodedSeg || '').trim().toLowerCase();
    if (!low || low.length > 80) return false;
    if (containsPii(low) || countDigits(low) >= 6) return false;
    if (!/^[a-z0-9-]+$/.test(low)) return false;
    var parts = low.split('-');
    if (parts.length === 0 || parts.length > 10) return false;
    for (var i = 0; i < parts.length; i += 1) {
      if (!isAllowedSlugToken(parts[i])) return false;
    }
    return true;
  }

  function readTemplateMeta() {
    var name = '';
    var suffix = '';
    try {
      var scriptEl = document.currentScript ||
        document.querySelector('script[src*="posthog-cro-events.js"]');
      if (scriptEl) {
        var rawName = String(scriptEl.getAttribute('data-template-name') || '').trim().toLowerCase();
        if (hasOwn(ALLOWED_TEMPLATE_NAMES, rawName)) {
          name = ALLOWED_TEMPLATE_NAMES[rawName];
        }
        var rawSuffix = String(scriptEl.getAttribute('data-template-suffix') || '').trim().toLowerCase();
        if (rawSuffix && isAllowedSlug(rawSuffix)) {
          suffix = rawSuffix;
        }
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
  var flushTimer = null;
  var flushAttempts = 0;
  var CRO_FIRST_TOUCH_STORAGE_KEY = '__icorrect_cro_first_touch';
  var cachedFirstTouch = null;

  function readOrStoreCroFirstTouch(utms, aiReferrer, templateVariant) {
    if (cachedFirstTouch) return cachedFirstTouch;
    var ft = {};
    try {
      var raw = window.sessionStorage ? window.sessionStorage.getItem(CRO_FIRST_TOUCH_STORAGE_KEY) : null;
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (parsed.cro_first_utm_source) {
            var s = sanitiseUtmValue('utm_source', parsed.cro_first_utm_source);
            if (s) ft.cro_first_utm_source = s;
          }
          if (parsed.cro_first_utm_medium) {
            var m = sanitiseUtmValue('utm_medium', parsed.cro_first_utm_medium);
            if (m) ft.cro_first_utm_medium = m;
          }
          if (parsed.cro_first_utm_campaign) {
            var c = sanitiseUtmValue('utm_campaign', parsed.cro_first_utm_campaign);
            if (c) ft.cro_first_utm_campaign = c;
          }
          if (parsed.cro_first_ai_referrer && hasOwn(ALLOWED_AI_REFERRERS, parsed.cro_first_ai_referrer)) {
            ft.cro_first_ai_referrer = parsed.cro_first_ai_referrer;
          }
          if (parsed.cro_first_template_variant && hasOwn(ALLOWED_TEMPLATE_VARIANTS, parsed.cro_first_template_variant)) {
            ft.cro_first_template_variant = parsed.cro_first_template_variant;
          }
        }
      }
    } catch (e) {}

    if (!ft.cro_first_utm_source && utms.utm_source) ft.cro_first_utm_source = utms.utm_source;
    if (!ft.cro_first_utm_medium && utms.utm_medium) ft.cro_first_utm_medium = utms.utm_medium;
    if (!ft.cro_first_utm_campaign && utms.utm_campaign) ft.cro_first_utm_campaign = utms.utm_campaign;
    if (!ft.cro_first_ai_referrer && aiReferrer) ft.cro_first_ai_referrer = aiReferrer;
    if (!ft.cro_first_template_variant && templateVariant) ft.cro_first_template_variant = templateVariant;

    try {
      if (window.sessionStorage) {
        window.sessionStorage.setItem(CRO_FIRST_TOUCH_STORAGE_KEY, JSON.stringify(ft));
      }
    } catch (e) {}
    cachedFirstTouch = ft;
    return ft;
  }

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
        } else {
          flushTimer = null;
        }
        return;
      }
      flushTimer = null;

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

  function safeCapture(eventName, props) {
    try {
      if (!eventName) return;
      if (isPostHogReady()) {
        if (pendingEvents.length > 0) {
          flushQueue();
        }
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

  function sanitiseUtmValue(key, rawVal) {
    if (rawVal === null || rawVal === undefined) return null;
    var decoded = safeDecodeUri(String(rawVal)).trim();
    if (!decoded || decoded.length > 64) return null;
    if (containsPii(decoded) || countDigits(decoded) >= 6) return null;
    if (!SAFE_TOKEN_RE.test(decoded)) return null;
    var low = decoded.toLowerCase();

    if (key === 'utm_source') {
      return hasOwn(UTM_SOURCE_ALLOWLIST, low) ? UTM_SOURCE_ALLOWLIST[low] : null;
    }
    if (key === 'utm_medium') {
      return hasOwn(UTM_MEDIUM_ALLOWLIST, low) ? UTM_MEDIUM_ALLOWLIST[low] : null;
    }
    if (key === 'utm_campaign') {
      var tokens = low.split(/[-_.]+/).filter(Boolean);
      if (tokens.length === 0 || tokens.length > 8) return null;
      for (var i = 0; i < tokens.length; i += 1) {
        var tok = tokens[i];
        if (
          !hasOwn(UTM_CAMPAIGN_TOKENS, tok) &&
          !MODEL_CODE_RE.test(tok) &&
          !CHIP_GEN_RE.test(tok) &&
          !YEAR_TOKEN_RE.test(tok) &&
          !QUARTER_TOKEN_RE.test(tok)
        ) {
          return null;
        }
      }
      return low;
    }
    return null;
  }

  function readUtmParams() {
    var out = {};
    try {
      var params = new URLSearchParams(window.location.search || '');
      ['utm_source', 'utm_medium', 'utm_campaign'].forEach(function (key) {
        var safeVal = sanitiseUtmValue(key, params.get(key));
        if (safeVal) out[key] = safeVal;
      });
    } catch (e) {}
    return out;
  }

  function sanitisePath(rawPath) {
    var base = String(rawPath || '/').split('?')[0].split('#')[0].trim();
    if (!base || base === '/') return '/';
    var parts = base.split('/').filter(Boolean);
    if (parts.length === 0) return '/';

    var head = safeDecodeUri(parts[0]).trim().toLowerCase();
    if (hasOwn(SENSITIVE_PATH_PREFIXES, head)) {
      return parts.length > 1 ? ('/' + head + '/[redacted]') : ('/' + head);
    }
    if (!hasOwn(STOREFRONT_PUBLIC_PREFIXES, head)) {
      return '/[other]';
    }
    if (head === 'cart' || head === 'search') {
      return '/' + head;
    }
    if (parts.length === 1) {
      return '/' + head;
    }

    var safeParts = [head];
    for (var i = 1; i < parts.length; i += 1) {
      var decoded = safeDecodeUri(parts[i]).trim();
      if (!decoded || decoded.indexOf('/') !== -1 || containsPii(decoded) || countDigits(decoded) >= 7) {
        return '/' + head + '/[redacted]';
      }
      if (!isAllowedSlug(decoded)) {
        return '/' + head + '/[other]';
      }
      safeParts.push(decoded.toLowerCase());
    }
    return ('/' + safeParts.join('/')).slice(0, 160);
  }

  function sanitiseFragment(rawHash) {
    if (!rawHash) return '';
    var h = String(rawHash).replace(/^#/, '');
    var decoded = safeDecodeUri(h).trim().toLowerCase();
    if (!decoded || !hasOwn(ALLOWED_FRAGMENTS, decoded)) {
      return '';
    }
    return '#' + decoded;
  }

  function sanitiseSectionId(rawId) {
    var decoded = safeDecodeUri(String(rawId || '')).trim().toLowerCase();
    if (!decoded || !hasOwn(ALLOWED_SECTION_IDS, decoded)) return 'page';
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
            var candidate = sanitiseSectionId(node.id);
            if (candidate !== 'page') return candidate;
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

  var APPROVED_EXTERNAL_HOSTS = {
    'google.com': 'https://google.com',
    'www.google.com': 'https://www.google.com',
    'google.co.uk': 'https://google.co.uk',
    'www.google.co.uk': 'https://www.google.co.uk',
    'bing.com': 'https://bing.com',
    'www.bing.com': 'https://www.bing.com',
    'chatgpt.com': 'https://chatgpt.com',
    'chat.openai.com': 'https://chatgpt.com',
    'perplexity.ai': 'https://perplexity.ai',
    'www.perplexity.ai': 'https://perplexity.ai',
    'claude.ai': 'https://claude.ai',
    'gemini.google.com': 'https://gemini.google.com',
    'trustpilot.com': 'https://trustpilot.com',
    'uk.trustpilot.com': 'https://uk.trustpilot.com',
    'facebook.com': 'https://facebook.com',
    'instagram.com': 'https://instagram.com'
  };

  function sanitiseUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    try {
      var u = new URL(rawUrl, window.location.origin);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      var cleanHost = u.protocol + '//' + u.host;
      if (cleanHost === window.location.origin) {
        return (cleanHost + sanitisePath(u.pathname)).slice(0, 200);
      }
      var hostLower = (u.hostname || '').toLowerCase();
      return hasOwn(APPROVED_EXTERNAL_HOSTS, hostLower)
        ? APPROVED_EXTERNAL_HOSTS[hostLower]
        : 'https://[external]';
    } catch (e) {
      return '';
    }
  }

  function sanitiseHref(rawHref) {
    if (!rawHref) return '';
    var trimmed = String(rawHref).trim();
    if (trimmed === 'tel:[redacted]' || trimmed === 'mailto:[redacted]' || trimmed === 'whatsapp:[redacted]' || trimmed === 'https://[external]') {
      return trimmed;
    }
    var lower = trimmed.toLowerCase();
    if (lower.indexOf('tel:') === 0) return 'tel:[redacted]';
    if (lower.indexOf('mailto:') === 0) return 'mailto:[redacted]';
    if (lower.indexOf('whatsapp:') === 0 || lower.indexOf('wa.me') !== -1 || lower.indexOf('whatsapp.com') !== -1) {
      return 'whatsapp:[redacted]';
    }
    if (trimmed.indexOf('#') === 0) {
      return sanitiseFragment(trimmed);
    }
    try {
      var u = new URL(trimmed, window.location.origin);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      var cleanHost = u.protocol + '//' + u.host;
      if (cleanHost === window.location.origin) {
        return (sanitisePath(u.pathname) + sanitiseFragment(u.hash)).slice(0, 160);
      }
      var hostLower = (u.hostname || '').toLowerCase();
      return hasOwn(APPROVED_EXTERNAL_HOSTS, hostLower)
        ? APPROVED_EXTERNAL_HOSTS[hostLower]
        : 'https://[external]';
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

  function classifyPriceChipLabel(el) {
    var modelNode = el.querySelector ? el.querySelector('.price-chip-model, .icp-price-chip-model') : null;
    var raw = (
      (el.getAttribute('data-ico11-wizard-series') || '') + ' ' +
      extractStaticElementText(modelNode)
    ).toLowerCase();
    if (raw.indexOf('macbook air') !== -1) return 'macbook_air';
    if (raw.indexOf('macbook pro') !== -1) return 'macbook_pro';
    if (raw.indexOf('macbook') !== -1) return 'macbook';
    if (raw.indexOf('iphone') !== -1) return 'iphone';
    if (raw.indexOf('ipad') !== -1) return 'ipad';
    if (raw.indexOf('watch') !== -1) return 'apple_watch';
    if (raw.indexOf('imac') !== -1) return 'imac';
    if (raw.indexOf('diagnostic') !== -1) return 'diagnostic';
    if (raw.indexOf('board') !== -1) return 'board_repair';
    if (raw.indexOf('screen') !== -1) return 'screen_repair';
    if (raw.indexOf('battery') !== -1) return 'battery_repair';
    if (raw.indexOf('collection') !== -1) return 'collection_return';
    return 'price_chip';
  }

  function sanitiseCtaLabel(el, ctaType) {
    if (ctaType === 'phone') return 'phone_link';
    if (ctaType === 'whatsapp') return 'whatsapp_link';
    if (ctaType === 'wizard_help') return 'model_help';
    if (ctaType === 'price_chip') return classifyPriceChipLabel(el);

    var explicit = String(el.getAttribute('data-cro-label') || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (explicit && hasOwn(CTA_LABEL_ALLOWLIST, explicit)) {
      return CTA_LABEL_ALLOWLIST[explicit];
    }

    var normText = extractStaticElementText(el).toLowerCase();
    if (normText && hasOwn(CTA_LABEL_ALLOWLIST, normText)) {
      return CTA_LABEL_ALLOWLIST[normText];
    }

    return CTA_TYPE_FALLBACK_LABEL[ctaType] || 'cta_button';
  }

  var POSTHOG_TOKEN_RE = /^phc_[a-zA-Z0-9_-]{8,128}$/;
  var VIEWPORT_STR_RE = /^\d{1,5}x\d{1,5}$/;
  var LIB_VERSION_RE = /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]{1,32})?$/;

  function generateEphemeralCroId() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        return 'cro-' + window.crypto.randomUUID();
      }
      if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
        var bytes = new Uint8Array(16);
        window.crypto.getRandomValues(bytes);
        var hex = '';
        for (var i = 0; i < bytes.length; i += 1) {
          hex += (bytes[i] + 256).toString(16).slice(1);
        }
        return 'cro-' + hex;
      }
    } catch (e) {}
    return 'cro-ephemeral-' + Math.floor(Math.random() * 1e12).toString(16);
  }

  var CRO_EPHEMERAL_ID = generateEphemeralCroId();

  var ALLOWED_HEATMAP_TYPES = {
    click: true,
    rageclick: true,
    deadclick: true,
    mousemove: true,
    scrolldepth: true
  };

  var ALLOWED_TEMPLATE_VARIANTS = {
    'ico-11': true,
    'macbook-pillar': true,
    'ic-repair': true,
    homepage: true,
    'product-legacy': true,
    'collection-legacy': true,
    legacy: true
  };

  var ALLOWED_AI_REFERRERS = {
    'chatgpt.com': true,
    'perplexity.ai': true,
    'claude.ai': true,
    'gemini.google.com': true
  };

  var ALLOWED_DEVICE_TYPES = {
    mobile: true,
    tablet: true,
    desktop: true,
    Mobile: true,
    Tablet: true,
    Desktop: true
  };

  var ALLOWED_HOSTS = {
    'icorrect.co.uk': true,
    'www.icorrect.co.uk': true
  };

  var ALLOWED_CRO_LABELS = (function () {
    var map = {
      macbook_air: true, macbook_pro: true, macbook: true, iphone: true,
      ipad: true, apple_watch: true, imac: true, diagnostic: true,
      board_repair: true, screen_repair: true, battery_repair: true,
      collection_return: true
    };
    Object.keys(CTA_LABEL_ALLOWLIST).forEach(function (k) { map[CTA_LABEL_ALLOWLIST[k]] = true; });
    Object.keys(CTA_TYPE_FALLBACK_LABEL).forEach(function (k) { map[CTA_TYPE_FALLBACK_LABEL[k]] = true; });
    return map;
  })();

  function sanitiseShopifyTemplate(rawVal) {
    if (typeof rawVal !== 'string') return '';
    var trimmed = rawVal.trim().toLowerCase();
    if (!trimmed) return '';
    var parts = trimmed.split('.');
    if (parts.length === 1) {
      return hasOwn(ALLOWED_TEMPLATE_NAMES, parts[0]) ? ALLOWED_TEMPLATE_NAMES[parts[0]] : '';
    }
    if (parts.length === 2 && hasOwn(ALLOWED_TEMPLATE_NAMES, parts[0]) && isAllowedSlug(parts[1])) {
      return ALLOWED_TEMPLATE_NAMES[parts[0]] + '.' + parts[1];
    }
    return '';
  }

  function isBoundedViewportDim(val) {
    return typeof val === 'number' && isFinite(val) && val >= 0 && val <= 20000;
  }

  function isPreviewSession() {
    try {
      var search = String((window.location && window.location.search) || '');
      return search.indexOf('preview_theme_id') !== -1 || search.indexOf('_ab=0') !== -1;
    } catch (e) {
      return false;
    }
  }

  function sanitiseHeatmapPoint(pt) {
    if (!pt || typeof pt !== 'object') return null;
    var x = pt.x;
    var y = pt.y;
    var type = pt.type;
    if (typeof x !== 'number' || !isFinite(x) || x < 0 || x > 20000) return null;
    if (typeof y !== 'number' || !isFinite(y) || y < 0 || y > 100000) return null;
    if (typeof type !== 'string' || !hasOwn(ALLOWED_HEATMAP_TYPES, type)) return null;
    return {
      x: Math.round(x),
      y: Math.round(y),
      target_fixed: Boolean(pt.target_fixed),
      type: type
    };
  }

  function sanitiseHeatmapUrlKey(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    try {
      var u = new URL(rawUrl, window.location.origin);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      var cleanHost = u.protocol + '//' + u.host;
      if (cleanHost !== window.location.origin) return '';
      var cleanPath = sanitisePath(u.pathname);
      if (cleanPath.indexOf('[other]') !== -1 || cleanPath.indexOf('[redacted]') !== -1) {
        return '';
      }
      return (cleanHost + cleanPath).slice(0, 200);
    } catch (e) {
      return '';
    }
  }

  function sanitisePostHogEvent(event) {
    try {
      if (!event || typeof event !== 'object') return null;
      if (isPreviewSession()) return null;
      var props = (event.properties && typeof event.properties === 'object') ? event.properties : {};
      var safeProps = {};

      if (typeof props.token === 'string' && POSTHOG_TOKEN_RE.test(props.token)) {
        safeProps.token = props.token;
      }
      if (typeof props.$host === 'string' && hasOwn(ALLOWED_HOSTS, props.$host.toLowerCase())) {
        safeProps.$host = props.$host.toLowerCase();
      }
      ['$device_type', 'device_type', 'viewport_bucket'].forEach(function (dk) {
        if (typeof props[dk] === 'string' && hasOwn(ALLOWED_DEVICE_TYPES, props[dk])) {
          safeProps[dk] = props[dk];
        }
      });
      ['$viewport_width', '$viewport_height', '$screen_width', '$screen_height'].forEach(function (nk) {
        if (isBoundedViewportDim(props[nk])) safeProps[nk] = props[nk];
      });
      if (props.$lib === 'web') safeProps.$lib = 'web';
      if (typeof props.$lib_version === 'string' && LIB_VERSION_RE.test(props.$lib_version)) {
        safeProps.$lib_version = props.$lib_version;
      }
      ['template_variant', 'cro_template_variant', 'cro_first_template_variant'].forEach(function (vk) {
        if (typeof props[vk] === 'string' && hasOwn(ALLOWED_TEMPLATE_VARIANTS, props[vk])) {
          safeProps[vk] = props[vk];
        }
      });
      ['ai_referrer', 'cro_first_ai_referrer'].forEach(function (ak) {
        if (typeof props[ak] === 'string' && hasOwn(ALLOWED_AI_REFERRERS, props[ak])) {
          safeProps[ak] = props[ak];
        }
      });
      if (typeof props.shopify_template === 'string') {
        var cleanTpl = sanitiseShopifyTemplate(props.shopify_template);
        if (cleanTpl) safeProps.shopify_template = cleanTpl;
      }
      if (typeof props.device_viewport === 'string' && VIEWPORT_STR_RE.test(props.device_viewport)) {
        safeProps.device_viewport = props.device_viewport;
      }
      if (typeof props.section_id === 'string') {
        safeProps.section_id = sanitiseSectionId(props.section_id);
      }
      if (typeof props.label === 'string' && hasOwn(ALLOWED_CRO_LABELS, props.label)) {
        safeProps.label = props.label;
      }
      if (typeof props.cta_type === 'string' && hasOwn(CTA_TYPE_FALLBACK_LABEL, props.cta_type)) {
        safeProps.cta_type = props.cta_type;
      }
      if (typeof props.href === 'string') {
        safeProps.href = sanitiseHref(props.href);
      }
      if (typeof props.page_path === 'string') {
        safeProps.page_path = sanitisePath(props.page_path);
      }
      if (props.$current_url) safeProps.$current_url = sanitiseUrl(props.$current_url);
      if (props.$referrer) safeProps.$referrer = sanitiseUrl(props.$referrer);
      if (props.$pathname) safeProps.$pathname = sanitisePath(props.$pathname);

      [
        ['utm_source', 'utm_source'],
        ['utm_medium', 'utm_medium'],
        ['utm_campaign', 'utm_campaign'],
        ['cro_first_utm_source', 'utm_source'],
        ['cro_first_utm_medium', 'utm_medium'],
        ['cro_first_utm_campaign', 'utm_campaign']
      ].forEach(function (pair) {
        var propKey = pair[0];
        var utmType = pair[1];
        if (hasOwn(props, propKey)) {
          var safeUtm = sanitiseUtmValue(utmType, props[propKey]);
          if (safeUtm) safeProps[propKey] = safeUtm;
        }
      });

      if (event.event === '$$heatmap') {
        var nextMap = {};
        var hasHeatmapKeys = false;
        if (props.$heatmap_data && typeof props.$heatmap_data === 'object') {
          Object.keys(props.$heatmap_data).forEach(function (urlKey) {
            var ck = sanitiseHeatmapUrlKey(urlKey);
            if (!ck) return;
            var bucket = props.$heatmap_data[urlKey];
            if (!Array.isArray(bucket)) return;
            var cleanPoints = [];
            for (var pi = 0; pi < bucket.length; pi += 1) {
              var cleanPt = sanitiseHeatmapPoint(bucket[pi]);
              if (cleanPt) cleanPoints.push(cleanPt);
            }
            if (cleanPoints.length > 0) {
              nextMap[ck] = (nextMap[ck] || []).concat(cleanPoints);
              hasHeatmapKeys = true;
            }
          });
        }
        if (!hasHeatmapKeys) return null;
        safeProps.$heatmap_data = nextMap;
      }

      // Isolate CRO/heatmap telemetry from identified customer profiles, shared IDs, and IP geolocation
      event.distinct_id = CRO_EPHEMERAL_ID;
      safeProps.distinct_id = CRO_EPHEMERAL_ID;
      safeProps.$process_person_profile = false;
      safeProps.$geoip_disable = true;
      if ('$set' in event) delete event.$set;
      if ('$set_once' in event) delete event.$set_once;
      event.properties = safeProps;
      return event;
    } catch (e) {
      return null;
    }
  }

  function captureCtaElement(el) {
    try {
      if (!el || typeof el.getAttribute !== 'function') return;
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
  }

  function detachEarlyCtaListener() {
    try {
      if (typeof window.__icorrectEarlyClickHandler === 'function') {
        if (typeof document.removeEventListener === 'function') {
          document.removeEventListener('click', window.__icorrectEarlyClickHandler, true);
        }
        delete window.__icorrectEarlyClickHandler;
      }
    } catch (e) {}
  }

  function drainEarlyCtaClicks() {
    detachEarlyCtaListener();
    try {
      var early = window.__icorrectEarlyClicks;
      if (Array.isArray(early) && early.length > 0) {
        var items = early.slice(0, 10);
        early.length = 0;
        delete window.__icorrectEarlyClicks;
        for (var i = 0; i < items.length; i += 1) {
          var node = items[i];
          if (!node) continue;
          var matched = (typeof node.closest === 'function') ? node.closest(CTA_SELECTOR) : node;
          if (matched) captureCtaElement(matched);
        }
      } else {
        delete window.__icorrectEarlyClicks;
      }
    } catch (e) {}
  }

  function bindCtaClicks() {
    drainEarlyCtaClicks();
    document.addEventListener('click', function (event) {
      try {
        var target = event && event.target;
        if (!target || typeof target.closest !== 'function') return;
        var el = target.closest(CTA_SELECTOR);
        if (!el) return;
        captureCtaElement(el);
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

      var firstTouch = readOrStoreCroFirstTouch(utms, aiReferrer, templateVariant);

      var pageContextProps = {
        page_path: sanitisePath(window.location.pathname),
        template_variant: templateVariant,
        cro_template_variant: templateVariant,
        shopify_template: SHOPIFY_TEMPLATE,
        device_viewport: vp.viewport,
        viewport_bucket: vp.bucket
      };
      if (utms.utm_source) pageContextProps.utm_source = utms.utm_source;
      if (utms.utm_medium) pageContextProps.utm_medium = utms.utm_medium;
      if (utms.utm_campaign) pageContextProps.utm_campaign = utms.utm_campaign;
      if (aiReferrer) pageContextProps.ai_referrer = aiReferrer;
      if (firstTouch.cro_first_utm_source) pageContextProps.cro_first_utm_source = firstTouch.cro_first_utm_source;
      if (firstTouch.cro_first_utm_medium) pageContextProps.cro_first_utm_medium = firstTouch.cro_first_utm_medium;
      if (firstTouch.cro_first_utm_campaign) pageContextProps.cro_first_utm_campaign = firstTouch.cro_first_utm_campaign;
      if (firstTouch.cro_first_ai_referrer) pageContextProps.cro_first_ai_referrer = firstTouch.cro_first_ai_referrer;
      if (firstTouch.cro_first_template_variant) pageContextProps.cro_first_template_variant = firstTouch.cro_first_template_variant;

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
    window.__icorrectSanitisePostHogEvent = sanitisePostHogEvent;
    window.__icorrectFlushCroQueue = flushQueue;
    if (!isPreviewSession()) {
      bindCtaClicks();
      scheduleDeferredInit();
    } else {
      detachEarlyCtaListener();
      delete window.__icorrectEarlyClicks;
    }
  } catch (e) {}
})();
