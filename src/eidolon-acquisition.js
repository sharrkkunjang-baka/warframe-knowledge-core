'use strict';

const NAMES = { Teralyst: '夜灵兆力使', Gantulyst: '夜灵巨力使', Hydrolyst: '夜灵水力使' };
function parseEidolonSource(value) {
  const match = String(value || '').trim().match(/^Eidolon (Teralyst|Gantulyst|Hydrolyst)(?:\s*(?:\((Capture|Kill)\)|(Capture|Kill)))?$/iu);
  if (!match) return null;
  const species = Object.keys(NAMES).find(name => name.toLowerCase() === match[1].toLowerCase());
  return { canonical: `Eidolon ${species}`, displayName: NAMES[species], action: /capture/iu.test(match[2] || match[3] || '') ? 'capture' : 'kill' };
}
function collapseEidolonOutcomes(methods) {
  const output = [], groups = new Map();
  for (const method of methods || []) {
    if (method.eidolonOutcomes?.length) { output.push(method); continue; }
    const source = ['enemy-drop', 'reward-or-drop'].includes(method.type) && parseEidolonSource(method.sourceCanonical);
    if (!source || method.reviewStatus === 'review-required') { output.push(method); continue; }
    const key = JSON.stringify([source.canonical, method.scope, method.category, method.quantity ?? 1, method.partRefs || [], method.requirements || {}, method.variables || {}, method.rotation || null, method.locationId || null]);
    let group = groups.get(key);
    if (!group) {
      group = { ...method, sourceCanonical: source.canonical, sourceDisplayName: source.displayName,
        chance: null, probability: null, chancePercent: null, eidolonOutcomes: [] };
      groups.set(key, group); output.push(group);
    }
    const raw = method.chance ?? method.probability;
    const probability = raw != null && raw !== '' && Number.isFinite(Number(raw)) && Number(raw) > 0 ? Number(raw) : null;
    if (!group.eidolonOutcomes.some(item => item.action === source.action && item.probability === probability)) group.eidolonOutcomes.push({
      action: source.action, probability, quantity: method.quantity ?? 1, rarity: method.rarity || null,
      sourceCanonical: method.sourceCanonical, provenance: method.provenance || null
    });
  }
  for (const group of groups.values()) {
    group.eidolonOutcomes.sort((a,b) => Number(b.action === 'capture') - Number(a.action === 'capture'));
    const actions = new Set(group.eidolonOutcomes.map(item => item.action));
    const source = parseEidolonSource(group.sourceCanonical);
    group.sourceDisplayName = `${actions.has('capture') && actions.has('kill') ? '捕获或击杀' : actions.has('capture') ? '捕获' : '击杀'}${source.displayName}`;
  }
  return output;
}
function renderEidolonSource(method, options = {}) {
  if (!method.eidolonOutcomes?.length) return null;
  const name = method.sourceDisplayName;
  return `${name}（概率）`;
}
module.exports = { parseEidolonSource, collapseEidolonOutcomes, renderEidolonSource };
