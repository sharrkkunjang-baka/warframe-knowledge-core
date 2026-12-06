'use strict';
const fs=require('node:fs'), path=require('node:path');
const ROOT=path.resolve(__dirname,'..');
function jsonFiles(dir){if(!fs.existsSync(dir))return [];return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?jsonFiles(path.join(dir,e.name)):e.name.endsWith('.json')?[path.join(dir,e.name)]:[]);}
function planPrimeModLocations(root=ROOT){
 const standard=path.join(root,'knowledge/acquisition/mod/standardmod'), prime=path.join(root,'knowledge/acquisition/mod/primemod');
 const moves=[];
 for(const file of jsonFiles(standard)){
  const before=fs.readFileSync(file,'utf8'),raw=JSON.parse(before),rows=Array.isArray(raw)?raw:[raw];
  const isPrime=e=>e.subject?.category==='mod'&&(/^(?:Primed\s)|\sPrime$/iu.test(e.subject.canonical||'')||e.modAcquisition?.generated?.identity?.variant==='prime');
  if(!rows.some(isPrime))continue;
  if(!rows.every(isPrime))throw Error('Mixed variant document: '+file);
  const relative=path.relative(standard,file), dest=path.resolve(prime,relative);
  if(!dest.startsWith(prime+path.sep)||!path.resolve(file).startsWith(standard+path.sep))throw Error('Move escaped Mod directory');
  if(fs.existsSync(dest))throw Error('Prime target already exists: '+dest);
  const next=rows.map(e=>{const refs=e.subject.categoryRefs||[];const entry={...e,subject:{...e.subject,categoryRefs:[...new Set(refs.map(x=>x==='standardmod'?'primemod':x).concat('primemod'))]}};
   if(entry.modAcquisition?.generated?.identity)entry.modAcquisition={...entry.modAcquisition,generated:{...entry.modAcquisition.generated,identity:{...entry.modAcquisition.generated.identity,variant:'prime',typeFolder:relative.split(path.sep)[0]}}};
   if(entry.tags)entry.tags=entry.tags.map(x=>x==='standard-mod'?'prime-mod':x);return entry;});
  let content=JSON.stringify(Array.isArray(raw)?next:next[0],null,2)+'\n';if(before.includes('\r\n'))content=content.replace(/\n/g,'\r\n');
  moves.push({file,dest,before,content,from:path.relative(root,file).replace(/\\/g,'/'),to:path.relative(root,dest).replace(/\\/g,'/')});
 }
 return {root,moves};
}
function applyPrimeModLocations(plan){
 const backup=path.resolve(plan.root,'../../Warframe-archives','prime-mod-locations-'+Date.now());
 const changes=[];
 // References are persisted in the knowledge exports and card manifests.
 const scopes=[path.join(plan.root,'knowledge'),path.join(plan.root,'generated'),path.join(plan.root,'dist'),path.resolve(plan.root,'../warframe-content/images')];
 const moving=new Set(plan.moves.map(m=>m.file));
 for(const file of scopes.flatMap(jsonFiles)){
  if(moving.has(file))continue;
  const before=fs.readFileSync(file,'utf8');let after=before;
  for(const move of plan.moves)after=after.split(move.from).join(move.to);
  if(after!==before)changes.push({file,before,content:after});
 }
 for(const move of plan.moves)if(fs.readFileSync(move.file,'utf8')!==move.before||fs.existsSync(move.dest))throw Error('Source changed during migration');
 for(const change of [...changes,...plan.moves]){const saved=path.join(backup,path.relative(path.resolve(plan.root,'..'),change.file));fs.mkdirSync(path.dirname(saved),{recursive:true});fs.writeFileSync(saved,change.before);}
 for(const move of plan.moves){fs.mkdirSync(path.dirname(move.dest),{recursive:true});fs.writeFileSync(move.dest,move.content);}
 for(const c of changes)fs.writeFileSync(c.file,c.content);
 for(const move of plan.moves)fs.unlinkSync(move.file);
 return {moved:plan.moves.length,referencesUpdated:changes.length,backup};
}
function run(argv=process.argv.slice(2)){const plan=planPrimeModLocations();console.log(JSON.stringify(plan.moves.map(m=>({from:m.from,to:m.to})),null,2));if(argv.includes('--apply'))console.log(JSON.stringify(applyPrimeModLocations(plan)));else console.log('dry-run moves='+plan.moves.length);return plan;}
if(require.main===module)run();
module.exports={planPrimeModLocations,applyPrimeModLocations,run};

