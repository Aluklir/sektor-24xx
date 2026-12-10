import {btn, e, field, icon, submit} from './ui.js';
import {THEMES} from './themes.js';

function group(id, glyph, title, detail, controls, open) {
  return '<details class="settings-group" name="settings-section" id="settings-' + id + '"' + (open ? ' open' : '') + '>' +
    '<summary><span class="settings-symbol">' + icon(glyph) + '</span><span class="settings-label"><strong>' + title +
    '</strong><small>' + e(detail) + '</small></span>' + icon('next') + '</summary><div class="settings-controls">' +
    controls + '</div></details>';
}

export function settingsPanel(s, openSection) {
  const connection = s.keySource === 'env' ? '<p class="hint">Ключ задан в ROUTMY_API_KEY в Termux.</p>' :
    field('apiKey', s.configured ? 'Заменить API-ключ' : 'API-ключ rout.my', {
      type: 'password', autocomplete: 'new-password', placeholder: s.configured ? 'Ключ сохранён' : 'sk_…',
      hint: 'Ключ хранится на этом устройстве.'
    });
  const models = connection +
    field('gmModel', 'Модель ведущего', {required: true, max: 140, value: s.gmModel}) +
    field('memoryModel', 'Модель памяти', {required: true, max: 140, value: s.memoryModel}) +
    btn('edit-behavior', 'Настройка поведения моделей', 'secondary', 'gm');
  const number = (id, label, min, high, hint) => field(id, label, {type: 'number', required: true, value: s[id], min, high, hint});
  const memory = '<p class="hint">Сколько последних сообщений включать в контекст ведущего?</p><div class="setting-grid">' +
    number('recentPlayer', 'От игрока', 0, 40) + number('recentSystem', 'От ведущего и журнала', 0, 40) + '</div>' +
    number('contextBudget', 'Бюджет контекста', 3000, 32000, 'Оценка входных токенов на запрос.') +
    number('quotaFloor', 'Резерв квоты', 0, 1000000000, 'Ниже этого порога создание сводок откладывается.');
  const appearance = '<label class="field"><span>Тема интерфейса</span><select name="theme">' +
    Object.entries(THEMES).map(([id, name]) => '<option value="' + id + '"' + (s.theme === id ? ' selected' : '') + '>' + e(name) + '</option>').join('') +
    '</select></label>' + btn('edit-theme', 'Редактировать тему', 'secondary', 'edit');
  const dice = '<label class="field"><span>Тестовая кость</span><select name="sampleSides">' +
    [4, 6, 8, 10, 12].map(n => '<option value="' + n + '"' + (n === 6 ? ' selected' : '') + '>к' + n + '</option>').join('') +
    '</select></label>' + btn('dice-sample', 'Сделать 1 200 пробных бросков', 'secondary', 'dice') +
    '<div class="dice-sample" role="status"></div>';

  return '<form id="settings-form" class="settings-form"><div class="settings-scroll">' +
    '<div class="settings-release"><p class="hint" id="update-status" role="status"></p>' +
    btn('app-update', 'Обновить', 'text-btn', 'refresh') + '</div>' +
    group('models', 'gm', 'Подключение и модели', 'rout.my · ' + (s.configured ? 'ключ подключён' : 'нужен ключ'), models, openSection === 'models') +
    group('appearance', 'edit', 'Оформление', THEMES[s.theme], appearance) +
    group('memory', 'book', 'Память кампании', 'История, сводки и квота', memory) +
    group('dice', 'dice', 'Проверка костей', 'Распределение результатов', dice) +
    '</div><div class="settings-save"><p class="error" role="alert"></p>' + submit('Сохранить', 'check') + '</div></form>';
}
