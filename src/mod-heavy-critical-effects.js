'use strict';

const HEAVY_LABEL = /[（(]\s*重击时\s*[x×]\s*\d+(?:\.\d+)?\s*[）)]/gu;
function stripHeavyCriticalQualifier(text) { return String(text||'').replace(HEAVY_LABEL,''); }
// Multipliers qualifying a label are not its primary numeric amount.
function stripModEffectQualifiers(text) {
 return stripHeavyCriticalQualifier(text).replace(/[（(]\s*弓(?:类)?(?:武器)?(?:时)?\s*[x×]\s*\d+(?:\.\d+)?\s*[）)]/gu, '');
}

function normalizeHeavyCriticalEffects(entry) {
 if(entry?.subject?.category!=='mod'||!entry.effects?.length)return entry;
 const effects=entry.effects.map(effect=>({...effect})),removed=new Set();
 let details=[...(entry.effectDetails||[])],changed=false;
 effects.forEach((effect,index)=>{
  if(!['critical-chance','crit-chance'].includes(effect.stat))return;
  const own=`(?:\\{effects\\.${index}\\}|\\{effects\\.${index}\\.amount\\}\\s*\\{effects\\.${index}\\.displayName\\})`;
  const pattern=new RegExp(`${own}\\s*[（(]\\s*重击时\\s*[x×]\\s*(?:\\{effects\\.(\\d+)\\.value\\}|(\\d+(?:\\.\\d+)?))\\s*[）)]`,'gu');
  details=details.map(line=>String(line).replace(pattern,(_token,other,literal)=>{
   const multiplier=other===undefined?Number(literal):effects[Number(other)]?.value;
   if(typeof multiplier!=='number'||!Number.isFinite(multiplier))throw new Error('Invalid heavy critical qualifier: '+entry.id);
   const qualifier=`（重击时×${multiplier}）`;
   effect.displayName=stripHeavyCriticalQualifier(effect.displayName).trim()+qualifier;
   if(other!==undefined)removed.add(Number(other));
   changed=true;return `{effects.${index}}`;
  }));
 });
 if(!changed)return entry;
 // Do not delete a value still serving another expression.
 for(const index of [...removed])if(details.some(line=>new RegExp(`\\{effects\\.${index}(?:\\.|\\})`,'u').test(line)))removed.delete(index);
 const indexes=new Map();let nextIndex=0;
 effects.forEach((_effect,index)=>{if(!removed.has(index))indexes.set(index,nextIndex++);});
 const rewrite=value=>{
  if(typeof value==='string')return value.replace(/\{effects\.(\d+)(?=[.}-])/gu,(token,index)=>{
   if(!indexes.has(Number(index)))throw new Error('Removed heavy multiplier still referenced: '+entry.id);
   return '{effects.'+indexes.get(Number(index));
  });
  if(Array.isArray(value))return value.map(rewrite);
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,rewrite(item)]));
  return value;
 };
 return rewrite({...entry,effects:effects.filter((_effect,index)=>!removed.has(index)),effectDetails:details});
}

module.exports={stripHeavyCriticalQualifier,stripModEffectQualifiers,normalizeHeavyCriticalEffects};
