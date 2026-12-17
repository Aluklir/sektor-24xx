import {t} from './i18n.js';
import {e, field, btn, submit} from './ui.js';
import {powers} from './campaign-options.js';

export function masteryField(current, impulse = false) {
  return '<label class="field"><span>' + t('Мастерство персонажа') + '</span><select name="power">' +
    (impulse ? '<option value="">' + t('По биографии и правилам мира') + '</option>' : '') +
    Object.entries(powers).map(([id,p]) => '<option value="' + id + '"' + (id === current ? ' selected' : '') + '>' +
      t(p.name) + (impulse ? '' : ' · ' + p.points + t(' очк.')) + '</option>').join('') + '</select></label>';
}

export function savingsField(rows = []) {
  return field('savings', t('Сбережения'), {value:rows.map(r => r.name + ' = ' + r.amount).join('; '),
    placeholder:t('Золото = 1; Серебро = 2; Медь = 4'), hint:t('Разделяйте валюты точкой с запятой. Для мелочи укажите отдельную сумму.')});
}
export function readSavings(value) {
  return value.split(';').map(s => s.trim()).filter(Boolean).map(part => {
    const pair = part.match(/^(.+?)\s*=\s*(\d+)$/u);
    if (!pair) throw new Error(t('Укажите название и целую сумму через =.'));
    return {name:pair[1].trim(), amount:Number(pair[2])};
  });
}
export function savingsEditor(hero) {
  return '<form id="savings-form" class="fields">' + savingsField(hero.savings) + '<p class="error" role="alert"></p>' + submit(t('Сохранить'),'check') + '</form>';
}
export function savingsCard(c) {
  return '<section class="sheet-card wide"><div class="spread"><h3>' + t('Сбережения') + '</h3>' +
    (c.status === 'active' && !c.pending ? btn('edit-savings',t('Изменить'),'text-btn','pencil') : '') +
    '</div><p class="paragraph">' + ((c.hero.savings || []).map(r => e(r.name) + ' ' + e(r.amount)).join(' · ') || '—') + '</p></section>';
}
