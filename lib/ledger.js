import {t} from '../public/i18n.js';
import { rollDie } from './dice.js';
import { randomUUID } from 'node:crypto';
import { array, strings, words, match, key } from './rules.js';
import { problem } from './store.js';

export const NOTE_IMPORTANCE = Object.freeze(['critical', 'important', 'useful', 'ephemeral']);
const NOTE_RETENTION = Object.freeze(['keep', 'compress', 'drop']);

function noteImportance(value) {
  if (value == null || value === '') return null;
  if (!NOTE_IMPORTANCE.includes(value)) throw problem(400, 'Некорректная важность записи памяти.');
  return value;
}

function inferImportance(text, tags, manual = false) {
  if (manual) return 'critical';
  const corpus = [text, ...(tags || [])].join(' ').toLocaleLowerCase('ru');
  if (/(цель|задани|квест|тайн|секрет|улика|смерт|погиб|предал|обещан|долг|необрат|канон)/u.test(corpus)) return 'important';
  if (/(шум|погода|запах|свет|дожд|атмосфер|следы?)/u.test(corpus)) return 'ephemeral';
  return 'useful';
}

function retentionFor(importance, manual = false) {
  if (manual || importance === 'critical' || importance === 'important') return 'keep';
  return importance === 'ephemeral' ? 'drop' : 'compress';
}

export function compactNoteText(value, limit = 320) {
  const text = String(value || '').trim();
  if (text.length <= limit) return text;
  const edge = Math.max(60, Math.floor((limit - 5) / 2));
  return text.slice(0, edge).trimEnd() + ' … ' + text.slice(-edge).trimStart();
}

export function log(c, role, text, extra = {}) {
  const m = { id: randomUUID(), role, text, heroId: c.hero?.id || c.draftId, at: new Date().toISOString(), ...extra };
  c.messages.push(m);
  return m;
}

export function putNote(c, kind, { id, text, tags = [], turn, importance, retention, textRu, tagsRu }, manual) {
  if (!['lore', 'memory'].includes(kind)) throw problem(400, 'Неизвестный тип записи.');
  const list = kind === 'lore' ? c.lore : c.memories;
  const cleaned = words(text, 1400, 'Запись', true);
  const labels = strings(tags, 12, 100, 'Метки');
  const requestedImportance = noteImportance(importance);
  const requestedRetention = retention == null || retention === '' ? null : (NOTE_RETENTION.includes(retention) ? retention : (() => { throw problem(400, 'Некорректное хранение записи памяти.'); })());
  const heroId = c.hero?.id || c.draftId;
  const entry = id ? list.find(n => n.id === id) : list.find(n => {
    if (kind === 'memory' && n.heroId !== heroId) return false;
    return match(n.text, cleaned) || (n.internal && match(n.internal.text,cleaned)) || (n.textRu && match(n.textRu, cleaned)) || (!manual && n.superseded?.some(old => match(old, cleaned)));
  });
  if (id && !entry) throw problem(404, 'Запись не найдена.');
  if (entry) {
    if (manual && kind === 'memory' && entry.heroId !== heroId) throw problem(409, 'Эта запись принадлежит другому персонажу.');
    if (manual) {
      if (!match(entry.text, cleaned)) entry.superseded = [...new Set([...(entry.superseded || []), entry.text])];
      delete entry.textRu;
      delete entry.tagsRu;
      delete entry.internal;
      Object.assign(entry, { text: cleaned, tags: labels, manual: true, edited: true, importance: 'critical', retention: 'keep', compact: cleaned });
    }
    entry.importance ||= requestedImportance || inferImportance(entry.text, entry.tags, entry.manual);
    entry.retention ||= retentionFor(entry.importance, entry.manual);
    if (requestedImportance && !entry.manual) entry.importance = requestedImportance;
    if (requestedRetention && !entry.manual) entry.retention = requestedRetention;
    return entry;
  }
  const level = requestedImportance || inferImportance(textRu || cleaned, Array.isArray(tagsRu) ? tagsRu : labels, manual);
  const row = { id: randomUUID(), text: cleaned, tags: labels, turn: turn || null, manual, edited: manual,
    importance: level, retention: requestedRetention || retentionFor(level, manual), compact: cleaned };
  if (!manual && textRu) {
    row.textRu = words(textRu, 1400, 'Запись', true);
    row.tagsRu = strings(tagsRu ?? [], 12, 100, 'Метки');
  }
  if (kind === 'memory') row.heroId = heroId;
  list.push(row);
  return row;
}

/** Locally organize the journal without a model call. Important facts survive;
 * low-value scene texture is compressed or removed once it is safely old. */
export function optimizeMemories(c, { aggressive = false } = {}) {
  const activeHero = c.hero?.id || c.draftId;
  const messages = c.messages || [];
  const indexById = new Map(messages.map((message, index) => [message.id, index]));
  let kept = 0, compressed = 0, removed = 0;
  for (const [kind, list] of [['memory', c.memories || []], ['lore', c.lore || []]]) {
    const result = [];
    for (const note of list) {
      if (kind === 'memory' && note.heroId && note.heroId !== activeHero) { result.push(note); continue; }
      note.importance ||= inferImportance(note.text, note.tags, note.manual);
      note.retention ||= retentionFor(note.importance, note.manual);
      note.compact ||= compactNoteText(note.text);
      const age = note.turn && indexById.has(note.turn) ? messages.length - indexById.get(note.turn) : 0;
      const old = age > (aggressive ? 4 : 8);
      if (note.retention === 'drop' && old && !note.manual && !note.edited) { removed++; continue; }
      if (note.importance === 'useful' || note.retention === 'compress' || (note.importance === 'ephemeral' && old)) {
        const compact = compactNoteText(note.text, note.importance === 'ephemeral' ? 180 : 320);
        if (compact !== note.text) { note.compact = compact; compressed++; }
      }
      kept++;
      result.push(note);
    }
    c[kind === 'memory' ? 'memories' : 'lore'] = result;
  }
  return { kept, compressed, removed };
}

export function applyNotes(c, reply, turn) {
  // Only the GM's context and a full backup include pre-established mysteries.
  c.secrets ??= [];
  for (const fact of array(reply.secrets || [], 6, 'Тайны ведущего')) {
    const id = words(fact?.id, 100, 'Идентификатор тайны', true);
    const text = words(fact.text, 700, 'Тайна', true);
    const tags = strings(fact.tags || [], 10, 100, 'Метки тайны');
    const existing = c.secrets.find(entry => entry.id === id);
    if (existing && existing.text !== text) throw problem(502, 'Ведущий попытался переписать установленную тайну. Ход можно повторить.');
    if (!existing) c.secrets.push({ id, text, tags, turn, location: c.currentLocationId });
  }
  for (const [field, kind] of [['clues', 'memory'], ['lore', 'lore']]) {
    for (const entry of array(reply[field] || [], 12, field)) {
      if (!entry || typeof entry !== 'object') throw problem(502, 'Ведущий прислал неполную запись памяти.');
      putNote(c, kind, { text: entry.text, tags: entry.tags, textRu: entry.textRu, tagsRu: entry.tagsRu, turn, importance: entry.importance, retention: entry.retention }, false);
    }
  }
}

export function emptyUsage() {
  const totals = () => ({ prompt: 0, completion: 0, cached: 0, calls: 0 });
  return { gm: totals(), memory: totals(), last: null, quotaRemaining: null, quotaLimit: null, history: [] };
}

export function observeQuota(c, source, at = new Date().toISOString()) {
  if (c.usage.quotaObservedAt && c.usage.quotaObservedAt.slice(0, 10) !== at.slice(0, 10)) {
    c.usage.quotaRemaining = null; c.usage.quotaLimit = null; c.usage.quotaObservedAt = null;
  }
  for (const field of ['quotaRemaining', 'quotaLimit']) if (Number.isFinite(source?.[field]) && source[field] >= 0) {
    c.usage[field] = source[field];
    c.usage.quotaObservedAt = at;
  }
}

export function recordUsage(c, role, u) {
  if (!u) return;
  const count = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;
  const row = { role, model: typeof u.model === 'string' ? u.model.slice(0, 160) : '',
    prompt: count(u.prompt ?? u.prompt_tokens), completion: count(u.completion ?? u.completion_tokens),
    cached: count(u.cached), at: new Date().toISOString() };
  if (Array.isArray(u.selectedNoteIds)) row.selectedNoteIds = u.selectedNoteIds.filter(id => typeof id === 'string').slice(0, 30);
  if (Number.isFinite(u.estimatedInput)) row.estimatedInput = count(u.estimatedInput);
  const totals = c.usage[role];
  totals.calls++;
  for (const field of ['prompt', 'completion', 'cached']) totals[field] += row[field];
  observeQuota(c, u, row.at);
  for (const field of ['quotaRemaining', 'quotaLimit']) if (Number.isFinite(u[field]) && u[field] >= 0) row[field] = u[field];
  c.usage.last = row;
  c.usage.history = c.usage.history.slice(-99).concat(row);
}

export function awardMission(c, task, roll = () => rollDie(6), language = 'ru') {
  if (!task) return;
  const name = words(task.name, 240, 'Задание', true);
  if (c.finishedTasks.some(x => match(x.task, name))) return;
  const options = array(task.options, 8, 'Развитие').map(s => ({
    name: words(s?.name, 100, 'Навык', true), reason: words(s?.reason, 420, 'Основание', true)
  })).filter(s => !c.hero.skills.some(current => match(current.name, s.name) && current.die === 12));
  if (!options.length) throw problem(502, 'Ведущий не предложил доступный навык для развития.');
  const award = { task: name, options, credits: roll(), heroId: c.hero.id };
  c.hero.credits += award.credits;
  c.finishedTasks.push({ task: name, heroId: c.hero.id });
  c.awards.push(award);
  log(c, 'system', t('Задание завершено: ', language) + name + t('. Получено кредитов: ', language) + award.credits + t('. Доступно одно повышение навыка.', language));
}

export function applyEffects(c, effects = {}, pending = {}, language = 'ru') {
  if (!effects || typeof effects !== 'object' || Array.isArray(effects)) throw problem(502, 'Ведущий прислал некорректные изменения чарника.');
  const h = c.hero;
  const credits = effects.credits ?? 0;
  if (!Number.isSafeInteger(credits) || Math.abs(credits) > 10000 || h.credits + credits < 0) throw problem(502, 'Изменение кредитов невозможно.');
  h.credits += credits;
  const additions = strings(effects.gearAdd || [], 12, 120, 'Новые предметы');
  const removals = strings(effects.gearRemove || [], 12, 120, 'Утрата предметов');
  const repairs = strings(effects.repair || [], 12, 120, 'Ремонт');
  const heal = strings(effects.heal || [], 12, 240, 'Восстановление').map(key);
  h.injuries = (h.injuries || []).filter(i => !heal.includes(key(i)));
  const wounds = strings(effects.injuries || [], 12, 240, 'Ранения');
  const cleared = strings(effects.clearConditions || [], 12, 240, 'Снятые состояния').map(key);
  h.conditions = (h.conditions || []).filter(value => !cleared.includes(key(value)));
  const conditions = strings(effects.conditions || [], 12, 240, 'Состояния');
  const defended = pending.defense?.item;
  if (defended && !conditions.length) throw problem(502, 'Ведущий не указал помеху после защиты. Повторите описание исхода.');
  for (const condition of conditions) if (!h.conditions.some(value => match(value, condition))) h.conditions.push(condition);
  for (const item of repairs) {
    if (defended && match(item, defended)) continue;
    const held = h.gear.find(g => match(g.name, item));
    if (held) held.broken = false;
  }
  const remove = removals.map(key);
  h.gear = h.gear.filter(g => !remove.includes(key(g.name)) || (defended && match(g.name, defended)));
  for (const name of additions) if (!h.gear.some(i => match(i.name, name))) h.gear.push({ name, protect: true, broken: false });
  if (defended) {
    const item = h.gear.find(g => match(g.name, defended));
    if (!item) throw problem(409, 'Предмет защиты отсутствует.');
    item.broken = true;
    return;
  }
  if (pending.risk?.lethal && pending.roll?.outcome === 'complication' && !wounds.length) throw problem(502, 'Ведущий не указал полученную травму. Повторите описание исхода.');
  for (const wound of wounds) if (!h.injuries.some(i => match(i, wound))) h.injuries.push(wound);
  if (pending.risk?.lethal && pending.roll?.outcome === 'catastrophe') {
    c.status = 'dead';
    h.dead = true;
    log(c, 'system', t('Ставкой была жизнь. ', language) + h.name + t(' погибает.', language));
  }
}
