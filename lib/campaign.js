import {difficulties, powers} from '../public/campaign-options.js';
import {t} from '../public/i18n.js';
import {problem} from './store.js';
import {words, characterDraft} from './rules.js';
import {impulseBio, impulseProfile, changeDifficulty} from './impulse.js';
import {savings} from './money.js';

export function campaignFields(body, language) {
  const difficulty = body.difficulty ?? 'hard';
  if (typeof difficulty !== 'string' || !Object.hasOwn(difficulties, difficulty)) throw problem(400, 'Выберите сложность кампании.');
  const keepStart = body.keepStart === true || body.keepStart === 'on';
  const start = words(body.start, 2400, 'Стартовая ситуация', keepStart);
  if (keepStart && body.start.length > 2400) throw problem(400,'Проверьте поле «Стартовая ситуация» (до 2400 символов).');
  return {title:words(body.title, 140, 'Название') || t('Новая кампания', language), difficulty,
    world:words(body.world, 8000, 'Мир', true), goal:words(body.goal, 1800, 'Цель', true),
    start:keepStart ? body.start : start, keepStart, tone:words(body.tone, 1800, 'Тон и границы')};
}

export function openingMessage(c) {
  if (!c.hero) return;
  if (c.openingId) return c.messages.find(m => m.id === c.openingId && m.heroId === c.hero.id && m.role === 'gm');
  // Old saves can have rejected character drafts before the first playable scene.
  let opening;
  for (const m of c.messages) {
    if (m.heroId !== c.hero.id) continue;
    if (m.role === 'player') break;
    if (m.role === 'gm') opening = m;
  }
  return opening;
}

export function openingText(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 10000)
    throw problem(400,'Проверьте поле «Стартовое сообщение» (до 10000 символов).');
  return value;
}

export function resetSummary(c) {
  delete c.summaryRu;
  delete c.summaryEn;
  Object.assign(c, {summary:'', summaryAt:null, summaryThrough:null, summaryThroughCount:0, summaryError:'', summaryRetryAfter:null});
}

export function editCampaign(c, body, language) {
  if (c.pending) throw problem(409, 'Завершите текущий ход перед правкой кампании.');
  const fields = campaignFields({...c, ...body}, language);
  const opening = openingMessage(c);
  const oldText = opening?.text ?? c.openingText;
  let text = body.opening === undefined ? oldText : openingText(body.opening);
  if (fields.keepStart && !c.previousHeroes.length && body.opening === undefined && fields.start !== c.start) text = fields.start;
  const changed = text !== oldText;
  const reset = changed || fields.goal !== c.goal;
  if (changed && opening) {
    opening.text = text;
    opening.locked = true;
  } else if (changed) c.openingText = text;
  if (opening && typeof body.fixed === 'boolean') c.fixedOpening = body.fixed;
  else if (changed && opening) c.fixedOpening = true;
  if (!opening && body.fixed === false && body.opening !== undefined) delete c.openingText;
  for (const state of [c, c.undoPoint?.world].filter(Boolean)) {
    if (reset) resetSummary(state);
    if (state.system === 'impulse' && fields.difficulty !== state.difficulty) changeDifficulty(state, fields.difficulty);
    Object.assign(state, fields);
    state.fixedOpening = c.fixedOpening;
  }
  if (reset) c.contextVersion = (c.contextVersion || 0) + 1;
  if (c.undoPoint) c.undoPoint.world.contextVersion = c.contextVersion;
}

export function initialCharacter(system, power, draft) {
  if (!draft || typeof draft !== 'object' || Array.isArray(draft)) throw problem(400,'Нужен черновик персонажа.');
  if (power != null && (typeof power !== 'string' || !Object.hasOwn(powers,power))) throw problem(400,'Выберите силу героя.');
  const sheet = system === 'impulse' ? {...impulseBio(draft), ...impulseProfile(draft)} :
    characterDraft({}, draft, true, power);
  return {power, draft:{...sheet, savings:savings(draft.savings)}};
}

// Construct shareable data from scratch. Never copy live state, even nested fields.
export function campaignTemplate(c, withHero) {
  const system = c.system || '24xx';
  const settings = {system, ...campaignFields(c)};
  const message = openingMessage(c);
  const opening = message?.text ?? c.openingText;
  const result = {format:'sektor-template', version:1, settings, opening, fixed:c.fixedOpening ?? !!(message?.locked || c.openingText)};
  if (withHero) {
    if (!c.hero) throw problem(409,'Сначала создайте персонажа.');
    result.character = initialCharacter(system, c.power, c.draft);
  }
  return result;
}
