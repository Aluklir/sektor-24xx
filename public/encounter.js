import {t} from './i18n.js';
import { e, facts } from './ui.js';

export function encounterStrip(c) {
  const battle = c.pending?.risk?.combat || c.hero?.encounter;
  if (!battle) return '';
  const resolved = c.pending?.roll?.combat;
  const hero = resolved?.heroPoints ?? battle.heroPoints;
  const foe = resolved?.foePoints ?? battle.foePoints;
  return '<aside class="replybox"><strong>' + e(battle.name) + '</strong><p class="small muted">' + t('Обмен ') +
    (battle.rounds + 1) + t(' · Герой ') + hero + t(' / 2 · Противник ') + foe + ' / 2</p></aside>';
}

export function survivalCard(c) {
  if (c.difficulty !== 'realism' || !c.hero) return '';
  const state = c.hero.survival || {};
  return '<section class="sheet-card"><h3>' + t('Выносливость') + '</h3>' +
    facts({[t('Без еды')]: (state.hoursWithoutFood || 0) + t(' ч'), [t('Усталость')]: (state.fatigue || 0) + ' / 6'}) +
    (state.strained ? '<p class="tag danger">' + t('Истощение · к4') + '</p>' : '') + '</section>';
}
