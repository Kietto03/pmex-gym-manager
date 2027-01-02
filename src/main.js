/* ═══════════════════════════════════════════════════════════════
   PMEX Gym Manager — UI (vanilla JS, hash router)
   Pages: sign-in · overview · log · plan · members · member/<id>/<tab> · account · admin
   ═══════════════════════════════════════════════════════════════ */
import { createApi, isDemo } from './api.js';
import { ico } from './icons.js';
import { STYLES, ACCENTS, GB_SCREENS, MODES, getAppearance, applyAppearance } from './appearance.js';
import { MASCOTS, MASCOT_STYLES, PIXEL_STYLES, mascotHead, mountCompanion } from './mascot.js?v=20261224-frame';
import { t, getLang, setLang, LANGS, locale } from './i18n.js';
import { ask, askText, showText, showSheet } from './dialog.js';
import { TOWER_TOP, circuitAt, circuitGuide, roundShort, seasonState, pointsIn, validateRun, readiness, pairWeight, levelLabel, suggestTeam, normalHits } from './rules.js';
import { project as projectGems, serverToday, monthEnd, addDays } from './gems.js';
import { indexGrid, whyNot, canRemove, validate, totals, levelNeeded, otherReqs, gridHash, hexXY, COLORS } from './grid.js';
import { browserTz, allTimezones, validTz, toLocalInput, fromLocalInput, clockIn } from './time.js';
import { loadCatalog, loadGyms, PAIRS, loadPairDetail, loadPairMap, loadUpcoming, dexIdOf, pairById, pairName, pairImage, TYPES, TYPE_COLORS, typeIcon, roleIcon, roleKey,
  PLACEHOLDER, catalogRows, catalogVersion, GYMS, GYMS_META, gymsToCreate, leaderRule, leaderFocus, leaderImage, POMA, DEX, loadTags, wtzScore, rebuffs, pairByTrackerKey } from './catalog.js';
import { byAcquisition, acqLabel } from './acquisition.js';
import { squadsOf, runKind } from './squads.js';
import { SHEET_SLOTS, fixedIds, rankForSlot, autoFill, suggestFacilitator } from './sheet.js';
import { parseTrackerBackup, trackerRows } from './tracker.js';

// Shared helpers and state live in core.js
import { $, esc, fmtN, fmtK, viewTz, fmtDT, fmtD, fmtLeft, img, pairIcon, ownIcon, typeTag, roleTag, rankName, rankTag, debounce, tc, toast, act, S, meP, isStaff, isAdmin, profile, nameOf, season, owned, ownedPair, putPair, dropPair, towerFloor, frozen, canEdit, leaderImg, leaderOf, avatarPair, av, loadAll, loadSeason, state, api, lockCtx, setApi, setLock, hooks } from './core.js';
import { renderInfo } from './pages/info.js';
import { renderResources } from './pages/resources.js';
import { renderStrategies } from './pages/strategies.js';
import { renderArticles, afterArticles } from './pages/articles.js';
import { renderLodge } from './pages/lodge.js';
import { renderGrid, renderSharedGrid } from './pages/gridpage.js';
import { shareImage } from './imageshare.js';
import { trainerArt } from './art.js';
import { particles } from './particles.js';
import { renderGems } from './pages/gemspage.js';
import { freeTab, freeMembers, planFree, forgetDraft } from './pages/free.js';
import { dataFreshness, freshnessIssues } from './pages/freshness.js';
import { keepLive } from './live.js';
import { registerWorker, pushSync, pushOff, appRows, installable, onAppChange } from './push.js';
// ─── Chrome (header) ────────────────────────────────────────
// The menu: pages grouped by what they are for. The top row picks a group, the row under it lists that group's pages.
const NAV_GROUPS = [
  { id: 'gvg', label: 'Gym Battle', icon: 'swords', pages: [['', 'Overview', 'home'], ['log', 'Log a run', 'swords'], ['plan', 'Plan', 'plan'], ['info', 'Battle info', 'flag']] },
  { id: 'pairs', label: 'Sync Pairs', icon: 'roster', pages: [['grid', 'Sync Grid', 'bolt'], ['roster', 'Roster by type', 'roster']] },
  { id: 'resources', label: 'Battle resources', icon: 'trophy', pages: [['strategies', 'Strategies', 'trophy'], ['articles', 'Articles', 'note'], ['resources', 'Resources', 'globe']] },
  { id: 'info', label: 'Game info', icon: 'star', pages: [['gems', 'Free Gems', 'ticket'], ['lodge', 'Trainer Lodge', 'star']] },
  // The members of the gym, social-media style: their profiles, and the chat (which opens as an app of its own)
  { id: 'members', label: 'Members', icon: 'users', pages: [['members', 'Members', 'users'], ['chat', 'Chat', 'chat']] },
  { id: 'admin', label: 'Admin', icon: 'shield', staff: true, pages: [['admin', 'Admin', 'shield']] },
];
const groupOf = page => NAV_GROUPS.find(g => g.pages.some(([k]) => k === (page === 'member' || page === 'battle' ? (page === 'member' ? 'members' : 'chat') : page)));
const lastInGroup = id => { try { return sessionStorage.getItem(`gym-nav-${id}`); } catch { return null; } };
// When the game adds sync pairs, the tracker lists them before the database does. The first mod or admin to open the app
// copies the missing ones in, so members can add them without anyone pressing a button (once per visit).
// Gym Battles are the game's: the database makes each season from the datamine by itself (every hour). When the app
// sees a Gym Battle that has no season yet, it asks the database to catch up at once (any signed-in member can: it only
// reads the game's data), so the overview counts down to it without waiting for the hour.
let seasonsChecked = false;
async function syncSeasons() {
  if (seasonsChecked || !S.me) return;
  seasonsChecked = true;
  if (!gymsToCreate(GYMS(), S.seasons).length) return;
  try {
    if (!await api.syncSeasons()) return;
    await loadAll();
    S.sid = S.seasons.find(x => x.is_active)?.id ?? S.sid;
    await loadSeason();
    route();
  } catch { /* the hourly run makes it */ }
}
let catalogChecked = false;
async function autoCatalog() {
  if (catalogChecked || !isStaff() || isDemo) return;
  catalogChecked = true;
  try {
    // by id, not by count: the database also keeps ids the tracker no longer gives, so a count can hide new pairs
    const have = new Set(await api.catalogIds()), rows = catalogRows(), fresh = rows.filter(r => !have.has(r.id)).length;
    if (fresh) { await api.syncCatalog(rows); toast(t('{n} new sync pairs were added to the database.', { n: fresh })); }
  } catch { /* a member's account has no right to; the Admin page still has the button */ }
}
// A part of the header is written only when it changes: redrawing a page never flashes the avatar or restarts the mascot
const setHTML = (el, html) => { if (el && el._html !== html) { el.innerHTML = html; el._html = html; } };
function renderHeader(active) {
  const grp = groupOf(active), groups = NAV_GROUPS.filter(g => !g.staff || isStaff());
  // the menu remembers the last page of each group, but never the chat: the Members tab always lands on the members
  if (grp && !['chat', 'battle', 'member'].includes(active)) { try { sessionStorage.setItem(`gym-nav-${grp.id}`, active); } catch { /* private mode */ } }
  setHTML($('#nav'), S.me ? groups.map(g => {
    const target = g.pages.some(([k]) => k === lastInGroup(g.id)) ? lastInGroup(g.id) : g.pages[0][0];
    const unread = g.id === 'members' && S.chatUnread ? `<b class="nb">${S.chatUnread > 99 ? '99+' : S.chatUnread}</b>` : '';
    return `<a href="#/${target}" class="grp ${grp === g ? 'on' : ''}" data-grp="${g.id}" title="${esc(t(g.label))}">${ico(g.icon)}<span>${t(g.label)}</span>${unread}</a>`;
  }).join('') : '');
  // A group with one page (Chat, Admin) still shows its tab: the row keeps its place either way, so it is never an empty band
  setHTML($('#subnav'), S.me && grp ? grp.pages.map(([k, label, icon]) => { const n = k === 'chat' ? S.chatUnread : 0; return `<a href="#/${k}" class="${k === (active === 'member' ? 'members' : active) ? 'on' : ''} ${k === 'chat' ? 'sub-chat' : ''}">${ico(icon)}<span>${t(label)}</span>${n ? `<b class="nb">${n > 99 ? '99+' : n}</b>` : ''}${k === 'chat' ? ico('popout') : ''}</a>`; }).join('') : '');
  $('#subnav').hidden = !$('#subnav')._html;
  setHTML($('#userbox'), S.me ? `<a href="#/member/${S.me}" class="user" aria-label="${esc(nameOf(meP()))}">${av(S.me)}<span>${esc(nameOf(meP()))}</span> ${rankTag(meP().role)}</a>` : '');
  // The chat's own door, like Messenger beside Facebook: a bright button with the unread count, on every page
  const cl = $('#chat-link');
  if (cl) {
    cl.hidden = !S.me;
    setHTML(cl, `${ico('chat')}<span>${t('Chat')}</span>${S.chatUnread ? `<b class="nb">${S.chatUnread > 99 ? '99+' : S.chatUnread}</b>` : ''}`);
    cl.title = cl.ariaLabel = S.chatUnread ? t('Chat · {n} unread', { n: S.chatUnread }) : t('Chat');
    cl.classList.toggle('has-new', !!S.chatUnread);
  }
  // Install the app: in the header while it is not installed and the browser (or the phone's menu) can
  const il = $('#install-link');
  if (il) { il.hidden = !S.me || !installable(); setHTML(il, ico('download')); il.title = il.ariaLabel = t('Install the app'); }
  // the unread count on the app's icon, where the system shows one
  try { if (S.chatUnread) navigator.setAppBadge?.(S.chatUnread).catch(() => {}); else navigator.clearAppBadge?.().catch(() => {}); } catch { /* not supported */ }
  setHTML($('#settings-link'), ico('gear'));
  $('#settings-link').classList.toggle('on', active === 'settings');
  $('#settings-link').title = t('Settings');
  const gym = (window.GYM_CONFIG || {}).gymName || 'Gym Manager';
  $('#brand-name').textContent = gym;
  document.title = `${S.chatUnread ? `(${S.chatUnread > 99 ? '99+' : S.chatUnread}) ` : ''}${gym} · Gym Manager`;
  $('#demo-flag').hidden = !isDemo;
  $('#demo-flag').textContent = t('Demo');
  $('#dex-link').href = DEX;
  const { mascotStyle } = getAppearance();
  setHTML($('#brand-mascot'), mascotHead(mascotId(), mascotStyle, 'brand'));
  fitHeader();
}
// On a computer the brand, the menu and the profile share one row only when they fit (it depends on the window and on
// the language): when they do not, the menu takes a row of its own, as on a tablet, instead of pushing the profile
// down alone. Measured, so it holds for any width and any language.
function fitHeader() {
  const bar = $('.topbar'), nav = $('#nav'), brand = $('.topbar .brand'), right = $('.topbar .top-right');
  if (!bar || !nav || !brand || !right) return;
  if (innerWidth <= 1100 || !nav.children.length) { bar.classList.remove('stack'); return; }
  bar.classList.remove('stack');   // measured in the one-row layout, then set at once: nothing is painted in between
  const cs = getComputedStyle(bar), ns = getComputedStyle(nav), gap = parseFloat(cs.columnGap) || 0;
  const avail = bar.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const items = [...nav.children].reduce((w, a) => w + a.getBoundingClientRect().width, 0) + (nav.children.length - 1) * (parseFloat(ns.columnGap) || 0)
    + parseFloat(ns.paddingLeft) + parseFloat(ns.paddingRight) + parseFloat(ns.borderLeftWidth) * 2;
  bar.classList.toggle('stack', brand.getBoundingClientRect().width + items + right.getBoundingClientRect().width + gap * 2 + 2 > avail);
}
addEventListener('resize', debounce(fitHeader, 60));

// ─── Companion mascot: what it says when poked ───
let companion = null;
// the chosen character, also where one is drawn although the companion is off (the brand, the sign-in page, the previews)
const mascotId = () => { const { mascot } = getAppearance(); return MASCOTS.some(m => m.id === mascot) ? mascot : 'kai'; };
const showMascot = () => { const a = getAppearance(); companion?.set(a.mascot === 'off' ? null : mascotId(), a.mascotStyle); };
function mascotTips() {
  if (!S.me) return [t('Sign in with the account your gym admin gave you.')];
  const tips = [];
  const s = season(), st = state();
  if (s && st) {
    const left = st.granted - (st.perMember[S.me]?.tickets || 0);
    if (st.phase === 'battle' && !st.banned.has(S.me)) tips.push(left > 0 ? t('You still have {n} tickets to spend in {s}.', { n: left, s: s.name }) : t('All the tickets handed out so far are spent — nice work!'));
    const cur = st.active && circuitAt(s, st.active);
    if (cur) tips.push(t('Open round: {r}. Each Gym Leader needs {n} points.', { r: cur.label, n: fmtK(cur.pts) }));
    const mine = S.asg.filter(a => a.user_id === S.me).map(a => a.leader);
    if (mine.length) tips.push(t('You are down for {l} — your planned team fills in when you log a run.', { l: mine.join(', ') }));
  }
  const ty = defaultRosterType(), cells = sheetCells(S.me, ty);
  const empty = SHEET_SLOTS.filter(x => !x.fixed && !(x.k in cells)).length;
  if (empty) tips.push(t('Your {t} roster sheet still has {n} empty cells.', { t: t(ty), n: empty }));
  return tips;
}
function greet() {
  try { if (sessionStorage.getItem('gym-greeted') === S.me) return; sessionStorage.setItem('gym-greeted', S.me); } catch { /* private mode */ }
  const tips = mascotTips();
  companion?.greet(`${t('Hi {n}!', { n: nameOf(meP()) })} ${tips[0] || ''}`.trim());
}
const langSelect = () => `<select id="lang" class="lang" aria-label="${t('Language')}">${LANGS.map(([k, l]) => `<option value="${k}" ${k === getLang() ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
document.addEventListener('change', e => {
  if (e.target.id !== 'lang') return;
  setLang(e.target.value);
  pushSync();   // notifications in the new language
  route();
});

// ─── Router ─────────────────────────────────────────────────
const view = $('#view');
const routes = { '': renderOverview, log: renderLog, plan: renderPlan, info: renderInfo, resources: renderResources, strategies: renderStrategies, articles: renderArticles, lodge: renderLodge, grid: renderGrid, gems: renderGems, roster: renderRoster, members: renderMembers, member: renderMember,
  settings: renderSettings, account: renderSettings, admin: renderAdmin, g: renderSharedGrid, chat: renderChatPage, battle: renderBattlePage };
const after = { articles: afterArticles };
// The chat is loaded on demand: the rest of the app never waits for it, and if it fails only the chat page says so
let chatMod = null;
const loadChat = () => (chatMod ? Promise.resolve(chatMod) : import('./pages/chat.js').then(m => (chatMod = m)));
function renderChatPage(cid) { return chatMod ? chatMod.renderChat(cid) : `<p class="muted">${t('Loading…')}</p>`; }
function renderBattlePage(cid) { return chatMod ? chatMod.renderBattle(cid) : `<p class="muted">${t('Loading…')}</p>`; }
after.chat = after.battle = async (...args) => {
  const first = !chatMod;
  try { await loadChat(); chatMod.setGymHome(CHAT_ENTRY ? gymPage('#/') : '#/', CHAT_ENTRY); } catch { view.innerHTML = `<div class="empty card"><h1>${t('Chat')}</h1><p class="muted">${t('The chat could not be reached. Try again later.')}</p></div>`; return; }
  const was = chatMod.isStarted();
  await chatMod.startChat();
  // The page was drawn before the chat was ready: draw it again once (never in a loop when the chat stays unreachable)
  if (!view.querySelector('#chat')) { if ((first || (!was && chatMod.isStarted())) && /^#\/(chat|battle)/.test(location.hash)) route(); return; }
  chatMod.afterChat(...args);
};
// Signed in: the chat, and this device's notifications kept up to date (src/push.js)
const startChat = () => { if (!S.me) return; startRunsLive(); loadChat().then(m => m.startChat()).catch(() => {}); registerWorker().then(() => pushSync()); };
// The install button in the header, and the settings page, follow the browser's offer and the switches
onAppChange(() => { const b = $('#install-link'); if (b) b.hidden = !S.me || !installable(); const ps = $('.push-set'); if (ps) setHTML(ps, `<h2 class="title">${ico('bell')} ${t('App and notifications')}</h2>${appRows()}`); });
function renderNotFound() {
  return `<div class="empty card"><h1>${t('Page not found')}</h1><p class="muted">${t('This address does not lead anywhere. It may be an old link.')}</p>
    <p><a class="btn primary" href="#/">${t('Back to the overview')}</a></p></div>`;
}

// chat.html opens the same app as a chat of its own (installable apart, like Messenger beside Facebook): it loads only
// what the chat needs, starts on the chat, and its "back to the gym" leaves for the gym app's page.
const CHAT_ENTRY = document.documentElement.dataset.entry === 'chat';
const gymPage = hash => `index.html${location.search}${hash}`;
function route() {
  if (!S.me && !/^#\/g\/[0-9a-f-]{36}/i.test(location.hash)) { renderHeader(''); renderLogin(); steppedIn = lineupPage(); return; }   // a grid shared with anyone who has the link opens without signing in
  const [, name = '', ...args] = location.hash.replace(/^#/, '').split('/').map(decodeURIComponent);
  const fn = Object.hasOwn(routes, name) ? routes[name] : name === 'login' ? renderOverview : renderNotFound;
  renderHeader(name === 'account' ? 'settings' : name);   // a profile, yours or not, is in Members
  const chatty = name === 'chat' || name === 'battle';
  if (CHAT_ENTRY && !chatty && S.me && name !== 'login') { location.href = gymPage(location.hash); return; }
  document.body.classList.toggle('on-chat', chatty);
  document.body.classList.toggle('chat-app', chatty);
  document.body.dataset.page = name || 'home';   // full screen, no menus: see styles.css "Chat as an app"
  if (!chatty) chatMod?.leaveChat();
  view.innerHTML = fn(...args);
  steppedIn = lineupPage();
  view.classList.remove('rise'); void view.offsetWidth; view.classList.add('rise');
  after[name]?.(...args);
}
// A new page opens at its top (a filter or a tab redrawn on the same page keeps where you were)
let lastPage = location.hash.split('/').slice(0, 3).join('/');
addEventListener('hashchange', () => {
  const page = location.hash.split('/').slice(0, 3).join('/');
  if (page !== lastPage) scrollTo({ top: 0, behavior: 'instant' });
  lastPage = page;
  route();
});
// Every form control gets an accessible name: its placeholder, title or, for a drop-down, its first option
function labelControls() {
  view.querySelectorAll('input:not([type=hidden]), select, textarea').forEach(e => {
    if (e.hasAttribute('aria-label') || e.hasAttribute('aria-labelledby') || e.closest('label') || (e.id && document.querySelector(`label[for="${e.id}"]`))) return;
    const name = e.placeholder || e.title || (e.tagName === 'SELECT' && e.options[0]?.text);
    if (name) e.setAttribute('aria-label', name.trim());
  });
}
new MutationObserver(() => requestAnimationFrame(labelControls)).observe(view, { childList: true, subtree: true });
{ // phones and tablets: the top bar slides away while reading down the page and comes back when scrolling up.
  // It turns only after 24px in the other direction (a slow scroll or a shaky thumb never makes it flicker), the bounce
  // past either end of the page is ignored, and a page that grows or shrinks under the reader (a redraw) moves nothing.
  let anchor = scrollY, away = false, lifted = false, tall = 0, queued = false;
  const update = () => {
    queued = false;
    const bar = document.querySelector('.topbar'); if (!bar) return;
    const root = document.documentElement, max = Math.max(0, root.scrollHeight - innerHeight), y = Math.min(Math.max(scrollY, 0), max);
    if (root.scrollHeight !== tall) { tall = root.scrollHeight; anchor = y; }
    else if (away ? y > anchor : y < anchor) anchor = y;
    else if (Math.abs(y - anchor) > 24) { away = y > anchor; anchor = y; }
    if (y < 120) away = false;
    if (bar.classList.contains('away') !== away) { if (away) bar.style.setProperty('--bar-h', `${bar.offsetHeight}px`); bar.classList.toggle('away', away); }
    if (lifted !== y > 6) bar.classList.toggle('lifted', (lifted = y > 6));
  };
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
}
hooks.route = route;

// The road through the circuits: what each round is worth, the running total towards the season's target, and the rules of every Gym Leader in each round
function circuitGuideSection(s, st) {
  const g = circuitGuide(s);
  if (!g.rows.length) return '';
  const rules = !!s.gym_data?.stages?.length, hit = g.rows.find(r => r.reached);
  return `<section class="section" id="circuit-guide"><h2>${t('Circuit guide')} <small>${t('what each round is worth, and its rules')}</small></h2>
    <p class="muted">${hit ? t('To reach {target}: clear every Gym Leader up to {label}, {total} in all.', { target: fmtK(g.target), label: esc(hit.label), total: fmtK(hit.cumulative) }) : g.target ? t('The target of {target} is not reached within the rounds listed.', { target: fmtK(g.target) }) : t('No target score is set for this season.')}</p>
    <div class="card scroll"><table class="table cg"><thead><tr><th>${t('Round')}</th><th class="num">${t('Per leader')}</th><th class="num">${t('Round total')}</th><th class="num">${t('Running total')}</th>${rules ? s.leaders.map(l => `<th class="lh" style="--tc:${tc(l.type)}">${leaderImg(s, l.name)}<b>${esc(l.name)}</b></th>`).join('') : ''}</tr></thead>
      <tbody>${g.rows.map(r => `<tr class="${r.n === st.active ? 'active' : ''} ${r.reached ? 'target' : ''} ${st.active && r.n < st.active ? 'past' : ''}">
        <th>${esc(r.label)}${r.n === st.active ? ` <span class="badge good">${t('open')}</span>` : ''}${r.reached ? ` <span class="badge gold">${t('target')}</span>` : ''}</th>
        <td class="num">${fmtK(r.pts)}</td><td class="num">${fmtK(r.total)}</td>
        <td class="num"><div class="cg-run"><span class="cg-bar"><i style="width:${Math.min(100, r.cumulative / (g.target || g.rows.at(-1).cumulative) * 100)}%"></i></span><b>${fmtK(r.cumulative)}</b></div></td>
        ${rules ? s.leaders.map(l => `<td class="cg-g"><span class="gim-row">${gimTags(s, l.name, r.n)}</span></td>`).join('') : ''}</tr>`).join('')}</tbody></table></div></section>`;
}

// A row of pixel Gym Leaders (their moves: styles.css "The Gym Leaders are alive"). They step in when the page is opened,
// not when it is redrawn with new data, and their breathing follows the clock so a redraw does not make them jump.
let steppedIn = '';
const lineupPage = () => `${S.me || ''}${location.hash}`;
const lineup = (items) => `<div class="lineup">${items.map((x, i) => {
  const pace = 3.6 + (i * 7 % 5) * .3, beat = (Date.now() / 1000 + i * .83) % (pace * 3), tag = x.href ? 'a' : 'span', fx = particles(x.type);
  return `
  <${tag} ${x.href ? `href="${x.href}"` : ''} class="stand ${x.done ? 'done' : ''} ${steppedIn === lineupPage() ? '' : 'enter'}" data-type="${esc(x.type || '')}" style="--tc:${tc(x.type)};--i:${i};--pace:${pace.toFixed(2)}s;--beat:-${beat.toFixed(2)}s" title="${esc(x.name)}">
    <span class="ld">${fx.back}<span class="ld-mv">${img(x.src, 'spr', x.name)}</span>${fx.front}</span>${x.label != null ? `<b>${esc(x.name)}</b><small>${x.label}</small>` : ''}</${tag}>`;
}).join('')}</div>`;

// A Gym Battle the datamine has and the gym has not made a season of yet (one still to come or going on): its dates, its
// Gym Leaders with their weaknesses and the rules it brings, until the database has made a season of it.
function comingGyms() {
  const todo = new Set(gymsToCreate(GYMS(), S.seasons));
  return GYMS().map((g, i) => ({ g, i })).filter(({ g }) => todo.has(g));
}
function comingGymCard() {
  return comingGyms().map(({ g }) => {
    const phase = n => g.phases.find(p => p.name === n) || {}, b = phase('Battle'), first = g.stages[0];
    const leaders = (first?.leaders || []).map(l => ({ name: l.name, type: l.type, src: leaderImage(null, l.name),
      label: [...new Set((l.units || []).map(u => u.weakness).filter(Boolean))].map(w => img(typeIcon(w), 'ti', w)).join('') }));
    const rules = [...new Set(g.stages.flatMap(st => st.leaders.flatMap(l => [l.theme, ...(l.rules || [])])).filter(Boolean))];
    const tags = [...new Map(rules.flatMap(gimmickTags).map(x => [x[0], x])).values()];
    const started = Date.parse(`${b.start}Z`) <= Date.now();
    return `<section class="card pad coming-gym" style="--tc:${tc(first?.leaders?.[0]?.type)}">
      <div class="row"><h2>${esc(g.name)}</h2><span class="badge gold">${t('Datamine')}</span><span class="spacer"></span>
        <small class="muted">${t('The season appears by itself from the game data.')}</small></div>
      <p class="muted">${started ? t('Going on now: {a} → {b}.', { a: fmtDT(`${b.start}Z`), b: fmtDT(`${b.end}Z`) }) : t('Battle {a} → {b}, announced from {c}.', { a: fmtDT(`${b.start}Z`), b: fmtDT(`${b.end}Z`), c: fmtDT(`${phase('Announce').start}Z`) })}
        ${phase('Ranking').end ? t('Ranking until {d}.', { d: fmtDT(`${phase('Ranking').end}Z`) }) : ''}</p>
      ${lineup(leaders)}
      ${tags.length ? `<div class="cg-rules">${tags.map(([tag, cls, tip]) => `<span><b class="gim-tag ${cls}">${tag}</b> ${esc(tip)}</span>`).join('')}</div>` : ''}
    </section>`;
  }).join('');
}

// ═══════════════════════════════════════════════════════════════
//  SIGN IN
// ═══════════════════════════════════════════════════════════════
function renderLogin() {
  const g = GYMS().at(-1);
  const leaders = g ? (g.stages[0]?.leaders || []).map(l => ({ name: l.name, type: l.type, src: leaderImage(null, l.name) })) : [];
  view.innerHTML = `
  <div class="login-wrap">
    <section class="banner login-art"><div class="scr">
      <span class="kicker">Pokémon Masters EX</span>
      <h1>${t('Run your gym like a champion.')}</h1>
      <p>${t('Members, sync pairs, Pasio Tower and every Gym Battle run — one place for the whole gym.')}</p></div>
      ${lineup(leaders)}
    </section>
    <div class="login card">
      <img src="${POMA}images/icon_masterex.png" class="login-logo" alt="">
      <div class="login-top"><h2>${esc((window.GYM_CONFIG || {}).gymName || t('Sign in'))}</h2>${langSelect()}</div>
      <p class="kicker" style="margin:-6px 0 0">${t('Sign in')}</p>
      <p class="muted" style="margin:0">${t('Sign in with the account your gym admin gave you.')}</p>
      <form id="login-form" class="form">
        <label>${t('Username')}<input name="username" autocomplete="username" required autofocus></label>
        <label>${t('Password')}<input name="password" type="password" autocomplete="current-password" ${isDemo ? '' : 'required'}></label>
        <button class="btn primary">${t('Sign in')}</button>
        <p class="form-err" id="login-err"></p>
      </form>
      ${isDemo ? `<div class="demo-box">
        <b>${t('Demo mode')}</b> — ${t('sample data in your browser; nothing is saved. Try it as:')}
        <div class="row">${api.demoUsers().map(p => `<button class="btn" data-demo="${p.username}">${esc(p.display_name)} ${rankTag(p.role, true)}</button>`).join('')}</div>
      </div>` : ''}
    </div>
  </div>`;
}
async function signIn(username, password) {
  try {
    await api.signIn(username, password);
    S.me = await api.session();
    await loadAll();
    autoCatalog(); syncSeasons();
    startChat();
    let back = ''; try { back = sessionStorage.getItem('pmex-after-login') || ''; sessionStorage.removeItem('pmex-after-login'); } catch { /* no storage */ }
    if (back) location.hash = back;   // came from a shared link: back to it after signing in
    else if (!location.hash || location.hash === '#/login') location.hash = CHAT_ENTRY ? '#/chat' : '#/';
    route();
    setTimeout(greet, 600);
  } catch (e) { $('#login-err').textContent = e.message; }
}
document.addEventListener('submit', e => {
  if (e.target.id !== 'login-form') return;
  e.preventDefault();
  const f = new FormData(e.target);
  signIn(f.get('username'), f.get('password'));
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-demo]');
  if (b) signIn(b.dataset.demo, 'demo-password');
});

// ═══════════════════════════════════════════════════════════════
//  OVERVIEW
// ═══════════════════════════════════════════════════════════════
function seasonBar() {
  if (S.seasons.length < 2) return '';
  return `<div class="season-bar">${S.seasons.map(s => `
    <button class="pill ${s.id === S.sid ? 'on' : ''}" data-season="${s.id}">${s.is_active ? '<i class="dot"></i>' : ''}${esc(s.name)}</button>`).join('')}</div>`;
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-season]');
  if (!b) return;
  S.sid = +b.dataset.season;
  try { localStorage.setItem('gym-season', S.sid); } catch { /* private mode */ }
  await loadSeason();
  route();
});
function noSeason() {
  return `<div class="empty card">${img(`${POMA}images/icon_masterex.png`, 'pi lg')}<h2>${t('No Gym Battle season yet')}</h2>
    ${isStaff() ? `<a class="btn primary" href="#/admin">${t('Create one in Admin')}</a>` : `<p class="muted">${t('Your admin will create the season.')}</p>`}</div>`;
}
hooks.seasonBar = seasonBar;
hooks.noSeason = noSeason;

// Planned team of one assignment, with the member's current level / EX for each pair
const planTeam = a => (a?.team || []).map(id => {
  const mp = ownedPair(a.user_id, id);
  return { pair_id: id, level: mp?.level || 1, stars: mp?.stars, ex: !!mp?.ex, ex_role: !!mp?.ex_role };
});
const assignment = (uid, leader) => S.asg.find(a => a.user_id === uid && a.leader === leader);

let showAllRounds = false;
// The gimmicks of the open round, one card per Gym Leader: what is cancelled, the boss's focus and its rule in full
function gimmickBoard(s, n, c) {
  return `<section class="section gim-board"><h2>${t('Gimmicks this round')} <small>${esc(c.label)}</small></h2>
    <div class="gim-grid">${s.leaders.map(l => { const rule = leaderRule(s, l.name, n), focus = leaderFocus(s, l.name, n), tags = gimTags(s, l.name, n);
      return `<a class="card gim-card" href="#/log/${encodeURIComponent(l.name)}" style="--tc:${tc(l.type)}">${leaderImg(s, l.name)}<div><b>${esc(l.name)}</b> ${(l.weakness || []).map(w => img(typeIcon(w), 'ti', w)).join('')}
        <div class="gim-row">${tags || `<span class="muted">${t('No special rule')}</span>`}</div>
        ${rule && rule !== 'No rules' ? `<small class="muted">${esc(rule)}</small>` : ''}${focus.length ? `<div class="chips-l">${focus.map(f => `<span class="chip">${esc(f)}</span>`).join('')}</div>` : ''}</div></a>`; }).join('')}</div></section>`;
}
function renderOverview() {
  const s = season();
  if (!s) return seasonBar() + comingGymCard() + noSeason();
  const st = state();
  const cur = st.active ? circuitAt(s, st.active) : null;
  const rows = Math.max(st.active || 0, st.maxRound, 1);
  const firstShown = showAllRounds ? 1 : Math.max(1, (st.active || rows) - 2);
  const board = Object.values(st.perMember).sort((a, b) => b.score - a.score);
  const over = st.phase === 'ended';   // a finished season lists only who played, and has no tickets left to spend
  if (!over) for (const p of S.profiles) if (!st.perMember[p.id]) board.push({ key: p.id, user_id: p.id, name: nameOf(p), score: 0, tickets: 0, runs: 0 });
  const left = over ? [] : S.profiles.filter(p => !st.banned.has(p.id)).map(p => ({ p, left: st.granted - (st.perMember[p.id]?.tickets || 0) }))
    .filter(x => x.left > 0).sort((a, b) => b.left - a.left);
  const phase = { upcoming: t('Starts soon'), battle: t('In progress'), ended: t('Finished') }[st.phase];
  const pct = s.target_score ? Math.min(100, st.combined / s.target_score * 100) : null;
  const now = Date.now();
  const side = st.phase === 'battle' ? [t('Ends in'), fmtLeft(Date.parse(s.battle_end) - now)]
    : st.phase === 'upcoming' ? [t('Starts in'), fmtLeft(Date.parse(s.battle_start) - now)] : [t('Final score'), fmtK(st.combined)];
  const mine = S.asg.filter(a => a.user_id === S.me), myFac = S.fac.filter(f => f.user_id === S.me);
  if (S.res.length && !S.runs.length) return seasonBar() + comingGymCard() + archiveView(s, phase);

  return `${seasonBar()}${comingGymCard()}
  <section class="banner hero"><div class="scr">
    <div>
      <span class="kicker">${t('Gym Battle')}</span>
      <h1>${esc(s.name)}</h1>
      <div class="hero-meta"><span class="phase ${st.phase}">${phase}</span>
        <span>${ico('calendar')}${fmtDT(s.battle_start)} → ${fmtDT(s.battle_end)}</span>
        ${cur ? `<span>${ico('flag')}${t('Open round')}: <b>${esc(cur.label)}</b></span>` : ''}</div>
    </div>
    <div class="hero-side"><small>${side[0]}</small><span class="big">${side[1]}</span></div></div>
    ${lineup(s.leaders.map(l => {
      const v = cur ? pointsIn(st, st.active, l.name) : 0, done = cur && v >= cur.pts;
      return { name: l.name, type: l.type, src: leaderImage(s, l.name), href: `#/log/${encodeURIComponent(l.name)}`, done,
        label: !cur ? '' : `${done ? `${ico('check')} ${t('cleared')}` : t('{n} to go', { n: fmtK(cur.pts - v) })}${s.gym_data?.stages?.length ? `<span class="gim-row">${gimTags(s, l.name, st.active) || ''}</span>` : ''}` };
    }))}
  </section>
  ${cur && s.gym_data?.stages?.length ? gimmickBoard(s, st.active, cur) : ''}

  <div class="kpis">
    <div class="card kpi" style="--kc:var(--gold)"><span class="k-ico">${ico('trophy')}</span><small>${t('Combined score')}</small><b>${fmtN(st.combined)}</b>
      ${pct != null ? `<div class="meter"><i style="width:${pct}%"></i></div><span>${t('{p}% of the {goal} target', { p: pct.toFixed(1), goal: fmtK(s.target_score) })}</span>` : `<span>${t('No target set')}</span>`}</div>
    <div class="card kpi" style="--kc:#e0457b"><span class="k-ico">${ico('flag')}</span><small>${t('Open round')}</small><b>${cur ? esc(roundShort(cur.label)) : st.finished ? t('All cleared') : '—'}</b><span>${cur ? t('{n} points per leader', { n: fmtK(cur.pts) }) : ''}</span></div>
    <div class="card kpi" style="--kc:var(--accent)"><span class="k-ico">${ico('ticket')}</span><small>${t('Tickets per member')}</small><b>${st.granted}<em> / ${s.ticket_cap}</em></b><span>${t('{a} on day 1, +{b} a day', { a: s.tickets_day1, b: s.tickets_daily })}</span></div>
    <div class="card kpi" style="--kc:#16a37a"><span class="k-ico">${ico('gym')}</span><small>${t('Gym tickets used')}</small><b>${st.gymUsed}<em> / ${s.gym_ticket_cap}</em></b><span>${t('{n} runs', { n: S.runs.length })}</span></div>
  </div>

  ${mine.length || myFac.length ? `<section class="section">
    <h2>${t('Your battles')} <small>${t('planned by your admin and mods')}</small></h2>
    <div class="mine">${myFac.map(f => {
      const l = leaderOf(s, f.leader);
      return `<a class="card mb" href="#/plan" data-goto-fac style="--tc:${tc(l.type)}">${leaderImg(s, f.leader)}
        <div><b>${esc(f.leader)}</b> <span class="badge gold">${t('Facilitator')}</span>
          <div class="team">${teamIcons(planTeam(f)) || `<small class="muted">${t('Team not chosen yet')}</small>`}</div>
          <small class="muted">${(f.does || []).map(k => t(DUTIES.find(x => x[0] === k)?.[1] || k)).join(' · ')}</small></div></a>`;
    }).join('')}${mine.map(a => {
      const l = leaderOf(s, a.leader);
      return `<a class="card mb" href="#/log/${encodeURIComponent(a.leader)}" style="--tc:${tc(l.type)}">${leaderImg(s, a.leader)}
        <div><b>${esc(a.leader)}</b> ${(l.weakness || []).map(w => img(typeIcon(w), 'ti', w)).join('')}
          <div class="team">${teamIcons(planTeam(a)) || `<small class="muted">${t('Team not chosen yet')}</small>`}</div>
          ${a.note ? `<small class="muted">${esc(a.note)}</small>` : ''}</div>
        <span class="btn sm">${ico('swords')} ${t('Log')}</span></a>`;
    }).join('')}</div>
  </section>` : ''}

  <section class="section">
    <h2>${t('Progress by Gym Leader')} <small>${t('click a cell to log a run')}</small></h2>
    ${s.gym_data?.stages?.length ? `<p class="gim-legend">${t('Bars along the bottom of a cell mark that round’s rules:')} ${GIM.map(([, tag, cls, tip]) => `<span title="${esc(t(tip))}"><i class="gim-tag ${cls}"></i><b>${tag}</b> ${esc(t(tip))}</span>`).join('')}</p>` : ''}
    <div class="card scroll">
      <table class="progress">
        <thead><tr><th>${t('Round')}</th>${s.leaders.map(l => `<th class="lh" style="--tc:${tc(l.type)}"><div class="head">${leaderImg(s, l.name)}</div><b>${esc(l.name)}</b>
          <span class="weak">${(l.weakness || []).map(w => img(typeIcon(w), 'ti', w)).join('')}</span></th>`).join('')}</tr></thead>
        <tbody>
        ${firstShown > 1 ? `<tr class="folded"><td colspan="${s.leaders.length + 1}"><button class="btn sm ghost" data-all-rounds>${t('{a}–{b} cleared — show all', { a: roundShort(circuitAt(s, 1).label), b: roundShort(circuitAt(s, firstShown - 1).label) })}</button></td></tr>` : ''}
        ${Array.from({ length: rows - firstShown + 1 }, (_, i) => i + firstShown).map(n => {
          const c = circuitAt(s, n);
          if (!c) return '';
          return `<tr class="${n === st.active ? 'active' : ''}"><th>${esc(c.label)}<small>${fmtK(c.pts)}</small></th>
            ${s.leaders.map(l => {
              const v = pointsIn(st, n, l.name), full = v >= c.pts;
              const rules = s.gym_data?.stages?.length ? gimmickTags(leaderRule(s, l.name, n)).map(x => x[0]).join(' + ') : '';
              return `<td><a class="cell ${full ? 'full' : v ? 'part' : ''}" href="#/log/${encodeURIComponent(l.name)}/${n}" title="${esc(l.name)} · ${esc(c.label)}: ${fmtN(v)} / ${fmtN(c.pts)}${rules ? ` · ${rules}` : ''}">
                <i style="width:${Math.min(100, v / c.pts * 100)}%"></i><span>${full ? ico('check') : v ? fmtK(v) : ''}</span>${s.gym_data?.stages?.length ? `<em class="gim-row">${gimTags(s, l.name, n)}</em>` : ''}</a></td>`;
            }).join('')}</tr>`;
        }).join('')}</tbody>
      </table>
    </div>
  </section>

  ${circuitGuideSection(s, st)}

  <div class="cols section">
    <section>
      <h2>${t('Member scores')}</h2>
      <div class="card scroll"><table class="table">
        <thead><tr><th>#</th><th>${t('Member')}</th><th class="num">${t('Score')}</th><th class="num">${t('Tickets')}</th><th class="num">${t('Left')}</th><th class="num">${t('Avg / ticket')}</th><th class="num">${t('Runs')}</th></tr></thead>
        <tbody>${board.map((m, i) => {
          const banned = st.banned.has(m.user_id) || m.excluded, gone = !m.user_id || !profile(m.user_id);
          return `<tr class="${banned ? 'dim' : ''}"><td class="rank r${i + 1}">${i + 1}</td>
            <td>${gone ? `<span class="muted">${esc(m.name)} (${t('has been removed')})</span>` : `<a class="who" href="#/member/${m.user_id}">${av(m.user_id, 'xs')}${esc(m.name)}</a>`}${banned ? ` <span class="badge bad">${t('locked')}</span>` : ''}</td>
            <td class="num"><b>${fmtN(m.score)}</b></td><td class="num">${m.tickets}</td>
            <td class="num">${over || gone || banned ? '—' : Math.max(0, st.granted - m.tickets)}</td>
            <td class="num">${m.tickets ? fmtN(Math.round(m.score / m.tickets)) : '—'}</td><td class="num">${m.runs}</td></tr>`;
        }).join('')}</tbody></table></div>
    </section>
    <section>
      <h2>${over ? t('Tickets used') : t('Tickets left')} <small>${over ? t('{n} of {g}', { n: st.gymUsed, g: s.gym_ticket_cap }) : t('{n} unused', { n: left.reduce((a, x) => a + x.left, 0) })}</small></h2>
      <div class="card chips">${over ? `<p class="muted">${t('This Gym Battle is over. The scores above are the final results.')}</p>` : left.length ? left.map(x => `<a class="pill" href="#/log//${st.active || ''}/${x.p.id}">${esc(nameOf(x.p))} <b>${x.left}</b></a>`).join('') : `<p class="muted">${t('Everyone has used the tickets handed out so far.')}</p>`}</div>
      <h2>${t('Recent runs')}</h2>
      <div class="card list">${S.runs.slice(0, 8).map(runLine).join('') || `<p class="muted">${t('No runs yet.')}</p>`}</div>
    </section>
  </div>`;
}
// A Gym Battle kept in a spreadsheet: final results per player (points, tickets, the team used for each type)
function archiveView(s, phase) {
  const rows = S.res, total = rows.reduce((a, r) => a + (r.points || 0), 0), tk = rows.reduce((a, r) => a + r.tickets, 0);
  const types = [...new Set(rows.flatMap(r => Object.keys(r.teams || {})))];
  const open = archiveOpen;
  return `<section class="banner hero"><div class="scr">
    <div><span class="kicker">${t('Gym Battle')}</span><h1>${esc(s.name)}</h1>
      <div class="hero-meta"><span class="phase ended">${phase}</span><span>${ico('calendar')}${fmtDT(s.battle_start)} → ${fmtDT(s.battle_end)}</span></div></div>
    <div class="hero-side"><small>${t('Final score')}</small><span class="big">${fmtK(total)}</span></div></div>
    ${lineup(s.leaders.map(l => ({ name: l.name, type: l.type, src: leaderImage(s, l.name), done: false, label: '' })))}
  </section>
  <div class="kpis">
    <div class="card kpi" style="--kc:var(--gold)"><span class="k-ico">${ico('trophy')}</span><small>${t('Combined score')}</small><b>${fmtN(total)}</b><span>${t('{n} players', { n: rows.length })}</span></div>
    <div class="card kpi" style="--kc:#16a37a"><span class="k-ico">${ico('gym')}</span><small>${t('Gym tickets used')}</small><b>${tk}<em> / ${s.gym_ticket_cap}</em></b><span>${t('Kept from the spreadsheet: totals only, no run-by-run detail.')}</span></div>
  </div>
  <section class="section"><h2>${t('Final results')} <small>${t('click a player to see their teams')}</small></h2>
    <div class="card scroll"><table class="table">
      <thead><tr><th>#</th><th>${t('Member')}</th><th class="num">${t('Score')}</th><th class="num">${t('Tickets')}</th><th class="num">${t('Avg / ticket')}</th></tr></thead>
      <tbody>${rows.map((r, i) => {
        const p = r.user_id && profile(r.user_id), has = types.some(ty => r.teams?.[ty]), on = open === r.name;
        return `<tr class="${has ? 'arch-row' : ''}" ${has ? `data-arch="${esc(r.name)}"` : ''}><td class="rank r${i + 1}">${i + 1}</td>
          <td>${p ? `<a class="who" href="#/member/${p.id}">${av(p.id, 'xs')}${esc(r.name)}</a>` : `<span class="muted">${esc(r.name)}</span>`}</td>
          <td class="num"><b>${r.points == null ? '—' : fmtN(r.points)}</b></td><td class="num">${r.tickets}</td>
          <td class="num">${r.points && r.tickets ? fmtN(Math.round(r.points / r.tickets)) : '—'}</td></tr>
          ${on ? `<tr class="arch-teams"><td></td><td colspan="4">${types.filter(ty => r.teams?.[ty]).map(ty => `<div class="arch-t"><b>${esc(t(ty[0] + ty.slice(1).toLowerCase()))}</b><span>${esc(r.teams[ty])}</span></div>`).join('')}</td></tr>` : ''}`;
      }).join('')}</tbody></table></div></section>`;
}
let archiveOpen = null;
document.addEventListener('click', e => { const a = e.target.closest('[data-arch]'); if (a) { archiveOpen = archiveOpen === a.dataset.arch ? null : a.dataset.arch; route(); } });
document.addEventListener('click', e => { if (e.target.closest('[data-all-rounds]')) { showAllRounds = true; route(); } });

const teamIcons = team => !(team || []).length ? `<span class="muted na" title="${t('The team was not recorded')}">n/a</span>` : (team || []).map(x => {
  const p = pairById(x.pair_id);
  return `<span title="${esc(pairName(p))} ${levelLabel(x.level || 1)}${x.ex ? ' EX' : ''}">${ownIcon(p, x, 'xs')}</span>`;
}).join('');
function runLine(r) {
  const c = circuitAt(season(), r.round);
  return `<div class="run">${r.user_id && profile(r.user_id) ? av(r.user_id, 'xs') : ''}<div><b>${esc(r.member_name)}</b><small class="muted">${esc(r.leader)} · ${esc(c?.label || r.round)} · ${fmtDT(r.occurred_at || r.created_at)}${r.occurred_inferred ? '*' : ''}</small></div>
    <span class="team">${teamIcons(r.team)}</span><b class="num">${fmtN(r.score)}</b></div>`;
}

// ═══════════════════════════════════════════════════════════════
//  LOG A RUN + HISTORY
// ═══════════════════════════════════════════════════════════════
let form = null;
const LOG_PAGE = 40;   // run history is drawn 40 at a time
const logFilter = { member: '', leader: '', round: '', limit: 0 };

// Until the team is touched by hand it follows the plan: the assigned team for this
// leader if there is one, else the member's latest team.
function autoTeam(uid, leader) {
  const plan = leader && planTeam(assignment(uid, leader));
  if (plan?.length) return { team: plan, planned: true };
  const last = S.runs.find(r => r.user_id === uid);
  return { team: last ? last.team.map(x => ({ ...x })) : [], planned: false };
}
// "Now" for the battle-time field, kept inside the Gym Battle (an admin may log after it ended)
function nowInput() {
  const s = season(), now = Date.now();
  const t0 = s ? Math.min(Math.max(now, Date.parse(s.battle_start)), Date.parse(s.battle_end)) : now;
  return toLocalInput(new Date(t0).toISOString(), viewTz());
}
function blankForm(leader = '', round = null, member = null) {
  const st = state();
  const c = circuitAt(season(), round || st.active || 1);
  const uid = member || S.me;
  return { id: null, user_id: uid, leader, round: round || st.active || 1, tickets: c?.fixed || 3, score: '', note: '', occurred: nowInput(), auto: true, ...autoTeam(uid, leader) };
}

function renderLog(leader = '', round = '', member = '') {
  const s = season();
  if (!s) return seasonBar() + noSeason();
  if (!form || leader || round || member) form = blankForm(leader, +round || null, member || null);
  setLock(frozen());
  try { return logPage(); } finally { setLock(false); }
}
function logPage() {
  return `${seasonBar()}
  <h1 class="sr-only">${t('Log a run')}</h1>
  <div class="log-layout">
    <section class="card pad" id="run-form">${lockCtx ? `<h2 class="title">${t('Log a run')}</h2><p class="muted">${ico('lock')} ${t('This Gym Battle is over. Only the admin can change it now.')}</p>` : runForm()}</section>
    <section>
      <h2 class="title">${t('Run history')} <small id="log-count">${t('{n} runs', { n: S.runs.length })}</small> <span id="runs-live" class="live-dot ${runsUp ? 'on' : ''}" title="${runsUp ? t('Live: runs by others appear at once') : t('Reconnecting… the list refreshes when the connection is back')}"></span></h2>
      <div class="card filters" id="log-filters">${logFilters()}</div>
      <div class="card scroll" id="log-table">${logTable()}</div>
    </section>
  </div>`;
}

function runForm() {
  const s = season(), st = state();
  const c = circuitAt(s, form.round);
  const same = form.id && form.orig;
  const have = pointsIn(st, form.round, form.leader) - (same && form.orig.round === form.round && form.orig.leader === form.leader ? form.orig.score : 0);
  const used = (st.perMember[form.user_id]?.tickets || 0) - (same && form.orig.user_id === form.user_id ? form.orig.tickets : 0);
  const rounds = Array.from({ length: Math.max(st.active || 0, st.maxRound) + (isStaff() ? 1 : 0) }, (_, i) => i + 1).filter(n => circuitAt(s, n));
  return `
  <h2 class="title">${form.id ? t('Edit run') : t('Log a run')}</h2>
  <form id="run-editor" class="form">
    <label>${t('Member')}
      <select name="user_id" ${isStaff() ? '' : 'disabled'}>${S.profiles.map(p => `<option value="${p.id}" ${p.id === form.user_id ? 'selected' : ''}>${esc(nameOf(p))}${st.banned.has(p.id) ? ` (${t('locked')})` : ''}</option>`).join('')}</select>
      <small class="muted">${t('{used} of {granted} tickets used', { used, granted: st.granted })}</small>
    </label>
    <div class="field"><span>${t('Gym Leader')}</span>
      <div class="leader-pick">${s.leaders.map(l => {
        const v = pointsIn(st, form.round, l.name), full = v >= (c?.pts || 0);
        const planned = assignment(form.user_id, l.name);
        return `<button type="button" class="lp ${l.name === form.leader ? 'on' : ''} ${full ? 'full' : ''}" data-f-leader="${esc(l.name)}" style="--tc:${tc(l.type)}">
          ${planned ? `<span class="plan-dot" title="${t('Assigned to this member')}"></span>` : ''}
          ${leaderImg(s, l.name)}<b>${esc(l.name)}</b><small>${full ? `${ico('check')} ${t('cleared')}` : t('{n} to go', { n: fmtK((c?.pts || 0) - v) })}</small></button>`;
      }).join('')}</div></div>
    <div class="grid3">
      <label>${t('Round')}
        <select name="round" ${isStaff() || form.id ? '' : 'disabled'}>${rounds.map(n => `<option value="${n}" ${n === form.round ? 'selected' : ''}>${esc(circuitAt(s, n).label)}${n === st.active ? ` · ${t('open')}` : ''}</option>`).join('')}</select>
      </label>
      <div class="field"><span>${t('Tickets')}</span><div class="seg">${[1, 2, 3].map(n => `<button type="button" data-f-tickets="${n}" class="${form.tickets === n ? 'on' : ''}" ${c?.fixed && n !== c.fixed ? 'disabled' : ''}>×${n}</button>`).join('')}</div></div>
      <label>${t('Score')}<input name="score" type="number" min="0" step="1" inputmode="numeric" value="${esc(form.score)}" placeholder="${t('e.g. {n}', { n: 35000 })}">
        <small class="muted">${form.leader ? t('Cap {cap} · {n} to go', { cap: fmtN(c?.pts), n: fmtN(Math.max(0, (c?.pts || 0) - have)) }) : t('Pick a Gym Leader')}</small></label>
    </div>
    <div class="field"><span>${t('Team (1–3 sync pairs)')}</span>
      <div class="slots">
      ${form.planned ? `<div class="planned">${ico('star')} ${t('Planned team for {l}', { l: esc(form.leader) })}</div>` : ''}
      ${[0, 1, 2].map(i => {
        const x = form.team[i], p = x && pairById(x.pair_id);
        return x ? `<div class="slot">${ownIcon(p, x, 'sm')}<div><b>${esc(p?.trainer || '?')}</b><small>${esc(p?.pokemon || '')}</small></div>
          <span class="badge">${levelLabel(x.level || 1)}${x.ex ? ' · EX' : ''}${x.ex_role ? ' · EXR' : ''}</span>
          <button type="button" class="x" data-f-drop="${i}" aria-label="${t('Remove')}">${ico('x')}</button></div>` : '';
      }).join('')}
      ${form.team.length < 3 ? `<div class="search-box"><input id="team-search" placeholder="${t('Search sync pairs — this member’s own pairs come first…')}" autocomplete="off"><div class="results" id="team-results"></div></div>` : ''}
      </div></div>
    <label>${t('Battle ended at')}<input name="occurred" type="datetime-local" value="${esc(form.occurred || '')}" required>
      <small class="muted">${t('Your time zone: {z}. Only changes the order of the history — not the round or tickets.', { z: viewTz() })}</small></label>
    <label>${t('Note')}<input name="note" value="${esc(form.note)}" placeholder="${t('e.g. used 2 sync moves, buff failed…')}"></label>
    <div class="row">
      <button class="btn primary">${ico('swords')} ${form.id ? t('Save changes') : t('Log run')}</button>
      ${form.id ? `<button type="button" class="btn ghost" data-f-cancel>${t('Cancel')}</button>` : ''}
      <p class="form-err" id="run-err"></p>
    </div>
  </form>`;
}
const redrawForm = () => { $('#run-form').innerHTML = runForm(); };
const refillTeam = () => { if (form.auto) Object.assign(form, autoTeam(form.user_id, form.leader)); };

function searchPairs(q, uid) {
  const mine = new Map(owned(uid).map(x => [x.pair_id, x]));
  const s = q.trim().toLowerCase();
  const taken = new Set(form.team.map(x => x.pair_id));
  return PAIRS().filter(p => !taken.has(p.id) && (!s || `${p.trainer} ${p.pokemon}`.toLowerCase().includes(s)))
    .sort((a, b) => (mine.has(b.id) - mine.has(a.id)) || (s && (a.trainer.toLowerCase().startsWith(s) ? -1 : b.trainer.toLowerCase().startsWith(s) ? 1 : 0)))
    .slice(0, 12).map(p => ({ p, mp: mine.get(p.id) }));
}

document.addEventListener('input', e => {
  if (e.target.id === 'team-search') {
    $('#team-results').innerHTML = searchPairs(e.target.value, form.user_id).map(({ p, mp }) => `<button type="button" data-f-add="${p.id}">
      ${pairIcon(p, 'xs')}<span>${esc(pairName(p))}</span>${typeTag(p.type)}<small>${mp ? `${levelLabel(mp.level)}${mp.ex ? ' EX' : ''}` : t('not owned')}</small></button>`).join('')
      || `<p class="muted">${t('No sync pair found.')}</p>`;
  }
  if (e.target.form?.id === 'run-editor' && ['score', 'note', 'occurred'].includes(e.target.name)) form[e.target.name] = e.target.value;
});
document.addEventListener('focusin', e => { if (e.target.id === 'team-search') e.target.dispatchEvent(new Event('input', { bubbles: true })); });
document.addEventListener('change', e => {
  if (e.target.form?.id !== 'run-editor') return;
  if (e.target.name === 'user_id') { form.user_id = e.target.value; refillTeam(); redrawForm(); }
  if (e.target.name === 'round') {
    form.round = +e.target.value;
    const c = circuitAt(season(), form.round);
    if (c?.fixed) form.tickets = c.fixed;
    redrawForm();
  }
});
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-f-leader],[data-f-tickets],[data-f-add],[data-f-drop],[data-f-cancel],[data-run-edit],[data-run-del]');
  if (!el) return;
  if (el.dataset.fLeader) { form.leader = el.dataset.fLeader; refillTeam(); redrawForm(); }
  if (el.dataset.fTickets) { form.tickets = +el.dataset.fTickets; redrawForm(); }
  if (el.dataset.fAdd) {
    const mp = ownedPair(form.user_id, el.dataset.fAdd);
    form.team.push({ pair_id: el.dataset.fAdd, level: mp?.level || 1, stars: mp?.stars, ex: !!mp?.ex, ex_role: !!mp?.ex_role });
    form.auto = form.planned = false;
    redrawForm();
    $('#team-search')?.focus();
  }
  if (el.dataset.fDrop) { form.team.splice(+el.dataset.fDrop, 1); form.auto = form.planned = false; redrawForm(); }
  if ('fCancel' in el.dataset) { form = blankForm(); redrawForm(); }
  if (el.dataset.runEdit) {
    const r = S.runs.find(x => x.id === +el.dataset.runEdit);
    form = { ...r, team: r.team.map(x => ({ ...x })), score: String(r.score), occurred: toLocalInput(r.occurred_at || r.created_at, viewTz()), orig: r, auto: false, planned: false };
    redrawForm();
    $('#run-form').scrollIntoView({ behavior: 'smooth' });
  }
  if (el.dataset.runDel) {
    const r = S.runs.find(x => x.id === +el.dataset.runDel);
    if (!await ask(t('Delete the run by {m} on {l} ({s} points)?', { m: r.member_name, l: r.leader, s: fmtN(r.score) }), { title: t('Delete run'), ok: t('Delete'), danger: true })) return;
    if (await act(() => api.deleteRun(r.id), t('Run deleted.'))) { await loadSeason(); route(); }
  }
});
document.addEventListener('submit', async e => {
  if (e.target.id !== 'run-editor') return;
  e.preventDefault();
  const s = season();
  const run = { season_id: s.id, user_id: form.user_id, leader: form.leader, round: form.round, tickets: form.tickets,
    score: Number(form.score), team: form.team, note: form.note || '', occurred_at: fromLocalInput(form.occurred, viewTz()) };
  if (!run.occurred_at) { $('#run-err').textContent = t('Pick when the battle ended.'); return; }
  const st = seasonState(s, S.runs.filter(r => r.id !== form.id), S.sm);   // as the database sees it
  const err = validateRun(s, st, run, { isStaff: isStaff() || (!!form.id && form.round === form.orig.round) });   // a run moved to another round follows the open-round rule too
  if (err) { $('#run-err').textContent = err; return; }
  const done = form.id
    ? await act(() => api.updateRun(form.id, run), t('Changes saved.'))
    : await act(() => api.createRun(run), t('Logged {n} points on {l}.', { n: fmtN(run.score), l: run.leader }));
  if (!done) { await refreshRuns(); return; }   // refused (often: someone logged first): show what the database has now
  await loadSeason();
  form = blankForm(form.id ? '' : run.leader, null, form.user_id);
  route();
});

// ─── Live: a run logged by anyone shows up at once on every open page ───
// The database pushes each change on "gym:runs" (supabase/migrations/20261209000000_runs_live.sql); the page reloads
// the runs and redraws what shows them, keeping what is being typed. When the push is down (a phone asleep, a bad
// network) the runs are fetched again on coming back to the app and every minute while it is open.
const LIVE_PAGES = new Set(['', 'log', 'plan', 'member', 'members', 'info']);
let runsFeed = null, runsUp = false, runsAt = 0, runsTimer = null, runsPending = false;
const pageName = () => location.hash.replace(/^#\/?/, '').split('/')[0];
async function refreshRuns() {
  if (!S.me || !S.sid) return;
  const sid = S.sid;
  try { const runs = await api.runs(sid); if (sid !== S.sid) return; S.runs = runs; runsAt = Date.now(); } catch { return; }
  liveRedraw();
}
const busy = () => { const a = document.activeElement; return !!(a && view.contains(a) && a.matches('input, select, textarea')) || !!document.querySelector('.dlg-wrap'); };
function liveRedraw() {
  const name = pageName();
  if (!LIVE_PAGES.has(name)) return;
  if (name !== 'log') {
    if (busy()) { runsPending = true; return; }   // drawn once the field is left
    runsPending = false;
    const y = scrollY, args = location.hash.replace(/^#\/?/, '').split('/').slice(1).map(decodeURIComponent);
    view.innerHTML = routes[name](...args); after[name]?.(...args);
    scrollTo({ top: y, behavior: 'instant' });
    return;
  }
  if (!$('#log-table')) return;
  if (form?.id && !S.runs.some(r => r.id === form.id)) { toast(t('The run you were editing was deleted by someone else.'), true); form = blankForm(); }
  setLock(frozen());
  try {
    $('#log-table').innerHTML = logTable();
    const n = $('#log-count'); if (n) n.textContent = t('{n} runs', { n: S.runs.length });
    const fl = $('#log-filters'); if (fl && !fl.contains(document.activeElement)) fl.innerHTML = logFilters();
    if ($('#run-editor')) redrawKeepingFocus();
  } finally { setLock(false); }
}
// The form drawn again with the new points left, the cursor where it was (and the pair search still open)
function redrawKeepingFocus() {
  const box = $('#run-form'), a = document.activeElement, inside = a && box.contains(a);
  const key = inside && (a.id ? `#${a.id}` : a.name ? `[name="${a.name}"]` : null);
  const val = inside && a.id === 'team-search' ? a.value : null;
  let sel = null; try { sel = inside ? [a.selectionStart, a.selectionEnd] : null; } catch { /* a number field */ }
  box.innerHTML = runForm();
  const el = key && box.querySelector(key);
  if (!el) return;
  if (val != null) el.value = val;
  el.focus({ preventScroll: true });
  try { if (sel && sel[0] != null) el.setSelectionRange(...sel); } catch { /* not a text field */ }
  if (val != null) el.dispatchEvent(new Event('input', { bubbles: true }));
}
document.addEventListener('focusout', () => setTimeout(() => { if (runsPending && !busy()) liveRedraw(); }, 0));
function onRun(e) {
  if (e.season_id !== S.sid) return;
  // The run being written is on the same leader and round as one just logged by someone else: say so, and how much is left
  if (e.op === 'insert' && e.by !== S.me && pageName() === 'log' && form && !form.id && form.leader === e.leader && form.round === e.round) {
    setTimeout(() => {
      const c = circuitAt(season(), e.round), left = (c?.pts || 0) - pointsIn(state(), e.round, e.leader);
      toast(left > 0 ? t('{m} just logged {n} on {l}: {left} to go.', { m: e.member_name, n: fmtN(e.score), l: e.leader, left: fmtN(left) })
        : t('{m} just cleared {l} in this round. Pick another Gym Leader.', { m: e.member_name, l: e.leader }), true);
    }, 500);
  }
  clearTimeout(runsTimer);
  runsTimer = setTimeout(refreshRuns, 300);   // a burst (an import, a quick edit) is fetched once
}
function liveBadge() {
  const b = $('#runs-live'); if (!b) return;
  b.className = `live-dot ${runsUp ? 'on' : ''}`;
  b.title = runsUp ? t('Live: runs by others appear at once') : t('Reconnecting… the list refreshes when the connection is back');
}
function startRunsLive() {
  if (runsFeed || !S.me || !api.runsLive) return;
  runsFeed = keepLive(status => api.runsLive({ run: onRun, status }), { status: st => {
    const was = runsUp; runsUp = st === 'SUBSCRIBED';
    if (runsUp && !was) refreshRuns();   // connected, or back after a gap: catch up on what was missed
    liveBadge();
  } });
}
function stopRunsLive() { runsFeed?.close(); runsFeed = null; runsUp = false; }
addEventListener('online', () => runsFeed?.retry());
document.addEventListener('visibilitychange', () => { if (!document.hidden) runsFeed?.retry(); if (!document.hidden && S.me && Date.now() - runsAt > 15000) refreshRuns(); });
setInterval(() => { if (S.me && !runsUp && !document.hidden) refreshRuns(); }, 60000);

function logFilters() {
  const s = season(), st = state();
  const names = [...new Set(S.runs.map(r => r.member_name))].sort();
  return `<select data-lf="member"><option value="">${t('All members')}</option>${names.map(n => `<option ${logFilter.member === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
    <select data-lf="leader"><option value="">${t('All Gym Leaders')}</option>${s.leaders.map(l => `<option ${logFilter.leader === l.name ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>
    <select data-lf="round"><option value="">${t('All rounds')}</option>${Array.from({ length: st.maxRound }, (_, i) => i + 1).map(n => `<option value="${n}" ${+logFilter.round === n ? 'selected' : ''}>${esc(circuitAt(s, n)?.label || n)}</option>`).join('')}</select>`;
}
function logTable() {
  const f = logFilter;
  const list = S.runs.filter(r => (!f.member || r.member_name === f.member) && (!f.leader || r.leader === f.leader) && (!f.round || r.round === +f.round));
  if (!list.length) return `<p class="muted pad">${t('No runs yet.')}</p>`;
  return `<table class="table">
    <thead><tr><th>${t('When')}</th><th>${t('Member')}</th><th>${t('Gym Leader')}</th><th>${t('Round')}</th><th class="num">${t('Tickets')}</th><th class="num">${t('Score')}</th><th>${t('Team')}</th><th></th></tr></thead>
    <tbody>${list.slice(0, f.limit || LOG_PAGE).map(r => `<tr>
      <td class="muted nowrap" title="${r.occurred_inferred ? t('Time estimated from when the run was entered') : ''}">${fmtDT(r.occurred_at || r.created_at)}${r.occurred_inferred ? '*' : ''}</td><td>${esc(r.member_name)}</td><td>${esc(r.leader)}</td>
      <td class="nowrap">${esc(roundShort(circuitAt(season(), r.round)?.label || r.round))}</td><td class="num">${r.tickets}</td>
      <td class="num"><b>${fmtN(r.score)}</b></td><td class="team">${teamIcons(r.team)}${r.note ? ` <span class="muted" title="${esc(r.note)}">${ico('note')}</span>` : ''}</td>
      <td class="acts">${canEdit(r.user_id) ? `<button class="btn sm ghost" data-run-edit="${r.id}">${t('Edit')}</button><button class="btn sm ghost" data-run-del="${r.id}" aria-label="${t('Delete')}">${ico('x')}</button>` : ''}</td></tr>`).join('')}
    </tbody></table>${list.length > (f.limit || LOG_PAGE) ? `<div class="pad center"><button class="btn" data-log-more>${t('Show {n} more', { n: Math.min(LOG_PAGE, list.length - (f.limit || LOG_PAGE)) })} <small class="muted">${t('{a} of {b} runs', { a: f.limit || LOG_PAGE, b: list.length })}</small></button></div>` : ''}`;
}
document.addEventListener('click', e => {
  if (!e.target.closest('[data-log-more]')) return;
  logFilter.limit = (logFilter.limit || LOG_PAGE) + LOG_PAGE;
  setLock(frozen());
  try { $('#log-table').innerHTML = logTable(); } finally { setLock(false); }
});
document.addEventListener('change', e => {
  const k = e.target.dataset.lf;
  if (!k) return;
  logFilter[k] = e.target.value; logFilter.limit = 0;
  setLock(frozen());
  try { $('#log-table').innerHTML = logTable(); } finally { setLock(false); }
});

// ═══════════════════════════════════════════════════════════════
//  PLAN
// ═══════════════════════════════════════════════════════════════
function ruleShort(text) {
  if (/Zero physical/i.test(text)) return ['SPEC', 'r-spec', t('Opponents take no physical damage → use Special attackers')];
  if (/Zero special/i.test(text)) return ['PHYS', 'r-phys', t('Opponents take no special damage → use Physical attackers')];
  if (/P-move/i.test(text)) return ['P+5', 'r-pmove', t('P-move power +5')];
  if (/unaffected/i.test(text)) return ['COND', 'r-cond', t('Opponents only take damage while affected by a status condition or interference')];
  if (/move gauge max/i.test(text)) return ['MG−2', 'r-gauge', t('Allies’ move gauge maximum is reduced by two')];
  return ['—', 'r-none', text || t('No rules')];
}
// The gimmick of a Gym Leader in a round, as short tags: which damage is cancelled, P-moves, only super effective hits.
// Gym No. 5 (Dex 2.75) added "Zero damage when unaffected" (inflict a status condition or interference first), "Ally move gauge max -2",
// "Normal or supereffective only" (Normal-type hits get through too) and "ally supereffective power ↑5" (a boost for the team).
const GIM = [[/Zero physical/i, 'SPEC', 'r-spec', 'Physical damage is cancelled: use Special attackers'], [/Zero special/i, 'PHYS', 'r-phys', 'Special damage is cancelled: use Physical attackers'],
  [/P-move/i, 'P+5', 'r-pmove', 'The opponents’ P-moves are stronger'], [/not super ?effective/i, 'SE', 'r-se', 'Only super effective hits do damage'],
  [/Normal or super ?effective/i, 'SE/N', 'r-se', 'Only super effective or Normal-type hits do damage'], [/ally super ?effective power/i, 'SE↑', 'r-seup', 'Allies’ super effective hits do 50% more damage'],
  [/unaffected/i, 'COND', 'r-cond', 'Opponents only take damage while affected by a status condition or interference'], [/move gauge max/i, 'MG−2', 'r-gauge', 'Allies’ move gauge maximum is reduced by two']];
const gimmickTags = text => GIM.filter(([re]) => re.test(text || '')).map(([, tag, cls, tip]) => [tag, cls, t(tip)]);
// The types that do damage to a Gym Leader in round n, beyond its weakness (Normal under Gym No. 5's rule)
const alsoHits = (s, leader, n) => (s.gym_data?.stages?.length && n && normalHits(leaderRule(s, leader, n)) && !(leaderOf(s, leader).weakness || []).includes('Normal') ? ['Normal'] : []);
const gimTags = (s, leader, n) => gimmickTags(leaderRule(s, leader, n)).map(([tag, cls, tip]) => `<b class="gim-tag ${cls}" title="${esc(tip)}">${tag}</b>`).join('');
const fitFor = (uid, types) => types.map(ty => readiness(owned(uid), towerFloor(uid, ty), ty, pairById)).sort((a, b) => b.score - a.score)[0]
  || { score: 0, pairs: [], floor: 0, count: 0 };

function planLeaders() {
  const s = season();
  const st = state();
  const types = [...new Set(s.leaders.flatMap(l => l.weakness || []))];
  const members = S.profiles.filter(p => !st.banned.has(p.id));
  const stages = Math.max(3, Math.min(s.gym_data?.stages?.length || 3, 6));
  const scoreMax = Math.max(1, ...members.flatMap(p => types.map(ty => readiness(owned(p.id), towerFloor(p.id, ty), ty, pairById).score)));

  return `
  <p class="lead">${t('Each Gym Leader: weakness, the rule in every circuit, strategy notes, and the squad — who fights them and with which sync pairs from their own roster. Best fit ranks members by their three strongest pairs of a weakness type (level + EX + EX Role) plus a quarter of that type’s tower floors.')}</p>
  <div class="plan-grid">${s.leaders.map(l => {
    const w = l.weakness || [];
    const asg = S.asg.filter(a => a.leader === l.name);
    const note = S.notes.find(n => n.leader === l.name)?.note || '';
    const sugg = members.map(p => ({ p, fit: fitFor(p.id, w) })).sort((a, b) => b.fit.score - a.fit.score).slice(0, 5);
    const focus = leaderFocus(s, l.name, stages);
    return `<article class="card plan" style="--tc:${tc(l.type)}">
      <div class="plan-head">${leaderImg(s, l.name)}<div><h3>${esc(l.name)}</h3>${typeTag(l.type)}
        <div class="weak-line">${t('Weak to')} ${w.map(typeTag).join(' ') || '—'}</div></div>
        <span class="count">${t('{n} assigned', { n: asg.length })}</span></div>
      <div class="body">
      ${s.gym_data?.stages?.length ? `<div class="rules">${Array.from({ length: stages + 3 }, (_, i) => i + 1).map(n => {
        const c = circuitAt(s, n);
        if (!c) return '';
        const [txt, cls, tip] = ruleShort(leaderRule(s, l.name, n));
        return `<span class="rule ${cls}" title="${esc(c.label)}: ${esc(tip)}"><small>${esc(roundShort(c.label))}</small>${txt}</span>`;
      }).join('')}</div>` : ''}
      ${focus.length ? `<div class="chips">${focus.map(f => `<span class="badge">${esc(f)}</span>`).join('')}</div>` : ''}
      <div class="note"><div class="sub">${t('Notes')}</div>
        ${isStaff() ? `<textarea data-note="${esc(l.name)}" rows="2" placeholder="${t('Strategy, suggested teams…')}">${esc(note)}</textarea>` : `<p>${esc(note) || '<span class="muted">—</span>'}</p>`}</div>
      <div><div class="sub">${t('Squad')}</div>
        <div class="squad">${asg.map(a => squadRow(a)).join('') || `<p class="muted" style="margin:0">${t('nobody yet')}</p>`}</div>
        ${isStaff() ? `<div class="assign-new" style="margin-top:8px"><select data-asg-add="${esc(l.name)}"><option value="">+ ${t('Assign a member…')}</option>${members.filter(p => !asg.some(a => a.user_id === p.id)).map(p => `<option value="${p.id}">${esc(nameOf(p))}</option>`).join('')}</select></div>` : ''}</div>
      <div><div class="sub">${t('Best fit')}</div><div class="line">${sugg.map(({ p, fit }) => `
        <span class="fit" title="${t('{n} pairs · tower {f}/40', { n: fit.count, f: fit.floor })}"><a href="#/member/${p.id}"><b>${esc(nameOf(p))}</b></a>${fit.pairs.slice(0, 3).map(x => ownIcon(x.pair, x, 'xs')).join('')}<small>${fit.floor}F</small>
          ${isStaff() && !asg.some(a => a.user_id === p.id) ? `<button class="add" data-asg-quick="${esc(l.name)}|${p.id}" title="${t('Assign with a suggested team')}">+</button>` : ''}</span>`).join('')}</div></div>
      </div>
    </article>`;
  }).join('')}</div>

  <section class="section">
    <h2>${t('Weakness coverage')} <small>${t('owned pairs · tower floor')}</small></h2>
    <div class="card scroll"><table class="table heatmap">
      <thead><tr><th>${t('Member')}</th>${types.map(ty => `<th>${typeTag(ty)}</th>`).join('')}</tr></thead>
      <tbody>${members.map(p => `<tr><td><a class="who" href="#/member/${p.id}">${av(p.id, 'xs')}${esc(nameOf(p))}</a></td>${types.map(ty => {
        const r = readiness(owned(p.id), towerFloor(p.id, ty), ty, pairById);
        return `<td class="heat" style="--h:${(r.score / scoreMax).toFixed(2)};--tc:${TYPE_COLORS[ty]}" title="${esc(r.pairs.slice(0, 3).map(x => `${pairName(x.pair)} ${levelLabel(x.level)}`).join('\n'))}"><b>${r.count || '·'}</b><small>${r.floor}F</small></td>`;
      }).join('')}</tr>`).join('')}</tbody></table></div>
  </section>`;
}
// ─── Plan page: Gym Leaders · Strategy · Facilitator ───
let planView = 'leaders', strategyEdit = null;   // strategyEdit = the draft text while a staff member edits
function renderPlan() {
  const s = season();
  if (!s) return seasonBar() + noSeason();
  const tabs = [['leaders', 'Gym Leaders', 'swords'], ['strategy', 'Strategy', 'note'], ['facilitator', 'Facilitator', 'bolt'], ['roles', 'Roles', 'users'], ['free', 'Free time', 'calendar']];
  setLock(frozen() && !['strategy', 'roles', 'free'].includes(planView));
  try { return planPage(s, tabs); } finally { setLock(false); }
}
function planPage(s, tabs) {
  return `${seasonBar()}${lockCtx ? `<p class="notice">${ico('lock')} ${t('This Gym Battle is over. Only the admin can change it now.')}</p>` : ''}
  <div class="toolbar ph"><h1>${t('Plan')}</h1><div class="seg">${tabs.map(([k, l, i]) => `<button class="${planView === k ? 'on' : ''}" data-pview="${k}">${ico(i)} ${t(l)}</button>`).join('')}</div></div>
  ${planView === 'free' ? planFree() : planView === 'strategy' ? planStrategy(s) : planView === 'facilitator' ? planFacilitator(s) : planView === 'roles' ? planRoles(s) : planLeaders()}`;
}
document.addEventListener('click', e => { if (e.target.closest('[data-goto-fac]')) { planView = 'facilitator'; facEdit = null; } });   // the link itself navigates
document.addEventListener('click', e => {
  const b = e.target.closest('[data-pview]');
  if (!b) return;
  planView = b.dataset.pview; strategyEdit = null; facEdit = null; route();
});

// ── Roles: one battle role and one main type per member and season, and the scores by them ──
const BATTLE_ROLES = [['DDs', 'Main damage dealers'], ['HHs', 'Heavy hitters'], ['Facilitator', 'Sets the fight up'], ['Finisher', 'Closes the fight'], ['Helper', 'Helps wherever needed']];
const rolesFilter = { role: '', type: '', stageType: '', leader: '' };
const stageTypeOf = (s, leader) => (s.leaders.find(l => l.name === leader)?.weakness || [])[0] || '';
// A run is "main" when the stage's type (weakness of its Gym Leader) is the member's main type as it was when the run was logged,
// "support" when it differs, "unclassified" when either is unknown. Reviews only confirm the label: points never change.
// "reinforce" when it is the member's reinforcement type (they back up that type's core squad): planned, so it needs no review.
const runClass = (s, r) => runKind(stageTypeOf(s, r.leader), r.main_type_at, r.support_type_at);
const reviewOf = id => S.reviews.find(x => x.run_id === id);
const REVIEW_LABEL = { pending: ['', 'Waiting for review'], confirmed: ['good', 'Confirmed'], needs_correction: ['bad', 'Needs correction'] };
const reviewStatus = id => reviewOf(id)?.status || 'pending';
function planRoles(s) {
  const st = state(), sm = uid => S.sm.find(m => m.user_id === uid) || {};
  const f = rolesFilter, staff = isStaff();
  const stageTypes = [...new Set(s.leaders.map(l => stageTypeOf(s, l.name)).filter(Boolean))];
  const rows = S.profiles.map(p => {
    const m = sm(p.id), mine = S.runs.filter(r => r.user_id === p.id);
    const stage = mine.filter(r => (!f.leader || r.leader === f.leader) && (!f.stageType || stageTypeOf(s, r.leader) === f.stageType));
    const by = k => mine.filter(r => runClass(s, r) === k), sum = a => a.reduce((x, r) => x + r.score, 0), sup = by('support');
    return { p, role: m.battle_role || '', type: m.main_type || '', reinType: m.support_type || '', total: st.perMember[p.id]?.score || 0, banned: st.banned.has(p.id),
      stage: stage.reduce((a, r) => a + r.score, 0), stageRuns: stage.length, mainPts: sum(by('main')), reinPts: sum(by('reinforce')), supPts: sum(sup), unPts: sum(by('unclassified')),
      supRuns: sup.length, pend: sup.filter(r => reviewStatus(r.id) === 'pending').length };
  }).filter(r => (!f.role || (f.role === 'none' ? !r.role : r.role === f.role)) && (!f.type || (f.type === 'none' ? !r.type : r.type === f.type)))
    .sort((a, b) => (f.stageType || f.leader ? b.stage - a.stage : b.total - a.total));
  const stageOn = !!(f.stageType || f.leader);
  const sel = (name, val, opts, any) => `<select data-rf="${name}"><option value="">${t(any)}</option>${opts.map(([v, l]) => `<option value="${esc(v)}" ${val === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const typeOpts = TYPES.map(ty => [ty, t(ty)]);
  const others = S.seasons.filter(x => x.id !== s.id);
  return `<section class="section"><h2>${t('Battle roles')} <small>${t('one role, one main type and one optional reinforcement type per member in each Gym Battle')}</small></h2>
    <div class="card pad filters-row">
      ${sel('role', f.role, [['none', t('None')], ...BATTLE_ROLES.map(([k]) => [k, k])], 'All roles')}
      ${sel('type', f.type, [['none', t('Not assigned')], ...typeOpts], 'All main types')}
      ${sel('stageType', f.stageType, stageTypes.map(ty => [ty, t(ty)]), 'Any stage type')}
      ${sel('leader', f.leader, s.leaders.map(l => [l.name, l.name]), 'Any Gym Leader')}
      ${staff && others.length ? `<span class="spacer"></span><select id="roles-copy-from"><option value="">${t('Copy roles from…')}</option>${others.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select>` : ''}
    </div>
    ${squadsByType(s, rows)}
    <div class="card scroll"><table class="table roles">
      <thead><tr><th>${t('Member')}</th><th>${t('Role')}</th><th>${t('Main type')}</th><th>${t('Reinforcement type')}</th><th class="num">${t('Season total')}</th><th class="num">${t('Main')}</th><th class="num">${t('Reinforcement')}</th><th class="num">${t('Support')}</th><th class="num">${t('Unclassified')}</th><th class="num">${t('Support runs')}</th>${stageOn ? `<th class="num">${t('Filtered stages')}</th>` : ''}</tr></thead>
      <tbody>${rows.map(r => `<tr class="${r.banned ? 'dim' : ''}"><td><a class="who" href="#/member/${r.p.id}">${av(r.p.id, 'xs')}${esc(nameOf(r.p))}</a>${r.banned ? ` <span class="badge bad">${t('locked')}</span>` : ''}</td>
        <td>${staff ? `<select data-role-of="${r.p.id}" data-field="battle_role"><option value="">${t('None')}</option>${BATTLE_ROLES.map(([k]) => `<option ${r.role === k ? 'selected' : ''}>${k}</option>`).join('')}</select>` : r.role ? `<span class="badge">${r.role}</span>` : `<span class="muted">${t('None')}</span>`}</td>
        <td>${staff ? `<select data-role-of="${r.p.id}" data-field="main_type"><option value="">${t('Not assigned')}</option>${TYPES.map(ty => `<option value="${ty}" ${r.type === ty ? 'selected' : ''}>${t(ty)}</option>`).join('')}</select>` : r.type ? typeTag(r.type) : `<span class="muted">${t('Not assigned')}</span>`}</td>
        <td>${staff ? `<select data-role-of="${r.p.id}" data-field="support_type" aria-label="${t('Reinforcement type')}"><option value="">${t('None')}</option>${TYPES.filter(ty => ty !== r.type).map(ty => `<option value="${ty}" ${r.reinType === ty ? 'selected' : ''}>${t(ty)}</option>`).join('')}</select>` : r.reinType ? typeTag(r.reinType) : `<span class="muted">—</span>`}</td>
        <td class="num"><b>${fmtN(r.total)}</b></td><td class="num">${fmtN(r.mainPts)}</td><td class="num">${fmtN(r.reinPts)}</td><td class="num">${fmtN(r.supPts)}</td><td class="num muted">${fmtN(r.unPts)}</td>
        <td class="num">${r.supRuns ? `${r.supRuns}${r.pend ? ` <span class="badge gold" title="${t('Waiting for review')}">${r.pend}</span>` : ''}` : '—'}</td>${stageOn ? `<td class="num"><b>${fmtN(r.stage)}</b> <small class="muted">${t('{n} runs', { n: r.stageRuns })}</small></td>` : ''}</tr>`).join('') || `<tr><td colspan="9" class="muted pad">${t('Nobody matches these filters.')}</td></tr>`}</tbody></table></div>
    ${supportReview(s)}
    <p class="muted">${t('Points come from the run log as it is: the season total never changes with the filters, the stage column only adds up the matching stages. A stage’s type is the weakness of its Gym Leader.')}</p></section>`;
}
function squadsByType(s, rows) {
  const stageTypes = [...new Set(s.leaders.map(l => stageTypeOf(s, l.name)).filter(Boolean))];
  const squads = squadsOf(rows, stageTypes, TYPES);
  if (!squads.length) return '';
  const chip = r => `<a class="sq-m ${r.banned ? 'dim' : ''}" href="#/member/${r.p.id}" title="${esc(nameOf(r.p))} · ${fmtN(r.total)}">${av(r.p.id, 'xs')}<span>${esc(nameOf(r.p))}</span></a>`;
  return `<h3 class="section sq-title">${t('Squads by type')} <small>${t('core squad: main type · reinforcement squad: backs the core up')}</small></h3>
  <div class="sq-grid">${squads.filter(q => q.core.length || q.reinforcement.length).map(q => `<article class="sq ${q.stage && (!q.core.length || !q.reinforcement.length) ? 'gap' : ''}" style="--tc:${TYPE_COLORS[q.type]}">
    <header>${typeTag(q.type)}${q.stage ? `<small class="muted">${t('stage type')}</small>` : ''}</header>
    <div class="sq-side"><b>${t('Core squad')} <small>${q.core.length}</small></b><div>${q.core.map(chip).join('') || `<em class="muted">${t('Nobody yet')}</em>`}</div></div>
    <div class="sq-side re"><b>${t('Reinforcement squad')} <small>${q.reinforcement.length}</small></b><div>${q.reinforcement.map(chip).join('') || `<em class="muted">${t('Nobody yet')}</em>`}</div></div>
  </article>`).join('')}</div>
  ${squads.some(q => !q.core.length && !q.reinforcement.length) ? `<p class="muted sq-empty">${t('Stage types nobody covers yet')}: ${squads.filter(q => !q.core.length && !q.reinforcement.length).map(q => typeTag(q.type)).join(' ')}</p>` : ''}`;
}
document.addEventListener('change', async e => {
  const rf = e.target.dataset?.rf;
  if (rf) { rolesFilter[rf] = e.target.value; route(); return; }
  const of = e.target.dataset?.roleOf;
  if (of) {
    const field = e.target.dataset.field, value = e.target.value || null, patch = { [field]: value };
    if (field === 'main_type' && value && (S.sm.find(m => m.user_id === of) || {}).support_type === value) patch.support_type = null;   // one type cannot be both
    if (await act(() => api.setSeasonRole(S.sid, of, patch), t('Saved.'))) { S.sm = await api.seasonMembers(S.sid); route(); }
    return;
  }
  if (e.target.id === 'roles-copy-from' && e.target.value) {
    const from = +e.target.value, src = await api.seasonMembers(from);
    const rows = src.filter(m => m.battle_role || m.main_type || m.support_type).map(m => ({ season_id: S.sid, user_id: m.user_id, battle_role: m.battle_role || null, main_type: m.main_type || null, ...(m.support_type ? { support_type: m.support_type } : {}) }));
    if (!rows.length) { toast(t('That Gym Battle has no roles to copy.')); e.target.value = ''; return; }
    if (!await ask(t('Copy {n} roles into this Gym Battle? Existing roles of those members are replaced; review them afterwards.', { n: rows.length }), { title: t('Copy roles'), ok: t('Copy') })) { e.target.value = ''; return; }
    if (await act(() => api.setSeasonRoles(rows), t('Roles copied.'))) { S.sm = await api.seasonMembers(S.sid); route(); }
  }
});

// The support runs: stages of a type other than the member's main type. Staff confirm the label or ask for a correction.
function supportReview(s) {
  const staff = isStaff();
  const list = S.runs.filter(r => runClass(s, r) === 'support' && (staff || r.user_id === S.me));
  if (!list.length) return '';
  const order = { pending: 0, needs_correction: 1, confirmed: 2 };
  const rows = [...list].sort((a, b) => order[reviewStatus(a.id)] - order[reviewStatus(b.id)] || b.occurred_at.localeCompare(a.occurred_at));
  return `<h2 class="section">${t('Support runs')} <small>${t('{n} waiting for review', { n: list.filter(r => reviewStatus(r.id) === 'pending').length })}</small></h2>
  <p class="muted">${t('A run on a stage of another type than the member’s main type. Reviewing only confirms that label: the points, tickets and round progress stay as logged.')}</p>
  <div class="card scroll"><table class="table"><thead><tr><th>${t('Member')}</th><th>${t('Stage')}</th><th>${t('Main type then')}</th><th class="num">${t('Score')}</th><th>${t('When')}</th><th>${t('Review')}</th></tr></thead>
    <tbody>${rows.slice(0, 60).map(r => { const rv = reviewOf(r.id), [cls, label] = REVIEW_LABEL[reviewStatus(r.id)];
      return `<tr><td>${esc(r.member_name)}</td><td>${esc(r.leader)} ${typeTag(stageTypeOf(s, r.leader))}</td><td>${typeTag(r.main_type_at)}</td><td class="num"><b>${fmtN(r.score)}</b></td><td class="muted nowrap">${fmtDT(r.occurred_at)}</td>
        <td><span class="badge ${cls}">${t(label)}</span>${rv?.note ? `<br><small class="muted">${esc(rv.note)}</small>` : ''}
          ${staff ? `<div class="row"><button class="btn sm" data-rv="${r.id}" data-st="confirmed">${t('Confirm')}</button><button class="btn sm ghost" data-rv="${r.id}" data-st="needs_correction">${t('Needs correction')}</button>${rv ? `<button class="btn sm ghost" data-rv-clear="${r.id}">${t('Reset')}</button>` : ''}</div>` : ''}</td></tr>`; }).join('')}</tbody></table></div>`;
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-rv],[data-rv-clear]');
  if (!b) return;
  const refresh = async () => { S.reviews = await api.runReviews(); route(); };
  if (b.dataset.rvClear) { if (await act(() => api.deleteRunReview(+b.dataset.rvClear), t('Saved.'))) await refresh(); return; }
  let note = '';
  if (b.dataset.st === 'needs_correction') { note = (await askText(t('What should be corrected?'), { title: t('Needs correction'), ok: t('Send') }) || '').trim(); if (!note) return; }
  if (await act(() => api.saveRunReview({ run_id: +b.dataset.rv, status: b.dataset.st, note }), t('Saved.'))) await refresh();
});

// ── Strategy: the season's rules and requirements ──
// Tiny markup: "# Heading", "- point", "  - sub point", **bold**, anything else is a paragraph.
function renderRules(text) {
  const inline = x => esc(x).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  let html = '', depth = 0;
  const close = to => { while (depth > to) { html += '</ul>'; depth--; } };
  for (const raw of String(text || '').split('\n')) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) { close(0); continue; }
    const h = line.match(/^#+\s*(.+)$/), li = line.match(/^(\s*)[-*•]\s+(.+)$/);
    if (h) { close(0); html += `<h3 class="rule-h">${inline(h[1])}</h3>`; }
    else if (li) { const want = li[1].length >= 2 ? 2 : 1; while (depth < want) { html += '<ul>'; depth++; } close(want); html += `<li>${inline(li[2])}</li>`; }
    else { close(0); html += `<p>${inline(line.trim())}</p>`; }
  }
  close(0);
  return html;
}
function planStrategy(s) {
  const staff = isStaff(), others = S.seasons.filter(x => x.id !== s.id && (x.strategy || '').trim());
  if (strategyEdit !== null && staff) {
    return `<form class="card pad form" id="strategy-form">
      <p class="muted" style="margin:0">${t('Write the rules and requirements for this Gym Battle. Start a section with “# ”, list points with “- ” (indent two spaces for a sub-point), wrap words in **double stars** for bold.')}</p>
      <textarea name="strategy" rows="22" spellcheck="true" placeholder="# 1. General requirements&#10;- By default every sync pair has EX and EX Role unlocked&#10;- ...">${esc(strategyEdit)}</textarea>
      <div class="row"><button class="btn primary">${t('Save')}</button><button type="button" class="btn ghost" data-strategy-cancel>${t('Cancel')}</button>
        ${others.length ? `<select data-strategy-copy><option value="">${t('Copy the rules from…')}</option>${others.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select>` : ''}</div>
    </form>`;
  }
  const text = (s.strategy || '').trim();
  return `<div class="strategy">
    ${staff ? `<div class="toolbar"><span class="muted">${t('Visible to the whole gym · only the admin and mods can edit')}</span>
      <button class="btn ${text ? '' : 'primary'}" data-strategy-edit>${ico('edit')} ${text ? t('Edit the rules') : t('Write the rules')}</button></div>` : ''}
    ${text ? `<article class="card pad rules-doc">${renderRules(text)}</article>`
      : `<div class="empty card">${img(`${POMA}images/icon_masterex.png`, 'pi lg')}<h2>${t('No rules written yet')}</h2><p class="muted">${staff ? t('Write the general requirements, ticket usage and timing rules for this Gym Battle.') : t('Your admin has not written the rules for this Gym Battle yet.')}</p></div>`}
  </div>`;
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-strategy-edit]')) { strategyEdit = season().strategy || ''; route(); }
  if (e.target.closest('[data-strategy-cancel]')) { strategyEdit = null; route(); }
});
document.addEventListener('change', async e => {
  if (!('strategyCopy' in e.target.dataset) || !e.target.value) return;
  const from = S.seasons.find(x => x.id === +e.target.value);
  if (from && await ask(t('Replace what is written with the rules of {s}?', { s: from.name }), { title: t('Copy the rules'), ok: t('Replace') })) { strategyEdit = from.strategy; route(); }
  else e.target.value = '';
});
document.addEventListener('submit', async e => {
  if (e.target.id !== 'strategy-form') return;
  e.preventDefault();
  const strategy = new FormData(e.target).get('strategy');
  if (await act(() => api.updateSeason(S.sid, { strategy }), t('Rules saved.'))) { S.seasons = await api.seasons(); strategyEdit = null; route(); }
});

// ── Facilitator planning ──
// The facilitator spends a ticket before each battle to set it up for the others.
const DUTIES = [['rebuff', 'Lower Type Rebuff'], ['stats', 'Lower stats'], ['status', 'Status effects']];
let facEdit = null;   // { leader, user_id, q }
const facOf = (leader, uid) => S.fac.find(f => f.leader === leader && f.user_id === uid);
const facKey = f => `${f.leader}|${f.user_id}`;
const facOpen = f => facEdit && facEdit.leader === f.leader && facEdit.user_id === f.user_id;
function facRow(f) {
  const edit = isStaff(), open = facOpen(f);
  const slots = [0, 1, 2].map(i => {
    const id = f.team?.[i];
    if (!id) return `<span class="slot0">${edit ? '+' : ''}</span>`;
    const mp = ownedPair(f.user_id, id), p = pairById(id);
    return `<span title="${esc(pairName(p))} · ${levelLabel(mp?.level || 1)}${mp?.ex ? ' EX' : ''}">${ownIcon(p, mp, 'xs')}</span>`;
  }).join('');
  return `<div class="sq ${open ? 'open' : ''}"><a class="who" href="#/member/${f.user_id}/pairs">${av(f.user_id, 'xs')}<span>${esc(nameOf(profile(f.user_id)))}${f.note ? `<small>${esc(f.note)}</small>` : ''}</span></a>
      <span class="slots3">${slots}</span>
      ${edit ? `<button class="btn sm ${open ? 'primary' : 'ghost'}" data-fac-edit="${esc(facKey(f))}" title="${t('Choose sync pairs')}">${ico('edit')}</button><button class="x" data-fac-del="${esc(facKey(f))}" aria-label="${t('Remove')}">${ico('x')}</button>` : ''}</div>
    <div class="duties">${DUTIES.map(([k, l]) => `<span class="duty ${(f.does || []).includes(k) ? 'on' : ''}">${t(l)}</span>`).join('')}</div>
    ${open ? facEditor(f) : ''}`;
}
function facEditor(f) {
  const s = season(), l = leaderOf(s, f.leader), w = l.weakness || [], who = nameOf(profile(f.user_id));
  const q = facEdit.q.trim().toLowerCase();
  const all = owned(f.user_id).map(mp => ({ ...mp, pair: pairById(mp.pair_id) })).filter(x => x.pair);
  const lowers = x => w.some(ty => rebuffs(x.pair, ty));
  const list = all.filter(x => f.team.includes(x.pair_id) || (q ? `${x.pair.trainer} ${x.pair.pokemon} ${x.pair.type}`.toLowerCase().includes(q) : lowers(x) || /Support|Tech/.test(x.pair.role)))
    .sort((a, b) => lowers(b) - lowers(a) || pairWeight(b) - pairWeight(a)).slice(0, 80);
  return `<div class="sq-edit">
    <div class="duty-pick">${DUTIES.map(([k, lb]) => `<button type="button" class="btn sm ${(f.does || []).includes(k) ? 'primary' : 'ghost'}" data-fac-do="${k}">${t(lb)}</button>`).join('')}</div>
    <div class="row"><input data-fac-q placeholder="${t('Search {n}’s roster…', { n: esc(who) })}" value="${esc(facEdit.q)}" autocomplete="off">
      <button class="btn sm" data-fac-suggest>${ico('bolt')} ${t('Suggest')}</button>
      <button class="btn sm primary" data-fac-done>${t('Done')}</button></div>
    <p class="hint">${t('Pick up to 3 of {n}’s sync pairs to set up {l}: pairs that lower its Type Rebuff come first.', { n: esc(who), l: esc(f.leader) })}</p>
    <div class="roster">${list.map(x => {
      const i = f.team.indexOf(x.pair_id), tag = lowers(x);
      return `<button type="button" class="rp ${i >= 0 ? 'on' : f.team.length >= 3 ? 'off' : ''} ${tag ? 'tagged' : ''}" data-fac-pair="${x.pair_id}" ${i >= 0 ? `data-n="${i + 1}"` : ''}
        title="${esc(pairName(x.pair))} · ${esc(x.pair.role)} · ${levelLabel(x.level)}${x.ex ? ' EX' : ''}${tag ? ' · ' + t('lowers Type Rebuff') : ''}">${img(typeIcon(x.pair.type), 'ti')}${ownIcon(x.pair, x, 'sm')}<small>${levelLabel(x.level)}${x.ex ? ' EX' : ''}</small></button>`;
    }).join('') || `<p class="hint">${t('Nothing found.')}</p>`}</div>
    <input data-fac-note placeholder="${t('Note for {n} (optional)', { n: esc(who) })}" value="${esc(f.note)}">
  </div>`;
}
function planFacilitator(s) {
  const st = state(), staff = isStaff();
  const members = S.profiles.filter(p => !st.banned.has(p.id));
  return `<p class="lead">${t('The facilitator spends one ticket before each battle to set it up for everyone else: lower the opponent’s Type Rebuff, lower its stats and apply status conditions. Plan who does it for each Gym Leader and with which sync pairs.')}</p>
  <div class="plan-grid">${s.leaders.map(l => {
    const w = l.weakness || [], rows = S.fac.filter(f => f.leader === l.name);
    const cand = members.filter(p => !rows.some(f => f.user_id === p.id))
      .map(p => ({ p, n: owned(p.id).filter(x => w.some(ty => rebuffs(pairById(x.pair_id) || {}, ty))).length })).sort((a, b) => b.n - a.n);
    return `<article class="card plan" style="--tc:${tc(l.type)}">
      <div class="plan-head">${leaderImg(s, l.name)}<div><h3>${esc(l.name)}</h3>${typeTag(l.type)}
        <div class="weak-line">${t('Weak to')} ${w.map(typeTag).join(' ') || '—'}</div></div></div>
      <div class="body">
        <div><div class="sub">${t('Facilitator')}</div>
          <div class="squad">${rows.map(facRow).join('') || `<p class="muted" style="margin:0">${t('nobody yet')}</p>`}</div>
          ${staff ? `<div class="assign-new" style="margin-top:8px"><select data-fac-add="${esc(l.name)}"><option value="">+ ${t('Assign a facilitator…')}</option>${cand.map(({ p, n }) => `<option value="${p.id}">${esc(nameOf(p))}${n ? ` · ${t('{n} Rebuff pairs', { n })}` : ''}</option>`).join('')}</select></div>` : ''}</div>
      </div></article>`;
  }).join('')}</div>`;
}
async function saveFac(f, patch, msg) {
  const row = { season_id: S.sid, leader: f.leader, user_id: f.user_id, team: f.team || [], does: f.does || [], note: f.note || '', ...patch, updated_by: S.me };
  const ok = await act(() => api.saveFacilitator(row), msg);
  if (ok) S.fac = await api.facilitators(S.sid);
  return ok;
}
async function addFacilitator(leader, uid) {
  const team = suggestFacilitator(owned(uid), leaderOf(season(), leader).weakness || []).map(x => x.pair_id);
  if (!await saveFac({ leader, user_id: uid }, { team, does: ['rebuff', 'stats', 'status'] }, t('{n} will set up {l}.', { n: nameOf(profile(uid)), l: leader }))) return;
  facEdit = { leader, user_id: uid, q: '' };
  route();
}
const saveFacNote = debounce((f, note) => saveFac(f, { note }, t('Note saved.')), 700);
document.addEventListener('change', e => { if (e.target.dataset.facAdd && e.target.value) addFacilitator(e.target.dataset.facAdd, e.target.value); });
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-fac-edit],[data-fac-del],[data-fac-pair],[data-fac-do],[data-fac-suggest],[data-fac-done]');
  if (!el) return;
  const d = el.dataset;
  const key = d.facEdit || d.facDel;
  if (d.facEdit) { const [leader, uid] = key.split('|'); facEdit = facEdit && facEdit.leader === leader && facEdit.user_id === uid ? null : { leader, user_id: uid, q: '' }; return route(); }
  if (d.facDel) {
    const [leader, uid] = key.split('|');
    if (await act(() => api.removeFacilitator(S.sid, leader, uid))) { S.fac = await api.facilitators(S.sid); if (facEdit?.leader === leader) facEdit = null; route(); }
    return;
  }
  const f = facEdit && facOf(facEdit.leader, facEdit.user_id);
  if (!f) return;
  if ('facDone' in d) { facEdit = null; return route(); }
  if (d.facDo) { const does = f.does.includes(d.facDo) ? f.does.filter(x => x !== d.facDo) : [...f.does, d.facDo]; if (await saveFac(f, { does })) route(); return; }
  if ('facSuggest' in d) {
    const team = suggestFacilitator(owned(f.user_id), leaderOf(season(), f.leader).weakness || []).map(x => x.pair_id);
    if (await saveFac(f, { team })) route();
    return;
  }
  if (d.facPair) {
    const has = f.team.includes(d.facPair);
    if (!has && f.team.length >= 3) return toast(t('A team has at most 3 sync pairs.'), true);
    if (await saveFac(f, { team: has ? f.team.filter(x => x !== d.facPair) : [...f.team, d.facPair] })) route();
  }
});
document.addEventListener('input', e => {
  if ('facQ' in e.target.dataset && facEdit) {
    facEdit.q = e.target.value;
    const pos = e.target.selectionStart; route();
    const el = $('[data-fac-q]'); if (el) { el.focus(); el.setSelectionRange(pos, pos); }
  }
  if ('facNote' in e.target.dataset && facEdit) { const f = facOf(facEdit.leader, facEdit.user_id); if (f) { f.note = e.target.value; saveFacNote(f, e.target.value); } }
});

const saveNote = debounce(async (leader, note) => {
  await act(() => api.saveNote({ season_id: S.sid, leader, note, updated_by: S.me }), t('Note saved.'));
  S.notes = await api.notes(S.sid);
}, 800);
document.addEventListener('input', e => { if (e.target.dataset.note) saveNote(e.target.dataset.note, e.target.value); });

// ─── Squads: staff pick who fights a leader and which of their own pairs they bring ───
let asgEdit = null;   // { leader, user_id, q, all } — the one squad row being edited
const asgKey = a => `${a.leader}|${a.user_id}`;
const isOpen = a => asgEdit && asgEdit.leader === a.leader && asgEdit.user_id === a.user_id;

// One squad row. `withLeader` shows the leader instead of the member (member profile).
function squadRow(a, withLeader = false) {
  const s = season(), edit = isStaff(), open = isOpen(a);
  const slots = [0, 1, 2].map(i => {
    const id = a.team?.[i];
    if (!id) return `<span class="slot0">${edit ? '+' : ''}</span>`;
    const mp = ownedPair(a.user_id, id), p = pairById(id);
    return `<span title="${esc(pairName(p))} · ${levelLabel(mp?.level || 1)}${mp?.ex ? ' EX' : ''}">${ownIcon(p, mp, 'xs')}</span>`;
  }).join('');
  const who = withLeader
    ? `<span class="who">${leaderImg(s, a.leader)}<span>${esc(a.leader)}${a.note ? `<small>${esc(a.note)}</small>` : ''}</span></span>`
    : `<a class="who" href="#/member/${a.user_id}/plan">${av(a.user_id, 'xs')}<span>${esc(nameOf(profile(a.user_id)))}${a.note ? `<small>${esc(a.note)}</small>` : ''}</span></a>`;
  return `<div class="sq ${open ? 'open' : ''}">${who}<span class="slots3">${slots}</span>
    ${edit ? `<button class="btn sm ${open ? 'primary' : 'ghost'}" data-asg-edit="${esc(asgKey(a))}" title="${t('Choose sync pairs')}">${ico('edit')}</button>
      <button class="x" data-asg-del="${esc(asgKey(a))}" aria-label="${t('Remove')}">${ico('x')}</button>` : ''}</div>
    ${open ? asgEditor(a) : ''}`;
}

function asgEditor(a) {
  const s = season(), st = state(), l = leaderOf(s, a.leader), w = l.weakness || [], also = alsoHits(s, a.leader, st.active);
  const q = asgEdit.q.trim().toLowerCase(), rank = x => (w.includes(x.pair.type) ? 2 : also.includes(x.pair.type) ? 1 : 0);
  const list = owned(a.user_id).map(mp => ({ ...mp, pair: pairById(mp.pair_id) })).filter(x => x.pair)
    .filter(x => a.team.includes(x.pair_id) || (q ? pairName(x.pair).toLowerCase().includes(q) : asgEdit.all || rank(x)))
    .sort((x, y) => (rank(y) - rank(x)) || pairWeight(y) - pairWeight(x));
  const c = st.active && circuitAt(s, st.active);
  const rule = c && s.gym_data?.stages?.length ? ruleShort(leaderRule(s, a.leader, st.active)) : null;
  const who = nameOf(profile(a.user_id));
  return `<div class="sq-edit">
    <div class="row"><input data-asg-q placeholder="${t('Search {n}’s roster…', { n: esc(who) })}" value="${esc(asgEdit.q)}" autocomplete="off">
      <button class="btn sm ${asgEdit.all ? '' : 'ghost'}" data-asg-all>${asgEdit.all ? t('All types') : t('Weakness types')}</button>
      <button class="btn sm" data-asg-suggest>${ico('bolt')} ${t('Suggest')}</button>
      <button class="btn sm primary" data-asg-done>${t('Done')}</button></div>
    <p class="hint">${t('Pick up to 3 of {n}’s own sync pairs for {l}.', { n: esc(who), l: esc(a.leader) })}${rule ? ` ${esc(roundShort(c.label))}: ${esc(rule[2])}.` : ''}${also.length ? ` ${t('Normal-type hits also do damage in this round.')}` : ''}</p>
    <div class="roster">${list.map(x => {
      const i = a.team.indexOf(x.pair_id);
      return `<button type="button" class="rp ${i >= 0 ? 'on' : a.team.length >= 3 ? 'off' : ''}" data-asg-pair="${x.pair_id}" ${i >= 0 ? `data-n="${i + 1}"` : ''}
        title="${esc(pairName(x.pair))} · ${esc(x.pair.role)} · ${levelLabel(x.level)}${x.ex ? ' EX' : ''}">${img(typeIcon(x.pair.type), 'ti')}${ownIcon(x.pair, x, 'sm')}<small>${levelLabel(x.level)}${x.ex ? ' EX' : ''}</small></button>`;
    }).join('') || `<p class="hint">${q ? t('Nothing found.') : t('No pairs of the weakness types in this roster — try All types.')}</p>`}</div>
    <input data-asg-note placeholder="${t('Note for {n} (optional)', { n: esc(who) })}" value="${esc(a.note)}">
  </div>`;
}

async function saveAsg(a, patch, msg) {
  const row = { season_id: S.sid, leader: a.leader, user_id: a.user_id, team: a.team || [], note: a.note || '', ...patch, updated_by: S.me };
  const ok = await act(() => api.saveAssignment(row), msg);
  if (ok) S.asg = await api.assignments(S.sid);
  return ok;
}
// Re-render, keeping the roster search focused while typing
function rerender() {
  const q = document.activeElement?.matches?.('[data-asg-q]') ? document.activeElement.selectionStart : null;
  route();
  if (q != null) { const el = $('[data-asg-q]'); if (el) { el.focus(); el.setSelectionRange(q, q); } }
}
async function assign(leader, uid) {
  const existing = assignment(uid, leader);
  if (!existing) {
    const team = suggestTeam(owned(uid), leaderOf(season(), leader).weakness || [], pairById, alsoHits(season(), leader, state().active)).map(x => x.pair_id);
    if (!await saveAsg({ leader, user_id: uid }, { team }, t('{n} assigned to {l}.', { n: nameOf(profile(uid)), l: leader }))) return;
  }
  asgEdit = { leader, user_id: uid, q: '', all: false };
  rerender();
}
const asgFromKey = k => { const [leader, uid] = k.split('|'); return assignment(uid, leader); };
const saveAsgNote = debounce((a, note) => saveAsg(a, { note }, t('Note saved.')), 700);

document.addEventListener('change', e => {
  const d = e.target.dataset;
  if (d.asgAdd && e.target.value) assign(d.asgAdd, e.target.value);
  if (d.asgAddLeader && e.target.value) assign(e.target.value, d.asgAddLeader);
});
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-asg-quick],[data-asg-edit],[data-asg-del],[data-asg-pair],[data-asg-suggest],[data-asg-all],[data-asg-done]');
  if (!el) return;
  e.preventDefault();
  const d = el.dataset;
  if (d.asgQuick) { const [leader, uid] = d.asgQuick.split('|'); return assign(leader, uid); }
  if (d.asgEdit) {
    const a = asgFromKey(d.asgEdit);
    asgEdit = isOpen(a) ? null : { leader: a.leader, user_id: a.user_id, q: '', all: false };
    return rerender();
  }
  if (d.asgDel) {
    const a = asgFromKey(d.asgDel);
    if (await act(() => api.removeAssignment(S.sid, a.leader, a.user_id))) { S.asg = await api.assignments(S.sid); if (isOpen(a)) asgEdit = null; rerender(); }
    return;
  }
  const a = asgEdit && assignment(asgEdit.user_id, asgEdit.leader);
  if (!a) return;
  if ('asgDone' in d) { asgEdit = null; return rerender(); }
  if ('asgAll' in d) { asgEdit.all = !asgEdit.all; return rerender(); }
  if ('asgSuggest' in d) {
    const team = suggestTeam(owned(a.user_id), leaderOf(season(), a.leader).weakness || [], pairById, alsoHits(season(), a.leader, state().active)).map(x => x.pair_id);
    if (await saveAsg(a, { team })) rerender();
    return;
  }
  if (d.asgPair) {
    const has = a.team.includes(d.asgPair);
    if (!has && a.team.length >= 3) return toast(t('A team has at most 3 sync pairs.'), true);
    const team = has ? a.team.filter(x => x !== d.asgPair) : [...a.team, d.asgPair];
    if (await saveAsg(a, { team })) rerender();
  }
});
document.addEventListener('input', e => {
  if ('asgQ' in e.target.dataset && asgEdit) { asgEdit.q = e.target.value; rerender(); }
  if ('asgNote' in e.target.dataset && asgEdit) {
    const a = assignment(asgEdit.user_id, asgEdit.leader);
    if (a) { a.note = e.target.value; saveAsgNote(a, e.target.value); }
  }
});

// ═══════════════════════════════════════════════════════════════
//  MEMBERS
// ═══════════════════════════════════════════════════════════════
let memberView = 'list';
function memberRows() {
  const st = state();
  return S.profiles.map(p => {
    const mine = owned(p.id);
    const floors = TYPES.map(ty => towerFloor(p.id, ty));
    const byType = TYPES.map(ty => [ty, mine.filter(x => pairById(x.pair_id)?.type === ty).length]).filter(x => x[1]).sort((a, b) => b[1] - a[1]);
    return { p, pairs: mine.length, ex: mine.filter(x => x.ex).length, sa: mine.filter(x => x.level >= 10).length, byType,
      tower: floors.reduce((a, b) => a + b, 0), top: floors.filter(f => f >= TOWER_TOP).length, season: st?.perMember[p.id], banned: st?.banned.has(p.id) };
  }).sort((a, b) => (b.season?.score || 0) - (a.season?.score || 0) || nameOf(a.p).localeCompare(nameOf(b.p)));
}
// A member's local clock: shown on their card, refreshed by one shared timer (and when the tab comes back)
const clockText = tz => { const c = clockIn(tz, viewTz(), Date.now(), locale()); return `<b>${esc(c.time)}</b>${c.day ? ` <em>${c.day > 0 ? '+' : ''}${c.day}d</em>` : ''} · ${esc(tz)}`; };
const clockHtml = p => validTz(p.timezone) ? `<small class="clock" data-clock="${esc(p.timezone)}">${clockText(p.timezone)}</small>` : `<small class="clock muted">${t('Time zone not set')}</small>`;
const tickClocks = () => document.querySelectorAll('[data-clock]').forEach(el => { el.innerHTML = clockText(el.dataset.clock); });
setInterval(tickClocks, 20000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) tickClocks(); });
function renderMembers() {
  if (memberView === 'types' || (memberView === 'dash' && !isStaff())) memberView = 'list';
  const rows = [...memberRows()].sort((a, b) => (b.p.id === S.me) - (a.p.id === S.me));   // your own card first, the others in their usual order
  const heat = (v, max, ty) => `<td class="heat" style="--h:${Math.min(1, v / max).toFixed(2)};--tc:${TYPE_COLORS[ty]}"><b>${v || '·'}</b></td>`;

  const online = S.profiles.filter(p => S.online?.has(p.id)).length;
  return `<div class="toolbar ph members-bar"><h1>${t('Members')} <small>${t('{n} people', { n: S.profiles.length })}${online ? ` · <span class="on-count"><i class="dot-live"></i>${t('{n} online', { n: online })}</span>` : ''}</small></h1>
    <div class="seg">${[['list', 'Cards'], ['free', 'Who is free'], ['tower', 'Tower by type'], ...(isStaff() ? [['dash', 'Tower dashboard']] : [])].map(([k, l]) => `<button class="${memberView === k ? 'on' : ''}" data-mview="${k}">${t(l)}</button>`).join('')}</div></div>
  ${memberView === 'dash' && isStaff() ? towerDashboard(rows) : memberView === 'free' ? freeMembers() : memberView === 'list' ? `
    <div class="members-tools"><label class="mq">${ico('search')}<input id="member-q" placeholder="${t('Search a member or their favorite pair…')}" value="${esc(memberQ)}" autocomplete="off"></label>
      <div class="seg sm">${[['all', 'Everyone'], ['online', 'Online']].map(([k, l]) => `<button class="${memberFilter === k ? 'on' : ''}" data-mfilter="${k}">${t(l)}</button>`).join('')}</div></div>
    <div id="online-strip">${onlineStrip()}</div>
    <div class="mgrid" id="mgrid">${memberCards(rows)}</div>`
  : `<div class="card scroll"><table class="table heatmap">
    <thead><tr><th>${t('Member')}</th>${TYPES.map(ty => `<th title="${t(ty)}">${img(typeIcon(ty), 'ti', ty)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(r => `<tr><td><a class="who" href="#/member/${r.p.id}">${av(r.p.id, 'xs')}${esc(nameOf(r.p))}</a></td>${TYPES.map(ty => heat(towerFloor(r.p.id, ty), TOWER_TOP, ty)).join('')}</tr>`).join('')}</tbody></table></div>`}`;
}
// ─── Members, social-media style: a card per member (their favorite pair on top, online, local time, bio, a few
// numbers, Message), a search, an "online" filter and the strip of who is online now ───
let memberQ = '', memberFilter = 'all';
function memberCard(r) {
  const p = r.p, x = avatarPair(p.id), fav = x && pairById(x.pair_id), on = !!S.online?.has(p.id), me = p.id === S.me;
  const art = fav ? trainerArt(fav, !!x.ex) : '';
  return `<article class="mcard2 ${r.banned ? 'dim' : ''} ${me ? 'me' : ''}" data-uid="${p.id}" style="--tc:${tc(fav?.type)}">
    <a class="mc-cover ${fav ? '' : 'plain'}" href="#/member/${p.id}" tabindex="-1" aria-hidden="true">${art ? `<img src="${esc(art)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</a>
    <div class="mc-body">
      <a class="mc-av" href="#/member/${p.id}" aria-label="${esc(nameOf(p))}">${av(p.id, 'lg')}<i class="mc-on" ${on ? '' : 'hidden'} title="${t('online')}"></i></a>
      <div class="mc-id"><a class="mc-name" href="#/member/${p.id}">${esc(nameOf(p))}</a>
        <div class="mc-sub">@${esc(p.username)} ${rankTag(p.role)}${me ? ` <span class="badge you">${t('You')}</span>` : ''}${r.banned ? ` <span class="badge bad">${t('locked')}</span>` : ''}</div></div>
      ${fav ? `<div class="mc-fav" title="${t('Favorite sync pair')}">${ico('star')}<span>${esc(pairName(fav))}</span></div>` : ''}
      ${p.note ? `<p class="mc-bio">${esc(p.note)}</p>` : ''}
      <div class="mc-clock">${clockHtml(p)}</div>
      <div class="mc-stats"><div><b>${r.pairs}</b><span>${t('pairs')}</span></div><div><b>${r.ex}</b><span>EX</span></div><div><b>${r.tower}</b><span>${t('floors')}</span></div><div><b>${fmtK(r.season?.score || 0)}</b><span>${t('score')}</span></div></div>
      <div class="mc-actions">${me ? `<a class="btn sm" href="#/member/${p.id}">${ico('edit')} ${t('My profile')}</a>`
        : `<button type="button" class="btn sm primary" data-dm="${p.id}">${ico('chat')} ${t('Message')}</button><a class="btn sm" href="#/member/${p.id}">${t('Profile')}</a>`}</div>
      ${isStaff() ? `<div class="mc-staff"><a href="#/member/${p.id}/pairs">${t('Roster')}</a><a href="#/member/${p.id}/tower">${t('Tower')}</a><a href="#/member/${p.id}/plan">${t('Battle plan')}</a></div>` : ''}
    </div></article>`;
}
function memberCards(rows) {
  const q = memberQ.trim().toLowerCase();
  const list = rows.filter(r => (memberFilter !== 'online' || S.online?.has(r.p.id) || r.p.id === S.me)
    && (!q || `${nameOf(r.p)} ${r.p.username} ${pairName(pairById(avatarPair(r.p.id)?.pair_id)) || ''}`.toLowerCase().includes(q)));
  return list.map(memberCard).join('') || `<p class="muted pad">${memberFilter === 'online' ? t('Nobody else is online right now.') : t('Nobody matches.')}</p>`;
}
function onlineStrip() {
  const ids = S.profiles.filter(p => p.id !== S.me && S.online?.has(p.id));
  if (!ids.length) return '';
  return `<div class="online-strip"><span class="os-h"><i class="dot-live"></i>${t('Online now')}</span><div class="os-list">${ids.map(p => `<a href="#/member/${p.id}" class="os-p" title="${esc(nameOf(p))}">${av(p.id)}<i></i><span>${esc(nameOf(p))}</span></a>`).join('')}</div></div>`;
}
const paintMembers = () => { const g = $('#mgrid'); if (g) g.innerHTML = memberCards(memberRows().sort((a, b) => (b.p.id === S.me) - (a.p.id === S.me))); };
document.addEventListener('input', e => { if (e.target.id === 'member-q') { memberQ = e.target.value; paintMembers(); } });
document.addEventListener('click', e => { const b = e.target.closest('[data-mfilter]'); if (b) { memberFilter = b.dataset.mfilter; route(); } });
// Who is online changes while the page is open: the dots, the strip and (with the filter on) the list follow
document.addEventListener('gym:presence', () => {
  if (!/^#\/members\/?$/.test(location.hash) || memberView !== 'list') return;
  const strip = $('#online-strip'); if (strip) strip.innerHTML = onlineStrip();
  if (memberFilter === 'online') paintMembers();
  else document.querySelectorAll('.mcard2[data-uid]').forEach(c => { const dot = c.querySelector('.mc-on'); if (dot) dot.hidden = !S.online?.has(c.dataset.uid); });
});

// Staff only: members × types with totals, a member search, a type filter and when each row was last updated.
// A missing record shows as "not updated" instead of 0.
const dashFilter = { q: '', types: new Set() };
function towerDashboard(rows) {
  const types = dashFilter.types.size ? TYPES.filter(ty => dashFilter.types.has(ty)) : TYPES;
  const q = dashFilter.q.trim().toLowerCase();
  const list = rows.filter(r => !q || `${nameOf(r.p)} ${r.p.username}`.toLowerCase().includes(q))
    .map(r => ({ r, rec: S.tower.filter(x => x.user_id === r.p.id), sum: types.reduce((a, ty) => a + towerFloor(r.p.id, ty), 0) })).sort((a, b) => b.sum - a.sum);
  const avg = ty => { const v = list.filter(x => x.rec.some(z => z.type === ty)).map(x => towerFloor(x.r.p.id, ty)); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length * 10) / 10 : null; };
  const last = recs => recs.map(x => x.updated_at).filter(Boolean).sort().at(-1);
  return `<div class="card pad filters-row"><input id="dash-q" placeholder="${t('Search members…')}" value="${esc(dashFilter.q)}">
    ${TYPES.map(ty => `<button class="pill ${dashFilter.types.has(ty) ? 'on' : ''}" data-dash-type="${ty}" title="${t(ty)}">${img(typeIcon(ty), 'ti', ty)}</button>`).join('')}
    ${dashFilter.types.size ? `<button class="btn sm ghost" data-dash-clear>${t('All types')}</button>` : ''}</div>
  <div class="card scroll"><table class="table heatmap"><thead><tr><th>${t('Member')}</th>${types.map(ty => `<th title="${t(ty)}">${img(typeIcon(ty), 'ti', ty)}</th>`).join('')}<th class="num">${t('Total')}</th><th>${t('Updated')}</th></tr></thead>
    <tbody>${list.map(({ r, rec, sum }) => `<tr><td><a class="who" href="#/member/${r.p.id}">${av(r.p.id, 'xs')}${esc(nameOf(r.p))}</a></td>
      ${types.map(ty => rec.some(z => z.type === ty) ? `<td class="heat" style="--h:${(towerFloor(r.p.id, ty) / TOWER_TOP).toFixed(2)};--tc:${TYPE_COLORS[ty]}"><b>${towerFloor(r.p.id, ty) || '·'}</b></td>` : `<td class="heat nil" title="${t('not updated')}"><b>—</b></td>`).join('')}
      <td class="num"><b>${sum}</b></td><td class="muted nowrap">${rec.length ? fmtD(last(rec)) : t('not updated')}</td></tr>`).join('')}</tbody>
    <tfoot><tr><th>${t('Average')}</th>${types.map(ty => `<th class="num">${avg(ty) ?? '—'}</th>`).join('')}<th></th><th></th></tr></tfoot></table></div>
  <p class="muted">${t('"—" means the member has not entered that tower yet; it is not counted as 0 in the average.')}</p>`;
}
document.addEventListener('input', e => { if (e.target.id === 'dash-q') { dashFilter.q = e.target.value; const pos = e.target.selectionStart; route(); const el = $('#dash-q'); el?.focus(); el?.setSelectionRange(pos, pos); } });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-dash-type]');
  if (b) { const ty = b.dataset.dashType; dashFilter.types.has(ty) ? dashFilter.types.delete(ty) : dashFilter.types.add(ty); route(); }
  if (e.target.closest('[data-dash-clear]')) { dashFilter.types.clear(); route(); }
});
document.addEventListener('click', e => { const b = e.target.closest('[data-mview]'); if (b) { memberView = b.dataset.mview; route(); } });

// ─── Roster sheet (one per type) ───
// Works like the gym's spreadsheet: every cell is one of the member's own pairs, picked by hand.
// Members fill their own row; the admin and mods can fill anyone's.
let rosterType = null, rosterSort = 'fit', sheetPick = null;   // sheetPick = { uid, slot, q }
function defaultRosterType() {
  const s = season();
  return s?.leaders.flatMap(l => l.weakness || [])[0] || 'Normal';
}
const sheetCells = (uid, ty) => Object.fromEntries(S.sheet.filter(x => x.user_id === uid && x.type === ty).map(x => [x.slot, x.pair_id]));
const ownedWithPair = uid => owned(uid).map(x => ({ ...x, pair: pairById(x.pair_id) })).filter(x => x.pair);

function renderRoster() {
  return `<div class="toolbar ph"><h1>${t('Roster by type')}</h1>
    <p class="muted" style="margin:0">${t('One sheet per type. Click a cell to pick the pair from that member’s roster — members fill their own row, the admin and mods fill anyone’s.')}</p></div>
  ${typeRoster(memberRows())}`;
}
const rosterCell = x => x
  ? `<div class="tc" title="${esc(pairName(x.pair))} · ${esc(x.pair.role)} · ${levelLabel(x.level)}${x.ex ? ' · 6★ EX' : ''}${x.ex_role ? ' · EX Role' : ''}">${ownIcon(x.pair, x, 'sm')}<small>${levelLabel(x.level)}${x.ex_role ? ' <b>EXR</b>' : ''}</small></div>`
  : `<span class="nope" aria-label="${t('none')}">${ico('x')}</span>`;
const tagsFor = (p, ty, slot) => slot.k === 'wtz' ? (p.wtz || []).filter(w => wtzScore(p, ty) >= 2 && (w.includes(ty) || /Sunny|Rain|Sand|Hail|Terrain/.test(w)))
  : slot.k === 'rebuff' ? (p.rebuff || []).filter(r => r === ty || r === 'Weakness').map(r => `${r === 'Weakness' ? t('Weakness') : r} Rebuff ↓`) : [];

// The sheet's columns come in groups; a line marks where each group starts
const slotGroup = k => (['special', 'subspec', 'physical', 'subphys'].includes(k) ? 'dps' : ['wtz', 'rebuff', 'extwtz'].includes(k) ? 'field' : k === 'support' ? 'support' : 'other');
const slotFirst = sl => { const i = SHEET_SLOTS.indexOf(sl); return i > 0 && slotGroup(SHEET_SLOTS[i - 1].k) !== slotGroup(sl.k) ? 'g-first' : ''; };
function typeRoster(rows) {
  const ty = rosterType || defaultRosterType();
  const data = rows.map(r => ({ r, mine: ownedWithPair(r.p.id), cells: sheetCells(r.p.id, ty),
    fit: readiness(owned(r.p.id), towerFloor(r.p.id, ty), ty, pairById).score }))
    .sort(rosterSort === 'name' ? (a, b) => nameOf(a.r.p).localeCompare(nameOf(b.r.p)) : (a, b) => b.fit - a.fit);
  const canFill = data.some(d => canEdit(d.r.p.id));
  const head = SHEET_SLOTS.map(sl => {
    const p = sl.fixed && pairById(sl.fixed());
    return p ? `<th class="core fixed" title="${esc(pairName(p))}">${pairIcon(p, 'xs')}<span>${esc(t(sl.label))}</span></th>` : `<th class="${slotFirst(sl)}" data-g="${slotGroup(sl.k)}" title="${esc(t(sl.hint))}">${esc(t(sl.label))}</th>`;
  }).join('');
  const row = d => SHEET_SLOTS.map((sl, i) => {
    const uid = d.r.p.id;
    if (sl.fixed) return `<td>${rosterCell(d.mine.find(x => x.pair_id === sl.fixed()))}</td>`;
    const has = sl.k in d.cells, v = d.cells[sl.k], edit = canEdit(uid);
    const open = sheetPick && sheetPick.uid === uid && sheetPick.slot === sl.k;
    const body = has ? (v ? rosterCell(d.mine.find(x => x.pair_id === v) || { pair: pairById(v), level: 1 }) : rosterCell(null))
      : edit ? `<span class="sc-add">${ico('plus')}</span>` : '<span class="sc-blank"></span>';
    return `<td class="sc ${slotFirst(sl)} ${open ? 'open' : ''}" data-g="${slotGroup(sl.k)}">${edit
      ? `<button type="button" class="sc-btn" data-sc="${uid}|${sl.k}" title="${esc(t(sl.hint))}">${body}</button>` : body}${open ? sheetPicker(d, ty, sl) : ''}</td>`;
  }).join('');

  return `<div class="pf">
    <div class="tchips">${TYPES.map(x => `<button class="tchip ${x === ty ? 'on' : ''}" data-rtype="${x}" style="--tc:${TYPE_COLORS[x]}" title="${t(x)}">${img(typeIcon(x), 'ti', x)}${esc(t(x))}</button>`).join('')}</div>
    <div class="pf-row">
      ${canFill ? `<button class="btn sm" data-sheet-fill title="${t('Fill the empty cells with each member’s best matching pair')}">${ico('bolt')} ${t('Auto-fill empty cells')}</button>` : ''}
      <span class="muted small">${t('EX WTZ = sets the (EX) weather, terrain or zone for this type · Rebuff = lowers the opponents’ Type Rebuff')}</span>
      <div class="seg sm" style="margin-left:auto">${[['fit', 'Best fit first'], ['name', 'Name A–Z']].map(([k, l]) => `<button class="${rosterSort === k ? 'on' : ''}" data-rsort="${k}">${t(l)}</button>`).join('')}</div>
    </div>
  </div>
  <div class="card scroll sheet-wrap"><table class="table troster" style="--tc:${TYPE_COLORS[ty]}">
    <thead><tr><th>#</th><th>${t('Member')}</th>${head}<th class="num">${t('Tower')}</th></tr></thead>
    <tbody>${data.map((d, i) => `<tr class="${d.r.banned ? 'dim' : ''} ${d.r.p.id === S.me ? 'me' : ''}">
      <td class="rank">${i + 1}</td>
      <td><a class="who" href="#/member/${d.r.p.id}/pairs">${av(d.r.p.id, 'xs')}${esc(nameOf(d.r.p))}</a><small class="muted count">${t('{n} pairs', { n: d.mine.filter(x => x.pair.type === ty).length })}</small></td>
      ${row(d)}<td class="num">${towerFloor(d.r.p.id, ty)}<small class="muted">F</small></td></tr>`).join('')}</tbody></table></div>`;
}

// The dropdown of one cell. It lists the pairs of the sheet's type, with the ones that fit the column
// (Physical, Special, EX WTZ…) on top. A pair of another type is one search away: type its name.
const pickCtx = uid => ({ r: { p: profile(uid) }, mine: ownedWithPair(uid), cells: sheetCells(uid, rosterType || defaultRosterType()) });

function sheetPickList(d, ty, slot) {
  const q = (sheetPick.q || '').trim().toLowerCase();
  const cur = d.cells[slot.k];
  const where = new Map();   // pair → the other columns of this row that already hold it
  for (const [k, v] of Object.entries(d.cells)) if (v && k !== slot.k) (where.get(v) || where.set(v, []).get(v)).push(t(SHEET_SLOTS.find(x => x.k === k)?.label || k));
  for (const sl of SHEET_SLOTS) if (sl.fixed && sl.k !== slot.k && sl.fixed()) (where.get(sl.fixed()) || where.set(sl.fixed(), []).get(sl.fixed())).push(t(sl.label));
  const match = x => !q || `${x.pair.trainer} ${x.pair.pokemon} ${x.pair.type} ${x.pair.role} ${x.pair.alt || ''}`.toLowerCase().includes(q);
  const inType = x => q || x.pair.type === ty;   // other types only show up when the user types something
  // Sub-DPS and "Other" columns are for whatever is left: pairs already placed in this row are filtered out (the cell's own pair stays)
  const isOther = slot.k.startsWith('other'), spare = isOther || slot.k.startsWith('sub'), free = x => !spare || !where.has(x.pair_id) || x.pair_id === cur;
  const fitting = isOther ? [] : rankForSlot(d.mine, ty, slot).filter(x => match(x) && inType(x) && free(x)), inFit = new Set(fitting.map(x => x.pair_id));
  const strongest = (a, b) => pairWeight(b) - pairWeight(a) || a.pair.trainer.localeCompare(b.pair.trainer);
  const sameType = d.mine.filter(x => match(x) && free(x) && !inFit.has(x.pair_id) && x.pair.type === ty).sort(strongest);
  const others = !q ? [] : d.mine.filter(x => match(x) && free(x) && !inFit.has(x.pair_id) && x.pair.type !== ty).sort((a, b) => TYPES.indexOf(a.pair.type) - TYPES.indexOf(b.pair.type) || strongest(a, b));
  const item = (x, why) => {
    const also = where.get(x.pair_id);
    return `<button type="button" class="${x.pair_id === cur ? 'on' : ''}" data-sc-pick="${x.pair_id}">
      ${ownIcon(x.pair, x, 'xs')}<span><b>${esc(x.pair.trainer)}</b><small>${esc(x.pair.pokemon)} · ${esc(roleKey(x.pair.role).replace(/^./, c => c.toUpperCase()))} · ${levelLabel(x.level)}${x.ex ? ' · EX' : ''}${x.ex_role ? ' · EXR' : ''}</small>
      ${why.length ? `<em>${why.map(esc).join(' · ')}</em>` : ''}</span>${also ? `<i>${t('also in {c}', { c: esc(also.join(', ')) })}</i>` : ''}</button>`;
  };
  const group = (title, list, why = () => []) => list.length ? `<div class="sc-sec">${title} <small>${list.length}</small></div>${list.map(x => item(x, why(x))).join('')}` : '';
  const body = group(t('Suggested for {slot}', { slot: esc(t(slot.label)) }), fitting, x => tagsFor(x.pair, ty, slot))
    + group(isOther ? t('Remaining {t} pairs', { t: esc(t(ty)) }) : t('Other {t} pairs', { t: esc(t(ty)) }), sameType, x => tagsFor(x.pair, ty, slot))
    + group(t('Other types'), others, x => tagsFor(x.pair, ty, slot));
  const hint = q ? '' : `<p class="sc-hint">${t('Showing {t} pairs. Type a name to find a pair of another type.', { t: esc(t(ty)) })}</p>`;
  if (body) return body + hint;
  const why = q ? t('Nothing in this roster matches “{q}”.', { q: esc(sheetPick.q) })
    : d.mine.length ? t('No {t} pairs in this roster yet.', { t: esc(t(ty)) }) : t('No sync pairs yet.');
  return `<p class="muted">${why} ${t('A pair must be in the roster first — add it under Sync pairs.')} <a href="#/member/${sheetPick.uid}/pairs">${t('Open roster')}</a></p>${hint}`;
}
function sheetPicker(d, ty, slot) {
  return `<div class="sc-pick" role="listbox">
    <div class="sc-pick-h"><b>${esc(t(slot.label))}</b><small>${esc(nameOf(d.r.p))} · ${esc(t(slot.hint))}</small>
      <input class="sc-q" data-sc-q placeholder="${t('Search {n}’s pairs…', { n: esc(nameOf(d.r.p)) })}" value="${esc(sheetPick.q || '')}" autocomplete="off"></div>
    <div class="sc-list">${sheetPickList(d, ty, slot)}</div>
    <div class="sc-pick-f">
      <button type="button" class="btn sm" data-sc-none>${ico('x')} ${t('None')}</button>
      ${slot.k in d.cells ? `<button type="button" class="btn sm ghost" data-sc-clear>${t('Clear')}</button>` : ''}
    </div></div>`;
}
async function saveCell(uid, slot, pair_id) {
  const ty = rosterType || defaultRosterType();
  const ok = pair_id === undefined
    ? await act(() => api.clearSheetCell(uid, ty, slot))
    : await act(() => api.saveSheetCell({ user_id: uid, type: ty, slot, pair_id, updated_by: S.me }));
  if (ok) { S.sheet = await api.sheet(); sheetPick = null; route(); }
}

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-rtype],[data-rsort],[data-sc],[data-sc-pick],[data-sc-none],[data-sc-clear],[data-sheet-fill]');
  if (!el) {
    if (sheetPick && !e.target.closest('.sc-pick')) { sheetPick = null; if ($('.troster')) route(); }
    return;
  }
  const d = el.dataset;
  if (d.rtype) { rosterType = d.rtype; sheetPick = null; route(); }
  if (d.rsort) { rosterSort = d.rsort; route(); }
  if (d.sc) {
    const [uid, slot] = d.sc.split('|');
    sheetPick = sheetPick && sheetPick.uid === uid && sheetPick.slot === slot ? null : { uid, slot, q: '' };
    route();
    placePick();
    $('.sc-q')?.focus({ preventScroll: true });
  }
  if (d.scPick) saveCell(sheetPick.uid, sheetPick.slot, d.scPick);
  if ('scNone' in d) saveCell(sheetPick.uid, sheetPick.slot, null);
  if ('scClear' in d) saveCell(sheetPick.uid, sheetPick.slot, undefined);
  if ('sheetFill' in d) {
    const ty = rosterType || defaultRosterType();
    const rows = S.profiles.filter(p => canEdit(p.id)).flatMap(p =>
      Object.entries(autoFill(owned(p.id), ty, sheetCells(p.id, ty))).map(([slot, pair_id]) => ({ user_id: p.id, type: ty, slot, pair_id, updated_by: S.me })));
    if (!rows.length) return toast(t('Nothing to fill — every cell with a matching pair is already set.'));
    if (isStaff() && !await ask(t('Fill {n} empty cells on the {t} sheet?', { n: rows.length, t: t(ty) }), { title: t('Auto-fill empty cells'), ok: t('Fill') })) return;
    if (await act(() => api.saveSheetCells(rows), t('Filled {n} cells.', { n: rows.length }))) { S.sheet = await api.sheet(); route(); }
  }
});
// The picker floats above the table (so the table's own scrolling never clips it) and sits next to the cell it belongs to
function placePick() {
  const pick = $('.sc-pick'), btn = sheetPick && $(`[data-sc="${sheetPick.uid}|${sheetPick.slot}"]`);
  if (!pick || !btn) return;
  const r = btn.getBoundingClientRect(), w = Math.min(320, innerWidth - 16);
  pick.style.width = `${w}px`;
  const h = Math.min(pick.offsetHeight, innerHeight - 16), left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8));
  const below = innerHeight - r.bottom - 8, top = below >= h || below >= r.top - 8 ? r.bottom + 4 : r.top - h - 4;
  pick.style.left = `${Math.round(left)}px`; pick.style.top = `${Math.round(Math.max(8, Math.min(top, innerHeight - h - 8)))}px`;
}
addEventListener('resize', () => { if (sheetPick) placePick(); });
addEventListener('scroll', () => { if (sheetPick) placePick(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheetPick) { sheetPick = null; route(); } });
document.addEventListener('input', e => {
  if (!('scQ' in e.target.dataset) || !sheetPick) return;
  sheetPick.q = e.target.value;
  const ty = rosterType || defaultRosterType();
  e.target.closest('.sc-pick').querySelector('.sc-list').innerHTML = sheetPickList(pickCtx(sheetPick.uid), ty, SHEET_SLOTS.find(x => x.k === sheetPick.slot));
  placePick();
});

// ═══════════════════════════════════════════════════════════════
//  MEMBER PROFILE
// ═══════════════════════════════════════════════════════════════
let memberTab = 'pairs', editingInfo = false;
// Roster filters. The shown order is frozen until a filter, the sort or the owned set changes,
// so toggling EX / stars / level never makes a card jump away under the cursor.
const pairFilter = { q: '', types: new Set(), role: '', status: '', sort: 'type' };
let pairOrder = { key: '', ids: [] };
const SORTS = [['type', 'By type'], ['acq', 'Acquisition, newest first'], ['strength', 'Strongest first'], ['name', 'Name A–Z'], ['new', 'Newest first'], ['rarity', 'Base rarity']];
const STATUS = [['', 'All'], ['ex', '6★ EX'], ['noex', 'Not EX yet'], ['low', 'Below 5★'], ['sa', 'Superawakened']];
const ROLE_KEYS = ['strike', 'tech', 'support', 'sprint', 'field', 'multi'];
const statusOk = (x, st) => !st || (st === 'ex' ? x.ex : st === 'noex' ? !x.ex : st === 'low' ? (x.stars || 5) < 5 : x.level > 5);
const pairSort = {
  acq: (a, b) => byAcquisition(a.pair, b.pair) || a.pair.trainer.localeCompare(b.pair.trainer),
  type: (a, b) => TYPES.indexOf(a.pair.type) - TYPES.indexOf(b.pair.type) || byAcquisition(a.pair, b.pair) || a.pair.trainer.localeCompare(b.pair.trainer),
  strength: (a, b) => pairWeight(b) - pairWeight(a) || a.pair.trainer.localeCompare(b.pair.trainer),
  name: (a, b) => a.pair.trainer.localeCompare(b.pair.trainer) || a.pair.pokemon.localeCompare(b.pair.pokemon),
  new: (a, b) => String(b.pair.release || '').localeCompare(String(a.pair.release || '')),
  rarity: (a, b) => a.pair.rarity - b.pair.rarity || (a.stars || 5) - (b.stars || 5) || a.pair.trainer.localeCompare(b.pair.trainer),
};
const MTABS = ['pairs', 'tower', 'plan', 'runs', 'free'];

function renderMember(id = S.me, tab = '') {
  if (MTABS.includes(tab)) memberTab = tab;
  const p = profile(id);
  if (!p) return `<div class="empty card"><h2>${t('Member not found')}</h2><p class="muted">${t('The account may have been deleted.')}</p></div>`;
  const edit = canEdit(id), mine = owned(id);
  const floors = TYPES.reduce((a, ty) => a + towerFloor(id, ty), 0);
  const fav = pairById(avatarPair(id)?.pair_id);
  const nAsg = S.asg.filter(a => a.user_id === id).length;
  const runs = S.runs.filter(r => r.user_id === id), pts = runs.reduce((a, r) => a + (r.score || 0), 0);
  const favMp = avatarPair(id), art = fav ? trainerArt(fav, !!favMp?.ex) : '';
  const local = validTz(p.timezone) ? new Date().toLocaleTimeString(locale(), { timeZone: p.timezone, hour: '2-digit', minute: '2-digit' }) : '';
  const fb = p.facebook ? (/^https?:\/\//i.test(p.facebook) ? `<a class="btn" href="${esc(p.facebook)}" target="_blank" rel="noopener noreferrer">Facebook</a>` : `<span class="pf-tag">Facebook: ${esc(p.facebook)}</span>`) : '';
  const online = S.online?.has(id);
  return `
  <section class="pf" style="--tc:${tc(fav?.type)}">
    <div class="pf-cover ${fav ? '' : 'plain'}">${art ? `<img class="pf-art" src="${esc(art)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
      ${fav ? `<span class="pf-fav" title="${t('Favorite sync pair')}">${ico('star')}${typeTag(fav.type)} ${esc(pairName(fav))}</span>` : ''}
      ${edit ? `<button type="button" class="pf-cover-btn" data-fav-open>${ico(fav ? 'edit' : 'star')}<span>${fav ? t('Change favorite pair') : t('Choose a favorite pair')}</span></button>` : ''}</div>
    <div class="pf-bar">
      <div class="pf-avatar">${av(id, 'xl')}${online ? `<i class="pf-on" title="${t('online')}"></i>` : ''}</div>
      <div class="pf-id">
        <h1>${esc(nameOf(p))} ${rankTag(p.role, true)}</h1>
        <p class="muted">@${esc(p.username)} · ${t('joined {d}', { d: fmtD(p.joined_at) })}${local ? ` · ${t('{t} local time', { t: local })}` : ''}${online ? ` · <span class="pf-online">${t('online')}</span>` : ''}</p>
      </div>
      <div class="pf-actions">
        ${id !== S.me ? `<button class="btn primary" data-dm="${id}">${ico('chat')} ${t('Message')}</button>` : ''}
        ${edit ? `<button class="btn" data-edit-info>${ico('edit')} ${editingInfo ? t('Close') : t('Edit profile')}</button>` : ''}
        ${fb}
      </div>
    </div>
    ${p.note ? `<p class="pf-bio">${esc(p.note)}</p>` : ''}
    <div class="pf-stats">
      <div><b>${mine.length}</b><span>${t('pairs')}</span></div><div><b>${mine.filter(x => x.ex).length}</b><span>6★ EX</span></div>
      <div><b>${mine.filter(x => x.level > 5).length}</b><span>${t('Superawakened')}</span></div><div><b>${floors}</b><span>${t('tower floors')}</span></div>
      <div><b>${runs.length}</b><span>${t('Runs this season')}</span></div><div><b>${fmtK(pts)}</b><span>${t('points')}</span></div>
    </div>
  </section>
  ${isStaff() && id !== S.me ? `<div class="manage">${ico('edit')} ${t('You are managing {n}: changes to their roster, tower and battle plan are saved for them.', { n: esc(nameOf(p)) })}</div>` : ''}
  ${editingInfo && edit ? `<form class="card pad form" id="info-form" style="margin-top:14px">
    <div class="grid3"><label>${t('In-game name')}<input name="display_name" value="${esc(p.display_name)}"></label>
    <label>Facebook<input name="facebook" value="${esc(p.facebook)}"></label>
    <label>${t('Joined')}<input name="joined_at" type="date" value="${esc(p.joined_at)}"></label></div>
    <div class="av-up">${av(id, 'lg')}<div>
      <b>${t('Profile picture')}</b>
      <div class="row"><label class="btn">${ico('plus')} ${t('Upload a photo')}<input type="file" accept="image/*" hidden data-avatar-file></label>
        ${p.avatar_url ? `<button type="button" class="btn ghost" data-avatar-remove>${t('Remove photo')}</button>` : ''}</div>
      <small class="muted">${t('Cropped to a square and saved straight away. Without a photo, your favorite sync pair is your picture.')}</small></div></div>
    <label>${t('Time zone')}<select name="timezone"><option value="">${t('Not set (use this device: {z})', { z: browserTz() })}</option>${[...new Set([p.timezone, ...allTimezones()].filter(Boolean))].map(z => `<option value="${esc(z)}" ${z === p.timezone ? 'selected' : ''}>${esc(z)}</option>`).join('')}</select></label>
    <label>${t('Note')}<textarea name="note" rows="2">${esc(p.note)}</textarea></label>
    <div><button class="btn primary">${t('Save')}</button></div></form>` : ''}
  <div class="toolbar tabs pf-tabs">
    <div class="seg">
      <button class="${memberTab === 'pairs' ? 'on' : ''}" data-mtab="pairs">${t('Sync pairs')} (${mine.length})</button>
      <button class="${memberTab === 'tower' ? 'on' : ''}" data-mtab="tower">${t('Pasio Tower')}</button>
      <button class="${memberTab === 'plan' ? 'on' : ''}" data-mtab="plan">${t('Battle plan')}${nAsg ? ` (${nAsg})` : ''}</button>
      <button class="${memberTab === 'runs' ? 'on' : ''}" data-mtab="runs">${t('Runs this season')}</button>
      <button class="${memberTab === 'free' ? 'on' : ''}" data-mtab="free">${ico('calendar')} ${t('Free time')}</button>
    </div>
    ${!edit ? `<span class="muted">${t('View only — the member, mods and the admin can edit.')}</span>` : ''}
  </div>
  <div id="member-tab">${tabBody(id, edit)}</div>`;
}
const tabBody = (id, edit) => ({ pairs: pairsTab, tower: towerTab, plan: planTab, runs: runsTab, free: freeTab }[memberTab] || pairsTab)(id, edit);

function pairsTab(id, edit) {
  const f = pairFilter;
  const mine = owned(id).map(x => ({ ...x, pair: pairById(x.pair_id) })).filter(x => x.pair);
  const byId = new Map(mine.map(x => [x.pair_id, x]));
  const key = JSON.stringify([id, f.q, [...f.types], f.role, f.status, f.sort, mine.map(x => x.pair_id).sort()]);
  if (pairOrder.key !== key) {
    const q = f.q.trim().toLowerCase();
    pairOrder = { key, ids: mine.filter(x => (!f.types.size || f.types.has(x.pair.type)) && (!f.role || roleKey(x.pair.role) === f.role)
      && statusOk(x, f.status) && (!q || `${x.pair.trainer} ${x.pair.pokemon}`.toLowerCase().includes(q)))
      .sort(pairSort[f.sort]).map(x => x.pair_id) };
  }
  const shown = pairOrder.ids.map(pid => byId.get(pid)).filter(Boolean);
  const count = ty => mine.filter(x => x.pair.type === ty).length;
  const filtered = f.q || f.types.size || f.role || f.status;
  const card = x => ownedCard(x, edit);
  let body;
  if (!shown.length) body = `<p class="muted pad">${mine.length ? t('No sync pair matches these filters.') : t('No sync pairs yet.')}</p>`;
  else if (f.sort === 'type') {
    body = TYPES.filter(ty => shown.some(x => x.pair.type === ty)).map(ty => {
      const list = shown.filter(x => x.pair.type === ty);
      return `<div class="group-h">${img(typeIcon(ty), 'ti', ty)}${esc(t(ty))} <small>${list.length}</small></div><div class="owned-grid">${list.map(card).join('')}</div>`;
    }).join('');
  } else body = `<div class="owned-grid">${shown.map(card).join('')}</div>`;

  return `
  ${edit ? `<div class="card add-pair"><b>${id === S.me ? t('Add a sync pair you own') : t('Add a sync pair {n} owns', { n: esc(nameOf(profile(id))) })}</b>
    <div class="search-box"><input id="own-search" placeholder="${t('Type a trainer or Pokémon name…')}" autocomplete="off"><div class="results" id="own-results"></div></div>
    <button class="btn ${trk.open ? 'primary' : ''}" data-trk-toggle>${ico('plus')} ${t('Import from SyncPairsTracker')}</button></div>
  ${trk.open ? trackerPanel(id) : ''}` : ''}
  <div class="pf">
    <div class="pf-row">
      <label class="search">${ico('search')}<input data-pq placeholder="${t('Search {n} pairs…', { n: mine.length })}" value="${esc(f.q)}" autocomplete="off"></label>
      <label class="sort">${t('Sort')}<select data-psort>${SORTS.map(([k, l]) => `<option value="${k}" ${f.sort === k ? 'selected' : ''}>${t(l)}</option>`).join('')}</select></label>
    </div>
    <div class="tchips">${TYPES.filter(count).map(ty => `<button class="tchip ${f.types.has(ty) ? 'on' : ''}" data-ptype="${ty}" style="--tc:${TYPE_COLORS[ty]}" title="${t(ty)}">${img(typeIcon(ty), 'ti', ty)}${count(ty)}</button>`).join('')}</div>
    <div class="pf-row">
      <div class="seg sm">${['', ...ROLE_KEYS].map(r => `<button class="${f.role === r ? 'on' : ''}" data-prole="${r}">${r ? `${img(roleIcon(r), 'ri')}${t(r[0].toUpperCase() + r.slice(1))}` : t('All roles')}</button>`).join('')}</div>
      <div class="seg sm">${STATUS.map(([k, l]) => `<button class="${f.status === k ? 'on' : ''}" data-pstatus="${k}">${t(l)}</button>`).join('')}</div>
      <span class="count">${t('{a} of {b}', { a: shown.length, b: mine.length })}</span>
      ${filtered ? `<button class="reset" data-preset>${t('Clear filters')}</button>` : ''}
    </div>
  </div>
  ${body}`;
}

// One owned pair = one tile: icon (shows stars / EX), then "4/5 · EXR" underneath.
// Click it to open a small editor: stars (pairs below 5★) → 6★ EX → EX Role, and move level.
let pairEdit = null;
function ownedCard(x, edit) {
  const p = x.pair, stars = x.stars || p.rarity, open = pairEdit === p.id;
  return `<div class="owned tile ${x.level > 5 ? 'sa' : ''} ${open ? 'open' : ''}" data-pair="${p.id}" data-stars="${stars}">
    <button type="button" class="tile-btn" data-tile="${p.id}" title="${esc(pairName(p))} · ${esc(p.role)}${x.ex_role ? ` · EX Role ${esc(p.exRole)}` : ''}">
      ${ownIcon(p, x, 'md')}<span class="cap">${levelLabel(x.level)}${x.ex_role ? '<b>EXR</b>' : ''}</span></button>
    ${open ? pairPop(x, edit) : ''}</div>`;
}
function pairPop(x, edit) {
  const p = x.pair, max = p.maxBonus, stars = x.stars || p.rarity;
  const starBtns = [1, 2, 3, 4, 5].map(n => {
    const base = n <= p.rarity;
    return `<button type="button" class="${n <= stars ? 'on' : ''} ${base ? 'base' : 'up'}" ${edit && !base ? `data-own-star="${n}"` : 'disabled'}
      title="${base ? t('Base rarity {n}★', { n: p.rarity }) : t('Raise to {n}★', { n })}">${ico('star')}</button>`;
  }).join('');
  return `<div class="pop" role="dialog">
    <div class="pop-h"><b>${esc(p.trainer)}</b><small>${esc(p.pokemon)}</small>
      <span class="o-tags">${typeTag(p.type)}${roleTag(p.role)}</span></div>
    <div class="o-ctl">
      ${p.rarity < 5 ? `<span class="stars" title="${t('Raise the stars to 5★ to unlock 6★ EX')}">${starBtns}</span>` : ''}
      <button class="tog ex ${x.ex ? 'on' : ''}" data-own="${p.id}" data-k="ex" ${edit && stars >= 5 ? '' : 'disabled'} title="${stars < 5 ? t('Raise to 5★ first') : t('6★ EX unlocked')}">EX</button>
      ${p.exRole ? `<button class="tog ${x.ex_role ? 'on' : ''}" data-own="${p.id}" data-k="ex_role" ${edit ? '' : 'disabled'} title="EX Role: ${esc(p.exRole)}">${img(roleIcon(p.exRole, true), 'ri')}</button>` : ''}
      <select data-own="${p.id}" data-k="level" ${edit ? '' : 'disabled'} title="${t('Move level')}${max === 10 ? ' · ' + t('6/5–10/5 = Superawakened') : ''}">
        ${Array.from({ length: max }, (_, i) => i + 1).map(l => `<option value="${l}" ${l === x.level ? 'selected' : ''}>${levelLabel(l)}</option>`).join('')}</select>
      ${edit ? `<button class="x" data-own-del="${p.id}" aria-label="${t('Remove')}" title="${t('Remove')}">${ico('x')}</button>` : ''}
    </div>
    ${stars < 5 ? `<p class="o-hint">${edit ? t('Tap the 5th star to raise this pair to 5★. Then 6★ EX unlocks.') : t('Needs 5★ before 6★ EX.')}</p>` : ''}</div>`;
}
// Keep the editor inside the window
function placePop() {
  const pop = $('.tile.open .pop');
  if (!pop) return;
  const r = pop.getBoundingClientRect();
  if (r.right > innerWidth - 8) pop.style.left = `${-(r.right - innerWidth + 8)}px`;
  if (r.left < 8) pop.style.left = `${8 - r.left}px`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-tile]');
  if (b) { pairEdit = pairEdit === b.dataset.tile ? null : b.dataset.tile; redrawTab(); return; }
  if (pairEdit && !e.target.closest('.tile.open')) { pairEdit = null; if ($('#member-tab')) redrawTab(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && pairEdit) { pairEdit = null; redrawTab(); } });

// ─── Import a SyncPairsTracker backup into the roster ───
const trk = { open: false, text: '', replace: false };
function trkPlan(uid) {
  const parsed = parseTrackerBackup(trk.text);
  if (parsed.error) return { parsed };
  const { rows, unknown } = trackerRows(parsed.entries, pairByTrackerKey);
  const have = new Map(owned(uid).map(x => [x.pair_id, x]));
  const seen = new Set(rows.map(r => r.pair_id));
  const fresh = rows.filter(r => !have.has(r.pair_id)).length;
  const changed = rows.filter(r => { const h = have.get(r.pair_id); return h && (h.level !== r.level || (h.stars || 0) !== r.stars || !!h.ex !== r.ex || !!h.ex_role !== r.ex_role); }).length;
  const dropped = [...have.keys()].filter(id => !seen.has(id));
  return { parsed, rows: rows.filter((r, i) => rows.findIndex(x => x.pair_id === r.pair_id) === i), unknown, fresh, changed, dropped };
}
function trkPreview(uid) {
  if (!trk.text.trim()) return `<p class="muted">${t('Nothing pasted yet.')}</p>`;
  const plan = trkPlan(uid);
  if (plan.parsed.error) return `<p class="form-err">${plan.parsed.error === 'json' ? t('That is not a SyncPairsTracker backup — copy it with the tracker’s Export button.') : t('No sync pairs found in that backup.')}</p>`;
  return `<p><b>${t('{n} sync pairs recognised', { n: plan.rows.length })}</b> · ${t('{a} new, {b} changed, {c} unchanged', { a: plan.fresh, b: plan.changed, c: plan.rows.length - plan.fresh - plan.changed })}
    ${plan.unknown.length ? `<br><span class="muted">${t('{n} entries are not in the pair list and were skipped.', { n: plan.unknown.length })}</span>` : ''}
    ${trk.replace && plan.dropped.length ? `<br><span class="warn">${t('{n} pairs of this roster are not in the backup and will be removed.', { n: plan.dropped.length })}</span>` : ''}</p>`;
}
function trackerPanel(uid) {
  return `<div class="card pad trk">
    <h3>${t('Import from SyncPairsTracker')}</h3>
    <ol><li>${t('Open the tracker, tick your sync pairs and press')} <b>Export</b> — ${t('it copies a backup to your clipboard.')} <a href="${POMA}" target="_blank" rel="noopener">${t('Open the tracker')}</a></li>
      <li>${t('Paste it below. Levels, stars, 6★ EX and EX Role come along.')}</li></ol>
    <textarea id="trk-text" rows="4" placeholder='{"002|0095":"4|3|0|000|0|0", …}' spellcheck="false">${esc(trk.text)}</textarea>
    <div class="row"><button class="btn sm" data-trk-paste>${t('Paste from clipboard')}</button>
      <div class="seg sm"><button class="${trk.replace ? '' : 'on'}" data-trk-mode="merge">${t('Add & update')}</button><button class="${trk.replace ? 'on' : ''}" data-trk-mode="replace">${t('Replace roster')}</button></div></div>
    <div id="trk-preview">${trkPreview(uid)}</div>
    <div class="row"><button class="btn primary" data-trk-go>${t('Import')}</button><button class="btn ghost" data-trk-toggle>${t('Cancel')}</button></div>
  </div>`;
}
document.addEventListener('input', e => {
  if (e.target.id !== 'trk-text') return;
  trk.text = e.target.value;
  $('#trk-preview').innerHTML = trkPreview(memberId());
});
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-trk-toggle],[data-trk-paste],[data-trk-mode],[data-trk-go]');
  if (!el) return;
  const uid = memberId(), d = el.dataset;
  if ('trkToggle' in d) { trk.open = !trk.open; if (!trk.open) trk.text = ''; redrawTab(); }
  if ('trkPaste' in d) {
    try { trk.text = await navigator.clipboard.readText(); } catch { return toast(t('Could not read the clipboard — paste into the box instead.'), true); }
    redrawTab();
  }
  if (d.trkMode) { trk.replace = d.trkMode === 'replace'; redrawTab(); }
  if ('trkGo' in d) {
    const plan = trkPlan(uid);
    if (plan.parsed.error || !plan.rows.length) return toast(t('Paste a SyncPairsTracker backup first.'), true);
    if (trk.replace && plan.dropped.length && !await ask(t('Replace the roster? {n} pairs that are not in the backup will be removed.', { n: plan.dropped.length }), { title: t('Replace roster'), ok: t('Replace roster'), danger: true })) return;
    let rows = plan.rows.map(r => ({ user_id: uid, ...r }));
    // A pair out so recently that the database does not list it yet: staff add it; a member's import leaves it out
    try {
      const have = new Set(await api.catalogIds()), late = rows.filter(r => !have.has(r.pair_id));
      if (late.length && isStaff()) await api.syncCatalog(catalogRows());
      else if (late.length) { rows = rows.filter(r => have.has(r.pair_id)); toast(t('{n} sync pairs are too new for the gym\'s list and were skipped; a mod or the admin opening the app adds them.', { n: late.length }), true); }
    } catch { /* the import says what went wrong */ }
    if (!rows.length) return;
    if (await act(async () => { await api.upsertMemberPairs(rows); if (trk.replace && plan.dropped.length) await api.deleteMemberPairs(uid, plan.dropped); },
      t('Imported {n} sync pairs ({a} new, {b} updated).', { n: rows.length, a: plan.fresh, b: plan.changed }))) {
      [S.mp, S.asg, S.sheet] = await Promise.all([api.memberPairs(), S.sid ? api.assignments(S.sid) : [], api.sheet()]);
      Object.assign(trk, { open: false, text: '' });
      redrawTab();
    }
  }
});

// The tower overview as a PNG to show off: a card with the player, their totals and one tile per tower.
// Pictures (type icons, the player's photo) are loaded with CORS so the canvas can still be saved; if one cannot be loaded the card is drawn without it.
const loadImg = src => new Promise(res => { if (!src) return res(null); const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
async function towerCanvas(id) {
  const p = profile(id), W = 1080, pad = 56, cols = 3, rows = Math.ceil(TYPES.length / cols), tileW = (W - pad * 2 - 24 * (cols - 1)) / cols, tileH = 150, top = 330, H = top + rows * (tileH + 20) + 120;
  const owned0 = avatarPair(id), pair = owned0 && pairById(owned0.pair_id);
  const [avatar, ...icons] = await Promise.all([loadImg(p?.avatar_url || (pair && pairImage(pair, owned0.ex, owned0.stars))), ...TYPES.map(ty => loadImg(typeIcon(ty)))]);
  const dpr = 2, cv = document.createElement('canvas');
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d'); g.scale(dpr, dpr);
  const acc = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#e83a2a';
  const font = (w, px) => { g.font = `${w} ${px}px "Nunito", system-ui, -apple-system, "Segoe UI", sans-serif`; };
  const total = TYPES.reduce((a, ty) => a + towerFloor(id, ty), 0), cleared = TYPES.filter(ty => towerFloor(id, ty) >= TOWER_TOP).length, max = TYPES.length * TOWER_TOP;
  // background
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#1a2447'); bg.addColorStop(.55, '#0f1530'); bg.addColorStop(1, '#161029');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.globalAlpha = .06; g.fillStyle = '#fff'; for (let y = 0; y < H; y += 12) g.fillRect(0, y, W, 6); g.globalAlpha = 1;
  g.fillStyle = acc; g.fillRect(0, 0, W, 10);
  // player
  const cx = pad + 70, cy = 142;
  g.save(); g.beginPath(); g.arc(cx, cy, 70, 0, 7); g.clip();
  if (avatar) g.drawImage(avatar, cx - 70, cy - 70, 140, 140); else { g.fillStyle = '#2b3866'; g.fillRect(cx - 70, cy - 70, 140, 140); g.fillStyle = '#fff'; font(800, 64); g.textAlign = 'center'; g.fillText((nameOf(p) || '?')[0].toUpperCase(), cx, cy + 22); g.textAlign = 'left'; }
  g.restore(); g.lineWidth = 6; g.strokeStyle = '#ffd54a'; g.beginPath(); g.arc(cx, cy, 70, 0, 7); g.stroke();
  g.fillStyle = '#fff'; font(900, 54); g.fillText(nameOf(p).slice(0, 20), pad + 170, 135);
  g.fillStyle = '#9fb0e8'; font(700, 26); g.fillText(`${(window.GYM_CONFIG || {}).gymName || ''}${(window.GYM_CONFIG || {}).gymName ? ' · ' : ''}Pasio Tower`, pad + 172, 178);
  // totals
  const bx = pad, by = 236, bw = W - pad * 2;
  g.fillStyle = 'rgba(255,255,255,.08)'; rr(g, bx, by, bw, 64, 20); g.fill();
  const stat = (x, big, small) => { g.fillStyle = '#ffd54a'; font(900, 40); g.fillText(big, x, by + 44); const w = g.measureText(big).width; g.fillStyle = '#b9c4ee'; font(700, 22); g.fillText(small, x + w + 10, by + 43); };
  stat(bx + 26, `${cleared}/${TYPES.length}`, 'towers cleared'); stat(bx + 420, `${total}/${max}`, 'floors');
  g.fillStyle = '#ffd54a'; font(900, 30); g.textAlign = 'right'; g.fillText(`${Math.round(total / max * 100)}%`, bx + bw - 26, by + 42); g.textAlign = 'left';
  // one tile per tower
  TYPES.forEach((ty, i) => {
    const col = i % cols, row = Math.floor(i / cols), x = pad + col * (tileW + 24), y = top + row * (tileH + 20), f = towerFloor(id, ty), has = S.tower.some(r => r.user_id === id && r.type === ty), c = TYPE_COLORS[ty] || '#888', done = f >= TOWER_TOP;
    const t0 = g.createLinearGradient(x, y, x + tileW, y + tileH); t0.addColorStop(0, `${c}55`); t0.addColorStop(1, 'rgba(15,21,48,.9)');
    g.fillStyle = t0; rr(g, x, y, tileW, tileH, 22); g.fill();
    g.lineWidth = done ? 5 : 2; g.strokeStyle = done ? '#ffd54a' : `${c}aa`; rr(g, x, y, tileW, tileH, 22); g.stroke();
    if (icons[i]) g.drawImage(icons[i], x + 18, y + 16, 44, 44); else { g.fillStyle = c; g.beginPath(); g.arc(x + 40, y + 38, 20, 0, 7); g.fill(); }
    g.fillStyle = '#fff'; font(800, 28); g.fillText(t(ty), x + 74, y + 48);
    g.textAlign = 'right'; g.fillStyle = has ? '#fff' : '#7d88b3'; font(900, has ? 46 : 26); g.fillText(has ? String(f) : '—', x + tileW - 22 - (has ? 62 : 0), y + 108);
    if (has) { g.fillStyle = '#9fb0e8'; font(700, 24); g.fillText('/ 40', x + tileW - 22, y + 106); }
    g.textAlign = 'left';
    g.fillStyle = 'rgba(255,255,255,.14)'; rr(g, x + 22, y + 118, tileW - 44, 14, 7); g.fill();
    if (f) { g.fillStyle = done ? '#ffd54a' : c; rr(g, x + 22, y + 118, Math.max(14, (tileW - 44) * f / TOWER_TOP), 14, 7); g.fill(); }
    if (done) { g.fillStyle = '#ffd54a'; font(900, 22); g.fillText('★ CLEARED', x + 22, y + 100); }
  });
  g.fillStyle = '#7d88b3'; font(600, 22);
  g.fillText(`${new Date().toLocaleDateString(locale(), { day: '2-digit', month: 'short', year: 'numeric', timeZone: viewTz() })}`, pad, H - 40);
  g.textAlign = 'right'; g.fillText('Pokémon Masters EX · Pasio Tower', W - pad, H - 40); g.textAlign = 'left';
  return cv;
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-tower-img]');
  if (!b) return;
  const id = b.dataset.towerImg;
  b.disabled = true;
  try {
    await shareImage(b.dataset.mode, async () => { const canvas = await towerCanvas(id); return new Promise(res => canvas.toBlob(res, 'image/png')); }, `pasio-tower-${profile(id)?.username || id}.png`, { t, toast });
  } finally { b.disabled = false; }
});
// The tracker: how many towers are cleared, how many floors, and one tile per type. Floors are typed as numbers (no slider, nothing to scroll by accident).
function towerTab(id, edit) {
  const total = TYPES.reduce((a, ty) => a + towerFloor(id, ty), 0), cleared = TYPES.filter(ty => towerFloor(id, ty) >= TOWER_TOP).length, max = TYPES.length * TOWER_TOP;
  return `<section class="tw-sum card pad"><div class="tw-big"><b>${cleared}</b><small>/ ${TYPES.length} ${t('towers cleared')}</small></div><div class="tw-big"><b>${total}</b><small>/ ${max} ${t('floors')}</small></div>
      <div class="tw-bar"><i style="width:${total / max * 100}%"></i></div>
      <div class="row"><button class="btn" data-tower-img="${id}" data-mode="save">${ico('out')} ${t('Save as image')}</button><button class="btn ghost" data-tower-img="${id}" data-mode="copy">${t('Copy image')}</button></div></section>
    ${edit ? `<p class="muted tw-hint">${t('Type the floor you reached in each tower, 0 to 40. It saves when you leave the box.')}</p>` : ''}
    <div class="tower-grid">${TYPES.map(ty => {
    const f = towerFloor(id, ty), has = S.tower.some(r => r.user_id === id && r.type === ty);
    return `<div class="card tw ${f >= TOWER_TOP ? 'top' : ''}" style="--tc:${TYPE_COLORS[ty]}">
      <div class="tw-head">${typeTag(ty)}${f >= TOWER_TOP ? `<span class="tw-done">★ ${t('Cleared')}</span>` : ''}</div>
      <div class="tw-val">${edit
        ? `<input class="tw-n" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="2" autocomplete="off" value="${has ? f : ''}" placeholder="0" data-tower="${ty}" aria-label="${t('{type} tower floor', { type: t(ty) })}">`
        : `<b>${has ? f : '—'}</b>`}<small>/ ${TOWER_TOP}</small>${edit && f < TOWER_TOP ? `<button type="button" class="tw-max" data-tower-max="${ty}" title="${t('Cleared all 40 floors')}">40</button>` : ''}</div>
      <div class="meter"><i style="width:${f / TOWER_TOP * 100}%"></i></div>
    </div>`;
  }).join('')}</div>`;
}

function planTab(id) {
  const s = season();
  if (!s) return `<p class="muted pad">${t('No Gym Battle season yet')}</p>`;
  const mine = S.asg.filter(a => a.user_id === id);
  const free = s.leaders.filter(l => !mine.some(a => a.leader === l.name));
  return `<p class="lead">${t('Which Gym Leaders {n} fights in {s}, and with which sync pairs from their own roster.', { n: esc(nameOf(profile(id))), s: esc(s.name) })}</p>
  <div class="squad" style="max-width:760px">${mine.map(a => squadRow(a, true)).join('') || `<p class="muted">${t('Not assigned to any Gym Leader yet.')}</p>`}</div>
  ${isStaff() && free.length ? `<div class="assign-new" style="margin-top:10px"><select data-asg-add-leader="${id}"><option value="">+ ${t('Assign to a Gym Leader…')}</option>${free.map(l => `<option value="${esc(l.name)}">${esc(l.name)}</option>`).join('')}</select></div>` : ''}`;
}

function runsTab(id) {
  const list = S.runs.filter(r => r.user_id === id), st = state();
  return list.length ? `<div class="card list">${list.map(runLine).join('')}</div>
    <p class="muted">${t('{s} points · {t} of {g} tickets', { s: fmtN(list.reduce((a, r) => a + r.score, 0)), t: list.reduce((a, r) => a + r.tickets, 0), g: st?.granted ?? 0 })}</p>`
    : `<p class="muted pad">${t('No runs in the selected season.')}</p>`;
}

const memberId = () => location.hash.split('/')[2] || S.me;
// ─── Favorite sync pair: picked from the member's roster; it sets their picture (without a photo) and their cover ───
function favPicker(id) {
  const p = profile(id), mine = owned(id).map(x => ({ x, pr: pairById(x.pair_id) })).filter(o => o.pr)
    .sort((a, b) => (b.x.pair_id === p.avatar) - (a.x.pair_id === p.avatar) || pairName(a.pr).localeCompare(pairName(b.pr)));
  if (!mine.length) return `<p class="muted">${t('Add sync pairs to the roster first: the favorite is picked from it.')}</p>`;
  return `<div class="fav-search search">${ico('search')}<input id="fav-q" placeholder="${t('Search a trainer, Pokémon or type…')}" autocomplete="off"></div>
    <div class="fav-grid" id="fav-grid">${mine.map(({ x, pr }) => `<button type="button" class="fav-opt ${x.pair_id === p.avatar ? 'on' : ''}" data-fav-pick="${esc(x.pair_id)}"
      data-name="${esc(`${pairName(pr)} ${pr.type} ${t(pr.type)}`.toLowerCase())}" style="--tc:${tc(pr.type)}">${ownIcon(pr, x, 'md')}<span>${esc(pairName(pr))}</span>${x.pair_id === p.avatar ? `<i>${ico('check')}</i>` : ''}</button>`).join('')}</div>
    ${p.avatar ? `<button type="button" class="btn ghost sm fav-none" data-fav-pick="">${t('No favorite pair')}</button>` : ''}`;
}
document.addEventListener('click', async e => {
  if (e.target.closest('[data-fav-open]')) { showSheet(t('Favorite sync pair'), favPicker(memberId())); setTimeout(() => document.getElementById('fav-q')?.focus({ preventScroll: true }), 60); return; }
  const b = e.target.closest('[data-fav-pick]');
  if (!b) return;
  const id = memberId(), pick = b.dataset.favPick;
  if (!await act(() => api.updateProfile(id, { avatar: pick }), pick ? t('Favorite pair saved: {p}.', { p: pairName(pairById(pick)) }) : t('Favorite pair removed.'))) return;
  S.profiles = await api.profiles();
  document.querySelector('.dlg-wrap [data-dlg=yes]')?.click();
  route();
});
document.addEventListener('input', e => {
  if (e.target.id !== 'fav-q') return;
  const q = e.target.value.trim().toLowerCase();
  document.querySelectorAll('#fav-grid .fav-opt').forEach(o => { o.hidden = !!q && !o.dataset.name.includes(q); });
});
const redrawTab = () => { $('#member-tab').innerHTML = tabBody(memberId(), canEdit(memberId())); placePop(); };

// Save one owned pair and redraw in place (the frozen order keeps the card where it is)
async function saveOwned(uid, pid, patch) {
  const row = await act(() => api.upsertMemberPair({ user_id: uid, pair_id: pid, ...patch }));
  if (row) { putPair(row); redrawTab(); }
}
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-mtab],[data-ptype],[data-prole],[data-pstatus],[data-preset],[data-edit-info],[data-own-add],[data-own-del],[data-own-star],.tog[data-own]');
  if (!el) return;
  const uid = memberId(), d = el.dataset;
  // the tab goes into the address too: an address that names a tab (a link to someone's tower) would otherwise win on every redraw
  if (d.mtab) { memberTab = d.mtab; asgEdit = null; forgetDraft(); history.replaceState(null, '', `#/member/${memberId()}/${d.mtab}`); route(); }
  if (d.ptype) { pairFilter.types.has(d.ptype) ? pairFilter.types.delete(d.ptype) : pairFilter.types.add(d.ptype); redrawTab(); }
  if ('prole' in d) { pairFilter.role = d.prole; redrawTab(); }
  if ('pstatus' in d) { pairFilter.status = d.pstatus; redrawTab(); }
  if ('preset' in d) { Object.assign(pairFilter, { q: '', role: '', status: '' }); pairFilter.types.clear(); redrawTab(); }
  if ('editInfo' in d) { editingInfo = !editingInfo; route(); }
  if (d.ownAdd) {
    const row = await act(() => api.upsertMemberPair({ user_id: uid, pair_id: d.ownAdd, level: 1 }), t('Added {p}.', { p: pairName(pairById(d.ownAdd)) }));
    if (row) {
      putPair(row); route(); $('#own-search')?.focus();
    }
  }
  if (d.ownDel) {
    if (!await ask(t('Remove {p} from the owned list?', { p: pairName(pairById(d.ownDel)) }), { title: t('Remove sync pair'), ok: t('Remove'), danger: true })) return;
    if (await act(() => api.deleteMemberPair(uid, d.ownDel))) { dropPair(uid, d.ownDel); [S.asg, S.sheet] = await Promise.all([S.sid ? api.assignments(S.sid) : [], api.sheet()]); redrawTab(); }
  }
  if (d.ownStar) {
    const pid = el.closest('[data-pair]').dataset.pair, cur = ownedPair(uid, pid), p = pairById(pid);
    const n = +d.ownStar, now = cur.stars || p.rarity;
    const stars = n === now ? Math.max(p.rarity, n - 1) : n;   // click the top star again to step back
    saveOwned(uid, pid, stars < 5 ? { stars, ex: false } : { stars });
  }
  if (el.classList.contains('tog')) {
    const cur = ownedPair(uid, d.own), on = !cur[d.k];
    saveOwned(uid, d.own, { [d.k]: on });
  }
});
document.addEventListener('change', async e => {
  const el = e.target;
  if (el.dataset.own && el.dataset.k === 'level') saveOwned(memberId(), el.dataset.own, { level: +el.value });
  if ('psort' in el.dataset) { pairFilter.sort = el.value; redrawTab(); }
  if (el.dataset.tower) {   // a typed number, kept within 0–40, saved when the box is left
    const floor = Math.max(0, Math.min(TOWER_TOP, Math.round(Number(el.value)) || 0));
    if (await act(() => api.upsertTower({ user_id: memberId(), type: el.dataset.tower, floor }), t('{type} tower: floor {n}', { type: t(el.dataset.tower), n: floor }))) {
      S.tower = await api.tower(); redrawTab();
    }
  }
});
// Click a floor number to type it: select it so typing replaces it
document.addEventListener('focusin', e => { if (e.target.classList?.contains('tw-n')) e.target.select(); });
document.addEventListener('keydown', e => { if (e.target.classList?.contains('tw-n') && e.key === 'Enter') e.target.blur(); });
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-tower-max]');
  if (!b) return;
  if (await act(() => api.upsertTower({ user_id: memberId(), type: b.dataset.towerMax, floor: TOWER_TOP }), t('{type} tower: floor {n}', { type: t(b.dataset.towerMax), n: TOWER_TOP }))) { S.tower = await api.tower(); redrawTab(); }
});
document.addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.tower) {   // digits only; the bar follows while typing
    el.value = el.value.replace(/\D/g, '').slice(0, 2);
    el.closest('.tw').querySelector('.meter i').style.width = `${Math.min(TOWER_TOP, +el.value || 0) / TOWER_TOP * 100}%`;
  }
  if ('pq' in el.dataset) {
    pairFilter.q = el.value;
    const pos = el.selectionStart;
    redrawTab();
    const n = $('[data-pq]'); n.focus(); n.setSelectionRange(pos, pos);
  }
  if (el.id === 'own-search') {
    const have = new Set(owned(memberId()).map(x => x.pair_id));
    const q = el.value.trim().toLowerCase();
    const res = q.length < 2 ? [] : PAIRS().filter(p => !have.has(p.id) && `${p.trainer} ${p.pokemon}`.toLowerCase().includes(q)).slice(0, 12);
    $('#own-results').innerHTML = res.map(p => `<button type="button" data-own-add="${p.id}">${pairIcon(p, 'xs')}<span>${esc(pairName(p))}</span>${typeTag(p.type)}<small>${t('up to {n}/5', { n: p.maxBonus })}</small></button>`).join('')
      || (q.length >= 2 ? `<p class="muted">${t('Nothing found (or already owned).')}</p>` : '');
  }
});
// Profile photo: crop the middle square to 256 px in the browser, then upload
async function squarePhoto(file, size = 256) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const side = Math.min(bmp.width, bmp.height), c = Object.assign(document.createElement('canvas'), { width: size, height: size });
  c.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
  return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error(t('Could not read that image.')))), 'image/webp', 0.86));
}
document.addEventListener('change', async e => {
  if (!('avatarFile' in e.target.dataset) || !e.target.files?.[0]) return;
  const file = e.target.files[0];
  if (!file.type.startsWith('image/')) return toast(t('Please choose an image file.'), true);
  if (file.size > 12e6) return toast(t('That image is too large (12 MB max).'), true);
  const done = await act(async () => api.uploadAvatar(memberId(), await squarePhoto(file)), t('Photo saved.'));
  if (done) { S.profiles = await api.profiles(); route(); }
});
document.addEventListener('click', async e => {
  if (!e.target.closest('[data-avatar-remove]')) return;
  if (await act(() => api.removeAvatar(memberId()), t('Photo removed.'))) { S.profiles = await api.profiles(); route(); }
});
document.addEventListener('submit', async e => {
  if (e.target.id !== 'info-form') return;
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  if (await act(() => api.updateProfile(memberId(), f), t('Profile saved.'))) { S.profiles = await api.profiles(); editingInfo = false; route(); }
});

// ═══════════════════════════════════════════════════════════════
//  ACCOUNT
// ═══════════════════════════════════════════════════════════════
function renderSettings() {
  const a = getAppearance();
  return `<div class="toolbar ph"><h1>${t('Settings')}</h1></div>
  <section class="card pad settings">
    <h2 class="title">${t('Style')}</h2>
    <div class="style-grid">${STYLES.map(x => `
      <button class="style-card ${a.style === x.id ? 'on' : ''}" data-set-style="${x.id}">
        <span class="preview" data-style="${x.id}" data-theme="${document.documentElement.dataset.theme}" data-accent="${a.accent}" data-gb="${a.gb}">
          <span class="pv"><span class="pv-s">${mascotHead(mascotId(), a.mascotStyle === 'auto' ? (PIXEL_STYLES.includes(x.id) ? 'pixel' : 'modern') : a.mascotStyle)}</span></span></span>
        <b>${x.name}</b><small>${t(x.note)}</small></button>`).join('')}</div>
    <div class="set-row"><span>${t('Mode')}</span>
      <div class="seg">${MODES.map(([k, l]) => `<button class="${a.mode === k ? 'on' : ''}" data-set-mode="${k}">${k === 'light' ? ico('sun') : k === 'dark' ? ico('moon') : ''}${t(l)}</button>`).join('')}</div></div>
    ${a.style === 'gameboy' ? `<div class="set-row"><span>${t('Screen colour')}</span>
      <div class="swatches">${GB_SCREENS.map(x => `<button class="swatch ${a.gb === x.id ? 'on' : ''}" data-set-gb="${x.id}" style="--sw:${x.color}" title="${t(x.name)}" aria-label="${t(x.name)}"></button>`).join('')}</div></div>` : `<div class="set-row"><span>${t('Accent')}</span>
      <div class="swatches">${ACCENTS.map(x => `<button class="swatch ${a.accent === x.id ? 'on' : ''}" data-set-accent="${x.id}" style="--sw:${x.color}" title="${t(x.name)}" aria-label="${t(x.name)}"></button>`).join('')}</div></div>`}
    <div class="set-row"><span>${t('Mascot')}</span>
      <div class="mascot-set">
        <div class="mascot-pick">${[...MASCOTS.map(m => [m.id, m.name]), ['off', t('Off')]].map(([k, l]) => `<button class="${a.mascot === k || (k === 'kai' && !MASCOTS.some(m => m.id === a.mascot) && a.mascot !== 'off') ? 'on' : ''}" data-set-mascot="${k}">${k === 'off' ? `<span class="m-off">${ico('x')}</span>` : mascotHead(k, a.mascotStyle)}<span>${esc(l)}</span></button>`).join('')}</div>
        <div class="seg sm">${MASCOT_STYLES.map(([k, l]) => `<button class="${a.mascotStyle === k ? 'on' : ''}" data-set-mstyle="${k}">${t(l)}</button>`).join('')}</div>
      </div></div>
    <div class="set-row"><span>${t('Language')}</span>${langSelect()}</div>
  </section>
  <section class="card pad section push-set"><h2 class="title">${ico('bell')} ${t('App and notifications')}</h2>${appRows()}</section>
  <div class="cols section">
    <form class="card pad form" id="pw-form"><h2 class="title">${t('Change password')}</h2>
      <label>${t('New password')}<input name="pw" type="password" minlength="8" autocomplete="new-password" required></label>
      <label>${t('Repeat it')}<input name="pw2" type="password" minlength="8" autocomplete="new-password" required></label>
      <div><button class="btn primary">${t('Change password')}</button></div><p class="form-err" id="pw-err"></p></form>
    <div class="card pad"><h2 class="title">${t('Signed in')}</h2>
      <p class="row">${av(S.me)} <b>${esc(nameOf(meP()))}</b> (@${esc(meP().username)}) ${rankTag(meP().role, true)}</p>
      <div class="row"><a class="btn" href="#/member/${S.me}">${ico('users')} ${t('My profile, pairs & tower')}</a><button class="btn ghost" data-signout>${ico('out')} ${t('Sign out')}</button></div></div>
  </div>`;
}
document.addEventListener('click', e => {
  const el = e.target.closest('[data-set-style],[data-set-mode],[data-set-accent],[data-set-gb],[data-set-mascot],[data-set-mstyle]');
  if (!el) return;
  const d = el.dataset;
  applyAppearance(d.setStyle ? { style: d.setStyle } : d.setMode ? { mode: d.setMode } : d.setMascot ? { mascot: d.setMascot } : d.setMstyle ? { mascotStyle: d.setMstyle } : d.setGb ? { gb: d.setGb } : { accent: d.setAccent });
  showMascot();
  if (d.setMascot && d.setMascot !== 'off') companion.greet(t(MASCOTS.find(m => m.id === d.setMascot).cry[1]));
  route();
});
document.addEventListener('submit', async e => {
  if (e.target.id !== 'pw-form') return;
  e.preventDefault();
  const f = new FormData(e.target);
  if (f.get('pw') !== f.get('pw2')) { $('#pw-err').textContent = t('The passwords do not match.'); return; }
  if (await act(() => api.changePassword(f.get('pw')), t('Password changed.'))) e.target.reset();
});
// "Message" on a member's profile: straight into the conversation with them
document.addEventListener('click', e => {
  const b = e.target.closest('[data-dm]');
  if (b) loadChat().then(m => m.openDirect(b.dataset.dm)).catch(() => toast(t('The chat could not be reached. Try again later.'), true));
});
document.addEventListener('click', async e => {
  if (!e.target.closest('[data-signout]')) return;
  await pushOff({ quiet: true });   // the next member on this device is not told the last one's messages
  await api.signOut();
  chatMod?.stopChat();
  stopRunsLive();
  S.me = null;
  location.hash = '#/login';
  route();
});

// ═══════════════════════════════════════════════════════════════
//  ADMIN
// ═══════════════════════════════════════════════════════════════
let adminTab = 'seasons', newAccount = null;

// How full the chat is, and what happens when it fills up: past the live limit the oldest messages are packed into
// compressed batches (still readable), past the archive budget the oldest batches go. The admin sets the numbers.
const CHAT_FIELDS = [['live_limit_mb', 'Pack old messages above (MB)', 'any'], ['live_target_mb', 'Pack down to (MB)', 'any'], ['keep_recent', 'Always keep the newest, per conversation', '1'],
  ['archive_after_days', 'Also pack messages older than (days, 0 = never)', '1'], ['archive_limit_mb', 'Archive budget: drop the oldest batches above (MB)', 'any'], ['hard_limit_mb', 'Last fuse: refuse new messages above (MB)', 'any']];
function chatStorageCard(u) {
  const s = u.settings, mb = b => (b / 1048576).toFixed(b < 10485760 ? 2 : 1);
  const meter = (used, limit) => { const p = Math.min(100, used / (limit * 1048576) * 100); return `<span class="cu-bar ${p >= 90 ? 'bad' : p >= 70 ? 'warn' : ''}"><i style="width:${p.toFixed(1)}%"></i></span>`; };
  const ratio = u.archive_bytes && u.archive_raw_bytes ? (u.archive_raw_bytes / u.archive_bytes).toFixed(1) : null;
  const r = u.last_result || {};
  return `<div class="card pad" id="chat-usage"><h2 class="title">${t('Chat storage')}</h2>
    <div class="cu-row"><b>${t('Messages in use')}</b>${meter(u.live_bytes, s.live_limit_mb)}<span>${t('{a} of {b} MB · {n} messages', { a: mb(u.live_bytes), b: s.live_limit_mb, n: fmtN(u.live_messages) })}</span></div>
    <div class="cu-row"><b>${t('Archive (compressed)')}</b>${meter(u.archive_bytes, s.archive_limit_mb)}<span>${t('{a} of {b} MB · {n} messages in {k} batches', { a: mb(u.archive_bytes), b: s.archive_limit_mb, n: fmtN(u.archive_messages), k: u.archive_batches })}${ratio ? ` · ${t('{r}× smaller', { r: ratio })}` : ''}${u.oldest_archived ? ` · ${t('since {d}', { d: fmtD(u.oldest_archived) })}` : ''}</span></div>
    <p class="muted">${t('On disk with indexes: {a} MB. Pictures are counted separately, in file storage.', { a: mb(u.disk_bytes) })}</p>
    <p>${u.last_run_at ? t('Last run {d}: {a} messages packed, {b} old batches dropped.', { d: fmtDT(u.last_run_at), a: fmtN(r.archived || 0), b: fmtN(r.dropped_batches || 0) }) : t('Not run yet.')}
      <span class="muted">${u.cron ? t('It runs every hour, and at once when a new message finds the chat over its limit.') : t('It runs when a new message finds the chat over its limit (the hourly job is not available on this database).')}</span></p>
    ${isAdmin() ? `<form class="form" id="chat-settings-form"><div class="grid3">${CHAT_FIELDS.map(([k, label, step]) => `<label>${t(label)}<input name="${k}" type="number" min="${step === 'any' ? '0.001' : '0'}" step="${step}" value="${esc(s[k])}" required></label>`).join('')}</div>
      <div class="row"><button class="btn primary">${t('Save')}</button><button type="button" class="btn" data-chat-archive-now>${t('Archive now')}</button><p class="form-err" id="chat-settings-err"></p></div></form>`
    : `<p class="muted">${CHAT_FIELDS.map(([k, label]) => `${t(label)}: <b>${esc(s[k])}</b>`).join(' · ')}</p>`}
    <p class="muted">${t('When the messages in use pass their limit, the oldest are packed into compressed batches (they stay readable when scrolling up, but can no longer be changed). When the archive passes its budget, its oldest batches are deleted for good. The rest of the app is never affected.')}</p></div>`;
}
document.addEventListener('submit', async e => {
  if (e.target.id !== 'chat-settings-form') return;
  e.preventDefault();
  const f = Object.fromEntries(CHAT_FIELDS.map(([k]) => [k, +e.target[k].value]));
  const err = $('#chat-settings-err');
  if (!(f.live_target_mb < f.live_limit_mb)) { err.textContent = t('“Pack down to” must be below “Pack old messages above”.'); return; }
  if (f.hard_limit_mb < f.live_limit_mb) { err.textContent = t('The last fuse cannot be below the packing limit.'); return; }
  if (await act(() => api.chatSaveSettings(f), t('Saved.'))) route();
});
document.addEventListener('click', async e => {
  if (!e.target.closest('[data-chat-archive-now]')) return;
  const r = await act(() => api.chatArchiveNow());
  if (r) { toast(r.skipped ? t('Another run is going; try again in a moment.') : t('{a} messages packed, {b} old batches dropped.', { a: fmtN(r.archived || 0), b: fmtN(r.dropped_batches || 0) })); chatMod?.forgetThreads(); route(); }
});
const genPassword = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');

function renderAdmin() {
  if (!isStaff()) return `<div class="empty card">${t('Only the admin and mods can open this page.')}</div>`;
  return `<div class="toolbar ph"><h1>${t('Admin')}</h1><div class="seg">
    <button class="${adminTab === 'seasons' ? 'on' : ''}" data-atab="seasons">${t('Gym Battle seasons')}</button>
    ${isAdmin() ? `<button class="${adminTab === 'accounts' ? 'on' : ''}" data-atab="accounts">${t('Accounts')}</button>` : ''}
    <button class="${adminTab === 'catalog' ? 'on' : ''}" data-atab="catalog">${t('Pair catalog')}</button>
    <button class="${adminTab === 'data' ? 'on' : ''}" data-atab="data">${t('Data updates')}${freshnessIssues() ? ` <span class="badge bad">${freshnessIssues()}</span>` : ''}</button>
    <button class="${adminTab === 'activity' ? 'on' : ''}" data-atab="activity">${t('Activity')}</button>
  </div></div><div id="admin-body"><p class="muted">${t('Loading…')}</p></div>`;
}
after.admin = async () => {
  if (!isStaff()) return;
  const body = $('#admin-body');
  if (adminTab === 'seasons') body.innerHTML = adminSeasons();
  if (adminTab === 'accounts' && isAdmin()) body.innerHTML = adminAccounts();
  if (adminTab === 'catalog') body.innerHTML = `<div class="card pad"><h2 class="title">${t('Pair catalog')}</h2>
    <p>${t('The database has {a} sync pairs; the tracker ({v}) lists {b}.', { a: `<b>${await api.catalogCount()}</b>`, b: `<b>${PAIRS().length}</b>`, v: esc(catalogVersion()) })}</p>
    <p class="muted">${t('Sync again after a game update so members can add the new pairs.')}</p>
    <button class="btn primary" data-sync-catalog>${t('Sync {n} pairs', { n: PAIRS().length })}</button></div>`;
  if (adminTab === 'data') {
    body.innerHTML = dataFreshness();
    const u = await api.chatUsage().catch(() => null);
    if (u && adminTab === 'data') body.insertAdjacentHTML('beforeend', chatStorageCard(u));
  }
  if (adminTab === 'activity') {
    const list = await api.activity();
    body.innerHTML = `<div class="card scroll"><table class="table"><thead><tr><th>${t('When')}</th><th>${t('Who')}</th><th>${t('What')}</th><th>${t('Details')}</th></tr></thead>
      <tbody>${list.map(a => `<tr><td class="muted nowrap">${fmtDT(a.at)}</td><td>${esc(a.actor_name)}</td><td><span class="badge">${esc(a.action)}</span></td>
        <td class="muted">${esc(activityText(a))}</td></tr>`).join('') || `<tr><td colspan="4" class="muted">${t('Nothing yet.')}</td></tr>`}</tbody></table></div>`;
  }
};
function activityText(a) {
  const d = a.detail || {};
  if (a.action.startsWith('runs.')) return `${d.member_name || ''} · ${d.leader || ''} · round ${d.round ?? ''} · ${fmtN(d.score)}`;
  if (a.action.startsWith('account.')) return `${d.username || d.display_name || d.user_id || ''}${d.role ? ' → ' + d.role : ''}`;
  if (a.action.startsWith('seasons.')) return d.name || '';
  if (a.action.startsWith('profiles.')) return d.display_name || d.username || '';
  return JSON.stringify(d).slice(0, 120);
}

function adminSeasons() {
  const s = season();
  return `<div class="cols">
  <div class="card pad seasons-card"><h2 class="title">${t('Gym Battle seasons')}</h2>
    <p class="muted">${t('Gym Battles are events of the game: each season is made from the datamine by itself, with its dates, Gym Leaders, rules and tickets, and the running one is the battle going on or the next one. Here the gym sets its own target score.')}</p>
    <div class="season-list">${S.seasons.map(x => `<form class="season-row" data-season-target="${x.id}">
      <div class="season-main">${x.is_active ? '<i class="dot"></i>' : ''}<b>${esc(x.name)}</b><br><small class="muted">${t('{n} leaders', { n: x.leaders.length })} · ${fmtDT(x.battle_start)} → ${fmtDT(x.battle_end)}</small></div>
      <label class="season-target"><small>${t('Target score (e.g. Top 100)')}</small><input name="target" type="number" min="0" step="1" value="${x.target_score ?? ''}" placeholder="—"></label>
      <div class="acts"><button class="btn sm">${t('Save')}</button></div></form>`).join('') || `<p class="muted">${t('No seasons yet.')}</p>`}</div>
  </div>
  ${s ? `<div class="card pad"><h2 class="title">${t('Lock members in {s}', { s: esc(s.name) })}</h2><p class="muted">${t('Locked members cannot log new runs and do not count toward the combined score.')}</p>
      <div class="chips">${S.profiles.map(p => {
        const banned = S.sm.some(m => m.user_id === p.id && m.banned);
        return `<button class="pill ${banned ? 'bad' : ''}" data-ban="${p.id}">${ico(banned ? 'lock' : 'unlock')} ${esc(nameOf(p))}</button>`;
      }).join('')}</div></div>` : ''}</div>`;
}

function adminAccounts() {
  return `<div class="cols">
  <form class="card pad form" id="account-form"><h2 class="title">${t('New account')}</h2>
    <p class="muted" style="margin:0">${t('The new member signs in with this username and temporary password, then changes the password and fills in their pairs and tower.')}</p>
    <div class="grid3"><label>${t('Username')}<input name="username" required pattern="[a-z0-9_.\\-]{3,32}" placeholder="${t('lowercase, digits, _ . -')}"></label>
      <label>${t('In-game name')}<input name="display_name"></label>
      <label>${t('Role')}<select name="role"><option value="member">${t('Member')}</option><option value="mod">${t('Mod')}</option><option value="admin">${t('Admin')}</option></select></label></div>
    <label>${t('Temporary password')}<div class="row"><input name="password" required minlength="8" value="${genPassword()}"><button type="button" class="btn sm ghost" data-genpw>${t('New one')}</button></div></label>
    <div><button class="btn primary">${t('Create account')}</button></div>
    ${newAccount ? `<div class="handoff">${ico('check')} ${t('Send this to {n}:', { n: `<b>${esc(newAccount.display_name || newAccount.username)}</b>` })}
      <code>${t('Link')}: ${esc(location.href.split('#')[0].split('?')[0])}\n${t('Username')}: ${esc(newAccount.username)}\n${t('Password')}: ${esc(newAccount.password)}</code></div>` : ''}
    <p class="form-err" id="account-err"></p>
  </form>
  <div class="card pad"><h2 class="title">${t('Accounts')} (${S.profiles.length})</h2>
    <div class="scroll"><table class="table"><tbody>${S.profiles.map(p => `<tr>
      <td><span class="who">${av(p.id, 'xs')}<span><b>${esc(nameOf(p))}</b><br><small class="muted">@${esc(p.username)}</small></span></span></td>
      <td>${p.id === S.me ? rankTag(p.role, true) : `<select data-role="${p.id}">${['member', 'mod', 'admin'].map(r => `<option value="${r}" ${r === p.role ? 'selected' : ''}>${rankName(r)}</option>`).join('')}</select>`}</td>
      <td class="acts">${p.id === S.me ? '' : `<button class="btn sm ghost" data-resetpw="${p.id}">${t('Reset password')}</button><button class="btn sm danger" data-deluser="${p.id}">${t('Delete')}</button>`}</td></tr>`).join('')}</tbody></table></div>
    <p class="muted">${t('Delete the account when a member leaves: their pairs and tower go, their runs keep their name.')}</p>
  </div></div>`;
}

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-atab],[data-sync-catalog],[data-ban],[data-genpw],[data-resetpw],[data-deluser]');
  if (!el) return;
  if (el.dataset.atab) { adminTab = el.dataset.atab; route(); }
  if ('syncCatalog' in el.dataset) { el.disabled = true; if (await act(() => api.syncCatalog(catalogRows()), t('Pair catalog synced.'))) after.admin(); }
  if (el.dataset.ban) {
    const banned = S.sm.some(m => m.user_id === el.dataset.ban && m.banned);
    if (await act(() => api.setBanned(S.sid, el.dataset.ban, !banned))) { S.sm = await api.seasonMembers(S.sid); after.admin(); }
  }
  if ('genpw' in el.dataset) el.closest('form').password.value = genPassword();
  if (el.dataset.resetpw) {
    const p = profile(el.dataset.resetpw), pw = genPassword();
    if (!await ask(t('Reset the password of {n}? The new one will be: {pw}', { n: nameOf(p), pw }), { title: t('Reset password'), ok: t('Reset password') })) return;
    if (await act(() => api.adminUsers({ action: 'reset_password', user_id: p.id, password: pw }))) await showText(t('New password — send it to the member:'), { title: t('New password'), value: pw });
  }
  if (el.dataset.deluser) {
    const p = profile(el.dataset.deluser);
    if (await askText(t('Delete the account of {n}? Their pairs and tower are removed; their runs keep their name.\nType the username "{u}" to confirm:', { n: nameOf(p), u: p.username }), { title: t('Delete account'), ok: t('Delete'), danger: true, label: t('Username'), expect: p.username }) !== p.username) return;
    if (await act(() => api.adminUsers({ action: 'delete', user_id: p.id }), t('Deleted {n}.', { n: nameOf(p) }))) { await loadAll(); route(); }
  }
});
document.addEventListener('change', async e => {
  if (e.target.dataset.role) {
    if (await act(() => api.adminUsers({ action: 'set_role', user_id: e.target.dataset.role, role: e.target.value }), t('Role changed.'))) { S.profiles = await api.profiles(); route(); }
  }
});
document.addEventListener('submit', async e => {
  if (e.target.id === 'account-form') {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    f.username = f.username.trim().toLowerCase();
    if (await act(() => api.adminUsers({ action: 'create', ...f }), t('Created account {u}.', { u: f.username }))) {
      newAccount = f;
      S.profiles = await api.profiles();
      route();
    }
  }
  if (e.target.dataset.seasonTarget) {
    e.preventDefault();
    const id = +e.target.dataset.seasonTarget, v = e.target.target.value.trim();
    if (await act(() => api.updateSeason(id, { target_score: v === '' ? null : Math.max(0, Math.round(+v)) }), t('Target score saved.'))) { S.seasons = await api.seasons(); route(); }
  }
});

// ─── Boot ───────────────────────────────────────────────────
// chat.html: the sync pairs (for the pictures), the gyms (for the leaders of the battle channels), the members, their
// pairs and the battles; nothing of the run logs, the gems or the events
async function bootChatEntry() {
  await Promise.all([loadCatalog(), loadGyms()]);
  setApi(await createApi());
  S.me = await api.session();
  if (S.me) {
    [S.profiles, S.mp, S.seasons] = await Promise.all([api.profiles(), api.memberPairs(), api.seasons()]);
    startChat();
  }
  if (S.me && !/^#\/(chat|battle)(\/|$)/.test(location.hash)) history.replaceState(null, '', '#/chat');
}
(async () => {
  applyAppearance();
  companion = mountCompanion($('#companion'), { getTips: mascotTips, t });
  showMascot();
  renderHeader('');
  try {
    if (CHAT_ENTRY) await bootChatEntry();
    else await Promise.all([loadCatalog(), loadGyms(), loadPairMap(), fetch('data/gems-sheet.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).then(j => { S.gemSheet = j; }).catch(() => {}), fetch('data/gems-datamine.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).then(j => { S.gemData = j; }).catch(() => {}), fetch('data/clears.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).then(j => { S.clears = j; }).catch(() => {}), fetch('data/events.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).then(j => { S.events = j; }).catch(() => {}), fetch('data/sync-status.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).then(j => { S.syncStatus = j; }).catch(() => {})]);
    if (!CHAT_ENTRY) {
      await Promise.all([loadTags(), loadUpcoming()]);
      setApi(await createApi());
      S.me = await api.session();
      if (S.me) { await loadAll(); autoCatalog(); syncSeasons(); startChat(); }
    }
  } catch (e) {
    view.innerHTML = `<div class="empty card"><h2>${t('Could not load')}</h2><p class="muted">${esc(e.message)}</p></div>`;
    return;
  }
  route();
  if (S.me) setTimeout(greet, 800);
})();
