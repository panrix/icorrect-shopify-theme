/**
 * Courier collection window after midday (Today Morning has passed).
 * Run: node --test scripts/courier/courier-slot-after-midday.test.js
 *
 * Clock is mocked by passing `now` (all helpers take it) and, for the
 * wizard wiring checks, by reading quote-wizard.js source.
 */
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const slots = require('../../assets/courier-slots.js');

/* Dec 2026 is GMT (UTC+0); Jul 2026 is BST (UTC+1). */
function gmt(y, m, d, h, min) { return new Date(Date.UTC(y, m, d, h, min || 0, 0)); }
function bst(y, m, d, h, min) { return new Date(Date.UTC(y, m, d, h - 1, min || 0, 0)); }

/* What the wizard pre-selects: first listed date + first open window. */
function firstSlot(band, now) {
  const { dates } = slots.listCollectionDates(band, { now, count: 10, includeWeekends: false });
  const date = dates[0];
  return { date, part: slots.defaultPartId(date, now, 'AM'), parts: slots.dayPartsFor(date, now) };
}

describe('Today Morning closes at 12:00 London (GMT, Tue 1 Dec 2026)', () => {
  it('11:59: Today, Morning still default and open', () => {
    const s = firstSlot('B1', gmt(2026, 11, 1, 11, 59));
    assert.equal(s.date.headline, 'Today');
    assert.equal(s.part, 'AM');
    assert.deepEqual(s.parts.map((p) => p.available), [true, true]);
  });

  it('12:00 exactly: Morning closed, Afternoon default', () => {
    const s = firstSlot('B2', gmt(2026, 11, 1, 12, 0));
    assert.equal(s.date.headline, 'Today');
    assert.equal(s.part, 'PM');
  });

  it('12:01: Today stays, Morning disabled, Afternoon default', () => {
    const now = gmt(2026, 11, 1, 12, 1);
    const s = firstSlot('B1', now);
    assert.equal(s.date.headline, 'Today');
    assert.equal(s.date.iso, '2026-12-01');
    assert.equal(s.part, 'PM');
    assert.deepEqual(s.parts.map((p) => [p.id, p.available]), [['AM', false], ['PM', true]]);
  });

  it('12:34 (the case seen 30 Nov): Afternoon default, not the passed Morning', () => {
    const s = firstSlot('B2', gmt(2026, 11, 1, 12, 34));
    assert.equal(s.part, 'PM');
  });

  it('13:59: Today still offered (14:00 cutoff kept), Afternoon only', () => {
    const now = gmt(2026, 11, 1, 13, 59);
    const s = firstSlot('B1', now);
    assert.equal(s.date.headline, 'Today');
    assert.equal(s.part, 'PM');
    assert.equal(slots.earliestCollectionDay('B1', now).todayAllowed, true);
  });

  it('14:01: Today gone, Tomorrow Morning default and open', () => {
    const now = gmt(2026, 11, 1, 14, 1);
    const s = firstSlot('B1', now);
    assert.equal(s.date.headline, 'Tomorrow');
    assert.equal(s.date.iso, '2026-12-02');
    assert.equal(s.part, 'AM');
    assert.deepEqual(s.parts.map((p) => p.available), [true, true]);
  });

  it('future dates keep both windows after midday', () => {
    const now = gmt(2026, 11, 1, 13, 0);
    const { dates } = slots.listCollectionDates('B1', { now, count: 4, includeWeekends: false });
    dates.slice(1).forEach((d) => {
      assert.equal(slots.isPartAvailable(d, 'AM', now), true, d.iso);
      assert.equal(slots.defaultPartId(d, now, 'AM'), 'AM');
    });
  });

  it('a chosen Afternoon is kept when moving to a later date', () => {
    const now = gmt(2026, 11, 1, 12, 30);
    const { dates } = slots.listCollectionDates('B1', { now, count: 3 });
    assert.equal(slots.defaultPartId(dates[1], now, 'PM'), 'PM');
  });
});

describe('Outer London (B3/B4) is never affected', () => {
  it('B4 at 12:01: earliest is Tomorrow and Morning is open', () => {
    const s = firstSlot('B4', gmt(2026, 11, 1, 12, 1));
    assert.equal(s.date.headline, 'Tomorrow');
    assert.equal(s.part, 'AM');
  });
});

describe('Weekends and Fridays', () => {
  it('Saturday 12:30: first date is Monday, Morning default', () => {
    const s = firstSlot('B1', gmt(2026, 11, 5, 12, 30)); // Sat 5 Dec 2026
    assert.equal(s.date.iso, '2026-12-07');
    assert.equal(s.date.isToday, false);
    assert.equal(s.part, 'AM');
  });

  it('Sunday 09:00: first date is Monday (Tomorrow), Morning default', () => {
    const s = firstSlot('B2', gmt(2026, 11, 6, 9, 0));
    assert.equal(s.date.iso, '2026-12-07');
    assert.equal(s.date.headline, 'Tomorrow');
    assert.equal(s.part, 'AM');
  });

  it('Friday 12:30: Today Afternoon default', () => {
    const s = firstSlot('B1', gmt(2026, 11, 4, 12, 30)); // Fri 4 Dec 2026
    assert.equal(s.date.iso, '2026-12-04');
    assert.equal(s.part, 'PM');
  });

  it('Friday 14:30: skips the weekend to Monday Morning', () => {
    const s = firstSlot('B1', gmt(2026, 11, 4, 14, 30));
    assert.equal(s.date.iso, '2026-12-07');
    assert.equal(s.part, 'AM');
  });
});

describe('DST-safe: uses Europe/London, not UTC or the browser zone', () => {
  it('BST 12:01 London (11:01 UTC): Morning closed', () => {
    const s = firstSlot('B1', bst(2026, 6, 1, 12, 1)); // Wed 1 Jul 2026
    assert.equal(s.date.headline, 'Today');
    assert.equal(s.part, 'PM');
  });

  it('BST 11:59 London (10:59 UTC): Morning still open', () => {
    const s = firstSlot('B1', bst(2026, 6, 1, 11, 59));
    assert.equal(s.part, 'AM');
  });

  it('BST 13:30 London (12:30 UTC) is before the 14:00 cutoff', () => {
    assert.equal(slots.earliestCollectionDay('B1', bst(2026, 6, 1, 13, 30)).todayAllowed, true);
  });
});

describe('isSlotAvailable (Book-time re-check for a page left open)', () => {
  const today = { iso: '2026-12-01', isToday: true };
  const am = { id: 'AM' };
  const pm = { id: 'PM' };
  it('Today Morning chosen at 11:50 is refused at 12:05', () => {
    assert.equal(slots.isSlotAvailable('B1', today, am, gmt(2026, 11, 1, 11, 50)), true);
    assert.equal(slots.isSlotAvailable('B1', today, am, gmt(2026, 11, 1, 12, 5)), false);
  });
  it('Today Afternoon is refused after the 14:00 cutoff', () => {
    assert.equal(slots.isSlotAvailable('B1', today, pm, gmt(2026, 11, 1, 13, 59)), true);
    assert.equal(slots.isSlotAvailable('B1', today, pm, gmt(2026, 11, 1, 14, 1)), false);
  });
  it('Tomorrow Morning is fine at any time today', () => {
    assert.equal(slots.isSlotAvailable('B1', { iso: '2026-12-02' }, am, gmt(2026, 11, 1, 16, 0)), true);
  });
});

describe('quote-wizard.js wiring', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../assets/quote-wizard.js'), 'utf8');
  it('courier default part goes through defaultPartId', () => {
    assert.match(src, /ICorrectCourierSlots\.defaultPartId\(_collectionSlot\.date, new Date\(\), keepPart\)/);
  });
  it('courier window gate runs after walk-in applyMode and skips workshop', () => {
    assert.match(src, /function applyCourierPartGate\(panel\)[\s\S]*?selectedServiceKind\(\) === 'workshop'\) return;/);
    assert.match(src, /onAutoPM:[\s\S]*?\}\);\s*applyCourierPartGate\(panel\);/);
  });
  it('Book re-checks the slot is still open', () => {
    assert.match(src, /isSlotAvailable\(_courierQuote\.band, _collectionSlot\.date, _collectionSlot\.part, new Date\(\)\)/);
  });
  it('a choice moved by the gate (page open across noon) stops Book once', () => {
    assert.match(src, /if \(curId\) _slotAutoMoved = true;/);
    assert.match(src, /if \(keepPart && gatedPart !== keepPart\) _slotAutoMoved = true;/);
    assert.match(src, /if \(_slotAutoMoved\) \{[\s\S]*?_slotAutoMoved = false;[\s\S]*?return null;/);
  });
  it('picking a window or date clears the moved flag', () => {
    assert.match(src, /_collectionSlot\.part = parts\.filter\(function\(p\) \{ return p\.id === id; \}\)\[0\] \|\| null;\s*_slotAutoMoved = false;/);
    assert.match(src, /_collectionSlot\.date = found;\s*_slotAutoMoved = false;/);
  });
  it('no em dashes added in new copy', () => {
    const added = src.slice(src.indexOf('function applyCourierPartGate'), src.indexOf('function applySlotMode'));
    assert.equal(added.includes('\u2014'), false);
  });
});
