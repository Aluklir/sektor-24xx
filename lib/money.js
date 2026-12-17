import {array, words, key} from './rules.js';
import {problem} from './store.js';

// Denominations are independent. Exchange rates are defined by the fiction.
export function savings(rows = [], changes = []) {
  const balances = new Map();
  const invalid = () => problem(400, 'Проверьте сбережения. Нужны разные названия и целые суммы от нуля.');
  for (const [items, isChange] of [[rows, false], [changes, true]]) {
    const seen = new Set();
    for (const row of array(items, 24, 'Сбережения')) {
      const name = words(row?.name, 60, 'Валюта', true);
      const id = key(name);
      const amount = isChange ? row.delta : row.amount;
      const old = balances.get(id);
      const total = (old?.amount ?? 0) + amount;
      if (seen.has(id) || /[=;\r\n]/.test(name) || !Number.isSafeInteger(amount) || !Number.isSafeInteger(total) || total < 0) throw invalid();
      seen.add(id);
      balances.set(id, {name:old?.name ?? name, amount:total});
    }
  }
  return array([...balances.values()], 24, 'Сбережения');
}
