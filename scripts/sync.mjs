// Daily grooming availability sync for Woofie's of Rochester Hills.
// Runs in GitHub Actions. Reads the private Precise calendar feeds (stored as
// repository secrets) and writes site/availability.json, which holds ONLY which
// Morning/Midday/Afternoon windows fit each groom length per day plus the zip
// codes served that day -- no names, addresses or appointment times.
import { writeFileSync } from 'node:fs';

await (async () => {
  // Accept the feed links however they were pasted (quotes, backticks, spaces, webcal://).
  const cleanUrl = (v, name) => {
    const m = String(v || '').match(/(?:https?|webcal):\/\/[^\s"'`<>]+/i);
    if (!m) throw new Error(`Secret ${name} doesn't contain a web address. Paste the full https://… feed link.`);
    return m[0].replace(/^webcal:/i, 'https:');
  };
  const SCHED = cleanUrl(process.env.PRECISE_SCHEDULE_FEED, 'PRECISE_SCHEDULE_FEED');
  const OFF = cleanUrl(process.env.PRECISE_TIMEOFF_FEED, 'PRECISE_TIMEOFF_FEED');
  if (!SCHED || !OFF) throw new Error('Missing PRECISE_SCHEDULE_FEED / PRECISE_TIMEOFF_FEED secrets');
  const GROOMERS = ['Ajahnay', 'Dionna'];           // grooming staff whose time off blocks the van
  const FRIDAY_ANCHOR = '2026-12-04';               // a Friday we groom; every other Friday after it
  const CLOSED = ['2026-12-24', '2026-12-25', '2026-12-31', '2027-01-01']; // holidays, edit as needed
  const LEAD_DAYS = 2, HORIZON_DAYS = 42;
  const EARLIEST = 8 * 60, LATEST = 16 * 60, END_BY = 18 * 60 + 30, BUFFER = 30, STEP = 15; // first/last start, finish-by, travel buffer
  const WINDOWS = [[8 * 60, 10 * 60 + 30], [11 * 60, 13 * 60], [13 * 60 + 30, 16 * 60]]; // Morning, Midday, Afternoon starts
  const DURS = []; for (let m = 60; m <= 360; m += 30) DURS.push(m);   // groom lengths the page can ask about
  const TZ = 'America/Detroit';

  const parse = t => t.replace(/\r\n[ \t]/g, '').split('BEGIN:VEVENT').slice(1).map(e => {
    const g = k => { const m = e.match(new RegExp('\\n' + k + '([^:\\r\\n]*):([^\\r\\n]*)')); return m ? { p: m[1], v: m[2] } : null; };
    return { s: g('DTSTART'), e: g('DTEND'), sum: (g('SUMMARY') || {}).v || '', loc: (g('LOCATION') || {}).v || '' };
  });
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const local = x => { // -> {d:'YYYY-MM-DD', m: minutes, allDay}
    if (!x) return null;
    if (/VALUE=DATE/.test(x.p) || /^\d{8}$/.test(x.v)) return { d: `${x.v.slice(0, 4)}-${x.v.slice(4, 6)}-${x.v.slice(6, 8)}`, m: 0, allDay: true };
    const v = x.v, iso = `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}T${v.slice(9, 11)}:${v.slice(11, 13)}:00${v.endsWith('Z') ? 'Z' : ''}`;
    const dt = new Date(iso); if (isNaN(dt)) return null;
    const p = Object.fromEntries(fmt.formatToParts(dt).map(o => [o.type, o.value]));
    return { d: `${p.year}-${p.month}-${p.day}`, m: +p.hour * 60 + +p.minute };
  };
  const zipOf = loc => { const m = loc.match(/\b(4[89]\d{3})(?:-\d{4})?\b(?!.*\b4[89]\d{3}\b)/); return m ? m[1] : null; };

  const [sched, off] = await Promise.all([SCHED, OFF].map(u => fetch(u, { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error('feed ' + r.status); return r.text(); })));

  const today = local({ p: '', v: new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z' }).d;
  const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const days = {};
  for (let i = LEAD_DAYS; i <= HORIZON_DAYS; i++) {
    const d = addDays(today, i), wd = new Date(d + 'T12:00:00Z').getUTCDay();
    const fri = wd === 5 && Math.round((new Date(d + 'T12:00:00Z') - new Date(FRIDAY_ANCHOR + 'T12:00:00Z')) / 864e5) % 14 === 0;
    if ((wd <= 4 || fri) && !CLOSED.includes(d)) days[d] = { d, busy: [], zips: new Set() };
  }

  for (const ev of parse(sched)) {
    if (!/\(MPS\)/.test(ev.sum) || /-\s*Cancel/i.test(ev.sum)) continue;
    const s = local(ev.s), e = local(ev.e); if (!s || !days[s.d]) continue;
    const end = e && e.d === s.d && e.m > s.m ? e.m : s.m + 60;
    days[s.d].busy.push([s.m, end]);
    const z = zipOf(ev.loc); if (z) days[s.d].zips.add(z);
  }
  for (const ev of parse(off)) {
    if (!GROOMERS.some(g => ev.sum.startsWith(g))) continue;
    const s = local(ev.s), e = local(ev.e); if (!s || !e) continue;
    for (let d = s.d; d <= e.d; d = addDays(d, 1)) {
      if (!days[d]) continue;
      const a = d === s.d && !s.allDay ? s.m : 0, b = d === e.d && !e.allDay ? e.m : 24 * 60;
      if (b > a) days[d].busy.push([a, b]);
    }
  }

  // Publish only which windows fit each groom length: no raw appointment times.
  const out = [];
  for (const day of Object.values(days).sort((a, b) => a.d.localeCompare(b.d))) {
    const busy = day.busy;
    const ok = (s, dur) => s + dur <= END_BY && busy.every(([a, b]) => s + dur + BUFFER <= a || s >= b + BUFFER);
    const f = DURS.map(dur => WINDOWS.map(([a, b]) => { for (let s = a; s <= Math.min(b, LATEST); s += STEP) if (s >= EARLIEST && ok(s, dur)) return '1'; return '0'; }).join(''));
    if (f.every(x => x === '000')) continue;
    out.push({ d: day.d, f, zips: [...day.zips].sort() });
  }
  const json = JSON.stringify({ generated: new Date().toISOString(), durs: DURS, days: out });
  writeFileSync(new URL('../site/availability.json', import.meta.url), json + '\n');
  console.log(`Wrote ${out.length} days of availability.`);
})();
