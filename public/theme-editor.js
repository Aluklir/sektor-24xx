import {t} from './i18n.js';
import { THEMES } from './themes.js';
import { baseColors, colorLabels, fonts, paintAppearance, savedAppearance, saveAppearance } from './theme.js';

async function prepareImage(file) {
  if (!['image/jpeg','image/webp','image/png'].includes(file.type)) throw new Error(t('Выберите JPEG, PNG или WebP.'));
  if (file.size > 12 * 1024 * 1024) throw new Error(t('Выберите изображение до 12 МБ.'));
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    let scale = Math.min(1, 1500 / Math.max(bitmap.width, bitmap.height));
    for (let attempt = 0; attempt < 4; attempt++) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      context.fillStyle = '#171a1c';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const image = canvas.toDataURL('image/jpeg', .77);
      if (image.length <= 1100000) return image;
      scale *= .72;
    }
    throw new Error(t('Уменьшите размер изображения.'));
  } finally { bitmap.close(); }
}

export function openThemeEditor(theme) {
  if (!Object.hasOwn(THEMES, theme) || document.querySelector('.theme-editor')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'theme-editor';
  dialog.setAttribute('aria-labelledby', 'appearance-title');
  const {colors: base, fontFamily, horizon} = baseColors(theme);
  let draft = savedAppearance(theme);
  let imageRequest = 0;
  dialog.innerHTML = '<header><h2 id="appearance-title">' + t('Оформление · ') + t(THEMES[theme]) +
    '</h2><button type="button" class="icon-button" name="cancel" aria-label="' + t('Закрыть') + '">×</button></header>' +
    '<form class="fields"><div class="appearance-preview"><article><div class="speaker">' + t('Ведущий') + '</div><p>' + t('За мостом видны огни станции.') + '</p></article></div>' +
    '<div class="appearance-swatches">' + Object.entries(colorLabels).map(([key,label]) =>
      '<label><input type="color" name="' + key + '"><span>' + t(label) + '</span></label>').join('') + '</div>' +
    '<label class="field"><span>' + t('Шрифт') + '</span><select name="font">' + Object.entries(fonts).map(([id,[label]]) =>
      '<option value="' + id + '">' + t(label) + '</option>').join('') + '</select></label>' +
    '<label class="field"><span>' + t('Прозрачность окна чата · ') + '<output></output></span><input name="transparency" type="range" aria-label="' + t('Прозрачность окна чата') + '" min="0" max="100"></label>' +
    '<label class="field"><span>' + t('Фоновое изображение') + '</span><input name="image" type="file" accept="image/jpeg,image/png,image/webp"><small>' + t('JPEG, PNG или WebP до 12 МБ. Хранится в этом браузере.') + '</small></label>' +
    '<button name="remove-image" type="button" class="text-btn">' + t('Убрать изображение') + '</button>' +
    '<p class="error" role="alert"></p><div class="actions"><button type="button" name="reset" class="text-btn">' + t('Сбросить тему') + '</button>' +
    '<button type="button" name="cancel" class="secondary">' + t('Отмена') + '</button><button type="submit" class="primary">' + t('Сохранить') + '</button></div></form>';
  document.body.append(dialog);
  const form = dialog.querySelector('form');
  const field = name => form.elements.namedItem(name);
  const preview = form.querySelector('.appearance-preview');
  const submit = form.querySelector('[type=submit]');
  const error = form.querySelector('.error');
  function draw() {
    // Override inherited personal colors/image, including when previewing a reset.
    paintAppearance(preview, {...base, ...draft, opacity: draft.opacity ?? 100});
    preview.style.fontFamily = draft.font ? fonts[draft.font][1] : fontFamily;
    preview.style.backgroundImage = draft.image ? 'url("' + draft.image + '")' : "url('/horizon.webp')";
    preview.style.backgroundColor = draft.accent || draft.bg ? 'var(--horizon)' : horizon;
    preview.style.backgroundBlendMode = draft.image || (theme === 'field' && !draft.accent && !draft.bg) ? 'normal' : 'luminosity';
    form.querySelector('output').value = (100 - (draft.opacity ?? 100)) + '%';
    field('remove-image').hidden = !draft.image;
  }
  function sync() {
    for (const key of Object.keys(colorLabels)) field(key).value = draft[key] || base[key];
    field('font').value = draft.font || 'theme';
    field('transparency').value = 100 - (draft.opacity ?? 100);
    field('image').value = '';
    draw();
  }
  form.addEventListener('input', ({target}) => {
    if (Object.hasOwn(colorLabels, target.name)) {
      if (target.value === base[target.name]) delete draft[target.name];
      else draft[target.name] = target.value;
    } else if (target.name === 'font') {
      if (target.value === 'theme') delete draft.font;
      else draft.font = target.value;
    } else if (target.name === 'transparency') draft.opacity = 100 - Number(target.value);
    else return;
    draw();
  });
  field('image').addEventListener('change', async ({target}) => {
    const file = target.files[0];
    if (!file) return;
    const ticket = ++imageRequest;
    error.textContent = '';
    submit.disabled = true;
    try {
      const image = await prepareImage(file);
      if (ticket === imageRequest) { draft.image = image; draw(); }
    } catch (reason) {
      if (ticket === imageRequest) error.textContent = reason instanceof TypeError || reason instanceof DOMException
        ? t('Не удалось прочитать изображение.') : reason.message;
    } finally { if (ticket === imageRequest) submit.disabled = false; }
  });
  dialog.addEventListener('click', ({target}) => {
    if (target.name === 'cancel') dialog.close();
    if (target.name === 'reset' || target.name === 'remove-image') {
      imageRequest++;
      submit.disabled = false;
      error.textContent = '';
      if (target.name === 'reset') draft = {};
      else delete draft.image;
      sync();
    }
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    event.stopPropagation();
    if (submit.disabled) return;
    try {
      saveAppearance(theme, draft);
      dialog.close();
    } catch { error.textContent = t('Не удалось сохранить тему в браузере. Проверьте свободное место или выберите меньшее изображение.'); }
  });
  dialog.addEventListener('close', () => { imageRequest++; dialog.remove(); }, {once: true});
  sync();
  dialog.showModal();
}
