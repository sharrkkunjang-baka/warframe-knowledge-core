'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const coreModule = require('..')
const sync = require('../scripts/sync-resource-knowledge')

const ROOT = path.resolve(__dirname, '..')
const RESOURCE_ROOT = path.join(ROOT, 'knowledge', 'acquisition', 'resource')

test('资源知识自动编译并区分自动层与人工技巧层', () => {
  const entry = sync.buildPlan().entries.find(item => item.subject.canonical === 'Argon Crystal')
  assert.equal(entry.resourceAcquisition.generated.routing.category, 'resource-location')
  assert.ok(entry.resourceAcquisition.manual.tips.includes('击杀敌人、破坏容器并寻找氩结晶矿脉；氩结晶会随现实时间衰减，最好在准备制造对应物品时再刷取。'))
  assert.ok(entry.resourceAcquisition.manual.tipKeywords.includes('衰减'))
})

test('同步资源时保留人工技巧、关键词和路由覆盖', () => {
  const official = require('../knowledge/generated/official-items.json').items.find(item => item.canonical === 'Argon Crystal')
  const old = {
    updatedAt: '2026-07-14', prerequisites: [], methodRefs: [],
    resourceAcquisition: { manual: { tips: ['携带资源探测类 Mod，优先寻找氩结晶岩柱。'], tipKeywords: ['探测', '岩柱'], routingOverride: { category: 'resource-location', variables: { resourceName: '氩结晶', locationIds: ['planet.void'] }, status: 'compiled' }, reviewedBy: ['manual-review'] } }
  }
  const next = sync.buildEntry(official, old)
  assert.deepEqual(next.resourceAcquisition.manual, old.resourceAcquisition.manual)
  assert.equal(next.reviewStatus, 'approved')
})

test('刷资源读取 method JSON 并只发布已结构化资源', () => {
  const core = coreModule.createKnowledgeCore()
  assert.equal(core.getResourceAcquisition('氩结晶').routeText, '推荐前往虚空收集氩结晶')
  assert.match(core.getResourceAcquisition('氩结晶').text, /小技巧：/)
  assert.equal(core.getAcquisition('氩结晶').resourceRoute.source, 'resource-method')
  const unresolved = core.listResources().find(item => item.reviewStatus === 'draft')
  assert.ok(unresolved)
  assert.equal(core.getResourceAcquisition(unresolved.canonical), null)
})

test('所有已批准资源都能通过 method 模板渲染且不含原始英文地点', () => {
  const core = coreModule.createKnowledgeCore()
  for (const item of core.listResources().filter(resource => resource.reviewStatus === 'approved')) {
    const result = core.getResourceAcquisition(item.canonical)
    assert.ok(result?.routeText, item.canonical)
    assert.doesNotMatch(result.routeText, /\b(?:Earth|Venus|Mars|Ceres|Saturn|Void|Deimos|Eris|Lua)\b/, item.canonical)
  }
})

test('生息精华仲裁来源不泄漏游戏富文本图标',()=>{const core=coreModule.createKnowledgeCore({approvedOnly:false}),text=core.getAcquisition('生息精华').description;assert.match(text,/完成仲裁任务的轮次奖励/);assert.doesNotMatch(text,/<DT_|[⚡🔥☠❄]/)});
test('资源 method 目录覆盖索引中的全部分类', () => {
  const index = JSON.parse(fs.readFileSync(path.join(RESOURCE_ROOT, 'categories.json'), 'utf8'))
  const methods = coreModule.resourceAcquisition.METHODS
  for (const item of index.resources) assert.ok(methods[item.category], item.category)
})

test('刷 碲使用官方简中获取文案且不会落入希图斯赏金模板', () => {
  const core = coreModule.createKnowledgeCore({ approvedOnly: false })
  assert.deepEqual(core.parseAcquisitionCommand('刷 碲'), { intent: 'acquisition', query: '碲' })
  const candidates = core.searchOfficialItems('碲', { limit: 20 })
  assert.deepEqual(candidates.map(item => item.canonical), ['Tellurium'])
  assert.equal(core.resolveItem('碲').item.canonical, 'Tellurium')

  const result = core.getAcquisition('碲')
  assert.equal(result.entry.id, 'knowledge.acquisition.resource.tellurium')
  assert.equal(result.entry.resourceAcquisition.generated.routing.category, 'resource-activity')
  assert.match(result.description, /获取地点：天王星上的曲翼任务/)
  assert.doesNotMatch(result.description, /希图斯赏金/)
  assert.deepEqual(result.entry.methodRefs, [])
  assert.deepEqual(result.requirements, { type: 'none' })
  assert.deepEqual(result.requirementLines, [])
  assert.deepEqual(result.structuredMethods.map(method => ({
    type: method.type,
    category: method.category,
    locationId: method.locationId,
    locationDisplayName: method.locationDisplayName,
    requirements: method.requirements,
    requirementLines: method.requirementLines
  })), [{
    type: 'route',
    category: 'resource-activity',
    locationId: 'planet.uranus',
    locationDisplayName: '天王星',
    requirements: { type: 'none' },
    requirementLines: []
  }])
})

test('刷 纳米孢子使用官方稳定身份和具体星球结构化来源', () => {
  const core = coreModule.createKnowledgeCore({ approvedOnly: false })
  assert.deepEqual(core.parseAcquisitionCommand('刷 纳米孢子'), { intent: 'acquisition', query: '纳米孢子' })
  const result = core.getAcquisition('纳米孢子')
  assert.equal(result.entry.subject.displayName, '纳米孢子')
  assert.equal(result.entry.subject.canonical, 'Nano Spores')
  assert.equal(result.entry.subject.officialUniqueName, '/Lotus/Types/Items/MiscItems/Nanospores')
  assert.equal(result.entry.subject.category, 'resource')
  assert.equal(result.structuredMethods.length, 1)
  assert.equal(result.structuredMethods[0].category, 'resource-location')
  assert.deepEqual(result.structuredMethods[0].variables.locationIds, ['planet.saturn', 'planet.neptune', 'planet.eris'])
  assert.match(result.description, /土星、海王星、阋神星/)
})

test('Toroid 家族完整解析为五个官方资源身份、图片和结构化来源', () => {
  const core = coreModule.createKnowledgeCore({ approvedOnly: false })
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'generated', 'resource-asset-catalog.json'), 'utf8'))
  const expected = [
    ['/Lotus/Types/Gameplay/Venus/Resources/ArachnoidHungerItem', 'Calda Toroid', '告达环型装置'],
    ['/Lotus/Types/Gameplay/Venus/Resources/ArachnoidCamperItem', 'Crisma Toroid', '圣油环型装置'],
    ['/Lotus/Types/Gameplay/Venus/Resources/ArachnoidCamperTerraItem', 'Lazulite Toroid', '天蓝环型装置'],
    ['/Lotus/Types/Gameplay/Venus/Resources/ArachnoidWraithItem', 'Sola Toroid', '索拉环型装置'],
    ['/Lotus/Types/Gameplay/Venus/Resources/ArachnoidMicroidItem', 'Vega Toroid', '维加环型装置']
  ]
  const collection = core.getResourceCollection('环形装置')
  assert.equal(collection.candidates.length, expected.length)
  assert.equal(core.getAcquisition('环形装置').resolution.ambiguous.length, expected.length)
  for (const [uniqueName, canonical, displayName] of expected) {
    const item = core.getOfficialItem(uniqueName)
    assert.equal(item.canonical, canonical)
    assert.equal(item.displayName, displayName)
    assert.equal(item.sourceCategory, 'Resources')
    assert.ok(item.semanticKinds.includes('resource'))
    assert.equal(item.semanticKinds.includes('consumable'), false)
    const entry = core.getResourceAcquisition(displayName.replace('环型', '环形'))
    assert.equal(entry.entry.subject.officialUniqueName, uniqueName)
    assert.deepEqual(entry.entry.subject.roleTags, ['resource', 'exchange-token', 'standing-turn-in'])
    assert.ok(entry.structuredMethods.length > 0)
    assert.ok(entry.structuredMethods.every(method => method.requirements && Array.isArray(method.requirementLines)))
    const asset = catalog.entries.find(candidate => candidate.stableIdentity.uniqueName === uniqueName)
    assert.equal(asset.catalogStatus, 'ready')
    assert.ok(asset.expectedMediaFilename)
  }
})

test('奥布山谷全量已发布资源按族结构化且仅保留两项证据不足待审', () => {
  const core = coreModule.createKnowledgeCore({ approvedOnly: false })
  const entries = coreModule.resourceAcquisition.ENTRIES.filter(entry => /^\/Lotus\/(?:Types\/Gameplay\/Venus|Types\/Items\/Solaris|Types\/Items\/Gems\/Solaris|Types\/Items\/Fish\/Solaris)/.test(entry.subject.officialUniqueName))
  const unresolved = entries.filter(entry => entry.subject.categoryRefs.includes('resource-unresolved'))
  assert.deepEqual(unresolved.map(entry => entry.subject.canonical).sort(), ['Frostcap', 'Orokin Monitor'])
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'generated', 'resource-asset-catalog.json'), 'utf8'))
  for (const entry of entries.filter(item => !unresolved.includes(item))) {
    const result = core.getResourceAcquisition(entry.subject.canonical)
    assert.ok(result?.structuredMethods.length, entry.subject.canonical)
    assert.ok(result.structuredMethods.every(method => method.requirements && Array.isArray(method.requirementLines)), entry.subject.canonical)
    const asset = catalog.entries.find(item => item.stableIdentity.uniqueName === entry.subject.officialUniqueName)
    assert.ok(asset, `${entry.subject.canonical} 缺图片身份`)
    assert.ok(asset.expectedMediaFilename, `${entry.subject.canonical} 缺预期图片文件名`)
  }
  for (const canonical of ['Training Debt-Bond', 'Shelter Debt-Bond', 'Medical Debt-Bond', 'Advances Debt-Bond', 'Familial Debt-Bond', 'Gyromag Systems', 'Atmo Systems', 'Repeller Systems', 'Thermal Sludge', 'Gorgaricus Spore']) {
    const entry = entries.find(item => item.subject.canonical === canonical)
    const asset = catalog.entries.find(item => item.stableIdentity.uniqueName === entry.subject.officialUniqueName)
    assert.ok(['ready', 'review-required'].includes(asset.catalogStatus), `${canonical} 图片目录无效`)
    assert.equal(fs.existsSync(path.resolve(ROOT, '..', 'warframe-content', 'resource-images', asset.expectedMediaFilename)), true, `${canonical} 图片文件缺失`)
  }
  for (const canonical of ['Training Debt-Bond', 'Shelter Debt-Bond', 'Medical Debt-Bond', 'Advances Debt-Bond', 'Familial Debt-Bond']) {
    const methods = core.getResourceAcquisition(canonical).structuredMethods
    assert.ok(methods.some(method => method.type === 'bounty-reward' && method.npcId === 'npc.eudico'), canonical)
    assert.ok(methods.some(method => method.type === 'vendor-purchase' && method.npcId === 'npc.ticker'), canonical)
    const bountyLines = methods.filter(method => method.type === 'bounty-reward').map(method => core.renderStructuredMethod(method))
    assert.ok(bountyLines.every(line => /完成奥布山谷.*赏金/.test(line)), canonical)
    assert.ok(bountyLines.every(line => !/完成尤迪科/.test(line)), canonical)
  }
  for (const canonical of ['Gyromag Systems', 'Atmo Systems', 'Repeller Systems']) {
    const methods = core.getResourceAcquisition(canonical).structuredMethods
    const heists = methods.filter(method => method.type === 'heist-reward')
    assert.equal(heists.length, 2, canonical)
    assert.equal(new Set(heists.map(method => JSON.stringify([method.locationId, method.rotation, method.chance]))).size, heists.length, canonical)
    assert.ok(methods.some(method => method.type === 'syndicate-exchange' && method.npcId === 'npc.little-duck'), canonical)
  }
  assert.ok(core.getResourceAcquisition('Thermal Sludge').structuredMethods.some(method => method.type === 'open-world-gathering'))
  assert.ok(core.getResourceAcquisition('Gorgaricus Spore').structuredMethods.some(method => method.type === 'bounty-reward'))
  assert.ok(core.getResourceAcquisition('Scrap').structuredMethods.some(method => method.type === 'resource-processing'))
})

test('开放世界兑换型资源目录不会因用途被归入消耗品', () => {
  const official = require('../knowledge/generated/official-items.json').items
  const openWorldTokens = official.filter(item => /\/(?:Venus|Solaris|Eidolon|Ostron|Deimos|Entrati)\//.test(item.uniqueName) && item.semanticKinds.some(kind => ['resource', 'currency', 'currency-token', 'currency-token-material'].includes(kind)))
  assert.ok(openWorldTokens.length > 0)
  assert.ok(openWorldTokens.every(item => !item.semanticKinds.includes('consumable')))
})

test('钢铁精华与堕落全息密钥使用结构化审核来源', () => {
  const core = coreModule.createKnowledgeCore({ approvedOnly: false })
  const steel = core.getResourceAcquisition('钢铁精华')
  assert.ok(steel)
  assert.equal(steel.structuredMethods.find(method => method.sourceDisplayName?.startsWith('追随者')).quantity, 2)
  assert.equal(steel.structuredMethods.find(method => method.sourceDisplayName === '钢铁之路虚空裂缝').quantity, 1)
  assert.equal(steel.structuredMethods.find(method => method.sourceDisplayName === '钢铁无尽回廊第 9 阶段').quantity, 25)
  const fragmented = steel.structuredMethods.find(method => method.sourceEntityId === 'enemy.the-fragmented-one')
  assert.equal(fragmented.sourceDisplayName, '接肢至尊')
  assert.deepEqual(fragmented.requirements, { type: 'mode', modeId: 'steel-path' })
  assert.deepEqual(fragmented.requirementLines, ['仅钢铁之路模式掉落'])
  const steelCard = core.getAcquisitionCard('钢铁精华')
  assert.deepEqual(steelCard.sectionNotes.enemy, ['仅钢铁之路模式掉落'])
  assert.equal(JSON.stringify(steelCard).split('仅钢铁之路模式掉落').length - 1, 1)
  assert.doesNotMatch(JSON.stringify(steelCard), /碎片一号|The Fragmented One|rawTable|sourceCanonical/)
  assert.ok(steelCard.sections.acquisition.some(line => line.includes('每日钢铁之路侵袭')))
  assert.ok(steelCard.sections.acquisition.every(line => !line.includes('仅钢铁之路模式掉落')))
  assert.match(steel.text, /追随者.*2个/)
  assert.match(steel.text, /开启 1 个虚空遗物.*1个/)
  assert.doesNotMatch(steel.text, /^[- ]*(?:\||\d+(?:\.\d+)?|100%（100%）)[- ]*$/m)

  const holokey = core.getResourceAcquisition('堕落全息密钥')
  assert.ok(holokey)
  const veil = holokey.structuredMethods.filter(method => method.sourceDisplayName === '面纱比邻星域虚空风暴')
  assert.deepEqual(veil.map(method => [method.variables.rewardKind, method.quantity, method.chance]), [['任务完成保底', 2, 1], ['任务结算额外奖励', 10, 0.375]])
  assert.match(holokey.text, /佩兰数列房间找 Ergo Glast；无需加入佩兰数列/)
  assert.match(holokey.text, /消耗40个堕落全息密钥兑换一把轮换的信条近战武器/)
  assert.match(holokey.text, /保底：.*面纱.*2个.*帕尔沃斯的姐妹最终对决（C系玄骸决战）.*每位队员获得1个/)
  assert.match(holokey.text, /概率：.*面纱\/土星\/地球.*约1\/3.*10\/5\/3个.*37\.5%\/35\.71%\/37\.5%/)
  assert.match(holokey.text, /无尽任务的轮次结算不会重复发放保底密钥，生存最终撤离仍可结算/)
  assert.match(holokey.text, /不建议专门从 Corpus（C 系）九重天虚空风暴刷取/)
  assert.doesNotMatch(holokey.text, /效果：A|的Mod|Strongly desired|corrupted decryption key|概率：.*(?<!约)1\/3/)
  const holokeyCard = core.getAcquisitionCard('堕落全息密钥')
  assert.deepEqual(holokeyCard.sections.acquisition, [
    '击杀帕尔沃斯的姐妹掉落1个（保底，满队最多4个）',
    '虚空风暴结算保底：面纱2个、土星/地球1个（保底）',
    '虚空风暴（九重天开核桃）结算奖励：面纱10个、土星5个、地球3个（概率）'
  ])
})

test('全量已发布资源最终文本无原始字段和混合 lore 泄漏', () => {
  const core = coreModule.createKnowledgeCore({ approvedOnly: false })
  const published = core.listResources().filter(resource => resource.reviewStatus === 'approved')
  const failures = []
  for (const resource of published) {
    const result = core.getResourceAcquisition(resource.canonical)
    if (!result?.structuredMethods.length) failures.push(`${resource.canonical}: missing structuredMethods`)
    if (!result?.structuredMethods.every(method => method.requirements && Array.isArray(method.requirementLines))) failures.push(`${resource.canonical}: invalid requirements`)
    const lines = String(result?.text || '').split(/\r?\n/).map(line => line.trim())
    if (lines.some(line => /^(?:-|•)?\s*(?:\||\d+(?:\.\d+)?|100%\s*[（(]100%[）)])\s*$/.test(line))) failures.push(`${resource.canonical}: raw table cell`)
    if (/效果：A\b|的Mod\b|Strongly desired|corrupted decryption key/i.test(result?.text || '')) failures.push(`${resource.canonical}: lore/mod leakage`)
  }
  assert.deepEqual(failures, [])
})

test('Stela 按用户确认文案只显示衰退室、赏金奖励和低语刺杀', () => {
  const core = coreModule.createKnowledgeCore({ approvedOnly: false })
  const result = core.getAcquisition('虚空石块')
  assert.equal(result.entry.reviewStatus, 'approved')
  assert.equal(result.entry.subject.canonical, 'Stela')
  assert.deepEqual(result.structuredMethods.map(method => [method.type, method.sourceDisplayName]), [
    ['mission-reward', '赏金奖励'],
    ['mission-reward', '低语刺杀']
  ])
  assert.equal(result.description, '说明：衰退室获取\n\n虚空石块获取方式：赏金奖励、低语刺杀')
  assert.doesNotMatch(result.description, /阿尔布雷希特|实验室|[ABC]轮|Rotation|概率|\d+(?:\.\d+)?%|15个/i)
})

test('三位执刑官与颜色别名统一命中对应源力石实体和当前 Wiki', () => {
  const core = coreModule.createKnowledgeCore({ approvedOnly: false })
  const groups = [
    {
      queries: ['执刑官欺谋狼主的源力石', '红色源力石', '红石头', 'Crimson Archon Shard'],
      canonical: 'Crimson Archon Shard', displayName: '深红执刑官源力石',
      uniqueName: '/Lotus/Types/Gameplay/NarmerSorties/ArchonCrystalAmar',
      wikiUrl: 'https://wiki.warframe.com/w/Crimson_Archon_Shard'
    },
    {
      queries: ['执刑官诡文枭主的源力石', '蓝色源力石', '蓝石头', 'Azure Archon Shard'],
      canonical: 'Azure Archon Shard', displayName: '蔚蓝执刑官源力石',
      uniqueName: '/Lotus/Types/Gameplay/NarmerSorties/ArchonCrystalBoreal',
      wikiUrl: 'https://wiki.warframe.com/w/Azure_Archon_Shard'
    },
    {
      queries: ['执刑官混沌蛇主的源力石', '黄色源力石', '黄石头', 'Amber Archon Shard'],
      canonical: 'Amber Archon Shard', displayName: '琥珀执刑官源力石',
      uniqueName: '/Lotus/Types/Gameplay/NarmerSorties/ArchonCrystalNira',
      wikiUrl: 'https://wiki.warframe.com/w/Amber_Archon_Shard'
    }
  ]
  for (const group of groups) for (const query of group.queries) {
    const card = core.getAcquisitionCard(query)
    assert.deepEqual(card.identity, {
      canonical: group.canonical,
      displayName: group.displayName,
      uniqueName: group.uniqueName
    }, query)
    assert.equal(card.assetIdentity, null, query)
    assert.equal(card.wikiUrl, group.wikiUrl, query)
  }
})

test('活体纤维用权威节点数据编译具体掉落且隔离原始图表', () => {
  const core = coreModule.createKnowledgeCore({ approvedOnly: false })
  const result = core.getResourceAcquisition('活体纤维')
  const upstream = core.getItemAcquisition('活体纤维')
  const card = core.getAcquisitionCard('活体纤维')
  assert.equal(result.entry.reviewStatus, 'approved')
  // 单条定向修复：爆破型敌人来源须结构化到具体地点+模式+节点（月球=Lua、中断=Disruption、APOLLO 节点），
  // 不再输出“月球上的爆破型敌人”这类空泛占位；概率沿用真实掉落数据（Demolisher 15%）。
  assert.deepEqual(result.structuredMethods.map(method => [method.type, method.sourceDisplayName, method.chance]), [
    ['enemy-drop', '月球中断 APOLLO 爆破型敌人', 0.15],
    ['mission-reward', '联结生存任务（月球）', 0.3872]
  ])
  assert.ok(result.structuredMethods.every(method => method.requirements && Array.isArray(method.requirementLines)))
  assert.deepEqual(card.sections.enemy, ['- 月球中断 APOLLO 爆破型敌人（15%）'])
  assert.deepEqual(card.sections.acquisition, ['完成联结生存任务（月球）概率获得'])
  const visible = JSON.stringify({ text: result.text, sections: card.sections, evidence: upstream.evidence })
  assert.doesNotMatch(visible, /Demolisher|Circulus|Yuvarium|Common|rawRows?|rawTable|dropTable|sourceCanonical|reviewStatus|provenance|DTO|formatter|\|/i)
})

test('所有已发布材料都有可生图方法且用户视图不泄漏上游字段', () => {
  const core = coreModule.createKnowledgeCore({ approvedOnly: false })
  const forbidden = /rawRows?|rawTable|dropTable|sourceCanonical|sourceEntityId|locationId|missionTypeId|reviewStatus|provenance|probabilityArray|DTO|formatter|DT_[A-Z_]+/i
  const failures = []
  for (const resource of core.listResources().filter(item => item.reviewStatus === 'approved')) {
    const result = core.getResourceAcquisition(resource.canonical)
    const card = core.getAcquisitionCard(resource.canonical)
    if (!result?.structuredMethods.length) failures.push(`${resource.canonical}: missing structuredMethods`)
    if (!card || !Object.values(card.sections || {}).flat().length) failures.push(`${resource.canonical}: text-only`)
    const visible = JSON.stringify({ text: result?.text, sections: card?.sections })
    if (forbidden.test(visible) || visible.split(/\\n/).some(line => /^\s*\|.*\|\s*$/.test(line))) failures.push(`${resource.canonical}: raw-upstream`)
  }
  assert.deepEqual(failures, [])
})

test('敌人来源质量门拒绝碎片、任务对象与未注册稳定实体', () => {
  const { inspectMethod } = require('../scripts/audit-acquisition-quality')
  const { loadEntityRegistries } = require('../src/entities')
  const registries = loadEntityRegistries()
  const base = { type: 'enemy-drop', requirements: { type: 'none' }, requirementLines: [], reviewStatus: 'approved' }
  assert.ok(inspectMethod({ ...base, sourceDisplayName: '碎片一号' }, registries).includes('suspicious-enemy-source'))
  assert.ok(inspectMethod({ ...base, sourceDisplayName: '任务对象 01' }, registries).includes('suspicious-enemy-source'))
  assert.ok(inspectMethod({ ...base, sourceEntityId: 'enemy.not-registered' }, registries).includes('enemy-source-not-in-registry'))
  assert.deepEqual(inspectMethod({ ...base, sourceEntityId: 'enemy.the-fragmented-one' }, registries), [])
})

test('全量获取质量门不允许已发布材料泄漏或只能文字输出', () => {
  const report = require('../scripts/audit-acquisition-quality').audit()
  assert.equal(report.publishedIssues.some(issue => issue.canonical === 'Stela'), false)
  assert.deepEqual(report.publishedIssues.filter(issue => issue.category === 'resource'), [])
  assert.equal(report.totals.publishedIssueCount, report.publishedIssues.length)
  assert.ok(report.totals.publishedIssueCount > 0)
  assert.ok(report.totals.unresolvedOrReviewRequiredEntries > 0)
  assert.ok(report.reviewRequired.length > 0)
})

test('资源证据区分百分百商店项与真实希图斯赏金', () => {
  const plan = sync.buildPlan()
    const approvedManual = plan.entries.filter(entry => entry.resourceAcquisition?.manual?.routingOverride)
  for (const entry of approvedManual) {
    assert.deepEqual(entry.resourceAcquisition.generated.routing, entry.resourceAcquisition.manual.routingOverride, entry.subject.canonical)
  }

  const vendorEvidence = plan.entries.flatMap(entry => entry.resourceAcquisition.generated.evidence)
    .filter(source => sync.isVendorOffer({ location: source.canonical, chance: source.chance }))
  assert.ok(vendorEvidence.length > 0)
  assert.ok(vendorEvidence.every(source => source.type === 'raw-official-vendor-offer'))

  const cetusWisp = plan.entries.find(entry => entry.subject.canonical === 'Cetus Wisp')
  const bountyEvidence = cetusWisp.resourceAcquisition.generated.evidence
    .filter(source => /Cetus Bounty/.test(source.canonical))
  assert.ok(bountyEvidence.length > 0)
  assert.ok(bountyEvidence.every(source => source.type === 'raw-official-drop' && source.chance < 1))
})
