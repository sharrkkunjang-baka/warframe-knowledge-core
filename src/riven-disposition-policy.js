'use strict';
const policy = require('../knowledge/facts/riven-disposition-policy.json');
const previousDispositions = require('../knowledge/facts/riven-disposition-previous.json').entries;
function previousRivenDisposition(uniqueName) { return previousDispositions[uniqueName] || null; }
function effectiveRivenDisposition(value) { return policy.mode === 'uniform' ? policy.value : value; }
function applyRivenDispositionPolicy(entry) {
  const result = { ...entry };
  if ('disposition' in result) result.disposition = effectiveRivenDisposition(result.disposition);
  if ('omegaAttenuation' in result && result.omegaAttenuation != null) result.omegaAttenuation = effectiveRivenDisposition(result.omegaAttenuation);
  if (result.dispositions || result.group === 'kitgun' || result.modularFamily === 'kitgun') result.dispositions = Object.fromEntries(['primary','secondary'].map(form => [form, effectiveRivenDisposition(result.dispositions?.[form])]));
  return result;
}

// 【倾向指令显示模式：唯一开关】
// knowledge/facts/riven-disposition-policy.json -> queryDisplayMode
//   "uniform"（统一版）：词条查询不显示倾向数字；未指定组合时列 2+1 / 3+1；
//                      指定组合时仅列该组合数值，不显示组合标签。
//   "normal" （正常版）：保留原输出格式，显示倾向数字，默认查询 3+1。
// 后续切换只修改这个字段，不要改 stat-ranges.js 的默认组合或输出拼接。
// 此显示开关独立于 mode（实际倾向数值政策），不会更改市场/分析的数值来源。
// 每次查询读取小型配置文件，切换显示模式无需重启 Runtime。
function dispositionQueryDisplayMode() {
  const current = JSON.parse(require('node:fs').readFileSync(require.resolve('../knowledge/facts/riven-disposition-policy.json'), 'utf8'));
  const mode = current.queryDisplayMode ?? 'normal';
  if (!['uniform', 'normal'].includes(mode)) throw new Error('queryDisplayMode must be uniform or normal');
  return mode;
}
module.exports = { dispositionQueryDisplayMode, policy, effectiveRivenDisposition, applyRivenDispositionPolicy, previousRivenDisposition };
