export const OPENING_MISSION_COUNT = 3;
export const FOLLOW_DISTANCE_METERS = 25;

export function migrateLegacyMissionIndex(index, missionCount) {
  const legacyIndex = Number(index);
  const count = Number(missionCount);
  if (!Number.isInteger(legacyIndex) || legacyIndex < 0 || !Number.isInteger(count) || count < OPENING_MISSION_COUNT) return 0;
  return Math.min(count, Math.max(OPENING_MISSION_COUNT, legacyIndex + OPENING_MISSION_COUNT));
}

export function appendSaveArchive(source, rawSave, maxEntries = 10) {
  const entries = Array.isArray(source) ? source.slice() : [];
  if (typeof rawSave !== 'string' || !rawSave) return entries;
  const limit = Number.isInteger(maxEntries) && maxEntries > 0 ? maxEntries : 10;
  entries.push(rawSave);
  return entries.slice(-limit);
}

export function createOpeningState(source = {}) {
  const meters = Number(source.followMeters);
  const devices = Array.isArray(source.devicesScanned) ? source.devicesScanned : [];
  const briefings = Array.isArray(source.briefingsShown) ? source.briefingsShown : [];
  return {
    followMeters: Number.isFinite(meters) ? Math.max(0, Math.min(FOLLOW_DISTANCE_METERS, meters)) : 0,
    gateOpened: source.gateOpened === true,
    signalScanned: source.signalScanned === true,
    fuseCollected: source.fuseCollected === true,
    signalRestored: source.signalRestored === true,
    drawingSaved: source.drawingSaved === true,
    transitReached: source.transitReached === true,
    routeReached: source.routeReached === true,
    devicesScanned: [devices[0] === true, devices[1] === true],
    leilaSpoken: source.leilaSpoken === true,
    briefingsShown: [briefings[0] === true, briefings[1] === true, briefings[2] === true],
    c01Played: source.c01Played === true,
  };
}

export function advanceOpeningState(source, event) {
  const state = createOpeningState(source);
  if (!event || typeof event.type !== 'string') return state;
  switch (event.type) {
    case 'follow': {
      const meters = Number(event.meters);
      if (event.following === true && Number.isFinite(meters) && meters > 0) {
        state.followMeters = Math.min(FOLLOW_DISTANCE_METERS, state.followMeters + meters);
      }
      break;
    }
    case 'open-gate':
      if (state.followMeters >= FOLLOW_DISTANCE_METERS) state.gateOpened = true;
      break;
    case 'scan-signal':
      if (!state.signalScanned) {
        state.signalScanned = true;
        state.drawingSaved = true;
      }
      break;
    case 'pick-fuse':
      if (state.signalScanned && !state.signalRestored) state.fuseCollected = true;
      break;
    case 'install-fuse':
      if (state.signalScanned && state.fuseCollected && !state.signalRestored) {
        state.fuseCollected = false;
        state.signalRestored = true;
      }
      break;
    case 'reach-transit':
      state.transitReached = true;
      break;
    case 'reach-route':
      if (state.transitReached) state.routeReached = true;
      break;
    case 'scan-device':
      if (state.routeReached && Number.isInteger(event.index) && event.index >= 0 && event.index < 2) {
        state.devicesScanned[event.index] = true;
      }
      break;
    case 'talk-leila':
      if (state.routeReached && state.devicesScanned.every(Boolean)) state.leilaSpoken = true;
      break;
    case 'briefing':
      if (Number.isInteger(event.index) && event.index >= 0 && event.index < OPENING_MISSION_COUNT) {
        state.briefingsShown[event.index] = true;
      }
      break;
    case 'c01-played':
      state.c01Played = true;
      break;
    default:
      break;
  }
  return state;
}

export function isOpeningMissionComplete(index, source, context = {}) {
  const state = createOpeningState(source);
  if (index === 0) return state.followMeters >= FOLLOW_DISTANCE_METERS && state.gateOpened && context.atPlaza === true;
  if (index === 1) return state.signalRestored && state.drawingSaved;
  if (index === 2) return state.transitReached && state.routeReached && state.devicesScanned.every(Boolean) && state.leilaSpoken;
  return false;
}
