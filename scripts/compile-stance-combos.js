'use strict';

// Import the static data table, not the executable Lua surrounding it.
const fs = require('node:fs');
const path = require('node:path');
const COMBOS = { Neutral: 'neutral', Forward: 'forward', Aerial: 'aerial', Heavy: 'heavy' };

function parseStanceTable(source) {
  const start = source.indexOf('local StanceData = {');
  if (start < 0) throw new Error('Wiki stance data table not found');
  const lexer = /\s+|--\[(=*)\[[\s\S]*?\]\1\]|--[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|-?(?:\d+(?:\.\d*)?|\.\d+)|[A-Za-z_][A-Za-z0-9_]*|[{},=\[\]]/y;
  lexer.lastIndex = start + 'local StanceData = '.length;
  function read() {
    for (;;) {
      const position = lexer.lastIndex;
      const token = lexer.exec(source)?.[0];
      if (!token) throw new Error('Unexpected Lua token near ' + source.slice(position, position + 60));
      if (!/^(?:\s|--)/.test(token)) return token;
    }
  }
  let token = read();
  function advance() { const v = token; token = read(); return v; }
  function eat(expected) {
    if (token !== expected) throw new Error('Expected ' + expected + ', got ' + token);
    return advance();
  }
  function scalar(v) {
    if (/^-?[\d.]/.test(v)) return Number(v);
    if (v.startsWith('"')) return JSON.parse(v);
    if (v.startsWith("'")) return v.slice(1, -1).replace(/\\(['\\])/g, '$1');
    if (v === 'true' || v === 'false') return v === 'true';
    // This upstream global is unquoted and nil in Scribunto. Keep its slot,
    // rather than guessing a proc or shifting the proc after it onto another hit.
    if (v === 'Knockdown' || v === 'nil') return null;
    throw new Error('Unsupported Lua value: ' + v);
  }
  function value() { return token === '{' ? table() : scalar(advance()); }
  function table() {
    eat('{');
    const list = [], fields = Object.create(null);
    while (token !== '}') {
      if (token === '[') {
        eat('[');
        const key = value();
        eat(']');
        eat('=');
        fields[key] = value();
      } else if (/^[A-Za-z_]/.test(token)) {
        const key = advance();
        if (token === '=') { eat('='); fields[key] = value(); }
        else list.push(scalar(key));
      } else {
        list.push(value());
      }
      if (token === ',') eat(',');
      else if (token !== '}') throw new Error('Expected comma or end of table, got ' + token);
    }
    eat('}');
    if (list.length && Object.keys(fields).length) throw new Error('Mixed Lua tables are not supported');
    return list.length ? list : fields;
  }
  return table();
}

function compileStance(stance, data) {
  const rows = {};
  for (const [name, key] of Object.entries(COMBOS)) {
    const shared = key === 'aerial' || key === 'heavy';
    const combo = stance[name] || (shared ? data[stance.WeaponType]?.[name] : null);
    if (!combo) continue;
    rows[key] = {
      ...(combo.Duration != null ? { seconds: combo.Duration } : {}),
      hits: combo.Attacks.flatMap(attack => {
        if (attack.Dmg.length !== attack.Hits.length) throw new Error('Mismatched hit and damage arrays');
        return attack.Dmg.map((percent, i) => {
          const count = attack.Hits[i];
          const procs = [attack.Procs?.[i]].flat().filter(Boolean);
          const type = attack.Types?.[i];
          return {
            percent, count,
            ...(procs.length ? { procs } : {}),
            ...(type === 'Slam' || type === 'Direct Slam' ? { slam: type === 'Slam' ? 'radial' : 'direct' } : {})
          };
        });
      })
    };
  }
  return { weaponType: stance.WeaponType, ...(stance.ConclaveOnly ? { conclaveOnly: true } : {}), rows };
}

function build(wiki, identities) {
  const page = wiki.query.pages.find(page => page.title === 'Module:Stances/data');
  const revision = page.revisions[0];
  const data = parseStanceTable(revision.slots.main.content);
  const entries = {};
  const missing = [];
  for (const {name, id} of identities) {
    if (!data[name]) { missing.push(name); continue; }
    entries[id] = compileStance(data[name], data);
  }
  return {
    version: 1,
    source: { url: 'https://wiki.warframe.com/w/Module:Stances/data', revisionId: revision.revid },
    entries, missing
  };
}
if (require.main === module) {
  const [source, root = path.resolve(__dirname, '..'), output = path.join(root, 'knowledge/generated/melee-stance-combos.json')] = process.argv.slice(2);
  if (!source) throw new Error('Usage: node scripts/compile-stance-combos.js <Wiki API revision JSON> [knowledge root] [output path]');
  const read = filename => JSON.parse(fs.readFileSync(filename, 'utf8'));
  const base = path.join(root, 'knowledge/acquisition/mod');
  const identities = ['standardmod/stance', 'pvpmod'].flatMap(folder => {
    const directory = path.join(base, folder);
    return fs.readdirSync(directory).filter(file => file.endsWith('.json'))
      .flatMap(file => read(path.join(directory, file)));
  })
    .filter(entry => entry.subject?.categoryRefs?.includes('stancemod') && entry.officialUniqueName)
    .map(entry => ({ name: entry.subject.canonical, id: entry.officialUniqueName }));
  const {entries, missing, ...rest} = build(read(source), identities.sort((a, b) => a.name.localeCompare(b.name, 'en')));
  if (missing.length) throw new Error('Stances missing from Wiki data: ' + missing.join(', '));
  fs.writeFileSync(output, JSON.stringify({...rest, entries}, null, 2) + '\n');
  console.log(JSON.stringify({entries: Object.keys(entries).length, missing}));
}
module.exports = { build, parseStanceTable };
