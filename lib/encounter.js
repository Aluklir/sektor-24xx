import { words } from './rules.js';
import { problem } from './store.js';

const invalid = text => { throw problem(502, text); };
const clamp = (n, max) => Math.min(max, Math.max(0, n));

export function prepareEncounterRisk(c, risk, declared) {
  const active = c.hero.encounter;
  if (declared != null && (!declared || typeof declared !== 'object' ||
      ![1, 2, 3].includes(declared.threat))) invalid('Ведущий не указал силу противника.');
  if (active || declared) {
    const combat = active || {
      name: words(declared.name, 140, 'Противник', true), threat: declared.threat,
      heroPoints: 0, foePoints: 0, rounds: 0
    };
    risk.combat = { ...combat };
    if (!combat.foePoints) risk.lethal = false;
  }
  if (c.difficulty === 'easy') risk.lethal = false;
  if (c.difficulty === 'realism' && c.hero.survival?.strained) risk.hindered = true;
}

function strength(c, skillName) {
  const die = c.hero.skills.find(s => s.name === skillName)?.die || 6;
  // Only training in the skill used for this exchange counts.
  const trained = die >= 12 ? 2 : die >= 10 ? 1 : 0;
  return Math.max(trained, { novice: 0, veteran: 1, legend: 2 }[c.power] || 0);
}

export function rollEncounter(c, pending, pick) {
  const {risk, roll} = pending;
  if (risk.combat) {
    const {heroPoints, foePoints, rounds, threat} = risk.combat;
    const nextHero = heroPoints + Number(roll.outcome !== 'catastrophe');
    const nextFoe = foePoints + Number(roll.outcome !== 'success');
    const result = nextHero === 2 ? (nextFoe === 2 ? 'costlyVictory' : 'victory') :
      nextFoe === 2 ? 'defeat' : 'ongoing';
    roll.combat = {rounds: rounds + 1, heroPoints: nextHero, foePoints: nextFoe, result};
    if (c.difficulty === 'realism') {
      const exertion = clamp(threat - strength(c, risk.skill), 3);
      roll.combat.fatigue = exertion === 0 ? 0 : clamp(exertion + {success:-1,complication:0,catastrophe:1}[roll.outcome], 3);
    }
  }
  const state = c.hero.survival;
  if (c.difficulty !== 'realism' || !state) return;
  const load = loadTier(state);
  if (load > state.testedLoad) {
    const value = pick(6);
    roll.endurance = {value, sides:6, load, passed: value >= (load === 2 ? 5 : 4)};
  }
}

export function resolveEncounter(c, pending, reply) {
  const exchange = pending.roll?.combat;
  if (exchange) {
    const {rounds, heroPoints, foePoints, result} = exchange;
    if (result === 'ongoing' && c.status === 'active') {
      if (reply.task) invalid('Бой продолжается. Награду можно выдать после исхода.');
      c.hero.encounter = {...pending.risk.combat, rounds, heroPoints, foePoints};
    } else delete c.hero.encounter;
  } else if (c.hero.encounter && pending.stage === 'action') {
    if (reply.disengaged !== true) invalid('Для следующего обмена в бою нужна проверка.');
    delete c.hero.encounter;
  }
  if (c.difficulty !== 'realism') return;
  const state = c.hero.survival ||= {hoursWithoutFood:0, fatigue:0, testedLoad:0, strained:false};
  const time = reply.survival ?? {};
  if (typeof time !== 'object' || Array.isArray(time) ||
      (time.hours != null && (!Number.isInteger(time.hours) || time.hours < 0 || time.hours > 72)) ||
      (time.meal != null && typeof time.meal !== 'boolean') ||
      (time.rest != null && !['short', 'full'].includes(time.rest))) invalid('Ведущий прислал некорректные данные об отдыхе.');
  if (exchange && time.rest) invalid('Отдых возможен после боевой проверки.');
  const check = pending.roll?.endurance;
  if (check) {
    state.testedLoad = check.load;
    if (!check.passed) state.strained = true;
  }
  state.hoursWithoutFood = time.meal ? 0 : clamp(state.hoursWithoutFood + (time.hours || 0), 72);
  const recovery = time.rest === 'full' ? 6 : time.rest === 'short' ? 2 : 0;
  state.fatigue = clamp(state.fatigue + (exchange?.fatigue || 0) - recovery, 6);
  const tier = loadTier(state);
  state.testedLoad = Math.min(tier, state.testedLoad);
  if (!tier) state.strained = false;
}

function loadTier(state) {
  if (state.fatigue >= 6 || state.hoursWithoutFood >= 24) return 2;
  return state.fatigue >= 3 || state.hoursWithoutFood >= 12 ? 1 : 0;
}
