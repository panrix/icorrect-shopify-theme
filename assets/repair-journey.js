/**
 * Courier / mail-in / diagnostic journey clocks (Ricky 2026-09-14).
 *
 * Conversion bias: shortest honest working-day clock when parts are in stock.
 * Courier collection day is day 1 of the clock.
 * iPhone known repair: 1 working day (collect Mon → back Tue).
 * MacBook / iPad known repair: 2 working days (collect Mon → back Wed).
 * Watch stays 3 (adhesive cure — physical constraint).
 * iPhone front camera on a Face ID model: 5-7 working days (Michael 2026-10-30).
 * The Face ID module is ordered from Apple for each device. Dates use the
 * upper bound (7) so the promise holds. Labels show the range.
 * Diagnostic: collect/receive → diagnose + email quote in 2 working days
 * (Ricky 2026-12-02, ICO-214). Express diagnostic: with us by 12:00 → quote
 * the same day by 6pm, otherwise the next working day.
 * Liquid and logic board diagnostics: 2 to 3 working days (ruling D6, confirmed
 * 2026-12-03, opts.board). Dates use 3 so the promise holds.
 * Express repair (MacBook): opts.speed 'next' = 1 working day, 'same' = same day.
 * Device stays with us. No return until the customer approves a repair.
 *
 * Mail-in: pack ships same UK working day until 15:00 Europe/London.
 * UPost / device with us = next working day. Then bench, then return +1.
 * Clocks always use Europe/London — never the browser timezone.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ICorrectRepairJourney = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var PACK_CUTOFF_HOUR = 15;
  var LONDON_TZ = 'Europe/London';
  var DIAGNOSTIC_DAYS = 2;
  var BOARD_DIAGNOSTIC_DAYS = 3;

  /* Days used for dates, and the wording, for a standard diagnostic. */
  function diagnosticDays(opts) {
    return opts && opts.board ? BOARD_DIAGNOSTIC_DAYS : DIAGNOSTIC_DAYS;
  }
  function diagnosticDaysLabel(opts) {
    return (opts && opts.board ? DIAGNOSTIC_DAYS + ' to ' + BOARD_DIAGNOSTIC_DAYS : DIAGNOSTIC_DAYS) + ' working days';
  }
  var EXPRESS_CUTOFF_HOUR = 12;
  var EXPRESS_PRICES = { next: 79, same: 149, diagnostic: 49 };

  function loadClosedDates() {
    if (typeof module === 'object' && module.exports && typeof require === 'function') {
      return require('./closed-dates.js');
    }
    var g = typeof globalThis !== 'undefined' ? globalThis : null;
    return (g && g.ICorrectClosedDates) || null;
  }

  var ClosedDates = loadClosedDates();

  function londonWall(now) {
    var n = now || new Date();
    var parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: LONDON_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(n);
    var get = function (type) {
      for (var i = 0; i < parts.length; i++) {
        if (parts[i].type === type) return parts[i].value;
      }
      return '0';
    };
    var year = parseInt(get('year'), 10);
    var month = parseInt(get('month'), 10) - 1;
    var day = parseInt(get('day'), 10);
    var hour = parseInt(get('hour'), 10);
    var minute = parseInt(get('minute'), 10);
    return {
      date: new Date(year, month, day),
      hour: hour + minute / 60
    };
  }

  /* iPhone front camera / Face ID: the module is ordered from Apple per device. */
  var APPLE_FACE_ID_REPAIR_TYPES = { 'front-camera': true, 'face-id': true };
  var APPLE_FACE_ID_DAYS = { min: 5, max: 7 };
  var APPLE_FACE_ID_NOTE = 'The Face ID module needs to be ordered directly from Apple.';

  /* iPhone SE and iPhone 8 / 8 Plus have no Face ID. No model = assume Face ID. */
  function modelHasFaceId(model) {
    var name = String(model || '');
    if (!name) return true;
    if (/iPhone\s*SE\b/i.test(name)) return false;
    if (/\biPhone\s*8(\s*Plus)?\b/i.test(name)) return false;
    return true;
  }

  function repairTypesOf(opts) {
    var list = [];
    if (opts.repairType) list.push(opts.repairType);
    if (opts.repairTypes && opts.repairTypes.length) list = list.concat(opts.repairTypes);
    return list.map(function (t) { return String(t || '').toLowerCase(); });
  }

  /* True when any repair in the booking needs the Apple Face ID module. */
  function needsAppleFaceIdModule(device, opts) {
    opts = opts || {};
    if (opts.diagnostic || device !== 'iphone') return false;
    if (!modelHasFaceId(opts.model)) return false;
    var types = repairTypesOf(opts);
    for (var i = 0; i < types.length; i++) {
      if (APPLE_FACE_ID_REPAIR_TYPES[types[i]]) return true;
    }
    return false;
  }

  /* { min, max } working days on the bench. Mixed bookings take the longest. */
  function repairBenchRange(device, opts) {
    opts = opts || {};
    if (opts.diagnostic) return { min: DIAGNOSTIC_DAYS, max: diagnosticDays(opts) };
    if (opts.speed === 'same') return { min: 0, max: 0 };
    if (opts.speed === 'next') return { min: 1, max: 1 };
    if (needsAppleFaceIdModule(device, opts)) {
      return { min: APPLE_FACE_ID_DAYS.min, max: APPLE_FACE_ID_DAYS.max };
    }
    if (device === 'iphone') return { min: 1, max: 1 };
    if (device === 'watch') return { min: 3, max: 3 };
    // MacBook / iPad: 2 working days (Ricky 2026-09-14 confirm).
    return { min: 2, max: 2 };
  }

  /* Days used for dates. Always the upper bound of the range. */
  function repairBenchDays(device, opts) {
    return repairBenchRange(device, opts).max;
  }

  /* Client line explaining a longer clock, or ''. */
  function turnaroundNote(device, opts) {
    return needsAppleFaceIdModule(device, opts) ? APPLE_FACE_ID_NOTE : '';
  }

  function startOfDay(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  function isWorkingDay(d) {
    var day = d.getDay();
    if (day === 0 || day === 6) return false;
    return !(ClosedDates && ClosedDates.isClosedDate(d));
  }

  function addWorkingDays(fromDate, n) {
    var d = startOfDay(fromDate);
    var left = n;
    if (left <= 0) return d;
    while (left > 0) {
      d.setDate(d.getDate() + 1);
      if (isWorkingDay(d)) left--;
    }
    return d;
  }

  function packShipDate(now) {
    var wall = londonWall(now);
    var d = startOfDay(wall.date);
    if (!isWorkingDay(d) || wall.hour >= PACK_CUTOFF_HOUR) {
      return addWorkingDays(d, 1);
    }
    return d;
  }

  function turnaroundClaimLabel(device, opts) {
    opts = opts || {};
    if (opts.diagnostic) return opts.speed === 'express' ? 'Express quote' : 'Quote in ' + diagnosticDaysLabel(opts);
    if (opts.speed === 'same') return 'Same day';
    var range = repairBenchRange(device, opts);
    if (range.min !== range.max) return range.min + '-' + range.max + ' working days';
    if (range.max === 1) return '1 working day';
    return range.max + ' working days';
  }

  function repairOpts(opts) {
    var o = {};
    opts = opts || {};
    for (var k in opts) if (Object.prototype.hasOwnProperty.call(opts, k)) o[k] = opts[k];
    o.diagnostic = false;
    return o;
  }

  function courierRepairJourney(device, collectDate, opts) {
    var ro = repairOpts(opts);
    var bench = repairBenchDays(device, ro);
    var note = turnaroundNote(device, ro);
    if (!collectDate) {
      return {
        kind: 'repair',
        steps: [
          { title: 'We collect', meta: 'Pick a collection window' },
          { title: 'We repair', meta: turnaroundClaimLabel(device, ro) },
          { title: 'Back to you', meta: 'After repair' }
        ],
        returnDate: null,
        quoteDate: null,
        note: note
      };
    }
    var returnDate = addWorkingDays(collectDate, bench);
    return {
      kind: 'repair',
      steps: [
        { title: 'We collect', meta: collectDate },
        { title: 'We repair', meta: turnaroundClaimLabel(device, ro) },
        { title: 'Back to you', meta: returnDate }
      ],
      returnDate: returnDate,
      quoteDate: null,
      note: note
    };
  }

  /* opts: { speed: 'express', part: 'AM'|'PM', now, board } */
  function diagnosticQuoteDate(withUs, opts) {
    opts = opts || {};
    if (opts.speed !== 'express') return addWorkingDays(withUs, diagnosticDays(opts));
    var wall = londonWall(opts.now);
    var isToday = startOfDay(withUs).getTime() === startOfDay(wall.date).getTime();
    var late = opts.part === 'PM' || (isToday && wall.hour >= EXPRESS_CUTOFF_HOUR);
    return late ? addWorkingDays(withUs, 1) : startOfDay(withUs);
  }

  function courierDiagnosticJourney(collectDate, opts) {
    if (!collectDate) {
      return {
        kind: 'diagnostic',
        steps: [
          { title: 'We collect', meta: 'Pick a collection window' },
          { title: 'We diagnose & email your quote', meta: diagnosticDaysLabel(opts) + ' after collection' },
          { title: 'You decide next', meta: 'You approve before any work starts' }
        ],
        returnDate: null,
        quoteDate: null
      };
    }
    var quoteDate = diagnosticQuoteDate(collectDate, opts);
    return {
      kind: 'diagnostic',
      steps: [
        { title: 'We collect', meta: collectDate },
        { title: 'We diagnose & email your quote', meta: quoteDate },
        { title: 'You decide next', meta: 'You approve before any work starts' }
      ],
      returnDate: null,
      quoteDate: quoteDate
    };
  }

  function mailinRepairJourney(device, now, opts) {
    var ro = repairOpts(opts);
    var bench = repairBenchDays(device, ro);
    var ship = packShipDate(now);
    var weReceive = addWorkingDays(ship, 1);
    var repairDone = addWorkingDays(weReceive, bench);
    var returnDate = addWorkingDays(repairDone, 1);
    return {
      kind: 'repair',
      steps: [
        { title: 'We send packaging', meta: ship },
        { title: 'You post the device', meta: weReceive },
        { title: 'We repair', meta: turnaroundClaimLabel(device, ro) },
        { title: 'Back to you', meta: returnDate }
      ],
      returnDate: returnDate,
      quoteDate: null,
      note: turnaroundNote(device, ro)
    };
  }

  function mailinDiagnosticJourney(now, opts) {
    var ship = packShipDate(now);
    var weReceive = addWorkingDays(ship, 1);
    var express = !!(opts && opts.speed === 'express');
    var quoteDate = addWorkingDays(weReceive, express ? 1 : diagnosticDays(opts));
    return {
      kind: 'diagnostic',
      steps: [
        { title: 'We send packaging', meta: ship },
        { title: 'You post the device', meta: weReceive },
        { title: 'We diagnose & email your quote', meta: quoteDate },
        { title: 'You decide next', meta: 'You approve before any work starts' }
      ],
      returnDate: null,
      quoteDate: quoteDate
    };
  }

  /* Standard / Express choices for the price card. Pure: no DOM, no clock of its own.
     o: { diagnostic, board, device, now, collect (earliest collection Date, default today),
          capacity: { next, same, diagnostic } slots left today }.
     A slot count that is missing or 0 reads as full, so Express never oversells.
     Each option: { id, price, date, time, left, from (first bookable day), disabled, reason }. */
  function speedOptions(o) {
    o = o || {};
    var wall = londonWall(o.now);
    var today = startOfDay(wall.date);
    var collect = o.collect ? startOfDay(o.collect) : today;
    var cap = o.capacity || {};
    var left = function (k) { var n = Number(cap[k]); return n > 0 ? n : 0; };
    var todayOpen = isWorkingDay(today) && collect.getTime() === today.getTime();
    var beforeCutoff = todayOpen && wall.hour < EXPRESS_CUTOFF_HOUR;
    var tomorrow = addWorkingDays(today, 1);
    var later = function (d) { return d.getTime() > collect.getTime() ? d : collect; };
    if (o.diagnostic) {
      var full = left('diagnostic') === 0;
      var exFrom = full ? later(tomorrow) : collect;
      var exDate = full ? exFrom : (beforeCutoff ? today : later(tomorrow));
      return [
        { id: 'standard', price: 0, date: addWorkingDays(collect, diagnosticDays(o)), from: collect, disabled: false },
        { id: 'express', price: EXPRESS_PRICES.diagnostic, date: exDate, today: exDate.getTime() === today.getTime(),
          left: left('diagnostic'), full: full, from: exFrom, disabled: false }
      ];
    }
    var bench = repairBenchDays(o.device, o);
    var out = [{ id: 'standard', price: 0, days: bench, date: addWorkingDays(collect, bench), from: collect, disabled: false }];
    if (o.device !== 'macbook') return out;
    var nextFull = left('next') === 0;
    var nextFrom = nextFull ? later(tomorrow) : collect;
    out.push({ id: 'next', price: EXPRESS_PRICES.next, date: addWorkingDays(nextFrom, 1), left: left('next'), full: nextFull, from: nextFrom, disabled: false });
    var sameFull = left('same') === 0;
    out.push({ id: 'same', price: EXPRESS_PRICES.same, date: today, left: left('same'), full: sameFull, from: today,
      disabled: !beforeCutoff || sameFull, reason: !beforeCutoff ? 'cutoff' : (sameFull ? 'full' : ''), opens: tomorrow });
    return out;
  }

  return {
    DIAGNOSTIC_DAYS: DIAGNOSTIC_DAYS,
    diagnosticDays: diagnosticDays,
    diagnosticDaysLabel: diagnosticDaysLabel,
    EXPRESS_CUTOFF_HOUR: EXPRESS_CUTOFF_HOUR,
    EXPRESS_PRICES: EXPRESS_PRICES,
    speedOptions: speedOptions,
    diagnosticQuoteDate: diagnosticQuoteDate,
    PACK_CUTOFF_HOUR: PACK_CUTOFF_HOUR,
    APPLE_FACE_ID_NOTE: APPLE_FACE_ID_NOTE,
    repairBenchDays: repairBenchDays,
    repairBenchRange: repairBenchRange,
    needsAppleFaceIdModule: needsAppleFaceIdModule,
    turnaroundNote: turnaroundNote,
    addWorkingDays: addWorkingDays,
    packShipDate: packShipDate,
    turnaroundClaimLabel: turnaroundClaimLabel,
    courierRepairJourney: courierRepairJourney,
    courierDiagnosticJourney: courierDiagnosticJourney,
    mailinRepairJourney: mailinRepairJourney,
    mailinDiagnosticJourney: mailinDiagnosticJourney
  };
});
