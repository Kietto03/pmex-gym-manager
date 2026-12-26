// Free time in the week: each member writes ranges in their own time zone (Monday = day 0, minutes from midnight;
// a range may run past midnight, up to 24 hours). Everything is compared on one clock, the "UTC week": minute 0 is
// Monday 00:00 UTC, 10080 minutes in all, wrapping around. Offsets are the time zones' offsets this week (a change
// of summer time takes effect the week it happens).
export const WEEK = 7 * 1440;
const mod = (n, m) => ((n % m) + m) % m;

// Minutes the zone is ahead of UTC at this instant (Ho Chi Minh City +420, New York −300 or −240)
export function offsetMin(tz, at = Date.now()) {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
      .formatToParts(new Date(at)).map(x => [x.type, +x.value]));
    return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(at / 60000) * 60000) / 60000);
  } catch { return 0; }
}
// The minute of the UTC week at this instant
export const utcWeekMinute = (at = Date.now()) => { const d = new Date(at); return mod(d.getUTCDay() - 1, 7) * 1440 + d.getUTCHours() * 60 + d.getUTCMinutes(); };
// The weekday (0 = Monday) and minute of the day in a zone at this instant
export function localNow(tz, at = Date.now()) { const m = mod(utcWeekMinute(at) + offsetMin(tz, at), WEEK); return { d: Math.floor(m / 1440), m: m % 1440 }; }

// Ranges on the UTC week, sorted, overlapping ones merged, none crossing the end of the week
export function merge(list) {
  const parts = [];
  for (const [a, b] of list) {
    if (b - a >= WEEK) return [[0, WEEK]];
    const s = mod(a, WEEK), e = s + (b - a);
    if (e <= WEEK) parts.push([s, e]); else parts.push([s, WEEK], [0, e - WEEK]);
  }
  parts.sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const p of parts) { const last = out.at(-1); if (last && p[0] <= last[1]) last[1] = Math.max(last[1], p[1]); else if (p[1] > p[0]) out.push([...p]); }
  return out;
}
// A member's ranges (in their zone) → the UTC week
export const toUtc = (slots, tz, at = Date.now()) => { const off = offsetMin(tz, at); return merge((slots || []).map(x => [x.d * 1440 + x.s - off, x.d * 1440 + x.e - off])); };
// The UTC week → ranges in a zone, cut at each midnight (what the editor shows, day by day)
export function fromUtc(utc, tz, at = Date.now()) {
  const off = offsetMin(tz, at), out = [];
  for (const [a, b] of merge(utc.map(([a, b]) => [a + off, b + off]))) {
    for (let s = a; s < b;) { const d = Math.floor(s / 1440), e = Math.min(b, (d + 1) * 1440); out.push({ d, s: s - d * 1440, e: e - d * 1440 }); s = e; }
  }
  // a range that ends at midnight and one that starts there on the next day are written as one (22:00–02:00)
  return joinMidnight(out.sort((x, y) => x.d - y.d || x.s - y.s));
}
function joinMidnight(list) {
  const out = list.map(x => ({ ...x }));
  for (const x of out) {
    if (x.e !== 1440 || x.s === 0) continue;
    const next = out.findIndex(y => y.d === (x.d + 1) % 7 && y.s === 0 && y.e < 1440 && y !== x);
    if (next >= 0) { x.e = 1440 + out[next].e; out.splice(next, 1); }
  }
  return out.sort((x, y) => x.d - y.d || x.s - y.s);
}
// Minutes of [a, b) (UTC week, may wrap) covered by the ranges
export function covered(utc, a, b) {
  const s0 = mod(a, WEEK), e0 = s0 + (b - a);
  let n = 0;
  for (const shift of [0, WEEK]) for (const [s, e] of utc) n += Math.max(0, Math.min(e + shift, e0) - Math.max(s + shift, s0));
  return n;
}
export const freeAt = (utc, minute) => covered(utc, minute, minute + 1) > 0;
// Free during an hour of a day in the viewer's zone: at least half of it
export const freeInHour = (utc, viewTz, d, h, at = Date.now()) => { const a = d * 1440 + h * 60 - offsetMin(viewTz, at); return covered(utc, a, a + 60) >= 30; };
// When the free time that holds this minute ends (UTC week minute), or null
export function freeUntil(utc, minute) {
  const m = mod(minute, WEEK);
  const r = utc.find(([s, e]) => s <= m && m < e);
  if (!r) return null;
  if (r[1] === WEEK && utc[0]?.[0] === 0) return WEEK + utc[0][1];   // runs on past the end of the week
  return r[1];
}

// Checks one range as written in the editor: "HH:MM" each; an end at or before the start runs past midnight
export const hm = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
export const fmtHm = m => `${String(Math.floor(mod(m, 1440) / 60)).padStart(2, '0')}:${String(mod(m, 1440) % 60).padStart(2, '0')}`;
export function rangeOf(d, from, to) {
  const s = hm(from), e0 = hm(to);
  if (s == null || e0 == null) return null;
  const e = e0 <= s ? e0 + 1440 : e0;
  return { d, s, e };
}
// What the database accepts (supabase/migrations/20261210000000_availability.sql)
export const validSlots = slots => Array.isArray(slots) && slots.length <= 60 && slots.every(x => Number.isInteger(x.d) && x.d >= 0 && x.d <= 6
  && Number.isInteger(x.s) && x.s >= 0 && x.s < 1440 && Number.isInteger(x.e) && x.e > x.s && x.e <= x.s + 1440);
