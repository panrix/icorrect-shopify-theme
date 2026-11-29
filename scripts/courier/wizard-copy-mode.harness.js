/**
 * Shared harness for scripts/courier/wizard-copy-mode.test.js and
 * scripts/one-off/wizard-copy-mode-pr-check.js.
 *
 * Runs the quote wizard's own string builders in a vm with fixed stubs, so the
 * same inputs can be rendered from the main branch source (PR check) and from
 * the current source (test), in default and ads_fix copy modes.
 */
'use strict';

const vm = require('node:vm');

function sliceFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`${name} not found`);
  const end = src.indexOf('\n  }\n', start);
  return src.slice(start, end + 4);
}

// The copy mode helper block (absent on main: then every string is as is).
function sliceCopyHelpers(src) {
  const start = src.indexOf('  var ADS_FIX = ');
  if (start < 0) return 'var fx = function (t) { return t; }; var ADS_FIX = false;';
  const fj = src.indexOf('function fxJourney(', start);
  const end = src.indexOf('\n  }\n', fj);
  return src.slice(start, end + 4);
}

const BUILDERS = [
  'isAppleSiliconModel',
  'iphoneGenerationNumber',
  'partsClaimLabel',
  'buildPriceTrustBlock',
  'mailinExplainerHtml',
  'buildTurnaroundCards',
];

function loadWizard(src, copyMode) {
  const ctx = {
    CFG: copyMode ? { copyMode } : {},
    S: { device: 'macbook', repairType: 'screen' },
    esc: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
    turnaroundClaimLabel: () => '2 working days',
    needsAppleFaceIdModule: () => false,
    repairBenchDays: () => 2,
    serviceCharge: (q) => (q && q.charge) || 0,
    gbp: new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', minimumFractionDigits: 0, maximumFractionDigits: 2 }),
  };
  vm.createContext(ctx);
  const body = [sliceCopyHelpers(src), ...BUILDERS.map((n) => sliceFunction(src, n))].join('\n');
  vm.runInContext(
    `${body}\nthis.api = { fx: typeof fx === 'function' ? fx : null, fxTitle: typeof fxTitle === 'function' ? fxTitle : null, fxJourney: typeof fxJourney === 'function' ? fxJourney : null, ${BUILDERS.join(', ')} };`,
    ctx
  );
  return { api: ctx.api, S: ctx.S };
}

const M2 = "MacBook Air 13-inch 'M2' A2681 (2022)";
const INTEL = 'MacBook Pro 13-inch A1708 (2016)';

// Named cases: [name, repairType, (api) => html]
const CASES = [
  ['trust: screen, gated, M2', 'screen', (a) => a.buildPriceTrustBlock('macbook', M2, { gate: true, priceHtml: '£399' })],
  ['trust: screen, no gate, M2', 'screen', (a) => a.buildPriceTrustBlock('macbook', M2, { priceHtml: '£399' })],
  ['trust: screen, gated, Intel', 'screen', (a) => a.buildPriceTrustBlock('macbook', INTEL, { gate: true, priceHtml: '£329' })],
  ['trust: battery, gated, M2', 'battery', (a) => a.buildPriceTrustBlock('macbook', M2, { gate: true, priceHtml: '£199' })],
  ['trust: diagnostic', 'diagnostic', (a) => a.buildPriceTrustBlock('macbook', M2, { gate: true, diagnostic: true, priceHtml: '£49' })],
  ['mail-in explainer: free', 'screen', (a) => a.mailinExplainerHtml(null)],
  ['mail-in explainer: charged', 'screen', (a) => a.mailinExplainerHtml({ charge: 10 })],
  ['turnaround cards', 'screen', (a) => a.buildTurnaroundCards({ price: 50 })],
];

function renderCases(src, copyMode) {
  const out = {};
  for (const [name, repairType, fn] of CASES) {
    const { api, S } = loadWizard(src, copyMode);
    S.repairType = repairType;
    out[name] = fn(api);
  }
  return out;
}

module.exports = { sliceFunction, loadWizard, renderCases, CASES, M2, INTEL };
