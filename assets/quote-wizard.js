/* theme-sync retrigger 2026-11-29 */
(function() {
  'use strict';

  /* =============================================
     CONFIG + UTILITIES
     ============================================= */
  var CFG = window.WIZARD_CFG || {};
  var MODELS = window.WIZARD_MODELS || {};
  var CONTEXT = window.WIZARD_CONTEXT || {};
  var CUST = window.WIZARD_CUSTOMER || null;

  /* [4.5] Currency formatter */
  var gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', minimumFractionDigits: 0, maximumFractionDigits: 2 });

  var DN = { iphone: 'iPhone', macbook: 'MacBook', ipad: 'iPad', watch: 'Apple Watch' };

  function esc(str) { var d = document.createElement('div'); d.textContent = str; return d.innerHTML; }

  /* Centralized scroll: precise, firm, no clunkiness.
     Uses requestAnimationFrame so the DOM has settled. */
  var _scrollLock = false;
  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function scrollBehavior() {
    return prefersReducedMotion() ? 'auto' : 'smooth';
  }
  function scrollToEl(el, delay, block) {
    if (!el || _scrollLock) return;
    _scrollLock = true;
    setTimeout(function() {
      requestAnimationFrame(function() {
        try {
          el.scrollIntoView({ behavior: scrollBehavior(), block: block || 'start' });
        } catch (e) {}
        _scrollLock = false;
      });
    }, delay || 80);
  }

  function isMobileQuoteLayout() {
    return !!(window.matchMedia && window.matchMedia('(max-width: 720px)').matches);
  }

  /* After fault → land on the quote screen, not the progress pills.
     Mobile: scroll to the step title / repair card so "Your repair quote"
     stays near the top. */
  function focusQuoteEntry() {
    if (isMobileQuoteLayout()) {
      var mobileTarget = document.getElementById('qw-s4t') ||
        document.getElementById('qwResCard') ||
        document.getElementById('qw-rP');
      scrollToEl(mobileTarget, 120, 'start');
      return;
    }
    var target = document.getElementById('qw-s4t') || document.getElementById('qw-rP');
    var wall = document.getElementById('qwWall');
    var cut = !!wall && wall.getBoundingClientRect().bottom > window.innerHeight;
    scrollToEl(target, 180, cut ? 'start' : 'nearest');
  }


  /* After model → fault: bring "What's wrong with your …?" back into view.
     Model lists (esp. MacBook + find-model image) push users down the page;
     pinWizardChrome preserves that Y and leaves the fault title off-screen. */
  function focusWizardStep(stepN) {
    if (_suppressScroll) return;
    var title = document.getElementById('qw-s' + stepN + 't');
    var step = document.getElementById('qw-s' + stepN);
    var target = title || step || document.querySelector('.qw-prog') || document.querySelector('.qw-wizard');
    if (!target) return;
    var rect = target.getBoundingClientRect();
    var vh = window.innerHeight || document.documentElement.clientHeight || 0;
    /* Already comfortably in the upper half — don't yank. */
    if (rect.top >= 56 && rect.top < vh * 0.42) return;
    scrollToEl(target, 120, 'start');
  }

  /* [4.7] Shared a11y helper */
  function wireA11y(el, label) {
    if (label) el.setAttribute('aria-label', label);
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
    el.onkeydown = function(e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); } };
  }

  /* =============================================
     FLAGS (ICO-214 / ICO-215). Off on the live theme until switched on in the
     section settings. window.QW_PREVIEW is only set by scripts/preview/build.mjs.
     ============================================= */
  function previewFlags() { return window.QW_PREVIEW || null; }

  var _variant = null;
  /* 'control' or 'option_c'. 'ab' is a sticky 50/50 split per browser. */
  function funnelVariant() {
    var pv = previewFlags();
    if (pv && pv.funnel) return pv.funnel;
    var mode = CFG.optionC || 'off';
    /* No lead endpoint means nowhere to send the details, so never ask for them. */
    if (mode === 'off' || !CFG.leadUrl) return 'control';
    if (mode === 'on') return 'option_c';
    if (_variant) return _variant;
    try { _variant = localStorage.getItem('qw_funnel_variant'); } catch (e) {}
    if (_variant !== 'control' && _variant !== 'option_c') {
      _variant = Math.random() < 0.5 ? 'control' : 'option_c';
      try { localStorage.setItem('qw_funnel_variant', _variant); } catch (e2) {}
    }
    return _variant;
  }

  /* Express needs a Shopify variant to charge and a live slot count. Missing either = not offered. */
  function expressConfig() {
    var pv = previewFlags();
    var cfg = (pv && pv.express) || CFG.express || null;
    if (!cfg || !cfg.enabled || !cfg.capacity) return null;
    return cfg;
  }

  function whatsappUrl(text) {
    var num = String(CFG.whatsappNumber || '').replace(/\D/g, '');
    if (!num && !previewFlags()) return '';
    return 'https://wa.me/' + num + '?text=' + encodeURIComponent(text);
  }

  /* =============================================
     DEVICES
     ============================================= */
  var DEVS = [
    { id: 'macbook', label: 'MacBook', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M2 17h20M8 21h8M12 17v4"/></svg>' },
    { id: 'iphone', label: 'iPhone', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="6" y="1" width="12" height="22" rx="2.5"/><path d="M10 19h4"/></svg>' },
    { id: 'ipad', label: 'iPad', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M10 18h4"/></svg>' },
    { id: 'watch', label: 'Watch', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="6" y="4" width="12" height="16" rx="6"/><path d="M9 1h6M9 23h6"/></svg>' }
  ];

  /* =============================================
     FAULT CATEGORIES
     ============================================= */
  var FAULTS = {
    macbook: [
      { v: 'Screen / Display', icon: 'screen', label: 'Screen / Display' },
      { v: 'Power / Battery / Charging', icon: 'battery', label: 'Power / Battery / Charging' },
      { v: 'Trackpad / Keyboard', icon: 'keyboard', label: 'Trackpad / Keyboard' },
      { v: 'Touch Bar', icon: 'touch-bar', label: 'Touch Bar' },
      { v: 'Audio / Mic / Speaker', icon: 'audio', label: 'Audio / Mic / Speaker' },
      { v: 'Water Damage', icon: 'water', label: 'Water Damage' },
      { v: 'Data Recovery', icon: 'data', label: 'Data Recovery' },
      { v: 'Other', icon: 'other', label: 'Other' }
    ],
    iphone: [
      { v: 'Screen / Display', icon: 'screen', label: 'Screen / Display' },
      { v: 'Power / Battery / Charging', icon: 'battery', label: 'Power / Battery / Charging' },
      { v: 'Camera', icon: 'camera', label: 'Front or Rear Camera' },
      { v: 'Audio / Mic / Speaker', icon: 'audio', label: 'Audio / Mic / Speaker' },
      { v: 'Buttons', icon: 'iphone-buttons', label: 'Buttons' },
      { v: 'Connectivity', icon: 'connectivity', label: 'Connectivity' },
      { v: 'Rear Glass', icon: 'rear-glass', label: 'Rear Glass' },
      { v: 'Water Damage', icon: 'water', label: 'Water Damage' },
      { v: 'Data Recovery', icon: 'data', label: 'Data Recovery' },
      { v: 'Other', icon: 'other', label: 'Other' }
    ],
    ipad: [
      { v: 'Screen / Display', icon: 'screen', label: 'Screen / Display' },
      { v: 'Power / Battery / Charging', icon: 'battery', label: 'Power / Battery / Charging' },
      { v: 'Camera', icon: 'camera', label: 'Front or Rear Camera' },
      { v: 'Water Damage', icon: 'water', label: 'Water Damage' },
      { v: 'Data Recovery', icon: 'data', label: 'Data Recovery' },
      { v: 'Other', icon: 'other', label: 'Other' }
    ],
    watch: [
      { v: 'Screen / Display', icon: 'screen', label: 'Screen / Display' },
      { v: 'Power / Battery / Charging', icon: 'battery', label: 'Power / Battery / Charging' },
      { v: 'Rear Glass', icon: 'rear-glass', label: 'Rear Glass' },
      { v: 'Crown', icon: 'buttons', label: 'Crown' },
      { v: 'Water Damage', icon: 'water', label: 'Water Damage' },
      { v: 'Other', icon: 'other', label: 'Other' }
    ]
  };

  /* MacBook fault step: one tap per repair. fault is the internal S.fault key that
     the cart, hub and email already use. repairType = straight to its price.
     triage = the only faults that still ask a question first.
     Order = most picked first (PostHog, 90 days to 3 Dec 2026); Something else stays last. */
  var MAC_TILES = [
    { id: 'screen', icon: 'screen', label: 'Screen', fault: 'Screen / Display', repairType: 'screen' },
    { id: 'no-power', icon: 'power', label: 'No power or logic board', fault: 'Power / Battery / Charging', triage: true },
    { id: 'battery', icon: 'battery', label: 'Battery', fault: 'Power / Battery / Charging', repairType: 'battery' },
    { id: 'liquid', icon: 'water', label: 'Liquid damage', fault: 'Water Damage', triage: true },
    { id: 'keyboard', icon: 'keyboard', label: 'Keyboard', fault: 'Trackpad / Keyboard', repairType: 'keyboard' },
    { id: 'trackpad', icon: 'trackpad', label: 'Trackpad', fault: 'Trackpad / Keyboard', repairType: 'trackpad' },
    { id: 'charging-port', icon: 'plug', label: 'Charging port', fault: 'Power / Battery / Charging', repairType: 'charging-port' },
    { id: 'touch-bar', icon: 'touch-bar', label: 'Touch Bar', fault: 'Touch Bar', repairType: 'touch-bar' },
    { id: 'loudspeaker', icon: 'speaker', label: 'Speakers', fault: 'Audio / Mic / Speaker', repairType: 'loudspeaker', orDiagnostic: 'We test the speakers and the audio circuit, then email you a fixed quote.' },
    { id: 'front-camera', icon: 'camera', label: 'Camera', fault: 'Other', repairType: 'front-camera', orDiagnostic: 'We test the camera, its cable and the board, then email you a fixed quote.' },
    { id: 'data', icon: 'data', label: 'Data recovery', fault: 'Data Recovery', triage: true },
    { id: 'other', icon: 'other', label: 'Something else', fault: 'Other', triage: true }
  ];
  var BENCH_LINE = 'Our bench diagnostic checks your device before any extra work is carried out.';

  var FAULT_ICONS = {
    'trackpad': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 15h18M12 15v4"/></svg>',
    'plug': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M9 2v6M15 2v6M6 8h12v3a6 6 0 01-12 0V8zM12 17v5"/></svg>',
    'speaker': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4zM16.5 9a4 4 0 010 6M19 6.5a8 8 0 010 11"/></svg>',
    'power': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M12 3v9M6.3 6.8a8 8 0 1011.4 0"/></svg>',
    'screen': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>',
    'battery': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>',
    'keyboard': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M8 16h8"/></svg>',
    'touch-bar': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="9" width="20" height="6" rx="3"/><circle cx="7" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="17" cy="12" r="1"/></svg>',
    'audio': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z"/><path d="M19 10v2a7 7 0 01-14 0v-2M12 19v4M8 23h8"/></svg>',
    'camera': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></svg>',
    'rear-glass': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="5" y="2" width="14" height="20" rx="2"/><circle cx="12" cy="6" r="1.5"/><path d="M10 18h4"/></svg>',
    'buttons': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="8" r="2"/><circle cx="12" cy="16" r="2"/><rect x="7" y="3" width="10" height="18" rx="3"/></svg>',
    'iphone-buttons': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="2" width="10" height="20" rx="2.6"/><path d="M4.6 6.2v2.2M4.6 10.2v3.2M4.6 15.2v3.2M19.4 8.5v5"/></svg>',
    'mute-button': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="2" width="10" height="20" rx="2.6"/><path d="M4.6 6.2v2.4"/></svg>',
    'volume-button': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="2" width="10" height="20" rx="2.6"/><path d="M4.6 9.4v3.4M4.6 14.4v3.4"/></svg>',
    'power-button': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="2" width="10" height="20" rx="2.6"/><path d="M19.4 8v6"/></svg>',
    'water': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 2.69l5.66 5.66a8 8 0 11-11.31 0z"/></svg>',
    'data': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>',
    'other': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/></svg>',
    'connectivity': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M5 12.55a11 11 0 0114.08 0M8.53 16.11a6 6 0 016.95 0"/><circle cx="12" cy="20" r="1"/></svg>'
  };

  /* =============================================
     HANDLE SUFFIX MAP + REPAIR TYPE MAP
     ============================================= */
  var HANDLE_SUFFIX_MAP = {
    'screen-repair':'screen','display-screen-repair':'screen','original-screen-repair':'screen',
    'original-lcd-screen-no-screen-message-repair':'screen','lcd-display-repair':'screen',
    'glass-screen-repair':'screen','xdr-screen-repair':'screen','screen-glass-repair':'screen-glass',
    'dustgate-repair':'dustgate','flexgate-repair':'flexgate','battery-repair':'battery','battery':'battery',
    'charging-port-repair':'charging-port','charging-port':'charging-port','keyboard-repair':'keyboard',
    'trackpad-repair':'trackpad','touch-bar-repair':'touch-bar','loudspeaker-repair':'loudspeaker',
    'loudspeaker':'loudspeaker','earpiece-speaker-repair':'earpiece','microphone-repair':'microphone',
    'microphone':'microphone','rear-camera-repair':'rear-camera','rear-camera':'rear-camera',
    'rear-camera-lens-repair':'rear-camera-lens','rear-camera-lens':'rear-camera-lens',
    'front-camera-repair':'front-camera','front-camera':'front-camera','face-id-repair':'face-id',
    'rear-glass-repair':'rear-glass','housing-repair':'rear-glass','housing-rear-glass-repair':'rear-glass',
    'heart-rate-monitor-rear-glass-repair':'heart-rate-monitor','volume-button-repair':'volume-button',
    'volume-button':'volume-button','power-button-repair':'power-button','power-button':'power-button',
    'mute-button-repair':'mute-button','home-button-repair':'home-button','side-button-repair':'side-button',
    'crown-repair':'crown','diagnostic':'diagnostic'
  };

  var REPAIR_TYPE_TO_FAULT = {
    'screen':'Screen / Display','screen-glass':'Screen / Display','dustgate':'Screen / Display',
    'flexgate':'Screen / Display','battery':'Power / Battery / Charging','charging-port':'Power / Battery / Charging',
    'keyboard':'Trackpad / Keyboard','trackpad':'Trackpad / Keyboard','touch-bar':'Touch Bar',
    'loudspeaker':'Audio / Mic / Speaker','earpiece':'Audio / Mic / Speaker','microphone':'Audio / Mic / Speaker',
    'rear-camera':'Camera','rear-camera-lens':'Camera','front-camera':'Camera','face-id':'Camera',
    'rear-glass':'Rear Glass','heart-rate-monitor':'Rear Glass',
    'power-button':'Buttons','volume-button':'Buttons','mute-button':'Buttons',
    'crown':'Crown','diagnostic':'_diagnostic'
  };

  /* Repair types that share another type's issue cards. */
  var REPAIR_TYPE_ALIASES = { 'dustgate': 'screen', 'flexgate': 'screen' };

  /* Repair type key (screen, rear-camera-lens, ...) or fault name to the fault
     name this device uses in TS. Reads TS so each device keeps its own grouping
     (iPhone rear-camera-lens price pages stay on Rear Glass). alsoListed marks a
     second copy of the same repair, such as the lens under Camera. Null if none. */
  function faultForRepairType(device, key) {
    if (!key) return null;
    var faults = TS[device] || {};
    var raw = String(key).trim();
    if (faults[raw]) return raw;
    var k = raw.toLowerCase();
    var names = Object.keys(faults);
    for (var n = 0; n < names.length; n++) { if (names[n].toLowerCase() === k) return names[n]; }
    var want = [k];
    if (REPAIR_TYPE_ALIASES[k]) want.push(REPAIR_TYPE_ALIASES[k]);
    for (var w = 0; w < want.length; w++) {
      for (var f = 0; f < names.length; f++) {
        var list = faults[names[f]] || [];
        for (var i = 0; i < list.length; i++) {
          if (list[i].alsoListed) continue;
          if (list[i].repairType === want[w] && list[i].route === 'repair') return names[f];
        }
      }
    }
    var mapped = REPAIR_TYPE_TO_FAULT[k];
    return (mapped && faults[mapped]) ? mapped : null;
  }

  /* =============================================
     DEVICE COLOUR DATA
     ============================================= */
  var COLOR_HEX = {
    "Midnight":"#2c3e50","Starlight":"#f5f5dc","Red":"#e74c3c","Blue":"#3498db",
    "Purple":"#9b59b6","Yellow":"#f1c40f","Black":"#1c1c1c","White":"#f9f9f9",
    "Pink":"#ffc0cb","Teal":"#008080","Ultramarine":"#120a8f","Natural Titanium":"#bebebe",
    "Black Titanium":"#212121","White Titanium":"#f2f2f2","Desert Titanium":"#d2b48c",
    "Space Black":"#1a1a1a","Deep Purple":"#3c2a4d","Sierra Blue":"#9fb1bd","Alpine Green":"#505e4d",
    "Graphite":"#4b4e53","Gold":"#e3d0b1","Silver":"#e2e4e1","Midnight Green":"#4e5851",
    "Space Gray":"#535150","Cosmic Orange":"#e67e22","Mist Blue":"#a0d1e5","Sage":"#9db4a1",
    "Lavender":"#e6e6fa","Blue Titanium":"#4b6f86","Sky Blue":"#87CEEB",
    "Green":"#505e4d","Pacific Blue":"#2d4e5c","Deep Blue":"#1a3a5c",
    "Cloud White":"#f4f1ea","Light Gold":"#e6d3a3","Soft Pink":"#f3c6c8","Coral":"#ff6f61"
  };

  var IPHONE_COLORS = {
    "iPhone 17 Pro Max":["Silver","Cosmic Orange","Deep Blue"],
    "iPhone 17 Pro":["Silver","Cosmic Orange","Deep Blue"],
    "iPhone 17":["Black","White","Mist Blue","Sage","Lavender"],
    "iPhone Air":["Space Black","Cloud White","Light Gold","Sky Blue"],
    "iPhone 17e":["Black","White","Soft Pink"],
    "iPhone 16e":["Black","White"],
    "iPhone 16E":["Black","White"],
    "iPhone 16 Pro Max":["Black Titanium","White Titanium","Natural Titanium","Desert Titanium"],
    "iPhone 16 Pro":["Black Titanium","White Titanium","Natural Titanium","Desert Titanium"],
    "iPhone 16 Plus":["Black","White","Pink","Teal","Ultramarine"],
    "iPhone 16":["Black","White","Pink","Teal","Ultramarine"],
    "iPhone 15 Pro Max":["Black Titanium","White Titanium","Blue Titanium","Natural Titanium"],
    "iPhone 15 Pro":["Black Titanium","White Titanium","Blue Titanium","Natural Titanium"],
    "iPhone 15 Plus":["Black","Blue","Green","Yellow","Pink"],
    "iPhone 15":["Black","Blue","Green","Yellow","Pink"],
    "iPhone 14 Pro Max":["Silver","Gold","Space Black","Deep Purple"],
    "iPhone 14 Pro":["Silver","Gold","Space Black","Deep Purple"],
    "iPhone 14 Plus":["Midnight","Starlight","Red","Blue","Purple","Yellow"],
    "iPhone 14":["Midnight","Starlight","Red","Blue","Purple","Yellow"],
    "iPhone 13 Pro Max":["Graphite","Gold","Silver","Sierra Blue","Alpine Green"],
    "iPhone 13 Pro":["Graphite","Gold","Silver","Sierra Blue","Alpine Green"],
    "iPhone 13":["Red","Starlight","Midnight","Blue","Pink","Green"],
    "iPhone 13 Mini":["Red","Starlight","Midnight","Blue","Pink","Green"],
    "iPhone 12 Pro Max":["Silver","Graphite","Gold","Pacific Blue"],
    "iPhone 12 Pro":["Silver","Graphite","Gold","Pacific Blue"],
    "iPhone 12":["Black","White","Red","Green","Blue","Purple"],
    "iPhone 12 Mini":["Black","White","Red","Green","Blue","Purple"],
    "iPhone 11 Pro Max":["Silver","Space Gray","Gold","Midnight Green"],
    "iPhone 11 Pro":["Silver","Space Gray","Gold","Midnight Green"],
    "iPhone 11":["Purple","Green","Yellow","Black","White","Red"],
    "iPhone SE 3rd Gen":["Midnight","Starlight","Red"],
    "iPhone SE 2nd Gen":["Black","White","Red"],
    "iPhone Xs Max":["Gold","Space Gray","Silver"],
    "iPhone Xs":["Gold","Space Gray","Silver"],
    "iPhone XR":["Black","White","Blue","Yellow","Coral","Red"],
    "iPhone X":["Silver","Space Gray"]
  };

  var MACBOOK_COLORS = {
    "A1932":["Space Gray","Gold","Silver"],"A2179":["Space Gray","Gold","Silver"],
    "A2337":["Space Gray","Gold","Silver"],"A2681":["Silver","Starlight","Space Gray","Midnight"],
    "A2941":["Silver","Starlight","Space Gray","Midnight"],"A3113":["Silver","Starlight","Space Gray","Midnight"],
    "A3114":["Silver","Starlight","Space Gray","Midnight"],"A3240":["Silver","Starlight","Sky Blue","Midnight"],
    "A3241":["Silver","Starlight","Sky Blue","Midnight"],
    "A2141":["Silver","Space Gray"],"A2485":["Silver","Space Gray"],"A2780":["Silver","Space Gray"],
    "A1707":["Silver","Space Gray"],"A1990":["Silver","Space Gray"],"A1989":["Silver","Space Gray"],
    "A1706":["Silver","Space Gray"],"A1708":["Silver","Space Gray"],"A2251":["Silver","Space Gray"],
    "A2289":["Silver","Space Gray"],"A2159":["Silver","Space Gray"],"A2338":["Silver","Space Gray"],
    "A2779":["Silver","Space Gray"],"A2918":["Silver","Space Gray"],"A2992":["Silver","Space Gray"],
    "A2442":["Silver","Space Gray"],
    "A2991":["Silver","Space Black"],"A2996":["Silver","Space Black"],"A2998":["Silver","Space Black"],
    "A3401":["Silver","Space Black"],"A3185":["Silver","Space Black"],"A3403":["Silver","Space Black"],
    "A3186":["Silver","Space Black"],"A3112":["Silver","Space Black"]
  };

  function getDeviceColors(device, model, repairType) {
    var needsColor = (device === 'iphone' && (repairType === 'rear-glass' || repairType === 'rear-camera-lens')) ||
                     (device === 'macbook' && repairType === 'trackpad') ||
                     (device === 'macbook' && repairType === 'screen' && modelIs15InchMacBookPro(model));
    if (!needsColor || !model) return null;

    if (device === 'iphone') {
      var colors = IPHONE_COLORS[model];
      if (!colors) {
        var keys = Object.keys(IPHONE_COLORS);
        for (var i = 0; i < keys.length; i++) {
          if (model.indexOf(keys[i]) !== -1 || keys[i].indexOf(model) !== -1) { colors = IPHONE_COLORS[keys[i]]; break; }
        }
      }
      return colors || null;
    }

    if (device === 'macbook') {
      var aMatches = model.match(/A\d{4}/g);
      if (aMatches) {
        for (var j = 0; j < aMatches.length; j++) {
          if (MACBOOK_COLORS[aMatches[j]]) return MACBOOK_COLORS[aMatches[j]];
        }
      }
      return null;
    }

    return null;
  }

  function buildChoiceCards(opt, label, choices) {
    if (!choices || !choices.length) return '';
    var h = '<div class="qw-opt-section"><div class="qw-opt-label">' + esc(label) + '</div><div class="qw-opt-row">';
    choices.forEach(function(choice) {
      h += '<div class="qw-opt-card" data-opt="' + esc(opt) + '" data-add="0" data-value="' + esc(choice.value) + '" tabindex="0">' +
        '<div class="qw-opt-name">' + esc(choice.label) + '</div></div>';
    });
    return h + '</div></div>';
  }

  function selectedChoice(opt) {
    var card = document.querySelector('.qw-opt-card.sel[data-opt="' + opt + '"]');
    return card ? (card.getAttribute('data-value') || '') : '';
  }

  function buildColorSelector(colors) {
    if (!colors || !colors.length) return '';
    var h = '<div class="qw-opt-section"><div class="qw-opt-label">What colour is your device?</div><div class="qw-color-grid" id="qwColorGrid">';
    colors.forEach(function(c) {
      var hex = COLOR_HEX[c] || '#ccc';
      h += '<div class="qw-color-btn" data-color="' + esc(c) + '" tabindex="0">' +
        '<div class="qw-color-swatch" style="background-color:' + hex + '"></div>' +
        '<span class="qw-color-name">' + esc(c) + '</span></div>';
    });
    h += '</div></div>';
    return h;
  }

  function wireColorSelector(container) {
    var grid = container.querySelector('#qwColorGrid');
    if (!grid) return;
    grid.querySelectorAll('.qw-color-btn').forEach(function(btn) {
      wireA11y(btn, 'Select ' + btn.dataset.color);
      btn.onclick = function() {
        grid.querySelectorAll('.qw-color-btn').forEach(function(b) { b.classList.remove('sel'); });
        btn.classList.add('sel');
      };
    });
  }

  /* =============================================
     STATE
     ============================================= */
  var S = { device: null, model: null, modelGroup: null, fault: null, issue: null, step: 1, collectionHandle: null, preFault: null, route: null, repairType: null, entrySource: null , preVariantId: null, preRepairType: null, liquidDeviceUsable: null };
  var _collectionCache = {}, _productCache = {}, _repairsMap = {}, _collectionProducts = [], _trackedSteps = {}, _trackedOps = {};
  var _stepStartTime = Date.now();
  var _suppressScroll = false;
  var _entryTracked = false;
  var _resolutionSeen = false;
  var _resolutionConverted = false;
  var _liquidGate = null;
  var _liquidIssue = null;
  var _resIssue = null;      /* issue behind the open quote card */
  var _triageTile = null;    /* MacBook tile whose short list is open */
  var _directPick = false;   /* fault tile went straight to the quote: Back returns to the faults */
  var _lead = null;          /* Option C details, kept in memory only */

  function clearResolutionState() {
    _resolutionSeen = false;
    _resolutionConverted = false;
    _liquidGate = null;
    _liquidIssue = null;
    S.liquidDeviceUsable = null;
  }

  function clearTrackedStepsAfter(step) {
    Object.keys(_trackedSteps).forEach(function(key) {
      if (key === 'resolution') {
        if (step <= 4) delete _trackedSteps[key];
        return;
      }
      var n = parseInt(key, 10);
      if (!isNaN(n) && n > step) delete _trackedSteps[key];
    });
    if (step <= 4) clearResolutionState();
  }

  function buildWizardTrackPayload(extra) {
    var payload = {
      device: S.device,
      model: S.model,
      fault: S.fault,
      issue: S.issue,
      route: S.route || null,
      repairType: S.repairType || null,
      entrySource: S.entrySource || null,
      funnel_variant: funnelVariant()
    };
    if (extra) {
      Object.keys(extra).forEach(function(key) {
        if (extra[key] !== undefined) payload[key] = extra[key];
      });
    }
    return payload;
  }
  function trackWizardGA4(eventName, extra) {
    if (typeof window.gtag !== 'function') return;
    window.gtag('event', eventName, buildWizardTrackPayload((function() {
      var payload = {
        wizard_name: 'quote_wizard',
        page_location: window.location.href,
        page_path: window.location.pathname,
        page_title: document.title
      };
      if (extra) {
        Object.keys(extra).forEach(function(key) {
          if (extra[key] !== undefined) payload[key] = extra[key];
        });
      }
      return payload;
    })()));
  }

  function trackWizardGA4Once(key, eventName, extra) {
    var ga4Key = 'ga4:' + key;
    if (_trackedOps[ga4Key]) return;
    _trackedOps[ga4Key] = true;
    trackWizardGA4(eventName, extra);
  }

  function trackWizardStart(extra) {
    trackWizardGA4Once('wizard_start', 'wizard_start', extra);
  }

  function trackWizardStepComplete(stepName, stepNumber, extra) {
    var payload = {
      step_name: stepName,
      step_number: stepNumber
    };
    if (extra) {
      Object.keys(extra).forEach(function(key) {
        if (extra[key] !== undefined) payload[key] = extra[key];
      });
    }
    trackWizardGA4('step_complete', payload);
  }

  function trackWizardSubmit(submissionType, extra) {
    var payload = {
      submission_type: submissionType
    };
    if (extra) {
      Object.keys(extra).forEach(function(key) {
        if (extra[key] !== undefined) payload[key] = extra[key];
      });
    }
    trackWizardGA4('wizard_submit', payload);
  }

  function trackWizardFormStart(formName, extra) {
    var payload = {
      form_name: formName
    };
    if (extra) {
      Object.keys(extra).forEach(function(key) {
        if (extra[key] !== undefined) payload[key] = extra[key];
      });
    }
    trackWizardGA4Once('form_start:' + formName, 'form_start', payload);
  }

  function trackWizardFormSubmit(formName, extra) {
    var payload = {
      form_name: formName
    };
    if (extra) {
      Object.keys(extra).forEach(function(key) {
        if (extra[key] !== undefined) payload[key] = extra[key];
      });
    }
    trackWizardGA4('form_submit', payload);
    trackWizardGA4('generate_lead', payload);
  }

  function getWizardTotalValue() {
    var totalEl = document.getElementById('qwPriceTotal');
    if (totalEl) {
      var parsed = parseFloat((totalEl.textContent || '').replace(/[^0-9.]/g, ''));
      if (!isNaN(parsed)) return parsed;
    }
    var resCard = document.getElementById('qwResCard');
    if (!resCard) return 0;
    var fallback = parseFloat(resCard.dataset.base || '0');
    return isNaN(fallback) ? 0 : fallback;
  }


  function trackWizardStep(step, extra) {
    if (!window.posthog) return;
    var key = String(step);
    if (_trackedSteps[key]) return;
    _trackedSteps[key] = true;
    var payload = {
      step: step,
      duration: Date.now() - _stepStartTime
    };
    if (extra) {
      Object.keys(extra).forEach(function(key) {
        if (extra[key] !== undefined) payload[key] = extra[key];
      });
    }
    posthog.capture('wizard_step', buildWizardTrackPayload(payload));
  }

  function trackWizardEvent(eventName, extra) {
    if (!window.posthog) return;
    posthog.capture(eventName, buildWizardTrackPayload(extra));
  }

  function trackWizardEventOnce(key, eventName, extra) {
    if (!window.posthog || _trackedOps[key]) return;
    _trackedOps[key] = true;
    trackWizardEvent(eventName, extra);
  }

  function courierTrackExtra(quote, extra) {
    var payload;
    if (window.ICorrectCourier && typeof window.ICorrectCourier.courierFunnelExtra === 'function') {
      payload = window.ICorrectCourier.courierFunnelExtra(quote, extra);
    } else {
      payload = extra ? Object.assign({}, extra) : {};
      delete payload.postcode;
    }
    /* Workshop drop-off is its own service in the funnel. */
    if (payload && selectedServiceKind() === 'workshop') payload.service = 'walk-in';
    return payload;
  }

  function trackCourierQuoteEvents(quote) {
    if (!quote || (!quote.outward && visiting())) return;
    var extra = courierTrackExtra(quote);
    if (!quote.outward) {
      trackWizardEventOnce('svc:outside', 'wizard_service_selected', { service: 'mail-in', adjustment: extra.adjustment, total: extra.total, band: null, london: false });
      return;
    }
    var outward = extra.outward;
    trackWizardEventOnce('pc:' + outward + ':' + String(extra.band), 'wizard_postcode_entered', {
      outward: extra.outward,
      band: extra.band
    });
    if (quote.service === 'courier' && quote.band) {
      trackWizardEventOnce(
        'quoted:' + outward + ':' + quote.band + ':' + quote.tier + ':' + quote.adjustment + ':' + quote.total,
        'wizard_courier_quoted',
        extra
      );
    }
    if (quote.forcedMailIn || !quote.band) {
      trackWizardEventOnce('ooa:' + outward, 'wizard_out_of_area', {
        outward: extra.outward,
        band: null
      });
    }
    var service = quote.service === 'mail-in' ? 'mail-in' : 'courier';
    trackWizardEventOnce('svc:' + outward + ':' + service, 'wizard_service_selected', {
      service: service,
      adjustment: extra.adjustment,
      total: extra.total,
      band: extra.band
    });
    if (service === 'mail-in') {
      trackWizardEventOnce('mailin:' + outward, 'wizard_mailin_confirmed', extra);
    }
  }

  function trackSlotSelected() {
    if (!_collectionSlot.date || !_collectionSlot.part) return;
    var extra = courierTrackExtra(_courierQuote, {
      collection_date: _collectionSlot.date.iso,
      collection_window: _collectionSlot.part.id,
      collection_window_label: _collectionSlot.part.windowLabel
        || ((_collectionSlot.part.label || '') + ' ' + (_collectionSlot.part.detail || '')).trim()
    });
    trackWizardEventOnce(
      'slot:' + extra.collection_date + ':' + extra.collection_window,
      'wizard_slot_selected',
      extra
    );
  }

  function trackWizardProceed() {
    var svcKind = selectedServiceKind();
    var service = svcKind === 'mailin' ? 'mail-in' : (svcKind === 'workshop' ? 'walk-in' : 'courier');
    trackWizardEvent('wizard_proceed', courierTrackExtra(_courierQuote, {
      service: service,
      total: getWizardTotalValue()
    }));
  }

  function trackWizardEntry(source, extra) {
    S.entrySource = source;
    if (_entryTracked) return;
    _entryTracked = true;
    trackWizardEvent('wizard_entry', (function() {
      var payload = { entrySource: source };
      if (extra) {
        Object.keys(extra).forEach(function(key) {
          if (extra[key] !== undefined) payload[key] = extra[key];
        });
      }
      return payload;
    })());
  }

  /* =============================================
     TRIAGE/ISSUE DATA (updated: Batch 2)
     ============================================= */
  var TS = {
    macbook: {
      'Screen / Display': [
        { label: 'Cracked or shattered screen', route: 'repair', repairType: 'screen', noTrueTone: true, copy: 'We replace your damaged MacBook screen with a genuine Apple display.' },
        { label: 'Cracked or shattered screen', route: 'repair', repairType: 'screen', trueToneOnly: true, copy: 'We replace your damaged MacBook screen with a genuine Apple display and keep True Tone working.' },
        { label: 'Thick bands, artefacts, or distortion', route: 'repair', repairType: 'screen', copy: 'Lines or colour issues on your display typically mean the display panel needs replacing. We use genuine displays with full colour calibration.', dustgateCheck: true },
        { label: 'Dead pixels or bright spots', route: 'repair', repairType: 'screen', copy: 'Dead or stuck pixels are a fault within the panel. We replace the display with a genuine Apple one.' },
        { label: 'No image, backlight on, external monitor works', route: 'repair', repairType: 'screen', copy: 'If your MacBook screen is not completely black but shows a blue or purple tint when the brightness is turned all the way up, while the MacBook still works normally on an external monitor, the LCD panel has failed and needs to be replaced. We complete the repair by replacing the LCD panel with a genuine Apple one and configuring it so all of the screen\u2019s original functionality is retained.' },
        { label: 'No image, no backlight or no external picture', route: 'diagnostic', repairType: 'diagnostic', copy: 'If your MacBook powers on but the screen stays completely black with no tint, no backlight, and nothing appears on an external monitor either, the fault could be with the display or the logic board.' },
        { label: 'Backlight fading or dim at angle', route: 'repair', repairType: 'screen', flexgateModelsOnly: true, flexgateCheck: true, copy: 'The backlight fading, or going dim when you tilt the screen, means the display panel has failed. We\'ll quote a display panel replacement.' },
        { label: 'Backlight fading or dim at angle', route: 'repair', repairType: 'screen', notFlexgateModels: true, copy: 'The backlight fading, or going dim when you tilt the screen, means the display panel has failed. We\'ll quote a display panel replacement. Flexgate only used to occur on the 13-inch A1706 (2016–2018), the 13-inch A1708 (2016–2017), and the 15-inch A1707 (2016–2017).' }
      ],
      'Power / Battery / Charging': [
        { label: 'Battery draining quickly', route: 'repair', repairType: 'battery', copy: 'We fit an original-specification battery with working battery health reporting.' },
        { label: '"Service Recommended" warning', route: 'repair', repairType: 'battery', copy: 'The "Service Recommended" warning means macOS has flagged the battery for replacement. We fit an original-specification battery with working battery health reporting.' },
        { label: 'Battery swollen or expanding', route: 'repair', repairType: 'battery', copy: 'We safely remove the swollen battery and fit a replacement.', urgent: true },
        { label: 'Won\'t turn on', route: 'diagnostic', repairType: 'diagnostic', copy: 'A MacBook showing no signs of life can have a fault with the battery, charging ports or logic board. For this reason, we need to carry out a full diagnostic to confirm exactly what has failed before quoting the repair.' },
        { label: 'Random shutdowns or reboots', route: 'diagnostic', repairType: 'diagnostic', copy: 'A MacBook that randomly shuts down or restarts can have several possible causes. Because the fault is intermittent, we need to run a full diagnostic and stress test the device to reproduce it and confirm the actual cause before quoting the repair.' },
        { label: 'Device powers on, but will not charge', route: 'repair', repairType: 'charging-port', copy: 'The MacBook turns on but will not charge. We\'ll replace the charging port and test it. If the logic board is the cause, we\'ll tell you before any extra work.' }
      ],
      'Trackpad / Keyboard': [
        { label: 'Keys not responding', route: 'repair', repairType: 'keyboard', copy: 'We replace the keyboard using genuine Apple keys. If testing reveals liquid damage, we\'ll contact you before any additional work.' },
        { label: 'Sticky, stuck, or crunchy keys', route: 'repair', repairType: 'keyboard', copy: 'We replace the keyboard using genuine Apple keys. If testing reveals liquid damage, we\'ll contact you before any additional work.' },
        { label: 'Trackpad not clicking', route: 'repair', repairType: 'trackpad', copy: 'A trackpad that won\'t click can be faulty or under pressure from a swollen battery. This quote covers the trackpad repair. We\'ll check the battery when the MacBook arrives and let you know if it is the cause.' },
        { label: 'Ghost typing or phantom input', route: 'repair', repairType: 'keyboard', copy: 'We replace the keyboard using genuine Apple keys. If testing reveals liquid damage, we\'ll contact you before any additional work.' },
        { label: 'Missing or broken keycap', route: 'repair', repairType: 'keyboard', copy: 'A physically broken or missing keycap means the keyboard mechanism is likely damaged too. We replace the keyboard using genuine Apple keys.' },
        { label: 'Physically damaged trackpad', route: 'repair', repairType: 'trackpad', copy: 'We replace the damaged trackpad with a genuine Apple one.' }
      ],
      'Touch Bar': [
        { label: 'Touch Bar not responding or frozen', route: 'repair', repairType: 'touch-bar', copy: 'A frozen Touch Bar usually means that the module failed. We fix the issue by replacing it.' },
        { label: 'Touch Bar flickering or displaying incorrectly', route: 'repair', repairType: 'touch-bar', copy: 'We replace the Touch Bar panel to fix flickering or display faults.' },
        { label: 'Touch Bar cracked or physically damaged', route: 'repair', repairType: 'touch-bar', copy: 'We replace the cracked Touch Bar module.' }
      ],
      'Audio / Mic / Speaker': [
        { label: 'No sound from speakers', route: 'contact', repairType: null, copy: 'Tell us what happens when you try to play sound. We\'ll confirm the repair options and cost for your MacBook.' },
        { label: 'Crackling or distorted audio', route: 'contact', repairType: null, copy: 'Distorted audio can come from the speaker or its circuit. Get in touch so we can check which repair you need.' },
        { label: 'Microphone not working', route: 'contact', repairType: null, copy: 'Get in touch about the microphone fault. We\'ll confirm whether a parts replacement is available for your model.' }
      ],
      'Water Damage': [
        { label: 'Spilled liquid recently (within 24 hours)', route: 'diagnostic', repairType: 'diagnostic', copy: 'Time is critical with liquid damage. We can\'t quote the full repair until we\'ve opened it, cleaned with ultrasonic, and seen what\'s affected.', urgent: true },
        { label: 'Spilled liquid (more than 24 hours ago)', route: 'diagnostic', repairType: 'diagnostic', copy: 'Liquid causes corrosion to spread. We inspect the MacBook internally to see what needs repairing or replacing.' },
        { label: 'Partial failure after liquid exposure', route: 'diagnostic', repairType: 'diagnostic', copy: 'When some functions still work after a spill, specific circuits are damaged. We can\'t quote the full repair until we\'ve mapped what\'s affected.' },
        { label: 'MacBook was submerged', route: 'diagnostic', repairType: 'diagnostic', copy: 'Full submersion needs a strip-down before we can quote. Bring it in without charging or turning it on. We\'ll assess and email the repair options.', urgent: true }
      ],
      'Data Recovery': [
        { label: 'Drive not mounting or not detected', route: 'diagnostic', repairType: 'diagnostic', copy: 'We check the storage drive, its connection and the logic board to find out why the drive isn\'t being detected.' },
        { label: 'Accidentally deleted files', route: 'contact', repairType: null, copy: 'Recovering deleted files depends on the type of storage in your MacBook. Get in touch so we can explain the options.' },
        { label: 'MacBook dead, need data', route: 'diagnostic', repairType: 'diagnostic', copy: 'If your MacBook won\'t turn on but you need the data, we\'ll diagnose the board. In many cases we can repair it enough to extract the data.' }
      ],
      'Other': [
        { label: 'Overheating or fans running loud', route: 'contact', repairType: null, copy: 'Heat and fan noise are often dust or dried thermal paste. Get in touch and we\'ll confirm the clean-and-service option for your model.' },
        { label: 'Slow performance', route: 'contact', repairType: null, copy: 'Performance issues are often software-related. Get in touch and we\'ll help work out whether it\'s hardware or software.' },
        { label: 'Something else', route: 'contact', repairType: null, copy: 'Describe the issue and we\'ll get back to you with the best repair option.' }
      ]
    },
    iphone: {
      'Screen / Display': [
        { label: 'Cracked glass (touch still works)', route: 'repair', repairType: 'screen', lcdOnly: true, copy: 'We replace the cracked screen with a genuine Apple LCD display and configure it so it is recognised in iOS Settings.' },
        { label: 'Cracked glass (touch still works)', route: 'repair', repairType: 'screen', oledOnly: true, copy: 'We replace the cracked screen with a genuine Apple OLED display and configure it so it is recognised in iOS Settings.' },
        { label: 'Touch not responding', route: 'repair', repairType: 'screen', copy: 'A dead touchscreen means the digitiser is damaged. A genuine screen replacement will restore full touch functionality.' },
        { label: 'Lines, discolouration, or green line', route: 'repair', repairType: 'screen', copy: 'Display lines or colour shifting indicate panel damage. A genuine screen replacement will fix it.' },
        { label: 'Black screen (phone still vibrates/rings)', route: 'repair', repairType: 'screen', copy: 'If your phone vibrates or makes sounds but the screen is black, the display has failed. A screen replacement will bring it back.' },
        { label: 'No display, no response', route: 'diagnostic', repairType: 'diagnostic', copy: 'If your iPhone shows no signs of life, it could be the display, battery, or logic board. We can\'t quote the full repair until we\'ve tested it.' }
      ],
      'Power / Battery / Charging': [
        { label: 'Battery drains fast', route: 'repair', repairType: 'battery', copy: 'Your battery has degraded below healthy capacity. We\'ll replace it with a genuine Apple battery and your battery health will read accurately again.' },
        { label: 'Won\'t turn on', route: 'diagnostic', repairType: 'diagnostic', copy: 'An iPhone that won\'t power on could be the battery, charging circuit, or logic board. Try a hard reset first: press Volume Up, press Volume Down, then hold the side button until the Apple logo appears. We can\'t quote the full repair until we\'ve looked.' },
        { label: 'Random shutdowns or reboots', route: 'diagnostic', repairType: 'diagnostic', copy: 'Unexpected shutdowns can be the battery or the logic board. We can\'t quote the full repair until we\'ve looked.' },
        { label: 'Swollen battery', route: 'repair', repairType: 'battery', copy: 'We\'ll replace the battery safely.', urgent: true },
        { label: 'Device powers on, but will not charge', route: 'repair', repairType: 'charging-port', faceIdOnly: true, copy: 'If the iPhone turns on and charges with a wireless charger, but the port does nothing, the charging port is the fault. We\'ll replace it and test charging.' },
        { label: 'Device powers on, but will not charge', route: 'repair', repairType: 'charging-port', noFaceIdOnly: true, copy: 'The iPhone turns on but will not charge from the port. We\'ll replace the charging port and test it. If the board is the cause, we\'ll tell you before any extra work.' },
        { label: 'Charges, but won\'t connect to a computer', route: 'repair', repairType: 'charging-port', copy: 'We\'ll replace the charging port, which usually fixes this, and confirm the fault during the repair. If it turns out the issue is with the logic board instead, we\'ll let you know and send you a quote before doing anything further. Nothing extra is ever done without your go-ahead.' }
      ],
      'Camera': [
        { label: 'Back camera blurry or shaking', route: 'repair', repairType: 'rear-camera', copy: 'A blurry or shaking back camera usually means the stabilisation system has failed. We\'ll replace the rear camera module.' },
        { label: 'Back camera: no preview or it freezes', route: 'diagnostic', repairType: 'diagnostic', copy: 'A black preview, or a back camera that freezes or crashes, can be the module or the board. We can\'t quote the full repair until we\'ve looked.' },
        { label: 'Front camera: Face ID error or TrueDepth message', route: 'repair', repairType: 'front-camera', faceIdOnly: true, copy: 'A TrueDepth camera message in Settings, or a Face ID error, means the front camera module needs replacing. The Face ID module needs to be ordered directly from Apple, so this repair takes 5-7 working days.' },
        { label: 'Front camera not working', route: 'repair', repairType: 'front-camera', noFaceIdOnly: true, copy: 'We replace the faulty front camera module.' },
        { label: 'Front camera: no preview or it freezes', route: 'diagnostic', repairType: 'diagnostic', copy: 'A black preview, or a front camera that freezes or crashes, can be the module or the board. We can\'t quote the full repair until we\'ve inspected both.' },
        { label: 'Condensation in camera', route: 'diagnostic', repairType: 'diagnostic', copy: 'Moisture inside the camera is a sign of liquid or a broken seal. We can\'t quote the full repair until we\'ve checked for internal corrosion.' },
        { label: 'Camera lens cover cracked', route: 'repair', repairType: 'rear-camera-lens', alsoListed: true, copy: 'A cracked camera lens cover lets dust and moisture in. We\'ll replace the lens cover to protect your cameras.' }
      ],
      'Audio / Mic / Speaker': [
        { label: 'No sound or low volume from speaker', route: 'repair', repairType: 'loudspeaker', copy: 'The loudspeaker module has likely failed. We\'ll replace it to restore full volume and clarity.' },
        { label: 'Earpiece quiet or silent during calls', route: 'repair', repairType: 'earpiece', copy: 'The earpiece speaker needs replacing. A quick swap will fix this.' },
        { label: 'Microphone not picking up voice', route: 'repair', repairType: 'microphone', copy: 'We\'ll quote a microphone replacement. If more than one mic or a flex is involved, we\'ll confirm that once the phone is here.' }
      ],
      'Buttons': [
        { label: 'Power button stuck or not responding', icon: 'power-button', route: 'repair', repairType: 'power-button', copy: 'The power button is stuck, loose, or does nothing. We\'ll replace the power button.' },
        { label: 'Volume buttons stuck or not responding', icon: 'volume-button', route: 'repair', repairType: 'volume-button', copy: 'The volume buttons are stuck, loose, or do nothing. We\'ll replace the volume buttons.' },
        { label: 'Mute switch stuck or not clicking', icon: 'mute-button', route: 'repair', repairType: 'mute-button', copy: 'The mute switch is stuck or will not click over. We\'ll replace the mute switch.' }
      ],
      'Rear Glass': [
        { label: 'Cracked back glass', route: 'repair', repairType: 'rear-glass', copy: 'We replace the rear glass with a genuine Apple housing in your original colour.' },
        { label: 'Camera lens cover cracked', route: 'repair', repairType: 'rear-camera-lens', copy: 'A cracked camera lens cover lets dust and moisture in. We\'ll replace the lens cover to protect your cameras.' }
      ],
      'Water Damage': [
        { label: 'Dropped in liquid (within 24 hours)', route: 'diagnostic', repairType: 'diagnostic', copy: 'Don\'t try to charge or turn on your iPhone. We\'ll open it up, perform an ultrasonic clean, and assess the damage.', urgent: true },
        { label: 'Liquid damage (more than 24 hours ago)', route: 'diagnostic', repairType: 'diagnostic', copy: 'Liquid causes corrosion that spreads over time. We need to open the phone, clean the corrosion, and check each circuit.' }
      ],
      'Data Recovery': [
        { label: 'Phone dead, need data', route: 'diagnostic', repairType: 'diagnostic', copy: 'We can attempt a data recovery repair to get the phone working long enough to back up. Success depends on the fault.' },
        { label: 'Forgotten passcode', route: 'dismiss', repairType: null, copy: 'We can\'t bypass an iPhone passcode or iCloud lock. If you\'re the original owner, Apple Support can help with account recovery.' }
      ],
      'Connectivity': [
        { label: 'No signal / "No Service" / "SOS only"', route: 'diagnostic', repairType: 'diagnostic', copy: 'Loss of cellular signal could be an antenna, baseband chip, or SIM reader. Book a diagnostic and we\'ll identify the fault before quoting a repair.' },
        { label: 'eSIM not detected', route: 'diagnostic', repairType: 'diagnostic', esimOnly: true, copy: 'A missing eSIM or "No SIM" message can be the eSIM profile or the board. There is no SIM tray on this iPhone. Book a diagnostic and we\'ll identify it before quoting a repair.' },
        { label: 'SIM not detected', route: 'diagnostic', repairType: 'diagnostic', simTrayOnly: true, copy: 'A missing SIM or "No SIM" message can be the tray, the reader, or the board. Book a diagnostic and we\'ll identify it before quoting a repair.' },
        { label: 'WiFi not connecting or greyed out', route: 'diagnostic', repairType: 'diagnostic', copy: 'A greyed-out WiFi toggle usually means a hardware fault on the logic board. Book a diagnostic and we\'ll confirm it before quoting a repair.' },
        { label: 'Bluetooth not working', route: 'diagnostic', repairType: 'diagnostic', copy: 'Bluetooth and WiFi share the same chip on iPhones. Book a diagnostic and we\'ll confirm the fault before quoting a repair.' },
        { label: 'Apple Pay / NFC not working', route: 'diagnostic', repairType: 'diagnostic', copy: 'We\'ll run a diagnostic to find the cause and send you a quote before doing any work.' },
        { label: 'Won\'t activate', route: 'diagnostic', repairType: 'diagnostic', copy: 'We\'ll run a diagnostic to find out what\'s causing it and send you a quote before doing any work.' }
      ],
      'Other': [
        { label: 'Vibration not working', route: 'contact', repairType: null, copy: 'The Taptic Engine may have failed. Get in touch and we\'ll confirm whether we can repair it for your model.' },
        { label: 'General diagnostic', route: 'diagnostic', repairType: 'diagnostic', copy: 'Not sure what\'s wrong, or want a second opinion? We\'ll run a full diagnostic and send you our findings with a quote before doing any work.' },
        { label: 'Board fault confirmed elsewhere', route: 'diagnostic', repairType: 'diagnostic', copy: 'We\'ll run our own diagnostic to confirm the fault and whether it can be repaired. You\'ll get our findings and a quote before we do anything.' },
        { label: 'Several parts damaged', route: 'contact', repairType: null, copy: 'If your device has a bent frame or more than one broken part, get in touch and we\'ll put together a quote for everything it needs.' },
        { label: 'Software issue', route: 'diagnostic', repairType: 'diagnostic', copy: 'Stuck on the Apple logo, restarting, or showing a restore or update error? We\'ll diagnose the cause and confirm the fix and price before going ahead.' },
        { label: 'Something else', route: 'contact', repairType: null, copy: 'Describe the issue and we\'ll get back to you with the best repair option.' }
      ]
    },
    ipad: {
      'Screen / Display': [
        { label: 'Cracked glass only (display still works)', route: 'repair', repairType: 'screen-glass', copy: 'We replace the cracked outer glass while keeping the working display.' },
        { label: 'Cracked glass only (display still works)', route: 'repair', repairType: 'screen', onlyWhenMissing: 'screen-glass', copy: 'The glass and display are bonded together on this model, so we replace the complete screen.' },
        { label: 'Touch not responding', route: 'repair', repairType: 'screen', copy: 'We replace the faulty touchscreen with a genuine display to restore touch response.' },
        { label: 'Blotches, lines, or a damaged display', route: 'repair', repairType: 'screen', copy: 'Blotches and lines affect the display itself. We need to replace the actual display panel.' },
        { label: 'Black screen (sound or buttons still work)', route: 'repair', repairType: 'screen', copy: 'If the iPad still responds, it means the display has failed. We fix the issue by installing a genuine Apple screen.' },
        { label: 'No display, no response', route: 'diagnostic', repairType: 'diagnostic', copy: 'If the iPad shows no signs of life, it could be the display, battery, or logic board. We can\'t quote the full repair until we\'ve tested it.' }
      ],
      'Power / Battery / Charging': [
        { label: 'Battery drains quickly', route: 'repair', repairType: 'battery', copy: 'Your iPad battery has degraded. We\'ll replace it with an original-spec battery.' },
        { label: 'Won\'t turn on', route: 'diagnostic', repairType: 'diagnostic', ipadHomeButton: true, copy: 'An iPad that won\'t power on could be the battery, charging port, or logic board. Try a hard reset first: hold the top button and the Home button until the Apple logo appears. We can\'t quote the full repair until we\'ve looked.' },
        { label: 'Won\'t turn on', route: 'diagnostic', repairType: 'diagnostic', ipadNoHomeButton: true, copy: 'An iPad that won\'t power on could be the battery, charging port, or logic board. Try a hard reset first: press Volume Up, press Volume Down, then hold the top button until the Apple logo appears. We can\'t quote the full repair until we\'ve looked.' },
        { label: 'Battery swollen or screen lifting', route: 'repair', repairType: 'battery', copy: 'A swollen battery is pushing the screen away from the frame. We\'ll safely remove it and fit a replacement.', urgent: true },
        { label: 'Device powers on, but will not charge', route: 'repair', repairType: 'charging-port', copy: 'The iPad turns on but will not charge from the port. We\'ll replace the charging port and test it. If the board is the cause, we\'ll tell you before any extra work.' },
        { label: 'Charges, but won\'t connect to a computer', route: 'repair', repairType: 'charging-port', copy: 'We\'ll replace the charging port, which usually fixes this, and confirm the fault during the repair. If it turns out the issue is with the logic board instead, we\'ll let you know and send you a quote before doing anything further. Nothing extra is ever done without your go-ahead.' }
      ],
      'Camera': [],
      'Water Damage': [
        { label: 'Dropped in liquid (within 24 hours)', route: 'diagnostic', repairType: 'diagnostic', copy: 'Time is critical. We\'ll open the iPad, clean affected components with ultrasonic cleaning, and assess which parts need replacing. Don\'t try to charge it.', urgent: true },
        { label: 'Liquid damage (more than 24 hours ago)', route: 'diagnostic', repairType: 'diagnostic', copy: 'Corrosion spreads over time even after the device dries out. We need to open it, clean the corrosion, and check each circuit.' },
        { label: 'Partial failure after liquid exposure', route: 'diagnostic', repairType: 'diagnostic', copy: 'When some functions still work after a spill, specific circuits are damaged. A diagnostic will map exactly what needs repair.' },
        { label: 'iPad was submerged', route: 'diagnostic', repairType: 'diagnostic', copy: 'Full submersion causes widespread corrosion. Bring it in without charging or turning it on. We\'ll do a full strip-down and assessment.', urgent: true }
      ],
      'Data Recovery': [
        { label: 'Need data from broken iPad', route: 'diagnostic', repairType: 'diagnostic', copy: 'We\'ll attempt to repair it enough to allow a backup. Success depends on the fault.' }
      ],
      'Other': [
        { label: 'No sound from speakers', route: 'contact', repairType: null, copy: 'iPad speaker faults vary by model. Tell us what you\'re hearing and we\'ll confirm the repair and price.' },
        { label: 'Microphone not working', route: 'contact', repairType: null, copy: 'iPad mic faults depend on the model. Get in touch and we\'ll confirm whether we can quote a parts repair.' },
        { label: 'WiFi not connecting', route: 'diagnostic', repairType: 'diagnostic', copy: 'WiFi issues can be the antenna, wireless chip, or software. We need to diagnose the device to quote the repair.' },
        { label: 'Bluetooth not working', route: 'diagnostic', repairType: 'diagnostic', copy: 'Bluetooth and WiFi share components on iPads. We need to diagnose the device to quote the repair.' },
        { label: 'NFC / Apple Pay not working', route: 'diagnostic', repairType: 'diagnostic', copy: 'We\'ll run a diagnostic to find the cause and send you a quote before doing any work.' },
        { label: 'General diagnostic', route: 'diagnostic', repairType: 'diagnostic', copy: 'Not sure what\'s wrong, or want a second opinion? We\'ll run a full diagnostic and send you our findings with a quote before doing any work.' },
        { label: 'Board fault confirmed elsewhere', route: 'diagnostic', repairType: 'diagnostic', copy: 'We\'ll run our own diagnostic to confirm the fault and whether it can be repaired. You\'ll get our findings and a quote before we do anything.' },
        { label: 'Several parts damaged', route: 'contact', repairType: null, copy: 'If your device has a bent frame or more than one broken part, get in touch and we\'ll put together a quote for everything it needs.' },
        { label: 'Software issue', route: 'diagnostic', repairType: 'diagnostic', copy: 'Stuck on the Apple logo, restarting, or showing a restore or update error? We\'ll diagnose the cause and confirm the fix and price before going ahead.' },
        { label: 'Something else', route: 'contact', repairType: null, copy: 'Describe the issue and we\'ll get back to you with the best repair option.' }
      ]
    },
    watch: {
      'Screen / Display': [
        { label: 'Cracked screen (display still works)', route: 'repair', repairType: 'screen-glass', copy: 'Your watch glass is cracked but the display works. We\'ll replace the glass and re-seal the watch.' },
        { label: 'Cracked screen (display damaged or bleeding)', route: 'repair', repairType: 'screen', copy: 'The OLED display is damaged. We\'ll fit a genuine panel and re-seal the watch.' },
        { label: 'Display dead or unresponsive', route: 'repair', repairType: 'screen', copy: 'If the Apple Watch is still powering on but the display has no image or is unresponsive, the screen has likely failed. We replace it with a genuine display and re-seal the Watch afterwards. If we find any additional battery or logic board faults once it arrives, we’ll contact you.' }
      ],
      'Power / Battery / Charging': [
        { label: 'Won\'t charge', route: 'diagnostic', repairType: 'diagnostic', copy: 'Charging failure on Apple Watch can be the coil, battery, or main board. We can\'t quote the full repair until we\'ve tested it.' },
        { label: 'Battery drains fast', route: 'repair', repairType: 'battery', copy: 'Your watch battery has degraded. We\'ll swap it and re-seal the watch.' },
        { label: 'Won\'t turn on', route: 'diagnostic', repairType: 'diagnostic', copy: 'If the watch won\'t power on, it could be the battery or a board-level fault. Try a restart first: hold the side button and the Digital Crown together for at least 10 seconds, until the Apple logo appears. We can\'t quote the full repair until we\'ve looked.' },
        { label: 'Battery swollen or back popping off', route: 'repair', repairType: 'battery', copy: 'A swollen battery is pushing the back off the watch. Stop wearing it immediately. We\'ll replace the battery and re-seal the case.', urgent: true }
      ],
      'Rear Glass': [
        { label: 'Cracked back crystal / sensor glass', route: 'repair', repairType: 'heart-rate-monitor', noBloodOxygen: true, copy: 'The rear crystal houses the heart rate sensor. We\'ll replace it to restore sensor accuracy and the water seal.' },
        { label: 'Cracked back crystal / sensor glass', route: 'repair', repairType: 'heart-rate-monitor', bloodOxygenOnly: true, copy: 'The rear crystal houses the heart rate and blood oxygen sensors. We\'ll replace it to restore sensor accuracy and the water seal.' }
      ],
      'Crown': [
        { label: 'Digital Crown stuck or not rotating', route: 'repair', repairType: 'crown', copy: 'The Digital Crown can get jammed by dirt or debris. We\'ll clean or replace the crown mechanism.' }
      ],
      'Water Damage': [
        { label: 'Water ingress despite water resistance', route: 'diagnostic', repairType: 'diagnostic', copy: 'Water-resistant seals can fail over time or after impact. We\'ll open the watch, clean any corrosion, and assess the damage.' },
        { label: 'Submerged beyond depth rating', route: 'diagnostic', repairType: 'diagnostic', copy: 'Exceeding the rated depth can force water past the seals. Don\'t charge the watch. We\'ll open it, clean the internals, and check each component.' }
      ],
      'Other': [
        { label: 'Bluetooth not connecting to phone', route: 'diagnostic', repairType: 'diagnostic', copy: 'Bluetooth pairing can be hardware or software. We need to diagnose the watch to quote the repair.' },
        { label: 'WiFi not working', route: 'diagnostic', repairType: 'diagnostic', copy: 'Watch WiFi faults are typically the antenna or wireless chip. We need to diagnose it to quote.' },
        { label: 'Something else', route: 'contact', repairType: null, copy: 'Describe the issue and we\'ll get back to you with the best repair option.' }
      ]
    }
  };

  /* =============================================
     IPHONE VISUAL GUIDE DB
     ============================================= */
  var VG_DB = [
    {n:"iPhone 17 Pro Max",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/17_pro_max_colours.png?v=1766237419",cams:"tri_plat",edges:"curved",screen:"island",size:"max"},
    {n:"iPhone 17 Pro",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/17_pro_max_colours.png?v=1766237419",cams:"tri_plat",edges:"curved",screen:"island",size:"pro"},
    {n:"iPhone 17",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/17_colours.png?v=1766237419",cams:"vert",edges:"flat",screen:"island",size:"std"},
    {n:"iPhone Air",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/air_colours.png?v=1766237418",cams:"single_plat",edges:"flat",screen:"island",size:"max"},
    {n:"iPhone 16 Pro Max",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/16_pro_max_colours.png?v=1766237419",cams:"tri_std",edges:"flat",screen:"island",size:"max"},
    {n:"iPhone 16 Pro",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/16_pro_max_colours.png?v=1766237419",cams:"tri_std",edges:"flat",screen:"island",size:"pro"},
    {n:"iPhone 16 Plus",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/16_colours.png?v=1766237419",cams:"vert",edges:"flat",screen:"island",size:"max"},
    {n:"iPhone 16",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/16_colours.png?v=1766237419",cams:"vert",edges:"flat",screen:"island",size:"std"},
    {n:"iPhone 16e",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/16e_colours.png?v=1766237418",cams:"single_std",edges:"flat",screen:"notch",size:"std"},
    {n:"iPhone 15 Pro Max",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/15_pro_max_colours.png?v=1766237419",cams:"tri_std",edges:"flat",screen:"island",size:"max"},
    {n:"iPhone 15 Pro",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/15_pro_max_colours.png?v=1766237419",cams:"tri_std",edges:"flat",screen:"island",size:"pro"},
    {n:"iPhone 15 Plus",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/15_colours.png?v=1766237419",cams:"diag",edges:"flat",screen:"island",size:"max"},
    {n:"iPhone 15",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/15_colours.png?v=1766237419",cams:"diag",edges:"flat",screen:"island",size:"std"},
    {n:"iPhone 14 Pro Max",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/14_pro_max_colours.png?v=1766237418",cams:"tri_std",edges:"flat",screen:"island",size:"max"},
    {n:"iPhone 14 Pro",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/14_pro_max_colours.png?v=1766237418",cams:"tri_std",edges:"flat",screen:"island",size:"pro"},
    {n:"iPhone 14 Plus",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/14_colours.png?v=1766237419",cams:"diag",edges:"flat",screen:"notch",size:"max"},
    {n:"iPhone 14",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/14_colours.png?v=1766237419",cams:"diag",edges:"flat",screen:"notch",size:"std"},
    {n:"iPhone 13 Pro Max",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/13_pro_max_colours.png?v=1766237419",cams:"tri_std",edges:"flat",screen:"notch",size:"max"},
    {n:"iPhone 13 Pro",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/13_pro_max_colours.png?v=1766237419",cams:"tri_std",edges:"flat",screen:"notch",size:"pro"},
    {n:"iPhone 13 Mini",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/13_colours.png?v=1766237419",cams:"diag",edges:"flat",screen:"notch",size:"mini"},
    {n:"iPhone 13",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/13_colours.png?v=1766237419",cams:"diag",edges:"flat",screen:"notch",size:"std"},
    {n:"iPhone 12 Pro Max",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/12_pro_max_colours.png?v=1766237419",cams:"tri_std",edges:"flat",screen:"notch",size:"max"},
    {n:"iPhone 12 Pro",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/12_pro_max_colours.png?v=1766237419",cams:"tri_std",edges:"flat",screen:"notch",size:"pro"},
    {n:"iPhone 12 Mini",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/12_colours.png?v=1766237419",cams:"vert",edges:"flat",screen:"notch",size:"mini"},
    {n:"iPhone 12",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/12_colours.png?v=1766237419",cams:"vert",edges:"flat",screen:"notch",size:"std"},
    {n:"iPhone 11 Pro Max",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/11_pro_max.png?v=1766237419",cams:"tri_std",edges:"curved",screen:"notch",size:"max"},
    {n:"iPhone 11 Pro",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/11_pro_max.png?v=1766237419",cams:"tri_std",edges:"curved",screen:"notch",size:"pro"},
    {n:"iPhone 11",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/11_colours.png?v=1766237419",cams:"vert",edges:"curved",screen:"notch",size:"std"},
    {n:"iPhone SE (3rd Gen)",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/se3_colours.png?v=1766237418",cams:"single_std",edges:"curved",screen:"home",size:"std"},
    {n:"iPhone SE (2nd Gen)",img:"https://cdn.shopify.com/s/files/1/0728/7111/7053/files/se2_colours.png?v=1766237418",cams:"single_std",edges:"curved",screen:"home",size:"std"}
  ];

  /* MacBook model number lookup DB */

  /* =============================================
     FETCH + DATA FUNCTIONS
     ============================================= */
  function deriveRepairTypeFromHandle(handle) {
    var keys = Object.keys(HANDLE_SUFFIX_MAP);
    keys.sort(function(a, b) { return b.length - a.length; });
    for (var i = 0; i < keys.length; i++) { if (handle.endsWith(keys[i])) return HANDLE_SUFFIX_MAP[keys[i]]; }
    return null;
  }

  async function fetchCollection(handle) {
    if (_collectionCache[handle]) return _collectionCache[handle];
    try {
      var res = await fetch('/collections/' + handle + '/products.json?limit=250');
      if (!res.ok) {
        trackWizardEventOnce('collection-fetch:' + handle + ':' + res.status, 'wizard_collection_fetch_failed', {
          collectionHandle: handle,
          status: res.status,
          failureType: 'http'
        });
        return [];
      }
      var data = await res.json();
      _collectionCache[handle] = data.products;
      return data.products;
    } catch(e) {
      trackWizardEventOnce('collection-fetch:' + handle + ':network', 'wizard_collection_fetch_failed', {
        collectionHandle: handle,
        failureType: 'network',
        errorMessage: e && e.message ? e.message : null
      });
      return [];
    }
  }

  function buildRepairsMap(products) {
    var map = {};
    for (var i = 0; i < products.length; i++) {
      var rt = deriveRepairTypeFromHandle(products[i].handle);
      if (rt) map[rt] = products[i];
    }
    return map;
  }

  function getProductsForRepairType(repairType) {
    return (_collectionProducts || []).filter(function(product) {
      return deriveRepairTypeFromHandle(product.handle) === repairType;
    });
  }

  function pickProductByHandlePreference(products, patterns) {
    for (var i = 0; i < patterns.length; i++) {
      for (var j = 0; j < products.length; j++) {
        if (products[j].handle.indexOf(patterns[i]) !== -1) return products[j];
      }
    }
    return products[0] || null;
  }

  function resolveRepairProduct(repairType, issueLabel) {
    /* Prefer catalogue map entry (#53) — no HTML scrape for price/variant. */
    if (_repairsMap && _repairsMap[repairType]) {
      var mapped = _repairsMap[repairType];
      /* Product-page prefill: lock to the exact variant when known */
      if (S.preVariantId && mapped && mapped.variants && mapped.variants.length) {
        var locked = null;
        for (var vi = 0; vi < mapped.variants.length; vi++) {
          if (String(mapped.variants[vi].id) === String(S.preVariantId)) { locked = mapped.variants[vi]; break; }
        }
        if (locked) {
          return Object.assign({}, mapped, { variants: [locked] });
        }
      }
      return mapped;
    }
    var products = getProductsForRepairType(repairType);
    if (!products.length) return null;
    if (products.length === 1) return products[0];

    var issue = (issueLabel || '').toLowerCase();

    if (repairType === 'rear-glass') {
      return pickProductByHandlePreference(products, [
        'rear-glass-repair',
        'housing-rear-glass-repair',
        'housing-repair'
      ]);
    }

    if (repairType === 'screen') {
      if (issue.indexOf('black screen') !== -1 || issue.indexOf('no display') !== -1 || issue.indexOf('no screen') !== -1) {
        return pickProductByHandlePreference(products, [
          'original-lcd-screen-no-screen-message-repair',
          'display-screen-repair',
          'screen-repair',
          'original-screen-repair'
        ]);
      }
      return pickProductByHandlePreference(products, [
        'original-screen-repair',
        'display-screen-repair',
        'screen-repair',
        'original-lcd-screen-no-screen-message-repair'
      ]);
    }

    return products[0];
  }

  async function fetchProduct(handle) {
    if (_productCache[handle]) return _productCache[handle];
    try {
      var res = await fetch('/products/' + handle + '.json');
      if (!res.ok) throw new Error('http:' + res.status);
      var data = await res.json();
      _productCache[handle] = data.product;
      return data.product;
    } catch(e) {
      await new Promise(function(r) { setTimeout(r, 1000); });
      try {
        var res2 = await fetch('/products/' + handle + '.json');
        if (!res2.ok) {
          trackWizardEventOnce('product-fetch:' + handle + ':' + res2.status, 'wizard_product_fetch_failed', {
            productHandle: handle,
            status: res2.status,
            failureType: 'http'
          });
          return null;
        }
        var data2 = await res2.json();
        _productCache[handle] = data2.product;
        return data2.product;
      } catch(e2) {
        trackWizardEventOnce('product-fetch:' + handle + ':network', 'wizard_product_fetch_failed', {
          productHandle: handle,
          failureType: 'network',
          errorMessage: e2 && e2.message ? e2.message : (e && e.message ? e.message : null)
        });
        return null;
      }
    }
  }

  /* =============================================
     FAULT/ISSUE FILTERING
     ============================================= */
  function getAvailableFaults(device, repairsMap) {
    var available = {};
    var allowed = {};
    var list = FAULTS[device] || [];
    for (var i = 0; i < list.length; i++) allowed[list[i].v] = true;
    for (var rt in repairsMap) {
      var fault = REPAIR_TYPE_TO_FAULT[rt];
      if (!fault || fault === '_diagnostic') continue;
      if (allowed[fault]) {
        available[fault] = true;
      }
    }
    available['Water Damage'] = true;
    available['Data Recovery'] = true;
    available['Other'] = true;
    if (device === 'iphone') available['Connectivity'] = true;
    return list.filter(function(f) { return available[f.v]; });
  }

  /* Card, heading, and breadcrumb text. S.fault stays the internal key (v). */
  function faultDisplayLabel(device, fault) {
    var list = FAULTS[device] || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].v === fault) return list[i].label;
    }
    return fault || '';
  }

  function modelHasFaceId(model) {
    var name = String(model || '');
    if (/iPhone\s*SE\b/i.test(name)) return false;
    if (/\biPhone\s*8(\s*Plus)?\b/i.test(name)) return false;
    return true;
  }

  function modelHasIpadHomeButton(model) {
    var name = String(model || '');
    if (/iPad\s+Air\s+3/i.test(name)) return true;
    if (/iPad\s+Mini\s+5/i.test(name)) return true;
    if (/iPad\s+(5|6|7|8|9)th\s+Gen/i.test(name) && !/Air|Mini|Pro/i.test(name)) return true;
    return false;
  }

  function modelHasBloodOxygen(model) {
    var name = String(model || '');
    if (/Apple Watch SE\b/i.test(name)) return false;
    if (/Series\s*(2|3|4|5)\b/i.test(name)) return false;
    if (/Ultra/i.test(name)) return true;
    if (/Series\s*(6|7|8|9|10)\b/i.test(name)) return true;
    return false;
  }

  function modelHasTrueTone(model) {
    var name = String(model || '');
    if (/\bA1466\b/i.test(name)) return false;
    if (/\bA1706\b/i.test(name)) return false;
    if (/\bA1707\b/i.test(name)) return false;
    if (/\bA1708\b/i.test(name)) return false;
    return true;
  }

  function modelIsEsimOnly(model) {
    return /iPhone\s*Air\b/i.test(String(model || ''));
  }

  /* Flexgate: 13-inch A1706 and A1708, and 15-inch A1707. */
  function modelIsFlexgateModel(model) {
    var name = String(model || '');
    return /\bA1706\b/.test(name) || /\bA1707\b/.test(name) || /\bA1708\b/.test(name);
  }

  /* A real 15-inch marker only. A2159 contains the digits 15 and is a 13-inch. */
  function modelIs15InchMacBookPro(model) {
    var name = String(model || '');
    return /MacBook Pro/i.test(name) && /15\s*(?:["”″']|-?inch)/i.test(name);
  }

  /* Nano-texture glass was an option on iPad Pro M4, and on M5 when that model is listed. */
  function modelHasNanoTexture(model) {
    var name = String(model || '');
    return /iPad Pro/i.test(name) && /\bM[45]\b/.test(name);
  }

  function modelHasLcdScreen(model) {
    var name = String(model || '');
    if (/iPhone\s*SE\b/i.test(name)) return true;
    if (/iPhone\s*XR\b/i.test(name)) return true;
    if (/\biPhone\s*8(\s*Plus)?\b/i.test(name)) return true;
    if (/iPhone\s*11(?!\s*Pro)\b/i.test(name)) return true;
    return false;
  }

  function getAvailableIssues(device, fault, repairsMap) {
    var issues = TS[device] && TS[device][fault];
    if (!issues) return [];
    var faceId = modelHasFaceId(S.model);
    var lcd = modelHasLcdScreen(S.model);
    var esimOnly = modelIsEsimOnly(S.model);
    var trueTone = modelHasTrueTone(S.model);
    var bloodOxygen = modelHasBloodOxygen(S.model);
    var ipadHome = modelHasIpadHomeButton(S.model);
    var flexgateModel = modelIsFlexgateModel(S.model);
    return issues.filter(function(iss) {
      if (iss.flexgateModelsOnly && !flexgateModel) return false;
      if (iss.notFlexgateModels && flexgateModel) return false;
      if (iss.faceIdOnly && !faceId) return false;
      if (iss.noFaceIdOnly && faceId) return false;
      if (iss.lcdOnly && !lcd) return false;
      if (iss.oledOnly && lcd) return false;
      if (iss.esimOnly && !esimOnly) return false;
      if (iss.simTrayOnly && esimOnly) return false;
      if (iss.trueToneOnly && !trueTone) return false;
      if (iss.noTrueTone && trueTone) return false;
      if (iss.bloodOxygenOnly && !bloodOxygen) return false;
      if (iss.noBloodOxygen && bloodOxygen) return false;
      if (iss.ipadHomeButton && !ipadHome) return false;
      if (iss.ipadNoHomeButton && ipadHome) return false;
      if (iss.onlyWhenMissing && repairsMap[iss.onlyWhenMissing]) return false;
      if (iss.route === 'contact' || iss.route === 'dismiss') return true;
      if (iss.route === 'diagnostic') return !!repairsMap['diagnostic'];
      return !!repairsMap[iss.repairType];
    });
  }

  /* =============================================
     BADGE ICONS
     ============================================= */
  var BADGE_ICONS = {
    warranty:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>',
    turnaround:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>',
    express:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>',
    parts:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"/></svg>',
    service:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>',
    diagnostic:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>'
  };
  var BADGE_LABELS = { warranty:'Warranty', turnaround:'Turnaround', express:'Express', parts:'Parts', service:'Service', diagnostic:'Diagnostic' };

  function svcBadge(k, v) {
    return '<div class="qw-svc-r"><div class="qw-svc-i">' + (BADGE_ICONS[k]||'') + '</div><span class="qw-svc-l">' + (BADGE_LABELS[k]||k) + '</span><span class="qw-svc-v">' + v + '</span></div>';
  }

  /* Parts claim for trust badges:
     MacBook Silicon (M1+) / iPhone 12+ → "Original parts"
     MacBook Intel / iPhone 11 and older → "Original specification" */
  function isAppleSiliconModel(model) {
    return /(?:^|[^A-Za-z])M\d/i.test(String(model || ''));
  }

  function iphoneGenerationNumber(model) {
    var name = String(model || '');
    if (/iPhone\s*SE/i.test(name)) return 0;
    var gen = name.match(/iPhone\s*(\d{1,2})/i);
    if (gen) return parseInt(gen[1], 10) || 0;
    if (/iPhone\s*X/i.test(name)) return 10;
    return 0;
  }

  function partsClaimLabel(device, model) {
    if (device === 'macbook') {
      return isAppleSiliconModel(model) ? 'Original parts' : 'Original specification';
    }
    if (device === 'iphone') {
      return iphoneGenerationNumber(model) >= 12 ? 'Original parts' : 'Original specification';
    }
    /* Safer default for iPad / Watch until we have a model rule. */
    return 'Original specification';
  }

  /* Price card parts line. The Shopify title decides when it says; otherwise the
     model rule above. Never claims genuine parts the catalogue does not. */
  function partsProofLabel(device, model, title) {
    var t = String(title || '');
    if (/aftermarket/i.test(t)) return 'Premium aftermarket';
    if (/original specification/i.test(t)) return 'Original specification';
    if (/genuine|original apple/i.test(t)) return /screen|display|oled|lcd/i.test(t) ? 'Genuine Apple display' : 'Genuine Apple parts';
    var base = partsClaimLabel(device, model);
    return base === 'Original parts' ? 'Genuine Apple parts' : base;
  }

  /* [2.2] Device-specific badge builders */
  function buildRepairBadges(device, model) {
    var h = svcBadge('warranty', CFG.warrantyLabel || '2-year warranty');
    /* Same source as journey ETA + trust card (#53). */
    h += svcBadge('turnaround', turnaroundClaimLabel(device, { model: model }));
    h += svcBadge('parts', partsClaimLabel(device, model));
    return h;
  }

  function buildDiagnosticBadges(device) {
    return svcBadge('turnaround', CFG.diagnosticTurnaround || 'Quote in 2 working days') +
      svcBadge('diagnostic', 'Full report and quote sent via email');
  }

  /* Repair type + model for the turnaround clock. iPhone front camera /
     Face ID = 5-7 working days (Face ID module ordered from Apple). */
  var APPLE_FACE_ID_NOTE = 'The Face ID module needs to be ordered directly from Apple.';

  function repairClockOpts(opts) {
    opts = opts || {};
    var o = {
      diagnostic: !!(opts.diagnostic || S.route === 'diagnostic'),
      repairType: opts.repairType !== undefined ? opts.repairType : S.repairType,
      speed: opts.speed !== undefined ? opts.speed : selectedSpeed(),
      model: opts.model !== undefined ? opts.model : S.model,
      board: boardCouldBeCause(_resIssue)
    };
    if (opts.repairTypes) o.repairTypes = opts.repairTypes;
    return o;
  }

  /* 'standard' | 'next' | 'same' | 'express'. Legacy Fast cards carry no id. */
  function selectedSpeed() {
    var card = document.querySelector('.qw-opt-card.sel[data-opt="speed"]');
    return (card && card.getAttribute('data-speed')) || 'standard';
  }

  function needsAppleFaceIdModule(device, opts) {
    var o = repairClockOpts(opts);
    if (window.ICorrectRepairJourney && window.ICorrectRepairJourney.needsAppleFaceIdModule) {
      return window.ICorrectRepairJourney.needsAppleFaceIdModule(device, o);
    }
    if (o.diagnostic || device !== 'iphone' || (o.model && !modelHasFaceId(o.model))) return false;
    var types = [o.repairType].concat(o.repairTypes || []);
    for (var i = 0; i < types.length; i++) {
      var t = String(types[i] || '').toLowerCase();
      if (t === 'front-camera' || t === 'face-id') return true;
    }
    return false;
  }

  /* Client line explaining a longer clock, or ''. */
  function turnaroundNote(device, opts) {
    return needsAppleFaceIdModule(device, opts) ? APPLE_FACE_ID_NOTE : '';
  }

  /* Device bench days → label shared by journey ETA + repair badges. */
  function turnaroundClaimLabel(device, opts) {
    var o = repairClockOpts(opts);
    if (window.ICorrectRepairJourney) {
      return window.ICorrectRepairJourney.turnaroundClaimLabel(device, o);
    }
    if (o.diagnostic) {
      return CFG.diagnosticTurnaround || 'Quote in 2 working days';
    }
    if (needsAppleFaceIdModule(device, o)) return '5-7 working days';
    var days = repairBenchDays(device, o);
    if (days === 1) return '1 working day';
    return days + ' working days';
  }

  var QW_STAR = '<svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true"><path d="M7 1l1.8 3.8 4.2.6-3 2.9.7 4.1L7 10.5 3.3 12.4l.7-4.1-3-2.9 4.2-.6z" fill="currentColor"/></svg>';
  var QW_STARS = '<span class="qw-trust-stars" aria-hidden="true">' + QW_STAR + QW_STAR + QW_STAR + QW_STAR + QW_STAR + '</span>';

  /* TrustCard 2×2 cross (reviews · parts · turnaround · warranty) + boxed price.
     Turnaround uses the same repairBenchDays source as the journey ETA. */
  function buildPriceTrustBlock(device, model, opts) {
    opts = opts || {};
    var parts = opts.partsLabel || partsClaimLabel(device, model);
    var turnaround = turnaroundClaimLabel(device, { diagnostic: opts.diagnostic, model: model });
    var monitorSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>';
    var clockSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
    var shieldSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 3l8 3v5c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6l8-3z"/><path d="M9 12l2 2 4-4"/></svg>';
    var gateCopy = opts.gateCopy || 'Enter your postcode above';
    /* "No fix, no fee." reassurance under the All-in total (Ricky, 29 Nov 2026).
       Repair quotes only: the diagnostic fee still applies if a repair cannot be done,
       so diagnostic quotes never show it. Sits inside qwPriceBigWrap, so it is hidden
       with the price while the postcode gate is up. Divs, not spans: the theme custom-font
       section forces Axiforma on every span, and these lines should be Geist like the price. */
    /* Apple Watch: no board repairs, and its copy has never promised the fee back (OQ45 covers the rest). */
    var board = device !== 'watch';
    var noFixHtml = opts.diagnostic ? (!board ? '' :
      '<div class="qw-feeoff">' +
        '<div class="qw-feeoff-title">Comes off your repair price</div>' +
        '<div class="qw-feeoff-sub">If you go ahead with the repair</div>' +
      '</div>') :
      '<div class="qw-nofix" id="qwNoFix">' +
        '<div class="qw-nofix-title">No fix, no fee.</div>' +
        '<div class="qw-nofix-sub">If we can’t repair, we refund your payment</div>' +
      '</div>';
    /* Details screen: a repair shows its "From" price, a diagnostic its fixed fee. */
    var from = opts.guide && !opts.diagnostic;
    var faceId = needsAppleFaceIdModule(device, { model: model });
    var priceInner = opts.gate
      ? '<div class="qw-price-gate qw-price-gate--inline" id="qwPriceGate">' + esc(gateCopy) + '</div>' +
        '<div class="qw-price-big-wrap" id="qwPriceBigWrap" hidden>' +
          '<div class="qw-price-from">All-in total</div>' +
          '<div class="qw-price-big" id="qwPriceBig">' + (opts.priceHtml || '') + '</div>' +
          noFixHtml +
        '</div>'
      : '<div class="qw-price-big-wrap" id="qwPriceBigWrap">' +
          '<div class="qw-price-row">' +
            (from ? '<div class="qw-price-word">From</div>' : '') +
            '<div class="qw-price-big" id="qwPriceBig">' + (opts.priceHtml || '') + '</div>' +
            (from ? '' : '<div class="qw-price-word qw-price-vat">Inc. VAT</div>') +
          '</div>' +
          (from ? '' : '<div class="qw-price-from" id="qwPriceFrom">' + (opts.diagnostic ? 'Diagnostic fee' : 'Your fixed price') + '</div>') +
          (opts.priceNote ? '<div class="qw-price-note" id="qwPriceNote">' + esc(opts.priceNote) + '</div>' : '') +
          noFixHtml +
        '</div>';
    return '<div class="qw-price-trust" id="qwPriceTrust">' +
      '<div class="qw-price-trust-price">' + priceInner + '</div>' +
      '<ul class="qw-trust-cross" role="list" aria-label="Trust signals">' +
        '<li class="qw-trust-cell qw-trust-reviews" aria-label="4.8 from 750+ Google reviews">' +
          '<span class="qw-trust-score">4.8</span>' +
          '<span class="qw-trust-reviews-meta">' +
            QW_STARS +
            '<span class="qw-trust-sub"> from 750+ Google reviews</span>' +
          '</span>' +
        '</li>' +
        '<li class="qw-trust-cell qw-trust-parts">' +
          '<span class="qw-trust-ico" aria-hidden="true">' + monitorSvg + '</span>' +
          '<span class="qw-trust-copy">' +
            '<span class="qw-trust-title">' + (opts.diagnostic ? (board ? 'Logic board specialists' : 'Apple Watch specialists') : esc(parts)) + '</span>' +
            '<span class="qw-trust-sub">' + (opts.diagnostic ? (board ? 'Component-level repair' : 'Tested in-house') : 'Calibrated in-house') + '</span>' +
          '</span>' +
        '</li>' +
        (!opts.guide ? '' : '<li class="qw-trust-cell qw-trust-turnaround" aria-label="Turnaround: ' + esc(turnaround) + '">' +
          '<span class="qw-trust-ico" aria-hidden="true">' + clockSvg + '</span>' +
          '<span class="qw-trust-copy">' +
            '<span class="qw-trust-title">' + esc(turnaround) + '</span>' +
            '<span class="qw-trust-sub">' + (opts.diagnostic ? 'Itemised and emailed to you' : (faceId ? 'Face ID module from Apple' : 'Typical repair time')) + '</span>' +
          '</span>' +
        '</li>') +
        '<li class="qw-trust-cell qw-trust-warranty" aria-label="2-year warranty">' +
          '<span class="qw-trust-ico" aria-hidden="true">' + shieldSvg + '</span>' +
          '<span class="qw-trust-copy">' +
            '<span class="qw-trust-title">2-year warranty</span>' +
            '<span class="qw-trust-sub">Double the standard</span>' +
          '</span>' +
        '</li>' +
        /* Quote step: the turnaround is the fourth trust cell, on every screen size (Ricky, 5 Dec). */
        (opts.guide ? '' : '<li class="qw-trust-cell qw-tat" id="qwTat">' +
          '<span class="qw-trust-ico" aria-hidden="true">' + clockSvg + '</span>' +
          '<div class="qw-tat-copy">' +
            '<div class="qw-tat-lbl" id="qwTatLbl">Standard turnaround time</div>' +
            '<div class="qw-tat-val" id="qwTrustTurnaround">' + esc(turnaround) + '</div>' +
            (faceId && !opts.diagnostic ? '<div class="qw-tat-lbl">Face ID module from Apple</div>' : '') +
            '<button type="button" class="qw-res-link" id="qwTatMore" hidden></button>' +
          '</div>' +
        '</li>') +
      '</ul>' +
    '</div>';
  }


  /* =============================================
     SERVICE STEP — courier OR mail-in only (#53)
     Postcode gates price; valid postcode auto-reveals band + slots.
     Walk-in / drop-off removed (Ricky 2026-09-11).
     ============================================= */
  var _courierQuote = null;
  var _postcodeResolved = false;
  var _quoteShownCaptured = false;
  var _collectionSlot = { date: null, part: null };
  var _collectionSlotDates = [];
  var SLOT_STRIP_COUNT = 5;
  var SLOT_CALENDAR_COUNT = 28;

  /* ---------- Service journey / estimated return (Ricky 2026-09-14) ---------- */
  var PACK_CUTOFF_HOUR = (window.ICorrectRepairJourney && window.ICorrectRepairJourney.PACK_CUTOFF_HOUR) || 15;

  /* Dates use the upper bound (7 for iPhone front camera / Face ID). */
  function repairBenchDays(device, opts) {
    var o = repairClockOpts(opts);
    if (window.ICorrectRepairJourney) return window.ICorrectRepairJourney.repairBenchDays(device, o);
    if (o.diagnostic) return 2;
    if (needsAppleFaceIdModule(device, o)) return 7;
    if (device === 'iphone') return 1;
    if (device === 'watch') return 3;
    return 2;
  }

  function parseISODate(iso) {
    if (!iso) return null;
    var p = String(iso).split('-');
    if (p.length !== 3) return null;
    var d = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
    return isNaN(d.getTime()) ? null : d;
  }

  function startOfDay(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  function isWorkingDay(d) {
    var day = d.getDay();
    if (day === 0 || day === 6) return false;
    var closed = window.ICorrectClosedDates;
    return !(closed && typeof closed.isClosedDate === 'function' && closed.isClosedDate(d));
  }

  function addWorkingDays(fromDate, n) {
    var d = startOfDay(fromDate);
    var left = n;
    if (left <= 0) return d;
    while (left > 0) {
      d.setDate(d.getDate() + 1);
      if (isWorkingDay(d)) left--;
    }
    return d;
  }

  function nextWorkingDayOnOrAfter(fromDate) {
    var d = startOfDay(fromDate);
    while (!isWorkingDay(d)) d.setDate(d.getDate() + 1);
    return d;
  }

  function formatJourneyDate(d) {
    if (!d) return '-';
    var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()];
  }

  /* Calendar day of the date rendered in the journey ETA. Same Date object as the visible label. */
  function isoJourneyDate(d) {
    if (!d || isNaN(d.getTime())) return '';
    var month = d.getMonth() + 1;
    var day = d.getDate();
    return d.getFullYear() + '-' + (month < 10 ? '0' : '') + month + '-' + (day < 10 ? '0' : '') + day;
  }

  function journeyEtaDateHtml(d) {
    return '<span class="qw-journey-eta-date" data-iso="' + esc(isoJourneyDate(d)) + '">' + esc(formatJourneyDate(d)) + '</span>';
  }

  function londonWall(now) {
    var parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(now || new Date());
    var get = function (type) {
      for (var i = 0; i < parts.length; i++) {
        if (parts[i].type === type) return parts[i].value;
      }
      return '0';
    };
    return {
      date: new Date(parseInt(get('year'), 10), parseInt(get('month'), 10) - 1, parseInt(get('day'), 10)),
      hour: parseInt(get('hour'), 10) + parseInt(get('minute'), 10) / 60
    };
  }

  function packShipDate(now) {
    var lib = window.ICorrectRepairJourney;
    if (lib && typeof lib.packShipDate === 'function') return lib.packShipDate(now);
    var wall = londonWall(now);
    var d = startOfDay(wall.date);
    if (!isWorkingDay(d) || wall.hour >= PACK_CUTOFF_HOUR) {
      return addWorkingDays(d, 1);
    }
    return d;
  }

  function journeyStepHtml(num, title, meta) {
    return '<div class="qw-journey-step">' +
      '<div class="qw-journey-num" aria-hidden="true">' + num + '</div>' +
      '<div class="qw-journey-copy">' +
        '<div class="qw-journey-title">' + esc(title) + '</div>' +
        (meta ? '<div class="qw-journey-meta">' + esc(meta) + '</div>' : '') +
      '</div></div>';
  }

  /* First day a central London courier could collect. Used for the dates on the
     price card, before we know the postcode. */
  function estimatedCollectDate() {
    var d = defaultSlotDate(bookableDates('B1', false, 2), false);
    return d ? startOfDay(d.date) : nextWorkingDayOnOrAfter(londonWall().date);
  }

  function diagnosticClock() {
    var slot = _collectionSlot.part;
    var part = slot && (slot.half || slot.id);
    var wall = londonWall();
    return { speed: selectedSpeed(), part: part || (wall.hour >= 12 ? 'PM' : 'AM'), board: boardCouldBeCause(_resIssue) };
  }

  /* Earliest bookable day for the chosen speed (a full Express day rolls on). */
  function speedFromDate() {
    var card = document.querySelector('.qw-opt-card.sel[data-opt="speed"]');
    return card && card.getAttribute('data-from') ? parseISODate(card.getAttribute('data-from')) : null;
  }

  function buildCourierJourneyModel() {
    var diagnostic = S.route === 'diagnostic';
    var collect = _collectionSlot.date && _collectionSlot.date.iso
      ? parseISODate(_collectionSlot.date.iso)
      : null;
    if (!collect && !_postcodeResolved) {
      collect = estimatedCollectDate();
      var from = speedFromDate();
      if (from && from.getTime() > collect.getTime()) collect = from;
    }
    var lib = window.ICorrectRepairJourney;
    var model = diagnostic
      ? (lib ? lib.courierDiagnosticJourney(collect, diagnosticClock()) : null)
      : (lib ? lib.courierRepairJourney(S.device, collect, repairClockOpts({ diagnostic: false })) : null);
    if (model) return formatJourneyModel(model);
    if (diagnostic) {
      return {
        kind: 'diagnostic',
        steps: [
          { title: 'We collect', meta: collect ? formatJourneyDate(collect) : 'Pick a collection window' },
          { title: 'We diagnose & email your quote', meta: collect ? formatJourneyDate(addWorkingDays(collect, 2)) : '2 working days after collection' },
          { title: 'You decide next', meta: 'You approve before any work starts' }
        ],
        returnDate: null,
        quoteDate: collect ? addWorkingDays(collect, 2) : null
      };
    }
    var bench = repairBenchDays(S.device);
    if (!collect) {
      return {
        kind: 'repair',
        steps: [
          { title: 'We collect', meta: 'Pick a collection window' },
          { title: 'We repair', meta: turnaroundClaimLabel(S.device) },
          { title: 'Back to you', meta: 'After repair' }
        ],
        returnDate: null,
        quoteDate: null
      };
    }
    var returnDate = addWorkingDays(collect, bench);
    return {
      kind: 'repair',
      steps: [
        { title: 'We collect', meta: formatJourneyDate(collect) },
        { title: 'We repair', meta: turnaroundClaimLabel(S.device) },
        { title: 'Back to you', meta: formatJourneyDate(returnDate) }
      ],
      returnDate: returnDate,
      quoteDate: null,
      note: turnaroundNote(S.device)
    };
  }

  function formatJourneyModel(model) {
    function fmt(v) {
      if (!v) return v;
      if (v instanceof Date) return formatJourneyDate(v);
      return v;
    }
    return {
      kind: model.kind,
      steps: (model.steps || []).map(function(s) {
        return { title: s.title, meta: fmt(s.meta) };
      }),
      returnDate: model.returnDate || null,
      quoteDate: model.quoteDate || null,
      note: model.note || ''
    };
  }

  function buildMailinJourneyModel() {
    var diagnostic = S.route === 'diagnostic';
    var lib = window.ICorrectRepairJourney;
    var model = diagnostic
      ? (lib ? lib.mailinDiagnosticJourney(new Date(), { speed: selectedSpeed(), board: boardCouldBeCause(_resIssue) }) : null)
      : (lib ? lib.mailinRepairJourney(S.device, new Date(), repairClockOpts({ diagnostic: false })) : null);
    if (model) return formatJourneyModel(model);
    var bench = repairBenchDays(S.device, { diagnostic: diagnostic });
    var ship = packShipDate(new Date());
    var weReceive = addWorkingDays(ship, 1);
    var youPostBy = weReceive;
    if (diagnostic) {
      var quoteDate = addWorkingDays(weReceive, 2);
      return {
        kind: 'diagnostic',
        steps: [
          { title: 'We send packaging', meta: formatJourneyDate(ship) },
          { title: 'You post the device', meta: formatJourneyDate(youPostBy) },
          { title: 'We diagnose & email your quote', meta: formatJourneyDate(quoteDate) },
          { title: 'You decide next', meta: 'You approve before any work starts' }
        ],
        returnDate: null,
        quoteDate: quoteDate
      };
    }
    var repairDone = addWorkingDays(weReceive, bench);
    var returnDate = addWorkingDays(repairDone, 1);
    return {
      kind: 'repair',
      steps: [
        { title: 'We send packaging', meta: formatJourneyDate(ship) },
        { title: 'You post the device', meta: formatJourneyDate(youPostBy) },
        { title: 'We repair', meta: turnaroundClaimLabel(S.device) },
        { title: 'Back to you', meta: formatJourneyDate(returnDate) }
      ],
      returnDate: returnDate,
      quoteDate: null,
      note: turnaroundNote(S.device)
    };
  }

  function renderServiceJourney(kind) {
    var host = document.getElementById('qwJourney');
    if (!host) return;
    var model = kind === 'mailin' ? buildMailinJourneyModel() : (kind === 'workshop' ? buildWorkshopJourneyModel() : buildCourierJourneyModel());
    var stepsHtml = model.steps.map(function(s, i) {
      return journeyStepHtml(i + 1, s.title, s.meta);
    }).join('');
    var quoteDate = model.quoteDate;
    var diagnostic = model.kind === 'diagnostic' || S.route === 'diagnostic';
    var eta;
    if (diagnostic && quoteDate) {
      eta = '<div class="qw-journey-eta">' +
          '<span class="qw-journey-eta-label">' + (selectedSpeed() === 'express' ? 'Written quote by 6pm' : 'We will get back to you with a quote by') + '</span>' +
          journeyEtaDateHtml(quoteDate) +
        '</div>';
    } else if (diagnostic) {
      eta = '<div class="qw-journey-eta qw-journey-eta--pending"><span class="qw-journey-eta-note">Select a collection window to see when we diagnose and email your quote</span></div>';
    } else if (model.returnDate) {
      /* Standard is an estimate. Paid express is a guaranteed date: miss it and the express fee comes back. */
      var paidCard = /^(next|same)$/.test(selectedSpeed()) ? document.querySelector('#qwResCard .qw-speed-card.sel') : null;
      var fee = paidCard ? parseFloat(paidCard.getAttribute('data-add')) || 0 : 0;
      eta = '<div class="qw-journey-eta">' +
          '<span class="qw-journey-eta-label">' + esc(paidCard ? (kind === 'workshop' ? 'Guaranteed ready by' : 'Guaranteed return by') : kind === 'workshop' && model.etaLabel ? model.etaLabel : 'Estimated return by') + '</span>' +
          journeyEtaDateHtml(model.returnDate) +
          (model.note ? '<span class="qw-journey-eta-note">' + esc(model.note) + '</span>' : '') +
        '</div>' +
        (paidCard ? '<p class="qw-guarantee">If we miss this date, we refund the ' + (fee ? gbp.format(fee) + ' ' : '') + 'express fee.</p>' : '');
    } else {
      eta = '<div class="qw-journey-eta qw-journey-eta--pending"><span class="qw-journey-eta-note">' + (kind === 'workshop' ? 'Pick a drop-off time to see when it is ready' : 'Select a collection window to see your return estimate') + '</span></div>';
    }
    var estNote = _postcodeResolved ? '' : '<p class="qw-journey-est">Dates shown for London collection</p>';
    /* The three steps sit under "Getting it to us", next to the date being picked; the return date stays under the speed choice (Ricky, 5 Dec). */
    var stepsHost = document.getElementById('qwSteps');
    var stepsBlock = '<div class="qw-journey" data-kind="' + esc(kind) + '"><div class="qw-journey-steps">' + stepsHtml + '</div></div>';
    if (stepsHost) { stepsHost.innerHTML = stepsBlock; stepsHost.hidden = false; }
    host.innerHTML = stepsHost
      ? '<div class="qw-journey qw-journey--eta" data-kind="' + esc(kind) + '">' + eta + estNote + '</div>'
      : '<div class="qw-journey" data-kind="' + esc(kind) + '"><div class="qw-journey-steps">' + stepsHtml + '</div>' + eta + estNote + '</div>';
    host.hidden = false;
    paintStickyNote();
  }

  function hideServiceJourney() {
    ['qwJourney', 'qwSteps'].forEach(function(id) {
      var host = document.getElementById(id);
      if (host) { host.hidden = true; host.innerHTML = ''; }
    });
  }

  function paintTurnHeading() {
    var el = document.getElementById('qwTurnH');
    if (!el) return;
    var diagnostic = S.route === 'diagnostic';
    el.textContent = document.querySelector('.qw-turn [data-opt="speed"]')
      ? (diagnostic ? 'Need your quote faster?' : 'Need it repaired faster?')
      : (diagnostic ? 'When you get your quote' : 'Repair turnaround');
    paintTatLink();
  }

  function refreshServiceJourney() {
    paintSpeedCards();
    paintTurnHeading();
    if (!_postcodeResolved) {
      if (document.getElementById('qwResCard')) renderServiceJourney('courier');
      else hideServiceJourney();
      return;
    }
    var kind = selectedServiceKind();
    if (kind === 'courier' && _courierQuote && _courierQuote.courierAvailable === false) {
      kind = 'mailin';
    }
    renderServiceJourney(kind === 'mailin' ? 'mailin' : (kind === 'workshop' ? 'workshop' : 'courier'));
  }

  /* Workshop drop-off journey (helpers: assets/quote-wizard-walkin.js). */
  function buildWorkshopJourneyModel() {
    var drop = _collectionSlot.date && _collectionSlot.date.iso ? parseISODate(_collectionSlot.date.iso) : null;
    return window.ICorrectWalkin.journey({ drop: drop, time: _collectionSlot.part && _collectionSlot.part.label, bench: repairBenchDays(S.device), turnaround: turnaroundClaimLabel(S.device),
      quoteDate: drop && window.ICorrectRepairJourney ? window.ICorrectRepairJourney.diagnosticQuoteDate(drop, diagnosticClock()) : null,
      note: turnaroundNote(S.device), diagnostic: S.route === 'diagnostic', diagnosticDays: window.ICorrectRepairJourney ? window.ICorrectRepairJourney.diagnosticDaysLabel(diagnosticClock()) : '', fmt: formatJourneyDate, addWorkingDays: addWorkingDays });
  }

  function collectionWindowCopy(band) {
    if (band === 'B1' || band === 'B2') {
      return { headline: 'Central London', detail: 'Choose a collection window below.' };
    }
    if (band === 'B3' || band === 'B4') {
      return { headline: 'Greater London', detail: 'Choose a collection window below.' };
    }
    return { headline: 'Collection', detail: 'Choose a collection window below.' };
  }

  function ensureCourierAssets() {
    var jobs = [];
    if (!window.__QW_BANDS && CFG.bandsUrl) {
      jobs.push(fetch(CFG.bandsUrl).then(function(r){ return r.json(); }).then(function(j){ window.__QW_BANDS = j; }));
    }
    if (!window.__QW_CATALOGUE && CFG.catalogueUrl) {
      jobs.push(fetch(CFG.catalogueUrl).then(function(r){ return r.json(); }).then(function(j){ window.__QW_CATALOGUE = j; }));
    }
    if (!window.__QW_SERVICE_ADJUSTMENTS && CFG.serviceAdjustmentsUrl) {
      jobs.push(fetch(CFG.serviceAdjustmentsUrl).then(function(r){ return r.json(); }).then(function(j){
        window.__QW_SERVICE_ADJUSTMENTS = j;
        if (j && !j.prices && CFG.serviceAdjustmentPrices) j.prices = CFG.serviceAdjustmentPrices;
        if (j && j.variants) CFG.serviceAdjustments = Object.assign({}, CFG.serviceAdjustments || {}, j.variants);
        return fetch('/products/service-adjustment.js', { headers: { 'Accept': 'application/json' } })
          .then(function(res){ return res.ok ? res.json() : null; })
          .then(function(product){
            if (product && window.ICorrectCourier && typeof window.ICorrectCourier.applyShelfPrices === 'function') {
              window.ICorrectCourier.applyShelfPrices(window.__QW_SERVICE_ADJUSTMENTS, product);
            }
          })
          .catch(function(){ /* seeded prices remain */ });
      }).catch(function(){ /* inline CFG IDs remain */ }));
    }
    if (!window.__QW_COLLECTION_PREFILL && CFG.collectionPrefillUrl) {
      jobs.push(fetch(CFG.collectionPrefillUrl).then(function(r){ return r.json(); }).then(function(j){ window.__QW_COLLECTION_PREFILL = j; }));
    }
    return Promise.all(jobs);
  }

  function currentRepairTags() {
    var card = document.getElementById('qwResCard');
    if (card && card.dataset.tags) {
      try { return JSON.parse(card.dataset.tags); } catch (e) {}
    }
    if (S.repairType && _repairsMap[S.repairType] && _repairsMap[S.repairType].tags) {
      var t = _repairsMap[S.repairType].tags;
      return Array.isArray(t) ? t : String(t).split(',').map(function(x){ return x.trim(); });
    }
    return [];
  }

  function currentRepairPrice() {
    var card = document.getElementById('qwResCard');
    if (card && card.dataset.base) {
      var n = parseFloat(card.dataset.base);
      if (!isNaN(n)) return n;
    }
    return 0;
  }

  /* Where the device is. london: null (not asked), true or false.
     how: London only. 'collect' (preselected) or 'visit'. A visit never needs a postcode.
     area: outward code only, e.g. N1 or W1T. The full postcode is never asked for.
     travel: outside London only. Ticked = they are coming into London, so walk-in is offered next to mail-in;
     how then says which of the two they picked ('visit' or 'post'). */
  var _loc = { london: null, how: 'collect', area: '', travel: false };

  /* "w1t", "W1T 4AB" -> W1T. '' until it is a real outward code. */
  function areaFrom(value) {
    var lib = window.ICorrectCourier;
    return (lib && lib.extractOutwardCode(String(value || ''))) || '';
  }

  /* Code used for pricing. A bare W1 has no band of its own, so it takes the first W1x one. */
  function areaQuoteCode(area) {
    var t = (window.__QW_BANDS && window.__QW_BANDS.outward) || {};
    if (!area || t[area] || t[area.replace(/[A-Z]$/, '')]) return area;
    return Object.keys(t).filter(function(k) { return /[A-Z]$/.test(k) && k.slice(0, -1) === area; })[0] || area;
  }

  function currentPostcodeValue() {
    return _loc.london ? _loc.area : '';
  }

  function locationError() {
    if (_loc.london === null) return 'Choose Yes or No.';
    if (!_loc.london || visiting()) return '';
    return _loc.area ? '' : 'Enter the first part of your postcode, for example N1 or W1T' + (dropoffEnabled() ? ', or choose to visit us.' : '.');
  }

  function visiting() {
    return dropoffEnabled() && _loc.how === 'visit' && (!!_loc.london || (_loc.london === false && _loc.travel));
  }

  /* Postcode field: inside the collection choice, gone for a visit. */
  function areaWanted() {
    return !!_loc.london && !visiting();
  }

  /* What the collection choice may promise before we know the area. Free: £200+ repairs and
     diagnostics (not Watch), in central London. Same-day: while a central London slot is open today. */
  function collectOftenFree() {
    var mapped = _repairsMap[S.repairType];
    var price = currentRepairPrice() || (mapped && mapped.variants && mapped.variants[0] ? parseFloat(mapped.variants[0].price) || 0 : 0);
    return S.route === 'diagnostic' ? S.device !== 'watch' : price >= 200;
  }
  function locationHtml() {
    function btn(v, label) {
      return '<button type="button" class="qw-loc-btn" data-lon="' + v + '" aria-pressed="' + (_loc.london === (v === 1)) + '">' + label + '</button>';
    }
    function how(v, label, tag) {
      return '<button type="button" class="qw-loc-btn" data-how="' + v + '" aria-pressed="' + (_loc.how === v) + '">' + label + tag + '</button>';
    }
    return '<div class="qw-loc" id="qwLoc" role="group" aria-labelledby="qwLocQ">' +
      '<div class="qw-f-lbl" id="qwLocQ">Are you based in London?</div>' +
      '<div class="qw-loc-row">' + btn(1, 'Yes') + btn(0, 'No') + '</div>' +
      '<div class="qw-loc-how" id="qwLocHow" role="group" aria-labelledby="qwLocHowQ"' + (_loc.london ? '' : ' hidden') + '>' +
        '<div class="qw-f-lbl" id="qwLocHowQ">Would you like us to show you our collection and delivery options?</div>' +
        '<div class="qw-loc-row">' +
          how('collect', 'Yes', '<span class="qw-rec">Recommended</span>') +
          (dropoffEnabled() ? how('visit', 'No thank you, I’ll visit you', '') : '') +
        '</div>' +
        '<div class="qw-loc-area" id="qwLocArea"' + (areaWanted() ? '' : ' hidden') + '>' +
          '<label for="qwPostcode">Please enter the <strong>first part</strong> of your postcode so we can quote you the quickest turnaround time.</label>' +
          '<input class="qw-f-inp" id="qwPostcode" type="text" placeholder="e.g. N1 or W1T" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" maxlength="8" value="' + esc(_loc.area) + '">' +
        '</div>' +
        '<div class="qw-loc-visit" id="qwLocVisit"' + (visiting() ? '' : ' hidden') + '>Book a time at our workshop in Fitzrovia.</div>' +
      '</div>' +
      '<div class="qw-loc-post" id="qwLocPost"' + (_loc.london === false ? '' : ' hidden') + '>' + postHtml() + '</div>' +
      (dropoffEnabled() ? '<label class="qw-loc-travel" id="qwLocTravel"' + (_loc.london === false ? '' : ' hidden') + '><input type="checkbox" id="qwTravel"' + (_loc.travel ? ' checked' : '') + '><span>I’m visiting London and would like to drop it off at your workshop</span></label>' : '') +
      '<span class="qw-f-err" id="qwLocErr" role="alert"></span>' +
    '</div>';
  }

  /* How mail-in works. Wording follows sop-mail-in-inquiry (box, pillow bag, return label, Post Office). */
  function postHtml() {
    var quote = quoteForService('mailin', '');
    var free = !!quote && serviceCharge(quote) === 0;
    function art(d) { return '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; }
    var steps = [
      ['<rect x="23" y="9" width="18" height="24" rx="3" fill="#fff"/><path d="M30 13h4"/><path d="M12 28h40v25H12z" fill="#fff"/><path d="M12 28L5 37M52 28l7 9M12 28l5-6h4M52 28l-5-6h-4"/><rect class="qw-post-a" x="37" y="42" width="10" height="6" rx="1"/>', 'We send a secure box', 'Return label inside'],
      ['<path d="M10 22h44v32H10z" fill="#fff"/><path d="M10 22l6-11h32l6 11M32 11v11"/><rect class="qw-post-a" x="21" y="30" width="22" height="16" rx="2"/><path class="qw-post-w" d="M25 35h14M25 40h8"/>', 'You post it', 'At any Post Office'],
      S.route === 'diagnostic'
        ? ['<rect x="15" y="8" width="34" height="46" rx="3" fill="#fff"/><path d="M23 19h18M23 27h18M23 35h9"/><circle class="qw-post-a" cx="47" cy="48" r="10"/><path class="qw-post-w" d="M42.5 48l3.200 3.200 5.800-6"/>', 'We email your quote', 'You approve it first']
        : ['<path d="M9 31L32 10l23 21" /><path d="M15 27v27h34V27" fill="#fff"/><path d="M27 54V40h10v14"/><circle class="qw-post-a" cx="49" cy="48" r="10"/><path class="qw-post-w" d="M44.5 48l3.200 3.200 5.800-6"/>', 'Fixed, back to you', 'Tracked and insured']
    ];
    return '<div class="qw-loc-post-h">How mail-in works' + (free ? '<span>Free</span>' : '') + '</div>' +
      '<ol>' + steps.map(function(x) {
        return '<li>' + art(x[0]) + '<b>' + x[1] + '</b><span>' + x[2] + '</span></li>';
      }).join('') + '</ol>';
  }

  /* done(): No was chosen, or the area is finished (Enter or leaving the field). */
  function wireLocation(done) {
    var root = document.getElementById('qwLoc');
    var input = document.getElementById('qwPostcode');
    var area = document.getElementById('qwLocArea');
    if (!root || !input) return;
    function settle() {
      if (_loc.area) input.value = _loc.area;
      if (areaWanted() && input.value.trim()) paintLocationError();
      if (areaWanted() && _loc.area) done();
    }
    var howBox = document.getElementById('qwLocHow');
    function press(attr, btn) {
      root.querySelectorAll('[' + attr + ']').forEach(function(x) { x.setAttribute('aria-pressed', String(x === btn)); });
    }
    function next(focus) {
      howBox.hidden = !_loc.london;
      document.getElementById('qwLocPost').hidden = _loc.london !== false;
      if (travel) travel.parentNode.hidden = _loc.london !== false;
      area.hidden = !areaWanted();
      document.getElementById('qwLocVisit').hidden = !visiting();
      document.getElementById('qwLocErr').textContent = '';
      if (!_loc.london || visiting()) done();
      else if (focus) input.focus();
    }
    root.querySelectorAll('[data-lon]').forEach(function(btn) {
      btn.onclick = function() {
        _loc.london = btn.getAttribute('data-lon') === '1';
        press('data-lon', btn);
        trackWizardEvent('wizard_location_answered', { london: _loc.london });
        next();
      };
    });
    root.querySelectorAll('[data-how]').forEach(function(btn) {
      btn.onclick = function() {
        _loc.how = btn.getAttribute('data-how');
        press('data-how', btn);
        trackWizardEvent('wizard_handover_answered', { handover: _loc.how });
        next(true);
      };
    });
    var travel = document.getElementById('qwTravel');
    if (travel) travel.onchange = function() {
      _loc.travel = travel.checked;
      _loc.how = travel.checked ? 'visit' : 'collect';
      trackWizardEvent('wizard_handover_answered', { handover: _loc.travel ? 'visit' : 'post', london: false });
      done();
    };
    input.oninput = function() { _loc.area = areaFrom(input.value); document.getElementById('qwLocErr').textContent = ''; };
    input.onblur = settle;
    input.onkeydown = function(e) { if (e.key === 'Enter') { e.preventDefault(); settle(); } };
  }

  function paintLocationError() {
    var el = document.getElementById('qwLocErr');
    var err = locationError();
    if (el) el.textContent = err;
    return err;
  }

  function selectedServiceKind() {
    var card = document.querySelector('.qw-opt-card.sel[data-opt="svc"]');
    return card ? (card.getAttribute('data-svc') || 'courier') : 'courier';
  }

  /* Quote-events beacon (#53) — outward half only, never a full postcode. */
  function outwardHalfOnly(value) {
    if (value == null || value === '') return null;
    var compact = String(value).toUpperCase().replace(/\s+/g, '');
    if (!compact) return null;
    if (compact.length >= 5 && /\d[A-Z]{2}$/.test(compact)) {
      return compact.slice(0, -3);
    }
    return compact;
  }

  function quoteNumber(n) {
    if (typeof n === 'number' && isFinite(n)) return n;
    var parsed = parseFloat(n);
    return isFinite(parsed) ? parsed : null;
  }

  function syncIcorrectQuote() {
    try {
      var q = window.__icorrectQuote || {};
      q.device = S.device || null;
      q.model = S.model || null;
      q.fault = S.fault || null;
      q.issue = S.issue || null;
      var quotedCard = document.getElementById('qwResCard');
      q.repair = (quotedCard && quotedCard.dataset.repair) || null;
      q.repair_handle = (quotedCard && quotedCard.dataset.repairHandle) || null;
      q.repair_type = (quotedCard && quotedCard.dataset.repairType) || S.repairType || null;
      q.route = (quotedCard && quotedCard.dataset.route) || S.route || null;

      var outward = (_courierQuote && _courierQuote.outward) || null;
      if (!outward) {
        var pc = currentPostcodeValue();
        if (pc && window.ICorrectCourier && typeof window.ICorrectCourier.extractOutwardCode === 'function') {
          outward = window.ICorrectCourier.extractOutwardCode(pc);
        } else if (pc) {
          outward = pc;
        }
      }
      q.outward_code = outwardHalfOnly(outward);

      if (_courierQuote && _postcodeResolved) {
        q.band = _courierQuote.band || null;
        q.tier = _courierQuote.tier || null;
        q.repair_price = quoteNumber(_courierQuote.repair_price);
        if (q.repair_price == null) q.repair_price = quoteNumber(currentRepairPrice());
        q.adjustment = quoteNumber(_courierQuote.adjustment);
        q.total = quoteNumber(_courierQuote.total);
        var kind = selectedServiceKind();
        if (kind === 'workshop') {
          q.service_selected = 'walk-in';
        } else if (_courierQuote.forcedMailIn || _courierQuote.service === 'mail-in' || kind === 'mailin') {
          q.service_selected = 'mail-in';
        } else {
          q.service_selected = 'courier';
        }
        var resCard = document.getElementById('qwResCard');
        if (resCard) {
          var base = parseFloat(resCard.dataset.base || 0);
          var total = base;
          resCard.querySelectorAll('.qw-opt-card.sel').forEach(function(c) {
            if (c.getAttribute('data-opt') === 'svc') return;
            total += parseFloat(c.dataset.add || 0);
          });
          total += kind === 'workshop' ? 0 : serviceCharge(_courierQuote);
          if (isFinite(base)) q.repair_price = base;
          if (isFinite(total)) q.total = total;
        }
      } else {
        q.band = null;
        q.tier = null;
        q.repair_price = null;
        q.adjustment = null;
        q.total = null;
        q.service_selected = null;
      }

      if (q.service_selected === 'courier' && _collectionSlot.date && _collectionSlot.date.iso) {
        q.collection_date = _collectionSlot.date.iso;
        var slotProps = window.ICorrectCourierSlots
          ? window.ICorrectCourierSlots.slotCartProperties(_collectionSlot.date, _collectionSlot.part)
          : null;
        q.collection_window = slotProps ? slotProps['Collection Window'] : null;
        if (!q.collection_window && _collectionSlot.part) {
          q.collection_window = _collectionSlot.part.windowLabel || _collectionSlot.part.label || null;
        }
      } else {
        q.collection_date = null;
        q.collection_window = null;
      }

      window.__icorrectQuote = q;
    } catch (e) {}
  }

  function maybeFireQuoteShown() {
    try {
      syncIcorrectQuote();
      if (_quoteShownCaptured || !_postcodeResolved) return;
      var q = window.__icorrectQuote || {};
      if (typeof q.total !== 'number' && typeof q.repair_price !== 'number') return;
      _quoteShownCaptured = true;
      if (window.icorrectQuoteEvents && typeof window.icorrectQuoteEvents.captureQuoteShown === 'function') {
        window.icorrectQuoteEvents.captureQuoteShown();
      }
    } catch (e) {}
  }

  function fireQuoteProceeded() {
    try {
      syncIcorrectQuote();
      if (window.icorrectQuoteEvents && typeof window.icorrectQuoteEvents.captureQuoteProceeded === 'function') {
        window.icorrectQuoteEvents.captureQuoteProceeded();
      }
    } catch (e) {}
  }

  function fireQuoteEmailRequested(contact) {
    try {
      syncIcorrectQuote();
      if (window.icorrectQuoteEvents && typeof window.icorrectQuoteEvents.captureQuoteEmailRequested === 'function') {
        window.icorrectQuoteEvents.captureQuoteEmailRequested(contact);
      }
    } catch (e) {}
  }

  function serviceVariantsAsset() {
    if (window.__QW_SERVICE_ADJUSTMENTS) {
      if (!window.__QW_SERVICE_ADJUSTMENTS.prices && CFG.serviceAdjustmentPrices) {
        window.__QW_SERVICE_ADJUSTMENTS.prices = CFG.serviceAdjustmentPrices;
      }
      return window.__QW_SERVICE_ADJUSTMENTS;
    }
    return {
      variants: CFG.serviceAdjustments || {},
      prices: CFG.serviceAdjustmentPrices || {}
    };
  }

  /* Pounds the basket adds. £0 Shopify variants stay off the wizard total. */
  function serviceCharge(quote) {
    if (!quote) return 0;
    if (typeof quote.charged === 'number' && isFinite(quote.charged)) return quote.charged;
    var n = Number(quote.adjustment);
    return isFinite(n) ? n : 0;
  }

  function quoteForService(serviceKind, postcode) {
    if (!window.ICorrectCourier || !window.__QW_BANDS) return null;
    var mapped = S.repairType && _repairsMap[S.repairType] ? _repairsMap[S.repairType] : null;
    return window.ICorrectCourier.quoteServiceAdjustment({
      postcode: areaQuoteCode(postcode || ''),
      productTags: currentRepairTags(),
      bands: window.__QW_BANDS,
      service: serviceKind === 'mailin' ? 'mail-in' : 'courier',
      repairPrice: currentRepairPrice(),
      variants: serviceVariantsAsset(),
      device: S.device,
      repairType: S.repairType,
      title: mapped && mapped.title ? mapped.title : '',
      handle: mapped && mapped.handle ? mapped.handle : ''
    });
  }

  /* Status chips only — never a fee line. */
  function formatServiceCardHint(quote, kind) {
    if (!_postcodeResolved || !quote) return '-';
    if (kind === 'mailin') {
      var mailQuote = quote.service === 'mail-in' ? quote : null;
      if (!mailQuote) {
        mailQuote = quoteForService('mailin', currentPostcodeValue());
      }
      return serviceCharge(mailQuote || quote) > 0 ? 'Tracked pack' : 'Free pack';
    }
    if (quote.service === 'courier' && serviceCharge(quote) === 0) return 'Included';
    if (quote.service === 'courier') return 'Available';
    return '-';
  }

  /* London: courier (recommended) or walk-in, never mail-in while the courier covers the area.
     Outside London: mail-in only. A London area with no courier keeps walk-in and mail-in.
     Unavailable cards are removed, never greyed out (30-day funnel, leak 2). */
  function serviceOptions(quote) {
    /* Visiting with no postcode yet: courier stays on offer, picking it asks for the area. */
    var courier = (visiting() && !_loc.area && !!_loc.london) ||
      (!!quote && quote.courierAvailable !== false && !quote.forcedMailIn && quote.service === 'courier');
    var walkin = (!!_loc.london || (_loc.london === false && _loc.travel)) && dropoffEnabled();
    return { courier: courier, workshop: walkin, mailin: !courier };
  }

  function paintServiceGrid(quote) {
    var on = serviceOptions(quote), count = 0;
    document.querySelectorAll('#qwDeliveryGrid .qw-opt-card[data-opt="svc"]').forEach(function(card) {
      var shown = on[card.getAttribute('data-svc')];
      card.hidden = !shown;
      card.setAttribute('aria-hidden', shown ? 'false' : 'true');
      if (shown) count++;
    });
    var grid = document.getElementById('qwDeliveryGrid');
    if (grid) grid.classList.toggle('qw-delivery-grid-solo', count < 2);
  }

  function paintBookButton() {
    var btn = document.getElementById('qwBookBtn');
    if (!btn) return;
    btn.innerHTML = 'Continue to checkout · ' + esc(qwText(document.getElementById('qwPriceTotal'))) +
      ' <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M12 5l7 7-7 7"/></svg>';
    var totalEl = document.getElementById('qwPriceTotal');
    if (totalEl) setupStickyCTA(totalEl.textContent);
  }

  function setPriceVisibility(show) {
    var gate = document.getElementById('qwPriceGate');
    var total = document.getElementById('qwPriceTotalWrap');
    var big = document.getElementById('qwPriceBigWrap');
    if (gate) gate.hidden = !!show;
    if (total) total.hidden = !show;
    if (big) big.hidden = !show;
    if (show) {
      paintBookButton();
    } else {
      destroyStickyCTA();
      renderKlarnaLine(0);
    }
  }

  /* Klarna On-Site Messaging credit-promotion-badge under the price (Ricky, 28 Nov 2026).
     Uses the storefront OSM SDK already on the page. Amount is the live all-in total in pence.
     Shown from GBP 100, same as before. If the widget does not paint, the slot stays hidden. */
  var _klarnaOsmTimer = 0;

  function klarnaAmountPence(total) {
    return String(Math.round(Number(Number(total).toFixed(2)) * 100));
  }

  function klarnaPlacementPainted(pl) {
    if (!pl) return false;
    try {
      if (pl.getBoundingClientRect().height >= 16) return true;
    } catch (e1) {}
    try {
      if (pl.shadowRoot && pl.shadowRoot.childElementCount) return true;
    } catch (e2) {}
    return false;
  }

  function refreshKlarnaOsm() {
    try {
      if (window.Klarna && window.Klarna.OnsiteMessaging && typeof window.Klarna.OnsiteMessaging.refresh === 'function') {
        window.Klarna.OnsiteMessaging.refresh();
      }
    } catch (err) {}
  }

  function mountKlarnaPlacement(k, pence) {
    var pl = k.querySelector('klarna-placement');
    if (pl && pl.getAttribute('data-purchase-amount') === pence) return pl;
    if (pl) pl.remove();
    pl = document.createElement('klarna-placement');
    pl.setAttribute('data-key', 'credit-promotion-badge');
    pl.setAttribute('data-locale', 'en-GB');
    pl.setAttribute('data-purchase-amount', pence);
    pl.setAttribute('data-preloaded', 'true');
    k.appendChild(pl);
    refreshKlarnaOsm();
    return pl;
  }

  function renderKlarnaLine(total) {
    var k = document.getElementById('qwKlarna');
    if (!k) return;
    if (_klarnaOsmTimer) {
      clearTimeout(_klarnaOsmTimer);
      _klarnaOsmTimer = 0;
    }
    if (!(total >= 100)) {
      k.hidden = true;
      k.classList.remove('is-waiting');
      k.replaceChildren();
      return;
    }
    var pence = klarnaAmountPence(total);
    var pl = mountKlarnaPlacement(k, pence);
    k.hidden = false;
    if (klarnaPlacementPainted(pl)) {
      k.classList.remove('is-waiting');
      return;
    }
    k.classList.add('is-waiting');
    var tries = 0;
    (function pollOsm() {
      var slot = document.getElementById('qwKlarna');
      if (!slot || slot !== k) return;
      var node = slot.querySelector('klarna-placement');
      if (!node || node.getAttribute('data-purchase-amount') !== pence) return;
      if (klarnaPlacementPainted(node)) {
        slot.classList.remove('is-waiting');
        return;
      }
      tries += 1;
      if (tries < 40) _klarnaOsmTimer = setTimeout(pollOsm, 250);
      else {
        slot.hidden = true;
        slot.classList.remove('is-waiting');
        slot.replaceChildren();
      }
    })();
  }

  function refreshAllInTotal() {
    var resCard = document.getElementById('qwResCard');
    if (!resCard) return;
    var base = parseFloat(resCard.dataset.base || 0);
    var total = base;
    resCard.querySelectorAll('.qw-opt-card.sel').forEach(function(c) {
      if (c.getAttribute('data-opt') === 'svc') return;
      total += parseFloat(c.dataset.add || 0);
    });
    if (_postcodeResolved) total += selectedServiceKind() === 'workshop' ? 0 : serviceCharge(_courierQuote);
    var totalEl = document.getElementById('qwPriceTotal');
    if (totalEl) totalEl.textContent = gbp.format(total);
    var bigEl = document.getElementById('qwPriceBig');
    if (bigEl) bigEl.textContent = gbp.format(total);
    var fromEl = document.getElementById('qwPriceFrom');
    if (fromEl && _postcodeResolved) fromEl.textContent = 'All-in total';
    renderKlarnaLine(total);
    setPriceVisibility(true);
    if (!_postcodeResolved) { syncIcorrectQuote(); return; }
    maybeFireQuoteShown();
  }

  function selectServiceCard(svc) {
    var grid = document.getElementById('qwDeliveryGrid');
    if (!grid) return;
    grid.querySelectorAll('.qw-opt-card[data-opt="svc"]').forEach(function(c) {
      var on = c.getAttribute('data-svc') === svc;
      c.classList.toggle('sel', on);
      c.classList.toggle('active', on);
    });
  }

  function buildServiceCards() {
    return '<div class="qw-opt-section qw-service-mapper" id="qwService">' +
      '<div class="qw-panel-h">Getting it to us</div>' +
      '<div class="qw-loc-card" id="qwLocCard">' + locationHtml() + '</div>' +
      '<div class="qw-loc-sum" id="qwLocSum" hidden><span id="qwLocSumText"></span><button type="button" class="qw-res-link" id="qwLocEdit">Change</button></div>' +
      '<div class="qw-delivery-reveal" id="qwDeliveryReveal" hidden>' +
        '<div class="qw-delivery-choice" id="qwDeliveryChoice">' +
          '<div class="qw-delivery-grid qw-opt-row qw-svc-row" id="qwDeliveryGrid">' +
            '<button type="button" class="qw-delivery-card qw-opt-card sel active" data-opt="svc" data-svc="courier" data-add="0">' +
              '<span class="qw-delivery-radio" aria-hidden="true"><span></span></span>' +
              '<span class="qw-delivery-body">' +
                '<span class="qw-delivery-title qw-opt-name">Courier collection</span>' +
                '<span class="qw-delivery-sub qw-opt-meta">We collect from your door across London</span>' +
              '</span>' +
              '<span class="qw-rec">Recommended</span>' +
              '<span class="qw-delivery-price qw-opt-price" id="qwCourierPriceLbl">-</span>' +
            '</button>' +
            '<button type="button" class="qw-delivery-card qw-opt-card" data-opt="svc" data-svc="workshop" data-add="0" hidden>' +
              '<span class="qw-delivery-radio" aria-hidden="true"><span></span></span>' +
              '<span class="qw-delivery-body">' +
                '<span class="qw-delivery-title qw-opt-name">Walk-in service</span>' +
                '<span class="qw-delivery-sub qw-opt-meta">Bring it to our Fitzrovia workshop</span>' +
              '</span>' +
              '<span class="qw-delivery-price qw-opt-price free">Free</span>' +
            '</button>' +
            '<button type="button" class="qw-delivery-card qw-opt-card" data-opt="svc" data-svc="mailin" data-add="0">' +
              '<span class="qw-delivery-radio" aria-hidden="true"><span></span></span>' +
              '<span class="qw-delivery-body">' +
                '<span class="qw-delivery-title qw-opt-name">Mail-in pack</span>' +
                '<span class="qw-delivery-sub qw-opt-meta">Tracked, insured pack within 24h</span>' +
              '</span>' +
              '<span class="qw-delivery-price qw-opt-price" id="qwMailinPriceLbl">-</span>' +
            '</button>' +
          '</div>' +
        '</div>' +
        '<div class="qw-slot-panel" id="qwSlotPanel" hidden>' +
          '<div class="qw-section-label">Pick a collection window</div>' +
          '<div class="qw-date-row">' +
            '<div class="qw-date-strip" id="qwSlotDates" role="listbox" aria-label="Collection dates"></div>' +
            '<button type="button" class="qw-date-more" id="qwDateMore" aria-label="Open calendar for more dates" title="More dates">' +
              '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 5l7 7-7 7" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
            '</button>' +
          '</div>' +
          '<div class="qw-window-strip" id="qwSlotParts" role="listbox" aria-label="Collection times"></div>' +
        '</div>' +
        '<div class="qw-cal-modal" id="qwCalModal" hidden>' +
          '<div class="qw-cal-backdrop" data-cal-close="1"></div>' +
          '<div class="qw-cal-sheet" role="dialog" aria-modal="true" aria-labelledby="qwCalTitle">' +
            '<div class="qw-cal-head">' +
              '<div class="qw-cal-title" id="qwCalTitle">Choose a date</div>' +
              '<button type="button" class="qw-cal-close" data-cal-close="1" aria-label="Close calendar">×</button>' +
            '</div>' +
            '<p class="qw-closure-note" id="qwCalClosureNote" hidden></p>' +
            '<div class="qw-cal-grid" id="qwCalGrid"></div>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function dateButtonHtml(d, active) {
    return '<button type="button" class="qw-date-btn' + (active ? ' active' : '') + '" data-iso="' + d.iso + '" role="option" aria-selected="' + (active ? 'true' : 'false') + '">' +
      '<span class="qw-date-dow">' + (d.isToday ? 'Today' : d.labelDow) + '</span>' +
      '<span class="qw-date-day">' + d.labelDay + '</span>' +
      '<span class="qw-date-mon">' + d.labelMon + '</span></button>';
  }

  function stripDatesAround(allDates, selectedIso, count) {
    if (!allDates || !allDates.length) return [];
    var n = Math.min(count || SLOT_STRIP_COUNT, allDates.length);
    var idx = 0;
    for (var i = 0; i < allDates.length; i++) {
      if (allDates[i].iso === selectedIso) { idx = i; break; }
    }
    var start = Math.max(0, Math.min(idx - Math.floor((n - 1) / 2), allDates.length - n));
    return allDates.slice(start, start + n);
  }

  function findSlotDate(iso) {
    for (var i = 0; i < _collectionSlotDates.length; i++) {
      if (_collectionSlotDates[i].iso === iso) return _collectionSlotDates[i];
    }
    return null;
  }

  function closeCollectionCalendar() {
    var modal = document.getElementById('qwCalModal');
    if (modal) modal.hidden = true;
  }

  function openCollectionCalendar() {
    var modal = document.getElementById('qwCalModal');
    var grid = document.getElementById('qwCalGrid');
    if (!modal || !grid || !_collectionSlotDates.length) return;
    var selectedIso = _collectionSlot.date && _collectionSlot.date.iso;
    grid.innerHTML = _collectionSlotDates.map(function(d) {
      var on = d.iso === selectedIso;
      return '<button type="button" class="qw-cal-day' + (on ? ' active' : '') + '" data-iso="' + d.iso + '">' +
        '<span class="qw-cal-dow">' + d.labelDow + '</span>' +
        '<span class="qw-cal-num">' + d.labelDay + '</span>' +
        '<span class="qw-cal-mon">' + d.labelMon + '</span></button>';
    }).join('');
    grid.querySelectorAll('.qw-cal-day').forEach(function(btn) {
      btn.addEventListener('click', function() {
        selectCollectionDate(btn.getAttribute('data-iso'));
        closeCollectionCalendar();
      });
    });
    modal.hidden = false;
  }

  function paintDateStrip() {
    var datesEl = document.getElementById('qwSlotDates');
    if (!datesEl || !_collectionSlotDates.length) return;
    var selectedIso = (_collectionSlot.date && _collectionSlot.date.iso) || _collectionSlotDates[0].iso;
    var strip = stripDatesAround(_collectionSlotDates, selectedIso, SLOT_STRIP_COUNT);
    datesEl.innerHTML = strip.map(function(d) {
      return dateButtonHtml(d, d.iso === selectedIso);
    }).join('');
    datesEl.querySelectorAll('.qw-date-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        selectCollectionDate(btn.getAttribute('data-iso'));
      });
    });
  }

  /* Walk-in helpers: assets/quote-wizard-walkin.js */
  function workshopDates(list) {
    return window.ICorrectWalkin ? window.ICorrectWalkin.dates(list, londonWall(), isoJourneyDate, { allowSameDay: CFG.sameDayDropOff !== false }) : list;
  }

  function selectCollectionDate(iso) {
    var found = findSlotDate(iso);
    if (!found) return;
    _collectionSlot.date = found;
    paintDateStrip();
    renderSlotParts();
    syncIcorrectQuote();
    refreshServiceJourney();
    trackSlotSelected();
  }

  /* Closure sits in the bookable window (or between today and the first open day). */
  function closureNoteText(dates) {
    var api = window.ICorrectClosedDates;
    if (!api || typeof api.noteForSpan !== 'function' || !dates || !dates.length) return '';
    var from = dates[0].iso;
    var to = dates[0].iso;
    for (var i = 1; i < dates.length; i++) {
      if (dates[i].iso < from) from = dates[i].iso;
      if (dates[i].iso > to) to = dates[i].iso;
    }
    var today = isoJourneyDate(londonWall().date);
    if (today && today < from) from = today;
    return api.noteForSpan(from, to) || '';
  }

  function updateClosureNote(dates) {
    var text = closureNoteText(dates);
    var grid = document.getElementById('qwCalGrid');
    if (grid) {
      if (text) grid.setAttribute('aria-describedby', 'qwCalClosureNote');
      else grid.removeAttribute('aria-describedby');
    }
    document.querySelectorAll('.qw-closure-note').forEach(function (el) {
      el.textContent = text;
      el.hidden = !text;
    });
  }

  /* Express: keep the dates that can meet it. Same-Day needs today's morning. */
  function applySpeedToDates(list) {
    var speed = selectedSpeed();
    var note = '';
    if (speed === 'same') {
      var todayIso = isoJourneyDate(londonWall().date);
      var today = list.filter(function(d) { return d.iso === todayIso; });
      /* The last walk-in time that makes it is 11am, so it has to be booked before 11. */
      var cutoff = selectedServiceKind() === 'workshop' ? 11 : 12;
      if (londonWall().hour < cutoff && today.length) list = today;
      else if (cutoff === 11 && londonWall().hour < 12 && today.length) { resetSpeedToStandard(); note = 'The last Same-Day Express appointment today was 11am. You are on Standard, included in the price.'; }
      else { resetSpeedToStandard(); note = 'Same-Day Express needs a central London collection or drop-off today before 12:00 PM. You are on Standard, included in the price.'; }
    } else if (speed !== 'standard') {
      var from = speedFromDate();
      var fromIso = from ? isoJourneyDate(from) : '';
      if (fromIso) list = list.filter(function(d) { return d.iso >= fromIso; });
    }
    if (note) showSpeedNote(note);
    return list;
  }

  function showSpeedNote(text) {
    var el = document.getElementById('qwSpeedNote');
    if (el) { el.textContent = text || ''; el.hidden = !text; }
  }

  /* Puts the choice back to the free option and reprices. */
  function resetSpeedToStandard() {
    var cards = document.querySelectorAll('.qw-opt-card[data-opt="speed"]');
    if (!cards.length) return;
    cards.forEach(function(c) { c.classList.toggle('sel', c.getAttribute('data-speed') === 'standard'); });
    paintTrustTurnaround();
    refreshAllInTotal();
  }

  function paintTrustTurnaround() {
    var trust = document.getElementById('qwTrustTurnaround');
    if (trust) trust.textContent = turnaroundClaimLabel(S.device, {});
    paintTatLink();
  }

  /* Turnaround block under the price. The link shows only when a faster option can be picked. */
  function paintTatLink() {
    var lbl = document.getElementById('qwTatLbl');
    var more = document.getElementById('qwTatMore');
    if (!lbl || !more) return;
    var chosen = document.querySelector('.qw-turn .qw-opt-card.sel[data-opt="speed"]');
    var faster = document.querySelector('.qw-turn .qw-opt-card[data-opt="speed"]:not([data-speed="standard"]):not([aria-disabled])');
    lbl.textContent = chosen && parseFloat(chosen.dataset.add || 0) > 0 ? 'Your turnaround time' : 'Standard turnaround time';
    more.textContent = S.route === 'diagnostic' ? 'Faster quote options below' : 'Express options below';
    more.hidden = !faster;
  }

  function onSpeedPicked(card) {
    showSpeedNote('');
    if (_postcodeResolved && _courierQuote && selectedServiceKind() !== 'mailin') renderCollectionSlots(_courierQuote.band);
    paintTrustTurnaround();
    refreshServiceJourney();
    trackWizardEvent('wizard_speed_selected', { speed: card.getAttribute('data-speed'), speed_price: parseFloat(card.dataset.add || 0) });
  }

  function bookableDates(band, workshop, count) {
    var slots = window.ICorrectCourierSlots;
    var list = slots ? slots.listCollectionDates(band, { count: count, includeWeekends: false }).dates || [] : [];
    return workshop ? workshopDates(list) : list;
  }

  /* Same-day collection is the default until 12:00 PM London. After that the next
     day is preselected; today can still be picked while the courier offers it. */
  function defaultSlotDate(list, workshop) {
    var first = list[0] || null;
    if (first && list[1] && !workshop && first.isToday && londonWall().hour >= 12) return list[1];
    return first;
  }

  /* Courier: a morning or afternoon window, first one preselected.
     Walk-in: an hourly appointment the customer has to pick. */
  function renderSlotParts() {
    var panel = document.getElementById('qwSlotPanel');
    var partsEl = document.getElementById('qwSlotParts');
    if (!panel || !partsEl || !_collectionSlot.date) return;
    var wall = londonWall();
    var walkin = selectedServiceKind() === 'workshop' && !!window.ICorrectWalkin;
    var same = selectedSpeed() === 'same';
    var parts = walkin
      ? window.ICorrectWalkin.times(_collectionSlot.date.iso === isoJourneyDate(wall.date) ? wall.hour : 0, same)
      : window.ICorrectCourierSlots.dayParts().filter(function(p) { return !same || p.id === 'AM'; });
    var keepPart = _collectionSlot.part && _collectionSlot.part.id;
    /* Today after 12:00 starts on Afternoon, never on a window that has passed. */
    var pastMorning = !walkin && _collectionSlot.date.isToday && wall.hour >= 12;
    var activePart = parts.filter(function(p) { return p.id === keepPart && !(pastMorning && p.id === 'AM'); })[0] ||
      (walkin ? null : (pastMorning ? parts[1] : null) || parts[0]) || null;
    _collectionSlot.part = activePart;
    panel.querySelector('.qw-section-label').textContent = walkin ? 'Pick an appointment time' : 'Pick a collection window';
    document.getElementById('qwSlotDates').setAttribute('aria-label', walkin ? 'Appointment dates' : 'Collection dates');
    partsEl.setAttribute('aria-label', walkin ? 'Appointment times' : 'Collection times');
    partsEl.classList.toggle('qw-window-strip--times', walkin);
    partsEl.innerHTML = parts.map(function(p) {
      var on = activePart && p.id === activePart.id;
      return '<button type="button" class="qw-window-btn' + (on ? ' active' : '') + '" data-part="' + p.id + '" role="option" aria-selected="' + (on ? 'true' : 'false') + '">' +
        '<span class="qw-window-label">' + p.label + '</span>' +
        (p.detail ? '<span class="qw-window-detail">' + String(p.detail).replace(' \u2013 ', ' to ') + '</span>' : '') + '</button>';
    }).join('');
    partsEl.querySelectorAll('.qw-window-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        partsEl.querySelectorAll('.qw-window-btn').forEach(function(b) {
          b.classList.remove('active');
          b.setAttribute('aria-selected', 'false');
        });
        btn.classList.add('active');
        btn.setAttribute('aria-selected', 'true');
        var id = btn.getAttribute('data-part');
        _collectionSlot.part = parts.filter(function(p) { return p.id === id; })[0] || null;
        var err = document.getElementById('qwServiceErr');
        if (err && walkin) err.textContent = '';
        syncIcorrectQuote();
        refreshServiceJourney();
        trackSlotSelected();
      });
    });
  }

  function renderCollectionSlots(band) {
    var panel = document.getElementById('qwSlotPanel');
    var datesEl = document.getElementById('qwSlotDates');
    var partsEl = document.getElementById('qwSlotParts');
    var moreBtn = document.getElementById('qwDateMore');
    var modal = document.getElementById('qwCalModal');
    if (!panel || !datesEl || !partsEl || !window.ICorrectCourierSlots) {
      if (panel) panel.hidden = true;
      return;
    }
    _collectionSlotDates = applySpeedToDates(bookableDates(band, selectedServiceKind() === 'workshop', SLOT_CALENDAR_COUNT));
    updateClosureNote(_collectionSlotDates);
    if (!_collectionSlotDates.length) {
      panel.hidden = true;
      return;
    }

    var keepIso = _collectionSlot.date && _collectionSlot.date.iso;
    _collectionSlot.date = (keepIso && findSlotDate(keepIso)) || defaultSlotDate(_collectionSlotDates, selectedServiceKind() === 'workshop');
    paintDateStrip();

    renderSlotParts();
    if (moreBtn && !moreBtn._qwWired) {
      moreBtn._qwWired = true;
      moreBtn.addEventListener('click', openCollectionCalendar);
    }
    if (modal && !modal._qwWired) {
      modal._qwWired = true;
      modal.addEventListener('click', function(e) {
        var t = e.target;
        if (t && t.getAttribute && t.getAttribute('data-cal-close')) closeCollectionCalendar();
      });
      document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape' && modal && !modal.hidden) closeCollectionCalendar();
      });
    }

    panel.hidden = false;
    refreshServiceJourney();
    trackSlotSelected();
  }

  function shouldShowCollectionNotice(resolved, quote, selectedKind, area) {
    if (!resolved || !quote || !area) return false;
    return quote.service === 'courier' && !quote.forcedMailIn && selectedKind === 'courier';
  }

  var COLLECT_PIN_SVG = '<svg class="qw-collect-pin" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 2.4a7 7 0 0 0-7 7c0 5.2 7 12.2 7 12.2s7-7 7-12.2a7 7 0 0 0-7-7z"/><circle cx="12" cy="9.4" r="2.35" fill="#FFF7E6"/></svg>';

  function updateCollectionNotice() {
    var el = document.getElementById('qwCollectionNotice');
    var res = document.getElementById('qwResCard');
    var area = currentPostcodeValue();
    var kind = selectedServiceKind();
    var walkin = _postcodeResolved && kind === 'workshop';
    var show = walkin || shouldShowCollectionNotice(_postcodeResolved, _courierQuote, kind, area);
    if (res) res.classList.toggle('qw-res--collect-note', show);
    if (!el) return;
    if (!show) { el.hidden = true; paintStickyNote(); return; }
    var key = walkin ? 'walk-in' : area;
    if (el.getAttribute('data-pc') !== key) {
      el.innerHTML = COLLECT_PIN_SVG + '<p class="qw-collect-copy">' + (walkin
        ? '<span class="qw-collect-rest">Bring it to 12 Margaret Street, Fitzrovia W1W 8JQ.</span> <span class="qw-collect-rest">We’ll email to confirm your appointment.</span>'
        : '<strong class="qw-collect-strong">Collecting from ' + esc(area) + '.</strong><span class="qw-collect-rest">Please use this as your shipping address at checkout.</span>') + '</p>';
      el.setAttribute('data-pc', key);
    }
    el.hidden = false;
    paintStickyNote();
  }

  function dropoffEnabled() {
    return CFG.dropOff !== false && !!window.ICorrectWalkin;
  }

  /* Outside the courier area the mail-in card is the only choice and says so positively. */
  function paintMailinCard(quote) {
    var card = document.querySelector('.qw-opt-card[data-svc="mailin"]');
    if (!card) return;
    var only = !!quote.forcedMailIn && !_loc.london && !_loc.travel;
    var free = serviceCharge(quote) === 0;
    card.querySelector('.qw-opt-name').textContent = only ? (free ? 'Free tracked and insured UK mail-in' : 'Tracked and insured UK mail-in') : 'Mail-in pack';
    card.querySelector('.qw-opt-meta').textContent = only ? 'We send the pack within 24h. You post it back prepaid.' : 'Tracked, insured pack within 24h';
  }

  function mailinDropsSameDay() {
    if (selectedSpeed() !== 'same') return;
    resetSpeedToStandard();
    showSpeedNote('Same-Day Express is for London collection. For mail-in you are on Standard, included in the price.');
  }

  function applyCourierQuoteToUI(quote) {
    _courierQuote = quote;
    _postcodeResolved = !!quote;
    function show(id, on) { var el = document.getElementById(id); if (el) el.hidden = !on; }
    function text(id, t) { var el = document.getElementById(id); if (el) el.textContent = t; }
    show('qwLocCard', !quote);
    show('qwLocSum', !!quote);
    show('qwDeliveryReveal', !!quote);
    if (!quote) {
      _quoteShownCaptured = false;
      _collectionSlot = { date: null, part: null };
      _collectionSlotDates = [];
      selectServiceCard('courier');
      closeCollectionCalendar();
      refreshAllInTotal();
      refreshServiceJourney();
      updateCollectionNotice();
      return;
    }
    var area = currentPostcodeValue();
    text('qwLocSumText', visiting() ? 'Visiting us in Fitzrovia' : !_loc.london ? 'Based outside London'
      : quote.courierAvailable === false ? 'Courier collection is not available for this repair in ' + area : 'Based in London, ' + area);
    text('qwCourierPriceLbl', visiting() && !area ? (collectOftenFree() ? 'Often free' : 'Check your area') : formatServiceCardHint(quote.service === 'courier' ? quote : quoteForService('courier', area), 'courier'));
    text('qwMailinPriceLbl', formatServiceCardHint(quote, 'mailin'));
    paintMailinCard(quote);
    paintServiceGrid(quote);
    if (visiting()) {
      selectServiceCard('workshop');
      renderCollectionSlots(quote.band);
      trackWizardEventOnce('dropoff_opened', 'wizard_dropoff_opened', courierTrackExtra(quote, {}));
    } else if (quote.service === 'courier') {
      selectServiceCard('courier');
      renderCollectionSlots(quote.band);
    } else {
      selectServiceCard('mailin');
      mailinDropsSameDay();
      show('qwSlotPanel', false);
      _collectionSlot = { date: null, part: null };
      refreshServiceJourney();
    }
    refreshAllInTotal();
    updateCollectionNotice();
    trackCourierQuoteEvents(_courierQuote);
  }

  /* Prices the service for the answered location. Unanswered = nothing shown yet. */
  function resolveLocation() {
    if (locationError()) {
      if (_postcodeResolved) applyCourierQuoteToUI(null);
      return;
    }
    if (!window.ICorrectCourier || !window.__QW_BANDS) {
      ensureCourierAssets().then(function() { if (window.__QW_BANDS) resolveLocation(); }).catch(function() {});
      return;
    }
    var area = currentPostcodeValue();
    var quote = quoteForService('courier', area);
    applyCourierQuoteToUI(quote);
  }

  function wireCourierService(container) {
    ensureCourierAssets().catch(function(){});
    _postcodeResolved = false;
    _courierQuote = null;
    wireLocation(resolveLocation);
    var edit = document.getElementById('qwLocEdit');
    if (edit) edit.onclick = function() {
      applyCourierQuoteToUI(null);
      var on = document.querySelector('.qw-loc-btn[aria-pressed="true"]');
      if (on) on.focus();
    };

    function chooseWalkin() {
      selectServiceCard('workshop');
      renderCollectionSlots(_courierQuote.band);
      document.getElementById('qwLocSumText').textContent = 'Visiting us in Fitzrovia';
      updateCollectionNotice();
      refreshServiceJourney();
      refreshAllInTotal();
      syncIcorrectQuote();
      trackWizardEventOnce('dropoff_opened', 'wizard_dropoff_opened', courierTrackExtra(_courierQuote, {}));
    }

    container.querySelectorAll('.qw-opt-card[data-opt="svc"]').forEach(function(card) {
      card.addEventListener('click', function() {
        if (!_postcodeResolved) return;
        var svc = card.getAttribute('data-svc');
        var err = document.getElementById('qwServiceErr');
        if (err) err.textContent = '';
        _collectionSlot = { date: null, part: null };
        if (_loc.london) {
          _loc.how = svc === 'workshop' ? 'visit' : 'collect';
          container.querySelectorAll('[data-how]').forEach(function(x) { x.setAttribute('aria-pressed', String(x.getAttribute('data-how') === _loc.how)); });
          document.getElementById('qwLocArea').hidden = !areaWanted();
          document.getElementById('qwLocVisit').hidden = !visiting();
          if (locationError()) {
            applyCourierQuoteToUI(null);
            document.getElementById('qwPostcode').focus();
            return;
          }
        } else if (_loc.travel) {
          _loc.how = svc === 'workshop' ? 'visit' : 'post';
        }
        if (svc === 'workshop') { chooseWalkin(); return; }
        selectServiceCard(svc);
        setTimeout(resolveLocation, 0);
      });
    });
  }

  /* Turnaround cards: detected dynamically from the product page HTML.
     The product template renders .turn_arround_time-wrapper only if the
     turnaround metafield exists. We fetch the page, check for that marker,
     and parse the express price. Cached per handle. Zero maintenance. */
  var _expressCache = {};
  async function detectExpressFromPage(handle) {
    if (_expressCache[handle] !== undefined) return _expressCache[handle];
    try {
      var res = await fetch('/products/' + handle);
      if (!res.ok) { _expressCache[handle] = null; return null; }
      var html = await res.text();
      var marker = html.indexOf('turn_arround_time-wrapper');
      if (marker === -1) { _expressCache[handle] = null; return null; }
      var priceMatch = html.match(/id="one_day-btn"[^>]*data-price="([^"]+)"/);
      var price = priceMatch ? parseFloat(priceMatch[1]) : 0;
      var variantMatch = html.match(/id="one_day-btn"[^>]*value="(\d+)"/);
      var variantId = variantMatch ? parseInt(variantMatch[1], 10) : null;
      if (!price) {
        var fastSection = html.substring(marker, marker + 2000);
        var moneyMatch = fastSection.match(/\+[£](\d+(?:\.\d+)?)/);
        price = moneyMatch ? parseFloat(moneyMatch[1]) : 0;
      }
      if (!variantId) {
        var vidMatch = html.match(/name="turn_arround_time"[^>]*value="(\d+)"/);
        if (!vidMatch) vidMatch = html.match(/id="one_day-btn"[^>]*value="(\d+)"/);
        variantId = vidMatch ? parseInt(vidMatch[1], 10) : null;
      }
      var result = price ? { price: price, variantId: variantId } : null;
      _expressCache[handle] = result;
      return result;
    } catch(e) { _expressCache[handle] = null; return null; }
  }

  function isTodayDate(d) { return isoJourneyDate(d) === isoJourneyDate(londonWall().date); }
  function dayLabel(d) { return isTodayDate(d) ? 'today' : formatJourneyDate(d); }

  /* Standard / Express cards (ICO-214). Same card look as the service choice.
     Dates follow the chosen service and day, so they always match the estimate below. */
  function buildSpeedCards(diagnostic) {
    var lib = window.ICorrectRepairJourney;
    if (!lib || typeof lib.speedOptions !== 'function') return '';
    if (!diagnostic && needsAppleFaceIdModule(S.device)) return '';
    var ex = expressConfig();
    var kind = _postcodeResolved ? selectedServiceKind() : 'courier';
    var band = _postcodeResolved && _courierQuote ? _courierQuote.band : 'B1';
    var first = _postcodeResolved ? bookableDates(band, kind === 'workshop', 1)[0] : null;
    var opts = lib.speedOptions({ diagnostic: diagnostic, board: boardCouldBeCause(_resIssue), device: S.device, model: S.model, repairType: S.repairType, collect: first ? first.date : estimatedCollectDate(), capacity: ex ? ex.capacity : {} });
    opts = opts.filter(function(o) {
      if (o.id === 'same' && (kind === 'mailin' || (kind === 'courier' && band !== 'B1' && band !== 'B2'))) return false;
      return o.id === 'standard' || (ex && ex.variants && ex.variants[diagnostic ? 'diagnostic' : o.id]);
    });
    if (opts.length < 2) return '';
    var chosen = _collectionSlot.date ? parseISODate(_collectionSlot.date.iso) : estimatedCollectDate();
    opts.forEach(function(o) {
      if (kind === 'mailin') {
        var m = diagnostic ? lib.mailinDiagnosticJourney(new Date(), { speed: o.id, board: boardCouldBeCause(_resIssue) }) : lib.mailinRepairJourney(S.device, new Date(), repairClockOpts({ diagnostic: false, speed: o.id }));
        o.date = m.quoteDate || m.returnDate;
        o.full = false;
        return;
      }
      var d = chosen.getTime() > o.from.getTime() ? chosen : o.from;
      if (o.id === 'standard') o.date = addWorkingDays(chosen, diagnostic ? lib.diagnosticDays(diagnosticClock()) : o.days);
      else if (o.id === 'next') o.date = addWorkingDays(d, 1);
      else if (o.id === 'express') o.date = lib.diagnosticQuoteDate(d, { speed: 'express', part: diagnosticClock().part });
    });
    var html = opts.map(function(o) {
      var name = 'Standard', meta = '', tag = '';
      /* Name and price only. The dates are in the timeline underneath; a line shows only when an option is limited. */
      if (o.id === 'standard') meta = '';
      else if (o.id === 'next') {
        name = 'Next Working Day Express';
        meta = !o.full ? '' : o.date.getTime() >= opts[0].date.getTime() ? 'Today is full. Same date as Standard' : 'Today is full';
        tag = o.full || kind === 'mailin' ? '' : o.left + ' left today';
      } else if (o.id === 'same') {
        name = 'Same-Day Express';
        meta = o.reason === 'cutoff' ? 'Closed at 12:00 PM. Opens ' + formatJourneyDate(o.opens)
          : o.reason === 'full' ? 'Both slots for today are taken' : '';
        tag = o.disabled ? '' : o.left + ' left today';
      } else {
        name = 'Express diagnostic';
        meta = o.full ? 'Today is full' : '';
        tag = o.full || kind === 'mailin' ? '' : o.left + ' left today';
      }
      var vid = o.id === 'standard' ? 0 : ex.variants[diagnostic ? 'diagnostic' : o.id];
      return '<div class="qw-opt-card qw-speed-card' + (o.id === 'standard' ? ' sel' : '') + (o.disabled ? ' qw-opt-disabled' : '') + '" data-opt="speed" data-speed="' + o.id + '" data-add="' + o.price + '" data-vid="' + vid + '" data-from="' + isoJourneyDate(o.from) + '"' + (o.disabled ? ' aria-disabled="true"' : '') + ' tabindex="0">' +
        '<div class="qw-opt-name">' + name + '</div>' +
        (meta ? '<div class="qw-opt-meta">' + esc(meta) + '</div>' : '') +
        '<div class="qw-opt-price' + (o.price ? '' : ' free') + '">' + (o.price ? '+' + gbp.format(o.price) : 'Included') + '</div>' +
        (tag ? '<span class="qw-rec qw-speed-tag">' + esc(tag) + '</span>' : '') +
      '</div>';
    }).join('');
    return '<div class="qw-opt-section qw-speed"><div class="qw-opt-label">' + (diagnostic ? 'When you get your quote' : 'Repair turnaround') + '</div>' +
      '<div class="qw-opt-row">' + html + '</div></div>';
  }

  var SPEED_HOST = '<div id="qwSpeedHost"></div>';

  /* Redraws the cards for the current service and day. Keeps the choice, or drops to Standard if it is gone. */
  function paintSpeedCards() {
    var host = document.getElementById('qwSpeedHost');
    if (!host) return;
    var was = selectedSpeed();
    var html = buildSpeedCards(S.route === 'diagnostic');
    if (host._html === html) return;
    var focused = host.contains(document.activeElement);
    host._html = html;
    host.innerHTML = html;
    wireOptCards(host);
    if (was === 'standard') return;
    var keep = host.querySelector('[data-speed="' + was + '"]:not([aria-disabled])');
    if (!keep) { resetSpeedToStandard(); return; }
    host.querySelectorAll('.qw-opt-card').forEach(function(c) { c.classList.toggle('sel', c === keep); });
    if (focused) keep.focus({ preventScroll: true });
  }

  function buildTurnaroundCards(expressData) {
    if (!expressData || !expressData.price) return '';
    /* No Fast option when the Face ID module has to come from Apple. */
    if (needsAppleFaceIdModule(S.device)) return '';
    var standardMeta = turnaroundClaimLabel(S.device);
    var fastMeta = repairBenchDays(S.device) <= 1 ? 'Priority' : '1 working day';
    return '<div class="qw-opt-section">' +
      '<div class="qw-opt-label">Repair turnaround</div>' +
      '<div class="qw-opt-row">' +
        '<div class="qw-opt-card sel" data-opt="speed" data-add="0" data-vid="0" tabindex="0">' +
          '<div class="qw-opt-name">Standard</div>' +
          '<div class="qw-opt-meta">' + esc(standardMeta) + '</div>' +
          '<div class="qw-opt-price free">Included</div>' +
        '</div>' +
        '<div class="qw-opt-card" data-opt="speed" data-add="' + expressData.price + '" data-vid="' + (expressData.variantId || 0) + '" tabindex="0">' +
          '<div class="qw-opt-name">Fast</div>' +
          '<div class="qw-opt-meta">' + esc(fastMeta) + '</div>' +
          '<div class="qw-opt-price">+' + gbp.format(expressData.price) + '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  /* =============================================
     NAVIGATION + BREADCRUMB + PROGRESS
     ============================================= */
  /* Hold the wizard chrome at the same viewport Y across step swaps so
     Device → Model → Fault doesn't jump when content height changes.
     Only pin when the chrome was already on-screen. Never yank the page
     down to the wizard (that hijacked homepage load when the module sits
     below the hero). */
  function pinWizardChrome(beforeTop) {
    if (_suppressScroll) return;
    if (typeof beforeTop !== 'number') return;
    var anchor = document.querySelector('.qw-prog') || document.querySelector('.qw-wizard');
    if (!anchor) return;
    var vh = window.innerHeight || document.documentElement.clientHeight || 0;
    /* Chrome started below the fold / off-page — leave scroll alone. */
    if (beforeTop > vh * 0.9 || beforeTop < -120) return;
    var rect = anchor.getBoundingClientRect();
    var delta = rect.top - beforeTop;
    if (Math.abs(delta) > 1) {
      try { window.scrollBy(0, delta); } catch (e) {}
    }
  }

  function go(n) {
    /* Product pages start past the model step, so Back needs it drawn first. */
    var modelBox = document.getElementById('qw-mC');
    if (n === 2 && S.device && modelBox && !modelBox.firstChild) renderModelGroups(S.device);
    var anchor = document.querySelector('.qw-prog') || document.querySelector('.qw-wizard');
    var beforeTop = anchor ? anchor.getBoundingClientRect().top : null;
    if (n < S.step) clearTrackedStepsAfter(n);
    S.step = n;
    _stepStartTime = Date.now();
    history.pushState({ step: n, device: S.device, model: S.model, fault: S.fault }, '');
    document.querySelectorAll('.qw-step').forEach(function(el) { el.classList.remove('on'); });
    var stepEl = document.getElementById('qw-s' + n);
    if (stepEl) stepEl.classList.add('on');
    updateProg(n);
    updateCrumb();
    requestAnimationFrame(function() { pinWizardChrome(beforeTop); });
  }

  /* Issue → service/pricing is a full-screen transition (same feel as device → model). */
  function openResolutionScreen(title, sub) {
    var tC = document.getElementById('qw-tC');
    if (tC) tC.hidden = true;
    var rP = document.getElementById('qw-rP');
    if (rP) {
      rP.hidden = false;
      rP.removeAttribute('style');
    }
    var titleEl = document.getElementById('qw-s4t');
    if (titleEl && title) titleEl.textContent = title;
    var subEl = document.getElementById('qw-s4s');
    if (subEl && sub !== undefined) {
      subEl.textContent = sub;
      subEl.hidden = !sub;
    }
    updateProg(4);
    /* Don't scroll to progress pills — focusQuoteEntry runs after the card renders. */
  }

  function hideResolutionPanel() {
    var rP = document.getElementById('qw-rP');
    if (rP) {
      rP.hidden = true;
      rP.innerHTML = '';
      rP.removeAttribute('style');
    }
  }

  function resolutionScreenOpen() {
    var rP = document.getElementById('qw-rP');
    return !!(rP && !rP.hidden && rP.innerHTML);
  }

  function updateProg(step) {
    var mono = document.getElementById('qwProgMono');
    if (mono) mono.textContent = 'Step ' + step + ' of 4';
    document.querySelectorAll('.qw-prog-s').forEach(function(el) {
      var s = parseInt(el.dataset.s, 10);
      el.classList.remove('on', 'done', 'current');
      if (s < step) {
        el.classList.add('done');
        el.disabled = false;
        el.setAttribute('aria-current', 'false');
      } else if (s === step) {
        el.classList.add('on', 'current');
        el.disabled = false;
        el.setAttribute('aria-current', 'step');
      } else {
        el.disabled = true;
        el.setAttribute('aria-current', 'false');
      }
    });
  }

  /* [4.3] Breadcrumb */
  function updateCrumb() {
    var el = document.getElementById('qw-crumb');
    if (!el) return;
    var parts = [];
    if (S.device) parts.push({ label: DN[S.device] || S.device, step: 1 });
    if (S.model) parts.push({ label: S.device === 'macbook' ? S.model.replace(/ A\d{4}[^(]*/, ' ') : S.model, step: 2 });
    if (S.fault && S.step >= 4) parts.push({ label: faultDisplayLabel(S.device, S.fault), step: 3 });
    if (parts.length === 0) { el.innerHTML = ''; return; }
    /* On the quote the page header is hidden, so Back sits at the start of this row (CSS shows it there only). */
    el.innerHTML = (S.step === 4 ? '<button type="button" class="qw-crumb-back" id="qwCrumbBack"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>Back</button>' : '') +
      parts.map(function(p, i) {
        var sep = i > 0 ? '<span class="qw-crumb-sep">&rsaquo;</span>' : '';
        return sep + '<button class="qw-crumb-btn" data-go="' + p.step + '">' + esc(p.label) + '</button>';
      }).join('');
    var back = document.getElementById('qwCrumbBack');
    if (back) back.onclick = function() { var b = document.getElementById('qw-back4'); if (b) b.click(); };
    el.querySelectorAll('.qw-crumb-btn').forEach(function(btn) {
      btn.onclick = function() { var t = parseInt(btn.dataset.go); if (t < S.step) go(t); };
    });
  }

  /* [4.4] Clickable progress dots */
  function wireProgDots() {
    document.querySelectorAll('.qw-prog-s').forEach(function(el) {
      el.style.cursor = 'pointer';
      el.onclick = function() {
        var target = parseInt(el.dataset.s);
        if (target < S.step) go(target);
      };
    });
  }

  /* =============================================
     STEP 1: DEVICES
     ============================================= */
  function renderDevices() {
    var g = document.getElementById('qw-devGrid');
    if (!g) return;
    var existing = g.querySelectorAll('.qw-dev[data-dev]');
    if (existing.length) {
      existing.forEach(function(c) {
        var id = c.getAttribute('data-dev');
        var lbl = c.querySelector('.qw-dev-lbl');
        wireA11y(c, 'Select ' + (lbl ? lbl.textContent : id));
        c.onclick = function() { pickDev(id, c); };
      });
      return;
    }
    g.innerHTML = '';
    DEVS.forEach(function(d) {
      var c = document.createElement('div');
      c.className = 'qw-dev';
      c.setAttribute('data-dev', d.id);
      c.innerHTML = '<div class="qw-dev-ico">' + d.icon + '</div><span class="qw-dev-lbl">' + d.label + '</span>';
      wireA11y(c, 'Select ' + d.label);
      c.onclick = function() { pickDev(d.id, c); };
      g.appendChild(c);
    });
  }

  function pickDev(id, el) {
    S.device = id; S.model = null; S.modelGroup = null; S.fault = null; S.issue = null; S.route = null; S.repairType = null;
    S.collectionHandle = null; _repairsMap = {};
    syncIcorrectQuote();
    clearTrackedStepsAfter(1);
    document.querySelectorAll('#qw-s1 .qw-dev').forEach(function(c) { c.classList.remove('sel'); });
    if (el) el.classList.add('sel');
    trackWizardStart({
      start_step: 'device',
      step_name: 'device',
      step_number: 1
    });
    trackWizardStepComplete('device', 1, {
      selected_device: id
    });
    trackWizardStep(2);
    setTimeout(function() { renderModels(id); go(2); }, 150);
  }

  /* =============================================
     STEP 2: MODELS (accordion + auto-expand)
     ============================================= */
  /* Sort models: newest year first, then highest M-chip first within same year */
  function sortModels(models) {
    return models.slice().sort(function(a, b) {
      var ya = parseInt((a.name.match(/\((\d{4})\)/) || [])[1]) || 0;
      var yb = parseInt((b.name.match(/\((\d{4})\)/) || [])[1]) || 0;
      if (yb !== ya) return yb - ya;
      /* Extract M-chip number: M4=4, M3=3, M2=2, M1=1, none=0 */
      var ma = parseInt((a.name.match(/M(\d)/i) || [])[1]) || 0;
      var mb = parseInt((b.name.match(/M(\d)/i) || [])[1]) || 0;
      if (mb !== ma) return mb - ma;
      /* Within same chip, Max > Pro > base */
      var ra = a.name.indexOf('Max') !== -1 ? 3 : a.name.indexOf('Pro') !== -1 ? 2 : 1;
      var rb = b.name.indexOf('Max') !== -1 ? 3 : b.name.indexOf('Pro') !== -1 ? 2 : 1;
      return rb - ra;
    });
  }

  /* Model step mirrors workshop-os walk-in intake:
     device → series/range screen → exact model (e.g. MacBook A2338). */
  function renderModels(dev) {
    S.modelGroup = null;
    renderModelGroups(dev);
  }

  /* Hide models whose repairs are all drafted/unpublished in Shopify.
     The sync job marks those rows `unavailable` in the catalogue map, so this
     follows product status with no hardcoded list. Unknown models stay listed. */
  function catalogueOffersModel(dev, name) {
    var cat = window.ICorrectCatalogue;
    if (!cat || !window.__QW_CATALOGUE || typeof cat.modelIsOffered !== 'function') return true;
    return cat.modelIsOffered(window.__QW_CATALOGUE, dev, name);
  }

  function offeredGroup(dev, group) {
    var models = (group.models || []).filter(function(m) { return catalogueOffersModel(dev, m.name); });
    return Object.assign({}, group, { models: models });
  }

  function seriesNumber(g) { return parseInt((g.group.match(/\d+/) || [])[0], 10) || 0; }
  function macFamily(g) { return /Pro/.test(g.group) ? 'pro' : /Air/.test(g.group) ? 'air' : 'other'; }

  function offeredGroups(dev) {
    var groups = (MODELS[dev] || []).map(function(g) { return offeredGroup(dev, g); }).filter(function(g) { return g.models.length > 0; });
    /* iPhone: newest series first. The ones with no number go by when they came out; SE sits with the older phones. */
    if (dev === 'iphone') {
      var unnumbered = { Air: 16.9, SE: 10.8, Xs: 10.6, XR: 10.5, X: 10 };
      var age = function(g) { return seriesNumber(g) || unnumbered[g.group.replace('iPhone ', '')] || 0; };
      return groups.sort(function(a, b) { return age(b) - age(a); });
    }
    if (dev !== 'macbook') return groups;
    function rank(g) { return ({ pro: 0, air: 100, other: 200 })[macFamily(g)] + seriesNumber(g); }
    return groups.sort(function(a, b) { return rank(a) - rank(b); });
  }

  var _catalogueRerenderDone = false;
  function rerenderModelsWhenCatalogueLoads(dev) {
    if (window.__QW_CATALOGUE || _catalogueRerenderDone) return;
    _catalogueRerenderDone = true;
    ensureCourierAssets().then(function() {
      if (S.device === dev && !S.model && S.step === 2) {
        if (S.modelGroup) {
          var g = (MODELS[dev] || []).filter(function(x) { return x.group === S.modelGroup; })[0];
          if (g) { renderModelList(dev, g); return; }
        }
        renderModelGroups(dev);
      }
    }).catch(function(){});
  }

  function renderModelGroups(dev) {
    rerenderModelsWhenCatalogueLoads(dev);
    var c = document.getElementById('qw-mC');
    if (!c) return;
    c.innerHTML = '';
    var titleEl = document.getElementById('qw-s2t');
    if (titleEl) titleEl.textContent = 'Which ' + DN[dev] + ' is it?';
    var subEl = document.getElementById('qw-s2s') || document.querySelector('#qw-s2 .qw-s-sub');
    if (subEl) subEl.textContent = 'Choose the series first, then we’ll show the exact models.';
    var hP = document.getElementById('qw-hP');
    if (hP) { hP.classList.remove('open'); hP.innerHTML = ''; }
    var hT = document.getElementById('qw-hT');
    if (hT) hT.style.display = '';

    var groups = offeredGroups(dev);
    if (!groups || groups.length === 0) {
      c.innerHTML = '<div class="qw-empty"><p>We don\'t have pricing for this model yet. Get in touch for a quote.</p><a href="/pages/contact" class="qw-btn-book">Get in touch</a></div>';
      return;
    }

    /* Single series → skip straight to models (still one clear screen). */
    if (groups.length === 1) {
      pickModelGroup(dev, groups[0]);
      return;
    }

    var w = document.createElement('div'); w.className = 'qw-series-grid';
    groups.forEach(function(g, i) {
      if (dev === 'macbook' && i && macFamily(g) !== macFamily(groups[i - 1])) {
        var gap = document.createElement('div');
        gap.className = 'qw-series-gap';
        w.appendChild(gap);
      }
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'qw-series-card';
      btn.innerHTML =
        '<span class="qw-series-name">' + esc(g.group) + '</span>' +
        '<span class="qw-series-count">' + g.models.length + ' model' + (g.models.length === 1 ? '' : 's') + '</span>' +
        '<svg class="qw-series-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>';
      wireA11y(btn, 'Select ' + g.group);
      btn.onclick = function() { pickModelGroup(dev, g); };
      w.appendChild(btn);
    });
    c.appendChild(w);
    renderHelper(dev);
  }

  function pickModelGroup(dev, group) {
    if (offeredGroup(dev, group).models.length === 0) { renderModelGroups(dev); return; }
    S.modelGroup = group.group;
    renderModelList(dev, group);
  }

  /* Leave a prefilled / selected model and return to the model selector. */
  function changeModelSelection() {
    S.model = null;
    S.collectionHandle = null;
    S.modelGroup = null;
    S.fault = null;
    S.issue = null;
    S.route = null;
    S.repairType = null;
    S.preFault = null;
    S.preRepairType = null;
    _repairsMap = {};
    syncIcorrectQuote();
    clearTrackedStepsAfter(1);
    if (!S.device) {
      go(1);
      return;
    }
    renderModelGroups(S.device);
    go(2);
  }

  /* "MacBook Pro 14” ‘M3 & M3 Pro /Max’ A2918, A2992 (2023)" →
     { title: 'M3, M3 Pro or Max (2023)', nums: 'A2918 / A2992', hint: '' } */
  var MAC_HINTS = { A2251: '4 Thunderbolt ports', A2289: '2 Thunderbolt ports', A2159: '2 Thunderbolt ports', A1706: 'Touch Bar', A1989: 'Touch Bar', A1708: 'No Touch Bar' };
  function macModelLabel(name) {
    var t = String(name || '').replace(/[\u2018\u2019]/g, "'");
    var nums = t.match(/A\d{4}/g) || [];
    var year = ((t.match(/\((\d{4}[^)]*)\)/) || [])[1] || '').replace(/\s*[-\u2013]\s*/, ' to ');
    var chip = (t.match(/'(M\d[^']*)'/) || t.match(/\b(M\d(?: ?(?:Pro|Max|\/))*)/) || [])[1] || '';
    chip = chip.replace(/\s*\/\s*/, ' or ').replace(/\s*&\s*/, ', ').trim() || (nums.length ? 'Intel' : '');
    if (!chip) return { title: name, nums: '', hint: '' };
    return { title: chip + (year ? ' (' + year + ')' : ''), chip: chip, nums: nums.join(' / '), hint: MAC_HINTS[nums[0]] || '' };
  }

  function modelRowHtml(dev, name) {
    if (dev !== 'macbook') return '<span class="qw-mn">' + esc(name) + '</span>';
    var l = macModelLabel(name);
    return '<span class="qw-mn">' + esc(l.title) + (l.hint ? '<span class="qw-mn-hint">' + esc(l.hint) + '</span>' : '') + '</span>' +
      (l.nums ? '<span class="qw-mn-num">' + esc(l.nums) + '</span>' : '');
  }

  function renderModelList(dev, group) {
    var c = document.getElementById('qw-mC');
    if (!c) return;
    c.innerHTML = '';
    var seriesLabel = group.group || DN[dev];
    var titleEl = document.getElementById('qw-s2t');
    if (titleEl) titleEl.textContent = 'Which model is it?';
    var subEl = document.getElementById('qw-s2s') || document.querySelector('#qw-s2 .qw-s-sub');
    if (subEl) {
      subEl.textContent = dev === 'macbook' ? seriesLabel + '. Pick the chip and year.' : 'Choose the exact ' + (DN[dev] || '') + ' model from ' + seriesLabel + '.';
    }
    var hP = document.getElementById('qw-hP');
    if (hP) hP.classList.remove('open');
    renderHelper(dev);

    var list = document.createElement('div'); list.className = 'qw-m-list qw-m-list--flat' + (dev === 'macbook' ? ' qw-m-list--mac' : '');
    var sorted = sortModels(offeredGroup(dev, group).models);
    sorted.forEach(function(m) {
      var it = document.createElement('button');
      it.type = 'button';
      it.className = 'qw-m-item qw-choice-btn';
      it.innerHTML = modelRowHtml(dev, m.name);
      wireA11y(it, 'Select ' + m.name);
      it.onclick = function() { pickModel(m.name, m.collectionHandle, it); };
      list.appendChild(it);
    });

    c.appendChild(list);
  }

  async function pickModel(name, handle, el) {
    S.model = name; S.collectionHandle = handle; S.fault = null; S.issue = null; S.route = null; S.repairType = null;
    syncIcorrectQuote();
    clearTrackedStepsAfter(2);
    /* [3.6] Auto-close helper */
    var hP = document.getElementById('qw-hP');
    if (hP) hP.classList.remove('open');
    document.querySelectorAll('.qw-m-item').forEach(function(c) { c.classList.remove('sel'); });
    if (el) el.classList.add('sel');

    var fGrid = document.querySelector('#qw-s3 .qw-f-grid');
    if (fGrid) fGrid.innerHTML = '<div class="qw-loading"><div class="qw-spinner"></div><p>Loading repairs for ' + esc(name) + '...</p></div>';

    await ensureCourierAssets().catch(function(){});
    var cat = window.ICorrectCatalogue;
    if (cat && window.__QW_CATALOGUE) {
      _repairsMap = cat.repairsMapForModel(window.__QW_CATALOGUE, S.device, name) || {};
      _collectionProducts = Object.keys(_repairsMap).map(function(k){ return _repairsMap[k]; });
      if (typeof cat.modelIsOffered === 'function' && !cat.modelIsOffered(window.__QW_CATALOGUE, S.device, name)) {
        /* Every repair for this model is drafted: never quote it. Send the customer back to the model list. */
        var gone = name;
        changeModelSelection();
        var listEl = document.getElementById('qw-mC');
        if (listEl) {
          var note = document.createElement('div');
          note.className = 'qw-empty qw-model-gone';
          note.innerHTML = '<p>We no longer offer online quotes for the ' + esc(gone) + '. Choose another model, or <a href="/pages/contact">get in touch</a>.</p>';
          listEl.insertBefore(note, listEl.firstChild);
        }
        return;
      }
    } else {
      _repairsMap = {};
      _collectionProducts = [];
    }
    /* Catalogue map is authoritative — no collection HTML scrape (#53). */
    trackWizardStart({
      start_step: 'model',
      step_name: 'model',
      step_number: 2
    });
    trackWizardStepComplete('model', 2, {
      collection_handle: handle
    });

    trackWizardStep(3);

    var pf = S.preFault; S.preFault = null;
    if (pf && S.device === 'macbook') {
      renderFaults(S.device);
      var tile = prefillMacTile(pf, S.preRepairType);
      S.preRepairType = null;
      if (tile) { pickMacTile(tile, null); return; }
      go(3);
      focusWizardStep(3);
      return;
    }
    /* Prefilled fault only if this model has issues for it; otherwise show the fault picker. */
    if (pf && !getAvailableIssues(S.device, pf, _repairsMap).length) pf = null;
    if (pf) {
      S.fault = pf;
      syncIcorrectQuote();
      renderFaults(S.device);
      renderIssues(S.device, pf);
      trackWizardStep(4);
      go(4);
      /* Product pages stay sequential: fault → postcode → price.
         Only auto-advance when skip_to_service is explicitly on (rare deep-links). */
      if (CONTEXT.skipToService) {
        autoPickIssueForPrefill(pf);
      }
      return;
    }
    renderFaults(S.device);
    go(3);
    focusWizardStep(3);
  }


  function autoPickIssueForPrefill(faultKey) {
    var issues = getAvailableIssues(S.device, faultKey, _repairsMap);
    if (!issues || !issues.length) return;
    var wantType = S.preRepairType || null;
    S.preRepairType = null;
    var match = null;
    var i;
    if (wantType) {
      for (i = 0; i < issues.length; i++) {
        if (issues[i].repairType === wantType && issues[i].route === 'repair') { match = issues[i]; break; }
      }
    }
    if (!match) {
      for (i = 0; i < issues.length; i++) {
        if (issues[i].route === 'repair' && _repairsMap[issues[i].repairType]) { match = issues[i]; break; }
      }
    }
    if (!match) match = issues[0];
    if (match) pickIssue(match, null);
  }

  /* =============================================
     MODEL HELPERS
     ============================================= */
  function renderHelper(dev) {
    var hT = document.getElementById('qw-hT');
    var hP = document.getElementById('qw-hP');
    if (!hT || !hP) return;
    hT.style.display = '';
    hP.innerHTML = '';
    hT.lastChild.textContent = ' Unsure which model you have?';
    hT.onclick = function() {
      hP.classList.toggle('open');
      var inp = document.getElementById('qwMbSearch');
      if (inp && hP.classList.contains('open')) inp.focus();
    };
    if (dev === 'iphone') renderIphoneVG(hP);
    else if (dev === 'macbook') renderMacbookHelper(hP);
    else renderGenericHelper(hP);
  }

  /* [3.1] iPhone VG with dead-end filtering */
  function renderIphoneVG(panel) {
    var vgS = {};
    var VK = { 1: 'cams', 2: 'edges', 3: 'screen', 4: 'size' };
    var CDN = 'https://cdn.shopify.com/s/files/1/0728/7111/7053/files/';

    function vgOpt(val, img, lbl) { return '<div class="qw-vg-opt" data-v="' + val + '"><img src="' + img + '" class="qw-vg-img" alt=""><div class="qw-vg-lbl">' + lbl + '</div></div>'; }
    var VG_PHONE_HEIGHTS = { max: 64, pro: 54, std: 46, mini: 38 };
    function vgSize(val, lbl, det) {
      var h = VG_PHONE_HEIGHTS[val] || 50;
      var w = Math.round(h * 0.48);
      var svg = '<svg viewBox="0 0 24 44" fill="none" stroke="var(--qw-text-2)" stroke-width="1.5" width="' + w + '" height="' + h + '" style="display:block;"><rect x="2" y="1" width="20" height="42" rx="4.5"/><line x1="9" y1="3.5" x2="15" y2="3.5" stroke-linecap="round" opacity="0.4"/><line x1="8" y1="39" x2="16" y2="39" stroke-linecap="round" opacity="0.3"/></svg>';
      return '<div class="qw-vg-opt" data-v="' + val + '"><div style="height:70px;display:flex;align-items:flex-end;justify-content:center;padding-bottom:2px;">' + svg + '</div><div class="qw-vg-lbl">' + lbl + '<br><span style="font-weight:400;color:var(--qw-text-3);font-size:11px;">' + det + '</span></div></div>';
    }

    var html = '<div class="qw-help-card"><div id="qwVgWiz">';
    html += '<div class="qw-vg-step on" data-vs="1"><div class="qw-vg-title">Rear cameras</div><div class="qw-vg-sub">What does the back look like?</div><div class="qw-vg-grid">';
    html += vgOpt('tri_plat',CDN+'17pm.png?v=1766083751','3 Cameras<br>(Plateau)');
    html += vgOpt('tri_std',CDN+'16pm.png?v=1766083961','3 Cameras<br>(Standard)');
    html += vgOpt('diag',CDN+'15.png?v=1766083751','2 Cameras<br>(Diagonal)');
    html += vgOpt('vert',CDN+'16.png?v=1766083751','2 Cameras<br>(Vertical)');
    html += vgOpt('single_plat',CDN+'air.png?v=1766083751','1 Camera<br>(Plateau)');
    html += vgOpt('single_std',CDN+'16e.png?v=1766083751','1 Camera<br>(Standard)');
    html += '</div></div>';
    html += '<div class="qw-vg-step" data-vs="2"><button class="qw-vg-back" data-from="2"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14"><path d="M19 12H5M12 19l-7-7 7-7"/></svg> Back</button><div class="qw-vg-title">Frame shape</div><div class="qw-vg-sub">Check the metal edge</div><div class="qw-vg-grid">';
    html += vgOpt('flat',CDN+'squared.png?v=1766085750','Flat (Square)');
    html += vgOpt('curved',CDN+'round.png?v=1766085749','Curved (Round)');
    html += '</div></div>';
    html += '<div class="qw-vg-step" data-vs="3"><button class="qw-vg-back" data-from="3"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14"><path d="M19 12H5M12 19l-7-7 7-7"/></svg> Back</button><div class="qw-vg-title">Screen type</div><div class="qw-vg-sub">Look at the top of the display</div><div class="qw-vg-grid">';
    html += vgOpt('island',CDN+'dynamic_island.png?v=1766085749','Dynamic Island');
    html += vgOpt('notch',CDN+'notch.png?v=1766085750','Notch');
    html += '</div></div>';
    html += '<div class="qw-vg-step" data-vs="4"><button class="qw-vg-back" data-from="4"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14"><path d="M19 12H5M12 19l-7-7 7-7"/></svg> Back</button><div class="qw-vg-title">Size</div><div class="qw-vg-sub">How big is it?</div><div class="qw-vg-grid">';
    html += vgSize('max','Pro Max / Plus','6.5" - 6.9"');
    html += vgSize('pro','Pro','5.8" - 6.3"');
    html += vgSize('std','Standard','4.7" - 6.1"');
    html += vgSize('mini','Mini','5.4"');
    html += '</div></div>';
    html += '<div class="qw-vg-step" data-vs="result"><div class="qw-vg-result" id="qwVgResult"></div></div>';
    html += '</div><button class="qw-help-close">Close</button></div>';
    panel.innerHTML = html;
    panel.querySelector('.qw-help-close').onclick = function() { panel.classList.remove('open'); };

    function vgGoTo(n) {
      panel.querySelectorAll('.qw-vg-step').forEach(function(s) { s.classList.remove('on'); });
      var target = panel.querySelector('.qw-vg-step[data-vs="' + n + '"]');
      if (target) target.classList.add('on');
      vgApplyFilters();
    }

    /* [3.1] Filter logic: hide options that produce zero matches */
    function vgApplyFilters() {
      for (var step = 1; step <= 4; step++) {
        var key = VK[step];
        var tempState = {};
        for (var s = 1; s < step; s++) { if (vgS[VK[s]]) tempState[VK[s]] = vgS[VK[s]]; }
        var allowed = {};
        VG_DB.forEach(function(m) {
          if (tempState.cams && m.cams !== tempState.cams) return;
          if (tempState.edges && m.edges !== tempState.edges) return;
          if (tempState.screen && m.screen !== tempState.screen) return;
          if (tempState.size && m.size !== tempState.size) return;
          allowed[m[key]] = true;
        });
        var stepEl = panel.querySelector('.qw-vg-step[data-vs="' + step + '"]');
        if (stepEl) {
          var visibleCount = 0;
          stepEl.querySelectorAll('.qw-vg-opt').forEach(function(opt) {
            if (allowed[opt.dataset.v]) { opt.style.display = ''; visibleCount++; }
            else { opt.style.display = 'none'; }
          });
          /* Auto-skip: if only one option visible and we're on this step, auto-select it */
        }
      }
    }

    panel.querySelectorAll('.qw-vg-back').forEach(function(btn) {
      btn.onclick = function() {
        var from = parseInt(btn.dataset.from);
        delete vgS[VK[from]];
        vgGoTo(from - 1);
      };
    });

    panel.querySelectorAll('.qw-vg-opt').forEach(function(o) {
      o.onclick = function() {
        if (o.style.display === 'none') return;
        var vs = parseInt(o.closest('.qw-vg-step').dataset.vs);
        vgS[VK[vs]] = o.dataset.v;
        if (vs === 1 && o.dataset.v === 'single_plat') { vgShowResult(); return; }
        if (vs === 1 && o.dataset.v === 'tri_plat') { vgS.edges = 'curved'; vgS.screen = 'island'; vgGoTo(4); return; }
        if (vs === 2 && vgS.cams === 'single_std' && o.dataset.v === 'flat') { vgS.screen = 'notch'; vgGoTo(4); return; }
        if (vs === 2 && vgS.cams === 'single_std' && o.dataset.v === 'curved') { vgS.screen = 'home'; vgGoTo(4); return; }
        if (vs >= 4) { vgShowResult(); return; }
        vgGoTo(vs + 1);
      };
    });

    function vgShowResult() {
      var matches = VG_DB.filter(function(m) {
        if (vgS.cams && m.cams !== vgS.cams) return false;
        if (vgS.edges && m.edges !== vgS.edges) return false;
        if (vgS.screen && m.screen !== vgS.screen) return false;
        if (vgS.size && m.size !== vgS.size) return false;
        return true;
      });
      var rc = document.getElementById('qwVgResult');
      if (!rc) return;
      if (matches.length === 1) {
        var m = matches[0];
        rc.innerHTML = '<img src="' + m.img + '" style="max-width:220px;max-height:170px;object-fit:contain;margin-bottom:14px;"><div class="qw-vg-result-name">' + m.n + '</div><button class="qw-vg-btn qw-vg-btn-p" id="qwVgSel">Select this model</button> <button class="qw-vg-btn qw-vg-btn-s" id="qwVgReset2">Try again</button>';
        document.getElementById('qwVgSel').onclick = function() { vgSelect(m.n); };
        document.getElementById('qwVgReset2').onclick = vgReset;
      } else if (matches.length > 1) {
        var h = '<div class="qw-vg-title" style="margin-bottom:14px;">Which one?</div><div class="qw-vg-grid">';
        matches.forEach(function(m) {
          h += '<div class="qw-vg-opt" data-vgname="' + esc(m.n) + '"><img src="' + m.img + '" style="max-width:140px;max-height:110px;object-fit:contain;"><div class="qw-vg-lbl">' + m.n + '</div></div>';
        });
        h += '</div><button class="qw-vg-btn qw-vg-btn-s" style="margin-top:14px;" id="qwVgReset3">Try again</button>';
        rc.innerHTML = h;
        rc.querySelectorAll('[data-vgname]').forEach(function(el) { el.onclick = function() { vgSelect(el.dataset.vgname); }; });
        document.getElementById('qwVgReset3').onclick = vgReset;
      } else {
        /* Should not happen with filtering, but just in case */
        rc.innerHTML = '<div class="qw-vg-title">Could not match your device</div><button class="qw-vg-btn qw-vg-btn-s" id="qwVgReset">Try again</button>';
        document.getElementById('qwVgReset').onclick = vgReset;
      }
      vgGoTo('result');
    }

    function vgReset() { for (var k in vgS) delete vgS[k]; vgGoTo(1); }

    /* [3.3] Robust name matching: exact first, then contains (longest wins) */
    function vgSelect(name) {
      var groups = MODELS[S.device] || [];
      /* Pass 1: exact */
      for (var g = 0; g < groups.length; g++) {
        for (var m = 0; m < groups[g].models.length; m++) {
          if (groups[g].models[m].name === name) { panel.classList.remove('open'); pickModel(groups[g].models[m].name, groups[g].models[m].collectionHandle, null); return; }
        }
      }
      /* Pass 2: contains (longest match) */
      var best = null, bestLen = 0;
      for (var g2 = 0; g2 < groups.length; g2++) {
        for (var m2 = 0; m2 < groups[g2].models.length; m2++) {
          var mn = groups[g2].models[m2].name;
          if (mn.indexOf(name) !== -1 || name.indexOf(mn) !== -1) {
            var matchLen = Math.min(mn.length, name.length);
            if (matchLen > bestLen) { best = groups[g2].models[m2]; bestLen = matchLen; }
          }
        }
      }
      if (best) { panel.classList.remove('open'); pickModel(best.name, best.collectionHandle, null); return; }
      /* [3.2] No fallback with broken state - show message */
      var rc2 = document.getElementById('qwVgResult');
      if (rc2) rc2.innerHTML = '<div class="qw-vg-title">Could not match to a model in our system</div><p style="font-size:13px;color:var(--qw-text-2);margin:8px 0;">Please pick your model from the list above instead.</p><button class="qw-vg-btn qw-vg-btn-s" id="qwVgResetFail">Close</button>';
      var rb = document.getElementById('qwVgResetFail');
      if (rb) rb.onclick = function() { panel.classList.remove('open'); };
    }

    vgApplyFilters();
  }

  /* [3.4] MacBook helper: type the A-number, go straight to that model.
     Searches the live model menu, so every hit can be picked. */
  function findMacModels(q) {
    q = String(q || '').trim().toUpperCase();
    if (/^\d/.test(q)) q = 'A' + q;
    if (q.length < 3) return [];
    var hits = [];
    (MODELS.macbook || []).forEach(function(g) {
      offeredGroup('macbook', g).models.forEach(function(m) {
        if (macModelLabel(m.name).nums.indexOf(q) !== -1) hits.push({ group: g, model: m });
      });
    });
    return hits;
  }

  function renderMacbookHelper(panel) {
    panel.innerHTML =
      '<div class="qw-help-card"><div class="qw-help-body qw-help-split">' +
      '<div class="qw-help-left"><img src="https://cdn.shopify.com/s/files/1/0728/7111/7053/files/MacBook_Model_Number_7104995a-bc9e-4b6d-9a9b-5578f42b4a7b.png?v=1773930835" alt="Where to find your MacBook model number" class="qw-help-img" loading="lazy"></div>' +
      '<div class="qw-help-right">' +
      '<p class="qw-help-inst">Turn your MacBook over. The number starting with A is printed near the hinge.</p>' +
      '<div class="qw-help-row"><input class="qw-help-input" type="text" id="qwMbSearch" aria-label="MacBook model number" placeholder="Type it here, e.g. A2442" autocomplete="off" autocapitalize="characters"></div>' +
      '<div class="qw-help-results" id="qwMbRes" aria-live="polite"></div>' +
      '</div></div><button class="qw-help-close">Close</button></div>';
    panel.querySelector('.qw-help-close').onclick = function() { panel.classList.remove('open'); };
    var inp = document.getElementById('qwMbSearch');
    var res = document.getElementById('qwMbRes');
    function pick(h) { S.modelGroup = h.group; pickModel(h.model.name, h.model.collectionHandle, null); }
    inp.oninput = function() {
      var q = inp.value.trim();
      res.innerHTML = '';
      if (q.replace(/\D/g, '').length < 2) return;
      var hits = findMacModels(q);
      if (!hits.length) { res.innerHTML = '<p class="qw-help-none">No match. Check the number, or pick your series above.</p>'; return; }
      hits.forEach(function(h) {
        var l = macModelLabel(h.model.name);
        var d = document.createElement('button');
        d.type = 'button'; d.className = 'qw-help-hit';
        d.innerHTML = '<span class="qw-hn">' + esc(l.nums) + '</span><span class="qw-hm">' + esc(h.group.group + ' ' + l.title) + '</span><span class="qw-hs">Select</span>';
        d.onclick = function() { pick(h); };
        res.appendChild(d);
      });
    };
    inp.onkeydown = function(e) {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      var hits = findMacModels(inp.value);
      if (hits.length === 1) pick(hits[0]);
    };
  }

  function renderGenericHelper(panel) {
    panel.innerHTML = '<div class="qw-help-card"><div style="padding:20px;"><p class="qw-help-inst">Go to <code>Settings > General > About</code> on your device. The model number is listed there.</p></div><button class="qw-help-close">Close</button></div>';
    panel.querySelector('.qw-help-close').onclick = function() { panel.classList.remove('open'); };
  }

  /* =============================================
     STEP 3: FAULTS
     ============================================= */
  function renderFaults(dev) {
    var c = document.getElementById('qw-fC');
    if (!c) return;
    c.innerHTML = '';
    var titleEl = document.getElementById('qw-s3t');
    if (titleEl) titleEl.textContent = "What's wrong with your " + DN[dev] + "?";

    var faults = getAvailableFaults(dev, _repairsMap);
    if (faults.length === 0) {
      c.innerHTML = '<div class="qw-empty"><p>We\'re setting up pricing for this model. Get in touch for a quote.</p><a href="/pages/contact" class="qw-btn-book">Get in touch</a></div>';
      return;
    }
    var subEl = document.querySelector('#qw-s3 .qw-s-sub');
    if (subEl) subEl.textContent = dev === 'macbook' ? 'Pick one to see your price.' : 'Pick the category that fits best.';
    c.classList.toggle('qw-f-grid--mac', dev === 'macbook');
    if (dev === 'macbook') { renderMacTiles(c); return; }
    faults.forEach(function(f) {
      var card = document.createElement('div');
      card.className = 'qw-f-card';
      card.innerHTML = '<div class="qw-f-ico">' + (FAULT_ICONS[f.icon] || FAULT_ICONS.other) + '</div><span class="qw-f-lbl">' + esc(f.label) + '</span>';
      wireA11y(card, f.label);
      card.onclick = function() { pickFault(f.v, card); };
      c.appendChild(card);
    });
  }

  /* ---- MacBook: one tap per repair (ICO-214) ---- */
  function macTileOffered(t) {
    if (t.repairType) return !!(_repairsMap[t.repairType] || (t.orDiagnostic && _repairsMap.diagnostic));
    return t.id === 'other' || !!macTileIssues(t).length;
  }

  /* Issues behind a triage tile, from the existing symptom lists. */
  function macTileIssues(t) {
    if (t.id === 'no-power') {
      return ['Power / Battery / Charging', 'Screen / Display'].reduce(function(out, f) {
        return out.concat(getAvailableIssues('macbook', f, _repairsMap).filter(function(i) { return i.route === 'diagnostic'; }));
      }, []);
    }
    return getAvailableIssues('macbook', t.fault, _repairsMap);
  }

  function renderMacTiles(c) {
    MAC_TILES.filter(macTileOffered).forEach(function(t) {
      var card = document.createElement('div');
      card.className = 'qw-f-card';
      card.innerHTML = '<div class="qw-f-ico">' + (FAULT_ICONS[t.icon] || FAULT_ICONS.other) + '</div><span class="qw-f-lbl">' + esc(t.label) + '</span>';
      wireA11y(card, t.label);
      if (t.id === 'other') card.classList.add('qw-f-card--last');
      card.onclick = function() { pickMacTile(t, card); };
      c.appendChild(card);
    });
    var note = document.createElement('p');
    note.className = 'qw-bench-line';
    note.textContent = BENCH_LINE;
    c.appendChild(note);
  }

  function prefillMacTile(fault, repairType) {
    var rt = repairType === 'dustgate' || repairType === 'flexgate' ? 'screen' : repairType;
    function find(fn) { return MAC_TILES.filter(function(t) { return fn(t) && macTileOffered(t); })[0] || null; }
    return find(function(t) { return rt && t.repairType === rt; }) ||
      find(function(t) { return !!t.triage && t.fault === fault; });
  }

  function macDirectIssue(t) {
    if (!_repairsMap[t.repairType]) return { label: t.label + ' fault', route: 'diagnostic', repairType: 'diagnostic', copy: t.orDiagnostic };
    var src = getAvailableIssues('macbook', t.fault, _repairsMap).filter(function(i) {
      return i.route === 'repair' && i.repairType === t.repairType;
    })[0];
    var iss = { label: t.label + ' repair', route: 'repair', repairType: t.repairType, copy: src ? src.copy : BENCH_LINE };
    if (t.id === 'battery') iss.copy += ' If it is swollen, stop using it and do not charge it.';
    /* Intel Pro only: the display flex faults that cost less than a screen. */
    iss.displayCheck = t.id === 'screen' && macModelLabel(S.model).chip === 'Intel' && !!(_repairsMap.dustgate || _repairsMap.flexgate);
    return iss;
  }

  function pickMacTile(t, el) {
    if (t.id === 'other') { pickFault('Other', el); return; }
    startFault(t.fault, el);
    _directPick = !!t.repairType || t.id === 'liquid';
    _triageTile = _directPick ? null : t;
    var tC = document.getElementById('qw-tC');
    hideResolutionPanel();
    if (_directPick) {
      if (tC) { tC.innerHTML = ''; tC.hidden = true; }
      var sub = document.getElementById('qw-s4s'); if (sub) sub.hidden = true;
      var title = document.getElementById('qw-s4t'); if (title) title.textContent = 'Your repair quote';
      go(4);
      pickIssue(t.repairType ? macDirectIssue(t) : { label: 'Liquid damage', route: 'diagnostic', repairType: 'diagnostic', copy: 'Liquid causes corrosion to spread. We inspect the MacBook internally to see what needs repairing or replacing.' }, null);
      return;
    }
    renderIssues(S.device, t.fault);
    go(4);
  }

  function startFault(v, el) {
    _directPick = false; _triageTile = null;
    S.fault = v; S.issue = null; S.route = null; S.repairType = null;
    syncIcorrectQuote();
    clearTrackedStepsAfter(3);
    document.querySelectorAll('#qw-s3 .qw-f-card').forEach(function(c) { c.classList.remove('sel'); });
    if (el) el.classList.add('sel');
    trackWizardStart({
      start_step: 'fault',
      step_name: 'fault',
      step_number: 3
    });
    trackWizardStepComplete('fault', 3, {
      selected_fault: v
    });
    trackWizardStep(4);
  }

  function pickFault(v, el) {
    startFault(v, el);

    /* MacBook and Watch Other stays a contact shortcut.
       iPhone and iPad open the Other list (diagnostics and contact options). */
    if (v === 'Other' && (S.device === 'macbook' || S.device === 'watch')) {
      S.issue = 'Other';
      syncIcorrectQuote();
      setTimeout(function() {
        var tC = document.getElementById('qw-tC'); if (tC) { tC.innerHTML = ''; tC.hidden = true; }
        hideResolutionPanel();
        go(4);
        showResolution({ label: 'Other', route: 'contact', repairType: null, copy: 'Tell us what\'s happening with your ' + (DN[S.device] || 'device') + ' and we\'ll point you in the right direction.' }, {
          title: 'Tell us what\'s going on',
          sub: 'Describe the issue and we\'ll get back to you with the right repair option.'
        });
      }, 150);
      return;
    }

    setTimeout(function() { renderIssues(S.device, v); go(4); }, 150);
  }

  /* =============================================
     STEP 4: ISSUES
     ============================================= */
  function renderIssues(dev, fault) {
    var c = document.getElementById('qw-tC');
    if (!c) return;
    c.hidden = false;
    c.innerHTML = '';
    hideResolutionPanel();
    destroyStickyCTA();

    var issues = _triageTile ? macTileIssues(_triageTile) : getAvailableIssues(dev, fault, _repairsMap);
    var titleEl = document.getElementById('qw-s4t');
    if (titleEl) titleEl.textContent = faultDisplayLabel(dev, fault);
    if (titleEl && _triageTile) titleEl.textContent = _triageTile.label;
    var subEl = document.getElementById('qw-s4s');
    if (subEl) {
      subEl.hidden = false;
      subEl.textContent = 'Which best describes the problem?';
    }

    var faultObj = (FAULTS[dev] || []).find(function(f) { return f.v === fault; });
    var faultIcon = (faultObj && faultObj.icon) || 'other';

    if (issues.length === 0) {
      c.innerHTML = '<div class="qw-empty"><p>No specific issues found. Get in touch and we\'ll help.</p><a href="/pages/contact" class="qw-btn-book">Get in touch</a></div>';
      return;
    }
    issues.forEach(function(iss) {
      var card = document.createElement('div');
      card.className = 'qw-t-card';
      var fi = FAULT_ICONS[iss.icon || faultIcon] || FAULT_ICONS[faultIcon] || FAULT_ICONS.other;
      card.innerHTML = '<div class="qw-tw">' + fi + '</div><span class="qw-tt">' + esc(iss.label) + '</span>';
      wireA11y(card, iss.label);
      card.onclick = function() { pickIssue(iss, card); };
      c.appendChild(card);
    });
  }

  function pickIssue(iss, el) {
    S.issue = iss.label;
    S.route = iss.route || null;
    S.repairType = iss.repairType || null;
    syncIcorrectQuote();
    delete _trackedSteps.resolution;
    document.querySelectorAll('#qw-s4 .qw-t-card').forEach(function(c) { c.classList.remove('sel'); });
    if (el) el.classList.add('sel');
    trackWizardStart({
      start_step: 'issue',
      step_name: 'issue',
      step_number: 4
    });
    trackWizardStepComplete('issue', 4, {
      selected_issue: iss.label,
      outcome_route: iss.route || null
    });
    trackWizardStep('resolution');

    /* Advance to the service/pricing screen (same pattern as device → model). */
    setTimeout(function() {
      if (S.fault === 'Water Damage') {
        showLiquidUsableQuestion(iss);
      } else if (iss.displayCheck) {
        showDisplayCheck(iss);
      } else {
        S.liquidDeviceUsable = null;
        _liquidGate = null;
        _liquidIssue = null;
        showResolution(iss);
      }
    }, 150);
  }

  /* Locked liquid-damage data note (Michael). Do not rewrite. */
  var LIQUID_USABLE_QUESTION = 'Is the device turning on and usable right now?';
  var LIQUID_YES_LABEL = 'Yes (usable)';
  var LIQUID_NO_LABEL = 'No (won\'t turn on / isn\'t usable)';
  var LIQUID_COPY_USABLE = 'If you can, please back up your device. Liquid damage is unpredictable and may still affect your data, though we\'ll still take every care with your device.';
  var LIQUID_COPY_NOT_USABLE = 'Liquid damage can be unpredictable. There\'s a small chance your data could be affected. During the diagnostic we\'ll prioritise protecting your data wherever we can.';

  function liquidUsableLabel() {
    if (S.fault !== 'Water Damage') return '';
    if (S.liquidDeviceUsable === true) return 'Yes';
    if (S.liquidDeviceUsable === false) return 'No';
    return '';
  }

  function liquidAcknowledgedCopy() {
    if (S.liquidDeviceUsable === true) return LIQUID_COPY_USABLE;
    if (S.liquidDeviceUsable === false) return LIQUID_COPY_NOT_USABLE;
    return '';
  }

  function showLiquidUsableQuestion(iss) {
    var p = document.getElementById('qw-rP');
    if (!p) return;
    _liquidGate = 'question';
    _liquidIssue = iss;
    S.liquidDeviceUsable = null;
    openResolutionScreen(LIQUID_USABLE_QUESTION, '');
    p.innerHTML =
      '<div class="qw-res"><div class="qw-res-top" style="padding-bottom:24px;">' +
        '<div class="qw-m-list qw-m-list--flat" role="group" aria-labelledby="qw-s4t">' +
          '<button type="button" class="qw-m-item qw-choice-btn" id="qwLiqYes"><span class="qw-mn">' + esc(LIQUID_YES_LABEL) + '</span></button>' +
          '<button type="button" class="qw-m-item qw-choice-btn" id="qwLiqNo"><span class="qw-mn">' + esc(LIQUID_NO_LABEL) + '</span></button>' +
        '</div>' +
      '</div></div>';
    var yesBtn = document.getElementById('qwLiqYes');
    var noBtn = document.getElementById('qwLiqNo');
    wireA11y(yesBtn, LIQUID_YES_LABEL);
    wireA11y(noBtn, LIQUID_NO_LABEL);
    yesBtn.onclick = function() { showLiquidDataNotice(iss, true); };
    noBtn.onclick = function() { showLiquidDataNotice(iss, false); };
    if (!_suppressScroll) focusQuoteEntry();
  }

  function showLiquidDataNotice(iss, usable) {
    var p = document.getElementById('qw-rP');
    if (!p) return;
    _liquidGate = 'notice';
    _liquidIssue = iss;
    S.liquidDeviceUsable = !!usable;
    var copy = usable ? LIQUID_COPY_USABLE : LIQUID_COPY_NOT_USABLE;
    openResolutionScreen('Water Damage', '');
    /* One panel for both answers. Shared .qw-res-p is a 480px quote column;
       this card must keep the message and button on the same left/right edge. */
    p.innerHTML =
      '<div class="qw-res qw-liq-ack">' +
        '<p class="qw-liq-ack-copy">' + esc(copy) + '</p>' +
        '<button type="button" class="qw-btn-book" id="qwLiqOk">I understand</button>' +
      '</div>';
    document.getElementById('qwLiqOk').onclick = function() {
      _liquidGate = null;
      if (_directPick) iss.urgent = !usable;
      showResolution(iss);
    };
    if (!_suppressScroll) focusQuoteEntry();
  }

  /* One look, three answers: cracked screen, Dustgate or Flexgate. 2016 to 2020 Intel MacBook Pro only. */
  function showDisplayCheck(iss) {
    var p = document.getElementById('qw-rP');
    if (!p) return;
    var CDN = 'https://cdn.shopify.com/s/files/1/0728/7111/7053/files/';
    var opts = [];
    if (_repairsMap.dustgate) opts.push({ img: CDN + 'dustgate_example_1.jpg?v=1773931594', alt: 'Dustgate example 1', t: 'Thick bands or distortion', iss: { label: 'Dustgate repair', route: 'repair', repairType: 'dustgate', copy: 'Dustgate is a known design flaw on 2016 to 2020 MacBook Pro models. Dust works into the hinge and damages the display flex cable. We repair the flex at component level so you don\'t need a full screen replacement.' } });
    if (_repairsMap.flexgate && modelIsFlexgateModel(S.model)) opts.push({ img: CDN + 'flexgate_1.webp?v=1773951159', alt: 'Flexgate example 1', t: 'Backlight fades, or goes dark when opened', iss: { label: 'Flexgate repair', route: 'repair', repairType: 'flexgate', copy: 'The backlight flex cable on this MacBook Pro was too short. Opening and closing the lid wears through the cable. We repair the snapped flex at component level.' } });
    opts.push({ t: 'Cracked, thin lines or no picture', iss: iss });
    openResolutionScreen('Quick check', 'Which looks most like your screen? Cable faults cost less than a new screen.');
    p.innerHTML = '<div class="qw-dcheck">' + opts.map(function(o) {
      return '<button type="button" class="qw-dcheck-card">' +
        (o.img ? '<img src="' + o.img + '" alt="' + o.alt + '" width="240" height="150">' : '<span class="qw-dcheck-ico">' + FAULT_ICONS.screen + '</span>') +
        '<span class="qw-dcheck-t">' + o.t + '</span></button>';
    }).join('') + '</div>';
    p.querySelectorAll('.qw-dcheck-card').forEach(function(btn, i) {
      btn.onclick = function() {
        S.issue = opts[i].iss.label;
        showResolution(opts[i].iss);
      };
    });
    if (!_suppressScroll) focusQuoteEntry();
  }

  function checkoutUrl() {
    try {
      if (window.posthog && typeof posthog.get_distinct_id === 'function') {
        return '/checkout?ph_distinct_id=' + encodeURIComponent(posthog.get_distinct_id());
      }
    } catch (e) {}
    return '/checkout';
  }

  /* =============================================
     CART
     ============================================= */

  function buildCartItems() {
    var err = document.getElementById('qwServiceErr');
    if (err) err.textContent = '';
    var items = [];

    var resCard = document.getElementById('qwResCard');
    var mainVid = resCard ? parseInt(resCard.dataset.vid, 10) : null;
    if (!mainVid) return null;

    var needsColor = resCard.dataset.needsColor === '1';
    var selectedColor = '';
    if (needsColor) {
      var colorBtn = document.querySelector('#qwColorGrid .qw-color-btn.sel');
      if (!colorBtn) {
        if (err) err.textContent = 'Please select your device colour.';
        return null;
      }
      selectedColor = colorBtn.dataset.color || '';
    }

    var mappedRepair = (S.repairType && _repairsMap[S.repairType]) ? _repairsMap[S.repairType] : null;
    var repairTypeLabel = (window.ICorrectCourier && typeof window.ICorrectCourier.repairTypeCartLabel === 'function')
      ? window.ICorrectCourier.repairTypeCartLabel({
          device: S.device,
          repairType: S.repairType,
          route: S.route,
          title: mappedRepair && mappedRepair.title,
          handle: mappedRepair && mappedRepair.handle
        })
      : ((String(S.repairType || S.route || '').toLowerCase() === 'diagnostic') ? 'Diagnostic' : 'Repair');
    var mainProps = {
      '_device': DN[S.device] || S.device,
      '_model': S.model || '',
      '_fault': S.fault || '',
      '_issue': S.issue || '',
      'Repair Type': repairTypeLabel
    };
    if (selectedColor) mainProps['Device Color'] = selectedColor;
    var usableLabel = liquidUsableLabel();
    if (usableLabel) mainProps['Device usable'] = usableLabel;

    if (resCard.dataset.needsGlass === '1') {
      var glass = selectedChoice('glass');
      if (!glass) {
        if (err) err.textContent = 'Please say whether the screen is standard or nano-texture.';
        return null;
      }
      mainProps['Display glass'] = glass;
    }
    if (resCard.dataset.needsConnect === '1') {
      var connectivity = selectedChoice('connect');
      if (!connectivity) {
        if (err) err.textContent = 'Please say whether the iPad is Wi-Fi or Wi-Fi + Cellular.';
        return null;
      }
      mainProps['Connectivity'] = connectivity;
    }

    items.push({ id: mainVid, quantity: 1, properties: mainProps });

    var speedCard = document.querySelector('.qw-opt-card.sel[data-opt="speed"]');
    if (speedCard) {
      var speedVid = parseInt(speedCard.dataset.vid || '0', 10);
      var speedAdd = parseFloat(speedCard.dataset.add || 0);
      /* Never show a fee the basket cannot charge. */
      if (speedCard.hasAttribute('data-speed') && speedAdd > 0 && !(speedVid > 0)) {
        if (err) err.textContent = 'Express is not available right now. Choose Standard to continue.';
        return null;
      }
      if (speedVid && speedVid > 0) {
        items.push({ id: speedVid, quantity: 1 });
      }
      if (speedCard.hasAttribute('data-speed') && speedAdd > 0) mainProps['Turnaround'] = qwText(speedCard.querySelector('.qw-opt-name'));
    }

    var svcCard = document.querySelector('.qw-opt-card.sel[data-opt="svc"]');
    var svcKind = svcCard ? (svcCard.getAttribute('data-svc') || 'courier') : 'courier';
    var errBox = document.getElementById('qwServiceErr') || err;

    if (locationError()) {
      if (errBox) errBox.textContent = locationError();
      return null;
    }

    if (svcKind === 'courier') {
      var postcode = currentPostcodeValue();
      if (!postcode) {
        if (errBox) errBox.textContent = 'Enter the first part of your postcode, for example N1 or W1T.';
        return null;
      }
      if (!_courierQuote || _courierQuote.service !== 'courier') {
        if (errBox) errBox.textContent = 'Courier isn\'t available there. Choose mail-in instead.';
        return null;
      }
      if (!_collectionSlot.date || !_collectionSlot.part) {
        if (errBox) errBox.textContent = 'Pick a collection date and window.';
        return null;
      }
      var slotProps = window.ICorrectCourierSlots
        ? window.ICorrectCourierSlots.slotCartProperties(_collectionSlot.date, _collectionSlot.part)
        : null;
      items[0].properties['Service Type'] = 'Courier collection';
      items[0].properties['Postcode'] = postcode.toUpperCase();
      items[0].properties['Band'] = _courierQuote.band || '';
      if (slotProps) {
        items[0].properties['Collection Date'] = slotProps['Collection Date'];
        items[0].properties['Collection Window'] = slotProps['Collection Window'];
      } else {
        var win = collectionWindowCopy(_courierQuote.band);
        items[0].properties['Collection Window'] = win.headline;
      }
    } else if (svcKind === 'workshop') {
      if (!_collectionSlot.date || !_collectionSlot.part) {
        if (errBox) errBox.textContent = 'Pick an appointment time.';
        return null;
      }
      var wsProps = window.ICorrectCourierSlots
        ? window.ICorrectCourierSlots.slotCartProperties(_collectionSlot.date, _collectionSlot.part)
        : null;
      items[0].properties['Service Type'] = 'Walk-in';
      if (wsProps) items[0].properties['Drop-off Date'] = wsProps['Collection Date'];
      /* The order handler reads this as the drop-off time, e.g. "10am". */
      items[0].properties['Drop-off Window'] = _collectionSlot.part.label;
      var postcodeWs = currentPostcodeValue();
      if (postcodeWs) items[0].properties['Postcode'] = postcodeWs.toUpperCase();
    } else {
      items[0].properties['Service Type'] = 'Mail-in';
      var postcodeMi = currentPostcodeValue();
      if (postcodeMi) items[0].properties['Postcode'] = postcodeMi.toUpperCase();
      if (_courierQuote && _courierQuote.band) items[0].properties['Band'] = _courierQuote.band;
      /* Do not add mail-in-service (Shopify £20). ≥£200 postage is already
         in the all-in quote (adjustment 0). Paid postage is the adjustment variant. */
    }

    /* Service adjustment variant — null-safe: missing ID already forced free mail-in in quote */
    if (svcKind !== 'workshop' && _courierQuote && _courierQuote.adjustment > 0 && !(svcKind === 'mailin' && currentRepairPrice() >= 200)) {
      if (_courierQuote.variantMode === 'fallback-free-mail-in') {
        items[0].properties['Service Type'] = 'Mail-in';
        delete items[0].properties['Collection Window'];
      } else if (_courierQuote.variantId) {
        items.push({
          id: parseInt(_courierQuote.variantId, 10),
          quantity: 1,
          properties: {
            'Service Type': items[0].properties['Service Type'] || '',
            'Postcode': items[0].properties['Postcode'] || '',
            'Band': items[0].properties['Band'] || ''
          }
        });
      } else {
        console.warn('[quote-wizard] quoted adjustment £' + _courierQuote.adjustment + ' without variantId — not adding a £0 line');
      }
    }

    var homeVid = CFG.homeAddress && parseInt(CFG.homeAddress.variantId, 10);
    if (homeVid && svcKind !== 'workshop') {
      items.push({
        id: homeVid,
        quantity: 1,
        properties: {
          'Address type': 'Home / collection / mail-in pack'
        }
      });
    }

    /* Snapshot the date already on screen. Do not recompute it at click time. */
    var promiseEl = document.querySelector('#qwJourney:not([hidden]) .qw-journey-eta-date');
    var promiseIso = promiseEl ? (promiseEl.getAttribute('data-iso') || '') : '';
    if (promiseIso) {
      items[0].properties[S.route === 'diagnostic' ? 'Quote by' : 'Return by'] = promiseIso;
    }

    items[0].properties['Order summary'] = orderSummaryText(items[0].properties);
    return items;
  }

  function orderSummaryText(props) {
    var lines = [];
    function add(label, key) {
      if (props[key]) lines.push(label + ': ' + props[key]);
    }
    add('Device', '_model');
    add('Fault', '_fault');
    add('Issue', '_issue');
    add('Device usable', 'Device usable');
    add('Repair', 'Repair Type');
    add('Colour', 'Device Color');
    add('Display glass', 'Display glass');
    add('Connectivity', 'Connectivity');
    add('Turnaround', 'Turnaround');
    add('Service', 'Service Type');
    add('Collection date', 'Collection Date');
    add('Collection window', 'Collection Window');
    add('Drop-off date', 'Drop-off Date');
    add('Drop-off window', 'Drop-off Window');
    add('Return by', 'Return by');
    add('Quote by', 'Quote by');
    add('Postcode', 'Postcode');
    add('Band', 'Band');
    return lines.join('\n');
  }

  function getShopifyRoot() {
    return (window.Shopify && window.Shopify.routes ? window.Shopify.routes.root : '/');
  }

  var _cartReplaceConfirmPromise = null;

  function confirmWizardCartReplace(itemCount) {
    if (typeof document === 'undefined' || !document.body || typeof document.createElement !== 'function') {
      return Promise.resolve(false);
    }
    if (_cartReplaceConfirmPromise) return _cartReplaceConfirmPromise;

    var existing = typeof document.getElementById === 'function' ? document.getElementById('qwCartConfirmModal') : null;
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

    var previouslyFocused = document.activeElement;
    var count = Number(itemCount);
    if (!Number.isFinite(count) || count < 0) count = 0;

    _cartReplaceConfirmPromise = new Promise(function (resolve) {
      var settled = false;
      var modal = document.createElement('div');
      modal.className = 'qw-confirm-modal';
      modal.id = 'qwCartConfirmModal';
      modal.setAttribute('data-cart-items', String(count));

      var backdrop = document.createElement('div');
      backdrop.className = 'qw-confirm-backdrop';

      var dialog = document.createElement('div');
      dialog.className = 'qw-confirm-dialog';
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('aria-labelledby', 'qwCartConfirmTitle');
      dialog.setAttribute('aria-describedby', 'qwCartConfirmDesc');
      dialog.setAttribute('tabindex', '-1');

      var title = document.createElement('h2');
      title.className = 'qw-confirm-title';
      title.id = 'qwCartConfirmTitle';
      title.textContent = 'Replace items in your basket?';

      var desc = document.createElement('p');
      desc.className = 'qw-confirm-desc';
      desc.id = 'qwCartConfirmDesc';
      desc.textContent = 'Your basket already has items in it. Continuing with this repair booking will replace them.';

      var actions = document.createElement('div');
      actions.className = 'qw-confirm-actions';

      var confirmBtn = document.createElement('button');
      confirmBtn.type = 'button';
      confirmBtn.className = 'qw-confirm-btn qw-confirm-btn-primary';
      confirmBtn.id = 'qwCartConfirmYes';
      confirmBtn.textContent = 'Replace and continue';

      var cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'qw-confirm-btn qw-confirm-btn-secondary';
      cancelBtn.id = 'qwCartConfirmNo';
      cancelBtn.textContent = 'Keep current basket';

      actions.appendChild(confirmBtn);
      actions.appendChild(cancelBtn);
      dialog.appendChild(title);
      dialog.appendChild(desc);
      dialog.appendChild(actions);
      modal.appendChild(backdrop);
      modal.appendChild(dialog);

      function finish(result) {
        if (settled) return;
        settled = true;
        if (typeof document.removeEventListener === 'function') {
          document.removeEventListener('keydown', onKeyDown, true);
        }
        modal.removeEventListener('click', onModalClick);
        backdrop.removeEventListener('click', onCancel);
        cancelBtn.removeEventListener('click', onCancel);
        confirmBtn.removeEventListener('click', onConfirm);
        if (modal.parentNode) modal.parentNode.removeChild(modal);
        _cartReplaceConfirmPromise = null;
        if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
          try { previouslyFocused.focus(); } catch (e) {}
        }
        resolve(Boolean(result));
      }

      function onConfirm() { finish(true); }
      function onCancel() { finish(false); }
      function onModalClick(e) {
        if (e && e.target === modal) finish(false);
      }
      function onKeyDown(e) {
        if (!e) return;
        if (e.key === 'Escape' || e.key === 'Esc' || e.keyCode === 27) {
          if (typeof e.preventDefault === 'function') e.preventDefault();
          finish(false);
          return;
        }
        if (e.key === 'Tab' || e.keyCode === 9) {
          if (e.shiftKey && document.activeElement === confirmBtn) {
            if (typeof e.preventDefault === 'function') e.preventDefault();
            try { cancelBtn.focus(); } catch (err) {}
          } else if (!e.shiftKey && document.activeElement === cancelBtn) {
            if (typeof e.preventDefault === 'function') e.preventDefault();
            try { confirmBtn.focus(); } catch (err) {}
          }
        }
      }

      modal.addEventListener('click', onModalClick);
      backdrop.addEventListener('click', onCancel);
      cancelBtn.addEventListener('click', onCancel);
      confirmBtn.addEventListener('click', onConfirm);
      if (typeof document.addEventListener === 'function') {
        document.addEventListener('keydown', onKeyDown, true);
      }

      document.body.appendChild(modal);
      try { confirmBtn.focus(); } catch (e) {}
    });

    return _cartReplaceConfirmPromise;
  }

  async function ensureCleanWizardCart() {
    var root = getShopifyRoot();
    var cartRes = await fetch(root + 'cart.js', { headers: { 'Accept': 'application/json' } });
    if (!cartRes.ok) throw new Error('Could not check the current cart.');

    var cart = await cartRes.json();
    var items = cart && cart.items ? cart.items : [];
    if (!items.length) return true;

    var confirmed = await confirmWizardCartReplace(items.length);
    if (!confirmed) {
      trackWizardEvent('wizard_cart_replace_cancelled', {
        cartItemCount: items.length
      });
      return false;
    }

    trackWizardEvent('wizard_cart_replace_confirmed', {
      cartItemCount: items.length
    });

    var clearRes = await fetch(root + 'cart/clear.js', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }
    });
    if (!clearRes.ok) throw new Error('Could not prepare a clean checkout. Please try again.');
    return true;
  }

  /* Cart funnel diagnostics (PostHog). No PII: ids, handles, status codes, device type only. */
  function cartTrackContext(items, extra) {
    var rk = (S.route === 'diagnostic') ? 'diagnostic' : S.repairType;
    var prod = (rk && _repairsMap && _repairsMap[rk]) ? _repairsMap[rk] : null;
    var w = window.innerWidth || 0;
    var ctx = {
      product_handle: prod && prod.handle ? prod.handle : null,
      variant_id: items && items[0] ? items[0].id : null,
      item_count: items ? items.length : null,
      device_type: w && w < 768 ? 'mobile' : (w && w < 1024 ? 'tablet' : 'desktop'),
      viewport_width: w || null,
      wizard_path: [S.device, S.model, S.fault, S.issue, S.route || S.repairType].filter(Boolean).join(' > ').slice(0, 300),
      page_path: window.location.pathname
    };
    if (extra) Object.keys(extra).forEach(function (k) { if (extra[k] !== undefined) ctx[k] = extra[k]; });
    return buildWizardTrackPayload(ctx);
  }
  function trackCartEvent(name, items, extra) {
    try {
      if (window.posthog && typeof window.posthog.capture === 'function') {
        window.posthog.capture(name, cartTrackContext(items, extra));
      }
    } catch (e) {}
  }

  async function addToCartAndCheckout() {
    var items = buildCartItems();
    if (!items) {
      if (window.posthog) {
        var errEl = document.getElementById('qwWalkinErr');
        posthog.capture('book_now_validation_failed', buildWizardTrackPayload({
          reason: errEl && errEl.textContent ? errEl.textContent : 'unknown'
        }));
      }
      return;
    }

    trackWizardProceed();

    var btn = document.getElementById('qwBookBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Redirecting...'; }

    var cartStage = 'cart_check';
    var err_already_tracked = false;
    try {
      var shouldContinue = await ensureCleanWizardCart();
      if (!shouldContinue) {
        if (btn) { btn.disabled = false; paintBookButton(); }
        return;
      }

      var addItems = items;
      try {
        if (window.icorrectQuoteEvents && typeof window.icorrectQuoteEvents.withPhCartAttribute === 'function') {
          addItems = window.icorrectQuoteEvents.withPhCartAttribute(items);
        }
      } catch (e) { addItems = items; }

      cartStage = 'cart_add';
      var addRes = await fetch(getShopifyRoot() + 'cart/add.js', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({ items: addItems })
      });

      if (!addRes.ok) {
        var errData = null;
        try { errData = await addRes.json(); } catch (e) {}
        trackCartEvent('cart_add_failed', items, {
          stage: 'cart_add',
          status_code: addRes.status,
          error_message: String((errData && (errData.description || errData.message)) || 'Cart error').slice(0, 200),
          error_code: errData && errData.status ? errData.status : null
        });
        err_already_tracked = true;
        throw new Error((errData && (errData.description || errData.message)) || 'Cart error');
      }

      await addRes.json();
      trackCartEvent('cart_add_succeeded', items, { status_code: addRes.status });
      cartStage = 'post_add';
      try {
        var phId = window.icorrectQuoteEvents && typeof window.icorrectQuoteEvents.phDistinctId === 'function'
          ? window.icorrectQuoteEvents.phDistinctId()
          : '';
        // Hidden cart attributes (copied onto the order's note attributes):
        // PostHog id plus the session traffic source from snippets/quote-attribution.
        var cartAttrs = {};
        try {
          if (window.icorrectAttribution && typeof window.icorrectAttribution.forCart === 'function') {
            cartAttrs = window.icorrectAttribution.forCart() || {};
          }
        } catch (e) { cartAttrs = {}; }
        if (phId) cartAttrs._ph_distinct_id = phId;
        if (Object.keys(cartAttrs).length) {
          await fetch(getShopifyRoot() + 'cart/update.js', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Accept': 'application/json'
            },
            body: JSON.stringify({ attributes: cartAttrs })
          }).catch(function () {});
        }
      } catch (e) {}
      trackWizardSubmit('checkout', {
        route: S.route || null,
        value: getWizardTotalValue(),
        currency: 'GBP',
        item_count: items.length
      });
      trackWizardGA4('begin_checkout', {
        route: S.route || null,
        value: getWizardTotalValue(),
        currency: 'GBP',
        item_count: items.length
      });
      window.location.href = checkoutUrl();
    } catch (err) {
      if (!err_already_tracked) {
        trackCartEvent('cart_add_failed', items, {
          stage: cartStage,
          status_code: null,
          error_message: String((err && err.message) || 'unknown').slice(0, 200)
        });
      }
      if (btn) { btn.disabled = false; paintBookButton(); }
      alert(err.message || 'Something went wrong. Please try again.');
    }
  }

  /* =============================================
     RESOLUTION CARDS
     ============================================= */
  async function showResolution(iss, screenOpts) {
    var p = document.getElementById('qw-rP');
    if (!p) return;
    S.route = iss.route || null;
    S.repairType = iss.repairType || null;
    _resolutionSeen = true;
    _resolutionConverted = false;
    var title = (screenOpts && screenOpts.title) || 'Your repair quote';
    var sub = (screenOpts && screenOpts.sub);
    if (sub === undefined) {
      sub = iss.route === 'repair' || iss.route === 'diagnostic'
        ? ''
        : 'Next steps for your device.';
    }
    _resIssue = iss;
    destroyStickyCTA();
    if (wallApplies(iss)) { showDetailsWall(iss, screenOpts, p); return; }
    openResolutionScreen(title, sub);
    p.innerHTML = '<div class="qw-loading"><div class="qw-spinner"></div></div>';
    if (iss.route === 'repair') await showRepairCard(iss, p);
    else if (iss.route === 'diagnostic') await showDiagnosticCard(iss, p);
    else if (iss.route === 'dismiss') showDismissCard(iss, p);
    else showContactCard(iss, p);
    if (!_suppressScroll) focusQuoteEntry();
    if (document.getElementById('qwResCard')) trackWizardEvent('wizard_price_shown', { price: currentRepairPrice() });
    if (window.posthog) posthog.capture('wizard_resolution', buildWizardTrackPayload({
      route: iss.route,
      resolutionLabel: iss.label
    }));
  }

  /* ---- OPTION C: details before the price (ICO-215, off by default) ---- */
  function wallApplies(iss) {
    if (_lead || (iss.route !== 'repair' && iss.route !== 'diagnostic')) return false;
    if (S.device !== 'macbook' && iss.route !== 'diagnostic') return false;
    return funnelVariant() === 'option_c';
  }

  /* Lowest catalogue price for this repair on this device. */
  function guidePrice(iss) {
    var min = 0, models = (window.__QW_CATALOGUE && window.__QW_CATALOGUE.models) || {};
    Object.keys(models).forEach(function(k) {
      var rep = models[k].device === S.device && models[k].repairs && models[k].repairs[iss.repairType];
      var price = rep ? parseFloat(rep.price) : 0;
      if (price && (!min || price < min)) min = price;
    });
    return min;
  }

  function showDetailsWall(iss, screenOpts, p) {
    openResolutionScreen('The last few details from you before our instant quote', '');
    var product = _repairsMap[iss.repairType] || {};
    var diagnostic = iss.route !== 'repair', guide = guidePrice(iss);
    function field(id, label, attrs) {
      return '<div class="qw-f-grp"><label class="qw-f-lbl" for="' + id + '">' + label + '</label><input class="qw-f-inp" id="' + id + '" ' + attrs + '><span class="qw-f-err" id="' + id + 'Err"></span></div>';
    }
    p.innerHTML = '<form class="qw-res qw-wall" id="qwWall" novalidate>' +
      buildPriceTrustBlock(S.device, S.model, {
        guide: true, diagnostic: diagnostic, priceHtml: guide ? gbp.format(guide) : '',
        priceNote: diagnostic ? 'Board repairs from ' + gbp.format(S.device === 'macbook' ? 249 : 199) : '',
        partsLabel: diagnostic ? '' : partsProofLabel(S.device, S.model, product.title)
      }) +
      '<div class="qw-wall-fields">' +
      field('qwWallN', 'Name', 'type="text" autocomplete="name" value="' + esc((CUST || {}).name || '') + '"') +
      field('qwWallE', 'Email', 'type="email" inputmode="email" autocomplete="email" value="' + esc((CUST || {}).email || '') + '"') +
      field('qwWallP', 'Telephone', 'type="tel" inputmode="tel" autocomplete="tel" placeholder="07700 900000"') +
      '</div>' +
      locationHtml() +
      '<div><label class="qw-wall-consent"><input type="checkbox" id="qwWallC"><span>I’d like you to email and WhatsApp the detailed quote.</span></label><p class="qw-wall-fine">We’ll make sure it’s in a format you can forward to your insurance company, or to your head of IT if it’s a work device.</p><span class="qw-f-err" id="qwWallCErr" role="alert"></span></div>' +
      '<button type="submit" class="qw-btn-book">Show my price</button>' +
    '</form>';
    var g = function(id) { return document.getElementById(id); };
    trackWizardEvent('wizard_details_shown', { route: iss.route });
    wireLocation(function() {});
    g('qwWall').onsubmit = function(e) {
      e.preventDefault();
      var v = { n: g('qwWallN').value.trim(), e: g('qwWallE').value.trim(), p: g('qwWallP').value.trim() };
      var errs = {
        qwWallN: v.n ? '' : 'Enter your name.',
        qwWallE: /^\S+@\S+\.\S+$/.test(v.e) ? '' : 'Enter your email address.',
        qwWallP: v.p.replace(/\D/g, '').length >= 10 ? '' : 'Enter your telephone number.',
        qwLoc: locationError(),
        qwWallC: g('qwWallC').checked ? '' : 'Tick the box so we can send your quote.'
      };
      var bad = null;
      Object.keys(errs).forEach(function(id) {
        g(id + 'Err').textContent = errs[id];
        var field = id === 'qwLoc' ? g(areaWanted() ? 'qwPostcode' : 'qwLoc') : g(id);
        field.setAttribute('aria-invalid', errs[id] ? 'true' : 'false');
        if (errs[id] && !bad) bad = id === 'qwLoc' && !areaWanted() ? g('qwLoc').querySelector('button') : field;
      });
      if (bad) { bad.focus(); return; }
      _lead = { name: v.n, email: v.e, whatsapp: v.p, quote_consent: true, london: _loc.london, handover: visiting() ? 'visit' : _loc.london ? _loc.how : 'post', postcode_area: currentPostcodeValue() };
      trackWizardEvent('wizard_details_submitted', { route: iss.route, london: _loc.london, handover: _lead.handover });
      /* The price never waits on this call. */
      if (CFG.leadUrl && !previewFlags()) {
        try {
          fetch(CFG.leadUrl, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
            lead: _lead, device: S.device, model: S.model, fault: S.fault, issue: S.issue, route: iss.route, repair_type: iss.repairType,
            repair_title: product.title || null, price: product.variants && product.variants[0] ? parseFloat(product.variants[0].price) || null : null,
            funnel_variant: 'option_c', page_url: location.href
          }) }).catch(function() {});
        } catch (err) {}
      }
      showResolution(iss, screenOpts);
    };
    if (!_suppressScroll) focusQuoteEntry();
  }

  /* ---- SHARED QUOTE CARD: price, proof, service, turnaround, estimate, checkout ---- */
  var QW_ICO_CHAT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/></svg>';
  var QW_RESTART = '<button class="qw-restart" id="qwRestart"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="14" height="14"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>Start over</button>';

  function diagnosticFee() {
    var d = _repairsMap.diagnostic, v = d && d.variants && d.variants[0];
    return v ? parseFloat(v.price) || 0 : 0;
  }

  function urgentBanner(iss) {
    return iss.urgent ? '<div class="qw-urgent" role="alert"><span>⚠️ Safety concern: stop using the device and don\'t charge it.</span></div>' : '';
  }

  /* o: { iss, diagnostic, price, vid, attrs, badge, title, copy, body, extras, options } */
  function quoteCardHtml(o) {
    var wa = whatsappUrl('Hi iCorrect, a quick question about my quote: ' + [S.model, o.title, gbp.format(o.price)].filter(Boolean).join(', '));
    /* Courier policy v2: diagnostics (not Watch) are all included; £200+ repairs are free in B1/B2 and by post. */
    var priceNote = o.diagnostic && S.device !== 'watch' ? 'Collection and return included'
      
      : o.price >= 200 ? '' : 'Collection may add up to £25. You see it before you pay.';
    var trust = buildPriceTrustBlock(S.device, S.model, {
      diagnostic: o.diagnostic, priceHtml: gbp.format(o.price), priceNote: priceNote,
      partsLabel: o.diagnostic ? '' : partsProofLabel(S.device, S.model, o.title)
    });
    /* Option C sends the quote to everyone, so it never needs the link. */
    var links = funnelVariant() === 'option_c' ? '' : '<button type="button" class="qw-res-link" id="qwEmailQuote">Email me this quote</button>';
    if (!o.diagnostic && diagnosticFee()) links += '<button type="button" class="qw-res-link" id="qwToDiag">Not sure of the fault? Book a ' + gbp.format(diagnosticFee()) + ' diagnostic</button>';
    if (o.diagnostic) links += '<a href="#" class="qw-res-link qw-btn-chat" id="qwIntercomBtn" style="display:none">Chat with us now</a>';
    return urgentBanner(o.iss) +
      '<div class="qw-res" id="qwResCard" data-base="' + o.price + '" data-vid="' + o.vid + '" ' + (o.attrs || '') + '>' +
        '<div class="qw-res-top">' + o.badge +
          '<h3 class="qw-res-h">' + titleHtml(o.title) + '</h3>' +
          '<p class="qw-res-p">' + esc(o.copy) + '</p>' +
        '</div>' +
        trust +
        (o.process || '') +
        '<div class="qw-side qw-panel">' +
          (o.options ? '<div class="qw-res-options">' + o.options + '</div>' : '') +
          '<div class="qw-res-service">' + buildServiceCards() + '</div>' +
          '<div class="qw-journey-host qw-steps-host" id="qwSteps" hidden></div>' +
        '</div>' +
        '<div class="qw-turn qw-panel">' +
          '<div class="qw-panel-h" id="qwTurnH"></div>' +
          '<p class="qw-speed-note" id="qwSpeedNote" role="status" hidden></p>' +
          '<div class="qw-res-extras">' + (o.extras || '') + '</div>' +
          '<div class="qw-journey-host" id="qwJourney" hidden></div>' +
        '</div>' +
        (o.body ? '<div class="qw-res-more">' + o.body + '</div>' : '') +
        '<div class="qw-price-total-wrap" id="qwPriceTotalWrap"><div class="qw-price-total"><span class="qw-price-total-label">Total</span>' +
          '<span class="qw-price-total-val" id="qwPriceTotal">' + gbp.format(o.price) + '</span></div></div>' +
        '<div class="qw-collect-notice" id="qwCollectionNotice" role="note" hidden></div>' +
        '<div class="qw-klarna-line" id="qwKlarna" hidden></div>' +
        '<div class="qw-res-cta">' +
          '<div class="qw-courier-err" id="qwServiceErr" role="alert"></div>' +
          '<button class="qw-btn-book" id="qwBookBtn"></button>' +
          (wa ? '<a class="qw-btn-q" id="qwWhatsapp" href="' + esc(wa) + '" target="_blank" rel="noopener">' + QW_ICO_CHAT + 'Ask a question on WhatsApp</a>'
              : '<button class="qw-btn-q" id="qwToggleCF">' + QW_ICO_CHAT + 'I have a question first</button>') +
          '<div class="qw-res-links">' + links + '</div>' +
        '</div>' +
        (wa ? '' : buildContactAccordion()) +
      '</div>' + QW_RESTART;
  }

  /* Model numbers and the display grade stay in the text (email, tracking) but not on show: the step trail
     and the badges already say them. */
  function titleHtml(title) {
    return esc(title).replace(/ A\d{4}(?:\/A\d{4})*(?= )| \(Genuine Display\)$/g, '<i class="qw-h-x">$&</i>');
  }

  /* Diagnostic: what the fee buys. Wording follows sop-diagnostics-and-quoting (opened up, photographed,
     itemised, essential and optional lines, return free on a no). guide: rows of guide prices. */
  function diagnosticProcessHtml(guide) {
    var board = S.device !== 'watch';
    var steps = [
      ['We receive it', 'Checked in and photographed on arrival.'],
      ['We find the fault', board ? 'Opened up, tested at component level and photographed.' : 'Opened up, tested and photographed.'],
      ['You get a detailed quote', 'What we found in writing, with photos, and a price for each repair.'],
      ['You choose what we fix', 'Essential and optional repairs are listed separately. Approve all, some or none.']
    ];
    return '<div class="qw-proc qw-panel">' +
      '<div class="qw-proc-head"><div class="qw-panel-h">What your diagnostic includes</div>' +
        (board ? '<p class="qw-proc-sub">We are microelectronics specialists. We repair logic boards at component level, under a microscope, in our Fitzrovia workshop.</p>' : '') + '</div>' +
      '<ol class="qw-proc-steps">' + steps.map(function(x, i) {
        return '<li><span class="qw-proc-n" aria-hidden="true">' + (i + 1) + '</span><div><div class="qw-proc-t">' + x[0] + '</div><div class="qw-proc-d">' + x[1] + '</div></div></li>';
      }).join('') + '</ol>' +
      '<p class="qw-proc-data"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="18" height="18" aria-hidden="true"><path d="M12 3l8 3v5c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6l8-3z"/><path d="M9 12l2 2 4-4"/></svg>We’ll prioritise protecting your data wherever possible.</p>' +
      '<p class="qw-proc-foot">If you decide not to repair, the return is free.</p>' +
      (guide ? '<div class="qw-estimate"><div class="qw-estimate-lbl">Guide prices</div>' + guide + '</div>' : '') +
    '</div>';
  }

  function wireQuoteCard(container, o) {
    wireOptCards(container);
    wireColorSelector(container);
    if (o.stamp) o.stamp();
    wireCourierService(container);
    wireCFToggle(container);
    wireRestart(container);
    var wa = document.getElementById('qwWhatsapp');
    if (wa) wa.onclick = function() { trackWizardEvent('whatsapp_question_clicked', { route: S.route }); };
    var toDiag = document.getElementById('qwToDiag');
    if (toDiag) toDiag.onclick = function() {
      trackWizardEvent('diagnostic_escape_clicked', { from_repair: S.repairType });
      S.issue = 'Not sure of the fault';
      showResolution({ label: S.issue, route: 'diagnostic', repairType: 'diagnostic', copy: 'We test your device on the bench, find the fault and email you a fixed quote.' });
    };
    var tatMore = document.getElementById('qwTatMore');
    if (tatMore) tatMore.onclick = function() { scrollToEl(container.querySelector('.qw-turn'), 0, 'start'); };
    var bookBtn = container.querySelector('#qwBookBtn');
    if (bookBtn) {
      bookBtn.onclick = function() {
        if (!_postcodeResolved) {
          /* Show the service and dates first. Checkout needs a second tap. */
          resolveLocation();
          if (!_postcodeResolved && paintLocationError() && areaWanted()) document.getElementById('qwPostcode').focus({ preventScroll: true });
          scrollToEl(document.getElementById('qwService'), 40, 'start');
          return;
        }
        /* An appointment is never picked for the customer. */
        if (selectedServiceKind() === 'workshop' && !_collectionSlot.part) {
          var timeErr = document.getElementById('qwServiceErr');
          if (timeErr) timeErr.textContent = 'Pick an appointment time.';
          scrollToEl(document.getElementById('qwSlotPanel'), 0, 'center');
          return;
        }
        _resolutionConverted = true;
        fireQuoteProceeded();
        if (window.posthog) {
          var payload = buildWizardTrackPayload({ action: 'book_' + S.route, route: S.route });
          posthog.capture('book_now_clicked', payload);
          posthog.capture('proceed_to_checkout_clicked', payload);
          posthog.capture('wizard_conversion', payload);
        }
        addToCartAndCheckout();
      };
    }
    refreshAllInTotal();
    refreshServiceJourney();
    resolveLocation();
  }

  /* ---- REPAIR CARD ---- */
  async function showRepairCard(iss, container) {
    var product = resolveRepairProduct(iss.repairType, iss.label);
    if (!product) { showContactCard(iss, container); return; }

    /* Price + variant from catalogue map; optional fetch only for express upsell HTML. */
    var basePrice = product.variants && product.variants[0] ? parseFloat(product.variants[0].price) : 0;
    var mainVariantId = product.variants && product.variants[0] ? product.variants[0].id : 0;
    var fullProduct = null;
    if (!basePrice || !mainVariantId) {
      fullProduct = await fetchProduct(product.handle);
      basePrice = fullProduct ? parseFloat(fullProduct.variants[0].price) : 0;
      mainVariantId = fullProduct ? fullProduct.variants[0].id : 0;
    }
    if (!basePrice || !mainVariantId) { showContactCard(iss, container); return; }

    /* MacBook speeds come from the catalogue clock, so the card never waits on a page fetch. */
    var turnaroundHtml = S.device === 'macbook' ? SPEED_HOST : buildTurnaroundCards(await detectExpressFromPage(product.handle));
    var deviceColors = getDeviceColors(S.device, S.model, iss.repairType);
    var colorHtml = buildColorSelector(deviceColors);
    var needsGlass = S.device === 'ipad' && (iss.repairType === 'screen' || iss.repairType === 'screen-glass') && modelHasNanoTexture(S.model);
    var needsConnect = S.device === 'ipad' && (iss.repairType === 'screen' || iss.repairType === 'screen-glass');
    var glassHtml = needsGlass ? buildChoiceCards('glass', 'Which screen glass is it?', [
      { value: 'Standard', label: 'Standard' },
      { value: 'Nano-texture', label: 'Nano-texture' }
    ]) : '';
    var connectHtml = needsConnect ? buildChoiceCards('connect', 'Wi-Fi or Wi-Fi + Cellular?', [
      { value: 'Wi-Fi', label: 'Wi-Fi' },
      { value: 'Wi-Fi + Cellular', label: 'Wi-Fi + Cellular' }
    ]) : '';

    container.innerHTML = quoteCardHtml({
      iss: iss, price: basePrice, vid: mainVariantId, title: product.title, copy: iss.copy,
      attrs: 'data-needs-color="' + (deviceColors ? '1' : '0') + '" data-needs-glass="' + (needsGlass ? '1' : '0') + '" data-needs-connect="' + (needsConnect ? '1' : '0') + '"',
      badge: '<div class="qw-res-badge qw-badge-green"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>We can fix this</div>',
      body: iss.refImages ? '<div class="qw-dustgate-imgs">' + iss.refImages.map(function(src,i){ return '<img src="' + src + '" alt="Reference image ' + (i+1) + '">'; }).join('') + '</div>' : '',
      extras: turnaroundHtml, options: colorHtml + glassHtml + connectHtml
    });

    wireQuoteCard(container, { stamp: function stampRepairTags(){
      var resEl = document.getElementById('qwResCard');
      if (!resEl || !product) return;
      var tagList = Array.isArray(product.tags) ? product.tags.slice() :
        (typeof product.tags === 'string' ? product.tags.split(',').map(function(t){ return t.trim(); }) : []);
      if (product.courierTier) tagList.push('courier:' + product.courierTier);
      resEl.dataset.tags = JSON.stringify(tagList);
      if (iss && iss.repairType) S.repairType = iss.repairType;
      if (window.ICorrectQuotedRepair) {
        window.ICorrectQuotedRepair.stampQuotedRepair(resEl, {
          title: product.title || '',
          handle: product.handle || '',
          repairType: iss.repairType || '',
          route: 'repair'
        });
      }
    } });
    wireEmailQuote(container, product.title, basePrice ? '£' + basePrice : '', 'repair', product.handle);
  }

  /* Liquid, or a diagnostic where the logic board could be the cause. */
  function boardCouldBeCause(iss) {
    if (!iss || iss.route !== 'diagnostic') return false;
    if (S.fault === 'Water Damage' || !iss.likelyRepair) return true;
    return ['Won\'t turn on', 'Random shutdowns', 'Won\'t charge', 'No display, no response',
      'No image, no backlight or no external picture', 'No sound from speakers', 'Microphone not working',
      'Ghost typing', 'Touch Bar not responding', 'Won\'t charge or charger not recognised'].some(function(bi) {
      return S.issue && S.issue.toLowerCase().indexOf(bi.toLowerCase().substring(0, 12)) !== -1;
    });
  }

  /* ---- DIAGNOSTIC CARD ---- */
  async function showDiagnosticCard(iss, container) {
    var diagProduct = _repairsMap['diagnostic'];
    if (!diagProduct) { showContactCard(iss, container); return; }

    /* Catalogue first; only fetch when the map has no price or variant. */
    var v0 = diagProduct.variants && diagProduct.variants[0];
    var fullDiag = v0 && v0.id && parseFloat(v0.price) ? diagProduct : await fetchProduct(diagProduct.handle);
    var diagPrice = fullDiag ? parseFloat(fullDiag.variants[0].price) : 0;
    var diagVariantId = fullDiag ? fullDiag.variants[0].id : 0;
    if (!diagPrice || !diagVariantId) { showContactCard(iss, container); return; }

    /* Guide prices: likely repair + logic board (where relevant) */
    var estimateRows = '';
    var likely = iss.likelyRepair && _repairsMap[iss.likelyRepair];
    if (likely && iss.likelyCopy) {
      var likelyPrice = likely.variants && likely.variants[0] ? parseFloat(likely.variants[0].price) : 0;
      if (likelyPrice) estimateRows += '<div class="qw-estimate-row"><span>' + esc(iss.likelyCopy) + '</span><span>from ' + gbp.format(likelyPrice) + '</span></div>';
    }

    /* Logic board line: the same rule sets the 2 to 3 day clock. */
    var showBoard = boardCouldBeCause(iss);
    if (showBoard) {
      var boardFloor = (S.device === 'macbook') ? 249 : 199;
      estimateRows += '<div class="qw-estimate-row"><span>Logic board repair, if it needs one</span><span>from ' + gbp.format(boardFloor) + '</span></div>';
    }

    container.innerHTML = quoteCardHtml({
      iss: iss, diagnostic: true, price: diagPrice, vid: diagVariantId, title: 'Book a Diagnostic', copy: iss.copy,
      badge: '<div class="qw-res-badge qw-badge-amber"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>We need to take a look</div>',
      process: diagnosticProcessHtml(estimateRows),
      extras: SPEED_HOST
    });

    /* Show Intercom button if available */
    var icBtn = document.getElementById('qwIntercomBtn');
    if (icBtn && window.Intercom) {
      icBtn.style.display = '';
      icBtn.onclick = function(e) { e.preventDefault(); Intercom('show'); };
    }

    wireQuoteCard(container, { stamp: function stampDiagnosticRepair(){
      var resEl = document.getElementById('qwResCard');
      if (!resEl) return;
      if (window.ICorrectQuotedRepair) {
        window.ICorrectQuotedRepair.stampQuotedRepair(resEl, {
          title: (fullDiag && fullDiag.title) || diagProduct.title || 'Diagnostic',
          handle: diagProduct.handle || '',
          repairType: 'diagnostic',
          route: 'diagnostic'
        });
      }
    } });
    wireEmailQuote(container, 'Diagnostic', diagPrice ? '£' + diagPrice : '', 'diagnostic', diagProduct.handle);
  }

  /* ---- DISMISS CARD (dead-end, no form) ---- */
  function showDismissCard(iss, container) {
    container.innerHTML =
      '<div class="qw-res">' +
        '<div class="qw-res-top" style="padding-bottom:24px;">' +
          '<div class="qw-res-badge qw-badge-amber"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 9v2m0 4h.01M5.07 19h13.86c1.5 0 2.47-1.6 1.73-2.88L13.73 4.13c-.74-1.28-2.72-1.28-3.46 0L3.34 16.12C2.6 17.4 3.57 19 5.07 19z"/></svg>We can\'t help with this one</div>' +
          '<h3 class="qw-res-h">Contact Apple Support</h3>' +
          '<p class="qw-res-p">' + esc(iss.copy) + '</p>' +
          '<a href="https://support.apple.com" target="_blank" rel="noopener" class="qw-btn-book" style="max-width:280px;">Visit Apple Support <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6M15 3h6v6M10 14L21 3"/></svg></a>' +
        '</div>' +
      '</div>' +
      QW_RESTART;
    wireRestart(container);
  }

  /* ---- CONTACT CARD ---- */
  function showContactCard(iss, container) {
    container.innerHTML = urgentBanner(iss) +
      '<div class="qw-res">' +
        '<div class="qw-res-top">' +
          '<div class="qw-res-badge qw-badge-blue"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/></svg>Let\'s chat about this</div>' +
          '<h3 class="qw-res-h">Get in Touch</h3>' +
          '<p class="qw-res-p">' + esc(iss.copy) + '</p>' +
        '</div>' +
        '<div class="qw-c-inner-open">' +
          buildContactSummary() +
          buildContactFormHTML('qwCFD', true) +
        '</div>' +
      '</div>' +
      QW_RESTART;
    wireContactForm('qwCFD', 'contact');
    trackWizardFormStart('quote_wizard_contact', {
      form_context: 'contact'
    });
    wireRestart(container);
  }

  /* ---- SHARED CONTACT FORM BUILDERS ---- */
  function buildContactSummary() {
    return '<div class="qw-c-sum"><strong>Device:</strong> ' + esc(DN[S.device] || '') + ' &bull; <strong>Model:</strong> ' + esc(S.model || 'N/A') + ' &bull; <strong>Fault:</strong> ' + esc(faultDisplayLabel(S.device, S.fault) || 'N/A') + ' &bull; <strong>Issue:</strong> ' + esc(S.issue || 'N/A') + '</div>';
  }

  function buildContactFormHTML(prefix, visible) {
    var cust = CUST || {};
    return '<form class="qw-cf" id="' + prefix + 'Form" novalidate' + (visible ? '' : ' style="display:none"') + '>' +
      '<div class="qw-f-row two">' +
        '<div class="qw-f-grp"><label class="qw-f-lbl" for="' + prefix + 'N">Name<span class="qw-req">*</span></label><input class="qw-f-inp" type="text" id="' + prefix + 'N" placeholder="Full name" required value="' + esc(cust.name || '') + '"><span class="qw-f-err" id="' + prefix + 'NErr"></span></div>' +
        '<div class="qw-f-grp"><label class="qw-f-lbl" for="' + prefix + 'E">Email<span class="qw-req">*</span></label><input class="qw-f-inp" type="email" id="' + prefix + 'E" placeholder="you@email.com" required value="' + esc(cust.email || '') + '"><span class="qw-f-err" id="' + prefix + 'EErr"></span></div>' +
      '</div>' +
      '<div class="qw-f-row"><div class="qw-f-grp"><label class="qw-f-lbl" for="' + prefix + 'P">Phone<span class="qw-req">*</span></label><input class="qw-f-inp" type="tel" id="' + prefix + 'P" placeholder="+44 7000 000000" required><span class="qw-f-err" id="' + prefix + 'PErr"></span></div></div>' +
      '<div class="qw-f-row"><div class="qw-f-grp"><label class="qw-f-lbl" for="' + prefix + 'M">Your question</label><textarea class="qw-f-ta" id="' + prefix + 'M" placeholder="What do you need help with?"></textarea></div></div>' +
      '<button type="submit" class="qw-f-sub" disabled>Send question</button>' +
    '</form>' +
    '<div class="qw-f-ok" id="' + prefix + 'Ok" hidden><h3>Sent!</h3><p>We\'ll be in touch shortly.</p></div>';
  }

  function buildContactAccordion() {
    return '<div class="qw-c-acc" id="qwCAcc">' +
      '<div class="qw-c-inner">' + buildContactSummary() + buildContactFormHTML('qwCFA', true) + '</div>' +
    '</div>';
  }

  async function postQuoteWizardWebhook(payload) {
    var controller = new AbortController();
    var timeoutId = setTimeout(function() { controller.abort(); }, 30000);

    try {
      var res = await fetch('https://api.icorrect.co.uk/intake/contact-form', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      var contentType = res.headers.get('content-type') || '';
      var data = null;
      if (contentType.indexOf('application/json') !== -1) {
        try { data = await res.json(); } catch (e) {}
      } else {
        try { await res.text(); } catch (e2) {}
      }

      if (!res.ok) {
        throw new Error((data && data.error) || 'Unable to submit right now. Please try again.');
      }
      if (data && data.success === false) {
        throw new Error(data.error || 'Unable to submit right now. Please try again.');
      }

      return data || { success: true };
    } catch (error) {
      clearTimeout(timeoutId);
      if (error && error.name === 'AbortError') {
        throw new Error('Request timed out. Please try again.');
      }
      throw error;
    }
  }

  /* [4.2] Inline validation */
  function wireContactForm(prefix, source) {
    var form = document.getElementById(prefix + 'Form');
    if (!form || form._wired) return;
    form._wired = true;
    var nIn = document.getElementById(prefix + 'N');
    var eIn = document.getElementById(prefix + 'E');
    var pIn = document.getElementById(prefix + 'P');
    var nErr = document.getElementById(prefix + 'NErr');
    var eErr = document.getElementById(prefix + 'EErr');
    var pErr = document.getElementById(prefix + 'PErr');
    var sub = form.querySelector('.qw-f-sub');

    function validate() {
      var valid = true;
      if (!nIn.value || nIn.value.trim().length < 2) { nErr.textContent = 'Please enter your name'; valid = false; } else { nErr.textContent = ''; }
      var ev = (eIn.value || '').trim();
      if (!ev || ev.indexOf('@') === -1 || ev.indexOf('.') === -1) { eErr.textContent = 'Please enter a valid email'; valid = false; } else { eErr.textContent = ''; }
      var digits = (pIn.value || '').replace(/\D/g, '');
      if (digits.length < 8) { pErr.textContent = 'Please enter a valid phone number'; valid = false; } else { pErr.textContent = ''; }
      sub.disabled = !valid;
      return valid;
    }
    nIn.addEventListener('input', validate);
    eIn.addEventListener('input', validate);
    pIn.addEventListener('input', validate);
    /* Pre-validate if pre-filled */
    if (nIn.value || eIn.value) validate();

    form.onsubmit = async function(e) {
      e.preventDefault();
      if (!validate()) return;
      sub.disabled = true; sub.textContent = 'Sending...';

      var userName = nIn.value.trim();
      var userEmail = eIn.value.trim();
      var userPhone = pIn.value.trim();
      var userMsg = (document.getElementById(prefix + 'M').value || '').trim();

      /* Build structured body: device context + customer message */
      var deviceParts = [];
      if (S.fault) deviceParts.push('Fault: ' + faultDisplayLabel(S.device, S.fault));
      if (S.issue && S.issue !== S.fault) deviceParts.push('Issue: ' + S.issue);
      var usableLabel = liquidUsableLabel();
      if (usableLabel) deviceParts.push('Device usable: ' + usableLabel);
      var fullBody = deviceParts.length ? deviceParts.join('\n') : '';
      if (userMsg) fullBody += (fullBody ? '\n\n' : '') + 'Message:\n' + userMsg;

      try {
        var phDistinctId = '';
        try {
          if (window.icorrectPostHog && typeof window.icorrectPostHog.getDistinctId === 'function') {
            phDistinctId = window.icorrectPostHog.getDistinctId();
          } else if (window.posthog && typeof window.posthog.get_distinct_id === 'function') {
            phDistinctId = String(window.posthog.get_distinct_id() || '');
          }
        } catch (phErr) {}
        /* Wrap in contact-form-interceptor shape so the intake service routes
           this as a consumer contact-form submission (sourceType: consumer).
           Without `source` + `contact: {...}`, the intake rejects with
           "Unsupported source." See POST-DEPLOY-INCIDENT-2026-04-17.md. */
        var questionPayload = {
          contact: {
            name: userName,
            email: userEmail,
            phone: userPhone,
            body: fullBody,
            device_type: DN[S.device] || S.device || '',
            device_model: S.model || '',
            fault_area: S.fault || ''
          },
          source: 'shopify-website',
          timestamp: new Date().toISOString(),
          page_url: window.location.href,
          referrer: document.referrer || null
        };
        if (phDistinctId) questionPayload.posthog_distinct_id = phDistinctId;
        await postQuoteWizardWebhook(questionPayload);
        form.style.display = 'none';
        var ok = document.getElementById(prefix + 'Ok');
        if (ok) { ok.hidden = false; ok.classList.add('show'); }
        _resolutionConverted = true;
        trackWizardSubmit(source + '_submit', {
          route: S.route || null,
          value: getWizardTotalValue(),
          currency: 'GBP'
        });
        trackWizardFormSubmit(source === 'contact' ? 'quote_wizard_contact' : 'quote_wizard_question', {
          form_context: source,
          route: S.route || null,
          value: getWizardTotalValue(),
          currency: 'GBP'
        });
        try {
          if (window.icorrectPostHog && typeof window.icorrectPostHog.identifyEnquiry === 'function') {
            window.icorrectPostHog.identifyEnquiry(userEmail, userName);
          } else if (window.posthog && typeof window.posthog.identify === 'function' && userEmail) {
            var normEmail = String(userEmail).trim().toLowerCase();
            window.posthog.identify(normEmail, userName ? { email: normEmail, name: userName } : { email: normEmail });
          }
        } catch (phIdErr) {}
        if (window.posthog) posthog.capture('wizard_conversion', buildWizardTrackPayload({ action: source + '_submit' }));
      } catch (error) {
        sub.disabled = false;
        sub.textContent = 'Send question';
        pErr.textContent = error.message || 'Something went wrong. Please try again.';
      }
    };
  }

  /* ---- WIRING HELPERS ---- */
  function wireOptCards(container) {
    container.querySelectorAll('.qw-opt-card').forEach(function(card) {
      wireA11y(card, card.querySelector('.qw-opt-name') ? card.querySelector('.qw-opt-name').textContent : '');
      card.onclick = function() {
        var resCard = document.getElementById('qwResCard');
        if (!resCard || card.getAttribute('aria-disabled') === 'true') return;
        var base = parseFloat(resCard.dataset.base || 0);
        var group = card.dataset.opt;
        card.parentNode.querySelectorAll('.qw-opt-card[data-opt="' + group + '"]').forEach(function(c) { c.classList.remove('sel'); });
        card.classList.add('sel');
        var total = base;
        resCard.querySelectorAll('.qw-opt-card.sel').forEach(function(c) { total += parseFloat(c.dataset.add || 0); });
        var totalEl = document.getElementById('qwPriceTotal');
        if (totalEl) totalEl.textContent = gbp.format(total);
        var stickyPrice = document.querySelector('.qw-sticky-price');
        if (stickyPrice) stickyPrice.textContent = gbp.format(total);
        refreshAllInTotal();
        if (group === 'speed') onSpeedPicked(card);
      };
    });
  }

  function wireCFToggle(container) {
    var toggle = container.querySelector('#qwToggleCF');
    if (!toggle) return;
    var _questionFormOpened = false;
    toggle.onclick = function() {
      var acc = document.getElementById('qwCAcc');
      if (!acc) return;
      acc.classList.toggle('open');
      if (acc.classList.contains('open')) {
        if (!_questionFormOpened) {
          _questionFormOpened = true;
          if (window.posthog) {
            posthog.capture('question_form_opened', buildWizardTrackPayload({}));
          }
        }
        trackWizardFormStart('quote_wizard_question', {
          form_context: 'question'
        });
        wireContactForm('qwCFA', 'question');
        scrollToEl(acc, 200);
      }
    };
  }

  function wireRestart(container) {
    var btn = container.querySelector('#qwRestart');
    if (btn) btn.onclick = function() { reset(); };
  }

  function qwText(el) {
    if (!el) return '';
    return String(el.textContent || '').replace(/\s+/g, ' ').trim();
  }

  /* The email is the quote card the client is looking at, plus their name. */
  function readQuoteSnapshot() {
    var headingEl = document.querySelector('#qwResCard .qw-res-h');
    var paragraphs = [];
    document.querySelectorAll('#qwResCard .qw-res-top > .qw-res-p').forEach(function(p) {
      var t = qwText(p);
      if (t) paragraphs.push(t);
    });
    var acknowledged = liquidAcknowledgedCopy();
    if (acknowledged && paragraphs.indexOf(acknowledged) === -1) paragraphs.push(acknowledged);
    var svc = document.querySelector('.qw-opt-card.sel[data-opt="svc"]');
    var serviceName = '';
    var serviceMeta = '';
    var servicePriceLabel = '';
    if (svc) {
      serviceName = qwText(svc.querySelector('.qw-opt-name'));
      serviceMeta = qwText(svc.querySelector('.qw-opt-meta'));
      servicePriceLabel = qwText(svc.querySelector('.qw-opt-price'));
      if (servicePriceLabel === '-') servicePriceLabel = '';
    }
    var noticeTitle = '';
    var noticeDetail = '';
    var slotPanel = document.getElementById('qwSlotPanel');
    var collectionDow = '';
    var collectionDay = '';
    var collectionMon = '';
    var collectionWindowLabel = '';
    var collectionWindowDetail = '';
    var collectionLabel = '';
    if (slotPanel && !slotPanel.hidden) {
      collectionLabel = qwText(slotPanel.querySelector('.qw-section-label'));
      var dateBtn = slotPanel.querySelector('.qw-date-btn.active');
      if (dateBtn) {
        collectionDow = qwText(dateBtn.querySelector('.qw-date-dow'));
        collectionDay = qwText(dateBtn.querySelector('.qw-date-day'));
        collectionMon = qwText(dateBtn.querySelector('.qw-date-mon'));
      }
      var winBtn = slotPanel.querySelector('.qw-window-btn.active');
      if (winBtn) {
        collectionWindowLabel = qwText(winBtn.querySelector('.qw-window-label'));
        collectionWindowDetail = qwText(winBtn.querySelector('.qw-window-detail'));
      }
    }
    var journeyHost = document.getElementById('qwJourney');
    var journey = [];
    var etaLabel = '';
    var etaDate = '';
    var etaNote = '';
    if (journeyHost && !journeyHost.hidden) {
      (document.getElementById('qwSteps') || journeyHost).querySelectorAll('.qw-journey-step').forEach(function(step) {
        var title = qwText(step.querySelector('.qw-journey-title'));
        if (title) journey.push({ title: title, meta: qwText(step.querySelector('.qw-journey-meta')) });
      });
      etaLabel = qwText(journeyHost.querySelector('.qw-journey-eta-label'));
      etaDate = qwText(journeyHost.querySelector('.qw-journey-eta-date'));
      etaNote = qwText(journeyHost.querySelector('.qw-journey-eta-note'));
    }
    var trust = [];
    document.querySelectorAll('#qwPriceTrust .qw-trust-cell').forEach(function(cell) {
      if (cell.classList.contains('qw-trust-reviews')) {
        var score = qwText(cell.querySelector('.qw-trust-score'));
        if (score) trust.push({ title: score, sub: qwText(cell.querySelector('.qw-trust-sub')), kind: 'reviews' });
      } else {
        var title = qwText(cell.querySelector('.qw-trust-title'));
        if (title) trust.push({ title: title, sub: qwText(cell.querySelector('.qw-trust-sub')) });
      }
    });
    var bigWrap = document.getElementById('qwPriceBigWrap');
    var bigEl = document.getElementById('qwPriceBig');
    var allIn = (bigWrap && !bigWrap.hidden && bigEl) ? qwText(bigEl) : '';
    var priceLabel = qwText(document.querySelector('#qwPriceTrust .qw-price-from'));
    var serviceLabel = qwText(document.querySelector('.qw-service-mapper > .qw-section-label'));
    var colorBtn = document.querySelector('#qwColorGrid .qw-color-btn.sel');
    var colorLabel = '';
    if (colorBtn) {
      var colorSection = colorBtn.closest('.qw-opt-section');
      if (colorSection) colorLabel = qwText(colorSection.querySelector('.qw-opt-label'));
    }
    var speedCard = document.querySelector('.qw-opt-card.sel[data-opt="speed"]');
    var turnaroundLabel = '';
    var expressName = '';
    var expressMeta = '';
    var expressPriceLabel = '';
    var expressPrice = 0;
    if (speedCard) {
      expressPrice = parseFloat(speedCard.dataset.add || 0) || 0;
      if (expressPrice > 0) {
        var speedSection = speedCard.closest('.qw-opt-section');
        if (speedSection) turnaroundLabel = qwText(speedSection.querySelector('.qw-opt-label'));
        expressName = qwText(speedCard.querySelector('.qw-opt-name'));
        expressMeta = qwText(speedCard.querySelector('.qw-opt-meta'));
        expressPriceLabel = qwText(speedCard.querySelector('.qw-opt-price'));
      }
    }
    var diagnostic = S.route === 'diagnostic';
    return {
      screenTitle: qwText(document.getElementById('qw-s4t')),
      badge: qwText(document.querySelector('#qwResCard .qw-res-badge')),
      heading: qwText(headingEl),
      paragraphs: paragraphs,
      postcode: currentPostcodeValue(),
      postcodeLabel: 'Postcode area',
      noticeTitle: noticeTitle,
      noticeDetail: noticeDetail,
      serviceLabel: serviceLabel,
      serviceKind: selectedServiceKind() || '',
      serviceName: serviceName,
      serviceMeta: serviceMeta,
      servicePriceLabel: servicePriceLabel,
      benchDays: repairBenchDays(S.device, { diagnostic: diagnostic }),
      collectionLabel: collectionLabel,
      collectionDow: collectionDow,
      collectionDay: collectionDay,
      collectionMon: collectionMon,
      collectionWindowLabel: collectionWindowLabel,
      collectionWindowDetail: collectionWindowDetail,
      journey: journey,
      etaLabel: etaLabel,
      etaDate: etaDate,
      etaNote: etaNote,
      trust: trust,
      priceLabel: priceLabel,
      allIn: allIn,
      colorLabel: colorLabel,
      deviceColor: colorBtn ? (colorBtn.getAttribute('data-color') || '') : '',
      turnaroundLabel: turnaroundLabel,
      expressName: expressName,
      expressMeta: expressMeta,
      expressPriceLabel: expressPriceLabel,
      expressPrice: expressPrice,
      urgent: qwText(document.querySelector('.qw-urgent'))
    };
  }

    function wireEmailQuote(container, productTitle, price, route, productHandle) {
    var btn = container.querySelector('#qwEmailQuote');
    if (!btn) return;

    var _emailQuoteClicked = false;
    btn.onclick = function() {
      if (!_emailQuoteClicked) {
        _emailQuoteClicked = true;
        if (window.posthog) {
          posthog.capture('email_quote_clicked', buildWizardTrackPayload({
            product_title: productTitle,
            price: price,
            route: route
          }));
        }
      }
      var panel = document.getElementById('qwEmailPanel');
      if (panel) {
        panel.classList.toggle('show');
        if (panel.classList.contains('show')) {
          trackWizardFormStart('quote_wizard_email_quote', {
            form_context: 'email_quote'
          });
          var inp = panel.querySelector('.qw-eq-input');
          if (inp) inp.focus();
        }
        return;
      }

      var cust = window.WIZARD_CUSTOMER || {};
      var html = '<div class="qw-eq-panel show" id="qwEmailPanel">' +
        '<div class="qw-eq-fields">' +
          '<div class="qw-eq-field">' +
            '<label class="qw-eq-label" for="qwEqName">Name</label>' +
            '<input type="text" class="qw-eq-input" placeholder="John Smith" id="qwEqName" required value="' + esc(cust.name || '') + '">' +
          '</div>' +
          '<div class="qw-eq-field">' +
            '<label class="qw-eq-label" for="qwEqEmail">Email</label>' +
            '<input type="email" class="qw-eq-input" placeholder="you@example.com" id="qwEqEmail" required value="' + esc(cust.email || '') + '">' +
          '</div>' +
        '</div>' +
        '<button class="qw-eq-send" id="qwEqSend"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5"/></svg>Send quote</button>' +
        '<div class="qw-eq-ok" id="qwEqOk" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>Sent! Check your inbox.</div>' +
        '<div class="qw-eq-err" id="qwEqErr" hidden></div>' +
      '</div>';

      btn.insertAdjacentHTML('afterend', html);
      trackWizardFormStart('quote_wizard_email_quote', {
        form_context: 'email_quote'
      });
      document.getElementById('qwEqName').focus();

      document.getElementById('qwEqSend').onclick = function() {
        var name = document.getElementById('qwEqName').value.trim();
        if (!name || name.length < 2) {
          document.getElementById('qwEqErr').textContent = 'Please enter your name.';
          var errEl = document.getElementById('qwEqErr'); if (errEl) { errEl.hidden = false; errEl.style.display = 'block'; }
          return;
        }
        var email = document.getElementById('qwEqEmail').value.trim();
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          document.getElementById('qwEqErr').textContent = 'Please enter a valid email address.';
          var errEl = document.getElementById('qwEqErr'); if (errEl) { errEl.hidden = false; errEl.style.display = 'block'; }
          return;
        }

var errHide = document.getElementById('qwEqErr'); if (errHide) { errHide.hidden = true; errHide.style.display = 'none'; }
        var sendBtn = document.getElementById('qwEqSend');
        sendBtn.disabled = true;
        sendBtn.textContent = 'Sending…';
 
        /* Read base price from resolution card */
        var resCard = document.getElementById('qwResCard');
        var basePrice = resCard ? parseFloat(resCard.dataset.base || 0) : 0;
        var snap = readQuoteSnapshot();

        /* Read service price add-on. The label on the card (Free pack, Included) is what the email shows. */
        var svcCard = document.querySelector('.qw-opt-card.sel[data-opt="svc"]');
        var serviceName = snap.serviceName || '';
        var servicePrice = 0;
        if (svcCard) servicePrice = parseFloat(svcCard.dataset.add || 0) || 0;
        if (!snap.servicePriceLabel && !servicePrice) servicePrice = null;

        /* Read diagnostic estimate rows */
        var estimates = [];
        document.querySelectorAll('.qw-estimate-row').forEach(function(row) {
          var spans = row.querySelectorAll('span');
          if (spans.length >= 2) {
            estimates.push({
              label: spans[0].textContent.trim(),
              value: spans[1].textContent.trim()
            });
          }
        });

        /* Visible all-in price. qwPriceBig is the figure on the card. */
        var totalEl = document.getElementById('qwPriceTotal');
        var totalPrice = snap.allIn || (totalEl ? totalEl.textContent.trim() : gbp.format(basePrice));

        function qwJson(list) {
          return list && list.length ? JSON.stringify(list) : null;
        }

        var payload = {
            source: 'quote-wizard-email-quote',
            name: name,
            email: email,
            deviceType: DN[S.device] || S.device,
            deviceModel: S.model || '',
            faultArea: S.fault || '',
            issue: S.issue || '',
            repairTitle: snap.heading || productTitle || '',
            route: route || 'repair',
            basePrice: basePrice,
            expressName: snap.expressName || null,
            expressMeta: snap.expressMeta || null,
            expressPrice: snap.expressPrice || 0,
            expressPriceLabel: snap.expressPriceLabel || null,
            serviceName: serviceName,
            serviceKind: snap.serviceKind || null,
            serviceMeta: snap.serviceMeta || null,
            servicePrice: servicePrice,
            servicePriceLabel: snap.servicePriceLabel || null,
            serviceLabel: snap.serviceLabel || null,
            benchDays: snap.benchDays || null,
            totalPrice: totalPrice,
            estimates: estimates.length > 0 ? JSON.stringify(estimates) : null,
            warranty: CFG.warrantyLabel || '2-year warranty',
            parts: partsClaimLabel(S.device, S.model),
            productUrl: productHandle ? 'https://www.icorrect.co.uk/products/' + productHandle : null,
            deviceColor: snap.deviceColor || null,
            colorLabel: snap.colorLabel || null,
            screenTitle: snap.screenTitle || null,
            badge: snap.badge || null,
            paragraphs: qwJson(snap.paragraphs),
            postcode: snap.postcode || null,
            postcodeLabel: snap.postcodeLabel || null,
            noticeTitle: snap.noticeTitle || null,
            noticeDetail: snap.noticeDetail || null,
            collectionLabel: snap.collectionLabel || null,
            collectionDow: snap.collectionDow || null,
            collectionDay: snap.collectionDay || null,
            collectionMon: snap.collectionMon || null,
            collectionWindowLabel: snap.collectionWindowLabel || null,
            collectionWindowDetail: snap.collectionWindowDetail || null,
            journey: qwJson(snap.journey),
            etaLabel: snap.etaLabel || null,
            etaDate: snap.etaDate || null,
            etaNote: snap.etaNote || null,
            trust: qwJson(snap.trust),
            priceLabel: snap.priceLabel || null,
            turnaroundLabel: snap.turnaroundLabel || null,
            urgent: snap.urgent || null,
            url: window.location.href,
            timestamp: new Date().toISOString()
        };
        try {
          var eqPhId = window.icorrectPostHog && typeof window.icorrectPostHog.getDistinctId === 'function'
            ? window.icorrectPostHog.getDistinctId()
            : (window.posthog && typeof window.posthog.get_distinct_id === 'function' ? String(window.posthog.get_distinct_id() || '') : '');
          if (eqPhId) payload.posthog_distinct_id = eqPhId;
        } catch (phErr) {}
 
        function showEmailSuccess() {
          var panel = document.getElementById('qwEmailPanel');
          panel.querySelector('.qw-eq-fields').style.display = 'none';
          sendBtn.style.display = 'none';
          var okEl = document.getElementById('qwEqOk'); if (okEl) { okEl.hidden = false; okEl.style.display = 'flex'; }
          _resolutionConverted = true;
          trackWizardSubmit('email_quote', {
            route: route || null,
            value: getWizardTotalValue(),
            currency: 'GBP'
          });
          trackWizardFormSubmit('quote_wizard_email_quote', {
            form_context: 'email_quote',
            route: route || null,
            value: getWizardTotalValue(),
            currency: 'GBP'
          });
          if (window.posthog) posthog.capture('wizard_conversion', buildWizardTrackPayload({ action: 'email_quote' }));
        }
 
        postQuoteWizardWebhook(payload).then(function(data) {
          if (!data || data.quoteEmailed !== true) {
            sendBtn.disabled = false; sendBtn.textContent = 'Send quote';
            document.getElementById('qwEqErr').textContent = 'We could not email that quote. Please try again.';
            var errEl = document.getElementById('qwEqErr'); if (errEl) { errEl.hidden = false; errEl.style.display = 'block'; }
            return;
          }
          showEmailSuccess();
          try {
            if (typeof fireQuoteEmailRequested === 'function') {
              fireQuoteEmailRequested({
                contact_name: name,
                contact_email: email
              });
            }
          } catch (e) {}
          /* Identify AFTER fireQuoteEmailRequested so quote_events.session_id
             keeps the original anonymous distinct_id that matches quote_shown;
             PostHog then merges the anonymous session history onto this email. */
          try {
            if (window.icorrectPostHog && typeof window.icorrectPostHog.identifyEnquiry === 'function') {
              window.icorrectPostHog.identifyEnquiry(email, name);
            } else if (window.posthog && typeof window.posthog.identify === 'function' && email) {
              var normEqEmail = String(email).trim().toLowerCase();
              window.posthog.identify(normEqEmail, name ? { email: normEqEmail, name: name } : { email: normEqEmail });
            }
          } catch (phIdErr) {}
        }).catch(function() {
          sendBtn.disabled = false; sendBtn.textContent = 'Send quote';
          document.getElementById('qwEqErr').textContent = 'Something went wrong. Please try again.';
          var errEl = document.getElementById('qwEqErr'); if (errEl) { errEl.hidden = false; errEl.style.display = 'block'; }
        });
      };
    };
  }

  /* =============================================
     [5.1] STICKY CTA ON MOBILE
     ============================================= */
  var _stickyObserver = null;
  function setupStickyCTA(price) {
    var sticky = document.getElementById('qw-sticky-cta');
    if (!sticky) return;
    sticky.innerHTML = '<div class="qw-sticky-copy"><span class="qw-sticky-price">' + price + '</span><div class="qw-sticky-note" id="qwStickyNote"></div></div><button class="qw-sticky-book">Continue<b class="qw-sticky-long"> to checkout</b></button>';
    paintStickyNote();
    var wide = window.matchMedia('(min-width: 720px)').matches;
    var book = document.getElementById('qwBookBtn');
    sticky.querySelector('button').onclick = function() {
      var svc = document.getElementById('qwService');
      /* Desktop: straight to checkout once the whole service panel has been on screen, so dates are never skipped. */
      if (wide && book && svc && svc.getBoundingClientRect().bottom <= window.innerHeight - sticky.offsetHeight) { book.click(); return; }
      if (wide) { scrollToEl(document.querySelector('#qwResCard .qw-side'), 0, 'center'); return; }
      /* Mobile walks down the card: service first, then the checkout button. */
      if (svc && svc.getBoundingClientRect().top > window.innerHeight * 0.5) scrollToEl(svc, 0, 'start');
      else scrollToEl(book, 0, 'center');
    };

    var cta = document.querySelector('.qw-res-cta');
    if (!cta || !('IntersectionObserver' in window)) return;
    if (_stickyObserver) _stickyObserver.disconnect();
    if (wide && book) {
      /* Shows while the quote is on screen and its checkout button is still below the fold. */
      var card = document.getElementById('qwResCard');
      _stickyObserver = new IntersectionObserver(function() {
        sticky.classList.toggle('show', book.getBoundingClientRect().bottom > window.innerHeight && card.getBoundingClientRect().top < window.innerHeight * 0.75);
      }, { threshold: [0, 0.1, 0.2, 0.3, 1] });
      _stickyObserver.observe(card);
      _stickyObserver.observe(book);
      return;
    }
    _stickyObserver = new IntersectionObserver(function(entries) {
      entries.forEach(function(entry) {
        sticky.classList.toggle('show', !entry.isIntersecting);
      });
    }, { threshold: 0 });
    _stickyObserver.observe(cta);
  }

  /* Desktop bar: the collection or visit note, else the return date, so nothing above the button is missed. */
  function paintStickyNote() {
    var el = document.getElementById('qwStickyNote');
    if (!el) return;
    var note = document.getElementById('qwCollectionNotice');
    var eta = document.querySelector('#qwJourney .qw-journey-eta:not(.qw-journey-eta--pending)');
    var when = eta ? [qwText(eta.querySelector('.qw-journey-eta-label')), qwText(eta.querySelector('.qw-journey-eta-date'))].filter(Boolean).join(' ') : '';
    el.textContent = !_postcodeResolved ? 'Choose how it gets to us'
      : selectedServiceKind() === 'workshop' && !_collectionSlot.part ? 'Pick an appointment time'
      : note && !note.hidden ? qwText(note.querySelector('.qw-collect-copy')).replace(/\.(?=\S)/, '. ') : when;
  }

  function destroyStickyCTA() {
    if (_stickyObserver) { _stickyObserver.disconnect(); _stickyObserver = null; }
    var sticky = document.getElementById('qw-sticky-cta');
    if (sticky) { sticky.classList.remove('show'); sticky.innerHTML = ''; }
  }

  /* =============================================
     RESET
     ============================================= */
  function reset() {
    S.device = null; S.model = null; S.modelGroup = null; S.fault = null; S.issue = null; S.step = 1; S.collectionHandle = null; S.route = null; S.repairType = null; _repairsMap = {};
    _courierQuote = null;
    _postcodeResolved = false;
    _quoteShownCaptured = false;
    _collectionSlot = { date: null, part: null };
    window.__icorrectQuote = {};
    _collectionProducts = [];
    _trackedSteps = {};
    clearResolutionState();
    document.querySelectorAll('.qw-dev').forEach(function(c) { c.classList.remove('sel'); });
    hideResolutionPanel();
    var tC = document.getElementById('qw-tC');
    if (tC) { tC.hidden = false; tC.innerHTML = ''; }
    destroyStickyCTA();
    go(1);
  }

  /* =============================================
     BACK BUTTONS
     ============================================= */
  var b2 = document.getElementById('qw-back2');
  if (b2) b2.onclick = function() {
    if (S.modelGroup && (MODELS[S.device] || []).length > 1) {
      renderModelGroups(S.device);
      return;
    }
    S.modelGroup = null;
    go(1);
  };
  var b3 = document.getElementById('qw-back3'); if (b3) b3.onclick = function() { go(2); };
  var b4 = document.getElementById('qw-back4');
  if (b4) b4.onclick = function() {
    if (_liquidGate === 'notice' && _liquidIssue) {
      showLiquidUsableQuestion(_liquidIssue);
      return;
    }
    /* One-tap fault: nothing between the fault tiles and the price. */
    if (_directPick) {
      clearResolutionState();
      S.issue = null; S.route = null; S.repairType = null;
      syncIcorrectQuote();
      delete _trackedSteps.resolution;
      destroyStickyCTA();
      hideResolutionPanel();
      go(3);
      focusWizardStep(3);
      return;
    }
    /* From pricing/service screen → back to issue list (same step shell). */
    if (resolutionScreenOpen() && S.fault && S.fault !== 'Other') {
      clearResolutionState();
      S.issue = null; S.route = null; S.repairType = null;
      syncIcorrectQuote();
      delete _trackedSteps.resolution;
      destroyStickyCTA();
      renderIssues(S.device, S.fault);
      /* If pricing scrolled the chrome away above the viewport, ease back.
         Do not pull the page down when the wizard is simply below the fold. */
      requestAnimationFrame(function() {
        var anchor = document.querySelector('.qw-prog') || document.querySelector('.qw-wizard');
        if (!anchor) return;
        var rect = anchor.getBoundingClientRect();
        if (rect.bottom < 72) scrollToEl(anchor, 80, 'start');
      });
      return;
    }
    go(3);
  };

  /* =============================================
     PRE-FILL SYSTEM
     ============================================= */
  function normalizeModelKey(str) {
    return String(str || '').toLowerCase()
      .replace(/[""\'\'′]/g, '')
      .replace(/&/g, 'and')
      .replace(/inch(?:es)?/g, '')
      .replace(/[^a-z0-9]+/g, '');
  }

  function eachWizardModel(cb) {
    var devices = ['macbook', 'iphone', 'ipad', 'watch'];
    for (var d = 0; d < devices.length; d++) {
      var groups = MODELS[devices[d]] || [];
      for (var g = 0; g < groups.length; g++) {
        var models = groups[g].models || [];
        for (var m = 0; m < models.length; m++) {
          if (cb(devices[d], groups[g], models[m]) === false) return;
        }
      }
    }
  }

  function findModelByCollection(handle) {
    if (!handle) return null;
    var want = String(handle).toLowerCase();
    var exact = null;
    var fuzzy = [];
    eachWizardModel(function(device, group, model) {
      var ch = String(model.collectionHandle || '').toLowerCase();
      if (!ch) return;
      if (ch === want) { exact = { device: device, model: model, group: group }; return false; }
      /* Hub handles like macbook-pro-16 match many models — only fuzzy-pick when unique. */
      if (ch.indexOf(want) !== -1 || want.indexOf(ch) !== -1) {
        fuzzy.push({ device: device, model: model, group: group });
      }
    });
    if (exact) return exact;
    return fuzzy.length === 1 ? fuzzy[0] : null;
  }

  function findModelByName(name) {
    if (!name) return null;
    var want = normalizeModelKey(name);
    if (!want) return null;
    var exact = null;
    var contained = null; /* page/title contains the model name — prefer longest */
    var weak = null;      /* model name contains the query — last resort */
    eachWizardModel(function(device, group, model) {
      var key = normalizeModelKey(model.name);
      if (!key) return;
      if (key === want) { exact = { device: device, model: model, group: group }; return false; }
      if (want.indexOf(key) !== -1) {
        if (!contained || key.length > normalizeModelKey(contained.model.name).length) {
          contained = { device: device, model: model, group: group };
        }
        return;
      }
      if (!weak && key.indexOf(want) !== -1) {
        weak = { device: device, model: model, group: group };
      }
    });
    return exact || contained || weak;
  }

  function contextHaystack(ctx) {
    ctx = ctx || {};
    var parts = [
      ctx.productHandle,
      ctx.productTitle,
      ctx.collectionHandle,
      ctx.collectionTitle
    ];
    var tags = ctx.productTags || [];
    for (var i = 0; i < tags.length; i++) parts.push(tags[i]);
    var cols = [].concat(ctx.modelCollections || [], ctx.allCollections || []);
    for (var c = 0; c < cols.length; c++) parts.push(cols[c]);
    return parts.filter(Boolean).join(' ').toLowerCase();
  }

  /* Infer MacBook/iPhone series group from page copy (e.g. 16-inch, iPhone 12). */
  function findModelGroupFromContext(device, ctx) {
    var groups = MODELS[device] || [];
    if (!groups.length) return null;
    if (groups.length === 1) return groups[0];
    var hay = contextHaystack(ctx);
    if (!hay) return null;
    var best = null;
    var bestScore = 0;
    for (var i = 0; i < groups.length; i++) {
      var g = groups[i];
      var label = String(g.group || '');
      var score = 0;
      var normLabel = normalizeModelKey(label);
      if (normLabel && normalizeModelKey(hay).indexOf(normLabel) !== -1) score += 8;
      var inch = label.match(/(\d{2})\s*["”]|(\d{2})\s*-?\s*inch/i);
      if (inch) {
        var n = inch[1] || inch[2];
        if (new RegExp('(?:^|[^0-9])' + n + '(?:\\s|-)?(?:inch|in\\b|["”])').test(hay) || hay.indexOf(n + '-inch') !== -1 || hay.indexOf('pro-' + n) !== -1 || hay.indexOf(n + 'inch') !== -1) {
          score += 10;
        }
      }
      /* iPhone group titles like "iPhone 12" */
      var iphoneGen = label.match(/iphone\s*(\d{1,2})/i);
      if (iphoneGen && new RegExp('iphone[\\s-]*' + iphoneGen[1] + '(?![0-9])').test(hay)) score += 10;
      if (score > bestScore) { bestScore = score; best = g; }
    }
    return bestScore > 0 ? best : null;
  }

  function resolveModelFromContext(ctx, opts) {
    opts = opts || {};
    var cols = [].concat(ctx.modelCollections || []);
    if (ctx.collectionHandle) cols.push(ctx.collectionHandle);
    if (opts.includeAllCollections) cols = cols.concat(ctx.allCollections || []);
    var seen = {};
    var match = null;
    for (var i = 0; i < cols.length; i++) {
      var h = cols[i];
      if (!h || seen[h]) continue;
      seen[h] = true;
      match = findModelByCollection(h);
      if (match) return match;
    }
    if (opts.modelName) {
      match = findModelByName(opts.modelName);
      if (match) return match;
    }
    if (opts.modelSlug) {
      match = findModelByName(String(opts.modelSlug).replace(/-/g, ' '));
      if (match) return match;
    }
    /* Last resort: match page title / handle against wizard model names. */
    match = findModelByName(ctx.productTitle) || findModelByName(ctx.collectionTitle);
    if (match) return match;
    return null;
  }

  function openDeviceModels(device, ctx) {
    S.device = device;
    syncIcorrectQuote();
    renderDevices();
    var group = findModelGroupFromContext(device, ctx || CONTEXT);
    if (group) {
      pickModelGroup(device, group);
    } else {
      renderModels(device);
    }
    go(2);
  }

  function initPrefill() {
    var ctx = CONTEXT;
    _suppressScroll = true; /* Don't scroll during init - page should load from top */

    /* Section setting overrides */
    if (ctx && ctx.prefillDevice) ctx.device = ctx.device || ctx.prefillDevice;
    if (ctx && ctx.prefillFault) ctx.fault = ctx.fault || ctx.prefillFault;

    /* Collection handle → device/fault via data rules (#53 slice 3) */
    if (ctx && ctx.collectionHandle && window.ICorrectWizardPrefill && window.__QW_COLLECTION_PREFILL) {
      var cp = window.ICorrectWizardPrefill.resolveCollectionPrefill(ctx.collectionHandle, window.__QW_COLLECTION_PREFILL);
      if (cp.device && !ctx.device) ctx.device = cp.device;
      if (cp.fault && !ctx.fault) ctx.fault = cp.fault;
    }
    /* Product / title handles also carry device + fault hints (e.g. macbook-pro-16-screen). */
    if (ctx && window.ICorrectWizardPrefill && window.__QW_COLLECTION_PREFILL) {
      var hintHandles = [ctx.productHandle, ctx.productTitle, ctx.collectionTitle].concat(ctx.allCollections || []);
      for (var hi = 0; hi < hintHandles.length; hi++) {
        if (!hintHandles[hi]) continue;
        var hp = window.ICorrectWizardPrefill.resolveCollectionPrefill(hintHandles[hi], window.__QW_COLLECTION_PREFILL);
        if (hp.device && !ctx.device) ctx.device = hp.device;
        if (hp.fault && !ctx.fault) ctx.fault = hp.fault;
      }
    }

    /* CASE 0: Product page — catalogue map reverse lookup lands on service step */
    if (ctx && ctx.productHandle && window.ICorrectWizardPrefill && window.__QW_CATALOGUE) {
      var hit = window.ICorrectWizardPrefill.resolveProductPrefill(window.__QW_CATALOGUE, {
        handle: ctx.productHandle,
        variantId: ctx.productVariantId
      });
      if (hit) {
        S.device = hit.device;
        S.preRepairType = hit.fault;
        S.preFault = faultForRepairType(hit.device, hit.fault);
        S.preVariantId = hit.variantId || null;
        trackWizardEntry('product_catalogue', { productHandle: ctx.productHandle, fault: hit.fault, modelName: hit.modelName || null });
        renderDevices();
        var modelMatch = resolveModelFromContext(ctx, {
          includeAllCollections: true,
          modelName: hit.modelName,
          modelSlug: hit.modelSlug
        });
        if (modelMatch) {
          pickModel(modelMatch.model.name, modelMatch.model.collectionHandle, null).then(function() {
            _suppressScroll = false;
          });
        } else {
          openDeviceModels(hit.device, ctx);
          _suppressScroll = false;
        }
        return;
      }
    }

    /* CASE 1: Product page — pre-fill device + model, derive fault from handle */
    if (ctx && ctx.productHandle) {
      var modelMatch = resolveModelFromContext(ctx, { includeAllCollections: true });
      if (modelMatch) {
        var rt = deriveRepairTypeFromHandle(ctx.productHandle);
        var faultName = rt ? faultForRepairType(modelMatch.device, rt) : null;
        S.device = modelMatch.device;
        trackWizardEntry('product', {
          collectionHandle: modelMatch.model.collectionHandle,
          productHandle: ctx.productHandle
        });
        if (faultName) { S.preFault = faultName; S.preRepairType = rt; }
        renderDevices();
        pickModel(modelMatch.model.name, modelMatch.model.collectionHandle, null).then(function() {
          _suppressScroll = false;
        });
        return;
      }
      /* Product page but can't find exact model — device + best series (e.g. MacBook 16"). */
      if (ctx.device) {
        trackWizardEntry('product', {
          productHandle: ctx.productHandle,
          deviceContextOnly: true
        });
        openDeviceModels(ctx.device, ctx);
        _suppressScroll = false;
        return;
      }
    }

    /* CASE 2: Collection page — pre-fill device + model / series */
    if (ctx && ctx.collectionHandle) {
      var match = resolveModelFromContext(ctx, { includeAllCollections: true });
      if (match) {
        S.device = match.device;
        trackWizardEntry('collection', {
          collectionHandle: ctx.collectionHandle
        });
        renderDevices();
        pickModel(match.model.name, match.model.collectionHandle, null).then(function() {
          _suppressScroll = false;
        });
        return;
      }
      if (ctx.device) {
        trackWizardEntry('collection', {
          collectionHandle: ctx.collectionHandle,
          deviceContextOnly: true
        });
        if (ctx.fault) { S.preFault = faultForRepairType(ctx.device, ctx.fault); S.preRepairType = S.preFault ? ctx.fault : null; }
        openDeviceModels(ctx.device, ctx);
        _suppressScroll = false;
        return;
      }
    }

    /* CASE 3: Device context from metafield */
    if (ctx && ctx.device) {
      trackWizardEntry('device_context', {
        faultPrefill: ctx.fault || null
      });
      if (ctx.fault) { S.preFault = faultForRepairType(ctx.device, ctx.fault); S.preRepairType = S.preFault ? ctx.fault : null; }
      openDeviceModels(ctx.device, ctx);
      _suppressScroll = false;
      return;
    }

    /* CASE 4: No context — start fresh.
       Keep scroll suppressed across go(1)'s rAF pin so homepage load
       doesn't jump down into the quote module below the hero. */
    trackWizardEntry('fresh');
    renderDevices();
    go(1);
    requestAnimationFrame(function() {
      requestAnimationFrame(function() {
        _suppressScroll = false;
      });
    });
  }

  /* =============================================
     BROWSER BACK + [4.9] POSTHOG DROP-OFF
     ============================================= */
  window.addEventListener('popstate', function(e) {
    if (e.state && typeof e.state.step === 'number') {
      S.step = e.state.step;
      S.device = e.state.device || null;
      S.model = e.state.model || null;
      S.fault = e.state.fault || null;
      S.issue = null;
      S.route = null;
      S.repairType = null;
      syncIcorrectQuote();
      clearTrackedStepsAfter(e.state.step);
      document.querySelectorAll('.qw-step').forEach(function(el) { el.classList.remove('on'); });
      var stepEl = document.getElementById('qw-s' + e.state.step);
      if (stepEl) stepEl.classList.add('on');
      updateProg(e.state.step);
      updateCrumb();
    }
  });

  window.addEventListener('beforeunload', function() {
    if (!window.posthog) return;
    if (_resolutionSeen && !_resolutionConverted) {
      posthog.capture('wizard_resolution_abandoned', buildWizardTrackPayload({
        step: S.step,
        duration: Date.now() - _stepStartTime
      }));
      return;
    }
    if (S.step > 1 && !S.issue) {
      posthog.capture('wizard_abandoned', buildWizardTrackPayload({
        step: S.step,
        duration: Date.now() - _stepStartTime
      }));
    }
  });

  /* =============================================
     OPT-IN SERIES PRESELECT (ICO-11 starting price cards)
     A page section can call
     window.ICorrectQuoteWizard.openSeries('macbook', 'MacBook Air 13"', 'screen')
     to open the model step on one series with a repair type preselected.
     Nothing calls it by default, so every other page keeps its flow.
     ============================================= */
  var _qwBooted = false, _pendingSeries = null;
  function openSeriesNow(device, group, repairType) {
    S.model = null; S.collectionHandle = null; S.modelGroup = null;
    S.fault = null; S.issue = null; S.route = null; S.repairType = null;
    _repairsMap = {};
    S.device = device;
    S.preFault = repairType ? faultForRepairType(device, repairType) : null;
    S.preRepairType = S.preFault ? repairType : null;
    syncIcorrectQuote();
    clearTrackedStepsAfter(1);
    renderDevices();
    pickModelGroup(device, group);
    go(2);
    trackWizardEvent('wizard_series_preselect', { device: device, modelGroup: group.group, repairType: S.preRepairType });
  }
  window.ICorrectQuoteWizard = window.ICorrectQuoteWizard || {};
  window.ICorrectQuoteWizard.openSeries = function(device, groupLabel, repairType) {
    var want = String(groupLabel || '').trim().toLowerCase();
    var groups = MODELS[device] || [];
    var group = null;
    for (var i = 0; i < groups.length; i++) {
      if (String(groups[i].group || '').trim().toLowerCase() === want) { group = groups[i]; break; }
    }
    if (!want || !group) return false;
    if (!_qwBooted) { _pendingSeries = [device, group, repairType || null]; return true; }
    openSeriesNow(device, group, repairType || null);
    return true;
  };
  function initPrefillThenPending() {
    initPrefill();
    _qwBooted = true;
    if (_pendingSeries) {
      var p = _pendingSeries; _pendingSeries = null;
      openSeriesNow(p[0], p[1], p[2]);
    }
  }

  /* Preview toggles (scripts/preview/build.mjs) repaint the open quote. */
  window.addEventListener('qw-preview-change', function() {
    if (!previewFlags() || !_resIssue || !resolutionScreenOpen()) return;
    if (!document.getElementById('qwResCard') && !document.getElementById('qwWall')) return;
    _lead = null;
    _loc = { london: null, how: 'collect', area: '', travel: false };
    showResolution(_resIssue);
  });

  /* =============================================
     INIT
     ============================================= */
  wireProgDots();
  function paintHolidayLine() {
    var el = document.getElementById('qwHolidayLine');
    if (!el) return;
    var api = window.ICorrectClosedDates;
    var today = londonWall().date;
    var text = (api && typeof api.holidayLine === 'function') ? (api.holidayLine(today) || '') : '';
    el.textContent = text;
    el.hidden = !text;
  }

  function bootPrefill() {
    paintHolidayLine();
    var ctx = CONTEXT || {};
    var needsCatalogue = !!(ctx.productHandle || ctx.collectionHandle || ctx.device);
    if (needsCatalogue) {
      ensureCourierAssets().then(function() {
        initPrefillThenPending();
      }).catch(function() {
        initPrefillThenPending();
      });
      return;
    }
    /* Homepage / no context: paint step 1 immediately; fetch bands+map in the background. */
    initPrefillThenPending();
    ensureCourierAssets().catch(function(){});
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootPrefill);
  } else {
    bootPrefill();
  }

})();
