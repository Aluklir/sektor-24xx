import {t} from './i18n.js';
import {api, field, submit} from './ui.js';
import {defaultBehavior} from './behavior.js';

export function openBehaviorEditor(settings, onSave) {
  const editor = document.createElement('dialog');
  editor.setAttribute('aria-labelledby', 'behavior-title');
  editor.innerHTML = '<header><h2 id="behavior-title">' + t('Поведение моделей') + '</h2></header><form class="fields">' +
    field('gmBehavior', t('Отыгрыш ведущего'), {area: true, rows: 5, max: 1800, value: settings.gmBehavior === defaultBehavior.gmBehavior ? t(settings.gmBehavior) : settings.gmBehavior}) +
    field('memoryBehavior', t('Как вести сводки'), {area: true, rows: 3, max: 1800, value: settings.memoryBehavior === defaultBehavior.memoryBehavior ? t(settings.memoryBehavior) : settings.memoryBehavior}) +
    '<button type="button" class="text-btn" name="restore">' + t('Вернуть исходный образец') + '</button>' +
    '<p class="error" role="alert"></p><div class="actions end"><button type="button" class="secondary" name="cancel">' + t('Отмена') + '</button>' +
    submit(t('Сохранить'), 'check') + '</div></form>';
  document.body.append(editor);
  const form = editor.querySelector('form');
  form.elements.cancel.onclick = () => editor.close();
  form.elements.restore.onclick = () => {
    for (const [key, value] of Object.entries(defaultBehavior)) form.elements[key].value = t(value);
  };
  form.onsubmit = async event => {
    event.preventDefault();
    event.stopPropagation();
    const save = form.querySelector('[type=submit]');
    if (save.disabled) return;
    save.disabled = true;
    try {
      const behavior = {};
      for (const [key, original] of Object.entries(defaultBehavior)) {
        const value = form.elements[key].value;
        behavior[key] = value === t(original) ? original : value;
      }
      onSave(await api('/api/settings', {method: 'PATCH', body: JSON.stringify(behavior)}));
      editor.close();
    } catch (error) { form.querySelector('.error').textContent = error.message; }
    finally { save.disabled = false; }
  };
  editor.addEventListener('close', () => editor.remove(), {once: true});
  editor.showModal();
}
