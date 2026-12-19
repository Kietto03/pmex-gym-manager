// ─── The app on the Home Screen, and notifications on this device ───
// Installing: Chrome, Edge and Android hand over their own offer (beforeinstallprompt), kept here and used by every
// "Install" button; elsewhere (iPhone and iPad, Firefox) the buttons show the steps instead. Notifications (Web Push):
// this device's subscription is kept by the database for the member signed in (push_devices, with the
// conversations muted here and whether the Gym Battle reminders are wanted), and the push-send function sends them
// (supabase/migrations/20261202000000_push.sql). On iPhone and iPad they only work in the app on the Home Screen.
import { t, getLang } from './i18n.js';
import { ico } from './icons.js';
import { showSheet } from './dialog.js';
import { esc, toast, api, S } from './core.js';
import { isDemo } from './api.js';

const CFG = window.GYM_CONFIG || {};
const pref = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const setPref = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

// Whoever shows these rows paints them again when something changes (the browser's offer arrived, a switch)
const watchers = new Set();
export const onAppChange = f => { watchers.add(f); };
const changed = () => watchers.forEach(f => { try { f(); } catch { /* a page that is gone */ } });

// ─── Installing ───
let offer = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e; changed(); });
addEventListener('appinstalled', () => { offer = null; changed(); });
export const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = () => /Android/.test(navigator.userAgent);
const phone = () => isIOS() || isAndroid();
// Worth a button: not installed yet, and the browser can (its offer) or a phone can by its menu
export const installable = () => !installed() && (!!offer || phone());
export async function install() {
  if (offer) {
    const o = offer;
    o.prompt();
    const r = await o.userChoice.catch(() => null);
    if (r?.outcome === 'accepted') offer = null;
    changed();
    return;
  }
  const share = `<span class="push-share">${ico('share')}</span>`;
  const steps = isIOS()
    ? [t('Open this page in Safari.'), t('Tap {i} Share in the bar.', { i: share }), t('Choose “Add to Home Screen”, then “Add”.'), t('Open Gym Chat from your Home Screen and turn on notifications.')]
    : [t('Open the browser’s menu (⋮).'), t('Choose “Install app” or “Add to Home screen”.'), t('Open Gym Chat from your Home Screen and turn on notifications.')];
  await showSheet(t('Install the app'), `<p class="muted">${t('The gym on your Home Screen opens like any other app, and can notify you of new messages.')}</p>
    <ol class="push-steps">${steps.map(s => `<li>${s}</li>`).join('')}</ol>`);
}

// ─── Notifications ───
const KEY = 'gym-push', BATTLES = 'gym-push-battles';
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const battlesOn = () => pref(BATTLES, 'on') !== 'off';
// 'unavailable' (demo, no key), 'install' (iPhone: only in the app), 'unsupported', 'blocked', 'on', 'off'
export function pushState() {
  if (isDemo || !CFG.vapidPublicKey) return 'unavailable';
  if (!supported()) return isIOS() && !installed() ? 'install' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return pref(KEY, 'off') === 'on' && Notification.permission === 'granted' ? 'on' : 'off';
}

// The service worker: registered on every start, so a tap on a notification finds the app
let regP = null;
export function registerWorker() {
  if (!('serviceWorker' in navigator) || isDemo) return Promise.resolve(null);
  regP ??= navigator.serviceWorker.register('sw.js').catch(() => null);
  return regP;
}
// A tap on a notification while the app is open: go there
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => {
  const u = e.data?.open;
  if (!u) return;
  const url = new URL(u, location.href), page = p => p.replace(/index\.html$/, '');
  if (url.origin === location.origin && page(url.pathname) === page(location.pathname)) { if (location.hash !== url.hash) location.hash = url.hash; }
  else location.href = url.href;
});
// The notifications of a conversation go once it is read here
export async function clearNotes(tag) {
  const reg = await regP;
  try { (await reg?.getNotifications({ tag }))?.forEach(n => n.close()); } catch { /* not supported */ }
}

const muted = () => { try { return JSON.parse(localStorage.getItem('gym-chat-muted') || '[]'); } catch { return []; } };
const key = () => {
  const s = CFG.vapidPublicKey.replace(/-/g, '+').replace(/_/g, '/'), b = atob(s + '='.repeat((4 - s.length % 4) % 4));
  return Uint8Array.from(b, c => c.charCodeAt(0));
};
async function subscription(make) {
  const reg = await registerWorker();
  if (!reg) throw new Error('This browser cannot show notifications.');
  await navigator.serviceWorker.ready;
  return (await reg.pushManager.getSubscription()) || (make ? reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key() }) : null);
}
async function save(sub) {
  const j = sub.toJSON();
  await api.pushSubscribe({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, lang: getLang(), muted: muted(), battles: battlesOn() });
}
export async function pushOn() {
  if (pushState() === 'install') return install();
  if (Notification.permission !== 'granted' && await Notification.requestPermission() !== 'granted') {
    toast(Notification.permission === 'denied' ? t('Notifications are blocked for this site. Allow them in the browser’s site settings.') : t('Notifications stay off.'), true);
    changed();
    return;
  }
  try {
    await save(await subscription(true));
    setPref(KEY, 'on');
    toast(t('Notifications are on for this device.'));
  } catch (e) { console.warn('push:', e); toast(t('Notifications could not be turned on: {e}', { e: t(e?.message || String(e)) }), true); }
  changed();
}
// Off on this device; on signing out too, so the next member on it is not told the last one's messages
export async function pushOff({ quiet = false } = {}) {
  setPref(KEY, 'off');
  try {
    const sub = supported() ? await subscription(false) : null;
    if (sub) { await api.pushUnsubscribe(sub.endpoint).catch(() => {}); await sub.unsubscribe(); }
  } catch { /* nothing to undo */ }
  if (!quiet) toast(t('Notifications are off for this device.'));
  changed();
}
// After signing in, a change of language, muting a conversation or the reminders switch: the database keeps up
let syncTimer = null;
export function pushSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    if (pushState() !== 'on' || !S.me) return;
    try { await save(await subscription(true)); } catch (e) { console.warn('push sync:', e); }
  }, 400);
}
export function setBattles(on) { setPref(BATTLES, on ? 'on' : 'off'); pushSync(); }

// ─── The rows for a settings page (the chat's and the gym's): installing, notifications, the reminders ───
export function appRows() {
  const st = pushState();
  const hint = { on: t('New messages and @mentions, even with the app closed.'), off: t('New messages and @mentions, even with the app closed.'),
    install: t('On iPhone and iPad, install the app first: notifications only work in the app on the Home Screen.'),
    blocked: t('Notifications are blocked for this site. Allow them in the browser’s site settings.'),
    unsupported: t('This browser cannot show notifications.'), unavailable: isDemo ? t('Not in the demo.') : t('Not set up for this gym yet.') }[st];
  const installRow = installed() ? `<div class="chat-set-row"><span><b>${t('Installed')}</b><small class="muted">${t('You are using the app.')}</small></span>${ico('check')}</div>`
    : `<div class="chat-set-row"><span><b>${t('Install the app')}</b><small class="muted">${t('On your Home Screen, it opens like any other app.')}</small></span>
      <button type="button" class="btn sm" data-push-install>${ico('download')} ${t('Install')}</button></div>`;
  const notify = st === 'install' ? `<div class="chat-set-row"><span><b>${t('Notifications on this device')}</b><small class="muted">${hint}</small></span></div>`
    : `<label class="chat-set-row"><span><b>${t('Notifications on this device')}</b><small class="muted">${hint}</small></span>
      <input type="checkbox" class="switch" data-push-toggle ${st === 'on' ? 'checked' : ''} ${['on', 'off'].includes(st) ? '' : 'disabled'}></label>`;
  const battles = st === 'on' ? `<label class="chat-set-row"><span><b>${t('Gym Battle reminders')}</b><small class="muted">${t('When a battle starts, and when one day and three hours are left.')}</small></span>
      <input type="checkbox" class="switch" data-push-battles ${battlesOn() ? 'checked' : ''}></label>` : '';
  return `${installRow}${notify}${battles}`;
}

// A card at the top of the chat list while this device has no notifications, until dismissed (for two weeks)
const NAG = 'gym-push-nag';
export function nagHtml() {
  const st = pushState();
  if (!['off', 'install'].includes(st) || Date.now() < +pref(NAG, 0)) return '';
  const inst = st === 'install';
  return `<div class="push-nag">${ico('bell')}<span><b>${inst ? t('Install the app to get notifications') : t('Get notified of new messages')}</b>
    <small class="muted">${inst ? t('On iPhone and iPad, notifications only work in the app on the Home Screen.') : t('Even with the app closed, and for Gym Battle reminders.')}</small></span>
    <span class="push-nag-do"><button type="button" class="btn sm primary" ${inst ? 'data-push-install' : 'data-push-on'}>${inst ? t('Install') : t('Turn on')}</button>
    <button type="button" class="icon-btn" data-push-nag-x title="${esc(t('Not now'))}" aria-label="${esc(t('Not now'))}">${ico('x')}</button></span></div>`;
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-push-install],[data-push-on],[data-push-nag-x]');
  if (!el) return;
  if (el.matches('[data-push-install]')) install();
  else if (el.matches('[data-push-on]')) pushOn();
  else { setPref(NAG, String(Date.now() + 14 * 86400e3)); changed(); }
});
document.addEventListener('change', e => {
  if (e.target.matches('[data-push-toggle]')) (e.target.checked ? pushOn() : pushOff());
  else if (e.target.matches('[data-push-battles]')) setBattles(e.target.checked);
});
