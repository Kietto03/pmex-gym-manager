// ─── The dev console's monitor: what the app's technical state is (dev.html) ───
// One call to the database (public.dev_monitor, supabase/migrations/20261204000000_dev_console.sql) and what this page
// measures itself: the API's latency, whether each Edge Function answers, when the site was published, this browser.
// Refreshing by itself every minute only repeats the database call and the latency: the Edge Functions are only knocked
// on when the console opens or Refresh is pressed, so watching never eats the functions' quota.
// Exports the pieces the console's pages are drawn with: the checks, the tiles, the cards, and small helpers.
import { t, locale } from '../i18n.js';
import { ico } from './pix.js';
import { esc, fmtN, fmtDT, api, S } from '../core.js';
import { isDemo } from '../api.js';
import { ago } from '../freshness.js';
import { freshnessIssues } from '../pages/freshness.js';

const CFG = window.GYM_CONFIG || {};
const MB = 1048576;
// The Supabase Free plan, and the translation guards of the chat-translate function (DEEPL_MONTH, AZURE_MONTH)
const LIMITS = { db: 500 * MB, storage: 1024 * MB, users: 50000 };
const TRANSLATE = { deepl: 950000, azure: 1900000 };
const FUNCTIONS = ['chat-translate', 'admin-users', 'push-send'];
export const REPO = 'https://github.com/Kietto03/pmex-gym-manager-src';
export { esc, fmtN, fmtDT };

// ─── This browser's errors, from the moment the app started (kept for the tab's session) ───
const ERRS = 'gym-dev-errors';
export const errors = (() => { try { return JSON.parse(sessionStorage.getItem(ERRS) || '[]'); } catch { return []; } })();
function keepError(kind, message, where = '') {
  errors.unshift({ at: new Date().toISOString(), kind, message: String(message || '').slice(0, 400), where: String(where || '').slice(0, 200) });
  errors.length = Math.min(errors.length, 30);
  try { sessionStorage.setItem(ERRS, JSON.stringify(errors)); } catch { /* private mode */ }
}
addEventListener('error', e => keepError('error', e.message, e.filename ? `${e.filename.split('/').pop()}:${e.lineno}` : ''));
addEventListener('unhandledrejection', e => keepError('promise', e.reason?.message || e.reason));

// ─── Small pieces ───
export const bytes = b => {
  if (b == null) return '—';
  const u = ['B', 'KB', 'MB', 'GB'];
  let i = 0, v = +b;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v >= 100 || i === 0 ? 0 : v >= 10 ? 1 : 2)} ${u[i]}`;
};
export const pct = (a, b) => (b ? Math.max(0, a / b * 100) : 0);
export const level = (p, warn = 70, bad = 90) => (p >= bad ? 'bad' : p >= warn ? 'warn' : 'ok');
const AGO = { now: () => t('just now'), min: n => t('{n} min ago', { n }), h: n => t('{n} h ago', { n }), d: n => t('{n} days ago', { n }) };
export const since = iso => { const a = iso && ago(iso); return a ? AGO[a[0]](a[1]) : '—'; };
export const dur = s => {
  if (s == null) return '—';
  const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : m ? `${m}m` : `${Math.round(s)}s`;
};
export const ms = v => (v == null ? '—' : v >= 1000 ? `${(v / 1000).toFixed(2)} s` : `${Math.round(v)} ms`);
export const meter = (p, lv = level(p)) => `<span class="mon-meter ${lv}"><i style="width:${Math.min(100, p).toFixed(1)}%"></i></span>`;
export const dot = lv => `<i class="mon-dot ${lv}"></i>`;
const STATE = { ok: 'OK', warn: 'Check', bad: 'Problem', idle: 'Idle' };
export const pill = lv => `<span class="mon-pill ${lv}">${dot(lv)}${t(STATE[lv] || lv)}</span>`;
export const kv = rows => `<dl class="mon-kv">${rows.filter(Boolean).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
export const failed = part => part?.error ? `<p class="mon-err">${ico('info')} ${esc(part.error)}</p>` : '';
export const card = (id, icon, title, body, wide = false, extra = '') => `<section class="card mon-card ${wide ? 'wide' : ''}" id="mon-${id}">
  <header class="mon-h"><h2>${ico(icon)}<span>${title}</span></h2>${extra}</header>${body}</section>`;

// A share of a whole as one bar in parts, with its legend
const SPLIT = ['var(--accent)', 'var(--good)', 'var(--k-yellow, #e6b422)', 'var(--sa, #8f5cff)', 'var(--k-red, #e0306e)', 'var(--muted)'];
export function split(obj, label = k => k) {
  const e = Object.entries(obj || {}).sort((a, b) => b[1] - a[1]), total = e.reduce((s, [, n]) => s + +n, 0);
  if (!total) return `<p class="muted">${t('Nothing yet.')}</p>`;
  return `<div class="mon-split">${e.map(([k, n], i) => `<i style="flex:${n};background:${SPLIT[i % SPLIT.length]}" title="${esc(label(k))}: ${fmtN(+n)}"></i>`).join('')}</div>
    <ul class="mon-legend">${e.map(([k, n], i) => `<li><i style="background:${SPLIT[i % SPLIT.length]}"></i>${esc(label(k))}<b>${fmtN(+n)}</b><small>${Math.round(n / total * 100)}%</small></li>`).join('')}</ul>`;
}
// 14 days as columns: the last one is today
export function columns(values, days, name) {
  const max = Math.max(1, ...values), W = 14 * 20, H = 64;
  const day = d => new Date(`${d}T00:00:00Z`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return `<figure class="mon-cols"><figcaption><span>${name}</span><b>${fmtN(values.reduce((a, b) => a + b, 0))}</b><small>${t('14 days')} · ${t('today')} ${fmtN(values.at(-1) || 0)}</small></figcaption>
    <svg viewBox="0 0 ${W} ${H + 2}" preserveAspectRatio="none" shape-rendering="crispEdges" role="img" aria-label="${esc(name)}">${values.map((v, i) => {
      const h = v ? Math.max(3, v / max * H) : 1.5;
      return `<rect x="${i * 20 + 3}" y="${H - h + 1}" width="14" height="${h}" class="${i === values.length - 1 ? 'today' : ''} ${v ? '' : 'zero'}"><title>${day(days[i])}: ${fmtN(v)}</title></rect>`;
    }).join('')}</svg><div class="mon-axis"><span>${day(days[0])}</span><span>${day(days.at(-1))}</span></div></figure>`;
}
export const sparkline = vals => {
  const max = Math.max(1, ...vals), W = 96, H = 26, step = W / Math.max(1, vals.length - 1);
  const y = v => Math.round(H - v / max * (H - 4) - 2), w = W / vals.length;
  const pts = vals.map((v, i) => `${Math.round(i * w)},${y(v)} ${Math.round((i + 1) * w)},${y(v)}`).join(' ');
  return `<svg class="mon-spark" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges" aria-hidden="true"><polyline points="0,${H} ${pts} ${W},${H}" class="area"/><polyline points="${pts}" class="line"/></svg>`;
};
export const cronText = s => {
  const m = String(s || '').trim().split(/\s+/);
  if (m.length !== 5) return s;
  if (/^\*\/\d+$/.test(m[0]) && m.slice(1).every(x => x === '*')) return t('every {n} min', { n: m[0].slice(2) });
  if (/^\d+$/.test(m[0]) && m.slice(1).every(x => x === '*')) return t('hourly at :{m}', { m: m[0].padStart(2, '0') });
  return s;
};

// ─── What this page measures itself ───
async function timed(f) { const t0 = performance.now(); try { const v = await f(); return { ok: true, ms: performance.now() - t0, v }; } catch (e) { return { ok: false, ms: performance.now() - t0, error: e?.message || String(e) }; } }
async function latency() {
  const tries = [];
  for (let i = 0; i < 3; i++) tries.push(await timed(() => api.devPing()));
  const good = tries.filter(x => x.ok).map(x => x.ms).sort((a, b) => a - b);
  return { ms: good.length ? good[Math.floor(good.length / 2)] : null, min: good[0], max: good.at(-1), failed: tries.length - good.length, error: tries.find(x => !x.ok)?.error };
}
// An Edge Function answers (any answer: the function is up and its gateway reachable). Opaque on purpose (no-cors):
// nothing is sent but a knock, and nothing comes back but that it answered and how fast.
async function knock(name) {
  if (isDemo || !CFG.supabaseUrl) return { name, ok: true, ms: null, demo: true };
  const r = await timed(() => fetch(`${CFG.supabaseUrl}/functions/v1/${name}`, { method: 'GET', mode: 'no-cors', cache: 'no-store' }));
  return { name, ok: r.ok, ms: r.ms, error: r.error };
}
// When the site was published (GitHub Pages sends the file's time) and which styles version the page runs
async function site() {
  const r = await timed(() => fetch(location.pathname, { method: 'HEAD', cache: 'no-store' }));
  const v = [...document.querySelectorAll('link[rel=stylesheet][href*="styles.css"]')].map(l => new URL(l.href).searchParams.get('v'))[0];
  return { ms: r.ms, published: r.ok ? r.v.headers.get('last-modified') : null, version: v || '—' };
}
async function device() {
  const nav = performance.getEntriesByType?.('navigation')?.[0];
  const res = performance.getEntriesByType?.('resource') || [];
  const est = await navigator.storage?.estimate?.().catch(() => null);
  const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration().catch(() => null) : null;
  return {
    ua: navigator.userAgent, online: navigator.onLine, lang: navigator.language, tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    screen: `${screen.width}×${screen.height} @${devicePixelRatio}x`, view: `${innerWidth}×${innerHeight}`,
    standalone: matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
    push: reg && 'PushManager' in window ? ((await reg.pushManager.getSubscription().catch(() => null)) ? 'on' : 'off') : 'unsupported',
    notif: 'Notification' in window ? Notification.permission : '—',
    sw: reg ? (reg.active ? 'active' : reg.installing ? 'installing' : 'waiting') : 'none',
    net: navigator.connection ? `${navigator.connection.effectiveType || ''}${navigator.connection.rtt != null ? ` · ${navigator.connection.rtt} ms` : ''}` : '—',
    mem: navigator.deviceMemory ? `${navigator.deviceMemory} GB` : '—', cpu: navigator.hardwareConcurrency || '—',
    heap: performance.memory ? `${bytes(performance.memory.usedJSHeapSize)} / ${bytes(performance.memory.jsHeapSizeLimit)}` : '—',
    load: nav ? { dcl: nav.domContentLoadedEventEnd, load: nav.loadEventEnd, ttfb: nav.responseStart, transfer: nav.transferSize } : null,
    files: res.length, transfer: res.reduce((s, r) => s + (r.transferSize || 0), 0),
    storage: est ? `${bytes(est.usage)} / ${bytes(est.quota)}` : '—',
  };
}

// ─── Gathering it all ───
// full: knock on the Edge Functions and the site too (else what the last time found is kept)
export async function collect({ full = true, keep = {} } = {}) {
  const [db, lat, fns, web, dev] = await Promise.all([
    timed(() => api.devMonitor()), latency(),
    full || !keep.fns ? Promise.all(FUNCTIONS.map(knock)) : keep.fns,
    full || !keep.web ? site() : keep.web, device()]);
  return { db: db.ok ? db.v : { error: db.error }, callMs: db.ms, lat, fns, web, dev, rt: api.devRealtime?.() || [], at: new Date().toISOString() };
}

// The checks at the top: each one ok, warn or bad, with what it saw
export function checks(d) {
  const m = d.db || {}, c = [];
  const add = (name, lv, value, href) => c.push({ name, lv, value, href });
  if (m.error) add(t('Database'), 'bad', m.error);
  if (m.db && !m.db.error) {
    const p = pct(m.db.bytes, LIMITS.db);
    add(t('Database size'), level(p), `${bytes(m.db.bytes)} · ${p.toFixed(1)}%`, 'mon-db');
    const conn = Object.values(m.db.conn || {}).reduce((a, b) => a + b, 0), cp = pct(conn, m.db.max_conn);
    add(t('Connections'), level(cp), `${conn} / ${m.db.max_conn}`, 'mon-db');
    const st = m.db.stats || {}, hit = st.hit + st.read ? st.hit / (st.hit + st.read) * 100 : 100;
    add(t('Cache hits'), hit >= 99 ? 'ok' : hit >= 95 ? 'warn' : 'bad', `${hit.toFixed(2)}%`, 'mon-db');
  }
  if (Array.isArray(m.storage)) {
    const used = m.storage.reduce((s, b) => s + +b.bytes, 0), p = pct(used, LIMITS.storage);
    add(t('File storage'), level(p), `${bytes(used)} · ${p.toFixed(1)}%`, 'mon-storage');
  }
  add(t('API latency'), d.lat.ms == null ? 'bad' : d.lat.ms < 400 ? 'ok' : d.lat.ms < 1000 ? 'warn' : 'bad', ms(d.lat.ms), 'mon-services');
  const down = d.fns.filter(f => !f.ok);
  add(t('Edge Functions'), down.length ? 'bad' : 'ok', down.length ? down.map(f => f.name).join(', ') : t('{n} of {n} up', { n: d.fns.length }), 'mon-services');
  if (m.cron && !m.cron.error) {
    const f = m.cron.jobs.reduce((s, j) => s + +j.failed, 0), off = m.cron.jobs.filter(j => !j.active).length;
    add(t('Background jobs'), f ? 'bad' : off ? 'warn' : 'ok', f ? t('{n} failed today', { n: f }) : t('{n} jobs, all fine', { n: m.cron.jobs.length }), 'mon-cron');
  } else if (m.cron) add(t('Background jobs'), 'warn', m.cron.error, 'mon-cron');
  if (m.net && !m.net.error) {
    const bad = Object.entries(m.net.codes).filter(([k]) => !/^2/.test(k)).reduce((s, [, n]) => s + n, 0);
    add(t('Calls to functions'), bad ? 'warn' : 'ok', bad ? t('{n} failed', { n: bad }) : t('all answered'), 'mon-services');
  }
  if (m.translate && !m.translate.error) {
    const now = (m.translate.months || []).filter(x => x.month === (m.translate.months[0]?.month));
    const worst = Math.max(0, ...now.map(x => pct(x.chars, TRANSLATE[x.provider] || TRANSLATE.deepl)));
    add(t('Translation quota'), level(worst), `${worst.toFixed(1)}%`, 'mon-translate');
  }
  if (m.push && !m.push.error) add(t('Notifications'), m.push.configured ? 'ok' : 'warn', m.push.configured ? t('{n} devices', { n: m.push.devices }) : t('not set up'), 'mon-push');
  const rtUp = d.rt.filter(ch => ch.state === 'joined').length;
  add(t('Realtime'), !d.rt.length ? 'idle' : rtUp === d.rt.length ? 'ok' : 'warn', d.rt.length ? t('{a} of {b} channels', { a: rtUp, b: d.rt.length }) : t('no channel'), 'mon-services');
  const fi = freshnessIssues();
  add(t('Game data'), fi ? 'warn' : 'ok', fi ? t('{n} sources to check', { n: fi }) : t('up to date'), 'mon-services');
  add(t('Errors in this browser'), errors.length ? 'warn' : 'ok', fmtN(errors.length), 'mon-errors');
  return c;
}

export function hero(d) {
  const c = checks(d);
  const bad = c.filter(x => x.lv === 'bad').length, warn = c.filter(x => x.lv === 'warn').length;
  const lv = bad ? 'bad' : warn ? 'warn' : 'ok';
  const head = bad ? t('Problems to fix: {n}', { n: bad }) : warn ? t('Things to check: {n}', { n: warn }) : t('All systems normal');
  return `<section class="mon-hero ${lv}"><div class="mon-hero-main">${pill(lv)}<h2>${head}</h2>
      <p class="muted">${t('{n} checks', { n: c.length })} · ${t('database call {a}', { a: ms(d.callMs) })} · ${fmtDT(d.at)}</p></div>
    <ul class="mon-checks">${c.map(x => `<li class="${x.lv}"><a href="#monitor" data-mon-go="${x.href || ''}">${dot(x.lv)}<span>${esc(x.name)}</span><b>${esc(x.value)}</b></a></li>`).join('')}</ul></section>`;
}
export function cards(d) {
  const m = d.db || {};
  return `<div class="mon-grid">${traffic(m)}${services(d)}${cron(m)}${database(m)}${tables(m)}${queries(m)}${storage(m)}${translate(m)}${push(m)}${accounts(m)}${chat(m)}${gym(m)}${errorsCard(m)}${deviceCard(d)}</div>`;
}

export function tiles(d) {
  const m = d.db || {}, tr = m.traffic && !m.traffic.error ? m.traffic : null;
  const tile = (icon, label, value, sub, extra = '', lv = '') => `<div class="mon-tile ${lv}"><small>${ico(icon)} ${label}</small><b>${value}</b><span class="muted">${sub}</span>${extra}</div>`;
  const out = [];
  if (m.db && !m.db.error) { const p = pct(m.db.bytes, LIMITS.db); out.push(tile('db', t('Database'), bytes(m.db.bytes), t('of {b} on the Free plan', { b: bytes(LIMITS.db) }), meter(p), level(p))); }
  if (Array.isArray(m.storage)) { const u = m.storage.reduce((s, b) => s + +b.bytes, 0), p = pct(u, LIMITS.storage); out.push(tile('disk', t('File storage'), bytes(u), t('{n} files · of {b}', { n: fmtN(m.storage.reduce((s, b) => s + +b.files, 0)), b: bytes(LIMITS.storage) }), meter(p), level(p))); }
  out.push(tile('bolt', t('API latency'), ms(d.lat.ms), d.lat.ms == null ? esc(d.lat.error || '') : t('min {a} · max {b}', { a: ms(d.lat.min), b: ms(d.lat.max) }), '', d.lat.ms == null ? 'bad' : d.lat.ms < 400 ? 'ok' : 'warn'));
  if (m.auth && !m.auth.error) out.push(tile('users', t('Active today'), `${fmtN(m.auth.d1)}<small>/${fmtN(m.auth.users)}</small>`, t('{a} this week · {b} this month', { a: m.auth.d7, b: m.auth.d30 })));
  if (tr) out.push(tile('chat', t('Messages today'), fmtN(tr.messages.at(-1)), t('{n} in 14 days', { n: fmtN(tr.messages.reduce((a, b) => a + b, 0)) }), sparkline(tr.messages)));
  if (m.translate && !m.translate.error) {
    const cur = (m.translate.months || []).filter(x => x.month === m.translate.months[0]?.month), ch = cur.reduce((s, x) => s + +x.chars, 0);
    const p = Math.max(0, ...cur.map(x => pct(x.chars, TRANSLATE[x.provider] || TRANSLATE.deepl)));
    out.push(tile('globe', t('Translated this month'), fmtN(ch), t('characters · {p}% of the quota', { p: p.toFixed(1) }), meter(p), level(p)));
  }
  if (m.push && !m.push.error) out.push(tile('bell', t('Notification devices'), fmtN(m.push.devices), t('{n} members', { n: m.push.members })));
  if (m.cron && !m.cron.error) { const f = m.cron.jobs.reduce((s, j) => s + +j.failed, 0), runs = m.cron.jobs.reduce((s, j) => s + +j.runs, 0); out.push(tile('calendar', t('Job runs today'), fmtN(runs), f ? t('{n} failed', { n: f }) : t('none failed'), '', f ? 'bad' : 'ok')); }
  return `<div class="mon-tiles">${out.join('')}</div>`;
}

function traffic(m) {
  const tr = m.traffic;
  if (!tr || tr.error) return card('traffic', 'chart', t('Traffic'), failed(tr), true);
  const acts = Object.entries(tr.actions || {}).sort((a, b) => b[1] - a[1]);
  return card('traffic', 'chart', t('Traffic · last 14 days'), `<div class="mon-cols-row">
      ${columns(tr.messages, tr.days, t('Chat messages'))}${columns(tr.translations, tr.days, t('Translations made'))}
      ${columns(tr.activity, tr.days, t('Logged actions'))}${columns(tr.runs, tr.days, t('Runs logged'))}</div>
    ${acts.length ? `<h3>${t('Actions this week')}</h3><div class="mon-chips">${acts.map(([k, n]) => `<span class="mon-chip"><code>${esc(k)}</code><b>${fmtN(n)}</b></span>`).join('')}</div>` : ''}
    <p class="mon-note">${t('Days are counted in UTC.')}</p>`, true);
}

function services(d) {
  const m = d.db || {}, net = m.net;
  const row = (lv, name, detail, value) => `<li>${dot(lv)}<span><b>${name}</b><small class="muted">${detail}</small></span><em>${value}</em></li>`;
  const fresh = freshnessIssues();
  const rows = [
    row(d.lat.ms == null ? 'bad' : d.lat.ms < 400 ? 'ok' : 'warn', t('Database API (PostgREST)'), d.lat.failed ? t('{n} of 3 tries failed', { n: d.lat.failed }) : t('median of 3 calls'), ms(d.lat.ms)),
    ...d.fns.map(f => row(f.ok ? 'ok' : 'bad', `${t('Edge Function')} <code>${f.name}</code>`, f.demo ? t('Not in the demo.') : f.ok ? t('answers') : esc(f.error || t('no answer')), f.demo ? '—' : ms(f.ms))),
    row(!d.rt.length ? 'idle' : d.rt.every(ch => ch.state === 'joined') ? 'ok' : 'warn', t('Realtime'),
      d.rt.length ? d.rt.map(ch => `<code>${esc(ch.topic.replace(/^realtime:/, ''))}</code> ${esc(ch.state)}`).join(' · ') : t('No channel open (the chat opens them).'), fmtN(d.rt.length)),
    net && !net.error ? row(Object.keys(net.codes).every(k => /^2/.test(k)) ? 'ok' : 'warn', t('Database → functions (pg_net)'),
      `${Object.entries(net.codes).map(([k, n]) => `<code>${esc(k)}</code>×${n}`).join(' · ') || t('no calls kept')}${net.oldest ? ` · ${t('since {d}', { d: since(net.oldest) })}` : ''}${net.queued ? ` · ${t('{n} waiting', { n: net.queued })}` : ''}`,
      fmtN(Object.values(net.codes).reduce((a, b) => a + b, 0))) : row('warn', t('Database → functions (pg_net)'), esc(net?.error || '—'), '—'),
    row(d.web.published ? 'ok' : 'idle', t('Website (GitHub Pages)'), d.web.published ? t('published {d}', { d: `${fmtDT(new Date(d.web.published).toISOString())} (${since(new Date(d.web.published).toISOString())})` }) : t('publish time unknown'),
      d.web.version === '—' ? '—' : `v${esc(d.web.version)}`),
    row(fresh ? 'warn' : 'ok', t('Game data (scheduled sync)'), S.syncStatus?.generated ? t('last report {d}', { d: since(S.syncStatus.generated) }) : t('No sync report yet.'), fresh ? t('{n} to check', { n: fresh }) : 'OK'),
  ];
  return card('services', 'bolt', t('Services'), `<ul class="mon-svc">${rows.join('')}</ul>
    <p class="mon-note">${t('The Edge Functions are knocked on when the page opens and on Refresh only, not every minute.')}
      <a href="${REPO}/actions" target="_blank" rel="noopener noreferrer">${t('Deploys on GitHub')} ${ico('popout')}</a></p>`);
}

function cron(m) {
  const c = m.cron;
  if (!c || c.error) return card('cron', 'calendar', t('Background jobs (pg_cron)'), failed(c));
  return card('cron', 'calendar', t('Background jobs (pg_cron)'), `<div class="scroll"><table class="table mon-table"><thead><tr>
      <th>${t('Job')}</th><th>${t('When')}</th><th>${t('Last run')}</th><th class="num">${t('Time')}</th><th class="num">${t('Today')}</th></tr></thead><tbody>
    ${c.jobs.map(j => { const lv = !j.active ? 'idle' : j.failed ? 'bad' : j.last?.status === 'succeeded' ? 'ok' : 'warn';
      return `<tr><td>${dot(lv)} <b>${esc(j.name)}</b><br><small class="muted mono" title="${esc(j.command)}">${esc(j.command.slice(0, 60))}</small></td>
        <td class="nowrap">${esc(cronText(j.schedule))}<br><small class="muted mono">${esc(j.schedule)}</small></td>
        <td class="nowrap">${j.last ? `${esc(j.last.status)}<br><small class="muted">${since(j.last.at)}</small>` : '—'}</td>
        <td class="num">${j.last ? ms(j.last.ms) : '—'}</td><td class="num">${fmtN(j.runs)}${j.failed ? ` <span class="badge bad">${j.failed}</span>` : ''}</td></tr>`; }).join('')}
    </tbody></table></div>`, true);
}

function database(m) {
  const db = m.db;
  if (!db || db.error) return card('db', 'db', t('Database'), failed(db));
  const st = db.stats || {}, hit = st.hit + st.read ? st.hit / (st.hit + st.read) * 100 : 100;
  const conn = Object.values(db.conn || {}).reduce((a, b) => a + b, 0), p = pct(db.bytes, LIMITS.db);
  const up = (Date.now() - Date.parse(db.started)) / 1000;
  return card('db', 'db', t('Database'), `<div class="mon-big"><b>${bytes(db.bytes)}</b><span class="muted">/ ${bytes(LIMITS.db)}</span>${meter(p)}</div>
    ${kv([[t('Postgres'), esc(db.version)], [t('Up for'), dur(up)], [t('Connections'), `${conn} / ${db.max_conn}`],
      [t('Cache hits'), `${hit.toFixed(2)}%`], [t('Transactions'), `${fmtN(st.commit)} <small class="muted">· ${t('{n} rolled back', { n: fmtN(st.rollback) })}</small>`],
      [t('Deadlocks'), fmtN(st.deadlocks)], [t('Temp files'), bytes(st.temp_bytes)], [t('Longest running query'), db.longest ? dur(db.longest) : '—'],
      [t('Counted since'), st.since ? fmtDT(st.since) : '—']])}
    <h3>${t('Connections')}</h3>${split(db.conn)}
    <h3>${t('Extensions')}</h3><div class="mon-chips">${(db.extensions || []).map(x => `<span class="mon-chip"><code>${esc(x.name)}</code><small>${esc(x.version)}</small></span>`).join('')}</div>`);
}

function tables(m) {
  const list = m.db?.tables;
  if (!list) return '';
  const max = Math.max(1, ...list.map(x => +x.bytes));
  return card('tables', 'table', t('Tables'), `<div class="scroll"><table class="table mon-table"><thead><tr><th>${t('Table')}</th><th class="num">${t('Rows')}</th>
      <th>${t('Size')}</th><th class="num">${t('Dead rows')}</th><th class="num">${t('Index use')}</th><th>${t('Vacuumed')}</th></tr></thead><tbody>
    ${list.map(x => { const dead = pct(+x.dead, +x.rows + +x.dead), scans = +x.seq + +x.idx, idx = scans ? +x.idx / scans * 100 : null;
      return `<tr><td><code>${esc(x.name)}</code></td><td class="num">${fmtN(+x.rows)}</td>
        <td><span class="mon-size"><i style="width:${(x.bytes / max * 100).toFixed(1)}%"></i></span> <small>${bytes(x.bytes)}</small></td>
        <td class="num ${dead >= 20 && x.dead > 100 ? 'mon-warn-t' : ''}">${fmtN(+x.dead)}${x.dead > 0 ? ` <small class="muted">${dead.toFixed(0)}%</small>` : ''}</td>
        <td class="num" title="${t('{a} index scans, {b} full scans', { a: fmtN(+x.idx), b: fmtN(+x.seq) })}">${idx == null ? '—' : `${idx.toFixed(0)}%`}</td>
        <td class="muted nowrap">${x.vacuum ? since(x.vacuum) : '—'}</td></tr>`; }).join('')}</tbody></table></div>
    <p class="mon-note">${t('Index use: the share of reads that used an index. A large table read mostly in full scans wants an index.')}</p>`, true);
}

function queries(m) {
  const q = m.queries;
  if (!q || q.error) return card('queries', 'search', t('Slowest queries'), failed(q), true);
  const max = Math.max(1, ...q.map(x => +x.total_ms));
  return card('queries', 'search', t('Slowest queries'), `<ol class="mon-q">${q.map(x => `<li>
      <div class="mon-q-n"><b>${ms(+x.mean_ms)}</b><small>${t('average')}</small></div>
      <div class="mon-q-b"><details class="mon-q-d" data-key="${esc(x.query.slice(0, 80))}"><summary><code>${esc(x.query)}</code></summary><pre>${esc(x.query)}</pre></details>
        <span class="mon-size"><i style="width:${(x.total_ms / max * 100).toFixed(1)}%"></i></span>
        <small class="muted">${t('{n} calls', { n: fmtN(+x.calls) })} · ${t('total {a}', { a: ms(+x.total_ms) })} · ${t('max {a}', { a: ms(+x.max_ms) })} · ${t('{n} rows', { n: fmtN(+x.rows) })}</small></div></li>`).join('')}</ol>
    <p class="mon-note">${t('From pg_stat_statements, by total time, for the app’s own calls (values are left out).')}</p>`, true);
}

function storage(m) {
  const s = m.storage;
  if (!Array.isArray(s)) return card('storage', 'disk', t('File storage'), failed(s));
  const used = s.reduce((a, b) => a + +b.bytes, 0);
  return card('storage', 'disk', t('File storage'), `<div class="mon-big"><b>${bytes(used)}</b><span class="muted">/ ${bytes(LIMITS.storage)}</span>${meter(pct(used, LIMITS.storage))}</div>
    <ul class="mon-list">${s.map(b => `<li><span><code>${esc(b.bucket)}</code> <small class="muted">${b.public ? t('public') : t('private')} · ${t('up to {b} a file', { b: bytes(b.limit) })}</small></span>
      <b>${bytes(b.bytes)}</b><small class="muted">${t('{n} files', { n: fmtN(+b.files) })}</small></li>`).join('')}</ul>`);
}

function translate(m) {
  const x = m.translate;
  if (!x || x.error) return card('translate', 'globe', t('Translation'), failed(x));
  const months = [...new Set(x.months.map(r => r.month))];
  const mon = d => new Date(`${d}T00:00:00Z`).toLocaleDateString(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return card('translate', 'globe', t('Translation'), `${months.length ? `<ul class="mon-list">${months.map(mo => x.months.filter(r => r.month === mo).map(r => {
      const lim = TRANSLATE[r.provider] || TRANSLATE.deepl, p = pct(r.chars, lim);
      return `<li class="col"><span><b>${esc(mon(mo))}</b> <code>${esc(r.provider)}</code></span>${meter(p)}<small class="muted">${t('{a} of {b} characters · {n} calls', { a: fmtN(+r.chars), b: fmtN(lim), n: fmtN(+r.requests) })}</small></li>`;
    }).join('')).join('')}</ul>` : `<p class="muted">${t('Nothing translated yet.')}</p>`}
    ${kv([[t('Translations kept'), fmtN(x.kept)], [t('Already in the reader’s language'), `${fmtN(x.same)} <small class="muted">(${pct(x.same, x.kept).toFixed(0)}%)</small>`]])}
    <h3>${t('Kept, by language')}</h3>${split(x.langs, k => k.toUpperCase())}
    <p class="mon-note">${t('Each message is translated once per language and kept: later readers get it straight from the database.')}</p>`);
}

function push(m) {
  const p = m.push;
  if (!p || p.error) return card('push', 'bell', t('Notifications'), failed(p));
  const what = k => ({ start: t('started'), day: t('one day left'), hours: t('three hours left') }[k.split(':')[0]] || k);
  return card('push', 'bell', t('Notifications'), `${kv([[t('Set up'), p.configured ? `${dot('ok')} ${t('yes (Vault)')}` : `${dot('warn')} ${t('no')}`],
      [t('Devices'), `${fmtN(p.devices)} <small class="muted">· ${t('{n} members', { n: p.members })}</small>`], [t('Want battle reminders'), fmtN(p.battles)],
      [t('Last device change'), p.newest ? since(p.newest) : '—']])}
    <h3>${t('Push services')}</h3>${split(p.services)}
    <h3>${t('Languages')}</h3>${split(p.langs, k => k.toUpperCase())}
    <h3>${t('Gym Battle reminders sent')}</h3>${p.sent.length ? `<ul class="mon-list">${p.sent.map(s => `<li><span>${esc(what(s.key))} <small class="muted">${t('season')} ${esc(s.key.split(':')[1] || '')}</small></span><small class="muted">${since(s.at)}</small></li>`).join('')}</ul>` : `<p class="muted">${t('None yet.')}</p>`}`);
}

function accounts(m) {
  const a = m.auth;
  if (!a || a.error) return card('auth', 'users', t('Accounts'), failed(a));
  const role = { admin: t('Admin'), mod: t('Mod'), member: t('Member') };
  return card('auth', 'users', t('Accounts'), `<div class="mon-stats">
      <div><b>${fmtN(a.users)}</b><small>${t('accounts')}</small></div><div><b>${fmtN(a.d1)}</b><small>${t('signed in today')}</small></div>
      <div><b>${fmtN(a.d7)}</b><small>${t('this week')}</small></div><div><b>${fmtN(a.d30)}</b><small>${t('this month')}</small></div></div>
    ${split(a.roles, k => role[k] || k)}
    <h3>${t('Last sign-ins')}</h3><ul class="mon-list">${a.recent.map(u => `<li><span><a href="#/member/${esc(u.id)}">${esc(u.name)}</a> <small class="muted">${esc(role[u.role] || u.role)}</small></span><small class="muted">${since(u.at)}</small></li>`).join('')}</ul>
    <p class="mon-note">${t('The Free plan allows {n} monthly active users.', { n: fmtN(LIMITS.users) })}</p>`);
}

function chat(m) {
  const c = m.chat;
  if (!c || c.error) return card('chat', 'chat', t('Chat'), failed(c));
  const kind = { gym: t('Gym room'), battle: t('Battle channels'), direct: t('Direct'), group: t('Groups') };
  const lim = c.limits || {}, p = pct(c.live_bytes, (lim.live_limit_mb || 40) * MB);
  return card('chat', 'chat', t('Chat'), `<div class="mon-stats">
      <div><b>${fmtN(c.messages)}</b><small>${t('messages')}</small></div><div><b>${fmtN(c.pictures)}</b><small>${t('pictures')}</small></div>
      <div><b>${fmtN(c.reactions)}</b><small>${t('reactions')}</small></div><div><b>${fmtN(c.archived)}</b><small>${t('archived')}</small></div></div>
    <h3>${t('Conversations')}</h3>${split(c.kinds, k => kind[k] || k)}
    <h3>${t('Messages in use')}</h3><div class="mon-big sm"><b>${bytes(c.live_bytes)}</b><span class="muted">/ ${lim.live_limit_mb ?? '?'} MB</span>${meter(p)}</div>
    ${kv([[t('Archive (compressed)'), `${bytes(c.archive_bytes)} / ${lim.archive_limit_mb ?? '?'} MB`], [t('Last archive run'), c.last_run ? since(c.last_run) : '—']])}`);
}

function gym(m) {
  const g = m.gym;
  if (!g || g.error) return card('gym', 'gym', t('Gym data'), failed(g));
  return card('gym', 'gym', t('Gym data'), kv([[t('Running season'), esc(g.running || '—')], [t('Seasons'), fmtN(g.seasons)],
    [t('Pair catalog'), fmtN(g.catalog)], [t('Pairs owned by members'), fmtN(g.pairs)], [t('Runs logged'), fmtN(g.runs)],
    [t('Last run logged'), g.last_run ? since(g.last_run) : '—'], [t('Newest season made'), g.last_season_sync ? since(g.last_season_sync) : '—']]));
}

function errorsCard(m) {
  const list = [
    ...(m.cron?.errors || []).map(e => ({ at: e.at, src: `cron · ${e.name || '?'}`, msg: `${e.status}: ${e.message || ''}` })),
    ...(m.net?.errors || []).map(e => ({ at: e.at, src: `pg_net · ${e.code ?? (e.timed_out ? 'timeout' : 'error')}`, msg: e.message || '' })),
    ...errors.map(e => ({ at: e.at, src: `${t('browser')} · ${e.kind}`, msg: `${e.message}${e.where ? ` (${e.where})` : ''}` })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 25);
  return card('errors', 'alert', t('Recent errors'), list.length ? `<ul class="mon-errs">${list.map(e => `<li><small class="muted nowrap">${fmtDT(e.at)}</small><span class="badge bad">${esc(e.src)}</span><code>${esc(e.msg)}</code></li>`).join('')}</ul>`
    : `<p class="mon-clear">${ico('check')} ${t('No errors: background jobs, calls to the functions and this browser are all clean.')}</p>`, true,
    errors.length ? `<button class="btn sm" data-mon-clear>${t('Clear this browser’s')}</button>` : '');
}
document.addEventListener('click', e => {
  if (!e.target.closest('[data-mon-clear]')) return;
  errors.length = 0;
  try { sessionStorage.removeItem(ERRS); } catch { /* private mode */ }
  dispatchEvent(new Event('dev:repaint'));   // this browser's errors only: the database's come again on the next refresh
});

function deviceCard(d) {
  const v = d.dev, l = v.load;
  const PUSH = { on: t('on'), off: t('off'), blocked: t('blocked'), install: t('install the app first'), unsupported: t('not supported'), unavailable: t('not available') };
  return card('device', 'cpu', t('This browser'), `${kv([[t('Online'), v.online ? `${dot('ok')} ${t('yes')}` : `${dot('bad')} ${t('no')}`],
      [t('Installed app'), v.standalone ? t('yes') : t('no')], [t('Service worker'), esc(v.sw)], [t('Notifications'), `${esc(PUSH[v.push] || v.push)} <small class="muted">(${esc(v.notif)})</small>`],
      [t('Network'), esc(v.net)], [t('Language · time zone'), `${esc(v.lang)} · ${esc(v.tz)}`], [t('Screen · window'), `${esc(v.screen)} · ${esc(v.view)}`],
      [t('CPU · memory'), `${esc(v.cpu)} ${t('cores')} · ${esc(v.mem)}`], [t('JavaScript memory'), esc(v.heap)], [t('Site storage'), esc(v.storage)],
      l && [t('Page load'), `${t('first byte {a}', { a: ms(l.ttfb) })} · ${t('ready {a}', { a: ms(l.dcl) })} · ${t('loaded {a}', { a: ms(l.load) })}`],
      [t('Files loaded'), `${fmtN(v.files)} · ${bytes(v.transfer + (l?.transfer || 0))}`],
      [t('Supabase project'), CFG.supabaseUrl ? `<code>${esc(new URL(CFG.supabaseUrl).host.split('.')[0])}</code>` : t('demo')]])}
    <p class="mon-note mono">${esc(v.ua)}</p>`);
}
