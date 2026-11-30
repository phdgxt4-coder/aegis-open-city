export const REQUIRED_PARTS = 3;
export const REQUIRED_DRONES = 2;

export function createSignalState(source = {}) {
  const parts = Array.isArray(source.parts) ? source.parts : [];
  const drones = Array.isArray(source.drones) ? source.drones : [];
  return {
    towerBriefingShown: source.towerBriefingShown === true,
    firstPartDialogueShown: source.firstPartDialogueShown === true,
    parts: [parts[0] === true, parts[1] === true, parts[2] === true],
    drones: [0, 1].map(i => ['SCAN', 'COMBAT'].includes(drones[i]) ? drones[i] : null),
  };
}

export function advanceSignalState(source, event) {
  const state = createSignalState(source);
  if (!event || typeof event.type !== 'string') return state;
  if (event.type === 'tower-briefing') state.towerBriefingShown = true;
  if (event.type === 'first-part-dialogue') state.firstPartDialogueShown = true;
  if (event.type === 'collect-part' && Number.isInteger(event.index) && event.index >= 0 && event.index < REQUIRED_PARTS) state.parts[event.index] = true;
  if ((event.type === 'scan-drone' || event.type === 'defeat-drone') && Number.isInteger(event.index) && event.index >= 0 && event.index < REQUIRED_DRONES && state.drones[event.index] == null) {
    state.drones[event.index] = event.type === 'scan-drone' ? 'SCAN' : 'COMBAT';
  }
  return state;
}

export function isSignalMissionComplete(index, source, context = {}) {
  const state = createSignalState(source);
  if (index === 3) return context.towerDistance < 7;
  if (index === 4) return state.parts.every(Boolean);
  if (index === 5) return state.drones.every(Boolean);
  return false;
}

export function signalPlayStyle(source) {
  const state = createSignalState(source);
  return state.drones.includes('COMBAT') ? 'COMBAT' : state.drones.includes('SCAN') ? 'SCAN' : null;
}
