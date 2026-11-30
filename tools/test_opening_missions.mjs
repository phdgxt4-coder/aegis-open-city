import assert from 'node:assert/strict';
import { advanceOpeningState, appendSaveArchive, createOpeningState, FOLLOW_DISTANCE_METERS, isOpeningMissionComplete, migrateLegacyMissionIndex } from '../opening-missions.js';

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
m02 = advanceOpeningState(m02, { type: 'pick-fuse' });
assert.equal(m02.fuseCollected, false, 'M02 must not allow collecting the installed fuse again');
assert.equal(m02.signalRestored, true, 'The repaired signal remains complete after an invalid repeat interaction');

const legacySave = { v: 1, mIdx: 0, cells: 4, kills: 7, got: [1, 0], x: 12, z: -8 };
const migratedLegacySave = { ...legacySave, mIdx: migrateLegacyMissionIndex(legacySave.mIdx, 9) };
assert.equal(migratedLegacySave.mIdx, 3, 'A reproduced v1 save at M04 resumes at the new M04 campaign index');
assert.equal(migratedLegacySave.cells, legacySave.cells, 'Legacy resources survive migration');
assert.equal(migratedLegacySave.kills, legacySave.kills, 'Legacy combat progress survives migration');
assert.deepEqual(migratedLegacySave.got, legacySave.got, 'Legacy collected-pickup flags survive migration');
assert.equal(migrateLegacyMissionIndex(2, 9), 5, 'Legacy mission progress advances by the three new opening missions');
assert.equal(migrateLegacyMissionIndex(99, 9), 9, 'Legacy progress is capped at the current mission count');
assert.equal(migrateLegacyMissionIndex(-1, 9), 0, 'Invalid legacy mission indices do not advance progress');

const previousSave = JSON.stringify(legacySave);
const archive = appendSaveArchive([], previousSave);
assert.deepEqual(archive, [previousSave], 'Starting a new game keeps an exact copy of the previous local save');
assert.deepEqual(appendSaveArchive(archive, ''), archive, 'Empty saves are not added to the archive');
assert.deepEqual(appendSaveArchive(['a', 'b', 'c'], 'd', 3), ['b', 'c', 'd'], 'The archive stays bounded without dropping newest progress');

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
m03 = advanceOpeningState(m03, { type: 'c01-played' });
const resumedM03 = createOpeningState(JSON.parse(JSON.stringify(m03)));
assert.equal(resumedM03.c01Played, true, 'Completed C01 remains marked after save serialization and resume');
assert.equal(isOpeningMissionComplete(2, resumedM03), true, 'Resuming after C01 preserves M03 completion prerequisites');

console.log('Opening mission state tests passed: M01–M03, legacy migration, archive preservation, and C01 resume.');
