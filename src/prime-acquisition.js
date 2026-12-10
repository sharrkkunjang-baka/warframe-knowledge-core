'use strict'

const { describePermanentLines, nodeLabelForRelic } = require('./perita-relics')

function relicWithNode(canonical, tier) {
  const node = nodeLabelForRelic(canonical)
  return node ? `${localizeRelicName(canonical)}（${tier}，${node.label} A 轮）` : `${localizeRelicName(canonical)}（${tier}）`
}

const FOUNDER_PRIME_CANONICALS = Object.freeze(new Set(['Excalibur Prime', 'Lato Prime', 'Skana Prime']))
function isFounderPrime(canonical) { return FOUNDER_PRIME_CANONICALS.has(String(canonical || '').trim()) }

const RELIC_ERA_ZH=Object.freeze({Lith:'古纪',Meso:'前纪',Neo:'中纪',Axi:'后纪'})
const TIER_ZH=Object.freeze({Rare:'金',Uncommon:'银',Common:'铜'})
function localizeRelicName(name){return String(name||'').replace(/^(Lith|Meso|Neo|Axi)\b/i,era=>RELIC_ERA_ZH[era[0].toUpperCase()+era.slice(1).toLowerCase()]||era)}
function relicRewardTier(reward){if(TIER_ZH[reward?.rarity])return TIER_ZH[reward.rarity];const raw=Number(reward?.chance),chance=raw>1?raw/100:raw;return chance<=0.02?'金':chance<=0.11?'银':'铜'}
// Prime Legends（{{ver|45.0}}，2026-12-09 起）把一批老 Prime 永久出库在 Perita：
// 名单唯一真源是 knowledge/facts/permanent-unvaulted-primes.json，运行时 availability.js 也从这里读。
const PERMANENT_UNVAULT_FACTS = (() => {
  try { return require('../knowledge/facts/permanent-unvaulted-primes.json') } catch (_) { return { frames: [], weapons: [] } }
})()
const PERMANENT_UNVAULT_NAMES = new Set(
  [...(PERMANENT_UNVAULT_FACTS.frames || []), ...(PERMANENT_UNVAULT_FACTS.weapons || [])]
    .map(name => String(name || '').trim().toLocaleLowerCase('en-US'))
    .filter(Boolean)
)
function isPermanentUnvaultedPrime(canonical) {
  return PERMANENT_UNVAULT_NAMES.has(String(canonical || '').trim().toLocaleLowerCase('en-US'))
}
function classifyPrimeAcquisition({isPrime,relicMethods=[],nonRelicMethods=[],canonical=null}={}){if(!isPrime)return{kind:'standard',status:null,methods:nonRelicMethods};if(nonRelicMethods.length)return{kind:'special-prime',status:'特殊来源',methods:nonRelicMethods};const permanent=isPermanentUnvaultedPrime(canonical);if(!relicMethods.length)return{kind:'prime-relic',status:permanent?'永久出库':'已入库',methods:[],permanent};const current=relicMethods.filter(method=>method.active),resurgence=relicMethods.filter(method=>method.resurgence);if(current.length)return{kind:'prime-relic',status:'当前出库',methods:current,permanent};if(resurgence.length)return{kind:'prime-relic',status:'Prime 重生',methods:resurgence,permanent};if(permanent)return{kind:'prime-relic',status:'永久出库',methods:[],permanent};return{kind:'prime-relic',status:'已入库',methods:[]}}
function renderPrimePartMethods(methods,partName){return(methods||[]).map(method=>`${partName}：开启${relicWithNode(method.relicCanonical,relicRewardTier(method))}遗物获得`)}
function renderPrimePartGroups(methods,{blueprintLabel='总图',componentNames=[]}={}){const byScope=new Map();for(const method of methods||[]){const variables=method.variables||{},label=method.scope==='blueprint'?blueprintLabel:(variables.partName||'部件'),relic=relicWithNode(method.relicCanonical,relicRewardTier(method));const values=byScope.get(label)||[];if(!values.includes(relic))values.push(relic);byScope.set(label,values)}const byRelics=new Map();for(const [label,relics] of byScope){const text=relics.join('；');const labels=byRelics.get(text)||[];labels.push(label);byRelics.set(text,labels)}return[...byRelics].map(([relics,labels])=>{const set=new Set(labels),allComponents=componentNames.length&&componentNames.every(name=>set.has(name));let label;if(set.has(blueprintLabel)&&allComponents)label='总图与部件';else if(allComponents&&set.size===componentNames.length)label='部件';else label=labels.map(name=>name.replace(/^.+?\s+(?=[^\s]+$)/,'')).join('、');return`${label}：${relics}`})}
function buildPrimeWeaponCardAcquisitionLines(weaponEntry, structuredMethods = []) {
  if (isFounderPrime(weaponEntry?.subject?.canonical)) return ['已绝版']
  const prime = weaponEntry?.acquisition?.prime
  if (prime?.kind !== 'prime-relic') return null
  const displayName = weaponEntry.subject?.displayName || weaponEntry.subject?.canonical
  if (prime.status === '已入库') return [`${displayName}当前已入库，官方当前掉落表中没有可刷取遗物。`]
  if (prime.status === '永久出库') {
    // 只列「这把武器自己的、且在佩里塔节点表里的」遗物。
    return describePermanentLines(weaponEntry?.subject?.canonical || displayName || '')
  }
  const componentNames = (weaponEntry.acquisition?.routes || [])
    .filter(route => route.scope === 'component')
    .map(route => route.variables?.partName)
    .filter(Boolean)
  return [
    `Prime 状态：${prime.status}`,
    ...renderPrimePartGroups(structuredMethods, { componentNames })
  ]
}
module.exports={RELIC_ERA_ZH,TIER_ZH,localizeRelicName,relicRewardTier,classifyPrimeAcquisition,renderPrimePartMethods,renderPrimePartGroups,buildPrimeWeaponCardAcquisitionLines,isFounderPrime}
