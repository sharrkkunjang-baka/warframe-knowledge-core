'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { describePermanentLines } = require('./perita-relics');

const ITEMS_ROOT = path.dirname(require.resolve('warframe-items'));
const CORE_ROOT = path.resolve(__dirname, '..');
const KNOWLEDGE_ROOT = path.join(CORE_ROOT, 'knowledge');
const GENERATED_KNOWLEDGE_ROOT = path.join(KNOWLEDGE_ROOT, 'generated');
const WARFRAMES = require(path.join(ITEMS_ROOT, 'data', 'json', 'Warframes.json'));
const RELICS = require(path.join(ITEMS_ROOT, 'data', 'json', 'Relics.json'));
const I18N = require(path.join(ITEMS_ROOT, 'data', 'json', 'i18n.json'));
const { getAliasSnapshot } = require('./slang-alias-store');
let aliasSnapshot = getAliasSnapshot();
let ALIASES = aliasSnapshot.facts;
const ACQUISITION_TEXT = require(path.join(KNOWLEDGE_ROOT, 'locales', 'zh-CN', 'acquisition.json'));
const OFFICIAL_FRAMES = require(path.join(GENERATED_KNOWLEDGE_ROOT, 'official-warframes.json'));
const OFFICIAL_QUESTS = require(path.join(GENERATED_KNOWLEDGE_ROOT, 'official-quests.json'));
const OFFICIAL_PRIME_RELICS = require(path.join(GENERATED_KNOWLEDGE_ROOT, 'official-prime-relics.json'));
const OFFICIAL_FRAME_QUEST_SERIES = require(path.join(GENERATED_KNOWLEDGE_ROOT, 'official-frame-quest-series.json'));
const OFFICIAL_RAILJACK_NODES = require(path.join(GENERATED_KNOWLEDGE_ROOT, 'official-railjack-nodes.json'));
const { loadEntityRegistries } = require('./entities');
const ENTITY_REGISTRIES = loadEntityRegistries(CORE_ROOT);
const LOCATION_REGISTRY = ENTITY_REGISTRIES.locations;
const CURRENCY_REGISTRY = ENTITY_REGISTRIES.currencies;
const QUEST_REGISTRY = ENTITY_REGISTRIES.quests;
const FACTION_REGISTRY = ENTITY_REGISTRIES.factions;
const NPC_REGISTRY = ENTITY_REGISTRIES.npcs;
const ENEMY_REGISTRY = ENTITY_REGISTRIES.enemies;
const MISSION_TYPE_REGISTRY = ENTITY_REGISTRIES.missionTypes;
const { renderRequirements, currencyAcquisitionSummary } = require('./acquisition-protocol');
const { localizeRelicName, relicRewardTier, classifyPrimeAcquisition } = require('./prime-acquisition');

const RECIPES_URL = 'https://browse.wf/warframe-public-export-plus/ExportRecipes.json';
const REWARDS_URL = 'https://browse.wf/warframe-public-export-plus/ExportRewards.json';
const DEFAULT_CACHE = path.join(process.env.WF_EXPORT_CACHE_DIR || path.join(CORE_ROOT, 'cache'), 'warframe-export-recipes.json');
const DEFAULT_REWARDS_CACHE = path.join(process.env.WF_EXPORT_CACHE_DIR || path.join(CORE_ROOT, 'cache'), 'warframe-export-rewards.json');
const PARTS = ['Blueprint', 'Neuroptics', 'Chassis', 'Systems'];
const PART_ZH = { Blueprint: '总图', Neuroptics: '头部', Chassis: '机体', Systems: '系统' };
// The reviewed override table now lives in ./official-item-names together with
// the official zh index that resolves any material identity to its shipped
// name, so material rows stop quoting stale hand-written knowledge values.
const { OFFICIAL_ITEM_ZH, officialItemZhName } = require('./official-item-names');
const RAILJACK_NODE_ZH = Object.fromEntries(OFFICIAL_RAILJACK_NODES.nodes.flatMap(node => [[node.canonical, node.displayName], [node.regionCanonical, node.regionDisplayName]]));
const STABLE_LOCATION_ZH = {
  Earth: '地球', Venus: '金星', Mercury: '水星', Mars: '火星', Phobos: '火卫一',
  Ceres: '谷神星', Jupiter: '木星', Europa: '欧罗巴', Saturn: '土星', Uranus: '天王星',
  Neptune: '海王星', Pluto: '冥王星', Sedna: '赛德娜', Eris: '阋神星', Lua: '月球', Deimos: '火卫二',
  Assassination: '刺杀', Defense: '防御', Survival: '生存', Capture: '捕获', Rescue: '救援',
  Spy: '间谍', Disruption: '中断', Exterminate: '歼灭', Interception: '拦截', Excavation: '挖掘',
  'Cephalon Simaris': '中枢 Simaris', 'The New Strange': '新疑谜团', Junction: '接合点', Complete: '完成', Caches: '任务缓存',
  ...RAILJACK_NODE_ZH,
  ...Object.fromEntries(LOCATION_REGISTRY.values.map(location => [location.canonical, location.displayName]))
};

const FRAME_KNOWLEDGE_DIR = path.join(CORE_ROOT, 'knowledge', 'acquisition', 'warframe');
const FRAME_ROUTING_PATH = path.join(FRAME_KNOWLEDGE_DIR, 'categories.json');
const FRAME_ROUTING = fs.existsSync(FRAME_ROUTING_PATH) ? require(FRAME_ROUTING_PATH) : { frames: [] };
const NORMAL_CIRCUIT_FACT = require(path.join(KNOWLEDGE_ROOT, 'facts', 'normal-circuit-warframes.json'));
const NORMAL_CIRCUIT_ROTATION = Object.freeze(NORMAL_CIRCUIT_FACT.rotation.map(week => Object.freeze([...week])));
const NORMAL_CIRCUIT_FRAME_NAMES = new Set(NORMAL_CIRCUIT_ROTATION.flat());
const NORMAL_CIRCUIT_ACQUISITION_TEMPLATE = String(NORMAL_CIRCUIT_FACT.acquisitionTemplate || '全套：等待普通无尽回廊轮换，具体查询“灵化表”');
// 部件级额外要求（如间谍 C 轮要破解全部数据库）的**唯一**渲染处：运行时拼内嵌部件卡片时
// 直接复用这一行，避免两边各写一份措辞。
function componentObjectiveLine(variables) {
  return variables?.objective ? `间谍 C 轮要求：${variables.objective}` : null;
}
const { METHOD_TEMPLATES, methodTemplate, applyTemplate } = require('./frame-acquisition-routing');
function readFrameKnowledge(dir = FRAME_KNOWLEDGE_DIR) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en')).flatMap(entry => {
    const target = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'method' ? [] : readFrameKnowledge(target);
    if (!entry.isFile() || !entry.name.endsWith('.json') || entry.name === 'categories.json') return [];
    const parsed = require(target);
    return Array.isArray(parsed) ? parsed : [];
  });
}
const FRAME_KNOWLEDGE = readFrameKnowledge().filter(entry => entry.reviewStatus === 'approved');
const FRAME_KNOWLEDGE_INDEX = new Map(FRAME_KNOWLEDGE.map(entry => [entry.subject.canonical, entry]));
const manualOf = entry => entry?.frameAcquisition?.manual || {};
const FRAME_SOURCE_OVERRIDES = Object.freeze(Object.fromEntries(FRAME_KNOWLEDGE.filter(entry => manualOf(entry).sources).map(entry => [entry.subject.canonical, manualOf(entry).sources])));
const FRAME_ACQUISITION_NOTES = Object.freeze(Object.fromEntries(FRAME_KNOWLEDGE.filter(entry => manualOf(entry).note).map(entry => [entry.subject.canonical, manualOf(entry).note])));
const FRAME_DEPENDENCIES = Object.freeze(Object.fromEntries(FRAME_KNOWLEDGE.filter(entry => manualOf(entry).dependencies?.length).map(entry => [entry.subject.canonical, manualOf(entry).dependencies])));
const SIRIUS_ORION_ENTRY = FRAME_KNOWLEDGE_INDEX.get('Sirius & Orion');
const SIRIUS_ORION_DATA = manualOf(SIRIUS_ORION_ENTRY).specialFrame;
const AUDITED_PRIME_FRAMES = FRAME_KNOWLEDGE
  .map(entry => ({ entry, specialFrame: manualOf(entry).specialFrame }))
  .filter(({ specialFrame }) => specialFrame?.auditedPrime)
  .map(({ entry, specialFrame }) => Object.freeze({
    ...specialFrame,
    uniqueName: entry.subject.officialUniqueName || specialFrame.uniqueName,
    components: PARTS.map(part => ({
      part,
      name: part,
      uniqueName: entry.frameAcquisition?.generated?.components?.find(component => component.part === part)?.officialUniqueName,
      drops: []
    }))
  }));
const CALIBAN_PRIME = AUDITED_PRIME_FRAMES.find(frame => frame.name === 'Caliban Prime');
const specialFrameDiagnostics = (entry, specialFrame) => {
  const missingFields = [];
  if (!entry?.subject?.officialUniqueName) missingFields.push('subject.officialUniqueName');
  if (!entry?.sources?.length) missingFields.push('sources');
  if (!entry?.reviewStatus) missingFields.push('reviewStatus');
  if (normalizeChance(specialFrame?.acquisition?.dropReward?.chance) == null) missingFields.push('acquisition.dropReward.chance');
  return Object.freeze({
    stableIdentity: entry?.subject?.officialUniqueName || null,
    sources: Object.freeze((entry?.sources || []).map(source => Object.freeze({ ...source }))),
    provenance: specialFrame?.acquisition?.dropReward?.provenance || entry?.frameAcquisition?.generated?.acquisitionCategories?.source || null,
    reviewStatus: missingFields.length ? 'review-required' : entry?.reviewStatus,
    missingFields: Object.freeze(missingFields)
  });
};
const SIRIUS_ORION_AUDIT = specialFrameDiagnostics(SIRIUS_ORION_ENTRY, SIRIUS_ORION_DATA);
const SIRIUS_ORION = Object.freeze({
  ...SIRIUS_ORION_DATA,
  uniqueName: SIRIUS_ORION_AUDIT.stableIdentity,
  audit: SIRIUS_ORION_AUDIT,
  components: PARTS.map(part => ({ part, drops: [{ ...SIRIUS_ORION_DATA.drop, type: `Sirius & Orion ${part} Blueprint` }] }))
});
const QUEST_SOURCE_ZH = Object.freeze(OFFICIAL_QUESTS.byEnglish || {});
function localizeQuestName(name) {
  const raw = String(name || '').trim();
  const withoutQualifier = raw.replace(/\s*\(Quest\)$/i, '');
  return QUEST_SOURCE_ZH[raw] || QUEST_SOURCE_ZH[withoutQualifier] || translateLocation(withoutQualifier);
}

function normalize(value) {
  return String(value ?? '').normalize('NFKC').trim().toLocaleLowerCase('en-US').replace(/[\s_\-·'’]+/g, '');
}
function zhName(uniqueName, fallback) {
  if (/^(credits?|\/lotus\/types\/items\/credits)$/i.test(String(fallback)) || /credits?$/i.test(String(uniqueName))) return '现金';
  return OFFICIAL_ITEM_ZH[uniqueName] || I18N[uniqueName]?.zh?.name || fallback || String(uniqueName).split('/').pop();
}
const COMPONENT_ZH = new Map();
for (const frame of WARFRAMES) {
  const frameName = I18N[frame.uniqueName]?.zh?.name || frame.name;
  for (const component of frame.components || []) {
    const part = component.name === 'Neuroptics' ? '头' : component.name === 'Chassis' ? '机体' : component.name === 'Systems' ? '系统' : null;
    if (part && component.uniqueName) COMPONENT_ZH.set(component.uniqueName, `${frameName}${part}`);
  }
}
for (const frame of OFFICIAL_FRAMES.frames || []) {
  const frameName = FRAME_KNOWLEDGE.find(entry => entry.subject?.officialUniqueName === frame.uniqueName)?.subject?.displayName || frame.name;
  for (const component of frame.components || []) if (component.part !== 'Blueprint' && component.uniqueName) {
    COMPONENT_ZH.set(component.uniqueName, `${frameName} ${PART_ZH[component.part] || component.part}`);
  }
}

const PACKAGE_FRAME_NAMES = new Set(WARFRAMES.map(frame => frame.name));
const PUBLIC_FRAME_BY_UNIQUE_NAME = new Map(FRAME_KNOWLEDGE.map(entry => [entry.subject.officialUniqueName, entry]));
const AUDITED_PRIME_NAMES = new Set(AUDITED_PRIME_FRAMES.map(frame => frame.name));
const GENERATED_WARFRAMES = (OFFICIAL_FRAMES.frames || [])
  .filter(frame => PUBLIC_FRAME_BY_UNIQUE_NAME.has(frame.uniqueName) && !PACKAGE_FRAME_NAMES.has(frame.name) && !AUDITED_PRIME_NAMES.has(frame.name))
  .map(frame => {
    const knowledge = PUBLIC_FRAME_BY_UNIQUE_NAME.get(frame.uniqueName);
    return { ...frame, name: knowledge.subject.canonical, zhName: knowledge.subject.displayName, type: 'Warframe', components: (frame.components || []).map(component => ({ ...component, name: component.part, drops: [] })) };
  });
const SPECIAL_FRAME_OVERRIDES = new Map([...AUDITED_PRIME_FRAMES, SIRIUS_ORION].map(frame => [frame.uniqueName, frame]));
// Newly released frames can precede both warframe-items and the Public Export.
// Keep their identity available to the alias resolver without inventing
// acquisition, recipe, or internal-path facts while those authoritative
// catalogs catch up.
const EARLY_FRAME_IDENTITIES = Object.freeze([
  Object.freeze({ name: 'Narin', zhName: 'Narin', uniqueName: '/Lotus/Powersuits/Duelist/Duelist', officialUniqueName: '/Lotus/Powersuits/Duelist/Duelist', type: 'Warframe', components: [{ part: 'Blueprint', name: 'Blueprint', uniqueName: '/Lotus/Types/Recipes/WarframeRecipes/DuelistBlueprint', drops: [] }, { part: 'Neuroptics', name: 'Neuroptics', uniqueName: '/Lotus/Types/Recipes/WarframeRecipes/DuelistHelmetBlueprint', drops: [] }, { part: 'Chassis', name: 'Chassis', uniqueName: '/Lotus/Types/Recipes/WarframeRecipes/DuelistChassisBlueprint', drops: [] }, { part: 'Systems', name: 'Systems', uniqueName: '/Lotus/Types/Recipes/WarframeRecipes/DuelistSystemsBlueprint', drops: [] }], earlyIdentity: true })
]);
const ALL_WARFRAMES = [
  ...WARFRAMES.filter(frame => !SPECIAL_FRAME_OVERRIDES.has(frame.uniqueName)),
  ...SPECIAL_FRAME_OVERRIDES.values(),
  ...GENERATED_WARFRAMES.filter(frame => !SPECIAL_FRAME_OVERRIDES.has(frame.uniqueName)),
  ...EARLY_FRAME_IDENTITIES.filter(early => !WARFRAMES.some(frame => frame.name === early.name)
    && !GENERATED_WARFRAMES.some(frame => frame.name === early.name))
];
const FRAME_INDEX = new Map();
const FRAME_ALIASES = [];
function addFrameAlias(key, frame) {
  const normalized = normalize(key);
  if (!normalized || !frame) return;
  if (!FRAME_INDEX.has(normalized)) FRAME_INDEX.set(normalized, frame);
  FRAME_ALIASES.push({ text: String(key), normalized, frame });
}
function refreshFrameAliases() {
  const next = getAliasSnapshot();
  if (FRAME_ALIASES.length && next === aliasSnapshot) return;
  aliasSnapshot = next; ALIASES = next.facts;
  FRAME_INDEX.clear(); FRAME_ALIASES.length = 0;
for (const frame of ALL_WARFRAMES) {
  addFrameAlias(frame.name, frame);
  addFrameAlias(frame.zhName || I18N[frame.uniqueName]?.zh?.name, frame);
}
for (const [baseName, names] of Object.entries(ALIASES.frames || {})) {
  const corrected = baseName === 'Sirus & Orion' ? SIRIUS_ORION : ALL_WARFRAMES.find(frame => frame.name === baseName);
  if (!corrected) continue;
  const mainlandName = ALIASES.frameMainlandNames?.[baseName];
  if (mainlandName) {
    addFrameAlias(mainlandName, corrected);
    const prime = ALL_WARFRAMES.find(frame => frame.name === `${baseName} Prime`);
    if (prime) addFrameAlias(`圣装${mainlandName}`, prime);
  }
  for (const alias of names || []) addFrameAlias(alias, corrected);
}
for (const base of ALL_WARFRAMES.filter(frame => !frame.isPrime && !frame.override)) {
  const prime = ALL_WARFRAMES.find(frame => frame.name === `${base.name} Prime`);
  if (!prime) continue;
  const baseAliases = [...FRAME_ALIASES].filter(alias => alias.frame === base).map(alias => alias.text);
  for (const alias of baseAliases) {
    addFrameAlias(`${alias} Prime`, prime);
    addFrameAlias(`${alias} P`, prime);
    addFrameAlias(`${alias} P版`, prime);
  }
}
addFrameAlias('Sirius & Orion', SIRIUS_ORION);
addFrameAlias('Sirus & Orion', SIRIUS_ORION);
FRAME_ALIASES.sort((a, b) => b.text.length - a.text.length);
}
refreshFrameAliases();

// 官方导出（warframe-items）只给部分战甲写了 bpCost（总图可在商店用现金购买的价格），
// 缺字段的战甲会因此渲染不出「总图」行、也拿不到现金图标。这里按**已核实数据**补齐，
// 与战甲名一一对应，不在渲染层逐战甲开分支。
const FRAME_BLUEPRINT_COST_OVERRIDES = Object.freeze({
  Ivara: 35000
});
function frameWithBlueprintCost(frame) {
  if (!frame) return frame;
  if (Number(frame.bpCost) > 0) return frame;
  const cost = Number(FRAME_BLUEPRINT_COST_OVERRIDES[frame.name]);
  return Number.isFinite(cost) && cost > 0 ? { ...frame, bpCost: cost } : frame;
}
function resolveWarframe(input) { refreshFrameAliases(); return frameWithBlueprintCost(FRAME_INDEX.get(normalize(input)) || null); }
function resolveWarframeMention(input) {
  refreshFrameAliases();
  const raw = String(input || '').normalize('NFKC').trim();
  if (!raw) return null;
  // 先剥离意图词，再做完整实体匹配；这些词只描述用户要问什么，不属于战甲名称。
  const entityText = raw
    .replace(/^\s*(?:刷|查|普通|原版|非\s*Prime|非P版)\s*/i, '')
    .replace(/\s*(?:要|该)?(?:怎么|怎样|如何)(?:刷|获得|获取|得到|取得|入手)(?:的|到)?(?:呢|啊|呀|吗)?\s*$/i, '')
    .replace(/\s*(?:在哪|哪里|哪儿|什么地方)(?:刷|获得|获取|掉落|出)(?:呢|啊|呀|吗)?\s*$/i, '')
    .replace(/\s*战甲\s*$/i, '')
    .trim();
  const exact = resolveWarframe(entityText);
  if (exact) return { frame: exact, matched: entityText, rest: raw.replace(entityText, '').trim(), match: 'intent-stripped-exact' };

  // 再扫描句中明确的规范名/稳定别名。单字符别名必须带“普通/原版/战甲/怎么刷”等战甲语境，避免误伤普通汉字。
  for (const alias of FRAME_ALIASES) {
    const text = alias.text;
    if (!text) continue;
    if (/^[A-Za-z0-9]/.test(text)) {
      const re = new RegExp(`(^|[^A-Za-z0-9])(${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?=$|[^A-Za-z0-9])`, 'i');
      const hit = raw.match(re);
      if (hit) return { frame: alias.frame, matched: hit[2], rest: raw.replace(hit[2], ' ').replace(/\s+/g, ' ').trim(), match: 'mention' };
      continue;
    }
    const index = raw.toLowerCase().indexOf(text.toLowerCase());
    if (index < 0) continue;
    // 短中文别名禁止作为更长物品名的子串命中（如 Nova「加速」不能误伤 Mod「卑劣加速」）。
    if (text.length <= 2) {
      if (normalize(entityText) !== normalize(text)) continue;
      return { frame: alias.frame, matched: text, rest: raw.replace(text, ' ').replace(/\s+/g, ' ').trim(), match: 'intent-stripped-exact' };
    }
    if (text.length === 1) {
      if (!/(?:普通|原版|战甲|怎么刷|如何刷|刷|Prime|P版)/i.test(raw)) continue;
      const stripped = normalize(entityText);
      if (stripped !== normalize(text)) continue;
    }
    return { frame: alias.frame, matched: raw.slice(index, index + text.length), rest: `${raw.slice(0, index)} ${raw.slice(index + text.length)}`.replace(/\s+/g, ' ').trim(), match: 'mention' };
  }
  return null;
}
function componentPart(component) {
  if (component.name === 'Blueprint') return 'Blueprint';
  if (component.name === 'Neuroptics') return 'Neuroptics';
  if (component.name === 'Chassis') return 'Chassis';
  if (component.name === 'Systems') return 'Systems';
  return null;
}
function getComponentDrops(frameOrName) {
  const frame = typeof frameOrName === 'string' ? resolveWarframe(frameOrName) : frameOrName;
  if (!frame) return null;
  if (frame.override) return frame.components.map(component => ({ ...component, drops: component.drops.map(drop => ({ ...drop })) }));
  const found = new Map((frame.components || []).map(component => [componentPart(component), component]));
  return PARTS.map(part => ({ part, uniqueName: found.get(part)?.uniqueName || null, drops: (found.get(part)?.drops || []).map(drop => ({ ...drop })) }));
}
const FRAME_COMPONENT_ASSET_ROLES = Object.freeze({
  Neuroptics: 'warframe-neuroptics-component-icon',
  Chassis: 'warframe-chassis-component-icon',
  Systems: 'warframe-systems-component-icon'
});
const FRAME_COMPONENT_IDENTITY_INDEX = new Map();
for (const frame of ALL_WARFRAMES) {
  for (const component of frame.components || []) {
    const part = componentPart(component);
    if (!component.uniqueName || !FRAME_COMPONENT_ASSET_ROLES[part]) continue;
    FRAME_COMPONENT_IDENTITY_INDEX.set(component.uniqueName, Object.freeze({
      stableEntityId: component.uniqueName,
      parentCanonical: frame.name,
      part,
      canonical: `${frame.name} ${part}`,
      assetRole: FRAME_COMPONENT_ASSET_ROLES[part]
    }));
  }
}
function frameComponentIdentity(uniqueName) {
  return FRAME_COMPONENT_IDENTITY_INDEX.get(uniqueName) || null;
}
function normalizeChance(chance) {
  if (chance == null || chance === '') return null;
  const number = Number(chance);
  if (!Number.isFinite(number)) return null;
  return number > 0 && number <= 1 ? number * 100 : number;
}
function formatMissingAcquisitionField(field) {
  return ACQUISITION_TEXT.missingData?.[field] || ACQUISITION_TEXT.missingData?.generic;
}
function formatChance(chance) {
  const value = normalizeChance(chance);
  return value == null ? formatMissingAcquisitionField('chance') : `${Number(value.toFixed(4))}%`;
}
function translateLocation(location) {
  let output = String(location || '未知来源');
  const railjackNode = OFFICIAL_RAILJACK_NODES.nodes.find(node => output.includes(node.canonical));
  if (railjackNode) output = output.replace(new RegExp('^' + railjackNode.regionCanonical.split(' ')[0] + '/', 'i'), railjackNode.regionDisplayName + '/');
  for (const [english, chinese] of Object.entries(STABLE_LOCATION_ZH)) output = output.replace(new RegExp(`\\b${english.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'), chinese);
  output = output
    .replace(/\s*\(Level\s*(\d+)\s*-\s*(\d+)\s*(?:希图斯|奥布山谷)\s*Bounty\)/gi, '（$1-$2 级赏金）')
    .replace(/,?\s*Rotation\s*([A-Z])/gi, '，$1轮')
    .replace(/\s*\(任务缓存\)/g, '任务中的白色储藏箱');
  return output.replace(/([\u4e00-\u9fff])\s+(接合点)/g, (_match, left, junction) => left + junction);
}

function bountySourceLabel(location) {
  const raw = String(location || '').trim();
  if (/^Earth\/Cetus \(Level\s*15\s*-\s*25\s+Plague Star\)/i.test(raw)) return '在“瘟疫之星”活动期间接取活动赏金';
  const match = raw.match(/^(?:Earth\/Cetus|Venus\/Orb Vallis|Deimos\/Cambion Drift|Zariman Ten Zero) \(Level\s*(\d+)\s*-\s*(\d+)\s+[^)]*Bounty\)/i);
  if (!match) return null;
  const levels = match[1] === '100' && match[2] === '100' ? '钢铁之路' : `${match[1]}-${match[2]} 级`;
  if (/^Earth\/Cetus/i.test(raw)) return `在希图斯找孔祝接取${levels}赏金`;
  if (/^Venus\/Orb Vallis/i.test(raw)) return `在福尔图娜找尤迪科接取${levels}赏金`;
  if (/^Deimos\/Cambion Drift/i.test(raw)) return `在魔胎之境找母亲接取${levels}赏金`;
  if (/^Zariman Ten Zero/i.test(raw)) return `在扎里曼号找奎因接取${levels}赏金`;
  return null;
}

function dropSourceLabel(drop) {
  const raw = String(drop?.location || '').trim();
  const bounty = bountySourceLabel(raw);
  if (bounty) return bounty;
  const simaris = raw.match(/^Cephalon Simaris,\s*Complete\s+(.+)$/i);
  if (simaris) return `首次完成《${localizeQuestName(simaris[1])}》获得该蓝图；之后可在中枢 Simaris 处回购`;
  return translateLocation(raw);
}
function formatDropSource(drop) {
  const source = dropSourceLabel(drop);
  const chance = normalizeChance(drop?.chance);
  return chance != null && chance < 100 ? `${source} ${formatChance(chance)}` : source;
}
function formatDropSources(drops) {
  const grouped = new Map();
  for (const drop of drops || []) {
    const source = dropSourceLabel(drop);
    if (!grouped.has(source)) grouped.set(source, []);
    const chanceValue = drop?.chance;
    const rawChance = bountySourceLabel(drop?.location) || chanceValue == null || chanceValue === '' ? null : Number(chanceValue);
    const percent = normalizeChance(rawChance);
    if (percent != null && percent < 100 && !grouped.get(source).some(chance => normalizeChance(chance) === percent)) grouped.get(source).push(rawChance);
  }
  return [...grouped].map(([source, chances]) => chances.length ? `${source} ${chances.map(formatChance).join('/')}` : source).join('；');
}

function indexRecipes(recipes) {
  const byBlueprint = new Map();
  const byResult = new Map();
  for (const [blueprint, recipe] of Object.entries(recipes || {})) {
    if (!recipe || typeof recipe !== 'object') continue;
    const indexed = { ...recipe, blueprint };
    byBlueprint.set(blueprint, indexed);
    if (recipe.resultType) byResult.set(recipe.resultType, indexed);
  }
  return { byBlueprint, byResult };
}
function isManufacturedWarframePart(itemType) {
  return /\/WarframeRecipes\/.*(?:Helmet|Chassis|Systems)Component$/i.test(itemType);
}
function auditedFrameRecipes(frame) {
  return FRAME_KNOWLEDGE_INDEX.get(frame?.name)?.recipes || [];
}
function recipeProtocolAsExport(recipes) {
  return Object.fromEntries((recipes || []).map(recipe => [recipe.blueprintUniqueName, {
    resultType: recipe.resultUniqueName,
    buildPrice: Number(recipe.credits || 0),
    buildTime: Number(recipe.buildTimeSeconds || 0),
    skipBuildTimePrice: Number(recipe.rushPlatinum || 0),
    num: Number(recipe.outputQuantity || 1),
    ingredients: (recipe.ingredients || []).map(ingredient => ({
      ItemType: ingredient.uniqueName,
      ItemCount: Number(ingredient.quantity || 0),
      displayName: ingredient.displayName
    }))
  }]));
}
function recipesWithAuditedFrameProtocol(frame, recipes) {
  const audited = auditedFrameRecipes(frame);
  return audited.length ? { ...(recipes || {}), ...recipeProtocolAsExport(audited) } : recipes;
}
function stripFrameNameFromCraftingLabel(label, frame) {
  const raw = String(label || '').trim();
  if (!raw || !frame) return raw;
  // 配方里的部件名应是「头部/机体/系统」这类部件名：既要去掉完整战甲名，也要去掉
  // Prime/变体后缀之后的基名（官方中文名常写成「Kullervo头」而战甲名是「Kullervo Prime」）。
  const candidates = [frame.zhName, frame.displayName, frame.name]
    .filter(Boolean)
    .map(value => String(value).trim());
  const baseNames = candidates.map(value => value.replace(/\s+Prime$/iu, '').trim()).filter(Boolean);
  const names = [...new Set([...candidates, ...baseNames])].sort((a, b) => b.length - a.length);
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = raw.match(new RegExp(`^${escaped}(?:\\s*[-·:：]?\\s*)?(.+)$`, 'iu'));
    if (match?.[1]?.trim()) {
      const tail = match[1].trim();
      return tail === '头' ? '头部' : tail;
    }
  }
  return raw;
}
function aggregateMaterials(frameOrName, recipes) {
  const frame = typeof frameOrName === 'string' ? resolveWarframe(frameOrName) : frameOrName;
  if (!frame) return null;
  if (frame.override || frame.materials?.available) return frame.materials;
  recipes = recipesWithAuditedFrameProtocol(frame, recipes);
  if (!recipes || typeof recipes !== 'object') return { available: false, reason: '配方数据暂时不可用' };
  const { byBlueprint, byResult } = indexRecipes(recipes);
  const drops = getComponentDrops(frame);
  const ownPartPaths = new Set(drops.filter(part => part.part !== 'Blueprint').map(part => part.uniqueName).filter(Boolean));
  const resources = new Map();
  const manufacturedParts = new Map();
  const missingRecipes = [];
  let credits = 0;
  const add = (target, itemType, count) => target.set(itemType, (target.get(itemType) || 0) + count);
  function expand(itemType, count, stack) {
    if (ownPartPaths.has(itemType)) return;
    if (isManufacturedWarframePart(itemType)) { add(manufacturedParts, itemType, count); return; }
    const nested = /\/Types\/Recipes\//i.test(itemType) ? (byBlueprint.get(itemType) || byResult.get(itemType)) : null;
    if (!nested || stack.has(nested.blueprint)) { add(resources, itemType, count); return; }
    const next = new Set(stack).add(nested.blueprint);
    credits += Number(nested.buildPrice ?? nested.creditsCost ?? 0) * count;
    for (const ingredient of nested.ingredients || []) expand(ingredient.ItemType, Number(ingredient.ItemCount || 0) * count, next);
  }
  const recipesToBuild = [];
  for (const part of drops) {
    if (part.part === 'Blueprint' || !part.uniqueName) continue;
    const recipe = byBlueprint.get(part.uniqueName) || byResult.get(part.uniqueName);
    if (recipe) recipesToBuild.push(recipe); else missingRecipes.push(part.part);
  }
  const totalBlueprint = drops.find(part => part.part === 'Blueprint')?.uniqueName;
  const frameRecipe = byResult.get(frame.uniqueName) || (totalBlueprint && byBlueprint.get(totalBlueprint));
  if (frameRecipe) recipesToBuild.push(frameRecipe); else missingRecipes.push('Assembly');
  for (const recipe of recipesToBuild) {
    credits += Number(recipe.buildPrice ?? recipe.creditsCost ?? 0);
    for (const ingredient of recipe.ingredients || []) expand(ingredient.ItemType, Number(ingredient.ItemCount || 0), new Set([recipe.blueprint]));
  }
  const renderItems = map => [...map].map(([uniqueName, count]) => ({
    uniqueName,
    name: stripFrameNameFromCraftingLabel(COMPONENT_ZH.get(uniqueName) || officialItemZhName(uniqueName) || zhName(uniqueName), frame),
    count,
    ...(frameComponentIdentity(uniqueName) || {})
  }))
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN') || a.uniqueName.localeCompare(b.uniqueName));
  return { available: missingRecipes.length === 0, resources: renderItems(resources), manufacturedParts: renderItems(manufacturedParts), credits: { name: '现金', count: credits }, missingRecipes };
}
function getCraftingRecipes(frameOrName, recipes) {
  const frame = typeof frameOrName === 'string' ? resolveWarframe(frameOrName) : frameOrName;
  if (!frame) return [];
  recipes = recipesWithAuditedFrameProtocol(frame, recipes);
  if (!recipes || typeof recipes !== 'object') return [];
  const { byBlueprint, byResult } = indexRecipes(recipes);
  return getComponentDrops(frame).map(component => {
    const recipe = component.part === 'Blueprint'
      ? byResult.get(frame.uniqueName) || byBlueprint.get(component.uniqueName)
      : byResult.get(component.uniqueName) || byBlueprint.get(component.uniqueName);
    if (!recipe) return null;
    return {
      part: component.part,
      displayName: PART_ZH[component.part] || component.part,
      blueprintUniqueName: recipe.blueprint,
      resultUniqueName: recipe.resultType || component.uniqueName,
      credits: Number(recipe.buildPrice ?? recipe.creditsCost ?? 0),
      buildSeconds: Number(recipe.buildTime || 0),
      rushPlatinum: Number(recipe.skipBuildTimePrice || 0),
      ingredients: (recipe.ingredients || []).map(ingredient => {
        const identity = frameComponentIdentity(ingredient.ItemType);
        return {
          uniqueName: ingredient.ItemType,
          // Official zh name for the ingredient identity wins; the hand-written
          // knowledge value is only a fallback for items DE ships no zh for.
          displayName: stripFrameNameFromCraftingLabel(officialItemZhName(ingredient.ItemType) || ingredient.displayName || COMPONENT_ZH.get(ingredient.ItemType) || zhName(ingredient.ItemType), frame),
          count: Number(ingredient.ItemCount || 0),
          ...(identity || {})
        };
      })
    };
  }).filter(Boolean);
}

function relicBaseName(name) { return String(name || '').replace(/\s+Relic$/i, '').replace(/\s+(Intact|Exceptional|Flawless|Radiant)$/i, '').trim(); }
function normalizeRelicPath(value) {
  const raw = String(value || '').trim();
  if (!raw.startsWith('/Lotus/')) return '';
  return raw.replace(/^\/Lotus\/StoreItems\//i, '/Lotus/').toLowerCase();
}
const RELIC_PATH_INDEX = new Map();
for (const relic of RELICS.filter(item => / Intact$/i.test(item.name))) {
  const key = normalizeRelicPath(relic.uniqueName);
  if (key) RELIC_PATH_INDEX.set(key, relicBaseName(relic.name));
}
function normalizeVarziaManifest(manifest) {
  const names = new Set();
  function visit(value, key = '') {
    if (typeof value === 'string') {
      if (/itemtype/i.test(key)) {
        const relicName = RELIC_PATH_INDEX.get(normalizeRelicPath(value));
        if (relicName) names.add(normalize(relicName));
      }
      const displayed = value.match(/\b(?:Lith|Meso|Neo|Axi)\s+[A-Z]\d+(?:\s+Relic)?\b/i);
      if (displayed) names.add(normalize(relicBaseName(displayed[0])));
    } else if (Array.isArray(value)) value.forEach(item => visit(item, key));
    else if (value && typeof value === 'object') Object.entries(value).forEach(([childKey, child]) => visit(child, childKey));
  }
  visit(manifest);
  return names;
}
function activeRelicPaths(rewards) {
  const paths = new Set();
  function visit(value) {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') {
      if (typeof value.type === 'string' && /VoidProjection/i.test(value.type)) paths.add(normalizeRelicPath(value.type));
      Object.values(value).forEach(visit);
    }
  }
  visit(rewards);
  return paths;
}
function getPrimeRelics(frameOrName, varziaManifest, missionRewards) {
  const frame = typeof frameOrName === 'string' ? resolveWarframe(frameOrName) : frameOrName;
  if (!frame || !frame.isPrime) return null;
  if (frame.auditedPrime) {
    const byPart = Object.fromEntries(PARTS.map(part => [part, (frame.relics[part] || []).map(relic => ({ ...relic, part }))]));
    const relics = Object.values(byPart).flat();
    return { status: '当前出库', relics, allRelics: relics, byPart, allByPart: byPart, realtimeAvailable: true, rotationAvailable: true };
  }
  const generatedByPart = OFFICIAL_PRIME_RELICS.frames?.[frame.name];
  let all;
  if (generatedByPart) {
    all = PARTS.flatMap(part => (generatedByPart[part] || []).map(relic => {
      const packaged = RELICS.find(item => normalizeRelicPath(item.uniqueName) === normalizeRelicPath(relic.uniqueName));
      return { ...relic, part, vaulted: Boolean(packaged?.vaulted) };
    }));
  } else {
    const expected = new Map(PARTS.map(part => [part, `${frame.name}${part === 'Blueprint' ? '' : ` ${part}`} Blueprint`]));
    all = [];
    for (const relic of RELICS.filter(item => / Intact$/i.test(item.name))) {
      for (const reward of relic.rewards || []) for (const [part, itemName] of expected) {
        if (reward.item?.name === itemName) all.push({ part, name: relicBaseName(relic.name), uniqueName: relic.uniqueName, vaulted: Boolean(relic.vaulted), chance: reward.chance, rarity: reward.rarity });
      }
    }
  }
  const activePaths = activeRelicPaths(missionRewards);
  const generatedHasActivity = generatedByPart && all.some(relic => typeof relic.active === 'boolean');
  const current = all.filter(relic => generatedHasActivity ? relic.active : activePaths.has(normalizeRelicPath(relic.uniqueName)));
  const manifest = normalizeVarziaManifest(varziaManifest);
  const resurgence = all.filter(relic => relic.vaulted && manifest.has(normalize(relic.name)));
  const classified = classifyPrimeAcquisition({ isPrime: true, canonical: frame.name, relicMethods: all.map(relic => ({ ...relic, active: current.includes(relic), resurgence: resurgence.includes(relic) })) });
  const status = classified.status, selected = classified.methods;
  return {
    status, relics: selected,
    allRelics: all,
    byPart: Object.fromEntries(PARTS.map(part => [part, selected.filter(relic => relic.part === part)])),
    allByPart: Object.fromEntries(PARTS.map(part => [part, all.filter(relic => relic.part === part)])),
    realtimeAvailable: varziaManifest != null, rotationAvailable: missionRewards != null
  };
}

const AUDITED_ABILITY_MECHANICS = Object.freeze({
  '/Lotus/Powersuits/PowersuitAbilities/DragonPeltAbility': [
    '利欲龙骸击杀敌人时，额外掉落现金的概率为 15% / 30% / 45% / 60%。',
    '在利欲龙骸 10 米范围内拾取的现金增加 25% / 50% / 75% / 100%；现金拾取由小队共享，只需玩家位于龙骸范围内即可获得该加成。',
    '两项机制可同时作用。由龙骸击杀并在范围内拾取时，现金平均收益为基础的 43.75% / 95% / 153.75% / 220%；满级相对基础平均增加 120%，不是无条件固定增加 220%。'
  ]
});

function getFrameAbilities(frameOrName) {
  const frame = typeof frameOrName === 'string' ? resolveWarframe(frameOrName) : frameOrName;
  if (!frame || frame.override) return [];
  const abilityFrame = frame.isPrime ? (ALL_WARFRAMES.find(item => item.name === frame.name.replace(/ Prime$/, '')) || frame) : frame;
  const localizedAbilities = I18N[abilityFrame.uniqueName]?.zh?.abilities || [];
  return (abilityFrame.abilities || []).map((ability, index) => {
    const localized = localizedAbilities.find(item => item.abilityUniqueName === ability.uniqueName) || localizedAbilities[index] || {};
    return {
      index: index + 1,
      name: ability.name,
      zhName: localized.abilityName || null,
      description: localized.description || ability.description || '',
      uniqueName: ability.uniqueName,
      auditedMechanics: AUDITED_ABILITY_MECHANICS[ability.uniqueName] || []
    };
  });
}

function resolveWarframeAbilityQueries(input) {
  refreshFrameAliases();
  const raw = String(input || '').normalize('NFKC').trim();
  if (!raw) return [];
  const mentions = [];
  for (const alias of FRAME_ALIASES) {
    if (!alias.text || alias.frame.override) continue;
    const escaped = alias.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = /^[A-Za-z0-9]/.test(alias.text)
      // 英文战甲名后允许直接接技能序号（如 chroma4），但不能吞掉 ChromaPrime 这类更长英文词。
      ? new RegExp(`(^|[^A-Za-z0-9])(${escaped})(?=$|[^A-Za-z])`, 'ig')
      : new RegExp(escaped, 'ig');
    let hit;
    while ((hit = pattern.exec(raw)) !== null) {
      const matched = hit[2] || hit[0], index = hit.index + (hit[2] ? hit[0].indexOf(hit[2]) : 0);
      if (!mentions.some(item => index < item.end && index + matched.length > item.index)) mentions.push({ alias, matched, index, end: index + matched.length });
      if (!pattern.global) break;
    }
  }
  mentions.sort((a, b) => a.index - b.index || b.matched.length - a.matched.length);
  return mentions.map((mention, i) => {
    const segment = raw.slice(mention.end, mentions[i + 1]?.index ?? raw.length).replace(/^\s*(?:的)?\s*/, '');
    const abilityFrame = mention.alias.frame.isPrime ? (ALL_WARFRAMES.find(frame => frame.name === mention.alias.frame.name.replace(/ Prime$/, '')) || mention.alias.frame) : mention.alias.frame;
    const abilities = getFrameAbilities(mention.alias.frame);
    let ability = null, question = segment;
    const number = segment.match(/^([1-4])(?:\s*技能)?(?:\s+|(?=[\u4e00-\u9fff])|$)/);
    if (number) { ability = abilities[Number(number[1]) - 1]; question = segment.slice(number[0].length).trim(); }
    if (!ability) {
      const named = abilities.map(item => ({ item, name: [item.zhName, item.name].filter(Boolean).find(name => normalize(segment).startsWith(normalize(name))) })).find(match => match.name);
      if (named) { ability = named.item; question = segment.slice(named.name.length).trim(); }
    }
    return { frame: mention.alias.frame, abilityFrame, ability, question, abilities, matched: mention.matched, index: mention.index };
  }).filter(item => item.ability);
}

function resolveWarframeAbilityQuery(input) {
  refreshFrameAliases();
  const multiple = resolveWarframeAbilityQueries(input);
  if (multiple.length) return multiple[0];
  const raw = String(input || '').trim();
  const compact = normalize(raw);
  const alias = FRAME_ALIASES.find(item => compact.startsWith(item.normalized));
  if (!alias || alias.frame.override) return null;
  let rest = raw;
  const escaped = alias.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  rest = rest.replace(new RegExp(`^\\s*${escaped}\\s*`, 'i'), '').trim();
  const abilityFrame = alias.frame.isPrime ? (ALL_WARFRAMES.find(frame => frame.name === alias.frame.name.replace(/ Prime$/, '')) || alias.frame) : alias.frame;
  const abilities = getFrameAbilities(alias.frame);
  let selected = null;
  const number = rest.match(/^([1-4])(?:\s*技能)?(?:\s+|(?=[\u4e00-\u9fff])|$)/);
  if (number) { selected = abilities[Number(number[1]) - 1]; rest = rest.slice(number[0].length).trim(); }
  if (!selected) {
    selected = abilities.find(ability => [ability.zhName, ability.name].filter(Boolean).some(name => normalize(rest).startsWith(normalize(name))));
    if (selected) {
      const name = [selected.zhName, selected.name].filter(Boolean).sort((a, b) => b.length - a.length).find(value => normalize(rest).startsWith(normalize(value)));
      if (name) rest = rest.replace(new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'i'), '').trim();
    }
  }
  return { frame: alias.frame, abilityFrame, ability: selected, question: rest, abilities };
}

async function loadExport(options, fallbackUrl, fallbackCache, label) {
  const cachePath = options.cachePath || fallbackCache;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const maxAgeMs = Number(options.maxAgeMs ?? 6 * 60 * 60 * 1000);
  const readCache = () => JSON.parse(fs.readFileSync(cachePath, 'utf8'));
  if (!options.forceRefresh) {
    try {
      const age = Date.now() - fs.statSync(cachePath).mtimeMs;
      if (age <= maxAgeMs) return readCache();
    } catch (_) {}
  }
  try {
    if (typeof fetchImpl !== 'function') throw new Error('fetch unavailable');
    const response = await fetchImpl(options.url || fallbackUrl, { signal: AbortSignal.timeout(options.timeoutMs || 15000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(cachePath, JSON.stringify(data));
    return data;
  } catch (error) {
    try { return readCache(); }
    catch { throw new Error(`${label} 获取失败且无可用缓存：${error.message}`); }
  }
}
async function loadRecipes(options = {}) {
  if (options.recipes) return options.recipes;
  return loadExport(options, RECIPES_URL, DEFAULT_CACHE, 'ExportRecipes');
}
async function loadMissionRewards(options = {}) {
  if (options.rewards) return options.rewards;
  return loadExport(options, REWARDS_URL, DEFAULT_REWARDS_CACHE, 'ExportRewards');
}
function renderSeriesPartSource(frame, part) {
  const series = OFFICIAL_FRAME_QUEST_SERIES.frames?.[frame.name];
  const relation = series?.parts?.[part];
  if (!relation) return null;
  if (relation.type === 'quest-first-completion-simaris-repurchase') {
    return `首次完成《${localizeQuestName(relation.quest || series.quest)}》获得该蓝图；之后可在中枢 Simaris 处回购`;
  }
  if (relation.type === 'dojo-research' && relation.room === 'Ventkids Bash Lab') {
    return '在氏族道场的通风小子实验室完成研究后复制该部件蓝图';
  }
  return null;
}
function componentSourceText(frame, part, drops) {
  if (frame.override && frame.acquisition?.dropReward) {
    const drop = frame.acquisition.dropReward;
    const missions = (drop.locationIds || []).map(id => entityName(LOCATION_REGISTRY, id)).join('或') || formatMissingAcquisitionField('source');
    const rotation = drop.rotation ? `${drop.rotation}轮 ` : '';
    const dropText = `天王星比邻星域的${missions}，${rotation}${formatChance(drop.chance)}`;
    if (part === 'Blueprint' && frame.acquisition.questReward) {
      const quest = entityName(QUEST_REGISTRY, frame.acquisition.questReward.questId);
      return `首次完成《${quest}》获得；或刷${dropText}`;
    }
    return dropText;
  }
  const override = FRAME_SOURCE_OVERRIDES[frame.name];
  const audited = override?.[part] || override?.all;
  if (audited) return audited;
  const seriesSource = renderSeriesPartSource(frame, part);
  if (seriesSource) return seriesSource;
  if (drops?.length) return formatDropSources(drops);
  // 官方物品数据的 bpCost 表示普通战甲总图可直接在商店用现金购买。
  if (part === 'Blueprint' && Number(frame.bpCost) > 0) return `商店购买（${Number(frame.bpCost)} 现金）`;
  return '官方结构化数据缺少该蓝图的获取来源';
}

function entityName(registry, id) { const entry = registry.get(id); return entry ? (entry.displayName || entry.canonical) : id; }
function renderAdditionalAcquisitionMethods(frame) {
  const acquisition = frame.acquisition || {};
  const lines = [];
  // questReward 与 dropReward 已由蓝图来源行表达，这里只渲染尚未展示的替代获取方式。
  if (acquisition.vendorExchange) {
    const vendor = entityName(NPC_REGISTRY, acquisition.vendorExchange.npcId);
    const location = entityName(LOCATION_REGISTRY, acquisition.vendorExchange.locationId);
    const currencies = (acquisition.vendorExchange.currencyIds || []).map(id => entityName(CURRENCY_REGISTRY, id)).join('或');
    const costs = Object.entries(acquisition.vendorExchange.costs || {}).map(([part, amount]) => `${PART_ZH[part] || part} ${amount}`).join('；');
    lines.push(`在${location}向 ${vendor} 使用${currencies}兑换：${costs}；总计 ${acquisition.vendorExchange.total}`);
  }
  return lines;
}

function acquisitionRuleKey(acquisition) {
  if (!acquisition || acquisition.type !== 'mission-completion') return null;
  return JSON.stringify({ type: acquisition.type, normalAmount: acquisition.normalAmount, steelPathAmount: acquisition.steelPathAmount, bonus: acquisition.bonus });
}
function renderAcquisitionDependencies(frame) {
  const dependencies = FRAME_DEPENDENCIES[frame.name] || [];
  const seen = new Set();
  const renderedRuleKeys = new Set();
  const lines = [];
  for (const reference of dependencies) {
    const entity = reference.currencyId ? CURRENCY_REGISTRY.get(reference.currencyId) : null;
    const dependency = entity?.acquisitionDependency ? { ...entity.acquisitionDependency, ...reference } : reference;
    const key = reference.currencyId || dependency.canonical || dependency.displayName;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const amount = dependency.amount == null ? '' : `（需要 ${dependency.amount}）`;
    const review = dependency.reviewStatus === 'pending' ? '【待人工审核】' : '';
    const structuredDependencyTypes = new Set(['mission-completion-or-container', 'boss-and-spiral-completion']);
    let summary = dependency.acquisitionSummary || (structuredDependencyTypes.has(entity?.acquisitionDependency?.type) ? currencyAcquisitionSummary(entity, ENTITY_REGISTRIES) : null);
    const ruleKey = acquisitionRuleKey(dependency.acquisition);
    if (!summary && dependency.acquisition?.type === 'mission-completion') {
      const mission = entityName(LOCATION_REGISTRY, dependency.acquisition.locationId);
      if (ruleKey && renderedRuleKeys.has(ruleKey)) summary = `完成天王星比邻星域${mission}；数量与额外获取规则同上`;
      else {
        const normal = dependency.acquisition.normalAmount;
        const steel = dependency.acquisition.steelPathAmount;
        summary = `完成天王星比邻星域${mission}：普通难度结算 ${normal.min}-${normal.max} 个，钢铁之路 ${steel.min}-${steel.max} 个；${dependency.acquisition.bonus}`;
      }
    }
    if (ruleKey) renderedRuleKeys.add(ruleKey);
    lines.push(`${dependency.displayName || entity?.displayName || dependency.canonical}${amount}：${summary}${review}`);
  }
  return lines;
}
function listWarframes() {
  const reviewed = FRAME_KNOWLEDGE.map(entry => ({ canonical: entry.subject.canonical, displayName: entry.subject.displayName, officialUniqueName: entry.subject.officialUniqueName, isPrime: Boolean(entry.frameAcquisition.generated?.isPrime) }));
  const reviewedNames = new Set(reviewed.map(frame => frame.canonical));
  return [
    ...reviewed,
    ...EARLY_FRAME_IDENTITIES.filter(frame => !reviewedNames.has(frame.name)).map(frame => ({
      canonical: frame.name,
      displayName: frame.zhName || frame.name,
      officialUniqueName: null,
      isPrime: false,
      catalogStatus: 'pending-official-export'
    }))
  ];
}
function getWarframeKnowledge(query) {
  const frame = resolveWarframe(query);
  return frame ? FRAME_KNOWLEDGE_INDEX.get(frame.name) || null : null;
}
function renderAssassinationRoute(variables, options = {}) {
  const locationId = variables?.locationId || variables?.acquisitionSourceId;
  const locationName = locationId ? entityName(LOCATION_REGISTRY, locationId) : '';
  const enemyName = variables?.enemyId ? entityName(ENEMY_REGISTRY, variables.enemyId) : '';
  const sourceCanonical = Array.isArray(variables?.sourceCanonical)
    ? variables.sourceCanonical[0]
    : variables?.sourceCanonical;
  const nodeName = variables?.nodeName
    || String(sourceCanonical || '').replace(/^.*?\//, '').replace(/\s*\([^)]*\).*$/u, '').replace(/,\s*Rotation.*$/i, '').trim();
  if (!locationName || !nodeName || !enemyName) return null;
  const rendered = applyTemplate(methodTemplate('components', 'frame-assassination'), { locationName, nodeName, enemyName });
  return options.includesBlueprint ? rendered.replace(/^部件：/u, '总图与部件：') : rendered;
}
function renderQuestRoute(variables, itemLabel = '部件', scope = 'components') {
  const npc = entityName(NPC_REGISTRY, variables?.npcId);
  const quest = entityName(QUEST_REGISTRY, variables?.questId);
  if (!npc || !quest) return null;
  const template = scope === 'blueprints'
    ? methodTemplate('blueprints', 'quest', 'repurchaseTemplate')
    : methodTemplate('components', 'frame-quest');
  return applyTemplate(template, { questName: quest, itemLabel, npcName: npc });
}
function renderBountyRoute(variables) {
  const factionName = variables?.factionId ? entityName(FACTION_REGISTRY, variables.factionId) : '';
  const hubTemplate = methodTemplate('components', 'frame-bounty', 'hubTemplate');
  const separator = methodTemplate('components', 'frame-bounty', 'hubSeparator') || '';
  const hubsText = (variables?.hubs || []).map(hub => applyTemplate(hubTemplate, {
    locationName: entityName(LOCATION_REGISTRY, hub.locationId),
    subLocationText: hub.subLocationId ? entityName(LOCATION_REGISTRY, hub.subLocationId) : '',
    npcName: entityName(NPC_REGISTRY, hub.npcId)
  })).filter(Boolean).join(separator);
  if (!hubsText) return null;
  if (!variables.bountyName) return applyTemplate(methodTemplate('components', 'frame-bounty'), { hubsText, factionName });
  const questName = variables.prerequisiteQuestId ? entityName(QUEST_REGISTRY, variables.prerequisiteQuestId) : '';
  const prerequisiteText = questName ? applyTemplate(methodTemplate('components', 'frame-bounty', 'prerequisiteTemplate'), { questName }) : '';
  const lines = [applyTemplate(methodTemplate('components', 'frame-bounty', 'detailedTemplate'), { prerequisiteText, hubsText, bountyName: variables.bountyName })].filter(Boolean);
  const exchange = variables.exchange;
  if (exchange?.npcId && exchange?.currencyId) {
    const currencyName = entityName(CURRENCY_REGISTRY, exchange.currencyId);
    const exchangeLine = applyTemplate(methodTemplate('components', 'frame-bounty', 'exchangeTemplate'), {
      exchangeLocationName: entityName(LOCATION_REGISTRY, exchange.locationId), npcName: entityName(NPC_REGISTRY, exchange.npcId), currencyName,
      componentCost: exchange.componentCost, blueprintCost: exchange.blueprintCost, totalCost: exchange.totalCost, rank: exchange.rank, rankName: exchange.rankName
    });
    if (exchangeLine) lines.push(exchangeLine);
  }
  return lines.join('\n');
}

function renderMissionSource(source) {
  if (source?.type === 'quest-repurchase') return renderQuestRoute(source);
  if (source?.type === 'acquisition-source') {
    const { granumVoidDisplayName } = require('./granum-void');
    const granumVoid = granumVoidDisplayName(source.sourceId);
    if (granumVoid) return granumVoid;
    const entry = LOCATION_REGISTRY.get(source.sourceId);
    return entry && entry.displayName ? entry.displayName : null;
  }
  if (source?.type !== 'mission-node') return null;
  const location = LOCATION_REGISTRY.get(source.locationId);
  const node = LOCATION_REGISTRY.get(source.missionNodeId);
  if (!location || !node) return null;
  const missionType = node.missionTypeId ? entityName(MISSION_TYPE_REGISTRY, node.missionTypeId) : '';
  const missionTypeText = missionType ? `（${missionType}）` : '';
  const rotationText = source.rotation ? ` ${source.rotation} 轮` : '';
  return applyTemplate(methodTemplate('components', 'frame-mixed-missions', 'missionSourceTemplate'), {
    locationName: entityName(LOCATION_REGISTRY, source.locationId),
    missionNodeName: entityName(LOCATION_REGISTRY, source.missionNodeId),
    missionTypeText,
    rotationText
  });
}
function compactMissionSourceGroup(group) {
  if (group?.summary) return `${group.partName || PART_ZH[group.part] || '部件'}：${group.summary}`;
  const sources = group?.sources || [];
  const acquisitionSources = sources.filter(source => source.type === 'acquisition-source');
  if (acquisitionSources.length === sources.length && acquisitionSources.length) {
    const rendered = [...new Set(acquisitionSources.map(renderMissionSource).filter(Boolean))];
    if (rendered.length === 1) {
      const { GRANUM_VOID_OBJECTIVE, resolveGranumVoidTier } = require('./granum-void');
      const objective = acquisitionSources.every(source => resolveGranumVoidTier(source.sourceId)) ? `（${GRANUM_VOID_OBJECTIVE}）` : '';
      return `${group.partName || PART_ZH[group.part] || '部件'}：${rendered[0]}${objective}`;
    }
    if (rendered.every(source => /前哨战虚空风暴$/.test(source))) {
      return `${group.partName || PART_ZH[group.part] || '部件'}：完成${rendered.join('、')}任务（结算概率获得）`;
    }
  }
  const missionNodes = sources.filter(source => source.type === 'mission-node');
  if (missionNodes.length !== sources.length || !missionNodes.length) return null;
  const railjackNodes = missionNodes.map(source => {
    const canonical = LOCATION_REGISTRY.get(source.missionNodeId)?.canonical;
    const node = OFFICIAL_RAILJACK_NODES.nodes.find(candidate => candidate.canonical.toLowerCase() === String(canonical || '').toLowerCase());
    return node ? { source, node } : null;
  });
  if (railjackNodes.every(Boolean)) {
    const regions = [...new Set(railjackNodes.map(item => item.node.regionDisplayName))];
    const grouped = new Map();
    for (const { source, node } of railjackNodes) {
      const chance = normalizeChance(source.chance);
      const key = JSON.stringify([source.rotation || '', chance]);
      if (!grouped.has(key)) grouped.set(key, { rotation: source.rotation || '', chance, names: [] });
      grouped.get(key).names.push(node.displayName);
    }
    const segments = [...grouped.values()].map(item => {
      const reward = item.rotation ? `${item.rotation}轮` : '任务结算';
      const chance = item.chance == null ? '' : ` ${formatChance(item.chance)}`;
      return `${item.names.join('/')} ${reward}${chance}`;
    });
    const region = regions.length === 1 ? `${regions[0]}：` : '';
    return `${group.partName || PART_ZH[group.part] || '部件'}：${region}${segments.join('；')}`;
  }
  const missionTypes = [...new Set(missionNodes.map(source => LOCATION_REGISTRY.get(source.missionNodeId)?.missionTypeId).filter(Boolean))];
  const rotations = [...new Set(missionNodes.map(source => source.rotation).filter(Boolean))];
  if (missionTypes.length !== 1) return null;
  if (missionNodes.every(source => Number.isFinite(source.chance))) {
    const rendered = missionNodes.map(source => {
      const sourceText = renderMissionSource(source);
      const chance = normalizeChance(source.chance);
      return sourceText && chance != null ? `${sourceText} ${formatChance(chance)}` : null;
    }).filter(Boolean);
    if (rendered.length === missionNodes.length) {
      return `${group.partName || PART_ZH[group.part] || '部件'}：${[...new Set(rendered)].join('；')}`;
    }
  }
  if (rotations.length !== 1) return null;
  const rendered = [...new Set(missionNodes.map(renderMissionSource).filter(Boolean))];
  if (rendered.length === missionNodes.length) return `${group.partName || PART_ZH[group.part] || '部件'}：${rendered.join('；')}（按星图任务等级对应奖励池）`;
  const missionType = entityName(MISSION_TYPE_REGISTRY, missionTypes[0]);
  return `${group.partName || PART_ZH[group.part] || '部件'}：${missionType}${rotations[0]}轮（按星图任务等级对应奖励池）`;
}
function renderMissionNodeRoute(variables) {
  if (variables?.sourceGroups?.length) {
    const groups = variables.sourceGroups;
    const pooledParts = ['Neuroptics', 'Chassis', 'Systems'];
    const pooled = pooledParts.every(part => groups.some(group => group.part === part))
      && groups.every(group => group.sources?.length && group.sources.every(source => source.type === 'mission-node' && Number.isFinite(source.chance)))
      && new Set(groups.map(group => JSON.stringify(group.sources.map(({ chance, ...source }) => source)))).size === 1;
    if (pooled) {
      const sources = groups[0].sources;
      const first = sources[0];
      const node = entityName(LOCATION_REGISTRY, first.missionNodeId);
      const missionType = entityName(MISSION_TYPE_REGISTRY, LOCATION_REGISTRY.get(first.missionNodeId)?.missionTypeId);
      const rotations = [...new Set(sources.map(source => source.rotation))];
      const probabilities = rotations.map(rotation => {
        const chance = groups.flatMap(group => group.sources).filter(source => source.rotation === rotation).reduce((sum, source) => sum + normalizeChance(source.chance), 0);
        if (!(chance >= 0 && chance <= 100)) throw new RangeError(`部件奖池 ${rotation}轮聚合概率越界：${chance}`);
        return `${Number(chance.toFixed(4))}%`;
      });
      // 用户口径：部件行只写「行星 + 任务类型 + 轮次 + 轮概率获得」，
      // 不写英文节点名（OestrusINFESTED）也不写具体百分比；概率聚合仍保留做越界校验。
      const nodeEntry = LOCATION_REGISTRY.get(first.missionNodeId);
      const planetId = nodeEntry?.parentId || nodeEntry?.planetId || nodeEntry?.locationId;
      const planetName = planetId ? (entityName(LOCATION_REGISTRY, planetId) || '') : '';
      const locationText = planetName || String(node || '').replace(/([a-z][A-Z].*)$/, '') || node;
      // 任务类型实体名可能带英文族前缀（如「INFESTED 资源回收」），只保留中文部分。
      const missionText = String(missionType || '').replace(/^[A-Za-z][A-Za-z\s._-]*/, '').trim() || String(missionType || '');
      return `部件：${locationText}${missionText}${rotations.join('/')}轮概率获得`;
    }
    const lines = groups.map(group => compactMissionSourceGroup(group));
    if (lines.every(Boolean)) {
      const objectiveLine = componentObjectiveLine(variables);
      if (objectiveLine) lines.push(objectiveLine);
      return lines.join('\n');
    }
  }
  const sources = variables?.sources || (variables?.missionNodeId ? [{ type: 'mission-node', locationId: variables.locationId, missionNodeId: variables.missionNodeId, rotation: variables.rotations?.join('/') || null }] : []);
  const rendered = sources.map(renderMissionSource);
  if (!rendered.length || rendered.some(value => !value)) return null;
  const unique = [...new Set(rendered)];
  const allMissionNodes = sources.every(source => source.type === 'mission-node');
  const separatorName = allMissionNodes ? 'missionSourceSeparator' : 'mixedSourceSeparator';
  const templateName = allMissionNodes ? 'template' : 'mixedSourceTemplate';
  const sourcesText = unique.join(methodTemplate('components', 'frame-mixed-missions', separatorName) || '');
  let line = applyTemplate(methodTemplate('components', 'frame-mixed-missions', templateName), { sourcesText });
  const exchange = variables?.exchange;
  if (exchange?.npcId && exchange?.currencyId) {
    const npc = entityName(NPC_REGISTRY, exchange.npcId);
    const currency = entityName(CURRENCY_REGISTRY, exchange.currencyId);
    const exchangeLine = applyTemplate(methodTemplate('components', 'frame-mixed-missions', 'exchangeTemplate'), {
      npcName: npc, currencyName: currency, componentCost: exchange.componentCost,
      blueprintCost: exchange.blueprintCost, totalCost: exchange.totalCost
    });
    if (exchangeLine) line += `\n${exchangeLine}`;
  }
  return line;
}
function renderSpecificMissionRoute(variables) {
  const location = entityName(LOCATION_REGISTRY, variables?.locationId);
  const node = LOCATION_REGISTRY.get(variables?.missionNodeId);
  if (!location || !node) return null;
  const missionType = node.missionTypeId ? entityName(MISSION_TYPE_REGISTRY, node.missionTypeId) : '';
  const missionTypeText = missionType ? `（${missionType}）` : '';
  const chance = Number(variables.dropChance);
  const dropChanceText = Number.isFinite(chance)
    ? variables.randomComponentDrop
      ? `，随机掉落部件蓝图；头部、机体、系统各 ${chance}%`
      : `，部件蓝图掉率 ${chance}%`
    : '';
  const primary = applyTemplate(methodTemplate('components', 'frame-specific-mission'), {
    locationName: location, missionNodeName: entityName(LOCATION_REGISTRY, variables.missionNodeId), missionTypeText, dropChanceText
  });
  const lines = primary ? [primary] : [];
  const exchange = variables.exchange;
  if (exchange?.npcId && exchange?.currencyId) {
    const npc = entityName(NPC_REGISTRY, exchange.npcId);
    const currency = entityName(CURRENCY_REGISTRY, exchange.currencyId);
    const exchangeLine = applyTemplate(methodTemplate('components', 'frame-specific-mission', 'exchangeTemplate'), {
      npcName: npc, currencyName: currency, componentCost: exchange.componentCost, blueprintCost: exchange.blueprintCost
    });
    if (exchangeLine) {
      const totals = [
        Number.isFinite(Number(exchange.componentSetCost)) ? `三张部件蓝图共 ${Number(exchange.componentSetCost)}` : '',
        Number.isFinite(Number(exchange.fullSetCost)) ? `完整四张蓝图共 ${Number(exchange.fullSetCost)}` : ''
      ].filter(Boolean);
      lines.push([exchangeLine, totals.join('，')].filter(Boolean).join('；'));
    }
  }
  return lines;
}
function requirementLines(routing, options = {}) {
  const lines = renderRequirements(routing?.requirements || routing?.require, ENTITY_REGISTRIES);
  return options.includeExchange === false ? lines.filter(line => !/兑换，需要/.test(line)) : lines;
}
function renderRoutedAcquisition(frameOrName) {
  const frame = typeof frameOrName === 'string' ? resolveWarframe(frameOrName) : frameOrName;
  if (!frame) return null;
  // Prime 的可刷状态必须由实时任务奖励与 Prime 重生数据决定，预编译历史
  // 遗物清单只用于证据，不能直接成为用户文案。
  if (frame.isPrime) return null;
  const route = FRAME_ROUTING.frames.find(item => item.canonical === frame.name);
  const knowledge = FRAME_KNOWLEDGE_INDEX.get(frame.name);
  if (!route || !knowledge) return null;
  if (knowledge.frameAcquisition?.manual?.acquisitionText) {
    const lines = String(knowledge.frameAcquisition.manual.acquisitionText).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    return lines.length ? { route, lines, blueprintLine: null, componentLine: lines[0], source: 'manual-override' } : null;
  }
  const routing = knowledge.frameAcquisition?.manual?.routingOverride || knowledge.frameAcquisition?.generated?.routing;
  if (!routing) return null;
  const circuitTemplate = getNormalCircuitWarframe(frame)
    ? NORMAL_CIRCUIT_ACQUISITION_TEMPLATE
    : null;
  const finalize = result => {
    if (!result || !circuitTemplate || result.lines.some(line => String(line).includes(circuitTemplate))) return result;
    return { ...result, lines: [circuitTemplate, ...result.lines] };
  };
  if (routing.methods?.some(method => method.scope === 'component-access')) {
    const { structuredMethods } = require('./acquisition-core');
    const { renderAcquisition } = require('./acquisition-protocol');
    const lines = String(renderAcquisition(structuredMethods(routing.methods, ENTITY_REGISTRIES), { registries: ENTITY_REGISTRIES, showProbabilities: false }) || '').split('\n').filter(Boolean);
    return finalize(lines.length ? { route, lines, blueprintLine: lines.find(line => /^总图：/.test(line)) || null, componentLine: null, source: 'category-method' } : null);
  }
  if (route.componentCategory === 'frame-specific-mission') {
    const variables = routing.componentVariables || {};
    const unifiedRotationText = Array.isArray(variables.unifiedRotations) && variables.unifiedRotations.length
      ? `${variables.missionDisplayName} ${variables.unifiedRotations.map(item => item.rotation).join('、')}轮（${variables.unifiedRotations.map(item => `${item.rotation}轮 ${item.chancePercent}%`).join('，')}）`
      : null;
    const structured = variables.exchange || variables.dropChance
      ? renderSpecificMissionRoute(variables)
      : unifiedRotationText ? [unifiedRotationText] : (variables.sourceGroups || variables.sources) ? [renderMissionNodeRoute(variables)].filter(Boolean) : null;
    if (structured?.length) {
      const blueprintCategory = routing.blueprintCategory ?? route.blueprintCategory;
      const blueprint = blueprintCategory === 'market'
        ? applyTemplate(METHOD_TEMPLATES.blueprints.market, { ...(routing.blueprintVariables || {}), bpCost: Number(routing.blueprintVariables?.bpCost ?? frame.bpCost).toLocaleString('zh-CN') })
        : blueprintCategory ? applyTemplate(METHOD_TEMPLATES.blueprints[blueprintCategory], routing.blueprintVariables || {}) : null;
      const lines = [blueprint, ...structured, ...requirementLines(routing, { includeExchange: !variables.exchange })].filter(Boolean);
      return finalize({
        route,
        lines,
        blueprintLine: blueprint || null,
        componentLine: structured[0] || null,
        source: 'category-method'
      });
    }
    const text = knowledge.frameAcquisition?.manual?.acquisitionText;
    const blueprint = route.blueprintCategory ? applyTemplate(METHOD_TEMPLATES.blueprints[route.blueprintCategory], routing.blueprintVariables || {}) : null;
    const lines = [blueprint, ...String(text || '').split('\n').filter(Boolean), ...requirementLines(routing)].filter(Boolean);
    return finalize(lines.length ? { route, lines, source: text ? 'frame-json' : 'category-method' } : null);
  }
  const lines = [];
  if (route.blueprintCategory) {
    const blueprintLine = routing.blueprintVariables?.sourceText
      || (route.blueprintCategory === 'quest' && routing.blueprintVariables?.questId
      ? applyTemplate(methodTemplate('blueprints', 'quest'), { questName: entityName(QUEST_REGISTRY, routing.blueprintVariables.questId) })
      : ['mixed-missions', 'specific-mission'].includes(route.blueprintCategory) && routing.blueprintVariables?.type === 'mission-node'
        ? applyTemplate(methodTemplate('blueprints', route.blueprintCategory), { sourceText: renderMissionSource(routing.blueprintVariables) })
        : applyTemplate(METHOD_TEMPLATES.blueprints[route.blueprintCategory], { ...(routing.blueprintVariables || {}), bpCost: Number(routing.blueprintVariables?.bpCost ?? frame.bpCost).toLocaleString('zh-CN') }));
    if (blueprintLine) lines.push(blueprintLine);
    else {
      const fallback = componentSourceText(frame, 'Blueprint', getComponentDrops(frame)?.find(item => item.part === 'Blueprint')?.drops || []);
      if (fallback && !/缺少/.test(fallback)) lines.push(`总图：${fallback}`);
    }
  }
  const componentLine = routing.componentVariables?.sourceText
    || (route.componentCategory === 'frame-dojo' && (routing.requirements || routing.require)?.type === 'currency'
    ? null
    : route.componentCategory === 'frame-vendor' && routing.componentVariables?.enemyName
    ? applyTemplate(methodTemplate('components', 'frame-vendor', 'componentDropTemplate'), routing.componentVariables)
    : route.componentCategory === 'frame-vendor' && (routing.requirements || routing.require)?.type === 'standing'
      ? null
    : route.componentCategory === 'frame-bounty'
    ? renderBountyRoute(routing.componentVariables || {})
      : route.componentCategory === 'frame-quest'
        ? renderQuestRoute(routing.componentVariables || {})
        : route.componentCategory === 'frame-assassination'
          ? renderAssassinationRoute(routing.componentVariables || {}, { includesBlueprint: !route.blueprintCategory && routing.blueprintSource === 'official-component-drop' })
          : route.componentCategory === 'frame-mixed-missions' && (routing.componentVariables?.sourceGroups || routing.componentVariables?.sources || routing.componentVariables?.missionNodeId)
            ? renderMissionNodeRoute(routing.componentVariables || {})
            : applyTemplate(METHOD_TEMPLATES.components[route.componentCategory], routing.componentVariables || {}));
  if (componentLine) lines.push(componentLine);
  else if (!((route.componentCategory === 'frame-vendor' && (routing.requirements || routing.require)?.type === 'standing') || (route.componentCategory === 'frame-dojo' && (routing.requirements || routing.require)?.type === 'currency'))) {
    const fallback = groupedPartSourceLines(getComponentDrops(frame).filter(item => item.part !== 'Blueprint').map(item => ({ part: item.part, text: componentSourceText(frame, item.part, item.drops) })));
    lines.push(...fallback);
  }
  lines.push(...requirementLines(routing, { includeExchange: !routing.componentVariables?.exchange }));
  return finalize(lines.length ? {
    route,
    lines,
    blueprintLine: route.blueprintCategory ? lines[0] || null : null,
    componentLine: componentLine || null,
    source: 'category-method'
  } : null);
}

function getNormalCircuitWarframe(query) {
  const frame = typeof query === 'string' ? resolveWarframe(query) : query;
  if (!frame || frame.isPrime || !NORMAL_CIRCUIT_FRAME_NAMES.has(frame.name)) return null;
  const weekIndex = NORMAL_CIRCUIT_ROTATION.findIndex(week => week.includes(frame.name));
  return {
    canonical: frame.name,
    displayName: frame.zhName || frame.name,
    week: weekIndex + 1,
    difficulty: NORMAL_CIRCUIT_FACT.difficulty,
    fullSet: true,
    rewardTiers: { ...NORMAL_CIRCUIT_FACT.rewardTiers },
    sourceFactId: NORMAL_CIRCUIT_FACT.id
  };
}
function listNormalCircuitWarframes() {
  return NORMAL_CIRCUIT_ROTATION.flatMap((week, weekIndex) => week.map(canonical => ({ ...getNormalCircuitWarframe(canonical), week: weekIndex + 1 })));
}
function getWarframeMaintenanceReport() {
  const official = OFFICIAL_FRAMES.frames || [];
  const covered = new Set(FRAME_KNOWLEDGE.map(entry => entry.subject.officialUniqueName));
  return { officialCount: official.length, publicCount: FRAME_KNOWLEDGE.length, excluded: official.filter(frame => !covered.has(frame.uniqueName)).map(frame => ({ name: frame.name, officialUniqueName: frame.uniqueName })), pendingDependencies: FRAME_KNOWLEDGE.flatMap(entry => (manualOf(entry).dependencies || []).filter(item => item.reviewStatus === 'pending').map(item => ({ frame: entry.subject.canonical, dependency: item.canonical }))) };
}

function groupedPartSourceLines(partSources) {
  const groups = new Map();
  for (const { part, text } of partSources) {
    if (!groups.has(text)) groups.set(text, []);
    groups.get(text).push(part);
  }
  return [...groups].map(([text, parts]) => {
    const partSet = new Set(parts);
    let label;
    if (parts.length === PARTS.length) label = '全套';
    else if (parts.length === 3 && ['Neuroptics', 'Chassis', 'Systems'].every(part => partSet.has(part))) label = '部件';
    else label = parts.map(part => PART_ZH[part]).join('、');
    return `${label}：${text}`;
  });
}

function renderAcquisition(data) {
  const frame = data.frame || data;
  const drops = data.drops || getComponentDrops(frame);
  const prime = data.prime || null;
  const lines = [];
  if (prime?.status) lines.push(`当前状态：${prime.status}`);
  // Prime Legends 永久出库：不再走遗物轮换，逐个部件列历史遗物会误导，直接给取得方式。
  if (prime?.status === '永久出库') {
    // 只列「这个战甲自己的、且在佩里塔节点表里的」遗物；历史遗物与整表都不显示。
    lines.push(...describePermanentLines(frame?.name || frame?.canonical || ''));
    return lines.join('\n');
  }
  const partSources = PARTS.map(part => {
    let text;
    if (prime) {
      const relics = prime.status === '当前出库'
        ? (prime.byPart?.[part] || [])
        : (prime.allByPart?.[part] || prime.byPart?.[part] || []);
      const relicsText = relics.map(relic => `${localizeRelicName(relic.name)}（${relicRewardTier(relic)}）`).join('；');
      text = relics.length
        ? applyTemplate(methodTemplate('components', 'frame-prime-relic'), { relicsText })
        : methodTemplate('components', 'frame-prime-relic', 'noRelicTemplate');
    } else {
      const entries = drops.find(entry => entry.part === part)?.drops || [];
      text = componentSourceText(frame, part, entries);
    }
    return { part, text };
  });
  lines.push(...groupedPartSourceLines(partSources));
  // Prime 查询只回答当前可刷遗物，不附加制造材料、历史遗物或其他状态噪音。
  if (prime) return lines.join('\n');
  if (frame.override) { const additional = renderAdditionalAcquisitionMethods(frame); lines.push(...additional.map(text => `兑换：${text}`)); }
  if (FRAME_ACQUISITION_NOTES[frame.name]) lines.push(`说明：${FRAME_ACQUISITION_NOTES[frame.name]}`);
  const dependencyLines = renderAcquisitionDependencies(frame);
  if (dependencyLines.length) lines.push('兑换道具怎么刷：', ...dependencyLines);
  const materials = data.materials || frame.materials;
  lines.push('材料统计：');
  if (!materials?.available && !materials?.resources) lines.push(materials?.reason || formatMissingAcquisitionField('materials'));
  else {
    const entries = [...(materials.resources || []), ...(materials.manufacturedParts || []), materials.credits].filter(Boolean);
    for (const item of entries) lines.push(`x${item.count} ${item.name}`);
  }
  return lines.join('\n');
}

module.exports = {
  RECIPES_URL, REWARDS_URL, PARTS, FRAME_SOURCE_OVERRIDES, FRAME_ACQUISITION_NOTES, QUEST_SOURCE_ZH, CALIBAN_PRIME, SIRIUS_ORION, AUDITED_ABILITY_MECHANICS, resolveWarframe, resolveWarframeMention, getFrameAbilities, resolveWarframeAbilityQuery, resolveWarframeAbilityQueries,
  getComponentDrops, frameComponentIdentity, indexRecipes, auditedFrameRecipes, recipeProtocolAsExport, aggregateMaterials, getCraftingRecipes, normalizeChance, formatChance,
  normalizeRelicPath, normalizeVarziaManifest, activeRelicPaths, getPrimeRelics, loadRecipes, loadMissionRewards, renderAcquisition, renderAcquisitionDependencies, acquisitionRuleKey, renderAdditionalAcquisitionMethods, groupedPartSourceLines, componentSourceText, renderSeriesPartSource, translateLocation, localizeQuestName, formatDropSource, formatDropSources, localizeRelicName, relicRewardTier,
  listWarframes, getWarframeKnowledge, NORMAL_CIRCUIT_ROTATION, NORMAL_CIRCUIT_ACQUISITION_TEMPLATE, componentObjectiveLine, getNormalCircuitWarframe, listNormalCircuitWarframes, renderAssassinationRoute, renderQuestRoute, renderBountyRoute, renderMissionSource, compactMissionSourceGroup, renderMissionNodeRoute, renderSpecificMissionRoute, renderRoutedAcquisition, getWarframeMaintenanceReport
};
