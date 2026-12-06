'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),uniqueName='/Lotus/Powersuits/DemonFrame/DemonFrameFireBallAugmentCard';
test('reviewed augment catalog preserves installation slot and acquisition document',()=>{
 const rows=require('../scripts/sync-official-mods').compileSupplementalMods([]);
 const found=rows.filter(x=>x.uniqueName===uniqueName);assert.equal(found.length,1);
 const mod=found[0];assert.equal(mod.compatName,'Uriel');assert.equal(mod.rarity,'rare');assert.equal(mod.polarity,'zenurik');assert.equal(mod.reviewRequired,false);assert.equal(mod.status,'complete');assert.match(mod.provenance.acquisitionDocumentRef,/infernum/);
});
test('Infernum shared effect source resolves the official Chinese copy and reviewed numbers',()=>{
 const q=require('../src/mod-effect-query').queryMaintainedModEffect('炼狱的效果是什么',{root});assert.equal(q.canonical,'Infernum');assert.equal(q.maxRank,3);assert.match(q.effects[0],/1500 火焰伤害/);assert.doesNotMatch(q.effects[0],/\|DAMAGE\||审核|模板包含/);
 const doc=require('../src/mod-content').modDocuments(root).get(uniqueName).entry;
 assert.equal(doc.effects[0].stat,'flat-heat-damage');assert.equal(doc.effects[0].value,1500);assert.equal(doc.modAcquisition.generated.wiki.methods.length,2);
 for(const m of doc.modAcquisition.generated.wiki.methods){assert.equal(m.standing,25000);assert.equal(m.requiredLevel,5);assert.equal(m.provenance.source,'current-warframe-wiki');}
});