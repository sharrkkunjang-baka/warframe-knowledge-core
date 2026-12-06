'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const ITEMS_ROOT = path.dirname(require.resolve('warframe-items'));
const DATA_ROOT = path.join(ITEMS_ROOT, 'data', 'json');
const ARCANE_ROOT = path.join(ROOT, 'knowledge', 'acquisition', 'arcane');
const CATALOG_PATH = path.join(ARCANE_ROOT, 'catalog.json');
const I18N = require(path.join(DATA_ROOT, 'i18n.json'));
const PACKAGE = require(path.join(ITEMS_ROOT, 'package.json'));
const SUPPLEMENTS_PATH = path.join(ROOT, 'generated', 'official-arcane-supplements.json');
const WIKI_EVIDENCE_PATH = path.join(ROOT, 'generated', 'acquisition-wiki-evidence.json');
const LANGUAGE_CACHE = path.join(ROOT, '.cache', 'official-localization');
const { sourceId, displaySource } = require('../src/arcane-source');
const { normalizeArcaneEffectLine, ARCANE_REVIVE_LINE } = require('../src/arcane-effect-text');
const { appendAscensionArcaneVestigialExchange, collapseAscensionSisterDropVariants } = require('../src/ascension-arcane-acquisition');
const { renderGameText } = require('../src/game-text');
const { finalizeArcaneContent } = require('../src/arcane-content');
const { appendDescendiaArcaneRewards } = require('../src/descendia-arcane-acquisition');
const WARFRAME_ITEMS_DROP_LOCATION_FIXES = Object.freeze({
  'H-09 Apex': '1999 Exterminate Cache'
});
const ARCANE_SOURCE_OVERRIDES = Object.freeze({
  '/Lotus/Upgrades/CosmeticEnhancers/Utility/NoCostCastChanceOnCast': [
    { type: 'mission-reward', locationId: 'planet.mars', missionNodeId: 'mission-node.tyana-pass', missionTypeId: 'mission-type.defense', rotation: 'C', probability: 0.057, chancePercent: 5.7, quantity: 1, sourceCanonical: 'Mars/Tyana Pass (Defense), Rotation C' },
    { type: 'vendor-or-syndicate-exchange', sourceEntityId: sourceId('Otak at Necralisk'), sourceCanonical: 'Otak at Necralisk', sourceDisplayName: displaySource('Otak at Necralisk'), quantity: 1, availability: 'guaranteed-when-requirements-met', requirements: { type: 'currency', usage: 'exchange', npcId: 'npc.otak', locationId: 'hub.necralisk', currency: [{ currencyId: 'currency.belric-crystal-fragment', amount: 60 }, { currencyId: 'currency.rania-crystal-fragment', amount: 60 }], isBuffUseless: true } }
  ],
  '/Lotus/Upgrades/CosmeticEnhancers/Utility/GolemArcaneRadialEnergyOnEnergyPickup': [
    { type: 'mission-reward', locationId: 'region.veil-proxima', locationDisplayName: '面纱比邻星域', missionTypeId: 'mission-type.orphix', missionTypeDisplayName: '奥影', rotation: 'C', probability: 0.0141, chancePercent: 1.41, quantity: 1, sourceCanonical: 'Veil Proxima Orphix, Rotation C' },
    { type: 'enemy-drop', sourceEntityId: sourceId('Eidolon Hydrolyst (Capture)'), sourceCanonical: 'Eidolon Hydrolyst (Capture)', probability: 0.05, chancePercent: 5, quantity: 1 }
  ]
});
const CATEGORIES = Object.freeze(['warframe', 'primary', 'bow', 'shotgun', 'secondary', 'melee', 'operator', 'amp', 'kitgun', 'zaw', 'tektolyst', 'legacy']);
const PROTECTED_DIRECTORIES = Object.freeze(['method']);
const TYPE_CATEGORY = Object.freeze({
  'Warframe Arcane': 'warframe', Arcane: 'warframe', 'Primary Arcane': 'primary', 'Bow Arcane': 'bow',
  'Shotgun Arcane': 'shotgun', 'Secondary Arcane': 'secondary', 'Melee Arcane': 'melee',
  'Operator Arcane': 'operator', 'Amp Arcane': 'amp', 'Kitgun Arcane': 'kitgun', 'Zaw Arcane': 'zaw'
});
const CATEGORY_EQUIPMENT = Object.freeze({
  warframe: 'Warframe', primary: 'Primary', bow: 'Bow', shotgun: 'Shotgun', secondary: 'Secondary',
  melee: 'Melee', operator: 'Operator', amp: 'Amp', kitgun: 'Kitgun', zaw: 'Zaw', tektolyst: 'Tektolyst Artifacts', legacy: 'Legacy/Unknown'
});

function serialize(value) { return `${JSON.stringify(value, null, 2)}\n`; }
function normalize(value) { return String(value || '').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, ''); }
function loadLanguages() {
  return {
    en: JSON.parse(fs.readFileSync(path.join(LANGUAGE_CACHE, 'languages.en.json'), 'utf8')),
    zh: JSON.parse(fs.readFileSync(path.join(LANGUAGE_CACHE, 'languages.zh.json'), 'utf8'))
  };
}
function templateValues(englishTemplate, englishEffect) {
  const clean = value => String(value || '').replace(/<[^>]+>/g, '').replace(/\r?\n/g, ' ').replace(/\bseconds?\b/gi, 's').replace(/invisiblity/gi, 'invisibility').replace(/(?<=\d),(?=\d)/g, '').replace(/(?<=\d)\s+s\b/gi, 's').replace(/\s+/g, ' ').replace(/\s+([.,:;])/g, '$1').replace(/[.]$/, '').trim();
  const parts = clean(englishTemplate).split(/(\|[A-Z0-9_]+\|)/gi);
  const names = parts.filter(part => /^\|[A-Z0-9_]+\|$/i.test(part)).map(part => part.slice(1, -1));
  if (!names.length) return {};
  const pattern = parts.map((part, index) => {
    if (/^\|[A-Z0-9_]+\|$/i.test(part)) return part.toUpperCase() === '|CONDITION|' ? '(.+?)' : '([-+]?\\d+(?:\\.\\d+)?)';
    let literal = part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    if (index === parts.length - 1) literal = literal.replace(/\\\.\s*$/, '\\.?').replace(/\\s\+$/, '\\s*');
    return literal;
  }).join('');
  const relaxedPattern = pattern.replace(/\\s\+s(?=[^a-z]|$)/gi, '\\s*s').replace(/\\\.$/g, '\\.?');
  let match = clean(englishEffect).match(new RegExp(relaxedPattern, 'i'));
  if (!match && englishTemplate.includes('|DURATION|s')) match = clean(englishEffect).match(new RegExp(relaxedPattern.replace(/\\s\+s\\?\.?/gi, 's'), 'i'));
  if (match) return Object.fromEntries(names.map((name, index) => [name, match[index + 1].replace(/^\+/, '')]));
  // 只有当模板全部为数值占位符，且证据中的数值数量恰好一致时才允许顺序回填。
  // 这覆盖 "12 seconds" 与 "|DURATION|s" 等纯格式差异，同时避免近战·同化
  // 那种触发条件还含额外数值时误配。
  const numbers = clean(englishEffect).match(/[-+]?\d+(?:\.\d+)?/g) || [];
  if (names.every(name => name !== 'CONDITION') && numbers.length === names.length) return Object.fromEntries(names.map((name, index) => [name, numbers[index].replace(/^\+/, '')]));
  return null;
}
function substituteOfficialTemplate(zhTemplate, englishTemplate, englishEffect) {
  const values = templateValues(englishTemplate, englishEffect);
  if (!values) return null;
  let output = String(zhTemplate || '');
  for (const [name, value] of Object.entries(values)) {
    const localizedValue = name === 'CONDITION' && /^On Operator and Tauron Strike Kill$/i.test(value) ? '指挥官或 Tauron 打击击杀时' : value;
    output = output.replaceAll(`|${name}|`, localizedValue);
  }
  return /\|[A-Z0-9_]+\|/i.test(output) ? null : renderGameText(output).trim();
}
const REVIEWED_DESCRIPTION_ZH = (() => {
  try {
    const file = path.join(ROOT, 'knowledge', 'facts', 'arcane-description-zh.json');
    return JSON.parse(fs.readFileSync(file, 'utf8'))?.entries || {};
  } catch (_) { return {}; }
})();
function reviewedDescriptionZh(uniqueName) {
  const entry = REVIEWED_DESCRIPTION_ZH[String(uniqueName || '')];
  const text = String(entry?.description || '').trim();
  return text || null;
}
function officialSupplementStats(item, languages) {
  const nameKey = item.languageKey || Object.entries(languages.en).find(([key, value]) => /Name$/i.test(key) && normalize(value) === normalize(item.canonical))?.[0];
  if (!nameKey) return null;
  const base = nameKey.replace(/Name$/i, '');
  const descKey = Object.keys(languages.en).find(key => key === `${base}Desc`) || (item.canonical === 'Melee Careen' ? '/Lotus/Language/Arcanes/FreezeEnemiesOnRollDesc' : null);
  const zhTemplate = descKey ? languages.zh[descKey] : null;
  const enTemplate = descKey ? languages.en[descKey] : null;
  let primary = zhTemplate && enTemplate ? substituteOfficialTemplate(zhTemplate, enTemplate, item.maxRankEffectCanonical) : null;
  // 官方简中模板缺失时用人工复核表；绝不退回英文原文（英文效果只在两者都没有时作为最后手段）。
  const reviewed = primary ? null : reviewedDescriptionZh(item.officialUniqueName || item.uniqueName);
  if (reviewed) primary = reviewed;
  if (!primary) return null;
  const extras = [];
  const extraTemplates = [
    ['/Lotus/Language/Upgrades/OperatorUltimateInitialChargeDesc', /([+-]?\d+(?:\.\d+)?)% Tauron Strike Initial Charge/i],
    ['/Lotus/Language/Upgrades/AmpAmmoEfficiency', /([+-]?\d+(?:\.\d+)?)% Amp Ammo Efficiency/i],
    ['/Lotus/Language/Upgrades/OperatorUltimateChargeRateDesc', /([+-]?\d+(?:\.\d+)?)% Tauron Strike Charge Rate/i]
  ];
  for (const [key, pattern] of extraTemplates) {
    const match = String(item.maxRankEffectCanonical || '').match(pattern);
    if (match && languages.zh[key]) extras.push(renderGameText(String(languages.zh[key]).replace('|val|', match[1])).trim());
  }
  return { levelStats: Array.from({ length: item.maxRank + 1 }, (_, rank) => ({ stats: rank === item.maxRank ? [primary, ...extras] : [] })), languageKey: descKey };
}
function slug(value) { return String(value).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'arcane'; }
function hashName(uniqueName) { return crypto.createHash('sha256').update(uniqueName).digest('hex').slice(0, 8); }
function fileName(item) { return `${slug(item.name)}-${hashName(item.uniqueName)}.json`; }
function isBasePlaceholder(item) { return item.name === 'Arcane' || Boolean(item.excludeFromCodex); }
function hasOfficialSource(item) { return Boolean(item.drops?.length || item.components?.length); }
function categoryFor(item) { return hasOfficialSource(item) ? (TYPE_CATEGORY[item.type] || 'legacy') : 'legacy'; }
function isExchangeLocation(location) { return /(?:The Holdfasts|Ostron|Operational Supply|The Quills|Vox Solaris|Solaris United)(?:\s*\(|,)/i.test(location); }

const STANDING_EXCHANGES = Object.freeze({
  'The Holdfasts': { npcId: 'npc.cavalero', locationId: 'hub.zariman', ranks: { Fallen: 1, Watcher: 2, Guardian: 3, Seraph: 4, Angel: 5 } },
  Ostron: { npcId: 'npc.hok', locationId: 'hub.cetus', ranks: { Kin: 5 } },
  'Operational Supply': { npcId: 'npc.nakak', locationId: 'hub.cetus', ranks: { Defender: 2 } },
  'The Quills': { npcId: 'npc.onkko', locationId: 'hub.cetus', ranks: { Mote: 0, Observer: 1, Adherent: 2, Instrument: 3, Architect: 4 } },
  'Vox Solaris': { npcId: 'npc.little-duck', locationId: 'hub.fortuna', ranks: { Agent: 2, Hand: 3, Instrument: 4, Shadow: 5 } },
  'Solaris United': { npcId: 'npc.rude-zuud', locationId: 'hub.fortuna', ranks: { 'Old Mate': 5 } }
});
const STANDING_RANK_LANGUAGE_KEYS = Object.freeze({
  'The Holdfasts': { Fallen: '/Lotus/Language/Syndicates/ZarimanTitle1', Watcher: '/Lotus/Language/Syndicates/ZarimanTitle2', Guardian: '/Lotus/Language/Syndicates/ZarimanTitle3', Seraph: '/Lotus/Language/Syndicates/ZarimanTitle4', Angel: '/Lotus/Language/Syndicates/ZarimanTitle5' },
  Ostron: { Kin: '/Lotus/Language/Syndicates/CetusTitle5' },
  'Operational Supply': { Defender: '/Lotus/Language/Syndicates/EventSyndicateTitle2' },
  'The Quills': { Mote: '/Lotus/Language/Syndicates/QuillsTitle1', Observer: '/Lotus/Language/Syndicates/QuillsTitle2', Adherent: '/Lotus/Language/Syndicates/QuillsTitle3', Instrument: '/Lotus/Language/Syndicates/QuillsTitle4', Architect: '/Lotus/Language/Syndicates/QuillsTitle5' },
  'Vox Solaris': { Agent: '/Lotus/Language/Syndicates/VoxSolTitle2', Hand: '/Lotus/Language/Syndicates/VoxSolTitle3', Instrument: '/Lotus/Language/Syndicates/VoxSolTitle4', Shadow: '/Lotus/Language/Syndicates/VoxSolTitle5' },
  'Solaris United': { 'Old Mate': '/Lotus/Language/Syndicates/SolarisTitle5' }
});
function officialRankName(syndicate, rankName, languages = loadLanguages()) {
  const languageKey = STANDING_RANK_LANGUAGE_KEYS[syndicate]?.[rankName]
  const displayName = languageKey ? String(languages.zh[languageKey] || '').trim() : ''
  if (!displayName) throw new Error(`${syndicate}/${rankName}: 官方声望等级缺少简中语言值`)
  return displayName
}
function exchangeRequirements(location, languages = loadLanguages()) {
  const match = String(location || '').match(/^(.+?)(?:\s*\([^)]+\))?,\s*(.+)$/);
  if (!match) return { type: 'none' };
  const definition = STANDING_EXCHANGES[match[1]];
  const rank = definition?.ranks?.[match[2]];
  return definition && rank != null ? { type: 'standing', npcId: definition.npcId, locationId: definition.locationId, rank, rankName: officialRankName(match[1], match[2], languages) } : { type: 'none' };
}
function supplementRequirements(sourceCanonical) {
  let match = String(sourceCanonical || '').match(/^Hunhow at Pontis Tower \((\d+) Emerald Talent \+ (\d+) Crimson Talent\)$/);
  if (match) return { type: 'currency', usage: 'exchange', npcId: 'npc.hunhow', locationId: 'hub.pontis-tower', currency: [{ currencyId: 'currency.emerald-talent', amount: Number(match[1]) }, { currencyId: 'currency.crimson-talent', amount: Number(match[2]) }], isBuffUseless: true };
  match = String(sourceCanonical || '').match(/^Roathe at La Cathédrale \((\d+) Maphica\)$/);
  if (match) return { type: 'currency', usage: 'exchange', npcId: 'npc.roathe', locationId: 'hub.sanctum-anatomica', currency: [{ currencyId: 'currency.maphica', amount: Number(match[1]) }], isBuffUseless: true };
  if (/^Marie rotating shop/.test(String(sourceCanonical || ''))) return { type: 'item', npcId: 'npc.marie', locationId: 'hub.sanctum-anatomica', itemGroupId: 'resource-group.perita', amountStatus: 'random' };
  return { type: 'none' };
}

const WIKI_NPC_STANDING_LOCATION = Object.freeze({
  'Rude Zuud': 'Solaris United (Rude Zuud), Old Mate',
  Hok: 'Ostron, Kin',
  Onkko: 'The Quills, Architect',
  Nakak: 'Operational Supply, Defender'
});
const WIKI_ACQUISITION_SOURCES = Object.freeze({
  yonta: Object.freeze({
    exchangePattern: /Purchaseable from Archimedean Yonta(?: in the Zariman)?\s+for\s+(\d+)\s+Lua Thrax Plasm/i
  }),
  nightcap: Object.freeze({
    exchangePattern: /Purchaseable from Nightcap in Fortuna(?: at Rank 3:[^,]+)?\s*,?\s*for\s+(\d+)\s+Fergolyte/i,
    bountyPattern: /Possible reward from Deepmines Bounties from Nightcap/i
  }),
  acrithis: Object.freeze({
    exchangePattern: /May be sold by Acrithis for\s+(\d+)\s+Pathos Clamp/i
  })
});

const WIKI_HEX_RANKS = Object.freeze({
  Leftovers: { rank: 0, languageKey: '/Lotus/Language/1999/HexSyndTitle1' },
  'Fresh Slice': { rank: 2, languageKey: '/Lotus/Language/1999/HexSyndTitle2' },
  '2-for-1': { rank: 3, languageKey: '/Lotus/Language/1999/HexSyndTitle3' },
  '2-For-1': { rank: 3, languageKey: '/Lotus/Language/1999/HexSyndTitle3' },
  'Hot & Fresh': { rank: 4, languageKey: '/Lotus/Language/1999/HexSyndTitle4' },
  'Pizza Party': { rank: 5, languageKey: '/Lotus/Language/1999/HexSyndTitle5' }
});
const WIKI_CAVIA_RANKS = Object.freeze({
  Assistant: { rank: 1, languageKey: '/Lotus/Language/EntratiLab/EntratiGeneral/EntratiLabSyndTitle1' },
  Researcher: { rank: 2, languageKey: '/Lotus/Language/EntratiLab/EntratiGeneral/EntratiLabSyndTitle2' },
  Colleague: { rank: 3, languageKey: '/Lotus/Language/EntratiLab/EntratiGeneral/EntratiLabSyndTitle3' },
  Scholar: { rank: 4, languageKey: '/Lotus/Language/EntratiLab/EntratiGeneral/EntratiLabSyndTitle4' },
  Illuminate: { rank: 5, languageKey: '/Lotus/Language/EntratiLab/EntratiGeneral/EntratiLabSyndTitle5' }
});

function wikiLocalizedRankName(languageKey, languages = loadLanguages()) {
  const displayName = languageKey ? String(languages.zh[languageKey] || '').trim() : '';
  if (!displayName) throw new Error(`Wiki 声望等级缺少官方简中：${languageKey}`);
  return displayName;
}

function wikiStandingVendorMethod({ sourceEntityId, sourceCanonical, requirements, provenanceBase, excerpt }) {
  return {
    type: 'vendor-or-syndicate-exchange',
    sourceEntityId,
    sourceCanonical,
    availability: 'guaranteed-when-requirements-met',
    quantity: 1,
    requirements,
    reviewStatus: 'approved',
    provenance: {
      source: 'current-wiki-acquisition-prose',
      section: provenanceBase.section || 'Acquisition',
      excerpt: excerpt.slice(0, 500),
      standingAmountEvidence: 'current-wiki-acquisition-prose',
      note: '上游 warframe-items 缺失 drops 时，由 Wiki Acquisition 段落补全声望兑换路径。'
    }
  };
}

function parseWikiStandingVendorFromExcerpt(excerpt, evidence, languages = loadLanguages()) {
  const text = String(excerpt || '');
  const provenanceBase = evidence?.provenance || {};
  const amountFrom = value => Number(String(value || '').replace(/,/g, ''));

  let match = text.match(/\b(?:can be bought|purchased|purchase(?:d)?)\s+from\s+Eleanor of The Hex\s+for\s+([\d,]+)\s+Standing(?:\s+[\d,]+)?\s+at\s+Rank\s+(\d+)\s*[-:]\s*([A-Za-z0-9 &-]+)/i);
  if (match) {
    const amount = amountFrom(match[1]);
    const rankCanonical = match[3].trim();
    const hexRank = WIKI_HEX_RANKS[rankCanonical];
    if (!hexRank || !Number.isFinite(amount)) return null;
    return wikiStandingVendorMethod({
      sourceEntityId: 'npc.eleanor',
      sourceCanonical: `Eleanor of The Hex, ${rankCanonical}`,
      requirements: {
        type: 'standing',
        npcId: 'npc.eleanor',
        locationId: 'planet.ho-llvania',
        rank: hexRank.rank,
        rankName: wikiLocalizedRankName(hexRank.languageKey, languages),
        amount
      },
      provenanceBase,
      excerpt: text
    });
  }

  match = text.match(/\b(?:can be bought|purchased|purchase(?:d)?)\s+from\s+Bird 3(?:\s+of\s+Cavia)?\s+for\s+([\d,]+)\s+Standing(?:\s+[\d,]+)?(?:\s*,?\s*requiring\s+Rank\s+(\d+)\s*-\s*([A-Za-z ]+?))(?:\s*\.|,|$)/i);
  if (match) {
    const amount = amountFrom(match[1]);
    const rankCanonical = match[3].trim();
    const rankDef = WIKI_CAVIA_RANKS[rankCanonical];
    if (!rankDef || !Number.isFinite(amount)) return null;
    return wikiStandingVendorMethod({
      sourceEntityId: 'npc.bird-3',
      sourceCanonical: `Bird 3, ${rankCanonical}`,
      requirements: {
        type: 'standing',
        npcId: 'npc.bird-3',
        locationId: 'hub.sanctum-anatomica',
        rank: rankDef.rank,
        rankName: wikiLocalizedRankName(rankDef.languageKey, languages),
        amount
      },
      provenanceBase,
      excerpt: text
    });
  }

  match = text.match(/\b(?:can be bought|purchased|purchase(?:d)?)\s+from\s+(The Quills|Vox Solaris|Solaris United|The Holdfasts|Ostron|Operational Supply)\s+for\s+([\d,]+)\s+Standing(?:\s+[\d,]+|\s+per\s+arcane)?\s+upon reaching the rank of\s+([A-Za-z ]+?)(?:\s+with\s+(Solaris United|The Holdfasts|Ostron|Vox Solaris|The Quills|Operational Supply))?[.\s,]/i);
  if (match) {
    const syndicate = match[4] || match[1];
    const amount = amountFrom(match[2]);
    const rankCanonical = match[3].trim();
    const location = `${syndicate}, ${rankCanonical}`;
    if (!isExchangeLocation(location) || !Number.isFinite(amount)) return null;
    const requirements = { ...exchangeRequirements(location, languages), amount };
    if (requirements.type !== 'standing') return null;
    return wikiStandingVendorMethod({
      sourceEntityId: sourceId(location),
      sourceCanonical: location,
      requirements,
      provenanceBase,
      excerpt: text
    });
  }

  match = text.match(/\b(?:can be bought|purchased|purchase(?:d)?)\s+from\s+(.+?)\s+for\s+([\d,]+)\s+Standing/i);
  if (!match) return null;
  const npcRaw = match[1].trim();
  const amount = amountFrom(match[2]);
  if (!Number.isFinite(amount)) return null;
  let location = WIKI_NPC_STANDING_LOCATION[npcRaw] || null;
  if (!location) {
    const withSyndicate = text.match(/\bwith\s+(Solaris United|The Holdfasts|Ostron|Vox Solaris|The Quills|Operational Supply)\b/i);
    const rankMatch = text.match(/\b(?:rank of|reaching the rank of|upon reaching(?:\s+the rank of)?)\s+([A-Za-z ]+?)(?:\s+with|\s+in|[.,]|$)/i);
    if (withSyndicate && rankMatch) {
      const syndicate = withSyndicate[1];
      const rank = rankMatch[1].trim();
      location = STANDING_EXCHANGES[syndicate]?.ranks?.[rank]
        ? `${syndicate} (${npcRaw}), ${rank}`
        : `${syndicate}, ${rank}`;
    }
  }
  if (!location || !isExchangeLocation(location)) return null;
  const requirements = { ...exchangeRequirements(location, languages), amount };
  if (requirements.type !== 'standing') return null;
  return wikiStandingVendorMethod({
    sourceEntityId: sourceId(location),
    sourceCanonical: location,
    requirements,
    provenanceBase,
    excerpt: text
  });
}

let wikiEvidenceReportCache = null;
function loadWikiEvidenceReport() {
  if (wikiEvidenceReportCache) return wikiEvidenceReportCache;
  if (!fs.existsSync(WIKI_EVIDENCE_PATH)) return { entries: [] };
  wikiEvidenceReportCache = JSON.parse(fs.readFileSync(WIKI_EVIDENCE_PATH, 'utf8'));
  return wikiEvidenceReportCache;
}
function wikiEvidenceForPrevious(previous) {
  const fromEntry = previous?.arcaneAcquisition?.generated?.wiki?.evidence || [];
  if (fromEntry.length) return fromEntry;
  const canonical = previous?.subject?.canonical || previous?.title;
  if (!canonical) return [];
  const reportEntry = (loadWikiEvidenceReport().entries || []).find(entry => entry.canonical === canonical);
  const excerpt = reportEntry?.evidence?.excerpt || reportEntry?.evidence?.sections?.[0]?.text || '';
  if (!excerpt) return [];
  return [{ type: 'acquisition-prose', provenance: { section: 'Acquisition', excerpt } }];
}
function parseWikiStandingVendorExchange(previous, languages = loadLanguages()) {
  for (const evidence of wikiEvidenceForPrevious(previous)) {
    const method = parseWikiStandingVendorFromExcerpt(evidence.provenance?.excerpt || '', evidence, languages);
    if (method) return method;
  }
  return null;
}

function standingAmountFromWiki(method, previous) {
  if (method?.requirements?.type !== 'standing') return null
  const syndicate = String(method.sourceCanonical || '').split(',')[0].replace(/\s*\([^)]+\)\s*$/, '').trim()
  const rankCanonical = String(method.sourceCanonical || '').split(',')[1]?.trim()
  for (const evidence of previous?.arcaneAcquisition?.generated?.wiki?.evidence || []) {
    const excerpt = String(evidence.provenance?.excerpt || '')
    const amount = excerpt.match(/for\s+([\d,]+)\s+Standing/i)
    if (!amount || !new RegExp(`\\b${syndicate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(excerpt)) continue
    if (rankCanonical && !new RegExp(`\\b${rankCanonical.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(excerpt)) continue
    return Number(amount[1].replace(/,/g, ''))
  }
  return null
}

function wikiAcquisitionExcerpts(previous) {
  const output = []
  const visit = value => {
    if (!value || typeof value !== 'object') return
    for (const [key, child] of Object.entries(value)) {
      if (key === 'excerpt') output.push(String(child))
      else visit(child)
    }
  }
  visit(previous?.arcaneAcquisition?.generated?.wiki)
  if (fs.existsSync(WIKI_EVIDENCE_PATH) && previous?.subject?.canonical) {
    const capturedEntry = loadWikiEvidenceReport().entries?.find(item => item.canonical === previous.subject.canonical)
    visit(capturedEntry?.wiki)
    visit(capturedEntry?.evidence)
  }
  return [...new Set(output.filter(Boolean))]
}

function wikiProvenance(previous, excerpt) {
  const wiki = previous?.arcaneAcquisition?.generated?.wiki || {}
  return {
    source: 'wiki.warframe.com',
    url: wiki.url || null,
    revisionId: wiki.revisionId || null,
    excerpt
  }
}

function appendCurrentWikiVendorMethods(methods, previous) {
  const excerpts = wikiAcquisitionExcerpts(previous)
  const yontaExchange = excerpts.find(text => WIKI_ACQUISITION_SOURCES.yonta.exchangePattern.test(text))
  const nightcapExchange = excerpts.find(text => WIKI_ACQUISITION_SOURCES.nightcap.exchangePattern.test(text))
  const deepminesBounty = excerpts.find(text => WIKI_ACQUISITION_SOURCES.nightcap.bountyPattern.test(text))
  const acrithisExchange = excerpts.find(text => WIKI_ACQUISITION_SOURCES.acrithis.exchangePattern.test(text))
  const additions = []
  for (const excerpt of excerpts) {
    const match = excerpt.match(/purchased from Otak for ([\d,]+) Belric Crystal Fragment and Rania Crystal Fragment each/i)
    if (!match) continue
    const amount = Number(match[1].replace(/,/g, ''))
    if (!(amount > 0)) continue
    additions.push({
      type: 'vendor-or-syndicate-exchange', sourceEntityId: 'npc.otak', sourceCanonical: 'Otak at Necralisk', quantity: 1,
      availability: 'guaranteed-when-requirements-met',
      requirements: { type: 'currency', usage: 'exchange', npcId: 'npc.otak', locationId: 'hub.necralisk', currency: [{ currencyId: 'currency.belric-crystal-fragment', amount }, { currencyId: 'currency.rania-crystal-fragment', amount }], isBuffUseless: true },
      reviewStatus: 'approved', provenance: wikiProvenance(previous, excerpt)
    })
  }
  if (yontaExchange) {
    const amount = Number(yontaExchange.match(WIKI_ACQUISITION_SOURCES.yonta.exchangePattern)?.[1])
    if (amount) additions.push({
      type: 'vendor-or-syndicate-exchange', sourceEntityId: 'acquisition-source.archimedean-yonta', sourceCanonical: 'Archimedean Yonta', quantity: 1,
      availability: 'guaranteed-when-requirements-met', requirements: { type: 'currency', usage: 'exchange', locationId: 'hub.zariman', currency: [{ currencyId: 'currency.lua-thrax-plasm', amount }], isBuffUseless: true },
      reviewStatus: 'approved', provenance: wikiProvenance(previous, yontaExchange)
    })
  }
  if (nightcapExchange) {
    const amount = Number(nightcapExchange.match(WIKI_ACQUISITION_SOURCES.nightcap.exchangePattern)?.[1])
    if (amount) additions.push({
      type: 'vendor-or-syndicate-exchange', sourceEntityId: 'npc.nightcap', sourceCanonical: 'Nightcap in Fortuna', quantity: 1,
      availability: 'guaranteed-when-requirements-met', requirements: { type: 'currency', usage: 'exchange', npcId: 'npc.nightcap', locationId: 'hub.fortuna', currency: [{ currencyId: 'currency.fergolyte', amount }], isBuffUseless: true },
      reviewStatus: 'approved', provenance: wikiProvenance(previous, nightcapExchange)
    })
  }
  if (deepminesBounty) additions.push({
    type: 'reward-or-drop', sourceCanonical: 'Deepmines Bounties from Nightcap', sourceDisplayName: '深矿赏金结算奖励', sourceKind: 'mission-reward',
    locationId: 'hub.fortuna-airlock', missionTypeId: 'mission-type.bounty', quantity: 1, probability: null, availability: 'random-reward', requirements: { type: 'none' },
    reviewStatus: 'approved', provenance: wikiProvenance(previous, deepminesBounty)
  })
  if (acrithisExchange) {
    const amount = Number(acrithisExchange.match(WIKI_ACQUISITION_SOURCES.acrithis.exchangePattern)?.[1])
    if (amount) additions.push({
      type: 'vendor-or-syndicate-exchange', sourceEntityId: 'npc.acrithis', sourceCanonical: 'Acrithis daily rotation', quantity: 1,
      availability: 'daily-rotation', requirements: { type: 'currency', usage: 'exchange', npcId: 'npc.acrithis', locationId: 'hub.dormizone', currency: [{ currencyId: 'currency.pathos-clamp', amount }], isBuffUseless: true },
      reviewStatus: 'approved', provenance: wikiProvenance(previous, acrithisExchange)
    })
    additions.push(
      { type: 'circuit-reward', locationId: 'landscape.duviri', missionTypeId: 'mission-type.the-circuit', sourceCanonical: 'Steel Path Circuit weekly progress rewards', sourceDisplayName: '钢铁之路无尽回廊每周进度奖励', quantity: 1, probability: null, availability: 'weekly-rotation', prerequisite: 'steel-path', requirements: { type: 'none' }, reviewStatus: 'approved', provenance: wikiProvenance(previous, acrithisExchange) },
      { type: 'reward-or-drop', locationId: 'landscape.duviri', missionTypeId: 'mission-type.free-roam', sourceCanonical: 'Optional Undercroft Portals in Duviri on Steel Path', sourceDisplayName: '钢铁之路双衍王境地下密室传送门奖励', quantity: 1, probability: null, availability: 'random-reward', prerequisite: 'steel-path', requirements: { type: 'none' }, reviewStatus: 'approved', provenance: wikiProvenance(previous, acrithisExchange) }
    )
  }
  const identities = new Set(methods.map(method => JSON.stringify([method.type, method.sourceEntityId || '', method.sourceCanonical || ''])))
  return [...methods, ...additions.filter(method => {
    const key = JSON.stringify([method.type, method.sourceEntityId || '', method.sourceCanonical || ''])
    if (identities.has(key)) return false
    identities.add(key)
    return true
  })]
}

function structuredAcquisition(item, languages = loadLanguages(), previous = null) {
  if (ARCANE_SOURCE_OVERRIDES[item.uniqueName]) return ARCANE_SOURCE_OVERRIDES[item.uniqueName].map(method => ({ ...method, provenance: { source: 'de-official-drop-tables', officialUniqueName: item.uniqueName, note: '官方掉落表与任务类型结构覆盖上游第三方 location 字符串。' } }));
  const methods = [];
  for (const drop of item.drops || []) {
    const location = WARFRAME_ITEMS_DROP_LOCATION_FIXES[String(drop.location || '').trim()] || String(drop.location || '').trim();
    if (!location) continue;
    if (Number(drop.chance) === 1 && isExchangeLocation(location)) {
      methods.push({
        type: 'vendor-or-syndicate-exchange', sourceEntityId: sourceId(location), sourceCanonical: location, availability: 'guaranteed-when-requirements-met',
        quantity: 1, rarity: drop.rarity || null, requirements: exchangeRequirements(location, languages),
        provenance: { source: 'warframe-items', input: 'Arcanes.json', officialUniqueName: item.uniqueName, rawChance: 1,
          note: '上游 chance=1 表示满足声望/商店条件后可确定兑换，不是 100% 随机掉落。' }
      });
    } else {
      const probability = Number.isFinite(Number(drop.chance)) ? Number(drop.chance) : null;
      methods.push({
        type: 'reward-or-drop', sourceEntityId: sourceId(location), sourceCanonical: location, probability, chancePercent: probability === null ? null : probability * 100,
        quantity: 1, rarity: drop.rarity || null,
        provenance: { source: 'warframe-items', input: 'Arcanes.json', officialUniqueName: item.uniqueName }
      });
    }
  }
  if (item.components?.length) methods.push({
    type: 'crafting', outputQuantity: Number(item.buildQuantity || 1), credits: Number(item.buildPrice || 0),
    buildTimeSeconds: Number(item.buildTime || 0), ingredients: item.components.map(component => ({
      officialUniqueName: component.uniqueName || null, canonical: component.name || null, quantity: Number(component.itemCount || 0)
    })), provenance: { source: 'warframe-items', input: 'Arcanes.json', officialUniqueName: item.uniqueName }
  });
  if (!methods.some(method => method.type === 'vendor-or-syndicate-exchange' || method.type === 'vendor-exchange')) {
    const wikiVendor = parseWikiStandingVendorExchange(previous, languages)
    if (wikiVendor) methods.unshift(wikiVendor)
  }
  const enriched = methods.map(method => {
    if (method.type === 'vendor-or-syndicate-exchange' && method.requirements?.type === 'standing') {
      const amount = standingAmountFromWiki(method, previous) ?? method.requirements.amount
      if (Number.isFinite(amount)) {
        return {
          ...method,
          requirements: { ...method.requirements, amount },
          reviewStatus: 'approved',
          provenance: {
            ...method.provenance,
            standingAmountEvidence: method.provenance?.standingAmountEvidence || 'current-wiki-acquisition-prose'
          }
        }
      }
      return { ...method, reviewStatus: 'review-required' }
    }
    return method
  });
  return collapseAscensionSisterDropVariants(appendCurrentWikiVendorMethods(appendAscensionArcaneVestigialExchange(enriched), previous));
}

function existingEntries() {
  const byUniqueName = new Map();
  if (!fs.existsSync(ARCANE_ROOT)) return byUniqueName;
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const target = path.join(dir, entry.name);
      if (entry.isDirectory() && !PROTECTED_DIRECTORIES.includes(entry.name)) walk(target);
      else if (entry.isFile() && entry.name.endsWith('.json') && target !== CATALOG_PATH) {
        const value = JSON.parse(fs.readFileSync(target, 'utf8'));
        if (value.subject?.officialUniqueName) byUniqueName.set(value.subject.officialUniqueName, value);
      }
    }
  };
  walk(ARCANE_ROOT);
  return byUniqueName;
}

function buildSupplementEntry(item, previous, languages = loadLanguages()) {
  let methods = (item.methods || []).map(method => ({ ...method, sourceEntityId: sourceId(method.sourceCanonical), sourceDisplayName: displaySource(method.sourceCanonical), requirements: method.requirements || supplementRequirements(method.sourceCanonical), provenance: { source: 'official-wiki-supplement', pageTitle: item.source.wiki.pageTitle, revisionId: item.source.wiki.revisionId, patchNotesUrl: item.source.patchNotesUrl } }))
  methods = appendDescendiaArcaneRewards(methods, item.canonical)
  const manualPrevious = previous?.arcaneAcquisition?.manual || {}
  const manual = { aliases: Array.isArray(manualPrevious.aliases) ? manualPrevious.aliases : [], methods: Array.isArray(manualPrevious.methods) ? manualPrevious.methods : [], methodRefs: Array.isArray(manualPrevious.methodRefs) ? manualPrevious.methodRefs : [], notes: Array.isArray(manualPrevious.notes) ? manualPrevious.notes : [], overrides: manualPrevious.overrides && typeof manualPrevious.overrides === 'object' ? manualPrevious.overrides : {}, reviewStatus: manualPrevious.reviewStatus || 'draft', reviewedBy: Array.isArray(manualPrevious.reviewedBy) ? manualPrevious.reviewedBy : [] }
  const officialStats = officialSupplementStats(item, languages)
  const levelStats = officialStats?.levelStats || Array.from({ length: item.maxRank + 1 }, (_, rank) => ({ stats: rank === item.maxRank ? [item.maxRankEffectCanonical] : [] }))
  const displayName = item.displayName || item.canonical
  const generated = { identity: { officialUniqueName: item.officialUniqueName, canonical: item.canonical, displayName, localizationStatus: item.localizationStatus }, classification: { category: item.category, arcaneType: item.arcaneType, equipmentClass: item.equipmentClass }, stats: { rarity: item.rarity, maxRank: item.maxRank, levelStats, localizationStatus: officialStats ? 'official-zh' : 'official-zh-unavailable', ...(officialStats?.languageKey ? { languageKey: officialStats.languageKey } : {}) }, acquisition: { status: methods.length ? 'structured' : 'review-required', methods }, tradable: true, sourceFile: 'official-arcane-supplements.json', ...(previous?.arcaneAcquisition?.generated?.wiki ? { wiki: previous.arcaneAcquisition.generated.wiki } : {}) }
  return finalizeArcaneContent({ id: `knowledge.acquisition.arcane.${hashName(item.officialUniqueName)}`, kind: 'knowledge', module: 'acquisition', title: displayName, subject: { canonical: item.canonical, displayName, category: 'arcane', officialUniqueName: item.officialUniqueName }, officialUniqueName: item.officialUniqueName, arcaneType: item.arcaneType, equipmentClass: item.equipmentClass, rarity: item.rarity, maxRank: item.maxRank, levelStats, tradable: true, prerequisites: [], methodRefs: [], arcaneAcquisition: { generated, manual }, acquisitionStatus: methods.length ? 'complete' : 'partial', summary: `${item.canonical} 的官方 Wiki 补充身份；官方简中名称和效果暂未进入 Public Export。`, sources: [{ url: `https://wiki.warframe.com/w/${item.canonical.replace(/ /g,'_')}`, label: 'Official Warframe Wiki' }, ...(item.source.patchNotesUrl ? [{ url: item.source.patchNotesUrl, label: 'Warframe official patch notes' }] : [])], gameVersion: `Wiki revision ${item.source.wiki.revisionId}`, updatedAt: previous?.updatedAt || new Date().toISOString().slice(0,10), reviewStatus: 'approved', reviewedBy: Array.isArray(previous?.reviewedBy) ? previous.reviewedBy : [], tags: ['acquisition','arcane',item.category,'official-wiki-supplement'], generator: { name: 'sync-arcanes', version: 2 } }, previous);
}

function buildEntry(item, previous, languages = loadLanguages()) {
  const localized = I18N[item.uniqueName]?.zh || {};
  const category = categoryFor(item);
  const methods = appendDescendiaArcaneRewards(structuredAcquisition(item, languages, previous), item.name);
  const status = category === 'legacy' ? 'review-required' : methods.length ? 'structured' : 'review-required';
  const manualPrevious = previous?.arcaneAcquisition?.manual || {};
  const manual = {
    aliases: Array.isArray(manualPrevious.aliases) ? manualPrevious.aliases : [],
    methods: Array.isArray(manualPrevious.methods) ? manualPrevious.methods : [],
    methodRefs: Array.isArray(manualPrevious.methodRefs) ? manualPrevious.methodRefs : (Array.isArray(previous?.methodRefs) ? previous.methodRefs : []),
    notes: Array.isArray(manualPrevious.notes) ? manualPrevious.notes : [],
    overrides: manualPrevious.overrides && typeof manualPrevious.overrides === 'object' ? manualPrevious.overrides : {},
    reviewStatus: manualPrevious.reviewStatus || 'draft', reviewedBy: Array.isArray(manualPrevious.reviewedBy) ? manualPrevious.reviewedBy : []
  };
  const requirements = { type: 'none' };
  const generated = {
    identity: { officialUniqueName: item.uniqueName, canonical: item.name, displayName: localized.name || item.name,
      localizationStatus: localized.name && localized.name !== item.name ? 'official-zh' : 'fallback-en' },
    classification: { category, arcaneType: item.type, equipmentClass: CATEGORY_EQUIPMENT[category] },
    stats: { rarity: item.rarity || null, maxRank: Math.max(0, (item.levelStats?.length || 1) - 1), levelStats: (localized.levelStats || item.levelStats || []).map(level => ({ ...level, stats: (level.stats || []).flatMap(stat => { const normalized = normalizeArcaneEffectLine(stat, { languages }); if (normalized) return normalized.split(/\n/).map(part => part.trim()).filter(part => part && !ARCANE_REVIVE_LINE.test(part)); const fallback = renderGameText(stat); return fallback && !ARCANE_REVIVE_LINE.test(fallback) ? [fallback] : [] }) })), localizationStatus: localized.levelStats ? 'official-zh' : 'fallback-en' },
    acquisition: { status, methods, requirements }, tradable: Boolean(item.tradable), sourceFile: 'Arcanes.json',
    ...(previous?.arcaneAcquisition?.generated?.wiki ? { wiki: previous.arcaneAcquisition.generated.wiki } : {})
  };
  return finalizeArcaneContent({
    id: `knowledge.acquisition.arcane.${hashName(item.uniqueName)}`, kind: 'knowledge', module: 'acquisition',
    title: localized.name || item.name,
    subject: { canonical: item.name, displayName: localized.name || item.name, category: 'arcane', officialUniqueName: item.uniqueName },
    officialUniqueName: item.uniqueName, arcaneType: item.type, equipmentClass: CATEGORY_EQUIPMENT[category], rarity: item.rarity || null,
    maxRank: generated.stats.maxRank, levelStats: generated.stats.levelStats, tradable: Boolean(item.tradable), prerequisites: [], methodRefs: [],
    arcaneAcquisition: { generated, manual }, acquisitionStatus: status === 'structured' ? 'complete' : 'partial',
    summary: `${localized.name || item.name}的官方赋能身份与结构化获取来源。`,
    sources: [{ url: 'https://github.com/WFCD/warframe-items', label: 'warframe-items / Warframe Public Export' }],
    gameVersion: `warframe-items@${PACKAGE.version}`, updatedAt: previous?.updatedAt || new Date().toISOString().slice(0, 10),
    reviewStatus: previous?.reviewStatus || 'draft', reviewedBy: Array.isArray(previous?.reviewedBy) ? previous.reviewedBy : [],
    tags: ['acquisition', 'arcane', category, 'official-generated'], generator: { name: 'sync-arcanes', version: 1 }
  }, previous);
}

function buildPlan(generatedAt = new Date().toISOString()) {
  const raw = require(path.join(DATA_ROOT, 'Arcanes.json'));
  const previous = existingEntries();
  const placeholders = raw.filter(isBasePlaceholder);
  const real = raw.filter(item => !isBasePlaceholder(item));
  const supplements = fs.existsSync(SUPPLEMENTS_PATH) ? JSON.parse(fs.readFileSync(SUPPLEMENTS_PATH, 'utf8')).entries || [] : [];
  const languages = loadLanguages();
  const entries = [...real.map(item => buildEntry(item, previous.get(item.uniqueName), languages)), ...supplements.map(item => buildSupplementEntry(item, previous.get(item.officialUniqueName), languages))].sort((a, b) => a.officialUniqueName.localeCompare(b.officialUniqueName));
  const routes = entries.map(entry => {
    const category = entry.arcaneAcquisition.generated.classification.category;
    return { officialUniqueName: entry.officialUniqueName, canonical: entry.subject.canonical, displayName: entry.subject.displayName,
      category, file: `${category}/${fileName({ name: entry.subject.canonical, uniqueName: entry.officialUniqueName })}`,
      acquisitionStatus: entry.arcaneAcquisition.generated.acquisition.status };
  });
  const byCategory = Object.fromEntries(CATEGORIES.map(category => [category, routes.filter(route => route.category === category).length]));
  const catalog = { schemaVersion: 1, generatedAt, primaryKey: 'officialUniqueName', hashAlgorithm: 'sha256-8',
    source: { package: PACKAGE.name, version: PACKAGE.version, repository: 'https://github.com/WFCD/warframe-items', input: 'Arcanes.json' },
    categories: CATEGORIES.map(category => ({ id: category, equipmentClass: CATEGORY_EQUIPMENT[category], count: byCategory[category], mutuallyExclusive: true })),
    counts: { input: raw.length, placeholdersExcluded: placeholders.length, supplementalArcanes: supplements.length, arcanes: entries.length, structured: routes.filter(route => route.acquisitionStatus === 'structured').length,
      reviewRequired: routes.filter(route => route.acquisitionStatus === 'review-required').length, byCategory },
    excludedPlaceholders: placeholders.map(item => ({ officialUniqueName: item.uniqueName, canonical: item.name, reason: 'base-class-placeholder' })), arcanes: routes };
  return { entries, catalog };
}

function run(argv = process.argv.slice(2)) {
  const check = argv.includes('--check');
  const current = fs.existsSync(CATALOG_PATH) ? JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8')) : null;
  const plan = buildPlan(check && current?.generatedAt ? current.generatedAt : new Date().toISOString());
  const expected = new Set([path.resolve(CATALOG_PATH).toLowerCase()]);
  const changes = [];
  const compare = (target, value) => { const next = serialize(value); const old = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null; if (old !== next) changes.push({ target, next }); expected.add(path.resolve(target).toLowerCase()); };
  compare(CATALOG_PATH, plan.catalog);
  for (const entry of plan.entries) {
    const category = entry.arcaneAcquisition.generated.classification.category;
    compare(path.join(ARCANE_ROOT, category, fileName({ name: entry.subject.canonical, uniqueName: entry.officialUniqueName })), entry);
  }
  if (fs.existsSync(ARCANE_ROOT)) {
    const walk = dir => { for (const entry of fs.readdirSync(dir, { withFileTypes: true })) { const target = path.join(dir, entry.name); if (entry.isDirectory() && !PROTECTED_DIRECTORIES.includes(entry.name)) walk(target); else if (entry.isFile() && entry.name.endsWith('.json') && !expected.has(path.resolve(target).toLowerCase())) changes.push({ target, remove: true }); } };
    walk(ARCANE_ROOT);
  }
  if (check) { if (changes.length) throw new Error(`赋能目录已漂移（${changes.length} 项）`); console.log(`赋能目录无漂移：${plan.catalog.counts.arcanes} 个真实赋能`); return plan; }
  for (const change of changes) { if (change.remove) fs.unlinkSync(change.target); else { fs.mkdirSync(path.dirname(change.target), { recursive: true }); fs.writeFileSync(change.target, change.next); } }
  console.log(`已同步 ${plan.catalog.counts.arcanes} 个真实赋能；排除 ${plan.catalog.counts.placeholdersExcluded} 个基类占位；${plan.catalog.counts.reviewRequired} 个进入 legacy/review-required`);
  return plan;
}

if (require.main === module) { try { run(); } catch (error) { console.error(error.stack || error); process.exit(1); } }
module.exports = { CATEGORIES, PROTECTED_DIRECTORIES, TYPE_CATEGORY, ARCANE_SOURCE_OVERRIDES, WARFRAME_ITEMS_DROP_LOCATION_FIXES, STANDING_EXCHANGES, STANDING_RANK_LANGUAGE_KEYS, WIKI_NPC_STANDING_LOCATION, WIKI_ACQUISITION_SOURCES, WIKI_HEX_RANKS, WIKI_CAVIA_RANKS, isBasePlaceholder, categoryFor, officialRankName, exchangeRequirements, supplementRequirements, standingAmountFromWiki, parseWikiStandingVendorFromExcerpt, parseWikiStandingVendorExchange, wikiAcquisitionExcerpts, appendCurrentWikiVendorMethods, structuredAcquisition, loadLanguages, templateValues, substituteOfficialTemplate, officialSupplementStats, buildSupplementEntry, buildEntry, buildPlan, run, hashName, fileName };
