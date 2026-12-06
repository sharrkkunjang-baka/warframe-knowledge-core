'use strict';

const registry=require('../knowledge/facts/ability-channeling.json');
const byLanguageKey=new Map(registry.abilities.map(row=>[row.nameLanguageKey,row]));
const byIdentity=new Map(registry.abilities.flatMap(row=>row.officialUniqueNames.map(id=>[id,row])));
function abilityChannelingFields(ability){
  // `ischanneled` intentionally follows the user-approved Seismic Bond list.
  // It does NOT mean continuous energy drain. A true value may be conditional;
  // consumers must evaluate channeledConditions for the current loadout/state.
  const rule=byLanguageKey.get(ability.nameLanguageKey||ability.nameKey)
    ||byIdentity.get(ability.officialUniqueName||ability.uniqueName||ability.abilityId);
  return {ischanneled:Boolean(rule),
    channeledConditions:rule?structuredClone(rule.conditions):[],
    channeledNotes:rule?structuredClone(rule.notes):[]};
}
module.exports={abilityChannelingFields};
