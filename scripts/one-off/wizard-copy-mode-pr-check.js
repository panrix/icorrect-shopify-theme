#!/usr/bin/env node
/**
 * One-off PR check for the quote wizard copy_mode (PR #163). Not part of the
 * permanent suite: it compares with main, so it would fail after any later
 * change to the wizard on main. Run it by hand on this branch only.
 *
 *   node scripts/one-off/wizard-copy-mode-pr-check.js [base-ref]
 *
 * Checks, against the merge base with origin/main (or base-ref):
 *   1. default copy mode: every builder output in the harness is identical to
 *      the same builder rendered from main's assets/quote-wizard.js;
 *   2. sections/quote-wizard.liquid with the copy_mode lines taken out is
 *      byte-identical to main's file.
 * Exits 1 on any failure.
 */
'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { renderCases, CASES } = require('../courier/wizard-copy-mode.harness.js');

const root = path.join(__dirname, '../..');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
const base = process.argv[2] || git('merge-base', 'HEAD', 'origin/main').trim();
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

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

let failed = false;
const short = base.slice(0, 7);

const mainOut = renderCases(git('show', `${base}:assets/quote-wizard.js`), null);
const ourOut = renderCases(read('assets/quote-wizard.js'), null);
for (const [name] of CASES) {
  if (ourOut[name] === mainOut[name]) {
    console.log(`PASS default equals main (${short}): ${name}`);
  } else {
    failed = true;
    console.log(`FAIL default differs from main (${short}): ${name}`);
  }
}

const mainLiquid = git('show', `${base}:sections/quote-wizard.liquid`);
if (stripCopyMode(read('sections/quote-wizard.liquid')) === mainLiquid) {
  console.log(`PASS section Liquid without the copy_mode lines equals main (${short})`);
} else {
  failed = true;
  console.log(`FAIL section Liquid without the copy_mode lines differs from main (${short})`);
}

process.exit(failed ? 1 : 0);
