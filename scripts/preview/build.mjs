#!/usr/bin/env node
/*
 * Static preview of the quote wizard and MacBook pillar pages for Vercel (preview links per branch).
 *
 * Renders sections/quote-wizard.liquid and sections/macbook-pillar-page.liquid with the repo catalogue,
 * copies the theme assets, and writes product JSON so the wizard runs without Shopify.
 *
 * Vercel project settings:
 *   Install command:  npm i --no-save --no-package-lock liquidjs@10
 *   Build command:    node scripts/preview/build.mjs
 *   Output directory: preview-dist
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Liquid } from 'liquidjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'preview-dist');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const write = (p, s) => {
  const f = path.join(OUT, p);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, s);
};

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

/* ---- Branch label (Vercel sets these on git deployments) ---- */
const branch = process.env.VERCEL_GIT_COMMIT_REF || 'local';
const sha = (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7);

/* ---- Assets ---- */
fs.cpSync(path.join(ROOT, 'assets'), path.join(OUT, 'assets'), {
  recursive: true,
  filter: (src) => fs.statSync(src).isDirectory() || !/\.liquid$/.test(src),
});

/* ---- Catalogue: models for the wizard menus, products for /products/<handle>.json ---- */
const cat = JSON.parse(read('assets/repair-catalogue-map.json'));
const products = new Map();
const exportFile = 'data/shopify-catalogue-2026-09-11.json';
if (fs.existsSync(path.join(ROOT, exportFile))) {
  for (const p of JSON.parse(read(exportFile)).products || []) products.set(p.handle, p);
}
const groups = { macbook: new Map(), iphone: new Map(), ipad: new Map(), watch: new Map() };
const groupOf = (device, name) => {
  if (device === 'macbook') {
    const m = name.match(/^MacBook (?:Pro|Air)(?: \d+-inch)?|^MacBook \d+-inch|^MacBook/);
    return (m ? m[0] : 'MacBook').replace(/-inch/, '"');
  }
  if (device === 'iphone') return name.split(' ').slice(0, 2).join(' ');
  if (device === 'ipad') {
    const m = name.match(/^iPad (?:Pro|Air|mini)|^iPad/);
    return m ? m[0] : 'iPad';
  }
  return name.split(' ').slice(0, 3).join(' ');
};
for (const m of Object.values(cat.models || {})) {
  const g = groups[m.device];
  if (!g) continue;
  const key = groupOf(m.device, m.name);
  if (!g.has(key)) g.set(key, []);
  g.get(key).push({ title: m.name, url: '/collections/' + m.slug, links: [] });
  for (const r of Object.values(m.repairs || {})) {
    if (products.has(r.handle)) continue;
    products.set(r.handle, {
      id: r.variantId,
      title: r.title,
      handle: r.handle,
      tags: (r.tags || []).join(','),
      variants: [{ id: r.variantId, title: 'Default Title', price: Number(r.price).toFixed(2) }],
    });
  }
}
const linklist = (dev) => ({ links: [...groups[dev]].map(([title, links]) => ({ title, url: '#', links })) });
for (const [handle, p] of products) {
  write(`products/${handle}.json`, JSON.stringify({ product: p }));
  write(`products/${handle}.js`, JSON.stringify({
    ...p,
    variants: (p.variants || []).map((v) => ({ ...v, price: Math.round(parseFloat(v.price) * 100) })),
  }));
}

if (!products.has('service-adjustment')) {
  write('products/service-adjustment.js', JSON.stringify({
    id: 0,
    title: 'Service Adjustment',
    handle: 'service-adjustment',
    variants: [],
  }));
}
const engine = new Liquid({
  strictVariables: false,
  strictFilters: false,
  partials: path.join(ROOT, 'snippets'),
  extname: '.liquid',
});
engine.registerTag('style', {
  parse(tagToken, remainTokens) {
    this.templates = [];
    this.liquid.parser
      .parseStream(remainTokens)
      .on('template', (tpl) => this.templates.push(tpl))
      .on('tag:endstyle', function () { this.stop(); })
      .on('end', () => { throw new Error('unclosed style tag'); })
      .start();
  },
  *render(ctx, emitter) {
    emitter.write('<style>');
    yield this.liquid.renderer.renderTemplates(this.templates, ctx, emitter);
    emitter.write('</style>');
  },
});
engine.registerTag('paginate', {
  parse(tagToken, remainTokens) {
    this.templates = [];
    this.liquid.parser
      .parseStream(remainTokens)
      .on('template', (tpl) => this.templates.push(tpl))
      .on('tag:endpaginate', function () { this.stop(); })
      .on('end', () => { throw new Error('unclosed paginate tag'); })
      .start();
  },
  *render(ctx, emitter) {
    yield this.liquid.renderer.renderTemplates(this.templates, ctx, emitter);
  },
});
engine.registerFilter('asset_url', (v) => '/assets/' + v);
engine.registerFilter('stylesheet_tag', (v) => `<link rel="stylesheet" href="${v}">`);
engine.registerFilter('json', (v) => JSON.stringify(v === undefined ? null : v));
/* Shopify returns "549.00" for 54900 pence. Only the wizard's product context (product pages) uses it. */
engine.registerFilter('money_without_currency', (v) => (v === undefined || v === null || v === '' ? v : (Number(v) / 100).toFixed(2)));
engine.registerFilter('money_without_trailing_zeros', (v) => {
  const n = Number(v || 0) / 100;
  return '£' + (Number.isInteger(n) ? String(n) : n.toFixed(2));
});
engine.registerFilter('payment_type_svg_tag', () => read('scripts/preview/klarna.svg'));
engine.registerFilter('image_url', (v) => (v ? String(v) : ''));
const stripSchema = (s) => s.replace(/\{%-?\s*schema\s*-?%\}[\s\S]*?\{%-?\s*endschema\s*-?%\}/, '');
const source = stripSchema(read('sections/quote-wizard.liquid'));
const pillarSource = stripSchema(read('sections/macbook-pillar-page.liquid'));
const repairCollectionSource = stripSchema(read('sections/ic-repair-collection.liquid'));
const macbookProductSource = stripSchema(read('sections/ic-macbook-product.liquid'));

const baseContext = {
  linklists: {
    'wizard-macbook-models': linklist('macbook'),
    'wizard-iphone-models': linklist('iphone'),
    'wizard-ipad-models': linklist('ipad'),
    'wizard-watch-models': linklist('watch'),
  },
  request: { page_type: 'collection' },
  section: { settings: { heading: 'Get a repair quote', prefill_mode: 'auto', show_map: false } },
  all_products: {},
};

/* Stand-in cart: records what the wizard would send to Shopify. */
const cartShim = `<script>
(function () {
  var KEY = 'qwPreviewCart';
  var origFetch = window.fetch.bind(window);
  function ok(body) { return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })); }
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (/\\/cart\\/add(\\.js)?/.test(url)) {
      var body = init && init.body;
      try { body = typeof body === 'string' ? JSON.parse(body) : body; } catch (e) {}
      if (body instanceof FormData) { var o = {}; body.forEach(function (v, k) { o[k] = v; }); body = o; }
      var log = []; try { log = JSON.parse(sessionStorage.getItem(KEY) || '[]'); } catch (e) {}
      log.push({ at: new Date().toISOString(), page: location.pathname, body: body });
      sessionStorage.setItem(KEY, JSON.stringify(log));
      return ok({ items: (body && body.items) || [] });
    }
    if (/\\/cart(\\.js|\\/(clear|update|change)\\.js)/.test(url)) return ok({ items: [], item_count: 0, attributes: {} });
    return origFetch(input, init);
  };
})();
</script>`;

const banner = (title) => `<div class="pv-bar section-header"><a href="/">Quote wizard preview</a><span>${title}</span><span class="pv-ref">${branch}${sha ? ' · ' + sha : ''}</span></div>`;
const pageCss = `<style>
@font-face{font-family:"Geist";src:url("/assets/Geist-Variable.woff2") format("woff2");font-weight:100 900;font-style:normal;font-display:swap}
@font-face{font-family:"Geist Mono";src:url("/assets/GeistMono-Variable.woff2") format("woff2");font-weight:100 900;font-style:normal;font-display:swap}
:root{--font-sans:"Geist",Arial,sans-serif;--font-mono:"Geist Mono",ui-monospace,monospace}
body{margin:0;background:#fff;font-family:var(--font-sans);color:#171717}
.pv-bar{position:sticky;top:0;z-index:50;display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center;padding:8px 16px;background:#171717;color:#d4d4d4;font:500 11px var(--font-mono);letter-spacing:.06em;text-transform:uppercase}
.pv-bar a{color:#fff;text-decoration:none}.pv-ref{margin-left:auto;color:#a3a3a3}
main{max-width:1200px;margin:0 auto;padding:16px 0 64px}
</style>`;

/* Pillar page shell matching the signed-off /ico-11/ 5033f06 header and landmark structure */
const pillarShellCss = `<style>
*,*::before,*::after{box-sizing:border-box}
body{margin:0;overflow-x:clip;background:#ffffff;color:#111827;font-family:"Geist",-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif;font-size:16px;line-height:1.5;-webkit-font-smoothing:antialiased}
.icp-skip-link{position:absolute;left:16px;top:8px;z-index:100;padding:12px 16px;border-radius:6px;background:#111827;color:#ffffff;font-size:14px;font-weight:500;text-decoration:none;transform:translateY(-200%)}
.icp-skip-link:focus{transform:translateY(0);outline:2px solid #38598C;outline-offset:2px}
.icp-site-header{position:sticky;top:0;z-index:40;background:#ffffff;border-bottom:1px solid #e5e7eb}
.icp-header-inner{height:56px;display:flex;align-items:center;justify-content:space-between;gap:16px}
.icp-brand{font-size:20px;font-weight:600;letter-spacing:-0.04em;text-decoration:none;color:#111827}
.icp-nav-links{display:flex;align-items:center;gap:8px;list-style:none;margin:0;padding:0}
.icp-nav-links a{display:inline-flex;align-items:center;min-height:44px;padding:0 8px;font-size:14px;color:#4b5563;text-decoration:none;transition:color 140ms ease}
.icp-nav-links a:hover{color:#111827}
.icp-header-right{display:flex;align-items:center;gap:16px}
.icp-status-pill{font-size:14px;color:#5c6470;white-space:nowrap}
.icp-header-mobile-tel{display:none;font-family:"Geist Mono",ui-monospace,SFMono-Regular,Menlo,Monaco,monospace;font-size:12px;font-weight:500;color:#4b5563;text-decoration:none;padding:8px 0}
.icp-header-mobile-tel:hover{color:#111827}
@media (max-width:1024px){.icp-nav-links,.icp-status-pill{display:none}}
@media (max-width:768px){.icp-header-right #header-cta{display:none}.icp-header-mobile-tel{display:inline-flex;align-items:center}}
@media (max-width:600px){.icp-header-inner{height:52px}}
</style>`;

const pillarHeader = (ctaLabel) => `<a class="icp-skip-link" href="#main">Skip to content</a>
<header class="icp-site-header">
  <div class="icp-container icp-header-inner">
    <a class="icp-brand" href="/">iCorrect</a>
    <ul class="icp-nav-links" aria-label="On this page">
      <li><a href="#process-strip">How it works</a></li>
      <li><a href="#compare">How we compare</a></li>
      <li><a href="#workshop">Workshop</a></li>
      <li><a href="#faqs">FAQs</a></li>
      <li><a href="#prices">Pricing</a></li>
    </ul>
    <div class="icp-header-right">
      <span class="icp-status-pill">Fitzrovia, London</span>
      <a class="icp-header-mobile-tel" href="tel:+442070998517">020 7099 8517</a>
      <a class="icp-btn-dark" id="header-cta" href="#quote-section">${ctaLabel}</a>
    </div>
  </div>
</header>`;

async function renderPillarPage(outFile, title, pageHandle, templateFile) {
  const tpl = JSON.parse(read(templateFile));
  const parts = [];
  const topSettings = (tpl.sections.pillar_top && tpl.sections.pillar_top.settings) || {};
  const bottomSettings = (tpl.sections.pillar_bottom && tpl.sections.pillar_bottom.settings) || {};
  const wizardIntro = topSettings.wizard_intro || '';
  const wizardScrollCue = bottomSettings.wizard_scroll_cue || '';
  const ctaLabel = topSettings.cta_primary_label || 'Book your diagnostic';

  for (const key of tpl.order || []) {
    const sec = tpl.sections[key];
    if (!sec || sec.disabled) continue;
    const blocks = (sec.block_order || []).map((id) => ({
      id,
      type: sec.blocks[id].type,
      settings: sec.blocks[id].settings || {},
      shopify_attributes: '',
    }));
    if (sec.type === 'macbook-pillar-page') {
      parts.push(await engine.parseAndRender(pillarSource, {
        in_preview_wrapper: true,
        section: { id: key, settings: sec.settings || {}, blocks },
      }));
    } else if (sec.type === 'quote-wizard') {
      const wizardHtml = await engine.parseAndRender(source, {
        ...baseContext,
        template: { name: 'page' },
        request: { page_type: 'page' },
        section: { id: key, settings: { ...baseContext.section.settings, ...(sec.settings || {}) } },
      });
      parts.push(
        `<section class="icp-wizard-band" id="quote-section">` +
        (wizardIntro ? `<div class="icp-container"><p class="icp-wizard-intro-line">${wizardIntro}</p></div>` : '') +
        wizardHtml +
        (wizardScrollCue ? `<div class="icp-container"><p class="icp-wizard-scroll-cue"><span>${wizardScrollCue}</span> <a href="#workshop-videos">Scroll down</a></p></div>` : '') +
        `</section>`
      );
    }
  }

  const faqSchema = await engine.parseAndRender(read('snippets/icorrect-faq-page-schema.liquid'), {
    request: { page_type: 'page' },
    template: { name: 'page' },
    page: { handle: pageHandle },
  });

  write(outFile, `<!doctype html><html lang="en-GB"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${title} | iCorrect</title>${faqSchema}${pillarShellCss}${cartShim}</head>
<body>${pillarHeader(ctaLabel)}<main id="main" tabindex="-1">${parts.join('\n')}</main></body></html>`);
}

async function renderPage(file, title, ctx) {
  const html = await engine.parseAndRender(source, { ...baseContext, ...ctx });
  write(file, `<!doctype html><html lang="en-GB"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${title} · quote wizard preview</title>${pageCss}${cartShim}</head>
<body>${banner(title)}<main>${html}</main></body></html>`);
}

await renderPage('macbook-screen/index.html', 'MacBook screen repair page', {
  template: { name: 'collection' },
  collection: {
    handle: 'macbook-screen-repair-prices',
    title: 'MacBook Screen Repair Prices',
    metafields: { custom: { wizard_device: 'macbook', wizard_fault: '' } },
  },
});
await renderPage('quote/index.html', 'All devices', { template: { name: 'page' }, request: { page_type: 'page' } });
await renderPillarPage(
  'macbook-liquid-damage/index.html',
  'MacBook Liquid Damage Repair London | Board-Level Recovery',
  'macbook-liquid-damage-repair',
  'templates/page.macbook-liquid-damage-repair.json'
);
await renderPillarPage(
  'macbook-logic-board-repair/index.html',
  'MacBook Logic Board Repair London | Dead & No Power Fixes',
  'macbook-logic-board-repair',
  'templates/page.macbook-logic-board-repair.json'
);

/* Checkout stand-in: shows the cart the wizard built. */
const checkout = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Checkout (preview)</title>${pageCss}
<style>.pv-wrap{max-width:640px;margin:0 auto;padding:24px 20px}.pv-wrap h1{font-size:28px;letter-spacing:-.04em;margin:0 0 8px}
.pv-wrap p{color:#4d4d4d;margin:0 0 16px}.pv-card{border-radius:12px;box-shadow:0 0 0 1px rgba(0,0,0,.08);padding:16px;margin:12px 0}
.pv-row{display:flex;justify-content:space-between;gap:16px;padding:8px 0;font-size:15px}.pv-row+.pv-row{box-shadow:inset 0 1px 0 rgba(0,0,0,.08)}
.pv-row b{font-weight:500;color:#666}.pv-btn{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border-radius:8px;background:#171717;color:#fff;text-decoration:none;font-size:14px;font-weight:500}</style></head>
<body>${banner('Checkout stand-in')}<div class="pv-wrap"><h1>This is where Shopify checkout opens.</h1>
<p>In the preview nothing is charged. Below is exactly what the quote wizard added to the cart.</p><div id="pv-cart"></div>
<p><a class="pv-btn" href="javascript:history.back()">Back to the quote</a></p></div>
<script>
var log=[];try{log=JSON.parse(sessionStorage.getItem('qwPreviewCart')||'[]')}catch(e){}
var last=log[log.length-1],el=document.getElementById('pv-cart');
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
if(!last){el.innerHTML='<div class="pv-card">No cart yet. Run a quote and press Proceed to checkout.</div>'}
else{var items=(last.body&&last.body.items)||[];el.innerHTML=items.map(function(it,i){var p=it.properties||{};
var rows='<div class="pv-row"><b>Item</b><span>'+esc(it.id)+' × '+esc(it.quantity||1)+'</span></div>'+Object.keys(p).map(function(k){return '<div class="pv-row"><b>'+esc(k)+'</b><span>'+esc(p[k])+'</span></div>'}).join('');
return '<div class="pv-card">'+rows+'</div>'}).join('')}
</script></body></html>`;
write('checkout/index.html', checkout);
write('cart/index.html', checkout);

/* Full ICO-11 MacBook Screen Repair page (all 13 sections in live template order, Quote Wizard at Section 4) */
{
  const tpl = JSON.parse(read('templates/collection.macbook-screen-repair.json'));
  const allProductsMap = {};
  for (const handle of products.keys()) {
    allProductsMap[handle] = { handle, url: `/products/${handle}` };
  }
  const collectionCtx = {
    handle: 'macbook-screen-repair-prices',
    title: 'MacBook Screen Repair Prices',
    products_count: 0,
    products: [],
    metafields: { custom: { wizard_device: 'macbook', wizard_fault: '' } },
  };
  const routesCtx = { root_url: '/', collections_url: '/collections' };
  const parts = [];
  for (const id of tpl.order || []) {
    const sec = tpl.sections[id];
    if (!sec || sec.disabled) continue;
    const blocks = (sec.block_order || []).map((bid) => ({
      id: bid,
      type: sec.blocks[bid].type,
      settings: sec.blocks[bid].settings || {},
      shopify_attributes: '',
    }));
    if (sec.type === 'quote-wizard') {
      const wizardHtml = await engine.parseAndRender(source, {
        ...baseContext,
        template: { name: 'collection' },
        request: { page_type: 'collection' },
        collection: collectionCtx,
        routes: routesCtx,
        all_products: allProductsMap,
        section: { id, settings: { ...baseContext.section.settings, ...(sec.settings || {}) }, blocks },
      });
      parts.push(`<div class="shopify-section">${wizardHtml}</div>`);
    } else {
      const secSrc = stripSchema(read(`sections/${sec.type}.liquid`));
      const secHtml = await engine.parseAndRender(secSrc, {
        ...baseContext,
        template: { name: 'collection' },
        request: { page_type: 'collection' },
        collection: collectionCtx,
        routes: routesCtx,
        all_products: allProductsMap,
        section: { id, settings: sec.settings || {}, blocks },
      });
      parts.push(`<div class="shopify-section ico11-shopify">${secHtml}</div>`);
    }
  }

  write('macbook-screen-full/index.html', `<!doctype html><html lang="en-GB"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>MacBook Screen Repair Prices (Section 4 Quote Wizard Preview) | iCorrect</title>
<link rel="stylesheet" href="/assets/ic-brand.css">
${pageCss}
<style>
body{margin:0;background:#ffffff;color:#111827;font-family:"Geist",-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif}
main.ico11-preview-main{max-width:none;margin:0;padding:0}
</style>
${cartShim}
</head><body>${banner('MacBook Screen Repair - Full Page (Quote Wizard at Section 4)')}<main class="ico11-preview-main">${parts.join('\n')}</main></body></html>`);
}

/* Preview: All 5 Redesigned 3-Video Panels rendered directly from Liquid sections */
const videoDemos = [
  {
    label: '1. Homepage (`sections/homepage-videos.liquid`)',
    file: 'sections/homepage-videos.liquid',
    section: {
      id: 'home-demo',
      settings: {
        heading: 'Behind the scenes',
        subtitle: 'Watch our videos to understand common repair issues, what to expect, and how we fix your device with care.',
        video_1_title: "Apple recommends iCorrect? Here's why!",
        video_2_title: 'Repairs better than Apple?',
        video_3_title: 'Too broken for Apple? Just right for us.',
        color_scheme: 'scheme-4',
        padding_top: 40,
        padding_bottom: 48,
      },
    },
  },
  {
    label: '2. MacBook Pages (`sections/macbook-videos.liquid` · Dark scheme-4)',
    file: 'sections/macbook-videos.liquid',
    section: {
      id: 'macbook-demo',
      settings: {
        heading: 'See How We Repair Your MacBook',
        subtitle: 'Watch our videos to see how we repair MacBooks, what to expect, and how we work.',
        video_1_title: 'Repair is better than replace.',
        video_2_title: 'Our repair approach is sustainable.',
        video_3_title: 'Do not overpay for your repairs.',
        color_scheme: 'scheme-4',
        padding_top: 40,
        padding_bottom: 48,
      },
    },
  },
  {
    label: '3. iPhone Pages (`sections/iphone-videos.liquid` · Light scheme-1)',
    file: 'sections/iphone-videos.liquid',
    section: {
      id: 'iphone-demo',
      settings: {
        heading: 'Behind the scenes',
        subtitle: 'Watch our videos to understand common repair issues, what to expect, and how we fix your device with care.',
        video_1_title: 'We specialise in data recovery.',
        video_2_title: 'Do not compromise on quality.',
        video_3_title: 'Poor quality parts cause serious issues.',
        color_scheme: 'scheme-1',
        padding_top: 24,
        padding_bottom: 32,
      },
    },
  },
  {
    label: '4. iPad Pages (`sections/ipad-videos.liquid`)',
    file: 'sections/ipad-videos.liquid',
    section: {
      id: 'ipad-demo',
      settings: {
        heading: 'Behind the scenes',
        subtitle: 'Watch our videos to understand common repair issues, what to expect, and how we fix your device with care.',
        video_1_title: 'Your Pencil will work after the repair.',
        video_2_title: 'We repair what Apple cannot.',
        video_3_title: 'We can bring your iPad back to life.',
        color_scheme: 'scheme-1',
        padding_top: 24,
        padding_bottom: 32,
      },
    },
  },
  {
    label: '5. Apple Watch Pages (`sections/apple-watch-videos.liquid`)',
    file: 'sections/apple-watch-videos.liquid',
    section: {
      id: 'watch-demo',
      settings: {
        heading: 'Behind the scenes',
        subtitle: 'Watch our videos to understand common repair issues, what to expect, and how we fix your device with care.',
        video_1_title: 'Repair your Watch, do not replace it.',
        video_2_title: 'Treat your rear glass with care.',
        video_3_title: 'We care about sustainability.',
        color_scheme: 'scheme-1',
        padding_top: 0,
        padding_bottom: 0,
      },
    },
  },
];

const renderedPanels = [];
for (const d of videoDemos) {
  const html = await engine.parseAndRender(stripSchema(read(d.file)), { section: d.section });
  renderedPanels.push(`<div class="vp-demo-divider"><span>${d.label}</span></div>${html}`);
}

write('video-panels/index.html', `<!doctype html><html lang="en-GB"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Redesigned 3-Video Panels (All 5 Sections) · Preview</title>${pageCss}
<style>
.color-scheme-4{--color-background:29,29,31;--color-foreground:255,255,255;background:rgb(var(--color-background));color:rgb(var(--color-foreground))}
.color-scheme-1{--color-background:255,255,255;--color-foreground:18,18,18;background:rgb(var(--color-background));color:rgb(var(--color-foreground))}
.vp-demo-intro{max-width:1200px;margin:28px auto 12px;padding:0 20px}
.vp-demo-intro h1{margin:0 0 8px;font-size:28px;letter-spacing:-.03em}
.vp-demo-intro p{margin:0;color:#4b5563;font-size:15px;line-height:1.55;max-width:74ch}
.vp-demo-divider{max-width:1200px;margin:28px auto 0;padding:12px 20px 0;border-top:1px solid #e5e7eb}
.vp-demo-divider span{display:inline-block;padding:4px 10px;border-radius:999px;background:#111827;color:#fff;font:500 10.5px var(--font-mono);letter-spacing:.04em}
</style></head>
<body>${banner('All 5 Redesigned 3-Video Panels (81 Templates)')}
<div class="vp-demo-intro">
  <h1>Redesigned 3-Video Panels (All 5 Live Sections)</h1>
  <p>Rendered directly from the real Liquid theme sections via <code>snippets/icorrect-video-panel.liquid</code>. Zero YouTube JS loads on page open; click any card to launch the privacy-enhanced YouTube player in place.</p>
</div>
${renderedPanels.join('\n')}
</body></html>`);

/* Reusable ic-repair-collection previews (ICO-217a: Battery, Keyboard, Diagnostic) */
function buildCollectionProducts(device, repairKey) {
  const list = [];
  for (const m of Object.values(cat.models || {})) {
    if (m.device !== device) continue;
    const r = (m.repairs || {})[repairKey];
    if (!r) continue;
    const pence = Math.round(Number(r.price) * 100);
    const yearMatch = (m.name || '').match(/\((\d{4})/);
    const year = yearMatch ? Number(yearMatch[1]) : 0;
    const genMatch = (m.name || '').match(/M(\d)/i);
    const gen = genMatch ? Number(genMatch[1]) : 0;
    list.push({
      _sortYear: year,
      _sortGen: gen,
      id: r.variantId,
      title: r.title,
      handle: r.handle,
      url: '/products/' + r.handle,
      price: pence,
      price_min: pence,
      tags: r.tags || [],
      type: 'MacBook Repair',
      featured_image: null,
    });
  }
  list.sort((a, b) => (b._sortGen - a._sortGen) || (b._sortYear - a._sortYear) || a.title.localeCompare(b.title));
  return list;
}

async function renderRepairCollectionPage(outFile, title, collectionHandle, collectionTitle, repairKey, templateFile) {
  const tpl = JSON.parse(read(templateFile));
  const colProducts = buildCollectionProducts('macbook', repairKey);
  const collectionCtx = {
    handle: collectionHandle,
    title: collectionTitle,
    products_count: colProducts.length,
    products: colProducts,
    metafields: { custom: { wizard_device: 'macbook', wizard_fault: repairKey } },
  };
  const routesCtx = { root_url: '/', collections_url: '/collections' };
  const parts = [];
  for (const id of tpl.order || []) {
    const sec = tpl.sections[id];
    if (!sec || sec.disabled) continue;
    const blocks = (sec.block_order || []).map((bid) => ({
      id: bid,
      type: sec.blocks[bid].type,
      settings: sec.blocks[bid].settings || {},
      shopify_attributes: '',
    }));
    if (sec.type === 'ic-repair-collection') {
      const html = await engine.parseAndRender(repairCollectionSource, {
        ...baseContext,
        template: { name: 'collection' },
        request: { page_type: 'collection' },
        collection: collectionCtx,
        routes: routesCtx,
        section: { id, settings: sec.settings || {}, blocks },
      });
      parts.push(`<div class="shopify-section icr-collection-section">${html}</div>`);
    } else if (sec.type === 'quote-wizard') {
      const wizardHtml = await engine.parseAndRender(source, {
        ...baseContext,
        template: { name: 'collection' },
        request: { page_type: 'collection' },
        collection: collectionCtx,
        routes: routesCtx,
        section: { id, settings: { ...baseContext.section.settings, ...(sec.settings || {}) }, blocks },
      });
      parts.push(`<div class="shopify-section">${wizardHtml}</div>`);
    }
  }

  write(outFile, `<!doctype html><html lang="en-GB"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${title} | iCorrect</title>
<link rel="stylesheet" href="/assets/ic-brand.css">
${pageCss}
<style>
body{margin:0;background:#ffffff;color:#111827;font-family:"Geist",-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif}
main.icr-preview-main{max-width:none;margin:0;padding:0}
</style>
${cartShim}
</head><body>${banner(title)}<main class="icr-preview-main">${parts.join('\n')}</main></body></html>`);
}

await renderRepairCollectionPage(
  'macbook-battery/index.html',
  'MacBook Battery Repair Prices',
  'macbook-battery-repair-prices',
  'MacBook Battery Repair Prices',
  'battery',
  'templates/collection.macbook-battery-repairs.json'
);
await renderRepairCollectionPage(
  'macbook-keyboard/index.html',
  'MacBook Keyboard Repair Prices',
  'macbook-keyboard-repair-prices',
  'MacBook Keyboard Repair Prices',
  'keyboard',
  'templates/collection.macbook-keyboard-repairs.json'
);
await renderRepairCollectionPage(
  'macbook-diagnostic/index.html',
  'MacBook Diagnostic Prices',
  'macbook-diagnostic-prices',
  'MacBook Diagnostic Prices',
  'diagnostic',
  'templates/collection.macbook-diagnostic.json'
);

/* MacBook product pages (ICO-218): templates/product.macbook-product-template.json rendered with real
   catalogue fixtures. Titles and prices come from assets/repair-catalogue-map.json; tags come from the
   Shopify export (the A2442 screen product really carries a stray "trackpad-repair" tag, which the
   section must ignore). product.collections lists the service and family hubs first, so the model
   collection picker is exercised. */
const macbookModelByHandle = new Map();
for (const m of Object.values(cat.models || {})) {
  if (m.device !== 'macbook') continue;
  for (const r of Object.values(m.repairs || {})) macbookModelByHandle.set(r.handle, m);
}
const exportTags = (handle) => {
  const p = products.get(handle);
  const t = p && p.tags;
  if (Array.isArray(t)) return t;
  return typeof t === 'string' && t ? t.split(',').map((s) => s.trim()).filter(Boolean) : [];
};
const productDrop = (r, extra = {}) => {
  const pence = Math.round(Number(r.price) * 100);
  return {
    id: r.variantId,
    title: r.title,
    handle: r.handle,
    url: '/products/' + r.handle,
    price: pence,
    price_min: pence,
    available: true,
    type: 'MacBook Repair',
    vendor: 'iCorrect',
    tags: exportTags(r.handle),
    featured_image: null,
    selected_or_first_available_variant: { id: r.variantId, sku: '' },
    metafields: { custom: {} },
    ...extra,
  };
};

async function renderMacbookProductPage(outFile, handle, serviceHandle) {
  const model = macbookModelByHandle.get(handle);
  if (!model) throw new Error('no catalogue model for ' + handle);
  const repair = Object.values(model.repairs).find((r) => r.handle === handle);
  const modelHandle = model.slug.replace('-inch', '') + '-repair-prices';
  const familyHandle = (model.name.match(/^MacBook (Pro|Air) (\d+)/) || [])
    .slice(1)
    .join('-')
    .toLowerCase();
  const modelCollection = {
    handle: modelHandle,
    title: model.name + ' Repair Prices',
    url: '/collections/' + modelHandle,
    products: Object.values(model.repairs).map((r) => productDrop(r)),
  };
  modelCollection.products_count = modelCollection.products.length;
  const product = productDrop(repair, {
    collections: [
      { handle: serviceHandle, title: serviceHandle, url: '/collections/' + serviceHandle, products_count: 29 },
      { handle: 'macbook-repair-prices', title: 'MacBook Repair Prices', url: '/collections/macbook-repair-prices', products_count: 197 },
      ...(familyHandle ? [{ handle: `macbook-${familyHandle}-repair-prices`, title: 'Family', url: `/collections/macbook-${familyHandle}-repair-prices`, products_count: 40 }] : []),
      modelCollection,
    ],
  });

  const tpl = JSON.parse(read('templates/product.macbook-product-template.json'));
  const ctxBase = {
    ...baseContext,
    template: { name: 'product' },
    request: { page_type: 'product' },
    product,
    shop: { url: 'https://www.icorrect.co.uk' },
    cart: { currency: { iso_code: 'GBP' } },
    routes: { root_url: '/', collections_url: '/collections' },
  };
  const parts = [];
  for (const id of tpl.order || []) {
    const sec = tpl.sections[id];
    if (!sec || sec.disabled) continue;
    if (sec.type === 'ic-macbook-product') {
      const html = await engine.parseAndRender(macbookProductSource, {
        ...ctxBase,
        section: { id, settings: sec.settings || {}, blocks: [] },
      });
      parts.push(`<div class="shopify-section icpdp-product-section" id="shopify-section-${id}">${html}</div>`);
    } else if (sec.type === 'quote-wizard') {
      const wizardHtml = await engine.parseAndRender(source, {
        ...ctxBase,
        section: { id, settings: { ...baseContext.section.settings, ...(sec.settings || {}) }, blocks: [] },
      });
      parts.push(`<div class="shopify-section quote-wizard-section" id="shopify-section-${id}">${wizardHtml}</div>`);
    } else {
      throw new Error('unexpected section type on product template: ' + sec.type);
    }
  }

  write(outFile, `<!doctype html><html lang="en-GB"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${repair.title} | iCorrect</title>
<link rel="stylesheet" href="/assets/ic-brand.css">
${pageCss}
<style>
body{margin:0;background:#ffffff;color:#111827;font-family:"Geist",-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif}
main.icpdp-preview-main{max-width:none;margin:0;padding:0}
</style>
${cartShim}
</head><body>${banner('MacBook product page (ICO-218)')}<main class="icpdp-preview-main">${parts.join('\n')}</main></body></html>`);
}

await renderMacbookProductPage(
  'macbook-product-screen/index.html',
  'macbook-pro-14-m1-2021-a2442-screen-repair',
  'macbook-screen-repair-prices'
);
await renderMacbookProductPage(
  'macbook-product-battery/index.html',
  'macbook-air-13-m1-2020-a2337-battery-repair',
  'macbook-battery-repair-prices'
);
await renderMacbookProductPage(
  'macbook-product-diagnostic/index.html',
  'macbook-pro-16-m1-2021-a2485-diagnostic',
  'macbook-diagnostic-prices'
);
await renderMacbookProductPage(
  'macbook-product-keyboard/index.html',
  'macbook-air-13-m1-2020-a2337-keyboard-repair',
  'macbook-keyboard-repair-prices'
);
await renderMacbookProductPage(
  'macbook-product-charging-port/index.html',
  'macbook-air-13-m1-2020-a2337-charging-port-repair',
  'macbook-charging-port-repair-prices'
);
await renderMacbookProductPage(
  'macbook-product-flexgate/index.html',
  'macbook-pro-13-2016-a1706-flexgate-repair',
  'macbook-flexgate-repair-prices'
);

/* Index */
write('index.html', `<!doctype html><html lang="en-GB"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>iCorrect Preview</title>${pageCss}
<style>.pv-wrap{max-width:640px;margin:0 auto;padding:24px 20px}.pv-wrap h1{font-size:28px;letter-spacing:-.04em;margin:0 0 8px}
.pv-wrap p,.pv-wrap li{color:#4d4d4d;font-size:15px;line-height:1.5}.pv-links a{display:flex;align-items:center;min-height:56px;padding:0 16px;margin:8px 0;border-radius:12px;box-shadow:0 0 0 1px rgba(0,0,0,.12);color:#171717;text-decoration:none;font-weight:500}</style></head>
<body>${banner('Start')}<div class="pv-wrap"><h1>iCorrect Preview</h1>
<p>Branch <b>${branch}</b>${sha ? ' at ' + sha : ''}.</p>
<div class="pv-links">
  <a href="/macbook-product-screen/">MacBook product page: Pro 14&quot; A2442 screen repair (ICO-218)</a>
  <a href="/macbook-product-battery/">MacBook product page: Air 13&quot; M1 A2337 battery (ICO-218)</a>
  <a href="/macbook-product-diagnostic/">MacBook product page: Pro 16&quot; A2485 diagnostic (ICO-218)</a>
  <a href="/macbook-product-keyboard/">MacBook product page: Air 13&quot; M1 A2337 keyboard (ICO-218)</a>
  <a href="/macbook-product-charging-port/">MacBook product page: Air 13&quot; M1 A2337 charging port (ICO-218)</a>
  <a href="/macbook-product-flexgate/">MacBook product page: Pro 13&quot; A1706 Flexgate (ICO-218)</a>
  <a href="/macbook-battery/">MacBook Battery Repair Prices (ICO-217a)</a>
  <a href="/macbook-keyboard/">MacBook Keyboard Repair Prices (ICO-217a)</a>
  <a href="/macbook-diagnostic/">MacBook Diagnostic Prices (ICO-217a)</a>
  <a href="/macbook-liquid-damage/">MacBook Liquid Damage Repair</a>
  <a href="/macbook-logic-board-repair/">MacBook Logic Board &amp; No Power Repair</a>
  <a href="/macbook-screen-full/">MacBook Screen Repair - Full Page (Quote Wizard moved to Section 4)</a>
  <a href="/video-panels/">All 5 Redesigned 3-Video Panels (Homepage, MacBook, iPhone, iPad, Watch)</a>
  <a href="/macbook-screen/">MacBook screen repair quote wizard only</a>
  <a href="/quote/">All devices quote wizard</a>
</div></div></body></html>`);

console.log(`preview-dist: ${products.size} products, branch ${branch}`);
