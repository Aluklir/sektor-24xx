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


  const models = s?.sameModel ? [[t('Одна модель'),s.universalModel || s.gmModel]] :
    [[t('Ведущий'),s?.gmModel],[t('Память'),s?.memoryModel]];
  return '<div class="side-title">' + icon('pulse') + '<h3>Routmy</h3></div>' +
    '<div class="model-summary">' + models.map(([name,id])=>'<div><small>'+name+'</small><strong>'+e(id?.split('/').pop())+'</strong></div>').join('') +
    '</div>' + btn('settings', s?.configured ? t('Настройки моделей') : t('Настроить подключение'), 'text-btn', 'settings', 'models')
}
function selectField(name, label, options, current, disabled = false) {
  return '<label class="field"><span>' + e(label) + '</span><select name="' + name + '"' + (disabled ? ' disabled' : '') + '>' +
    Object.entries(options).map(([id, title]) => '<option value="' + id + '"' +
      (current === id ? ' selected' : '') + '>' + e(t(title)) + '</option>').join('') + '</select></label>';
}
function worldFields(d, editing = false) {
  const impulse = d.system === 'impulse';
  const hints = impulse ? impulseHints : difficultyHints;
  const opening = d.messages?.find(m => m.id === d.openingId)?.text ?? d.openingText;
  const start = field('start', t('Стартовая ситуация'), {area:true, rows:3, optional:!editing,
    max:2400, required:!!d.keepStart, value:d.start, placeholder:t('Где герой начинает игру?')}) +
    '<label class="small"><input type="checkbox" name="keepStart"' + (d.keepStart ? ' checked' : '') + '> ' +
    t('Оставить первое сообщение нетронутым') + '</label>';
  return field('title', t('Название кампании'), {optional:true, max:140, value:d.title, placeholder:t('Например, «Дальний рубеж»')}) +
    field('world', t('Мир'), {area:true, rows:4, required:true, max:8000, value:d.world, placeholder:t('Место, время и правила мира')}) +
    field('goal', t('Общая цель'), {required:true, max:1800, value:d.goal, placeholder:t('Чего хочет добиться герой?')}) +
    '<div class="setting-grid">' +
    selectField('system', t('Игровая система'), {'24xx':'24XX', impulse:'Impulse'}, d.system || '24xx',editing) +
    selectField('difficulty', t('Сложность'), difficulties, d.difficulty || 'medium') + '</div>' +
    '<p class="hint" id="difficulty-hint" aria-live="polite">' + e(t(hints[d.difficulty || 'medium'])) + '</p>' +
    (editing ? '' : '<details class="options"' + (d.start || d.tone || d.keepStart ? ' open' : '') +
      '><summary>' + t('Стартовая ситуация, тон и границы') + '</summary><div class="fields">') +
    (editing ? '<h3 class="editor-heading">'+icon('chat')+t('Начало игры')+'</h3>' : '') +
    (opening == null ? start + '<p class="hint">' + t('Стартовая ситуация появится в чате дословно. Ведущий продолжит после вашего действия.') + '</p>' :
      field('opening', t('Стартовое сообщение'), {area:true, rows:6, required:true, max:10000, value:opening}) +
      field('start', t('Стартовая ситуация'), {area:true, rows:2, max:2400, value:d.start}) +
      '<label class="small"><input type="checkbox" name="fixed"' + ((d.fixedOpening ?? (d.openingText || d.messages.some(m => m.id === d.openingId && m.locked))) ? ' checked' : '') +
      '> ' + t('Повторять это сообщение дословно для других персонажей') + '</label>') +
    field('tone', t('Тон и границы'), {area:true, rows:2, optional:true, max:1800, value:d.tone,
      placeholder:t('Например, камерный детектив без натурализма.')}) +
    (editing ? '' : '</div></details>');
}

export function worldPage(settings) {
  return cover(t('Новая кампания')) + steps(0) + '<div class="layout"><section class="panel">' +
    heading('world', t('Создание мира')) + '<form id="world-form" class="fields">' +
    worldFields(localGet('world-draft', {})) + '<div class="actions end">' + submit(t('Создать мир')) +
    '</div></form></section><aside class="sidebar">' + settingsInfo(settings) + '</aside></div>' + footer();
}

export function campaignMenu(c) {
  return '<div class="campaign-menu stack">' +
    (c.heroName ? btn('new-chat', t('Начать новый чат этой кампании'), 'secondary', 'chat', c.id) : '') +
    btn('new-character', t('Начать новый чат этой кампании с другим персонажем'), 'secondary', 'sheet', c.id) +
    btn('edit-campaign', t('Редактировать кампанию'), 'secondary', 'edit', c.id) +
    btn('delete-confirm', t('Удалить кампанию'), 'text-btn archive-delete', '', c.id) +
    '<p class="error" role="alert"></p></div>';
}

export function campaignEditor(c) {
  const url = '/api/campaigns/' + encodeURIComponent(c.id);
  const download = (path, label) => '<a class="secondary" download href="' + url + path + '">' + icon('download') + t(label) + '</a>';
  return '<form id="campaign-form" class="fields" data-id="' + e(c.id) + '" data-revision="' + c.revision + '">' +
    '<fieldset class="fields"' + (c.pending ? ' disabled' : '') + '><h3 class="editor-heading">'+icon('world')+t('Мир кампании')+'</h3>' + worldFields(c,true) + '</fieldset>' +
    (c.pending ? '<p class="hint">' + t('Завершите текущий ход перед правкой кампании.') + '</p>' : '') +
    '<div class="campaign-exports stack"><h3>' + t('Экспорт без переписки') + '</h3>' +
    download('/template','Экспортировать только кампанию') +
    (c.hero ? download('/template-hero','Экспортировать кампанию и персонажа') : '') + '</div>' +
    '<div class="campaign-save"><p class="error" role="alert"></p>' + (c.pending ? '' : submit(t('Сохранить'), 'check')) + '</div></form>';
}

export function archivePage(items, settings) {


  const listing = items.map(c => {
    const chat = c.chatNumber ? t('Чат №') + c.chatNumber : '';
    const caption = [chat, c.heroName, t(stages[c.status]) || t('Кампания'), prettyTime(c.updatedAt)].filter(Boolean).join(' · ');
    const label = [t('Действия с кампанией'), c.title, chat].filter(Boolean).join(' · ');
    return '<div class="archive-row"><button type="button" class="list-item campaign-link" data-action="open" data-value="' + e(c.id) +
      '"><span class="square">' + icon('folder') + '</span><span class="info"><h3>' + e(c.title) + '</h3><span class="small muted">' +
      e(caption) + '</span></span>' + icon('next') + '</button>' +
      '<button class="icon-button campaign-more" type="button" data-action="campaign-menu" aria-haspopup="dialog" title="' +
      e(label) + '" aria-label="' + e(label) + '" data-value="' + e(c.id) + '">⋯</button></div>';
  }).join('');


  return cover(t('Архив кампаний'))


    + '<div class="layout gutter-top"><section><div class="archive-head"><h2>' + t('Кампании') + '</h2>'


    + btn('new-world', t('Новая кампания'), 'primary', 'plus')


    + '</div>' + (items.length ? '<input type="search" id="archive-search" aria-label="'+t('Поиск по кампании или герою')+'" placeholder="'+t('Поиск по кампании или герою')+'"><p class="empty" id="archive-empty" role="status" hidden>'+t('Совпадений нет')+'</p>' : '') + '<div class="campaign-list">'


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


    controls = '<div class="replybox"><h3>' + t('Черновик готов') + '</h3>' + (s.configured || (c.keepStart || c.openingText) && !c.previousHeroes.length ? '' : '<div class="notice-block gutter-top">' + t('Для первой сцены нужен ключ rout.my. ') + btn('settings', t('Подключить'), 'text-btn', 'key', 'models') + '</div>') + '<div class="actions">' + btn('wizard-reset', t('Изменить'), 'secondary', 'pencil') + btn('start', t('Начать игру'), 'primary', 'arrow') + '</div></div>'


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
