'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const core = require('../src').createKnowledgeCore({ root, approvedOnly: false });

test('acquisition gives full official names priority over cross-domain and variant nicknames', () => {
  for (const [query, canonical] of Object.entries({
    '加速': 'Quickening', 'Quickening': 'Quickening', '膛线': 'Serration',
    '食人女魔': 'Ogris', '努寇微波枪': 'Nukor',
    '神经传感器': 'Neural Sensors', '夜灵晶体': 'Eidolon Lens',
    '主要·无情': 'Primary Merciless'
  })) {
    assert.equal(core.getAcquisition(query)?.resolution?.canonical, canonical, query);
    const card = core.getAcquisitionCard(query);
    if (card) assert.equal(card.identity?.canonical, canonical, `card:${query}`);
  }
});

test('nickname-only and partial inputs retain their existing layered routing', () => {
  for (const [query, canonical] of Object.entries({
    '加速娃': 'Nova', '减速娃': 'Nova', 'Nova': 'Nova',
    '咖喱': 'Excalibur', '水晶': 'Citrine', '赤毒食人女魔': 'Kuva Ogris',
    '女魔': 'Kuva Ogris', '主要无情': 'Primary Merciless'
  })) assert.equal(core.getAcquisition(query)?.resolution?.canonical, canonical, query);
});
