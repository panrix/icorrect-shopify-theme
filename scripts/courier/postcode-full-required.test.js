/**
 * Quote wizard: the area (first part of the postcode) is all we ask for, and nothing
 * is priced or tracked until it is a real outward code (Ricky 2026-12-03, replaces the
 * 2026-10-06 full postcode rule).
 * Run: node --test scripts/courier/postcode-full-required.test.js
 */
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '../..');
const wizard = fs.readFileSync(path.join(root, 'assets/quote-wizard.js'), 'utf8');
const lib = require(path.join(root, 'assets/courier-pricing.js'));
const bands = JSON.parse(fs.readFileSync(path.join(root, 'assets/courier-london-bands.json'), 'utf8'));

let dropOff = true;
const start = wizard.indexOf('  var _loc = {');
const end = wizard.indexOf('  function locationHtml()');
assert.ok(start > 0 && end > start, 'location helpers missing');
const L = new Function('window', 'dropoffEnabled', wizard.slice(start, end) +
  '\nreturn { areaFrom, areaQuoteCode, locationError, currentPostcodeValue, set: (l, a, h) => { _loc.london = l; _loc.area = a; _loc.how = h || \'\'; } };')(
  { ICorrectCourier: lib, __QW_BANDS: bands }, () => dropOff);

const quote = (v) => lib.quoteServiceAdjustment({ postcode: L.areaQuoteCode(L.areaFrom(v)), bands, service: 'courier', repairPrice: 399, productTags: ['courier:free'] });

describe('area', () => {
  it('reads the outward code, and drops the rest of a full postcode', () => {
    for (const [typed, area] of [['n1', 'N1'], ['W1T', 'W1T'], ['w1t 4ab', 'W1T'], ['N1 9GU', 'N1'], ['se10', 'SE10']]) assert.equal(L.areaFrom(typed), area, typed);
    for (const bad of ['', 'zz', 'London', '1']) assert.equal(L.areaFrom(bad), '', bad);
  });

  it('a bare W1 is priced as central London', () => {
    assert.equal(quote('W1').service, 'courier');
    assert.equal(quote('W1').band, 'B1');
  });

  it('area only gives the same service and band as the full postcode', () => {
    for (const [area, full] of [['N1', 'N1 9GU'], ['W1T', 'W1T 4AB'], ['SE10', 'SE10 9LS'], ['BR1', 'BR1 1AA']]) {
      const a = quote(area);
      const f = lib.quoteServiceAdjustment({ postcode: full, bands, service: 'courier', repairPrice: 399, productTags: ['courier:free'] });
      assert.deepEqual([a.service, a.band, a.adjustment], [f.service, f.band, f.adjustment], area);
    }
  });

  it('asks Yes or No, then collection or a visit, and the area only for a collection', () => {
    L.set(null, '');
    assert.equal(L.locationError(), 'Choose Yes or No.');
    L.set(true, '');
    assert.equal(L.locationError(), 'Choose collection or a visit.');
    L.set(true, '', 'visit');
    assert.equal(L.locationError(), '');
    L.set(true, '', 'collect');
    assert.match(L.locationError(), /first part of your postcode, for example N1 or W1T/);
    L.set(true, 'N1', 'collect');
    assert.equal(L.locationError(), '');
    assert.equal(L.currentPostcodeValue(), 'N1');
    L.set(false, 'N1');
    assert.equal(L.locationError(), '');
    assert.equal(L.currentPostcodeValue(), '');
  });

  it('with visits switched off, London goes straight to the area', () => {
    dropOff = false;
    L.set(true, '');
    assert.match(L.locationError(), /first part of your postcode/);
    L.set(true, 'N1');
    assert.equal(L.locationError(), '');
    dropOff = true;
  });
});

describe('wiring', () => {
  it('checkout is refused until the location is answered', () => {
    assert.match(wizard, /locationError\(\)/);
    assert.equal(/Enter your full postcode/.test(wizard), false);
  });
  it('the field takes the area and no postcode is pushed to checkout', () => {
    assert.match(wizard, /Enter the <strong>first part<\/strong> of your postcode/);
    assert.equal(wizard.includes('shipping_address][zip'), false);
  });
});
