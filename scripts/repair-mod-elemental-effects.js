'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { normalizeElementalModEffects } = require('../src/mod-elemental-effects');
const { normalizeFactionModEffects } = require('../src/mod-faction-effects');
const { compactModEffectTemplates } = require('../src/mod-effect-template');
const root = path.resolve(__dirname, '..');
const apply = process.argv.includes('--apply');
const backup = path.resolve(root, '../../Warframe-archives', 'mod-elemental-effects-' + Date.now());
function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(item => item.isDirectory()
    ? files(path.join(dir, item.name)) : item.name.endsWith('.json') ? [path.join(dir, item.name)] : []);
}
let count = 0, entries = 0;
for (const file of files(path.join(root, 'knowledge/acquisition/mod'))) {
  const before = fs.readFileSync(file, 'utf8'), raw = JSON.parse(before);
  const rows = Array.isArray(raw) ? raw : [raw];
  const next = rows.map(entry => {
    if (entry.subject?.category !== 'mod') return entry;
    const fixed = compactModEffectTemplates(normalizeFactionModEffects(normalizeElementalModEffects(entry)));
    if (JSON.stringify(fixed) !== JSON.stringify(entry)) {
      entries++;
      console.log(JSON.stringify({ file: path.relative(root, file), canonical: entry.subject.canonical,
        effects: fixed.effects, effectDetails: fixed.effectDetails }));
    }
    return fixed;
  });
  if (JSON.stringify(rows) === JSON.stringify(next)) continue;
  count++;
  if (apply) {
    const dest = path.join(backup, path.relative(root, file));
    fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, before);
    let text = JSON.stringify(Array.isArray(raw) ? next : next[0], null, 2) + '\n';
    if (before.includes('\r\n')) text = text.replace(/\n/g, '\r\n');
    fs.writeFileSync(file, text);
  }
}
console.log(JSON.stringify({ apply, files: count, entries, backup: apply ? backup : null }));

