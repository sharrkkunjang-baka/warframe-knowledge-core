'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createResolver, textScore, phoneticScore } = require('../src/resolver');

test('Chinese phonetic prefixes cannot end inside a candidate syllable', () => {
  const resolve = createResolver({});
  for (const [query, alias] of [['护甲', '胡椒鱼饵'], ['暴露', '暴乱-848']]) {
    assert.equal(textScore(query, alias), -Infinity);
    assert.equal(phoneticScore(query, alias), -Infinity);
    assert.equal(resolve(query, { candidates: [{ alias, canonical: alias, category: 'item', priority: 40 }] }), null);
  }
});

test('exact Chinese, complete homophones and Latin pinyin prefixes remain supported', () => {
  const resolve = createResolver({});
  const candidates = [{ alias: '胡椒鱼饵', canonical: 'Peppered Bait', category: 'item', priority: 40 }];
  for (const query of ['胡椒鱼饵', '胡椒', '湖椒', 'hujiao', 'hujiaoyuer']) {
    assert.equal(resolve(query, { candidates })?.canonical, 'Peppered Bait', query);
  }
});

test('real catalog does not resolve armor or exposure to unrelated equipment', () => {
  const core = require('../src').createKnowledgeCore();
  assert.notEqual(core.resolveName('护甲')?.canonical, 'Peppered Bait');
  assert.notEqual(core.resolveName('暴露')?.canonical, 'Riot-848');
});
