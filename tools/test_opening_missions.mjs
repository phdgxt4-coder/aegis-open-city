import assert from 'node:assert/strict';
import { advanceOpeningState, createOpeningState, FOLLOW_DISTANCE_METERS, isOpeningMissionComplete } from '../opening-missions.js';

let state = createOpeningState();
state = advanceOpeningState(state, { type: 'follow', meters: 30, following: false });
assert.equal(state.followMeters, 0, 'M01 must not count walking when the player is not following Nora');
state = advanceOpeningState(state, { type: 'follow', meters: 18, following: true });
assert.equal(state.followMeters, 18);
state = advanceOpeningState(state, { type: 'open-gate' });
assert.equal(state.gateOpened, false, 'M01 gate must remain locked before 25 m');
state = advanceOpeningState(state, { type: 'follow', meters: 10, following: true });
assert.equal(state.followMeters, FOLLOW_DISTANCE_METERS, 'M01 follow distance is capped at 25 m');
state = advanceOpeningState(state, { type: 'open-gate' });
assert.equal(isOpeningMissionComplete(0, state, { atPlaza: false }), false, 'M01 also requires reaching the plaza');
assert.equal(isOpeningMissionComplete(0, state, { atPlaza: true }), true);

let m02 = createOpeningState();
m02 = advanceOpeningState(m02, { type: 'pick-fuse' });
assert.equal(m02.fuseCollected, false, 'M02 fuse is unavailable before scanning the signal box');
m02 = advanceOpeningState(m02, { type: 'scan-signal' });
assert.equal(m02.drawingSaved, true, 'M02 saves the drawing in the story log');
assert.equal(m02.signalRestored, false, 'Scanning alone does not restore the signal');
m02 = advanceOpeningState(m02, { type: 'pick-fuse' });
m02 = advanceOpeningState(m02, { type: 'install-fuse' });
assert.equal(isOpeningMissionComplete(1, m02), true);

let m03 = createOpeningState();
m03 = advanceOpeningState(m03, { type: 'scan-device', index: 0 });
m03 = advanceOpeningState(m03, { type: 'talk-leila' });
assert.equal(m03.leilaSpoken, false, 'M03 requires reaching the route and scanning both devices before Leila');
m03 = advanceOpeningState(m03, { type: 'reach-route' });
assert.equal(m03.routeReached, false, 'M03 Helix arrival requires reaching the transit route checkpoint first');
m03 = advanceOpeningState(m03, { type: 'reach-transit' });
m03 = advanceOpeningState(m03, { type: 'reach-route' });
m03 = advanceOpeningState(m03, { type: 'scan-device', index: 0 });
m03 = advanceOpeningState(m03, { type: 'scan-device', index: 1 });
m03 = advanceOpeningState(m03, { type: 'talk-leila' });
assert.equal(isOpeningMissionComplete(2, m03), true);

console.log('Opening mission state tests passed: M01–M03 prerequisites and transitions are enforced.');
