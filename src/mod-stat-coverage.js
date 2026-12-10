'use strict';

const { modEffectLines, compactModEffectTemplates } = require('./mod-effect-template');
const { normalizeModEffectFields } = require('./mod-effect-fields');
const { structureModProse } = require('./mod-prose-fields');
const { compactUnsignedModEffects } = require('./mod-unsigned-effect-templates');
// Match complete, explicit stat lines only. Never turn conditional prose into
// unconditional bonuses or infer unknown values from official |TOKEN| templates.
const DEFINITIONS = [
  ['status-damage', ['异况伤害', '触发伤害'], /Status Damage/i],
  ['utility-sprint-speed', ['冲刺速度', '奔跑速度'], /Sprint Speed/i],
  ['parkour-velocity', ['跑酷速度', '跑酷速率'], /Parkour (?:Velocity|Speed)/i],
  ['reload-speed', ['装填速度', '装填', '换弹速度'], /Reload Speed/i],
  ['multishot', ['多重射击', '多重', '增幅器多重'], /Multishot/i],
  ['critical-chance', ['暴击几率', '暴击率', '暴率', '增幅器暴率'], /Critical Chance/i],
  ['critical-damage', ['暴击伤害', '暴伤', '暴击伤害倍率', '增幅器暴伤'], /Critical Damage/i],
  ['status-chance', ['触发几率', '触发率', '触率', '增幅器触率'], /Status Chance/i],
  ['status-duration', ['触发持续时间', '异况持续时间'], /Status Duration/i],
  ['damage', ['伤害', '基础伤害', '基伤', '近战伤害', '手枪伤害', '步枪伤害'], null],
  ['fire-rate', ['射速', '开火速度'], /Fire Rate/i],
  ['attack-speed', ['攻击速度', '攻速'], /Attack Speed/i],
  ['magazine-capacity', ['弹匣容量', '弹匣'], /Magazine Capacity/i],
  ['maximum-ammo', ['最大弹药量', '弹药最大值'], /Ammo Maximum/i],
  ['magnetic', ['磁力伤害'], /Magnetic Damage/i],
  ['radiation', ['辐射伤害'], /Radiation Damage/i],
  ['viral', ['病毒伤害'], /Viral Damage/i],
  ['corrosive', ['腐蚀伤害'], /Corrosive Damage/i],
  ['blast', ['爆炸伤害'], /Blast Damage/i],
  ['gas', ['毒气伤害', '气体伤害'], /Gas Damage/i],
  ['heat', ['火焰伤害', '火伤'], /Heat Damage/i],
  ['cold', ['冰冻伤害', '冰伤'], /Cold Damage/i],
  ['toxin', ['毒素伤害', '毒伤'], /Toxin Damage/i],
  ['electricity', ['电击伤害', '电伤'], /Electricity Damage/i],
  ['impact', ['冲击伤害'], /Impact Damage/i],
  ['puncture', ['穿刺伤害'], /Puncture Damage/i],
  ['slash', ['切割伤害'], /Slash Damage/i],
  ['tau', ['Tau伤害', 'Tau 伤害'], /Tau Damage/i],
  ['ability-strength', ['技能强度', '强度'], /Ability Strength/i],
  ['ability-duration', ['技能持续时间', '持续时间', '持续'], /Ability Duration/i],
  ['ability-range', ['技能范围', '范围'], /Ability Range/i],
  ['ability-efficiency', ['技能效率', '效率'], /Ability Efficiency/i],
  ['health', ['生命值', '生命', '最大生命值', '最大生命'], /Health/i],
  ['shields', ['护盾', '护盾容量', '最大护盾值'], /Shields/i],
  ['armor', ['护甲', '护甲值'], /Armor/i],
  ['maximum-energy', ['能量', '最大能量', '能量容量'], /Energy Max/i],
  ['damage-reduction', ['减伤', '伤害减免'], /Damage Reduction/i],
  ['aim-glide-duration', ['瞄准滑翔时间', '瞄准滑翔持续时间'], /Aim Glide/i],
  ['slide', ['滑行', '滑行速度'], /Slide/i],
  ['friction', ['摩擦力'], /Friction/i],
  ['recoil', ['后坐力', '武器后坐力'], /Recoil/i],
];
const aliases = new Map(DEFINITIONS.flatMap(([id, names]) => names.map(name => [name, id])));
const canonicalStat = effect => aliases.get(String(effect?.displayName || '').trim())
  || parseExplicitStat(effect?.displayName)?.effect.stat
  || ({ 'sprint-speed': 'utility-sprint-speed', 'parkour-speed': 'parkour-velocity' })[effect?.stat] || effect?.stat;
const protectedEntry = entry => (entry.subject?.categoryRefs || []).some(id => ['auramod', 'archonmod', '4kmod'].includes(id));

function parseExplicitStat(line) {
  const text = String(line || '');
  const prefix = text.match(/^\s*([+\-]?\d+(?:\.\d+)?)\s*(%|秒|米|点)\s*(.+?)\s*$/u);
  const suffix = !prefix && text.match(/^\s*(.+?)\s+([+\-]?\d+(?:\.\d+)?)\s*(%|秒|米|点)\s*$/u);
  const label = prefix?.[3] || suffix?.[1];
  const stat = aliases.get(label);
  if (!stat) return null;
  const number = prefix?.[1] || suffix?.[2];
  const unit = prefix?.[2] || suffix?.[3];
  return { effect: { stat, displayName: label, value: Number(number), unit }, number, unit, label, prefix: !!prefix };
}

function enrichModStats(entry, options = {}) {
  if ((entry.effects || []).some(effect => /(?:^|-)effect-\d+$/u.test(effect.stat))) entry = structureModProse(entry).entry;
  entry = structureModProse(normalizeModEffectFields(entry)).entry;
  if (entry.subject?.category !== 'mod' || protectedEntry(entry)) return { entry, added: [] };
  const effects = (entry.effects || []).map(effect => ({ ...effect }));
  const known = new Set(effects.map(canonicalStat));
  const source = modEffectLines(entry);
  const details = [...(entry.effectDetails || [])];
  const added = [];
  source.forEach((line, lineIndex) => {
    const parsed = parseExplicitStat(line);
    // A whole-array {effects} expands multiple lines; do not index back into it.
    if (!parsed || known.has(parsed.effect.stat) || source.length !== details.length) return;
    if (parsed.number.replace(/^\+/u, '') !== String(parsed.effect.value)) return;
    const index = effects.length;
    effects.push(parsed.effect);
    known.add(parsed.effect.stat);
    added.push(parsed.effect.stat);
    if (options.template !== false) {
      // Preserve the author's exact wording/spacing, with A as the only value source.
      const numericSpan = new RegExp(`${parsed.number.replace(/[+.*]/g, '\\$&')}\\s*${parsed.unit}`);
      const matchedSpan = String(line).match(numericSpan)?.[0] || '';
      const spacing = matchedSpan.slice(parsed.number.length, -parsed.unit.length);
      const amount = spacing
        ? `${parsed.number.startsWith('+') ? '+' : ''}{effects.${index}.value}${spacing}{effects.${index}.unit}`
        : /^[+\-]/u.test(parsed.number) ? `{effects.${index}.amount}` : `{effects.${index}.value}{effects.${index}.unit}`;
      details[lineIndex] = String(line).replace(numericSpan, amount).replace(parsed.label, `{effects.${index}.displayName}`);
    }
  });
  return { entry: compactUnsignedModEffects(compactModEffectTemplates(added.length ? { ...entry, effects, effectDetails: details } : entry)).entry, added };
}

function buildOfficialDescriptionIndex(english) {
  const byName = new Map();
  for (const [key, name] of Object.entries(english || {})) {
    if (!/Name$/u.test(key) || typeof name !== 'string') continue;
    const descriptionKey = key.replace(/Name$/u, 'Desc');
    if (!english[descriptionKey]) continue;
    const records = byName.get(name) || [];
    records.push({ descriptionKey, text: english[descriptionKey] });
    byName.set(name, records);
  }
  return byName;
}

function missingOfficialStatDimensions(entry, descriptions) {
  const records = descriptions.get(entry.subject?.canonical);
  if (records?.length !== 1) return [];
  const oldEnglish = (entry.effectDetailsEn || []).join(' ');
  const text = modEffectLines(entry).join(' ');
  const structured = new Set((entry.effects || []).map(canonicalStat));
  // Absence of a translated keyword alone is not a finding: require both
  // missing English evidence and missing Chinese/structured stat coverage.
  const checkedDimensions = new Set(['utility-sprint-speed', 'parkour-velocity', 'reload-speed', 'multishot', 'critical-chance', 'critical-damage', 'status-chance', 'damage-reduction']);
  return DEFINITIONS.filter(([id, names, english]) => checkedDimensions.has(id) && english && english.test(records[0].text)
    && oldEnglish && !english.test(oldEnglish) && !structured.has(id)
    && !names.some(name => text.includes(name)))
    .map(([stat]) => ({ stat, descriptionKey: records[0].descriptionKey }));
}

module.exports = { DEFINITIONS, parseExplicitStat, enrichModStats, buildOfficialDescriptionIndex, missingOfficialStatDimensions, protectedEntry };
