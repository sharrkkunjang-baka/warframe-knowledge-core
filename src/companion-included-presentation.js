'use strict';
const fs=require('node:fs');
const path=require('node:path');
const REF='knowledge/acquisition/mod/method/companion-included.json';
const TEMPLATE_FILE=path.join(__dirname,'..',REF);
let templateCache;
function templates(){
  const stamp=fs.statSync(TEMPLATE_FILE),key=`${stamp.mtimeMs}:${stamp.size}`;
  if(templateCache?.key!==key)templateCache={key,value:JSON.parse(fs.readFileSync(TEMPLATE_FILE,'utf8')).templates};
  return templateCache.value;
}
function inferSource(method){
  const raw=String(method.sourceItemCanonical||method.sourceItemDisplayName||method.sourceDisplayName||'').trim();
  const modular=raw.match(/^(Hound|MOA) built with (?:the )?(.+)$/iu);
  if(modular){
    const part=modular[2].replace(/[.\s]+$/gu,'');
    if(/^MOA$/iu.test(modular[1]))return {template:/ Model$/iu.test(part)?'moa-assembly':'moa-component',variables:{partCanonical:part}};
    if(/ Model$/iu.test(part))return {template:'hound-model',variables:{companionCanonical:part.replace(/ Model$/iu,' Hound')}};
    return {template:'hound-component',variables:{partCanonical:part}};
  }
  const revived=raw.match(/^(.+?)\s+and undergoing revivification$/iu);
  return revived?{template:'revivification',variables:{companionCanonical:revived[1]}}
    :{template:'obtain',variables:{companionCanonical:raw}};
}
function bindCompanionIncludedMethod(method){
  if(method?.type!=='companion-included')return method;
  if(method.templateRef)return method;
  const spec=inferSource(method);
  return {...method,templateRef:REF+'#'+spec.template,variables:{...(method.variables||{}),...spec.variables}};
}
function localizeCompanionName(value){
  const raw=String(value||'').trim();
  const family=raw.match(/^(?:any|all)\s+(Sentinels?|Companions?|MOAs?|Hounds?|Kubrows?|Kavats?|Vulpaphylas?|Predasites?)$/iu);
  if(family){const label={sentinel:'守护',companion:'同伴',moa:'恐鸟',hound:'猎犬',kubrow:'库狛',kavat:'库娃',vulpaphyla:'狐帕菲拉',predasite:'扑猎达赛'}[family[1].replace(/s$/iu,'').toLowerCase()];if(label)return '任意'+label;}
  const names=raw.split(/\s*(?:,\s*(?:or\s+)?|\bor\b)\s*/iu).filter(Boolean);
  const {createCompatLocalizer,resolveWeaponItemCardLabel}=require('./mod-card-face-label');
  const localize=createCompatLocalizer();
  const partMap=officialParts();
  return names.map(name=>{
    const direct=localize(name);
    if(direct!==name)return direct;
    if(partMap.has(name.toLowerCase()))return partMap.get(name.toLowerCase());
    const official=resolveWeaponItemCardLabel(name);if(official)return official;
    if(/ Prime$/iu.test(name)){const base=name.replace(/ Prime$/iu,'');const zh=localize(base);if(zh!==base)return zh+' Prime';}
    throw Object.assign(new Error(`同伴“${name}”缺少官方中文名`),{code:'WF_MOD_COMPANION_NAME_MISSING',modField:'variables.companionCanonical'});
  }).join('或');
}
let partsCache;
function officialParts(){
  const file=path.join(__dirname,'../knowledge/generated/official-weapons.json'),stamp=fs.statSync(file),key=`${stamp.mtimeMs}:${stamp.size}`;
  if(partsCache?.key===key)return partsCache.value;
  const value=new Map();function visit(o){if(!o||typeof o!=='object')return;if(o.exclusionReason==='companion-component'&&o.localizationStatus==='official-zh'&&o.displayName){for(const name of [o.canonical,o.uniqueName])if(name)value.set(name.toLowerCase(),o.displayName);return;}for(const x of Object.values(o))if(x&&typeof x==='object')visit(x);}
  visit(JSON.parse(fs.readFileSync(file,'utf8')));partsCache={key,value};return value;
}
function renderCompanionIncludedMethod(input){
  const method=bindCompanionIncludedMethod(input),[file,id]=String(method.templateRef||'').split('#');
  if(file!==REF||!templates()[id])throw Object.assign(new Error('同伴赠送来源模板不存在：'+method.templateRef),{code:'WF_MOD_ACQUISITION_TEMPLATE_MISSING',modField:'templateRef'});
  const vars=method.variables||{};
  const values={quantity:Number.isFinite(Number(method.quantity))&&Number(method.quantity)>0?Number(method.quantity):1};
  if(vars.companionCanonical)values.companionName=localizeCompanionName(vars.companionCanonical);
  if(vars.partCanonical){const part=vars.partCanonical;values.partName=officialParts().get(part.toLowerCase())||officialParts().get(part.replace(/ Model$/iu,' Moa').toLowerCase());if(!values.partName)throw Object.assign(new Error(`部件“${part}”缺少官方中文名`),{code:'WF_MOD_COMPANION_PART_NAME_MISSING',modField:'variables.partCanonical'});}
  return templates()[id].replace(/\{([a-zA-Z][a-zA-Z0-9]*)\}/gu,(_,key)=>{if(values[key]==null)throw Object.assign(new Error('同伴赠送来源缺少变量：'+key),{code:'WF_MOD_ACQUISITION_VARIABLE_MISSING',modField:'variables.'+key});return String(values[key]);});
}
module.exports={bindCompanionIncludedMethod,renderCompanionIncludedMethod};
