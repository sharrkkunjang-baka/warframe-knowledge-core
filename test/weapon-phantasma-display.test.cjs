'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildPanelFromWikiAttack, buildWeaponAttackPanels, WIKI_ATTACKS_PATH } = require('../src/weapon-wiki-attacks');

test('幻离子及 Prime 以三个本地化列显示，命中、范围伤害和必定触发各归原攻击段', () => {
  const proc = panel => panel.stats.find(s => s.kind === 'forced-procs')?.value;
  for (const title of ['Phantasma', 'Phantasma Prime']) {
    const [primary, plasma, cluster] = buildWeaponAttackPanels({ title });
    assert.equal(primary.sharedStatsGroup, undefined);
    assert.ok(plasma.sharedStatsGroup);
    assert.equal(cluster.sharedStatsGroup, plasma.sharedStatsGroup);
    assert.deepEqual([primary.title, plasma.title, cluster.title],
      ['自动', '次要射击球体爆炸', '次要射击球体命中']);
    assert.deepEqual([plasma, cluster].map(panel => panel.rows.map(row => row.damage.map(d => [d.canonical, d.amount]))),
      [[[['Impact', 15]], [['Radiation', 73]]], [[['Impact', 3]], [['Radiation', 18]]]]);
    assert.deepEqual([proc(plasma), proc(plasma.rows[1]), proc(cluster), proc(cluster.rows[1])],
      ['冲击', '冲击', '失衡', '冲击']);
  }
});

test('当前武器资料中所有必定触发词都本地化，伤害与控制效果可以并列', () => {
  const { entries } = require(WIKI_ATTACKS_PATH);
  const attacks = Object.values(entries).flatMap(e => [...(e.payload?.Attacks || []), ...(e.supplementalAttacks || [])]);
  const forced = attacks.filter(a => a.ForcedProcs?.length);
  assert.ok(forced.length > 0);
  const proc = attack => buildPanelFromWikiAttack(attack).stats.find(stat => stat.kind === 'forced-procs').value;
  for (const attack of forced) assert.doesNotMatch(proc(attack), /[a-z]/i, attack.AttackName);
  assert.equal(proc({ ForcedProcs: ['DT_IMPACT', 'Stagger', 'Lifted'] }), '冲击、失衡、浮空');
});
