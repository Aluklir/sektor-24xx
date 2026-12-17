import {masteryField, savingsField, savingsCard} from './character.js';
import {t, errorText} from './i18n.js';
import {recoveryInfo, appearanceField, sheetAppearance, e, field, btn, submit, facts} from './ui.js';

const legacyLabels = {body:'Тело', agility:'Ловкость', mind:'Разум'};
function statLabel(name, stats) {
  if (!Object.hasOwn(legacyLabels, name)) return name;
  const label = t(legacyLabels[name]);
  const collision = Object.keys(stats).some(other => other !== name && other.toLowerCase() === label.toLowerCase());
  return collision ? name : label;
}
const list = rows => rows.length ? '<ul class="skill-list">' + rows.map(s => '<li>' + e(s) + '</li>').join('') + '</ul>' : '';
const card = (label, body) => '<section class="sheet-card"><h3>' + e(label) + '</h3>' + body + '</section>';
function notesField(hero) {
  return field('statNotes',t('Особенности героя'),{area:true,optional:true,rows:3,max:1600,value:hero.statNotes,
    placeholder:t('Что герой умеет, в чём его слабости? Какие показатели есть в этом мире?')});
}
function statsField(stats) {
  const lines = Object.entries(stats).map(([name, value]) => statLabel(name,stats) + ' = ' + value);
  return field('stats',t('Характеристики'),{area:true,rows:Math.min(12, Math.max(4,lines.length)),value:lines.join('\n'),
    placeholder:t('Уровень = 7\nОпыт = 1280\nУдача = 14'),
    hint:t('Каждая строка — название и число через =. Можно добавить свои строки или оставить поле пустым.')});
}
export function readStats(value, original) {
  const names = new Set();
  const rows = [];
  for (const line of value.split('\n')) {
    if (!line.trim()) continue;
    const [label, raw, extra] = line.split('=');
    const name = label.trim().normalize('NFC');
    const stored = Object.keys(original).find(key => statLabel(key,original) === name) ?? name;
    const normalized = stored.toLocaleLowerCase('ru');
    const number = Number(raw?.trim().replace(',', '.'));
    if (!name || name.length > 80 || extra !== undefined || !raw?.trim() || !Number.isFinite(number) ||
        Math.abs(number) > Number.MAX_SAFE_INTEGER || names.has(normalized)) {
      throw new Error(t('Проверьте строку «') + line.trim() + t('». Нужны уникальное название и число через =.'));
    }
    rows.push([stored, number]);
    names.add(normalized);
  }
  if (rows.length > 80) throw new Error(t('Можно указать до 80 характеристик.'));
  return Object.fromEntries(rows);
}
export function statsEditor(hero) {
  return '<form id="impulse-stats" class="fields">' + notesField(hero) + statsField(hero.stats) +
    '<p class="error" role="alert"></p>' + submit(t('Сохранить'),'check') + '</form>';
}
function meter(name, value, max) {
  return '<label class="field"><span>' + e(name) + ' · ' + e(value) + '/' + e(max) + '</span><progress value="' + e(value) + '" max="' + e(max) + '"></progress></label>';
}

export function impulseWizard(c, busy) {
  const d = c.draft;
  if (busy || c.pending) return '<section class="panel"><p role="status">' + e(busy || errorText(c.pending.error) || t('Ответ не завершён')) + '</p>' +
    (!busy ? '<div class="actions">' + btn('editImpulseDraft',t('Изменить героя'),'secondary') +
      btn('retry', t('Повторить запрос'),'primary') + '</div>' : '') + '</section>';
  return '<section class="panel fields"><h2>' + t('Создание героя') + ' · Impulse</h2><form id="impulse-bio" class="fields">' +
    field('name',t('Имя'),{required:true,max:100,value:d.name}) +
    field('origin',t('Биография героя'),{area:true,required:true,max:1800,value:d.origin,rows:4}) +
    masteryField(c.power, true) + savingsField(d.savings) + notesField(d) + appearanceField(d.appearance) +
    submit(t(d.stats ? 'Пересмотреть по биографии' : 'Предложить характеристики')) + '</form>' +
    recoveryInfo(c.profileRecovery) + (d.stats ? '<form id="impulse-start" class="fields">' +
      (d.explanation && d.explanation !== d.statNotes ? '<p>' + e(d.explanation) + '</p>' : '') +
      statsField(d.stats) + field('maxHp',t('Запас здоровья (HP)'),{type:'number',min:1,required:true,value:d.maxHp ?? 12}) +
      list(d.talents) + '<p class="error" role="alert"></p>' + submit(t('Начать игру')) + '</form>' : '') + '</section>';
}
export function impulseSheet(c) {
  const h = c.hero;
  return '<div class="sheet-grid">' + card(h.name, '<p>' + e(h.origin) + '</p>' + sheetAppearance(h.appearance) + meter('HP',h.hp,h.maxHp) +
    list(h.talents)) + savingsCard(c) +
    card(t('Характеристики'), (h.statNotes ? '<p class="paragraph">' + e(h.statNotes) + '</p>' : '') +
      facts(Object.fromEntries(Object.entries(h.stats).map(([name,value]) => [statLabel(name,h.stats),value]))) +
      (c.status === 'active' && !c.pending ? btn('edit-stats',t('Изменить'),'text-btn','pencil') : '')) +
    h.resources.map(r => card(r.name, meter(r.name,r.value,r.max) + '<p>' + e(r.recovery) + '</p>' +
      list(r.abilities.map(a => a.name + ' · ' + a.cost)))).join('') +
    (h.injuries.length ? card(t('Травмы'),list(h.injuries)) : '') +
    (h.equipment.length ? card(t('Снаряжение'),list(h.equipment.map(g => [g.name,g.damage ? t('Урон') + ' ' + g.damage : '',
      g.armor ? t('Защита') + ' ' + g.armor : '',g.coverage].filter(Boolean).join(' · ')))) : '') +
    (h.milestones.length ? card(t('Развитие'),list(h.milestones.map(m => statLabel(m.stat,h.stats) + ' ' + ((m.delta ?? 1) > 0 ? '+' : '') + (m.delta ?? 1) + ' · ' + m.reason))) : '') +
    (c.difficulty === 'realism' ? card(t('Состояние'),facts({[t('Без еды')]:h.hoursHungry + t(' ч'),[t('Без сна')]:h.hoursAwake + t(' ч')})) : '') +
    '</div>';
}

