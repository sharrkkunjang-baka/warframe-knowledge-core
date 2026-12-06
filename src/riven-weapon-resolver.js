'use strict';
const { applyRivenDispositionPolicy } = require('./riven-disposition-policy');

const { pinyin } = require('pinyin-pro');

const HAN_RE = /[\u3400-\u9fff]/;
const MK1_PREFIX_RE = /^mk1[·・‧•\s_-]+/i;
const VARIANT_PREFIX_RE = /^(?:终幕|赤毒|信条|棱晶|亡魂|破坏者|圣洁|绯红|保障|枢议|苦痛|Dex)[·・‧•\s_-]+/i;
const RIVEN_MARKET_FAMILY_OVERRIDES = Object.freeze({ 'Dex Furis': 'afuris' });

function normalizeName(value) {
  return String(value || '').normalize('NFKC').trim().toLowerCase().replace(/[\s·・‧•_'’`´-]+/g, '');
}

function pinyinTokens(value) {
  return pinyin(String(value || ''), { toneType: 'none', type: 'array' })
    .map(token => String(token || '').toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter(Boolean);
}

function compactPinyin(value) {
  return pinyinTokens(value).join('');
}

function compactPinyinInitials(value) {
  return pinyinTokens(value).map(token => token[0]).join('');
}

function levenshtein(left, right) {
  const a = String(left || ''), b = String(right || '');
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) current[j] = Math.min(
      current[j - 1] + 1,
      previous[j] + 1,
      previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
    );
    previous = current;
  }
  return previous[b.length];
}

function similarity(left, right) {
  const longest = Math.max(left.length, right.length);
  return longest ? 1 - levenshtein(left, right) / longest : 0;
}

function fuzzySimilarity(query, candidate) {
  let score = similarity(query, candidate);
  if (candidate.startsWith(query) && query.length >= 3) score = Math.max(score, 0.65 + (query.length / candidate.length) * 0.1);
  if (query.startsWith(candidate) && candidate.length >= 3) score = Math.max(score, 0.6 + (candidate.length / query.length) * 0.1);
  return Math.min(score, 1);
}

function modularMetadata(marketEntry) {
  if (marketEntry.group === 'zaw') return { modularFamily: 'zaw', componentRole: 'strike' };
  if (marketEntry.group === 'kitgun') return { modularFamily: 'kitgun', componentRole: 'chamber' };
  return { modularFamily: null, componentRole: null };
}

function rivenFamilyName(value) {
  let name = String(value || '').trim();
  name = name
    .replace(/^(?:mk1|kuva|tenet|coda|dual coda|prisma|dex|mara|sancti|vaykor|rakta|secura|synoid|telos)[\s_-]+/i, '')
    .replace(/\s+(?:prime|vandal|wraith|kuva|tenet|coda|prisma|dex|mara|sancti|vaykor|rakta|secura|synoid|telos)$/i, '');
  return name.toLowerCase();
}

function localizedRivenFamilyName(value) {
  let name = String(value || '').normalize('NFKC').trim();
  let previous = '';
  while (name && name !== previous) {
    previous = name;
    name = name
      .replace(MK1_PREFIX_RE, '')
      .replace(VARIANT_PREFIX_RE, '')
      .replace(/[·・‧•\s_-]*(?:Prime|终幕|赤毒|信条|棱晶|亡魂|破坏者|圣洁|绯红|保障|枢议|苦痛|Dex)$/i, '')
      .trim();
  }
  return normalizeName(name);
}

function rivenWeaponIdentities(officialWeapons, rivenMarketWeapons) {
  const included = officialWeapons?.weapons || [];
  const officialCatalog = [...included, ...(officialWeapons?.excludedWeapons || [])];
  const officialByRef = new Map(officialCatalog.filter(item => item?.uniqueName).map(item => [item.uniqueName, item]));
  const marketEntries = rivenMarketWeapons?.entries || [];
  const marketByRef = new Map(marketEntries.map(item => [item.gameRef, item]));
  const marketByFamily = new Map(marketEntries.map(item => [rivenFamilyName(item.canonical), item]));
  const marketDisplayFamilies = new Map();
  for (const marketEntry of marketEntries) {
    const baseItem = officialByRef.get(marketEntry.gameRef);
    const family = localizedRivenFamilyName(baseItem?.displayName);
    if (!family) continue;
    if (!marketDisplayFamilies.has(family)) marketDisplayFamilies.set(family, []);
    marketDisplayFamilies.get(family).push(marketEntry);
  }
  const pairs = [];
  for (const marketEntry of marketEntries) {
    const item = officialByRef.get(marketEntry.gameRef);
    if (item) pairs.push({ item, marketEntry, canonical: marketEntry.canonical });
  }
  for (const item of included) {
    if (!item?.uniqueName || marketByRef.has(item.uniqueName) || !Number.isFinite(Number(item.omegaAttenuation))) continue;
    const overrideSlug = RIVEN_MARKET_FAMILY_OVERRIDES[item.canonical];
    const canonicalMatch = overrideSlug
      ? marketEntries.find(entry => entry.slug === overrideSlug)
      : marketByFamily.get(rivenFamilyName(item.canonical));
    const localizedMatches = marketDisplayFamilies.get(localizedRivenFamilyName(item.displayName)) || [];
    const marketEntry = canonicalMatch || (localizedMatches.length === 1 ? localizedMatches[0] : null);
    if (marketEntry) pairs.push({
      item,
      marketEntry,
      canonical: item.canonical,
      sharedRivenFamily: true
    });
  }
  return [...new Map(pairs.filter(({ item }) => item?.canonical && item?.displayName).map(({ item, marketEntry, canonical, sharedRivenFamily = false }) => [item.uniqueName, {
    canonical,
    displayName: item.displayName,
    officialUniqueName: item.uniqueName,
    localizationStatus: item.localizationStatus,
    equipmentType: item.equipmentType || null,
    omegaAttenuation: marketEntry.group === 'kitgun'
      ? null
      : Number.isFinite(Number(item.omegaAttenuation)) ? Number(item.omegaAttenuation) : Number(marketEntry.disposition),
    dispositions: marketEntry.dispositions || null,
    marketSlug: marketEntry.slug,
    familyKey: /^dex\s+/i.test(canonical) ? normalizeName(canonical) : marketEntry.slug,
    marketGroup: marketEntry.group,
    rivenType: marketEntry.rivenType,
    sharedRivenFamily,
    ...modularMetadata(marketEntry)
  }])).values()].map(applyRivenDispositionPolicy);
}

function createRivenWeaponResolver(officialWeapons, reviewedAliases = {}, rivenMarketWeapons = { entries: [] }, options = {}) {
  if (typeof options.getAliases === 'function') {
    let last, resolver;
    const current = () => {
      const aliases = options.getAliases();
      if (aliases !== last || !resolver) { resolver = createRivenWeaponResolver(officialWeapons, aliases, rivenMarketWeapons); last = aliases; }
      return resolver;
    };
    return { resolve: (...args) => current().resolve(...args), resolvePrefix: (...args) => current().resolvePrefix(...args), get: (...args) => current().get(...args), get identities() { return current().identities; }, get dictionary() { return current().dictionary; } };
  }
  const identities = rivenWeaponIdentities(officialWeapons, rivenMarketWeapons);
  // Only Prime-only families gain suffix-free names. Ordinary weapons and
  // reviewed aliases keep their existing precedence; real collisions stay ambiguous.
  const officialCatalog = [...(officialWeapons?.weapons || []), ...(officialWeapons?.excludedWeapons || [])];
  const nonPrimeWeapons = officialCatalog.filter(item => !/\sprime$/iu.test(item.canonical || ''));
  const nonPrimeEnglishNames = new Set(nonPrimeWeapons.map(item => normalizeName(item.canonical)));
  const nonPrimeLocalizedNames = new Set(nonPrimeWeapons.map(item => normalizeName(item.displayName)));
  const entries = [];
  const add = (identity, alias, source, exactScore, options = {}) => {
    const normalized = normalizeName(alias);
    if (!normalized) return;
    const phoneticEnabled = options.phonetic !== false;
    entries.push({
      identity,
      alias,
      source,
      exactScore,
      normalized,
      phonetic: phoneticEnabled && HAN_RE.test(alias) ? compactPinyin(alias) : '',
      phoneticInitials: phoneticEnabled && HAN_RE.test(alias) ? compactPinyinInitials(alias) : ''
    });
  };
  for (const identity of identities) {
    add(identity, identity.displayName, 'official-zh', 1000);
    const seriesScopedAliasesAreExactOnly = /^(?:Tenet|Coda|Dual Coda)\s/i.test(identity.canonical);
    const aliases = Array.isArray(reviewedAliases[identity.canonical]) ? reviewedAliases[identity.canonical] : [];
    for (const alias of aliases) {
      add(identity, alias, 'reviewed-alias', 1050, { phonetic: !seriesScopedAliasesAreExactOnly });
    }
    add(identity, identity.canonical, 'official-en', 900);
    const baseDisplayName = identity.displayName.replace(VARIANT_PREFIX_RE, '');
    if (baseDisplayName !== identity.displayName) add(identity, baseDisplayName, 'official-variant-base', 875);
    if (/\sprime$/iu.test(identity.canonical)
      && !nonPrimeEnglishNames.has(normalizeName(identity.canonical.replace(/\s*prime$/iu, '')))
      && !nonPrimeLocalizedNames.has(normalizeName(identity.displayName.replace(/\s*prime$/iu, '')))) {
      const aliases = [identity.displayName, identity.canonical].map(name => name.replace(/\s*prime$/iu, '').trim());
      const seen = new Set();
      for (const alias of aliases) {
        const key = normalizeName(alias);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        add(identity, alias, 'official-prime-only-base', 870);
      }
    }
  }

  const byUniqueName = new Map(identities.map(identity => [identity.officialUniqueName, identity]));
  const exactGroups = new Map();
  const pinyinGroups = new Map();
  const pinyinInitialGroups = new Map();
  for (const entry of entries) {
    const exactKey = `${entry.source}:${entry.normalized}`;
    if (!exactGroups.has(exactKey)) exactGroups.set(exactKey, []);
    exactGroups.get(exactKey).push(entry);
    if (entry.phonetic) {
      if (!pinyinGroups.has(entry.phonetic)) pinyinGroups.set(entry.phonetic, []);
      pinyinGroups.get(entry.phonetic).push(entry);
    }
    if (entry.phoneticInitials) {
      if (!pinyinInitialGroups.has(entry.phoneticInitials)) pinyinInitialGroups.set(entry.phoneticInitials, []);
      pinyinInitialGroups.get(entry.phoneticInitials).push(entry);
    }
  }

  const result = (entry, match, score) => ({
    alias: entry.alias,
    canonical: entry.identity.canonical,
    displayName: entry.identity.displayName,
    officialUniqueName: entry.identity.officialUniqueName,
    marketSlug: entry.identity.marketSlug,
    marketGroup: entry.identity.marketGroup,
    rivenType: entry.identity.rivenType,
    modularFamily: entry.identity.modularFamily,
    componentRole: entry.identity.componentRole,
    dispositions: entry.identity.dispositions,
    sharedRivenFamily: entry.identity.sharedRivenFamily,
    category: 'riven-weapon',
    match,
    score,
    source: entry.source
  });
  const ambiguity = (ranked, reason, score) => ({
    ambiguous: ranked.map(row => result(row.entry, row.match, row.score)),
    reason,
    score
  });

  function resolve(query, options = {}) {
    const raw = String(query || '').normalize('NFKC').trim();
    const normalized = normalizeName(raw);
    if (!normalized) return null;
    if (byUniqueName.has(raw)) {
      const identity = byUniqueName.get(raw);
      return result({ identity, alias: identity.displayName, source: 'official-id' }, 'exact-id', 1100);
    }

    for (const source of ['reviewed-alias', 'official-zh', 'official-en', 'official-variant-base', 'official-prime-only-base']) {
      const matches = exactGroups.get(`${source}:${normalized}`) || [];
      if (matches.length === 1) return result(matches[0], 'exact', matches[0].exactScore);
      if (matches.length > 1) return ambiguity(matches.map(entry => ({ entry, match: 'exact', score: entry.exactScore })), 'exact-collision', matches[0].exactScore);
    }

    // Compose a reviewed base alias with a Prime suffix instead of maintaining
    // a second list of aliases for every Prime. Literal complete names win above.
    const primeSuffix = options.primeSuffix !== false && raw.match(/^(.+?)\s*(?:prime|p)$/iu);
    if (primeSuffix) {
      const base = resolve(primeSuffix[1], { ...options, primeSuffix: false });
      if (base && !base.ambiguous && ['exact', 'exact-id', 'pinyin-exact', 'pinyin-initials-exact'].includes(base.match)) {
        const family = rivenFamilyName(base.canonical);
        const primes = identities.filter(identity => /\sprime$/iu.test(identity.canonical)
          && rivenFamilyName(identity.canonical) === family);
        if (primes.length === 1) return result({ identity: primes[0], alias: raw, source: 'reviewed-family-prime' }, 'exact', 1000);
      }
    }

    // A Chinese typo can have the exact same pronunciation (爆/暴, 薙/剃).
    // Resolve only a unique full pronunciation; keep collisions ambiguous.
    if (HAN_RE.test(raw) && !/[a-z]/i.test(raw)) {
      const chinesePhonetic = compactPinyin(raw);
      const matches = [...new Map((pinyinGroups.get(chinesePhonetic) || []).map(entry => [entry.identity.officialUniqueName, entry])).values()];
      if (matches.length === 1) return result(matches[0], 'pinyin-exact', 850);
      if (matches.length > 1) {
        const marketFamilies = new Set(matches.map(entry => entry.identity.marketSlug).filter(Boolean));
        const familyBases = matches.filter(entry => entry.source === 'official-zh' && !entry.identity.sharedRivenFamily);
        if (marketFamilies.size === 1 && familyBases.length === 1) return result(familyBases[0], 'pinyin-exact', 850);
        return ambiguity(matches.map(entry => ({ entry, match: 'pinyin-exact', score: 850 })), 'pinyin-collision', 850);
      }
    }
    const phoneticQuery = normalized.replace(/[^a-z0-9]/g, '');
    const mixedHanLatin = HAN_RE.test(raw) && /[a-z]/i.test(raw);
    if (phoneticQuery && !mixedHanLatin) {
      const matches = [...new Map((pinyinGroups.get(phoneticQuery) || []).map(entry => [entry.identity.officialUniqueName, entry])).values()];
      if (matches.length === 1) return result(matches[0], 'pinyin-exact', 850);
      if (matches.length > 1) {
        const marketFamilies = new Set(matches.map(entry => entry.identity.marketSlug).filter(Boolean));
        const familyBases = matches.filter(entry => entry.source === 'official-zh' && !entry.identity.sharedRivenFamily);
        if (marketFamilies.size === 1 && familyBases.length === 1) return result(familyBases[0], 'pinyin-exact', 850);
        return ambiguity(matches.map(entry => ({ entry, match: 'pinyin-exact', score: 850 })), 'pinyin-collision', 850);
      }
      const initialMatches = phoneticQuery.length >= 2
        ? [...new Map((pinyinInitialGroups.get(phoneticQuery) || []).map(entry => [entry.identity.officialUniqueName, entry])).values()]
        : [];
      if (initialMatches.length === 1) return result(initialMatches[0], 'pinyin-initials-exact', 825);
      if (initialMatches.length > 1) return ambiguity(initialMatches.map(entry => ({ entry, match: 'pinyin-initials-exact', score: 825 })), 'pinyin-initials-collision', 825);
    }

    const queryIsChinese = HAN_RE.test(raw);
    const fuzzyQuery = queryIsChinese ? normalized : phoneticQuery;
    if (!fuzzyQuery || fuzzyQuery.length < 3) return null;
    const rankedByIdentity = new Map();
    for (const entry of entries) {
      const candidate = queryIsChinese ? entry.normalized : entry.phonetic;
      if (!candidate) continue;
      const score = fuzzySimilarity(fuzzyQuery, candidate) * 100;
      const previous = rankedByIdentity.get(entry.identity.officialUniqueName);
      if (!previous || score > previous.score) rankedByIdentity.set(entry.identity.officialUniqueName, {
        entry,
        score,
        match: queryIsChinese ? 'zh-fuzzy' : 'pinyin-fuzzy'
      });
    }
    const ranked = [...rankedByIdentity.values()].sort((a, b) => b.score - a.score || a.entry.identity.canonical.localeCompare(b.entry.identity.canonical));
    if (!ranked.length) return null;
    const minScore = options.minScore ?? 78;
    const minLead = options.minLead ?? 8;
    const candidateFloor = options.candidateFloor ?? 45;
    const limit = options.limit ?? 6;
    const visible = ranked.filter(row => row.score >= candidateFloor && ranked[0].score - row.score <= 18).slice(0, limit);
    if (ranked[0].score < minScore) return visible.length ? ambiguity(visible, 'low-confidence', ranked[0].score) : null;
    if (ranked[1] && ranked[0].score - ranked[1].score < minLead) {
      return ambiguity(ranked.filter(row => ranked[0].score - row.score < minLead).slice(0, limit), 'insufficient-lead', ranked[0].score);
    }
    return result(ranked[0].entry, ranked[0].match, ranked[0].score);
  }

  function resolvePrefix(input) {
    const raw = String(input || '').normalize('NFKC').trim();
    if (!raw) return null;
    for (let end = raw.length; end > 0; end -= 1) {
      const weaponQuery = raw.slice(0, end).trimEnd();
      if (!weaponQuery) continue;
      const remainder = raw.slice(end).trimStart();
      const resolution = resolve(weaponQuery);
      if (!resolution || resolution.ambiguous || !['exact', 'exact-id', 'pinyin-exact', 'pinyin-initials-exact'].includes(resolution.match)) continue;
      if (/^pinyin/.test(resolution.match) && normalizeName(weaponQuery).length < 2) continue;
      if (resolution.match === 'pinyin-initials-exact' && /^[a-z0-9]/i.test(remainder)) continue;
      return {
        weaponQuery,
        remainder,
        consumedLength: end,
        resolution
      };
    }
    return null;
  }

  function get(query) {
    const raw = String(query || '').trim();
    const byId = byUniqueName.get(raw);
    if (byId) return byId;
    const resolved = resolve(raw);
    if (!resolved || resolved.ambiguous) return null;
    return byUniqueName.get(resolved.officialUniqueName) || null;
  }

  const dictionary = entries.map(entry => ({
    alias: entry.alias,
    source: entry.source,
    normalized: entry.normalized,
    phonetic: entry.phonetic,
    phoneticInitials: entry.phoneticInitials,
    officialUniqueName: entry.identity.officialUniqueName,
    canonical: entry.identity.canonical,
    displayName: entry.identity.displayName
  }));
  return { resolve, resolvePrefix, get, identities, dictionary };
}

module.exports = {
  createRivenWeaponResolver,
  rivenWeaponIdentities,
  rivenFamilyName,
  localizedRivenFamilyName,
  modularMetadata,
  normalizeName,
  pinyinTokens,
  compactPinyin,
  compactPinyinInitials,
  similarity
};
