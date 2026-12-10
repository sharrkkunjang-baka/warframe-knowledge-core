'use strict'
const { normalizeCambionCycleText } = require('./cambion-cycles')
const { renderEidolonSource } = require('./eidolon-acquisition')

const { isRailjackCacheSource, railjackCacheObjective } = require('./railjack-cache-acquisition')

const TYPES = Object.freeze(['none', 'currency', 'standing', 'quest', 'item', 'mode'])
const EXCHANGE_METHOD_TYPES = Object.freeze(['vendor-exchange', 'vendor-or-syndicate-exchange', 'syndicate-exchange'])
const EXCHANGE_REQUIREMENT_PROTOCOL = Object.freeze({
  'vendor-exchange': Object.freeze(['currency', 'standing', 'item']),
  'vendor-or-syndicate-exchange': Object.freeze(['currency', 'standing', 'item']),
  'syndicate-exchange': Object.freeze(['standing', 'currency'])
})

function normalizeRequirements(value) {
  const source = value && typeof value === 'object' ? value : { type: 'none' }
  const type = TYPES.includes(source.type) ? source.type : 'none'
  if (type === 'currency') return {
    type,
    usage: source.usage === 'crafting' ? 'crafting' : 'exchange',
    npcId: source.npcId || null,
    locationId: source.locationId || null,
    ...(source.rank != null ? { rank: source.rank } : {}),
    ...(source.rankName ? { rankName: source.rankName } : {}),
    ...(Number.isInteger(source.chooseCount) && source.chooseCount > 0 ? { chooseCount: source.chooseCount } : {}),
    currency: (source.currency || []).map(item => {
      const amount = Number(item.amount)
      const amountRange = Array.isArray(item.amountRange) && item.amountRange.length === 2
        ? item.amountRange.map(Number)
        : null
      if (item.currencyId && amountRange?.every(value => Number.isFinite(value) && value > 0)) return { currencyId: item.currencyId, amountRange }
      if (item.currencyId && Number.isFinite(amount) && amount > 0) return { currencyId: item.currencyId, amount }
      // 数量未知但货币本身可信（例如卡娅用贴纸芯片兑换时光科研赋能）：
      // 保留货币身份，数量交给渲染层省略，不要整条货币被丢掉。
      if (item.currencyId) return { currencyId: item.currencyId }
      return null
    }).filter(Boolean),
    boosterPolicy: 'currency-entity-metadata'
  }
  if (type === 'standing') {
    const amount = Number(source.amount ?? source.standing)
    return { type, npcId: source.npcId || null, locationId: source.locationId || null, rank: source.rank ?? null, rankName: source.rankName || null, blueprintRank: source.blueprintRank ?? null, blueprintRankName: source.blueprintRankName || null, ...(source.factionId ? { factionId: source.factionId } : {}), ...(Number.isFinite(amount) && amount > 0 ? { amount } : {}) }
  }
  if (type === 'item') return { ...source, type, items: (source.items || []).map(item => ({ ...item, amount: Number(item.amount || 1) })), taskRules: (source.taskRules || []).map(String).filter(Boolean) }
  if (type === 'mode') return { type, modeId: source.modeId || null }
  return { ...source, type }
}

function missionCompletionDependency(entity) {
  const dependency = entity?.acquisitionDependency?.acquisition
  return dependency?.type === 'mission-completion' ? dependency : null
}

function sameMissionCompletionRule(left, right) {
  return left && right
    && left.normalAmount?.min === right.normalAmount?.min
    && left.normalAmount?.max === right.normalAmount?.max
    && left.steelPathAmount?.min === right.steelPathAmount?.min
    && left.steelPathAmount?.max === right.steelPathAmount?.max
    && left.bonus === right.bonus
}

function combinedMissionCurrencySummary(currencies, registries) {
  if (currencies.length < 2) return null
  const dependencies = currencies.map(item => missionCompletionDependency(item.entity))
  if (dependencies.some(dependency => !dependency) || !dependencies.every(dependency => sameMissionCompletionRule(dependency, dependencies[0]))) return null
  const names = currencies.map(item => item.entity.displayName || item.entity.canonical)
  const locations = dependencies.map(dependency => {
    const location = registries.locations.get(dependency.locationId)
    return location ? (location.displayName || location.canonical) : ''
  })
  if (locations.some(location => !location)) return null
  const amountText = new Set(currencies.map(item => item.amount)).size === 1
    ? `各需要${currencies[0].amount}个`
    : currencies.map(item => `${item.entity.displayName || item.entity.canonical}需要${item.amount}个`).join('，')
  const rule = dependencies[0]
  const routes = names.map((name, index) => `${name}完成${locations[index]}获得`).join('；')
  return `${names.join('和')}：${routes}；普通难度 ${rule.normalAmount.min}-${rule.normalAmount.max} 个，钢铁之路 ${rule.steelPathAmount.min}-${rule.steelPathAmount.max} 个；${rule.bonus}`
}

function currencyAcquisitionSummary(entity, registries) {
  const dependency = entity?.acquisitionDependency
  if (!dependency) return null
  if (dependency.acquisitionSummary) return dependency.acquisitionSummary
  const name = (registry, id) => { const item = registry.get(id); return item ? (item.displayName || item.canonical) : '' }
  if (dependency.type === 'mission-enemy-drop') {
    const node = registries.locations.get(dependency.missionNodeId)
    if (!node) return null
    return `在${name(registries.locations, node.parentId)}的${name(registries.locations, node.id)}（${name(registries.missionTypes, dependency.missionTypeId)}）击败爆破使获得，普通每只 ${dependency.normalAmount.min}-${dependency.normalAmount.max}，钢铁之路每只 ${dependency.steelPathAmount.min}-${dependency.steelPathAmount.max}`
  }
  if (dependency.type === 'mission-rotation-reward') {
    const node = registries.locations.get(dependency.missionNodeId)
    if (!node) return null
    const location = name(registries.locations, node.parentId || dependency.locationId)
    const mission = name(registries.locations, dependency.missionNodeId)
    const missionType = name(registries.missionTypes, dependency.missionTypeId)
    const exclusion = dependency.excludedActivity ? `；${dependency.excludedActivity}中的该任务不奖励` : ''
    return `完成${location}${mission}的${missionType}任务，每 ${dependency.wavesPerRotation} 波结算：普通 ${dependency.normalAmount.min}-${dependency.normalAmount.max} 个，钢铁之路 ${dependency.steelPathAmount.min}-${dependency.steelPathAmount.max} 个${exclusion}`
  }
  if (dependency.type === 'boss-and-spiral-completion') {
    const gameMode = name(registries.locations, dependency.gameModeId)
    const location = name(registries.locations, dependency.locationId)
    if (!gameMode || !location || !dependency.bossName || !dependency.finalBossName) return null
    const moods = (dependency.moodSpirals || []).join('、')
    const route = `在${gameMode}中，于${moods}复眠螺旋前往${location}，击败 ${dependency.bossName}，并在同一轮任务中击败${dependency.finalBossName}后结算获得`
    return dependency.note ? `${route}；${dependency.note}` : route
  }
  if (dependency.type === 'bounty-completion-or-compost') return `完成${dependency.bountyName}获得：普通难度 ${dependency.normalAmount.min}-${dependency.normalAmount.max} 个，钢铁之路 ${dependency.steelPathAmount.min}-${dependency.steelPathAmount.max} 个；多余蘑菇样本每个可堆肥获得 ${dependency.compostAmount} 个`
  if (dependency.type === 'mission-completion-or-container') return `完成${name(registries.locations, dependency.locationId)}获得：普通难度 ${dependency.normalAmount} 个，钢铁之路 ${dependency.steelPathAmount} 个；破坏${dependency.containerName}可额外获得，普通每个 ${dependency.normalContainerAmount.min}-${dependency.normalContainerAmount.max} 个，钢铁之路每个 ${dependency.steelPathContainerAmount.min}-${dependency.steelPathContainerAmount.max} 个`
  if (dependency.type === 'mission-reward-or-container') return `完成${name(registries.locations, dependency.locationId)}层级结算获得${dependency.normalAmount}个（钢铁${dependency.steelPathAmount}）或破坏储存容器`
  if (dependency.type === 'mission-completion') {
    const location = name(registries.locations, dependency.locationId)
    const missionType = name(registries.missionTypes, dependency.missionTypeId)
    return `完成${location}${missionType && !location.includes(`（${missionType}）`) ? `（${missionType}）` : ''}获得`
  }
  if (dependency.acquisition?.type === 'mission-completion') return `完成${name(registries.locations, dependency.acquisition.locationId)}获得：普通难度 ${dependency.acquisition.normalAmount.min}-${dependency.acquisition.normalAmount.max} 个，钢铁之路 ${dependency.acquisition.steelPathAmount.min}-${dependency.acquisition.steelPathAmount.max} 个；${dependency.acquisition.bonus}`
  return null
}

function exchangeActor(registries, id) {
  if (!id) return null
  return registries?.npcs?.get(id) || registries?.arcaneSources?.get(id) || registries?.locations?.get(id) || null
}

function isExchangeActor(entity) {
  return Boolean(entity && ['npc', 'store', 'acquisition-source'].includes(entity.kind))
}

function isLocationStoreActor(method, requirement, actor) {
  if (actor || requirement.npcId || method.npcId || method.sourceEntityId) return false
  const locationId = requirement.locationId || method.locationId || null
  return Boolean(locationId && /^(?:interface|store)\./.test(locationId))
}

function exchangeRequirementIssues(method, registries) {
  if (!EXCHANGE_METHOD_TYPES.includes(method?.type)) return []
  const requirement = normalizeRequirements(method.requirements)
  const actorId = requirement.npcId || method.npcId || method.sourceEntityId || null
  const actor = exchangeActor(registries, actorId)
  const factionId = requirement.factionId || method.factionId || null
  const faction = factionId ? registries?.factions?.get(factionId) : null
  const locationId = requirement.locationId || method.locationId || actor?.locationId || actor?.parentId || null
  const factionStanding = requirement.type === 'standing' && Boolean(faction)
  const allowedRequirements = EXCHANGE_REQUIREMENT_PROTOCOL[method.type] || []
  const issues = []
  if ((!actorId || !isExchangeActor(actor)) && !factionStanding && !isLocationStoreActor(method, requirement, actor)) issues.push('actor')
  if ((!locationId || !registries?.locations?.get(locationId)) && !factionStanding) issues.push('location')
  if (!allowedRequirements.includes(requirement.type)) issues.push('requirements')
  if (requirement.type === 'standing') {
    if (!(Number(requirement.amount) > 0)) issues.push('amount')
    if ((requirement.rankName || method.requiredRankName || Number.isInteger(method.requiredLevel)) && !Number.isInteger(requirement.rank)) issues.push('rank')
  }
  if (requirement.type === 'currency') {
    // 数量是可选的：没有可靠数量证据时只输出货币名（例如卡娅的贴纸芯片兑换），
    // 只有"写了数量却不合法"才判为 currency-amount 问题。
    const invalidAmount = item => {
      if (item.amount == null && !Array.isArray(item.amountRange)) return false
      if (Array.isArray(item.amountRange)) return !(item.amountRange.length === 2 && item.amountRange.every(value => Number(value) > 0))
      return !(Number(item.amount) > 0)
    }
    if (!(requirement.currency || []).length || requirement.currency.some(item => !item.currencyId || invalidAmount(item))) issues.push('currency-amount')
    if ((requirement.rankName || method.requiredRankName || Number.isInteger(method.requiredLevel)) && !Number.isInteger(requirement.rank)) issues.push('rank')
  }
  if (requirement.type === 'item' && !requirement.itemGroupId) issues.push('item-group')
  return [...new Set(issues)]
}

function standingRankPrefix(rank, rankName) {
  if (rank == null || rank === 0) return ''
  const localizedRankName = rankName && !/[A-Za-z]/.test(String(rankName)) ? String(rankName).trim() : ''
  return `达到${rank}级${localizedRankName ? `（${localizedRankName}）` : ''}声望后`
}

function renderRequirements(value, registries) {
  const requirement = normalizeRequirements(value)
  if (requirement.type === 'none') return []
  if (requirement.type === 'mode') {
    if (requirement.modeId === 'steel-path') return ['仅钢铁之路模式掉落']
    return []
  }
  if (requirement.type === 'quest') {
    const quest = requirement.questId ? registries.quests.get(requirement.questId) : null
    return [quest ? `完成任务「${quest.displayName || quest.canonical}」` : requirement.questName ? `完成任务「${requirement.questName}」` : '完成指定任务']
  }
  const entityName = (registry, id) => { const item = id ? registry.get(id) : null; return item ? (item.displayName || item.canonical) : '' }
  const npc = requirement.npcId ? (registries.npcs.get(requirement.npcId) || registries.arcaneSources?.get(requirement.npcId) || registries.locations?.get(requirement.npcId)) : null
  const locationId = requirement.locationId || npc?.locationId || npc?.parentId
  const locationName = entityName(registries.locations, locationId)
  const npcName = entityName(registries.npcs, requirement.npcId) || entityName(registries.arcaneSources, requirement.npcId) || entityName(registries.locations, requirement.npcId)
  if (requirement.type === 'item') {
    if (requirement.recipeId) return []
    if (requirement.itemGroupId) {
      const groupName = requirement.itemGroupLabel || (requirement.itemGroupId === 'resource-group.perita' ? '佩里塔资源' : '指定资源')
      const vendor = npcName ? `${locationName ? `${locationName}的` : ''}${npcName}` : (locationName || '对应商店')
      return [`在${vendor}处使用随机${groupName}兑换，所需资源种类与数量由商店轮换决定`]
    }
    const items = (requirement.items || []).map(item => `${Number(item.amount || 1)}个${item.displayName || item.canonical || item.itemId}`).filter(Boolean)
    return [...(items.length ? [`任务入口：使用${items.join('和')}开启对应特殊任务`] : []), ...(requirement.taskRules?.length ? ['特殊任务规则：', ...requirement.taskRules] : [])]
  }
  if (requirement.type === 'standing') {
    if (!(Number(requirement.amount) > 0)) return []
    if (requirement.npcId === 'npc.cephalon-simaris') return [`于中枢SIMARIS处花费${requirement.amount.toLocaleString('zh-CN')}声望兑换`]
    const factionName = entityName(registries.factions, requirement.factionId)
    const rank = standingRankPrefix(requirement.rank, requirement.rankName)
    if (factionName) return [`在${factionName}供奉商店${rank}消耗${requirement.amount.toLocaleString('zh-CN')}声望兑换`]
    if (!locationName || !npcName) return []
    if (requirement.blueprintRank != null && requirement.blueprintRank !== requirement.rank) return [`${locationName}的${npcName}：总图需要 ${requirement.blueprintRank}级声望，部件蓝图需要 ${requirement.rank}级声望兑换`]
    return [`在${locationName}的${npcName}处${rank}消耗${requirement.amount.toLocaleString('zh-CN')}声望兑换`]
  }
  if (requirement.type !== 'currency') return []
  const currencies = requirement.currency.map(item => ({ ...item, entity: registries.currencies.get(item.currencyId || item.currencyCanonical) })).filter(item => item.entity)
  const isMaphicaExchange = requirement.usage === 'exchange'
    && requirement.npcId === 'npc.roathe'
    && currencies.length === 1
    && currencies[0].entity?.id === 'currency.maphica'
  const formatAmount = value => Number(value).toLocaleString('zh-CN')
  // 没有可靠数量证据时只输出货币名，避免渲染成「NaN个」。
  const amountText = item => item.amountRange
    ? `${formatAmount(item.amountRange[0])}-${formatAmount(item.amountRange[1])}个`
    : Number.isFinite(Number(item.amount)) ? `${formatAmount(item.amount)}个` : ''
  const currencyText = currencies.map(item => `${amountText(item)}${item.entity.displayName || item.entity.canonical}`).join('、')
  const choiceText = requirement.chooseCount && requirement.chooseCount < currencies.length
    ? `（随机选择其中${requirement.chooseCount}种）`
    : ''
  const rank = standingRankPrefix(requirement.rank, requirement.rankName)
  const route = isMaphicaExchange
    ? `在解剖圣所的大教堂"罗瑟"处花费${currencyText}兑换`
    : requirement.usage === 'crafting'
    ? `在${locationName}制造需要${currencyText}`
    : npcName && locationName ? `在${locationName}的${npcName}处${rank}消耗${currencyText}${choiceText}兑换` : ''
  const fixedCurrencies = currencies.filter(item => Number.isFinite(item.amount))
  const combinedDependency = fixedCurrencies.length === currencies.length ? combinedMissionCurrencySummary(currencies, registries) : null
  const dependencies = combinedDependency ? [combinedDependency] : currencies.map(({ entity, amount, amountRange }) => {
    const summary = currencyAcquisitionSummary(entity, registries)
    if (!summary) return null
    // 人工校订过的获取文案（acquisitionDependency.acquisitionSummary）已经是完整句子，不再重复货币名。
    if (entity?.acquisitionDependency?.acquisitionSummary) return summary
    if (isMaphicaExchange) return `${entity.displayName || entity.canonical}：${summary}`
    return `${entity.displayName || entity.canonical}：${summary}`
  }).filter(Boolean)
  const { userLines: boosterLines } = summarizeCurrencyBoosterEffects(currencies)
  return [
    route,
    ...(dependencies.length ? [...(isMaphicaExchange ? [] : ['所需货币怎么刷：']), ...dependencies] : []),
    ...boosterLines
  ].filter(Boolean)
}

const BOOSTER_FIELD_LABELS = Object.freeze({
  resourceAmount: '资源数量加成',
  resourceDropChance: '资源掉落几率加成'
})

const BOOSTER_USER_EFFECTS = Object.freeze({
  resourceAmount: Object.freeze({
    affected: () => '吃',
    unaffected: () => '不吃'
  }),
  resourceDropChance: Object.freeze({
    affected: () => '吃',
    unaffected: () => '不吃'
  })
})

function currencyBoosterStatus(entity, field) {
  return ['affected', 'unaffected'].includes(entity?.boosterEffects?.[field])
    ? entity.boosterEffects[field]
    : 'unknown'
}

function summarizeCurrencyBoosterEffects(currencies) {
  const userLines = []
  const diagnostics = []
  for (const field of Object.keys(BOOSTER_FIELD_LABELS)) {
    const groups = new Map()
    for (const { entity } of currencies || []) {
      if (!entity) continue
      const status = currencyBoosterStatus(entity, field)
      const names = groups.get(status) || []
      names.push({
        id: entity.id || null,
        displayName: entity.displayName || entity.canonical || entity.id || ''
      })
      groups.set(status, names)
    }
    for (const [status, entries] of groups) {
      const names = entries.map(item => item.displayName).filter(Boolean).join('、')
      if (status === 'unknown') {
        diagnostics.push({
          kind: 'currency-booster-unknown',
          field,
          label: BOOSTER_FIELD_LABELS[field],
          currencyIds: entries.map(item => item.id).filter(Boolean),
          currencyNames: entries.map(item => item.displayName).filter(Boolean),
          reviewStatus: 'review-required'
        })
        continue
      }
      if (names) userLines.push(`${BOOSTER_FIELD_LABELS[field]}：${BOOSTER_USER_EFFECTS[field][status](names)}`)
    }
  }
  return { userLines, diagnostics }
}

function collectCurrencyBoosterDiagnostics(value, registries) {
  const requirement = normalizeRequirements(value)
  if (requirement.type !== 'currency') return []
  const currencies = requirement.currency
    .map(item => ({ ...item, entity: registries.currencies.get(item.currencyId || item.currencyCanonical) }))
    .filter(item => item.entity)
  return summarizeCurrencyBoosterEffects(currencies).diagnostics
}

function normalizeVisibleLine(value) {
  return String(value || '')
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .replace(/[，,。；;：:！？!?（）()「」『』【】]/g, '')
    .replace(/仲裁阁下的奖励处/g, '仲裁荣誉商店')
    .replace(/找(.+?)兑换/g, '$1处兑换')
    .trim()
}

function weeklyExchangeLimit(method) {
  return method.availability === 'weekly' && Number.isInteger(method.quantity) && method.quantity > 0
    ? `（每周限兑换 ${method.quantity} 个）`
    : ''
}

function mergeMethodPresentationLines(method, headline, requirementLines = []) {
  const output = []
  const add = line => {
    if (!line) return
    const key = normalizeVisibleLine(line)
    if (!key || output.some(item => normalizeVisibleLine(item) === key)) return
    output.push(line)
  }
  let mergedHeadline = headline
  for (const line of requirementLines) {
    if (
      mergedHeadline &&
      /兑换/.test(mergedHeadline) &&
      /兑换/.test(line) &&
      ['currency', 'standing'].includes(method?.requirements?.type) &&
      /^在.+(?:消耗|兑换)/.test(String(line)) &&
      EXCHANGE_METHOD_TYPES.includes(method?.type)
    ) {
      const isMaphicaExchange = (method?.requirements?.currency || []).some(item => item.currencyId === 'currency.maphica')
        && method?.requirements?.npcId === 'npc.roathe'
      const scopePrefix = isMaphicaExchange ? '' : (String(mergedHeadline).match(/^([^：]+：)/)?.[1] || '')
      mergedHeadline = `${scopePrefix}${line}${weeklyExchangeLimit(method)}`
      continue
    }
    add(line)
  }
  if (method?.variables?.steelPathNote) add(method.variables.steelPathNote)
  const result = []
  if (mergedHeadline) result.push(mergedHeadline)
  for (const line of output) {
    const key = normalizeVisibleLine(line)
    if (!result.some(item => normalizeVisibleLine(item) === key)) result.push(line)
  }
  return result
}

function nearDuplicateVisibleLines(lines) {
  const values = (lines || []).map(line => String(line || '').trim()).filter(Boolean)
  const failures = []
  for (let left = 0; left < values.length; left++) {
    for (let right = left + 1; right < values.length; right++) {
      const a = normalizeVisibleLine(values[left])
      const b = normalizeVisibleLine(values[right])
      if (!a || !b) continue
      const same = a === b
      const redundantExchange = !/成本固定/.test(a + b) && /兑换/.test(a) && /兑换/.test(b) && (
        a.includes(b) || b.includes(a) ||
        (/需要\d+个/.test(a) !== /需要\d+个/.test(b))
      )
      if (same || redundantExchange) failures.push({ left: values[left], right: values[right] })
    }
  }
  return failures
}

const ACQUISITION_ENTITY_ZH = Object.freeze({
  "Saya's Visions": '萨娅的异象', 'Shrine Defense': '祈运坛防御',
  'Kuva Fortress': '赤毒要塞', Earth: '地球', Venus: '金星', Mercury: '水星', Mars: '火星', Phobos: '火卫一',
  Ceres: '谷神星', Jupiter: '木星', Europa: '欧罗巴', Saturn: '土星', Uranus: '天王星', Neptune: '海王星',
  Pluto: '冥王星', Sedna: '赛德娜', Eris: '阋神星', Lua: '月球', Deimos: '火卫二', Void: '虚空',
  Assassination: '刺杀', Defense: '防御', Survival: '生存', Capture: '捕获', Rescue: '救援', Spy: '间谍',
  Disruption: '中断', Exterminate: '歼灭', Interception: '拦截', Excavation: '挖掘', 'Point of Interest': '兴趣点'
})

function stripBountyRotationTerms(value) {
  const text = String(value || '')
  if (!/赏金|\bBount(?:y|ies)\b/i.test(text)) return text
  return text
    .replace(/\s*[（(]?\s*(?:Rotation\s*)?[A-C](?:\s*[\/、,，]\s*(?:Rotation\s*)?[A-C])*\s*(?:轮)?\s*[）)]?/gi, '')
    .replace(/\s*[ABC](?:\s*[\/、,，]\s*[ABC])+\s*轮/gi, '')
    .replace(/\s*[ABC]轮/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function localizeAcquisitionText(value) {
  const { granumVoidDisplayName } = require('./granum-void')
  const granumVoid = granumVoidDisplayName(value)
  if (granumVoid) return granumVoid
  let output = String(value || '')
    .replace(/^(?:全部蓝图|整套蓝图|总图及全部部件)(?=\s*[：:])/gm, '全套')
    .replace(/Shrine\s*防御/gi, '祈运坛防御')
    .replace(/Höllvania/g, '霍瓦尼亚')
    .replace(/WF1999 Bounty/g, '1999 赏金')
    .replace(/\b(Earth|Venus|Saturn|Neptune|Pluto) Proxima\b/gi, (_match, planet) => `${ACQUISITION_ENTITY_ZH[planet[0].toUpperCase() + planet.slice(1).toLowerCase()] || planet}比邻星域`)
    .replace(/Nightmare Mode/g, '\u5669\u68a6\u6a21\u5f0f')
    .replace(/\bRotation\s*([A-C])\b/gi, '$1轮')
    .replace(/\bStanding\b/gi, '声望')
    .replace(/\s*[（(](?:Void Armageddon|Void Cascade)[）)]/gi, '')
  for (const [canonical, displayName] of Object.entries(ACQUISITION_ENTITY_ZH).sort((left, right) => right[0].length - left[0].length)) {
    output = output.replace(new RegExp(`\\b${canonical.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')}\\b`, 'gi'), displayName)
  }
  return normalizeCambionCycleText(stripBountyRotationTerms(output))
}

function stripEmbeddedEnglishMissionTypeParenthetical(text, localizedMissionType = '') {
  let value = String(text || '').trim()
  if (!value) return value
  const localized = String(localizedMissionType || '').trim()
  value = value.replace(/\s*[（(]([^）)]*)[）)]/g, (match, inner) => {
    const label = String(inner).trim()
    if (!label) return match
    if (localized && label === localized) return match
    if (/[\u4e00-\u9fff]/.test(label)) return match
    if (/^[\x00-\x7F\s:+-]+$/.test(label)) return ''
    return match
  })
  return value.replace(/\s{2,}/g, ' ').trim()
}

function resolveMissionLocationName(method, sourceText, options = {}) {
  const rawSource = String(method.sourceCanonical || '')
  const baseMissionTypeName = localizeAcquisitionText(method.missionTypeDisplayName || method.missionTypeCanonical || '')
  const missionTypeName = /archwing/i.test(rawSource) && baseMissionTypeName && !/^鏇茬考/.test(baseMissionTypeName)
    ? `鏇茬考${baseMissionTypeName}`
    : baseMissionTypeName
  const isGenericNightmareSource = /^Nightmare Mode(?: Missions| Rescue)?$/i.test(rawSource)
  if (isGenericNightmareSource) return { locationName: '', missionTypeName }
  const eliteSanctuaryContext = [
    rawSource,
    method.sourceDisplayName,
    method.locationDisplayName,
    sourceText
  ].filter(Boolean).join(' ')
  if (/(?:Elite Sanctuary Onslaught|精英(?:级)?圣殿突袭)/i.test(eliteSanctuaryContext)) {
    return { locationName: '精英圣殿突袭', missionTypeName }
  }
  const rawLocation = method.locationDisplayName || method.sourceDisplayName || sourceText || ''
  const locationName = stripEmbeddedEnglishMissionTypeParenthetical(localizeAcquisitionText(rawLocation), missionTypeName)
  return { locationName, missionTypeName }
}

function isEliteSanctuaryMethod(method) {
  if (method?.type !== 'mission-reward') return false
  const context = [
    method.sourceCanonical,
    method.sourceDisplayName,
    method.locationDisplayName
  ].filter(Boolean).join(' ')
  return /(?:Elite Sanctuary Onslaught|精英(?:级)?圣殿突袭)/i.test(context)
}

function eliteSanctuaryRotationKey(method) {
  const variables = method.variables || {}
  return JSON.stringify([
    method.scope || 'item',
    variables.presentationLabel || variables.partName || '',
    method.sourceCanonical || '',
    method.locationId || '',
    method.missionTypeDisplayName || method.missionTypeCanonical || ''
  ])
}

function hasHigherEliteSanctuaryRotationPair(methods) {
  const groups = new Map()
  for (const method of methods || []) {
    if (!isEliteSanctuaryMethod(method)) continue
    const rotation = String(method.rotation || '').toUpperCase()
    if (!['A', 'C'].includes(rotation) || !Number.isFinite(Number(method.chance))) continue
    const key = eliteSanctuaryRotationKey(method)
    const group = groups.get(key) || {}
    group[rotation] = method
    groups.set(key, group)
  }
  return [...groups.values()].some(group => Number(group.C?.chance) > Number(group.A?.chance))
}

function simplifyHigherEliteSanctuaryRotationLines(lines, methods) {
  if (!hasHigherEliteSanctuaryRotationPair(methods)) return lines
  const visibleLines = (lines || []).map(line => String(line || ''))
  const aPrefixes = new Set(
    visibleLines
      .filter(line => line.endsWith(' A轮概率获得'))
      .map(line => line.slice(0, -' A轮概率获得'.length))
  )
  return visibleLines.map(line => {
    const suffix = ' C轮概率获得'
    if (!line.endsWith(suffix)) return line
    const prefix = line.slice(0, -suffix.length)
    if (!aPrefixes.has(prefix) || !prefix.includes('精英圣殿突袭')) return line
    return 'C轮概率更高'
  })
}

function simplifyHigherEliteSanctuaryRotationRows(rows) {
  const methods = (rows || []).flatMap(row => row?.methods || [row?.method].filter(Boolean))
  const texts = (rows || []).map(row => row?.text || '')
  const simplified = simplifyHigherEliteSanctuaryRotationLines(texts, methods)
  return (rows || []).map((row, index) => ({ ...row, text: simplified[index] }))
}

function shouldOmitSingleQuantitySuffix(method) {
  if (!Number.isFinite(Number(method?.quantity)) || Number(method.quantity) !== 1) return false
  if (Array.isArray(method?.quantityRange) && method.quantityRange.length === 2) return false
  if (method?.type === 'mission-reward') return true
  const rawSource = String(method.sourceCanonical || '')
  const isSpyMission = /^Spy$/i.test(String(method.missionTypeCanonical || ''))
    || method?.missionTypeId === 'mission-type.spy'
    || /\u95f4\u8c0d/.test(String(method.missionTypeDisplayName || ''))
    || /Spy/i.test(rawSource)
  return isSpyMission
}

function isSimarisExchange(method) {
  return ['vendor-exchange', 'vendor-or-syndicate-exchange', 'syndicate-exchange'].includes(method?.type)
    && String(method.npcId || method.sourceEntityId || '').toLowerCase() === 'npc.cephalon-simaris'
}

function extractSimarisStandingAmount(value) {
  const match = String(value || '').match(/(?:acquired|bought|purchased) from Cephalon Simaris[^.]*?for\s+([\d,]+)\s+Standing/i)
  return match ? Number(match[1].replace(/,/g, '')) : null
}

function assassinationSourceLabel(method, source, options = {}) {
  if (method.bossSourceExpanded) return source
  const enemy = options.registries?.enemies?.get(method.sourceEntityId || method.sourceCanonical || '')
  const boss = method.bossLocation || enemy?.bossLocation
  if (!boss) return ''
  const { nodeDisplayName } = require('./mission-node-localization')
  const planet = localizeAcquisitionText(boss.planetDisplayName || boss.planetCanonical || '')
  const node = nodeDisplayName(boss.nodeDisplayName || boss.nodeCanonical || '', boss.planetCanonical)
  return [planet, node, source].filter(Boolean).join('')
}

function isDescendiaMethod(method) {
  return method.missionTypeId === 'mission-type.the-descendia'
    || ['activity.the-descendia', 'acquisition-source.roathes-oblivion'].includes(method.locationId)
    || [method.sourceCanonical, method.sourceDisplayName].some(name => /\bDescendia\b|沉沦之地/i.test(name || ''))
}

function renderStructuredMethod(method, options = {}) {
  const variables = method.variables || {}
  const rewardQuantity = Array.isArray(method.quantityRange) && method.quantityRange.length === 2
    ? `${method.quantityRange[0]}-${method.quantityRange[1]}个`
    : Number.isFinite(Number(method.quantity)) && Number(method.quantity) > 0 && !shouldOmitSingleQuantitySuffix(method)
      ? `${Number(method.quantity)}个`
      : ''
  const rewardSuffix = rewardQuantity ? ` ${rewardQuantity}` : ''
  const rewardKind = variables.rewardKind ? `${variables.rewardKind}：` : ''
  const location = localizeAcquisitionText(method.locationDisplayName || variables.locationName || '')
  const npc = localizeAcquisitionText(method.npcDisplayName || (method.type === 'vendor-exchange' || method.type === 'vendor-or-syndicate-exchange' ? method.sourceDisplayName : '') || variables.npcName || '')
  const source = localizeAcquisitionText(method.sourceDisplayName || location || variables.sourceName || '')
  const exchangeSource = npc ? `${location ? `${location}的` : ''}${npc}` : source
  const scopeName = componentScopeLabel(method, options)
  const prefix = scopeName ? `${scopeName}：` : ''
  if (method.eidolonOutcomes?.length) return `${prefix}${renderEidolonSource(method, options)}`
  // 配方属于“合成”查询的数据，不是“刷”查询中的独立获取来源。
  if (method.type === 'recipe' || method.category === 'crafting') return null
  // Upstream arcane tables encode Circuit stages as generic mission rewards.
  // Normalize both that representation and localized equivalents before the
  // generic probability formatter; existing visible-line dedup merges stages.
  const rawRewardSource = String(method.sourceCanonical || '')
  const normalCircuitStage = /^Duviri\/Endless:\s*Tier\s*\d+\s*\(Normal\)$/i.test(rawRewardSource)
    || /^普通(?:无尽)?回廊第?\s*\d+\s*阶段奖励/.test(source)
  if (normalCircuitStage) return '偶尔作为普通回廊阶段奖励'
  const orphixReward = method.missionTypeId === 'mission-type.orphix'
    || /Orphix|奥影/i.test(String(method.missionTypeCanonical || '') + String(method.missionTypeDisplayName || '') + rawRewardSource)
    || /^(?:Veil\/Erato|Neptune\/Mammon's Prospect|Pluto\/Khufu Envoy|Venus\/Vesper Strait) \(Skirmish\), Rotation C$/i.test(rawRewardSource)
  const rotation = String(method.rotation || rawRewardSource.match(/Rotation\s+([ABC])/i)?.[1] || '').toUpperCase()
  if (orphixReward && rotation === 'C') return '九重天 奥影 任务C轮概率获得'
  if (variables.weeklyRewardMode && isDescendiaMethod(method)) {
    return `${prefix}${source}（第6、13层各1个，第20层3个）(概率)`
  }
  if (method.type === 'market-purchase' || (!method.type && method.category === 'market')) return `${prefix}${source ? `在${source}购买` : '在商店购买'}`
  // 全套轮换仅适用于战甲；Mod 等物品来自奖励阶段，不是全套蓝图。
  if (method.type === 'circuit-reward') {
    const category = options.subjectCategory || method.category
    if (category === 'mod') return '偶尔作为普通回廊阶段奖励'
    if (['frame', 'warframe'].includes(category) || ['blueprint', 'components', 'component'].includes(method.scope)) return '全套：等待普通无尽回廊轮换，具体查询“灵化表”'
    return method.prerequisite === 'steel-path' ? '有时作为钢铁回廊阶段奖励' : '偶尔作为普通回廊阶段奖励'
  }
  if (method.type === 'dojo-research') {
    const explicitPresentation = String(variables.presentationText || '').trim()
    if (explicitPresentation) return `${prefix}${explicitPresentation}`
    return `${prefix}${source ? `在氏族道场「${source}」复制蓝图` : '在氏族道场研究并复制蓝图'}`
  }
  // 只有 Wiki/人工来源已明确标记为随同伴附送的方法才展示；专属兼容性不代表免费附送。
  if (method.type === 'companion-included') {
    return prefix + require('./companion-included-presentation').renderCompanionIncludedMethod(method)
  }
  if (method.type === 'ability-equipment' && source && variables.abilityName) {
    return `${prefix}装备${source}，解锁并施放第 ${variables.abilitySlot} 技能「${variables.abilityName}」`
  }
  if (method.type === 'included-with-equipment') {
    const equipmentOptions = (variables.equipmentOptions || []).filter(Boolean)
    const upgrades = (variables.includedUpgrades || []).filter(Boolean)
    const equipment = equipmentOptions.length ? `${equipmentOptions.join('或')}殁世机甲` : source
    const action = variables.acquisitionAction === 'claim-from-foundry' ? `从铸造厂领取已建成的${equipment || '对应装备'}时自动获得` : equipment ? `获得${equipment}时一并取得` : '随对应装备一并取得'
    return `${prefix}${action}${upgrades.length ? `（${upgrades.join('、')}）` : ''}`
  }
  if (method.type === 'open-world-gathering') return `${prefix}${source ? `在${source}采集获得` : '在开放世界采集获得'}`
  if (method.type === 'open-world-conservation') return `${prefix}${source ? `通过${source}获得` : '通过开放世界保育捕获获得'}`
  if (method.type === 'resource-processing') return `${prefix}${source ? `在${location || '对应城镇'}找${npc || '对应 NPC'}${source}` : '通过资源加工获得'}`
  if (method.type === 'vendor-processing') return `${prefix}${source ? `在${source}制造获得` : '购买精炼蓝图后制造获得'}`
  if (method.type === 'vendor-purchase') return `${prefix}${exchangeSource ? `从${exchangeSource}购买` : '从指定 NPC 购买'}`
  if (method.type === 'bounty-reward' || method.type === 'heist-reward') {
    const bountySource = localizeAcquisitionText(
      method.sourceDisplayName || method.missionTypeDisplayName || method.sourceCanonical || location || variables.sourceName || ''
    )
    return `${prefix}${bountySource ? `完成${bountySource}获得` : method.type === 'heist-reward' ? '完成利润收割者抢劫获得' : '完成奥布山谷赏金获得'}`
  }
  if (method.type === 'nightwave-offering') {
    const credCost = variables.credCost
    if (method.availability === 'weekly-rotation' && Number.isInteger(credCost) && credCost > 0) {
      return `${prefix}午夜电波 → 货币兑换（每周轮换，上架时用 ${credCost} 枚当季午夜电波代币兑换）`
    }
    return `${prefix}在午夜电波商店轮换购买`
  }
  // 午夜电波的「等级奖励」与商店轮换是两回事：自激奇点这类 Mod 只在某一期诺拉的混选里
  // 作为等级奖励出现（例如第 9 期等级 25），过期后只能等官方复刻，不能写成"在商店购买"。
  if (method.type === 'legacy-nightwave-reward') {
    const rank = Number.isInteger(method.rank) && method.rank > 0 ? `等级 ${method.rank} ` : ''
    const rotating = method.availability === 'legacy-or-future-rotation'
    return `${prefix}午夜电波${rank}奖励${rotating ? '（限时轮换，当前需等待回归）' : ''}`
  }
  if (method.type === 'invasion-reward') return `${prefix}完成入侵任务概率获得`
  if (method.type === 'daily-tribute') {
    const milestoneDays = Array.isArray(variables.milestoneDays)
      ? variables.milestoneDays.map(Number).filter(day => Number.isFinite(day) && day > 0)
      : []
    if (milestoneDays.length) return `${prefix}签到${milestoneDays.join('/')}天时选择`
    return `${prefix}从每日献礼里程碑奖励中选择获得`
  }
  if (method.type === 'anniversary-reward') return `${prefix}完成周年庆典警报获得`
  if (method.type === 'adversary-reward') {
    const adversary = method.sourceEntityId === 'acquisition-source.sister-weapon'
      ? '帕尔沃斯的姐妹'
      : method.sourceEntityId === 'acquisition-source.kuva-lich-weapon'
        ? '赤毒玄骸'
        : '携带该武器的对手'
    return `${prefix}击败并处决携带该武器的${adversary}获得`
  }
  if (method.type === 'vendor-exchange' || method.type === 'vendor-or-syndicate-exchange') {
    if (isSimarisExchange(method)) {
      const amount = method.requirements?.type === 'standing' ? method.requirements.amount : method.standing
      if (Number.isFinite(Number(amount)) && Number(amount) > 0) {
        const exchangePrefix = String(variables.exchangePrefix || '').trim()
        return `${prefix}${exchangePrefix}于中枢SIMARIS处花费${Number(amount).toLocaleString('zh-CN')}声望兑换`
      }
    }
    return `${prefix}${exchangeSource ? `在${exchangeSource}处兑换` : '向指定 NPC 兑换'}${weeklyExchangeLimit(method)}`
  }
  if (method.type === 'syndicate-exchange') {
    if (isSimarisExchange(method)) {
      const amount = method.requirements?.type === 'standing' ? method.requirements.amount : method.standing
      if (Number.isFinite(Number(amount)) && Number(amount) > 0) {
        const exchangePrefix = String(variables.exchangePrefix || '').trim()
        return `${prefix}${exchangePrefix}于中枢SIMARIS处花费${Number(amount).toLocaleString('zh-CN')}声望兑换`
      }
    }
    const faction = method.factionDisplayName || source || '指定集团'
    const rank = Number.isInteger(method.requiredLevel) && method.requiredLevel > 0 ? `达到 ${method.requiredLevel} 级后` : ''
    const standing = Number.isFinite(method.standing) ? `花费${Number(method.standing).toLocaleString('zh-CN')}声望` : '使用声望'
    return `${prefix}在${faction}${rank}${standing}兑换`
  }
  if (method.type === 'syndicate-exchange-group') {
    const factions = (method.factionDisplayNames || []).filter(Boolean)
    const factionText = factions.length >= 2
      ? `${factions[0]}或${factions[1]}`
      : (factions[0] || method.factionDisplayName || source || '指定集团')
    const rank = method.rankRequirement === 'max' || Number.isInteger(method.requiredLevel)
      ? (Number.isInteger(method.requiredLevel) && method.requiredLevel > 0 ? `达到 ${method.requiredLevel} 级后` : '满级后')
      : ''
    const standing = Number.isFinite(method.standing) ? `花费${Number(method.standing).toLocaleString('zh-CN')}声望` : '使用声望'
    return `${prefix}在${factionText}${rank}${standing}兑换`
  }
  if (method.type === 'quest-reward' || method.category === 'quest') return `${prefix}${method.questDisplayName ? `${variables.firstCompletion ? `首次完成《${method.questDisplayName}》` : `完成任务「${method.questDisplayName}」`}获得` : '完成指定任务获得'}`
  if (method.type === 'relic-reward') {
    const { localizeRelicName, relicRewardTier } = require('./prime-acquisition')
    return `${prefix}开启${localizeRelicName(method.relicCanonical)}遗物（${relicRewardTier(method)}）获得`
  }
  if (method.type === 'reward-or-drop' && method.sourceKind === 'relic-reward' && source) return `${prefix}开启${source}概率获得`
  if (method.type === 'reward-or-drop' && method.sourceKind === 'mission-reward') {
    const missionRewardSource = stripBountyRotationTerms(source)
    if (/赏金/.test(missionRewardSource)) return `${prefix}${missionRewardSource ? `${missionRewardSource}${/奖励$/.test(missionRewardSource) ? '' : '奖励'}` : '赏金结算奖励'}（概率）`
    const chance = method.probability != null && method.probability !== '' && Number.isFinite(Number(method.probability)) && Number(method.probability) > 0 && Number(method.probability) <= 1 ? `（${method.mergedMissionRewardRotations ? '各 ' : ''}${Number((Number(method.probability) * 100).toFixed(4))}%）` : ''
    if (/^Lua\/Circulus \(Survival\), Rotation C$/i.test(String(method.sourceCanonical || ''))) return `${prefix}月球联结生存每20分钟概率获得${chance}`
    const normalizedSource = missionRewardSource.replace(/[，,]\s*(?:轮次\s*)?([A-C])(?:轮)?/g, ' $1轮')
    return `${prefix}${normalizedSource ? `完成${normalizedSource}` : '完成指定任务'}概率获得${chance}`
  }
  if (method.type === 'reward-or-drop' && method.sourceKind === 'enemy-drop') {
    const target = assassinationSourceLabel(method, source, options) || source
    return `${prefix}${target ? `\u51fb\u8d25${target}` : '\u51fb\u8d25\u6307\u5b9a\u654c\u4eba'}\u6982\u7387\u83b7\u5f97`
  }
  if (method.type === 'reward-or-drop' && method.sourceDisplayName) return `${prefix}${source}（概率）`
  if (method.type === 'adversary-drop') {
    const adversary = localizeAcquisitionText(method.sourceDisplayName || method.sourceCanonical || '')
      .replace(/Kuva Lich/gi, '\u8d64\u6bd2\u7384\u9ab8')
      .replace(/Sister of Parvos/gi, '\u5e15\u5c14\u6c83\u65af\u7684\u59d0\u59b9')
    if (variables.adversaryAction === 'final-confrontation') {
      const rawChance = Number(method.chance)
      const percent = Number.isFinite(rawChance) ? (rawChance <= 1 ? rawChance * 100 : rawChance) : null
      const chanceText = Number.isFinite(percent)
        ? `\u6709${Number.isInteger(percent) ? percent : Number(percent.toFixed(2))}%\u6982\u7387`
        : '\u6982\u7387'
      return `${prefix}\u6210\u529f\u5c06${adversary || '\u5bf9\u624b'}\u8d76\u53bb\u51b3\u6218${chanceText}\u6389\u843d`
    }
    return `${prefix}\u51fb\u8d25${adversary || '\u5bf9\u624b'}\u6982\u7387\u83b7\u5f97`
  }
  if (method.type === 'enemy-drop') {
    if (method.variables?.syndicateAssassin) {
      const faction = method.factionDisplayName || (method.factionId ? (options.registries?.factions?.get?.(method.factionId)?.displayName || '') : '') || source || '指定集团'
      return `${prefix}击杀任务中遭遇的${faction}的杀手（概率）`
    }
    const bossTarget = assassinationSourceLabel(method, source, options)
    if (bossTarget) return `${prefix}${rewardKind}\u51fb\u8d25${bossTarget}${method.hideProbability ? '\u83b7\u5f97' : Number(method.chance) >= 1 ? '\u5fc5\u5b9a\u83b7\u5f97' : '\u6982\u7387\u83b7\u5f97'}${rewardSuffix}`
    const appearanceCondition = localizeAcquisitionText(variables.appearanceCondition || '')
    if (appearanceCondition) return `${prefix}${rewardKind}在${appearanceCondition}中击败 ${source || '指定头目'} 获得${rewardSuffix}`
    const bossPlanet = localizeAcquisitionText(method.bossLocation?.planetDisplayName || '')
    if (bossPlanet) return `${prefix}${source ? `击败${source}` : '击败指定头目'}（${bossPlanet}刺杀）${method.hideProbability ? '获得' : '概率获得'}`
    const missionType = localizeAcquisitionText(method.missionTypeDisplayName || '')
    const node = localizeAcquisitionText(method.locationDisplayName || '')
    const planet = localizeAcquisitionText(method.planetDisplayName || '')
    const locationText = [...new Set([planet, node].filter(Boolean))].join('')
    const missionContext = locationText || missionType
      ? `（仅在${locationText ? `${locationText}${missionType ? `的${missionType}任务` : ''}` : missionType}中出现）`
      : ''
    return `${prefix}${rewardKind}${source ? `击败${source}` : '击败指定敌人'}${missionContext}${method.hideProbability ? '获得' : Number(method.chance) >= 1 ? '必定获得' : '概率获得'}${rewardSuffix}`
  }
  if (method.type === 'mission-reward') {
    const railjackPresentation=railjackRewardPresentation(method);
    if(railjackPresentation)return prefix+rewardKind+railjackPresentation+rewardSuffix;
    if(method.variables?.compactDefenseLocations?.length){
      const chance=Number.isFinite(method.chance)?'（'+Number((method.chance*100).toFixed(4))+'%）':'（概率）';
      return prefix+rewardKind+method.variables.compactDefenseLocations.join(' ')+ method.variables.compactMissionType+method.rotation+'轮'+chance+rewardSuffix;
    }
    const rawSource = String(method.sourceCanonical || '')
    const { GRANUM_VOID_OBJECTIVE, granumVoidDisplayName } = require('./granum-void')
    const granumVoid = granumVoidDisplayName(method.missionTypeId || method.sourceEntityId || rawSource)
    if (granumVoid) return `${prefix}${rewardKind}${granumVoid}（${GRANUM_VOID_OBJECTIVE}）${Number(method.chance) >= 1 ? '获得' : '概率获得'}${rewardSuffix}`
    if (Array.isArray(variables.spyMissionLocations) && variables.spyMissionLocations.length) {
      const result = Number(method.chance) >= 1 ? '后获得' : '后概率获得'
      return `${prefix}完成下列间谍任务的 ${method.rotation} 轮${result}：\n${variables.spyMissionLocations.join('\n')}`
    }
    const isCacheReward = /(?:Resource\s+Caches|Caches)/i.test(rawSource) && method.rotation
    if (isCacheReward) {
      const { locationName, missionTypeName } = resolveMissionLocationName(method, source, options)
      if (isRailjackCacheSource(rawSource)) {
        const objective = localizeAcquisitionText(variables.objective || railjackCacheObjective(rawSource))
        const mission = locationName || source
        const chanceText = method.hideProbability ? '获得' : Number(method.chance) >= 1 ? '必定获得' : '概率获得'
        return `${prefix}${mission ? `在${mission}任务中` : '在对应九重天任务中'}${objective}后${chanceText}${rewardSuffix}`
      }
      const objective = localizeAcquisitionText(variables.objective || (method.rotation === 'C' ? '找到 3 个储藏箱' : `完成资源缓存 ${method.rotation} 轮条件`))
      const mission = locationName || missionTypeName
      return `${prefix}${mission ? `在${mission}${missionTypeName && !String(mission).includes(missionTypeName) ? `的${missionTypeName}任务` : '任务'}` : '在对应任务'}中${objective}概率获得${rewardSuffix}`
    }
    const isSpyMission = /^Spy$/i.test(String(method.missionTypeCanonical || '')) || /\u95f4\u8c0d/.test(String(method.missionTypeDisplayName || '')) || /Spy/i.test(rawSource)
    const spyTier = /^Tier\s*(\d+)\s*Spy$/i.exec(rawSource)?.[1]
    if (isSpyMission && spyTier) {
      const rotation = method.rotation ? ` ${method.rotation}轮` : ''
      return `${prefix}T${spyTier}\u95f4\u8c0d${rotation}\u6982\u7387\u83b7\u5f97`
    }
    if (isSpyMission && (/^Lua/i.test(rawSource) || /Lua.*Spy/i.test(rawSource))) {
      const rotation = method.rotation ? ` ${method.rotation}轮` : ''
      return `${prefix}\u6708\u7403\u95f4\u8c0d${rotation}\u6982\u7387\u83b7\u5f97`
    }
    if (isSpyMission && /^Kuva Fortress Spy$/i.test(rawSource)) {
      const rotation = method.rotation ? ` ${method.rotation}轮` : ''
      return `${prefix}赤毒要塞间谍${rotation}概率获得`
    }
    const { locationName, missionTypeName } = resolveMissionLocationName(method, source, options)
    const isOrokinVault = method.missionTypeId === 'mission-type.orokin-vault' || /^(?:Orokin Vault|奥罗金宝库)$/i.test(missionTypeName)
    if (isOrokinVault) return `${prefix}奥罗金宝库概率获得`
    if (/赏金/.test(missionTypeName)) {
      if (isOpenWorldBountyRotationMethod(method) || Array.isArray(method.chanceRange)) {
        if (isStandardOrbVallisBountyMethod(method)) return `${prefix}奥布山谷赏金奖励${rewardSuffix}`
        const isNarmerBounty = /合一众赏金/.test(locationName) || /合一众赏金/.test(missionTypeName)
        const bountyName = isNarmerBounty
          ? '合一众赏金任务轮换'
          : (String(locationName || missionTypeName).replace(/赏金$/, '') + '赏金')
        const probability = formatOpenWorldBountyProbability(method, options)
        return isNarmerBounty
          ? `${prefix}从${bountyName}概率获得${rewardSuffix}${probability}`
          : `${prefix}从${bountyName}奖励中获得${rewardSuffix}${probability}`
      }
      const bountyName = /合一众赏金/.test(locationName) || /合一众赏金/.test(missionTypeName) ? '合一众赏金' : (missionTypeName || locationName)
      const probability = options.showProbabilities === false || !Number.isFinite(method.chance) ? '' : `，概率${formatBountyChancePercent(method.chance)}%`
      return `${prefix}从${bountyName}奖励中获得${rewardSuffix}${probability}`
    }
    if (!locationName && missionTypeName) {
      if (/^间谍$/.test(missionTypeName) && !source && !method.rotation && !rawSource.trim()) return null
      const rotation = method.rotation ? ` ${method.rotation}轮` : ''
      if (method.missionTypeCanonical === 'Weekly Conclave Challenge Reward') {
        const probability = options.showProbabilities === false || !Number.isFinite(method.chance)
          ? ''
          : `，${Number((method.chance * 100).toFixed(4))}%`
        return `${prefix}${missionTypeName}${rotation}（概率获得${probability}）`
      }
      const probability = options.showProbabilities === false || !Number.isFinite(method.chance)
        ? ''
        : `（概率${Number((method.chance * 100).toFixed(4))}%）`
      return `${prefix}${missionTypeName}${rotation}${probability}`
    }
    const missionTypeSuffix = missionTypeName && !String(locationName).includes(missionTypeName) ? `（${missionTypeName}）` : ''
    const mission = [locationName, missionTypeSuffix].join('')
    const chance = options.showProbabilities !== false && Number.isFinite(method.chance) && Number(method.chance) < 1 ? `（概率${Number((method.chance * 100).toFixed(4))}%）` : ''
    const guaranteed = Number(method.chance) >= 1
    const verb = guaranteed ? '获得' : chance ? '获得' : '概率获得'
    const objective = variables.objective ? `，${variables.objective}` : ''
    return `${prefix}${rewardKind}${mission ? `完成${mission}${objective}${method.rotation && !/赏金/.test(mission) ? ` ${method.rotation}轮` : ''}${verb}` : `获取任务名称待审核，暂不发布空泛任务描述`}${rewardSuffix}${chance}`
  }
  if (method.type === 'currency-acquisition') {
    const currency = options.registries?.currencies?.get(variables.currencyId || method.sourceEntityId)
    return currency ? currencyAcquisitionSummary(currency, options.registries) : null
  }
  if (method.type === 'route') {
    const text = variables.text || source || null
    if (!text || !prefix || /^[^：]{1,24}：/.test(text)) return text
    return `${prefix}${String(text).replace(/^首次完成(.+?)获得部件蓝图/, '首次完成$1获得')}`
  }
  return source ? `来源：${source}` : null
}

function joinPartNames(partNames) {
  const names = [...new Set((partNames || []).filter(Boolean))]
  if (!names.length) return ''
  if (names.length === 1) return names[0]
  const firstSpace = names[0].indexOf(' ')
  if (firstSpace <= 0) return names.join('、')
  const prefix = names[0].slice(0, firstSpace + 1)
  if (!names.every(name => name.startsWith(prefix) && name.length > prefix.length)) return names.join('、')
  return names.map(name => name.slice(prefix.length)).join('、')
}

function stripOwnedEntityPartPrefix(label, ownerDisplayName) {
  const text = String(label || '').trim()
  const owner = String(ownerDisplayName || '').trim()
  if (!text || !owner) return text
  const prefix = `${owner} `
  if (text.startsWith(prefix)) return text.slice(prefix.length)
  return text
}

function ownedEntityPartLabel(label, ownerDisplayName) {
  const text = String(label || '').trim()
  if (!text || !ownerDisplayName) return text
  const byOwner = stripOwnedEntityPartPrefix(text, ownerDisplayName)
  if (byOwner !== text) return byOwner
  if (!text.includes('、') && text.includes(' ')) return partNamesWithoutWeaponPrefix([text])
  return text
}

function componentScopeLabel(method, options = {}) {
  // 赋能是"整件物品"，不存在总图/部件之分：所有赋能的获取文案都不显示"成品："这类前缀。
  if (method.category === 'arcane' || options.subjectKind === 'arcane') return ''
  const variables = method.variables || {}
  const raw = variables.presentationLabel
    || (method.scope === 'blueprint' ? '总图'
      : method.scope === 'component' || method.scope === 'components' ? (variables.partName === '部件蓝图' ? '部件' : (variables.partName || '部件'))
        : method.scope === 'component-access' ? (variables.grantsItemDisplayName || '任务定位装置')
          : method.scope === 'all-blueprints' ? '全套'
            : method.scope === 'item' ? '成品' : '')
  if (!raw || !options.displayName) return raw
  if (!['component', 'components'].includes(method.scope) && !variables.presentationLabel) return raw
  if (/^总图及/.test(raw)) {
    if (raw === '全套') return raw
    return `总图及${ownedEntityPartLabel(raw.slice(3), options.displayName)}`
  }
  return ownedEntityPartLabel(raw, options.displayName)
}

function exchangePartSourceKey(method) {
  if (!EXCHANGE_METHOD_TYPES.includes(method.type) || method.scope !== 'component') return null
  const req = method.requirements || {}
  const npcId = method.npcId || req.npcId || ''
  const locationId = method.locationId || req.locationId || ''
  if (req.type === 'standing') {
    return JSON.stringify([
      'exchange-part', method.type, npcId, locationId,
      req.factionId || method.factionId || '',
      req.rank ?? method.requiredLevel ?? null,
      req.rankName || method.requiredRankName || '',
      req.amount ?? method.standing ?? null,
      method.prerequisiteQuestId || req.prerequisiteQuestId || ''
    ])
  }
  if (req.type === 'currency') {
    const currencyKey = (req.currency || [])
      .map(item => [item.currencyId || '', item.amount ?? null])
      .sort((left, right) => String(left[0]).localeCompare(String(right[0])))
    return JSON.stringify([
      'exchange-part', method.type, npcId, locationId,
      req.usage || 'exchange',
      ...currencyKey.flat()
    ])
  }
  return JSON.stringify(['exchange-part', method.type, npcId, locationId, req.type || 'none'])
}

function dojoResearchSourceKey(method) {
  if (method.type !== 'dojo-research' || !['blueprint', 'component'].includes(method.scope)) return null
  const variables = method.variables || {}
  const requirements = method.requirements || {}
  const source = method.sourceEntityId
    || method.sourceDisplayName
    || method.locationId
    || method.locationDisplayName
    || variables.sourceName
    || variables.locationName
    || ''
  return JSON.stringify([
    'dojo-research',
    source,
    requirements.type || 'none',
    requirements.rank ?? null,
    requirements.amount ?? null
  ])
}

function partAcquisitionSourceKey(method, options = {}) {
  if (['enemy-drop', 'mission-reward'].includes(method.type) && ['blueprint', 'component'].includes(method.scope)) {
    const variables = method.variables || {}
    const source = method.sourceDisplayName || method.locationDisplayName || variables.sourceName || variables.locationName || method.locationId || ''
    const probabilityKey = options.showProbabilities === false ? [] : [method.chance ?? null, method.sourceDropChance ?? null, method.conditionalChance ?? null]
    const rewardKey = [method.quantity ?? null, method.quantityRange || null, variables.rewardKind || '', variables.objective || '', variables.appearanceCondition || '']
    return JSON.stringify([
      method.type,
      source,
      method.missionTypeDisplayName || '',
      method.missionTypeCanonical || '',
      method.rotation || '',
      method.locationDisplayName || '',
      ...rewardKey,
      ...probabilityKey
    ])
  }
  const dojoKey = dojoResearchSourceKey(method)
  if (dojoKey) return dojoKey
  return exchangePartSourceKey(method)
}

function partNamesWithoutWeaponPrefix(partNames) {
  const joined = joinPartNames(partNames)
  const firstSpace = joined.indexOf(' ')
  if (firstSpace <= 0) return joined
  const prefix = joined.slice(0, firstSpace + 1)
  if (partNames.every(name => name.startsWith(prefix) && name.length > prefix.length)) return joined.slice(firstSpace + 1)
  return joined
}

function resolveMergedPartLabel(group, totalComponentCount) {
  const componentCount = new Set(group.partNames).size
  if (group.hasBlueprint && componentCount > 0) {
    if (totalComponentCount > 0 && componentCount >= totalComponentCount) {
      return group.methods.every(method => method.type === 'dojo-research') ? '全套' : '总图及全部部件'
    }
    if (componentCount === 1) return `总图及${partNamesWithoutWeaponPrefix(group.partNames)}`
    return `总图及${partNamesWithoutWeaponPrefix(group.partNames)}`
  }
  if (group.hasBlueprint) return '总图'
  return partNamesWithoutWeaponPrefix(group.partNames)
}

function collapseSharedPartAcquisitionMethods(methods, options = {}) {
  methods = require('./exchange-set-presentation').collapseExchangeSets(methods, options, renderRequirements)
  const totalComponents = new Set(methods
    .filter(method => method.scope === 'component' && partAcquisitionSourceKey(method, options))
    .map(method => method.variables?.partName || method.partRefs?.[0])
    .filter(Boolean)).size
  const groups = new Map()
  for (const method of methods) {
    const key = partAcquisitionSourceKey(method, options)
    if (!key) continue
    const group = groups.get(key) || { methods: [], partNames: [], hasBlueprint: false }
    group.methods.push(method)
    if (method.scope === 'blueprint') group.hasBlueprint = true
    if (method.variables?.partName) group.partNames.push(method.variables.partName)
    groups.set(key, group)
  }
  const groupedMethods = new Set([...groups.values()].filter(group => group.methods.length > 1).flatMap(group => group.methods))
  const emittedGroups = new Set()
  const output = []
  for (const method of methods) {
    if (!groupedMethods.has(method)) {
      output.push(method)
      continue
    }
    const key = partAcquisitionSourceKey(method, options)
    if (emittedGroups.has(key)) continue
    emittedGroups.add(key)
    const group = groups.get(key)
    output.push({
      ...group.methods[0],
      variables: {
        ...(group.methods[0].variables || {}),
        partName: undefined,
        presentationLabel: resolveMergedPartLabel(group, totalComponents)
      }
    })
  }
  return output
}

const { collapseAscensionSisterDropVariants } = require('./ascension-arcane-acquisition')

function isSpyMissionMethod(method) {
  if (method?.type !== 'mission-reward') return false
  const rawSource = String(method.sourceCanonical || '')
  return /^Spy$/i.test(String(method.missionTypeCanonical || ''))
    || method?.missionTypeId === 'mission-type.spy'
    || /\u95f4\u8c0d/.test(String(method.missionTypeDisplayName || ''))
    || /Spy/i.test(rawSource)
}

function spyMissionPresentationKey(method) {
  const raw = String(method.sourceCanonical || '').trim()
  const tier = /^Tier\s*(\d+)\s*Spy$/i.exec(raw)?.[1]
  if (tier) return `tier:${tier}:${method.rotation || ''}`
  if (/^Lua Spy$/i.test(raw)) return `lua:${method.rotation || ''}`
  if (/\bProxima\b/i.test(raw) && /Spy/i.test(raw)) {
    const proxima = raw.match(/([A-Za-z]+)\s+Proxima\s+Spy/i)?.[1] || 'proxima'
    return `proxima:${proxima.toLowerCase()}:${method.rotation || ''}`
  }
  if (/\(Spy\)/i.test(raw)) return `node:${raw}`
  if (method.nodeCanonical && method.chance == null && !method.rotation) return `stub:${method.nodeCanonical}`
  if (!raw && method.chance == null && !method.rotation) return 'stub:generic'
  return `other:${raw}:${method.rotation || ''}`
}

function suppressRedundantSpyMissionMethods(methods) {
  const spyMethods = (methods || []).filter(isSpyMissionMethod)
  if (!spyMethods.length) return methods
  const hasTierOrLua = spyMethods.some(method => /^tier:|^lua:|^proxima:/.test(spyMissionPresentationKey(method)))
  if (!hasTierOrLua) return methods
  return (methods || []).filter(method => {
    if (!isSpyMissionMethod(method)) return true
    const key = spyMissionPresentationKey(method)
    if (key.startsWith('stub:')) return false
    if (key.startsWith('node:') && hasTierOrLua) return false
    return true
  })
}

const OPEN_WORLD_BOUNTY_MISSION_TYPE_IDS = new Set([
  'mission-type.cambion-drift-bounty',
  'mission-type.cetus-bounty',
  'mission-type.orb-vallis-bounty',
  'mission-type.bounty',
  'mission-type.duviri-bounty'
])

function isOpenWorldBountyRotationMethod(method) {
  if (method?.type !== 'mission-reward') return false
  const missionTypeId = String(method.missionTypeId || method.missionTypeEntityId || '')
  if (OPEN_WORLD_BOUNTY_MISSION_TYPE_IDS.has(missionTypeId)) return true
  const missionTypeName = String(method.missionTypeDisplayName || method.missionTypeCanonical || '')
  if (!/赏金/.test(missionTypeName)) return false
  const locationId = String(method.locationId || '')
  return locationId.startsWith('landscape.') || locationId.startsWith('bounty.')
}

function isStandardOrbVallisBountyMethod(method) {
  if (!isOpenWorldBountyRotationMethod(method)) return false
  const missionTypeId = String(method.missionTypeId || method.missionTypeEntityId || '')
  const missionTypeName = String(method.missionTypeDisplayName || method.missionTypeCanonical || '')
  const rawSource = String(method.sourceCanonical || '')
  if (/Narmer|合一众/i.test(`${missionTypeName} ${rawSource}`)) return false
  return missionTypeId === 'mission-type.orb-vallis-bounty'
    || method.npcId === 'npc.eudico'
    || /奥布山谷赏金/.test(missionTypeName)
}

function openWorldBountyStageKey(method) {
  return JSON.stringify([
    method.scope || 'item',
    method.locationId || '',
    method.missionTypeId || method.missionTypeEntityId || '',
    method.rotation || '',
    method.variables?.partName || '',
    method.variables?.rewardKind || '',
    method.quantity ?? null,
    method.quantityRange || null
  ])
}

function formatBountyChancePercent(chance) {
  return Number((Number(chance) * 100).toFixed(4))
}

function formatOpenWorldBountyProbability(method, options = {}) {
  if (options.showProbabilities === false) return ''
  const range = method.chanceRange
  if (Array.isArray(range) && range.length === 2 && Number.isFinite(range[0]) && Number.isFinite(range[1])) {
    const min = formatBountyChancePercent(range[0])
    const max = formatBountyChancePercent(range[1])
    if (min === max) return `，概率${min}%`
    return `，不同赏金档位概率${min}%～${max}%`
  }
  if (Number.isFinite(method.chance)) return `，概率${formatBountyChancePercent(method.chance)}%`
  return ''
}

function formatOpenWorldBountyRotationLabel(locationName, missionTypeName) {
  if (/合一众赏金/.test(locationName) || /合一众赏金/.test(missionTypeName)) return '合一众赏金任务轮换'
  if (locationName && /赏金/.test(missionTypeName)) {
    const base = String(locationName).replace(/赏金$/, '')
    if (missionTypeName.startsWith(base)) return `${base}赏金任务轮换`
    return `${locationName}赏金任务轮换`
  }
  if (missionTypeName) return `${missionTypeName}任务轮换`
  return `${locationName || '赏金'}任务轮换`
}

function collapseOpenWorldBountyStageMethods(methods) {
  const groups = new Map()
  const passthrough = []
  for (const method of methods || []) {
    if (!isOpenWorldBountyRotationMethod(method)) {
      passthrough.push(method)
      continue
    }
    const key = openWorldBountyStageKey(method)
    const group = groups.get(key) || []
    group.push(method)
    groups.set(key, group)
  }
  const collapsed = []
  for (const group of groups.values()) {
    if (group.length === 1) {
      collapsed.push(group[0])
      continue
    }
    const chances = group.map(item => item.chance).filter(chance => Number.isFinite(chance)).sort((left, right) => left - right)
    const minChance = chances[0]
    const maxChance = chances[chances.length - 1]
    collapsed.push({
      ...group[0],
      chance: chances.length === 1 ? chances[0] : null,
      chanceRange: chances.length > 1 ? [minChance, maxChance] : null,
      mergedBountyStageCount: group.length,
      provenanceAlternatives: group.flatMap(item => item.provenanceAlternatives || [item.provenance].filter(Boolean))
    })
  }
  return [...collapsed, ...passthrough]
}


// Presentation compaction keeps the reward roll, chance and conditions intact.
function collapseDefenseLocations(methods) {
  const groups=new Map(),output=[];
  for(const method of methods || []) {
    const raw=String(method.sourceCanonical || '');
    const concrete=raw.match(/^([^/]+)\/(.+?)\s*\((Defense|Survival|Interception|Excavation)\),\s*Rotation\s+([ABC])$/i);
    const defense=method.type==='mission-reward' && Boolean(concrete);
    const rotation=String(method.rotation || raw.match(/Rotation\s+([ABC])/i)?.[1] || '').toUpperCase();
    if(!defense || !rotation || method.variables?.objective || method.variables?.rewardKind || method.requirementLines?.length || method.scope && method.scope!=='item') {output.push(method);continue;}
    // Parse the unlocalized structural source before translating planet names.
    const location=concrete ? localizeAcquisitionText(concrete[1])+'/'+concrete[2].trim() : '';
    const missionType=concrete ? localizeAcquisitionText(concrete[3]) : '';
    if(!location || /^(?:Tier|Dark Sector)/i.test(location)) {output.push(method);continue;}
    const key=JSON.stringify([missionType,rotation,method.chance??null,method.quantity??null,method.quantityRange||null,method.prerequisite||'',method.availability||'',method.hideProbability||false,method.variables?.partName||'',method.requirements||null]);
    let group=groups.get(key);if(!group){group={...method,rotation,variables:{...method.variables,compactDefenseLocations:[],compactMissionType:missionType}};groups.set(key,group);output.push(group);}
    if(!group.variables.compactDefenseLocations.includes(location))group.variables.compactDefenseLocations.push(location);
  }
  return output;
}

function railjackRewardPresentation(method) {
  const raw=String(method.missionTypeCanonical || '')+' '+String(method.sourceCanonical || '');
  const poi=raw.match(/(?:Corpus|Grineer)?\s*(Venus|Neptune|Pluto|Veil)(?: Proxima)? Point of Interest/i);
  const cache=String(method.sourceCanonical || '').match(/^(Venus|Neptune|Pluto|Veil)(?: Proxima)?\//i);
  if(!poi && !(cache && /Caches/i.test(raw) && ['A','B'].includes(method.rotation)))return null;
  const region={Venus:'金星',Neptune:'海王星',Pluto:'冥王星',Veil:'面纱'}[(poi||cache)[1]];
  const faction=/Corpus/i.test(raw)?'Corpus ': /Grineer/i.test(raw)?'Grineer ':'';
  const objective=poi || method.rotation==='A' ? '前哨战结算奖励':'白点';
  const chance=Number.isFinite(method.chance)?'（'+Number((method.chance*100).toFixed(4))+'%）':'（概率）';
  return faction+region+(objective==='白点'?'前哨站':'')+objective+chance;
}

// Compact only ordinary mission rewards encoded as separate rotation sources.
// Preserve each structured method (including its source ID and evidence).
function mergeEqualMissionRewardRotations(methods) {
  const groups = new Map()
  const output = []
  for (const method of methods) {
    const canonical = /^([^,/]+),\s*Rotation\s+([ABC])$/i.exec(method.sourceCanonical || '')
    const label = /^(.+?)[，,]\s*轮次\s*([ABC])$/.exec(method.sourceDisplayName || '')
    if (method.type !== 'reward-or-drop' || method.sourceKind !== 'mission-reward'
      || !canonical || !label || canonical[2].toUpperCase() !== label[2]
      || /Orphix|奥影|赏金/i.test(canonical[1] + label[1] + (method.missionTypeCanonical || '') + (method.missionTypeDisplayName || ''))
      || method.missionTypeId === 'mission-type.orphix'
      || !(method.probability > 0 && method.probability <= 1)) {
      output.push(method)
      continue
    }

    const { sourceCanonical, sourceDisplayName, sourceEntityId, rotation, provenance, ...reward } = method
    if (rotation && rotation !== label[2]) {
      output.push(method)
      continue
    }
    // Keep distinct quantities, prerequisites, scope and other reward conditions separate.
    const key = JSON.stringify([canonical[1], label[1], reward])
    const group = groups.get(key)
    if (group) {
      group.rotations.add(label[2])
    } else {
      groups.set(key, { label: label[1], index: output.length, rotations: new Set([label[2]]) })
      output.push(method)
    }
  }
  for (const { label, index, rotations } of groups.values()) {
    if (rotations.size < 2) continue
    const merged = [...rotations].sort().join('、')
    output[index] = { ...output[index], sourceDisplayName: `${label} ${merged} 轮`, mergedMissionRewardRotations: true }
  }
  return output
}

function mergeAlternativeSources(methods, options = {}) {
  methods = collapseDefenseLocations(methods);
  methods = collapseOpenWorldBountyStageMethods(suppressRedundantSpyMissionMethods(collapseAscensionSisterDropVariants(methods)))
  const groups = new Map(), passthrough = []
  const canonicalEnemy = name => localizeAcquisitionText(name).replace(/\s*\([^)]*\)\s*$/g, '').trim()
  const canonicalMethods = []
  const seenEnemies = new Map()
  for (const method of methods || []) {
    if (method.type !== 'enemy-drop') { canonicalMethods.push(method); continue }
    const key = JSON.stringify([method.scope || 'item', method.variables?.partName || '', canonicalEnemy(method.sourceDisplayName || method.sourceCanonical || '')])
    const previous = seenEnemies.get(key)
    if (!previous || String(method.provenance?.source) === 'local-wiki-sqlite') seenEnemies.set(key, method)
  }
  canonicalMethods.push(...seenEnemies.values())
  for (const method of canonicalMethods) {
    if (!['enemy-drop', 'mission-reward'].includes(method.type)) { passthrough.push(method); continue }
    const variables = method.variables || {}
    const probabilityKey = options.showProbabilities === false && !method.variables?.compactDefenseLocations ? [] : [method.chance ?? null, method.sourceDropChance ?? null, method.conditionalChance ?? null]
    // 只有来源不同、奖励语义完全相同的方法才能合并。数量、保底/额外、目标条件
    // 任一不同都必须保留为独立方法，避免把表格列和奖励阶数错位拼接。
    const rewardKey = [method.quantity ?? null, method.quantityRange || null, variables.rewardKind || '', variables.objective || '', variables.appearanceCondition || '']
    const spyKey = isSpyMissionMethod(method) ? spyMissionPresentationKey(method) : ''
    const key = JSON.stringify([method.type, method.scope || 'item', variables.partName || '', spyKey || method.missionTypeDisplayName || '', ...(spyKey ? [] : [method.rotation || '']), ...rewardKey, ...probabilityKey])
    const group = groups.get(key) || []
    group.push(method); groups.set(key, group)
  }
  const merged = []
  for (const group of groups.values()) {
    if (group.length === 1) { merged.push(group[0]); continue }
    const names = [...new Set(group.map(method => {
      const source = method.sourceDisplayName || method.locationDisplayName
      return method.type === 'enemy-drop' ? assassinationSourceLabel(method, source, options) || source : source
    }).filter(Boolean))]
    if (!names.length) { merged.push(...group); continue }
    const locations = [...new Set(group.map(method => method.locationDisplayName).filter(Boolean))]
    merged.push({ ...group[0], sourceDisplayName: names.join('、'), locationDisplayName: locations.length === 1 ? locations[0] : '', sourceCanonical: group.map(method => method.sourceCanonical).filter(Boolean).join(' | '), bossSourceExpanded: group.some(method => Boolean(assassinationSourceLabel(method, method.sourceDisplayName || method.locationDisplayName, options))), mergedSourceCount: group.length })
  }
  return mergeEqualMissionRewardRotations([...merged, ...passthrough])
}

function suppressCoveredSteelPathCircuitDetails(methods) {
  const rewardScope = method => JSON.stringify([method.scope || 'item', method.variables?.partName || ''])
  const covered = new Set(methods.filter(method => method.type === 'circuit-reward'
    && method.sourceCanonical === 'Steel Path Circuit weekly progress rewards'
    && method.prerequisite === 'steel-path').map(rewardScope))
  if (!covered.size) return methods
  // Keep official drop records; the card and text only show the curated summary.
  return methods.filter(method => !(method.type === 'reward-or-drop'
    && /^Duviri\/Endless:\s*(?:Tier\s+\d+|Repeated Rewards)\s*\(Hard\)$/i.test(method.sourceCanonical || '')
    && covered.has(rewardScope(method))))
}

function applyDisplaySummaries(methods) {
  methods = suppressCoveredSteelPathCircuitDetails(methods || [])
  const counts = new Map()
  for (const method of methods || []) if (method.displayGroupId && method.displaySummary) counts.set(method.displayGroupId, (counts.get(method.displayGroupId) || 0) + 1)
  const emitted = new Set(), output = []
  for (const method of methods || []) {
    if (!method.displayGroupId || !method.displaySummary) { output.push(method); continue }
    if (emitted.has(method.displayGroupId)) continue
    emitted.add(method.displayGroupId)
    output.push({ ...method, type: 'route', category: method.category ?? null, scope: method.scope ?? null, variables: { text: method.displaySummary }, requirements: method.requirements || { type: 'none' }, requirementLines: [], reviewStatus: 'approved', provenance: { source: 'compiled-display-summary', methodCount: counts.get(method.displayGroupId) || 1 } })
  }
  return output
}

const ACQUISITION_CARD_GROUPS = Object.freeze({
  exchange: new Set(['vendor-exchange', 'vendor-or-syndicate-exchange', 'syndicate-exchange', 'syndicate-exchange-group', 'market-purchase', 'nightwave-offering', 'dojo-research']),
  enemy: new Set(['enemy-drop', 'adversary-drop']),
  acquisition: new Set([
    'mission-reward', 'circuit-reward', 'bounty-reward', 'heist-reward', 'daily-tribute',
    'anniversary-reward', 'invasion-reward', 'relic-reward', 'quest-reward', 'open-world-gathering',
    'open-world-conservation', 'vendor-purchase', 'vendor-processing', 'resource-processing', 'route',
    'reward-or-drop', 'currency-acquisition', 'included-with-equipment', 'ability-equipment', 'object-drop', 'enemy-group-drop',
    'event-milestone-reward', 'companion-included', 'adversary-reward', 'legacy-nightwave-reward', 'gameplay-route'
  ])
})

function acquisitionCardGroup(method) {
  if (ACQUISITION_CARD_GROUPS.exchange.has(method?.type) || method?.category === 'market') return 'exchange'
  if (ACQUISITION_CARD_GROUPS.enemy.has(method?.type) || (method?.type === 'reward-or-drop' && method?.sourceKind === 'enemy-drop')) return 'enemy'
  if (ACQUISITION_CARD_GROUPS.acquisition.has(method?.type) || (method?.type === 'reward-or-drop' && method?.sourceKind !== 'enemy-drop')) return 'acquisition'
  return 'other'
}

function collapseConcreteSpyMissionLocations(methods) {
  const groups = new Map()
  const passthrough = []
  for (const method of methods || []) {
    const locationName = localizeAcquisitionText(method.locationDisplayName || '').replace(/\s*[（(]间谍[）)]\s*$/g, '').trim()
    if (method.type !== 'mission-reward' || !isSpyMissionMethod(method) || !method.rotation || !locationName || !locationName.includes('/')) {
      passthrough.push(method)
      continue
    }
    const probabilityKind = Number(method.chance) >= 1 ? 'guaranteed' : 'chance'
    const key = JSON.stringify([
      method.scope || 'item', method.rotation, probabilityKind,
      Number.isFinite(Number(method.chance)) ? Number(method.chance) : null,
      method.variables?.rewardKind || '', method.requirements || { type: 'none' }
    ])
    const group = groups.get(key) || []
    group.push({ method, locationName })
    groups.set(key, group)
  }
  const collapsed = []
  for (const group of groups.values()) {
    const locations = [...new Set(group.map(item => item.locationName))]
    const first = group[0].method
    collapsed.push({
      ...first,
      locationDisplayName: null,
      sourceDisplayName: null,
      variables: { ...(first.variables || {}), spyMissionLocations: locations },
      provenanceAlternatives: group.flatMap(item => item.method.provenanceAlternatives || [item.method.provenance].filter(Boolean))
    })
  }
  return [...collapsed, ...passthrough]
}

function mergeAcquisitionCardRoleRows(rows) {
  const output = []
  const roleIndexes = new Map()
  for (const row of rows || []) {
    const lines = String(row?.text || '').split('\n').filter(Boolean)
    const match = /^(总图|成品|全套|部件蓝图|整套蓝图|头部神经光元|头部|机体|系统)：(.+)$/.exec(lines[0] || '')
    if (!match) { output.push(row); continue }
    const [, role, clause] = match
    const existingIndex = roleIndexes.get(role)
    if (existingIndex == null) {
      roleIndexes.set(role, output.length)
      output.push(row)
      continue
    }
    const existing = output[existingIndex]
    const existingLines = String(existing.text || '').split('\n').filter(Boolean)
    const existingClause = existingLines[0].slice(role.length + 1)
    const clauses = [...new Set([...existingClause.split('；'), clause].map(value => value.trim()).filter(Boolean))]
    const tailLines = [...new Set([...existingLines.slice(1), ...lines.slice(1)])]
    const methods = [...(existing.methods || [existing.method].filter(Boolean)), ...(row.methods || [row.method].filter(Boolean))]
    output[existingIndex] = {
      ...existing,
      text: [`${role}：${clauses.join('；')}`, ...tailLines].join('\n'),
      methods,
      method: methods[0] || null
    }
  }
  return output
}

function acquisitionCardSections(methods, options = {}) {
  const sections = { exchange: [], enemy: [], acquisition: [], other: [] }
  const sectionNotes = { exchange: [], enemy: [], acquisition: [], other: [] }
  const seen = new Set()
  const noteSeen = new Set()
  const sourceMethods = collapseConcreteSpyMissionLocations(collapseAscensionSisterDropVariants((methods || []).filter(method => method.reviewStatus !== 'review-required')))
  const enemyMethods = collapseSharedPartAcquisitionMethods(
    sourceMethods.filter(method => acquisitionCardGroup(method) === 'enemy'),
    { ...options, showProbabilities: false }
  )
  // 图片卡与 legacy 文字协议使用同一套来源聚合：同掉落语义、概率和玩法
  // 上下文的敌人合并成一行，避免几十个敌人把卡片撑成长墙。
  const groupedEnemyMethods = mergeAlternativeSources(enemyMethods, { ...options, showProbabilities: true })
  const enemySummary = String(options.presentation?.enemySummary || '').trim()
  if (enemySummary && groupedEnemyMethods.length) sections.enemy.push({ text: enemySummary, methods: sourceMethods.filter(method => acquisitionCardGroup(method) === 'enemy'), method: groupedEnemyMethods[0] })
  for (const method of enemySummary ? [] : groupedEnemyMethods) {
    if (method.type === 'enemy-drop' && method.variables?.syndicateAssassin) {
      const headline = renderStructuredMethod(method, { ...options, showProbabilities: false })
      if (headline) {
        const identity = `syndicate-assassin:${method.scope || ''}:${method.factionId || headline}`
        if (!seen.has(identity)) {
          seen.add(identity)
          sections.enemy.push({ text: `- ${headline}`, method })
        }
      }
      continue
    }
    if (method.type === 'adversary-drop' && method.variables?.adversaryAction === 'final-confrontation') {
      const headline = renderStructuredMethod(method, { ...options, showProbabilities: false })
      if (headline) {
        const identity = `adversary:${headline}`
        if (!seen.has(identity)) {
          seen.add(identity)
          sections.enemy.push({ text: `- ${headline}`, method })
        }
      }
      continue
    }
    const name = method.sourceDisplayName || method.variables?.sourceName || method.sourceCanonical
    if (!name) continue
    if (method.eidolonOutcomes?.length) {
      const text = renderEidolonSource(method, { ...options, showProbabilities: true })
      const identity = `eidolon:${method.scope || 'item'}:${method.sourceCanonical}`
      if (!seen.has(identity)) { seen.add(identity); sections.enemy.push({ text: `- ${text}`, method }) }
      continue
    }
    const bossLocation = method.bossLocation || null
    const bossContext = bossLocation
      ? [...new Set([
          bossLocation.planetDisplayName,
          bossLocation.nodeDisplayName,
          '刺杀'
        ].filter(Boolean))].join(' ')
      : ''
    const context = bossContext || method.locationDisplayName || method.variables?.locationName || ''
    const chance = Number.isFinite(Number(method.chance))
      ? `${Number((Number(method.chance) * 100).toFixed(4))}%`
      : ''
    const sourceText = String(name).split('、').filter(Boolean).map(source => {
      const localized = context && context !== source && !String(name).includes('、') ? `${context} · ${source}` : source
      return chance ? `${localized}（${chance}）` : `${localized}（概率获得）`
    }).join('、')
    const role = componentScopeLabel(method, options) || (method.scope === 'blueprint' ? '总图' : '')
    const rolePrefix = role ? `${role}：` : ''
    // 概率掉落统一显示为「作用域：名称（X%）」；武器总图与部件不能因共用敌人栏而丢失语义。
    const text = `- ${rolePrefix}${sourceText}`
    const identity = `${method.scope || ''}:${role}:${method.sourceEntityId || method.sourceCanonical || name}`
    if (seen.has(`enemy:${identity}`)) continue
    seen.add(`enemy:${identity}`)
    for (const line of method.requirementLines || []) {
      const noteKey = `enemy:${line}`
      if (!line || noteSeen.has(noteKey)) continue
      noteSeen.add(noteKey)
      sectionNotes.enemy.push(line)
    }
    if (method.variables?.steelPathNote) {
      const noteKey = `enemy:${method.variables.steelPathNote}`
      if (!noteSeen.has(noteKey)) {
        noteSeen.add(noteKey)
        sectionNotes.enemy.push(method.variables.steelPathNote)
      }
    }
    sections.enemy.push({ text, method })
  }
  const nonEnemy = sourceMethods.filter(method => acquisitionCardGroup(method) !== 'enemy')
  for (const method of collapseSharedPartAcquisitionMethods(mergeAlternativeSources(applyDisplaySummaries(nonEnemy), { ...options, showProbabilities: false }), { ...options, showProbabilities: false })) {
    const showProbabilities = method.missionTypeCanonical === 'Weekly Conclave Challenge Reward'
      ? options.showProbabilities !== false
      : false
    const headline = renderStructuredMethod(method, { ...options, showProbabilities })
    if (!headline) continue
    const requirementLines = isSimarisExchange(method) && String(method.variables?.exchangePrefix || '').trim()
      ? []
      : (method.requirementLines || [])
    const lines = method.type === 'quest-reward'
      ? [headline]
      : mergeMethodPresentationLines(method, headline, requirementLines)
    if (method.prerequisite === 'steel-path' && !isDescendiaMethod(method)) lines.push('需要已解锁钢铁之路')
    const text = [...new Set(lines.filter(Boolean))].join('\n')
    const group = acquisitionCardGroup(method)
    // 卡片隐藏概率后，相同的人类可见来源只保留一行。赏金的“阶段 2/3”和
    // “最终阶段”等上游 sourceCanonical 不应让同一句“从希图斯赏金奖励中获得”重复。
    const identity = JSON.stringify([group, text])
    if (seen.has(identity)) continue
    seen.add(identity)
    sections[group].push({ text, method })
  }
  for (const group of Object.keys(sections)) {
    sections[group] = simplifyHigherEliteSanctuaryRotationRows(sections[group])
    sections[group] = mergeSharedCurrencyDescriptions(mergeAcquisitionCardRoleRows(sections[group]))
  }
  return Object.assign(sections, { notes: sectionNotes })
}

// Currency acquisition/boosters describe the currency, not an individual
// blueprint or component offer. Show each identical dependency block once,
// after all exchange prices, without collapsing different currency policies.
function mergeSharedCurrencyDescriptions(rows) {
  const descriptions = new Map()
  const output = rows.map(row => {
    const lines = String(row.text || '').split('\n')
    const start = lines.indexOf('所需货币怎么刷：')
    if (start < 0) return row
    const block = lines.slice(start + 1).join('\n')
    const key = normalizeVisibleLine(block)
    if (key && !descriptions.has(key)) descriptions.set(key, block)
    return { ...row, text: lines.slice(0, start).join('\n') }
  })
  if (descriptions.size && output.length) {
    const last = output.length - 1
    output[last] = { ...output[last], text: [output[last].text, '所需货币怎么刷：', ...descriptions.values()].filter(Boolean).join('\n') }
  }
  return output
}

function mergeRolePresentationLines(lines) {
  const output = []
  const roleIndexes = new Map()
  for (const rawLine of lines || []) {
    const line = String(rawLine || '').trim()
    const match = /^(总图|全套|部件蓝图|整套蓝图|头部神经光元|头部|机体|系统)：(.+)$/.exec(line)
    if (!match) { output.push(line); continue }
    const [, role, clause] = match
    const existingIndex = roleIndexes.get(role)
    if (existingIndex == null) {
      roleIndexes.set(role, output.length)
      output.push(line)
      continue
    }
    const existing = output[existingIndex]
    const existingClause = existing.slice(role.length + 1)
    if (normalizeVisibleLine(existingClause) === normalizeVisibleLine(clause)) continue
    const continuation = /^(?:在|向).+(?:兑换|购买)/.test(clause) && /(?:首次|完成|获得)/.test(existingClause)
      ? `之后可${clause}`
      : clause
    output[existingIndex] = `${existing}；${continuation}`
  }
  return output.filter(Boolean)
}

function acquisitionRenderPriority(method) {
  const missionType = String(method?.missionTypeDisplayName || method?.missionTypeId || '')
  if (method?.type === 'mission-reward' && /赏金/.test(missionType)) return 100
  if (method?.type === 'mission-reward') return 80
  if (method?.type === 'enemy-drop') return 70
  if (method?.type === 'vendor-or-syndicate-exchange' || method?.type === 'vendor-exchange') return 60
  if (method?.type === 'syndicate-exchange' || method?.type === 'syndicate-exchange-group') return 55
  if (method?.type === 'circuit-reward') return 20
  if (method?.type === 'reward-or-drop') return 10
  return 50
}

function renderAcquisition(methods, options = {}) {
  const renderMethods = collapseSharedPartAcquisitionMethods(
    mergeAlternativeSources(applyDisplaySummaries(collapseConcreteSpyMissionLocations((methods || []).filter(method => method.reviewStatus !== 'review-required'))), options),
    options
  )
    .map((method, index) => ({ method, index }))
    .sort((left, right) => (Number(right.method.variables?.displayPriority) || 0) - (Number(left.method.variables?.displayPriority) || 0)
      || (left.method.scope === 'blueprint' ? -1 : 0) - (right.method.scope === 'blueprint' ? -1 : 0)
      || (left.method.type === 'quest-reward' ? -1 : 0) - (right.method.type === 'quest-reward' ? -1 : 0)
      || acquisitionRenderPriority(right.method) - acquisitionRenderPriority(left.method)
      || left.index - right.index)
    .map(item => item.method)
  const lines = []
  for (const method of renderMethods) {
    const headline = renderStructuredMethod(method, options)
    const isVendorExchange = method.type === 'vendor-exchange' || method.type === 'vendor-or-syndicate-exchange'
    const requirementLines = isSimarisExchange(method) && String(method.variables?.exchangePrefix || '').trim()
      ? []
      : (method.requirementLines || [])
    if (method.type !== 'quest-reward' && !isVendorExchange) lines.push(...mergeMethodPresentationLines(method, headline, requirementLines))
    if (isVendorExchange) {
      const variables = method.variables || {}
      const scopeName = method.scope === 'blueprint' ? '总图' : method.scope === 'component' ? (variables.partName || '部件') : '该物品'
      if (method.prerequisiteQuestId) {
        const quest = options.registries?.quests?.get(method.prerequisiteQuestId)
        lines.push(`${scopeName}兑换前置：完成任务「${quest?.displayName || quest?.canonical || method.prerequisiteQuestId}」`)
      }
      lines.push(...mergeMethodPresentationLines(method, headline, method.requirementLines || []))
    } else if (method.type === 'quest-reward' && headline) {
      lines.push(headline)
    }
    if (method.prerequisiteText) lines.push(`前置：${method.prerequisiteText}`)
    if (method.prerequisite === 'steel-path' && !isDescendiaMethod(method)) lines.push('需要已解锁钢铁之路')
  }
  const unique = mergeRolePresentationLines(simplifyHigherEliteSanctuaryRotationLines([...new Set(lines.filter(Boolean))], renderMethods))
  const name = options.displayName || ''
  return unique.length ? `${name ? `${name}获取方式：\n` : ''}${unique.join('\n')}` : null
}

module.exports = { TYPES, EXCHANGE_METHOD_TYPES, EXCHANGE_REQUIREMENT_PROTOCOL, ACQUISITION_CARD_GROUPS, normalizeRequirements, isLocationStoreActor, exchangeRequirementIssues, currencyAcquisitionSummary, renderRequirements, collectCurrencyBoosterDiagnostics, summarizeCurrencyBoosterEffects, standingRankPrefix, normalizeVisibleLine, mergeMethodPresentationLines, mergeRolePresentationLines, mergeAcquisitionCardRoleRows, nearDuplicateVisibleLines, stripBountyRotationTerms, localizeAcquisitionText, stripEmbeddedEnglishMissionTypeParenthetical, resolveMissionLocationName, isEliteSanctuaryMethod, eliteSanctuaryRotationKey, hasHigherEliteSanctuaryRotationPair, simplifyHigherEliteSanctuaryRotationLines, simplifyHigherEliteSanctuaryRotationRows, isSpyMissionMethod, spyMissionPresentationKey, suppressRedundantSpyMissionMethods, isOpenWorldBountyRotationMethod, isStandardOrbVallisBountyMethod, collapseOpenWorldBountyStageMethods, formatOpenWorldBountyRotationLabel, formatOpenWorldBountyProbability, renderStructuredMethod, extractSimarisStandingAmount, joinPartNames, partAcquisitionSourceKey, resolveMergedPartLabel, collapseSharedPartAcquisitionMethods, mergeAlternativeSources, applyDisplaySummaries, acquisitionRenderPriority, acquisitionCardGroup, acquisitionCardSections, renderAcquisition }
