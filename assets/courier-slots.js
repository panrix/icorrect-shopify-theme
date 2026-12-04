/**
 * Courier collection slot helpers (#53 slice 3).
 *
 * Windows: Today (B1/B2 before 14:00 Europe/London), Tomorrow, or later — no customer-facing 2pm copy.
 * Day-parts: AM (09:00–12:00) / PM (12:00–17:00).
 * Today's Morning window closes at 12:00 London time (it has started and
 * is ending); after that only Today Afternoon is offered until the 14:00
 * same-day cutoff removes Today altogether.
 * B3/B4: earliest = tomorrow.
 * Cutoff always uses UK time — never the browser timezone.
 *
 * Safe for browser (theme asset) and Node (tests).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ICorrectCourierSlots = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var DAY_PARTS = [
    { id: 'AM', label: 'Morning', detail: '9am – 12pm', startHour: 9, endHour: 12 },
    { id: 'PM', label: 'Afternoon', detail: '12pm – 5pm', startHour: 12, endHour: 17 },
  ];

  /* London hour from which a day-part can no longer be booked for Today.
     AM closes at noon (its end). PM never closes on its own: Today is
     removed entirely at the 14:00 same-day cutoff (SAME_DAY_CUTOFF_HOUR). */
  var SAME_DAY_CUTOFF_HOUR = 14;
  var PART_CLOSES_AT = { AM: 12, PM: 17 };

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function toISODate(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function startOfDay(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  function addDays(d, n) {
    var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() + n);
    return x;
  }

  function isWeekend(d) {
    var day = d.getDay();
    return day === 0 || day === 6;
  }

  function loadClosedDates() {
    if (typeof module === 'object' && module.exports && typeof require === 'function') {
      return require('./closed-dates.js');
    }
    var g = typeof globalThis !== 'undefined' ? globalThis : null;
    return (g && g.ICorrectClosedDates) || null;
  }

  var ClosedDates = loadClosedDates();

  function isClosedDate(d) {
    return !!(ClosedDates && ClosedDates.isClosedDate(d));
  }

  /**
   * @param {string|null} band B1–B4
   * @param {Date} [now]
   * @returns {{ todayAllowed: boolean, earliest: Date, reason: string }}
   */
  function londonHour(now) {
    var parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(now || new Date());
    var hour = 0;
    var minute = 0;
    for (var i = 0; i < parts.length; i++) {
      if (parts[i].type === 'hour') hour = parseInt(parts[i].value, 10);
      if (parts[i].type === 'minute') minute = parseInt(parts[i].value, 10);
    }
    return hour + minute / 60;
  }

  function londonToday(now) {
    var parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(now || new Date());
    var get = function (type) {
      for (var i = 0; i < parts.length; i++) {
        if (parts[i].type === type) return parseInt(parts[i].value, 10);
      }
      return 0;
    };
    return new Date(get('year'), get('month') - 1, get('day'));
  }

  function earliestCollectionDay(band, now) {
    now = now || new Date();
    var today = startOfDay(londonToday(now));
    var hour = londonHour(now);
    var before2pm = hour < SAME_DAY_CUTOFF_HOUR;
    var inner = band === 'B1' || band === 'B2';

    if (inner && before2pm) {
      return {
        todayAllowed: true,
        earliest: today,
        reason: '', /* cutoff still applies; no 2pm marketing copy */
      };
    }
    if (inner && !before2pm) {
      return {
        todayAllowed: false,
        earliest: addDays(today, 1),
        reason: '',
      };
    }
    return {
      todayAllowed: false,
      earliest: addDays(today, 1),
      reason: '',
    };
  }

  /**
   * Build upcoming selectable dates (skip weekends and workshop closures).
   * Closed days are left out, and the list is still `count` long.
   * @param {string|null} band
   * @param {{ now?: Date, count?: number, includeWeekends?: boolean }} [opts]
   */
  function listCollectionDates(band, opts) {
    opts = opts || {};
    var now = opts.now || new Date();
    var count = opts.count || 8;
    var includeWeekends = !!opts.includeWeekends;
    var gate = earliestCollectionDay(band, now);
    var cursor = startOfDay(gate.earliest);
    var londonDay = startOfDay(londonToday(now));
    var todayISO = toISODate(londonDay);
    var out = [];

    var guard = 0;
    var maxGuard = Math.max(60, count * 3);
    while (out.length < count && guard < maxGuard) {
      guard += 1;
      if (!includeWeekends && isWeekend(cursor)) {
        cursor = addDays(cursor, 1);
        continue;
      }
      if (isClosedDate(cursor)) {
        cursor = addDays(cursor, 1);
        continue;
      }
      var iso = toISODate(cursor);
      var isToday = iso === todayISO;
      out.push({
        iso: iso,
        date: new Date(cursor.getTime()),
        isToday: isToday,
        labelDow: cursor.toLocaleDateString('en-GB', { weekday: 'short' }),
        labelDay: String(cursor.getDate()),
        labelMon: cursor.toLocaleDateString('en-GB', { month: 'short' }),
        headline: isToday ? 'Today' : iso === toISODate(addDays(londonDay, 1)) ? 'Tomorrow' : null,
      });
      cursor = addDays(cursor, 1);
    }
    return { gate: gate, dates: out };
  }

  function dayParts() {
    return DAY_PARTS.map(function (p) {
      return {
        id: p.id,
        label: p.label,
        detail: p.detail,
        windowLabel: p.label + ' (' + p.detail + ')',
      };
    });
  }

  /**
   * Is a day-part still bookable for the given date?
   * Only Today is ever restricted: a window whose close hour has passed
   * (London time, DST-safe) is unavailable. Future dates are always open.
   * @param {{ iso?: string, isToday?: boolean }|null} date slot date entry
   * @param {string|{id:string}} part day-part id or object
   * @param {Date} [now]
   */
  function isPartAvailable(date, part, now) {
    var id = part && typeof part === 'object' ? part.id : part;
    if (!date || !id) return false;
    var todayISO = toISODate(startOfDay(londonToday(now || new Date())));
    var isToday = date.iso ? date.iso === todayISO : !!date.isToday;
    if (!isToday) return true;
    var closes = PART_CLOSES_AT[id];
    if (typeof closes !== 'number') return true;
    return londonHour(now || new Date()) < closes;
  }

  /**
   * Day-parts for a date, each flagged available / unavailable.
   */
  function dayPartsFor(date, now) {
    return dayParts().map(function (p) {
      p.available = isPartAvailable(date, p.id, now);
      return p;
    });
  }

  /**
   * Default day-part id for a date: keep the preferred one when it is still
   * bookable, otherwise the first bookable window (Today after 12:00 -> PM).
   * @returns {string|null}
   */
  function defaultPartId(date, now, preferredId) {
    var parts = dayPartsFor(date, now);
    if (preferredId) {
      for (var i = 0; i < parts.length; i++) {
        if (parts[i].id === preferredId && parts[i].available) return preferredId;
      }
    }
    for (var j = 0; j < parts.length; j++) {
      if (parts[j].available) return parts[j].id;
    }
    return null;
  }

  /**
   * Is a chosen courier slot still bookable right now? Checks the same-day
   * cutoff for the band and the day-part close time.
   */
  function isSlotAvailable(band, date, part, now) {
    if (!date || !part) return false;
    now = now || new Date();
    var gate = earliestCollectionDay(band, now);
    if (date.iso && date.iso < toISODate(startOfDay(gate.earliest))) return false;
    return isPartAvailable(date, part, now);
  }

  /**
   * Human cart property for Collection Window.
   * @param {{ iso: string, isToday?: boolean }} date
   * @param {{ id: string, label: string, detail: string }} part
   */
  function formatCollectionWindow(date, part) {
    if (!date || !part) return '';
    var dayLabel = date.headline || date.iso;
    return dayLabel + ' · ' + part.label + ' ' + part.detail;
  }

  /**
   * Cart properties for a chosen slot (null-safe).
   */
  function slotCartProperties(date, part) {
    if (!date || !part) return null;
    return {
      'Collection Date': date.iso,
      'Collection Window': formatCollectionWindow(date, part),
    };
  }

  return {
    DAY_PARTS: DAY_PARTS,
    earliestCollectionDay: earliestCollectionDay,
    listCollectionDates: listCollectionDates,
    dayParts: dayParts,
    dayPartsFor: dayPartsFor,
    isPartAvailable: isPartAvailable,
    defaultPartId: defaultPartId,
    isSlotAvailable: isSlotAvailable,
    SAME_DAY_CUTOFF_HOUR: SAME_DAY_CUTOFF_HOUR,
    formatCollectionWindow: formatCollectionWindow,
    slotCartProperties: slotCartProperties,
    toISODate: toISODate,
    addDays: addDays,
  };
});
