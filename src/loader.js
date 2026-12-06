'use strict';
const { applyDucatOverrides } = require('./ducat-values');

const fs = require('fs');
const path = require('path');
const { normalizeAliasFacts } = require('./alias-facts');

function readJson(file) {
  return applyDucatOverrides(JSON.parse(fs.readFileSync(file, 'utf8')));
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}

function readJsonDirectory(dir, acceptObject = false, visited = new Set()) {
  if (!fs.existsSync(dir)) return [];
  const realDirectory = fs.realpathSync(dir);
  if (visited.has(realDirectory)) return [];
  visited.add(realDirectory);
  return fs.readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap(entry => {
      const target = path.join(dir, entry.name);
      if (entry.isDirectory() || entry.isSymbolicLink() && fs.statSync(target).isDirectory()) return readJsonDirectory(target, acceptObject, visited);
      if (!entry.isFile() || !entry.name.endsWith('.json')) return [];
      const value = readJson(target);
      if (Array.isArray(value)) return value;
      return acceptObject && value && typeof value === 'object' ? [value] : [];
    });
}

function readEntryDirectory(dir) {
  return readJsonDirectory(dir);
}

function readObjectDirectory(dir) {
  return readJsonDirectory(dir, true);
}

function readCategoryDirectory(dir) {
  return readObjectDirectory(dir).filter(entry => typeof entry.id === 'string');
}

function loadData(root = path.join(__dirname, '..'), options = {}) {
  const approvedOnly = options.approvedOnly !== false;
  const keep = entry => !approvedOnly || entry.reviewStatus === 'approved';
  const knowledgeDirectory = path.join(root, 'knowledge');
  // 知识目录同时包含历史数组文件和 supplemental 单对象文件。运行时必须接受
  // 两种格式；否则目录审计能看到单对象，真实查询却会静默漏载。
  const facts = readObjectDirectory(path.join(knowledgeDirectory, 'facts')).filter(entry => entry.kind === 'fact').filter(keep);
  const generatedGameplayDirectory = path.join(root, 'knowledge', 'gameplay-generated');
  const generatedGameplay = options.includeGeneratedGameplay === true
    ? readObjectDirectory(generatedGameplayDirectory)
    : [];
  const knowledge = [
    ...readObjectDirectory(knowledgeDirectory).filter(entry => entry.layer !== 'generated'),
    ...generatedGameplay
  ].filter(entry => entry.kind === 'knowledge').filter(keep).map(entry => {
    try { return require('./mod-effect-template').hydrateModEntry(entry, { root }); }
    catch (error) {
      if (entry.subject?.category !== 'mod') throw error;
      // 身份索引仍须可用；该 Mod 的文案只在实际查询时重新读取并返回具体错误。
      return { ...entry, modContentError: {code:error.code || 'WF_MOD_DATA_INVALID',field:error.modField || null,message:error.message} };
    }
  });
  const categoriesDirectory = path.join(knowledgeDirectory, 'categories');
  const categories = readCategoryDirectory(categoriesDirectory);
  const officialPath = path.join(categoriesDirectory, 'official.json');
  const officialCatalog = fs.existsSync(officialPath) ? deepFreeze(require('./mod-content').hydrateModCatalog(readJson(officialPath), root)) : null;
  const officialItemsPath = path.join(knowledgeDirectory, 'generated', 'official-items.json');
  const officialItemsSupplementPath = path.join(knowledgeDirectory, 'supplemental', 'official-items.json');
  const officialItemsBase = fs.existsSync(officialItemsPath) ? readJson(officialItemsPath) : null;
  const officialItemsSupplement = fs.existsSync(officialItemsSupplementPath) ? readJson(officialItemsSupplementPath) : [];
  const fishSupplementPath = path.join(knowledgeDirectory, 'supplemental', 'fish-items.json');
  const fishSupplement = fs.existsSync(fishSupplementPath) ? readJson(fishSupplementPath) : [];
  const conservationSupplementPath = path.join(knowledgeDirectory, 'supplemental', 'conservation-items.json');
  const conservationSupplement = fs.existsSync(conservationSupplementPath) ? readJson(conservationSupplementPath).map(item => ({
    ...item,
    ecologyInfo: item.ecologyInfo ? {
      ...item.ecologyInfo,
      lure: item.ecologyInfo.lure ? { ...item.ecologyInfo.lure, displayName: '回声诱饵（追踪捕获）' } : null
    } : null
  })) : [];
  const supplementsByIdentity = new Map([...officialItemsSupplement, ...fishSupplement, ...conservationSupplement].map(item => [item.uniqueName, item]));
  const officialItems = officialItemsBase ? deepFreeze({
    ...officialItemsBase,
    items: [...new Map((officialItemsBase.items || []).map(item => [item.uniqueName, supplementsByIdentity.get(item.uniqueName) || item])).values(), ...[...supplementsByIdentity.values()].filter(item => !(officialItemsBase.items || []).some(base => base.uniqueName === item.uniqueName))],
    counts: { ...(officialItemsBase.counts || {}), supplemental: officialItemsSupplement.length, fishSupplemental: fishSupplement.length, conservationSupplemental: conservationSupplement.length }
  }) : null;
  const officialWeaponsPath = path.join(knowledgeDirectory, 'generated', 'official-weapons.json');
  const officialWeaponsBase = fs.existsSync(officialWeaponsPath) ? readJson(officialWeaponsPath) : null;
  // 与 official-items 一致：官方导出（DE ExportWeapons）会滞后于新内容发布。
  // 武器目录是身份解析（resolvePrimeVariantIntent / 家族归并）的唯一来源，
  // 缺少补丁通道时新发布的 Prime 武器会永久解析不了。这里合并已复核的补充身份，
  // 同 uniqueName 以补充条目为准；generated 文件本身保持官方导出的原样。
  const officialWeaponsSupplementPath = path.join(knowledgeDirectory, 'supplemental', 'official-weapons.json');
  const officialWeaponsSupplementRaw = fs.existsSync(officialWeaponsSupplementPath) ? readJson(officialWeaponsSupplementPath) : [];
  const officialWeaponsSupplement = Array.isArray(officialWeaponsSupplementRaw)
    ? officialWeaponsSupplementRaw
    : (Array.isArray(officialWeaponsSupplementRaw.weapons) ? officialWeaponsSupplementRaw.weapons : []);
  const weaponSupplementsByUniqueName = new Map(officialWeaponsSupplement
    .filter(weapon => weapon && weapon.uniqueName && weapon.canonical)
    .map(weapon => [weapon.uniqueName, weapon]));
  const officialWeapons = officialWeaponsBase ? deepFreeze({
    ...officialWeaponsBase,
    weapons: [
      ...new Map((officialWeaponsBase.weapons || []).map(weapon => [weapon.uniqueName, weaponSupplementsByUniqueName.get(weapon.uniqueName) || weapon])).values(),
      ...[...weaponSupplementsByUniqueName.values()].filter(weapon => !(officialWeaponsBase.weapons || []).some(base => base.uniqueName === weapon.uniqueName))
    ],
    counts: { ...(officialWeaponsBase.counts || {}), supplemental: weaponSupplementsByUniqueName.size }
  }) : (weaponSupplementsByUniqueName.size ? deepFreeze({
    schemaVersion: 1,
    counts: { included: weaponSupplementsByUniqueName.size, excluded: 0, reviewRequired: weaponSupplementsByUniqueName.size, languageOnly: 0, supplemental: weaponSupplementsByUniqueName.size },
    weapons: [...weaponSupplementsByUniqueName.values()],
    languageOnlyWeapons: [],
    excludedWeapons: []
  }) : null);
  const exaltedWeaponIntentsPath = path.join(knowledgeDirectory, 'supplemental', 'exalted-weapon-intents.json');
  const exaltedWeaponIntents = fs.existsSync(exaltedWeaponIntentsPath) ? deepFreeze(readJson(exaltedWeaponIntentsPath)) : { schemaVersion: 1, families: [] };
  const rivenMarketWeaponsPath = path.join(knowledgeDirectory, 'supplemental', 'riven-market-weapons.json');
  const rivenMarketWeapons = fs.existsSync(rivenMarketWeaponsPath) ? deepFreeze(readJson(rivenMarketWeaponsPath)) : { schemaVersion: 1, entries: [] };
  const officialAbilitiesPath = path.join(knowledgeDirectory, 'generated', 'official-abilities.json');
  const officialAbilities = fs.existsSync(officialAbilitiesPath) ? deepFreeze(readJson(officialAbilitiesPath)) : { schemaVersion: 1, abilities: [] };
  const modRelationsPath = path.join(root, 'generated', 'mod-relations.json');
  const modRelations = fs.existsSync(modRelationsPath) ? deepFreeze(readJson(modRelationsPath)) : { schemaVersion: 1, syndicateWeaponAugments: [], nightwaveTargetMods: [] };
  const ecologyRelationsPath = path.join(root, 'generated', 'ecology-relations.json');
  const ecologyRelations = fs.existsSync(ecologyRelationsPath) ? deepFreeze(readJson(ecologyRelationsPath)) : { schemaVersion: 1, relations: [] };
  const elementModSlangPath = path.join(root, 'generated', 'element-mod-slang.json');
  const elementModSlang = fs.existsSync(elementModSlangPath) ? deepFreeze(readJson(elementModSlangPath)) : { schemaVersion: 1, automatic: [], manual: [], audit: [] };
  const officialItemSourcesPath = path.join(root, 'generated', 'official-item-sources.json');
  const officialItemSources = fs.existsSync(officialItemSourcesPath) ? deepFreeze(readJson(officialItemSourcesPath)) : null;
  const aliasesPath = path.join(knowledgeDirectory, 'facts', 'aliases.json');
  const aliases = require('./slang-alias-store').loadAliasFacts({ coreRoot: root, contentRoot: options.contentRoot });
  const acquisitionVariantFamiliesPath = path.join(knowledgeDirectory, 'families', 'acquisition-variants.json');
  const acquisitionVariantFamilies = fs.existsSync(acquisitionVariantFamiliesPath) ? deepFreeze(readJson(acquisitionVariantFamiliesPath)) : { schemaVersion: 1, families: [] };
  const frameDirectory = path.join(knowledgeDirectory, 'acquisition', 'warframe');
  const frameCategoriesPath = path.join(frameDirectory, 'categories.json');
  const frameCategories = fs.existsSync(frameCategoriesPath) ? deepFreeze(readJson(frameCategoriesPath)) : null;
  const frameMethods = deepFreeze(readObjectDirectory(path.join(frameDirectory, 'method')).filter(item => item.kind === 'frame-acquisition-method'));
  const modMethods = deepFreeze(readObjectDirectory(path.join(knowledgeDirectory, 'acquisition', 'mod', 'method')).filter(item => item.kind === 'mod-acquisition-method'));
  const arcaneDirectory = path.join(knowledgeDirectory, 'acquisition', 'arcane');
  const arcaneCatalogPath = path.join(arcaneDirectory, 'catalog.json');
  const arcaneCatalog = fs.existsSync(arcaneCatalogPath) ? deepFreeze(readJson(arcaneCatalogPath)) : null;
  const arcaneMetadataPath = path.join(root, 'generated', 'arcane-market-metadata.json');
  const arcaneMetadataCatalog = fs.existsSync(arcaneMetadataPath)
    ? deepFreeze(readJson(arcaneMetadataPath))
    : { schemaVersion: 1, entries: [] };
  const arcaneMetadata = new Map((arcaneMetadataCatalog.entries || []).map(entry => [String(entry.canonical || '').toLowerCase(), entry]));
  const arcaneMethods = deepFreeze(readObjectDirectory(path.join(arcaneDirectory, 'method')).filter(item => item.kind === 'arcane-acquisition-method'));
  const arcanes = deepFreeze(readObjectDirectory(arcaneDirectory).filter(item => item.kind === 'knowledge' && item.subject?.category === 'arcane').filter(keep));
  const weaponDirectory = path.join(knowledgeDirectory, 'acquisition', 'weapons');
  const weaponCategoriesPath = path.join(weaponDirectory, 'categories.json');
  const weaponCatalog = fs.existsSync(weaponCategoriesPath) ? deepFreeze(readJson(weaponCategoriesPath)) : null;
  const weapons = deepFreeze(readObjectDirectory(weaponDirectory).filter(item => item.kind === 'knowledge' && item.subject?.category === 'weapon'));
  const consumableDirectory = path.join(knowledgeDirectory, 'acquisition', 'consumables');
  const consumableCategoriesPath = path.join(consumableDirectory, 'categories.json');
  const consumableCatalog = fs.existsSync(consumableCategoriesPath) ? deepFreeze(readJson(consumableCategoriesPath)) : null;
  const consumables = deepFreeze(readObjectDirectory(consumableDirectory).filter(item => item.kind === 'knowledge' && item.subject?.category === 'consumable'));
  const { loadEntityRegistries } = require('./entities');
  const registries = loadEntityRegistries(root);
  return { facts, knowledge, categories, officialCatalog, officialItems, officialWeapons, exaltedWeaponIntents, rivenMarketWeapons, officialAbilities, modRelations, ecologyRelations, elementModSlang, officialItemSources, aliases, acquisitionVariantFamilies, frameCategories, frameMethods, modMethods, arcaneCatalog, arcaneMetadataCatalog, arcaneMetadata, arcaneMethods, arcanes, weaponCatalog, weapons, consumableCatalog, consumables, ...registries };
}

module.exports = { loadData, readJson, deepFreeze, readEntryDirectory, readObjectDirectory, readCategoryDirectory };
