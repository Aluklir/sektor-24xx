import { e, facts } from './ui.js';

export function encounterStrip(c) {
  const battle = c.pending?.risk?.combat || c.hero?.encounter;
  if (!battle) return '';
  const resolved = c.pending?.roll?.combat;
  const hero = resolved?.heroPoints ?? battle.heroPoints;
  const foe = resolved?.foePoints ?? battle.foePoints;
  return '<aside class="replybox"><strong>' + e(battle.name) + '</strong><p class="small muted">Обмен ' +
    (battle.rounds + 1) + ' · Герой ' + hero + ' / 2 · Противник ' + foe + ' / 2</p></aside>';
}

export function survivalCard(c) {
  if (c.difficulty !== 'realism' || !c.hero) return '';
  const state = c.hero.survival || {};
  return '<section class="sheet-card"><h3>Выносливость</h3>' +
    facts({'Без еды': (state.hoursWithoutFood || 0) + ' ч', 'Усталость': (state.fatigue || 0) + ' / 6'}) +
    (state.strained ? '<p class="tag danger">Истощение · к4</p>' : '') + '</section>';
}
