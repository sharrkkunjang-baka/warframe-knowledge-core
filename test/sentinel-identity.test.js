'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createKnowledgeCore } = require('../src');
const { SENTINELS } = require('../src/sentinel-acquisition');
const core = createKnowledgeCore({ approvedOnly: false });
const identities = core.listEquipmentIdentities();
const officialSentinels = require('../node_modules/warframe-items/data/json/Sentinels.json');
test('all sentinel acquisition identities and recipes match the equipment registry', () => {
  for (const sentinel of SENTINELS) {
    const identity = identities.find(item => item.canonical === sentinel.canonical);
    assert.ok(identity?.uniqueName, sentinel.canonical);
    for (const query of [sentinel.displayName, sentinel.canonical]) {
      const acquisition = core.getAcquisition(query);
      assert.equal(acquisition.entry.subject.officialUniqueName, identity.uniqueName, query);
      const card = core.getAcquisitionCard(query);
      assert.equal(card.identity.uniqueName, identity.uniqueName, query);
      assert.ok(card.sections.acquisition.length, query);
      const item = officialSentinels.find(item => item.uniqueName === identity.uniqueName);
      const ingredients = (item?.components || []).filter(part => part.name !== 'Blueprint');
      assert.equal(card.recipes[0]?.ingredients.length || 0, ingredients.length, query + ' recipe');
      if (ingredients.length) assert.equal(card.recipes[0].uniqueName, identity.uniqueName, query);
    }
  }
});
