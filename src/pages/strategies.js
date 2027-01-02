// Page module (split out of main.js). Registers its own listeners when imported.
// ═══════════════════════════════════════════════════════════════
//  STRATEGIES: the three libraries of clears, D.C., GvG and Tower. Each shows the community's clears (sheets for
//  D.C. and GvG, Pasio Towers for the Tower) with the ones members add themselves. The former "Team strategies"
//  were copied into these libraries (supabase/migrations/20261212000000_libraries_for_all.sql).
// ═══════════════════════════════════════════════════════════════
import { S, hooks } from '../core.js';
import { clearsView, allOf, clearKind, clearToKind, loadTowers } from './clears.js';
import { t } from '../i18n.js';

const KINDS = [['dc', 'D.C. library'], ['gvg', 'GvG library'], ['tower', 'Tower library']];
let stratMode = 'dc';
export const setStratMode = m => { if (KINDS.some(([k]) => k === m)) stratMode = m; };
const count = k => (k === 'tower' && !S.towers ? '…' : allOf(k).length);
const modeTabs = () => `<div class="seg strat-modes">${KINDS.map(([k, l]) => `<button class="${stratMode === k ? 'on' : ''}" data-strat-mode="${k}">${t(l)} <small>${count(k)}</small></button>`).join('')}</div>`;
export function renderStrategies(kind) {
  if (kind) setStratMode(kind);                // #/strategies/tower opens that library
  if (clearKind()) stratMode = clearKind();   // the add-a-clear form shows over its library
  if (stratMode === 'tower' && !S.towers) loadTowers().then(() => hooks.route());
  return `<div class="toolbar ph"><h1>${t('Strategies')}</h1>${modeTabs()}</div>${clearsView(stratMode)}`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-strat-mode]');
  if (!b) return;
  stratMode = b.dataset.stratMode;
  if (clearKind()) clearToKind(stratMode);
  hooks.route();
});
