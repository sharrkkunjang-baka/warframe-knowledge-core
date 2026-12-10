'use strict';

const EFFECTS_TOKEN = '{effects}';
const { resolveModEffectValue, isModEffectValue } = require('./mod-effect-value');
const tokenPattern = /\{effects?(?:\.(\d+)(?:\.(amount|value|absValue|displayName|unit|mode)|((?:-(?:value|unit|displayname|mode))+))?)?\}/gi;

function formatModEffectAmount(effect) {
  const { mode, magnitude } = resolveModEffectValue(effect);
  const unit = String(effect.unit || '');
  const suffix = mode === 'multiply' && ['x', '×'].includes(unit) ? '' : unit;
  const symbol = { add: '+', remove: '-', multiply: '×', none: '' }[mode];
  return symbol + magnitude + suffix;
}

function formatModEffectProjection(effect, excluded) {
  const omit = new Set(excluded.map(field => field.toLowerCase()));
  const valid = new Set(['value', 'unit', 'displayname', 'mode']);
  for (const field of omit) if (!valid.has(field)) throw new Error('Invalid excluded Mod effect field: ' + field);
  const numeric = resolveModEffectValue(effect);
  const mode = omit.has('mode') ? '' : { add: '+', remove: '-', multiply: '×', none: '' }[numeric.mode];
  const value = omit.has('value') ? '' : String(numeric.magnitude);
  const rawUnit = String(effect.unit || '');
  const unit = omit.has('unit') || (numeric.mode === 'multiply' && ['x', '×'].includes(rawUnit)) ? '' : rawUnit;
  const name = omit.has('displayname') ? '' : String(effect.displayName || '').trim();
  // The arithmetic sign belongs to the number; only the label is separated.
  return [mode + value + unit, name].filter(Boolean).join(' ');
}

function formatModEffect(effect, excluded = []) {
  if (Array.isArray(excluded) && excluded.length) return formatModEffectProjection(effect, excluded);
  const name = String(effect?.displayName || '').trim();
  if (!name) throw new Error('Mod effect is missing displayName');
  // Complete owner-written sentences already contain their values.
  if (/[+\-\d%]/.test(require('./mod-heavy-critical-effects').stripModEffectQualifiers(name))) return name;
  const value = effect.value;
  if (value === undefined || value === null) return name;
  resolveModEffectValue(effect);
  return `${formatModEffectAmount(effect)} ${name}`;
}

function modEffectLines(entry) {
  const details = entry?.effectDetails;
  const source = () => (entry.effects || []).map(formatModEffect);
  if (!Array.isArray(details) || !details.length) return source();
  let lines;
  const effects = () => lines ||= source();
  return details.flatMap(detail => {
    if (detail === EFFECTS_TOKEN || detail === '{effect}') {
      if (!effects().length) throw new Error(`${entry.id}: {effects} has no source`);
      return effects();
    }
    // Curated/exported templates are not consistently 0-based: `{effects.2}` is also
    // used to mean "the second effect". Resolve leniently instead of aborting a whole sync.
    const pickEffect = index => (entry.effects || [])[Number(index)]
      || (entry.effects || [])[Number(index) - 1]
      || (entry.effects || [])[(entry.effects || []).length - 1]
      || null;
    return String(detail).replace(tokenPattern, (_token, index, field, excluded) => {
      if (excluded) {
        const effect = pickEffect(index);
        if (!effect) throw new Error(entry.id + ': invalid effects index ' + index);
        return formatModEffect(effect, excluded.slice(1).split('-'));
      }
      if (field) field = ({ absvalue: 'absValue', displayname: 'displayName' })[field.toLowerCase()] || field.toLowerCase();
      if (field) {
        const effect = pickEffect(index);
        if (!effect) throw new Error(`${entry.id}: invalid effects index ${index}`);
        const numeric = ['value', 'absValue', 'mode'].includes(field) ? resolveModEffectValue(effect) : null;
        const value = field === 'amount' ? formatModEffectAmount(effect)
          : field === 'absValue' ? numeric.magnitude : field === 'value' ? numeric.value
          : field === 'mode' ? numeric.mode : effect[field];
        if (value === undefined || (typeof value === "number" && !Number.isFinite(value))) throw new Error(`${entry.id}: invalid effects field ${field}`);
        return String(value);
      }
      if (index === undefined) return effects().join('；');
      const value = effects()[Number(index)];
      if (value === undefined) throw new Error(`${entry.id}: invalid effects index ${index}`);
      return value;
    });
  });
}

function compactModEffectTemplates(entry) {
  entry = require('./mod-literal-effect-labels').bindLiteralModEffectLabels(entry);
  if (entry?.subject?.category !== 'mod' || !Array.isArray(entry.effectDetails)) return entry;
  const details = entry.effectDetails.map(line => String(line).replace(
    /[+\-x×]?\{effects?\.(\d+)\.(?:amount|value|absValue)\}(?:\{effects?\.\1\.unit\}|%|秒|米|点)?[ \t]*\{effects?\.\1\.displayName\}/g,
    (token, index) => {
      const effect = entry.effects?.[Number(index)];
      if (!effect || !isModEffectValue(effect) || !effect.displayName) return token;
      // Amount/name spacing is canonicalized by the whole-effect formatter.
      // Signs, values, units and label content must remain equivalent.
      const expanded = modEffectLines({ ...entry, effectDetails: [token] })[0];
      const comparable = text => text.replace(/\s/gu, '');
      return comparable(expanded) === comparable(formatModEffect(effect)) ? `{effects.${index}}` : token;
    }
  ));
  return details.some((line, index) => line !== entry.effectDetails[index])
    ? { ...entry, effectDetails: details } : entry;
}

function hydrateModEntry(entry, options = {}) {
  if (entry?.subject?.category !== 'mod') return entry;
  require('./mod-content-validation').validateModContent(entry);
  entry = require('./mod-set-content').hydrateModSet(entry, options?.root);
  if (!(entry.effectDetails || []).some(line => new RegExp(tokenPattern.source, 'i').test(line))) return entry;
  return { ...entry, effectDetails: modEffectLines(entry) };
}

module.exports = { EFFECTS_TOKEN, formatModEffectAmount, formatModEffect, modEffectLines, compactModEffectTemplates, hydrateModEntry };
