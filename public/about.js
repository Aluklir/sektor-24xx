import {api} from './ui.js';
import {applyTheme} from './theme.js';

api('/api/settings').then(settings => applyTheme(settings.theme)).catch(() => applyTheme('field'));
api('/api/update').then(info => { document.querySelector('#version').textContent = 'Версия ' + info.version + ' · '; }).catch(() => {});
