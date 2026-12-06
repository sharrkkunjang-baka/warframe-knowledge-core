'use strict';

const { renderGameText } = require('./game-text');
const { getLichPasswordModUsageLines } = require('./requiem-mod-usage');

function modDescriptionLines(entry, officialMod) {
  const lichPasswordLines = getLichPasswordModUsageLines(entry);
  if (lichPasswordLines.length) return lichPasswordLines;
  const direct = (entry.effectDetails || []).map(renderGameText).filter(Boolean);
  const official = (officialMod?.maxRankEffectsZh || []).map(renderGameText).filter(Boolean);
  const structured = (entry.effects || []).map(effect => {
    if (effect?.displayName && /[+\-\d%]/.test(effect.displayName)) return renderGameText(effect.displayName);
    if (!effect?.displayName) return '';
    const value = effect.value == null ? '' : `：${effect.value}${effect.unit || ''}`;
    return `${effect.displayName}${value}`;
  }).filter(Boolean);
  const effects = direct.length ? direct : official.length ? official : structured;
  const setBonus = (entry.setBonusDetails || []).map(renderGameText).filter(Boolean).map(text => `套装效果：${text}`);
  return [...effects, ...setBonus];
}

module.exports = { modDescriptionLines };
