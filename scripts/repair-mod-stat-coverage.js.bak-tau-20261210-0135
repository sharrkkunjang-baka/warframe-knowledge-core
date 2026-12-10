'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { enrichModStats, buildOfficialDescriptionIndex, missingOfficialStatDimensions } = require('../src/mod-stat-coverage');
const { modEffectLines } = require('../src/mod-effect-template');
const root = path.resolve(__dirname, '..');
const sha = value => createHash('sha256').update(value).digest('hex');
function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(item => item.isDirectory()
    ? walk(path.join(directory, item.name)) : item.name.endsWith('.json') ? [path.join(directory, item.name)] : []);
}
function planRepair() {
  const descriptions = buildOfficialDescriptionIndex(require('../.cache/official-localization/languages.en.json'));
  const changes = [], gaps = [], errors = [];
  let scanned = 0, effectsAdded = 0;
  for (const file of walk(path.join(root, 'knowledge/acquisition/mod'))) {
    const raw = fs.readFileSync(file, 'utf8');
    const value = JSON.parse(raw.replace(/^\uFEFF/u, ''));
    const array = Array.isArray(value) ? value : [value];
    let changed = false;
    const next = array.map(entry => {
      if (entry.subject?.category !== 'mod') return entry;
      scanned++;
      try {
        const missing = missingOfficialStatDimensions(entry, descriptions);
        if (missing.length) gaps.push({ canonical: entry.subject.canonical, missing });
        if (/[\\/](?:auramod|archonmod|4kmod)[\\/]/u.test(file)) return entry;
        const result = enrichModStats(entry);
        // A numerical backfill must leave resolved owner wording byte-for-byte identical.
        if (JSON.stringify(modEffectLines(entry)) !== JSON.stringify(modEffectLines(result.entry))) throw new Error('resolved wording changed');
        if (result.added.length) { changed = true; effectsAdded += result.added.length; }
        return result.entry;
      } catch (error) { errors.push({ canonical: entry.subject.canonical, error: error.message }); return entry; }
    });
    if (changed) changes.push({ file, raw, hash: sha(raw), content: JSON.stringify(Array.isArray(value) ? next : next[0], null, 2) + '\n' });
  }
  return { scanned, effectsAdded, changes, gaps, errors };
}
function run(argv = process.argv.slice(2)) {
  const plan = planRepair();
  console.log(JSON.stringify({ scanned: plan.scanned, filesToRepair: plan.changes.length, effectsAdded: plan.effectsAdded, officialGaps: plan.gaps, errors: plan.errors }));
  if (plan.errors.length) throw new Error('Stat repair stopped: source descriptions require review.');
  if (argv.includes('--check') && (plan.changes.length || plan.gaps.length)) { process.exitCode = 1; return plan; }
  if (!argv.includes('--apply')) return plan;
  if (plan.gaps.length) throw new Error('Official description has missing stats. Resolve authoritative values before applying.');
  for (const item of plan.changes) if (sha(fs.readFileSync(item.file, 'utf8')) !== item.hash) throw new Error(`Concurrent edit: ${item.file}`);
  const backup = path.resolve(root, '../../Warframe-archives', `mod-stat-repair-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  for (const item of plan.changes) {
    const target = path.join(backup, path.relative(root, item.file));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(item.file, target);
    fs.writeFileSync(item.file, item.content);
  }
  console.log(JSON.stringify({ applied: plan.changes.length, backup: plan.changes.length ? backup : null }));
  return plan;
}
if (require.main === module) run();
module.exports = { planRepair, run };
