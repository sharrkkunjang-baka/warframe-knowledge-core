'use strict';

// Element identity belongs to A, including when B is a conditional sentence.
const ELEMENTS = [
  ['magnetic', '磁力'], ['radiation', '辐射'], ['viral', '病毒'],
  ['corrosive', '腐蚀'], ['blast', '爆炸'], ['gas', '毒气', '气体']
];
const names = new Map(ELEMENTS.flatMap(([id, ...labels]) => labels.map(label => [label, id])));
const labelPattern = [...names.keys()].join('|');
const propertyPattern = new RegExp('^\\s*(?:的\\s*)?(?:\\{(' + labelPattern + ')伤害图标\\}|(' + labelPattern + '))\\s*(伤害|触率|触发几率)', 'u');
function elementalDamageProperty(text) {
  const match = String(text || '').match(propertyPattern);
  if (!match) return null;
  const label = match[1] || match[2], type = names.get(label), status = match[3] !== '伤害';
  const icon = ELEMENTS.find(row => row[0] === type)[1];
  return { stat: status ? type + '-status-chance' : type,
    displayName: '{' + icon + '伤害图标}' + (status ? '触率' : '伤害'), length: match[0].length };
}
function normalizeElementalModEffects(entry) {
  if (entry?.subject?.category !== 'mod') return entry;
  // Repeated substitutions must not nest an existing icon placeholder.
  const cleanIcon = text => {
    let value = String(text), previous;
    do { previous = value; value = value.replace(/\{\{([^{}]+伤害图标)\}伤害图标\}/gu, '{$1}'); } while (value !== previous);
    return value;
  };
  const cleanEffects = (entry.effects || []).map(effect => ({ ...effect, displayName: cleanIcon(effect.displayName || '') }));
  const cleanDetails = (entry.effectDetails || []).map(cleanIcon);
  if (JSON.stringify(cleanEffects) !== JSON.stringify(entry.effects || []) || JSON.stringify(cleanDetails) !== JSON.stringify(entry.effectDetails || []))
    entry = { ...entry, effects: cleanEffects, effectDetails: cleanDetails };
  if (!entry.effects?.length || !entry.effectDetails?.length) return entry;
  const effects = entry.effects.map(effect => ({ ...effect }));
  const details = entry.effectDetails.map(String);
  const references = /\{effects\.(\d+)\.(?:amount|value|absValue)\}(?:\{effects\.\1\.unit\})?/gu;
  const usages = new Map();
  for (const line of details) for (const match of line.matchAll(references)) {
    const index = Number(match[1]), property = elementalDamageProperty(line.slice(match.index + match[0].length));
    const rows = usages.get(index) || []; rows.push(property); usages.set(index, rows);
  }
  const bindings = new Map();
  for (const [index, rows] of usages) {
    const original = effects[index];
    if (!original || typeof original.value !== 'number') continue;
    const properties = [...new Map(rows.filter(Boolean).map(property => [property.stat, property])).values()];
    if (!properties.length) continue;
    // Health/armor/score coefficients remain coefficients, not elemental bonuses.
    if (!['damage', 'faction-damage', 'status-chance', ...properties.map(p => p.stat)].includes(original.stat)) continue;
    // Shared numbers may own different semantic fields. Split those fields so
    // later edits to an element cannot change another element/status chance.
    const canReuse = rows.every(Boolean) && ['damage', 'faction-damage', 'status-chance', ...properties.map(p => p.stat)].includes(original.stat);
    for (const [position, property] of properties.entries()) {
      const target = canReuse && position === 0 ? index : effects.length;
      const effect = { ...original, stat: property.stat, displayName: property.displayName };
      if (target === index) effects[index] = effect; else effects.push(effect);
      bindings.set(index + ':' + property.stat, target);
    }
  }
  const next = details.map(line => {
    let output = '', cursor = 0;
    for (const match of line.matchAll(references)) {
      if (match.index < cursor) continue;
      const property = elementalDamageProperty(line.slice(match.index + match[0].length));
      const index = property && bindings.get(Number(match[1]) + ':' + property.stat);
      if (index === undefined || index === false || index === null) continue;
      output += line.slice(cursor, match.index) + '{effects.' + index + '}';
      cursor = match.index + match[0].length + property.length;
    }
    return output + line.slice(cursor);
  });
  return JSON.stringify(effects) === JSON.stringify(entry.effects) && JSON.stringify(next) === JSON.stringify(entry.effectDetails)
    ? entry : { ...entry, effects, effectDetails: next };
}
module.exports = { ELEMENTS, elementalDamageProperty, normalizeElementalModEffects };

