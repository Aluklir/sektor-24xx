import {t} from './i18n.js';
import {btn, e, field, icon, submit} from './ui.js';
import {THEMES} from './themes.js';

function group(id, glyph, title, detail, controls, open) {
  return '<details class="settings-group" name="settings-section" id="settings-' + id + '"' + (open ? ' open' : '') + '>' +
    '<summary><span class="settings-symbol">' + icon(glyph) + '</span><span class="settings-label"><strong>' + title +
    '</strong><small>' + e(detail) + '</small></span>' + icon('next') + '</summary><div class="settings-controls">' +
    controls + '</div></details>';
}

export function settingsPanel(s, openSection) {
  const connection = s.keySource === 'env' ? '<p class="hint">' + t('Ключ задан в ROUTMY_API_KEY в Termux.') + '</p>' :
    field('apiKey', s.configured ? t('Заменить API-ключ') : t('API-ключ rout.my'), {
      type: 'password', autocomplete: 'new-password', placeholder: s.configured ? t('Ключ сохранён') : 'sk_…',
      hint: t('Ключ хранится на этом устройстве.')
    });
  const models = connection +
    field('gmModel', t('Модель ведущего'), {required: true, max: 140, value: s.gmModel}) +
    field('memoryModel', t('Модель памяти'), {required: true, max: 140, value: s.memoryModel}) +
    btn('edit-behavior', t('Настройка поведения моделей'), 'secondary', 'gm');
  const number = (id, label, min, high, hint) => field(id, label, {type: 'number', required: true, value: s[id], min, high, hint});
  const memory = '<p class="hint">' + t('Сколько последних сообщений включать в контекст ведущего?') + '</p><div class="setting-grid">' +
    number('recentPlayer', t('От игрока'), 0, 40) + number('recentSystem', t('От ведущего и журнала'), 0, 40) + '</div>' +
    number('contextBudget', t('Бюджет контекста'), 3000, 32000, t('Оценка входных токенов на запрос.')) +
    number('quotaFloor', t('Резерв квоты'), 0, 1000000000, t('Ниже этого порога создание сводок откладывается.'));
  const appearance = '<label class="field"><span>' + t('Тема интерфейса') + '</span><select name="theme">' +
    Object.entries(THEMES).map(([id, name]) => '<option value="' + id + '"' + (s.theme === id ? ' selected' : '') + '>' + e(t(name)) + '</option>').join('') +
    '</select></label>' + btn('edit-theme', t('Редактировать тему'), 'secondary', 'edit');
  return '<form id="settings-form" class="settings-form"><div class="settings-scroll">' +
    '<div class="settings-release"><p class="hint" id="update-status" role="status"></p>' +
    btn('app-update', t('Обновить'), 'text-btn', 'refresh') + '</div>' +
    '<label class="settings-language"><span>' + icon('world') + t('Язык / Language') + '</span><select name="language">' +
    '<option lang="ru" value="ru"' + (s.language !== 'en' ? ' selected' : '') + '>Русский</option>' +
    '<option lang="en" value="en"' + (s.language === 'en' ? ' selected' : '') + '>English</option></select></label>' +
    (s.developer ? group('developer','edit',t('Отладка'),t('Тестовая кампания с готовым героем'),
      btn('developer-open','Impulse','secondary','','impulse') + btn('developer-open','24XX','secondary','','24xx') +
      btn('developer-lock',t('Закрыть доступ'),'text-btn'),openSection === 'developer') : '') +
    group('models', 'gm', t('Подключение и модели'), 'rout.my · ' + (s.configured ? t('ключ подключён') : t('нужен ключ')), models, openSection === 'models') +
    group('appearance', 'edit', t('Оформление'), t(THEMES[s.theme]), appearance) +
    group('backup','folder',t('Резервные копии'),t('Все кампании на устройстве'),
      '<a href="/api/backup" download class="secondary">' + t('Скачать резервную копию') + '</a><label class="field"><span>' +
      t('Восстановить из файла') + '</span><input id="restore-backup" type="file" accept=".json,application/json"></label><p class="hint">' +
      t('Подойдёт копия архива или экспорт кампании. Отличающиеся версии сохраняются отдельно.') +
      '</p><p role="status" id="restore-status"></p>') +
    group('memory', 'book', t('Память кампании'), t('История, сводки и квота'), memory) +
    '</div><div class="settings-save"><p class="error" role="alert"></p>' + submit(t('Сохранить'), 'check') + '</div></form>';
}
