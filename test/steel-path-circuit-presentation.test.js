'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { acquisitionCardSections, renderAcquisition } = require('../src/acquisition-protocol')

const summary = Object.freeze({
  type: 'circuit-reward', category: 'arcane', scope: 'item',
  sourceCanonical: 'Steel Path Circuit weekly progress rewards',
  prerequisite: 'steel-path', reviewStatus: 'approved'
})
const portal = Object.freeze({
  ...summary, type: 'reward-or-drop',
  sourceCanonical: 'Optional Undercroft Portals in Duviri on Steel Path',
  sourceDisplayName: '钢铁之路双衍王境地下密室传送门奖励'
})

function detail(label, display, probability, overrides = {}) {
  return Object.freeze({
    type: 'reward-or-drop', category: 'arcane', scope: 'item', sourceKind: 'mission-reward',
    sourceCanonical: `Duviri/Endless: ${label} (Hard)`, sourceDisplayName: `钢铁之路无尽回廊${display}`,
    probability, reviewStatus: 'approved', ...overrides
  })
}

const tier = detail('Tier 1', '第 1 阶段奖励', 0.0443)
const repeat = detail('Repeated Rewards', '重复奖励', 0.0909)
const lines = methods => acquisitionCardSections(methods).acquisition.map(row => row.text)

test('a Steel Path Circuit summary replaces its tier and repeated reward lines in both views', () => {
  const methods = Object.freeze([tier, summary, portal, repeat])
  assert.deepEqual(lines(methods), [
    '有时作为钢铁回廊阶段奖励\n需要已解锁钢铁之路',
    '钢铁之路双衍王境地下密室传送门奖励（概率）\n需要已解锁钢铁之路'
  ])
  const text = renderAcquisition(methods)
  assert.match(text, /有时作为钢铁回廊阶段奖励/)
  assert.match(text, /双衍王境地下密室传送门奖励/)
  assert.doesNotMatch(text, /第 1 阶段|重复奖励/)
  assert.deepEqual(methods.map(method => method.probability), [0.0443, undefined, undefined, 0.0909])
})

test('tiers without a visible matching summary keep their detail', () => {
  const detailedLines = ['完成钢铁之路无尽回廊第 1 阶段奖励概率获得（4.43%）', '完成钢铁之路无尽回廊重复奖励概率获得（9.09%）']
  assert.deepEqual(lines([tier, repeat]), detailedLines)
  assert.deepEqual(lines([{ ...summary, reviewStatus: 'review-required' }, tier, repeat]), detailedLines)
  assert.ok(lines([{ ...summary, scope: 'blueprint' }, tier]).includes(detailedLines[0]))
  const normal = detail('Tier 1', '第 1 阶段奖励', 0.05, {
    sourceCanonical: 'Duviri/Endless: Tier 1 (Normal)', sourceDisplayName: '普通无尽回廊第 1 阶段奖励'
  })
  assert.ok(lines([summary, normal]).includes('偶尔作为普通回廊阶段奖励'))
})
