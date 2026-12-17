import {english} from './english.js';

export const legacyBehavior = Object.freeze({
  gmBehavior: 'Давай персонажам мира собственные мотивы, ограниченные знания и планы. Пусть они действуют сами и реагируют на поступки героя. Показывай детали, с которыми можно взаимодействовать. Останавливай сцену в момент выбора. Обычно достаточно 1–3 коротких абзацев.',
  memoryBehavior: 'Кратко фиксируй действующих лиц, места, обещания, улики и последствия. Отмечай, что осталось неясным. Пропускай повторы.'
});
export const defaultBehavior = Object.freeze(Object.fromEntries(
  Object.entries(legacyBehavior).map(([key, text]) => [key, english[text]])
));
