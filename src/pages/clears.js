// The D.C., GvG and Tower libraries: every clear the community lists, filtered by the weakness of the stage (D.C., GvG)
// or the tower's type and floor (Tower). D.C. and GvG come from the community sheets (data/clears.json, tools/sync-clears.mjs),
// the Tower from Pasio Towers (data/towers.json, tools/sync-towers.mjs, loaded when the Tower library opens). The clears
// members add themselves (a video, or a written strategy) come from public.library_clears and show with them, with the
// name of the member who added each one; the former team strategies were copied in there too.
import { $, esc, fmtN, fmtD, img, pairIcon, typeTag, S, ownedPair, isStaff, act, api, hooks, profile, nameOf } from '../core.js';
import { ico } from '../icons.js';
import { t } from '../i18n.js';
import { ask } from '../dialog.js';
import { teamRowsHtml, readTeamRows } from './teamrows.js';
import { PAIRS, pairName, pairById, typeIcon, TYPES, TYPE_COLORS } from '../catalog.js';
import { resolveUnit, metaByType, metaPairs } from '../ranking.js';

const F = { dc: { q: '', type: '', mode: '3v3', can: false, sort: 'score' }, gvg: { q: '', type: '', season: '', tickets: '', can: false, sort: 'season' },
  tower: { q: '', type: '', floor: '', tag: '', can: false, sort: 'floor' } };
// The community's clears of a library: the sheets for D.C. and GvG, Pasio Towers for the Tower
const sheetOf = kind => (kind === 'tower' ? S.towers?.tower : S.clears?.[kind]) || [];
let towersLoading = null;
export function loadTowers() {
  towersLoading ||= fetch('data/towers.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).then(j => { S.towers = j || { tower: [] }; }).catch(() => { S.towers = { tower: [] }; });
  return towersLoading;
}
export const TOWER_TAGS = { flinch: 'Relies on Flinch', reset_heavy: 'Many resets', dodge_reliant: 'Relies on dodging', skill_gear: 'Needs skill gear', special_cookie: 'Needs a special lucky cookie' };
const isMine = x => x.created_by && x.created_by === S.me;
const canEdit = x => isMine(x) || isStaff();
let metaAll = false;   // the meta board shows the strongest 8 types until asked for all
const META_ROWS = 8;
const resolved = new Map();
// A clear added by hand names its pair exactly (u.pair); the sheet's are matched by name
const unitPair = u => {
  const k = u.pair ? `#${u.pair}` : u.name;
  const key = u.pokemon && !u.pair ? `${k}|${u.pokemon}` : k;
  if (!resolved.has(key)) {
    const norm = x => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''), same = u.pokemon ? PAIRS().filter(p => norm(p.pokemon) === norm(u.pokemon)) : [];
    resolved.set(key, u.pair && pairById(u.pair) ? { pair: pairById(u.pair), approx: false } : (same.length && resolveUnit(u, same)) || resolveUnit(u, PAIRS()));
  }
  return resolved.get(key);
};
// A video's identity, whatever form its link takes (youtu.be / shorts / watch?v=, x.com / twitter.com status)
export function videoKey(u) {
  try {
    const url = new URL(String(u || '').trim()), h = url.hostname.replace(/^(www|m|mobile)\./, '');
    if (h === 'youtu.be') return `yt:${url.pathname.slice(1, 12)}`;
    if (/(^|\.)youtube\.com$/.test(h)) { const id = url.searchParams.get('v') || url.pathname.split('/')[2] || ''; if (/^[\w-]{11}$/.test(id)) return `yt:${id}`; }
    if (/^(x|twitter)\.com$/.test(h)) { const m = /\/status\/(\d+)/.exec(url.pathname); if (m) return `x:${m[1]}`; }
    return `${h}${url.pathname.replace(/\/$/, '')}`.toLowerCase();
  } catch { return ''; }
}
// The same clear in the community sheet: the same video, or the same type, score and mode (D.C.) / season (GvG)
const sameClear = (a, b) => (a.video && b.video && videoKey(a.video) === videoKey(b.video))
  || (a.kind !== 'tower' && a.score != null && a.type === b.type && +a.score === +b.score && (a.kind === 'gvg' ? a.season === b.season : a.mode === b.mode));
// The clears added by hand that the sheet has caught up with: no longer shown (the sheet's copy is), offered for removal
export const inSheet = kind => (S.libClears || []).filter(x => x.kind === kind && !x.strategy_id && sheetOf(kind).some(y => sameClear({ ...x }, { ...y, kind })));
// The sheet's clears and the gym's own, together (never the same clear twice)
export const allOf = kind => { const dup = new Set(inSheet(kind).map(x => x.id));
  return [...sheetOf(kind), ...(S.libClears || []).filter(x => x.kind === kind && !dup.has(x.id)).map(x => ({ ...x, manual: true }))]; };
// A video is only a link (no picture cut from it): the site it opens is named so the link can be trusted at a glance
const videoHost = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const seasonNo = s => +(/SS(\d+)/.exec(s)?.[1] || 0);

function unitHtml(u) {
  const r = unitPair(u), own = r && ownedPair(S.me, r.pair.id);
  return `<span class="cl-u ${r?.approx ? 'approx' : ''} ${own ? 'own' : ''}" title="${esc(r ? `${pairName(r.pair)}${r.approx ? ` — ${t('best guess')}` : ''}` : u.name)}">
    ${r ? pairIcon(r.pair, 'sm', u.ex) : `<span class="cl-ph">${esc(u.name[0] || '?')}</span>`}
    <b>${esc(u.pair && r ? r.pair.trainer : u.name)}</b><small class="muted">${[u.level && `${u.level}/5`, u.lv && t('Lv {n}', { n: u.lv }), u.ex && 'EX', u.exr && t('EX role')].filter(Boolean).join(' ')}${own ? ` · ✓` : ''}</small></span>`;
}
const canBuild = x => x.units.length > 0 && x.units.every(u => { const r = unitPair(u); return r && ownedPair(S.me, r.pair.id); });
const addedBy = x => { const p = x.created_by && profile(x.created_by); return p ? nameOf(p) : t('a former member'); };
// What the card says it is: the score (D.C., GvG) or the floor (Tower), and its season / mode / round
const towerMeta = x => [x.difficulty && `${t('Difficulty')} ${'★'.repeat(x.difficulty)}`, x.patch && esc(x.patch)].filter(Boolean).join(' · ');
const headline = (x, kind) => kind === 'tower' ? `<b class="cl-score">${t('Floor {n}', { n: x.floor })}</b>${towerMeta(x) ? `<span class="cl-meta">${towerMeta(x)}</span>` : ''}`
  : `${x.score != null ? `<b class="cl-score">${fmtN(x.score)}</b>` : `<b class="cl-score muted">${t('Strategy')}</b>`}<span class="cl-meta">${kind === 'dc' ? esc(x.mode) : [x.season, x.round, x.tickets && `×${x.tickets}`].filter(Boolean).map(esc).join(' · ')}</span>`;
// A strategy written in the clear (the former team strategies, or a member's own): shown folded, opened on demand
const written = x => [['Conditions', x.conditions], ['Grid notes', x.grid_note], ['Rotation', x.rotation]].filter(([, v]) => v)
  .map(([k, v]) => `<details class="cl-more"><summary>${t(k)}</summary><p class="pre">${esc(v)}</p></details>`).join('');
function card(x, kind) {
  const credit = x.manual ? `<small class="cl-added" title="${esc(t('Added by a member of the gym'))}">${ico('plus')} ${[t('Added by {n}', { n: addedBy(x) }), x.source, x.player && t('played by {n}', { n: x.player }), x.created_at && fmtD(x.created_at)].filter(Boolean).map(esc).join(' · ')}</small>${canEdit(x) ? miniActs(x.id) : ''}`
    : kind === 'tower' ? `<small class="cl-added">${[t('Pasio Towers'), x.player && t('sent by {n}', { n: x.player }), x.verified && t('verified')].filter(Boolean).map(esc).join(' · ')}</small>` : '';
  return `<article class="card cl-card" style="--tc:${TYPE_COLORS[x.type] || '#888'}">
    <header>${x.type ? typeTag(x.type) : ''}${headline(x, kind)}</header>
    ${x.title ? `<h3 class="cl-title">${esc(x.title)}</h3>` : ''}
    ${kind === 'gvg' && x.rules ? `<div class="chips-l">${x.rules.split(',').map(r => `<span class="chip">${esc(r.trim())}</span>`).join('')}</div>` : ''}
    ${kind === 'tower' && x.tags?.length ? `<div class="chips-l">${x.tags.map(g => `<span class="chip">${esc(t(TOWER_TAGS[g] || g))}</span>`).join('')}</div>` : ''}
    <div class="cl-team">${x.units.map(unitHtml).join('') || `<small class="muted">${t('No team listed.')}</small>`}</div>
    ${x.note ? `<p class="cl-note">${esc(x.note)}</p>` : ''}${written(x)}
    <footer>${x.video ? `<a class="cl-watch" href="${esc(x.video)}" target="_blank" rel="noopener noreferrer">${ico('play')} ${t('Watch the video')} <small>${esc(videoHost(x.video))}</small></a>` : `<small class="muted">${t('No video')}</small>`}
      ${x.grid ? `<a class="cl-watch" href="${esc(x.grid)}" target="_blank" rel="noopener noreferrer">${ico('bolt')} ${t('Grids')}</a>` : ''}
      ${credit}</footer>
  </article>`;
}
// ── Meta: which weakness type scores highest, with which team, and which pairs turn up in the best teams (D.C. only) ──
function metaBoard() {
  const f = F.dc, { rows, max } = metaByType(allOf('dc'), { mode: f.mode, top: 5 });
  if (!rows.length) return '';
  const pairs = metaPairs(rows, u => unitPair(u)?.pair.id || '', 12);
  return `<details class="card pad cl-metabox" open><summary><h2>${t('Meta by weakness type')} <small>${t('best {m} clears · the top 5 of each type', { m: f.mode || t('all') })}</small></h2></summary>
    <div class="meta-rows" role="list">${(metaAll ? rows : rows.slice(0, META_ROWS)).map(r => `<button class="meta-row ${f.type === r.type ? 'on' : ''}" role="listitem" data-cl-type="dc:${r.type}" style="--tc:${TYPE_COLORS[r.type] || '#888'}" title="${t('Show the {n} clears of this type', { n: r.count })}">
      <span class="meta-type">${img(typeIcon(r.type), 'ti', r.type)}<b>${esc(t(r.type))}</b></span>
      <span class="meta-bar"><i style="width:${Math.max(4, r.best.score / max * 100)}%"></i></span>
      <b class="meta-score">${fmtN(r.best.score)}</b>
      <span class="meta-team">${r.best.units.map(u => { const p = unitPair(u); return `<span title="${esc(p ? pairName(p.pair) : u.name)}">${p ? pairIcon(p.pair, 'xs', u.ex) : `<span class="cl-ph sm">${esc(u.name[0] || '?')}</span>`}</span>`; }).join('')}</span>
      <small class="meta-n">${t('{n} clears', { n: r.count })}</small></button>`).join('')}</div>
    ${rows.length > META_ROWS ? `<button type="button" class="btn sm ghost meta-more" data-cl-meta-more>${metaAll ? t('Show the strongest {n} only', { n: META_ROWS }) : t('Show all {n} types', { n: rows.length })}</button>` : ''}
    ${pairs.length ? `<h3 class="meta-h">${t('Pairs in the best teams')}</h3><div class="meta-pairs">${pairs.map(p => { const r = unitPair(p.unit); return `<span class="meta-pair" title="${esc(`${pairName(r.pair)} — ${t('in {n} of the best teams, across {k} types', { n: p.count, k: p.types })}`)}">${pairIcon(r.pair, 'xs', p.unit.ex)}<span>${esc(r.pair.trainer.replace(/\\s*\\(.*\\)/, ''))}</span><b>×${p.count}</b></span>`; }).join('')}</div>` : ''}</details>`;
}
function list(kind) {
  const f = F[kind], q = f.q.trim().toLowerCase(), all = allOf(kind);
  const fit = x => kind === 'dc' ? (!f.mode || x.mode === f.mode) : kind === 'gvg' ? ((!f.season || x.season === f.season) && (!f.tickets || String(x.tickets) === f.tickets))
    : ((!f.floor || String(x.floor) === f.floor) && (!f.tag || (x.tags || []).includes(f.tag)));
  const text = x => `${x.rules || ''} ${x.title || ''} ${x.rotation || ''} ${x.conditions || ''} ${x.note || ''} ${x.player || ''}`.toLowerCase();
  const rows = all.filter(x => (!f.type || x.type === f.type) && fit(x)
    && (!q || x.units.some(u => u.name.toLowerCase().includes(q) || (u.pokemon || '').toLowerCase().includes(q) || (unitPair(u) && pairName(unitPair(u).pair).toLowerCase().includes(q))) || text(x).includes(q)) && (!f.can || canBuild(x)));
  const sc = x => x.score ?? -1;
  const by = { score: (a, b) => sc(b) - sc(a), season: (a, b) => seasonNo(b.season) - seasonNo(a.season) || sc(b) - sc(a), type: (a, b) => TYPES.indexOf(a.type) - TYPES.indexOf(b.type) || sc(b) - sc(a) || (b.floor || 0) - (a.floor || 0),
    floor: (a, b) => (b.floor || 0) - (a.floor || 0) || (a.difficulty || 9) - (b.difficulty || 9), newest: (a, b) => String(b.created_at || b.added || '').localeCompare(String(a.created_at || a.added || '')), mine: (a, b) => (isMine(b) - isMine(a)) || String(b.created_at || '').localeCompare(String(a.created_at || '')) };
  return { rows: rows.sort(by[f.sort] || by.score), total: all.length };
}
function results(kind) {
  const { rows, total } = list(kind);
  return `<p class="muted">${t('{n} of {m} clears', { n: rows.length, m: total })}</p><div class="cl-grid">${rows.slice(0, 60).map(x => card(x, kind)).join('') || `<p class="muted">${t('No clear matches.')}</p>`}</div>
    ${rows.length > 60 ? `<p class="muted">${t('Showing the first 60: narrow the filters to see the rest.')}</p>` : ''}`;
}
const INTRO = {
  dc: () => t('Best D.C. clears of the community, by the weakness of the stage.'),
  gvg: () => t('GvG clears of the community, by the weakness of the Gym Leader.'),
  tower: () => t('Pasio Tower clears of the community, by tower and floor.'),
};
const sourceLine = kind => {
  if (kind === 'tower') { const d = S.towers; return d?.fetched ? `${t('Source')}: <a href="${esc(d.source)}" target="_blank" rel="noopener noreferrer">Pasio Towers</a> · ${t('copied on {d}', { d: fmtD(d.fetched) })} · ` : ''; }
  const d = S.clears || {}, age = Math.floor((Date.now() - Date.parse(d.fetched)) / 864e5);
  return d.fetched ? `${t('Source')}: <a href="${esc(d.sources?.[kind])}" target="_blank" rel="noopener noreferrer">${t('community sheet')}</a> · ${t('copied on {d}', { d: fmtD(d.fetched) })}${age > 30 ? ` · <b>${t('may be out of date')}</b>` : ''} · ` : '';
};
export function clearsView(kind) {
  const all = allOf(kind);
  if (kind === 'tower' && !S.towers) return `${clearEdit ? clearForm() : addBtn(kind)}<p class="muted">${t('Loading…')}</p>`;
  if (!sheetOf(kind).length && !all.length) return `${clearEdit ? clearForm() : addBtn(kind)}<p class="muted">${t('The clear library is not available yet.')}</p>`;
  const f = F[kind], types = TYPES.filter(ty => all.some(x => x.type === ty)), mine = all.filter(x => x.manual).length;
  const seasons = [...new Set(all.map(x => x.season).filter(Boolean))].sort((a, b) => seasonNo(b) - seasonNo(a)), tickets = [...new Set(all.map(x => x.tickets).filter(Boolean))].sort();
  const floors = [...new Set(all.map(x => x.floor).filter(Boolean))].sort((a, b) => b - a), tags = Object.keys(TOWER_TAGS).filter(g => all.some(x => (x.tags || []).includes(g)));
  const opts = (key, val, items, any) => `<select data-cl="${kind}:${key}"><option value="">${t(any)}</option>${items.map(([v, l]) => `<option value="${esc(v)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const sorts = kind === 'dc' ? [['score', 'Highest score'], ['type', 'By type'], ['mine', 'Mine first']] : kind === 'gvg' ? [['season', 'Newest season'], ['score', 'Highest score'], ['type', 'By type'], ['mine', 'Mine first']]
    : [['floor', 'Highest floor'], ['newest', 'Newest'], ['type', 'By type'], ['mine', 'Mine first']];
  const filters = kind === 'dc' ? opts('mode', f.mode, [['3v3', '3v3'], ['3v1', '3v1']], 'All modes')
    : kind === 'gvg' ? `${opts('season', f.season, seasons.map(x => [x, x]), 'All seasons')}${opts('tickets', f.tickets, tickets.map(x => [x, `${x} ${t('tickets')}`]), 'Any tickets')}`
    : `${opts('floor', f.floor, floors.map(x => [x, t('Floor {n}', { n: x })]), 'All floors')}${opts('tag', f.tag, tags.map(g => [g, t(TOWER_TAGS[g])]), 'Any note')}`;
  return `${clearEdit ? clearForm() : addBtn(kind)}${caughtUp(kind)}<p class="muted">${INTRO[kind]()} ${sourceLine(kind)}${mine ? `${t('{n} added by the gym', { n: mine })} · ` : ''}${t('Pictures are matched by name; a dotted frame is a best guess.')}</p>
  <div class="cl-types"><button class="tchip ${!f.type ? 'on' : ''}" data-cl-type="${kind}:">${t('All')}</button>${types.map(ty => `<button class="tchip ${f.type === ty ? 'on' : ''}" data-cl-type="${kind}:${ty}" style="--tc:${TYPE_COLORS[ty]}" title="${t(ty)}">${img(typeIcon(ty), 'ti', ty)}${esc(t(ty))}</button>`).join('')}</div>
  ${kind === 'dc' ? `<div id="cl-meta">${metaBoard()}</div>` : ''}
  <div class="card pad filters-row"><input data-cl-q="${kind}" placeholder="${t('Search a pair or a rule…')}" value="${esc(f.q)}" autocomplete="off">
    ${filters}
    <select data-cl="${kind}:sort">${sorts.map(([v, l]) => `<option value="${v}" ${f.sort === v ? 'selected' : ''}>${t(l)}</option>`).join('')}</select>
    <label class="chk"><input type="checkbox" data-cl-can="${kind}" ${f.can ? 'checked' : ''}> ${t('I own the whole team')}</label></div>
  <div id="cl-results">${results(kind)}</div>`;
}
const redraw = kind => { const r = $('#cl-results'); if (r) r.innerHTML = results(kind); const m = $('#cl-meta'); if (m && kind === 'dc') { const open = m.querySelector('details')?.open ?? true; m.innerHTML = metaBoard(); const d = m.querySelector('details'); if (d) d.open = open; } };
document.addEventListener('input', e => { const k = e.target.dataset?.clQ; if (k) { F[k].q = e.target.value; redraw(k); } });
document.addEventListener('change', e => {
  const sel = e.target.dataset?.cl, can = e.target.dataset?.clCan;
  if (sel) { const [k, key] = sel.split(':'); F[k][key] = e.target.value; redraw(k); }
  if (can) { F[can].can = e.target.checked; redraw(can); }
});
document.addEventListener('click', e => {
  if (e.target.closest('[data-cl-meta-more]')) { metaAll = !metaAll; redraw('dc'); return; }
  const b = e.target.closest('[data-cl-type]'); if (!b) return;
  const [k, ty] = b.dataset.clType.split(':'); F[k].type = ty;
  document.querySelectorAll('.cl-types .tchip').forEach(x => x.classList.toggle('on', x.dataset.clType === b.dataset.clType)); redraw(k);
  if (b.classList.contains('meta-row')) $('#cl-results')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
});

// ═══ Adding a clear (any member): a video seen on YouTube or X, or a strategy written down ═══
let clearEdit = null;   // null = closed, { kind, …row } = the form
export const clearKind = () => clearEdit?.kind || null;
export function startClear(kind = 'dc', row = {}) { clearEdit = { kind, ...row }; }
// The library tabs switched while the form is open: it follows (what is typed stays); Team strategies closes it
export function clearToKind(k) {
  if (!clearEdit) return;
  if (!['dc', 'gvg', 'tower'].includes(k)) { clearEdit = null; return; }
  const form = $('#clm-form');
  clearEdit = { ...clearEdit, ...(form && !clearEdit.id ? readForm(form) : {}), kind: clearEdit.id ? clearEdit.kind : k };
  if (clearEdit.id && clearEdit.kind !== k) clearEdit = null;   // editing one clear: another library closes it
}
const miniActs = id => `<span class="cl-acts"><button type="button" class="cl-mini" data-clm-edit="${id}" aria-label="${t('Edit')}" title="${t('Edit')}">${ico('pencil')}</button><button type="button" class="cl-mini danger" data-clm-del="${id}" aria-label="${t('Remove')}" title="${t('Remove')}">${ico('trash')}</button></span>`;
// For the staff: the clears added by hand that the community sheet now has too (hidden from the list), to remove
function caughtUp(kind) {
  const list = isStaff() ? inSheet(kind) : [];
  if (!list.length) return '';
  return `<div class="card pad cl-caught"><p><b>${t('{n} clears added by hand are now in the community sheet too.', { n: list.length })}</b> ${t('They are hidden from the list (the sheet’s copy shows); remove them when you are sure.')}</p>
    <ul>${list.map(x => `<li><span>${typeTag(x.type)} <b>${fmtN(x.score)}</b> <small class="muted">${esc([x.mode || x.season, x.source].filter(Boolean).join(' · '))}</small> <a href="${esc(x.video)}" target="_blank" rel="noopener noreferrer">${esc(videoHost(x.video))}</a></span>${miniActs(x.id)}</li>`).join('')}</ul>
    <button type="button" class="btn sm" data-clm-delall="${kind}">${t('Remove all {n}', { n: list.length })}</button></div>`;
}
const addBtn = kind => S.me ? `<div class="cl-addbar"><button type="button" class="btn primary sm" data-clm-new="${kind}">${ico('plus')} ${t('Add a clear')}</button>
  <small class="muted">${t('Seen a strong clear that is not here yet, or have a team that works? Add the video, or write the strategy down. Your name shows on it.')}</small></div>` : '';
const sourceOf = u => { const h = videoHost(u); return /(^|\.)youtube\.com$|^youtu\.be$/.test(h) ? 'YouTube' : /(^|\.)(x|twitter)\.com$/.test(h) ? 'X' : /tiktok\.com$/.test(h) ? 'TikTok' : /bilibili\.com$/.test(h) ? 'Bilibili' : h; };
const dupOf = (kind, video, id) => { const k = videoKey(video); return k ? [...sheetOf(kind), ...(S.libClears || []).filter(x => x.kind === kind && x.id !== id)].find(x => x.video && videoKey(x.video) === k) : null; };
const uniq = list => [...new Set(list.filter(Boolean))];

function clearForm() {
  const r = clearEdit, kind = r.kind, o = k => esc(r[k] ?? ''), units = r.units || [];
  const gvg = allOf('gvg'), dup = r.video && dupOf(kind, r.video, r.id);
  return `<form class="card pad form cl-form" id="clm-form" novalidate>
    <h2 class="title">${r.id ? t('Edit the clear') : t('Add a clear')}</h2>
    <div class="seg cl-form-kind">${[['dc', 'D.C. library'], ['gvg', 'GvG library'], ['tower', 'Tower library']].map(([k, l]) => `<button type="button" class="${kind === k ? 'on' : ''}" data-clm-kind="${k}" ${r.id ? 'disabled' : ''}>${t(l)}</button>`).join('')}</div>
    <label>${t('Title')} <small class="muted">${t('optional')}</small><input name="title" value="${o('title')}" maxlength="120" placeholder="${t('e.g. Fire 40 with Lyra')}"></label>
    <label>${t('Video link')} <small class="muted">${t('or write the strategy below')}</small><input name="video" type="url" value="${o('video')}" placeholder="https://youtube.com/shorts/… · https://x.com/…/status/…"></label>
    <p class="form-err" id="clm-dup">${dup ? esc(t('This video is already in the library.')) : ''}</p>
    <div class="grid3"><label>${t('Source')}<input name="source" value="${o('source')}" placeholder="YouTube, X, @channel" maxlength="80"></label>
      <label>${t('Played by')}<input name="player" value="${o('player')}" maxlength="80" placeholder="${t('optional')}"></label>
      <label>${kind === 'tower' ? t('Tower') : t('Weakness type')}<select name="type" required><option value="">—</option>${TYPES.map(ty => `<option value="${ty}" ${r.type === ty ? 'selected' : ''}>${esc(t(ty))}</option>`).join('')}</select></label></div>
    <div class="grid3">${kind === 'tower' ? `<label>${t('Floor')}<input name="floor" type="number" min="1" max="40" value="${o('floor')}" required></label>`
      : `<label>${t('Score')}<input name="score" inputmode="numeric" value="${r.score != null ? fmtN(r.score) : ''}" placeholder="${kind === 'dc' ? '33,602,712' : '199,585'}"></label>`}
      ${kind === 'tower' ? '' : kind === 'dc' ? `<label>${t('Mode')}<select name="mode">${['3v3', '3v1'].map(m => `<option ${(r.mode || '3v3') === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label>`
        : `<label>${t('Season')}<input name="season" list="clm-seasons" value="${o('season')}" placeholder="SS2 Galar" maxlength="60" required></label>
           <label>${t('Round')}<input name="round" list="clm-rounds" value="${o('round')}" placeholder="Extra 5" maxlength="40"></label>`}</div>
    ${kind === 'gvg' ? `<div class="grid3"><label>${t('Tickets')}<input name="tickets" type="number" min="1" max="20" value="${o('tickets')}"></label>
      <label class="span2">${t('Rules')}<input name="rules" list="clm-rules" value="${o('rules')}" placeholder="OFFtype, …" maxlength="200"></label></div>` : ''}
    <fieldset class="clm-team"><legend>${t('Team')} <small class="muted">${t('type a pair and pick it from the list')}</small></legend>
      ${teamRowsHtml(units, Math.max(3, units.length))}</fieldset>
    <label>${t('Note')}<input name="note" value="${o('note')}" maxlength="500" placeholder="${t('optional: what makes it work, the turn order…')}"></label>
    <details class="cl-more" ${r.conditions || r.rotation || r.grid_note ? 'open' : ''}><summary>${t('Write the strategy')} <small class="muted">${t('optional')}</small></summary>
      <label>${t('Conditions')}<textarea name="conditions" rows="2" maxlength="2000">${o('conditions')}</textarea></label>
      <label>${t('Grid notes')}<textarea name="grid_note" rows="2" maxlength="2000">${o('grid_note')}</textarea></label>
      <label>${t('Rotation')}<textarea name="rotation" rows="4" maxlength="4000">${o('rotation')}</textarea></label></details>
    <datalist id="clm-seasons">${uniq([...gvg.map(x => x.season), ...(S.seasons || []).map(x => x.name)]).map(v => `<option value="${esc(v)}"></option>`).join('')}</datalist>
    <datalist id="clm-rounds">${uniq(gvg.map(x => x.round)).map(v => `<option value="${esc(v)}"></option>`).join('')}</datalist>
    <datalist id="clm-rules">${uniq(gvg.flatMap(x => (x.rules || '').split(',').map(y => y.trim()))).map(v => `<option value="${esc(v)}"></option>`).join('')}</datalist>
    <div class="row"><button class="btn primary">${t('Save')}</button><button type="button" class="btn ghost" data-clm-close>${t('Cancel')}</button><p class="form-err" id="clm-err"></p></div></form>`;
}
// What the form holds now (kept when the library is switched, checked before saving)
function readForm(form) {
  const f = new FormData(form), s = k => String(f.get(k) ?? '').trim();
  const units = readTeamRows(form, 6).map(u => ({ name: u.pair ? u.pair.trainer : u.name, ...(u.pair ? { pair: u.pair.id } : {}), level: u.level, ex: u.ex, exr: u.exr }));
  const digits = s('score').replace(/[^\d]/g, '');
  return { video: s('video'), source: s('source'), player: s('player'), type: s('type'), score: digits ? +digits : null, mode: s('mode'),
    season: s('season'), round: s('round'), tickets: +s('tickets') || null, rules: s('rules'), note: s('note'), units,
    title: s('title'), floor: +s('floor') || null, conditions: s('conditions'), grid_note: s('grid_note'), rotation: s('rotation') };
}
const reload = async () => { S.libClears = await api.libraryClears(); };
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-clm-new],[data-clm-kind],[data-clm-close],[data-clm-edit],[data-clm-del],[data-clm-delall]');
  if (!el) return;
  const d = el.dataset, byId = id => (S.libClears || []).find(x => x.id === +id);
  if (d.clmNew) { startClear(d.clmNew); hooks.route(); $('#clm-form input[name=video]')?.focus(); }
  else if (d.clmKind) { const form = $('#clm-form'); clearEdit = { ...clearEdit, ...(form ? readForm(form) : {}), kind: d.clmKind }; hooks.route(); }
  else if ('clmClose' in d) { clearEdit = null; hooks.route(); }
  else if (d.clmEdit) { const x = byId(d.clmEdit); if (x) { clearEdit = { ...x }; hooks.route(); $('#clm-form')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); } }
  else if (d.clmDelall) {
    const list = inSheet(d.clmDelall);
    if (list.length && await ask(t('Remove the {n} clears added by hand that the community sheet now has?', { n: list.length }), { title: t('Delete the clear'), ok: t('Remove'), danger: true })
      && await act(async () => { for (const x of list) await api.deleteLibraryClear(x.id); }, t('Deleted.'))) { await reload(); hooks.route(); }
  }
  else if (d.clmDel) {
    const x = byId(d.clmDel);
    if (x && await ask(t('Delete this clear ({t}, {s}) from the library?', { t: t(x.type), s: fmtN(x.score) }), { title: t('Delete the clear'), ok: t('Delete'), danger: true })
      && await act(() => api.deleteLibraryClear(x.id), t('Deleted.'))) { await reload(); hooks.route(); }
  }
});
// The link typed: where it is from (when not said yet), and whether the library already has it
document.addEventListener('input', e => {
  if (e.target.name !== 'video' || !e.target.closest('#clm-form')) return;
  const form = e.target.form, src = form.elements.source, v = e.target.value.trim();
  if (src && (!src.value || src.dataset.auto) && /^https?:\/\//i.test(v)) { src.value = sourceOf(v); src.dataset.auto = '1'; }
  const dup = clearEdit && dupOf(clearEdit.kind, v, clearEdit.id);
  $('#clm-dup').textContent = dup ? t('This video is already in the library.') : '';
});
document.addEventListener('input', e => { if (e.target.name === 'source' && e.target.closest('#clm-form')) delete e.target.dataset.auto; }, true);
document.addEventListener('submit', async e => {
  if (e.target.id !== 'clm-form') return;
  e.preventDefault();
  const r = readForm(e.target), kind = clearEdit.kind, err = $('#clm-err');
  const fail = m => { err.textContent = m; return null; };
  const writtenDown = r.rotation || r.conditions || r.note;
  if (!r.video && !writtenDown) return fail(t('Give the video link, or write the strategy down.'));
  if (r.video && !/^https?:\/\/\S+$/i.test(r.video)) return fail(t('The link must start with http:// or https://.'));
  if (r.video && dupOf(kind, r.video, clearEdit.id)) return fail(t('This video is already in the library.'));
  if (!r.type) return fail(kind === 'tower' ? t('Pick the tower.') : t('Pick the weakness type.'));
  if (kind === 'tower' && !(r.floor >= 1 && r.floor <= 40)) return fail(t('Give the floor (1–40).'));
  if (kind !== 'tower' && r.score == null && !writtenDown) return fail(t('Give the score.'));
  if (!r.units.length) return fail(t('Name at least one pair of the team.'));
  if (kind === 'gvg' && !r.season && !writtenDown) return fail(t('Give the season.'));
  const twin = sheetOf(kind).find(y => sameClear({ ...r, kind, mode: kind === 'dc' ? r.mode || '3v3' : '' }, { ...y, kind }));
  if (twin) return fail(t('The community sheet already has this clear (same type, score and {w}).', { w: kind === 'dc' ? t('mode') : t('season') }));
  const row = { kind, type: r.type, mode: kind === 'dc' ? r.mode || '3v3' : '', score: kind === 'tower' ? null : r.score, season: kind === 'gvg' ? r.season : '', round: kind === 'gvg' ? r.round : '',
    tickets: kind === 'gvg' ? r.tickets : null, rules: kind === 'gvg' ? r.rules : '', units: r.units, video: r.video, source: r.source || (r.video ? sourceOf(r.video) : ''), player: r.player, note: r.note,
    floor: kind === 'tower' ? r.floor : null, title: r.title, conditions: r.conditions, grid_note: r.grid_note, rotation: r.rotation };
  if (clearEdit.id) row.id = clearEdit.id; else row.created_by = S.me;
  if (!await act(() => api.saveLibraryClear(row), t('Saved.'))) return;
  await reload();
  clearEdit = null;
  F[kind].type = ''; F[kind].q = ''; if (kind === 'tower') { F.tower.floor = ''; F.tower.tag = ''; }
  hooks.route();
});
