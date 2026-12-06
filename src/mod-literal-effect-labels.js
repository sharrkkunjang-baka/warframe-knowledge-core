'use strict';
// Shared property identities: resolve specific labels before generic damage,
// duration, efficiency or movement classifiers can consume them.
const PROPERTY_LABELS = [
 ['status-damage','异况伤害',/^(?:异况伤害|触发伤害|异常状态伤害)$/u],
 ['finisher-damage','处决伤害',/^处决伤害$/u],
 ['heavy-attack-efficiency','重击效率',/^重击效率$/u],
 ['slide-critical-chance','滑行攻击暴率',/^滑行攻击(?:暴率|暴击几率)$/u],
 ['slide-attack-damage','滑行攻击伤害',/^滑行攻击伤害$/u],
 ['combo-count-chance','连击数几率',/^(?:额外)?连击数几率$/u],
 ['combo-duration','连击时间',/^连击时间$/u],
 ['companion-recovery-time','同伴恢复时间',/^同伴恢复时间$/u],
 ['beam-length','光束长度',/^光束长度$/u],
 ['dodge-speed','闪避速度',/^闪避速度$/u],
 ['headshot-damage','爆头伤害',/^爆头伤害$/u],
 ['bodyshot-damage','击身伤害',/^击身伤害$/u],
 ['aim-glide-duration','空中瞄准时间',/^空中瞄准时间$/u],
 ['hover-efficiency','悬浮效率',/^悬浮效率$/u],
 ['engine-efficiency','引擎效率',/^引擎效率$/u],
 ['slide-efficiency','滑行效率',/^滑行效率$/u],
 ['sprint-efficiency','冲刺效率',/^冲刺效率$/u],
 ['ordnance-reload-time','火炮装填时间',/^火炮装填时间$/u],
 ['bounce-count','弹跳次数',/^弹跳$/u],
 ['shields','最大护盾',/^护盾容量$/u],
 ['maximum-ammo','备弹',/^弹药最大值$/u],
 ['attack-speed','攻速',/^近战攻击速度$/u],
 ['melee-range','攻击范围',/^近战范围$/u],
 ['parkour-velocity','跑酷速度',/^跑酷$/u],
 ['explosion-chance','爆炸几率',/^爆炸率$/u],
 ['gore-chance','分尸几率',/^分尸几率$/u],
 ['accuracy','瞄准时的精准度',/^瞄准时的精准度$/u],
 ['damage','近战伤害',/^近战伤害$/u],
 ['damage','在重击时的近战伤害',/^在重击时的近战伤害$/u],
 ['slam-damage','近战震波伤害',/^近战震波伤害$/u],
 ['damage','隐身时伤害',/^隐身时伤害$/u],
 ['damage','倒地时伤害',/^倒地时伤害$/u],
 ['k-drive-speed','K 式悬浮板速度',/^K\s*式悬浮板速度$/u],
 ['k-drive-grind-magnetism','K 式悬浮板卡杆吸附',/^K\s*式悬浮板卡杆吸附$/u],
 ['k-drive-grind-speed','K 式悬浮板卡杆速度',/^K\s*式悬浮板卡杆速度$/u],
 ['k-drive-sprint-speed','K 式悬浮板冲刺速度',/^K\s*式悬浮板冲刺速度$/u],
 ['k-drive-double-jump-height','K 式悬浮板二段跳高度',/^K\s*式悬浮板二段跳高度$/u],
 ['k-drive-jump-height','K 式悬浮板跳跃高度',/^K\s*式悬浮板跳跃高度$/u],
 ['fall-speed','坠落时速度',/^坠落时速度$/u],
 ['environmental-ice-shield-resistance','护盾对环境导致的冰冻伤害抗性',/^护盾对环境导致的冰冻伤害抗性$/u],
 ['reload-speed','霰弹枪装填速度',/^霰弹枪装填速度$/u],
 ['ordnance-damage','火炮伤害',/^火炮伤害$/u],
 ['forward-artillery-damage','前装光能炮伤害',/^前装光能炮伤害$/u],
 ['turret-damage','炮台伤害',/^炮台伤害$/u],
 ['turret-critical-chance','炮台暴率',/^炮台暴率$/u],
 ['turret-critical-damage','炮台暴伤',/^炮台暴伤$/u],
 ['ordnance-projectile-speed','火炮投射物速度',/^火炮投射物速度$/u],
 ['turret-projectile-speed','炮台投射物速度',/^炮台投射物速度$/u],
 ['maximum-ammo','火炮最大弹药数量',/^火炮最大弹药数量$/u],
 ['omni-resource-cost','万用工具通用耗材消耗量',/^万用工具通用耗材消耗量$/u],
 ['damage-reduction','眩晕中的伤害抗性',/^眩晕中的伤害抗性$/u],
 ['negative-effect-duration','负面效果持续时间',/^负面效果持续时间$/u],
 ['bleedout-duration','倒地出血减慢率',/^倒地出血减慢率$/u],
 ['critical-chance','命中弱点时的暴率',/^命中弱点时的暴率$/u],
 ['aim-glide-gravity','空中瞄准重力',/^重力$/u],
 ['fire-rate','次要武器射速',/^次要武器射速$/u],
 ['life-steal','侍刃类武器的生命偷取',/^侍刃类武器的生命偷取$/u],
 ['status-chance','最终触率',/^最终触率$/u],
 ['trick-score-multiplier','分数倍率至特技分数',/^分数倍率至特技分数$/u],
];
function literalModProperty(label) {
 const text=String(label||'').trim();
 if(/^['‘“](?:真相|纯净|毁坏|正义|熵数|数列|序列)['’”]$/u.test(text))return {stat:'syndicate-effect',displayName:text};
 const found=PROPERTY_LABELS.find(row=>row[2].test(text));
 return found?{stat:found[0],displayName:found[1]}:null;
}
function bindLiteralModEffectLabels(entry) {
 if(entry?.subject?.category!=='mod'||!Array.isArray(entry.effectDetails)||!entry.effects?.length)return entry;
 let effects=entry.effects.map(effect=>({...effect})),changed=false;
 // One property per numeric source. Conflicting contextual uses must remain
 // explicit rather than silently changing every reference to that source.
 const proposals=new Map();
 const pure=/^\s*\{effects?\.(\d+)\.amount\}\s*([^{}]+?)\s*$/iu;
 const references=/\{effects?\.(\d+)\.amount\}[ \t]*/giu;
 const binding=(line,match)=>{
  const after=line.slice(match.index+match[0].length);
  for(let end=Math.min(60,after.length);end>0;end--){
   if(end<after.length&&!/[\s，,。；;：:（）(){}]/u.test(after[end]))continue;
   const label=after.slice(0,end);if(label!==label.trim())continue;
   const property=literalModProperty(label);if(property)return {...property,length:end};
  }
  return null;
 };
 for(const raw of entry.effectDetails){const line=String(raw);for(const match of line.matchAll(references)){
  const property=binding(line,match);if(!property)continue;
  const i=Number(match[1]);if(!effects[i])continue;
  const list=proposals.get(i)||[];list.push(property);proposals.set(i,list);
 }}
 for(const [i,list]of proposals){if(list.some(p=>p.stat!==list[0].stat))continue;
  const {stat,displayName}=list[0];if(effects[i].stat!==stat||effects[i].displayName!==displayName){effects[i]={...effects[i],stat,displayName};changed=true;}
 }
 const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
 const details=entry.effectDetails.map(line=>{
  let text=String(line);
  const spans=[...text.matchAll(references)].map(match=>({match,property:binding(text,match)})).reverse();
  for(const {match,property}of spans){
   const i=Number(match[1]);if(!property||effects[i]?.stat!==property.stat||effects[i]?.displayName!==property.displayName)continue;
   text=text.slice(0,match.index)+`{effects.${i}}`+text.slice(match.index+match[0].length+property.length);
  }
  const m=text.match(pure);
  if(m&&effects[Number(m[1])]){
   const property=literalModProperty(m[2]),effect=effects[Number(m[1])];
   if(property&&property.stat===effect.stat)return `{effects.${Number(m[1])}}`;
  }
  // Exact existing labels are safe inside conditional sentences too; require
  // a word boundary so "伤害" cannot swallow "伤害抗性" or "伤害转换".
  for(const [i,effect]of effects.entries()){
   const name=String(effect.displayName||'').trim();if(!name)continue;
   const re=new RegExp(`\\{effects?\\.${i}\\.amount\\}[ \\t]*${esc(name)}(?=$|[\\s，,。；;：:（）()])`,'gu');
   text=text.replace(re,()=>`{effects.${i}}`);
  }
  return text;
 });
 if(details.some((line,i)=>line!==entry.effectDetails[i]))changed=true;
 return changed?{...entry,effects,effectDetails:details}:entry;
}
module.exports={literalModProperty,bindLiteralModEffectLabels};
