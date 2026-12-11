import {english} from './english.js';

let language = 'ru';

export function setLanguage(value) {
  language = value === 'en' ? 'en' : 'ru';
  document.documentElement.lang = language;
}

export function t(text, locale = language) {
  if (locale !== 'en' || typeof text !== 'string') return text;
  const key = text.trim();
  return Object.hasOwn(english, key) ? text.replace(key, () => english[key]) : text;
}

export function errorText(message) {
  if (language !== 'en' || !message) return message;
  const field = /^Проверьте поле «(.+)» \(до (\d+) символов\)\.$/.exec(message);
  if (field) return 'Check the field “' + t(field[1]) + '” (up to ' + field[2] + ' characters).';
  return t(message);
}
