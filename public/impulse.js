import {t, errorText} from './i18n.js';
import {appearanceField, e, field, btn, submit, facts} from './ui.js';

const labels = {body:'Тело', agility:'Ловкость', mind:'Разум'};
const stats = Object.entries(labels);
const list = rows => rows.length ? '<ul class="skill-list">' + rows.map(s => '<li>' + e(s) + '</li>').join('') + '</ul>' : '';
const card = (label, body) => '<section class="sheet-card"><h3>' + e(label) + '</h3>' + body + '</section>';
const tier = n => t(n <= 3 ? 'Обычная' : n <= 7 ? 'Развитая' : 'Выдающаяся');
function meter(name, value, max) {
  return '<label class="field"><span>' + e(name) + ' · ' + e(value) + '/' + e(max) + '</span><progress value="' + e(value) + '" max="' + e(max) + '"></progress></label>';
}

export function impulseWizard(c, busy) {
  const d = c.draft;
  if (busy || c.pending) return '<section class="panel"><p role="status">' + e(busy || errorText(c.pending.error) || t('Ответ не завершён')) + '</p>' +
    (!busy ? btn('retry', t('Повторить запрос'),'primary') : '') + '</section>';
  return '<section class="panel fields"><h2>' + t('Создание героя') + ' · Impulse</h2><form id="impulse-bio" class="fields">' +
    field('name',t('Имя'),{required:true,max:100,value:d.name}) +
    field('origin',t('Биография героя'),{area:true,required:true,max:1800,value:d.origin,rows:4}) +
    appearanceField(d.appearance) +
    submit(t(d.stats ? 'Пересмотреть по биографии' : 'Предложить характеристики')) + '</form>' +
    (d.stats ? '<form id="impulse-start" class="fields"><p>' + e(d.explanation) + '</p>' +
      stats.map(([key,label]) => field(key,t(label),{type:'number',required:true,min:1,high:10,value:d.stats[key]})).join('') +
      list(d.talents) + submit(t('Начать игру')) + '</form>' : '') + '</section>';
}
export function impulseSheet(c) {
  const h = c.hero;
  return '<div class="sheet-grid">' + card(h.name, '<p>' + e(h.origin) + '</p>' + (h.appearance ? facts({[t('Внешность')]:h.appearance}) : '') + meter('HP',h.hp,h.maxHp) +
    facts(Object.fromEntries(stats.map(([key,label]) => [t(label),h.stats[key] + '/10 · ' + tier(h.stats[key])]))) + list(h.talents)) +
    h.resources.map(r => card(r.name, meter(r.name,r.value,r.max) + '<p>' + e(r.recovery) + '</p>' +
      list(r.abilities.map(a => a.name + ' · ' + a.cost)))).join('') +
    (h.injuries.length ? card(t('Травмы'),list(h.injuries)) : '') +
    (h.equipment.length ? card(t('Снаряжение'),list(h.equipment.map(g => [g.name,g.damage ? t('Урон') + ' ' + g.damage : '',
      g.armor ? t('Защита') + ' ' + g.armor : '',g.coverage].filter(Boolean).join(' · ')))) : '') +
    (h.milestones.length ? card(t('Развитие'),list(h.milestones.map(m => t(labels[m.stat]) + ' +1 · ' + m.reason))) : '') +
    (c.difficulty === 'realism' ? card(t('Состояние'),facts({[t('Без еды')]:h.hoursHungry + t(' ч'),[t('Без сна')]:h.hoursAwake + t(' ч')})) : '') +
    '</div>';
}

