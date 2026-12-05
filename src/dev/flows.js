// ─── The dev console's flows: every automatic path through the app, drawn live, each with its switch ───
// A flow is a lane of steps, left to right, each step with what it is (a table, a trigger, a job, a function, a service)
// and what it did lately. A running flow's arrows move; a paused one is greyed. Pausing asks why, and the reason goes
// into the log (public.activity) with who and when. The jobs can also be run now.
import { t } from '../i18n.js';
import { ico } from './pix.js';
import { isStaff, isAdmin, S } from '../core.js';
import { freshnessIssues } from '../pages/freshness.js';
import { esc, fmtN, bytes, ms, since, dot, meter, pct, level, cronText, REPO } from './monitor.js';

const TRANSLATE = { deepl: 'translate_deepl_month', azure: 'translate_azure_month' };

// What each flow is and its steps, from the monitor's data
function lanes(d) {
  const m = d.db || {}, tr = m.traffic || {}, c = m.chat || {}, p = m.push || {}, x = m.translate || {}, net = m.net || {}, g = m.gym || {};
  const job = name => (m.cron?.jobs || []).find(j => j.name === name);
  const fn = name => d.fns.find(f => f.name === name);
  const fnStep = (name, sub) => { const f = fn(name); return { icon: 'bolt', name, sub: sub || t('Edge Function'), value: f?.demo ? '—' : f?.ok ? ms(f.ms) : t('no answer'), lv: f?.demo ? 'idle' : f?.ok ? 'ok' : 'bad' }; };
  const netBad = Object.entries(net.codes || {}).filter(([k]) => !/^2/.test(k)).reduce((s, [, n]) => s + n, 0);
  const jobStep = name => { const j = job(name); return { icon: 'calendar', name: 'pg_cron', sub: j ? `${cronText(j.schedule)} · ${j.schedule}` : t('no job'), value: j ? (j.active ? t('scheduled') : t('paused')) : '—', lv: !j ? 'idle' : !j.active ? 'idle' : j.failed ? 'bad' : 'ok' }; };
  const runStep = (name, fnName) => { const j = job(name); return { icon: 'pulse', name: fnName, sub: j?.last ? `${j.last.status} · ${since(j.last.at)} · ${ms(j.last.ms)}` : t('not run yet'), value: j ? t('{n} today', { n: j.runs }) : '—', lv: !j?.last ? 'idle' : j.last.status === 'succeeded' ? 'ok' : 'bad' }; };
  const month = (x.months || []).filter(r => r.month === x.months?.[0]?.month);
  const used = k => +(month.find(r => r.provider === k)?.chars || 0), lim = k => +(m.limits?.[TRANSLATE[k]] || 0);
  const tp = Math.max(pct(used('deepl'), lim('deepl')), pct(used('azure'), lim('azure')));
  const fresh = freshnessIssues();
  return [
    { id: 'push', icon: 'bell', title: t('New-message notifications'), desc: t('A new message reaches the phones of the members it is for, even with the app closed.'),
      steps: [
        { icon: 'chat', name: t('A member writes'), sub: 'chat_messages', value: t('{n} today', { n: fmtN(tr.messages?.at(-1) || 0) }), lv: 'ok' },
        { icon: 'flag', name: t('Trigger'), sub: 'push_after_message → push_targets', value: t('mute, mentions, unread'), lv: 'ok' },
        { icon: 'globe', name: 'pg_net', sub: Object.entries(net.codes || {}).map(([k, n]) => `${k}×${n}`).join(' · ') || t('no calls kept'), value: netBad ? t('{n} failed', { n: netBad }) : t('all answered'), lv: net.error ? 'warn' : netBad ? 'warn' : 'ok' },
        fnStep('push-send', 'web-push · VAPID'),
        { icon: 'bell', name: t('Push services'), sub: Object.entries(p.services || {}).map(([k, n]) => `${k} ${n}`).join(' · ') || t('no device yet'), value: t('{n} devices', { n: fmtN(p.devices || 0) }), lv: p.configured ? 'ok' : 'warn' },
      ] },
    { id: 'translate', icon: 'globe', title: t('Translation'), desc: t('A message is translated once per language, kept, and read straight from the database afterwards.'),
      steps: [
        { icon: 'eye', name: t('A member reads'), sub: t('conversation or background'), value: t('{n} made today', { n: fmtN(tr.translations?.at(-1) || 0) }), lv: 'ok' },
        { icon: 'note', name: t('Kept translations'), sub: 'chat_translations', value: fmtN(x.kept || 0), lv: 'ok' },
        fnStep('chat-translate', t('only what is missing')),
        { icon: 'globe', name: 'DeepL → Azure', sub: `${fmtN(used('deepl'))} / ${fmtN(lim('deepl'))} · ${fmtN(used('azure'))} / ${fmtN(lim('azure'))}`, value: `${tp.toFixed(1)}%`, lv: level(tp), meter: tp },
        { icon: 'check', name: t('Kept for everyone'), sub: t('same language: {n}', { n: fmtN(x.same || 0) }), value: Object.keys(x.langs || {}).map(k => k.toUpperCase()).join(' · ') || '—', lv: 'ok' },
      ] },
    { id: 'push-battle', icon: 'flag', title: t('Gym Battle reminders'), desc: t('When a battle starts, and when one day and three hours are left, each once.'), job: 'push-battle',
      steps: [jobStep('push-battle'), runStep('push-battle', 'push_battle_check'),
        { icon: 'note', name: t('Sent once'), sub: 'push_sent', value: p.sent?.[0] ? since(p.sent[0].at) : t('none yet'), lv: 'ok' },
        fnStep('push-send', 'web-push · VAPID'),
        { icon: 'bell', name: t('Devices that want them'), sub: t('the reminders switch'), value: fmtN(p.battles || 0), lv: 'ok' }] },
    { id: 'chat-archive', icon: 'chat', title: t('Chat archive'), desc: t('Old messages are packed into compressed batches when the chat passes its limit, so the database stays small.'), job: 'chat-archive', adminRun: true,
      steps: [jobStep('chat-archive'), runStep('chat-archive', 'chat_archive_run'),
        { icon: 'chat', name: t('Messages in use'), sub: 'chat_messages', value: `${bytes(c.live_bytes)} / ${c.limits?.live_limit_mb ?? '?'} MB`, lv: level(pct(c.live_bytes, (c.limits?.live_limit_mb || 40) * 1048576)), meter: pct(c.live_bytes, (c.limits?.live_limit_mb || 40) * 1048576) },
        { icon: 'note', name: t('Archive'), sub: 'chat_archive', value: `${bytes(c.archive_bytes)} · ${t('{n} messages', { n: fmtN(c.archived || 0) })}`, lv: 'ok' }] },
    { id: 'sync-seasons', icon: 'calendar', title: t('Gym Battle seasons'), desc: t('Each season is made from the game’s datamine by itself, with its dates, Gym Leaders and rules.'), job: 'sync-seasons',
      steps: [jobStep('sync-seasons'), { icon: 'globe', name: t('Datamine'), sub: 'pmex-supez-dex · gyms.json', value: t('read'), lv: 'ok' }, runStep('sync-seasons', 'sync_seasons'),
        { icon: 'flag', name: t('Seasons'), sub: g.running ? t('running: {s}', { s: g.running }) : t('none running'), value: fmtN(g.seasons || 0), lv: 'ok' }] },
    { id: 'data', icon: 'table', title: t('Game data on the site'), desc: t('A GitHub Actions job refreshes the outside data every 6 hours and publishes the site when it changed.'), external: true,
      steps: [{ icon: 'calendar', name: 'GitHub Actions', sub: 'sync-data.yml · 6h', value: S.syncStatus?.generated ? since(S.syncStatus.generated) : '—', lv: S.syncStatus ? 'ok' : 'idle' },
        { icon: 'note', name: 'data/*.json', sub: t('{n} sources', { n: Object.keys(S.syncStatus?.sources || {}).length }), value: fresh ? t('{n} to check', { n: fresh }) : t('up to date'), lv: fresh ? 'warn' : 'ok' },
        { icon: 'globe', name: 'GitHub Pages', sub: d.web.published ? since(new Date(d.web.published).toISOString()) : t('publish time unknown'), value: d.web.version === '—' ? '—' : `v${d.web.version}`, lv: d.web.published ? 'ok' : 'idle' }] },
  ];
}

export function flowsPage(d) {
  const flows = Object.fromEntries((Array.isArray(d.db?.flows) ? d.db.flows : []).map(f => [f.id, f]));
  const jobs = Object.fromEntries((d.db?.cron?.jobs || []).map(j => [j.name, j]));
  const list = lanes(d);
  const paused = list.filter(l => flows[l.id] && !flows[l.id].enabled).length;
  return `<p class="dev-lead">${t('Every automatic path through the app, left to right, with what each step did lately. A running flow moves; pausing one stops it until it is started again, and the reason goes into the log.')}
      ${paused ? `<b class="dev-warn-t">${t('{n} paused', { n: paused })}</b>` : ''}</p>
    ${d.db?.flows?.error ? `<p class="mon-err">${ico('info')} ${esc(d.db.flows.error)}</p>` : ''}
    <nav class="dev-toc">${list.map(l => { const on = l.external || !flows[l.id] || flows[l.id].enabled;
      return `<a href="#flows" data-dev-flowgo="${l.id}">${dot(l.external ? 'idle' : on ? 'ok' : 'warn')}${esc(l.title)}</a>`; }).join('')}</nav>
    <div class="flows">${list.map(l => lane(l, flows[l.id], jobs[l.job])).join('')}</div>`;
}

function lane(l, f, j) {
  const on = l.external ? true : f ? f.enabled : true;
  // the switch says one thing, pg_cron another (the job was changed elsewhere)
  const drift = l.job && f && j && j.active !== f.enabled;
  const state = l.external ? `<span class="mon-pill idle">${dot('idle')}${t('Outside')}</span>`
    : `<span class="mon-pill ${on ? 'ok' : 'warn'}">${dot(on ? 'ok' : 'warn')}${on ? t('Running') : t('Paused')}</span>`;
  const who = f && (f.note || f.by) ? `<small class="muted">${on ? t('Started') : t('Paused')} ${since(f.at)}${f.by ? ` · ${esc(f.by)}` : ''}${f.note ? ` · “${esc(f.note)}”` : ''}</small>` : '';
  const ctl = l.external ? `<a class="btn sm" href="${REPO}/actions/workflows/sync-data.yml" target="_blank" rel="noopener noreferrer">${t('Open the job')} ${ico('popout')}</a>`
    : `${l.job ? `<button class="btn sm" data-dev-run="${l.job}" ${l.adminRun && !isAdmin() ? `disabled title="${esc(t('Only the admin can run the chat archive.'))}"` : ''}>${ico('pulse')} ${t('Run now')}</button>` : ''}
       <label class="dev-switch" title="${esc(on ? t('Pause this flow') : t('Start this flow'))}"><input type="checkbox" class="switch" data-dev-flow="${l.id}" ${on ? 'checked' : ''} ${isStaff() ? '' : 'disabled'}><span>${on ? t('On') : t('Off')}</span></label>`;
  return `<section class="flow ${on ? 'on' : 'off'}" id="flow-${l.id}">
    <header class="flow-h"><span class="flow-ic">${ico(l.icon)}</span><div><h2>${esc(l.title)} ${state}</h2><p class="muted">${esc(l.desc)}</p>${who}
      ${drift ? `<p class="mon-err">${ico('info')} ${t('The switch says {a}, but the pg_cron job is {b}. Switch it again to line them up.', { a: f.enabled ? t('running') : t('paused'), b: j.active ? t('active') : t('inactive') })}</p>` : ''}</div>
      <div class="flow-ctl">${ctl}</div></header>
    <ol class="flow-steps">${l.steps.map((s, i) => `${i ? '<li class="flow-arrow" aria-hidden="true"><i></i></li>' : ''}<li class="flow-step ${s.lv}">
      <span class="flow-step-h"><span class="flow-n">${String(i + 1).padStart(2, '0')}</span>${ico(s.icon)}${dot(s.lv)}</span><b>${esc(s.name)}</b><code>${esc(s.sub)}</code><em>${esc(s.value)}</em>${s.meter != null ? meter(s.meter) : ''}</li>`).join('')}</ol></section>`;
}
