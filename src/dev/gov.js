// ─── The dev console's governance: who changed what (the log), who may do what (the roles), how far things go (the limits) ───
// The log is public.activity read through dev_log() (by kind and words, 100 at a time). Roles are changed through the
// admin-users function, as on the Admin page: the admin only, never their own. The translation guards are
// public.app_limits (dev_set_limit, the admin), the chat's limits public.chat_settings (the admin).
import { t } from '../i18n.js';
import { ico } from './pix.js';
import { api, isAdmin, S, nameOf, rankName } from '../core.js';
import { esc, fmtN, fmtDT, bytes, since, meter, pct, level } from './monitor.js';

export const KINDS = [['', 'Everything'], ['flow.', 'Flows'], ['job.', 'Jobs run'], ['limits.', 'Limits'], ['chat_settings.', 'Chat limits'],
  ['library_clears.', 'Library clears'], ['account.', 'Accounts and roles'], ['profiles.', 'Profiles'], ['seasons.', 'Seasons'], ['runs.', 'Runs']];
const TONE = { library_clears: 'acc', flow: 'acc', job: 'acc', limits: 'gold', chat_settings: 'gold', account: 'bad', profiles: '', seasons: '', runs: '' };

export const log = { rows: [], kind: '', q: '', more: false, busy: false, error: '' };
export async function loadLog({ more = false } = {}) {
  if (log.busy) return;
  log.busy = true;
  try {
    const rows = await api.devLog({ before: more ? log.rows.at(-1)?.id : null, kind: log.kind, q: log.q });
    log.rows = more ? [...log.rows, ...rows] : rows;
    log.more = rows.length === 100;
    log.error = '';
  } catch (e) { log.error = e.message; } finally { log.busy = false; }
}

// One line of the log in words
export function what(a) {
  const d = a.detail || {}, who = id => nameOf(S.profiles.find(p => p.id === id)) || d.username || id || '';
  switch (a.action) {
    case 'flow.on': return t('started the flow {f}', { f: d.flow });
    case 'flow.off': return `${t('paused the flow {f}', { f: d.flow })}${d.note ? ` · “${d.note}”` : ''}`;
    case 'job.run': return t('ran {j} now', { j: d.job });
    case 'limits.set': return t('{k}: {a} → {b}', { k: d.key, a: fmtN(+d.from), b: fmtN(+d.to) });
    case 'account.set_role': return t('{u} is now {r}', { u: who(d.user_id), r: rankName(d.role) });
    case 'account.create': return t('made the account {u} ({r})', { u: d.username, r: rankName(d.role) });
    case 'account.delete': return t('deleted the account {u}', { u: d.username || d.display_name || d.user_id || '' });
    case 'chat_settings.update': return t('changed the chat’s limits');
  }
  if (a.action.startsWith('library_clears.')) return [d.kind === 'gvg' ? 'GvG' : 'D.C.', d.mode || d.season, t(d.type || ''), fmtN(d.score), d.source].filter(Boolean).join(' · ');
  if (a.action.startsWith('runs.')) return `${d.member_name || ''} · ${d.leader || ''} · ${fmtN(d.score)}`;
  if (a.action.startsWith('seasons.')) return d.name || '';
  if (a.action.startsWith('profiles.')) return d.display_name || d.username || '';
  return '';
}
export const logRow = a => {
  const kind = a.action.split('.')[0];
  return `<li><time title="${esc(fmtDT(a.at))}">${esc(since(a.at))}</time><span class="dev-tag ${TONE[kind] ?? ''}">${esc(a.action)}</span>
    <span class="dev-log-w"><b>${esc(a.actor_name)}</b> ${esc(what(a))}</span>
    <details><summary>${t('Details')}</summary><pre>${esc(JSON.stringify(a.detail, null, 2))}</pre></details></li>`;
};

export function govPage(d) {
  return `<p class="dev-lead">${t('Who changed what, who may do what, and how far things may go. Every change made here goes into the log.')}</p>
  <div class="gov">
    <section class="card mon-card wide" id="gov-log"><header class="mon-h"><h2>${ico('note')}<span>${t('Log')}</span></h2></header>
      <form class="dev-filters" id="gov-filter"><select name="kind" aria-label="${esc(t('Kind'))}">${KINDS.map(([k, l]) => `<option value="${k}" ${log.kind === k ? 'selected' : ''}>${t(l)}</option>`).join('')}</select>
        <input name="q" type="search" value="${esc(log.q)}" placeholder="${esc(t('Search: a name, a flow, a word…'))}" aria-label="${esc(t('Search'))}"></form>
      ${log.error ? `<p class="mon-err">${ico('info')} ${esc(log.error)}</p>` : ''}
      <ol class="dev-log">${log.rows.map(logRow).join('') || `<li class="muted">${log.busy ? t('Loading…') : t('Nothing yet.')}</li>`}</ol>
      ${log.more ? `<button class="btn sm" data-gov-more>${t('Older')}</button>` : ''}</section>
    ${roles()}${limits(d)}
  </div>`;
}

function roles() {
  const order = { admin: 0, mod: 1, member: 2 };
  const list = [...S.profiles].sort((a, b) => order[a.role] - order[b.role] || nameOf(a).localeCompare(nameOf(b)));
  const count = r => list.filter(p => p.role === r).length;
  return `<section class="card mon-card" id="gov-roles"><header class="mon-h"><h2>${ico('shield')}<span>${t('Roles')}</span></h2>
      <span class="muted">${t('{a} admin · {b} mods · {c} members', { a: count('admin'), b: count('mod'), c: count('member') })}</span></header>
    <div class="dev-rights"><div><b>${rankName('admin')}</b><small>${t('Everything: accounts and roles, the limits, the chat archive, and all a mod does.')}</small></div>
      <div><b>${rankName('mod')}</b><small>${t('The console, pausing and starting flows, running jobs, the log; in the app, seasons, runs and plans.')}</small></div>
      <div><b>${rankName('member')}</b><small>${t('The app only: their own runs, roster and the chat.')}</small></div></div>
    <ul class="mon-list dev-people">${list.map(p => `<li><span><b>${esc(nameOf(p))}</b> <small class="muted">@${esc(p.username)}</small></span>
      ${isAdmin() && p.id !== S.me ? `<select data-gov-role="${esc(p.id)}" aria-label="${esc(t('Role of {n}', { n: nameOf(p) }))}">${['admin', 'mod', 'member'].map(r => `<option value="${r}" ${p.role === r ? 'selected' : ''}>${rankName(r)}</option>`).join('')}</select>`
        : `<span class="dev-tag ${p.role === 'admin' ? 'bad' : p.role === 'mod' ? 'acc' : ''}">${rankName(p.role)}</span>`}</li>`).join('')}</ul>
    <p class="mon-note">${isAdmin() ? t('A change of role takes effect at the member’s next page load. You cannot change your own.') : t('Only the admin can change roles.')}</p></section>`;
}

const CHAT = [['live_limit_mb', 'Pack old messages above (MB)', 'any'], ['live_target_mb', 'Pack down to (MB)', 'any'], ['keep_recent', 'Always keep the newest, per conversation', '1'],
  ['archive_after_days', 'Also pack messages older than (days, 0 = never)', '1'], ['archive_limit_mb', 'Archive budget: drop the oldest batches above (MB)', 'any'], ['hard_limit_mb', 'Last fuse: refuse new messages above (MB)', 'any']];
const FREE = [['Database', '500 MB'], ['File storage', '1 GB'], ['Egress', '5 GB / month'], ['Monthly active users', '50,000'], ['Edge Function calls', '500,000 / month'], ['Realtime messages', '2 million / month']];

function limits(d) {
  const m = d.db || {}, lim = m.limits || {}, cur = (m.translate?.months || []).filter(r => r.month === m.translate.months[0]?.month);
  const used = k => +(cur.find(r => r.provider === k)?.chars || 0);
  const guard = (key, prov, label) => { const v = +(lim[key] || 0), p = pct(used(prov), v);
    return `<form class="dev-limit" data-gov-limit="${key}"><span><b>${label}</b><small class="muted">${t('{a} of {b} used this month', { a: fmtN(used(prov)), b: fmtN(v) })}</small>${meter(p, level(p))}</span>
      ${isAdmin() ? `<input name="v" type="number" min="0" max="100000000" step="1000" value="${v}" aria-label="${esc(label)}"><button class="btn sm">${t('Save')}</button>` : `<b class="mono">${fmtN(v)}</b>`}</form>`; };
  const c = m.chat?.limits || {};
  return `<section class="card mon-card" id="gov-limits"><header class="mon-h"><h2>${ico('sliders')}<span>${t('Limits')}</span></h2></header>
    <h3>${t('Translation, characters a month')}</h3>
    ${m.limits ? `${guard('translate_deepl_month', 'deepl', 'DeepL')}${guard('translate_azure_month', 'azure', 'Azure')}` : `<p class="muted">—</p>`}
    <p class="mon-note">${t('The chat-translate function stops sending to a service when its month would pass this, and tries the next. Keep each a little under what the service itself allows a month.')}</p>
    <h3>${t('Chat storage')}</h3>
    ${isAdmin() ? `<form class="dev-form" id="gov-chat">${CHAT.map(([k, l, step]) => `<label><span>${t(l)}</span><input name="${k}" type="number" min="${step === 'any' ? '0.001' : '0'}" step="${step}" value="${esc(c[k] ?? '')}" required></label>`).join('')}
        <div class="dev-form-row"><button class="btn sm primary">${t('Save')}</button><span class="form-err" id="gov-chat-err"></span></div></form>`
      : `<dl class="mon-kv">${CHAT.map(([k, l]) => `<dt>${t(l)}</dt><dd>${esc(c[k] ?? '—')}</dd>`).join('')}</dl>`}
    <h3>${t('Supabase Free plan')}</h3><dl class="mon-kv">${FREE.map(([k, v]) => `<dt>${t(k)}</dt><dd>${v}</dd>`).join('')}</dl>
    <p class="mon-note">${t('Used now: database {a}, file storage {b}.', { a: bytes(m.db?.bytes), b: bytes(Array.isArray(m.storage) ? m.storage.reduce((s, x) => s + +x.bytes, 0) : null) })}</p></section>`;
}
export const CHAT_FIELDS = CHAT;
