'use strict';

// Authored entity aliases live only in source/slang/<domain>.md. This module
// supplies scoped, versioned facts; callers keep their own ranking policies.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { normalizeAliasFacts } = require('./alias-facts');
const DOMAINS = Object.freeze(['frames', 'weapons', 'mods', 'arcanes', 'resources', 'consumables', 'companions', 'vehicles', 'currencies', 'locations', 'npcs', 'enemies', 'quests', 'factions', 'mission-types', 'mission-nodes', 'arcane-sources', 'mod-families', 'translation', 'gameplay', 'market', 'acquisition', 'terms', 'normalization', 'fissure-planets', 'fissure-missions', 'fissure-nodes']);
const cache = new Map();
const norm = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[\s·・‧•_\-/]+/g, '');
const split = value => String(value || '').split(/[,，、]/).map(x => x.trim()).filter(Boolean);
function roots(options = {}) {
  const coreRoot = path.resolve(options.coreRoot || process.env.WF_KNOWLEDGE_CORE_PATH || process.env.WF_KNOWLEDGE_CORE_ROOT || path.join(__dirname, '..'));
  const contentRoot = path.resolve(options.contentRoot || process.env.WARFRAME_CONTENT_BASE_ROOT || process.env.WARFRAME_CONTENT_ROOT || path.join(coreRoot, '..', 'warframe-content'));
  return { coreRoot, contentRoot, directory: path.join(contentRoot, 'source', 'slang') };
}
function parseAliasMarkdown(text, domain, sourceFile = '') {
  const entries = []; let current;
  for (const [index, line] of String(text).replace(/^\uFEFF/, '').split(/\r?\n/).entries()) {
    const heading = line.match(/^##\s+(.+?)\s*$/);
    if (heading) { current = { domain, canonical: heading[1], aliases: [], inherits: [], mode: 'append', preferences: [], sourceFile, sourceLine: index + 1 }; entries.push(current); continue; }
    if (!current) continue;
    const field = line.match(/^\s*(?:[-*]\s*)?([^：:]+)[：:]\s*(.*?)\s*$/);
    if (!field) continue;
    const name = field[1].trim().toLowerCase(), value = field[2].trim();
    if (['别名', '别称', 'aliases'].includes(name)) current.aliases.push(...split(value));
    else if (['继承别名', 'inherits'].includes(name)) current.inherits.push(...split(value));
    else if (['规范名', 'canonical'].includes(name)) current.canonical = value;
    else if (['国服名', 'mainlandname'].includes(name)) current.mainlandName = value;
    else if (['模式', 'mode'].includes(name)) {
      if (!['追加', '替换', 'append', 'replace'].includes(value.toLowerCase())) throw new Error(`${sourceFile}:${index + 1}: invalid alias mode`);
      current.mode = ['替换', 'replace'].includes(value.toLowerCase()) ? 'replace' : 'append';
    } else if (['倾向于', 'prefer'].includes(name)) {
      const preference = value.match(/^(.+?)\s*=>\s*(.+)$/);
      if (!preference) throw new Error(`${sourceFile}:${index + 1}: preference must be alias => canonical`);
      current.preferences.push({ alias: preference[1].trim(), prefer: preference[2].trim() });
    }
  }
  return entries.map(e => ({ ...e, aliases: [...new Set(e.aliases)] }));
}
function sourceSignature(options = {}) {
  const { directory } = roots(options);
  return DOMAINS.map(domain => {
    const file = path.join(directory, `${domain}.md`);
    try { const stat = fs.statSync(file); return `${domain}:${stat.size}:${stat.mtimeMs}`; }
    catch (error) { if (error.code === 'ENOENT') return `${domain}:missing`; throw error; }
  }).join('|');
}
function getAliasSnapshot(options = {}) {
  const resolved = roots(options), key = `${resolved.coreRoot}\0${resolved.contentRoot}`;
  const signature = sourceSignature(resolved), previous = cache.get(key);
  if (previous?.signature === signature) return previous;
  const identityFile = path.join(resolved.coreRoot, 'knowledge', 'facts', 'identity-names.json');
  const migrated = fs.existsSync(identityFile);
  const legacyFile = path.join(resolved.coreRoot, 'knowledge', 'facts', 'aliases.json');
  const identities = migrated ? JSON.parse(fs.readFileSync(identityFile, 'utf8')) : {};
  const facts = { ...identities, frames: {}, weapons: {}, mods: {}, arcanes: {}, resources: {}, consumables: {}, companions: {}, vehicles: {}, currencies: {}, terms: {}, normalization: {}, fissures: { planetAliases: {}, missionAliases: {}, nodeAliases: {} }, aliasPreferences: {} };
  if (!migrated && fs.existsSync(legacyFile)) Object.assign(facts, JSON.parse(fs.readFileSync(legacyFile, 'utf8')));
  const entries = [];
  for (const domain of DOMAINS) {
    const file = path.join(resolved.directory, `${domain}.md`);
    if (!fs.existsSync(file)) continue;
    const parsed = parseAliasMarkdown(fs.readFileSync(file, 'utf8'), domain, file);
    for (const entry of parsed) {
      entries.push(entry);
      const { canonical, aliases } = entry;
      if (domain === 'terms' || domain === 'normalization') {
        for (const alias of aliases) facts[domain][alias] = canonical;
      } else if (domain.startsWith('fissure-')) {
        const field = { 'fissure-planets': 'planetAliases', 'fissure-missions': 'missionAliases', 'fissure-nodes': 'nodeAliases' }[domain];
        facts.fissures[field][canonical] = aliases;
      } else {
        if (!facts[domain]) facts[domain] = {};
        facts[domain][canonical] = entry.mode === 'replace' ? aliases : [...new Set([...(facts[domain][canonical] || []), ...aliases])];
      }
      if (entry.mainlandName && ['frames', 'companions'].includes(domain)) {
        const field = domain === 'frames' ? 'frameMainlandNames' : 'companionMainlandNames';
        facts[field] = { ...(facts[field] || {}), [canonical]: entry.mainlandName };
      }
      for (const preference of entry.preferences) facts.aliasPreferences[preference.alias] = { section: domain, prefer: preference.prefer };
    }
  }
  // Function-scoped bindings may refer to a category's aliases without copying
  // their spellings. Resolve references before publishing any consumer snapshot.
  const grouped = new Map(), expanded = new Map();
  for (const entry of entries) {
    const key = `${entry.domain}::${entry.canonical}`;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(entry);
  }
  function expand(key, visiting = new Set()) {
    if (expanded.has(key)) return expanded.get(key);
    if (visiting.has(key)) throw new Error(`Circular alias inheritance: ${[...visiting, key].join(' -> ')}`);
    const next = new Set([...visiting, key]); let aliases = [];
    for (const entry of grouped.get(key) || []) {
      const own = [...entry.aliases, ...entry.inherits.flatMap(ref => expand(ref, next))];
      aliases = entry.mode === 'replace' ? own : [...aliases, ...own];
    }
    const result = [...new Set(aliases)]; expanded.set(key, result); return result;
  }
  for (const [key, group] of grouped) {
    const aliases = expand(key), { domain, canonical } = group[0];
    if (!['terms', 'normalization'].includes(domain) && !domain.startsWith('fissure-')) facts[domain][canonical] = aliases;
  }
  for (const entry of entries) entry.aliases = [...new Set([...entry.aliases, ...entry.inherits.flatMap(ref => expand(ref))])];
  const snapshot = Object.freeze({ signature, centralized: migrated, fingerprint: crypto.createHash('sha256').update(JSON.stringify(facts)).digest('hex'), rawFacts: facts, facts: normalizeAliasFacts(facts), entries: Object.freeze(entries), ...resolved });
  if (migrated) {
    // Compatibility export for offline/older consumers. Never an authoring source.
    const exported = JSON.stringify({ ...facts, generatedFrom: 'warframe-content/source/slang/*.md' }, null, 2) + '\n';
    if (!fs.existsSync(legacyFile) || fs.readFileSync(legacyFile, 'utf8') !== exported) {
      const temporary = `${legacyFile}.${process.pid}.tmp`;
      fs.writeFileSync(temporary, exported); fs.renameSync(temporary, legacyFile);
    }
  }
  // Publish only after every file has parsed. Never serve a partially built map.
  cache.set(key, snapshot);
  return snapshot;
}
function loadAliasFacts(options) { return getAliasSnapshot(options).facts; }
function aliasesFor(facts, domains, canonical) {
  const key = norm(canonical), values = [];
  for (const domain of domains) for (const [name, aliases] of Object.entries(facts[domain] || {})) {
    if (norm(name) === key && Array.isArray(aliases)) values.push(...aliases);
  }
  for (const [alias, name] of Object.entries(facts.terms || {})) if (norm(name) === key) values.push(alias);
  return [...new Set(values)];
}
function liveAliasFacts(options = {}) {
  return new Proxy({}, {
    get: (_, key) => loadAliasFacts(options)[key],
    ownKeys: () => Reflect.ownKeys(loadAliasFacts(options)),
    getOwnPropertyDescriptor: (_, key) => key in loadAliasFacts(options) ? { enumerable: true, configurable: true, value: loadAliasFacts(options)[key] } : undefined
  });
}
module.exports = { DOMAINS, roots, sourceSignature, parseAliasMarkdown, getAliasSnapshot, loadAliasFacts, liveAliasFacts, aliasesFor };
