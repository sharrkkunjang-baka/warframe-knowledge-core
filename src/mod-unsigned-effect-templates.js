'use strict';
const { resolveModEffectValue } = require('./mod-effect-value');
const escape = value => String(value).replace(/[.*+?^$()|[\]\\{}]/gu, '\\$&');

function compactUnsignedModEffects(entry) {
  if (entry?.subject?.category !== 'mod' || !entry.effects?.length || !entry.effectDetails?.length) return { entry, changed: [] };
  const original = entry.effectDetails.map(String);
  if (original.some(line => /^\{effects?\}$/iu.test(line))) return { entry, changed: [] };
  let details = [...original];
  const effects = entry.effects.map(effect => ({ ...effect })), changed = [];
  for (const [index, effect] of effects.entries()) {
    const stem = '\\{effects?\\.' + index;
    // Do not alter a field already maintained as a complete/projection token.
    const whole = new RegExp(stem + '(?:-(?:value|unit|displayname|mode))*\\}', 'iu');
    if (original.some(line => whole.test(line))) continue;
    let numeric;
    try { numeric = resolveModEffectValue(effect); } catch { continue; }
    if (!['add', 'none'].includes(numeric.mode) || /^[+\-−×xX]/u.test(String(effect.value).trim())) continue;
    if (!effect.displayName || /\d/u.test(require('./mod-heavy-critical-effects').stripModEffectQualifiers(effect.displayName))) continue;
    const unit = String(effect.unit || '');
    const base = stem + '\\.value\\}(?:' + stem + '\\.unit\\}' + (unit ? '|\\s*' + escape(unit) : '') + ')';
    const flat = /(?:^|-)flat(?:-|$)/iu.test(effect.stat);
    const amount = flat ? '(?:' + base + '|' + stem + '\\.amount\\})' : base;
    const name = '(?:' + stem + '\\.displayName\\}|' + escape(effect.displayName) + ')';
    const complete = new RegExp(amount + '[ \\t]*' + name, 'giu');
    const bare = new RegExp(base, 'giu');
    const signedBefore = (text, offset) => /[+\-−×xX]\s*$/u.test(text.slice(Math.max(0, offset - 4), offset));
    const next = details.map(line => {
      let result = line.replace(complete, (token, offset, text) => signedBefore(text, offset) ? token : '{effects.' + index + '}');
      result = result.replace(bare, (token, offset, text) => signedBefore(text, offset) ? token : '{effects.' + index + '-displayname}');
      return result;
    });
    if (JSON.stringify(next) === JSON.stringify(details)) continue;
    // Changing mode also affects .amount. Leave fields with other signed uses
    // intact instead of silently removing a meaningful bonus sign.
    const remainingAmount = new RegExp(stem + '\\.amount\\}', 'iu');
    if (numeric.mode !== 'none' && next.some(line => remainingAmount.test(line))) continue;
    effect.mode = 'none';
    details = next;
    changed.push(index);
  }
  return changed.length ? { entry: { ...entry, effects, effectDetails: details }, changed } : { entry, changed };
}
module.exports = { compactUnsignedModEffects };

