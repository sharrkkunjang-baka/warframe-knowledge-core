'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {buildWeaponAttackPanels,resolvePanelTitle,buildExportSupplementalAttacks,buildSupplementalPanelsFromExport}=require('../src/weapon-wiki-attacks');
test('spool titles use owner terminology before generic primary trigger handling',()=>{
 assert.equal(resolvePanelTitle({AttackIndex:1,AttackName:'Single Pellet'},{Trigger:'Auto-Spool'}),'未预热');
 assert.equal(resolvePanelTitle({AttackIndex:2,AttackName:'Fully Spooled'},{Trigger:'Auto-Spool'}),'预热完成');
});
test('all maintained Kohm and Kohmak variants use initial and fully spooled titles',()=>{
 for(const title of ['Kohm','Kuva Kohm','Kohmak','Twin Kohmak']) {
  const panels=buildWeaponAttackPanels({title});
  assert.deepEqual(panels.map(p=>p.title),['未预热','预热完成'],title);
  assert.ok(panels[1].damage.length,'source damage stays complete');
 }
});
test('export impact never declares radial damage for either spooling or ordinary modes',()=>{
 const weapon={behaviours:[{impact:{DT_SLASH:9,DT_IMPACT:3,DT_PUNCTURE:3,procChance:0.69}}]};
 for(const meta of [{Trigger:'Auto-Spool',Attacks:[{AttackName:'Single Pellet'},{AttackName:'Fully Spooled'}]},{Trigger:'Auto-Spool'},{}]) {
  assert.deepEqual(buildExportSupplementalAttacks(weapon,meta),[]);
  assert.deepEqual(buildSupplementalPanelsFromExport(weapon,meta),[]);
 }
});
