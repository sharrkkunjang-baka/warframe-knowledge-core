'use strict';
const fs=require('fs'),path=require('path');
const ROOT=path.resolve(__dirname,'..');
const {modDocuments}=require('../src/mod-content');
const {normalizeFactionModEffects}=require('../src/mod-faction-effects');
const {normalizeHeavyCriticalEffects}=require('../src/mod-heavy-critical-effects');
const {modEffectLines}=require('../src/mod-effect-template');
const normalize=entry=>normalizeHeavyCriticalEffects(normalizeFactionModEffects(entry));
function repair(apply=false,reportFile){
 const plans=[],records=new Map(),changes=[];
 for(const {file}of modDocuments(ROOT).values())if(!records.has(file)){const source=fs.readFileSync(file,'utf8');records.set(file,{source,raw:JSON.parse(source)});}
 for(const [file,record]of records){const rows=Array.isArray(record.raw)?record.raw:[record.raw];let dirty=false;
  for(let index=0;index<rows.length;index++){
   const entry=rows[index],next=normalize(entry);if(next===entry)continue;
   const numbers=item=>modEffectLines(item).join(' ').match(/\d+(?:\.\d+)?/gu)?.map(Number);
   if(JSON.stringify(numbers(entry))!==JSON.stringify(numbers(next)))throw new Error('Displayed numeric values changed: '+entry.id);
   if(JSON.stringify(normalize(next))!==JSON.stringify(next))throw new Error('Non-idempotent faction normalization: '+entry.id);
   changes.push({file,name:entry.subject.canonical,before:entry.effects,after:next.effects,beforeDetails:entry.effectDetails,details:next.effectDetails});rows[index]=next;dirty=true;
  }
  if(dirty)plans.push({file,source:record.source,content:JSON.stringify(Array.isArray(record.raw)?rows:rows[0],null,2)+'\n'});
 }
 if(apply){const backup=path.join('D:/Warframe-archives','mod-faction-effects-'+new Date().toISOString().replace(/[:.]/g,'-'));
  for(const plan of plans)if(fs.readFileSync(plan.file,'utf8')!==plan.source)throw new Error('Concurrent source edit: '+plan.file);
  for(const plan of plans){const relative=path.relative(ROOT,plan.file);if(relative.startsWith('..')||path.isAbsolute(relative))throw new Error('Invalid target');const destination=path.join(backup,relative);fs.mkdirSync(path.dirname(destination),{recursive:true});fs.copyFileSync(plan.file,destination);fs.writeFileSync(plan.file+'.faction-tmp',plan.content);fs.renameSync(plan.file+'.faction-tmp',plan.file);}
 }
 if(reportFile)fs.writeFileSync(reportFile,JSON.stringify(changes,null,2));
 return {changedFiles:plans.length,changedMods:changes.length,valueOrUnitChanges:0};
}
if(require.main===module){try{console.log(JSON.stringify(repair(process.argv.includes('--apply'),process.argv.find(arg=>arg.startsWith('--report='))?.slice(9))))}catch(error){console.error(error.stack);process.exitCode=1}}
module.exports={repair};
