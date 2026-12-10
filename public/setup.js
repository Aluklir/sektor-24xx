import {powers, difficulties, difficultyHints, skillBudget} from './campaign-options.js';
import {e, icon, btn, field, submit, heading, localGet, message, prettyTime, stages, facts} from './ui.js';

export function header() {


  return '<div class="top-inner"><button class="brand" type="button" data-action="archive" aria-label="Сектор. Архив кампаний"><span class="brand-mark" aria-hidden="true"><i></i></span><span class="brand-name">СЕКТОР</span><span class="brand-code">24XX</span></button><div class="header-tools">'

    + btn('app-update', 'Обновить', 'update-button', 'refresh')

    + btn('archive', 'Архив', 'header-button', 'archive').replace('Архив</button>', '<span class="header-label">Архив</span></button>').replace('data-action="archive"', 'aria-label="Архив" data-action="archive"')


    + btn('settings', 'Настройки', 'header-button', 'settings').replace('Настройки</button>', '<span class="header-label">Настройки</span></button>').replace('data-action="settings"', 'aria-label="Настройки" data-action="settings"')


    + '</div></div>'
}
export function crumbs(last) {


  return '<div class="crumbs"><button type="button" data-action="archive">Архив</button>' + icon('next') + '<span>' + e(last) + '</span></div>'
}
export function cover(title, label = '', small = false) {


  return '<section class="cover ' + (small ? 'compact-cover' : '') + '"><div>' + (label ? '<div class="eyebrow"><i class="tick"></i>' + e(label) + '</div>' : '') + '<h1>' + e(title) + '</h1></div></section>'
}
export function steps(n) {


  return '<div class="steps" aria-label="Этапы создания кампании">'

    + ['Мир', 'Персонаж', 'Игра'].map((s, i) => (i ? '<i class="step-line"></i>' : '') + '<div class="step ' + (i === n ? 'current' : i < n ? 'past' : '') + '"' + (i === n ? ' aria-current="step"' : '') + '><span>' + String(i + 1).padStart(2, '0') + '</span>' + s + '</div>').join('')

    + '</div>'
}
export function footer() {


  return '<footer class="footer-bar"><span>Сектор · 24XX</span><a class="footer-link" href="/about" target="_blank" rel="noopener">Об игре и лицензиях ↗</a></footer>'
}
export function settingsInfo(s) {


  return '<div class="side-title">' + icon('pulse') + '<h3>Подключение</h3></div>' + facts({'Провайдер': 'rout.my', 'API-ключ': s?.configured ? 'Сохранён' : 'Не задан'}) + btn('settings', s?.configured ? 'Настройки моделей' : 'Настроить подключение', 'text-btn', 'settings')
}
function selectField(name, label, options, current) {
  return '<label class="field"><span>' + e(label) + '</span><select name="' + name + '">' +
    Object.entries(options).map(([id, title]) => '<option value="' + id + '"' +
      (current === id ? ' selected' : '') + '>' + e(title) + '</option>').join('') + '</select></label>';
}
export function worldPage(settings) {


  const d = localGet('world-draft', {});


  return cover('Новая кампания') + steps(0)


    + '<div class="layout"><section class="panel">'


    + heading('world', 'Создание мира')


    + '<form id="world-form" class="fields">'


    + field('title', 'Название кампании', {optional: true, max: 120, value: d.title, placeholder: 'Например, «Дальний рубеж»'})


    + field('world', 'Мир', {


      area: true,


      rows: 3,


      required: true,


      max: 8000,


      value: d.world,


      placeholder: 'Место, время и правила мира'


    })


    + field('goal', 'Общая цель', {required: true, max: 1600, value: d.goal, placeholder: 'Чего хочет добиться герой?'})


    + '<div class="setting-grid">' + selectField('difficulty', 'Сложность', difficulties, d.difficulty || 'medium')
    + selectField('power', 'Сила героя', Object.fromEntries(Object.entries(powers).map(([id, p]) => [id, p.name + ' · ' + p.points + ' очк.'])), d.power || 'novice') + '</div>'
    + '<p class="hint" id="difficulty-hint" aria-live="polite">' + e(difficultyHints[d.difficulty] || difficultyHints.medium) + '</p>'
    + '<details class="options"'


    + (d.start || d.tone ? ' open' : '')


    + '><summary>Стартовая ситуация, тон и границы</summary><div class="fields">'


    + field('start', 'Стартовая ситуация', {


      area: true,


      rows: 2,


      optional: true,


      max: 2000,


      value: d.start,


      placeholder: 'Где герой начинает игру?'


    })


    + field('tone', 'Тон и границы', {


      area: true,


      rows: 2,


      optional: true,


      max: 1500,


      value: d.tone,


      placeholder: 'Например, камерный детектив без натурализма.'


    })


    + '</div></details><div class="actions end">'


    + submit('Создать мир')


    + '</div></form></section><aside class="sidebar">'
    + settingsInfo(settings)


    + '</aside></div>'


    + footer()
}
export function archivePage(items, settings) {


  const listing = items.map(c => '<div class="archive-row"><button type="button" class="list-item campaign-link" data-action="open" data-value="' + e(c.id) + '"><span class="square">' + icon('folder') + '</span><span class="info"><h3>' + e(c.title) + '</h3><span class="small muted">' + e(stages[c.status] || 'Кампания') + (c.heroName ? ' · ' + e(c.heroName) : '') + (c.updatedAt ? ' · ' + e(prettyTime(c.updatedAt)) : '') + '</span></span>' + icon('next') + '</button>' + btn('delete-confirm', 'Удалить', 'text-btn archive-delete', '', c.id) + '</div>').join('');


  return cover('Архив кампаний')


    + '<div class="layout gutter-top"><section><div class="archive-head"><h2>Кампании</h2>'


    + btn('new-world', 'Новая кампания', 'primary', 'plus')


    + '</div><div class="campaign-list">'


    + (listing || '<div class="panel"><p class="empty">Кампаний пока нет.</p></div>')


    + '</div></section><aside class="sidebar">'


    + settingsInfo(settings)


    + '</aside></div>'


    + footer()
}

export const toLines = xs => (xs || []).join(String.fromCharCode(10));
export function draftStep(d) {


  if (!d?.name) return 0;


  if (!d.origin || !d.specialty) return 1;


  if (!d.skills?.length) return 2;


  return 3
}
export function draftAnswers(d) {


  return [d.name, [d.origin, d.specialty].filter(Boolean).join(' · '), (d.skills || []).map(s => s.name + ' d' + s.die).join(', '), [...(d.traits || []), ...(d.gear || []).map(g => g.name)].filter(Boolean).join(', ')]
}
function skillRow(skill = {}, i) {


  return '<div class="entry-name"><input aria-label="Навык ' + (i + 1) + '" name="skillName" maxlength="100" placeholder="Название навыка" value="' + e(skill.name)


    + '"><select name="skillDie" aria-label="Кость навыка '


    + (i + 1)


    + '">'


    + [8, 10, 12].map(n => '<option value="' + n + '"' + (n === (skill.die || 8) ? ' selected' : '') + '>d' + n + '</option>').join('')


    + '</select></div>'
}
function gearRow(g = {}, i) {


  return '<div class="gear-row"><input aria-label="Предмет ' + (i + 1) + '" name="gearName" maxlength="100" placeholder="Название предмета" value="' + e(g.name) + '"><label class="small muted"><input type="checkbox" name="gearProtect' + i + '"' + (g.protect ? ' checked' : '') + '>Годится для защиты</label></div>'
}
export function wizard(c, s, step, busy) {


  const d = c.draft || {}, answers = draftAnswers(d);


  let fields = '';



  if (step === 0) fields = field('name', 'Имя или прозвище', {max: 100, value: d.name, required: true, placeholder: 'Имя героя'});



  if (step === 1) fields = '<div class="pair">' + field('origin', 'Происхождение', {required: true, max: 140, value: d.origin, placeholder: 'Например, житель портового квартала'}) + field('specialty', 'Специализация', {required: true, max: 140, value: d.specialty, placeholder: 'Например, связной'}) + '</div>';



  if (step === 2) fields = '<div class="fields"><div class="hint">d8 стоит 1 очко, d10 — 2, d12 — 3.</div>' + Array.from({length: skillBudget(c.power)}, (_, i) => skillRow(d.skills?.[i], i)).join('') + '<p class="small muted" id="skill-points"></p></div>';



  if (step === 3) fields = '<div class="fields">' + field('traits', 'Черты', {


    area: true,


    optional: true,


    max: 700,


    value: toLines(d.traits),


    placeholder: 'По одной черте в строке'


  }) + '<div><span class="field-label">Стартовое снаряжение</span><div class="hint">До трёх предметов, включая средство связи. На старте 2 кредита.</div></div>' + [0, 1, 2].map(i => gearRow(d.gear?.[i] || {protect: true}, i)).join('') + '</div>';



  const review = step === 4 ? facts(Object.fromEntries(['Имя', 'Происхождение и специализация', 'Навыки', 'Черты и вещи'].map((label, i) => [label, answers[i] || '—']))) : '';



  const feedback = (c.messages || []).filter(m => m.heroId === c.draftId && (m.role === 'gm' || m.role === 'system')).slice(-3).map(m => message(m.role, m.role === 'gm' ? 'Ведущий' : 'Журнал', m.text)).join('');



  const pending = c.pending;


  let controls;



  if (pending || busy) {


    controls = '<div class="replybox">' + (busy ? '<div class="waiting"><i class="spinner"></i>Идёт проверка персонажа…</div>' : '<p class="paragraph small">' + e(pending?.error || 'Ответ ведущего не завершён.') + '</p><div class="actions">' + btn('retry', 'Повторить запрос', 'primary', 'arrow') + '</div>') + '</div>'


  }
  else if (step < 4) {


    controls = '<form class="replybox" id="wizard-form" data-step="' + step + '">' + fields + '<div class="actions">' + (step ? btn('wizard-back', 'Назад', 'ghost') : '') + submit(step === 3 ? 'К черновику' : 'Продолжить') + '</div></form>'


  }
  else {


    controls = '<div class="replybox"><h3>Черновик готов</h3>' + (s.configured ? '' : '<div class="notice-block gutter-top">Для первой сцены нужен ключ rout.my. ' + btn('settings', 'Подключить', 'text-btn', 'key') + '</div>') + '<div class="actions">' + btn('wizard-reset', 'Изменить', 'secondary', 'pencil') + btn('start', 'Начать игру', 'primary', 'arrow') + '</div></div>'


  }



  return crumbs(c.title) + cover(c.title, 'Создание персонажа', true) + steps(1)


    + '<div class="layout"><section class="chat-panel"><div class="chat-head"><div class="side-title">'


    + icon('chat')


    + '<h2>Создание героя</h2></div><span class="technical">'


    + (step < 4 ? 'Шаг ' + (step + 1) + ' из 4' : 'Проверка')


    + '</span></div><div class="chat-body wizard-history">'


    + review


    + feedback


    + '</div>'


    + controls


    + '</section><aside class="sidebar"><div class="side-title">'


    + icon('world')


    + '<h3>Мир кампании</h3></div><div class="background-facts"><div><div class="technical">Мир</div><p class="paragraph">'


    + e(c.world)


    + '</p></div><div><div class="technical">Цель</div><p class="paragraph">'


    + e(c.goal)


    + '</p></div></div><hr class="side-rule">'


    + settingsInfo(s)


    + '</aside></div>'


    + footer();
}
