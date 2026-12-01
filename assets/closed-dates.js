/**
 * Workshop days the quote wizard must not offer.
 * Add a future closure as one inclusive range (local dates, YYYY-MM-DD).
 * Safe for the browser (theme asset) and Node (tests).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ICorrectClosedDates = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var CLOSED_RANGES = [
    { start: '2026-12-25', end: '2027-01-03' }
  ];

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  /* Local calendar day. String compare is the check, never a timestamp. */
  function toISODate(value) {
    if (!value) return '';
    if (typeof value === 'string') {
      return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
    }
    if (Object.prototype.toString.call(value) !== '[object Date]' || isNaN(value.getTime())) return '';
    return value.getFullYear() + '-' + pad2(value.getMonth() + 1) + '-' + pad2(value.getDate());
  }

  function isClosedDate(value) {
    var iso = toISODate(value);
    if (!iso) return false;
    for (var i = 0; i < CLOSED_RANGES.length; i++) {
      var range = CLOSED_RANGES[i];
      if (iso >= range.start && iso <= range.end) return true;
    }
    return false;
  }

  function formatDayMonth(iso) {
    var parts = iso.split('-');
    return parseInt(parts[2], 10) + ' ' + MONTHS[parseInt(parts[1], 10) - 1];
  }

  function addOneDay(iso) {
    var parts = String(iso || '').split('-');
    if (parts.length !== 3) return '';
    var d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    if (isNaN(d.getTime())) return '';
    d.setDate(d.getDate() + 1);
    return toISODate(d);
  }

  /* Sentence for the first closure that overlaps [fromIso, toIso], or ''. */
  function noteForSpan(fromIso, toIso) {
    fromIso = toISODate(fromIso);
    toIso = toISODate(toIso);
    if (!fromIso || !toIso) return '';
    if (fromIso > toIso) {
      var swap = fromIso;
      fromIso = toIso;
      toIso = swap;
    }
    for (var i = 0; i < CLOSED_RANGES.length; i++) {
      var range = CLOSED_RANGES[i];
      if (range.start <= toIso && range.end >= fromIso) {
        return "We're closed from " + formatDayMonth(range.start) + ' to ' + formatDayMonth(range.end) + '. Pick a date after that.';
      }
    }
    return '';
  }

  /* Footer line while a closure has not ended. Empty from the day after `end`. */
  function holidayLine(now) {
    var today = toISODate(now || new Date());
    if (!today) return '';
    for (var i = 0; i < CLOSED_RANGES.length; i++) {
      var range = CLOSED_RANGES[i];
      if (!range.start || !range.end || range.end < today) continue;
      var reopen = addOneDay(range.end);
      if (!reopen) continue;
      return "We're closed for the holidays from " + formatDayMonth(range.start) + ' to ' + formatDayMonth(range.end) + '. Bookings open again on ' + formatDayMonth(reopen) + '.';
    }
    return '';
  }

  return {
    CLOSED_RANGES: CLOSED_RANGES,
    toISODate: toISODate,
    isClosedDate: isClosedDate,
    noteForSpan: noteForSpan,
    holidayLine: holidayLine
  };
});
