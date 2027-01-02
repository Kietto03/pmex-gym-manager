// ═══════════════════════════════════════════════════════════════
//  The dev console (dev.html): monitoring and governance of the app, apart from it.
//  Nothing in the app links here. Signing in is the gym's own (the same session as the app on this site), and only
//  the admin and the mods get past the door; the database checks it again on every call (supabase/migrations/
//  20261204000000_dev_console.sql). Four pages, by the address's #:
//    #overview    the checks, the tiles, the flows at a glance, the latest changes
//    #flows       every automatic flow drawn live, with its switch and Run now
//    #monitor     every technical figure (src/dev/monitor.js)
//    #governance  the log, the roles, the limits (src/dev/gov.js)
// ═══════════════════════════════════════════════════════════════
import { createApi, isDemo } from '../api.js';
import { setApi, api, S, isStaff, meP, nameOf, rankName } from '../core.js';
import { t, getLang, setLang, LANGS } from '../i18n.js';
import { ico } from './pix.js';
import { esc, collect, hero, tiles, cards, checks, since, dot } from './monitor.js';
import { flowsPage } from './flows.js';
import { govPage, loadLog, log, logRow, CHAT_FIELDS } from './gov.js';

const CFG = window.GYM_CONFIG || {};
const root = document.getElementById('dev');
const $ = s => root.querySelector(s);
const PAGES = [['overview', 'Overview', 'home'], ['flows', 'Flows', 'sliders'], ['monitor', 'Monitor', 'pulse'], ['governance', 'Governance', 'shield']];
const page = () => (PAGES.some(([k]) => k === location.hash.slice(1)) ? location.hash.slice(1) : 'overview');
const pref = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const setPref = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

// ─── Theme: the console's own (auto, light, dark) ───
const THEMES = ['auto', 'light', 'dark'];
const theme = () => pref('gym-dev-theme', 'auto');
const applyTheme = () => { const v = theme(); if (v === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = v; };
applyTheme();

// ─── Notes and questions ───
function note(msg, bad = false) {
  const el = document.createElement('div');
  el.className = `dev-toast ${bad ? 'bad' : ''}`;
  el.textContent = msg;
  document.body.append(el);
  setTimeout(() => el.classList.add('out'), 3200);
  setTimeout(() => el.remove(), 3700);
}
// A question in a dialog; with `input`, the answer typed (null when cancelled)
function ask({ title, text = '', ok = t('Confirm'), danger = false, input = null }) {
  return new Promise(res => {
    const d = document.createElement('dialog');
    d.className = 'dev-dlg';
    d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}
      ${input ? `<label><span>${esc(input.label)}</span><input name="v" value="${esc(input.value || '')}" maxlength="300" placeholder="${esc(input.placeholder || '')}"></label>` : ''}
      <div class="dev-dlg-b"><button value="no" class="btn">${t('Cancel')}</button><button value="yes" class="btn ${danger ? 'danger' : 'primary'}">${esc(ok)}</button></div></form>`;
    document.body.append(d);
    d.addEventListener('close', () => { res(d.returnValue === 'yes' ? (input ? d.querySelector('[name=v]').value.trim() : true) : null); d.remove(); });
    d.showModal();
    d.querySelector(input ? '[name=v]' : '[value=yes]').focus();
  });
}

// ─── The door ───
let ready = null;   // the API is made once: a demo's sign-in lives in it
async function boot() {
  try { await (ready ??= createApi().then(setApi)); } catch (e) { ready = null; root.innerHTML = door(`<p class="mon-err">${esc(e.message)}</p>`); return; }
  S.me = await api.session().catch(() => null);
  if (!S.me) { root.innerHTML = door(signInForm()); return; }
  S.profiles = await api.profiles().catch(() => []);
  if (!isStaff()) {
    root.innerHTML = door(`<p>${t('This console is for the gym’s admin and mods. {n} is a member.', { n: esc(nameOf(meP()) || '?') })}</p>
      <div class="dev-form-row"><button class="btn" data-dev-out>${t('Sign out')}</button><a class="btn primary" href="./">${t('Open the app')}</a></div>`);
    return;
  }
  const status = fetch('data/sync-status.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).then(j => { S.syncStatus = j; }).catch(() => {});
  shell();
  await Promise.all([status, refresh(), loadLog()]);
  paint();
}
const door = body => `<main class="dev-door"><div class="dev-door-card"><div class="dev-brand big">${ico('pulse')}<div><b>${t('Dev console')}</b><small>${esc(CFG.gymName || 'Gym Manager')}</small></div></div>${body}</div></main>`;
const signInForm = () => isDemo
  ? `<p class="muted">${t('Demo: sign in as')}</p><div class="dev-form-row">${api.demoUsers().map(p => `<button class="btn" data-dev-demo="${esc(p.username)}">${esc(nameOf(p))} · ${rankName(p.role)}</button>`).join('')}</div>`
  : `<form class="dev-form" id="dev-signin"><label><span>${t('Username')}</span><input name="u" autocomplete="username" required></label>
      <label><span>${t('Password')}</span><input name="p" type="password" autocomplete="current-password" required></label>
      <div class="dev-form-row"><button class="btn primary">${t('Sign in')}</button><span class="form-err" id="dev-err"></span></div></form>
      <p class="mon-note">${t('The same account as in the app. Only the admin and the mods get in.')}</p>`;

root.addEventListener('submit', async e => {
  if (e.target.id !== 'dev-signin') return;
  e.preventDefault();
  try { await api.signIn(e.target.u.value, e.target.p.value); boot(); } catch (err) { $('#dev-err').textContent = err.message; }
});
root.addEventListener('click', async e => {
  const demo = e.target.closest('[data-dev-demo]');
  if (demo) { await api.signIn(demo.dataset.devDemo); boot(); }
  if (e.target.closest('[data-dev-out]')) { await api.signOut(); location.hash = ''; boot(); }
});

// ─── The console ───
let data = null, busy = false, timer = null;
const auto = () => pref('gym-dev-auto', 'on') !== 'off';
const EVERY = 60;   // seconds between refreshes

// ─── Drawing without jumps ───
// A page is drawn as HTML, then only what changed is touched in the page: an open detail stays open, a box being
// typed in keeps its text and focus, a scrolled table keeps its place, a running animation is not restarted.
function morph(el, html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  sync(el, tpl.content);
}
function sync(a, b) {
  const ac = [...a.childNodes], bc = [...b.childNodes];
  bc.forEach((n, i) => {
    const o = ac[i];
    if (!o) { a.append(n); return; }
    if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName || (o.id || '') !== (n.id || '') || o.dataset?.key !== n.dataset?.key) { a.replaceChild(n, o); return; }
    if (n.nodeType !== 1) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; return; }
    const pick = n.tagName === 'SELECT' ? ([...n.options].find(x => x.hasAttribute('selected')) || n.options[0])?.value : null;
    for (const { name, value } of [...n.attributes]) if (o.getAttribute(name) !== value && !(name === 'open' && o.tagName === 'DETAILS')) o.setAttribute(name, value);
    for (const { name } of [...o.attributes]) if (!n.hasAttribute(name) && !(name === 'open' && o.tagName === 'DETAILS')) o.removeAttribute(name);
    sync(o, n);
    if (o === document.activeElement) return;   // what is being typed or picked stays
    if (o.tagName === 'INPUT') { if (o.type === 'checkbox') o.checked = n.hasAttribute('checked'); else if (o.value !== (n.getAttribute('value') ?? '')) o.value = n.getAttribute('value') ?? ''; }
    if (o.tagName === 'SELECT' && pick != null && o.value !== pick) o.value = pick;
  });
  for (let i = ac.length - 1; i >= bc.length; i--) ac[i].remove();
}

function shell() {
  const me = meP();
  root.innerHTML = `<div class="dev-app">
    <aside class="dev-side"><a class="dev-brand" href="#overview"><span class="dev-logo">${ico('pulse')}</span><div><b>DEV://CONSOLE</b><small>${esc(CFG.gymName || 'Gym Manager')}${isDemo ? ' · demo' : ''}</small></div></a>
      <nav class="dev-nav" id="dev-nav"></nav>
      <div class="dev-side-foot">
        <p class="dev-keys"><kbd>1</kbd>–<kbd>4</kbd> ${t('pages')} · <kbd>R</kbd> ${t('refresh')} · <kbd>T</kbd> ${t('theme')}</p>
        <div class="dev-me"><span class="dev-avatar">${esc((nameOf(me) || '?').slice(0, 1).toUpperCase())}</span><b>${esc(nameOf(me))}</b><span class="dev-tag ${me.role === 'admin' ? 'bad' : 'acc'}">${rankName(me.role)}</span></div>
        <div class="dev-side-row"><select id="dev-lang" aria-label="${esc(t('Language'))}">${LANGS.map(([k, l]) => `<option value="${k}" ${k === getLang() ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <button class="icon-btn" id="dev-theme" title="${esc(t('Theme'))}: ${esc(t(theme() === 'auto' ? 'Auto' : theme() === 'dark' ? 'Dark mode' : 'Light mode'))}">${ico(theme() === 'dark' ? 'moon' : theme() === 'light' ? 'sun' : 'auto')}</button></div>
        <div class="dev-side-row stack"><a class="btn sm" href="./">${ico('home')}<span>${t('Open the app')}</span></a><button class="btn sm" data-dev-out>${ico('out')}<span>${t('Sign out')}</span></button></div>
      </div></aside>
    <main class="dev-main"><header class="dev-top"><div class="dev-prompt"><code id="dev-path"></code><h1 id="dev-title"></h1></div>
      <div class="dev-ctl"><span class="dev-when" id="dev-when"></span>
        <span class="dev-next" id="dev-next" title="${esc(t('Next refresh'))}"><i></i></span>
        <label class="dev-switch"><input type="checkbox" class="switch" id="dev-auto" ${auto() ? 'checked' : ''}><span>${t('Every minute')}</span></label>
        <button class="btn sm primary" id="dev-refresh">${ico('refresh')}<span>${t('Refresh')}</span></button></div></header>
      <div id="dev-body"></div></main></div>`;
  paint();
  countdown();
}

const slug = () => String(CFG.gymName || 'gym').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'gym';
function paint() {
  const body = $('#dev-body');
  if (!body) return;
  const p = page(), label = t(PAGES.find(([k]) => k === p)[1]);
  morph($('#dev-nav'), PAGES.map(([k, l, i], n) => `<a href="#${k}" class="${k === p ? 'on' : ''}" ${k === p ? 'aria-current="page"' : ''}>${ico(i)}<span>${t(l)}</span><kbd>${n + 1}</kbd>${k === 'overview' && data ? badge() : ''}</a>`).join(''));
  $('#dev-path').textContent = `${meP()?.username || 'dev'}@${slug()}:~/${p}$`;
  $('#dev-title').textContent = label;
  when();
  document.title = `${label} · ${t('Dev console')}`;
  if (!data) morph(body, `<div class="dev-boot"><p>&gt; ${t('Reading the telemetry')}<i class="dev-cursor"></i></p><div class="mon-loading">${Array.from({ length: 8 }, () => '<i></i>').join('')}</div></div>`);
  else if (p === 'overview') morph(body, overview(data));
  else if (p === 'flows') morph(body, flowsPage(data));
  else if (p === 'monitor') morph(body, toc(data) + hero(data) + tiles(data) + cards(data));
  else morph(body, govPage(data));
}
const when = () => { const w = root.querySelector('#dev-when'); if (w) w.textContent = data ? `${t('Updated')} ${since(data.at)}` : t('Loading…'); };
const badge = () => {
  const bad = checks(data).filter(c => c.lv === 'bad').length;
  return bad ? `<b class="dev-nb">${bad}</b>` : '';
};
// The monitor's cards in a row of chips that stays at the top: each with the worst of its checks
const SECTIONS = [['traffic', 'Traffic'], ['services', 'Services'], ['cron', 'Background jobs'], ['db', 'Database'], ['tables', 'Tables'], ['queries', 'Slowest queries'],
  ['storage', 'File storage'], ['translate', 'Translation'], ['push', 'Notifications'], ['auth', 'Accounts'], ['chat', 'Chat'], ['gym', 'Gym data'], ['errors', 'Recent errors'], ['device', 'This browser']];
function toc(d) {
  const RANK = { bad: 3, warn: 2, ok: 1, idle: 0 }, worst = {};
  for (const c of checks(d)) if (c.href && (RANK[c.lv] ?? 0) > (RANK[worst[c.href]] ?? -1)) worst[c.href] = c.lv;
  return `<nav class="dev-toc" aria-label="${esc(t('Sections'))}">${SECTIONS.map(([k, l]) => `<a href="#monitor" data-mon-go="mon-${k}">${dot(worst[`mon-${k}`] || 'idle')}${t(l)}</a>`).join('')}</nav>`;
}

function overview(d) {
  const flows = Array.isArray(d.db?.flows) ? d.db.flows : [];
  const NAMES = { push: t('New-message notifications'), translate: t('Translation'), 'chat-archive': t('Chat archive'), 'sync-seasons': t('Gym Battle seasons'), 'push-battle': t('Gym Battle reminders') };
  return `${hero(d)}${tiles(d)}<div class="mon-grid">
    <section class="card mon-card" id="ov-flows"><header class="mon-h"><h2>${ico('sliders')}<span>${t('Flows')}</span></h2><a class="btn sm" href="#flows">${t('Open')}</a></header>
      <ul class="dev-flowlist">${flows.map(f => `<li><a href="#flows" data-dev-flowgo="${esc(f.id)}">${dot(f.enabled ? 'ok' : 'warn')}<span><b>${esc(NAMES[f.id] || f.id)}</b>
        <small class="muted">${f.enabled ? t('Running') : `${t('Paused')}${f.note ? ` · “${esc(f.note)}”` : ''}`}</small></span><small class="muted">${since(f.at)}</small></a></li>`).join('') || `<li class="muted">—</li>`}</ul></section>
    <section class="card mon-card" id="ov-log"><header class="mon-h"><h2>${ico('note')}<span>${t('Latest changes')}</span></h2><a class="btn sm" href="#governance">${t('Log')}</a></header>
      <ol class="dev-log compact">${log.rows.slice(0, 8).map(logRow).join('') || `<li class="muted">${log.error ? esc(log.error) : t('Nothing yet.')}</li>`}</ol></section>
  </div>`;
}

async function refresh({ full = true } = {}) {
  if (busy) return;
  busy = true;
  $('#dev-refresh')?.classList.add('busy');
  try { data = await collect({ full, keep: data || {} }); }
  catch (e) { note(e.message, true); }
  finally { busy = false; $('#dev-refresh')?.classList.remove('busy'); }
  paint();
  countdown();
}
// The next refresh: a bar that empties over the minute (paused while the switch is off)
function countdown() {
  clearTimeout(timer);
  const bar = root.querySelector('#dev-next i');
  if (bar) { bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = auto() ? `dev-count ${EVERY}s linear forwards` : 'none'; }
  root.querySelector('#dev-next')?.classList.toggle('off', !auto());
  if (auto()) timer = setTimeout(tick, EVERY * 1000);
}
function tick() {
  // not while away, in a dialog, or typing: the next minute instead
  if (document.hidden || document.querySelector('dialog[open]') || root.contains(document.activeElement) && document.activeElement.matches('input:not([type=checkbox]), select, textarea')) { countdown(); return; }
  refresh({ full: false });
}
setInterval(when, 15000);
addEventListener('hashchange', () => { paint(); scrollTo(0, 0); });
addEventListener('dev:repaint', paint);
// The keyboard: 1–4 the pages, R refresh, T the theme (not while typing)
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || !$('#dev-body') || document.querySelector('dialog[open]') || e.target.matches?.('input, select, textarea')) return;
  const n = +e.key;
  if (n >= 1 && n <= PAGES.length) location.hash = PAGES[n - 1][0];
  else if (e.key === 'r' || e.key === 'R') { refresh(); loadLog().then(paint); }
  else if (e.key === 't' || e.key === 'T') $('#dev-theme')?.click();
});

// ─── What the console does ───
root.addEventListener('click', async e => {
  if (e.target.closest('#dev-refresh')) { refresh(); loadLog().then(paint); }
  if (e.target.closest('#dev-theme')) { setPref('gym-dev-theme', THEMES[(THEMES.indexOf(theme()) + 1) % 3]); applyTheme(); shell(); }
  const go = e.target.closest('[data-mon-go]');
  if (go) {
    e.preventDefault();
    if (page() !== 'monitor') { location.hash = 'monitor'; await new Promise(r => setTimeout(r, 30)); }
    const el = document.getElementById(go.dataset.monGo);
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
  }
  const fg = e.target.closest('[data-dev-flowgo]');
  if (fg) { e.preventDefault(); location.hash = 'flows'; setTimeout(() => document.getElementById(`flow-${fg.dataset.devFlowgo}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30); }
  const run = e.target.closest('[data-dev-run]');
  if (run) {
    if (!await ask({ title: t('Run {j} now?', { j: run.dataset.devRun }), text: t('It runs once now, as it would on its schedule, and the log keeps who ran it.'), ok: t('Run now') })) return;
    run.disabled = true;
    try { const r = await api.devRun(run.dataset.devRun); note(t('{j} ran: {r}', { j: run.dataset.devRun, r: typeof r === 'object' ? JSON.stringify(r) : String(r) })); }
    catch (err) { note(err.message, true); }
    refresh({ full: false }); loadLog().then(paint);
  }
  if (e.target.closest('[data-gov-more]')) { await loadLog({ more: true }); paint(); }
});
root.addEventListener('change', async e => {
  const el = e.target;
  if (el.id === 'dev-auto') { setPref('gym-dev-auto', el.checked ? 'on' : 'off'); countdown(); }
  if (el.id === 'dev-lang') { setLang(el.value); shell(); }
  if (el.matches('[data-dev-flow]')) {
    const id = el.dataset.devFlow, on = el.checked;
    const why = on ? await ask({ title: t('Start {f} again?', { f: id }), ok: t('Start') })
      : await ask({ title: t('Pause {f}?', { f: id }), text: t('Nothing goes through this flow until it is started again.'), ok: t('Pause'), danger: true,
        input: { label: t('Why (kept in the log)'), placeholder: t('e.g. testing, a provider is down…') } });
    if (why === null) { el.checked = !on; return; }
    try { await api.devSetFlow(id, on, typeof why === 'string' ? why : ''); note(on ? t('{f} is running.', { f: id }) : t('{f} is paused.', { f: id })); }
    catch (err) { el.checked = !on; note(err.message, true); }
    refresh({ full: false }); loadLog().then(paint);
  }
  if (el.matches('[data-gov-role]')) {
    const p = S.profiles.find(x => x.id === el.dataset.govRole), role = el.value;
    if (!await ask({ title: t('Make {n} {r}?', { n: nameOf(p), r: rankName(role) }), ok: t('Change the role'), danger: role !== 'member' })) { el.value = p.role; return; }
    try { await api.adminUsers({ action: 'set_role', user_id: p.id, role }); p.role = role; note(t('{n} is now {r}.', { n: nameOf(p), r: rankName(role) })); }
    catch (err) { el.value = p.role; note(err.message, true); }
    S.profiles = await api.profiles().catch(() => S.profiles);
    loadLog().then(paint);
  }
  if (el.closest('#gov-filter')) { const f = el.closest('#gov-filter'); log.kind = f.kind.value; log.q = f.q.value.trim(); await loadLog(); paint(); }
});
let searchTimer = null;
root.addEventListener('input', e => {
  const f = e.target.closest('#gov-filter');
  if (!f || e.target.name !== 'q') return;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(async () => { log.q = f.q.value.trim(); await loadLog(); paint(); const q = $('#gov-filter [name=q]'); q?.focus(); q?.setSelectionRange(q.value.length, q.value.length); }, 400);
});
root.addEventListener('submit', async e => {
  const lim = e.target.closest('[data-gov-limit]');
  if (lim) {
    e.preventDefault();
    const v = Math.round(+lim.v.value);
    if (!await ask({ title: t('Set {k} to {v}?', { k: lim.dataset.govLimit, v: v.toLocaleString() }), ok: t('Save') })) return;
    try { await api.devSetLimit(lim.dataset.govLimit, v); note(t('Saved.')); } catch (err) { note(err.message, true); }
    refresh({ full: false }); loadLog().then(paint);
  }
  if (e.target.id === 'gov-chat') {
    e.preventDefault();
    const f = Object.fromEntries(CHAT_FIELDS.map(([k]) => [k, +e.target[k].value]));
    const err = $('#gov-chat-err');
    if (!(f.live_target_mb < f.live_limit_mb)) { err.textContent = t('“Pack down to” must be below “Pack old messages above”.'); return; }
    if (f.hard_limit_mb < f.live_limit_mb) { err.textContent = t('The last fuse cannot be below the packing limit.'); return; }
    try { await api.chatSaveSettings(f); note(t('Saved.')); } catch (x) { note(x.message, true); }
    refresh({ full: false }); loadLog().then(paint);
  }
  if (e.target.id === 'gov-filter') e.preventDefault();
});

boot();
