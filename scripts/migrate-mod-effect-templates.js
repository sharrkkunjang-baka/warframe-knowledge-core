'use strict';

const fs = require('node:fs');
const path = require('node:path');
const EXCLUDED = new Set(['auramod', 'archonmod', '4kmod']);
const normalized = text => String(text).replace(/\s+/g, '').trim();

function compactTokens(details, effects) {
  return details.map(line => String(line).replace(/(\+?)\{effects\.(\d+)\.value\}([ \t]*)(%|％|秒|米|点|层)/g,
    (original, plus, index, space, unit) => {
      const effect = effects[Number(index)];
      if (!effect || effect.unit !== unit) return original;
      if ((plus && effect.value > 0) || (!plus && effect.value < 0)) return `{effects.${index}.amount}`;
      if (plus) return original;
      return `{effects.${index}.value}${space}{effects.${index}.unit}`;
    }));
}

function linkStatLabels(details, effects) {
  return details.map(line => {
    const match = /^\+?\{effects\.(\d+)\.value\}\s*(?:%|％|秒|米|点|层)?\s*([^{}\d]+)$/.exec(line);
    if (!match || /[，。；：:;]|时(?!间)|后|期间|若|需要|造成|并|且|持续/.test(match[2])) return line;
    const index = Number(match[1]);
    if (!effects[index] || /[+\-\d%]/.test(effects[index].displayName)) return line;
    // A standalone stat has no sentence context to preserve. Its label and unit
    // must follow effects too (e.g. 弹匣容量 -> owner-maintained 弹匣).
    return `{effects.${index}}`;
  });
}

function migrate(entry, formatModEffect) {
  if (!entry.effects?.length || !entry.effectDetails?.length) return null;
  if (entry.effectDetails.some(line => String(line).includes('{effects'))) return null;
  const used = new Set();
  const details = entry.effectDetails.map(line => {
    const exact = entry.effects.findIndex((effect, index) => !used.has(index) &&
      normalized(line) === normalized(effect.displayName));
    if (exact >= 0) {
      used.add(exact);
      return `{effects.${exact}.displayName}`;
    }
    const formatted = entry.effects.findIndex((effect, index) => !used.has(index) &&
      normalized(line) === normalized(formatModEffect(effect)));
    if (formatted >= 0) {
      used.add(formatted);
      return `{effects.${formatted}}`;
    }
    // Bind matching scalars in their existing sentence. Never replace a sentence
    // with a list of stats: conditions, targets, exceptions and notes stay intact.
    return String(line).replace(/(?<![\d.])([+-]?\d+(?:\.\d+)?)(?![\d.])([ \t]*)(%|％|秒|米|点|层)?/g,
      (original, number, space, unit) => {
        const candidates = entry.effects.map((effect, index) => ({ effect, index }))
          .filter(({ effect, index }) => !used.has(index) &&
            Number(number) === effect.value &&
            (!unit || unit.replace('％', '%') === effect.unit));
        if (!candidates.length) return original;
        // Repeated identical values follow source effect order, as their original
        // effectDetails do. Each effect may bind once; notes are not mass-replaced.
        const { index } = candidates[0];
        used.add(index);
        return (number.startsWith('+') ? '+' : '') + `{effects.${index}.value}` + space + (unit || '');
      });
  });
  if (!used.size) return { details, unbound: entry.effects.map((_, i) => i), changed: false };
  return { details, unbound: entry.effects.map((_, i) => i).filter(i => !used.has(i)), changed: true };
}

function main() {
  const args = process.argv.slice(2);
  const rootIndex = args.indexOf('--root');
  const root = rootIndex >= 0 ? path.resolve(args[rootIndex + 1]) : path.resolve(__dirname, '..');
  const apply = args.includes('--apply');
  const compact = args.includes('--compact-tokens');
  const { formatModEffect, modEffectLines } = require(path.join(root, 'src/mod-effect-template'));
  const base = path.join(root, 'knowledge/acquisition/mod');
  const stats = { scanned: 0, excluded: 0, singleSource: 0, alreadyTemplated: 0, changed: 0, labelUpdates: [], partial: [], noOverlap: [] };
  const plan = [];
  function walk(directory) {
    for (const item of fs.readdirSync(directory, { withFileTypes: true }).sort((a,b)=>a.name.localeCompare(b.name))) {
      const file = path.join(directory, item.name);
      if (item.isDirectory()) { walk(file); continue; }
      if (!item.name.endsWith('.json')) continue;
      const raw = fs.readFileSync(file, 'utf8');
      const data = JSON.parse(raw);
      const entries = Array.isArray(data) ? data : [data];
      let changed = false;
      for (const entry of entries) {
        if (entry.subject?.category !== 'mod') continue;
        stats.scanned++;
        const folder = path.relative(base, file).split(path.sep)[0];
        if (EXCLUDED.has(folder) || entry.subject.categoryRefs?.some(ref => EXCLUDED.has(ref))) { stats.excluded++; continue; }
        if (!entry.effects?.length || !entry.effectDetails?.length) { stats.singleSource++; continue; }
        const before = entry.effectDetails;
        const templated = before.some(line => String(line).includes('{effects'));
        if (templated) {
          const details = compact ? compactTokens(before, entry.effects) : before;
          if (JSON.stringify(details) === JSON.stringify(before)) { stats.alreadyTemplated++; continue; }
          const oldText = modEffectLines(entry);
          const newText = modEffectLines({ ...entry, effectDetails: details });
          if (newText.some((line, i) => normalized(line) !== normalized(oldText[i]))) throw Error('Token compaction changes text: ' + entry.id);
          entry.effectDetails = details; stats.changed++; changed = true; continue;
        }
        const result = migrate(entry, formatModEffect);
        const mapped = modEffectLines({ ...entry, effectDetails: result.details });
        if (mapped.length !== before.length || mapped.some((line, i) => normalized(line) !== normalized(before[i]))) {
          throw Error(`Migration would change sentence wording: ${entry.id}`);
        }
        const linked = linkStatLabels(result.details, entry.effects);
        const labelSync = JSON.stringify(linked) !== JSON.stringify(result.details);
        result.details = compactTokens(linked, entry.effects); result.changed ||= labelSync;
        if (!result.changed) { stats.noOverlap.push(entry.id); continue; }
        const resolved = modEffectLines({ ...entry, effectDetails: result.details });
        const previous = before;
        if (resolved.length !== previous.length || (!labelSync && resolved.some((line, i) => normalized(line) !== normalized(previous[i])))) {
          throw Error(`Migration would change wording: ${entry.id}`);
        }
        if (labelSync) stats.labelUpdates.push({ id: entry.id, before: previous, after: resolved });
        if (result.unbound.length) stats.partial.push({ id: entry.id, unbound: result.unbound });
        entry.effectDetails = result.details;
        stats.changed++; changed = true;
      }
      if (changed) plan.push({ file, raw, next: JSON.stringify(data, null, 2) + '\n' });
    }
  }
  walk(base);
  if (apply && plan.length) {
    // Store recovery copies outside the content repositories. Re-read immediately
    // before replacing each file so owner edits cannot be silently overwritten.
    const backup = path.resolve(root, '../../Warframe-archives/mod-effect-migration-' + new Date().toISOString().replace(/[:.]/g, '-'));
    for (const item of plan) {
      if (fs.readFileSync(item.file, 'utf8') !== item.raw) throw Error('Concurrent edit: ' + item.file);
    }
    for (const item of plan) {
      const target = path.join(backup, path.relative(root, item.file));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, item.raw);
      if (fs.readFileSync(item.file, 'utf8') !== item.raw) throw Error('Concurrent edit: ' + item.file);
      fs.writeFileSync(item.file, item.next);
    }
    stats.backup = backup;
  }
  console.log(JSON.stringify({ apply, files: plan.length, ...stats }, null, 2));
}

module.exports = { migrate, compactTokens };
if (require.main === module) main();
