/**
 * "No fix, no fee." reassurance under the quote wizard All-in total (Ricky, 29 Nov 2026).
 * Repair quotes show it inside the gated price wrap; diagnostic quotes never show it.
 *
 * Run: node --test scripts/courier/no-fix-no-fee.test.js
 */
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '../..');
const wizardJs = fs.readFileSync(path.join(ROOT, 'assets/quote-wizard.js'), 'utf8');
const wizardCss = fs.readFileSync(path.join(ROOT, 'assets/quote-wizard.css'), 'utf8');

const TITLE = 'No fix, no fee.';
const SUB = 'If we can’t repair, we refund your payment';

function loadBuilder() {
  const start = wizardJs.indexOf('function buildPriceTrustBlock(');
  const end = wizardJs.indexOf('\n  }\n', start);
  assert.ok(start >= 0 && end > start, 'buildPriceTrustBlock not found');
  const src = wizardJs.slice(start, end + 4);
  const ctx = {
    partsClaimLabel: () => 'Genuine parts',
    turnaroundClaimLabel: () => 'Same day',
    needsAppleFaceIdModule: () => false,
    esc: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
    // Default copy mode (copy_mode setting): wording unchanged.
    ADS_FIX: false,
    fx: (text) => text,
    S: {}
  };
  vm.createContext(ctx);
  vm.runInContext(src + '\nthis.buildPriceTrustBlock = buildPriceTrustBlock;', ctx);
  return ctx.buildPriceTrustBlock;
}

describe('No fix, no fee reassurance', () => {
  const build = loadBuilder();

  it('repair quote: both lines sit inside qwPriceBigWrap, after the price and before Klarna', () => {
    const html = build('iPhone', 'iPhone 15', { gate: true, priceHtml: '£199' });
    const wrapStart = html.indexOf('id="qwPriceBigWrap" hidden');
    const price = html.indexOf('id="qwPriceBig"');
    const title = html.indexOf(TITLE);
    const sub = html.indexOf(SUB);
    const priceTrustClose = html.indexOf('<div class="qw-klarna-line"');
    assert.ok(wrapStart >= 0, 'gated wrap missing');
    assert.ok(price > wrapStart && title > price && sub > title, 'order must be price, title, sub');
    assert.ok(sub < priceTrustClose, 'lines must sit above the Klarna row');
    // Still inside the gated wrap: the wrap closes after the reassurance block.
    const between = html.slice(wrapStart, priceTrustClose);
    assert.ok(between.includes(TITLE) && between.includes(SUB));
    assert.equal(html.split(TITLE).length - 1, 1, 'title rendered once');
  });

  it('repair quote without gate still shows the lines after the price', () => {
    const html = build('MacBook', 'MacBook Air', { priceHtml: '£299' });
    assert.ok(html.indexOf(TITLE) > html.indexOf('id="qwPriceBig"'));
    assert.ok(html.includes(SUB));
  });

  it('diagnostic quote never shows the lines', () => {
    const html = build('MacBook', 'MacBook Pro', { gate: true, diagnostic: true, priceHtml: '£49' });
    assert.ok(!html.includes(TITLE));
    assert.ok(!html.includes('qw-nofix'));
  });

  it('copy uses the curly apostrophe and no dashes', () => {
    assert.ok(wizardJs.includes(SUB));
    const dashes = [0x2013, 0x2014].map((c) => String.fromCharCode(c));
    dashes.forEach((d) => assert.ok(!(TITLE + SUB).includes(d), 'no en or em dash'));
  });

  it('styles reuse the trust-title / trust-sub type, weights 400 and 600 only', () => {
    const block = wizardCss.slice(wizardCss.indexOf('.qw-nofix {'), wizardCss.indexOf('.qw-price-gate--inline {'));
    assert.match(block, /\.qw-nofix-title \{\s*font: 600 13px\/1\.25 var\(--font-sans\);\s*color: var\(--qw-text\);/);
    assert.match(block, /\.qw-nofix-sub \{\s*font: 400 12px\/1\.3 var\(--font-sans\);\s*color: var\(--qw-text-muted\);/);
    assert.ok(!/border\s*:/.test(block), 'no border');
    assert.ok(!/text-transform/.test(block), 'no uppercase');
  });
});
