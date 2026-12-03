/* Walk-in ("Bring it to our workshop") helpers for quote-wizard.js.
   Kept in their own file so quote-wizard.js stays smaller.
   No state lives here: quote-wizard.js passes in what each helper needs. */
(function () {
  'use strict';

  var LAST_HOUR = 15; /* same-day drop-off offered Mon to Fri until 3pm London time */
  var FIRST_SLOT = 9, LAST_SLOT = 17; /* hourly appointments, 9am to 5pm */

  /* Appointment times still open. after: London hour now when the day is today, 0 otherwise.
     label is stored on the order ("10am"); half is the morning/afternoon the clocks work from. */
  function times(after, morningOnly) {
    var out = [];
    for (var h = FIRST_SLOT; h <= LAST_SLOT; h++) {
      if (h <= after || (morningOnly && h >= 12)) continue;
      var label = (h > 12 ? h - 12 : h) + (h < 12 ? 'am' : 'pm');
      out.push({ id: label, label: label, detail: '', windowLabel: label, half: h < 12 ? 'AM' : 'PM' });
    }
    return out;
  }

  function isClosedDay(iso) {
    var api = typeof window !== 'undefined' ? window.ICorrectClosedDates : null;
    return !!(api && typeof api.isClosedDate === 'function' && api.isClosedDate(iso));
  }

  /* Courier dates start tomorrow; a walk-in can be today while enabled and before 3pm London time. */
  function dates(list, wall, isoOf, opts) {
    if (opts && opts.allowSameDay === false) return list;
    var d = wall.date;
    var dow = d.getDay();
    if (dow < 1 || dow > 5 || wall.hour >= LAST_HOUR) return list;
    var iso = isoOf(d);
    if (isClosedDay(iso)) return list;
    if (list.length && list[0].iso === iso) return list;
    return [{
      iso: iso,
      date: new Date(d.getTime()),
      isToday: true,
      labelDow: d.toLocaleDateString('en-GB', { weekday: 'short' }),
      labelDay: String(d.getDate()),
      labelMon: d.toLocaleDateString('en-GB', { month: 'short' }),
      headline: 'Today'
    }].concat(list);
  }

  /* h: { drop (Date|null), time, bench, turnaround, note, diagnostic, diagnosticDays, fmt, addWorkingDays } */
  function journey(h) {
    var dropMeta = h.drop ? h.fmt(h.drop) + (h.time ? ', ' + h.time : '') : 'Pick an appointment time';
    if (h.diagnostic) {
      var quoteDate = h.drop ? (h.quoteDate || h.addWorkingDays(h.drop, 2)) : null;
      var diagSteps = [
        { title: 'You drop it off', meta: dropMeta },
        { title: 'We diagnose & email your quote', meta: quoteDate ? h.fmt(quoteDate) : (h.diagnosticDays || '2 working days') + ' after drop-off' },
        { title: 'You decide next', meta: 'You approve before any work starts' }
      ];
      return {
        kind: 'diagnostic',
        etaLabel: 'We\'ll tell you what\'s wrong by',
        steps: diagSteps,
        returnDate: null,
        quoteDate: quoteDate
      };
    }
    var steps = [
      { title: 'You drop it off', meta: dropMeta },
      { title: 'We repair', meta: h.turnaround },
      { title: 'Ready to collect', meta: 'After repair' }
    ];
    var ready = h.drop ? h.addWorkingDays(h.drop, h.bench) : null;
    if (ready) steps[2].meta = h.fmt(ready);
    return { kind: 'repair', etaLabel: 'Ready to collect by', note: ready ? h.note : undefined, steps: steps, returnDate: ready, quoteDate: null };
  }

  window.ICorrectWalkin = { dates: dates, times: times, journey: journey };
})();
