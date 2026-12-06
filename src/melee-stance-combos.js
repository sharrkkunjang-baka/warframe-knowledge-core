'use strict';

const fs = require('node:fs');
const path = require('node:path');
const cache = new Map();

function findStance(root, uniqueName) {
  const file = path.join(root, 'knowledge/generated/melee-stance-combos.json');
  const stamp = fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs;
  if (stamp == null) return null;
  let index = cache.get(file);
  if (index?.stamp !== stamp) {
    const { entries } = JSON.parse(fs.readFileSync(file, 'utf8'));
    index = { stamp, entries };
    cache.set(file, index);
  }
  return (Object.hasOwn(index.entries, uniqueName) && index.entries[uniqueName]) || null;
}

module.exports = { findStance };
