/*
 * Rules: "when picker 1 lands on X, picker 2 …"
 *
 * A rule belongs to a pair of lists (picker 1's list → picker 2's list), so
 * switching lists never applies the wrong rules. Each rule is:
 *   { id, fromList, toList, when: 'X', mode, items: ['Z', …] }
 * with mode:
 *   'only'  – picker 2 must be one of `items`
 *   'not'   – picker 2 can't be any of `items`
 *   'blank' – picker 2 gives no pick (it doesn't spin)
 *
 * Picker 2 is still chosen fairly at random from whatever the rule allows.
 * If a rule leaves nothing to choose (e.g. its item was already picked in
 * "remove picked" mode), picker 2 is blank for that spin.
 *
 * Rules point at items by their text, so a rule whose item has been
 * renamed or deleted simply stops matching (the Rules screen flags it).
 */

export const MODES = {
  only: 'must be',
  not: "can't be",
  blank: 'is blank (no pick)'
};

export function rulesForPair(rules, fromId, toId) {
  return rules.filter((r) => r.fromList === fromId && r.toList === toId);
}

export function findRule(rules, fromId, toId, item) {
  return rules.find((r) => r.fromList === fromId && r.toList === toId && r.when === item) || null;
}

/**
 * Which positions in `items` (picker 2's items on screen) a rule allows.
 * Returns null when there's no rule (anything goes), or an array of
 * allowed indices (empty array = blank).
 */
export function allowedIndices(rule, items) {
  if (!rule) return null;
  if (rule.mode === 'blank') return [];
  const set = new Set(rule.items);
  const all = items.map((_, i) => i);
  return rule.mode === 'only'
    ? all.filter((i) => set.has(items[i]))
    : all.filter((i) => !set.has(items[i]));
}

/** Plain-English summary of what the rule does to picker 2. */
export function describeOutcome(rule) {
  if (rule.mode === 'blank') return 'is blank (no pick)';
  const names = rule.items.join(', ');
  return rule.mode === 'only'
    ? `must be ${rule.items.length > 1 ? 'one of ' : ''}${names}`
    : `can't be ${names}`;
}

/** Tidies stored rules so a bad entry can never break a spin. */
export function sanitizeRules(raw, listIds) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((r) => r && typeof r === 'object'
      && listIds.has(r.fromList) && listIds.has(r.toList)
      && typeof r.when === 'string' && r.mode in MODES)
    .map((r) => ({
      id: typeof r.id === 'string' ? r.id : Math.random().toString(36).slice(2),
      fromList: r.fromList,
      toList: r.toList,
      when: r.when,
      mode: r.mode,
      items: Array.isArray(r.items) ? r.items.filter((s) => typeof s === 'string') : []
    }));
}
