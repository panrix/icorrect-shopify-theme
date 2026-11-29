/**
 * MacBook screen service ads page (/pages/macbook-screen-service) guard tests.
 *
 * Fails if any new page file (ads layout, page template, mss- sections and
 * assets) contains the word "repair" in any form, an em or en dash, or banned
 * ad copy words; if the layout lacks the noindex meta; or if any quote wizard
 * file differs from origin/main.
 *
 * Run: node --test scripts/courier/mss-ad-page.test.js
 */
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const LAYOUT = 'layout/ads-landing.liquid';
const TEMPLATE = 'templates/page.macbook-screen-service.json';

function listPrefixed(dir, prefix) {
  return fs
    .readdirSync(path.join(root, dir))
    .filter((f) => f.startsWith(prefix))
    .map((f) => `${dir}/${f}`);
}

const MSS_SECTIONS = listPrefixed('sections', 'mss-');
const MSS_ASSETS = listPrefixed('assets', 'mss-');
const NEW_FILES = [LAYOUT, TEMPLATE, ...MSS_SECTIONS, ...MSS_ASSETS];
const COPY_FILES = [LAYOUT, TEMPLATE, ...MSS_SECTIONS];

const REPAIR_RE = /repair/i;
const DASH_RE = /[–—]/;

/* Banned ad copy (PLAN copy rules, claims C1, C7, C14, C15, C16, C19). Checked in
   Liquid and JSON only, where the visible copy lives. */
const BANNED_COPY = [
  /\bdeposits?\b/i,
  /walk-?in/i,
  /drop-?in/i,
  /drop-?off/i,
  /same[ -]day/i,
  /\bexpress\b/i,
  /\bfast\b/i,
  /\bgenuine\b/i,
  /\boriginal\b/i,
  /apple parts/i,
  /\bauthori[sz]ed\b/i,
  /\bcertified\b/i,
  /\bofficial\b/i,
  /genius bar/i,
  /free diagnos/i,
  /visit us/i,
];

const QUOTE_WIZARD_FILES = [
  'sections/quote-wizard.liquid',
  'assets/quote-wizard.js',
  'assets/quote-wizard.css',
  'assets/quote-wizard-walkin.js',
  'assets/wizard-prefill.js',
  'assets/courier-pricing.js',
  'assets/courier-slots.js',
  'assets/repair-catalogue.js',
  'assets/quoted-repair-stamp.js',
  'assets/repair-journey.js',
];

function gitHasRef(ref) {
  try {
    execFileSync('git', ['rev-parse', '--verify', '--quiet', ref], { cwd: root, stdio: 'ignore' });
    return true;
  } catch (e) {
    return false;
  }
}

describe('MacBook screen service ads page: files', () => {
  it('has the layout, template, sections and assets', () => {
    assert.ok(fs.existsSync(path.join(root, LAYOUT)), 'layout missing');
    assert.ok(fs.existsSync(path.join(root, TEMPLATE)), 'template missing');
    assert.ok(MSS_SECTIONS.length >= 9, `expected mss- sections, got ${MSS_SECTIONS.length}`);
    assert.ok(MSS_ASSETS.includes('assets/mss-ad-page.css'));
    assert.ok(MSS_ASSETS.includes('assets/mss-ad-page.js'));
  });

  it('no new file name contains repair', () => {
    for (const f of NEW_FILES) assert.ok(!REPAIR_RE.test(f), `file name has repair: ${f}`);
  });

  for (const f of NEW_FILES) {
    it(`${f}: no repair in any form`, () => {
      const lines = read(f).split('\n');
      const hits = lines
        .map((l, i) => [i + 1, l])
        .filter(([, l]) => REPAIR_RE.test(l))
        .map(([n, l]) => `${n}: ${l.trim().slice(0, 120)}`);
      assert.deepEqual(hits, [], `${f} contains repair:\n${hits.join('\n')}`);
    });

    it(`${f}: no em or en dash`, () => {
      assert.ok(!DASH_RE.test(read(f)), `${f} contains an em or en dash`);
    });
  }

  for (const f of COPY_FILES) {
    it(`${f}: no banned ad copy words`, () => {
      const src = read(f);
      const hits = BANNED_COPY.filter((re) => re.test(src)).map(String);
      assert.deepEqual(hits, [], `${f} has banned words: ${hits.join(', ')}`);
    });

    it(`${f}: never prints Shopify product titles`, () => {
      assert.ok(!/product\.title|\.products\b|all_products/.test(read(f)), `${f} reads product titles`);
    });
  }
});

describe('MacBook screen service ads page: layout', () => {
  const layout = read(LAYOUT);

  it('always prints noindex, nofollow, outside any condition', () => {
    const meta = '<meta name="robots" content="noindex, nofollow">';
    assert.ok(layout.includes(meta));
    const head = layout.slice(layout.indexOf('<head>'), layout.indexOf(meta));
    const opens = (head.match(/\{%-?\s*(if|unless|case)\b/g) || []).length;
    const closes = (head.match(/\{%-?\s*(endif|endunless|endcase)\b/g) || []).length;
    assert.equal(opens, closes, 'noindex meta sits inside a Liquid condition');
  });

  it('has no header or footer section groups (no site menus)', () => {
    assert.ok(!/\{%\s*sections\s+'header-group'/.test(layout));
    assert.ok(!/\{%\s*sections\s+'footer-group'/.test(layout));
    assert.ok(!/main-menu|mega/.test(layout));
  });

  it('drops the global JSON-LD snippets', () => {
    assert.ok(!/render 'icorrect-seo-schema'/.test(layout));
    assert.ok(!/render 'icorrect-faq-page-schema'/.test(layout));
    assert.ok(!/render 'icorrect-localbusiness-schema'/.test(layout));
  });

  it('keeps analytics, cookie banner, attribution and the head hook', () => {
    for (const needle of [
      '{{ content_for_header }}',
      'G-YHN7YHZNM8',
      'posthog.init(',
      "'cookie-banner-compact.js'",
      "render 'meta-pixel-attribution'",
      "render 'quote-attribution'",
      "render 'posthog-tracking'",
      "render 'posthog-page-context'",
      "'ic-brand.css'",
      "'mss-ad-page.css'",
      "'mss-ad-page.js'",
      '{{ content_for_layout }}',
    ]) {
      assert.ok(layout.includes(needle), `layout missing ${needle}`);
    }
  });

  it('sets the agreed meta title and description', () => {
    assert.ok(layout.includes("'MacBook Screen Replacement London | iCorrect'"));
    assert.ok(layout.includes("'New screen fitted to your MacBook Air or Pro. Exact price for your model, collected from your office or home across London, 2-year warranty.'"));
  });

  it('short footer links About, Terms, Privacy and contact', () => {
    for (const href of ['/pages/about-us', '/policies/terms-of-service', '/policies/privacy-policy', 'tel:+442070998517', 'mailto:support@icorrect.co.uk']) {
      assert.ok(layout.includes(`href="${href}"`), `footer missing ${href}`);
    }
  });
});

describe('MacBook screen service ads page: template', () => {
  const tpl = JSON.parse(read(TEMPLATE));

  it('uses the ads-landing layout', () => {
    assert.equal(tpl.layout, 'ads-landing');
  });

  it('every section type exists', () => {
    for (const [id, s] of Object.entries(tpl.sections)) {
      assert.ok(fs.existsSync(path.join(root, `sections/${s.type}.liquid`)), `${id}: sections/${s.type}.liquid missing`);
    }
  });

  it('page order: hero, how it works, faults, quote, no fix line, reviews, warranty, FAQs, closing', () => {
    const types = tpl.order.map((id) => tpl.sections[id].type);
    assert.deepEqual(types, [
      'mss-hero',
      'mss-process-timeline',
      'mss-faults',
      'mss-quote-intro',
      'quote-wizard',
      'mss-no-fix',
      'mss-reviews',
      'mss-warranty',
      'mss-faqs',
      'mss-closing-cta',
    ]);
  });

  it('embeds the live quote wizard preset to MacBook screen', () => {
    const qw = Object.values(tpl.sections).find((s) => s.type === 'quote-wizard');
    assert.equal(qw.settings.prefill_device, 'macbook');
    assert.equal(qw.settings.prefill_fault, 'screen');
    assert.equal(qw.settings.show_map, false);
    assert.equal(qw.settings.skip_to_service, false);
  });

  it('prints the no fix, no fee line exactly, with a curly apostrophe', () => {
    const nf = Object.values(tpl.sections).find((s) => s.type === 'mss-no-fix');
    assert.equal(nf.settings.lead, 'No fix, no fee.');
    assert.equal(nf.settings.body, 'If we can’t fix it, we refund your payment.');
  });

  it('H1 is the agreed heading', () => {
    const hero = Object.values(tpl.sections).find((s) => s.type === 'mss-hero');
    assert.equal(hero.settings.heading, 'A new screen for your MacBook');
  });

  it('types no review rating or count', () => {
    const src = read(TEMPLATE) + MSS_SECTIONS.map(read).join('\n');
    assert.ok(!/\b4\.[0-9]\b/.test(src), 'typed rating found');
    assert.ok(!/\b\d{3,}\+?\s*(google\s*)?reviews/i.test(src), 'typed review count found');
  });

  it('types no price', () => {
    const src = read(TEMPLATE) + MSS_SECTIONS.map(read).join('\n');
    assert.ok(!/£\s?\d/.test(src), 'typed price found');
  });
});

describe('MacBook screen service ads page: sections and assets', () => {
  for (const f of MSS_SECTIONS) {
    it(`${f}: valid schema JSON scoped to .mss-ad`, () => {
      const m = read(f).match(/\{%\s*schema\s*%\}([\s\S]*?)\{%\s*endschema\s*%\}/);
      assert.ok(m, 'schema missing');
      const schema = JSON.parse(m[1]);
      assert.equal(schema.class, 'mss-ad');
      assert.ok(schema.name.length <= 25, `schema name over 25 characters: ${schema.name}`);
      for (const p of schema.presets || []) assert.ok(p.name.length <= 25, `preset name over 25 characters: ${p.name}`);
      for (const st of schema.settings || []) {
        if ('default' in st) assert.notEqual(st.default, '', `setting ${st.id} has a blank default`);
      }
    });
  }

  it('JS parses', () => {
    assert.doesNotThrow(() => new vm.Script(read('assets/mss-ad-page.js')));
  });

  it('CSS is scoped to .mss-ad or the ads layout body', () => {
    const css = read('assets/mss-ad-page.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors = css
      .split('}')
      .map((r) => {
        const parts = r.split('{');
        return parts.length > 1 ? parts[parts.length - 2].trim() : '';
      })
      .filter((s) => s && !s.startsWith('@') && !/^(from|to|\d+%)$/.test(s));
    for (const group of selectors) {
      for (const sel of group.split(',').map((s) => s.trim()).filter(Boolean)) {
        assert.ok(/^(\.mss-ad\b|body\.mss-ad-body\b)/.test(sel), `unscoped selector: ${sel}`);
      }
    }
  });
});

describe('MacBook screen service ads page: live files untouched', () => {
  const hasMain = gitHasRef('origin/main');

  it('quote wizard files are byte-identical to origin/main', { skip: !hasMain && 'origin/main not available' }, () => {
    const out = execFileSync('git', ['diff', '--name-only', 'origin/main', '--', ...QUOTE_WIZARD_FILES], { cwd: root, encoding: 'utf8' }).trim();
    assert.equal(out, '', `quote wizard files changed:\n${out}`);
  });

  it('branch only adds files (no existing file changed)', { skip: !hasMain && 'origin/main not available' }, () => {
    const out = execFileSync('git', ['diff', '--name-status', 'origin/main'], { cwd: root, encoding: 'utf8' }).trim();
    const changed = out.split('\n').filter(Boolean).filter((l) => !l.startsWith('A\t'));
    assert.deepEqual(changed, [], `existing files changed:\n${changed.join('\n')}`);
  });
});
