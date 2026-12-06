'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveModEffectValue, isModEffectValue } = require('../src/mod-effect-value');
const { validateModContent } = require('../src/mod-content-validation');
const { modEffectLines, formatModEffectAmount } = require('../src/mod-effect-template');
for (const value of ['1~5', '1～5', '1to5', '1 to 5', ' 1 TO 5 ']) {
  test('range syntax ' + value, () => {
    const effect = { value, mode: 'none', unit: '秒', displayName: '冷却' };
    const entry = { subject: { category: 'mod' }, effects: [effect], effectDetails: ['{effects.0}', '{effects.0-displayname}', '{effects.0.value}{effects.0.unit}', '{effects.0.absValue}', '{effects.0.mode}'] };
    validateModContent(entry);
    assert.deepEqual(resolveModEffectValue(effect), { mode: 'none', magnitude: '1~5', value: '1~5', range: [1, 5] });
    assert.deepEqual(modEffectLines(entry), ['1~5秒 冷却', '1~5秒', '1~5秒', '1~5', 'none']);
  });
}
test('prefixes override mode for ranges as for scalars', () => {
  for (const [value, mode, amount, signed] of [['+1to5','add','+1~5%','1~5'], ['-1~5','remove','-1~5%','-1~-5'], ['×1~5','multiply','×1~5%','1~5'], ['x1to5','multiply','×1~5%','1~5']]) {
    const effect = { value, mode: 'none', unit: '%' };
    assert.equal(resolveModEffectValue(effect).mode, mode);
    assert.equal(resolveModEffectValue(effect).value, signed);
    assert.equal(formatModEffectAmount(effect), amount);
  }
});
test('decimal, scientific and descending endpoints retained', () => {
  assert.equal(resolveModEffectValue({ value: '.5to1e2' }).magnitude, '0.5~100');
  assert.equal(resolveModEffectValue({ value: '5~1' }).magnitude, '5~1');
  assert.deepEqual(resolveModEffectValue({ value: '5' }), { mode: 'add', magnitude: 5, value: 5 });
});
test('malformed or nonfinite ranges stay invalid', () => {
  for (const value of ['1~', '~5', '1~5~9', '1toInfinity', 'NaN~5', '1e999~5', '1~1e999', '1~5秒', 'abc', '', true, null]) assert.equal(isModEffectValue({ value }), false, String(value));
  assert.equal(isModEffectValue({ value: '1~5', mode: 'invalid' }), false);
});
