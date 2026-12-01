import assert from 'node:assert/strict';
import { advanceCampaignRuntime, createCampaignRuntimeState, getCampaignObjective } from '../campaign-runtime.js';

let state = createCampaignRuntimeState();
assert.equal(state.currentMission, 'M10');
assert.equal(getCampaignObjective('M10', state).completed, false);
state = advanceCampaignRuntime(state, { type: 'scan', amount: 2 });
assert.equal(getCampaignObjective('M10', state).completed, false, 'partial scan cannot complete early');
state = advanceCampaignRuntime(state, { type: 'scan', amount: 1 });
assert.equal(state.currentMission, 'M11');
assert.deepEqual(state.rewards, ['M10']);

// Mission progression is sequential: future events cannot skip the active mission.
const before = JSON.stringify(state);
state = advanceCampaignRuntime(state, { missionId: 'M12', type: 'interact', amount: 99 });
assert.equal(JSON.stringify(state), before);
for (const pointId of ['radio-1', 'radio-2', 'radio-3']) state = advanceCampaignRuntime(state, { type: 'scan', target: 'radio', pointId });
assert.equal(state.currentMission, 'M12');
state = advanceCampaignRuntime(state, { type: 'collect', amount: 1 });
state = advanceCampaignRuntime(state, { type: 'interact', target: 'maintenance-valve', amount: 2 });
state = advanceCampaignRuntime(state, { type: 'interact', target: 'service-door' });
assert.equal(state.currentMission, 'M13');

// Three-wave defence advances one wave at a time and cannot be completed early.
state = advanceCampaignRuntime(state, { type: 'defend', amount: 30 });
state = advanceCampaignRuntime(state, { type: 'interact' });
assert.equal(state.currentMission, 'M14');
for (let i = 0; i < 3; i++) state = advanceCampaignRuntime(state, { type: 'interact' });
assert.equal(state.currentMission, 'M15');
for (const pointId of ['evac-checkpoint-1', 'evac-checkpoint-2', 'evac-checkpoint-3']) state = advanceCampaignRuntime(state, { type: 'reach', target: 'checkpoints', pointId });
state = advanceCampaignRuntime(state, { type: 'collect', amount: 4 });
assert.equal(state.currentMission, 'M15', 'civilian objective needs all eight');
state = advanceCampaignRuntime(state, { type: 'collect', amount: 4 });
assert.equal(state.variables.CIVILIANS_RESCUED, 8);
assert.equal(state.currentMission, 'M16');

// Explicit wave definition and unique titan reward.
let wave = createCampaignRuntimeState({ currentMission: 'M27' });
wave = advanceCampaignRuntime(wave, { type: 'defend', amount: 30 });
assert.equal(wave.currentMission, 'M27');
wave = advanceCampaignRuntime(wave, { type: 'defend', amount: 30 });
assert.equal(wave.currentMission, 'M27');
wave = advanceCampaignRuntime(wave, { type: 'defend', amount: 30 });
assert.equal(wave.currentMission, 'M28');

let titan = createCampaignRuntimeState({ currentMission: 'M22' });
for (let i = 0; i < 3; i++) titan = advanceCampaignRuntime(titan, { type: 'interact', target: 'stabilizer' });
titan = advanceCampaignRuntime(titan, { type: 'choice', choice: 'FREE' });
titan = advanceCampaignRuntime(titan, { type: 'choice', choice: 'FREE' });
assert.equal(titan.variables.TITANS_FREED, 1, 'repeated choice cannot repeat titan reward');
titan = advanceCampaignRuntime(titan, { type: 'reach', target: 'ocean-exit' });
assert.equal(titan.currentMission, 'M23');
assert.equal(titan.rewards.filter(id => id === 'M22').length, 1);

// M46 and M67 update the special flags, and JSON save/resume keeps progress.
let choices = createCampaignRuntimeState({ currentMission: 'M46' });
choices = advanceCampaignRuntime(choices, { type: 'collect', target: 'archive', amount: 3 });
choices = advanceCampaignRuntime(choices, { type: 'choice', choice: 'SAVE' });
assert.equal(choices.variables.M46_ARCHIVE_SAVED, 1);
const resumed = createCampaignRuntimeState(JSON.parse(JSON.stringify(choices)));
assert.deepEqual(resumed, choices);
resumed.currentMission = 'M67';
for (let i = 0; i < 7; i++) choices = advanceCampaignRuntime(resumed, { type: 'interact', target: 'connector' });
choices = advanceCampaignRuntime(choices, { type: 'defend', amount: 20 });
choices = advanceCampaignRuntime(choices, { type: 'choice', choice: 'LET_042_CHOOSE' });
assert.equal(choices.variables['042_MEMORY'], 1);

console.log('Campaign runtime mission tests passed.');
