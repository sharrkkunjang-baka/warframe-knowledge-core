'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {modDocuments,externalizeModCatalog,externalizeModAssetManifest}=require('../src/mod-content');
const {normalizeModEffectFields}=require('../src/mod-effect-fields');
const {structureModProse}=require('../src/mod-prose-fields');
const {modEffectLines}=require('../src/mod-effect-template');
const ROOT=path.resolve(__dirname,'..');
const slug=family=>family.toLowerCase().replace(/'/gu,'').replace(/[^a-z0-9]+/gu,'-').replace(/^-|-$/gu,'');
function repair(options={}) {
 const documents=modDocuments(ROOT), files=new Map(),groups=new Map(),plans=[],diffs=[],unknown=[];
 for(const doc of documents.values()){
  if(!files.has(doc.file)){const source=fs.readFileSync(doc.file,'utf8');files.set(doc.file,{source,raw:JSON.parse(source)});}
  if(!doc.entry.setFamily)continue;
  const group=groups.get(doc.entry.setFamily)||[];group.push(doc.entry);groups.set(doc.entry.setFamily,group);
 }
 for(const [family,members]of groups){
  const relative=`knowledge/mod-sets/${slug(family)}.json`,file=path.join(ROOT,relative);
  if(!fs.existsSync(file)){
   const variants=new Map();
   for(const member of members){
    const details=(member.setBonusDetails||[]).map(line=>String(line).trim());
    const key=JSON.stringify(details);variants.set(key,details);
   }
   if(variants.size!==1||![...variants.values()][0].length)throw new Error('Conflicting set definitions: '+family);
   const representative=members[0];
   const value={schemaVersion:1,id:'mod-set.'+slug(family),kind:'mod-set',family,setBonusDetails:[...variants.values()][0],reviewStatus:representative.setBonusReviewStatus||'approved',evidence:representative.setBonusEvidence||null};
   plans.push({file,source:null,content:JSON.stringify(value,null,2)+'\n'});
  } else {
   const value=JSON.parse(fs.readFileSync(file,'utf8'));
   if(value.kind!=='mod-set'||value.family!==family||!value.setBonusDetails?.length)throw new Error('Invalid shared set '+file);
  }
 }
 for(const [file,record]of files){
  const rows=Array.isArray(record.raw)?record.raw:[record.raw];
  for(let index=0;index<rows.length;index++){
   const old=rows[index];if(old.subject?.category!=='mod')continue;
   const before=modEffectLines(old);
   let next=old;
   if((old.effects||[]).some(effect=>/(?:^|-)effect-\d+$/u.test(effect.stat)))next=structureModProse(next).entry;
   next=normalizeModEffectFields(next);
   const result=structureModProse(next);next=result.entry;
   unknown.push(...result.unresolved.map(issue=>({id:old.id,...issue})));
   if(next.setFamily){
    next={...next,setBonusRef:`knowledge/mod-sets/${slug(next.setFamily)}.json`};
    delete next.setBonusDetails;delete next.setBonusReviewStatus;delete next.setBonusEvidence;
   }
   const after=modEffectLines(next);
   if(before.join('\n')!==after.join('\n'))diffs.push({id:old.id,before,after});
   // A second pass must be stable: synchronization must not keep rewriting data.
   const again=structureModProse(normalizeModEffectFields(next)).entry;
   if(JSON.stringify(again)!==JSON.stringify(next))throw new Error('Non-idempotent fields: '+old.id);
   if((next.effects||[]).some(effect=>/\d/u.test(require('../src/mod-heavy-critical-effects').stripHeavyCriticalQualifier(effect.displayName))||/(?:^|-)effect-\d+$/u.test(effect.stat)))throw new Error('Unsplit field: '+old.id);
   if(after.some(line=>/\{effects(?:\.|\})/u.test(line)))throw new Error('Unresolved variable: '+old.id);
   rows[index]=next;
  }
  const content=JSON.stringify(record.raw,null,2)+'\n';
  // Keep the original file byte-for-byte unless its parsed content changed.
  if(JSON.stringify(JSON.parse(record.source))!==JSON.stringify(record.raw))plans.push({file,source:record.source,content});
 }
 // Catalogs and card manifests keep only references. Refresh moved paths by
 // stable official identity alongside the authoritative document migration.
 for(const file of [path.join(ROOT,'knowledge/categories/official.json'),
   'D:/Warframe/warframe-content/images/wiki-mod-card-images/manifest.json',
   'D:/Warframe/warframe-content/images/reviewed-mod-card-images/manifest.json',
   'D:/Warframe/warframe-content/images/mod-card-images/manifest.json']){
  if(!fs.existsSync(file))continue;
  const source=fs.readFileSync(file,'utf8'),value=JSON.parse(source);
  const next=Array.isArray(value.mods)?externalizeModCatalog(value,ROOT,documents):externalizeModAssetManifest(value,ROOT,documents);
  if(JSON.stringify(value)!==JSON.stringify(next))plans.push({file,source,content:JSON.stringify(next,null,2)+'\n'});
 }
 if(unknown.length)throw new Error('Unclassified numeric prose: '+JSON.stringify(unknown));
 if(options.apply){
  const backup=path.join('D:/Warframe-archives','mod-fields-and-sets-'+new Date().toISOString().replace(/[:.]/gu,'-'));
  fs.mkdirSync(backup,{recursive:true});
  for(const plan of plans){if(plan.source!==null&&fs.readFileSync(plan.file,'utf8')!==plan.source)throw new Error('Source changed while planning: '+plan.file);}
  for(const plan of plans){
   if(plan.source!==null){const relative=path.relative('D:/Warframe',plan.file);if(relative.startsWith('..')||path.isAbsolute(relative))throw new Error('Unexpected backup path: '+plan.file);const destination=path.join(backup,relative);fs.mkdirSync(path.dirname(destination),{recursive:true});fs.copyFileSync(plan.file,destination);}
   fs.mkdirSync(path.dirname(plan.file),{recursive:true});const temporary=plan.file+'.fields-tmp';fs.writeFileSync(temporary,plan.content);fs.renameSync(temporary,plan.file);
  }
 }
 const report={mods:documents.size,families:groups.size,changed:plans.length,descriptionChanges:diffs.length,unknown:unknown.length};
 if(options.report)fs.writeFileSync(options.report,JSON.stringify({report,diffs},null,2));
 return report;
}
if(require.main===module){try{console.log(JSON.stringify(repair({apply:process.argv.includes('--apply'),report:process.argv.find(arg=>arg.startsWith('--report='))?.slice(9)})))}catch(error){console.error(error.stack);process.exitCode=1}}
module.exports={repair};
