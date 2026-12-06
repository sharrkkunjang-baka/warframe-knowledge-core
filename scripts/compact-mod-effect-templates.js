'use strict';
const fs=require('node:fs'),path=require('node:path');
const ROOT=path.resolve(__dirname,'..');
const {files}=require('../src/mod-content');
const {modEffectLines,compactModEffectTemplates}=require('../src/mod-effect-template');
const {bindLiteralModEffectLabels}=require('../src/mod-literal-effect-labels');
function compact(apply=false){
 const plans=[];let count=0,lines=0,spacingOnlyChanges=0;const skipped=[];
 for(const file of files(path.join(ROOT,'knowledge/acquisition/mod'))){
  const source=fs.readFileSync(file,'utf8'),raw=JSON.parse(source),rows=Array.isArray(raw)?raw:[raw];let dirty=false;
  for(let index=0;index<rows.length;index++){
   const entry=rows[index];if(entry.subject?.category!=='mod')continue;count++;
   let next;try{modEffectLines(entry);next=compactModEffectTemplates(entry);}catch(error){skipped.push({file:path.relative(ROOT,file),id:entry.id,error:error.message});continue;}if(next===entry)continue;
   const before=modEffectLines(bindLiteralModEffectLabels(entry)),after=modEffectLines(next);
   if(JSON.stringify(before.map(line=>line.replace(/\s/gu,'')))!==JSON.stringify(after.map(line=>line.replace(/\s/gu,''))))throw new Error('Rendered wording changed: '+entry.id);
   if(JSON.stringify(before)!==JSON.stringify(after))spacingOnlyChanges++;
   lines+=next.effectDetails.filter((line,i)=>line!==entry.effectDetails[i]).length;
   rows[index]=next;dirty=true;
  }
  if(dirty)plans.push({file,source,content:(JSON.stringify(Array.isArray(raw)?rows:rows[0],null,2)+'\n').replace(/\n/g,source.includes('\r\n')?'\r\n':'\n')});
 }
 if(apply){
  const backup=path.join('D:/Warframe-archives','mod-template-compact-'+new Date().toISOString().replace(/[:.]/g,'-'));
  for(const plan of plans)if(fs.readFileSync(plan.file,'utf8')!==plan.source)throw new Error('Concurrent edit: '+plan.file);
  for(const plan of plans){const relative=path.relative(ROOT,plan.file);if(relative.startsWith('..')||path.isAbsolute(relative))throw new Error('Invalid target');const copy=path.join(backup,relative);fs.mkdirSync(path.dirname(copy),{recursive:true});fs.copyFileSync(plan.file,copy);fs.writeFileSync(plan.file+'.compact-tmp',plan.content);fs.renameSync(plan.file+'.compact-tmp',plan.file);}
 }
 return {scanned:count,changedFiles:plans.length,changedLines:lines,spacingOnlyChanges,meaningChanges:0,skipped};
}
if(require.main===module){try{console.log(JSON.stringify(compact(process.argv.includes('--apply'))))}catch(error){console.error(error.stack);process.exitCode=1}}
module.exports={compact};
