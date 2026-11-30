export const NOVA_UNIT_COUNT = 6;
export const NOVA_WAVE_SIZE = 3;

export function createNovaFollowupState(source = {}) {
  const units = Array.isArray(source.unitsDown) ? source.unitsDown : [];
  return {
    towerPowered: source.towerPowered === true,
    m07DialoguePlayed: source.m07DialoguePlayed === true,
    c02Played: source.c02Played === true,
    m08BriefingShown: source.m08BriefingShown === true,
    unitsDown: Array.from({ length: NOVA_UNIT_COUNT }, (_, i) => units[i] === true),
    bankBriefingShown: source.bankBriefingShown === true,
    bankRecordRecovered: source.bankRecordRecovered === true,
    bankExitReached: source.bankExitReached === true,
  };
}

export function advanceNovaFollowupState(source, event) {
  const state = createNovaFollowupState(source);
  if (!event || typeof event.type !== 'string') return state;
  switch (event.type) {
    case 'power-tower': state.towerPowered = true; break;
    case 'play-m07-dialogue': if (state.towerPowered) state.m07DialoguePlayed = true; break;
    case 'play-c02': if (state.towerPowered) state.c02Played = true; break;
    case 'm08-briefing': if (state.c02Played) state.m08BriefingShown = true; break;
    case 'defeat-unit':
      if (state.c02Played && Number.isInteger(event.index) && event.index >= 0 && event.index < NOVA_UNIT_COUNT) state.unitsDown[event.index] = true;
      break;
    case 'bank-briefing': if (state.unitsDown.every(Boolean)) state.bankBriefingShown = true; break;
    case 'recover-bank-record': if (state.unitsDown.every(Boolean)) state.bankRecordRecovered = true; break;
    case 'leave-bank': if (state.bankRecordRecovered) state.bankExitReached = true; break;
    default: break;
  }
  return state;
}

export function activeNovaUnitIndices(source) {
  const state = createNovaFollowupState(source);
  if (state.unitsDown.every(Boolean)) return [];
  const offset = state.unitsDown.slice(0, NOVA_WAVE_SIZE).every(Boolean) ? NOVA_WAVE_SIZE : 0;
  return Array.from({ length: NOVA_WAVE_SIZE }, (_, i) => i + offset).filter(i => !state.unitsDown[i]);
}

export function isNovaMissionComplete(index, source) {
  const state = createNovaFollowupState(source);
  if (index === 6) return state.towerPowered;
  if (index === 7) return state.unitsDown.every(Boolean);
  if (index === 8) return state.bankRecordRecovered && state.bankExitReached;
  return false;
}
