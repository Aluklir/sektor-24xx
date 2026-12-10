export const powers = Object.freeze({
  novice: {name: 'Новичок', points: 3},
  veteran: {name: 'Ветеран', points: 6},
  legend: {name: 'Легенда', points: 9}
});
export const difficulties = Object.freeze({
  easy: 'Лёгкая', medium: 'Средняя', hard: 'Хард', realism: 'Реализм'
});
export const difficultyHints = Object.freeze({
  easy: 'Успех с 4. Герой переживает катастрофу. Последнее действие можно отменить.',
  medium: 'Успех с 5, катастрофа на 1. Последнее действие можно отменить.',
  hard: 'Успех с 5, катастрофа на 1–2. Отмена действия недоступна.',
  realism: 'Правила харда с голодом, боевой усталостью и проверками стойкости.'
});
export const skillBudget = power => (powers[power] || powers.novice).points;
