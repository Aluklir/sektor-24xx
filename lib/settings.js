import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { THEMES } from '../public/themes.js';
import { defaultBehavior, legacyBehavior } from '../public/behavior.js';
import { join } from 'node:path';
import {modelId} from './models.js';
import {isRpLab,recommendations} from '../public/model-policy.js';

export const DEFAULTS = Object.freeze({
  ...defaultBehavior,
  gmModel: recommendations.gmModel[0],
  memoryModel: recommendations.memoryModel[0],
  sameModel: false,
  contextBudget: 6000,
  quotaFloor: 5000,
  recentPlayer: 4,
  recentSystem: 4,
  theme: 'field',
  language: 'ru'
});

export class InputError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

function changes(input, loading = false) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new InputError('Ожидается объект настроек.');
  const patch = {};
  for (const [name, value] of Object.entries(input)) {
    if (name === 'apiKey') {
      if (typeof value !== 'string' || value.length > 4096 || /[^\x21-\x7E]/.test(value.trim())) throw new InputError('Проверьте формат API-ключа.');
      patch[name] = value.trim();
    } else if (name === 'gmBehavior' || name === 'memoryBehavior') {
      if (typeof value !== 'string' || value.length > 1800) throw new InputError('Описание поведения — до 1800 символов.');
      patch[name] = value.trim() === legacyBehavior[name] ? defaultBehavior[name] : value.trim();
    } else if (name === 'sameModel' && typeof value === 'boolean') {
      patch.sameModel = value;
    } else if (['gmModel','memoryModel','universalModel'].includes(name)) {
      if (loading && (isRpLab(value) || value === 'google/gemini-4-argon')) {
        patch[name] = recommendations[name][0];
        continue;
      }
      if (isRpLab(value)) throw new InputError('RP Lab закрыт. Выберите другую модель.');
      if (typeof value !== 'string' || value.length > 140 || !modelId.test(value)) throw new InputError('Укажите полный идентификатор модели из каталога rout.my.');
      patch[name] = value;
    } else if (name === 'contextBudget' || name === 'quotaFloor') {
      const [min, max] = name === 'contextBudget' ? [3000, 32000] : [0, 1000000000];
      if (!Number.isSafeInteger(value) || value < min || value > max) throw new InputError('Число за пределами допустимого диапазона: ' + min + '–' + max + '.');
      patch[name] = value;
    } else if (name === 'recentPlayer' || name === 'recentSystem') {
      if (!Number.isInteger(value) || value < 0 || value > 40) throw new InputError('Укажите от 0 до 40 сообщений.');
      patch[name] = value;
    } else if (name === 'language') {
      if (!['ru', 'en'].includes(value)) throw new InputError('Неизвестный язык.');
      patch[name] = value;
    } else if (name === 'theme') {
      if (typeof value !== 'string' || !Object.hasOwn(THEMES, value)) throw new InputError('Неизвестная визуальная тема.');
      patch[name] = value;
    } else throw new InputError('Неизвестная настройка.');
  }
  return patch;
}

export function makeSettings(directory, env = process.env) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const filename = join(directory, 'settings.json');
  let saved = existsSync(filename) ? changes(JSON.parse(readFileSync(filename, 'utf8')), true) : {};
  function get() {
    return { ...DEFAULTS, ...saved, apiKey: env.ROUTMY_API_KEY || saved.apiKey || '' };
  }
  function publicView() {
    const { apiKey, ...settings } = get();
    return { ...settings, configured: Boolean(apiKey), keySource: env.ROUTMY_API_KEY ? 'env' : apiKey ? 'file' : 'none' };
  }
  function update(input) {
    const patch = changes(input);
    if (env.ROUTMY_API_KEY && 'apiKey' in patch) throw new InputError('Ключ задан в переменной ROUTMY_API_KEY процесса Termux.');
    const next = { ...saved, ...patch };
    const temporary = filename + '.tmp';
    writeFileSync(temporary, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
    renameSync(temporary, filename);
    saved = next;
    return publicView();
  }
  return { get, publicView, update };
}
