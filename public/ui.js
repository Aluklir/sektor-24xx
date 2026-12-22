import {errorText, t} from './i18n.js';
const glyphs = {
  refresh: '<path d="M20 10a8 8 0 1 0-1.7 7M20 4v6h-6"/>',
  up: '<path d="M12 19V5m-6 6 6-6 6 6"/>',
  down: '<path d="M12 5v14m-6-6 6 6 6-6"/>',




  archive: '<path d="M3 7h18v13H3zM2 4h20v3H2zM9 11h6"/>',




  settings: '<path d="M3 6h5m4 0h9M3 12h10m4 0h4M3 18h3m4 0h11"/><circle cx="10" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',




  next: '<path d="m9 5 7 7-7 7"/>',



  arrow: '<path d="M4 12h15m-7-7 7 7-7 7"/>',




  world: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18m-9-9c-5 5-5 13 0 18m0-18c5 5 5 13 0 18"/>',




  layers: '<path d="m3 8 9-5 9 5-9 5-9-5zm0 4 9 5 9-5m-18 4 9 5 9-5"/>',




  gm: '<path d="m12 2 8 5v10l-8 5-8-5V7l8-5zM4 7l8 5 8-5m-8 5v10"/>',




  chat: '<path d="M3 4h18v13h-9l-5 4v-4H3zM7 9h10m-10 4h6"/>',




  sheet: '<circle cx="9" cy="8" r="3"/><path d="M3 19v-2a6 6 0 0 1 12 0v2M16 6h5m-5 4h5m-4 4h4"/>',




  map: '<path d="m2 5 6-2 8 3 6-2v15l-6 2-8-3-6 2zm6-2v15m8-12v15"/>',




  book: '<path d="M3 4h7l2 2 2-2h7v15h-7l-2 2-2-2H3zM12 6v14"/>',




  info: '<circle cx="12" cy="12" r="9"/><path d="M12 10v7m0-11v1"/>',




  x: '<path d="m6 6 12 12m0-12L6 18"/>',



  plus: '<path d="M12 4v16M4 12h16"/>',




  pencil: '<path d="m4 16 12-12 4 4L8 20l-5 1zM14 6l4 4"/>',




  dice: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r=".8"/><circle cx="16" cy="8" r=".8"/><circle cx="12" cy="12" r=".8"/><circle cx="8" cy="16" r=".8"/><circle cx="16" cy="16" r=".8"/>',




  compass: '<circle cx="12" cy="12" r="9"/><path d="m16 8-2 6-6 2 2-6z"/>',




  send: '<path d="m3 10 18-7-6 18-4-8-8-3zm8 3 10-10"/>',




  file: '<path d="M5 2h9l5 5v15H5zM14 2v6h6M8 13h8m-8 4h6"/>',




  shield: '<path d="m12 2 8 4v6c0 5-5 8-8 10-3-2-8-5-8-10V6z"/>',




  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',




  key: '<circle cx="8" cy="9" r="5"/><path d="m12 12 8 8m-2-2 3-3m-6 0 2-2"/>',




  check: '<path d="m4 12 5 5L20 6"/>',



  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',




  edit: '<path d="M3 20h18M5 15l10-10 4 4L9 19H5z"/>',




  folder: '<path d="M2 6h7l2 2h11l-2 12H3zM3 6V3h7l2 2h8v3"/>',




  pulse: '<path d="M2 12h5l2-6 4 12 3-8 2 2h4"/>',
};
const recoveryText = {
  local:'Контекст не помещался в бюджет. Игра сократила правила и объём данных для этого запроса.',
  context:'Модель отклонила длинный запрос. Игра уменьшила объём контекста и лимит ответа.',
  length:'Ответ оборвался по лимиту. Игра запросила более короткий вариант.',
  format:'Модель вернула неполные данные. Игра повторила запрос с краткой схемой ответа.',
  effects:'Изменения не прошли проверку правил. Игра отклонила их и попросила проверить расчёты и названия.'
};
export function recoveryInfo(reasons) {
  if (!Array.isArray(reasons) || !reasons.length) return '';
  return '<details class="small muted recovery"><summary>' + t('Автоповтор') + ' · ' + reasons.length + '</summary>' +
    reasons.filter(r => Object.hasOwn(recoveryText,r)).map(r => '<p>' + t(recoveryText[r]) + '</p>').join('') + '</details>';
}
export function icon(name) {



  return '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">' + (glyphs[name] || '') + '</svg>'
}
export function e(raw) {



  return String(raw ?? '').replace(/[&<>"']/g, c => ({



    '&': '&amp;',



    '<': '&lt;',



    '>': '&gt;',



    '"': '&quot;',



    "'": '&#39;'



  }[c]))
}
export function btn(action, name, style = 'secondary', glyph = '', value = '') {



  return '<button type="button" class="' + style + '" data-action="' + e(action) + '" data-value="' + e(value) + '">' + (glyph ? icon(glyph) : '') + e(name) + '</button>'
}
export function appearanceField(value) {
  return field('appearance', t('Внешность'), {area:true, optional:true, max:1200, rows:3, value,
    placeholder:t('Например, короткие седые волосы и шрам над бровью')});
}
export function sheetAppearance(value) {
  return value ? '<dl class="sheet-appearance"><dt>' + t('Внешность') + '</dt><dd>' + e(value) + '</dd></dl>' : '';
}

export function field(name, label, opts = {}) {




  const attr = ' name="' + e(name) + '"' + (opts.id ? ' id="' + e(opts.id) + '"' : '') + (opts.required ? ' required' : '') + (opts.max ? ' maxlength="' + e(opts.max) + '"' : '') + (opts.min !== undefined ? ' min="' + e(opts.min) + '"' : '') + (opts.high ? ' max="' + e(opts.high) + '"' : '') + (opts.placeholder ? ' placeholder="' + e(opts.placeholder) + '"' : '') + ' autocomplete="' + e(opts.autocomplete || 'off') + '"';




  const control = opts.area ? '<textarea' + attr + ' rows="' + (opts.rows || 3) + '">' + e(opts.value) + '</textarea>' : '<input type="' + e(opts.type || 'text') + '"' + attr + (opts.disabled ? ' disabled' : '') + ' value="' + e(opts.value) + '">';




  return '<label class="field"><span>' + e(label) + (opts.optional ? '<span class="optional">' + t('по желанию') + '</span>' : '') + '</span>' + control + (opts.hint ? '<small>' + e(opts.hint) + '</small>' : '') + '</label>';
}
export function submit(label, glyph = 'arrow') {



  return '<button class="primary" type="submit">' + e(label) + icon(glyph) + '</button>'
}
export function heading(glyph, label) {



  return '<div class="panel-head"><span class="square">' + icon(glyph) + '</span><h2>' + e(label) + '</h2></div>'
}
export function localGet(key, otherwise = null) {



  try {



    return JSON.parse(localStorage.getItem('sector.' + key)) ?? otherwise



  } catch {



    return otherwise



  }
}
export function localSet(key, value) {



  try {



    if (value === null) localStorage.removeItem('sector.' + key); else localStorage.setItem('sector.' + key, JSON.stringify(value))



  } catch { /* The game still persists authoritatively on the server. */}
}
export async function api(path, options = {}) {




  let response;



  try {



    response = await fetch(path, {cache: 'no-store', ...options, headers: {...(options.body ? {'Content-Type': 'application/json'} : {}), ...options.headers}})



  } catch {



    throw new Error(t('Нет связи с локальным сервером. Откройте Termux и проверьте, что игра запущена.'))



  }




  let data;



  try {



    data = await response.json()



  } catch {



    throw new Error(t('Сервер вернул нечитаемый ответ.'))



  }




  if (!response.ok) {



    const error = new Error(errorText(data.error) || t('Не удалось выполнить действие.'));



    error.status = response.status;
    error.code = data.code;



    throw error



  }



  return data;
}
import {renderMarkdown} from './markdown.js';

export function message(role, label, body) {



  return '<article class="message ' + e(role) + '"><div class="speaker">' + (role === 'gm' ? icon('gm') : '') + e(label) + '</div><div class="paragraph md">' + renderMarkdown(body) + '</div></article>'
}
export function prettyTime(raw) {



  if (!raw) return '';



  const d = new Date(raw);



  return Number.isNaN(+d) ? '' : d.toLocaleString(document.documentElement.lang, {day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})
}
export function regions(c, view, draw, navigation = '') {



  const links = {chat: ['chat', t('Игра')], sheet: ['sheet', t('Чарник')], map: ['map', t('Карта')], journal: ['book', t('Журнал')]};



  return '<div class="campaign-nav"><nav class="tabs" aria-label="' + t('Разделы кампании') + '">'



    + Object.entries(links).map(([id, [glyph, name]]) => '<button type="button" class="tab ' + (view === id ? 'selected' : '') + '" data-action="view" data-value="' + id + '"' + (view === id ? ' aria-current="page"' : '') + '>' + icon(glyph) + name + '</button>').join('')



    + '</nav>' + navigation + '</div><div class="game-layout"><section class="active-view">'



    + draw



    + '</section>'



    + c



    + '</div>'
}
export const stages = {draft: 'Создание героя', active: 'Игра идёт', dead: 'Герой погиб', ended: 'Завершена'};
export function facts(obj) {



  return '<dl class="facts">' + Object.entries(obj).map(([key, value]) => '<div><dt>' + e(key) + '</dt><dd>' + e(value) + '</dd></div>').join('') + '</dl>'
}
