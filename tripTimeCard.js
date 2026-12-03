/*
 * Trip Time Card – MyGeotab Add-In
 *
 * One line per vehicle (per day, or for the whole range) like the Time Card
 * report, but built from raw Trip records so trips that cross a day boundary
 * or the edges of the selected window are counted correctly and flagged.
 *
 * Two parts:
 *   1. TripTimeCardCore – pure logic (time zones, day splitting, aggregation,
 *      CSV). No DOM, no API, so it can be unit tested in Node.
 *   2. geotab.addin.tripTimeCard – MyGeotab lifecycle, API calls and rendering.
 */
(function (global) {
  'use strict';

  /* ======================================================================
   * 1. CORE
   * ==================================================================== */
  const Core = (function () {
    const fmtCache = {};

    function partsFormatter(tz) {
      if (!fmtCache[tz]) {
        fmtCache[tz] = new Intl.DateTimeFormat('en-US', {
          timeZone: tz, hourCycle: 'h23',
          year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', second: '2-digit'
        });
      }
      return fmtCache[tz];
    }

    /** Wall-clock parts of a UTC instant in a given IANA zone. */
    function wallParts(ms, tz) {
      const out = {};
      partsFormatter(tz).formatToParts(new Date(ms)).forEach(function (p) {
        if (p.type !== 'literal') out[p.type] = parseInt(p.value, 10);
      });
      if (out.hour === 24) out.hour = 0;
      return out;
    }

    function tzOffset(ms, tz) {
      const base = Math.floor(ms / 1000) * 1000;
      const p = wallParts(base, tz);
      return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - base;
    }

    /** Local wall time in tz -> UTC ms (DST-safe). */
    function zonedToUtc(y, mo, d, h, mi, tz) {
      const guess = Date.UTC(y, mo - 1, d, h, mi);
      const off = tzOffset(guess, tz);
      let res = guess - off;
      const off2 = tzOffset(res, tz);
      if (off2 !== off) res = guess - off2;
      return res;
    }

    const pad = (n) => (n < 10 ? '0' : '') + n;
    const keyOf = (y, m, d) => y + '-' + pad(m) + '-' + pad(d);
    const parseKey = (k) => k.split('-').map(Number);

    function addDays(key, n) {
      const a = parseKey(key);
      const dt = new Date(Date.UTC(a[0], a[1] - 1, a[2] + n));
      return keyOf(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
    }

    /**
     * The "operational day" an instant belongs to. With dayStartMin = 240
     * (04:00), 02:30 on the 16th belongs to the 15th.
     */
    function dayKey(ms, tz, dayStartMin) {
      const p = wallParts(ms, tz);
      let k = keyOf(p.year, p.month, p.day);
      if (p.hour * 60 + p.minute < (dayStartMin || 0)) k = addDays(k, -1);
      return k;
    }

    function dayStartUtc(key, tz, dayStartMin) {
      const a = parseKey(key);
      const m = dayStartMin || 0;
      return zonedToUtc(a[0], a[1], a[2], Math.floor(m / 60), m % 60, tz);
    }

    /** Split [from, to) into pieces at each operational-day boundary. */
    function splitByDay(from, to, tz, dayStartMin) {
      if (to <= from) return [{ day: dayKey(from, tz, dayStartMin), from: from, to: from }];
      const segs = [];
      let k = dayKey(from, tz, dayStartMin);
      let cur = from;
      let guard = 0;
      while (cur < to && guard++ < 1000) {
        const boundary = dayStartUtc(addDays(k, 1), tz, dayStartMin);
        const end = Math.min(boundary, to);
        if (end > cur) segs.push({ day: k, from: cur, to: end });
        cur = end;
        k = addDays(k, 1);
      }
      return segs;
    }

    /** Geotab TimeSpan strings: "02:03:04", "1.02:03:04.5000000". */
    function parseDuration(s) {
      if (s == null) return 0;
      if (typeof s === 'number') return s;
      const m = /^(-)?(?:(\d+)\.)?(\d+):(\d+):(\d+(?:\.\d+)?)$/.exec(String(s));
      if (!m) return 0;
      const ms = ((+(m[2] || 0)) * 86400 + (+m[3]) * 3600 + (+m[4]) * 60 + parseFloat(m[5])) * 1000;
      return m[1] ? -ms : ms;
    }

    function idOf(ref) {
      if (!ref) return null;
      return typeof ref === 'string' ? ref : ref.id || null;
    }

    function normalizeTrip(t) {
      const start = Date.parse(t.start);
      const stop = Date.parse(t.stop);
      return {
        id: t.id,
        deviceId: idOf(t.device),
        driverId: idOf(t.driver) || 'UnknownDriverId',
        start: start,
        stop: Math.max(stop, start),
        distanceKm: Number(t.distance) || 0,
        idleMs: parseDuration(t.idlingDuration),
        maxSpeedKmh: Number(t.maximumSpeed) || 0
      };
    }

    /**
     * Build time-card rows.
     * opts = {
     *   from, to          : window in UTC ms
     *   tz                : IANA zone used for day boundaries
     *   dayStartMin       : minutes after midnight the operational day starts
     *   attribution       : 'start' | 'end' | 'split'
     *   grouping          : 'day' | 'range'
     * }
     */
    function buildReport(trips, opts) {
      const rows = {};
      const stats = { trips: 0, crossingTrips: 0, edgeTrips: 0 };

      trips.forEach(function (t) {
        const zeroLen = t.stop === t.start;
        const inWindow = zeroLen
          ? (t.start >= opts.from && t.start < opts.to)
          : (t.start < opts.to && t.stop > opts.from);
        if (!inWindow) return;

        const segs = splitByDay(t.start, t.stop, opts.tz, opts.dayStartMin);
        const crosses = segs.length > 1;
        const before = t.start < opts.from;
        const after = t.stop > opts.to;
        const dur = Math.max(t.stop - t.start, 1);

        stats.trips++;
        if (crosses) stats.crossingTrips++;
        if (before || after) stats.edgeTrips++;

        let allocs;
        if (opts.attribution === 'split') {
          allocs = segs
            .map((s) => ({ day: s.day, from: Math.max(s.from, opts.from), to: Math.min(s.to, opts.to) }))
            .filter((a) => a.to > a.from || zeroLen);
          allocs.forEach((a) => {
            a.fraction = zeroLen ? 1 : (a.to - a.from) / dur;
            a.drivingMs = a.to - a.from;
          });
        } else {
          const anchor = opts.attribution === 'end'
            ? Math.max(Math.min(t.stop, opts.to) - 1, t.start)
            : Math.max(t.start, opts.from);
          allocs = [{
            day: dayKey(anchor, opts.tz, opts.dayStartMin),
            from: t.start, to: t.stop, fraction: 1, drivingMs: t.stop - t.start
          }];
        }

        if (opts.grouping === 'range') {
          allocs = [allocs.reduce(function (acc, a) {
            acc.from = Math.min(acc.from, a.from);
            acc.to = Math.max(acc.to, a.to);
            acc.fraction += a.fraction;
            acc.drivingMs += a.drivingMs;
            return acc;
          }, { day: 'ALL', from: Infinity, to: -Infinity, fraction: 0, drivingMs: 0 })];
        }

        allocs.forEach(function (a, idx) {
          const key = t.deviceId + '|' + a.day;
          let r = rows[key];
          if (!r) {
            r = rows[key] = {
              deviceId: t.deviceId, day: a.day,
              firstStart: Infinity, lastStop: -Infinity,
              tripCount: 0, partialTrips: 0,
              drivingMs: 0, idleMs: 0, distanceKm: 0, maxSpeedKmh: 0,
              driverIds: {},
              crossingTrips: 0, startedBeforeWindow: false, endedAfterWindow: false,
              trips: []
            };
          }
          r.firstStart = Math.min(r.firstStart, a.from);
          r.lastStop = Math.max(r.lastStop, a.to);
          r.tripCount++;
          if (a.fraction < 0.9999) r.partialTrips++;
          r.drivingMs += a.drivingMs;
          r.idleMs += t.idleMs * Math.min(a.fraction, 1);
          r.distanceKm += t.distanceKm * Math.min(a.fraction, 1);
          r.maxSpeedKmh = Math.max(r.maxSpeedKmh, t.maxSpeedKmh);
          r.driverIds[t.driverId] = true;
          if (crosses) r.crossingTrips++;
          if (before && idx === 0) r.startedBeforeWindow = true;
          if (after && idx === allocs.length - 1) r.endedAfterWindow = true;
          r.trips.push({
            trip: t, from: a.from, to: a.to, fraction: Math.min(a.fraction, 1),
            crosses: crosses, before: before, after: after,
            spanDays: segs.map((s) => s.day)
          });
        });
      });

      const list = Object.keys(rows).map(function (k) {
        const r = rows[k];
        r.stoppedMs = Math.max(0, r.lastStop - r.firstStart - r.drivingMs);
        r.flagged = r.crossingTrips > 0 || r.startedBeforeWindow || r.endedAfterWindow;
        r.trips.sort((x, y) => x.from - y.from);
        return r;
      });
      return { rows: list, stats: stats };
    }

    function formatDateTime(ms, tz) {
      const p = wallParts(ms, tz);
      return keyOf(p.year, p.month, p.day) + ' ' + pad(p.hour) + ':' + pad(p.minute);
    }

    function formatDuration(ms) {
      const totalMin = Math.round(ms / 60000);
      return Math.floor(totalMin / 60) + ':' + pad(totalMin % 60);
    }

    function csvCell(v) {
      const s = v == null ? '' : String(v);
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }

    function toCsv(rows, ctx) {
      const unit = ctx.isMetric ? 'km' : 'mi';
      const header = ['Vehicle', 'Day', 'Driver(s)', 'First start', 'Last stop', 'Trips',
        'Partial trips', 'Driving (h:mm)', 'Stopped (h:mm)', 'Idle (h:mm)', 'Distance (' + unit + ')',
        'Trips crossing day boundary', 'Started before window', 'Ran past window', 'Flagged'];
      const lines = [header.map(csvCell).join(',')];
      rows.forEach(function (r) {
        const dist = ctx.isMetric ? r.distanceKm : r.distanceKm * 0.621371;
        lines.push([
          ctx.deviceName(r.deviceId),
          r.day === 'ALL' ? ctx.rangeLabel : r.day,
          ctx.driverNames(r),
          formatDateTime(r.firstStart, ctx.tz),
          formatDateTime(r.lastStop, ctx.tz),
          r.tripCount, r.partialTrips,
          formatDuration(r.drivingMs), formatDuration(r.stoppedMs), formatDuration(r.idleMs),
          dist.toFixed(1),
          r.crossingTrips,
          r.startedBeforeWindow ? 'Yes' : 'No',
          r.endedAfterWindow ? 'Yes' : 'No',
          r.flagged ? 'Yes' : 'No'
        ].map(csvCell).join(','));
      });
      return lines.join('\r\n');
    }

    return {
      wallParts, zonedToUtc, addDays, dayKey, dayStartUtc, splitByDay,
      parseDuration, normalizeTrip, buildReport, formatDateTime, formatDuration, toCsv
    };
  })();

  global.TripTimeCardCore = Core;

  /* ======================================================================
   * 2. MYGEOTAB ADD-IN
   * ==================================================================== */
  if (typeof global.geotab === 'undefined' || !global.geotab.addin) return;

  global.geotab.addin.tripTimeCard = function () {
    let api = null;
    let state = null;
    let els = {};
    let tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    let isMetric = true;
    let devicesById = {};
    let driversById = {};
    let lastResult = null;
    let lastOpts = null;
    let running = false;

    const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    /* ---------- helpers ---------- */
    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const call = (method, params) => new Promise((res, rej) => api.call(method, params, res, rej));
    const multi = (calls) => new Promise((res, rej) => api.multiCall(calls, res, rej));
    const chunk = (arr, n) => { const o = []; for (let i = 0; i < arr.length; i += n) o.push(arr.slice(i, i + n)); return o; };

    function setStatus(msg, kind) {
      els.status.textContent = msg || '';
      els.status.className = 'ttc-status' + (kind ? ' ttc-status--' + kind : '');
    }

    function timeToMin(v) {
      const m = /^(\d{1,2}):(\d{2})/.exec(v || '');
      return m ? (+m[1]) * 60 + (+m[2]) : 0;
    }

    function localInputToUtc(v) {
      const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v || '');
      if (!m) return NaN;
      return Core.zonedToUtc(+m[1], +m[2], +m[3], +m[4], +m[5], tz);
    }

    function prettyDay(key) {
      const a = key.split('-').map(Number);
      const d = new Date(Date.UTC(a[0], a[1] - 1, a[2]));
      return DOW[d.getUTCDay()] + ' ' + a[2] + ' ' + MON[a[1] - 1] + ' ' + a[0];
    }

    function shortWhen(ms) {
      const p = Core.wallParts(ms, tz);
      const d = new Date(Date.UTC(p.year, p.month - 1, p.day));
      const hm = String(p.hour).padStart(2, '0') + ':' + String(p.minute).padStart(2, '0');
      return { date: DOW[d.getUTCDay()] + ' ' + p.day + ' ' + MON[p.month - 1], time: hm };
    }

    /** Time only if it falls on the row's day, otherwise date + time, highlighted. */
    function whenCell(ms, rowDay, dsm) {
      const w = shortWhen(ms);
      if (rowDay !== 'ALL' && Core.dayKey(ms, tz, dsm) === rowDay) return esc(w.time);
      return '<span class="ttc-otherday" title="Falls outside this row\'s day">' + esc(w.date + ' ' + w.time) + '</span>';
    }

    function distance(km) {
      return isMetric ? km.toFixed(1) + ' km' : (km * 0.621371).toFixed(1) + ' mi';
    }

    function deviceName(id) {
      return (devicesById[id] && devicesById[id].name) || id;
    }

    function driverName(id) {
      if (!id || id === 'UnknownDriverId') return 'Unknown driver';
      const u = driversById[id];
      if (!u) return id;
      const full = [u.firstName, u.lastName].filter(Boolean).join(' ');
      return full || u.name || id;
    }

    function driverNames(r) {
      return Object.keys(r.driverIds).map(driverName).join('; ');
    }

    /* ---------- presets ---------- */
    function applyPreset(kind) {
      const dsm = timeToMin(els.dayStart.value);
      const hm = els.dayStart.value || '00:00';
      const today = Core.dayKey(Date.now(), tz, dsm);
      let fromKey = Core.addDays(today, -1);
      let toKey = today;
      if (kind === 'last7') fromKey = Core.addDays(today, -7);
      if (kind === 'last30') fromKey = Core.addDays(today, -30);
      if (kind === 'today') { fromKey = today; toKey = Core.addDays(today, 1); }
      els.from.value = fromKey + 'T' + hm;
      els.to.value = toKey + 'T' + hm;
    }

    /* ---------- data ---------- */
    async function loadUserPrefs() {
      try {
        const session = await new Promise((res) => api.getSession(res));
        const users = await call('Get', { typeName: 'User', search: { name: session.userName } });
        if (users && users[0]) {
          if (users[0].timeZoneId) tz = users[0].timeZoneId;
          isMetric = users[0].isMetric !== false;
        }
      } catch (e) {
        console.warn('Trip Time Card: could not read user preferences, using browser defaults.', e);
      }
      els.tzLabel.textContent = tz;
    }

    async function fetchDevices(fromMs) {
      const groups = state && state.getGroupFilter ? state.getGroupFilter() : [{ id: 'GroupCompanyId' }];
      const devices = await call('Get', {
        typeName: 'Device',
        search: { groups: groups, fromDate: new Date(fromMs).toISOString() }
      });
      const terms = els.vehicleFilter.value.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      return devices.filter((d) => !terms.length || terms.some((t) => (d.name || '').toLowerCase().indexOf(t) !== -1));
    }

    async function fetchTrips(devices, fromMs, toMs) {
      const all = [];
      const batches = chunk(devices, 20);
      for (let i = 0; i < batches.length; i++) {
        setStatus('Loading trips… ' + Math.min((i + 1) * 20, devices.length) + ' of ' + devices.length + ' vehicles');
        const calls = batches[i].map((d) => ['Get', {
          typeName: 'Trip',
          search: {
            deviceSearch: { id: d.id },
            fromDate: new Date(fromMs).toISOString(),
            toDate: new Date(toMs).toISOString(),
            includeOverlappedTrips: true
          }
        }]);
        const results = await multi(calls);
        results.forEach((list) => (list || []).forEach((t) => all.push(Core.normalizeTrip(t))));
      }
      return all;
    }

    async function fetchDrivers(trips) {
      const ids = Array.from(new Set(trips.map((t) => t.driverId)))
        .filter((id) => id && id !== 'UnknownDriverId' && !driversById[id]);
      for (const batch of chunk(ids, 50)) {
        try {
          const results = await multi(batch.map((id) => ['Get', { typeName: 'User', search: { id: id } }]));
          results.forEach((list) => (list || []).forEach((u) => { driversById[u.id] = u; }));
        } catch (e) {
          console.warn('Trip Time Card: driver lookup failed for a batch.', e);
        }
      }
    }

    /* ---------- run ---------- */
    async function run() {
      if (running) return;
      const fromMs = localInputToUtc(els.from.value);
      const toMs = localInputToUtc(els.to.value);
      if (isNaN(fromMs) || isNaN(toMs)) return setStatus('Enter both a start and an end date/time.', 'error');
      if (toMs <= fromMs) return setStatus('The end must be after the start.', 'error');
      if (toMs - fromMs > 93 * 86400000) return setStatus('Please pick a range of 93 days or less.', 'error');

      running = true;
      els.run.disabled = true;
      els.exportBtn.disabled = true;
      try {
        setStatus('Loading vehicles…');
        const devices = await fetchDevices(fromMs);
        devicesById = {};
        devices.forEach((d) => { devicesById[d.id] = d; });
        if (!devices.length) {
          lastResult = null;
          renderEmpty('No vehicles match the current group filter and vehicle search.');
          return setStatus('');
        }
        const trips = await fetchTrips(devices, fromMs, toMs);
        setStatus('Looking up drivers…');
        await fetchDrivers(trips);

        lastOpts = {
          from: fromMs, to: toMs, tz: tz,
          dayStartMin: timeToMin(els.dayStart.value),
          attribution: els.attribution.value,
          grouping: els.grouping.value
        };
        lastResult = Core.buildReport(trips, lastOpts);
        lastResult.rows.sort((a, b) =>
          deviceName(a.deviceId).localeCompare(deviceName(b.deviceId), undefined, { numeric: true }) ||
          a.day.localeCompare(b.day));
        render();
        setStatus('');
        els.exportBtn.disabled = !lastResult.rows.length;
      } catch (e) {
        console.error(e);
        setStatus('Something went wrong loading data: ' + (e && e.message ? e.message : e), 'error');
      } finally {
        running = false;
        els.run.disabled = false;
      }
    }

    /* ---------- render ---------- */
    function renderEmpty(msg) {
      els.summary.innerHTML = '';
      els.results.innerHTML = '<div class="ttc-empty">' + esc(msg) + '</div>';
    }

    function flagBadges(r) {
      const b = [];
      if (r.crossingTrips) b.push('<span class="ttc-badge ttc-badge--cross" title="Trips in this row cross the day boundary">Crosses day ×' + r.crossingTrips + '</span>');
      if (r.startedBeforeWindow) b.push('<span class="ttc-badge ttc-badge--edge" title="A trip began before the selected start">Started before window</span>');
      if (r.endedAfterWindow) b.push('<span class="ttc-badge ttc-badge--edge" title="A trip was still going at the selected end">Runs past window</span>');
      return b.join(' ');
    }

    function tripNote(x) {
      const notes = [];
      if (x.crosses) {
        notes.push('Spans ' + x.spanDays.map((d) => prettyDay(d).slice(0, -5)).join(' → '));
      }
      if (x.before) notes.push('began before the selected start');
      if (x.after) notes.push('still running at the selected end');
      if (x.fraction < 0.9999) {
        notes.push('this row counts ' + Core.formatDuration(x.to - x.from) + ' of ' +
          Core.formatDuration(x.trip.stop - x.trip.start) + ' (' + Math.round(x.fraction * 100) + '%)');
      }
      return notes.join('; ');
    }

    function render() {
      const res = lastResult;
      const flaggedOnly = els.flaggedOnly.checked;
      const rows = res.rows.filter((r) => !flaggedOnly || r.flagged);
      const flaggedCount = res.rows.filter((r) => r.flagged).length;
      const vehicles = new Set(res.rows.map((r) => r.deviceId)).size;
      const totalKm = res.rows.reduce((s, r) => s + r.distanceKm, 0);

      els.summary.innerHTML = [
        ['Vehicles with activity', vehicles],
        ['Trips', res.stats.trips],
        ['Trips crossing a day boundary', res.stats.crossingTrips, res.stats.crossingTrips ? 'warn' : ''],
        ['Trips cut by the window edges', res.stats.edgeTrips, res.stats.edgeTrips ? 'info' : ''],
        ['Flagged rows', flaggedCount + ' of ' + res.rows.length, flaggedCount ? 'warn' : ''],
        ['Total distance', distance(totalKm)]
      ].map((c) => '<div class="ttc-card' + (c[2] ? ' ttc-card--' + c[2] : '') + '"><div class="ttc-card__val">' +
        esc(c[1]) + '</div><div class="ttc-card__lbl">' + esc(c[0]) + '</div></div>').join('');

      if (!rows.length) {
        return renderEmpty(flaggedOnly ? 'No flagged rows — no trips cross a day boundary or the window edges.' : 'No trips in this window.');
      }

      const dsm = lastOpts.dayStartMin;
      const byRange = lastOpts.grouping === 'range';
      const html = [];
      html.push('<div class="ttc-tablewrap"><table class="ttc-table"><thead><tr>' +
        '<th class="ttc-col-exp"></th><th>Vehicle</th>' + (byRange ? '' : '<th>Day</th>') +
        '<th>Driver(s)</th><th>First start</th><th>Last stop</th><th class="ttc-num">Trips</th>' +
        '<th class="ttc-num">Driving</th><th class="ttc-num">Stopped</th><th class="ttc-num">Idle</th>' +
        '<th class="ttc-num">Distance</th><th>Flags</th></tr></thead><tbody>');

      rows.forEach(function (r, i) {
        const colCount = byRange ? 11 : 12;
        html.push('<tr class="ttc-row' + (r.flagged ? ' ttc-row--flagged' : '') + '" data-i="' + i + '">' +
          '<td class="ttc-col-exp"><button class="ttc-exp" aria-expanded="false" aria-label="Show trips">▸</button></td>' +
          '<td>' + esc(deviceName(r.deviceId)) + '</td>' +
          (byRange ? '' : '<td class="ttc-nowrap">' + esc(prettyDay(r.day)) + '</td>') +
          '<td>' + esc(driverNames(r)) + '</td>' +
          '<td class="ttc-nowrap">' + whenCell(r.firstStart, r.day, dsm) + '</td>' +
          '<td class="ttc-nowrap">' + whenCell(r.lastStop, r.day, dsm) + '</td>' +
          '<td class="ttc-num">' + r.tripCount + (r.partialTrips ? '<span class="ttc-sub" title="Trips only partly counted in this row"> (' + r.partialTrips + ' part)</span>' : '') + '</td>' +
          '<td class="ttc-num">' + Core.formatDuration(r.drivingMs) + '</td>' +
          '<td class="ttc-num">' + Core.formatDuration(r.stoppedMs) + '</td>' +
          '<td class="ttc-num">' + Core.formatDuration(r.idleMs) + '</td>' +
          '<td class="ttc-num">' + distance(r.distanceKm) + '</td>' +
          '<td>' + flagBadges(r) + '</td></tr>');

        html.push('<tr class="ttc-detail" hidden><td></td><td colspan="' + (colCount - 1) + '">' +
          '<table class="ttc-subtable"><thead><tr><th>Trip start</th><th>Trip stop</th><th class="ttc-num">Driving</th>' +
          '<th class="ttc-num">Distance</th><th>Driver</th><th>Notes</th></tr></thead><tbody>' +
          r.trips.map(function (x) {
            const s = shortWhen(x.trip.start), e = shortWhen(x.trip.stop);
            return '<tr class="' + (x.crosses || x.before || x.after ? 'ttc-trip--flagged' : '') + '">' +
              '<td class="ttc-nowrap">' + esc(s.date + ' ' + s.time) + '</td>' +
              '<td class="ttc-nowrap">' + esc(e.date + ' ' + e.time) + '</td>' +
              '<td class="ttc-num">' + Core.formatDuration(x.trip.stop - x.trip.start) + '</td>' +
              '<td class="ttc-num">' + distance(x.trip.distanceKm) + '</td>' +
              '<td>' + esc(driverName(x.trip.driverId)) + '</td>' +
              '<td>' + esc(tripNote(x)) + '</td></tr>';
          }).join('') +
          '</tbody></table>' +
          '<a class="ttc-link" href="#" data-device="' + esc(r.deviceId) + '" data-from="' + r.firstStart + '" data-to="' + r.lastStop + '">Open in Trips History ›</a>' +
          '</td></tr>');
      });

      html.push('</tbody></table></div>');
      els.results.innerHTML = html.join('');
    }

    function onResultsClick(e) {
      const link = e.target.closest('.ttc-link');
      if (link) {
        e.preventDefault();
        const from = new Date(+link.dataset.from - 3600000).toISOString();
        const to = new Date(+link.dataset.to + 3600000).toISOString();
        window.location.hash = 'tripsHistory,dateRange:(endDate:\'' + to + '\',startDate:\'' + from +
          '\'),devices:!(' + link.dataset.device + ')';
        return;
      }
      const row = e.target.closest('.ttc-row');
      if (!row) return;
      const detail = row.nextElementSibling;
      const btn = row.querySelector('.ttc-exp');
      const open = detail.hidden;
      detail.hidden = !open;
      btn.textContent = open ? '▾' : '▸';
      btn.setAttribute('aria-expanded', String(open));
    }

    function exportCsv() {
      if (!lastResult) return;
      const flaggedOnly = els.flaggedOnly.checked;
      const rows = lastResult.rows.filter((r) => !flaggedOnly || r.flagged);
      const rangeLabel = Core.formatDateTime(lastOpts.from, tz) + ' to ' + Core.formatDateTime(lastOpts.to, tz);
      const csv = Core.toCsv(rows, { tz, isMetric, deviceName, driverNames, rangeLabel });
      const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'trip-time-card_' + els.from.value.slice(0, 10) + '_' + els.to.value.slice(0, 10) + '.csv';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
    }

    /* ---------- lifecycle ---------- */
    return {
      initialize: function (freshApi, freshState, callback) {
        api = freshApi;
        state = freshState;
        els = {
          from: $('ttc-from'), to: $('ttc-to'), dayStart: $('ttc-daystart'),
          attribution: $('ttc-attribution'), grouping: $('ttc-grouping'),
          vehicleFilter: $('ttc-vehicles'), flaggedOnly: $('ttc-flagged'),
          run: $('ttc-run'), exportBtn: $('ttc-export'), status: $('ttc-statusline'),
          summary: $('ttc-summary'), results: $('ttc-results'), tzLabel: $('ttc-tz')
        };
        document.querySelectorAll('#tripTimeCard [data-preset]').forEach((b) =>
          b.addEventListener('click', () => applyPreset(b.dataset.preset)));
        els.run.addEventListener('click', run);
        els.exportBtn.addEventListener('click', exportCsv);
        els.flaggedOnly.addEventListener('change', () => { if (lastResult) render(); });
        els.results.addEventListener('click', onResultsClick);

        loadUserPrefs().then(function () {
          applyPreset('yesterday');
          callback();
        }, function () {
          applyPreset('yesterday');
          callback();
        });
      },
      focus: function (freshApi, freshState) {
        api = freshApi;
        state = freshState;
      },
      blur: function () {}
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
