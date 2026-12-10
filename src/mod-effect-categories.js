'use strict';
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const definitions=[],statCategories=new Map();
function group(id,label,stats=[],aliases=[],parent='mod'){
  definitions.push({id,canonical:`${id.slice(0,-3)} Mods`,displayName:`${label} Mod`,aliases:[label,`${label}卡`,...aliases],parent,
    description:`涉及${label}的 Mod，包含正面和负面效果；组合效果计入成员分类。`,
    sources:[{label:'已录入 Mod 的结构化效果、专属装备限制及共享组合效果'}],updatedAt:'2026-10-25'});
  for(const stat of stats){const ids=statCategories.get(stat)||[];ids.push(id);statCategories.set(stat,ids);}
}
group('damagemod','基伤',['damage','base-damage','melee-damage','rifle-damage','pistol-damage','shotgun-damage','sniper-rifle-damage','companion-damage','no-crit-damage'],['基础伤害']);
group('meleedamagemod','近战基伤',['melee-damage']);
group('criticalchancemod','爆率',['critical-chance','flat-critical-chance','weak-point-critical-chance','slide-critical-chance','turret-critical-chance'],['暴率','暴击率','暴击几率']);
group('criticaldamagemod','爆伤',['critical-damage','melee-critical-damage','great-critical-damage','max-critical-damage','turret-critical-damage'],['暴伤','暴击伤害']);
for(const stat of ['critical-chance-and-damage','critical-bonus','critical-bonus-decay'])statCategories.set(stat,['criticalchancemod','criticaldamagemod']);
group('statuschancemod','触发几率',['status-chance','heavy-attack-status-chance','proc-chance-multiplier'],['触率','触发率','异况几率']);
for(const stat of ['status-and-crit-chance','status-and-critical-chance'])statCategories.set(stat,['criticalchancemod','statuschancemod']);
group('statusdamagemod','异况伤害',['status-damage','heavy-attack-status-damage'],['元素师']);
group('statusdurationmod','异况持续',['status-duration']);
group('fireratemod','射速',['fire-rate']);
group('attackspeedmod','攻速',['attack-speed','maxinum-attack-speed'],['攻击速度']);
group('multishotmod','多重射击',['multishot'],['多重']);
group('reloadspeedmod','装填速度',['reload-speed','ordnance-reload-time'],['换弹','装填']);
group('magazinemod','弹匣',['magazine'],['弹匣容量']);
statCategories.set('reload-speed-and-magazine',['reloadspeedmod','magazinemod']);
group('ammomaxmod','备弹',['maximum-ammo','great-maximum-ammo'],['最大弹药']);
group('ammopickupmod','弹药拾取',['ammo-pickup','rifle-ammo-recovery','pistol-ammo-recovery','shotgun-ammo-recovery','sniper-ammo-recovery']);
group('ammoefficiencymod','弹药效率',['ammo-efficiency']);
group('punchthroughmod','穿透',['punch-through']);
group('projectilespeedmod','投射物速度',['projectile-speed','flight-speed','ordnance-projectile-speed','turret-projectile-speed'],['弹速','飞行速度']);
group('accuracymod','精准度',['accuracy']);
group('recoilcontrolmod','后坐力',['weapon-recoil','recoil'],['后坐']);
group('zoommod','变焦',['zoom']);
group('blastareamod','爆炸范围',['blast-radius','blasxt-range']);
group('damagemultipliermod','独立增伤',['great-damage','damage-multiplier','damage-vulnerability','companion-summon-damage','damage-percent'],['独立乘区','易伤']);
group('flatdamagemod','伤害实例',['flat-damage']);
group('weakpointdamagemod','弱点伤害',['great-weakpoint-damage','weak-point-multiplier','headshot-multiplier','headshot-damage','bodyshot-damage'],['爆头伤害']);
group('finisherdamagemod','处决伤害',['finisher-damage'],['处决']);
group('slamdamagemod','震地伤害',['slam-damage','shockwave-damage'],['震地','震波伤害']);
group('slideattackmod','滑行攻击',['slide-attack-damage','slide-critical-chance'],['滑攻']);
group('healthmod','生命',['health','maximum-health','companion-health','health-percentage'],['最大生命','生命值']);
group('shieldmod','护盾',['shields','shield','shield-capacity','max-shield-capacity','shield-percentage','overloaded-shield','overloaded-shields','maximum-overloaded-shield'],['最大护盾']);
group('armormod','护甲',['armor','companion-armor','armor-percentage']);
group('energymaxmod','能量上限',['energy','energy-max','maximum-energy','operator-energy-and-weapon'],['最大能量']);
group('shieldgatemod','盾保',['full-shield-gate-duration'],['护盾门']);
group('shieldrechargemod','护盾恢复',['shield-recharge','shield-recharge-delay','shield-restoration','energy-spent-to-shields','energy-to-overshields']);
group('healingmod','生命恢复',['health-regen','health-regeneration','health-restoration','health-on-hit','heal','heal-rate','heal-percent','heal-percent-per-second','heal-per-second','maxinum-heal-per-second','health-orb-effectiveness','energy-orb-to-health','life-steal'],['治疗','回血','吸血']);
group('energyrecoverymod','能量恢复',['energy-regen','energy-regeneration','energy-refund','health-damage-to-energy'],['回蓝','回能']);
group('overguardmod','超宏防护',['overguard']);
group('damagereductionmod','减伤',['damage-reduction','airborne-damage-reduction','knockdown-damage-resistance','damage-block'],['伤害减免']);
group('resistancemod','抗性',['physical-damage-resistance','elemental-resistance','toxin-resistance','heat-resistance','cold-resistance','electricity-resistance','radiation-resistance','blast-resistance','tau-resistance','environmental-ice-shield-resistance']);
group('invulnerabilitymod','无敌免伤',['invulnerability-duration','invulnerability-chance']);
group('statusimmunitymod','异况免疫',['immunity-duration']);
group('knockdownresistancemod','抗击倒',['knockdown-resistance','knockdown-resistance-chance','knockdown-immunity-duration','stagger-immunity-duration','hard-landing-resistance'],['击倒抵抗']);
group('recoverymod','起身恢复',['knockdown-recovery','stagger-recovery']);
group('revivemod','复活',['revive-speed','revive-time','revive-duration','headshot-revive-duration','revive-chance','bleedout-duration'],['倒地恢复']);
group('strengthmod','强度',['ability-strength','self-ability-strength','ally-ability-strength'],['技能强度']);
group('rangemod','技能范围',['ability-range'],['范围']);
group('durationmod','技能持续',['ability-duration','companion-ability-duration'],['持续']);
group('efficiencymod','技能效率',['ability-efficiency','efficiency','max-efficiency'],['效率']);
group('castingspeedmod','施放速度',['casting-speed'],['施法速度']);
group('aurastrengthmod','光环效果',['aura-strength','aura-effectiveness']);
group('meleerangemod','攻击范围',['melee-range','attack-range'],['近战范围']);
group('combomod','连击',['combo-duration','melee-combo-duration','self-melee-combo-duration','ally-melee-combo-duration','initial-combo','max-initial-combo','combo-count','combo-count-chance']);
group('initialcombomod','初始连击',['initial-combo','max-initial-combo'],['初连'],'combomod');
group('combodurationmod','连击持续',['combo-duration','melee-combo-duration','self-melee-combo-duration','ally-melee-combo-duration'],['连击时间'],'combomod');
group('combocountmod','连击获取',['combo-count','combo-count-chance'],['连击数'],'combomod');
group('heavyattackefficiencymod','重击效率',['heavy-attack-efficiency']);
group('heavyattackspeedmod','重击速度',['heavy-attack-speed'],['重击前摇']);
group('heavydamagemod','重击伤害');
group('heavyattackmod','重击');
group('teleportmod','瞬移');
group('criticaltiermod','暴击等级',[],['暴击升级']);
group('tennokaimod','气解',[],['Tennokai','天诺凯']);
group('movementspeedmod','移速',['movement-speed','movespeed','ally-speed','sprint-speed','utility-sprint-speed','peacemaker-movement-speed','resonator-command-speed'],['移动速度','冲刺速度']);
group('parkourmod','跑酷',['parkour-velocity','bullet-jump','mobility','jump-height','double-jump','slide','friction','dodge-speed','aim-glide-wall-latch-duration','aim-glide-duration','aim-glide-gravity','gravity'],['跑酷速度']);
group('enemyradarmod','敌人雷达',['enemy-radar','reveal-duration'],['侦敌雷达']);
group('lootradarmod','物品雷达',['loot-radar'],['寻物雷达']);
group('pickuprangemod','拾取范围',['pickup-range'],['吸取']);
group('lootmod','掉落采集',['drop-chance','extra-drop','pickup-count','extra-pickup-count','extra-pickup-chance','luck'],['掉落','采集']);
group('hackingmod','入侵',['hacking-time','chance'],['骇入']);
// Generic probability is not an intrusion stat. Only actual hacking cards add it.
statCategories.delete('chance');
group('scanningmod','扫描',['scan-range','scan-consume','scan-progress']);
group('stealthmod','隐身静音',['noise-reduction']);
group('crowdcontrolmod','控制',['stun-duration','freeze-duration','slow','ragdoll-chance','pull-speed','enemy-accuracy','corpus-accuracy','enemy-armor','enemy-shield-capacity','infested-speed','blind-range']);
group('summonmod','召唤分身',['amount','alive-duration','pustule-amont','pustule-duration','construct-count']);
group('cooldownmod','技能冷却',['cooldown','forge-cooldown']);
group('trackingmod','侦测索敌',['check-range','checik-range','targeting-range','leap-range','check-duration']);
group('bouncemod','弹跳',['bounce-count']);
group('goremod','分尸',['gore-chance']);
group('cosmeticmod','装饰特效',['flower-size','bullet-jump-cosmetic','cosmetic-cold-bullet-jump-damage','cosmetic-electric-bullet-jump-damage']);
group('kdrivetrickmod','滑板特技',['trick-score-threshold','trick-score-multiplier','trick-score-cap','hollar']);
group('vehicleresourcemod','载具引擎',['fuel-recharge','fuel-capacity','engine-efficiency','hover-efficiency','slide-efficiency','sprint-efficiency']);
group('vehiclemobilitymod','载具机动',['ship-speed','boost-speed','k-drive-speed','k-drive-sprint-speed','k-drive-grind-speed','k-drive-grind-magnetism','k-drive-double-jump-height','k-drive-jump-height','jump-charge-time','fall-speed']);
group('railjackweaponmod','星舰武器',['forward-artillery-damage','turret-damage','ordnance-damage','turret-heat-capacity','ordnance-lock-time','turret-range']);
group('railjacksupportmod','星舰后勤',['forge-capacity','fire-extinguish-count','omni-resource-cost']);
group('factiondamagemod','派系伤害');
for(const [id,label] of Object.entries({grineer:'Grineer',corpus:'Corpus',infested:'Infested',orokin:'奥罗金',sentient:'Sentient',murmur:'Murmur'})){
 group(`damageto${id}mod`,`对${label}伤害`,[`damage-to-${id}`],[`对 ${label}伤害`],'factiondamagemod');
 statCategories.set(`damage-to-${id}`,['factiondamagemod',`damageto${id}mod`]);
}
group('elementaldamagemod','元素伤害');group('physicaldamagemod','物理伤害');
for(const [stat,label] of Object.entries({impact:'冲击',puncture:'穿刺',slash:'切割',heat:'火焰',cold:'冰冻',electricity:'电击',toxin:'毒素',blast:'爆炸',radiation:'辐射',gas:'毒气',magnetic:'磁力',viral:'病毒',corrosive:'腐蚀',void:'虚空',tau:'Tau'})){
 const parent=['impact','puncture','slash'].includes(stat)?'physicaldamagemod':'elementaldamagemod';
 group(`${stat}damagemod`,`${label}伤害`,[],[label],parent);
 for(const key of [stat,`${stat}-damage`,`flat-${stat}`,`flat-${stat}-damage`,`bullet-jump-${stat}-damage`])statCategories.set(key,[parent,`${stat}damagemod`]);
}
group('statusapplicationmod','异况施加',['status-stack','status-stacks-spread','magnetic-status-chance','viral-status-chance','gas-status-chance','impact-status','explosion-chance']);
group('damageconversionmod','伤害转换',['damage-conversion-impact','damage-conversion-puncture','damage-conversion-slash','logged-to-impact']);
group('syndicatemod','集团',['syndicate-effect']);
group('exclusivemod','专属',[],['专属卡','装备专属']);
group('abilityaugmentmod','技能强化',[],['技能强化卡','战甲强化']);
group('setmod','组合',[],['组合卡','组合Mod','组合效果']);
group('railjackbattlemod','星舰战斗技能');
group('digitalmod','数码防护');
group('operatormod','指挥官学派',['school-bonus','void-sling-range','transference-static-duration','operator-buff-duration']);
group('experiencemod','经验',['experience']);
group('chargeattackmod','蓄力',['charge-rate']);
group('beamrangemod','光束射程',['beam-length']);
group('damagefalloffmod','伤害衰减',['damage-falloff']);
group('evasionmod','闪避',['evasion']);
group('blockingmod','格挡',['block-angle']);
group('shieldbypassmod','无视护盾');
group('stickyprojectilemod','粘附弹药');
group('statusresistancemod','异况抵抗',['negative-effect-duration']);
const genericCompat=new Set(['warframe','companion','beast','robotic','sentinel','kubrow','kavat','vulpaphyla','predasite','moa','hound','claws','kubrow claws','kavat claws','helminth claws','melee','pistol','rifle','shotgun','primary','aura','archwing','archmelee','archgun','parazon','k-drive','necramech','any','unique','tome','pistol (no aoe)','rifle (no aoe)','assault rifle','bow','sniper','thrown','thrown melee','daggers','dual daggers','dual swords','fists','glaives','hammers','heavy blade','nikanas','machetes','nunchaku','polearms','sparring','rapiers','scythes','staves','sword and shield','swords','blade and whip','tonfas','whips','dual nikanas','gunblade','heavy scythe','two-handed nikana','assault saw','warfans']);
const {items:compatOverrides}=require('../knowledge/facts/mod-compatibility-overrides.json');
const setCache=new Map();
function setCategories(ref,officialModSet,family){
 if(!ref && (officialModSet||family)){
  const directory=path.join(root,'knowledge/mod-sets');
  for(const name of fs.readdirSync(directory)){
   if(!name.endsWith('.json'))continue;
   const set=JSON.parse(fs.readFileSync(path.join(directory,name),'utf8'));
   if((officialModSet && set.officialModSet===officialModSet)||(family && set.family===family)){
    return set.categoryRefs||[];
   }
  }
 }
 if(!ref)return [];
 const file=path.resolve(root,String(ref).split('#')[0]);
 if(!file.startsWith(path.resolve(root,'knowledge/mod-sets')+path.sep))return [];
 try{const stamp=fs.statSync(file).mtimeMs;let cached=setCache.get(file);if(!cached||cached.stamp!==stamp){cached={stamp,refs:JSON.parse(fs.readFileSync(file,'utf8')).categoryRefs||[]};setCache.set(file,cached);}return cached.refs;}catch{return [];}
}
function effectCategoryRefs(entry,item={}){
 const refs=new Set(),add=id=>refs.add(id),effects=entry.effects||[];
 const text=[...(entry.effectDetails||[]),...(entry.effectDetailsEn||[])].join('\n');
 const canonical=entry.subject?.canonical||item.canonical||item.name||'';
 const uniqueName=entry.officialUniqueName||item.uniqueName||'';
 const compat=compatOverrides[uniqueName]?.compatName||item.compatName||entry.compatName;
 if(compat && !genericCompat.has(String(compat).trim().toLowerCase()))add('exclusivemod');
 if(item.traits?.augment || /强化[:：]|\bAugment\b/u.test(text))add('abilityaugmentmod');
 for(const effect of effects){
  const stat=effect.stat;
  // Enemy HP used to calculate an explosion and equipment thresholds are not HP upgrades.
  if(['health','maximum-health'].includes(stat) && /(?:所击敌人最大生命|敌人最大生命|target.{0,20}(?:health|life))/iu.test(text) && effect.mode==='none')continue;
  if(stat==='health' && /伤害/u.test(effect.displayName||'')){add('flatdamagemod');continue;}
  if(stat==='damage' && !/基伤|近战伤害/u.test(effect.displayName||'') && effect.unit!=='%'){add('flatdamagemod');continue;}
  for(const id of statCategories.get(stat)||[])add(id);
  if(stat==='ally-health-on-kill')add('healingmod');
  if(stat==='self-health-on-kill')add('healthmod');
  if(stat==='weapon-damage')add(/独立乘区/.test(text)?'damagemultipliermod':'damagemod');
  if(stat==='buff'){add('damagemod');add('healthmod');add('armormod');}
  if(stat==='damage' && (entry.subject?.categoryRefs||[]).includes('meleemod'))add('meleedamagemod');
 }
 if(/连击|\bcombo\b/iu.test(text) && !(entry.subject?.categoryRefs||[]).includes('stancemod'))add('combomod');
 if(/气解|\bTennokai\b/iu.test(text))add('tennokaimod');
 if(/隐身|隐形|\binvisib/iu.test(text))add('stealthmod');
 if(/扫描|\bscann/iu.test(text))add('scanningmod');
 if(/掉落.{0,10}(?:能量球|生命球|补给球)|(?:拾取|拾起).{0,10}(?:资源|现金)|储物[柜箱]|摧毁.{0,40}容器/u.test(text))add('lootmod');
 if(/掉落能量球/u.test(text))add('energyrecoverymod');
 if(/掉落生命球/u.test(text))add('healingmod');
 if(/虚空弹射/u.test(text))add('operatormod');
 if(/定身|晕眩|击晕|致盲|恐惧状态|减缓敌人速度|嘲讽/u.test(text))add('crowdcontrolmod');
 if(/揭示.{0,45}敌人/u.test(text))add('enemyradarmod');
 if(/枪声|\bSilence\b/iu.test(text))add('stealthmod');
 if(/免疫异况/u.test(text))add('statusimmunitymod');
 if(/抵抗击倒|抵抗坠落|失衡效果/u.test(text))add('knockdownresistancemod');
 if(/不消耗.{0,10}(?:弹药|能量弹)|\bAmmo Efficiency\b/iu.test(text))add('ammoefficiencymod');
 if(/无视.{0,5}护盾/u.test(text))add('shieldbypassmod');
 if(/几率粘在/u.test(text))add('stickyprojectilemod');
 if(/不耗蓝|不消耗能量/u.test(text))add('efficiencymod');
 if(/二段跳|二重跳/u.test(text))add('parkourmod');
 if(/(?:施加|触发|传播).{0,25}(?:异况|状态)|在反弹时爆炸/u.test(text))add('statusapplicationmod');
 if(/状态传播|异况传播/u.test(text))add('statusapplicationmod');
 if(/分身攻击/u.test(text))add('summonmod');
 if((entry.subject?.categoryRefs||[]).includes('peculiarmod'))add('cosmeticmod');
 if(/格挡/u.test(text))add('blockingmod');
 if(item.type==='Stance Mod' || canonical==='Harrowing Spire')add('stancemod');
 if(/入侵|\bhack(?:ing)?\b/iu.test(text))add('hackingmod');
 if(/重击.{0,20}(?:伤害|增伤)|(?:Heavy Attack.{0,20}Damage)/iu.test(text))add('heavydamagemod');
 if(/重击|\bHeavy Attack/iu.test(text))add('heavyattackmod');
 if(/瞬移|\bteleport/iu.test(text))add('teleportmod');
 if([...refs].some(id=>['heavyattackefficiencymod','heavyattackspeedmod','heavydamagemod'].includes(id)))add('heavyattackmod');
 if(entry.setBonusRef || entry.setFamily || item.modSet || item.traits?.set){add('setmod');for(const id of setCategories(entry.setBonusRef,item.modSet,entry.setFamily))add(id);}
 if(/对\s*Sentient\s*(?:的)?伤害|Damage to Sentients?/iu.test(text)){add('factiondamagemod');add('damagetosentientmod');}
 if(/\/Syndicate\//u.test(uniqueName))add('syndicatemod');
 if(/\/Powersuits\//u.test(uniqueName) && /(?:Augment|DisablePassive)/u.test(uniqueName))add('abilityaugmentmod');
 if(/^(?:Anti-V|Byteryte|Computer Cop|Drive-Duster|Keep-Clean|Soft Safe|Trojan Tracker|Worm Away)$/u.test(canonical))add('digitalmod');
 if((entry.subject?.categoryRefs||[]).includes('plexusmod') && !effects.length)add('railjackbattlemod');
 return [...refs];
}
function normalizeEffectCategoryRefs(entry,item={}){
 return [...new Set([...(entry.subject?.categoryRefs||[]),...effectCategoryRefs(entry,item)])];
}
module.exports={categories:definitions,effectCategoryRefs,normalizeEffectCategoryRefs};
