import {errorText, t} from './i18n.js';
import {masteryField, savingsField} from './character.js';
import {powers, difficulties, difficultyHints, impulseHints, skillBudget} from './campaign-options.js';
import {recoveryInfo, appearanceField, e, icon, btn, field, submit, heading, localGet, message, prettyTime, stages, facts} from './ui.js';

export function header() {


  return '<div class="top-inner"><button class="brand" type="button" data-action="archive" aria-label="' + t('Sector. Архив кампаний') + '"><span class="brand-mark" aria-hidden="true"><i></i></span><span class="brand-name">Sector</span></button><div class="header-tools">'

    + btn('app-update', t('Обновить'), 'update-button', 'refresh')

    + btn('archive', t('Архив'), 'header-button', 'archive').replace(t('Архив') + '</button>', '<span class="header-label">' + t('Архив') + '</span></button>').replace('data-action="archive"', 'aria-label="' + t('Архив') + '" data-action="archive"')


    + btn('settings', t('Настройки'), 'header-button', 'settings').replace(t('Настройки') + '</button>', '<span class="header-label">' + t('Настройки') + '</span></button>').replace('data-action="settings"', 'aria-label="' + t('Настройки') + '" data-action="settings"')


    + '</div></div>'
}
export function crumbs(last) {


  return '<div class="crumbs"><button type="button" data-action="archive">' + t('Архив') + '</button>' + icon('next') + '<span>' + e(last) + '</span></div>'
}
export function cover(title, label = '', small = false) {


  return '<section class="cover ' + (small ? 'compact-cover' : '') + '"><div>' + (label ? '<div class="eyebrow"><i class="tick"></i>' + e(label) + '</div>' : '') + '<h1>' + e(title) + '</h1></div></section>'
}
export function steps(n) {


  return '<div class="steps" aria-label="' + t('Этапы создания кампании') + '">'

    + [t('Мир'), t('Персонаж'), t('Игра')].map((s, i) => (i ? '<i class="step-line"></i>' : '') + '<div class="step ' + (i === n ? 'current' : i < n ? 'past' : '') + '"' + (i === n ? ' aria-current="step"' : '') + '><span>' + String(i + 1).padStart(2, '0') + '</span>' + s + '</div>').join('')

    + '</div>'
}
export function footer() {


  return '<footer class="footer-bar"><span>Sector</span><a class="footer-link" href="/about" target="_blank" rel="noopener">' + t('Об игре и лицензиях ↗') + '</a></footer>'
}
export function settingsInfo(s) {


  return '<div class="side-title">' + icon('pulse') + '<h3>' + t('Подключение') + '</h3></div>' + facts({[t('Провайдер')]: 'rout.my', [t('API-ключ')]: s?.configured ? t('Сохранён') : t('Не задан')}) + btn('settings', s?.configured ? t('Настройки моделей') : t('Настроить подключение'), 'text-btn', 'settings', 'models')
}
function selectField(name, label, options, current, hidden = false) {
  return '<label class="field"' + (hidden ? ' hidden' : '') + '><span>' + e(label) + '</span><select name="' + name + '"' + (hidden ? ' disabled' : '') + '>' +
    Object.entries(options).map(([id, title]) => '<option value="' + id + '"' +
      (current === id ? ' selected' : '') + '>' + e(t(title)) + '</option>').join('') + '</select></label>';
}
export function worldPage(settings) {


  const d = localGet('world-draft', {});


  const impulse = d.system === 'impulse';
  return cover(t('Новая кампания')) + steps(0)


    + '<div class="layout"><section class="panel">'


    + heading('world', t('Создание мира'))


    + '<form id="world-form" class="fields">'


    + field('title', t('Название кампании'), {optional: true, max: 120, value: d.title, placeholder: t('Например, «Дальний рубеж»')})


    + field('world', t('Мир'), {


      area: true,


      rows: 3,


      required: true,


      max: 8000,


      value: d.world,


      placeholder: t('Место, время и правила мира')


    })


    + field('goal', t('Общая цель'), {required: true, max: 1600, value: d.goal, placeholder: t('Чего хочет добиться герой?')})


    + selectField('system', t('Игровая система'), {'24xx':'24XX', impulse:'Impulse'}, d.system || '24xx')
    + selectField('difficulty', t('Сложность'), difficulties, d.difficulty || 'medium')
    + '<p class="hint" id="difficulty-hint" aria-live="polite">' + e(t((impulse ? impulseHints : difficultyHints)[d.difficulty || 'medium'])) + '</p>'
    + '<details class="options"'


    + (d.start || d.tone || d.keepStart ? ' open' : '')


    + '><summary>' + t('Стартовая ситуация, тон и границы') + '</summary><div class="fields">'


    + field('start', t('Стартовая ситуация'), {


      area: true,


      rows: 2,


      optional: true,


      max: 2000,


      required: !!d.keepStart,
      value: d.start,


      placeholder: t('Где герой начинает игру?')


    })


    + '<label class="small"><input type="checkbox" name="keepStart"' + (d.keepStart ? ' checked' : '') + '> ' + t('Оставить первое сообщение нетронутым') + '</label>'
    + '<p class="hint">' + t('Стартовая ситуация появится в чате дословно. Ведущий продолжит после вашего действия.') + '</p>'
    + field('tone', t('Тон и границы'), {


      area: true,


      rows: 2,


      optional: true,


      max: 1500,


      value: d.tone,


      placeholder: t('Например, камерный детектив без натурализма.')


    })


    + '</div></details><div class="actions end">'


    + submit(t('Создать мир'))


    + '</div></form></section><aside class="sidebar">'
    + settingsInfo(settings)


    + '</aside></div>'


    + footer()
}
export function archivePage(items, settings) {


  const listing = items.map(c => '<div class="archive-row"><button type="button" class="list-item campaign-link" data-action="open" data-value="' + e(c.id) + '"><span class="square">' + icon('folder') + '</span><span class="info"><h3>' + e(c.title) + '</h3><span class="small muted">' + e(t(stages[c.status]) || t('Кампания')) + (c.heroName ? ' · ' + e(c.heroName) : '') + (c.updatedAt ? ' · ' + e(prettyTime(c.updatedAt)) : '') + '</span></span>' + icon('next') + '</button>' + btn('delete-confirm', t('Удалить'), 'text-btn archive-delete', '', c.id) + '</div>').join('');


  return cover(t('Архив кампаний'))


    + '<div class="layout gutter-top"><section><div class="archive-head"><h2>' + t('Кампании') + '</h2>'


    + btn('new-world', t('Новая кампания'), 'primary', 'plus')


    + '</div><div class="campaign-list">'


    + (listing || '<div class="panel"><p class="empty">' + t('Кампаний пока нет.') + '</p></div>')


    + '</div></section><aside class="sidebar">'


    + settingsInfo(settings)


    + '</aside></div>'


    + footer()
}

export function draftStep(d) {


  if (!d?.name) return 0;


  if (!d.origin || !d.specialty) return 1;


  if (!d.skills?.length) return 2;


  return 3
}
export function draftAnswers(d) {


  return [d.name, [d.origin, d.specialty].filter(Boolean).join(' · '), (d.skills || []).map(s => s.name + ' d' + s.die).join(', '), d.appearance, (d.gear || []).map(g => g.name).join(', ')]
}
function skillRow(skill = {}, i) {


  return '<div class="entry-name"><input aria-label="' + t('Навык ') + (i + 1) + '" name="skillName" maxlength="100" placeholder="' + t('Название навыка') + '" value="' + e(skill.name)


    + '"><select name="skillDie" aria-label="' + t('Кость навыка ')


    + (i + 1)


    + '">'


    + [8, 10, 12].map(n => '<option value="' + n + '"' + (n === (skill.die || 8) ? ' selected' : '') + '>d' + n + '</option>').join('')


    + '</select></div>'
}
function gearRow(g = {}, i) {


  return '<div class="gear-row"><input aria-label="' + t('Предмет ') + (i + 1) + '" name="gearName" maxlength="100" placeholder="' + t('Название предмета') + '" value="' + e(g.name) + '"><label class="small muted"><input type="checkbox" name="gearProtect' + i + '"' + (g.protect ? ' checked' : '') + '>' + t('Годится для защиты') + '</label></div>'
}
export function wizard(c, s, step, busy) {


  const d = c.draft || {}, answers = draftAnswers(d);


  let fields = '';



  if (step === 0) fields = field('name', t('Имя или прозвище'), {max: 100, value: d.name, required: true, placeholder: t('Имя героя')});



  if (step === 1) fields = '<div class="pair">' + field('origin', t('Происхождение'), {required: true, max: 140, value: d.origin, placeholder: t('Например, житель портового квартала')}) + field('specialty', t('Специализация'), {required: true, max: 140, value: d.specialty, placeholder: t('Например, связной')}) + '</div>';



  if (step === 2) fields = '<div class="fields">' + masteryField(c.power) + '<div class="hint">' + t('d8 стоит 1 очко, d10 — 2, d12 — 3.') + '</div>' + Array.from({length: 9}, (_, i) => '<div data-skill="' + i + '"' + (i >= skillBudget(c.power) ? ' hidden' : '') + '>' + skillRow(d.skills?.[i], i) + '</div>').join('') + '<p class="small muted" id="skill-points"></p></div>';



  if (step === 3) fields = '<div class="fields">' + appearanceField(d.appearance) + savingsField(d.savings) + '<div><span class="field-label">' + t('Стартовое снаряжение') + '</span><div class="hint">' + t('До трёх предметов, включая средство связи. На старте 2 кредита.') + '</div></div>' + [0, 1, 2].map(i => gearRow(d.gear?.[i] || {protect: true}, i)).join('') + '</div>';



  const review = step === 4 ? facts({[t('Мастерство персонажа')]:t(powers[c.power || 'novice'].name),
    [t('Сбережения')]:(d.savings || []).map(r => r.name + ' ' + r.amount).join(' · ') || '—',
    ...Object.fromEntries([t('Имя'), t('Происхождение и специализация'), t('Навыки'), t('Внешность'), t('Стартовое снаряжение')].map((label, i) => [label, answers[i] || '—']))}) : '';



  const feedback = (c.messages || []).filter(m => m.heroId === c.draftId && (m.role === 'gm' || m.role === 'system')).slice(-3).map(m => message(m.role, m.role === 'gm' ? t('Ведущий') : t('Журнал'), m.text) + recoveryInfo(m.recovery)).join('');



  const pending = c.pending;


  let controls;



  if (pending || busy) {


    controls = '<div class="replybox">' + (busy ? '<div class="waiting"><i class="spinner"></i>' + t('Идёт проверка персонажа…') + '</div>' : '<p class="paragraph small">' + e(errorText(pending?.error) || t('Ответ ведущего не завершён.')) + '</p><div class="actions">' + btn('retry', t('Повторить запрос'), 'primary', 'arrow') + '</div>') + '</div>'


  }
  else if (step < 4) {


    controls = '<form class="replybox" id="wizard-form" data-step="' + step + '">' + fields + '<div class="actions">' + (step ? btn('wizard-back', t('Назад'), 'ghost') : '') + submit(step === 3 ? t('К черновику') : t('Продолжить')) + '</div></form>'


  }
  else {


    controls = '<div class="replybox"><h3>' + t('Черновик готов') + '</h3>' + (s.configured || c.keepStart && !c.previousHeroes.length ? '' : '<div class="notice-block gutter-top">' + t('Для первой сцены нужен ключ rout.my. ') + btn('settings', t('Подключить'), 'text-btn', 'key', 'models') + '</div>') + '<div class="actions">' + btn('wizard-reset', t('Изменить'), 'secondary', 'pencil') + btn('start', t('Начать игру'), 'primary', 'arrow') + '</div></div>'


  }



  return crumbs(c.title) + cover(c.title, t('Создание персонажа'), true) + steps(1)


    + '<div class="layout"><section class="chat-panel"><div class="chat-head"><div class="side-title">'


    + icon('chat')


    + '<h2>' + t('Создание героя') + '</h2></div><span class="technical">'


    + (step < 4 ? t('Шаг ') + (step + 1) + t(' из 4') : t('Проверка'))


    + '</span></div><div class="chat-body wizard-history">'


    + review


    + feedback


    + '</div>'


    + controls


    + '</section><aside class="sidebar"><div class="side-title">'


    + icon('world')


    + '<h3>' + t('Мир кампании') + '</h3></div><div class="background-facts"><div><div class="technical">' + t('Мир') + '</div><p class="paragraph">'


    + e(c.world)


    + '</p></div><div><div class="technical">' + t('Цель') + '</div><p class="paragraph">'


    + e(c.goal)


    + '</p></div></div><hr class="side-rule">'


    + settingsInfo(s)


    + '</aside></div>'


    + footer();
}
