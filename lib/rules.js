import {t} from '../public/i18n.js';
import { rollDie } from './dice.js';
import { skillBudget } from '../public/campaign-options.js';
import { problem } from './store.js';

export const key = value => String(value).trim().normalize('NFC').toLocaleLowerCase('ru');
export const match = (a, b) => key(a) === key(b);

export function words(value, limit, field, required = false) {
  if (value == null && !required) return '';
  if (typeof value !== 'string' || value.trim().length > limit || (required && !value.trim())) {
    throw problem(400, 'Проверьте поле «' + field + '» (до ' + limit + ' символов).');
  }
  return value.trim().normalize('NFC');
}

export function array(value, limit, field) {
  if (!Array.isArray(value) || value.length > limit) throw problem(400, 'Проверьте список «' + field + '».');
  return value;
}

export function strings(value, limit, width, field) {
  return array(value, limit, field).map(s => words(s, width, field, true));
}

export function blankDraft() {
  return { name: '', origin: '', specialty: '', appearance: '', skills: [], gear: [], credits: 2, injuries: [] };
}

function uniqueNames(list, field) {
  const names = list.map(item => key(item.name));
  if (new Set(names).size !== names.length) throw problem(400, 'Повторяющиеся названия в списке «' + field + '».');
}

export function characterDraft(previous, patch, ready = false, power = 'novice') {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw problem(400, 'Нужен черновик персонажа.');
  const source = { ...blankDraft(), ...previous, ...patch };
  const budget = skillBudget(power);
  const skills = array(source.skills, budget, 'Навыки').map(s => {
    const die = Number(s?.die);
    if (![8, 10, 12].includes(die)) throw problem(400, 'Кость навыка должна быть d8, d10 или d12.');
    return { name: words(s.name, 100, 'Навык', true), die };
  });
  const gear = array(source.gear, 3, 'Снаряжение').map(item => ({
    name: words(typeof item === 'string' ? item : item?.name, 120, 'Предмет', true),
    protect: item?.protect !== false, broken: false
  }));
  uniqueNames(skills, 'Навыки');
  uniqueNames(gear, 'Снаряжение');
  const spent = skills.reduce((sum, s) => sum + (s.die - 6) / 2, 0);
  if (spent > budget || (ready && spent !== budget)) throw problem(400, 'Распределите все очки навыков (' + budget + '). d8 стоит 1 очко, d10 — 2, d12 — 3.');
  if (Number(source.credits) !== 2 || !Array.isArray(source.injuries) || source.injuries.length) {
    throw problem(400, 'В этой стартовой заготовке герой начинает с двух кредитов и без ранений.');
  }
  return { name: words(source.name, 100, 'Имя', ready), origin: words(source.origin, 240, 'Происхождение', ready),
    specialty: words(source.specialty, 240, 'Специализация', ready), skills, gear,
    appearance: words(source.appearance, 1200, 'Внешность'),
    ...(source.traits ? {traits: strings(source.traits, 8, 240, 'Черты')} : {}), credits: 2, injuries: [] };
}

export function normalizeRisk(value, hero) {
  if (!value || typeof value !== 'object') throw problem(502, 'Ведущий не указал параметры риска.');
  const skill = words(value.skill, 100, 'Навык');
  const ally = words(value.ally, 120, 'Союзник');
  const allyDie = Number(value.allyDie || 6);
  if (ally && ![4, 6, 8, 10, 12].includes(allyDie)) throw problem(502, 'Ведущий прислал неверную кость союзника.');
  const held = hero.skills.find(s => match(s.name, skill));
  for (const name of ['hindered', 'advantage', 'hit', 'lethal']) {
    if (value[name] != null && typeof value[name] !== 'boolean') throw problem(502, 'Ведущий прислал некорректный риск.');
  }
  return { stakes: words(value.stakes, 1600, 'Объявленная ставка', true), skill: held?.name || '',
    hindered: !!value.hindered, advantage: !!value.advantage, ally, allyDie, hit: !!value.hit, lethal: !!value.lethal };
}

export function dicePool(risk, hero, language = 'ru') {
  const skill = hero.skills.find(s => match(s.name, risk.skill));
  const pool = [{ label: risk.hindered ? t('Помеха', language) : skill?.name || t('Действие', language), sides: risk.hindered ? 4 : skill?.die || 6 }];
  if (risk.advantage) pool.push({ label: t('Обстоятельства', language), sides: 6 });
  if (risk.ally) pool.push({ label: risk.ally, sides: risk.allyDie });
  return pool;
}

export function rollRisk(risk, hero, pick = rollDie, difficulty = 'hard', language = 'ru') {
  const dice = dicePool(risk, hero, language).map(die => ({ ...die, value: pick(die.sides) }));
  const best = Math.max(...dice.map(die => die.value));
  const catastrophe = difficulty === 'easy' || difficulty === 'medium' ? 1 : 2;
  const success = difficulty === 'easy' ? 4 : 5;
  const outcome = best <= catastrophe ? 'catastrophe' : best < success ? 'complication' : 'success';
  return { dice, best, outcome };
}

export function advanceSkill(hero, name) {
  const existing = hero.skills.find(s => match(s.name, name));
  if (!existing) hero.skills.push({ name, die: 8 });
  else if (existing.die < 12) existing.die += 2;
  else throw problem(400, 'Этот навык уже достиг d12.');
}
