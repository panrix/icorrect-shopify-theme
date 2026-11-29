#!/usr/bin/env node
/**
 * Writes scripts/courier/fixtures/wizard-copy-mode-default.json from the quote
 * wizard on a base commit (default: merge base with origin/main), so the copy
 * mode test can prove default output is unchanged against main.
 *
 * Run: node scripts/one-off/wizard-copy-mode-fixture.js [base-ref]
 */
'use strict';

const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { renderCases } = require('../courier/wizard-copy-mode.harness.js');

const root = path.join(__dirname, '../..');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
const base = process.argv[2] || git('merge-base', 'HEAD', 'origin/main').trim();
const js = git('show', `${base}:assets/quote-wizard.js`);
const liquid = git('show', `${base}:sections/quote-wizard.liquid`);

const fixture = {
  base,
  note: 'Default copy mode outputs rendered from the base commit. Regenerate only if the base wizard changes.',
  liquidSha256: crypto.createHash('sha256').update(liquid).digest('hex'),
  cases: renderCases(js, null),
};
const out = path.join(root, 'scripts/courier/fixtures/wizard-copy-mode-default.json');
fs.writeFileSync(out, JSON.stringify(fixture, null, 2) + '\n');
console.log(`wrote ${path.relative(root, out)} from ${base} (${Object.keys(fixture.cases).length} cases)`);
