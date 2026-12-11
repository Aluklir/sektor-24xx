import {setLanguage, t} from './i18n.js';
import {api} from './ui.js';
import {applyTheme} from './theme.js';

const settings = await api('/api/settings').catch(() => ({}));
setLanguage(settings.language);
applyTheme(settings.theme);
document.title = t(document.title);
// This page contains only the project's static credits and license information.
const text = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
while (text.nextNode()) text.currentNode.textContent = t(text.currentNode.textContent);
api('/api/update').then(info => {
  document.querySelector('#version').textContent = t('Версия ') + info.version + ' · ';
}).catch(() => {});
