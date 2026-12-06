'use strict';
const rewards = require('../knowledge/facts/descendia-arcane-rewards.json');

function appendDescendiaArcaneRewards(methods, canonical) {
  const pools = rewards.pools.filter(pool => pool.arcanes.includes(canonical));
  if (!pools.length) return methods;
  const both = pools.length === 2;
  const mode = both ? 'normal-and-steel-path' : pools[0].mode;
  const steelOnly = mode === 'steel-path';
  const label = both ? '普通和钢铁' : steelOnly ? '钢铁' : '普通';
  const canonicalLabel = both ? 'Normal and Steel Path' : steelOnly ? 'Steel Path' : 'Normal';
  // Reviewed mode-specific weekly pools replace stale/zero-probability copies.
  const existing = (methods || []).filter(method => !/Descendia|沉沦之地/i.test(String(method.sourceCanonical || '') + String(method.sourceDisplayName || '')));
  return [...existing, {
    type: 'reward-or-drop', sourceKind: 'mission-reward',
    sourceCanonical: `${canonicalLabel} The Descendia weekly reward`,
    sourceDisplayName: `${label}沉沦之地每周轮换奖励`,
    locationId: 'activity.the-descendia', missionTypeId: 'mission-type.the-descendia',
    probability: null, availability: 'weekly-rotation',
    ...(steelOnly ? { prerequisite: 'steel-path' } : {}),
    variables: { weeklyRewardMode: mode, rewardStages: rewards.rewardStages },
    requirements: { type: 'none' }, reviewStatus: 'approved',
    provenance: {
      source: 'de-official-drop-tables', url: both ? 'https://www.warframe.com/droptables' : pools[0].dropTableUrl,
      patchNotesUrl: rewards.patchNotesUrl, wikiUrl: rewards.sourceUrl, reviewedAt: rewards.reviewedAt
    }
  }];
}
module.exports = { appendDescendiaArcaneRewards };
