/* ICO-214 Simplified Quote Wizard Interactive Prototype
 * Standalone preview only. Does not modify or call live Shopify endpoints.
 */
(function () {
  'use strict';

  /* ---------------- Simulated London Reference Date (Wed 2 Dec 2026) ---------------- */
  const BASE_YEAR = 2026;
  const BASE_MONTH = 11; // 0-indexed: 11 = December
  const BASE_DAY = 2;    // Wednesday 2 Dec 2026

  function makeBaseDate() {
    return new Date(BASE_YEAR, BASE_MONTH, BASE_DAY, 10, 30, 0, 0);
  }

  function addWorkingDays(startDate, workingDays) {
    const d = new Date(startDate.getTime());
    let remaining = workingDays;
    while (remaining > 0) {
      d.setDate(d.getDate() + 1);
      const day = d.getDay();
      if (day !== 0 && day !== 6) {
        remaining -= 1;
      }
    }
    return d;
  }

  function formatShortDate(date) {
    return date.toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
  }

  /* ---------------- Authentic iCorrect Catalogue Subset ---------------- */
  const DEVICES = [
    { id: 'macbook', label: 'MacBook' },
    { id: 'iphone', label: 'iPhone' },
    { id: 'ipad', label: 'iPad' },
    { id: 'watch', label: 'Apple Watch' },
  ];

  const MODELS = {
    macbook: [
      /* Air 13" */
      {
        id: 'mba-13-m4',
        group: 'Air 13"',
        groupHint: 'Thin and light 13-inch',
        chipYear: 'M4 (2025)',
        aNumbers: ['A3240'],
        fullName: 'MacBook Air 13" M4 (2025)',
        prices: { screen: 479, battery: 299, keyboard: 279, trackpad: 249, port: 199, diagnostic: 49 },
      },
      {
        id: 'mba-13-m3',
        group: 'Air 13"',
        groupHint: 'Thin and light 13-inch',
        chipYear: 'M3 (2024)',
        aNumbers: ['A3113'],
        fullName: 'MacBook Air 13" M3 (2024)',
        prices: { screen: 429, battery: 279, keyboard: 279, trackpad: 249, port: 199, diagnostic: 49 },
      },
      {
        id: 'mba-13-m2',
        group: 'Air 13"',
        groupHint: 'Thin and light 13-inch',
        chipYear: 'M2 (2022)',
        aNumbers: ['A2681'],
        fullName: 'MacBook Air 13" M2 (2022)',
        prices: { screen: 399, battery: 279, keyboard: 279, trackpad: 249, port: 199, diagnostic: 49 },
      },
      {
        id: 'mba-13-m1',
        group: 'Air 13"',
        groupHint: 'Thin and light 13-inch',
        chipYear: 'M1 (2020)',
        aNumbers: ['A2337'],
        fullName: 'MacBook Air 13" M1 (2020)',
        prices: { screen: 339, battery: 229, keyboard: 279, trackpad: 249, port: 149, diagnostic: 49 },
      },
      {
        id: 'mba-13-intel',
        group: 'Air 13"',
        groupHint: 'Thin and light 13-inch',
        chipYear: 'Intel (2018-2020)',
        aNumbers: ['A2179', 'A1932'],
        fullName: 'MacBook Air 13" Intel (2018-2020)',
        prices: { screen: 299, battery: 229, keyboard: 279, trackpad: 249, port: 149, diagnostic: 49 },
      },

      /* Air 15" */
      {
        id: 'mba-15-m4',
        group: 'Air 15"',
        groupHint: 'Larger Liquid Retina 15-inch',
        chipYear: 'M4 (2025)',
        aNumbers: ['A3241'],
        fullName: 'MacBook Air 15" M4 (2025)',
        prices: { screen: 519, battery: 299, keyboard: 279, trackpad: 249, port: 199, diagnostic: 49 },
      },
      {
        id: 'mba-15-m3',
        group: 'Air 15"',
        groupHint: 'Larger Liquid Retina 15-inch',
        chipYear: 'M3 (2024)',
        aNumbers: ['A3114'],
        fullName: 'MacBook Air 15" M3 (2024)',
        prices: { screen: 469, battery: 279, keyboard: 279, trackpad: 249, port: 199, diagnostic: 49 },
      },
      {
        id: 'mba-15-m2',
        group: 'Air 15"',
        groupHint: 'Larger Liquid Retina 15-inch',
        chipYear: 'M2 (2023)',
        aNumbers: ['A2941'],
        fullName: 'MacBook Air 15" M2 (2023)',
        prices: { screen: 449, battery: 279, keyboard: 279, trackpad: 249, port: 199, diagnostic: 49 },
      },

      /* Pro 13" */
      {
        id: 'mbp-13-m2',
        group: 'Pro 13"',
        groupHint: 'Compact Touch Bar 13-inch',
        chipYear: 'M2 (2022)',
        aNumbers: ['A2338'],
        fullName: 'MacBook Pro 13" M2 (2022)',
        prices: { screen: 429, battery: 249, keyboard: 279, trackpad: 249, port: 159, diagnostic: 49 },
      },
      {
        id: 'mbp-13-m1',
        group: 'Pro 13"',
        groupHint: 'Compact Touch Bar 13-inch',
        chipYear: 'M1 (2020)',
        aNumbers: ['A2338'],
        fullName: 'MacBook Pro 13" M1 (2020)',
        prices: { screen: 399, battery: 249, keyboard: 279, trackpad: 249, port: 159, diagnostic: 49 },
      },
      {
        id: 'mbp-13-intel',
        group: 'Pro 13"',
        groupHint: 'Compact Touch Bar 13-inch',
        chipYear: 'Intel (2018-2020)',
        aNumbers: ['A2251', 'A2289', 'A2159', 'A1989'],
        fullName: 'MacBook Pro 13" Intel (2018-2020)',
        prices: { screen: 329, battery: 249, keyboard: 279, trackpad: 249, port: 149, diagnostic: 49 },
      },

      /* Pro 14" */
      {
        id: 'mbp-14-m4',
        group: 'Pro 14"',
        groupHint: 'Liquid Retina XDR 14-inch',
        chipYear: 'M4 / Pro / Max (2024)',
        aNumbers: ['A3112', 'A3185', 'A3401'],
        fullName: 'MacBook Pro 14" M4 (2024)',
        prices: { screen: 649, battery: 299, keyboard: 279, trackpad: 249, port: 199, diagnostic: 49 },
      },
      {
        id: 'mbp-14-m3',
        group: 'Pro 14"',
        groupHint: 'Liquid Retina XDR 14-inch',
        chipYear: 'M3 / Pro / Max (2023)',
        aNumbers: ['A2918', 'A2992'],
        fullName: 'MacBook Pro 14" M3 (2023)',
        prices: { screen: 599, battery: 279, keyboard: 279, trackpad: 249, port: 199, diagnostic: 49 },
      },
      {
        id: 'mbp-14-m2',
        group: 'Pro 14"',
        groupHint: 'Liquid Retina XDR 14-inch',
        chipYear: 'M2 Pro / Max (2023)',
        aNumbers: ['A2779'],
        fullName: 'MacBook Pro 14" M2 Pro / Max (2023)',
        prices: { screen: 599, battery: 279, keyboard: 279, trackpad: 249, port: 199, diagnostic: 49 },
      },
      {
        id: 'mbp-14-m1',
        group: 'Pro 14"',
        groupHint: 'Liquid Retina XDR 14-inch',
        chipYear: 'M1 Pro / Max (2021)',
        aNumbers: ['A2442'],
        fullName: 'MacBook Pro 14" M1 Pro / Max (2021)',
        prices: { screen: 549, battery: 279, keyboard: 279, trackpad: 249, port: 199, diagnostic: 49 },
      },

      /* Pro 16" */
      {
        id: 'mbp-16-m4',
        group: 'Pro 16"',
        groupHint: 'Liquid Retina XDR 16-inch',
        chipYear: 'M4 Pro / Max (2024)',
        aNumbers: ['A3186', 'A3403'],
        fullName: 'MacBook Pro 16" M4 Pro / Max (2024)',
        prices: { screen: 799, battery: 299, keyboard: 279, trackpad: 249, port: 199, diagnostic: 49 },
      },
      {
        id: 'mbp-16-m3',
        group: 'Pro 16"',
        groupHint: 'Liquid Retina XDR 16-inch',
        chipYear: 'M3 Pro / Max (2023)',
        aNumbers: ['A2991'],
        fullName: 'MacBook Pro 16" M3 Pro / Max (2023)',
        prices: { screen: 699, battery: 279, keyboard: 279, trackpad: 249, port: 199, diagnostic: 49 },
      },
      {
        id: 'mbp-16-m2',
        group: 'Pro 16"',
        groupHint: 'Liquid Retina XDR 16-inch',
        chipYear: 'M2 Pro / Max (2023)',
        aNumbers: ['A2780'],
        fullName: 'MacBook Pro 16" M2 Pro / Max (2023)',
        prices: { screen: 639, battery: 279, keyboard: 279, trackpad: 249, port: 199, diagnostic: 49 },
      },
      {
        id: 'mbp-16-m1',
        group: 'Pro 16"',
        groupHint: 'Liquid Retina XDR 16-inch',
        chipYear: 'M1 Pro / Max (2021)',
        aNumbers: ['A2485'],
        fullName: 'MacBook Pro 16" M1 Pro / Max (2021)',
        prices: { screen: 599, battery: 279, keyboard: 279, trackpad: 249, port: 199, diagnostic: 49 },
      },
      {
        id: 'mbp-16-intel',
        group: 'Pro 16"',
        groupHint: 'Liquid Retina XDR 16-inch',
        chipYear: 'Intel (2019)',
        aNumbers: ['A2141'],
        fullName: 'MacBook Pro 16" Intel (2019)',
        prices: { screen: 649, battery: 299, keyboard: 279, trackpad: 249, port: 149, diagnostic: 49 },
      },
    ],

    iphone: [
      {
        id: 'ip-17-pm',
        group: 'iPhone 17 & Air (2025)',
        groupHint: 'Latest generation',
        chipYear: '17 Pro Max (2025)',
        aNumbers: ['A3296'],
        fullName: 'iPhone 17 Pro Max (2025)',
        prices: { screen: 429, battery: 119, port: 179, rear: 329, diagnostic: 69 },
      },
      {
        id: 'ip-17-pro',
        group: 'iPhone 17 & Air (2025)',
        groupHint: 'Latest generation',
        chipYear: '17 Pro (2025)',
        aNumbers: ['A3293'],
        fullName: 'iPhone 17 Pro (2025)',
        prices: { screen: 399, battery: 119, port: 179, rear: 329, diagnostic: 69 },
      },
      {
        id: 'ip-17',
        group: 'iPhone 17 & Air (2025)',
        groupHint: 'Latest generation',
        chipYear: '17 (2025)',
        aNumbers: ['A3287'],
        fullName: 'iPhone 17 (2025)',
        prices: { screen: 329, battery: 119, port: 179, rear: 329, diagnostic: 69 },
      },
      {
        id: 'ip-16-pm',
        group: 'iPhone 16 Series (2024)',
        groupHint: 'USB-C Titanium & Aluminium',
        chipYear: '16 Pro Max (2024)',
        aNumbers: ['A3296', 'A3084'],
        fullName: 'iPhone 16 Pro Max (2024)',
        prices: { screen: 379, battery: 119, port: 179, rear: 299, diagnostic: 69 },
      },
      {
        id: 'ip-16-pro',
        group: 'iPhone 16 Series (2024)',
        groupHint: 'USB-C Titanium & Aluminium',
        chipYear: '16 Pro (2024)',
        aNumbers: ['A3293', 'A3083'],
        fullName: 'iPhone 16 Pro (2024)',
        prices: { screen: 349, battery: 119, port: 179, rear: 299, diagnostic: 69 },
      },
      {
        id: 'ip-16',
        group: 'iPhone 16 Series (2024)',
        groupHint: 'USB-C Titanium & Aluminium',
        chipYear: '16 (2024)',
        aNumbers: ['A3287', 'A3081'],
        fullName: 'iPhone 16 (2024)',
        prices: { screen: 279, battery: 119, port: 179, rear: 249, diagnostic: 69 },
      },
      {
        id: 'ip-15-pro',
        group: 'iPhone 15 Series (2023)',
        groupHint: 'USB-C',
        chipYear: '15 Pro / Pro Max (2023)',
        aNumbers: ['A3102', 'A3106'],
        fullName: 'iPhone 15 Pro (2023)',
        prices: { screen: 329, battery: 119, port: 149, rear: 279, diagnostic: 69 },
      },
      {
        id: 'ip-15',
        group: 'iPhone 15 Series (2023)',
        groupHint: 'USB-C',
        chipYear: '15 (2023)',
        aNumbers: ['A3090'],
        fullName: 'iPhone 15 (2023)',
        prices: { screen: 269, battery: 119, port: 149, rear: 249, diagnostic: 69 },
      },
      {
        id: 'ip-14-pro',
        group: 'iPhone 14 & 13 (2021-2022)',
        groupHint: 'Lightning',
        chipYear: '14 Pro (2022)',
        aNumbers: ['A2890'],
        fullName: 'iPhone 14 Pro (2022)',
        prices: { screen: 329, battery: 99, port: 149, rear: 249, diagnostic: 69 },
      },
      {
        id: 'ip-14',
        group: 'iPhone 14 & 13 (2021-2022)',
        groupHint: 'Lightning',
        chipYear: '14 / 13 (2021-2022)',
        aNumbers: ['A2882', 'A2633'],
        fullName: 'iPhone 14 / 13 (2021-2022)',
        prices: { screen: 269, battery: 99, port: 149, rear: 229, diagnostic: 69 },
      },
    ],

    ipad: [
      {
        id: 'ipad-pro-13-m4',
        group: 'iPad Pro',
        groupHint: 'Tandem OLED & Liquid Retina',
        chipYear: '13" M4 (2024)',
        aNumbers: ['A2925', 'A2926'],
        fullName: 'iPad Pro 13" M4 (2024)',
        prices: { screen: 549, battery: 279, port: 179, diagnostic: 69 },
      },
      {
        id: 'ipad-pro-11-m4',
        group: 'iPad Pro',
        groupHint: 'Tandem OLED & Liquid Retina',
        chipYear: '11" M4 (2024)',
        aNumbers: ['A2836', 'A2837'],
        fullName: 'iPad Pro 11" M4 (2024)',
        prices: { screen: 449, battery: 279, port: 179, diagnostic: 69 },
      },
      {
        id: 'ipad-pro-11-m2',
        group: 'iPad Pro',
        groupHint: 'Tandem OLED & Liquid Retina',
        chipYear: '11" M2 / M1 (2021-2022)',
        aNumbers: ['A2759', 'A2377'],
        fullName: 'iPad Pro 11" M2 / M1 (2021-2022)',
        prices: { screen: 349, battery: 249, port: 179, diagnostic: 69 },
      },
      {
        id: 'ipad-air-m3',
        group: 'iPad Air',
        groupHint: '11-inch & 13-inch',
        chipYear: 'M3 (2025)',
        aNumbers: ['A3266', 'A3268'],
        fullName: 'iPad Air M3 (2025)',
        prices: { screen: 399, battery: 249, port: 179, diagnostic: 69 },
      },
      {
        id: 'ipad-air-m2',
        group: 'iPad Air',
        groupHint: '11-inch & 13-inch',
        chipYear: 'M2 (2024)',
        aNumbers: ['A2902', 'A2898'],
        fullName: 'iPad Air M2 (2024)',
        prices: { screen: 349, battery: 249, port: 179, diagnostic: 69 },
      },
      {
        id: 'ipad-10-11',
        group: 'iPad & iPad mini',
        groupHint: 'Everyday & compact models',
        chipYear: '10th / 11th Gen (2022-2025)',
        aNumbers: ['A2696', 'A3354'],
        fullName: 'iPad 10th / 11th Gen (2022-2025)',
        prices: { screen: 229, battery: 229, port: 179, diagnostic: 69 },
      },
      {
        id: 'ipad-mini-7',
        group: 'iPad & iPad mini',
        groupHint: 'Everyday & compact models',
        chipYear: 'mini 6 / 7 (2021-2024)',
        aNumbers: ['A2993', 'A2567'],
        fullName: 'iPad mini 6 / 7 (2021-2024)',
        prices: { screen: 299, battery: 229, port: 179, diagnostic: 69 },
      },
    ],

    watch: [
      {
        id: 'aw-ultra-2',
        group: 'Ultra',
        groupHint: '49mm Titanium',
        chipYear: 'Ultra / Ultra 2 (2022-2024)',
        aNumbers: ['A2986', 'A2684'],
        fullName: 'Apple Watch Ultra / Ultra 2',
        prices: { screen: 399, battery: 279, rear: 399, diagnostic: 49 },
      },
      {
        id: 'aw-s10',
        group: 'Series 10 & 9',
        groupHint: '41mm, 42mm, 45mm & 46mm',
        chipYear: 'Series 10 (2024)',
        aNumbers: ['A2997', 'A2999'],
        fullName: 'Apple Watch Series 10 (2024)',
        prices: { screen: 299, battery: 199, rear: 299, diagnostic: 49 },
      },
      {
        id: 'aw-s9',
        group: 'Series 10 & 9',
        groupHint: '41mm, 42mm, 45mm & 46mm',
        chipYear: 'Series 9 / 8 (2022-2023)',
        aNumbers: ['A2978', 'A2770'],
        fullName: 'Apple Watch Series 9 / 8',
        prices: { screen: 249, battery: 199, rear: 249, diagnostic: 49 },
      },
      {
        id: 'aw-se2',
        group: 'SE',
        groupHint: '40mm & 44mm',
        chipYear: 'SE 2nd Gen (2022)',
        aNumbers: ['A2722', 'A2723'],
        fullName: 'Apple Watch SE 2',
        prices: { screen: 219, battery: 199, rear: 219, diagnostic: 49 },
      },
    ],
  };

  function getRepairsForDevice(deviceId) {
    const diagFee = deviceId === 'iphone' || deviceId === 'ipad' ? 69 : 49;
    const base = [
      {
        id: 'screen',
        name: 'Screen Repair',
        desc: 'Cracked glass, lines, dead pixels, flicker, or black display.',
        badge: 'Fixed price',
        isDiagnostic: false,
        priceKey: 'screen',
        guideFrom: deviceId === 'macbook' ? 299 : deviceId === 'iphone' ? 199 : 219,
      },
      {
        id: 'battery',
        name: 'Battery Replacement',
        desc: 'Draining fast, swollen cells, or Service Recommended alert.',
        badge: 'Fixed price',
        isDiagnostic: false,
        priceKey: 'battery',
        guideFrom: deviceId === 'macbook' ? 229 : deviceId === 'iphone' ? 99 : 199,
      },
    ];

    if (deviceId === 'macbook') {
      base.push(
        {
          id: 'keyboard',
          name: 'Keyboard Repair',
          desc: 'Sticky, repeating, or unresponsive keys and backlight faults.',
          badge: 'Fixed price',
          isDiagnostic: false,
          priceKey: 'keyboard',
          guideFrom: 279,
        },
        {
          id: 'trackpad',
          name: 'Trackpad Repair',
          desc: 'No click, erratic cursor movement, or cracked glass surface.',
          badge: 'Fixed price',
          isDiagnostic: false,
          priceKey: 'trackpad',
          guideFrom: 249,
        },
        {
          id: 'port',
          name: 'Charging Port',
          desc: 'Loose USB-C / MagSafe port or intermittent charging.',
          badge: 'Fixed price',
          isDiagnostic: false,
          priceKey: 'port',
          guideFrom: 149,
        }
      );
    } else if (deviceId === 'iphone') {
      base.push(
        {
          id: 'port',
          name: 'Charging Port',
          desc: 'Loose cable fit, slow charging, or accessory not detected.',
          badge: 'Fixed price',
          isDiagnostic: false,
          priceKey: 'port',
          guideFrom: 119,
        },
        {
          id: 'rear',
          name: 'Rear Glass Repair',
          desc: 'Shattered back glass restored with original colour match.',
          badge: 'Fixed price',
          isDiagnostic: false,
          priceKey: 'rear',
          guideFrom: 199,
        }
      );
    } else if (deviceId === 'ipad') {
      base.push({
        id: 'port',
        name: 'Charging Port',
        desc: 'USB-C or Lightning port damaged or failing to charge.',
        badge: 'Fixed price',
        isDiagnostic: false,
        priceKey: 'port',
        guideFrom: 179,
      });
    } else if (deviceId === 'watch') {
      base.push({
        id: 'rear',
        name: 'Heart Rate Sensor / Rear Glass',
        desc: 'Cracked rear sensor dome or charging coil fault.',
        badge: 'Fixed price',
        isDiagnostic: false,
        priceKey: 'rear',
        guideFrom: 219,
      });
    }

    base.push(
      {
        id: 'liquid',
        name: 'Liquid Damage',
        desc: 'Water, coffee, or spill exposure. Full ultrasonic bench inspection.',
        badge: '£' + diagFee + ' diagnostic',
        isDiagnostic: true,
        isLiquid: true,
        priceKey: 'diagnostic',
        boardFrom: deviceId === 'macbook' ? 249 : 199,
      },
      {
        id: 'logic-board',
        name: 'Dead / No Power / Logic Board',
        desc: 'Will not turn on, boot loops, or component-level board fault.',
        badge: '£' + diagFee + ' diagnostic',
        isDiagnostic: true,
        priceKey: 'diagnostic',
        boardFrom: deviceId === 'macbook' ? 249 : 199,
      },
      {
        id: 'data-recovery',
        name: 'Data Recovery',
        desc: 'Priority recovery of photos and files from non-booting devices.',
        badge: '£' + diagFee + ' diagnostic',
        isDiagnostic: true,
        priceKey: 'diagnostic',
        boardFrom: deviceId === 'macbook' ? 249 : 199,
      }
    );

    return base;
  }

  /* ---------------- Application State ---------------- */
  const state = {
    /* Preview Switcher Controls */
    funnel: 'control',    // 'control' | 'option-c'
    clock: '10:30',       // '10:30' (before 12:00 PM) | '13:15' (past 12:00 PM)
    capacity: 2,          // 2 (slots open) | 0 (full today)

    /* Wizard Flow State */
    step: 1,              // 1 (Device/Model), 2 (Repair), 3 (Option C Gate), 4 (Price & Turnaround)
    device: 'macbook',
    formFactorFilter: 'All',
    finderOpen: false,
    finderQuery: '',

    modelId: null,
    repairId: null,
    liquidAckOpen: false,

    /* Option C Gate Data */
    gateUnlocked: false,
    lead: {
      firstName: '',
      mobile: '',
      email: '',
      consent: false,
    },

    /* Step 4 Selections */
    tier: 'standard',     // Modular: 'standard' | 'next-day' | 'same-day'; Diag: 'standard-diag' | 'express-diag'
    postcode: '',
    postcodeError: '',
    fulfilment: '',       // 'courier' | 'dropoff' | 'mail-in'
  };

  /* ---------------- Helpers ---------------- */
  function esc(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function getSelectedModel() {
    const list = MODELS[state.device] || [];
    return list.find((m) => m.id === state.modelId) || null;
  }

  function getSelectedRepair() {
    const list = getRepairsForDevice(state.device);
    return list.find((r) => r.id === state.repairId) || null;
  }

  function shouldRequireGate() {
    if (state.funnel !== 'option-c') return false;
    const repair = getSelectedRepair();
    if (!repair) return false;
    return state.device === 'macbook' || Boolean(repair.isDiagnostic);
  }

  function isPastCutoff() {
    return state.clock === '13:15';
  }

  function classifyPostcode(raw) {
    const clean = (raw || '').trim().toUpperCase().replace(/\s+/g, ' ');
    if (!clean) return { valid: false, zone: null, clean: '' };
    const ukRegex = /^([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})$/;
    const match = clean.match(ukRegex);
    if (!match) return { valid: false, zone: null, clean };
    const formatted = match[1] + ' ' + match[2];
    const outward = match[1];
    const centralB1 = /^(W1|WC1|WC2|EC1|EC2|EC3|EC4|SW1|NW1|SE1|E1|N1)[A-Z]?$/;
    const greaterLondon = /^(W|WC|EC|SW|SE|NW|N|E|TW|KT|SM|CR|BR|DA|RM|IG|EN|HA|UB)\d/;

    if (centralB1.test(outward)) {
      return { valid: true, zone: 'london-b1', label: 'Central London (Zone B1)', clean: formatted };
    }
    if (greaterLondon.test(outward)) {
      return { valid: true, zone: 'london', label: 'Greater London', clean: formatted };
    }
    return { valid: true, zone: 'mail-in', label: 'UK Nationwide Mail-in', clean: formatted };
  }

  function getLondonSchedule() {
    const today = makeBaseDate();
    const pastCutoff = isPastCutoff();
    const slotsLeft = state.capacity;
    const tomorrow = addWorkingDays(today, 1);
    const plus2 = addWorkingDays(today, 2);
    const plus3 = addWorkingDays(today, 3);
    const plus4 = addWorkingDays(today, 4);
    const plus5 = addWorkingDays(today, 5);

    return {
      todayStr: formatShortDate(today),
      tomorrowStr: formatShortDate(tomorrow),
      plus2Str: formatShortDate(plus2),
      plus3Str: formatShortDate(plus3),
      plus4Str: formatShortDate(plus4),
      plus5Str: formatShortDate(plus5),
      pastCutoff,
      slotsLeft,
    };
  }

  function ensureValidTier() {
    const repair = getSelectedRepair();
    if (!repair) return;
    const sched = getLondonSchedule();
    const pcInfo = classifyPostcode(state.postcode);
    const isMailIn = pcInfo.valid && pcInfo.zone === 'mail-in';

    if (repair.isDiagnostic) {
      if (state.tier !== 'standard-diag' && state.tier !== 'express-diag') {
        state.tier = 'standard-diag';
      }
      if (state.tier === 'express-diag' && sched.slotsLeft === 0) {
        state.tier = 'standard-diag';
      }
    } else {
      if (state.tier !== 'standard' && state.tier !== 'next-day' && state.tier !== 'same-day') {
        state.tier = 'standard';
      }
      const sameDayAllowed = !sched.pastCutoff && sched.slotsLeft > 0 && !isMailIn;
      if (state.tier === 'same-day' && !sameDayAllowed) {
        state.tier = isMailIn ? 'standard' : 'next-day';
      }
    }
  }

  function getPricingBreakdown() {
    const model = getSelectedModel();
    const repair = getSelectedRepair();
    if (!model || !repair) return { base: 0, addon: 0, total: 0, tierLabel: '' };

    const base = model.prices[repair.priceKey] || 49;
    let addon = 0;
    let tierLabel = 'Standard (2 working days)';

    if (repair.isDiagnostic) {
      if (state.tier === 'express-diag') {
        addon = 49;
        tierLabel = 'Express Diagnostic';
      } else {
        tierLabel = 'Standard Diagnostic (2 working days)';
      }
    } else {
      if (state.tier === 'next-day') {
        addon = 79;
        tierLabel = 'Next Working Day Express';
      } else if (state.tier === 'same-day') {
        addon = 149;
        tierLabel = 'Same-Day Express (London)';
      }
    }

    return {
      base,
      addon,
      total: base + addon,
      tierLabel,
    };
  }

  /* ---------------- DOM References ---------------- */
  const stageEl = document.getElementById('wizardStage');
  const railEl = document.getElementById('stepRail');
  const liveClockPill = document.getElementById('liveClockPill');
  const modalBackdrop = document.getElementById('previewModal');
  const modalKicker = document.getElementById('modalKicker');
  const modalTitle = document.getElementById('modalTitle');
  const modalBody = document.getElementById('modalBody');
  const modalClose = document.getElementById('modalClose');
  const mobileToggle = document.getElementById('pvMobileToggle');
  const controlsWrap = document.getElementById('pvControlsWrap');

  /* ---------------- Preview Switcher Sync ---------------- */
  function syncSwitcherUI() {
    document.querySelectorAll('.pv-btn').forEach((btn) => {
      const ctrl = btn.getAttribute('data-ctrl');
      const val = btn.getAttribute('data-val');
      let active = false;
      if (ctrl === 'funnel') active = state.funnel === val;
      if (ctrl === 'clock') active = state.clock === val;
      if (ctrl === 'capacity') active = String(state.capacity) === val;
      if (ctrl === 'postcode') active = state.postcode.toUpperCase() === val.toUpperCase();
      btn.classList.toggle('is-active', active);
    });

    if (isPastCutoff()) {
      liveClockPill.textContent = 'London time: 1:15 PM · Past 12:00 PM same-day cutoff';
      liveClockPill.classList.add('is-cutoff');
    } else {
      liveClockPill.textContent = 'London time: 10:30 AM · Same-day open until 12:00 PM';
      liveClockPill.classList.remove('is-cutoff');
    }
  }

  document.querySelectorAll('.pv-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ctrl = btn.getAttribute('data-ctrl');
      const val = btn.getAttribute('data-val');

      if (ctrl === 'funnel') {
        state.funnel = val;
        if (val === 'option-c') {
          state.gateUnlocked = false;
          if (state.step === 4 && shouldRequireGate()) {
            state.step = 3;
          }
        } else if (val === 'control') {
          if (state.step === 3) {
            state.step = 4;
          }
        }
      } else if (ctrl === 'clock') {
        state.clock = val;
        ensureValidTier();
      } else if (ctrl === 'capacity') {
        state.capacity = Number(val);
        ensureValidTier();
      } else if (ctrl === 'postcode') {
        if (state.postcode.toUpperCase() === val.toUpperCase()) {
          state.postcode = '';
          state.fulfilment = '';
        } else {
          state.postcode = val;
          state.postcodeError = '';
          const info = classifyPostcode(val);
          state.fulfilment = info.zone === 'mail-in' ? 'mail-in' : 'courier';
        }
        ensureValidTier();
      }

      render();
    });
  });

  if (mobileToggle && controlsWrap) {
    mobileToggle.addEventListener('click', () => {
      const open = controlsWrap.classList.toggle('is-open');
      mobileToggle.setAttribute('aria-expanded', String(open));
      mobileToggle.textContent = open ? 'Hide' : 'Controls';
    });
  }

  document.getElementById('brandReset').addEventListener('click', (e) => {
    e.preventDefault();
    state.step = 1;
    state.modelId = null;
    state.repairId = null;
    state.liquidAckOpen = false;
    state.gateUnlocked = false;
    state.finderOpen = false;
    state.finderQuery = '';
    render();
  });

  /* ---------------- Modal Helpers ---------------- */
  function openModal(kicker, title, bodyHtml) {
    modalKicker.textContent = kicker;
    modalTitle.textContent = title;
    modalBody.innerHTML = bodyHtml;
    modalBackdrop.hidden = false;
    modalClose.focus();
  }

  function closeModal() {
    modalBackdrop.hidden = true;
  }

  modalClose.addEventListener('click', closeModal);
  modalBackdrop.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modalBackdrop.hidden) closeModal();
  });

  /* ---------------- Step Rail ---------------- */
  function renderStepRail() {
    const model = getSelectedModel();
    const repair = getSelectedRepair();
    const showGateStep = state.funnel === 'option-c';

    const crumbs = [
      {
        num: 1,
        label: model ? model.fullName : 'Device & model',
        done: Boolean(model) && state.step > 1,
        current: state.step === 1,
        canClick: state.step > 1,
        target: 1,
      },
      {
        num: 2,
        label: repair ? repair.name : 'What needs fixing',
        done: Boolean(repair) && state.step > 2,
        current: state.step === 2,
        canClick: Boolean(model) && state.step > 2,
        target: 2,
      },
    ];

    if (showGateStep) {
      crumbs.push({
        num: 3,
        label: state.gateUnlocked ? 'Quote unlocked' : 'Unlock exact price',
        done: state.gateUnlocked && state.step > 3,
        current: state.step === 3,
        canClick: Boolean(model && repair) && state.step > 3 && shouldRequireGate(),
        target: 3,
      });
    }

    crumbs.push({
      num: showGateStep ? 4 : 3,
      label: 'Fixed price & turnaround',
      done: false,
      current: state.step === 4,
      canClick: false,
      target: 4,
    });

    railEl.innerHTML = crumbs
      .map((c) => {
        const cls = ['step-crumb'];
        if (c.current) cls.push('is-current');
        else if (c.done) cls.push('is-done');
        return (
          '<button type="button" class="' + cls.join(' ') + '" data-jump-step="' + c.target + '"' +
          (c.canClick ? '' : ' disabled') + '>' +
          '<span class="step-num">' + c.num + '</span>' +
          '<span>' + esc(c.label) + '</span>' +
          (c.done ? '<span class="step-edit">Change</span>' : '') +
          '</button>'
        );
      })
      .join('');

    railEl.querySelectorAll('[data-jump-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = Number(btn.getAttribute('data-jump-step'));
        if (target < state.step) {
          state.step = target;
          if (target === 1) state.liquidAckOpen = false;
          render();
        }
      });
    });
  }

  /* ---------------- Step 1: Device & Model Picker ---------------- */
  function getFinderMatches(query) {
    const q = (query || '').trim().toLowerCase();
    if (!q) return [];
    const list = MODELS[state.device] || [];
    return list.filter((m) => {
      const inA = m.aNumbers.some((a) => a.toLowerCase().includes(q));
      const inName = m.fullName.toLowerCase().includes(q) || m.chipYear.toLowerCase().includes(q);
      return inA || inName;
    });
  }

  function renderHingeDiagramSvg() {
    if (state.device !== 'macbook') {
      return (
        '<div class="finder-diagram-card">' +
        '<svg class="finder-diagram-svg" viewBox="0 0 280 120" role="img" aria-label="Where to find your Apple model number">' +
        '<rect x="20" y="14" width="240" height="92" rx="14" fill="#fafafa" stroke="#d4d4d4" stroke-width="1.5"/>' +
        '<rect x="76" y="34" width="128" height="52" rx="8" fill="#ffffff" stroke="#38598c" stroke-width="1.5" stroke-dasharray="4 3"/>' +
        '<text x="140" y="57" text-anchor="middle" font-family="Geist Mono, monospace" font-size="11" fill="#38598c" font-weight="600">Settings &gt; General</text>' +
        '<text x="140" y="74" text-anchor="middle" font-family="Geist Mono, monospace" font-size="10.5" fill="#525252">About &gt; Model AXXXX</text>' +
        '</svg>' +
        '<p class="finder-diagram-caption">Open Settings &gt; General &gt; About, then tap Model Number to reveal the A-number.</p>' +
        '</div>'
      );
    }

    return (
      '<div class="finder-diagram-card">' +
      '<svg class="finder-diagram-svg" viewBox="0 0 300 135" role="img" aria-label="MacBook underside hinge showing A-number location">' +
      '<rect x="24" y="16" width="252" height="104" rx="14" fill="#f5f5f5" stroke="#a3a3a3" stroke-width="1.5"/>' +
      '<rect x="76" y="16" width="148" height="11" rx="4" fill="#d4d4d4"/>' +
      '<circle cx="44" cy="36" r="5" fill="#d4d4d4"/>' +
      '<circle cx="256" cy="36" r="5" fill="#d4d4d4"/>' +
      '<circle cx="44" cy="100" r="5" fill="#d4d4d4"/>' +
      '<circle cx="256" cy="100" r="5" fill="#d4d4d4"/>' +
      '<rect x="86" y="35" width="128" height="24" rx="6" fill="#eff4fa" stroke="#38598c" stroke-width="1.5"/>' +
      '<text x="150" y="51" text-anchor="middle" font-family="Geist Mono, monospace" font-size="11.5" fill="#38598c" font-weight="700">Model A2681</text>' +
      '<line x1="150" y1="60" x2="150" y2="80" stroke="#38598c" stroke-width="1.2" stroke-dasharray="3 2"/>' +
      '<text x="150" y="94" text-anchor="middle" font-family="Geist, sans-serif" font-size="10.5" fill="#525252">Laser-etched near the rear hinge</text>' +
      '</svg>' +
      '<p class="finder-diagram-caption">Flip your MacBook over: the A-number is etched in small print near the hinge (or check Apple menu &gt; About This Mac).</p>' +
      '</div>'
    );
  }

  function renderStep1() {
    const models = MODELS[state.device] || [];
    const groups = [];
    const seenGroups = new Set();
    models.forEach((m) => {
      if (!seenGroups.has(m.group)) {
        seenGroups.add(m.group);
        groups.push({ name: m.group, hint: m.groupHint, items: [] });
      }
      groups.find((g) => g.name === m.group).items.push(m);
    });

    if (state.formFactorFilter !== 'All' && !seenGroups.has(state.formFactorFilter)) {
      state.formFactorFilter = 'All';
    }

    const visibleGroups =
      state.formFactorFilter === 'All'
        ? groups
        : groups.filter((g) => g.name === state.formFactorFilter);

    const matches = getFinderMatches(state.finderQuery);
    const matchedIds = new Set(matches.map((m) => m.id));

    const tabsHtml = DEVICES.map(
      (d) =>
        '<button type="button" class="device-tab' +
        (state.device === d.id ? ' is-active' : '') +
        '" data-device="' +
        d.id +
        '" aria-pressed="' +
        (state.device === d.id ? 'true' : 'false') +
        '">' +
        esc(d.label) +
        '</button>'
    ).join('');

    const ffPillsHtml =
      '<button type="button" class="ff-pill' +
      (state.formFactorFilter === 'All' ? ' is-active' : '') +
      '" data-ff="All">All ' +
      esc(DEVICES.find((d) => d.id === state.device).label) +
      's</button>' +
      groups
        .map(
          (g) =>
            '<button type="button" class="ff-pill' +
            (state.formFactorFilter === g.name ? ' is-active' : '') +
            '" data-ff="' +
            esc(g.name) +
            '">' +
            esc(g.name) +
            '</button>'
        )
        .join('');

    let finderResultsHtml = '';
    if (state.finderQuery.trim()) {
      if (matches.length > 0) {
        finderResultsHtml =
          '<div class="finder-results">' +
          matches
            .map(
              (m) =>
                '<button type="button" class="finder-hit" data-select-model="' +
                esc(m.id) +
                '">' +
                '<span class="finder-hit-main">' +
                '<span class="finder-hit-title">' +
                esc(m.group) +
                ' · ' +
                esc(m.chipYear) +
                '</span>' +
                '<span class="finder-hit-code">' +
                esc(m.aNumbers.join(' / ')) +
                '</span>' +
                '</span>' +
                '<span class="finder-hit-go">Select &rarr;</span>' +
                '</button>'
            )
            .join('') +
          '</div>';
      } else {
        finderResultsHtml =
          '<div class="finder-empty">No exact match for "' +
          esc(state.finderQuery.trim()) +
          '". Try an A-number like A2681, A2338, or A3113, or pick by screen size and year below.</div>';
      }
    }

    const finderDrawerHtml = state.finderOpen
      ? '<div class="finder-drawer" id="modelFinderDrawer">' +
        '<div class="finder-grid">' +
        '<div>' +
        '<h3 class="finder-title">Find your model by A-number</h3>' +
        '<p class="finder-copy">Type the 4-digit A-number from the underside hinge (for example A2681 or A2338) to jump straight to your model.</p>' +
        '<div class="finder-input-wrap">' +
        '<input type="search" id="anumberSearch" class="finder-input" autocomplete="off" spellcheck="false" placeholder="Type A-number, e.g. A2681 or A2338" value="' +
        esc(state.finderQuery) +
        '" aria-label="Search by A-number or chip">' +
        '</div>' +
        finderResultsHtml +
        '</div>' +
        renderHingeDiagramSvg() +
        '</div>' +
        '</div>'
      : '';

    const groupsHtml = visibleGroups
      .map(
        (g) =>
          '<div class="model-group">' +
          '<div class="model-group-head">' +
          '<h3 class="model-group-name">' +
          esc(g.name) +
          '</h3>' +
          '<span class="model-group-hint">' +
          esc(g.hint) +
          '</span>' +
          '</div>' +
          '<div class="model-grid">' +
          g.items
            .map((m) => {
              const cls = ['model-card'];
              if (state.modelId === m.id) cls.push('is-selected');
              if (matchedIds.has(m.id)) cls.push('is-matched');
              return (
                '<button type="button" class="' +
                cls.join(' ') +
                '" data-select-model="' +
                esc(m.id) +
                '">' +
                '<span class="model-chip-year">' +
                esc(m.chipYear) +
                '</span>' +
                '<span class="model-anumber">' +
                esc(m.aNumbers.join(' / ')) +
                '</span>' +
                '</button>'
              );
            })
            .join('') +
          '</div>' +
          '</div>'
      )
      .join('');

    stageEl.innerHTML =
      '<div class="card">' +
      '<div class="card-head">' +
      '<div>' +
      '<h2 class="card-title">Step 1: Pick your device and model</h2>' +
      '<p class="card-desc">Sorted by form factor, chip and release year first, with Apple A-numbers underneath.</p>' +
      '</div>' +
      '</div>' +
      '<div class="device-tabs" role="tablist" aria-label="Device type">' +
      tabsHtml +
      '</div>' +
      '<div class="picker-toolbar">' +
      '<div class="form-factor-pills" role="group" aria-label="Filter by form factor">' +
      ffPillsHtml +
      '</div>' +
      '<button type="button" class="unsure-btn" id="toggleFinderBtn" aria-expanded="' +
      (state.finderOpen ? 'true' : 'false') +
      '" aria-controls="modelFinderDrawer">' +
      '<span>Unsure which model you have?</span>' +
      '</button>' +
      '</div>' +
      finderDrawerHtml +
      '<div class="model-groups">' +
      groupsHtml +
      '</div>' +
      '</div>';

    /* Bind Step 1 Events */
    stageEl.querySelectorAll('[data-device]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.device = btn.getAttribute('data-device');
        state.formFactorFilter = 'All';
        state.modelId = null;
        state.repairId = null;
        state.finderQuery = '';
        render();
      });
    });

    stageEl.querySelectorAll('[data-ff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.formFactorFilter = btn.getAttribute('data-ff');
        render();
      });
    });

    const toggleFinderBtn = document.getElementById('toggleFinderBtn');
    toggleFinderBtn.addEventListener('click', () => {
      state.finderOpen = !state.finderOpen;
      render();
      if (state.finderOpen) {
        const input = document.getElementById('anumberSearch');
        if (input) input.focus();
      }
    });

    const searchInput = document.getElementById('anumberSearch');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        const pos = e.target.selectionStart;
        state.finderQuery = e.target.value;
        render();
        const refreshed = document.getElementById('anumberSearch');
        if (refreshed) {
          refreshed.focus();
          if (typeof pos === 'number') {
            refreshed.setSelectionRange(pos, pos);
          }
        }
      });

      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const hits = getFinderMatches(state.finderQuery);
          if (hits.length === 1) {
            e.preventDefault();
            selectModelAndAdvance(hits[0].id);
          }
        }
      });
    }

    stageEl.querySelectorAll('[data-select-model]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectModelAndAdvance(btn.getAttribute('data-select-model'));
      });
    });
  }

  function selectModelAndAdvance(modelId) {
    state.modelId = modelId;
    state.repairId = null;
    state.liquidAckOpen = false;
    state.step = 2;
    render();
  }

  /* ---------------- Step 2: What Needs Fixing? (NO Redundant Symptom Questions) ---------------- */
  function renderStep2() {
    const model = getSelectedModel();
    if (!model) {
      state.step = 1;
      render();
      return;
    }

    const repairs = getRepairsForDevice(state.device);
    const diagFee = state.device === 'iphone' || state.device === 'ipad' ? 69 : 49;

    const cardsHtml = repairs
      .map((r) => {
        const isSelected = state.repairId === r.id;
        return (
          '<button type="button" class="repair-card' +
          (isSelected ? ' is-selected' : '') +
          '" data-select-repair="' +
          esc(r.id) +
          '">' +
          '<span class="repair-card-left">' +
          '<span class="repair-name">' +
          esc(r.name) +
          '</span>' +
          '<span class="repair-desc">' +
          esc(r.desc) +
          '</span>' +
          '</span>' +
          '<span class="repair-badge' +
          (r.isDiagnostic ? ' is-diag' : '') +
          '">' +
          esc(r.badge) +
          '</span>' +
          '</button>'
        );
      })
      .join('');

    const liquidBoxHtml = state.liquidAckOpen
      ? '<div class="liquid-note-box" id="liquidSafetyNote">' +
        '<div class="liquid-note-copy">' +
        '<h3 class="liquid-note-title">Quick safety and backup note for liquid damage</h3>' +
        '<p class="liquid-note-text">Power off your device straight away, unplug the charger, and do not use heat to dry it. If it still powers on, back up essential files before collection. We inspect the logic board under a microscope and email a written repair quote before doing any work.</p>' +
        '</div>' +
        '<button type="button" class="btn-primary btn-inline" id="liquidContinueBtn">Continue to diagnostic options &rarr;</button>' +
        '</div>'
      : '';

    stageEl.innerHTML =
      '<div class="card">' +
      '<div class="card-head">' +
      '<div>' +
      '<h2 class="card-title">Step 2: What needs fixing on your ' +
      esc(model.fullName) +
      '?</h2>' +
      '<p class="card-desc">One tap takes you straight to your quote. No extra symptom questionnaire.</p>' +
      '</div>' +
      '<button type="button" class="back-btn" id="backToStep1">&larr; Change model</button>' +
      '</div>' +
      '<div class="repair-grid">' +
      cardsHtml +
      '</div>' +
      liquidBoxHtml +
      '<p class="reassurance-line">Not 100% sure? Book your repair or a £' +
      diagFee +
      ' diagnostic. If we find liquid or another fault on the bench, we email you a written quote before doing any extra work.</p>' +
      '</div>';

    document.getElementById('backToStep1').addEventListener('click', () => {
      state.step = 1;
      state.liquidAckOpen = false;
      render();
    });

    stageEl.querySelectorAll('[data-select-repair]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const repairId = btn.getAttribute('data-select-repair');
        const chosen = repairs.find((r) => r.id === repairId);
        state.repairId = repairId;

        if (chosen && chosen.isLiquid) {
          state.liquidAckOpen = true;
          render();
          const note = document.getElementById('liquidSafetyNote');
          if (note) note.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          return;
        }

        state.liquidAckOpen = false;
        advanceFromStep2(chosen);
      });
    });

    const liquidContinueBtn = document.getElementById('liquidContinueBtn');
    if (liquidContinueBtn) {
      liquidContinueBtn.addEventListener('click', () => {
        const chosen = getSelectedRepair();
        advanceFromStep2(chosen);
      });
    }
  }

  function advanceFromStep2(repair) {
    if (!repair) return;
    state.tier = repair.isDiagnostic ? 'standard-diag' : 'standard';
    ensureValidTier();

    if (shouldRequireGate() && !state.gateUnlocked) {
      state.step = 3;
    } else {
      state.step = 4;
    }
    render();
  }

  /* ---------------- Step 3: Option C Data Wall ---------------- */
  function renderStep3() {
    const model = getSelectedModel();
    const repair = getSelectedRepair();
    if (!model || !repair) {
      state.step = 1;
      render();
      return;
    }

    if (!shouldRequireGate()) {
      state.step = 4;
      render();
      return;
    }

    const diagFee = model.prices.diagnostic || 49;
    const guideHeadline = repair.isDiagnostic
      ? '£' + diagFee + ' diagnostic · board repairs from £' + (repair.boardFrom || 249)
      : 'From £' + (repair.guideFrom || 299);

    stageEl.innerHTML =
      '<div class="card">' +
      '<div class="gate-wrap">' +
      '<div class="card-head">' +
      '<div>' +
      '<h2 class="card-title">Unlock your exact price and fastest collection slot</h2>' +
      '<p class="card-desc">Instant on-screen price, plus a copy sent to your WhatsApp and email with a 1-click booking link.</p>' +
      '</div>' +
      '<button type="button" class="back-btn" id="backToStep2">&larr; Back</button>' +
      '</div>' +
      '<div class="gate-guide-banner">' +
      '<div class="gate-guide-top">' +
      '<span class="gate-guide-context">' +
      esc(model.fullName) +
      ' · ' +
      esc(repair.name) +
      '</span>' +
      '<span class="gate-guide-price tabular">' +
      esc(guideHeadline) +
      '</span>' +
      '</div>' +
      '<div class="value-stamps">' +
      '<span class="value-stamp"><span class="stamp-dot" aria-hidden="true"></span>Genuine Apple parts</span>' +
      '<span class="value-stamp"><span class="stamp-dot" aria-hidden="true"></span>2-year warranty</span>' +
      '<span class="value-stamp"><span class="stamp-dot" aria-hidden="true"></span>4.8 from 750+ Google reviews</span>' +
      '</div>' +
      '</div>' +
      '<form class="gate-form" id="optionCGateForm" novalidate>' +
      '<div class="field-group">' +
      '<label class="field-label" for="leadFirstName">First Name</label>' +
      '<input class="field-input" id="leadFirstName" name="firstName" type="text" autocomplete="given-name" placeholder="e.g. Alex" value="' +
      esc(state.lead.firstName) +
      '" required>' +
      '<div class="field-error" id="errFirstName"></div>' +
      '</div>' +
      '<div class="field-group">' +
      '<label class="field-label" for="leadMobile">Mobile (WhatsApp)</label>' +
      '<input class="field-input" id="leadMobile" name="mobile" type="tel" autocomplete="tel" placeholder="e.g. 07700 900123" value="' +
      esc(state.lead.mobile) +
      '" required>' +
      '<div class="field-error" id="errMobile"></div>' +
      '</div>' +
      '<div class="field-group">' +
      '<label class="field-label" for="leadEmail">Email</label>' +
      '<input class="field-input" id="leadEmail" name="email" type="email" autocomplete="email" placeholder="e.g. alex@example.co.uk" value="' +
      esc(state.lead.email) +
      '" required>' +
      '<div class="field-error" id="errEmail"></div>' +
      '</div>' +
      '<label class="consent-row" for="leadConsent">' +
      '<input type="checkbox" id="leadConsent" name="consent"' +
      (state.lead.consent ? ' checked' : '') +
      '>' +
      '<span>Optional (UK PECR): I would also like to receive occasional Apple care tips and service updates from iCorrect by email or WhatsApp. You can opt out at any time.</span>' +
      '</label>' +
      '<button type="submit" class="btn-primary">Reveal my exact fixed price &rarr;</button>' +
      '<div class="gate-actions">' +
      '<span class="section-sub">Your exact fixed price appears immediately on the next screen.</span>' +
      '<button type="button" class="ghost-link" id="quickFillLead">Fill demo details</button>' +
      '</div>' +
      '</form>' +
      '</div>' +
      '</div>';

    document.getElementById('backToStep2').addEventListener('click', () => {
      state.step = 2;
      render();
    });

    document.getElementById('quickFillLead').addEventListener('click', () => {
      document.getElementById('leadFirstName').value = 'Sarah';
      document.getElementById('leadMobile').value = '07700 900412';
      document.getElementById('leadEmail').value = 'sarah.clarke@example.co.uk';
      document.getElementById('errFirstName').textContent = '';
      document.getElementById('errMobile').textContent = '';
      document.getElementById('errEmail').textContent = '';
    });

    const form = document.getElementById('optionCGateForm');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const firstName = document.getElementById('leadFirstName').value.trim();
      const mobile = document.getElementById('leadMobile').value.trim();
      const email = document.getElementById('leadEmail').value.trim();
      const consent = document.getElementById('leadConsent').checked;

      let ok = true;
      document.getElementById('errFirstName').textContent = '';
      document.getElementById('errMobile').textContent = '';
      document.getElementById('errEmail').textContent = '';

      if (firstName.length < 2) {
        document.getElementById('errFirstName').textContent = 'Please enter your first name.';
        ok = false;
      }
      if (mobile.replace(/\D/g, '').length < 10) {
        document.getElementById('errMobile').textContent = 'Please enter a valid UK mobile number for WhatsApp.';
        ok = false;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        document.getElementById('errEmail').textContent = 'Please enter a valid email address.';
        ok = false;
      }

      if (!ok) return;

      state.lead = { firstName, mobile, email, consent };
      state.gateUnlocked = true;
      state.step = 4;
      render();
    });
  }

  /* ---------------- Step 4: Fixed Price, Value Strip, Turnaround & Fulfilment ---------------- */
  function renderTurnaroundSection(model, repair, sched, pcInfo) {
    const isMailIn = pcInfo.valid && pcInfo.zone === 'mail-in';

    if (repair.isDiagnostic) {
      const diagFee = model.prices.diagnostic || 49;
      const expressTotal = diagFee + 49;
      const expressDisabled = sched.slotsLeft === 0;
      const expressHeadline = sched.pastCutoff
        ? 'Get your written quote by tomorrow (' + sched.tomorrowStr + ')'
        : 'Get your written quote today by 6:00 PM';
      const expressBadge = expressDisabled
        ? '<span class="tier-pill is-red">0 of 2 slots left today</span>'
        : sched.pastCutoff
        ? '<span class="tier-pill is-amber">Past 12:00 PM cutoff · ' + sched.slotsLeft + ' of 2 slots left</span>'
        : '<span class="tier-pill is-green">' + sched.slotsLeft + ' of 2 slots left today</span>';

      return (
        '<div class="section-card area-turnaround">' +
        '<div class="section-head">' +
        '<h3 class="section-title">Diagnostic speed</h3>' +
        '<span class="section-sub">Express cap: 2 bookings/day · 12:00 PM London cutoff</span>' +
        '</div>' +
        '<div class="tier-list" role="radiogroup" aria-label="Diagnostic turnaround">' +
        '<button type="button" class="tier-card' +
        (state.tier === 'standard-diag' ? ' is-selected' : '') +
        '" data-tier="standard-diag">' +
        '<div class="tier-top">' +
        '<span class="tier-title-wrap">' +
        '<span class="tier-radio" aria-hidden="true"></span>' +
        '<span class="tier-name">Standard Diagnostic (2 working days)</span>' +
        '</span>' +
        '<span class="tier-price tabular">£' +
        diagFee +
        '</span>' +
        '</div>' +
        '<p class="tier-copy"><strong>We will get back to you with a quote by ' +
        esc(sched.plus2Str) +
        '</strong>. Your £' +
        diagFee +
        ' diagnostic fee is credited in full toward your repair if you go ahead.</p>' +
        '<div class="dated-steps">' +
        '<div class="dated-step"><span class="dated-step-kicker">Step 1</span><span class="dated-step-label">Device arrives</span><span class="dated-step-date">' +
        esc(sched.pastCutoff ? sched.tomorrowStr : sched.todayStr) +
        '</span></div>' +
        '<div class="dated-step"><span class="dated-step-kicker">Step 2</span><span class="dated-step-label">Microscope bench check</span><span class="dated-step-date">' +
        esc(sched.tomorrowStr) +
        '</span></div>' +
        '<div class="dated-step"><span class="dated-step-kicker">Step 3</span><span class="dated-step-label">Written quote sent</span><span class="dated-step-date">By ' +
        esc(sched.plus2Str) +
        '</span></div>' +
        '</div>' +
        '</button>' +
        '<button type="button" class="tier-card' +
        (state.tier === 'express-diag' ? ' is-selected' : '') +
        '" data-tier="express-diag"' +
        (expressDisabled ? ' disabled' : '') +
        '>' +
        '<div class="tier-top">' +
        '<span class="tier-title-wrap">' +
        '<span class="tier-radio" aria-hidden="true"></span>' +
        '<span class="tier-name">Express Diagnostic</span>' +
        expressBadge +
        '</span>' +
        '<span class="tier-price tabular">+£49 (£' +
        expressTotal +
        ' total)</span>' +
        '</div>' +
        '<p class="tier-copy">' +
        (expressDisabled
          ? 'All 2 express diagnostic slots for today are taken. Standard Diagnostic (2 working days) remains available, or next express opens ' +
            esc(sched.tomorrowStr) +
            '.'
          : '<strong>' +
            esc(expressHeadline) +
            '</strong>. Priority queue on our Fitzrovia micro-soldering bench.') +
        '</p>' +
        '</button>' +
        '</div>' +
        '</div>'
      );
    }

    /* Modular Repair Turnaround (Standard / Next Working Day +£79 / Same-Day +£149) */
    const sameDayDisabled = sched.pastCutoff || sched.slotsLeft === 0 || isMailIn;
    let sameDayNote = '';
    let sameDayPill = '';

    if (isMailIn) {
      sameDayPill = '<span class="tier-pill is-amber">London only</span>';
      sameDayNote =
        'Same-Day Express is available for London courier or Fitzrovia drop-off. For UK Mail-in, Standard delivery is free both ways.';
    } else if (sched.pastCutoff) {
      sameDayPill = '<span class="tier-pill is-amber">Cutoff passed (12:00 PM)</span>';
      sameDayNote =
        'Same-day cutoff passed (12:00 PM). Next Working Day Express (+£79) available.';
    } else if (sched.slotsLeft === 0) {
      sameDayPill = '<span class="tier-pill is-red">0 of 2 slots left today</span>';
      sameDayNote =
        'All 2 expedited slots for today are taken. Next Working Day Express rolls to ' +
        sched.plus2Str +
        '.';
    } else {
      sameDayPill =
        '<span class="tier-pill is-green">' + sched.slotsLeft + ' of 2 slots left today</span>';
      sameDayNote =
        'Book before 12:00 PM London. Collect today, repair and calibrate in Fitzrovia, and return today by 6:00 PM.';
    }

    const nextDayPill =
      sched.slotsLeft > 0
        ? '<span class="tier-pill is-green">' + sched.slotsLeft + ' of 2 slots left today</span>'
        : '<span class="tier-pill is-amber">Today full · rolls to ' + esc(sched.plus2Str) + '</span>';

    const nextDayReturnDate =
      sched.slotsLeft > 0 && !sched.pastCutoff ? sched.tomorrowStr : sched.plus2Str;

    const stdCollectDate = sched.pastCutoff ? sched.tomorrowStr : sched.todayStr;
    const stdBenchDate = sched.pastCutoff ? sched.plus2Str : sched.tomorrowStr;
    const stdReturnDate = sched.pastCutoff ? sched.plus3Str : sched.plus2Str;

    return (
      '<div class="section-card area-turnaround">' +
      '<div class="section-head">' +
      '<h3 class="section-title">Turnaround and expedited service</h3>' +
      '<span class="section-sub">Cap: 2 expedited bookings/day · 12:00 PM London cutoff</span>' +
      '</div>' +
      '<div class="tier-list" role="radiogroup" aria-label="Repair turnaround speed">' +
      '<button type="button" class="tier-card' +
      (state.tier === 'standard' ? ' is-selected' : '') +
      '" data-tier="standard">' +
      '<div class="tier-top">' +
      '<span class="tier-title-wrap">' +
      '<span class="tier-radio" aria-hidden="true"></span>' +
      '<span class="tier-name">Standard (2 working days)</span>' +
      '</span>' +
      '<span class="tier-price is-included tabular">Included (£0)</span>' +
      '</div>' +
      '<div class="dated-steps">' +
      '<div class="dated-step"><span class="dated-step-kicker">1. Collect</span><span class="dated-step-label">London courier or drop-off</span><span class="dated-step-date">' +
      esc(stdCollectDate) +
      '</span></div>' +
      '<div class="dated-step"><span class="dated-step-kicker">2. Bench</span><span class="dated-step-label">Repair &amp; True Tone QC</span><span class="dated-step-date">' +
      esc(stdBenchDate) +
      '</span></div>' +
      '<div class="dated-step"><span class="dated-step-kicker">3. Return</span><span class="dated-step-label">Back with you by</span><span class="dated-step-date">' +
      esc(stdReturnDate) +
      '</span></div>' +
      '</div>' +
      '</button>' +
      '<button type="button" class="tier-card' +
      (state.tier === 'next-day' ? ' is-selected' : '') +
      '" data-tier="next-day">' +
      '<div class="tier-top">' +
      '<span class="tier-title-wrap">' +
      '<span class="tier-radio" aria-hidden="true"></span>' +
      '<span class="tier-name">Next Working Day Express</span>' +
      nextDayPill +
      '</span>' +
      '<span class="tier-price tabular">+£79</span>' +
      '</div>' +
      '<p class="tier-copy">Priority bench allocation in Fitzrovia. Back with you by <strong>' +
      esc(nextDayReturnDate) +
      '</strong>' +
      (sched.slotsLeft === 0 ? ' (today\'s 2 expedited slots are full, rolled to the next available slot).' : '.') +
      '</p>' +
      '</button>' +
      '<button type="button" class="tier-card' +
      (state.tier === 'same-day' ? ' is-selected' : '') +
      '" data-tier="same-day"' +
      (sameDayDisabled ? ' disabled' : '') +
      '>' +
      '<div class="tier-top">' +
      '<span class="tier-title-wrap">' +
      '<span class="tier-radio" aria-hidden="true"></span>' +
      '<span class="tier-name">Same-Day Express (collect &amp; return today, London)</span>' +
      sameDayPill +
      '</span>' +
      '<span class="tier-price tabular">+£149</span>' +
      '</div>' +
      '<p class="tier-copy">' +
      esc(sameDayNote) +
      '</p>' +
      '</button>' +
      '</div>' +
      '</div>'
    );
  }

  function renderFulfilmentSection(sched, pcInfo) {
    let bodyHtml = '';

    if (!state.postcode.trim()) {
      bodyHtml =
        '<div class="fulfil-placeholder">' +
        '<strong>Price is already fixed above.</strong> Enter your postcode whenever you are ready to pick Free London Courier collection, Pre-booked Fitzrovia Drop-off, or our Free Tracked UK Mail-in pack.' +
        '</div>';
    } else if (!pcInfo.valid) {
      bodyHtml =
        '<div class="field-error">Enter a full UK postcode, for example W1W 8JQ or M1 4BT.</div>';
    } else if (pcInfo.zone === 'london-b1' || pcInfo.zone === 'london') {
      if (state.fulfilment !== 'courier' && state.fulfilment !== 'dropoff') {
        state.fulfilment = 'courier';
      }
      bodyHtml =
        '<div class="zone-badge">' +
        esc(pcInfo.label) +
        ' · ' +
        esc(pcInfo.clean) +
        '</div>' +
        '<div class="fulfil-options">' +
        '<button type="button" class="fulfil-card' +
        (state.fulfilment === 'courier' ? ' is-selected' : '') +
        '" data-fulfil="courier">' +
        '<div class="tier-top">' +
        '<span class="tier-title-wrap">' +
        '<span class="tier-radio" aria-hidden="true"></span>' +
        '<span class="tier-name">Free London Courier Collection &amp; Return</span>' +
        '</span>' +
        '<span class="tier-price is-included">Free</span>' +
        '</div>' +
        '<p class="tier-copy">Dedicated insured London courier collects directly from ' +
        esc(pcInfo.clean) +
        ' in a padded flight case. No box needed. Next collection: <strong>' +
        esc(sched.pastCutoff ? sched.tomorrowStr + ' morning' : 'Today (' + sched.todayStr + ')') +
        '</strong>.</p>' +
        '</button>' +
        '<button type="button" class="fulfil-card' +
        (state.fulfilment === 'dropoff' ? ' is-selected' : '') +
        '" data-fulfil="dropoff">' +
        '<div class="tier-top">' +
        '<span class="tier-title-wrap">' +
        '<span class="tier-radio" aria-hidden="true"></span>' +
        '<span class="tier-name">Pre-booked Fitzrovia Workshop Drop-off</span>' +
        '</span>' +
        '<span class="tier-price is-included">Free</span>' +
        '</div>' +
        '<p class="tier-copy">Bring your device to <strong>12 Margaret Street, Audley House, London W1W 8JQ</strong> (Mon to Fri 9am to 6pm). Speak directly with the technician checking your device in.</p>' +
        '</button>' +
        '</div>';
    } else {
      if (state.fulfilment !== 'mail-in' && state.fulfilment !== 'dropoff') {
        state.fulfilment = 'mail-in';
      }
      bodyHtml =
        '<div class="zone-badge">' +
        esc(pcInfo.label) +
        ' · ' +
        esc(pcInfo.clean) +
        '</div>' +
        '<div class="fulfil-options">' +
        '<button type="button" class="fulfil-card' +
        (state.fulfilment === 'mail-in' ? ' is-selected' : '') +
        '" data-fulfil="mail-in">' +
        '<div class="tier-top">' +
        '<span class="tier-title-wrap">' +
        '<span class="tier-radio" aria-hidden="true"></span>' +
        '<span class="tier-name">Free Tracked UK Mail-in Pack</span>' +
        '</span>' +
        '<span class="tier-price is-included">Free both ways</span>' +
        '</div>' +
        '<p class="tier-copy">Insured Royal Mail Special Delivery pack sent straight to ' +
        esc(pcInfo.clean) +
        ' with pre-paid return label.</p>' +
        '<div class="dated-steps is-four">' +
        '<div class="dated-step"><span class="dated-step-kicker">Step 1</span><span class="dated-step-label">Pack ships today</span><span class="dated-step-date">' +
        esc(sched.pastCutoff ? sched.tomorrowStr : sched.todayStr) +
        '</span></div>' +
        '<div class="dated-step"><span class="dated-step-kicker">Step 2</span><span class="dated-step-label">You post back</span><span class="dated-step-date">' +
        esc(sched.pastCutoff ? sched.plus2Str : sched.tomorrowStr) +
        '</span></div>' +
        '<div class="dated-step"><span class="dated-step-kicker">Step 3</span><span class="dated-step-label">Repaired in Fitzrovia</span><span class="dated-step-date">' +
        esc(sched.pastCutoff ? sched.plus3Str + ' - ' + sched.plus4Str : sched.plus2Str + ' - ' + sched.plus3Str) +
        '</span></div>' +
        '<div class="dated-step"><span class="dated-step-kicker">Step 4</span><span class="dated-step-label">Returned insured by</span><span class="dated-step-date">' +
        esc(sched.pastCutoff ? sched.plus5Str : sched.plus4Str) +
        '</span></div>' +
        '</div>' +
        '</button>' +
        '<button type="button" class="fulfil-card' +
        (state.fulfilment === 'dropoff' ? ' is-selected' : '') +
        '" data-fulfil="dropoff">' +
        '<div class="tier-top">' +
        '<span class="tier-title-wrap">' +
        '<span class="tier-radio" aria-hidden="true"></span>' +
        '<span class="tier-name">Pre-booked Fitzrovia Drop-off (if visiting London)</span>' +
        '</span>' +
        '<span class="tier-price is-included">Free</span>' +
        '</div>' +
        '<p class="tier-copy">12 Margaret Street, Audley House, London W1W 8JQ. Mon to Fri 9am to 6pm.</p>' +
        '</button>' +
        '</div>';
    }

    return (
      '<div class="section-card area-fulfilment">' +
      '<div class="section-head">' +
      '<h3 class="section-title">Collection or mail-in options</h3>' +
      '<span class="section-sub">Postcode optional until you are ready to book</span>' +
      '</div>' +
      '<form class="postcode-row" id="postcodeForm">' +
      '<input type="text" id="postcodeInput" class="postcode-input" placeholder="Enter UK postcode (e.g. W1W 8JQ or M1 4BT)" value="' +
      esc(state.postcode) +
      '" aria-label="UK Postcode">' +
      '<button type="submit" class="btn-primary btn-inline">Check slots</button>' +
      '</form>' +
      '<div class="quick-pc-chips">' +
      '<span>Quick test:</span>' +
      '<button type="button" class="chip-btn" data-quick-pc="W1W 8JQ">W1W 8JQ (Central London)</button>' +
      '<button type="button" class="chip-btn" data-quick-pc="M1 4BT">M1 4BT (UK Mail-in)</button>' +
      (state.postcode
        ? '<button type="button" class="chip-btn" data-quick-pc="">Clear</button>'
        : '') +
      '</div>' +
      bodyHtml +
      '</div>'
    );
  }

  function renderStep4() {
    const model = getSelectedModel();
    const repair = getSelectedRepair();
    if (!model || !repair) {
      state.step = 1;
      render();
      return;
    }

    ensureValidTier();
    const sched = getLondonSchedule();
    const pcInfo = classifyPostcode(state.postcode);
    const pricing = getPricingBreakdown();

    const unlockedHtml =
      state.funnel === 'option-c' && state.gateUnlocked
        ? '<div class="unlocked-banner">Exact price unlocked for ' +
          esc(state.lead.firstName || 'you') +
          ' · copy queued for WhatsApp (' +
          esc(state.lead.mobile) +
          ') and ' +
          esc(state.lead.email) +
          '</div>'
        : '';

    const priceCaption = repair.isDiagnostic
      ? 'Diagnostic fee · credited in full toward your repair'
      : 'Fixed price · VAT included · No fix, no fee';

    const primaryCtaLabel = repair.isDiagnostic
      ? 'Book this diagnostic · £' + pricing.total
      : 'Book this repair · £' + pricing.total;

    const fulfilmentLabel = !pcInfo.valid
      ? 'Select postcode to confirm slot'
      : state.fulfilment === 'mail-in'
      ? 'Free Tracked UK Mail-in (' + pcInfo.clean + ')'
      : state.fulfilment === 'dropoff'
      ? 'Pre-booked Fitzrovia Drop-off (W1W 8JQ)'
      : 'Free London Courier (' + pcInfo.clean + ')';

    stageEl.innerHTML =
      unlockedHtml +
      '<div class="quote-layout">' +
      /* Price Hero Card */
      '<div class="price-hero-card area-price">' +
      '<div class="price-hero-top">' +
      '<div>' +
      '<div class="price-kicker">' +
      (repair.isDiagnostic ? 'Bench Diagnostic Quote' : 'Exact Fixed Price · No Postcode Needed') +
      '</div>' +
      '<h2 class="price-model-title">' +
      esc(model.fullName) +
      ' · ' +
      esc(repair.name) +
      '</h2>' +
      '<div class="price-model-meta mono">' +
      esc(model.aNumbers.join(' / ')) +
      '</div>' +
      '</div>' +
      '<div class="price-figure-box">' +
      '<div class="price-figure tabular" id="exactPriceFigure">£' +
      pricing.base +
      '</div>' +
      '<div class="price-caption">' +
      esc(priceCaption) +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div class="price-inclusions">' +
      '<span class="inc-item"><span class="inc-check" aria-hidden="true">&#10003;</span> Genuine Apple parts</span>' +
      '<span class="inc-item"><span class="inc-check" aria-hidden="true">&#10003;</span> Calibrated in-house</span>' +
      '<span class="inc-item"><span class="inc-check" aria-hidden="true">&#10003;</span> 2-year warranty</span>' +
      '<span class="inc-item"><span class="inc-check" aria-hidden="true">&#10003;</span> No fix, no fee</span>' +
      '</div>' +
      '</div>' +
      /* Why iCorrect Value Strip Right Beside the Price */
      '<aside class="value-card area-value" aria-label="Why iCorrect">' +
      '<h3 class="value-card-title">Why iCorrect Fitzrovia</h3>' +
      '<ul class="value-list">' +
      '<li class="value-item">' +
      '<span class="value-icon" aria-hidden="true">&#9670;</span>' +
      '<div><strong>Genuine Apple panel and parts</strong><span>Original Apple display assemblies and components, calibrated in-house for True Tone and brightness.</span></div>' +
      '</li>' +
      '<li class="value-item">' +
      '<span class="value-icon" aria-hidden="true">&#10003;</span>' +
      '<div><strong>2-year warranty and no fix, no fee</strong><span>Full parts and labour warranty on modular repairs. Written approval before any extra bench work.</span></div>' +
      '</li>' +
      '<li class="value-item">' +
      '<span class="value-icon" aria-hidden="true">4.8</span>' +
      '<div><strong>4.8 from 750+ Google reviews</strong><span>Trusted by creative studios, engineers, and Apple owners across London and the UK.</span></div>' +
      '</li>' +
      '<li class="value-item">' +
      '<span class="value-icon" aria-hidden="true">W1W</span>' +
      '<div><strong>Fitzrovia W1W workshop</strong><span>In-house micro-soldering lab at 12 Margaret Street, London W1W 8JQ. Mon to Fri 9am to 6pm.</span></div>' +
      '</li>' +
      '</ul>' +
      '</aside>' +
      /* Turnaround & Expedited Service */
      renderTurnaroundSection(model, repair, sched, pcInfo) +
      /* Fulfilment Picker */
      renderFulfilmentSection(sched, pcInfo) +
      /* Sticky Summary & Dual CTA */
      '<aside class="cta-card area-cta" aria-label="Quote summary and booking">' +
      '<div class="summary-rows">' +
      '<div class="summary-row"><span>Device</span><span>' +
      esc(model.fullName) +
      '</span></div>' +
      '<div class="summary-row"><span>Service</span><span>' +
      esc(repair.name) +
      '</span></div>' +
      '<div class="summary-row"><span>Turnaround</span><span>' +
      esc(pricing.tierLabel) +
      (pricing.addon > 0 ? ' (+£' + pricing.addon + ')' : ' (Included)') +
      '</span></div>' +
      '<div class="summary-row"><span>Fulfilment</span><span>' +
      esc(fulfilmentLabel) +
      '</span></div>' +
      '</div>' +
      '<div class="summary-total">' +
      '<span class="summary-total-label">Total (VAT included)</span>' +
      '<span class="summary-total-val tabular" id="totalPriceVal">£' +
      pricing.total +
      '</span>' +
      '</div>' +
      '<button type="button" class="btn-primary" id="bookRepairBtn">' +
      esc(primaryCtaLabel) +
      '</button>' +
      '<button type="button" class="btn-secondary" id="whatsappBtn">Ask a quick question on WhatsApp</button>' +
      '<p class="cta-footnote">Mon to Fri 9am to 6pm · Fitzrovia W1W 8JQ · No extra work without written approval</p>' +
      '</aside>' +
      '</div>';

    /* Bind Step 4 Events */
    stageEl.querySelectorAll('[data-tier]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        state.tier = btn.getAttribute('data-tier');
        render();
      });
    });

    const pcForm = document.getElementById('postcodeForm');
    if (pcForm) {
      pcForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const val = document.getElementById('postcodeInput').value.trim();
        state.postcode = val;
        const info = classifyPostcode(val);
        if (info.valid) {
          state.postcode = info.clean;
          state.fulfilment = info.zone === 'mail-in' ? 'mail-in' : 'courier';
        }
        ensureValidTier();
        render();
      });
    }

    stageEl.querySelectorAll('[data-quick-pc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute('data-quick-pc');
        state.postcode = val;
        const info = classifyPostcode(val);
        state.fulfilment = info.valid ? (info.zone === 'mail-in' ? 'mail-in' : 'courier') : '';
        ensureValidTier();
        render();
      });
    });

    stageEl.querySelectorAll('[data-fulfil]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.fulfilment = btn.getAttribute('data-fulfil');
        render();
      });
    });

    document.getElementById('bookRepairBtn').addEventListener('click', () => {
      openModal(
        'Preview Checkout Stand-in',
        'Booking payload ready',
        '<div class="modal-kv">' +
          '<div class="modal-row"><b>Device</b><span>' +
          esc(model.fullName) +
          ' (' +
          esc(model.aNumbers.join(' / ')) +
          ')</span></div>' +
          '<div class="modal-row"><b>Service</b><span>' +
          esc(repair.name) +
          '</span></div>' +
          '<div class="modal-row"><b>Turnaround</b><span>' +
          esc(pricing.tierLabel) +
          '</span></div>' +
          '<div class="modal-row"><b>Fulfilment</b><span>' +
          esc(fulfilmentLabel) +
          '</span></div>' +
          '<div class="modal-row"><b>Funnel Mode</b><span>' +
          esc(state.funnel === 'option-c' ? 'Option C (Data Wall)' : 'Control (Direct Price)') +
          '</span></div>' +
          (state.funnel === 'option-c' && state.gateUnlocked
            ? '<div class="modal-row"><b>Customer</b><span>' +
              esc(state.lead.firstName) +
              ' · ' +
              esc(state.lead.mobile) +
              '</span></div>'
            : '') +
          '<div class="modal-row"><b>Total</b><span class="tabular">£' +
          pricing.total +
          '</span></div>' +
          '</div>' +
          '<p class="card-desc">This is the standalone ICO-214 interactive preview. Nothing has been added to Shopify or charged.</p>'
      );
    });

    document.getElementById('whatsappBtn').addEventListener('click', () => {
      const msg =
        'Hi iCorrect team, I have a question about a ' +
        repair.name +
        ' for my ' +
        model.fullName +
        ' (' +
        model.aNumbers[0] +
        '). Quote shown: £' +
        pricing.total +
        ' (' +
        pricing.tierLabel +
        ').';
      const waUrl = 'https://wa.me/442070998517?text=' + encodeURIComponent(msg);
      openModal(
        'WhatsApp Concierge',
        'Pre-filled WhatsApp message',
        '<div class="wa-bubble">' +
          esc(msg) +
          '</div>' +
          '<a class="btn-primary" href="' +
          esc(waUrl) +
          '" target="_blank" rel="noopener noreferrer" style="text-decoration:none">Open in WhatsApp &rarr;</a>'
      );
    });
  }

  let lastRenderedStep = null;

  /* ---------------- Main Render ---------------- */
  function render() {
    syncSwitcherUI();
    renderStepRail();

    if (state.step === 1) {
      renderStep1();
    } else if (state.step === 2) {
      renderStep2();
    } else if (state.step === 3) {
      renderStep3();
    } else {
      renderStep4();
    }

    if (lastRenderedStep !== null && lastRenderedStep !== state.step) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    lastRenderedStep = state.step;
  }

  render();
})();
