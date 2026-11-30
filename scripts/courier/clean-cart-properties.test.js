/**
 * Clean cart: the customer sees only Service Type and the picked slot.
 * Every other wizard field keeps its old name with a leading underscore.
 * Run: node --test scripts/courier/clean-cart-properties.test.js
 */
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../../assets/quote-wizard.js'), 'utf8');

function sliceFn(startNeedle, endNeedle) {
  const start = src.indexOf(startNeedle);
  const end = src.indexOf(endNeedle, start);
  assert.ok(start >= 0 && end > start, `missing ${startNeedle}`);
  return src.slice(start, end);
}

const helpers = sliceFn('function privateCartProperties(props, mode)', 'function orderSummaryText(props)');
const api = new Function(`${helpers}\nreturn { privateCartProperties, friendlyCartDay, customerSlotLabel };`)();

describe('privateCartProperties', () => {
  it('keeps Service Type, Collection and Drop-off visible and underscores the rest', () => {
    const out = api.privateCartProperties({
      _device: 'MacBook',
      _model: 'MacBook Air',
      'Repair Type': 'Diagnostic',
      'Device usable': 'Yes',
      'Service Type': 'Walk-in',
      'Drop-off Date': '2026-11-30',
      'Drop-off Window': '9am – 12pm',
      'Drop-off': 'Mon 30 Nov, 9am – 12pm',
      Postcode: 'E1 1AA',
      Band: 'B2',
      'Quote by': '2026-12-01',
      'Order summary': 'Device: MacBook Air',
    }, 'customer');
    const visible = Object.keys(out).filter((k) => k.charAt(0) !== '_');
    assert.deepEqual(visible.sort(), ['Drop-off', 'Service Type']);
    assert.equal(out['_Order summary'], 'Device: MacBook Air');
    assert.equal(out._Postcode, 'E1 1AA');
    assert.equal(out._Band, 'B2');
    assert.equal(out['_Drop-off Date'], '2026-11-30');
    assert.equal(out['_Repair Type'], 'Diagnostic');
    assert.equal(out['_Device usable'], 'Yes');
    assert.equal(out._model, 'MacBook Air');
    assert.ok(!('__model' in out), 'already-private keys are not double prefixed');
  });

  it('hides everything on helper lines', () => {
    const out = api.privateCartProperties({ 'Service Type': 'Courier collection', 'Address type': 'Home' }, 'none');
    assert.deepEqual(Object.keys(out).sort(), ['_Address type', '_Service Type']);
  });
});

describe('customer slot label', () => {
  it('formats an ISO day as Tue 1 Dec with the window', () => {
    assert.equal(api.friendlyCartDay('2026-12-01'), 'Tue 1 Dec');
    assert.equal(api.customerSlotLabel('2026-12-01', '9am – 12pm'), 'Tue 1 Dec, 9am – 12pm');
    assert.equal(api.customerSlotLabel('', 'Next working day'), 'Next working day');
    assert.equal(api.friendlyCartDay('Tomorrow'), '');
  });
});

describe('buildCartItems wiring', () => {
  const cart = sliceFn('function buildCartItems()', 'function orderSummaryText(props)');
  it('privatises the repair line after the Order summary is written', () => {
    const summaryAt = cart.indexOf("properties['Order summary'] = orderSummaryText");
    const privAt = cart.indexOf("privateCartProperties(items[0].properties, 'customer')");
    assert.ok(summaryAt > 0 && privAt > summaryAt);
  });
  it('privatises the service adjustment and home address lines', () => {
    assert.equal((cart.match(/\}, 'none'\)/g) || []).length, 2);
  });
  it('checkout prefill reads the underscored postcode', () => {
    assert.match(src, /items\[0\]\.properties\._Postcode/);
  });
});
