// Page module (split out of main.js). Registers its own listeners when imported.
import { $, esc, fmtN, pairIcon, ownIcon, typeTag, toast, act, api, S, isStaff, profile, nameOf, season, owned, ownedPair, hooks, fmtD } from '../core.js';
import { ico } from '../icons.js';
import { clearsView, allOf, clearKind, clearToKind } from './clears.js';
import { teamRowsHtml, readTeamRows, unitBits } from './teamrows.js';
import { t } from '../i18n.js';
import { ask } from '../dialog.js';
import { PAIRS, pairById, pairName, TYPES } from '../catalog.js';

// ═══════════════════════════════════════════════════════════════
//  STRATEGIES: a library of team strategies (GvG, D.C. 3v1, D.C. 3v3, Tower) with a review workflow
//  draft → pending review → published (or "changes requested"); editing a published
//  strategy opens a new revision and the published one stays until the new one is approved.
// ═══════════════════════════════════════════════════════════════
const STRAT_MODES = ['GvG', 'DC 3v1', 'DC 3v3', 'Tower'];
// What each mode is written with: GvG the boss's weakness, the boss and the season; D.C. the weakness only;
// Tower only the tower's type and the floor (the database keeps each revision to its mode's fields)
const isTower = m => m === 'Tower', isDc = m => /^DC/.test(m || '');
const MODE_LABEL = { GvG: 'GvG', 'DC 3v1': 'D.C. 3v1', 'DC 3v3': 'D.C. 3v3', Tower: 'Tower' };
const modeName = m => t(MODE_LABEL[m] || m);
const towerLine = r => r.tower_type ? `${t('{t} tower', { t: t(r.tower_type) })} · ${t('Floor {n}', { n: r.tower_floor })}` : '';
const where = (r, mode) => isTower(mode) ? towerLine(r) : isDc(mode) ? (r.weakness ? t('{t} weakness', { t: t(r.weakness) }) : '') : [r.boss, r.season_label].filter(Boolean).join(' · ');
const ST_STATUS = { draft: ['', 'Draft'], pending: ['gold', 'Waiting for review'], published: ['good', 'Published'], changes_requested: ['bad', 'Changes requested'], superseded: ['', 'Replaced'] };
let stratView = 'library', stratOpen = null, stratEdit = null;
const stratFilter = { mode: '', type: '', q: '' };
const revsOf = sid => S.strats.revisions.filter(r => r.strategy_id === sid).sort((a, b) => b.rev_no - a.rev_no);
const stratById = id => S.strats.strategies.find(x => x.id === id);
const publishedOf = st => S.strats.revisions.find(r => r.id === st.published_rev);
// A video URL → how to show it. Only providers that allow embedding are embedded; the link to open it is always there.
function videoInfo(url) {
  try {
    const u = new URL(url), h = u.hostname.replace(/^www\./, '');
    let id = '';
    if (h === 'youtu.be') id = u.pathname.slice(1);
    else if (/(^|\.)youtube\.com$/.test(h)) id = u.searchParams.get('v') || (/^\/(embed|shorts)\//.test(u.pathname) ? u.pathname.split('/')[2] : '');
    if (/^[\w-]{11}$/.test(id)) return { provider: 'YouTube', embed: `https://www.youtube-nocookie.com/embed/${id}` };
    return { provider: h, embed: '' };
  } catch { return null; }
}
const stratTeam = (team, uid) => (team || []).map(x => {
  const p = pairById(x.pair_id), mp = uid && ownedPair(uid, x.pair_id), bits = unitBits(x);
  return p ? `<span class="st-pair ${uid && !mp ? 'missing' : ''}" title="${esc(pairName(p))}${bits ? ` — ${esc(bits)}` : ''}${uid ? (mp ? '' : ` — ${t('you do not own this pair')}`) : ''}">${mp ? ownIcon(p, mp, 'sm') : pairIcon(p, 'sm', x.ex)}<small>${esc(p.pokemon)}</small>${bits ? `<small class="st-bits">${esc(bits)}</small>` : ''}</span>` : '';
}).join('');

let stratMode = 'dc';   // 'dc' | 'gvg' | 'team'
export const setStratMode = m => { stratMode = m; };
const modeTabs = () => `<div class="seg strat-modes">${[['dc', 'D.C. library', allOf('dc').length], ['gvg', 'GvG library', allOf('gvg').length], ['team', 'Team strategies', S.strats.strategies.filter(x => !x.archived && x.published_rev).length]]
  .map(([k, l, n]) => `<button class="${stratMode === k ? 'on' : ''}" data-strat-mode="${k}">${t(l)} <small>${n}</small></button>`).join('')}</div>`;
export function renderStrategies() {
  if (clearKind()) stratMode = clearKind();   // the add-a-clear form shows over its library
  if (stratMode !== 'team') return `<div class="toolbar"><h1>${t('Strategies')}</h1>${modeTabs()}</div>${clearsView(stratMode)}`;
  const staff = isStaff(), f = stratFilter, q = f.q.trim().toLowerCase();
  const pending = S.strats.revisions.filter(r => r.status === 'pending');
  const mine = S.strats.revisions.filter(r => r.author_id === S.me && !['superseded'].includes(r.status) && !(r.status === 'published' && false));
  const tabs = [['library', 'Library'], ['mine', `My strategies (${mine.length})`], ...(staff ? [['review', `To review (${pending.length})`]] : [])];
  if (stratView === 'review' && !staff) stratView = 'library';
  const matches = r => (!f.mode || stratById(r.strategy_id)?.mode === f.mode) && (!f.type || r.weakness === f.type || r.tower_type === f.type)
    && (!q || `${r.title} ${r.boss} ${r.season_label} ${r.conditions} ${r.rotation} ${towerLine(r)}`.toLowerCase().includes(q));
  const card = (r, st) => `<article class="card pad strat" data-strat-open="${r.id}" tabindex="0">
    <div class="res-top"><span class="badge">${esc(modeName(st.mode))}</span>${(r.tower_type || r.weakness) ? typeTag(r.tower_type || r.weakness) : ''}<span class="badge ${ST_STATUS[r.status][0]}">${t(ST_STATUS[r.status][1])}</span>${st.published_rev && r.status !== 'published' ? `<span class="badge">${t('revision {n}', { n: r.rev_no })}</span>` : ''}</div>
    <h3>${esc(r.title)}</h3><small class="muted">${esc(where(r, st.mode))}</small>
    <div class="team">${stratTeam(r.team, S.me)}</div>${r.video_url ? `<small class="muted">${ico('flag')} ${t('Video')}</small>` : ''}</article>`;
  let list;
  if (stratView === 'mine') list = mine.filter(matches).map(r => card(r, stratById(r.strategy_id)));
  else if (stratView === 'review') list = pending.filter(matches).map(r => card(r, stratById(r.strategy_id)));
  else list = S.strats.strategies.filter(st => !st.archived).map(st => publishedOf(st)).filter(r => r && matches(r)).map(r => card(r, stratById(r.strategy_id)));
  return `<div class="toolbar"><h1>${t('Strategies')}</h1>${modeTabs()}</div><div class="row" style="justify-content:flex-end;margin:-6px 0 6px"><button class="btn primary" data-strat-new>${ico('plus')} ${t('New strategy')}</button></div>
  <p class="muted">${t('Team strategies for GvG, D.C. 3v1 and 3v3, and the Tower. Everyone can write one; a mod or the admin approves it before it appears in the library.')}</p>
  ${stratEdit ? stratEditor() : ''}${stratOpen && !stratEdit ? stratDetail() : ''}
  <div class="seg" style="margin:10px 0">${tabs.map(([k, l]) => `<button class="${stratView === k ? 'on' : ''}" data-strat-view="${k}">${t(l.replace(/ \(\d+\)$/, ''))}${/\((\d+)\)$/.exec(l) ? ` (${/\((\d+)\)$/.exec(l)[1]})` : ''}</button>`).join('')}</div>
  <div class="card pad filters-row"><input id="strat-q" placeholder="${t('Search title, boss, rotation…')}" value="${esc(f.q)}">
    <select data-strat-f="mode"><option value="">${t('All modes')}</option>${STRAT_MODES.map(m => `<option value="${m}" ${f.mode === m ? 'selected' : ''}>${esc(modeName(m))}</option>`).join('')}</select>
    <select data-strat-f="type"><option value="">${isTower(f.mode) ? t('Any tower') : t('Any weakness')}</option>${TYPES.map(ty => `<option value="${ty}" ${f.type === ty ? 'selected' : ''}>${t(ty)}</option>`).join('')}</select></div>
  <div class="res-grid">${list.join('') || `<p class="muted">${stratView === 'review' ? t('Nothing is waiting for review.') : t('No strategies match.')}</p>`}</div>`;
}

function stratDetail() {
  const r = S.strats.revisions.find(x => x.id === stratOpen), st = r && stratById(r.strategy_id);
  if (!r) return '';
  const staff = isStaff(), mineRev = r.author_id === S.me, v = r.video_url && videoInfo(r.video_url);
  const missing = (r.team || []).filter(x => !ownedPair(S.me, x.pair_id)).map(x => pairById(x.pair_id)).filter(Boolean);
  const open = revsOf(st.id).find(x => ['draft', 'pending', 'changes_requested'].includes(x.status));
  const s = season();
  return `<section class="card pad strat-detail"><div class="row"><h2 class="title">${esc(r.title)}</h2><span class="spacer"></span><button class="btn sm ghost" data-strat-close>${ico('x')}</button></div>
    <div class="res-top"><span class="badge">${esc(modeName(st.mode))}</span>${(r.tower_type || r.weakness) ? typeTag(r.tower_type || r.weakness) : ''}<span class="badge ${ST_STATUS[r.status][0]}">${t(ST_STATUS[r.status][1])}</span><span class="badge">${t('revision {n}', { n: r.rev_no })}</span>
      <small class="muted">${t('by {n}', { n: esc(nameOf(profile(r.author_id)) || '—') })}</small></div>
    ${r.review_note ? `<p class="notice">${ico('note')} ${esc(r.review_note)}</p>` : ''}
    <dl class="kv">${(isTower(st.mode) ? [['Tower', r.tower_type && t('{t} tower', { t: t(r.tower_type) })], ['Floor', r.tower_floor && String(r.tower_floor)], ['Conditions', r.conditions]]
      : isDc(st.mode) ? [['Weakness', r.weakness && t(r.weakness)], ['Conditions', r.conditions]]
      : [['Weakness of the boss', r.weakness && t(r.weakness)], ['Boss', r.boss], ['Season', r.season_label], ['Conditions', r.conditions]])
      .filter(x => x[1]).map(([k, x]) => `<dt>${t(k)}</dt><dd>${esc(x)}</dd>`).join('')}</dl>
    <h3>${t('Team')}</h3><div class="team">${stratTeam(r.team, S.me) || `<span class="muted">${t('No team listed.')}</span>`}</div>
    ${missing.length ? `<p class="muted">${t('You are missing: {p}', { p: missing.map(p => esc(pairName(p))).join(', ') })}</p>` : ''}
    ${r.grid_note ? `<h3>${t('Grid notes')}</h3><p class="pre">${esc(r.grid_note)}</p>` : ''}
    <h3>${t('Rotation')}</h3><p class="pre">${esc(r.rotation) || `<span class="muted">—</span>`}</p>
    ${v ? `<h3>${t('Video')}</h3>${v.embed ? `<div class="video"><iframe src="${esc(v.embed)}" loading="lazy" allowfullscreen referrerpolicy="no-referrer"></iframe></div>` : ''}<a class="btn sm" href="${esc(r.video_url)}" target="_blank" rel="noopener noreferrer">${t('Open on {p}', { p: esc(v.provider) })}</a>` : ''}
    <div class="row" style="margin-top:12px">
      ${r.status === 'published' && !open ? `<button class="btn" data-strat-revise="${r.id}">${ico('edit')} ${t('Suggest a change')}</button>` : ''}
      ${mineRev && ['draft', 'changes_requested'].includes(r.status) ? `<button class="btn" data-strat-edit="${r.id}">${ico('edit')} ${t('Edit')}</button><button class="btn primary" data-strat-submit="${r.id}">${t('Submit for review')}</button>` : ''}
      ${mineRev && r.status === 'pending' ? `<button class="btn ghost" data-strat-withdraw="${r.id}">${t('Take back')}</button>` : ''}
      ${mineRev && r.status === 'draft' ? `<button class="btn ghost" data-strat-del="${r.id}">${t('Delete draft')}</button>` : ''}
      ${staff && r.status === 'published' ? `<button class="btn ghost" data-strat-archive="${st.id}">${t('Archive')}</button>` : ''}</div>
    ${staff && r.status === 'pending' ? `<div class="card pad" style="margin-top:12px"><b>${t('Review')}</b>
      <label>${t('What needs to change (required to ask for changes)')}<textarea id="strat-note" rows="2"></textarea></label>
      <div class="row"><button class="btn primary" data-strat-approve="${r.id}">${ico('check')} ${t('Publish')}</button><button class="btn" data-strat-changes="${r.id}">${t('Ask for changes')}</button></div></div>` : ''}
    ${staff && r.status === 'published' && s ? `<div class="card pad" style="margin-top:12px"><b>${t('Use in this season’s plan')}</b>
      <p class="muted">${t('Copies the team into the member’s plan for a Gym Leader. Only pairs the member owns are added (at most 3).')}</p>
      <div class="row"><select id="apply-leader">${s.leaders.map(l => `<option ${l.name === r.boss ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>
      <select id="apply-member">${S.profiles.map(p => `<option value="${p.id}">${esc(nameOf(p))}</option>`).join('')}</select>
      <button class="btn" data-strat-apply="${r.id}">${t('Apply')}</button></div></div>` : ''}</section>`;
}

function stratEditor() {
  const e = stratEdit, st = e.strategy_id && stratById(e.strategy_id), mode = st?.mode || e.mode || 'GvG';
  const rows = Math.min(6, Math.max(3, (e.team || []).length + (e.addRow ? 1 : 0)));
  const sz = season(), leaders = [...new Set([...(sz?.leaders || []).map(l => l.name), ...S.strats.revisions.map(r => r.boss)].filter(Boolean))];
  const seasons = [...new Set([...S.seasons.map(x => x.name), ...S.strats.revisions.map(r => r.season_label)].filter(Boolean))];
  const typeSel = (name, val, label) => `<label>${label}<select name="${name}" ${isTower(mode) ? 'required' : ''}><option value="">—</option>${TYPES.map(ty => `<option value="${ty}" ${val === ty ? 'selected' : ''}>${t(ty)}</option>`).join('')}</select></label>`;
  return `<form class="card pad form strat-form" id="strat-form" novalidate><h2 class="title">${e.id ? t('Edit strategy') : e.strategy_id ? t('Suggest a change') : t('New strategy')}</h2>
    ${e.review_note ? `<p class="notice">${ico('note')} ${esc(e.review_note)}</p>` : ''}
    <div class="seg strat-mode-pick" role="radiogroup" aria-label="${t('Mode')}">${STRAT_MODES.map(m => `<button type="button" role="radio" aria-checked="${mode === m}" class="${mode === m ? 'on' : ''}" data-strat-emode="${m}" ${st ? 'disabled' : ''}>${esc(modeName(m))}</button>`).join('')}</div>
    <div class="grid3"><label class="span2">${t('Title')}<input name="title" value="${esc(e.title)}" required maxlength="120"></label>
      <label>${t('Video link')}<input name="video_url" type="url" value="${esc(e.video_url)}" placeholder="https://"></label></div>
    ${isTower(mode) ? `<div class="grid3">${typeSel('tower_type', e.tower_type, t('Tower type'))}<label>${t('Floor')}<input name="tower_floor" type="number" min="1" max="40" value="${esc(e.tower_floor ?? '')}" required></label></div>`
      : isDc(mode) ? `<div class="grid3">${typeSel('weakness', e.weakness, t('Weakness'))}</div>`
      : `<div class="grid3">${typeSel('weakness', e.weakness, t('Weakness of the boss'))}<label>${t('Boss')}<input name="boss" list="strat-bosses" value="${esc(e.boss)}"></label>
        <label>${t('Season')}<input name="season_label" list="strat-seasons" value="${esc(e.season_label)}"></label></div>
        <datalist id="strat-bosses">${leaders.map(v => `<option value="${esc(v)}"></option>`).join('')}</datalist><datalist id="strat-seasons">${seasons.map(v => `<option value="${esc(v)}"></option>`).join('')}</datalist>`}
    <label>${t('Conditions')}<textarea name="conditions" rows="2" placeholder="${esc(isTower(mode) ? t('optional: rules of the floor, what to bring…') : t('optional: rules, tickets, what to watch out for…'))}">${esc(e.conditions)}</textarea></label>
    <fieldset class="clm-team"><legend>${t('Team')} <small class="muted">${t('up to 6 · type a pair and pick it from the list')}</small></legend>
      ${teamRowsHtml(e.team || [], rows)}
      ${rows < 6 ? `<button type="button" class="btn sm ghost" data-strat-row>${ico('plus')} ${t('Another pair')}</button>` : ''}</fieldset>
    <label>${t('Grid notes')}<textarea name="grid_note" rows="2">${esc(e.grid_note)}</textarea></label>
    <label>${t('Rotation')}<textarea name="rotation" rows="4">${esc(e.rotation)}</textarea></label>
    <div class="row"><button class="btn" data-save="draft">${t('Save draft')}</button><button class="btn primary" data-save="pending">${t('Submit for review')}</button><button type="button" class="btn ghost" data-strat-cancel>${t('Cancel')}</button><p class="form-err" id="strat-err"></p></div></form>`;
}

const stratRefresh = async () => { S.strats = await api.strategies(); hooks.route(); };
// The fields a revision is saved with, kept to its mode (the database does the same)
const editMode = () => (stratEdit.strategy_id && stratById(stratEdit.strategy_id)?.mode) || stratEdit.mode || 'GvG';
const stratFields = (f, mode = editMode()) => ({ title: String(f.title || '').trim(), conditions: String(f.conditions || '').trim(), team: (stratEdit.team || []).filter(x => x.pair_id).map(({ pair_id, level, ex, exr }) => ({ pair_id, level: level || null, ex: !!ex, exr: !!exr })),
  grid_note: String(f.grid_note || '').trim(), rotation: String(f.rotation || '').trim(), video_url: String(f.video_url || '').trim(),
  ...(isTower(mode) ? { weakness: '', boss: '', season_label: '', tower_type: f.tower_type || null, tower_floor: +f.tower_floor || null }
    : { weakness: f.weakness || '', boss: isDc(mode) ? '' : String(f.boss || '').trim(), season_label: isDc(mode) ? '' : String(f.season_label || '').trim(), tower_type: null, tower_floor: null }) });
const blankStrat = () => ({ mode: stratFilter.mode || 'GvG', title: '', boss: '', weakness: '', season_label: season()?.name || '', tower_type: '', tower_floor: null, conditions: '', team: [], grid_note: '', rotation: '', video_url: '' });
// What the form holds now (kept when the mode changes or a row is added); a typed name that is no pair stays as typed
const readStratForm = () => {
  const form = $('#strat-form'), f = Object.fromEntries(new FormData(form));
  stratEdit.team = readTeamRows(form, 6).map(u => ({ pair_id: u.pair?.id || null, name: u.pair ? '' : u.name, level: u.level, ex: u.ex, exr: u.exr }));
  Object.assign(stratEdit, { ...f, team: stratEdit.team });
  return f;
};

document.addEventListener('input', e => {
  if (e.target.id === 'strat-q') { stratFilter.q = e.target.value; const pos = e.target.selectionStart; hooks.route(); const el = $('#strat-q'); el?.focus(); el?.setSelectionRange(pos, pos); }
});
document.addEventListener('change', e => { const k = e.target.dataset?.stratF; if (k) { stratFilter[k] = e.target.value; hooks.route(); } });
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-strat-mode],[data-strat-open],[data-strat-new],[data-strat-view],[data-strat-close],[data-strat-cancel],[data-strat-edit],[data-strat-revise],[data-strat-submit],[data-strat-withdraw],[data-strat-del],[data-strat-archive],[data-strat-approve],[data-strat-changes],[data-strat-apply],[data-strat-emode],[data-strat-row],[data-save]');
  if (!el) return;
  const d = el.dataset, rev = id => S.strats.revisions.find(x => x.id === +id);
  if (d.stratMode) { stratMode = d.stratMode; stratOpen = null; stratEdit = null; if (clearKind()) clearToKind(d.stratMode); hooks.route(); }
  else if (d.stratOpen) { stratOpen = +d.stratOpen; stratEdit = null; hooks.route(); window.scrollTo({ top: 0 }); }
  else if ('stratNew' in d) { stratEdit = blankStrat(); stratOpen = null; hooks.route(); }
  else if (d.stratView) { stratView = d.stratView; hooks.route(); }
  else if ('stratClose' in d) { stratOpen = null; hooks.route(); }
  else if ('stratCancel' in d) { stratEdit = null; hooks.route(); }
  else if (d.stratEdit) { stratEdit = { ...rev(d.stratEdit), team: (rev(d.stratEdit).team || []).map(x => ({ ...x })) }; hooks.route(); }
  else if (d.stratRevise) {   // a new revision starts as a copy of the published one
    const r = rev(d.stratRevise);
    stratEdit = { ...r, id: null, strategy_id: r.strategy_id, review_note: '', team: (r.team || []).map(x => ({ ...x })) }; hooks.route();
  }
  else if (d.stratEmode) { readStratForm(); stratEdit.mode = d.stratEmode; hooks.route(); }
  else if ('stratRow' in d) { readStratForm(); stratEdit.addRow = true; hooks.route(); stratEdit.addRow = false; $(`#strat-form input[name=u${Math.min(5, stratEdit.team.length)}]`)?.focus(); }
  else if (d.save) {
    e.preventDefault();
    const f = readStratForm(), mode = editMode(), body = { ...stratFields({ ...stratEdit, ...f }, mode), status: d.save }, err = m => { $('#strat-err').textContent = m; };
    if (!body.title) { err(t('Give it a title.')); return; }
    const lost = stratEdit.team.find(x => !x.pair_id);
    if (lost) { err(t('“{n}” is not a sync pair: pick it from the list.', { n: lost.name })); return; }
    if (isTower(mode) && (!body.tower_type || !body.tower_floor)) { err(t('A Tower strategy needs the tower’s type and the floor.')); return; }
    if (isTower(mode) && (body.tower_floor < 1 || body.tower_floor > 40)) { err(t('The floor is from 1 to 40.')); return; }
    const done = stratEdit.id ? await act(() => api.saveRevision(stratEdit.id, body), t('Saved.'))
      : stratEdit.strategy_id ? await act(() => api.addRevision(stratEdit.strategy_id, body), t('Saved.'))
      : await act(() => api.createStrategy(mode, S.me, body), t('Saved.'));
    if (done) { stratEdit = null; stratView = 'mine'; await stratRefresh(); }
  }
  else if (d.stratSubmit) { if (await act(() => api.saveRevision(+d.stratSubmit, { status: 'pending' }), t('Submitted for review.'))) await stratRefresh(); }
  else if (d.stratWithdraw) { if (await act(() => api.saveRevision(+d.stratWithdraw, { status: 'draft' }), t('Taken back.'))) await stratRefresh(); }
  else if (d.stratDel) { if (await ask(t('Delete this draft?'), { title: t('Delete draft'), ok: t('Delete'), danger: true }) && await act(() => api.deleteRevision(+d.stratDel), t('Draft deleted.'))) { stratOpen = null; await stratRefresh(); } }
  else if (d.stratArchive) { if (await ask(t('Archive this strategy? It leaves the library.'), { title: t('Archive'), ok: t('Archive') }) && await act(() => api.archiveStrategy(+d.stratArchive, true), t('Archived.'))) { stratOpen = null; await stratRefresh(); } }
  else if (d.stratApprove) { if (await act(() => api.saveRevision(+d.stratApprove, { status: 'published', review_note: ($('#strat-note')?.value || '').trim() }), t('Published.'))) { stratView = 'library'; await stratRefresh(); } }
  else if (d.stratChanges) { if (await act(() => api.saveRevision(+d.stratChanges, { status: 'changes_requested', review_note: ($('#strat-note')?.value || '').trim() }), t('Sent back to the author.'))) await stratRefresh(); }
  else if (d.stratApply) {
    const r = rev(d.stratApply), uid = $('#apply-member').value, leader = $('#apply-leader').value;
    const mine = (r.team || []).filter(x => ownedPair(uid, x.pair_id)).map(x => x.pair_id), team = mine.slice(0, 3);
    const lack = (r.team || []).filter(x => !ownedPair(uid, x.pair_id)).map(x => pairName(pairById(x.pair_id)));
    if (!team.length) { toast(t('{n} owns none of these pairs.', { n: nameOf(profile(uid)) }), true); return; }
    const note = `${t('From strategy')}: ${r.title} (r${r.rev_no})`;
    if (!await ask(`${t('Put {k} pairs in the plan of {n} for {l}?', { k: team.length, n: nameOf(profile(uid)), l: leader })}${lack.length ? `\n${t('Not owned, left out: {p}', { p: lack.join(', ') })}` : ''}${mine.length > 3 ? `\n${t('Only the first 3 owned pairs fit in a team.')}` : ''}`, { title: t('Use in this season’s plan'), ok: t('Apply') })) return;
    if (await act(() => api.saveAssignment({ season_id: S.sid, leader, user_id: uid, team, note, strategy_rev: r.id, updated_by: S.me }), t('Plan updated.'))) { S.asg = await api.assignments(S.sid); }
  }
});

