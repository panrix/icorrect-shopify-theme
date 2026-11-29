/**
 * Quote wizard copy_mode (section setting): 'default' | 'ads_fix'.
 *
 * Default: every page renders exactly what main renders. The builder outputs
 * are compared with a fixture rendered from the main branch source
 * (scripts/one-off/wizard-copy-mode-fixture.js), and the section Liquid with
 * the copy_mode lines taken out must hash to main's file.
 *
 * ads_fix (MacBook screen ads page only): no "repair" in any form, no "same
 * day", no typed review score, no "Original parts"; products and cart lines
 * unchanged.
 *
 * Run: node --test scripts/courier/wizard-copy-mode.test.js
 */
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadWizard, renderCases, CASES, M2 } = require('./wizard-copy-mode.harness.js');

const root = path.join(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const js = read('assets/quote-wizard.js');
const liquid = read('sections/quote-wizard.liquid');
const fixture = JSON.parse(read('scripts/courier/fixtures/wizard-copy-mode-default.json'));

const REPAIR_RE = /repair/i;
const SAME_DAY_RE = /same[\s-]?day/i;

// Every literal passed to fx('...') in the wizard source.
function fxLiterals() {
  const out = [];
  const re = /\bfx\('((?:[^'\\]|\\.)*)'\)/g;
  let m;
  while ((m = re.exec(js))) out.push(vm.runInNewContext(`'${m[1]}'`));
  return out;
}

// Section Liquid with the copy_mode additions taken out (default branch only).
function stripCopyMode(src) {
  return src
    .replace(`{% if section.settings.copy_mode == 'ads_fix' %}  copyMode: "ads_fix",\n{% endif %}`, '')
    .replace(
      `{% if section.settings.copy_mode == 'ads_fix' %}Screen replacement quote{% else %}Repair quote wizard{% endif %}`,
      'Repair quote wizard'
    )
    .replace(
      /\n {10}if section\.settings\.copy_mode == 'ads_fix'\n {12}assign qw_sub = '[^'\n]*'\n {10}endif/,
      ''
    )
    .replace(/\n {4}\{\n {6}"type": "select",\n {6}"id": "copy_mode",[\s\S]*?\n {4}\},/, '');
}

describe('quote wizard copy_mode: default is unchanged', () => {
  it('fixture was rendered from main', () => {
    assert.match(fixture.base, /^[0-9a-f]{40}$/);
    assert.deepEqual(Object.keys(fixture.cases), CASES.map((c) => c[0]));
  });

  const current = renderCases(js, null);
  for (const [name] of CASES) {
    it(`${name}: identical to main`, () => {
      assert.equal(current[name], fixture.cases[name]);
    });
  }

  it("an unknown copy_mode value behaves like default", () => {
    const other = renderCases(js, 'something_else');
    for (const [name] of CASES) assert.equal(other[name], fixture.cases[name], name);
  });

  it('fx, fxTitle and fxJourney return their input unchanged', () => {
    const { api } = loadWizard(js, null);
    for (const t of fxLiterals()) assert.equal(api.fx(t), t);
    const title = `${M2} Screen Repair (Genuine Display)`;
    assert.equal(api.fxTitle(title), title);
    const model = { steps: [{ title: 'We repair', meta: 'After repair' }], note: 'x' };
    assert.deepEqual(api.fxJourney(JSON.parse(JSON.stringify(model))), model);
  });

  it('section Liquid without the copy_mode lines is byte-identical to main', () => {
    const hash = crypto.createHash('sha256').update(stripCopyMode(liquid)).digest('hex');
    assert.equal(hash, fixture.liquidSha256);
  });

  it('copy_mode setting: select, default "default"', () => {
    const schema = JSON.parse(liquid.match(/\{%\s*schema\s*%\}([\s\S]*?)\{%\s*endschema\s*%\}/)[1]);
    const setting = schema.settings.find((s) => s.id === 'copy_mode');
    assert.ok(setting, 'copy_mode setting missing');
    assert.equal(setting.type, 'select');
    assert.equal(setting.default, 'default');
    assert.deepEqual(setting.options.map((o) => o.value), ['default', 'ads_fix']);
  });

  it('only the MacBook screen ads page sets copy_mode, and to ads_fix', () => {
    const files = fs
      .readdirSync(path.join(root, 'templates'))
      .filter((f) => f.endsWith('.json'))
      .map((f) => `templates/${f}`)
      .concat(fs.readdirSync(path.join(root, 'sections')).filter((f) => f.endsWith('.json')).map((f) => `sections/${f}`));
    const setters = files.filter((f) => read(f).includes('"copy_mode"'));
    assert.deepEqual(setters, ['templates/page.macbook-screen-service.json']);
    const tpl = JSON.parse(read('templates/page.macbook-screen-service.json'));
    const qw = Object.values(tpl.sections).find((s) => s.type === 'quote-wizard');
    assert.equal(qw.settings.copy_mode, 'ads_fix');
  });
});

describe('quote wizard copy_mode: ads_fix wording', () => {
  const ads = renderCases(js, 'ads_fix');

  for (const [name] of CASES) {
    it(`${name}: no repair, no same day, no typed score, no "Original parts"`, () => {
      const html = ads[name];
      assert.ok(!REPAIR_RE.test(html), `repair in ${name}`);
      assert.ok(!SAME_DAY_RE.test(html), `same day in ${name}`);
      assert.ok(!/4\.8|750\+/.test(html), `typed score in ${name}`);
      assert.ok(!/Original parts/i.test(html), `Original parts in ${name}`);
    });
  }

  it('screen quote: the part is the genuine Apple display, the no-fix line says fix it', () => {
    const html = ads['trust: screen, gated, M2'];
    assert.ok(html.includes('Genuine Apple display'));
    assert.ok(html.includes('If we can’t fix it, we refund your payment'));
    assert.ok(html.includes('Typical turnaround'));
    assert.ok(!html.includes('qw-trust-reviews'), 'typed review cell still rendered');
  });

  it('mail-in explainer uses the fix wording from the brief', () => {
    const html = ads['mail-in explainer: free'];
    assert.ok(html.includes('We fix devices from all over the UK by post.'));
    assert.ok(html.includes('We fix it and return it'));
  });

  it('every fx() literal in the wizard comes out without repair', () => {
    const { api } = loadWizard(js, 'ads_fix');
    const lits = fxLiterals();
    assert.ok(lits.length >= 14, `expected the fx call sites, got ${lits.length}`);
    for (const t of lits) assert.ok(!REPAIR_RE.test(api.fx(t)), `still has repair: ${api.fx(t)}`);
  });

  it('every issue copy line (all devices) comes out without repair', () => {
    const start = js.indexOf('  var TS = {');
    const end = js.indexOf('\n  };\n', start);
    const TS = vm.runInNewContext(`(${js.slice(start + '  var TS = '.length, end + 4)})`);
    const { api } = loadWizard(js, 'ads_fix');
    let n = 0;
    for (const faults of Object.values(TS)) {
      for (const issues of Object.values(faults)) {
        for (const iss of issues) {
          for (const key of ['copy', 'likelyCopy']) {
            if (typeof iss[key] !== 'string') continue;
            n++;
            assert.ok(!REPAIR_RE.test(api.fx(iss[key])), `${iss.label}: ${api.fx(iss[key])}`);
          }
        }
      }
    }
    assert.ok(n > 100, `expected the issue copy, got ${n}`);
  });

  it('quote card title: display label only, no repair', () => {
    const { api } = loadWizard(js, 'ads_fix');
    assert.equal(
      api.fxTitle(`${M2} Screen Repair (Genuine Display)`),
      `${M2} Genuine Display Screen Replacement`
    );
    assert.equal(api.fxTitle('MacBook Pro 13-inch A1708 (2016) Dustgate Repair'), 'MacBook Pro 13-inch A1708 (2016) Dustgate Fix');
    assert.equal(api.fxTitle('MacBook Pro 15-inch A1707 (2016) Flexgate Repair'), 'MacBook Pro 15-inch A1707 (2016) Flexgate Fix');
  });

  it('the cart and checkout keep the real product title and properties', () => {
    assert.ok(js.includes("'<h3 class=\"qw-res-h\">' + esc(fxTitle(product.title)) + '</h3>'"));
    assert.equal((js.match(/fxTitle\(/g) || []).length, 2, 'fxTitle used outside the quote card heading');
    assert.ok(js.includes("'Repair Type': repairTypeLabel"), 'cart property renamed');
    assert.ok(js.includes("wireEmailQuote(container, product.title,"), 'email quote title changed');
  });

  it('timeline: genuine display step on a screen quote, fix wording otherwise (real journey models)', () => {
    const lib = require('../../assets/repair-journey.js');
    const collect = new Date('2026-12-01T10:00:00Z');
    const models = [
      lib.courierRepairJourney('macbook', collect, {}),
      lib.courierRepairJourney('macbook', null, {}),
      lib.mailinRepairJourney('macbook', collect, {}),
      lib.courierDiagnosticJourney(collect),
      lib.mailinDiagnosticJourney(collect),
    ];
    for (const repairType of ['screen', 'dustgate', 'diagnostic']) {
      const { api, S } = loadWizard(js, 'ads_fix');
      S.repairType = repairType;
      for (const m of models) {
        const out = api.fxJourney(JSON.parse(JSON.stringify(m)));
        // Visible parts only (kind is an internal key).
        const text = JSON.stringify({ steps: out.steps, note: out.note });
        assert.ok(!REPAIR_RE.test(text), `${repairType}: ${text}`);
        if (m.steps.some((s) => s.title === 'We repair')) {
          const want = repairType === 'screen' ? 'We fit your genuine display' : 'We fix it';
          assert.ok(out.steps.some((s) => s.title === want), `${repairType}: ${want} missing`);
        }
      }
    }
  });

  it('result heading: screen replacement quote on a screen quote', () => {
    assert.ok(js.includes("(ADS_FIX ? (iss.repairType === 'screen' ? 'Your screen replacement quote' : 'Your quote') : 'Your repair quote')"));
  });

  it('section Liquid: ads_fix aria label and courier subline have no repair or same day', () => {
    assert.ok(liquid.includes(`{% if section.settings.copy_mode == 'ads_fix' %}Screen replacement quote{% else %}Repair quote wizard{% endif %}`));
    const sub = liquid.match(/if section\.settings\.copy_mode == 'ads_fix'\n\s+assign qw_sub = '([^']*)'/);
    assert.ok(sub, 'ads_fix subline missing');
    assert.equal(sub[1], 'Courier collection in London, tracked mail-in across the UK.');
    assert.ok(!REPAIR_RE.test(sub[1]) && !SAME_DAY_RE.test(sub[1]));
    assert.ok(liquid.includes(`{% if section.settings.copy_mode == 'ads_fix' %}  copyMode: "ads_fix",\n{% endif %}`));
  });

  it('no em or en dashes in the new copy', () => {
    const { api } = loadWizard(js, 'ads_fix');
    const all = fxLiterals().map(api.fx).join('\n') + Object.values(ads).join('\n');
    assert.ok(!/[\u2013\u2014]/.test(all));
  });
});
