'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {buildWeaponAttackPanels,buildExportSupplementalAttacks,WIKI_ATTACKS_PATH}=require('../src/weapon-wiki-attacks');
const data=JSON.parse(fs.readFileSync(WIKI_ATTACKS_PATH,'utf8'));
const detrons=Object.values(data.entries).filter(e=>['Detron','Mara Detron','Tenet Detron'].includes(e.canonical));
test('old persisted export-impact records are ignored',()=>{
 const stale=structuredClone(data),entry=stale.entries[detrons.find(e=>e.canonical==='Detron').uniqueName];
 entry.supplementalAttacks=[{AttackIndex:'export-impact-1',AttackName:'Radial Attack',ShotType:'AoE',Damage:{DT_SLASH:5,DT_IMPACT:5,DT_PUNCTURE:5},source:'DE ExportWeapons'}];
 const original=fs.readFileSync;
 fs.readFileSync=function(file,...args){if(String(file)===WIKI_ATTACKS_PATH)return JSON.stringify(stale);return original.call(this,file,...args);};
 try{const panels=buildWeaponAttackPanels({title:'Detron'});assert.equal(panels.length,1);assert.equal(panels[0].damage[0].amount,40);}finally{fs.readFileSync=original;}
});
test('all Detron variants retain only their actual Wiki firing modes',()=>{
 assert.equal(detrons.length,3);
 for(const e of detrons){const panels=buildWeaponAttackPanels({title:e.canonical});assert.equal(panels.length,e.payload.Attacks.length,e.canonical);assert.ok(panels.every(p=>p.shotType!=='AoE'),e.canonical);}
});
test('impact-only export records cannot create an AoE, regardless of damage type or weapon mode',()=>{
 for(const Damage of [{DT_RADIATION:500},{DT_IMPACT:5,DT_PUNCTURE:5,DT_SLASH:5},{DT_EXPLOSION:100}]){
  assert.deepEqual(buildExportSupplementalAttacks({behaviours:[{impact:Damage}]}),[]);
 }
});
test('catalog cleanup retains every Wiki radial attack and excludes all legacy generated impacts',()=>{
 let radial=0;
 for(const e of Object.values(data.entries)){
  assert.ok(!(e.supplementalAttacks||[]).some(a=>a.source==='DE ExportWeapons'&&/^export-impact-/.test(String(a.AttackIndex))),e.canonical);
  const attacks=e.payload?.Attacks||[];if(!attacks.some(a=>a.ShotType==='AoE'))continue;
  radial+=attacks.filter(a=>a.ShotType==='AoE').length;
 }
 for(const title of ['Zarr','Ogris','Kuva Bramma']) {
  const panels=buildWeaponAttackPanels({title});
  const sections=panels.flatMap(p=>[p,...(p.rows||[]),...(p.variants||[])]);
  const entry=Object.values(data.entries).find(e=>e.canonical===title);
  assert.ok(entry.payload.Attacks.some(a=>a.ShotType==='AoE'&&sections.some(p=>p.attackName===a.AttackName)),title);
 }
 assert.ok(radial>50);console.log('Wiki radial attacks retained:',radial);
});
