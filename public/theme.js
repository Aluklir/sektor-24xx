import { THEMES } from './themes.js';

const prefix = 'sector.appearance.';
const cache = new Map();
const colorPattern = /^#[0-9a-f]{6}$/i;
const photoPattern = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;
export const colorLabels = {bg:'Фон', panel:'Окна', ink:'Текст', accent:'Акцент', danger:'Опасность'};
export const fonts = {
  theme: ['Шрифт темы', ''],
  sans: ['Без засечек', '"Inter", "Segoe UI", Arial, sans-serif'],
  serif: ['С засечками', '"PT Serif", Georgia, serif'],
  mono: ['Моноширинный', '"IBM Plex Mono", Consolas, monospace']
};
const properties = [...Object.keys(colorLabels), 'panel2','muted','soft','line','rule','on-accent','secondary-accent','horizon','sans','display','chat-alpha','personal-image'];

function clean(value = {}) {
  const result = {};
  for (const key of Object.keys(colorLabels)) if (colorPattern.test(value?.[key])) result[key] = value[key];
  if (value?.font !== 'theme' && Object.hasOwn(fonts, value?.font)) result.font = value.font;
  if (Number.isInteger(value?.opacity) && value.opacity >= 0 && value.opacity < 100) result.opacity = value.opacity;
  if (typeof value?.image === 'string' && value.image.length <= 1100000 && photoPattern.test(value.image)) result.image = value.image;
  return result;
}

export function savedAppearance(theme) {
  if (!cache.has(theme)) {
    try { cache.set(theme, clean(JSON.parse(localStorage.getItem(prefix + theme)))); }
    catch { cache.set(theme, {}); }
  }
  return {...cache.get(theme)};
}

export function saveAppearance(theme, overrides) {
  const value = clean(overrides);
  if (Object.keys(value).length) localStorage.setItem(prefix + theme, JSON.stringify(value));
  else localStorage.removeItem(prefix + theme);
  cache.set(theme, value);
  applyTheme(theme);
}

function darkTextFor(hex) {
  const channel = i => {
    const n = parseInt(hex.slice(i,i+2),16) / 255;
    return n <= .04045 ? n / 12.92 : ((n+.055)/1.055)**2.4;
  };
  return .2126*channel(1) + .7152*channel(3) + .0722*channel(5) > .179;
}

export function paintAppearance(el, value) {
  const vars = {};
  for (const key of Object.keys(colorLabels)) if (value[key]) vars[key] = value[key];
  if (value.ink || value.panel || value.bg) {
    for (const [key, amount] of Object.entries({panel2:8, rule:16, line:34, soft:72, muted:82}))
      vars[key] = 'color-mix(in srgb, var(--ink) '+amount+'%, var(--panel))';
  }
  if (value.accent) {
    vars['on-accent'] = darkTextFor(value.accent) ? '#111111' : '#ffffff';
    vars['secondary-accent'] = value.accent;
  }
  if (value.accent || value.bg) vars.horizon = 'color-mix(in srgb, var(--accent) 50%, var(--bg))';
  if (value.font) vars.sans = vars.display = fonts[value.font][1];
  if (value.opacity !== undefined) vars['chat-alpha'] = value.opacity+'%';
  if (value.image) vars['personal-image'] = 'url("' + value.image + '")';
  for (const key of properties) {
    if (vars[key]) el.style.setProperty('--'+key, vars[key]);
    else el.style.removeProperty('--'+key);
  }
  el.toggleAttribute('data-personal-image', !!value.image);
  el.toggleAttribute('data-personal-font', !!value.font);
  el.toggleAttribute('data-personal-horizon', !!vars.horizon);
}

export function baseColors(theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  paintAppearance(root, {});
  const style = getComputedStyle(root);
  const colors = Object.fromEntries(Object.keys(colorLabels).map(k=>[k,style.getPropertyValue('--'+k).trim()]));
  const fontFamily = style.fontFamily;
  const horizon = style.getPropertyValue('--horizon').trim();
  paintAppearance(root, savedAppearance(theme));
  return {colors, fontFamily, horizon};
}

let activeTheme, activeValue;
export function applyTheme(theme) {
  const root = document.documentElement;
  theme = Object.hasOwn(THEMES, theme) ? theme : 'field';
  savedAppearance(theme);
  if (activeTheme === theme && activeValue === cache.get(theme)) return;
  root.dataset.theme = activeTheme = theme;
  activeValue = cache.get(theme);
  paintAppearance(root, activeValue);
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--bg').trim();
}

window.addEventListener('storage', event => {
  if (!event.key) cache.clear();
  else if (event.key.startsWith(prefix)) cache.delete(event.key.slice(prefix.length));
  else return;
  if (activeTheme) applyTheme(activeTheme);
});
