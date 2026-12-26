// Sync pair ids that never change.
// A pair's id is made from its names (alt, trainer, Pokémon, form), but the tracker sometimes renames a pair: it added
// "Academy", "Alt." or "Poké Kid" to some and dropped "Champion" or "Classic" from others, which changed their ids while
// members' rosters, teams, runs and builds all hold the old ones. So data/pair-ids.json pins each pair's id by its
// tracker key ("<dexNumber>|<pokemonNumber>", the key the tracker's own backups use): a pair keeps the id it was first
// given, whatever the tracker calls it later. A pair the file does not list yet (newer than the last data sync) gets the
// id made from its names, which is the one the sync then pins.

export const trackerKey = p => `${p.dexNumber}|${p.pokemonNumber}`;

// The ids of the tracker's pairs: pinned when the file has them, else made from the names. A made id that another
// pair holds pinned (a renamed pair kept its old id) gets the tracker key added; the same pair listed twice by the
// tracker keeps one id, as before, so it is shown once.
export function pinIds(raw, made, pinned = {}) {
  const own = raw.map(p => pinned[trackerKey(p)] || null);
  const held = new Set(own.filter(Boolean));
  return raw.map((p, i) => own[i] || (held.has(made[i]) ? `${made[i]}-${trackerKey(p).replace(/\|/g, '-')}` : made[i]));
}

// The file after a sync: every pair listed by the tracker now, with the id it has; pairs it no longer lists stay
export function nextPinned(raw, ids, pinned = {}) {
  const out = { ...pinned };
  raw.forEach((p, i) => { out[trackerKey(p)] ??= ids[i]; });
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}
