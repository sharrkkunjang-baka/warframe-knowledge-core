'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createKnowledgeCore } = require('..');
const { acquisitionCardSections, renderAcquisition } = require('../src/acquisition-protocol');

function reward(rotation, overrides = {}) {
  return {
    type: 'reward-or-drop',
    sourceKind: 'mission-reward',
    sourceCanonical: `Arbitrations, Rotation ${rotation}`,
    sourceDisplayName: `仲裁，轮次 ${rotation}`,
    sourceEntityId: `test.arbitration.${rotation}`,
    probability: 0.05,
    quantity: 1,
    ...overrides
  };
}

function acquisitionLines(methods) {
  return acquisitionCardSections(methods).acquisition.map(row => row.text);
}

test('same source and per-round probability share one line without changing methods', () => {
  const methods = [Object.freeze(reward('C')), Object.freeze(reward('A'))];
  const expected = '完成仲裁 A、C 轮概率获得（各 5%）';
  assert.deepEqual(acquisitionLines(methods), [expected]);
  assert.equal(renderAcquisition(methods), expected);
  assert.deepEqual(methods.map(method => method.sourceCanonical), ['Arbitrations, Rotation C', 'Arbitrations, Rotation A']);
});

test('different probabilities, unknown probabilities and other sources stay separate', () => {
  assert.deepEqual(acquisitionLines([reward('A'), reward('C', { probability: 0.07 })]), [
    '完成仲裁 A轮概率获得（5%）',
    '完成仲裁 C轮概率获得（7%）'
  ]);
  assert.equal(acquisitionLines([reward('A', { probability: null }), reward('C', { probability: null })]).length, 2);
  assert.equal(acquisitionLines([reward('A'), reward('C', { sourceCanonical: 'Other, Rotation C' })]).length, 2);
  assert.equal(acquisitionLines([reward('A'), reward('C', { quantity: 2 })]).length, 2);
  assert.deepEqual(acquisitionLines([reward('A'), reward('A')]), ['完成仲裁 A轮概率获得（5%）']);
});

test('Pistoleer card compacts the rotations and preserves exchange and structured sources', () => {
  const core = createKnowledgeCore({ approvedOnly: false });
  const result = core.getAcquisition('赋能·枪炮');
  const card = core.getAcquisitionCard('赋能·枪炮');
  assert.deepEqual(card.sections.acquisition, ['完成仲裁 A、C 轮概率获得（各 5%）']);
  assert.match(card.sections.exchange.join('\n'), /10.*生息精华/);
  const rotations = result.structuredMethods.filter(method => method.sourceKind === 'mission-reward');
  assert.deepEqual(rotations.map(method => [method.sourceCanonical, method.probability]), [
    ['Arbitrations, Rotation A', 0.05],
    ['Arbitrations, Rotation C', 0.05]
  ]);
});