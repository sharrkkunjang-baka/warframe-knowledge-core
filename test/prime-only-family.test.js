'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createRivenWeaponResolver, normalizeName} = require('../src/riven-weapon-resolver');
const official = require('../knowledge/generated/official-weapons.json');
const market = require('../knowledge/supplemental/riven-market-weapons.json');
const resolver = createRivenWeaponResolver(official, {}, market);
test('all Prime-only families resolve suffix-free Chinese, English, pinyin and stat prefixes', () => {
  const ordinary = [...official.weapons, ...(official.excludedWeapons || [])].filter(x => !/\sprime$/iu.test(x.canonical || ''));
  const eligible = resolver.identities.filter(x => /\sprime$/iu.test(x.canonical) && !ordinary.some(y => normalizeName(y.canonical) === normalizeName(x.canonical.replace(/\s*prime$/iu, '')) || normalizeName(y.displayName) === normalizeName(x.displayName.replace(/\s*prime$/iu, ''))));
  assert.ok(eligible.length >= 3);
  for (const identity of eligible) {
    for (const name of [identity.displayName, identity.canonical]) {
      const base = name.replace(/\s*prime$/iu, '').trim();
      for (const query of [base, name, base + 'p']) assert.equal(resolver.resolve(query)?.officialUniqueName, identity.officialUniqueName, query);
      const prefix = resolver.resolvePrefix(base + '暴伤');
      assert.equal(prefix?.resolution.officialUniqueName, identity.officialUniqueName, base);
      assert.equal(prefix.remainder, '暴伤');
    }
  }
  assert.equal(resolver.resolve('shougezhe').canonical, 'Reaper Prime');
  console.log('Prime-only families:', eligible.map(x => x.displayName).join('、'));
});
test('ordinary base and explicit Prime keep distinct identities', () => {
  for (const [base, prime] of [['野猪', 'Boar'], ['布莱顿', 'Braton'], ['鲮鲤剑', 'Pangolin Sword']]) {
    assert.equal(resolver.resolve(base)?.canonical, prime);
    assert.match(resolver.resolve(base + ' Prime')?.canonical || '', /Prime$/);
  }
});
test('derived aliases do not override literal names or hide genuine collisions', () => {
  const rows = [
    {canonical:'Alpha Prime',displayName:'共同 Prime',uniqueName:'/Lotus/A',omegaAttenuation:1},
    {canonical:'Beta Prime',displayName:'共同 Prime',uniqueName:'/Lotus/B',omegaAttenuation:1},
    {canonical:'Gamma',displayName:'字面名',uniqueName:'/Lotus/C',omegaAttenuation:1}
  ];
  const entries = rows.map((x,i)=>({canonical:x.canonical,gameRef:x.uniqueName,slug:'test'+i,group:'melee',rivenType:'melee',disposition:1}));
  const r = createRivenWeaponResolver({weapons:rows}, {Gamma:['Alpha']}, {entries});
  assert.equal(r.resolve('共同').ambiguous.length, 2);
  assert.equal(r.resolve('Alpha').canonical, 'Gamma');
  assert.equal(r.resolve('Beta').canonical, 'Beta Prime');
});