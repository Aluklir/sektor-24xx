import {randomInt} from 'node:crypto';
import {array, words, strings, match} from './rules.js';
import {problem} from './store.js';

const stats = ['body','agility','mind'];
const text = (v, max = 240) => words(v, max, 'Impulse', true);
function num(value, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw problem(400, 'Недопустимое число в листе Impulse.');
  return value;
}
const list = (v, max = 12) => array(v ?? [], max, 'Impulse');
const find = (rows, name) => rows.find(row => match(row.name, name));
function unique(rows, name) {
  if (find(rows, name)) throw problem(400, 'Такое название уже есть в чарнике.');
}
function ratings(input) {
  return Object.fromEntries(stats.map(key => [key, num(input?.[key], 1, 10)]));
}
export function impulseProfile(data) {
  return {stats: ratings(data.stats), talents: strings(data.talents ?? [], 16, 160, 'Умения'),
    explanation: text(data.explanation, 1200)};
}
export function impulseBio(data) {
  return {name:text(data.name, 100), origin:text(data.origin, 1800), appearance:words(data.appearance, 1200, 'Внешность')};
}
const limits = {easy:2, medium:1, hard:0, realism:0};
export const impulseOutcome = (roll = randomInt(100)) => roll < 5 ? 'criticalFailure' : roll >= 95 ? 'criticalSuccess' : 'ordinary';
export function beginImpulse(c) {
  const max = 8 + c.draft.stats.body;
  c.hero = {...c.draft, id:c.draftId, hp:max, maxHp:max, resources:[], injuries:[], equipment:[], milestones:[],
    ...(c.difficulty === 'realism' ? {hoursAwake:0, hoursHungry:0} : {})};
  c.director = {chances:limits[c.difficulty], opponents:c.director?.opponents || []};
  c.status = 'active';
}
export function impulseRisk(c, reply, draw) {
  const decision = reply.risk;
  if (!decision || typeof decision !== 'object') throw problem(400,'Нет описания риска.');
  c.pending.stakes = text(decision?.stakes, 800);
  c.pending.lethal = decision.lethal === true;
  c.pending.outcome = draw();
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
    const max = num(r.max, 1, 999);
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
    h.equipment.push({name, damage:num(item.damage ?? 0,0,99), armor:num(item.armor ?? 0,0,99), coverage:words(item.coverage,240)});
  }
  for (const name of list(data.removeEquipment)) h.equipment = h.equipment.filter(x => !match(x.name, name));
  if (data.hit) {
    const armor = data.hit.armor ? find(h.equipment, data.hit.armor) : null;
    if (data.hit.armor && !armor) throw problem(400, 'Неизвестная броня.');
    const modifier = {easy:-1,medium:0,hard:1,realism:1}[c.difficulty];
    const damage = Math.max(0, num(data.hit.base,1,99) + modifier - (armor?.armor || 0));
    h.hp = Math.max(0, h.hp - damage);
  }
  for (const foe of list(data.opponents)) {
    const name = text(foe.name, 120);
    let row = find(c.director.opponents, name);
    if (!row) {
      const max = num(foe.max, 1, 999);
      row = {name, hp:max, max, condition:''};
      c.director.opponents.push(row);
    }
    const weapon = foe.weapon && find(h.equipment, foe.weapon);
    if (foe.weapon && !weapon) throw problem(400, 'Неизвестное снаряжение.');
    row.hp = Math.max(0, row.hp - Math.max(0,(weapon ? weapon.damage : num(foe.damage ?? 0,0,99)) - num(foe.armor ?? 0,0,99)));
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
  if (data.growth) {
    const {stat, reason} = data.growth;
    if (!stats.includes(stat)) throw problem(400, 'Неизвестная характеристика.');
    const why = text(reason,320);
    if (h.stats[stat] < 10 && !h.milestones.some(x => match(x.reason, why))) {
      h.stats[stat]++;
      if (stat === 'body') h.maxHp++;
      h.milestones.push({stat,reason:why});
    }
  }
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

