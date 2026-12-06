'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildWeaponInfo, resolvePanelTitle, WIKI_ATTACKS_PATH } = require('../src/weapon-wiki-attacks');
const { entries: wiki } = require(WIKI_ATTACKS_PATH);
const { entries: overrides } = require('../knowledge/supplemental/weapon-attack-overrides.json');
const { weapons } = require('../knowledge/generated/official-weapons.json');

test('开火类型兼容大小写、复合触发及官方导出的分隔符', () => {
  const primary = { AttackIndex: 1, AttackName: 'Normal Attack' };
  const cases = {
    Duplex: '双发',
    CHARGE: '蓄力',
    SEMI_AUTO: '半自动',
    'Auto / Charge': '全自动 / 蓄力',
    ' Semi /Mag Burst ': '半自动 / 整匣连发',
    'Held / Semi': '连射 / 半自动',
    'Auto / Active': '全自动 / 手动引爆'
  };
  for (const [Trigger, expected] of Object.entries(cases)) {
    assert.equal(resolvePanelTitle(primary, { Trigger }), expected, Trigger);
  }
});

test('攻击段保留实际动作，整匣连发和普通连发有区别', () => {
  const title = (AttackName, Trigger) => resolvePanelTitle({ AttackName, Trigger, AttackIndex: 2 });
  assert.equal(title('Cube (direct hit)'), '能量方块直接命中');
  assert.equal(title('Cube (shot by player)'), '射击能量方块引爆');
  assert.equal(title('Burst Shot', 'Mag Burst'), '整匣连发');
  assert.equal(title('2nd Attack'), '第2段攻击');
  assert.equal(title('Buckshot', 'Auto Charge'), '蓄力');
  assert.equal(resolvePanelTitle({ AttackName: 'Quick Shot', ChargeTime: 0.5 }), '蓄力');
  assert.equal(title('Stormpath Slide Attack'), '暴风之道滑行攻击');
});

test('武器百科整库面板和子段标题不回退到英文', () => {
  const identities = new Map([
    ...Object.entries(wiki),
    ...Object.entries(overrides),
    ...weapons.map(row => [row.uniqueName, row])
  ]);
  const english = [];
  let scanned = 0;
  const check = (item, location) => {
    if (item.title !== '平A' && /[A-Za-z]/.test(item.title)) english.push(location + '：' + item.title);
    for (const child of [...(item.rows || []), ...(item.variants || [])]) check(child, location);
  };
  for (const [uniqueName, row] of identities) {
    const name = row.displayName || row.canonical || row.title || uniqueName;
    const info = buildWeaponInfo({ officialUniqueName: uniqueName, subject: { canonical: row.canonical, displayName: name } });
    const panels = [...info.panels, ...(info.incarnonPanel ? [info.incarnonPanel] : [])];
    if (!panels.length) continue;
    scanned++;
    for (const panel of panels) check(panel, name);
  }
  assert.ok(scanned > 500, '全库扫描必须覆盖 Wiki、审核补充和最终导出回退的武器');
  assert.deepEqual(english, [], '请补齐以下武器和原始标题：\n' + english.join('\n'));
});
