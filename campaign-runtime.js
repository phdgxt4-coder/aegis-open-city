import { campaignMissions } from './campaign-data.js';

const FIRST_MISSION = 10;
const LAST_MISSION = 72;
const IDS = Object.freeze(campaignMissions.map(m => m.id));
const n = value => Math.max(0, Number.isFinite(Number(value)) ? Number(value) : 0);
const missionNumber = id => Number(String(id || '').replace(/^M/i, ''));
const validId = id => /^M(?:1[0-9]|[2-6][0-9]|7[0-2])$/.test(String(id || '').toUpperCase());
const keyOf = value => String(value ?? '').trim().toUpperCase();

function step(type, count = 1, id = type, options = {}) {
  return { id, type, count, optional: false, ...options };
}

// These definitions intentionally describe interaction contracts, not rendering or combat.
const SPECIAL = {
  M10: [step('scan', 3, 'breakpoint')],
  M11: [step('scan', 3, 'radio')],
  M12: [step('collect', 1, 'power-key'), step('interact', 2, 'maintenance-valve'), step('interact', 1, 'service-door')],
  M13: [step('defend', 30, 'shelter-panel'), step('interact', 1, 'shelter-gate')],
  M14: [step('interact', 3, 'terminal')],
  M15: [step('reach', 3, 'checkpoints'), step('collect', 8, 'civilians', { target: 'CIVILIAN' })],
  M22: [step('interact', 3, 'stabilizer'), step('choice', 1, 'titan-decision', { choices: ['FREE', 'NEUTRALIZE'] }), step('reach', 1, 'ocean-exit')],
  M27: [step('defend', 30, 'wave-1'), step('defend', 30, 'wave-2'), step('defend', 30, 'wave-3')],
  M34: [step('defend', 20, 'protect-042'), step('choice', 1, 'titan-decision', { choices: ['FREE', 'NEUTRALIZE'] })],
  M42: [step('interact', 2, 'barn'), step('scan', 1, 'harvester'), step('collect', 4, 'farmers', { target: 'CIVILIAN' })],
  M46: [step('collect', 3, 'archive'), step('choice', 1, 'archive-decision', { choices: ['SAVE', 'ERASE'] })],
  M50: [step('reach', 3, 'exit-points'), step('collect', 2, 'survivors', { target: 'SURVIVOR', optional: true })],
  M56: [step('defend', 20, 'protect-leila'), step('choice', 1, 'titan-decision', { choices: ['FREE', 'NEUTRALIZE'] })],
  M62: [step('interact', 2, 'gate'), step('defend', 1, 'escort'), step('collect', 6, 'civilians', { target: 'CIVILIAN' })],
  M65: [step('interact', 3, 'stabilizer'), step('choice', 1, 'titan-decision', { choices: ['FREE', 'NEUTRALIZE'] })],
  M67: [step('interact', 7, 'connector'), step('defend', 20, 'gate-defense'), step('choice', 1, '042-decision', { choices: ['COMMAND', 'LET_042_CHOOSE'] })],
  M69: [step('interact', 2, 'evacuation-door'), step('collect', 2, 'survivors', { target: 'SURVIVOR', optional: true })],
};

function inferSteps(mission) {
  const text = `${mission.goal || ''} ${mission.gameplay || ''}`;
  const match = text.match(/(?:3|4|6|7|8|ثلاث|ثلاثة|أربع|الأربعة|ستة|الستة|سبع|السبعة|ثمان)/);
  let count = match ? 3 : 1;
  if (/4|أربع|الأربعة/.test(text)) count = 4;
  if (/6|ستة|الستة/.test(text)) count = 6;
  if (/7|سبع|السبعة/.test(text)) count = 7;
  if (/8|ثمان/.test(text)) count = 8;
  if (/ثلاثين|30/.test(text) && !/3 نقاط|3 لوحات|3 أجهزة/.test(text)) return [step('defend', 30)];
  if (/45/.test(text)) return [step('defend', 45)];
  if (/60 ثانية/.test(text)) return [step('defend', 60)];
  if (/اختيار|خيارَي|اختر/.test(text)) return [step('choice')];
  if (/دافع|حماية|احمِ|صد/.test(text)) return [step('defend', 1)];
  if (/اجمع|التقط|استعد|أنقذ|وصل/.test(text) && !/وصل إلى|وصل للخروج|وصل لمنصة|وصل لبرج/.test(text)) return [step('collect', count)];
  if (/امسح|عطّل|حدد|افصل|أعد توجيه/.test(text)) return [step('scan', count)];
  if (/تفاعل|شغّل|افتح|فعّل|اقطع|حرّك|زرع|أدخل/.test(text)) return [step('interact', count)];
  return [step('reach')];
}

export const campaignObjectiveDefinitions = Object.freeze(Object.fromEntries(
  campaignMissions.filter(m => missionNumber(m.id) >= FIRST_MISSION && missionNumber(m.id) <= LAST_MISSION)
    .map(m => [m.id, { id: m.id, title: m.title, goal: m.goal, steps: SPECIAL[m.id] || inferSteps(m) }])
));

function blankMission(id) {
  const definition = campaignObjectiveDefinitions[id];
  return { id, progress: {}, flags: {}, completed: false, rewarded: false, definition: definition ? undefined : undefined };
}

function hydrateMission(id, source = {}) {
  const result = blankMission(id);
  if (source && typeof source === 'object') {
    result.progress = source.progress && typeof source.progress === 'object' ? { ...source.progress } : {};
    result.flags = source.flags && typeof source.flags === 'object' ? { ...source.flags } : {};
    result.completed = source.completed === true;
    result.rewarded = source.rewarded === true;
  }
  return result;
}

export function createCampaignRuntimeState(source = {}) {
  const missions = {};
  for (let i = FIRST_MISSION; i <= LAST_MISSION; i++) {
    const id = `M${String(i).padStart(2, '0')}`;
    missions[id] = hydrateMission(id, source.missions?.[id]);
  }
  const vars = { CIVILIANS_RESCUED: 0, TITANS_FREED: 0, '042_MEMORY': 0, M46_ARCHIVE_SAVED: 0, S09_ARCHIVE_SAVED: 0, VOSS_EVIDENCE: 0, ...(source.variables || {}) };
  vars.CIVILIANS_RESCUED = n(vars.CIVILIANS_RESCUED);
  vars.TITANS_FREED = Math.min(4, n(vars.TITANS_FREED));
  vars['042_MEMORY'] = vars['042_MEMORY'] ? 1 : 0;
  vars.M46_ARCHIVE_SAVED = vars.M46_ARCHIVE_SAVED ? 1 : 0;
  vars.S09_ARCHIVE_SAVED = vars.S09_ARCHIVE_SAVED ? 1 : 0;
  vars.VOSS_EVIDENCE = vars.M46_ARCHIVE_SAVED && vars.S09_ARCHIVE_SAVED ? 1 : 0;
  const current = validId(source.currentMission) ? keyOf(source.currentMission) : 'M10';
  return { version: 1, currentMission: current, missions, variables: vars, rewards: Array.isArray(source.rewards) ? [...new Set(source.rewards.filter(validId))] : [] };
}

function completedSteps(mission, definition) {
  return definition.steps.every(s => s.optional || n(mission.progress[s.id]) >= s.count || mission.flags[s.id] === true);
}
function eventAmount(event) { return Math.max(1, n(event.amount ?? event.value ?? 1)); }
function matches(stepDef, event) {
  const target = keyOf(event.target ?? event.id ?? event.name);
  return !stepDef.target || !target || target === keyOf(stepDef.target) || target === keyOf(stepDef.id);
}
function claim(state, mission) {
  if (!mission.rewarded) { mission.rewarded = true; if (!state.rewards.includes(mission.id)) state.rewards.push(mission.id); }
}
function advanceVariable(state, id, event, mission) {
  const amount = event.amount == null ? 1 : n(event.amount);
  if (id === 'M15' && mission.flags.civiliansAwarded !== true && n(mission.progress.civilians) >= 8) { state.variables.CIVILIANS_RESCUED += 8; mission.flags.civiliansAwarded = true; }
  if (id === 'M42' && mission.flags.civiliansAwarded !== true && n(mission.progress.farmers) >= 4) { state.variables.CIVILIANS_RESCUED += 4; mission.flags.civiliansAwarded = true; }
  if (id === 'M50' || id === 'M69') { const rescued = Math.min(2, n(mission.progress.survivors)); if (rescued > 0 && mission.flags.civiliansAwarded !== true) { state.variables.CIVILIANS_RESCUED += rescued; mission.flags.civiliansAwarded = true; } }
  if ((id === 'M22' || id === 'M34' || id === 'M56' || id === 'M65') && event.type === 'choice' && keyOf(event.choice ?? event.value) === 'FREE' && mission.flags.titanAwarded !== true) { state.variables.TITANS_FREED += 1; mission.flags.titanAwarded = true; }
  if (id === 'M67' && event.type === 'choice' && keyOf(event.choice ?? event.value) === 'LET_042_CHOOSE') state.variables['042_MEMORY'] = 1;
  if (id === 'M46' && event.type === 'choice') state.variables.M46_ARCHIVE_SAVED = keyOf(event.choice ?? event.value) === 'SAVE' ? 1 : 0;
  state.variables.VOSS_EVIDENCE = state.variables.M46_ARCHIVE_SAVED && state.variables.S09_ARCHIVE_SAVED ? 1 : 0;
  return amount;
}

export function advanceCampaignRuntime(source, event = {}) {
  const state = createCampaignRuntimeState(source);
  const id = validId(event.missionId) ? keyOf(event.missionId) : state.currentMission;
  if (!campaignObjectiveDefinitions[id] || id !== state.currentMission) return state;
  const mission = state.missions[id];
  const definition = campaignObjectiveDefinitions[id];
  if (mission.completed) return state;
  const type = keyOf(event.type).toLowerCase();
  for (const s of definition.steps) {
    if (!s.optional && (n(mission.progress[s.id]) >= s.count || mission.flags[s.id] === true)) continue;
    if (s.optional && (type !== s.type || !matches(s, event))) continue;
    if (!s.optional && (type !== s.type || !matches(s, event))) continue;
    if (s.type === 'choice') {
      const choice = keyOf(event.choice ?? event.value);
      if (s.choices && !s.choices.includes(choice)) continue;
      mission.flags[s.id] = true; mission.progress[s.id] = 1;
    } else if (s.type === 'reach' || s.type === 'scan' || s.type === 'interact' || s.type === 'collect' || s.type === 'defend') {
      const next = Math.min(s.count, n(mission.progress[s.id]) + eventAmount(event));
      mission.progress[s.id] = next;
      if (next >= s.count) mission.flags[s.id] = true;
    }
    if (event.pointId != null) mission.flags[`point:${keyOf(event.pointId)}`] = true;
    advanceVariable(state, id, event, mission);
    break;
  }
  if (type === 'complete' && event.force === true) mission.flags.forced = true;
  if (completedSteps(mission, definition) || mission.flags.forced === true) {
    mission.completed = true; claim(state, mission);
    const next = missionNumber(id) + 1;
    if (next <= LAST_MISSION) state.currentMission = `M${String(next).padStart(2, '0')}`;
  }
  return state;
}

export function getCampaignObjective(missionId, source = {}) {
  const state = createCampaignRuntimeState(source);
  const id = validId(missionId) ? keyOf(missionId) : state.currentMission;
  const definition = campaignObjectiveDefinitions[id];
  if (!definition) return null;
  const mission = state.missions[id];
  const steps = definition.steps.map(s => ({ ...s, progress: Math.min(s.count, n(mission.progress[s.id])), complete: s.optional ? false : n(mission.progress[s.id]) >= s.count || mission.flags[s.id] === true }));
  return { id, title: definition.title, goal: definition.goal, steps, completed: mission.completed, active: id === state.currentMission, variables: { ...state.variables } };
}

export { FIRST_MISSION, LAST_MISSION };
