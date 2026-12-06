'use strict';
const fs = require('node:fs');
const path = require('node:path');
const cache = new Map();

function resolveModSet(entry, root = path.resolve(__dirname, '..')) {
  if (!entry?.setBonusRef) return null;
  const base = path.resolve(root, 'knowledge/mod-sets');
  const file = path.resolve(root, entry.setBonusRef);
  if (!file.startsWith(base + path.sep) || !file.endsWith('.json')) throw new Error('Invalid Mod set reference: ' + entry.setBonusRef);
  const stat = fs.statSync(file), key = `${stat.size}:${stat.mtimeMs}`;
  let record = cache.get(file);
  if (record?.key !== key) {
    record = { key, value: JSON.parse(fs.readFileSync(file, 'utf8')) };
    cache.set(file, record);
  }
  const set = record.value;
  if (set.kind !== 'mod-set' || set.family !== entry.setFamily || !set.setBonusDetails?.length) throw new Error('Unresolved or mismatched Mod set: ' + entry.setBonusRef);
  return set;
}

function hydrateModSet(entry, root) {
  const set = resolveModSet(entry, root);
  if (!set) return entry;
  return { ...entry, setBonusDetails: [...set.setBonusDetails], setBonusReviewStatus: set.reviewStatus, setBonusEvidence: set.evidence };
}

module.exports = { resolveModSet, hydrateModSet };
