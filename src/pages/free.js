// Free time in the week: the editor on a profile (Monday to Sunday, any number of ranges a day, in the member's own
// time zone), "who is free" on the Members page (now, and the week hour by hour) and, in the Gym Battle plan, how many
// members of each main type are free hour by hour. Every clock is the viewer's: src/availability.js turns each member's
// ranges, written in their zone, to one UTC week and back.
import { $, esc, S, api, act, toast, nameOf, av, isStaff, profile, viewTz, tc, img } from '../core.js';
import { t, locale } from '../i18n.js';
import { ico } from '../icons.js';
import { TYPES, typeIcon } from '../catalog.js';
import { validTz } from '../time.js';
import { toUtc, fromUtc, utcWeekMinute, localNow, freeAt, freeInHour, freeUntil, offsetMin, rangeOf, fmtHm, WEEK } from '../availability.js';

const HOURS = [...Array(24).keys()];
const hh = h => String(h).padStart(2, '0');
// Monday first, in the reader's language (5 January 2026 was a Monday)
const dayName = (d, style = 'short') => new Date(Date.UTC(2026, 0, 5 + d)).toLocaleDateString(locale(), { weekday: style, timeZone: 'UTC' });
const rowOf = uid => S.avail.find(x => x.user_id === uid);
const utcOf = uid => { const r = rowOf(uid); return r && validTz(r.tz) ? toUtc(r.slots, r.tz) : null; };
const hasFree = uid => !!rowOf(uid)?.slots?.length;
const people = () => S.profiles;

// ─── The profile tab ───
let draft = null;   // { uid, tz, days: [[{ from, to }]] } while the member edits
const editTz = p => (p.id === S.me ? viewTz() : validTz(p.timezone) ? p.timezone : rowOf(p.id)?.tz || viewTz());
function daysFor(uid, tz) {
  const days = Array.from({ length: 7 }, () => []), utc = utcOf(uid);
  if (utc) for (const x of fromUtc(utc, tz)) days[x.d].push({ from: fmtHm(x.s), to: fmtHm(x.e) });
  return days;
}
const startDraft = p => { const tz = editTz(p); draft = { uid: p.id, tz, days: daysFor(p.id, tz) }; };
// A day's 24 hours as a bar: the free parts filled, and (lighter) the part of the day before's range that runs past midnight
function bar(days, d) {
  const segs = [];
  for (const r of days[d]) { const x = rangeOf(d, r.from, r.to); if (x) segs.push([x.s, Math.min(x.e, 1440)]); }
  for (const r of days[(d + 6) % 7]) { const x = rangeOf(0, r.from, r.to); if (x && x.e > 1440) segs.push([0, x.e - 1440, true]); }
  return `<div class="fe-bar" aria-hidden="true">${segs.map(([a, b, next]) => `<i class="${next ? 'next' : ''}" style="left:${(a / 14.4).toFixed(2)}%;width:${((b - a) / 14.4).toFixed(2)}%"></i>`).join('')}
    ${[6, 12, 18].map(h => `<b style="left:${(h / 24 * 100).toFixed(2)}%"></b>`).join('')}</div>`;
}
const overnight = r => { const x = rangeOf(0, r.from, r.to); return x && x.e > 1440; };
export function freeTab(uid, edit) {
  const p = profile(uid); if (!p) return '';
  if (edit) {
    if (draft?.uid !== uid) startDraft(p);
    const self = uid === S.me;
    return `<div class="card pad free-edit" id="free-edit">
      <h2 class="title">${ico('calendar')} ${t('Free time in the week')}</h2>
      <p class="muted">${self ? t('When are you usually free to battle? Add as many time ranges a day as you like.') : t('When is {n} usually free to battle?', { n: esc(nameOf(p)) })}
        ${t('Times in {z}. Everyone else sees them in their own time zone.', { z: `<b>${esc(draft.tz)}</b>` })}</p>
      <div class="fe-days">${draft.days.map((rs, d) => `<div class="fe-day" data-fe-day="${d}">
        <b class="fe-name">${esc(dayName(d, 'long'))}</b>
        <div class="fe-main">${bar(draft.days, d)}
          <div class="fe-ranges">${rs.map((r, i) => `<span class="fe-range">
            <input type="time" step="900" value="${esc(r.from)}" data-fe-from="${d}:${i}" aria-label="${t('From')}">–<input type="time" step="900" value="${esc(r.to)}" data-fe-to="${d}:${i}" aria-label="${t('To')}">
            ${overnight(r) ? `<small class="fe-next">${t('next day')}</small>` : ''}
            <button type="button" class="x" data-fe-del="${d}:${i}" aria-label="${t('Remove')}">${ico('x')}</button></span>`).join('')}
            <button type="button" class="btn sm ghost" data-fe-add="${d}">${ico('plus')} ${rs.length ? t('Another time') : t('Add a time')}</button>
            ${rs.length ? `<button type="button" class="btn sm ghost" data-fe-copy="${d}" title="${t('Copy this day to every other day')}">${t('Same every day')}</button>` : ''}
          </div></div></div>`).join('')}</div>
      <div class="row"><button type="button" class="btn primary" data-fe-save>${t('Save free time')}</button>
        <button type="button" class="btn ghost" data-fe-reset>${t('Undo changes')}</button>
        <p class="form-err" id="fe-err"></p></div>
    </div>`;
  }
  const tz = viewTz(), days = daysFor(uid, tz);
  return `<div class="card pad free-edit">
    <h2 class="title">${ico('calendar')} ${t('Free time in the week')}</h2>
    ${hasFree(uid) ? `<p class="muted">${t('Shown in your time zone ({z}).', { z: esc(tz) })}</p>
      <div class="fe-days">${days.map((rs, d) => `<div class="fe-day"><b class="fe-name">${esc(dayName(d, 'long'))}</b><div class="fe-main">${bar(days, d)}
        <div class="fe-ranges">${rs.map(r => `<span class="fe-chip">${esc(r.from)}–${esc(r.to)}${overnight(r) ? ` <small>${t('next day')}</small>` : ''}</span>`).join('') || `<span class="muted">—</span>`}</div></div></div>`).join('')}</div>`
      : `<p class="muted">${t('{n} has not written their free time yet.', { n: esc(nameOf(p)) })}</p>`}
  </div>`;
}
const redrawTab = () => { const el = $('#member-tab'); if (el && draft) { el.innerHTML = freeTab(draft.uid, true); } };
const at = s => s.split(':').map(Number);
document.addEventListener('input', e => {
  const k = e.target.dataset.feFrom ?? e.target.dataset.feTo;
  if (k == null || !draft) return;
  const [d, i] = at(k), r = draft.days[d][i];
  if ('feFrom' in e.target.dataset) r.from = e.target.value; else r.to = e.target.value;
  const day = e.target.closest('.fe-day');
  day.querySelector('.fe-bar').outerHTML = bar(draft.days, d);
  const after = document.querySelector(`[data-fe-day="${(d + 1) % 7}"] .fe-bar`); if (after) after.outerHTML = bar(draft.days, (d + 1) % 7);
  const span = e.target.closest('.fe-range'), next = span.querySelector('.fe-next');
  if (overnight(r) && !next) span.querySelector('[data-fe-del]').insertAdjacentHTML('beforebegin', `<small class="fe-next">${t('next day')}</small>`);
  if (!overnight(r) && next) next.remove();
});
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-fe-add],[data-fe-del],[data-fe-copy],[data-fe-save],[data-fe-reset]');
  if (!b || !draft) return;
  const d = b.dataset;
  if (d.feAdd != null) {
    const list = draft.days[+d.feAdd], last = list.at(-1);
    list.push(last ? { from: last.to, to: fmtHm(Math.min(1439, (rangeOf(0, last.to, last.to)?.s ?? 1140) + 120)) } : { from: '19:00', to: '22:00' });
    redrawTab();
    $(`[data-fe-from="${d.feAdd}:${list.length - 1}"]`)?.focus();
  }
  if (d.feDel != null) { const [day, i] = at(d.feDel); draft.days[day].splice(i, 1); redrawTab(); }
  if (d.feCopy != null) { const src = draft.days[+d.feCopy]; draft.days = draft.days.map((x, i) => (i === +d.feCopy ? x : src.map(r => ({ ...r })))); redrawTab(); toast(t('Copied to every day. Remove the days you are busy, then save.')); }
  if (d.feReset != null) { startDraft(profile(draft.uid)); redrawTab(); }
  if (d.feSave != null) {
    const slots = [];
    for (const [day, rs] of draft.days.entries()) for (const r of rs) {
      const x = rangeOf(day, r.from, r.to);
      if (!x) { $('#fe-err').textContent = t('{d}: write both times of each range (hours and minutes).', { d: dayName(day, 'long') }); return; }
      slots.push(x);
    }
    const uid = draft.uid;
    const ok = await act(() => (slots.length ? api.saveAvailability({ user_id: uid, tz: draft.tz, slots }) : api.clearAvailability(uid)), t('Free time saved.'));
    if (!ok) return;
    S.avail = await api.availability();
    draft = null;
    const el = $('#member-tab'); if (el) el.innerHTML = freeTab(uid, true);
  }
});
export const forgetDraft = () => { draft = null; };

// ─── Members: who is free now, and the week hour by hour ───
let pick = null;   // the hour clicked in the week table: "d:h"
function freeNowList() {
  const m = utcWeekMinute(), tz = viewTz(), off = offsetMin(tz);
  return people().map(p => ({ p, utc: utcOf(p.id) })).filter(x => x.utc && freeAt(x.utc, m))
    .map(x => ({ ...x, until: freeUntil(x.utc, m) })).sort((a, b) => a.until - b.until)
    .map(x => ({ ...x, untilText: x.until == null ? '' : x.until - m >= WEEK - 1 ? t('all week') : fmtHm(x.until + off) }));
}
function whoInHour(d, h) { const tz = viewTz(); return people().filter(p => { const u = utcOf(p.id); return u && freeInHour(u, tz, d, h); }); }
// The people free in an hour, each with the time they stay free until
function freeRows(d, h) {
  const off = offsetMin(viewTz()), a = d * 1440 + h * 60 - off;
  return whoInHour(d, h).map(p => {
    const utc = utcOf(p.id), m = [a, a + 30].find(x => freeAt(utc, x)), end = m == null ? null : freeUntil(utc, m);
    const from = m == null ? 0 : ((m % WEEK) + WEEK) % WEEK;
    return { p, text: end == null ? '' : end - from >= WEEK - 1 ? t('all week') : t('until {t}', { t: fmtHm(end + off) }) };
  });
}
const hourHead = (d, h, n) => `${esc(dayName(d, 'long'))} ${hh(h)}:00–${hh((h + 1) % 24)}:00 <small>${t('{n} free', { n })}</small>`;
const freeList = rows => (rows.length ? `<div class="fn-list">${rows.map(x => `<a class="fn" href="#/member/${x.p.id}">${av(x.p.id, 'sm')}<span><b>${esc(nameOf(x.p))}</b><small>${x.text}</small></span></a>`).join('')}</div>` : `<p class="muted">${t('Nobody.')}</p>`);
const pickCard = (d, h) => { const rows = freeRows(d, h); return `<section class="card pad free-pick" id="free-pick"><h3>${hourHead(d, h, rows.length)}</h3>${freeList(rows)}</section>`; };

export function freeMembers() { return `<div id="free-live">${freeMembersBody()}</div>`; }
function freeMembersBody() {
  const tz = viewTz(), now = freeNowList(), unset = people().filter(p => !hasFree(p.id)), here = localNow(tz), nowH = Math.floor(here.m / 60);
  const grid = Array.from({ length: 7 }, (_, d) => HOURS.map(h => whoInHour(d, h).length));
  const max = Math.max(1, ...grid.flat());
  const [pd, ph] = pick ? pick.split(':').map(Number) : [here.d, nowH];
  const date = d => new Date(Date.now() + offsetMin(tz) * 60000 + (d - here.d) * 86400000).getUTCDate();   // this week's dates, in the viewer's zone
  return `<div class="free-cal">
    <section class="card pad free-now">
      <h2 class="title"><i class="dot-live"></i> ${t('Free now')} <small>${now.length}</small></h2>
      ${now.length ? `<div class="fn-list">${now.map(x => `<a class="fn" href="#/member/${x.p.id}">${av(x.p.id, 'sm')}<span><b>${esc(nameOf(x.p))}</b>
        <small>${x.untilText ? t('until {t}', { t: x.untilText }) : ''}</small></span></a>`).join('')}</div>`
        : `<p class="muted">${t('Nobody has written this time as free.')}</p>`}
      <a class="btn sm" href="#/member/${S.me}/free">${ico('calendar')} ${t('My free time')}</a>
      <p class="muted small">${t('Times in your time zone ({z}). Members write their free time on their profile, in the Free time tab.', { z: esc(tz) })}
        ${unset.length ? `<br>${t('Not written yet ({n}): {names}', { n: unset.length, names: unset.map(p => esc(nameOf(p))).join(', ') })}` : ''}</p>
    </section>
    <section class="card free-week-card">
      <table class="free-week">
        <thead><tr><th></th>${grid.map((_, d) => `<th scope="col" class="${d === here.d ? 'today' : ''}">${esc(dayName(d))}<b>${date(d)}</b></th>`).join('')}</tr></thead>
        <tbody>${HOURS.map(h => `<tr><th scope="row">${h === nowH ? `<span class="fw-time">${fmtHm(here.m)}</span>` : `${hh(h)}:00`}</th>${grid.map((row, d) => {
          const n = row[h], isNow = d === here.d && h === nowH;
          return `<td class="${d === here.d ? 'today' : ''} ${isNow ? 'now' : ''}"><button type="button" class="fw ${n ? '' : 'none'} ${n / max > .62 ? 'full' : ''} ${pick === `${d}:${h}` ? 'picked' : ''}" style="--h:${(n / max).toFixed(2)}" data-fw="${d}:${h}" aria-label="${esc(dayName(d, 'long'))} ${hh(h)}:00 · ${t('{n} free', { n })}">${n || ''}</button></td>`;
        }).join('')}</tr>`).join('')}</tbody>
      </table>
    </section>
    ${pickCard(pd, ph)}
  </div>`;
}
// Pointing at an hour (or reaching it with the keyboard, or tapping it) shows who is free then, beside it
const hideTip = () => document.getElementById('free-tip')?.remove();
function showTip(b) {
  if (document.getElementById('free-tip')?.dataset.at === b.dataset.fw) return;
  hideTip();
  const [d, h] = b.dataset.fw.split(':').map(Number), rows = freeRows(d, h), el = document.createElement('div');
  el.id = 'free-tip'; el.dataset.at = b.dataset.fw; el.className = rows.length > 6 ? 'wide' : '';
  el.setAttribute('role', 'tooltip');
  el.innerHTML = `<h3>${hourHead(d, h, rows.length)}</h3>${freeList(rows)}`;
  document.body.append(el);
  const r = b.getBoundingClientRect(), w = el.offsetWidth, H = el.offsetHeight, gap = 12;
  const right = r.right + gap + w <= innerWidth - 8, left = r.left - gap - w >= 8;
  const x = right ? r.right + gap : left ? r.left - gap - w : Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8);
  const y = right || left ? r.top + r.height / 2 - H / 2 : r.bottom + gap + H <= innerHeight - 80 ? r.bottom + gap : r.top - gap - H;
  el.style.left = `${x}px`; el.style.top = `${Math.min(Math.max(8, y), Math.max(8, innerHeight - H - 8))}px`;
}
const hourAt = e => e.target.closest?.('[data-fw]');
document.addEventListener('pointerover', e => { if (e.pointerType === 'touch') return; const b = hourAt(e); if (b) showTip(b); else hideTip(); });
document.addEventListener('focusin', e => { const b = hourAt(e); if (b?.matches(':focus-visible')) showTip(b); });
document.addEventListener('focusout', e => { if (hourAt(e)) hideTip(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') hideTip(); });
addEventListener('scroll', hideTip, { passive: true });
addEventListener('hashchange', hideTip);
document.addEventListener('click', e => {
  const b = hourAt(e); if (!b) { hideTip(); return; }
  pick = b.dataset.fw;
  document.querySelectorAll('.fw.picked').forEach(x => x.classList.remove('picked')); b.classList.add('picked');
  const el = $('#free-pick'); if (el) el.outerHTML = pickCard(...pick.split(':').map(Number));
  showTip(b);
});

// ─── Gym Battle plan: members of each main type free, hour by hour, on one day ───
let planDay = null;
export function planFree() {
  const tz = viewTz(), here = localNow(tz);
  const d = planDay ?? here.d;
  const banned = new Set(S.sm.filter(m => m.banned).map(m => m.user_id));
  const members = people().filter(p => !banned.has(p.id));
  const typeOf = uid => S.sm.find(m => m.user_id === uid)?.main_type || '';
  const free = new Map(members.map(p => { const u = utcOf(p.id); return [p.id, HOURS.map(h => !!u && freeInHour(u, tz, d, h))]; }));
  const types = TYPES.filter(ty => members.some(p => typeOf(p.id) === ty));
  const none = members.filter(p => !typeOf(p.id));
  const rows = [...types.map(ty => ({ ty, list: members.filter(p => typeOf(p.id) === ty) })), ...(none.length ? [{ ty: '', list: none }] : [])];
  const cell = n => `z${Math.min(n, 2)}`;
  const nowH = d === here.d ? Math.floor(here.m / 60) : -1;
  const names = (list, h) => list.filter(p => free.get(p.id)[h]).map(p => nameOf(p)).join(', ');
  const unset = members.filter(p => !hasFree(p.id));
  return `<div id="free-live" data-free-plan>
    <div class="toolbar"><div class="seg sm">${[0, 1, 2, 3, 4, 5, 6].map(i => `<button class="${i === d ? 'on' : ''}" data-free-day="${i}">${esc(dayName(i))}${i === here.d ? ' •' : ''}</button>`).join('')}</div></div>
    <p class="muted">${t('How many members of each main type are free, hour by hour, on {d}. Times in your time zone ({z}) · {n} members.', { d: `<b>${esc(dayName(d, 'long'))}</b>`, z: esc(tz), n: members.length })}
      ${!types.length ? `<br>${t('No main types set for this Gym Battle yet: staff set them in Plan → Roles.')}` : ''}</p>
    <div class="card scroll"><table class="table cover">
      <thead><tr><th>${t('Type (members)')}</th>${HOURS.map(h => `<th class="${h === nowH ? 'now' : ''}">${hh(h)}</th>`).join('')}<th>${t('Covered')}</th></tr></thead>
      <tbody>${rows.map(({ ty, list }) => {
        const counts = HOURS.map(h => list.filter(p => free.get(p.id)[h]).length);
        return `<tr><th class="cv-type">${ty ? `<span class="cv-sw" style="--tc:${tc(ty)}">${img(typeIcon(ty), 'ti', ty)}</span>${esc(t(ty))}` : `<span class="muted">${t('No main type')}</span>`} <small>(${list.length})</small></th>
          ${counts.map((n, h) => `<td class="cv ${cell(n)} ${h === nowH ? 'now' : ''}" title="${esc(names(list, h)) || '—'}">${n || '·'}</td>`).join('')}
          <td class="num"><b>${counts.filter(Boolean).length}h</b></td></tr>`;
      }).join('')}</tbody>
      <tfoot>
        <tr><th>${t('Members free')}</th>${HOURS.map(h => { const n = members.filter(p => free.get(p.id)[h]).length; return `<td class="cv ${n ? (n >= 2 ? 'z2' : 'z1') : 'z0'} ${h === nowH ? 'now' : ''}" title="${esc(names(members, h)) || '—'}">${n}</td>`; }).join('')}<td>—</td></tr>
        ${types.length ? `<tr><th>${t('Types covered (/{n})', { n: types.length })}</th>${HOURS.map(h => { const n = types.filter(ty => members.some(p => typeOf(p.id) === ty && free.get(p.id)[h])).length; return `<td class="cv ${n === 0 ? 'z0' : n === types.length ? 'z2' : ''} ${h === nowH ? 'now' : ''}">${n}</td>`; }).join('')}<td>—</td></tr>` : ''}
      </tfoot>
    </table></div>
    <div class="cv-legend"><span><i class="cv z0"></i>${t('0 free (no cover)')}</span><span><i class="cv z1"></i>${t('1 free (at risk)')}</span><span><i class="cv z2"></i>${t('2+ free (safe)')}</span></div>
    ${unset.length ? `<p class="muted small">${t('Not written yet ({n}): {names}', { n: unset.length, names: unset.map(p => esc(nameOf(p))).join(', ') })}</p>` : ''}
  </div>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-free-day]'); if (!b) return;
  planDay = +b.dataset.freeDay;
  const el = $('#free-live'); if (el) el.outerHTML = planFree();
});

// Live: once a minute the open table moves with the clock (who is free now, the hour marked)
setInterval(() => {
  const el = document.getElementById('free-live');
  if (!el || document.hidden || document.getElementById('free-tip')) return;   // not under the pointer
  if (el.hasAttribute('data-free-plan')) el.outerHTML = planFree(); else el.innerHTML = freeMembersBody();
}, 60000);
