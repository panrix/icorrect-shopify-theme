/**
 * Courier collection address note on the quote result step.
 * Run: node --test scripts/courier/collection-notice.test.js
 */
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('path');

const root = path.join(__dirname, '../..');
const js = fs.readFileSync(path.join(root, 'assets/quote-wizard.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'assets/quote-wizard.css'), 'utf8');

function loadNotice() {
  const start = js.indexOf('function shouldShowCollectionNotice');
  const end = js.indexOf('var COLLECT_PIN_SVG');
  assert.ok(start > 0 && end > start, 'notice helper missing');
  return new Function(js.slice(start, end) + '\nreturn shouldShowCollectionNotice;')();
}

const shouldShowCollectionNotice = loadNotice();

describe('shouldShowCollectionNotice', () => {
  const courierQuote = { service: 'courier', outward: 'EC4Y', forcedMailIn: false, band: 'B1' };

  it('shows for a London courier customer once the area is known', () => {
    assert.equal(shouldShowCollectionNotice(true, courierQuote, 'courier', 'EC4Y'), true);
  });

  it('hides for mail-in, drop-off and areas the courier does not cover', () => {
    const mail = { service: 'mail-in', outward: 'BR1', forcedMailIn: true, band: null };
    assert.equal(shouldShowCollectionNotice(true, mail, 'mailin', 'BR1'), false);
    assert.equal(shouldShowCollectionNotice(true, mail, 'courier', 'BR1'), false);
    assert.equal(shouldShowCollectionNotice(true, courierQuote, 'mailin', 'EC4Y'), false);
    assert.equal(shouldShowCollectionNotice(true, courierQuote, 'workshop', 'EC4Y'), false);
  });

  it('hides when there is no area (outside London) or the quote is not ready', () => {
    assert.equal(shouldShowCollectionNotice(false, courierQuote, 'courier', 'EC4Y'), false);
    assert.equal(shouldShowCollectionNotice(true, null, 'courier', 'EC4Y'), false);
    assert.equal(shouldShowCollectionNotice(true, courierQuote, 'courier', ''), false);
  });
});

describe('result step markup and styles', () => {
  it('places a hidden notice in the shared quote card, ahead of checkout', () => {
    const marker = '<div class="qw-collect-notice" id="qwCollectionNotice" role="note" hidden></div>';
    const first = js.indexOf(marker);
    assert.ok(first > 0);
    assert.equal(js.indexOf(marker, first + 1), -1);
    const next = js.indexOf('qwBookBtn', first);
    assert.ok(next > first && next - first < 400);
  });

  it('uses the approved amber callout in the wizard font (Geist, Ricky 5 Dec 2026)', () => {
    assert.match(css, /\.qw-collect-notice\s*\{[^}]*background:\s*#FFF7E6/s);
    assert.match(css, /border:\s*1px solid #F5C46B/);
    assert.match(css, /\.qw-collect-notice\s*\{[^}]*border-radius:\s*10px/s);
    assert.equal(/Axiforma/.test(css.slice(css.indexOf('.qw-collect-notice {'))), false);
    assert.match(css, /#171717/);
    assert.match(css, /display:\s*block/);
  });

  it('keeps the notice copy free of em dashes', () => {
    const copy = js.slice(js.indexOf('Collecting from '), js.indexOf('Collecting from ') + 160);
    assert.match(copy, /Collecting from /);
    assert.match(copy, /Please use this as your shipping address at checkout\./);
    assert.equal(copy.includes('\u2014'), false);
    assert.equal(copy.includes('\u2013'), false);
  });
});
