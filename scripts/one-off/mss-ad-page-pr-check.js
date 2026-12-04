#!/usr/bin/env node
/**
 * One-off PR check for the MacBook screen service ads page (PR #162).
 * Not part of the permanent test suite: run it by hand on this branch only.
 *
 *   node scripts/one-off/mss-ad-page-pr-check.js
 *
 * Checks, against the merge-base with origin/main (committed and working tree):
 *   1. the quote wizard section, every asset it loads and every snippet it
 *      renders are unchanged;
 *   2. the branch only adds files (no existing file modified, deleted or renamed).
 * Exits 1 on any failure.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '../..');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

const base = git('merge-base', 'origin/main', 'HEAD');
const wizard = 'sections/quote-wizard.liquid';
const src = fs.readFileSync(path.join(root, wizard), 'utf8');
const assets = [...src.matchAll(/'([\w.-]+)'\s*\|\s*asset_url/g)].map((m) => `assets/${m[1]}`);
const snippets = [...src.matchAll(/\{%-?\s*render\s+'([\w-]+)'/g)].map((m) => `snippets/${m[1]}.liquid`);
const wizardFiles = [...new Set([wizard, ...assets, ...snippets])];

let failed = false;

const wizardDiff = git('diff', '--name-only', base, '--', ...wizardFiles);
if (wizardDiff) {
  failed = true;
  console.log(`FAIL quote wizard files changed:\n${wizardDiff}`);
} else {
  console.log(`PASS quote wizard unchanged (${wizardFiles.length} files vs ${base.slice(0, 7)})`);
}

const changed = git('diff', '--name-status', base)
  .split('\n')
  .filter(Boolean)
  .filter((l) => !l.startsWith('A\t'));
if (changed.length) {
  failed = true;
  console.log(`FAIL existing files changed:\n${changed.join('\n')}`);
} else {
  console.log('PASS branch only adds files');
}

process.exit(failed ? 1 : 0);
