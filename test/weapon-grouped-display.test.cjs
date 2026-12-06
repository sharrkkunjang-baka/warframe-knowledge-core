'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {buildWeaponAttackPanels, compactWeaponPanels} = require('../src/weapon-wiki-attacks');

test('orb family preserves fusion and explosion identities and localizes sustained damage', () => {
  for (const title of ['Synoid Simulor','Simulor']) {
    const panels = buildWeaponAttackPanels({title});
    const sections = panels.flatMap(p=>[p,...(p.rows||[])]);
    assert.equal(sections.find(r=>r.attackName==='Orb Merging Damage').title,'球体融合伤害',title);
    assert.equal(sections.find(r=>r.attackName==='Orb Explosion').title,'球体爆炸',title);
    assert.ok(panels.flatMap(p=>p.rows||[]).every(r=>r.damage.length), 'no empty direct-hit heading');
    if (title==='Synoid Simulor') {
      assert.ok(panels.some(p=>p.title==='满融合球体持续伤害'),title);
      const main = panels.find(p=>p.rows?.some(r=>r.attackName==='Orb Merging Damage'));
      assert.deepEqual(main.rows.map(r=>r.damage[0].amount),[125,240]);
    }
  }
});

test('ordinary damaging direct hits remain when grouping their explosions', () => {
  const panels = compactWeaponPanels([
    {attackIndex:1,title:'test',attackName:'Primary',shotType:'Projectile',damage:[{canonical:'Impact',amount:10}],stats:[]},
    {attackIndex:2,parentAttackIndex:1,title:'explosion',attackName:'Explosion',shotType:'AoE',damage:[{canonical:'Blast',amount:20}],stats:[]}
  ]);
  assert.equal(panels[0].rows[0].title,'直接命中');
  assert.equal(panels[0].rows[0].damage[0].amount,10);
  assert.equal(panels[0].rows[1].damage[0].amount,20);
});

test('grouped DTO keeps parent-equal values for later sibling resets', () => {
  const stat=value=>({kind:'crit',label:'暴击几率',value});
  const panels=compactWeaponPanels([
    {attackIndex:1,title:'test',attackName:'Primary',damage:[],stats:[stat('0%')]},
    {attackIndex:2,parentAttackIndex:1,attackName:'First',damage:[],stats:[stat('14%')]},
    {attackIndex:3,parentAttackIndex:1,attackName:'Second',damage:[],stats:[stat('0%')]}
  ]);
  assert.deepEqual(panels[0].rows.map(r=>r.stats[0].value),['14%','0%']);
});
