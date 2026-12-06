'use strict';
// Reviewed DE announcements take precedence over cached and live upstream values.
const rules = require('../knowledge/reviewed/ducat-values.json').entries;
const key = value => String(value || '').normalize('NFKC').trim().toLowerCase();
const byId = new Map(rules.map(row => [key(row.uniqueName), row]));
const bySlug = new Map(rules.map(row => [key(row.marketSlug), row]));
const byName = new Map(rules.map(row => [key(row.canonical), row]));
function effectiveDucatRule(row, now = Date.now()) {
  if (!row?.effectiveAt) return row || null;
  const effectiveAt = Date.parse(row.effectiveAt);
  if (!Number.isFinite(effectiveAt)) throw new Error('Invalid ducat effectiveAt: ' + row.canonical);
  if (Number(now) < effectiveAt) {
    if (!Number.isFinite(row.previousDucats)) throw new Error('Missing previous ducat value: ' + row.canonical);
    return { ...row, ducats: row.previousDucats, pendingDucats: row.ducats };
  }
  return row;
}
function ducatOverride(identity, now = Date.now()) {
  if (!identity) return null;
  if (typeof identity === 'string') return effectiveDucatRule(byId.get(key(identity)) || bySlug.get(key(identity)) || byName.get(key(identity)), now);
  const stable = identity.uniqueName || identity.gameRef || identity.officialUniqueName;
  if (stable && byId.has(key(stable))) return effectiveDucatRule(byId.get(key(stable)), now);
  const slug = identity.marketSlug || identity.slug || identity.wfmSlug;
  if (slug && bySlug.has(key(slug))) return effectiveDucatRule(bySlug.get(key(slug)), now);
  return effectiveDucatRule(byName.get(key(identity.canonical || identity.name || identity.i18n?.en?.name)), now);
}
function resolveDucatValue(identity, fallback) {
  const reviewed = ducatOverride(identity);
  if (reviewed) return reviewed.ducats;
  return fallback != null && Number.isFinite(Number(fallback)) ? Number(fallback) : null;
}
// Apply to structured snapshots only. Unrelated numbers, prices and drop chances stay intact.
function applyDucatOverrides(value, identityKey) {
  if (!value || typeof value !== 'object') return value;
  if (!Array.isArray(value)) {
    const reviewed = ducatOverride(value) || ducatOverride(identityKey);
    if (reviewed) for (const field of ['ducats','primeSellingPrice','ducatValue']) {
      if (Object.hasOwn(value, field)) value[field] = reviewed.ducats;
    }
  }
  for (const [k, child] of Object.entries(value)) applyDucatOverrides(child, k);
  return value;
}
module.exports = {ducatOverride, resolveDucatValue, applyDucatOverrides};
