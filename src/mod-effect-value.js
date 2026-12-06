'use strict';

const MOD_EFFECT_MODES = Object.freeze(['add', 'none', 'remove', 'multiply']);
function resolveModEffectValue(effect) {
  const raw = effect?.value;
  let prefix = '', number, end;
  if (typeof raw === 'number') {
    number = raw;
    if (raw < 0 || Object.is(raw, -0)) prefix = '-';
  } else if (typeof raw === 'string') {
    const match = raw.trim().match(/^([+\-−×xX]?)\s*((?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+\-]?\d+)?)(?:\s*(?:[~～]|to)\s*((?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+\-]?\d+)?))?$/iu);
    if (!match) throw new Error('Mod effect value must be a finite number, signed numeric string or numeric range');
    prefix = match[1]; number = Number(match[2]);
    if (match[3] !== undefined) end = Number(match[3]);
  } else {
    throw new Error('Mod effect value must be a finite number, signed numeric string or numeric range');
  }
  if (!Number.isFinite(number) || (end !== undefined && !Number.isFinite(end))) throw new Error('Mod effect value must be finite');
  const configured = effect.mode === undefined ? 'add' : effect.mode;
  if (!MOD_EFFECT_MODES.includes(configured)) throw new Error('Invalid Mod effect mode: ' + configured);
  const explicit = prefix === '-' || prefix === '−' ? 'remove'
    : prefix === '+' ? 'add' : /^[×xX]$/u.test(prefix) ? 'multiply' : null;
  const legacyMultiplier = effect.mode === undefined && ['x', '×'].includes(effect.unit);
  const mode = explicit || (legacyMultiplier ? 'multiply' : configured);
  if (end !== undefined) {
    const range = [Math.abs(number), Math.abs(end)];
    const signed = range.map(value => mode === 'remove' ? -value : value);
    // Keep both endpoints; never choose an endpoint for a scalar calculation.
    return { mode, magnitude: range.join('~'), value: signed.join('~'), range: signed };
  }
  const magnitude = Math.abs(number);
  return { mode, magnitude, value: mode === 'remove' ? -magnitude : magnitude };
}
function isModEffectValue(effect) {
  try { resolveModEffectValue(effect); return true; } catch { return false; }
}
module.exports = { MOD_EFFECT_MODES, resolveModEffectValue, isModEffectValue };
