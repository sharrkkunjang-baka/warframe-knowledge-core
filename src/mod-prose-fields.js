'use strict';
const { modEffectLines, compactModEffectTemplates } = require('./mod-effect-template');
const { factionDamageProperty, normalizeFactionModEffects } = require('./mod-faction-effects');
const { normalizeHeavyCriticalEffects } = require('./mod-heavy-critical-effects');
const { elementalDamageProperty, normalizeElementalModEffects } = require('./mod-elemental-effects');

// Ordered by specificity. These are property names, not item-specific overrides.
const PROPERTIES = [
 ['tau-resistance','始源星系 抗性',/始源星系\s*抗性|Tau\s*抗性/u],
 ['maximum-ammo','最大弹药量',/弹药携带量|火炮最大弹药数量/u],
 ['health-restoration','生命恢复比例',/血量/u], ['overguard','超宏防护',/超宏防护|超宏/u],
 ['enemy-accuracy-reduction','敌人精准度降低',/命中率降低/u], ['ship-speed','航道星舰速度',/速度提高|引擎速度|速度和助推速度/u],
 ['boost-speed','助推速度',/助推速度/u], ['forge-capacity','锻造容量',/锻造容量/u], ['forge-cooldown','锻造冷却',/锻造冷却/u],
 ['elemental-resistance','元素抗性',/元素抗性/u], ['turret-heat-capacity','炮台热容量',/炮台热容量/u],
 ['ordnance-lock-time','火炮锁定时间',/火炮锁定时间/u], ['omni-resource-cost','万用工具耗材消耗',/万用工具通用耗材消耗量/u],
 ['turret-range','炮台范围',/炮台范围/u], ['evasion','闪避几率',/回避/u], ['headshot-multiplier','爆头倍率',/爆头倍率/u],
 ['explosion-chance','爆炸几率',/爆炸率/u], ['revive-speed','复活速度',/复活速度/u],
 ['projectile-speed','投射物速度',/速度加快/u], ['stored-energy-retention','储能保留比例',/储能.*保留/u],
 ['effect-scale','效果大小',/大小变为/u], ['gas-magazine','毒气元素弹匣',/毒气元素弹匣/u],
 ['noise-reduction','武器噪音降低',/武器噪音/u], ['hard-landing-resistance','硬着陆抵抗',/硬着陆/u],
 ['dice-value','骰子点数',/骰子/u], ['ability-range','范围',/范围/u], ['damage-vulnerability','易伤',/易伤/u],
 ['ability-duration','持续',/持续时间|剩余持续|延续时间|晕眩时间|持续/u],
 ['buff-effectiveness','技能效果比例',/技能效果|效果施放/u], ['combo-count','连击数',/连击数/u],
 ['construct-count','构筑物数量',/堵墙/u], ['bleedout-duration','倒地出血时间',/倒地出血减慢率/u],
 ['void-sling-range','虚空弹射范围',/虚空弹射范围/u], ['jump-height','跳跃高度',/跳跃高度|二段跳高度/u],
 ['weak-point-multiplier','弱点倍率',/弱点倍率/u], ['transference-static-duration','传识干扰持续时间',/传识干扰持续时间/u],
 ['aura-effectiveness','光环效果',/光环效果/u], ['trigger-chance','触发几率',/几率触发异况|成功几率/u],
 ['toxin-resistance','毒素抗性',/毒素抗性/u], ['radiation-resistance','辐射抗性',/辐射抗性/u],
 ['heat-resistance','火焰抗性',/火焰抗性/u], ['cold-resistance','冰冻抗性',/冰冻抗性/u],
 ['electricity-resistance','电击抗性',/电击抗性/u], ['blast-resistance','爆炸抗性',/爆炸抗性/u],
 ['knockdown-resistance','抗击倒',/抵挡失衡|抵抗坠落|抗击倒/u], ['pickup-range','拾取范围',/吸引范围|拾取范围/u],
 ['flight-speed','飞行速度',/飞行速度/u], ['slow','减速',/减速|冰冻区域/u],
 ['evasion','闪避几率',/回避几率|躲避|闪避/u], ['status-spread','异况扩散比例',/异况效果.*扩散/u],
 ['health-restoration','生命恢复比例',/恢复.*血量|恢复.*生命/u],
 ['heavy-attack-wind-up-speed','重击准备速度',/重击准备速度/u], ['gore-chance','分尸几率',/分尸几率/u],
 ['combo-count-chance','连击数几率',/连击数几率/u], ['damage','基伤',/基伤/u], ['life-steal','吸血',/吸血/u],
 ['bounce-count','弹跳次数',/弹跳/u], ['block-angle','格挡角度',/格挡角度/u],
 ['fuel-recharge','引擎补给',/引擎补给/u], ['fuel-capacity','最大引擎',/最大引擎/u],
 ['k-drive-speed','悬浮板速度',/悬浮板速度/u], ['k-drive-grind-speed','卡杆速度',/卡杆速度/u],
 ['k-drive-grind-magnetism','卡杆吸附',/卡杆吸附/u], ['fall-speed','坠落速度',/坠落时速度/u],
 ['jump-charge-time','跳跃充能时间',/跳跃充能时间/u], ['trick-score-multiplier','技巧分数倍率',/分数倍率/u],
 ['trick-score-cap','技巧分数上限',/最大特技组合数/u], ['trick-score-threshold','技巧分数门槛',/技巧/u],
 ['heal-rate','治愈率',/治愈率/u], ['energy-refund','耗能返还比例',/耗能|消耗的能量|施放消耗/u],
 ['scan-progress','查杀进度',/查杀进度/u], ['experience','经验值',/经验值/u], ['hollar','霍币',/霍币/u],
 ['mobility','移动力加成',/移动力(?:加成)?/u], ['movement-speed','移动速度',/(?:最终)?移速|移动速度/u],
 ['utility-sprint-speed','冲刺速度',/冲刺速度/u], ['parkour-velocity','跑酷速度',/跑酷(?:速度|速率)?/u],
 ['slide','滑行速度',/滑行(?:速度)?/u], ['friction','摩擦力',/摩擦力/u],
 ['attack-speed','攻速',/攻击速度|攻速/u], ['fire-rate','射速',/射击速度|射速/u],
 ['charge-rate','蓄力速度',/蓄力速度/u], ['reload-speed','装填速度',/装填速度|装填|换弹速度/u],
 ['critical-chance','暴率',/暴击几率|暴击率|暴率/u], ['critical-damage','暴伤',/暴击伤害|暴伤/u],
 ['status-chance','触率',/触发几率|触发率|触率/u], ['status-duration','触发时间',/触发时间|异况持续时间/u],
 ['multishot','多重',/多重(?:射击)?/u], ['magazine-capacity','弹匣容量',/弹匣容量/u],
 ['maximum-ammo','最大弹药量',/最大弹药量|弹药最大值/u], ['ammo-efficiency','弹药效率',/弹药效率/u],
 ['ammo-pickup','弹药拾取',/弹药拾取/u], ['holster-reload','收起自动装填',/收起.{0,15}(?:自动)?装填|弹匣每秒自动装填/u],
 ['recoil','后坐力',/武器后坐力|后坐力|后座力/u], ['accuracy','精准度',/精准度|精确度/u],
 ['projectile-speed','投射物速度',/投射物速度|弹道速度/u], ['blast-radius','爆炸半径',/爆炸半径|爆炸范围/u],
 ['punch-through','穿透',/穿透/u], ['melee-range','攻击范围',/攻击范围|近战.{0,4}范围/u],
 ['combo-duration','连击时间',/连击时间/u], ['initial-combo','初始连击',/初始连击/u],
 ['ability-strength','强度',/技能强度|强度/u], ['casting-speed','施放速度',/施放速度|施法速度/u],
 ['ability-duration','持续',/技能持续时间/u], ['ability-range','范围',/技能范围/u], ['ability-efficiency','效率',/技能效率|效率/u],
 ['shield-recharge-delay','护盾恢复延迟',/护盾恢复延迟|护盾充能延迟/u],
 ['shield-recharge','护盾恢复',/护盾恢复|护盾充能速度/u], ['shields','最大护盾',/护盾容量|最大护盾|护盾/u],
 ['health-regeneration','生命恢复',/生命恢复|生命值恢复|回血/u], ['health','最大生命',/点生命|生命值|生命/u],
 ['armor','护甲',/护甲/u], ['overguard-capacity','超宏上限',/超宏防护上限|超宏上限/u],
 ['energy-regeneration','每秒回蓝',/每秒回蓝|能量恢复速率|能量回复/u], ['maximum-energy','最大能量',/最大能量|能量上限|能量容量/u],
 ['energy','能量',/能量|回蓝/u], ['damage-reduction','减伤',/伤害减免|减伤/u],
 ['damage-block','格挡减伤',/格挡减伤|格挡减少|格挡效果/u], ['channeling-damage','导引伤害',/导引伤害/u],
 ['impact-damage','冲击伤害',/冲击(?:伤害)?/u], ['puncture-damage','穿刺伤害',/穿刺(?:伤害)?/u],
 ['slash-damage','切割伤害',/切割(?:伤害)?/u], ['heat-damage','火焰伤害',/火焰伤害/u],
 ['cold-damage','冰冻伤害',/冰冻伤害/u], ['toxin-damage','毒素伤害',/毒素伤害/u],
 ['electricity-damage','电击伤害',/电击伤害/u], ['damage','伤害',/伤害/u],
 ['loot-radar','寻物雷达',/寻物雷达/u], ['enemy-radar','侦敌雷达',/侦敌雷达/u],
 ['zoom','变焦',/变焦/u], ['aim-glide-gravity','空中瞄准重力',/重力/u],
 ['aim-glide-duration','空中瞄准持续时间',/空中瞄准.*持续时间|瞄准滑翔持续时间/u],
 ['wall-latch-duration','攀墙持续时间',/攀墙持续时间/u], ['bullet-jump','旋身飞跃速度',/旋身飞跃速度|旋身飞跃的速度|子弹跳速度/u],
 ['double-jump','二段跳强度',/二段跳强度/u],
];

function classify(before, after, raw, unit) {
 const specific = require('./mod-literal-effect-labels').literalModProperty(String(after).trim());
 if (specific) return [specific.stat, specific.displayName];
 const elemental = !['秒', '米', '层', '次', '发', '个'].includes(unit) && elementalDamageProperty(after);
 if (elemental) return [elemental.stat, elemental.displayName];
 const left=before.slice(-35).replace(/\{[^{}]*\}/gu,''), right=after.slice(0,45).replace(/\{[^{}]*\}/gu,'');
 const context=left+raw+right;
 if(/生命值所受伤害/u.test(before)&&/转换为能量/u.test(after))return ['health-damage-to-energy','受伤转能比例'];
 if(/几率无视致死伤害/u.test(right))return ['lethal-hit-prevention-chance','致死伤害豁免几率'];
 if(/拾取能量球.{0,10}$/u.test(left)&&/生命/u.test(right))return ['energy-orb-to-health','能量球恢复生命比例'];
 if(/(?:恢复|治愈)\s*$/u.test(left)&&/生命|血量|护盾/u.test(right))return [/护盾/u.test(right)?'shield-restoration':'health-restoration',/护盾/u.test(right)?'护盾恢复比例':'生命恢复比例'];
 if(/^\s*年以来/u.test(right))return ['__literal','历史年份'];
 if(/(?:的)?(?:几率|机会)/u.test(right.slice(0,12)))return ['trigger-chance','触发几率'];
 if(/名敌人|额外敌人/u.test(right.slice(0,12)))return ['target-count','目标数量'];
 if(/^\s*种/u.test(right))return ['status-count','异况种类数'];
 if(/学派.*加成/u.test(context))return ['school-bonus','学派加成'];
 if(/['“](真相|纯净|毁坏|正义|熵数|序列|数列)['”]/u.test(right))return ['syndicate-effect','集团效果等级'];
 if(/^\s*起火灾/u.test(right))return ['fire-extinguish-count','灭火数量'];
 if(unit==='%'&&/暴率和暴伤/u.test(context))return ['critical-bonus','双暴加成'];
 if(unit==='%'&&/每击杀一个敌人，暴率和暴伤/u.test(before))return ['critical-bonus-decay','双暴加成降低'];
 if(/%/u.test(raw)&&/效果.*传播|效果的.*剩余|有效时间为/u.test(context))return ['effect-duration-retention','效果持续时间保留比例'];
 if(unit==='秒') {
  if(/恢复时间减少\s*$/u.test(left))return ['respawn-time-reduction','恢复时间缩减'];
  if(/冷却(?:时间)?\s*[：:]?\s*$/u.test(left)||/^\s*(?:冷却)/u.test(right))return ['cooldown','冷却时间'];
  if(/持续\s*$/u.test(left))return ['buff-duration','效果持续时间'];
  if(/无敌/u.test(right))return ['invulnerability-duration','无敌时间'];
  if(/免疫击倒/u.test(left))return ['knockdown-immunity-duration','击倒免疫时间'];
  if(/免疫失衡/u.test(left))return ['stagger-immunity-duration','失衡免疫时间'];
  if(/击倒|失衡/u.test(context)&&/免疫/u.test(context))return ['immunity-duration','免疫时间'];
  if(/小地图|揭示|标记/u.test(context))return ['reveal-duration','目标揭示时间'];
  if(/每\s*$/u.test(left))return ['trigger-interval','触发间隔'];
  if(/^\s*内.*(?:命中|击中)/u.test(right))return ['trigger-window','触发时间窗口'];
  return ['effect-duration','效果时间'];
 }
 if(/^(?:层|次|发|个)$/u.test(unit))return [unit==='层'?'stack-count':unit==='发'?'hit-count':'target-count',unit==='层'?'层数':unit==='发'?'命中次数':'目标数量'];
 if(unit==='米' && /每秒\s*$/u.test(left))return ['pull-speed','牵引速度'];
 if(unit==='米') {
  if(/攻击.{0,6}范围|近战攻击/u.test(context))return ['melee-range','攻击范围'];
  if(/雷达/u.test(right))return right.includes('寻物')?['loot-radar','寻物雷达']:['enemy-radar','侦敌雷达'];
  if(/锁定|索敌|锁 onto/u.test(context))return ['targeting-range','索敌范围'];
  return ['effect-range','效果范围'];
 }
 const faction=factionDamageProperty(after)||factionDamageProperty(before);
 if(faction)return [faction.stat,faction.displayName];
 if(unit==='x')return /重击/u.test(context)?['heavy-attack-multiplier','重击倍率']:['damage-multiplier','伤害倍率'];
 if(/生命球获得|生命球恢复/u.test(context))return ['health-orb-effectiveness','生命球恢复量'];
 if(/转化|转换/u.test(context)&&/过载护盾/u.test(context))return unit==='%'?['energy-to-overshields','能量转化护盾比例']:['energy-conversion-cap','能量转化上限'];
 if(/生命.*恢复\s*$/u.test(left))return ['health-on-hit','命中生命恢复'];
 if(/几率.*(?:爆炸|引爆)/u.test(right))return ['explosion-chance','爆炸几率'];
 if(/伤害转换为|伤害转化为/u.test(context)) {
  const type=/冲击/u.test(context)?'impact':/切割/u.test(context)?'slash':/穿刺/u.test(context)?'puncture':null;
  if(type)return ['damage-conversion-'+type,'伤害转化比例'];
 }
 // Prefer a property immediately following the amount, then the nearest one on
 // either side. This prevents the trigger's "生命" from stealing its damage buff.
 const candidates=PROPERTIES.flatMap(([stat,label,re])=>{
  const r=right.match(re), all=[...left.matchAll(new RegExp(re.source,'gu'))],l=all.at(-1);
  return [r?{stat,label,distance:r.index,side:0}:null,l?{stat,label,distance:left.length-l.index-l[0].length,side:1}:null].filter(Boolean);
 });
 candidates.sort((a,b)=>a.distance-b.distance||a.side-b.side);
 if(candidates.length)return [candidates[0].stat,candidates[0].label];
 return null;
}

function structureModProse(entry) {
 entry = normalizeElementalModEffects(entry);
 if(entry?.subject?.category!=='mod'||(entry.subject.categoryRefs||[]).some(id=>['auramod','archonmod','4kmod'].includes(id)))return {entry:compactModEffectTemplates(entry),unresolved:[]};
 const rebuild=(entry.effects||[]).some(effect=>/(?:^|-)effect-\d+$/u.test(effect.stat));
 const effects=rebuild?[]:[...(entry.effects||[])];
 const details=rebuild?modEffectLines(entry):entry.effectDetails||[];
 let changed=rebuild;
 const unresolved=[];
 const next=details.map(line=>{
  const source=String(line), pattern=/(\{[^{}]*\})|((?:[+\-−]+\s*)?(?:[x×]\s*)?\d+(?:,\d{3})*(?:\.\d+)?(?:\s*(?:%|％|秒|米|点|层|次|发|个))?)/gu;
  const matches=[...source.matchAll(pattern)].filter(match=>!match[1]);
  let output='',cursor=0;
  for(const match of matches){
   const raw=match[2],before=source.slice(0,match.index),after=source.slice(match.index+raw.length);
   const value=Number(raw.match(/\d+(?:,\d{3})*(?:\.\d+)?/u)[0].replace(/,/gu,''))*(/[-−]/u.test(raw)?-1:1);
   const unit=/[x×]/u.test(raw)?'x':raw.match(/(%|％|秒|米|点|层|次|发|个)$/u)?.[1]?.replace('％','%')||'';
   const property=classify(before,after,raw,unit);
   if(!property){unresolved.push({text:source,raw});continue;}
   const [stat,label]=property;
   if(stat==='__literal')continue;
   let index=effects.findIndex(effect=>effect.stat===stat&&effect.value===value&&String(effect.unit||'')===unit);
   if(index<0){index=effects.length;effects.push({stat,displayName:label,value,unit});}
   const amount=unit==='x'?`x{effects.${index}.value}`:/^[+\-−]/u.test(raw)?`{effects.${index}.amount}`:`{effects.${index}.value}{effects.${index}.unit}`;
   output+=source.slice(cursor,match.index)+amount;cursor=match.index+raw.length;changed=true;
  }
  return output+source.slice(cursor);
 });
 if(rebuild&&!effects.length){
  const copy=next.join(' ');
  const cosmetic=/特效/u.test(copy);
  effects.push({stat:cosmetic?'bullet-jump-cosmetic':'conclave-stance',displayName:cosmetic?'旋身飞跃特效':'武形秘仪架式',enabled:true});
 }
 // Bind property words only immediately following their own numeric reference.
 // Trigger prose elsewhere in the sentence is left intact.
 const escape=value=>value.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
 let bound=next.map(line=>effects.reduce((text,effect,index)=>{
  const labels=[effect.displayName,...(effect.stat==='health'?['点生命','生命值','生命']:effect.stat==='attack-speed'?['攻击速度']:[])];
  return labels.reduce((copy,label)=>copy.replace(new RegExp(`(\\{effects\\.${index}\\.(?:amount|unit)\\})(\\s*)${escape(label)}`,'gu'),`$1$2{effects.${index}.displayName}`),text);
 },String(line)));
 for (const [index,effect] of [...effects].entries()) {
  if (effect.stat !== 'fire-rate') continue;
  const pair = new RegExp(`(\\{effects\\.${index}\\.displayName\\})\\s*/\\s*蓄力速度`, 'gu');
  if (!bound.some(line=>{pair.lastIndex=0;return pair.test(line)})) continue;
  let chargeIndex=effects.findIndex(item=>item.stat==='charge-rate'&&item.value===effect.value&&item.unit===effect.unit);
  if(chargeIndex<0){chargeIndex=effects.length;effects.push({stat:'charge-rate',displayName:'蓄力速度',value:effect.value,unit:effect.unit});}
  bound=bound.map(line=>line.replace(pair,`$1 / {effects.${chargeIndex}.amount} {effects.${chargeIndex}.displayName}`));
  changed=true;
 }
 if(JSON.stringify(bound)!==JSON.stringify(details))changed=true;
 return {entry:compactModEffectTemplates(normalizeHeavyCriticalEffects(normalizeFactionModEffects(changed?{...entry,effects,effectDetails:bound}:entry))),unresolved};
}

module.exports={classify,structureModProse};
