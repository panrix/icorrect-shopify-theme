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
engine.registerFilter('money_without_currency', (v) => v);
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

/* Preview only: sets window.QW_PREVIEW before the wizard starts. The live theme never sets it. */
const toggles = `<style>
.qwp{position:fixed;right:12px;top:44px;z-index:60;width:232px;border-radius:10px;background:#171717;color:#d4d4d4;font:500 12px/1.4 var(--font-sans,"Geist",Arial,sans-serif)}
.qwp summary{padding:8px 12px;cursor:pointer;color:#fff}.qwp div{padding:0 12px 10px;display:grid;gap:8px}
.qwp label{display:grid;gap:3px}.qwp select{width:100%;min-height:34px;border-radius:6px;border:0;padding:0 6px;font:inherit}
@media (max-width:719px){.qwp{right:8px;top:auto;bottom:76px;width:auto;max-width:232px;opacity:.94}}
</style>
<script>
(function () {
  var KEY = 'qwPreview2', v = { funnel: 'option_c', express: 'off', clock: 'real' };
  try { v = Object.assign(v, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
  var q = new URLSearchParams(location.search);
  ['funnel', 'express', 'clock'].forEach(function (k) { if (q.get(k)) v[k] = q.get(k); });
  var cap = { open: { next: 2, same: 2, diagnostic: 2 }, last: { next: 1, same: 1, diagnostic: 1 }, full: { next: 0, same: 0, diagnostic: 0 } };
  function apply() {
    window.QW_PREVIEW = { funnel: v.funnel, express: v.express === 'off' ? { enabled: false } : { enabled: true, variants: { next: 1, same: 2, diagnostic: 3 }, capacity: cap[v.express] } };
  }
  apply();
  /* London clock: shifts "now" to the next working day at the chosen time. */
  if (v.clock !== 'real') {
    var R = Date, now = R.now(), target = new R(now);
    var lon = function (t) { var p = {}; new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(t).forEach(function (x) { p[x.type] = x.value; }); return p; };
    while (/Sat|Sun/.test(lon(target).weekday)) target = new R(target.getTime() + 864e5);
    var hm = v.clock.split(':'), p = lon(target);
    var shift = target.getTime() - now + ((hm[0] - p.hour) * 60 + (hm[1] - p.minute)) * 6e4;
    var F = function () { var a = [].slice.call(arguments); if (!(this instanceof F)) return new R(R.now() + shift).toString(); return a.length ? new (Function.prototype.bind.apply(R, [null].concat(a)))() : new R(R.now() + shift); };
    F.prototype = R.prototype; F.UTC = R.UTC; F.parse = R.parse; F.now = function () { return R.now() + shift; };
    window.Date = F;
  }
  /* Stand-in for the Klarna On-Site Messaging badge. The live store loads the real one. */
  if (window.customElements && !customElements.get('klarna-placement')) customElements.define('klarna-placement', class extends HTMLElement {
    connectedCallback() {
      var third = (Number(this.getAttribute('data-purchase-amount')) / 300).toFixed(2);
      this.innerHTML = '<div style="display:flex;gap:14px;align-items:center;padding:12px 14px;border:1px solid #e6e6e6;font:400 14px/1.45 Arial,sans-serif;color:#0b051d"><span style="flex:none;padding:6px 8px;border-radius:6px;background:#f1aecd;font-weight:700">Klarna</span><div>3 payments of <b>£' + third + '</b> at 0% interest with Klarna. T&amp;Cs apply. <u>Check purchase power</u></div></div>';
    }
  });
  document.addEventListener('DOMContentLoaded', function () {
    var el = document.createElement('details'); el.className = 'qwp section-header-qwp';
    function sel(k, label, opts) { return '<label>' + label + '<select data-k="' + k + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (v[k] === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>'; }
    el.innerHTML = '<summary>Preview options</summary><div>' +
      sel('funnel', 'Quote test', [['option_c', 'Option C: details first'], ['control', 'Control: price first']]) +
      sel('express', 'Express slots today', [['open', '2 left'], ['last', '1 left'], ['full', 'Full'], ['off', 'Off (as live today)']]) +
      sel('clock', 'London time', [['real', 'Real time'], ['10:30', '10:30 (before 12:00 PM)'], ['13:15', '13:15 (after 12:00 PM)']]) + '</div>';
    document.body.appendChild(el);
    el.addEventListener('change', function (e) {
      var k = e.target.getAttribute('data-k'); if (!k) return;
      v[k] = e.target.value; localStorage.setItem(KEY, JSON.stringify(v));
      if (k === 'clock') { location.href = location.pathname; return; }
      apply(); window.dispatchEvent(new Event('qw-preview-change'));
    });
  });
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
<title>${title} | iCorrect</title>${faqSchema}${pillarShellCss}${cartShim}${toggles}</head>
<body>${pillarHeader(ctaLabel)}<main id="main" tabindex="-1">${parts.join('\n')}</main></body></html>`);
}

async function renderPage(file, title, ctx) {
  const html = await engine.parseAndRender(source, { ...baseContext, ...ctx });
  write(file, `<!doctype html><html lang="en-GB"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${title} · quote wizard preview</title>${pageCss}${cartShim}${toggles}</head>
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
if(!last){el.innerHTML='<div class="pv-card">No cart yet. Run a quote and press Continue to checkout.</div>'}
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
${toggles}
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

/* ---- Component gallery (/components/): every snippets/ic-*.liquid rendered through LiquidJS,
        with the exact two stylesheets Shopify loads (ic-brand.css + ic-components.css). ---- */
{
  const hubFaqs = [
    ['How much does a MacBook repair cost?', 'Prices start from £149 for a charging port or trackpad repair, £159 for a battery, £199 for a keyboard and £299 for a screen, depending on your model. Liquid damage, logic board and unknown faults start with a £49 diagnostic, credited in full towards your repair. Choose your MacBook in the quote tool for the exact price.'],
    ['How long do MacBook repairs take?', 'Most battery and keyboard replacements are completed within 2 working days of your MacBook reaching our workshop in Fitzrovia. Screen repair timing depends on your model and part availability, and we confirm it when you book. Liquid damage, logic board and unknown faults get a written fixed quote within 2 working days, then the repair once you approve. Express turnarounds are available. Our workshop is open Mon to Fri 9am to 6pm. Sat & Sun Closed.'],
    ['Do you use Original Apple parts?', 'Wherever possible, yes. Screens and keyboards are Original Apple parts, and batteries are Original Apple or original-specification cells depending on your model. For older models where Original Apple parts are no longer available in good condition, we use high-quality original-specification alternatives and tell you which part we are fitting.'],
    ['Will I lose my data?', 'Data is prioritised. Your original SSD is kept and there is no routine wipe. Screen, battery and keyboard repairs do not touch your storage, and we repair your original logic board where we can rather than swapping it for a blank one. No workshop can guarantee data where the storage circuit itself has failed, so back up if your MacBook still works.'],
    ['Can you repair my logic board instead of replacing it?', 'Often, yes. Most dead MacBooks have a single failed component on the logic board, such as a shorted capacitor or a damaged charging chip. Our £49 diagnostic finds it, and our MacBook logic board repair service replaces that component rather than the whole board.'],
    ['What does the 2-year warranty cover?', 'Every completed repair comes with our 2-year warranty on the parts we fit, the circuits we repair and our workmanship. It does not cover new liquid, drop or physical impact damage, normal battery wear from charge cycles, or unrelated faults on a different circuit later.'],
    ['Can you collect my MacBook in London, or do I post it?', 'Both. Anywhere in the UK we send a free tracked mail-in pack and return your MacBook insured. In London we offer same-day courier collection in selected zones, or you can pre-book a drop-off at our workshop in Fitzrovia.'],
  ];
  const join = (a) => a.join('|');
  const ctx = {
    battery_products: buildCollectionProducts('macbook', 'battery'),
    faqs: hubFaqs.map(([q, a]) => `${q}^${a}`).join('~'),
    pdp_title: "MacBook Pro 14-inch 'M1 Pro/Max' A2442 (2021) Screen Repair (Genuine Display)",
    case_1_images: join([1, 2, 3, 4].map((n) => `macbook-v3-screen-${n}.webp`)),
    case_1_alts: join([
      'MacBook Pro 14-inch with a cracked LCD panel showing coloured lines, on intake at our workshop in Fitzrovia',
      'Technician removing the hinge screws on a MacBook Pro 14-inch with a precision driver to free the display assembly',
      'Technician fitting an Original Apple display panel under green inspection light at our dust-free clean bench',
      'Repaired MacBook Pro 14-inch showing a clear, colour calibrated display after the panel-only repair',
    ]),
    case_1_captions: join(['Cracked LCD intake', 'Precision hinge disassembly', 'Clean-bench Original Apple panel fitment', 'True Tone and colour calibrated']),
    case_1_notes: join([
      'Cracked panel logged and the board power checked before any part is ordered.',
      'Battery disconnected first, then the display assembly released.',
      'Original Apple panel fitted into the original lid under the green inspection light.',
      'Brightness, True Tone and the webcam checked at every lid angle.',
    ]),
    case_2_images: join([1, 2, 3, 4].map((n) => `macbook-v1-liquid-${n}.webp`)),
    case_2_alts: join([
      'Close-up of liquid corrosion around surface-mount components on a MacBook Pro M3 logic board',
      'Removed MacBook Pro M3 logic board held in front of its Apple boardview at our workshop in Fitzrovia',
      'Technician performing hot-air micro-soldering and component rework under a stereo microscope',
      'Repaired MacBook Pro M3 powered on to the macOS login screen on the Fitzrovia workshop bench',
    ]),
    case_2_captions: join(['Liquid corrosion on board', 'Logic board removed at bench', 'Micro-soldering under microscope', 'Booted after board repair']),
    case_2_notes: join([
      'Liquid residue shorting the power rails, found under magnification.',
      'Board removed, cleaned, and each fault mapped on the boardview.',
      'Corroded components replaced one at a time on the original board.',
      'Booted to its own account and run under load before return.',
    ]),
  };

  const items = [
    {
      n: '01', id: 'ic-hero-collection', status: 'review', name: 'Collection Hero',
      law: 'Top of every collection page. Text left, one bench photo + 2 glass pills right. Trust Bar follows.',
      src: `{% render 'ic-hero-collection',
        title: 'Specialist MacBook Battery Replacement',
        lead: 'Our Apple microelectronics technicians in Fitzrovia replace only the worn battery, from £159, with Original Apple or original-specification cells. No top-case swap: your keyboard, trackpad and data stay untouched, with a 2-year warranty.',
        cta_label: 'Book your repair', cta_href: '#quote-section',
        secondary_label: 'See prices by model', secondary_href: '#prices-by-model',
        image_asset: 'macbook-battery-hero.webp',
        image_alt: 'Open MacBook Pro 16-inch A2485 on the iCorrect Fitzrovia ESD bench showing the Apple A2527 six-cell lithium-ion battery pack, twin cooling fans and logic board',
        caption: 'MACBOOK PRO 16-INCH (A2485) · 6-CELL BATTERY PACK ON OUR FITZROVIA BENCH · 12 MARGARET STREET' %}`,
    },
    {
      n: '02', id: 'ic-hero-product', status: 'review', name: 'Product Hero (flipped)',
      law: 'Top of every product page. Photo + 2 glass pills left, spec + fixed price + 1 dark CTA right. Trust Bar follows.',
      src: `{% render 'ic-hero-product',
        title_tag: 'h2',
        kicker: 'Panel-only screen repair',
        title: pdp_title,
        price: '£549',
        price_sub: 'Incl. VAT · 2-year warranty',
        payment_note: 'Klarna & PayPal Pay in 3',
        spec_1_label: 'What we fit', spec_1_val: 'Original Apple display panel, calibrated in-house',
        spec_2_label: 'What stays yours', spec_2_val: 'Your aluminium lid, hinges, webcam, True Tone and data',
        spec_3_label: 'Collection & cover', spec_3_val: 'Free tracked UK mail-in, or London courier in selected zones. 2-year warranty.',
        cta_label: 'Customise & book', cta_href: '#quote-section',
        image_asset: 'macbook-v3-screen-4.webp',
        image_alt: 'Repaired MacBook Pro powered on with a clear macOS display on the iCorrect Fitzrovia bench',
        badge_1: 'Microelectronics specialists', badge_2: 'Original Apple parts' %}`,
    },
    {
      n: '03', id: 'ic-stamp-strip', status: 'live', name: 'Trust Bar',
      law: 'Always directly below Hero, above Google Reviews.',
      src: `{% render 'ic-stamp-strip' %}`,
    },
    {
      n: '04', id: 'ic-google-reviews', status: 'live', name: 'Google Reviews',
      law: 'Always directly below Trust Bar. Live Trustindex on Shopify; neutral stand-in cards here.',
      src: `{% render 'ic-google-reviews', surface: 'soft', slot_id: 'google-reviews', preview_placeholder: true %}`,
    },
    {
      n: '05', id: 'ic-why-icorrect', status: 'review', name: 'Why iCorrect',
      law: 'Hubs: after Google Reviews, above the Quote Wizard.',
      src: `{% render 'ic-why-icorrect' %}`,
    },
    {
      n: '06', id: 'ic-fitzrovia-bench', status: 'live', name: 'From our Fitzrovia bench',
      law: 'Proof band, mid-page. Case strip signed off; click-to-inspect lightbox (enable_modal) ready for review.',
      src: `{% render 'ic-fitzrovia-bench',
        lead: 'Two recent repairs at our workshop in Fitzrovia, photographed from intake to sign-off.',
        case_1_title: 'MacBook Pro 14" Screen (Panel Only)', case_1_outcome: 'True Tone & original lid kept',
        case_1_images: case_1_images, case_1_alts: case_1_alts, case_1_captions: case_1_captions, case_1_notes: case_1_notes,
        case_2_title: 'MacBook Pro M3 · Liquid corrosion on power rails', case_2_outcome: 'Original board and SSD recovered',
        case_2_images: case_2_images, case_2_alts: case_2_alts, case_2_captions: case_2_captions, case_2_notes: case_2_notes,
        enable_modal: true %}`,
    },
    {
      n: '07', id: 'ic-workshop-warranty', status: 'live', name: 'Workshop & Warranty',
      law: 'Lower page, above the FAQs. Only place 12 Margaret Street appears in body copy.',
      src: `{% render 'ic-workshop-warranty' %}`,
    },
    {
      n: '08', id: 'ic-faq-accordion', status: 'live', name: 'FAQ Accordion',
      law: 'Above the Model Price Table. One FAQPage JSON-LD per page (emit_schema).',
      src: `{% render 'ic-faq-accordion', heading: 'MacBook repair questions', faqs: faqs, emit_schema: true, surface: 'soft' %}`,
    },
    {
      n: '09', id: 'ic-model-price-table', status: 'live', name: "Model Price Table · variant 'collection'",
      law: 'HARD LAW: always UNDER the FAQs.',
      src: `{% render 'ic-model-price-table', variant: 'collection', products: battery_products,
        heading: 'MacBook battery replacement prices by model',
        lead: 'Every MacBook Air and MacBook Pro we cover, with its fixed battery price. Filter by the A-number on the underside of your MacBook.' %}`,
    },
    {
      n: '09b', id: 'ic-model-price-table', status: 'review', name: "Model Price Table · variant 'london-buttons'",
      law: 'HARD LAW: always UNDER the FAQs.',
      src: `{% render 'ic-model-price-table', variant: 'london-buttons', slot_id: 'london-prices', surface: 'soft' %}`,
    },
    {
      n: '10', id: 'ic-process-timeline', status: 'live', name: 'Turnaround Timeline Rail',
      law: 'Directly below the Quote Wizard. 4 steps; the 2 working days bracket spans Steps 2 and 3 (badge on mobile).',
      src: `{% render 'ic-process-timeline',
        continue_cue: 'Want more detail before booking? Keep scrolling for our 2-working-day process, Apple comparison, 2-year warranty, common faults, and full model prices.' %}`,
    },
    {
      n: '11', id: 'ic-compare-table', status: 'live', name: 'Apple Comparison Table',
      law: 'After the Timeline. iCorrect column always first and tinted; parallel 3-column grid on mobile, zero page scroll.',
      src: `{% render 'ic-compare-table' %}`,
    },
    {
      n: '12', id: 'ic-workshop-videos', status: 'live', name: 'Workshop Videos Panel',
      law: 'Proof band, mid-page. Click-to-play: zero YouTube load until a card is clicked, then youtube-nocookie.com plays in place.',
      src: `{% render 'ic-workshop-videos' %}`,
    },
    {
      n: '13', id: 'ic-starting-prices', status: 'live', name: 'Starting Prices Strip + £49 advisory',
      law: 'Collection pages, above the Quote Wizard. 6 family cards preselect the wizard; advisory routes no-power and liquid to the £49 diagnostic.',
      src: `{% render 'ic-starting-prices' %}`,
    },
    {
      n: '14', id: 'ic-fault-cards', status: 'live', name: 'Common Faults Photo Cards',
      law: 'Real Fitzrovia bench photos only. 4-up desktop, 2x2 on mobile (symptom line hidden).',
      src: `{% render 'ic-fault-cards' %}`,
    },
    {
      n: '15', id: 'ic-model-finder', status: 'live', name: 'Model A-Number Finder',
      law: 'Next to the faults / above the FAQs. Try A2442 or A1990 in the field.',
      src: `{% render 'ic-model-finder' %}`,
    },
    {
      n: '16', id: 'ic-closing-cta', status: 'live', name: 'Closing Dark CTA',
      law: 'Always the last band above the Shopify footer. #111827.',
      src: `{% render 'ic-closing-cta' %}`,
    },
    {
      n: '17', id: 'ic-isometric-gallery', status: 'live', name: 'Isometric Drawings Library',
      nav: '17 · Isometrics', anchor: 'isometrics',
      law: 'All 8 line drawings from assets/. Reference with asset_url; never inline the SVG paths. Real bench photos stay first for heroes.',
      src: `{% render 'ic-isometric-gallery', slot_id: 'isometrics-library' %}`,
    },
  ];

  const statusLabel = { live: 'SIGNED OFF LIVE', review: 'READY FOR REVIEW' };
  const blocks = [];
  for (const it of items) {
    const html = await engine.parseAndRender(it.src, ctx);
    blocks.push(`<section class="gal-item" id="${it.anchor || 'c' + it.n}" data-gal-item="${it.n}">
<div class="gal-spec"><div class="gal-spec-in">
  <span class="gal-spec-id"><b>${it.n}</b> · ${it.id}</span>
  <span class="gal-pill is-${it.status}">${statusLabel[it.status]}</span>
  <span class="gal-spec-name">${it.name}</span>
  <code class="gal-spec-path">snippets/${it.id}.liquid</code>
  <span class="gal-spec-law">${it.law}</span>
</div></div>
<div class="gal-stage">${html}</div>
</section>`);
  }
  const navLinks = items.map((it) => `<a href="#${it.anchor || 'c' + it.n}" title="${it.name.replace(/"/g, '&quot;')}">${it.nav || it.n}</a>`).join('');

  write('components/index.html', `<!doctype html><html lang="en-GB"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Component Library · iCorrect Preview</title>
<link rel="stylesheet" href="/assets/ic-brand.css">
<link rel="stylesheet" href="/assets/ic-components.css">
${pageCss}
<style>
body{margin:0;background:#f5f5f5;color:#171717;font-family:"Geist",-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif;overflow-x:clip}
.gal-top{position:sticky;top:0;z-index:70}
.gal-top .pv-bar{position:static}
.gal-nav{display:flex;align-items:center;gap:4px;padding:6px 16px;background:#ffffff;box-shadow:0 1px 0 rgba(0,0,0,.08);overflow-x:auto;scrollbar-width:none}
.gal-nav::-webkit-scrollbar{display:none}
.gal-nav a{flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:36px;padding:0 8px;border-radius:8px;color:#4d4d4d;font:500 12px "Geist Mono",ui-monospace,monospace;letter-spacing:.04em;text-decoration:none}
.gal-nav a:hover{background:#f4f4f5;color:#171717}
.gal-nav a[href="#isometrics"]{padding:0 12px;white-space:nowrap}
.gal-nav .gal-nav-home{margin-right:8px;padding:0 12px;color:#171717;box-shadow:0 0 0 1px rgba(0,0,0,.12)}
.gal-intro{max-width:1120px;margin:0 auto;padding:32px 24px 24px}
.gal-intro h1{margin:0 0 8px;font-size:30px;font-weight:600;line-height:1.1;letter-spacing:-.04em;color:#171717}
.gal-intro p{margin:0;max-width:72ch;font-size:15px;line-height:1.55;color:#4d4d4d}
.gal-item{scroll-margin-top:84px;margin:0 0 32px}
.gal-spec{background:#1e293b;color:#cbd5e1}
.gal-spec-in{max-width:1120px;margin:0 auto;padding:10px 24px;display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;font:400 11px/1.45 "Geist Mono",ui-monospace,monospace;letter-spacing:.04em}
.gal-spec-id{color:#ffffff;text-transform:uppercase}
.gal-spec-id b{font-weight:600}
.gal-spec-name{color:#e2e8f0}
.gal-spec-path{font:inherit;color:#94a3b8}
.gal-spec-law{flex-basis:100%;color:#cbd5e1}
.gal-pill{display:inline-flex;align-items:center;min-height:20px;padding:0 8px;border-radius:4px;font-weight:500;letter-spacing:.06em}
.gal-pill.is-live{background:#dcfce7;color:#14532d}
.gal-pill.is-review{background:#e5e7eb;color:#1e293b}
.gal-stage{background:#ffffff}
@media (max-width:600px){.gal-intro{padding:24px 16px 16px}.gal-intro h1{font-size:24px}.gal-spec-in{padding:10px 16px}}
</style>
</head><body>
<div class="gal-top">${banner('Component library')}<nav class="gal-nav" aria-label="Components"><a class="gal-nav-home" href="/">Preview index</a>${navLinks}</nav></div>
<div class="gal-intro"><h1>iCorrect component library</h1>
<p>Every block below is rendered live from its real Liquid snippet in <code>snippets/ic-*.liquid</code>, styled only by <code>assets/ic-brand.css</code> and <code>assets/ic-components.css</code>, the same files Shopify loads. Reuse these verbatim with <code>{% render %}</code>; never rebuild them.</p></div>
${blocks.join('\n')}
</body></html>`);
}

/* Index */
write('index.html', `<!doctype html><html lang="en-GB"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>iCorrect Preview</title>${pageCss}
<style>.pv-wrap{max-width:640px;margin:0 auto;padding:24px 20px}.pv-wrap h1{font-size:28px;letter-spacing:-.04em;margin:0 0 8px}
.pv-wrap p,.pv-wrap li{color:#4d4d4d;font-size:15px;line-height:1.5}.pv-links a{display:flex;align-items:center;min-height:56px;padding:0 16px;margin:8px 0;border-radius:12px;box-shadow:0 0 0 1px rgba(0,0,0,.12);color:#171717;text-decoration:none;font-weight:500}</style></head>
<body>${banner('Start')}<div class="pv-wrap"><h1>iCorrect Preview</h1>
<p>Branch <b>${branch}</b>${sha ? ' at ' + sha : ''}.</p>
<div class="pv-links">
  <a href="/components/">Component library: all 17 reusable ic-* snippets + 8 isometric drawings</a>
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
