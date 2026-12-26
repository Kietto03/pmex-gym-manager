// ─── A team, typed row by row: the pair (picked from the catalogue's list), its level, EX and EX role ───
// Shared by the libraries' "Add a clear" form (src/pages/clears.js) and the strategy editor (src/pages/strategies.js),
// so a team is entered the same way everywhere. Rows are named u0/l0/ex0/exr0, u1….
// The pair is picked in a list of our own that always opens below the box, each pair with its picture and type
// (the browser's <datalist> of a thousand pairs flickered and could open above). Typing only redraws the list.
import { esc, pairIcon, typeTag } from '../core.js';
import { t } from '../i18n.js';
import { PAIRS, pairName, pairById } from '../catalog.js';
import { resolveUnit } from '../ranking.js';

// The pair a typed name stands for: the catalogue's own "Trainer & Pokémon" first, else the best match by name
export function pairOf(name) {
  const n = String(name || '').trim();
  if (!n) return null;
  return PAIRS().find(p => pairName(p).toLowerCase() === n.toLowerCase()) || resolveUnit({ name: n }, PAIRS())?.pair || null;
}
// rows: [{ pair_id | pair, name, level, ex, exr }]; n rows are drawn (the first required)
export function teamRowsHtml(rows, n) {
  const shown = Array.from({ length: n }, (_, i) => rows[i] || {});
  const label = u => { const p = pairById(u.pair_id || u.pair); return p ? pairName(p) : u.name || ''; };
  return `${shown.map((u, i) => { const p = pairById(u.pair_id || u.pair);
    return `<div class="clm-unit"><div class="pair-pick ${p ? 'has' : ''}"><span class="pair-pick-ic" aria-hidden="true">${p ? pairIcon(p, 'xs', u.ex) : ''}</span>
      <input name="u${i}" data-pair-pick value="${esc(label(u))}" placeholder="${esc(t('Pair {n}: type a trainer or a Pokémon', { n: i + 1 }))}" aria-label="${esc(t('Pair {n}', { n: i + 1 }))}"
        role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="pair-pick-${i}" autocomplete="off" spellcheck="false" ${i === 0 ? 'required' : ''}>
      <div class="pair-pick-list" id="pair-pick-${i}" role="listbox" hidden></div></div>
      <select name="l${i}" aria-label="${t('Level')}"><option value="">${t('Level')}</option>${[1, 2, 3, 4, 5].map(l => `<option value="${l}" ${+u.level === l ? 'selected' : ''}>${t('Lv. {n}', { n: l })}</option>`).join('')}</select>
      <label class="chk"><input type="checkbox" name="ex${i}" ${u.ex ? 'checked' : ''}> EX</label><label class="chk"><input type="checkbox" name="exr${i}" ${u.exr ? 'checked' : ''}> ${t('EX role')}</label></div>`; }).join('')}`;
}
// The rows as typed, empty ones left out: { name, pair (or null when the name matches no pair), level, ex, exr }
export function readTeamRows(form, n = 6) {
  const f = new FormData(form), out = [];
  for (let i = 0; i < n; i++) {
    const name = String(f.get(`u${i}`) ?? '').trim();
    if (!name) continue;
    out.push({ name, pair: pairOf(name), level: +f.get(`l${i}`) || null, ex: !!f.get(`ex${i}`), exr: !!f.get(`exr${i}`) });
  }
  return out;
}
// How a member of a team reads after its name: "Lv. 5 EX · EX role"
export const unitBits = u => [u.level ? t('Lv. {n}', { n: u.level }) + (u.ex ? ' EX' : '') : u.ex ? 'EX' : '', u.exr ? t('EX role') : ''].filter(Boolean).join(' · ');

// ─── The pair picker ───
const fold = x => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
let index = null;   // [pair, its words folded] — built once, the catalogue does not change while the page is open
const words = () => (index ??= PAIRS().map(p => [p, fold(`${p.trainer} ${p.pokemon} ${pairName(p)} ${t(p.type || '')}`)]));
// Every word typed must be found; a pair whose trainer or Pokémon starts with the first word comes first
export function findPairs(q, max = 40) {
  const ws = fold(q).split(/[\s&]+/).filter(Boolean);
  if (!ws.length) return PAIRS().slice(0, max);
  const out = [];
  for (const [p, w] of words()) if (ws.every(x => w.includes(x))) out.push(p);
  const starts = p => (fold(p.trainer).startsWith(ws[0]) || fold(p.pokemon).startsWith(ws[0]) ? 0 : 1);
  return out.sort((a, b) => starts(a) - starts(b)).slice(0, max);
}
const listOf = input => input.closest('.pair-pick')?.querySelector('.pair-pick-list');
function open(input) {
  const list = listOf(input);
  if (!list) return;
  const found = findPairs(input.value);
  list.innerHTML = found.map((p, i) => `<button type="button" role="option" id="${list.id}-o${i}" class="${i === 0 ? 'on' : ''}" aria-selected="${i === 0}" data-pick-pair="${esc(p.id)}" tabindex="-1">
      ${pairIcon(p, 'xs')}<span class="pp-name"><b>${esc(p.trainer)}</b><small>${esc(p.pokemon)}</small></span>${typeTag(p.type)}</button>`).join('')
    || `<p class="muted pp-none">${t('No sync pair found.')}</p>`;
  list.hidden = false;
  list.scrollTop = 0;
  input.setAttribute('aria-expanded', 'true');
  input.setAttribute('aria-activedescendant', found.length ? `${list.id}-o0` : '');
}
function close(input) {
  const list = listOf(input);
  if (list) list.hidden = true;
  input?.setAttribute('aria-expanded', 'false');
}
function choose(input, id) {
  const p = pairById(id);
  if (!p) return;
  input.value = pairName(p);
  const box = input.closest('.pair-pick'), ex = input.closest('.clm-unit')?.querySelector('input[name^=ex]:not([name^=exr])')?.checked;
  box.querySelector('.pair-pick-ic').innerHTML = pairIcon(p, 'xs', ex);
  box.classList.add('has');
  close(input);
}
// The icon follows what is typed: shown once the text is a pair's own name
function sync(input) {
  const p = PAIRS().find(x => pairName(x) === input.value.trim()), box = input.closest('.pair-pick');
  box.classList.toggle('has', !!p);
  box.querySelector('.pair-pick-ic').innerHTML = p ? pairIcon(p, 'xs') : '';
}
// On focus only (never while typing): if the list would end below the screen, scroll just enough to show it
function reveal(input) {
  requestAnimationFrame(() => {
    const list = listOf(input), vh = window.visualViewport?.height || innerHeight;
    if (!list || list.hidden) return;
    const bar = [...document.querySelectorAll('nav, .bottom-nav, .tabbar')].map(n => n.getBoundingClientRect()).filter(r => r.height && r.bottom >= vh - 2 && r.top > vh / 2).reduce((m, r) => Math.max(m, vh - r.top), 0);   // a phone's menu at the bottom
    const over = list.getBoundingClientRect().bottom - (vh - bar) + 12, room = input.getBoundingClientRect().top - 80;   // keep the box under the top bar
    if (over > 0) window.scrollBy({ top: Math.min(over, Math.max(0, room)), behavior: 'smooth' });
  });
}
document.addEventListener('focusin', e => { if (e.target.matches?.('[data-pair-pick]')) { e.target.select(); open(e.target); reveal(e.target); } });
document.addEventListener('input', e => { if (e.target.matches?.('[data-pair-pick]')) { sync(e.target); open(e.target); } });
document.addEventListener('focusout', e => { if (e.target.matches?.('[data-pair-pick]')) setTimeout(() => { if (document.activeElement !== e.target) close(e.target); }, 120); });
// A pick with the mouse or a finger: mousedown, so the box keeps the focus and nothing jumps
document.addEventListener('mousedown', e => {
  const b = e.target.closest?.('[data-pick-pair]');
  if (!b) return;
  e.preventDefault();
  choose(b.closest('.pair-pick').querySelector('[data-pair-pick]'), b.dataset.pickPair);
});
document.addEventListener('click', e => { const b = e.target.closest?.('[data-pick-pair]'); if (b) choose(b.closest('.pair-pick').querySelector('[data-pair-pick]'), b.dataset.pickPair); });
document.addEventListener('keydown', e => {
  const input = e.target;
  if (!input.matches?.('[data-pair-pick]')) return;
  const list = listOf(input), opts = list ? [...list.querySelectorAll('[role=option]')] : [], cur = opts.findIndex(o => o.classList.contains('on'));
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (list.hidden) { open(input); return; }
    if (!opts.length) return;
    const i = (cur + (e.key === 'ArrowDown' ? 1 : opts.length - 1)) % opts.length;
    opts.forEach((o, k) => { o.classList.toggle('on', k === i); o.setAttribute('aria-selected', k === i); });
    opts[i].scrollIntoView({ block: 'nearest' });
    input.setAttribute('aria-activedescendant', opts[i].id);
  } else if (e.key === 'Enter' && !list.hidden && opts[cur]) { e.preventDefault(); choose(input, opts[cur].dataset.pickPair); }
  else if (e.key === 'Escape' && !list.hidden) { e.preventDefault(); e.stopPropagation(); close(input); }
  else if (e.key === 'Tab' && !list.hidden && opts[cur] && input.value.trim() && !PAIRS().some(p => pairName(p) === input.value.trim())) choose(input, opts[cur].dataset.pickPair);
});
