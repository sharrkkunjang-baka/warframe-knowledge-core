'use strict';
const fs = require('node:fs'), path = require('node:path');
const { compactUnsignedModEffects } = require('../src/mod-unsigned-effect-templates');
const { modEffectLines } = require('../src/mod-effect-template');
const root = path.resolve(__dirname, '..');
function files(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(path.join(dir, e.name)) : e.name.endsWith('.json') ? [path.join(dir, e.name)] : []); }
function run(argv = process.argv.slice(2)) {
  const apply = argv.includes('--apply');
  const backup = path.resolve(root, '../../Warframe-archives', 'mod-none-templates-' + Date.now());
  let fields = 0, companionFields = 0, flatFields = 0;
  const report = [], pending = [], errors = [];
  for (const file of files(path.join(root, 'knowledge/acquisition/mod'))) {
    const before = fs.readFileSync(file, 'utf8'), raw = JSON.parse(before), rows = Array.isArray(raw) ? raw : [raw];
    const next = rows.map(entry => {
      const result = compactUnsignedModEffects(entry);
      if (result.changed.length) {
        try {
          const oldLines = modEffectLines(entry), newLines = modEffectLines(result.entry);
          const same = text => text.replace(/\s/gu, '');
          if (oldLines.length !== newLines.length || oldLines.some((line, i) => same(line) !== same(newLines[i]))) errors.push({ file, name: entry.title, oldLines, newLines });
        } catch (error) { errors.push({ file, name: entry.title, error: error.message }); }
        fields += result.changed.length;
        if (file.includes(path.sep + 'companion' + path.sep)) companionFields += result.changed.length;
        flatFields += result.changed.filter(i => /(?:^|-)flat(?:-|$)/iu.test(entry.effects[i].stat)).length;
        report.push({ file: path.relative(root, file), name: entry.subject.canonical,
          changed: result.changed, before: entry.effectDetails, after: result.entry.effectDetails, effects: result.entry.effects });
      }
      return result.entry;
    });
    if (JSON.stringify(rows) === JSON.stringify(next)) continue;
    let content = JSON.stringify(Array.isArray(raw) ? next : next[0], null, 2) + '\n';
    if (before.includes('\r\n')) content = content.replace(/\n/g, '\r\n');
    pending.push({ file, before, content });
  }
  fs.writeFileSync('D:/Temp/mod-none-migration-report.json', JSON.stringify(report, null, 2));
  fs.writeFileSync('D:/Temp/mod-none-migration-differences.json', JSON.stringify(errors, null, 2));
  if (errors.length) throw new Error('Rendered text must remain unchanged: ' + JSON.stringify(errors.slice(0, 5)));
  if (apply) {
    for (const change of pending) if (fs.readFileSync(change.file, 'utf8') !== change.before) throw new Error('Concurrent edit: ' + change.file);
    for (const change of pending) {
      const saved = path.join(backup, path.relative(root, change.file));
      fs.mkdirSync(path.dirname(saved), { recursive: true }); fs.writeFileSync(saved, change.before);
      fs.writeFileSync(change.file, change.content);
    }
  }
  console.log(JSON.stringify({ apply, files: pending.length, fields, companionFields, flatFields, textDifferences: errors.length, backup: apply ? backup : null }));
  return report;
}
if (require.main === module) run();
module.exports = { run };

