'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { createKnowledgeCore } = require('..')
const rewards = require('../knowledge/facts/descendia-arcane-rewards.json')
const { appendDescendiaArcaneRewards } = require('../src/descendia-arcane-acquisition')
const { acquisitionCardSections, renderAcquisition } = require('../src/acquisition-protocol')

const card = methods => acquisitionCardSections(methods).acquisition.map(row => row.text).join('\n')
const tail = '沉沦之地每周轮换奖励（第6、13层各1个，第20层3个）(概率)'
const prerequisite = '需要已解锁钢铁之路'

test('Descendia pool modes drive the displayed difficulty, including a shared pool item', () => {
  const normal = appendDescendiaArcaneRewards([], 'Arcane Aegis')
  const steel = appendDescendiaArcaneRewards([], 'Arcane Circumvent')
  assert.equal(card(normal), '普通' + tail)
  assert.equal(renderAcquisition(normal), '普通' + tail)
  assert.equal(card(steel), '钢铁' + tail)
  assert.equal(renderAcquisition(steel), '钢铁' + tail)
  assert.equal(steel[0].prerequisite, 'steel-path')
  const synthetic = 'Synthetic Shared Weekly Reward'
  for (const pool of rewards.pools) pool.arcanes.push(synthetic)
  try {
    const shared = appendDescendiaArcaneRewards([], synthetic)
    assert.equal(shared.length, 1)
    assert.equal(card(shared), '普通和钢铁' + tail)
    assert.equal(renderAcquisition(shared), '普通和钢铁' + tail)
    assert.equal(shared[0].prerequisite, undefined)
  } finally {
    for (const pool of rewards.pools) pool.arcanes.pop()
  }
})

test('redundant unlock text is hidden only for Descendia sources', () => {
  const outside = {
    type: 'reward-or-drop', sourceDisplayName: '其他任务', sourceKind: 'mission-reward',
    prerequisite: 'steel-path', probability: 1
  }
  const inside = { ...outside, locationId: 'acquisition-source.roathes-oblivion', sourceDisplayName: '罗瑟的遗忘' }
  for (const render of [card, renderAcquisition]) {
    assert.ok(render([outside]).includes(prerequisite))
    assert.ok(!render([inside]).includes(prerequisite))
  }
})

test('all 36 reviewed rotations reach actual cards; the three legendary Eidolon arcanes stay out', () => {
  const core = createKnowledgeCore({ approvedOnly: false })
  assert.deepEqual(rewards.pools.map(pool => pool.arcanes.length), [27, 9])
  for (const pool of rewards.pools) {
    for (const name of pool.arcanes) {
      const result = core.getAcquisition(name)
      const card = core.getAcquisitionCard(name)
      const rotations = result.structuredMethods.filter(method => method.variables?.weeklyRewardMode)
      assert.equal(rotations.length, 1, name)
      assert.equal(rotations[0].variables.weeklyRewardMode, pool.mode, name)
      assert.deepEqual(
        card.sections.acquisition.filter(line => line.includes('沉沦之地每周轮换')),
        [(pool.mode === 'normal' ? '普通' : '钢铁') + tail],
        name
      )
      assert.ok(!card.sections.acquisition.join('\n').includes(prerequisite), name)
    }
  }
  for (const name of ['赋能·神盾','赋能·保卫者']) {
    const card = core.getAcquisitionCard(name)
    assert.ok(card.sections.acquisition.includes('普通' + tail), name)
    assert.ok(card.sections.enemy.join('\n').includes('夜灵巨力使'), name)
  }
  for (const name of ['赋能·充沛','赋能·优雅','赋能·壁垒']) {
    const card = core.getAcquisitionCard(name)
    assert.ok(!card.sections.acquisition.join('\n').includes('沉沦之地'), name)
  }
  assert.match(core.getAcquisitionCard('赋能·规避').sections.exchange.join('\n'), /罗瑟.*5.*怒火核/)
})
