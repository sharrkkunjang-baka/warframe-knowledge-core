'use strict';
const fs=require('node:fs');
const path=require('node:path');
let cached;
const normalize=value=>String(value||'').normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,' ');
function officialCompanionParts(){
 const file=path.join(__dirname,'../knowledge/generated/official-weapons.json');
 const stamp=fs.statSync(file);const fingerprint=`${stamp.size}:${stamp.mtimeMs}`;
 if(cached?.fingerprint===fingerprint)return cached.names;
 const names=new Map();
 function visit(value){
  if(!value||typeof value!=='object')return;
  if(value.exclusionReason==='companion-component'&&value.localizationStatus==='official-zh'&&value.displayName){
   for(const name of [value.canonical,value.uniqueName])if(name)names.set(normalize(name),value.displayName);
   return;
  }
  for(const child of Object.values(value))if(child&&typeof child==='object')visit(child);
 }
 visit(JSON.parse(fs.readFileSync(file,'utf8')));cached={fingerprint,names};return names;
}
function companionIncludedSource(method){
 const raw=String(method.sourceItemDisplayName||method.sourceItemCanonical||method.sourceDisplayName||'').trim();
 // Generic acquisition classes are explicit Wiki evidence, not inferred from
 // equip compatibility. Localize the family and its any/all quantifier together.
 const family=raw.match(/^(?:any|all)\s+(Sentinels?|Companions?|MOAs?|Hounds?|Kubrows?|Kavats?|Vulpaphylas?|Predasites?)$/iu);
 if(family){
  const key=family[1].replace(/s$/iu,'').toLowerCase();
  const label={sentinel:'守护',companion:'同伴',moa:'恐鸟',hound:'猎犬',kubrow:'库狛',kavat:'库娃',vulpaphyla:'狐帕菲拉',predasite:'扑猎达赛'}[key];
  if(label)return {kind:'family',companionDisplayName:'任意'+label};
 }
 const modular=raw.match(/^(Hound|MOA) built with (?:the )?(.+)$/iu);
 if(!modular)return null;
 const names=officialCompanionParts();
 const isHound=/^Hound$/iu.test(modular[1]);
 const part=modular[2].replace(/[.\s]+$/gu,'');
 const candidates=[part,part.replace(/ Model$/iu,isHound?' Hound':' Moa')];
 const officialName=candidates.map(name=>names.get(normalize(name))).find(Boolean);
 if(!officialName)throw Object.assign(new Error(`部件“${part}”缺少官方中文名`),{code:'WF_MOD_COMPANION_PART_NAME_MISSING',modField:'sourceItemCanonical'});
 return {partDisplayName:officialName,companionDisplayName:isHound?'猎犬':'恐鸟'};
}
module.exports={companionIncludedSource};
