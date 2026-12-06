'use strict';
// Shared wording is owned solely by knowledge/mod-sets/*.json.
const fs=require('node:fs'),path=require('node:path');
const {modDocuments}=require('../src/mod-content');
const {resolveModSet}=require('../src/mod-set-content');
const ROOT=path.resolve(__dirname,'..');
function build(checkOnly=false){
 const shared=new Map();
 for(const name of fs.readdirSync(path.join(ROOT,'knowledge/mod-sets'))){
  if(!name.endsWith('.json'))continue;
  const relative='knowledge/mod-sets/'+name,value=JSON.parse(fs.readFileSync(path.join(ROOT,relative),'utf8'));
  if(value.kind!=='mod-set'||!value.setBonusDetails?.length||shared.has(value.family))throw new Error('Invalid or duplicate shared set: '+name);
  shared.set(value.family,relative);
 }
 const changed=[],families=new Set();let members=0;
 for(const doc of modDocuments(ROOT).values()){
  if(!doc.entry.setFamily)continue;
  const ref=shared.get(doc.entry.setFamily);if(!ref)throw new Error('Missing shared set '+doc.entry.setFamily);
  families.add(doc.entry.setFamily);members++;
  resolveModSet({...doc.entry,setBonusRef:ref},ROOT);
  const categoryRefs=require('../src/mod-effect-categories').normalizeEffectCategoryRefs({...doc.entry,setBonusRef:ref});
  if(doc.entry.setBonusRef===ref&&!doc.entry.setBonusDetails&&!doc.entry.setBonusEvidence&&!doc.entry.setBonusReviewStatus&&JSON.stringify(categoryRefs)===JSON.stringify(doc.entry.subject?.categoryRefs||[]))continue;
  changed.push(path.relative(ROOT,doc.file));
  if(!checkOnly){
   const raw=JSON.parse(fs.readFileSync(doc.file,'utf8'));
   const entry=(Array.isArray(raw)?raw:[raw]).find(row=>row.id===doc.entry.id);
   entry.setBonusRef=ref;delete entry.setBonusDetails;delete entry.setBonusEvidence;delete entry.setBonusReviewStatus;
   entry.subject.categoryRefs=categoryRefs;
   fs.writeFileSync(doc.file,JSON.stringify(raw,null,2)+'\n');
  }
 }
 return {families:families.size,members,changed:changed.length};
}
if(require.main===module){try{const report=build(process.argv.includes('--check'));console.log(JSON.stringify(report));if(process.argv.includes('--check')&&report.changed)process.exitCode=1}catch(error){console.error(error.stack);process.exitCode=1}}
module.exports={build};
