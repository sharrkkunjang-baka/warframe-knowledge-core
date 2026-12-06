'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createKnowledgeCore } = require('../src/index');
const {
  parseSyndicateSlot,
  isSyndicateGroupModQuery
} = require('../src/syndicate-group-mod-resolver');

const core = createKnowledgeCore({ approvedOnly: false });

test('parseSyndicateSlot 支持阿拉伯数字与中文数字', () => {
  assert.equal(parseSyndicateSlot('1'), 1);
  assert.equal(parseSyndicateSlot('4'), 4);
  assert.equal(parseSyndicateSlot('二'), 2);
  assert.equal(parseSyndicateSlot('肆'), 4);
  assert.equal(parseSyndicateSlot('五'), null);
});

test('isSyndicateGroupModQuery 识别中文数字序号', () => {
  assert.equal(isSyndicateGroupModQuery('wukong集团二'), true);
  assert.equal(isSyndicateGroupModQuery('女枪集团4'), true);
  assert.equal(isSyndicateGroupModQuery('伯斯顿集团卡'), false);
});

test('集团N 解析为对应战甲第 N 张集团 Mod', () => {
  const cases = [
    ['母牛集团四', 'Aegis Gale', '神盾之风', 'Hildryn', 4],
    ['母牛集团4', 'Aegis Gale', '神盾之风', 'Hildryn', 4],
    ['母牛 集团 四', 'Aegis Gale', '神盾之风', 'Hildryn', 4],
    ['摸尸集团3', 'Despoil', '掠夺', 'Nekros', 3],
    ['女枪集团1', 'Ballistic Bullseye', '弹道靶心', 'Mesa', 1],
    ['女枪集团4', "Mesa's Waltz", null, 'Mesa', 4],
    ['电男集团1', 'Shock Trooper', '电击奇兵', 'Volt', 1],
    ['wukong集团二', 'Enveloping Cloud', '包覆游云', 'Wukong', 2],
    ['猴哥集团2', 'Enveloping Cloud', '包覆游云', 'Wukong', 2],
    ['电妹集团4', 'Reverse Rotorswell', '反弹链波', 'Gyre', 4],
    ['dante集团1', 'Noctua Swarm', '夜枭群袭', 'Dante', 1],
    ['蘑菇集团3', 'Reroot Rampage', '菌丝暴动', 'Nokko', 3]
  ];
  for (const [query, canonical, displayName, frame, slot] of cases) {
    const resolved = core.resolveSyndicateGroupMod(query);
    assert.ok(resolved, query);
    assert.equal(resolved.canonical, canonical, query);
    if (displayName) assert.equal(resolved.displayName, displayName, query);
    assert.equal(resolved.frame.canonical, frame, query);
    assert.equal(resolved.slot, slot, query);
    const item = core.resolveItem(query);
    assert.equal(item.kind, 'mod', query);
    assert.equal(item.item.canonical, canonical, query);
    const card = core.getAcquisitionCard(canonical);
    assert.equal(card.kind, 'mod', query);
    assert.ok(card.identity.displayName, query);
  }
});

test('GunFuPvPAugmentCard 不被误判为 PvP 专用 Mod', () => {
  const resolved = core.resolveSyndicateGroupMod('女枪集团4');
  assert.equal(resolved?.canonical, "Mesa's Waltz");
  assert.equal(resolved?.slot, 4);
});

test('无集团N 的战甲别名优先于武器模糊匹配', () => {
  const item = core.resolveItem('摸尸');
  assert.equal(item.kind, 'warframe');
  assert.equal(item.item.name, 'Nekros');
});

test('集团语法诊断区分越界、未知战甲与普通查询', () => {
  assert.equal(core.inspectSyndicateGroupMod('母牛集团五').status, 'slot-out-of-range');
  assert.equal(core.inspectSyndicateGroupMod('不存在战甲集团2').status, 'frame-not-found');
  assert.equal(core.inspectSyndicateGroupMod('神盾之风').status, 'not-syndicate-query');
  assert.equal(core.inspectSyndicateGroupMod('蘑菇集团4').status, 'augment-not-found');
});

test('集团卡关键词不触发集团N 解析', () => {
  assert.equal(core.resolveSyndicateGroupMod('伯斯顿集团卡'), null);
  assert.equal(core.resolveSyndicateGroupMod('集团卡伯斯顿'), null);
});

test('刷命令解析保持 query 原样供上层路由', () => {
  const nekros = core.resolveAcquisitionCommand('刷 摸尸集团3');
  assert.equal(nekros.query, '摸尸集团3');
  assert.equal(nekros.resolution.canonical, 'Despoil');
  assert.equal(core.resolveAcquisitionCommand('刷 dante集团1').resolution.canonical, 'Noctua Swarm');
  assert.equal(core.resolveAcquisitionCommand('刷 蘑菇集团3').resolution.canonical, 'Reroot Rampage');
  assert.equal(core.resolveAcquisitionCommand('刷 摸尸').query, '摸尸');
});

test('重做技能以官方效果标签匹配，不依赖旧资源名', () => {
  for (const query of ['猴子集团1', 'wukong集团一', '猴哥集团1']) {
    const resolved = core.resolveSyndicateGroupMod(query);
    assert.equal(resolved?.canonical, 'Celestial Stomp', query);
    assert.equal(resolved?.slot, 1, query);
    assert.equal(core.resolveItem(query).item.canonical, 'Celestial Stomp', query);
    assert.equal(core.getAcquisitionCard(resolved.canonical).identity.displayName, '天圣践踏', query);
  }
});
