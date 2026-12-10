'use strict'

const fs = require('fs')
const path = require('path')

// 永久出库（Prime Legends）遗物掉落表：节点 -> 遗物，唯一真源是 facts 文件。
const FACTS = (() => {
  try { return require('../knowledge/facts/perita-relic-nodes.json') } catch (_) { return { nodes: [], rotation: 'A 轮', alternativeNote: '' } }
})()

const ERA_ZH = Object.freeze({ Lith: '古纪', Meso: '前纪', Neo: '中纪', Axi: '后纪' })
const ERA_EN = Object.freeze({ 古纪: 'Lith', 前纪: 'Meso', 中纪: 'Neo', 后纪: 'Axi' })

function normalizeRelicName(name) {
  const match = String(name || '').match(/^(Lith|Meso|Neo|Axi|古纪|前纪|中纪|后纪)\s*([A-Z]+\d+)/i)
  if (!match) return null
  const rawEra = match[1]
  const era = ERA_EN[rawEra] || (rawEra[0].toUpperCase() + rawEra.slice(1).toLowerCase())
  const code = match[2].toUpperCase()
  return { key: `${era} ${code}`, label: `${ERA_ZH[era] || era} ${code}` }
}

const RELIC_NODE = new Map()
for (const node of FACTS.nodes || []) {
  for (const relic of node.relics || []) RELIC_NODE.set(relic, node)
}

// 官方掉落索引：item canonical -> 遗物行。这里反转成 遗物 -> 奖励名集合，
// 用来回答「这个战甲/武器到底落在佩里塔哪几个遗物里」，不再按历史遗物全量罗列。
let REWARDS_BY_RELIC = null
function rewardsByRelic() {
  if (REWARDS_BY_RELIC) return REWARDS_BY_RELIC
  const index = new Map()
  try {
    const file = path.join(__dirname, '..', 'generated', 'official-drop-table-index.json')
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
    for (const [itemCanonical, rows] of Object.entries(raw.relicRewardsByItem || {})) {
      for (const row of rows || []) {
        const normalized = normalizeRelicName(row.relicCanonical || row.relic || '')
        if (!normalized) continue
        if (!index.has(normalized.key)) index.set(normalized.key, new Set())
        index.get(normalized.key).add(String(itemCanonical))
      }
    }
  } catch (_) {
    // 索引缺失时退化为空表：宁可不显示，也不编造。
  }
  REWARDS_BY_RELIC = index
  return index
}

const escapeRegExp = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// 该战甲/武器的部件是否落在这个遗物里（"Volt Prime Blueprint"、"Vectis Prime Barrel"）。
function relicContainsSubject(relicKey, subject) {
  const rewards = rewardsByRelic().get(relicKey)
  if (!rewards || !subject) return false
  const pattern = new RegExp(`^${escapeRegExp(subject)}(?:\\s+Prime)?\\s`, 'iu')
  for (const reward of rewards) {
    if (pattern.test(reward)) return true
  }
  return false
}

// 只输出「这个战甲/武器自己在佩里塔节点里的遗物」，不泄露整表，也不列历史遗物。
function describePermanentLines(subject) {
  const rotation = FACTS.rotation || 'A 轮'
  const lines = ['遗物获取方式：']
  let total = 0
  for (const node of FACTS.nodes || []) {
    const relics = (node.relics || [])
      .filter(relic => relicContainsSubject(relic, subject))
      .map(relic => normalizeRelicName(relic)?.label || relic)
    if (!relics.length) continue
    total += relics.length
    lines.push(`${node.name}·${node.mission}（${rotation}）：${relics.join(' / ')}`)
  }
  if (!total) lines.push('佩里塔节点中没有该战甲/武器的遗物')
  if (FACTS.alternativeNote) lines.push(`说明：${FACTS.alternativeNote}`)
  return lines
}

// 把一串遗物名归到 Perita 节点上（仅用于已知遗物列表的场景）。
function describePeritaRelics(relicNames, options = {}) {
  const rotation = options.rotation || FACTS.rotation || 'A 轮'
  const buckets = new Map()
  for (const raw of relicNames || []) {
    const normalized = normalizeRelicName(raw)
    if (!normalized) continue
    const node = RELIC_NODE.get(normalized.key)
    if (!node) continue
    if (!buckets.has(node.id)) buckets.set(node.id, { node, relics: [] })
    const bucket = buckets.get(node.id)
    if (!bucket.relics.includes(normalized.label)) bucket.relics.push(normalized.label)
  }
  const lines = []
  for (const { node, relics } of buckets.values()) {
    lines.push(`${node.name}·${node.mission}（${rotation}）：${relics.join(' / ')}`)
  }
  return lines
}

function allNodeLines(options = {}) {
  const rotation = options.rotation || FACTS.rotation || 'A 轮'
  return (FACTS.nodes || []).map(node => {
    const relics = (node.relics || []).map(relic => normalizeRelicName(relic)?.label || relic)
    return `${node.name}·${node.mission}（${rotation}）：${relics.join(' / ')}`
  })
}

function nodeLabelForRelic(name) {
  const normalized = normalizeRelicName(name)
  if (!normalized) return null
  const node = RELIC_NODE.get(normalized.key)
  if (!node) return null
  return { name: node.name, mission: node.mission, label: `${node.name}·${node.mission}` }
}

module.exports = { describePeritaRelics, describePermanentLines, allNodeLines, nodeLabelForRelic, RELIC_NODE, normalizeRelicName, relicContainsSubject }
