'use strict';
const {resolveModEffectValue}=require('./mod-effect-value');
function fail(field,message,code='WF_MOD_DATA_INVALID'){
 throw Object.assign(new Error(message),{code,modField:field});
}
function validateModContent(entry){
 if(entry?.subject?.category!=='mod')return;
 if(entry.effects!==undefined&&!Array.isArray(entry.effects))fail('effects','必须是数组');
 for(const [index,effect] of (entry.effects||[]).entries()){
  const field=`effects.${index}`;
  if(!effect||typeof effect!=='object'||Array.isArray(effect))fail(field,'必须是词条对象');
  if(effect.value!==undefined&&effect.value!==null){
   try{resolveModEffectValue(effect);}catch(e){
    if(String(e.message).startsWith('Invalid Mod effect mode'))fail(field+'.mode','仅支持 add / none / remove / multiply');
    fail(field+'.value','必须是有限数字或 a~b / a to b 数值范围，可带 +、- 或 × 前缀');
   }
  }
  if(effect.unit!==undefined&&typeof effect.unit!=='string')fail(field+'.unit','必须是字符串');
 }
 if(entry.effectDetails===undefined)return;
 if(!Array.isArray(entry.effectDetails))fail('effectDetails','必须是字符串数组');
 for(const [lineIndex,line] of entry.effectDetails.entries()){
  const field=`effectDetails.${lineIndex}`;
  if(typeof line!=='string')fail(field,'必须是字符串');
  for(const token of line.matchAll(/\{effects?[^{}]*\}/giu)){
   const match=token[0].match(/^\{effects?(?:\.(\d+)(?:\.(amount|value|absValue|displayName|unit|mode)|((?:-(?:value|unit|displayname|mode))+))?)?\}$/iu);
   if(!match)fail(field,`不支持占位符 ${token[0]}`,'WF_MOD_TEMPLATE_INVALID');
   if(match[1]===undefined){if(!entry.effects?.length)fail(field,`${token[0]} 没有 effects 来源`,'WF_MOD_TEMPLATE_INVALID');continue;}
   const index=Number(match[1]),effect=entry.effects?.[index];
   if(!effect)fail(field,`引用了不存在的 effects.${index}`,'WF_MOD_TEMPLATE_INVALID');
   const property=match[2]?.toLowerCase();
   if(!property||property==='displayname'){
    const omitted=match[3]?.toLowerCase().split('-').includes('displayname');
    if(!omitted&&(typeof effect.displayName!=='string'||!effect.displayName.trim()))fail(`effects.${index}.displayName`,'不能为空');
   }
   if(property==='unit'&&effect.unit===undefined)fail(`effects.${index}.unit`,'字段缺失');
   if((property&&['amount','value','absvalue','mode'].includes(property))||match[3]){
    if(effect.value===undefined||effect.value===null)fail(`effects.${index}.value`,'字段缺失');
   }
  }
 }
}
module.exports={validateModContent};
