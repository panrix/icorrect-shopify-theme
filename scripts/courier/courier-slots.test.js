/**
 * Collection slot cutoff tests (#53 slice 3).
 * Run: node --test scripts/courier/courier-slots.test.js
 */
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {
  earliestCollectionDay,
  listCollectionDates,
  dayParts,
  slotCartProperties,
  toISODate,
} = require('../../assets/courier-slots.js');
const Closed = require('../../assets/closed-dates.js');
const Journey = require('../../assets/repair-journey.js');

const ROOT = path.join(__dirname, '../..');
const CLOSURE_NOTE = "We're closed from 25 December to 3 January. Pick a date after that.";

function loadWalkin() {
  const code = fs.readFileSync(path.join(ROOT, 'assets/quote-wizard-walkin.js'), 'utf8');
  const sandbox = { window: { ICorrectClosedDates: Closed } };
  vm.runInNewContext(code, sandbox);
  return sandbox.window.ICorrectWalkin;
}

function isoOf(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Sep 2026 is BST (UTC+1). */
function bst(y, m, d, hourLondon, min) {
  return new Date(Date.UTC(y, m, d, hourLondon - 1, min || 0, 0));
}

describe('earliestCollectionDay cutoff', () => {
  it('B1 before 2pm UK → today allowed', () => {
    const now = bst(2026, 8, 11, 13, 30); // Fri 11 Sep 2026 13:30 London
    const g = earliestCollectionDay('B1', now);
    assert.equal(g.todayAllowed, true);
    assert.equal(toISODate(g.earliest), '2026-09-11');
  });

  it('B2 after 2pm UK → tomorrow', () => {
    const now = bst(2026, 8, 11, 14, 0);
    const g = earliestCollectionDay('B2', now);
    assert.equal(g.todayAllowed, false);
    assert.equal(toISODate(g.earliest), '2026-09-12');
  });

  it('B4 before 2pm UK → still tomorrow (outer London)', () => {
    const now = bst(2026, 8, 11, 10, 0);
    const g = earliestCollectionDay('B4', now);
    assert.equal(g.todayAllowed, false);
    assert.equal(toISODate(g.earliest), '2026-09-12');
  });

  it('B3 after 2pm UK → tomorrow', () => {
    const now = bst(2026, 8, 11, 16, 0);
    const g = earliestCollectionDay('B3', now);
    assert.equal(g.todayAllowed, false);
    assert.equal(toISODate(g.earliest), '2026-09-12');
  });
});

describe('listCollectionDates', () => {
  it('B2 before 2pm includes Today as first option', () => {
    const now = bst(2026, 8, 11, 11, 0);
    const { dates } = listCollectionDates('B2', { now: now, count: 5, includeWeekends: true });
    assert.equal(dates[0].isToday, true);
    assert.equal(dates[0].headline, 'Today');
    assert.equal(dates[1].headline, 'Tomorrow');
  });

  it('B4 never offers Today', () => {
    const now = bst(2026, 8, 11, 11, 0);
    const { dates } = listCollectionDates('B4', { now: now, count: 5, includeWeekends: true });
    assert.equal(dates[0].isToday, false);
    assert.equal(dates[0].headline, 'Tomorrow');
  });

  it('21 Dec 2026 offers 24 Dec and 4 Jan, and nothing from 25 Dec through 3 Jan', () => {
    // 21 Dec 2026 10:00 Europe/London is GMT (UTC+0).
    const now = new Date(Date.UTC(2026, 11, 21, 10, 0, 0));
    const { dates } = listCollectionDates('B2', { now: now, count: 28, includeWeekends: false });
    const isos = dates.map((d) => d.iso);
    assert.equal(dates.length, 28);
    assert.ok(isos.includes('2026-12-21'));
    assert.ok(isos.includes('2026-12-24'));
    assert.ok(isos.includes('2027-01-04'));
    for (const iso of isos) {
      assert.equal(iso >= '2026-12-25' && iso <= '2027-01-03', false, iso);
      assert.equal(Closed.isClosedDate(iso), false, iso);
    }
    assert.equal(Closed.noteForSpan(isos[0], isos[isos.length - 1]), CLOSURE_NOTE);
  });

  it('hides the closure note when the bookable window misses the closure', () => {
    const now = bst(2026, 8, 11, 11, 0);
    const { dates } = listCollectionDates('B2', { now: now, count: 28, includeWeekends: false });
    const isos = dates.map((d) => d.iso);
    assert.equal(Closed.noteForSpan(isos[0], isos[isos.length - 1]), '');
    assert.equal(Closed.noteForSpan('2027-01-04', '2027-02-12'), '');
  });
});

describe('workshop closure boundaries', () => {
  it('closes 25 Dec 2026 through 3 Jan 2027 inclusive', () => {
    assert.equal(Closed.isClosedDate('2026-12-24'), false);
    assert.equal(Closed.isClosedDate('2026-12-25'), true);
    assert.equal(Closed.isClosedDate('2027-01-03'), true);
    assert.equal(Closed.isClosedDate('2027-01-04'), false);
    assert.equal(Closed.isClosedDate(new Date(2026, 11, 29)), true);
    assert.equal(Closed.noteForSpan('2026-12-29', '2027-02-01'), CLOSURE_NOTE);
  });

  it('holiday line stays through 3 January and hides on 4 January', () => {
    const line = "We're closed for the holidays from 25 December to 3 January. Bookings open again on 4 January.";
    assert.equal(Closed.holidayLine(new Date(2026, 11, 1)), line);
    assert.equal(Closed.holidayLine(new Date(2026, 11, 25)), line);
    assert.equal(Closed.holidayLine(new Date(2027, 0, 3)), line);
    assert.equal(Closed.holidayLine(new Date(2027, 0, 4)), '');
  });
});

describe('walk-in Today during the closure', () => {
  const walkin = loadWalkin();
  const later = [{ iso: '2027-01-04', date: new Date(2027, 0, 4) }];

  it('does not offer Today on 29 Dec 2026', () => {
    const wall = { date: new Date(2026, 11, 29), hour: 10 };
    const res = walkin.dates(later, wall, isoOf, { allowSameDay: true });
    assert.equal(res.length, 1);
    assert.equal(res[0].iso, '2027-01-04');
    assert.notEqual(res[0].headline, 'Today');
  });

  it('still offers Today on an open weekday before 3pm', () => {
    const wall = { date: new Date(2026, 11, 22), hour: 10 };
    const res = walkin.dates([{ iso: '2026-12-23', date: new Date(2026, 11, 23) }], wall, isoOf, { allowSameDay: true });
    assert.equal(res[0].iso, '2026-12-22');
    assert.equal(res[0].headline, 'Today');
  });
});

describe('return estimate skips the closure', () => {
  it('iPhone collected Thu 24 Dec is back Mon 4 Jan', () => {
    const collect = new Date(2026, 11, 24);
    assert.equal(toISODate(Journey.courierRepairJourney('iphone', collect).returnDate), '2027-01-04');
  });

  it('iPhone collected Wed 23 Dec is still back Thu 24 Dec', () => {
    const collect = new Date(2026, 11, 23);
    assert.equal(toISODate(Journey.courierRepairJourney('iphone', collect).returnDate), '2026-12-24');
  });
});

describe('closure note is wired into the date picker', () => {
  const wizard = fs.readFileSync(path.join(ROOT, 'assets/quote-wizard.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'assets/quote-wizard.css'), 'utf8');
  const liquid = fs.readFileSync(path.join(ROOT, 'sections/quote-wizard.liquid'), 'utf8');

  it('shows the shared sentence beside the date strip and the more-dates calendar', () => {
    assert.match(wizard, /function closureNoteText/);
    assert.match(wizard, /noteForSpan/);
    assert.match(wizard, /id="qwClosureNote"/);
    assert.match(wizard, /id="qwCalClosureNote"/);
    assert.match(css, /\.qw-closure-note/);
    assert.match(liquid, /closed-dates\.js/);
  });

  it('keeps a holiday line at the bottom of every step until the closure ends', () => {
    assert.match(wizard, /function paintHolidayLine/);
    assert.match(wizard, /holidayLine/);
    assert.ok(liquid.indexOf('id="qwHolidayLine"') > liquid.indexOf('id="qw-s4"'));
    assert.match(css, /\.qw-holiday-line/);
  });
});

describe('day parts + cart properties', () => {
  it('exposes AM and PM windows', () => {
    const parts = dayParts();
    assert.deepEqual(parts.map((p) => p.id), ['AM', 'PM']);
  });

  it('slotCartProperties sets Collection Date and Collection Window', () => {
    const props = slotCartProperties(
      { iso: '2026-09-12', headline: 'Tomorrow' },
      { id: 'AM', label: 'Morning', detail: '9am – 12pm' }
    );
    assert.equal(props['Collection Date'], '2026-09-12');
    assert.match(props['Collection Window'], /Tomorrow/);
    assert.match(props['Collection Window'], /Morning/);
  });

  it('null-safe when slot incomplete', () => {
    assert.equal(slotCartProperties(null, dayParts()[0]), null);
    assert.equal(slotCartProperties({ iso: '2026-09-12' }, null), null);
  });
});
