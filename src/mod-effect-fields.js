'use strict';

// The label owns no amounts. Full sentences belong to effectDetails; a numeric
// span is replaced only when it agrees with the structured source value.
const LABELS = {
  health: '最大生命', 'attack-speed': '攻速', armor: '护甲',
  'reload-speed': '装填速度', 'critical-chance': '暴率', 'critical-damage': '暴伤',
  'status-chance': '触率', 'status-duration': '触发时间', damage: '伤害',
  'melee-damage': '近战伤害', 'slash-damage': '切割伤害', 'impact-damage': '冲击伤害',
  'puncture-damage': '穿刺伤害', 'toxin-damage': '毒素伤害',
  'ability-strength': '强度', 'ability-duration': '持续', 'ability-range': '范围',
  'ability-efficiency': '效率', 'shield-capacity': '护盾容量',
  'shield-recharge': '护盾恢复', 'shield-recharge-delay': '护盾恢复延迟',
  'parkour-velocity': '跑酷速度', 'sprint-speed': '冲刺速度',
  'aim-glide-gravity': '空中瞄准重力', 'aim-glide-duration': '空中瞄准/攀墙持续时间',
  'combo-duration': '连击时间', 'bullet-jump': '旋身飞跃速度',
  'double-jump': '二段跳强度', multishot: '多重', 'fire-rate': '射速',
  'punch-through': '穿透', 'enemy-radar': '侦敌雷达', zoom: '变焦'
};
const AMOUNT = /(?:[+\-−]+\s*)?(?:[x×]\s*)?\d+(?:,\d{3})*(?:\.\d+)?(?:\s*(?:%|％|秒|米|点))?/gu;

function splitEffect(effect, index) {
  const text = String(effect.displayName || '').trim();
  if (typeof effect.value !== 'number' || !Number.isFinite(effect.value)) return null;
  if (!/\d/u.test(require('./mod-heavy-critical-effects').stripModEffectQualifiers(text))) {
    const label = ['health', 'attack-speed'].includes(effect.stat) ? LABELS[effect.stat] : text;
    return label === text ? null : { effect: { ...effect, displayName: label } };
  }
  const spans = [...text.matchAll(AMOUNT)].filter(match => {
    const n = match[0].match(/[+\-−]*\s*(?:[x×]\s*)?(\d+(?:,\d{3})*(?:\.\d+)?)/u);
    const negative = /[-−]/u.test(n[0]);
    return (negative ? -1 : 1) * Number(n[1].replace(/,/gu, '')) === effect.value;
  });
  const matchesUnit = match => effect.unit && (effect.unit === 'x' || effect.unit === '×'
    ? /[x×]/u.test(match[0]) : match[0].replace(/％/gu, '%').trimEnd().endsWith(effect.unit));
  const compatible = spans.filter(matchesUnit);
  const span = compatible.length ? compatible[0] : spans.length === 1 ? spans[0] : null;
  if (!span) throw new Error(`Cannot safely split effect ${index}: ${text}`);
  const raw = span[0].trim();
  const unit = /[x×]/u.test(raw) ? 'x' : (raw.match(/(%|％|秒|米|点)$/u)?.[1]?.replace('％', '%') || effect.unit || '');
  const remaining = (text.slice(0, span.index) + text.slice(span.index + span[0].length)).trim();
  const plain = span.index === 0 && !/[\d，,：:；;（）()]/u.test(remaining)
    && !/时|后|期间|每|几率|转换|持续.+秒/u.test(remaining);
  const suffix = span.index + span[0].length === text.length && !/[\d，,：:；;（）()]/u.test(remaining)
    && !/时|后|期间|每|增加|获得|减少|恢复至/u.test(remaining);
  const scrubbed = remaining.replace(AMOUNT, '').replace(/^[，,：:；;\s]+|[，,：:；;\s]+$/gu, '').trim();
  const label = ['health', 'attack-speed'].includes(effect.stat) ? LABELS[effect.stat]
    : plain || suffix ? remaining : LABELS[effect.stat] || scrubbed || '效果';
  const next = { ...effect, displayName: label, unit };
  if (plain || suffix) return { effect: next, template: `{effects.${index}}` };
  const semantic = require('./mod-prose-fields').classify(text.slice(0, span.index), text.slice(span.index + span[0].length), raw, unit);
  if (semantic && (unit === '秒' || ['health-damage-to-energy', 'lethal-hit-prevention-chance'].includes(semantic[0]))) {
    next.stat = semantic[0]; next.displayName = semantic[1];
  }
  // Keep signs/spacing that carry meaning (a reduction need not become a bonus).
  // Explicitly signed amounts use .amount; unsigned prose uses .value + .unit.
  const signed = /^[+\-−]/u.test(raw) && !/^[+\-−]{2}/u.test(raw);
  const amount = signed ? `{effects.${index}.amount}`
    : unit === 'x' ? `x{effects.${index}.value}` : `{effects.${index}.value}{effects.${index}.unit}`;
  let template = text.slice(0, span.index) + amount + text.slice(span.index + span[0].length);
  if (text.includes(next.displayName)) template = template.replace(next.displayName, `{effects.${index}.displayName}`);
  return { effect: next, template };
}

function normalizeModEffectFields(entry) {
  if (entry?.subject?.category !== 'mod' || !entry.effects?.length) return entry;
  const replacements = new Map();
  const effects = entry.effects.map((effect, index) => {
    const split = splitEffect(effect, index);
    if (!split) return effect;
    if (split.template) replacements.set(index, { old: effect.displayName, template: split.template });
    return split.effect;
  });
  if (JSON.stringify(effects) === JSON.stringify(entry.effects)) return entry;
  let details = entry.effectDetails?.length ? [...entry.effectDetails] : ['{effects}'];
  details = details.flatMap(line => {
    if (line === '{effects}') return effects.map((effect, index) => replacements.get(index)?.template || `{effects.${index}}`);
    // Only expand references to the former full sentence. Numeric field refs
    // already refer to the correct A field and must remain untouched.
    let result = String(line).replace(/\{effects\.(\d+)(?:\.displayName)?\}/gu, (token, number) => replacements.get(Number(number))?.template || token);
    for (const { old, template } of replacements.values()) if (result === old) result = template;
    return [result];
  });
  return { ...entry, effects, effectDetails: details };
}

module.exports = { normalizeModEffectFields, splitEffect };
