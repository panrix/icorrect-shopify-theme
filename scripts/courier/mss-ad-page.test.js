/**
 * MacBook screen service ads page (/pages/macbook-screen-service) guard tests.
 *
 * Fails if any new page file (ads layout, page template, mss- sections and
 * assets) contains the word "repair" in any form, an em or en dash, or banned
 * ad copy words; or if the layout lacks the noindex meta.
 *
 * Content checks only, so later PRs that edit existing files still pass. The
 * PR-time checks (quote wizard unchanged, branch only adds files) live in
 * scripts/one-off/mss-ad-page-pr-check.js and are not part of this suite.
 *
 * Run: node --test scripts/courier/mss-ad-page.test.js
 */
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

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
const DASH_RE = /[\u2013\u2014]|&[nm]dash;|&#821[12];|&#x201[34];/i;
// The panels are genuine Apple displays reclaimed from genuine MacBooks (C1,
// Ricky 29 Nov 2026), so "new" stays out of every display claim.
const NEW_CLAIM_RE = /\bnew (screen|display|panel|genuine)\b/i;

/* Banned ad copy (PLAN copy rules, claims C7, C14, C15, C16, C19). Checked in
   Liquid and JSON only, where the visible copy lives. "Genuine" is allowed since
   round 3 (C1 answered by Ricky: genuine Apple displays). "Original" is allowed
   only for the customer's own lid and aluminium shell. No deposit wording at
   all (Ricky 29 Nov 2026, round 4). British spelling: Polariser. */
const BANNED_COPY = [
  /deposit/i,
  /polarizer/i,
  /walk-?in/i,
  /drop-?in/i,
  /drop-?off/i,
  /same[ -]day/i,
  /\bexpress\b/i,
  /\bfast\b/i,
  /\boriginal\b(?! (lid|aluminium)\b)/i,
  /apple parts/i,
  /\bauthori[sz]ed\b/i,
  /\bcertified\b/i,
  /\bofficial\b/i,
  /genius bar/i,
  /free diagnos/i,
  /visit us/i,
  /fitzrovia workshop/i,
  /\(open /i,
  /\bnew (screen|display)\b/i,
];


describe('MacBook screen service ads page: files', () => {
  it('has the layout, template, sections and assets', () => {
    assert.ok(fs.existsSync(path.join(root, LAYOUT)), 'layout missing');
    assert.ok(fs.existsSync(path.join(root, TEMPLATE)), 'template missing');
    assert.ok(MSS_SECTIONS.length >= 8, `expected mss- sections, got ${MSS_SECTIONS.length}`);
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

    it(`${f}: no em or en dash (characters or entities)`, () => {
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
    assert.ok(layout.includes("'MacBook Screen Replacement London | Genuine Apple Displays | iCorrect'"));
    assert.ok(layout.includes("'Genuine Apple MacBook screen panel replacement in London and across the UK. We replace the display panel only, keeping your original lid, backed by a 2-year warranty.'"));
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

  it('page order: hero, how it works, faults, quote, reviews, warranty, FAQs, closing', () => {
    const types = tpl.order.map((id) => tpl.sections[id].type);
    assert.deepEqual(types, [
      'mss-hero',
      'mss-process-timeline',
      'mss-faults',
      'mss-quote-intro',
      'quote-wizard',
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

  it('turns off the wizard drop-off option (C15 not allowed)', () => {
    const qw = Object.values(tpl.sections).find((s) => s.type === 'quote-wizard');
    assert.equal(qw.settings.enable_drop_off, false);
  });

  it('sets no dead wizard settings (the wizard never renders subheading)', () => {
    const qw = Object.values(tpl.sections).find((s) => s.type === 'quote-wizard');
    assert.ok(!('subheading' in qw.settings), 'subheading is ignored by the wizard; remove it');
  });

  it('no fix, no fee shows once: the wizard line (copy_mode ads_fix), not a page section (N3)', () => {
    const qw = Object.values(tpl.sections).find((s) => s.type === 'quote-wizard');
    assert.equal(qw.settings.copy_mode, 'ads_fix');
    assert.ok(!Object.values(tpl.sections).some((s) => s.type === 'mss-no-fix'), 'duplicate no-fix section');
    const faqs = Object.values(tpl.sections).find((s) => s.type === 'mss-faqs');
    const answers = Object.values(faqs.blocks).map((b) => b.settings.answer);
    assert.ok(answers.includes('No fix, no fee. If we can’t fix it, we refund your payment.'));
  });

  it('H1 and hero lead lead with the genuine Apple display (ICO-11 wording)', () => {
    const hero = Object.values(tpl.sections).find((s) => s.type === 'mss-hero');
    assert.equal(hero.settings.heading, 'A genuine Apple display for your MacBook');
    assert.equal(
      hero.settings.lead,
      'Cracked, flickering, or blank display? We replace the genuine Apple display panel only, keeping your original lid, camera, and hinges, backed by a 2-year warranty.'
    );
  });

  it('first FAQ answers the genuine display question', () => {
    const faqs = Object.values(tpl.sections).find((s) => s.type === 'mss-faqs');
    const first = faqs.blocks[faqs.block_order[0]].settings;
    assert.equal(first.question, 'Do you use genuine Apple displays?');
    assert.match(first.answer, /^Yes\. We fit genuine Apple displays reclaimed from genuine MacBooks/);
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

describe('MacBook screen service ads page: claims', () => {
  // C1: genuine Apple displays reclaimed from genuine MacBooks, so never "new".
  for (const f of COPY_FILES) {
    it(`${f}: no "new screen" claim`, () => {
      const hits = read(f)
        .split('\n')
        .map((l, i) => [i + 1, l])
        .filter(([, l]) => NEW_CLAIM_RE.test(l))
        .map(([n, l]) => `${n}: ${l.trim().slice(0, 120)}`);
      assert.deepEqual(hits, [], `${f} claims a new screen:\n${hits.join('\n')}`);
    });
  }
});

describe('MacBook screen service ads page: filtered reviews', () => {
  const section = read('sections/mss-reviews.liquid');
  const js = read('assets/mss-ad-page.js');

  function loadFilter() {
    const win = {};
    const doc = {
      readyState: 'complete',
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
    };
    win.window = win;
    win.document = doc;
    win.addEventListener = () => {};
    vm.runInNewContext(js, win);
    return win.mssAdPage;
  }

  it('the section no longer prints the Trustindex loader (the page JS loads it after filtering)', () => {
    assert.ok(!/<script[^>]+trustindex\.io\/loader\.js/.test(section), 'loader script tag still in the section');
    assert.match(section, /data-mss-ti-widget="\{\{ ti_widget_id \| escape \}\}"/);
    assert.match(section, /class="trustindex-slot is-filtering"/);
  });

  it('the fallback is a plain Google reviews link', () => {
    assert.match(section, /"default": "Read our Google reviews"/);
    assert.match(section, /<p class="trustindex-fallback" id="trustindex-fallback" hidden>\s*<a\b/);
  });

  it('flags every word on the round 4 list and visit wording, any case', () => {
    const { isFlaggedReview } = loadFilter();
    const flagged = [
      'Great REPAIR', 'they repaired it', 'two repairs', 'repairing my Mac',
      'I could drop in', 'a drop-in place', 'I dropped in at lunch',
      'easy drop off', 'drop-off was quick', 'just walk in', 'walk-in service',
      'better than the Genius Bar', 'done same day', 'same-day turnaround',
      'original part', 'Original Parts used', 'my new screen', 'no deposit',
      'cheaper than the Apple Store', 'Apple authorised', 'authorized centre', 'certified techs',
      'I came in with a Macbook Air', 'popped in at lunch', 'walked in off the street', 'stopped by the office',
      'helpful in store', 'met them in person', 'I visited the shop',
      'I dropped it off at their shop', 'dropped my MacBook off in the morning', 'dropping it off was easy',
      'I dropped by on Saturday', 'took my laptop there', 'took it in on Monday', 'brought it in and they fixed it',
      'brought my Mac to their shop', 'visited their London shop', 'visited iCorrect in Kings Cross',
      'went to their office', 'walking in was easy', 'popped into the shop', 'called in at lunch', 'came by the shop', 'in-store',
      'Dropped the laptop at their office and it was ready', 'I came in on Saturday', 'I went into the shop', 'I called into the shop',
      'I took my MacBook to iCorrect', 'went to iCorrect', 'left the laptop at their office', 'handed it in at the counter',
    ];
    for (const t of flagged) assert.equal(isFlaggedReview(t), true, `should flag: ${t}`);
  });

  it('keeps clean reviews', () => {
    const { isFlaggedReview, minCleanReviews } = loadFilter();
    const clean = [
      'Fixed a cracked screen on my MacBook Air. Great service.',
      'Replacement of MacBook screen completed in 48 hours and all working perfectly.',
      'Trustindex verifies that the original source of the review is Google.',
      'They sent it back in a good care package.',
      'Dropped it into the post and it came back fixed.',
      'it took 2 days in total', 'took the time to explain', 'took my call and arranged collection', 'sent it in by courier',
      'came back in a sturdy box', 'I took it to the post office', 'dropped it into a DPD shop',
      'Packaging it came in was extremely secure', 'it came in perfect condition', 'the courier came by at 10am',
      'I called in the morning and they collected it', 'I was called by Michael', 'they went into great detail', 'will come in handy',
      'sent it to iCorrect by courier', 'dropped it at the post office', 'the box came in the post', 'I called in sick', 'I went with iCorrect',
    ];
    for (const t of clean) assert.equal(isFlaggedReview(t), false, `should keep: ${t}`);
    assert.equal(minCleanReviews, 3);
  });

  it('removes cards (never hides them), waits 3 seconds at most, and blocks the full-widget swap', () => {
    assert.match(js, /removeChild\(cards\[i\]\)/);
    assert.match(js, /REVIEWS_TIMEOUT_MS = 3000/);
    assert.match(js, /new MutationObserver\(/);
    assert.match(js, /widget\.isContentChecked = true/);
    assert.ok(!/ti-review-item[^\n]*style\.display\s*=\s*["']none/.test(js), 'hides cards instead of removing them');
  });

  it('shows the live Trustindex rating header (never typed), and checks it like a card', () => {
    const css = read('assets/mss-ad-page.css');
    const hidden = [...css.matchAll(/([^{}]+)\{[^}]*display:\s*none/g)].map((m) => m[1]);
    for (const sel of hidden) {
      assert.ok(!/\.ti-widget-header\s*(,|$)|\.ti-header\s*(,|$)/.test(sel.trim()), `rating header hidden by: ${sel.trim()}`);
    }
    assert.match(js, /querySelector\("\.ti-widget-header"\)/);
    assert.match(js, /\.ti-review-item, \.ti-widget-header/);
    assert.ok(!/4\.8|760/.test(section), 'typed rating or count in the section');
  });

  it('starts the 3 second clock when the slot nears the viewport, not at page load', () => {
    assert.match(js, /REVIEWS_NEAR_MARGIN = "\d+px 0px"/);
    assert.match(js, /new IntersectionObserver\([\s\S]*?startClock\(\)[\s\S]*?rootMargin: REVIEWS_NEAR_MARGIN/);
    const clock = js.indexOf('timer = window.setTimeout');
    assert.ok(clock > js.indexOf('function startClock()'), 'the timer is not started inside startClock');
  });

  it('prints a no-JavaScript Google reviews link', () => {
    assert.match(section, /<noscript>[\s\S]*#trustindex-reviews-slot \{ display: none; \}[\s\S]*class="text-link"[\s\S]*fallback_text[\s\S]*<\/noscript>/);
  });
});
