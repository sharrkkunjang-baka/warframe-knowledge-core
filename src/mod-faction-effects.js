'use strict';

const FACTIONS = [
  ['Grineer', ['Grineer', '克隆尼']], ['Corpus', ['Corpus', '科普斯']],
  ['Infested', ['Infested', 'Infestation', '感染者']],
  ['Orokin', ['Orokin', 'Corrupted', '奥罗金', '堕落者']],
  ['Sentient', ['Sentients', 'Sentient', '灵煞']],
  ['Murmur', ['The Murmur', 'Murmur', '低语者']],
  ['Narmer', ['Narmer', '合一众']], ['Scaldra', ['Scaldra', '炽蛇军']],
  ['Techrot', ['Techrot', '科腐者']]
];
const aliases=new Map(FACTIONS.flatMap(([canonical,names])=>names.map(name=>[name.toLowerCase(),canonical])));
const targets=[...aliases.keys()].sort((a,b)=>b.length-a.length).join('|');
const TARGET=`对\\s*(${targets})\\s*(?:的)?\\s*伤害`;
function factionDamageProperty(text) {
 const match=String(text||'').match(new RegExp(TARGET,'iu'));
 if(!match)return null;
 const canonical=aliases.get(match[1].toLowerCase());
 return {canonical,stat:'damage-to-'+canonical.toLowerCase(),displayName:`对 ${canonical}伤害`};
}

function normalizeFactionModEffects(entry) {
 if(entry?.subject?.category!=='mod'||!entry.effects?.length)return entry;
 let details=[...(entry.effectDetails||[])];let changed=false;
 const effects=entry.effects.map((effect,index)=>{
  const own=`(?:[x×]?\\{effects\\.${index}\\.(?:value|amount|absValue)\\}(?:\\{effects\\.${index}\\.unit\\})?|\\{effects\\.${index}\\})`;
  const phrase=new RegExp(`${own}\\s*(炮台)?\\s*${TARGET}`,'giu');
  const matches=details.flatMap(line=>[...String(line).matchAll(phrase)]);
  const fromName=factionDamageProperty(effect.displayName);
  const properties=[fromName,...matches.map(match=>factionDamageProperty(match[0]))].filter(Boolean);
  if(new Set(properties.map(property=>property.stat)).size>1)throw new Error('Conflicting faction damage targets: '+entry.id+' effect '+index);
  const property=properties[0];
  if(property){
   const name=fromName ? effect.displayName : property.displayName;
   if(effect.stat!==property.stat||effect.displayName!==name)changed=true;
   details=details.map(line=>String(line).replace(phrase,(_token,turret)=>turret?`炮台：{effects.${index}}`:`{effects.${index}}`));
   return {...effect,stat:property.stat,displayName:name};
  }
  // A multiplier alone says nothing about faction. Repair the old generic xN
  // heuristic without changing its value, unit or surrounding condition.
  if(effect.stat==='faction-damage'){
   const lines=details.filter(line=>new RegExp(`\\{effects\\.${index}(?:\\.|\\})`,'u').test(line));
   const copy=lines.join(' ');
   let stat='damage-multiplier',displayName='伤害倍率';
   if(/重击/u.test(copy)){
    const critical=(entry.effects||[]).some((item,other)=>item.stat==='critical-chance'&&lines.some(line=>new RegExp(`\\{effects\\.${other}(?:\\.|\\})`,'u').test(line)));
    stat=critical?'heavy-attack-critical-chance-multiplier':'heavy-attack-multiplier';displayName=critical?'重击暴率倍率':'重击倍率';
   }else if(/射速.*时/u.test(copy)&&/几率/u.test(copy)){stat='proc-chance-multiplier';displayName='异况施加几率倍率';}
   changed=true;return {...effect,stat,displayName};
  }
  return effect;
 });
 if(JSON.stringify(details)!==JSON.stringify(entry.effectDetails||[]))changed=true;
 return changed?{...entry,effects,effectDetails:details}:entry;
}

module.exports={factionDamageProperty,normalizeFactionModEffects};
