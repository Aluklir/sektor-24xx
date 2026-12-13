import {randomInt} from 'node:crypto';
import {array, words, strings, match, key} from './rules.js';
import {problem} from './store.js';

const text = (v, max = 240) => words(v, max, 'Impulse', true);
function num(value, min, max = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw problem(400, 'Недопустимое число в листе Impulse.');
  return value;
}
const list = (v, max = 12) => array(v ?? [], max, 'Impulse');
const find = (rows, name) => rows.find(row => match(row.name, name));
function unique(rows, name) {
  if (find(rows, name)) throw problem(400, 'Такое название уже есть в чарнике.');
}
export function impulseStats(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw problem(400,'Проверьте список характеристик.');
  const names = new Set();
  const entries = array(Object.entries(input), 80, 'Характеристики');
  return Object.fromEntries(entries.map(([raw, value]) => {
    const name = text(raw, 80);
    if (/[\r\n=]/.test(name) || names.has(key(name)) || !Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) {
      throw problem(400,'У каждой характеристики должно быть уникальное название и числовое значение.');
    }
    names.add(key(name));
    return [name, value];
  }));
}
export function impulseProfile(data) {
  const stats = impulseStats(data.stats ?? {});
  const maxHp = data.maxHp == null ? undefined : num(data.maxHp, 1, Number.MAX_SAFE_INTEGER);
  return {stats, maxHp, talents: strings(data.talents ?? [], 16, 160, 'Умения'),
    explanation: words(data.explanation, 1200, 'Описание героя')};
}
export function impulseBio(data) {
  return {name:text(data.name, 100), origin:text(data.origin, 1800), appearance:words(data.appearance, 1200, 'Внешность'),
    statNotes:words(data.statNotes, 1600, 'Особенности героя')};
}
const limits = {easy:2, medium:1, hard:0, realism:0};
export function impulseOutcome(roll = randomInt(100)) {
  if (roll >= 95) return 'criticalSuccess';
  return roll < 5 ? 'criticalFailure' : 'ordinary';
}
const attackChanceNames = [
  'шанс критического удара', 'шанс критической атаки', 'шанс крита', 'крит шанс',
  'critical hit chance', 'attack critical chance', 'crit chance', 'critical chance', 'critchance'
];
export function attackCritChance(stats) {
  const values = new Map(Object.entries(stats).map(([name,value]) => [key(name).replace(/[\s,()%]+$/u,''),value]));
  for (const name of attackChanceNames) {
    if (values.has(name)) return Math.max(0, Math.min(100, values.get(name)));
  }
  return null;
}
export function attackCritical(chance, roll = randomInt(1_000_000)) {
  return roll < Math.round(chance * 10_000);
}
export function beginImpulse(c) {
  const body = c.draft.stats.body;
  const max = c.draft.maxHp ?? (Number.isInteger(body) && body >= 1 && body <= 10 ? 8 + body : 12);
  c.hero = {...c.draft, id:c.draftId, hp:max, maxHp:max, resources:[], injuries:[], equipment:[], milestones:[],
    ...(c.difficulty === 'realism' ? {hoursAwake:0, hoursHungry:0} : {})};
  c.director = {chances:limits[c.difficulty], opponents:c.director?.opponents || []};
  c.status = 'active';
}
export function impulseRisk(c, reply, draw = impulseOutcome, drawAttack = attackCritical) {
  const decision = reply.risk;
  if (!decision || typeof decision !== 'object') throw problem(400,'Нет описания риска.');
  c.pending.stakes = text(decision?.stakes, 800);
  c.pending.lethal = decision.lethal === true;
  c.pending.outcome = decision.risky === false ? 'ordinary' : draw();
  const chance = attackCritChance(c.hero.stats);
  if (decision.attack === true && chance !== null) c.pending.attackCritical = drawAttack(chance);
  if (c.pending.outcome !== 'criticalSuccess' && c.director.chances > 0 && decision.severe === true && decision.safeguard) {
    c.pending.safeguard = text(decision.safeguard, 400);
  }
  c.pending.stage = 'resolution';
}

function applyResources(h, data) {
  const knownAbilities = new Set(h.resources.flatMap(r => r.abilities.map(a => JSON.stringify([r.name,a.name]))));
  for (const r of list(data.resources)) {
    const name = text(r.name, 120);
    unique(h.resources, name);
    const max = num(r.max, 1, Number.MAX_SAFE_INTEGER);
    h.resources.push({name, max, value:num(r.value ?? max, 0, max), recovery:text(r.recovery), overdraw:r.overdraw === true, abilities:[]});
  }
  for (const a of list(data.abilities)) {
    const r = find(h.resources, a.resource);
    if (!r) throw problem(400, 'Неизвестный ресурс.');
    const name = text(a.name, 120);
    unique(r.abilities, name);
    r.abilities.push({name, cost:num(a.cost, 1, r.max)});
  }
  for (const use of list(data.uses)) {
    const r = find(h.resources, use.resource);
    const ability = r && find(r.abilities, use.name);
    if (!ability || !knownAbilities.has(JSON.stringify([r.name,ability.name]))) throw problem(400, 'Неизвестная способность.');
    if (ability.cost > r.value) {
      if (!use.acceptedCost || !r.overdraw) throw problem(400, 'Недостаточно ресурса.');
      h.injuries.push(text(use.acceptedCost));
    }
    r.value = Math.max(0, r.value - ability.cost);
  }
  for (const gain of list(data.recharge)) {
    const r = find(h.resources, gain.resource);
    if (!r) throw problem(400, 'Неизвестный ресурс.');
    r.value = Math.min(r.max, r.value + num(gain.amount, 1, r.max));
  }
}

export function impulseEffects(c, data, pending) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw problem(400, 'Нет данных хода Impulse.');
  const h = c.hero;
  applyResources(h, data);
  for (const item of list(data.equipment)) {
    const name = text(item.name, 120);
    unique(h.equipment, name);
    h.equipment.push({name, damage:num(item.damage ?? 0,0), armor:num(item.armor ?? 0,0), coverage:words(item.coverage,240)});
  }
  for (const name of list(data.removeEquipment)) h.equipment = h.equipment.filter(x => !match(x.name, name));
  if (data.hit) {
    const armor = data.hit.armor ? find(h.equipment, data.hit.armor) : null;
    if (data.hit.armor && !armor) throw problem(400, 'Неизвестная броня.');
    const modifier = {easy:-1,medium:0,hard:1,realism:1}[c.difficulty];
    const damage = Math.max(0, num(data.hit.base,1) - (armor?.armor || 0) + modifier);
    h.hp = Math.max(0, h.hp - damage);
  }
  for (const foe of list(data.opponents)) {
    const name = text(foe.name, 120);
    let row = find(c.director.opponents, name);
    if (!row) {
      const max = num(foe.max, 1);
      row = {name, hp:max, max, condition:''};
      c.director.opponents.push(row);
    }
    const weapon = foe.weapon && find(h.equipment, foe.weapon);
    if (foe.weapon && !weapon) throw problem(400, 'Неизвестное снаряжение.');
    const base = weapon ? weapon.damage : num(foe.damage ?? 0,0);
    const critical = pending.attackCritical === true && foe.fromAttack === true;
    const armor = num(foe.armor ?? 0,0);
    const damage = Math.max(0, base - armor + (critical ? base : 0));
    row.hp = Math.max(0, row.hp - damage);
    if (foe.condition != null) row.condition = words(foe.condition,240);
  }
  for (const injury of list(data.injuries)) {
    const label = text(injury, 320);
    if (!h.injuries.includes(label)) h.injuries.push(label);
  }
  for (const healed of list(data.healed)) h.injuries = h.injuries.filter(label => label !== healed);
  if (c.difficulty === 'realism') {
    const elapsed = num(data.hours ?? 0, 0, 720);
    h.hoursHungry = data.meal === true ? 0 : h.hoursHungry + elapsed;
    h.hoursAwake = data.sleep === true || data.safeNight === true ? 0 : h.hoursAwake + elapsed;
  }
  if (data.safeNight === true) {
    let health = Math.ceil(h.maxHp / ({easy:1,medium:2,hard:4,realism:4}[c.difficulty]));
    if (c.difficulty === 'realism' && h.hoursHungry >= 12) health = Math.floor(health/2);
    if (c.difficulty !== 'realism' || !h.injuries.length || data.treated === true) h.hp = Math.min(h.maxHp, h.hp + health);
  }
  const changes = [...list(data.statChanges, 80)];
  // Older replies used a single one-point milestone with automatic body/HP growth.
  const legacy = data.growth && {...data.growth, delta:1};
  if (legacy && !changes.length) changes.push(legacy);
  const stats = new Map(Object.entries(h.stats));
  for (const change of changes) {
    const name = text(change.stat, 80);
    const stat = [...stats.keys()].find(label => match(label, name)) ?? name;
    const reason = text(change.reason, 320);
    const previous = stats.get(stat) ?? 0;
    const delta = change.delta;
    if (!Number.isFinite(delta)) throw problem(400,'Недопустимое число в листе Impulse.');
    const awardId = words(change.awardId, 160, 'Награда');
    if (delta > 0 && h.milestones.some(m => {
      if (!match(m.stat, stat) || (m.delta ?? 1) <= 0) return false;
      if (awardId && m.awardId) return match(m.awardId, awardId);
      return match(m.reason, reason) && (m.delta ?? 1) === delta;
    })) continue;
    const next = previous + delta;
    const value = Number.isInteger(next) ? next : Number(next.toPrecision(15));
    stats.set(stat, value);
    if (stat === 'body' && change === legacy && !c.draft?.maxHp) h.maxHp++;
    h.milestones.push({stat,delta,reason,...(awardId && {awardId})});
  }
  if (changes.length) h.stats = impulseStats(Object.fromEntries(stats));
  if (data.rescued === true) {
    if (!pending.safeguard || !c.director.chances) throw problem(400, 'Некорректный исход сцены.');
    c.director.chances--;
  }
  if (data.goal) {
    const goal = text(data.goal);
    if (!c.finishedTasks.some(x => match(x.task,goal))) {
      c.finishedTasks.push({task:goal,heroId:h.id});
      c.director.chances = limits[c.difficulty];
    }
  }
  if (!h.hp && data.death === true && pending.lethal) {
    h.dead = true;
    c.status = 'dead';
  }
}

