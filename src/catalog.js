/* ═══════════════════════════════════════════════════════════════
   Game data the app reads at runtime (nothing is copied into this repo):
   · Sync pairs + icons — PoMasters Sync Pairs Tracker (pomasters.github.io)
   · Gym Battle definitions — PMEX Dex build (data/gyms.json)
   ═══════════════════════════════════════════════════════════════ */

import { makeDexLookup } from './pairmap.js';
import { fromTracker, trainerLabel } from './tracker-format.js';
import { pinIds } from './pairids.js';
const CFG = window.GYM_CONFIG || {};
export const POMA = (CFG.pomastersUrl || 'https://pomasters.github.io/SyncPairsTracker/').replace(/\/?$/, '/');
// ?dex=<url> points at another Dex build (handy for local development)
export const DEX = (new URLSearchParams(location.search).get('dex') || CFG.dexUrl || 'https://kietto03.github.io/pmex-supez-dex/').replace(/\/?$/, '/');

export const TYPES = ['Normal', 'Fire', 'Water', 'Electric', 'Grass', 'Ice', 'Fighting', 'Poison', 'Ground',
  'Flying', 'Psychic', 'Bug', 'Rock', 'Ghost', 'Dragon', 'Dark', 'Steel', 'Fairy'];
export const TYPE_COLORS = {
  Normal: '#9fa19f', Fire: '#e62829', Water: '#2980ef', Electric: '#fac000', Grass: '#3fa129', Ice: '#3dcef3',
  Fighting: '#ff8000', Poison: '#9141cb', Ground: '#915121', Flying: '#81b9ef', Psychic: '#ef4179', Bug: '#91a119',
  Rock: '#afa981', Ghost: '#704170', Dragon: '#5060e1', Dark: '#624d4e', Steel: '#60a1b8', Fairy: '#ef70ef',
  Stellar: '#38b6c8',   // the Tera type of Terapagos: not one of the 18, so not in TYPES
};
export const ROLES = ['Strike', 'Tech', 'Support', 'Sprint', 'Field', 'Multi'];

// Icons from the tracker (role / type / EX)
// Stellar is not an ordinary type: the tracker has no icon for it, so it is drawn here (a star on a prism)
const STELLAR_ICON = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff7b9c"/><stop offset=".25" stop-color="#ffc857"/><stop offset=".5" stop-color="#6be585"/><stop offset=".75" stop-color="#4fc3f7"/><stop offset="1" stop-color="#a779ff"/></linearGradient></defs><circle cx="32" cy="32" r="30" fill="url(#g)"/><circle cx="32" cy="32" r="30" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="3"/><path d="M32 12l5.6 12.4 13.4 1.4-10 9 2.9 13.2L32 41.2 20.1 48l2.9-13.2-10-9 13.4-1.4z" fill="#fff"/></svg>')}`;
export const typeIcon = t => (t === 'Stellar' ? STELLAR_ICON : `${POMA}images/type_${String(t).toLowerCase()}.png`);
export const roleIcon = (r, ex = false) => `${POMA}images/role_${ex ? 'ex_' : ''}${roleKey(r)}.png`;
export const roleKey = r => String(r || '').toLowerCase().replace(/\s*\(.*\)/, '');
export const EX_ICON = `${POMA}images/icon_role_ex.png`;
export const PLACEHOLDER = `${POMA}images/empty.png`;

const slug = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');


let pairs = [], byId = new Map(), version = '', trackerIndex = new Map();
export const PAIRS = () => pairs;
export const pairById = id => byId.get(id);
export const pairByTrackerKey = key => trackerIndex.get(key);
export const catalogVersion = () => version;
export const pairName = p => (p ? `${p.trainer} & ${p.pokemon}` : '?');
// Icons are named …_3.png / _4.png / _5.png / _EX.png: pick the one for the member's star level
export function pairImage(p, ex = false, stars = null) {
  if (!p) return PLACEHOLDER;
  if (p.upcoming) return p.icon || PLACEHOLDER;   // a coming pair: its trainer's Dex sprite
  const find = tag => p.images.find(s => s.endsWith(`_${tag}.png`));
  const src = (ex && find('EX')) || find(ex ? 5 : stars || p.rarity) || p.images[0];
  return src ? POMA + src : PLACEHOLDER;
}

// The list is ~750 KB: show the copy kept by the browser at once and refresh it in the background for the next visit
async function fetchCatalog() {
  const url = `${POMA}js/syncpairs.json`;
  let store = null;
  try { store = await caches.open('pmex-catalog'); } catch { /* private window: no cache, plain fetch */ }
  const fresh = fetch(url, { cache: 'no-cache' }).then(async r => {
    if (!r.ok) throw new Error(`Sync pair list unavailable (${r.status})`);
    const copy = r.clone(), data = await r.json();
    if (store) store.put(url, copy).catch(() => {});   // kept for the next visit; never holds this one up
    return data;
  });
  const hit = store && await store.match(url).catch(() => null);
  if (hit) { fresh.catch(() => {}); try { return await hit.json(); } catch { /* damaged copy: wait for the network */ } }
  return fresh;
}

// Pinned ids (src/pairids.js): the site reads data/pair-ids.json; the tools pass the file themselves
async function fetchPinned() {
  try { const r = await fetch('data/pair-ids.json', { cache: 'no-cache' }); return r.ok ? (await r.json()).ids || {} : {}; } catch { return {}; }
}
export async function loadCatalog({ pinned } = {}) {
  const [json, pins] = await Promise.all([fetchCatalog(), pinned ? Promise.resolve(pinned) : fetchPinned()]);
  version = json.VERSION || '';
  const raw = (json.SYNCPAIRS || []).map(fromTracker);
  // Stable ids from the names; the rare clash (same pair in another form) adds the internal Pokémon id
  const base = raw.map(p => slug(`${p.trainerAlt} ${p.trainerName} ${p.pokemonName} ${(p.pokemonForm || []).join(' ')}`));
  const clash = new Set(base.filter((id, i) => base.indexOf(id) !== i));
  const made = raw.map((p, i) => (clash.has(base[i]) ? `${base[i]}-${slug(p.internalPokemonName || String(i))}` : base[i]));
  const idOf = pinIds(raw, made, pins);   // a pair renamed by the tracker keeps the id it had
  dexLookup = null;
  pairs = raw.map((p, i) => ({
    id: idOf[i],
    trainer: trainerLabel(p.trainerName, p.trainerAlt),
    trainerName: p.trainerName,
    region: p.syncPairRegion || '',
    alt: p.trainerAlt || '',
    pokemon: p.pokemonName,
    type: p.pokemonType,
    weakness: p.pokemonWeak,
    role: p.syncPairRole,
    exRole: p.syncPairRoleEX || '',
    rarity: +p.syncPairRarity || 5,          // base stars (3–5); members raise it to 5★ before 6★ EX
    maxBonus: p.syncPairSuperawakening ? 10 : 5,
    exPose: !!p.syncPairEXPose,
    iTrainer: p.internalTrainerName || '', iPoke: p.internalPokemonName || '',   // names of the pictures at pmrandom (src/art.js)
    dex: p.dexNumber, pnum: p.pokemonNumber,   // SyncPairsTracker backups are keyed by "<dex>|<pnum>"
    release: p.releaseDate,
    acquisition: p.syncPairAcquisition,
    themes: p.themes || [],
    images: p.images || [],
  }));
  // The tracker occasionally lists the very same pair twice: keep the first
  const seen = new Set();
  const first = new Map();
  pairs = pairs.filter(p => (first.has(p.id) ? false : (first.set(p.id, p), seen.add(p.id))));
  byId = new Map(pairs.map(p => [p.id, p]));
  trackerIndex = new Map();
  for (const [i, p] of raw.entries()) trackerIndex.set(`${p.dexNumber}|${p.pokemonNumber}`, first.get(idOf[i]));
  raw.forEach((p, i) => { rawIds.set(p, idOf[i]); });
  lastRaw = raw;
  return pairs;
}
// The tracker's entries and their ids, as last loaded (for tools/build-pair-ids.mjs)
let lastRaw = [];
const rawIds = new Map();
export const trackerEntries = () => lastRaw.map(p => ({ p, id: rawIds.get(p) }));

// Pairs of a new version the tracker does not list yet (data/upcoming.json, tools/build-upcoming.mjs): shown in the Sync
// Grid as "coming", never owned nor saved; one the tracker lists in the meantime is the tracker's again
let upcoming = [];
export const UPCOMING = () => upcoming;
export async function loadUpcoming() {
  let list = [];
  try { const r = await fetch('data/upcoming.json', { cache: 'no-cache' }); if (r.ok) list = (await r.json()).pairs || []; } catch { /* optional */ }
  const listed = new Set(pairs.map(dexIdOf).filter(Boolean));
  upcoming = list.filter(u => u.dexId && !listed.has(u.dexId) && !byId.has(u.id))
    .map(u => ({ ...u, upcoming: true, images: [], themes: [], alt: '', trainerName: u.trainer, iTrainer: '', iPoke: '', icon: u.icon ? DEX + u.icon : '' }));
  for (const u of upcoming) byId.set(u.id, u);
  return upcoming;
}

// Rows for public.pair_catalog
export const catalogRows = () => pairs.map(p => ({
  id: p.id, trainer: p.trainer, pokemon: p.pokemon, type: p.type || '', role: p.role || '',
  ex_role: p.exRole, rarity: p.rarity, max_bonus: p.maxBonus,
}));

// ─── Battle tags (from the Dex): what weather / terrain / zone a pair sets, which Type Rebuffs it lowers ───
export async function loadTags() {
  let tags = {};
  try { const res = await fetch(`${DEX}data/pair-tags.json`, { cache: 'no-cache' }); if (res.ok) tags = await res.json(); } catch { /* optional */ }
  for (const p of pairs) {
    const tg = tags[`${p.trainer}|${p.pokemon}`.toLowerCase()];
    p.wtz = tg?.wtz || [];
    p.rebuff = tg?.rebuff || [];
  }
}
// The weather / terrain / zone that powers up a type
const TYPE_FIELD = { Fire: 'Sunny', Water: 'Rain', Rock: 'Sandstorm', Ground: 'Sandstorm', Steel: 'Sandstorm', Ice: 'Hail',
  Electric: 'Electric Terrain', Grass: 'Grassy Terrain', Psychic: 'Psychic Terrain', Fairy: 'Misty Terrain' };
// 3 = sets the EX version for this type, 2 = sets it, 1 = sets some other weather / terrain / zone
export function wtzScore(p, type) {
  const own = [`${type} Zone`, TYPE_FIELD[type]].filter(Boolean);
  if ((p.wtz || []).some(w => own.some(o => w === `EX ${o}`))) return 3;
  if ((p.wtz || []).some(w => own.includes(w))) return 2;
  return p.wtz?.length ? 1 : 0;
}
export const rebuffs = (p, type) => (p.rebuff || []).some(r => r === type || r === 'Weakness');

// catalog pair → the id of its file in the Dex build. The Dex publishes the index with every build (data/pair-index.json),
// so a new pair is found as soon as the Dex has it; data/pair-map.json is the copy kept in this repo as a fallback.
let pairMap = {}, pairVariants = {};   // Dex "<trainer>|<pokémon>" → pair file id; names shared by several files → all of them
export async function loadPairMap() {
  for (const url of [`${DEX}data/pair-index.json`, 'data/pair-map.json']) {
    try { const r = await fetch(url, { cache: 'no-cache' }); if (r.ok) { const j = await r.json(), m = j.pairs; if (m && Object.keys(m).length > 300) { pairMap = m; pairVariants = j.variants || {}; dexLookup = null; return; } } } catch { /* try the next one */ }
  }
}
// Tracker names and Dex names differ a little: the matching is in src/pairmap.js (built when the catalog and the map are both there)
let dexLookup = null;
export const dexIdOf = p => {
  if (p?.upcoming) return p.dexId;
  if (!dexLookup) dexLookup = makeDexLookup(pairMap, pairs, pairVariants);
  return dexLookup(p);
};
// ─── Full detail of one pair (moves, passives, stats, grid) — one small script per pair in the Dex build ───
const pending = new Map(), details = new Map();
export function loadPairDetail(id) {
  if (details.has(id)) return details.get(id);
  if (!window.PMEX_PAIR_LOADED) window.PMEX_PAIR_LOADED = (pid, data) => pending.get(pid)?.(data);
  const p = new Promise((resolve, reject) => {
    const el = Object.assign(document.createElement('script'), { src: `${DEX}data/pairs/${encodeURIComponent(id)}.js`, async: true });
    const done = fn => v => { clearTimeout(timer); pending.delete(id); el.remove(); fn(v); };
    const timer = setTimeout(() => done(reject)(new Error('timeout')), 20000);
    pending.set(id, done(resolve));
    el.onerror = () => done(reject)(new Error('missing'));
    document.head.append(el);
  });
  details.set(id, p);
  p.catch(() => details.delete(id));   // a failed load may be tried again
  return p;
}

// ─── Gym Battles (from the Dex) ───
let gyms = [], gymsMeta = { builtAt: null, versions: [] };
export const GYMS = () => gyms;
export const GYMS_META = () => gymsMeta;   // when the Dex build was made and which game versions it covers
export async function loadGyms() {
  try {
    const res = await fetch(`${DEX}data/gyms.json`, { cache: 'no-cache' });
    const j = res.ok ? await res.json() : {};
    gyms = j.gyms || [];
    gymsMeta = { builtAt: j.builtAt || null, versions: j.versions || [] };
  } catch { gyms = []; }
  return gyms;
}

const utc = s => (s ? new Date(s + (s.endsWith('Z') ? '' : 'Z')).toISOString() : null);   // datamine times are UTC

// A Gym Battle's key: its name without a "(…)" the game may add at its end ("Pasio Gym Battle No. 5 (Details)").
// The database knows seasons the same way (public.gym_key).
export const gymKey = name => String(name || '').replace(/\s*\([^()]*\)\s*$/, '').trim();
// The season of a datamine gym: by its key, else (battle not over) by its battle dates
export function seasonOfGym(g, seasons) {
  const k = gymKey(g?.name), b = g?.phases?.find(p => p.name === 'Battle');
  return seasons.find(x => x.gym_key === k || x.gym_key === g.name || x.name === k)
    || (b?.start ? seasons.find(x => x.battle_start && Date.parse(x.battle_start) === Date.parse(`${b.start}Z`)) : undefined);
}
// The datamine gym of a season
export const gymOfSeason = (s, gymList) => s && (gymList.find(g => gymKey(g.name) === gymKey(s.gym_key || s.name))
  || gymList.find(g => seasonOfGym(g, [s])) || gymList.find(g => s.name.startsWith(gymKey(g.name))));

// A season row prefilled from a datamine gym. `gym_data` keeps the stages (rules, boss focus)
// so the season still shows them after the datamine has moved on.
export function seasonFromGym(g) {
  const battle = g.phases.find(p => p.name === 'Battle') || {};
  return {
    name: gymKey(g.name),
    gym_key: gymKey(g.name),
    battle_start: utc(battle.start),
    battle_end: utc(battle.end),
    leaders: (g.stages[0]?.leaders || []).map(l => ({
      name: l.name, type: l.type, weakness: [...new Set((l.units || []).map(u => u.weakness).filter(Boolean))],
    })),
    circuits: g.circuits.map(c => ({ name: c.name, pts: c.pts, kind: c.kind, ball: c.ball })),
    gym_data: {
      leaderSprites: Object.fromEntries(Object.entries(g.leaderSprites || {}).map(([k, v]) => [k, v ? DEX + v : null])),
      stages: g.stages.map(st => ({ name: st.name, leaders: st.leaders.map(l => ({
        name: l.name, theme: l.theme, rules: l.rules, focus: l.units?.[0]?.focus || [], passives: l.units?.[0]?.passives || [],
      })) })),
    },
  };
}

// A new Gym Battle of the datamine becomes a season by itself: the gym's settings (tickets, caps, written rules) carry
// over from the season before it; the target score is left for staff to set. The app makes it when a mod or the admin
// opens it (autoSeasons in main.js).
export function nextSeasonRow(g, prev = null) {
  return { ...seasonFromGym(g), tickets_day1: prev?.tickets_day1 ?? 12, tickets_daily: prev?.tickets_daily ?? 3, ticket_cap: prev?.ticket_cap ?? 30,
    gym_ticket_cap: prev?.gym_ticket_cap ?? 600, target_score: null, strategy: prev?.strategy || '' };
}
// The datamine's Gym Battles that still have to be made into seasons: not made yet, and their battle not over
export function gymsToCreate(gymList, seasons, now = Date.now()) {
  return gymList.filter(g => { const b = g.phases?.find(p => p.name === 'Battle'); return !seasonOfGym(g, seasons) && b?.end && Date.parse(`${b.end}Z`) > now; });
}

// The rule a Gym Leader plays under in round n ("… and onward" rotates Rules 1/2/3)
export function leaderRule(season, leader, n) {
  const stages = season?.gym_data?.stages;
  if (!stages?.length) return '';
  const st = stages[Math.min(n, stages.length) - 1] || stages[0];
  const l = st.leaders.find(x => x.name === leader);
  if (!l) return '';
  if (l.rules?.length) return l.rules[(Math.max(n, stages.length) - stages.length) % l.rules.length];
  return l.theme || 'No rules';
}
export function leaderFocus(season, leader, n) {
  const stages = season?.gym_data?.stages;
  const st = stages?.[Math.min(n, stages.length) - 1];
  return st?.leaders.find(x => x.name === leader)?.focus || [];
}

// Gym Leader picture: their own trainer sprite from the Dex (the PMEX outfit when there is one),
// never a sync pair icon. Seasons keep the sprite URLs they were created with.
export function leaderImage(season, name) {
  const saved = season?.gym_data?.leaderSprites?.[name];
  if (saved) return saved;
  const gym = [...gyms].reverse().find(g => g.leaderSprites?.[name]);
  return gym ? DEX + gym.leaderSprites[name] : `${DEX}assets/trainers/${slug(name).replace(/-/g, '')}.png`;
}
