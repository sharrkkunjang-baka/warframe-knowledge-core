'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createKnowledgeCore} = require('../src');
const core = createKnowledgeCore();

const furisMembers = ['Furis', 'MK1-Furis'];
const afurisMembers = ['Afuris', 'Afuris Prime', 'Dex Furis'];
function assertFamily(query, members) {
  assert.deepEqual(new Set(core.getWeaponVariantFamily(query).members.map(x => x.canonical)), new Set(members), query);
}

test('reviewed weapon families use stable identities before English name stripping', () => {
  for (const canonical of [...furisMembers, ...afurisMembers]) {
    const weapon = core.officialWeapons.weapons.find(x => x.canonical === canonical);
    for (const query of [weapon.uniqueName, weapon.canonical, weapon.displayName]) {
      assertFamily(query, furisMembers.includes(canonical) ? furisMembers : afurisMembers);
      assert.equal(core.getWeaponVariantFamily(query).identity.uniqueName, weapon.uniqueName, query);
    }
  }
});

test('acquisition cards keep single and dual weapon variants separate', () => {
  for (const canonical of [...furisMembers, ...afurisMembers]) {
    const card = core.getAcquisitionCard(canonical);
    assert.ok(card, canonical);
    const members = furisMembers.includes(canonical) ? furisMembers : afurisMembers;
    assert.deepEqual(new Set(card.variants.map(x => x.canonical)), new Set(members), canonical);
    assert.equal(card.variants.filter(x => x.current).length, 1, canonical);
    assert.equal(card.variants.find(x => x.current).canonical, canonical);
  }
});

test('Prime intent does not leak from the dual weapons to the single weapon', () => {
  assert.equal(core.resolvePrimeVariantIntent('Furis').prime, null);
  for (const canonical of afurisMembers) {
    assert.equal(core.resolvePrimeVariantIntent(canonical).prime.canonical, 'Afuris Prime', canonical);
  }
});

test('existing reviewed and name-derived families keep their members', () => {
  assertFamily('Braton', ['Braton', 'MK1-Braton', 'Braton Prime', 'Braton Vandal']);
  assertFamily('Machete', ['Machete', 'Prisma Machete', 'Machete Wraith']);
});
