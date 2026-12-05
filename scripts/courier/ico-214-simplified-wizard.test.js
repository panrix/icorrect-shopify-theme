/**
 * ICO-214: model labels, one-tap MacBook faults, price before postcode, Express rules, Option C.
 * Run: node --test scripts/courier/ico-214-simplified-wizard.test.js
 */
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const js = read('assets/quote-wizard.js');
const J = require('../../assets/repair-journey.js');

function slice(from, to) {
  const a = js.indexOf(from);
  const b = js.indexOf(to, a);
  assert.ok(a > 0 && b > a, from);
  return js.slice(a, b);
}

const at = (h, m, day = 2) => new Date(Date.UTC(2026, 11, day, h, m)); // Dec = GMT. 2 Dec 2026 is a Wednesday.
const iso = (d) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
const open = { next: 2, same: 2, diagnostic: 2 };

describe('MacBook model label', () => {
  const ctx = vm.createContext({});
  vm.runInContext(slice('  var MAC_HINTS =', '  function modelRowHtml('), ctx);
  const cases = [
    ['MacBook Pro 14-inch \'M3 Pro/Max\' A2918/A2992 (2023)', 'M3 Pro or Max (2023)', 'A2918 / A2992'],
    ['MacBook Pro 14” ‘M3 & M3 Pro /Max’ A2918, A2992 (2023)', 'M3, M3 Pro or Max (2023)', 'A2918 / A2992'],
    ['MacBook Pro 14” ‘M4 Pro ’ A3401 (2024)', 'M4 Pro (2024)', 'A3401'],
    ['MacBook Pro 16” ‘M4 Max’ A3186 (2024)', 'M4 Max (2024)', 'A3186'],
    ['MacBook Air 13” ‘M2’ A2681 (2022)', 'M2 (2022)', 'A2681'],
    ['MacBook Pro 13-inch M1 A2338 (2020)', 'M1 (2020)', 'A2338'],
    ['MacBook Pro 13” 4TB 3 A2251 (2020)', 'Intel (2020)', 'A2251'],
    ['MacBook Pro 15” Retina A1707 (2016-2017)', 'Intel (2016 to 2017)', 'A1707'],
    ['MacBook Pro 16 A2141 (2019)', 'Intel (2019)', 'A2141'],
  ];
  for (const [name, title, nums] of cases) {
    it(name, () => {
      const l = ctx.macModelLabel(name);
      assert.equal(l.title, title);
      assert.equal(l.nums, nums);
    });
  }

  it('every catalogue MacBook gets a chip, a year and an A-number', () => {
    const cat = JSON.parse(read('assets/repair-catalogue-map.json'));
    for (const m of Object.values(cat.models)) {
      if (m.device !== 'macbook') continue;
      const l = ctx.macModelLabel(m.name);
      assert.match(l.title, /^(Intel|M\d.*) \(\d{4}( to \d{4})?\)$/, m.name);
      assert.match(l.nums, /^A\d{4}/, m.name);
    }
  });
});

describe('MacBook fault tiles', () => {
  const ctx = vm.createContext({});
  vm.runInContext(slice('  var MAC_TILES =', '  var BENCH_LINE'), ctx);
  it('only liquid, no power, data and other ask anything first', () => {
    assert.equal(JSON.stringify(ctx.MAC_TILES.filter((t) => t.triage).map((t) => t.id)), JSON.stringify(['no-power', 'liquid', 'data', 'other']));
    ctx.MAC_TILES.filter((t) => !t.triage).forEach((t) => assert.ok(t.repairType, t.id));
  });
  it('most picked first', () => {
    assert.equal(JSON.stringify(ctx.MAC_TILES.map((t) => t.id)), JSON.stringify(['screen', 'no-power', 'battery', 'liquid', 'keyboard', 'trackpad', 'charging-port', 'touch-bar', 'loudspeaker', 'front-camera', 'data', 'other']));
  });
  it('display check is Intel only', () => {
    assert.match(js, /iss\.displayCheck = t\.id === 'screen' && macModelLabel\(S\.model\)\.chip === 'Intel'/);
  });
});

describe('MacBook series', () => {
  it('Pros by size, then Airs', () => {
    const ctx = vm.createContext({ MODELS: { macbook: ['MacBook Air 13', 'MacBook Pro 16', 'MacBook Air 15', 'MacBook Pro 13', 'MacBook Pro 15', 'MacBook Pro 14'].map((group) => ({ group, models: [1] })) }, offeredGroup: (d, g) => g });
    vm.runInContext(slice('  function seriesNumber(g)', '\n\n  var _catalogueRerenderDone'), ctx);
    assert.equal(JSON.stringify(ctx.offeredGroups('macbook').map((g) => g.group.slice(8))), JSON.stringify(['Pro 13', 'Pro 14', 'Pro 15', 'Pro 16', 'Air 13', 'Air 15']));
  });
});

describe('iPhone series', () => {
  it('newest first', () => {
    const ctx = vm.createContext({ MODELS: { iphone: ['iPhone 11', 'iPhone SE', 'iPhone 14', 'iPhone X', 'iPhone Air', 'iPhone 17', 'iPhone 17e', 'iPhone XR', 'iPhone 8', 'iPhone 16'].map((group) => ({ group, models: [1] })) }, offeredGroup: (d, g) => g });
    vm.runInContext(slice('  function seriesNumber(g)', '\n\n  var _catalogueRerenderDone'), ctx);
    assert.equal(JSON.stringify(ctx.offeredGroups('iphone').map((g) => g.group.slice(7))), JSON.stringify(['17', '17e', 'Air', '16', '14', '11', 'SE', 'XR', 'X', '8']));
  });
});

describe('model list', () => {
  const list = slice('  function renderModelList(dev, group)', '  async function pickModel(');
  it('one helper button for every device, and no second way back', () => {
    assert.equal(list.includes('Choose a different model'), false);
    assert.match(list, /renderHelper\(dev\);/);
    assert.match(js, /hT\.lastChild\.textContent = ' Unsure which model you have\?'/);
  });
});

describe('Back from a product page', () => {
  it('draws the model step when it was skipped', () => {
    assert.match(slice('  function go(n) {', 'if (n < S.step)'), /n === 2 && S\.device && modelBox && !modelBox\.firstChild\) renderModelGroups\(S\.device\)/);
  });
});

describe('price box and turnaround block', () => {
  const block = slice('  function buildPriceTrustBlock(', '  /* =============================================\n     SERVICE STEP');
  it('price and Inc. VAT share a line; the details screen says From on the same line', () => {
    assert.match(block, /qw-price-row[\s\S]{0,120}From<[\s\S]{0,160}qwPriceBig[\s\S]{0,160}Inc\. VAT/);
  });
  it('turnaround sits in its own block on the quote card', () => {
    assert.match(block, /id="qwTat"[\s\S]{0,300}Standard turnaround time[\s\S]{0,120}id="qwTrustTurnaround"/);
    assert.equal(js.includes('qwTatMore'), false, 'the hidden Express link is gone');
  });
  it('no collection-included line on £200+ repairs; the £25 warning stays below that', () => {
    assert.equal(js.includes('Central London collection or UK mail-in included'), false);
    assert.match(js, /o\.price >= 200 \? '' : 'Collection may add up to £25/);
  });
});

describe('walk-in appointment', () => {
  it('is never preselected and is required before checkout', () => {
    assert.match(slice('  function renderSlotParts()', '  function renderCollectionSlots('), /walkin \? null :/);
    assert.match(slice('  function wireQuoteCard(', '  /* ---- REPAIR CARD'), /!_collectionSlot\.part\) \{[\s\S]{0,200}Pick an appointment time\.[\s\S]{0,200}return;[\s\S]{0,60}_resolutionConverted = true/);
  });
});

describe('default collection day', () => {
  const pick = (hour, list, workshop) => {
    const ctx = vm.createContext({ londonWall: () => ({ hour }) });
    vm.runInContext(slice('  function defaultSlotDate(', '  /* Courier: a morning or afternoon window'), ctx);
    return ctx.defaultSlotDate(list, workshop);
  };
  const today = { iso: 'today', isToday: true };
  const next = { iso: 'next', isToday: false };
  it('today until 12:00, then the next day', () => {
    assert.equal(pick(11, [today, next], false).iso, 'today');
    assert.equal(pick(12, [today, next], false).iso, 'next');
    assert.equal(pick(9, [next], false).iso, 'next');
    assert.equal(pick(13, [today, next], true).iso, 'today');
    assert.equal(pick(13, [], false), null);
  });
});

describe('price before postcode', () => {
  it('the quote card never renders the postcode gate', () => {
    assert.equal(slice('  function quoteCardHtml(o)', '  function wireQuoteCard(').includes('gate: true'), false);
    assert.equal(slice('  function refreshAllInTotal()', '\n  }\n').includes('setPriceVisibility(false)'), false);
  });
  it('out-of-area courier card is removed on every screen size', () => {
    const ctx = vm.createContext({ _loc: { london: true }, dropoffEnabled: () => true, visiting: () => ctx._loc.london && ctx._loc.how === 'visit' });
    vm.runInContext(slice('  function serviceOptions(quote)', '  function paintServiceGrid('), ctx);
    const opts = (london, quote) => { ctx._loc.london = london; return Object.entries(ctx.serviceOptions(quote)).filter(([, v]) => v).map(([k]) => k).join(); };
    assert.equal(opts(true, { service: 'courier' }), 'courier,workshop');
    assert.equal(opts(true, { service: 'mail-in', forcedMailIn: true }), 'workshop,mailin');
    assert.equal(opts(true, { service: 'mail-in', courierAvailable: false }), 'workshop,mailin');
    assert.equal(opts(false, { service: 'mail-in', forcedMailIn: true }), 'mailin');
    ctx._loc.how = 'visit';
    assert.equal(opts(true, { service: 'mail-in', forcedMailIn: true }), 'courier,workshop');
    ctx._loc.area = 'BR1';
    assert.equal(opts(true, { service: 'mail-in', forcedMailIn: true }), 'workshop,mailin');
    ctx._loc.how = '';
    ctx.dropoffEnabled = () => false;
    assert.equal(opts(true, { service: 'courier' }), 'courier');
  });
});

describe('Express', () => {
  it('before 12:00 all three MacBook speeds are open', () => {
    const o = J.speedOptions({ device: 'macbook', now: at(10, 30), capacity: open });
    assert.deepEqual(o.map((x) => [x.id, x.price, iso(x.date), x.disabled]), [
      ['standard', 0, '2026-12-04', false], ['next', 79, '2026-12-03', false], ['same', 149, '2026-12-02', false]]);
  });
  it('12:00 closes Same-Day', () => {
    assert.equal(J.speedOptions({ device: 'macbook', now: at(11, 59), capacity: open })[2].disabled, false);
    const same = J.speedOptions({ device: 'macbook', now: at(12, 0), capacity: open })[2];
    assert.equal(same.disabled, true);
    assert.equal(same.reason, 'cutoff');
  });
  it('a full day rolls Next Day on and disables Same-Day; no counter counts as full', () => {
    for (const capacity of [{ next: 0, same: 0 }, undefined]) {
      const o = J.speedOptions({ device: 'macbook', now: at(10, 30), capacity });
      assert.equal(iso(o[1].from), '2026-12-03');
      assert.equal(iso(o[1].date), '2026-12-04');
      assert.equal(o[2].reason, 'full');
    }
  });
  it('diagnostics: standard 2 working days, Express today before 12:00, else next working day', () => {
    const am = J.speedOptions({ diagnostic: true, now: at(10, 30), capacity: open });
    assert.deepEqual(am.map((x) => [x.id, x.price, iso(x.date)]), [['standard', 0, '2026-12-04'], ['express', 49, '2026-12-02']]);
    assert.equal(iso(J.speedOptions({ diagnostic: true, now: at(13, 15), capacity: open })[1].date), '2026-12-03');
  });
  it('liquid and board diagnostics: 2 to 3 working days, dated on day 3, Express unchanged', () => {
    const board = J.speedOptions({ diagnostic: true, board: true, now: at(10, 30), capacity: open });
    assert.deepEqual(board.map((x) => [x.id, iso(x.date)]), [['standard', '2026-12-07'], ['express', '2026-12-02']]);
    assert.equal(J.turnaroundClaimLabel('macbook', { diagnostic: true, board: true }), 'Quote in 2 to 3 working days');
    assert.equal(J.turnaroundClaimLabel('macbook', { diagnostic: true, board: true, speed: 'express' }), 'Express quote');
    const wed = new Date(2026, 11, 2);
    assert.equal(iso(J.courierDiagnosticJourney(wed, { board: true }).quoteDate), '2026-12-07');
    assert.equal(iso(J.courierDiagnosticJourney(wed, { board: false }).quoteDate), '2026-12-04');
    assert.equal(J.courierDiagnosticJourney(null, { board: true }).steps[1].meta, '2 to 3 working days after collection');
    const at10 = new Date('2026-12-02T10:00:00Z');
    assert.equal(iso(J.mailinDiagnosticJourney(at10, { board: true }).quoteDate), '2026-12-08');
    assert.equal(J.repairBenchDays('macbook', { diagnostic: false, board: true }), 2);
  });
  it('the 2 to 3 day clock follows the logic board price line', () => {
    const ctx = vm.createContext({ S: { fault: 'Power / Battery / Charging', issue: 'Won\'t turn on' } });
    vm.runInContext(slice('  function boardCouldBeCause(iss)', '  /* ---- DIAGNOSTIC CARD'), ctx);
    assert.equal(ctx.boardCouldBeCause({ route: 'diagnostic', likelyRepair: 'battery' }), true);
    ctx.S.issue = 'Battery drains fast';
    assert.equal(ctx.boardCouldBeCause({ route: 'diagnostic', likelyRepair: 'battery' }), false);
    assert.equal(ctx.boardCouldBeCause({ route: 'diagnostic' }), true);
    ctx.S.fault = 'Water Damage';
    assert.equal(ctx.boardCouldBeCause({ route: 'diagnostic', likelyRepair: 'battery' }), true);
    assert.equal(ctx.boardCouldBeCause({ route: 'repair' }), false);
    assert.equal(ctx.boardCouldBeCause(null), false);
  });
  it('iPhone repairs never get Same-Day', () => {
    assert.deepEqual(J.speedOptions({ device: 'iphone', now: at(10, 30), capacity: open }).map((x) => x.id), ['standard']);
  });
  it('is off in the theme, and a fee without a variant cannot reach the basket', () => {
    const liquid = read('sections/quote-wizard.liquid');
    assert.match(liquid, /"id": "enable_express",[\s\S]{0,200}"default": false/);
    assert.match(js, /speedAdd > 0 && !\(speedVid > 0\)\) \{[\s\S]{0,140}return null;/);
  });
});

describe('Option C', () => {
  it('defaults off, needs an endpoint, and the quote tick is unticked and required', () => {
    assert.match(read('sections/quote-wizard.liquid'), /"id": "option_c_mode"[\s\S]{0,420}"default": "off"/);
    assert.match(js, /if \(mode === 'off' \|\| !CFG\.leadUrl\) return 'control';/);
    assert.match(js, /<input type="checkbox" id="qwWallC"><span>I’d like you to email and WhatsApp the detailed quote\.<\/span>/);
    assert.match(js, /qwWallC: g\('qwWallC'\)\.checked \? '' : 'Tick the box so we can send your quote\.'/);
    assert.equal(/marketing_consent|consent_marketing/.test(js), false);
  });
  it('the email link never shows in Option C', () => {
    assert.match(slice('  function quoteCardHtml(o)', '  function wireQuoteCard('), /funnelVariant\(\) === 'option_c' \? '' :[^;]*qwEmailQuote/);
  });
  it('sends no personal details to analytics', () => {
    const wall = slice('  function showDetailsWall(', '  /* ---- SHARED QUOTE CARD');
    for (const call of wall.match(/trackWizardEvent\([^;]+;/g)) assert.equal(/first_name|whatsapp|email|v\.[npe]\b/.test(call), false, call);
  });
});

describe('layout sections', () => {
  it('the details screen shows the same price and trust block, with no Klarna sum on a guide price', () => {
    const wall = slice('  function showDetailsWall(', '  /* ---- SHARED QUOTE CARD');
    assert.match(wall, /The last few details from you before our instant quote/);
    assert.match(wall, /buildPriceTrustBlock\([\s\S]{0,60}guide: true/);
    /* Turnaround is the fourth trust cell on the quote only; Klarna lives on the quote card, never in the shared block (Ricky, 5 Dec). */
    const block = slice('  function buildPriceTrustBlock(', '  /* =============================================\n     SERVICE STEP');
    assert.match(block, /opts\.guide \? '' : '<li class="qw-trust-cell qw-tat" id="qwTat">/);
    assert.doesNotMatch(block, /qw-klarna-line/);
    assert.match(slice('  function quoteCardHtml(o)', '  function wireQuoteCard('), /qwCollectionNotice[\s\S]*?<div class="qw-klarna-line" id="qwKlarna" hidden><\/div>[\s\S]*?qw-res-cta/);
  });
  it('service on one side; speeds above the estimate on the other', () => {
    const card = slice('  function quoteCardHtml(o)', '  function wireQuoteCard(');
    const order = ['qw-side', 'buildServiceCards()', 'qw-turn', 'qwSpeedNote', 'o.extras', 'qwJourney', 'qwCollectionNotice', 'qwBookBtn'].map((x) => card.indexOf(x));
    assert.deepEqual(order, order.slice().sort((a, b) => a - b));
    assert.ok(order[0] > 0);
  });
  it('dropping back to Standard also resets the turnaround badge', () => {
    assert.match(slice('  function resetSpeedToStandard()', '  function onSpeedPicked('), /paintTrustTurnaround\(\);/);
  });
});

describe('collection or a visit', () => {
  const html = slice('  function locationHtml()', '  function wireLocation(');
  it('collection comes first, recommended and preselected, with the postcode underneath both buttons', () => {
    assert.ok(html.indexOf("how('collect'") > 0 && html.indexOf("how('collect'") < html.indexOf("how('visit'"));
    assert.match(html, /how\('collect', 'Yes'[^\n]*Recommended[^\n]*\n[^\n]*how\('visit', 'No thank you, I’ll visit you'[\s\S]{0,120}id="qwLocArea"/);
    assert.match(js, /var _loc = \{ london: null, how: 'collect', area: '', travel: false \}/);
  });
  it('No shows how mail-in works, and says free only when it is', () => {
    const ctx = vm.createContext({ S: { route: 'repair' }, charge: 0, quoteForService: () => ({}), serviceCharge: () => ctx.charge });
    vm.runInContext(slice('  function postHtml()', '  /* done(): No was chosen'), ctx);
    for (const t of ['secure box', 'Return label inside', 'Post Office', 'Tracked and insured', '<span>Free</span>']) assert.ok(ctx.postHtml().includes(t), t);
    ctx.charge = 20;
    assert.equal(/free/i.test(ctx.postHtml()), false);
    ctx.S.route = 'diagnostic';
    assert.match(ctx.postHtml(), /We email your quote[\s\S]*You approve it first/);
  });
  it('says often free only when that can be true', () => {
    const ctx = vm.createContext({ S: { route: 'repair', device: 'macbook', repairType: 'x' }, _repairsMap: {}, price: 199, currentRepairPrice: () => ctx.price });
    vm.runInContext(slice('  function collectOftenFree()', '  function locationHtml()'), ctx);
    assert.equal(ctx.collectOftenFree(), false);
    ctx.price = 200;
    assert.equal(ctx.collectOftenFree(), true);
    ctx.price = 49; ctx.S.route = 'diagnostic';
    assert.equal(ctx.collectOftenFree(), true);
    ctx.S.device = 'watch';
    assert.equal(ctx.collectOftenFree(), false);
  });
  it('the insurance line sits under the tick box', () => {
    const wall = slice('  function showDetailsWall(', '  /* ---- SHARED QUOTE CARD');
    assert.ok(wall.indexOf('qwWallC"') < wall.indexOf('forward to your insurance company') && wall.indexOf('forward to your insurance company') < wall.indexOf('Show my price'));
  });
});

describe('diagnostic card', () => {
  const ctx = vm.createContext({ S: { device: 'macbook' } });
  vm.runInContext(slice('  function diagnosticProcessHtml(guide)', '  function wireQuoteCard('), ctx);
  it('says what the fee includes, ahead of checkout, in SOP wording', () => {
    const html = ctx.diagnosticProcessHtml('<i>guide</i>');
    for (const t of ['We receive it', 'We find the fault', 'You get a detailed quote', 'You choose what we fix', 'microelectronics specialists', 'Essential and optional', 'with photos', 'We’ll prioritise protecting your data wherever possible.', 'the return is free', '<i>guide</i>']) assert.ok(html.includes(t), t);
    assert.equal(/genuine|guarantee|certified|\bfree diagnostic|[–—]/i.test(html), false);
    const card = slice('  function quoteCardHtml(o)', '  function diagnosticProcessHtml(');
    assert.ok(card.indexOf('o.process') > 0 && card.indexOf('o.process') < card.indexOf('qwBookBtn'));
  });
  it('makes no logic board claim on Apple Watch', () => {
    ctx.S.device = 'watch';
    assert.equal(/logic board|component level|microelectronics/i.test(ctx.diagnosticProcessHtml('')), false);
  });
});

describe('quote heading and checkout bar', () => {
  const run = (o) => {
    const el = { bar: { innerHTML: '', offsetHeight: 70, classList: { toggle() {} }, querySelector: () => o.btn } };
    const ctx = vm.createContext({
      window: { innerHeight: 665, matchMedia: () => ({ matches: o.wide }) },
      document: {
        getElementById: (id) => ({ 'qw-sticky-cta': el.bar, qwService: { getBoundingClientRect: () => ({ top: 100, bottom: o.bottom }) }, qwBookBtn: { id: 'book', click: () => o.log.push('checkout') } })[id] || null,
        querySelector: () => null
      },
      paintStickyNote() {}, scrollToEl: (t) => o.log.push('scroll ' + (t ? t.id : 'side'))
    });
    vm.runInContext(slice('  var _stickyObserver = null;', '  /* Desktop bar: the collection'), ctx);
    ctx.setupStickyCTA('£599'); o.btn.onclick(); return o.log.join();
  };
  it('checks out from the bar only once the dates have been on screen, and never on mobile', () => {
    assert.equal(run({ wide: true, bottom: 560, btn: {}, log: [] }), 'checkout');
    assert.equal(run({ wide: true, bottom: 620, btn: {}, log: [] }), 'scroll side');
    assert.equal(run({ wide: false, bottom: 560, btn: {}, log: [] }), 'scroll book');
  });
  it('hides model numbers on the heading without losing the text', () => {
    const ctx = vm.createContext({ esc: (x) => x });
    vm.runInContext(slice('  function titleHtml(title)', '  /* Diagnostic: what the fee buys.'), ctx);
    const t = "MacBook Pro 14-inch 'M3 Pro/Max' A2918/A2992 (2023) Screen Repair (Genuine Display)";
    assert.equal(ctx.titleHtml(t).replace(/<[^>]+>/g, ''), t);
    assert.equal(ctx.titleHtml(t).replace(/<i.*?<\/i>/g, ''), "MacBook Pro 14-inch 'M3 Pro/Max' (2023) Screen Repair");
    assert.equal(ctx.titleHtml('Screen Repair (Original Specification)'), 'Screen Repair (Original Specification)');
  });
});

describe('copy rules', () => {
  it('new copy has no dashes or deposit wording', () => {
    const added = ['  function showDetailsWall(', '  function quoteCardHtml(o)', '  function buildSpeedCards(', '  function showDisplayCheck('];
    for (const from of added) {
      const body = slice(from, '\n  }\n');
      assert.equal(/[–—★]|deposit|walk-in|drop-in/i.test(body), false, from);
    }
  });
});
