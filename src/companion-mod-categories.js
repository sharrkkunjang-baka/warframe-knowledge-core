'use strict';

const {items:labels}=require('../knowledge/facts/mod-compat-zh.json');
const {items:overrides}=require('../knowledge/facts/mod-compatibility-overrides.json');
const definitions=[
  ['roboticmod','ROBOTIC','机器人','companionmod',['机械卡','机器人卡']],
  ['moamod','Moa','恐鸟','roboticmod',['MOA卡','恐鸟卡']],
  ['houndmod','Hound','猎犬','roboticmod',['猎犬卡']],
  ['sentinelmod','Sentinel','守护','roboticmod',['守护卡']],
  ['beastmod','BEAST','野兽','companionmod',['野兽卡']],
  ['kubrowmod','Kubrow','库狛','beastmod',['库狛卡','狗卡']],
  ['kavatmod','Kavat','库娃','beastmod',['库娃卡','猫卡']],
  ['vulpaphylamod','VULPAPHYLA','狐帕菲拉','beastmod',['狐狸卡','狐帕菲拉卡']],
  // User taxonomy: Predasites and Helminth Charger belong under Kubrow.
  ['predasitemod','PREDASITE','扑猎达赛','kubrowmod',['扑猎达赛卡']],
  ['beastclawmod','Claws','野兽爪','companionmod',['野兽爪卡']],
  ['kubrowclawmod','Kubrow Claws','库狛爪','beastclawmod',['库狛爪卡']],
  ['kavatclawmod','Kavat Claws','库娃爪','beastclawmod',['库娃爪卡']],
];
const named=[
  ['Adarza Kavat','kavatmod'],['Smeeta Kavat','kavatmod'],['Vasca Kavat','kavatmod'],
  ['Panzer Vulpaphyla','vulpaphylamod'],['Crescent Vulpaphyla','vulpaphylamod'],['Sly Vulpaphyla','vulpaphylamod'],
  ['Pharaoh Predasite','predasitemod'],['Medjay Predasite','predasitemod'],['Vizier Predasite','predasitemod'],
  ['Helminth Charger','kubrowmod'],['Huras Kubrow','kubrowmod'],['Sahasa Kubrow','kubrowmod'],
  ['Chesa Kubrow','kubrowmod'],['Raksa Kubrow','kubrowmod'],['Sunika Kubrow','kubrowmod'],
  ...['Diriga','Djinn','Helios','Wyrm','Nautilus','Shade','Dethcube','Carrier','Oxylus','Taxon'].map(x=>[x,'sentinelmod'])
];
for(const [compat,parent] of named){
  const id=compat.toLowerCase().replace(/[^a-z0-9]/g,'')+'mod';
  definitions.push([id,compat,labels[compat],parent,[`${labels[compat]}专属卡`,`${compat} Mods`]]);
}
definitions.push(['helminthclawmod','Helminth Claws','Helminth 爪','beastclawmod',['I狗爪卡']]);
const categories=definitions.map(([id,compat,label,parent,aliases])=>({
  id,canonical:`${compat} Mod`,displayName:`${label} Mod`,aliases:[...aliases,compat,...(id==='helminthchargermod'?['I狗卡','I狗专属卡','感染狗卡']:[])],parent,
  description:['beastclawmod','kubrowclawmod','kavatclawmod','helminthclawmod'].includes(id)?'安装于野兽同伴利爪武器配置的 Mod，与同伴本体配置分类分开。':id==='kubrowmod'?'库狛类 Mod，包含 Helminth 疾冲者与扑猎达赛。':`适用对象为${label}的 Mod。`,
  modDescription:'{name}的刷法尚未收录',sources:[{url:'https://wiki.warframe.com/w/Category:Companion_Mods',label:'Warframe Wiki - Companion Mods'}],updatedAt:'2026-10-24'
}));
categories.push(...[
  ['bondmod','Bond Mods','连结 Mod',['连结卡','联结卡','连结','联结','Bond Mod']],
  ['linkmod','Link Mods','链接 Mod',['链接卡','链接','Link Mod']]
].map(([id,canonical,displayName,aliases])=>({id,canonical,displayName,aliases,parent:'companionmod',
  description:id==='bondmod'?'同伴连结系列 Mod。':'将战甲或武器属性传递给同伴的 Mod：链接蓄能、链接生命力、链接纤维、机甲超载、猎人协力。',
  modDescription:'{name}的刷法尚未收录',sources:[{label:'用户确认的功能分类'}],updatedAt:'2026-10-24'})));
const LINK_CANONICALS=new Set(['Link Redirection','Link Vitality','Link Fiber','Mecha Overdrive','Hunter Synergy']);
const byId=new Map(categories.map(x=>[x.id,x]));
const byCompat=new Map(definitions.map(([id,compat])=>[compat.toLowerCase(),id]));
function companionCategoryRefs(item){
  const compat=overrides[item?.uniqueName||item?.officialUniqueName]?.compatName||item?.compatName;
  if(item?.type!=='Companion Mod' && !(item?.subject?.categoryRefs||[]).includes('companionmod'))return [];
  let id=byCompat.get(String(compat||'').trim().toLowerCase());
  const canonical=item?.canonical||item?.name||item?.subject?.canonical;
  const uniqueName=item?.uniqueName||item?.officialUniqueName||'';
  const refs=[];
  // Match the actual companion Bond family; exclude unrelated Warframe/Aura names.
  if(/\/VoidBond\//u.test(uniqueName))refs.push('bondmod');
  if(LINK_CANONICALS.has(canonical))refs.push('linkmod');
  while(id && id!=='companionmod') {refs.unshift(id);id=byId.get(id)?.parent;}
  return refs;
}
// Body Mods and claw weapon Mods occupy different equipment slots.
// Claw categories must never inherit beastmod or any beast body category.
const bodyCategoryIds=new Set(categories.filter(category=>{
  let id=category.id;
  while(id && id!=='companionmod') {if(id==='beastmod')return true;id=byId.get(id)?.parent;}
  return false;
}).map(category=>category.id));
const clawCategoryIds=new Set(['beastclawmod','kubrowclawmod','kavatclawmod','helminthclawmod']);
function normalizeCompanionCategoryRefs(refs,item){
  const result=[...new Set([...(refs||[]),...companionCategoryRefs(item)])];
  if(!result.some(id=>clawCategoryIds.has(id)))return result;
  if(!result.includes('beastclawmod'))result.push('beastclawmod');
  return result.filter(id=>!bodyCategoryIds.has(id));
}
module.exports={categories,companionCategoryRefs,normalizeCompanionCategoryRefs};
