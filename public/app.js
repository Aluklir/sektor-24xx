import {difficultyHints, skillBudget} from './campaign-options.js';
import {THEMES} from './themes.js';
import {applyTheme} from './theme.js';
import {beginThrow, finishThrow, clearThrow} from './dice.js';
import {e, icon, btn, field, submit, localGet, localSet, api, regions} from './ui.js';
import {header, crumbs, cover, footer, worldPage, archivePage, wizard, draftStep} from './setup.js';
import {chat, chatPage, chatPageSize, chatNavigation, sheet, gameSide, mapPanel, drawMap, journal} from './play.js';

const main = document.querySelector('#content'), dialog = document.querySelector('#dialog'), toast = document.querySelector('#notice');
const state = {


  page: 'loading',


  view: 'chat',


  settings: null,


  items: [],


  c: null,


  step: 0,


  busy: false,


  busyLabel: '',


  chatStart: null
};
let noticeTimer, routerVersion = 0, mapObserver = null;
document.querySelector('#top').innerHTML = header();
function notify(text) {


  clearTimeout(noticeTimer);


  toast.textContent = text;


  noticeTimer = setTimeout(() => {


    toast.textContent = ''


  }, 6500)
}
function go(hash) {


  if (location.hash === '#' + hash) void route(); else location.hash = hash
}
function dialogBody(title, body) {


  dialog.innerHTML = '<header><h2 id="dialogTitle">' + e(title) + '</h2><button class="icon-button" type="button" aria-label="Закрыть" data-action="close">' + icon('x') + '</button></header>' + body;


  if (!dialog.open) dialog.showModal()
}
function dialogError(text) {


  const el = dialog.querySelector('.error');


  if (el) el.textContent = text; else notify(text)
}
function showUpdateError(status, error) {
  if (error.status !== 404 && error.status !== 405) {
    status.textContent = error.message;
    return;
  }
  const command = document.createElement('code');
  command.className = 'update-command';
  command.textContent = 'cd ~/sektor-24xx && git pull --ff-only origin main && sh start.sh --from-checkout';
  status.replaceChildren('Запущенный сервер не поддерживает обновление из игры. В Termux нажмите Ctrl+C в окне игры и выполните команду:', command,
    'Когда появится адрес игры, обновите страницу в браузере.');
}
function showSettings() {


  const s = state.settings;


  if (!s) return;


  const env = s.keySource === 'env';


  const key = env ? '<p class="small muted">Ключ задан в переменной ROUTMY_API_KEY в Termux.</p>' : field('apiKey', s.configured ? 'Заменить ключ rout.my' : 'Ключ rout.my', {type: 'password', autocomplete: 'new-password', placeholder: s.configured ? 'Ключ сохранён' : 'sk_…', hint: 'Ключ хранится на стороне локального сервера.'});


  const themes = Object.entries(THEMES).map(([id, name]) =>
    '<option value="' + id + '"' + (s.theme === id ? ' selected' : '') + '>' + e(name) + '</option>').join('');
  const historyField = (id, label) => field(id, label, {type: 'number', min: 0, high: 40, required: true, value: s[id]});
  const memory = '<details class="options"><summary>Меморибук</summary><div class="fields"><p class="hint">Сколько последних сообщений добавлять к памяти каждого хода.</p><div class="setting-grid">' +
    historyField('recentPlayer', 'От игрока') + historyField('recentSystem', 'От ведущего и системы') + '</div></div></details>';
  const dice = '<details class="options"><summary>Проверка костей</summary><div class="fields"><p class="hint">Сервер бросает каждую кость отдельно через crypto.randomInt. Для исхода берётся старшая грань.</p>' +
    '<label class="field"><span>Тестовая кость</span><select name="sampleSides">' + [4,6,8,10,12].map(n => '<option' + (n === 6 ? ' selected' : '') + ' value="' + n + '">к' + n + '</option>').join('') +
    '</select></label>' + btn('dice-sample', 'Сделать 1 200 пробных бросков', 'secondary', 'dice') +
    '<div class="dice-sample" role="status"></div></div></details>';
  const updates = '<section aria-label="Обновление приложения"><div class="actions">' +
    btn('app-update', 'Обновить приложение', 'secondary') + '</div><p class="hint" id="update-status" role="status"></p></section>';
  dialogBody('Настройки', updates + '<form id="settings-form" class="fields">' + key +
    field('gmModel', 'Модель ведущего', {required: true, max: 140, value: s.gmModel}) +
    field('memoryModel', 'Модель памяти', {required: true, max: 140, value: s.memoryModel}) +
    '<label class="field"><span>Визуальная тема</span><select name="theme">' + themes + '</select></label><div class="actions">' +
    btn('edit-theme', 'Редактировать тему', 'secondary', 'edit') +
    btn('edit-behavior', 'Настройка поведения моделей', 'secondary', 'gm') + '</div>' + memory + dice + '<div class="setting-grid">' + field('contextBudget', 'Бюджет контекста', {


    type: 'number',


    min: 3000,


    high: 32000,


    value: s.contextBudget,


    required: true,


    hint: 'Оценка входных токенов.'


  }) + field('quotaFloor', 'Резерв квоты', {


    type: 'number',


    min: 0,


    high: 1000000000,


    value: s.quotaFloor,


    required: true,


    hint: 'Ниже порога сводки откладываются.'


  }) + '</div><p class="error" role="alert"></p><div class="actions end">' + submit('Сохранить', 'check') + '</div></form>');
  const status = dialog.querySelector('#update-status');
  api('/api/update').then(info => { if (!status.textContent) status.textContent = 'Установлена версия ' + info.version; })
    .catch(error => { if (!status.textContent) showUpdateError(status, error); });
}
function showNote(kind, id) {


  if (!state.c) return;


  const n = (kind === 'lore' ? state.c.lore : state.c.memories).find(n => n.id === id) || {};


  dialogBody(kind === 'lore' ? 'Факт мира' : 'Событие или улика', '<form id="note-form" data-kind="' + e(kind) + '" data-id="' + e(n.id) + '" class="fields">' + field('text', 'Содержание', {


    area: true,


    rows: 4,


    value: n.text,


    required: true,


    max: 1400


  }) + field('tags', 'Метки', {value: (n.tags || []).join(', '), max: 800, hint: 'Перечислите имена, места или темы через запятую.'}) + '<p class="error" role="alert"></p><div class="actions end">' + submit('Сохранить', 'check') + '</div></form>')
}
function setStep(step) {


  state.step = Math.max(0, Math.min(4, step));


  const c = state.c;


  if (c) localSet('wizard.' + c.id + '.' + c.draftId, state.step)
}
function updatePoints() {


  const f = document.querySelector('#wizard-form');


  if (!f || f.dataset.step !== '2') return;


  const data = new FormData(f);


  const points = data.getAll('skillName').reduce((n, v, i) => n + (String(v).trim() ? (Number(data.getAll('skillDie')[i]) - 6) / 2 : 0), 0);


  const el = document.querySelector('#skill-points');


  if (el) el.textContent = 'Распределено повышений: ' + points + ' из ' + skillBudget(state.c.power) + '.'
}
function render() {


  mapObserver?.disconnect();


  mapObserver = null;


  const c = state.c;


  applyTheme(state.settings?.theme || 'field');


  if (state.page === 'new') main.innerHTML = worldPage(state.settings); else if (state.page === 'archive') main.innerHTML = archivePage(state.items, state.settings); else if (state.page === 'campaign' && c) {


    if (c.status === 'draft') {


      main.innerHTML = wizard(c, state.settings, state.step, state.busy ? state.busyLabel : '');


      updatePoints()


    } else {


      const v = state.view;


      const page = v === 'chat' ? chatPage(c.messages.length, state.chatStart) : null;
      const panel = v === 'sheet' ? sheet(c) : v === 'map' ? mapPanel(c) : v === 'journal' ? journal(c) : chat(c, state, page);


      main.innerHTML = crumbs(c.title) + cover(c.title, c.map?.name || 'Игровая сессия', true) + regions(gameSide(c), v, panel, page ? chatNavigation(page) : '') + footer();


      const canvas = document.querySelector('#mapCanvas');


      if (canvas) {


        const draw = () => drawMap(canvas, c.map.sectors);


        draw();


        if ('ResizeObserver' in window) {


          mapObserver = new ResizeObserver(draw);


          mapObserver.observe(canvas)


        }


      }


    }


  } else if (state.page === 'error') {


    main.innerHTML = '<section class="panel"><h2>Не удалось открыть журнал</h2><p class="error">' + e(state.failure) + '</p>' + btn('refresh', 'Попробовать снова', 'primary', 'arrow') + '</section>'


  }



  document.title = (c && state.page === 'campaign' ? c.title : state.page === 'archive' ? 'Архив кампаний' : 'Новая кампания') + ' · Сектор';
}
async function route() {


  clearThrow();
  const ticket = ++routerVersion;


  const [section, id, view] = location.hash.slice(1).split('/');


  try {


    const [settings, items] = await Promise.all([api('/api/settings'), api('/api/campaigns')]);


    if (ticket !== routerVersion) return;


    state.settings = settings;


    state.items = items;

    const selected = !section ? localGet('current') : id;


    if ((section === 'campaign' || !section) && selected && items.some(x => x.id === selected)) {


      const c = await api('/api/campaigns/' + encodeURIComponent(selected));


      if (ticket !== routerVersion) return;


      const changed = state.c?.id !== c.id || state.c?.draftId !== c.draftId;


      state.c = c;


      state.page = 'campaign';


      state.view = ['chat', 'sheet', 'map', 'journal'].includes(view) ? view : 'chat';


      state.step = localGet('wizard.' + c.id + '.' + c.draftId, draftStep(c.draft));


      state.chatStart = null;


      localSet('current', c.id)


    } else {


      state.c = null;


      state.page = section === 'archive' ? 'archive' : section === 'new' ? 'new' : items.length ? 'archive' : 'new'


    }


    render();


    if (state.page === 'campaign' && state.view === 'chat' && state.c?.status !== 'draft') scrollToEntry(); else window.scrollTo(0, 0)


  } catch (error) {


    if (ticket !== routerVersion) return;


    state.failure = error.message;


    state.page = 'error';


    render()


  }
}
function scrollToEntry() {
  const panel = main.querySelector('.chat-panel') || main.querySelector('.replybox:last-child');
  requestAnimationFrame(() => { if (panel?.isConnected) panel.scrollIntoView({block: 'end'}); });
}
function scrollToMessage(index) {
  const message = state.c.messages[index];
  const target = message && document.getElementById('turn-' + message.id);
  if (!target) return;
  const nav = main.querySelector('.campaign-nav');
  window.scrollBy(0, target.getBoundingClientRect().top - nav.offsetHeight - 12);
}
async function send(type, args = {}, opts = {}) {


  if (state.busy || !state.c) return false;


  const c = state.c;


  const id = c.id;


  const requestId = crypto.randomUUID();


  if (type === 'roll') beginThrow(c.pending.risk.pool, requestId);
  state.busy = true;


  state.busyLabel = {


    roll: 'Бросок…',


    act: 'Ведущий обдумывает ход…',


    start: 'Ведущий проверяет персонажа…',


    summarize: 'Обновляем сводку…',


    regenerate: 'Ведущий переписывает ответ…',
    undoAction: 'Отменяем действие…',
    retry: 'Повторяем ход…',


    defend: 'Ведущий описывает последствия…'


  }[type] || 'Сохраняем…';

  if (opts.scroll !== false && state.view === 'chat') state.chatStart = null;
  if (opts.renderBusy !== false) {
    render();
    if (opts.scroll !== false && state.view === 'chat') scrollToEntry();
  }


  let ok = false;


  let finished = false;


  let previewedRoll;
  // The local server persists dice before asking the GM to narrate. For a slow
  // answer, show the recorded result while that same request is still in flight.


  const previewTimer = type === 'roll' ? setTimeout(async () => {


    try {


      const current = await api('/api/campaigns/' + encodeURIComponent(id));


      const entry = current.messages.slice(c.messages.length).find(m => m.roll);


      if (finished || state.c?.id !== id || !entry || !current.pending?.roll) return;


      state.c = current;


      previewedRoll = entry.id;
      finishThrow(entry.roll, requestId);


      state.busyLabel = 'Ведущий описывает исход…';


      render();


      if (state.view === 'chat' && state.chatStart === null) scrollToEntry();


    } catch { /* The command response is authoritative if this local read fails. */}


  }, 250) : undefined;



  try {


    const next = await api('/api/campaigns/' + encodeURIComponent(id) + '/commands', {method: 'POST', body: JSON.stringify({type, ...args, revision: c.revision ?? c.rev, requestId})});


    if (state.c?.id === id) {


      state.c = next;


      if (type === 'successor') setStep(0);


      if (type === 'roll' && !previewedRoll) finishThrow(next.messages.slice(c.messages.length).find(m => m.roll)?.roll, requestId);


      if (type === 'act') localSet('action.' + id, null);


      if (opts.success) opts.success(next)


    }


    ok = true


  }
  catch (error) {


    try {


      const fresh = await api('/api/campaigns/' + encodeURIComponent(id));


      if (state.c?.id === id) {


        state.c = fresh;


        if (type === 'act' && fresh.pending?.action === args.text) localSet('action.' + id, null);


        if (type === 'roll' && !previewedRoll) finishThrow(fresh.messages.slice(c.messages.length).find(m => m.roll)?.roll, requestId);


      }


    } catch { if (type === 'roll' && !previewedRoll) finishThrow(null, requestId); }


    if (opts.modal) dialogError(error.message); else notify(error.message)


  }
  finally {


    finished = true;


    clearTimeout(previewTimer);


    state.busy = false;


    state.busyLabel = '';


    if (ok || opts.renderBusy !== false || state.c?.revision !== c.revision) render();


    if (opts.scroll !== false && state.c?.id === id && state.page === 'campaign' && state.view === 'chat' && state.chatStart === null) scrollToEntry()


  }


  return ok;
}
function visibleView(v, messageIndex) {


  if (!state.c) return;


  clearThrow();
  state.view = v;
  state.chatStart = messageIndex ?? null;


  history.replaceState(null, '', '#campaign/' + encodeURIComponent(state.c.id) + '/' + v);

  render();


  if (v !== 'chat') window.scrollTo(0, 0);
  else if (messageIndex !== undefined) scrollToMessage(messageIndex);
  else scrollToEntry();
}
function actionTarget(el) {


  return el instanceof Element ? el.closest('[data-action]') : null
}
document.addEventListener('click', async event => {


  const target = actionTarget(event.target);


  if (!target || target.disabled) return;


  const a = target.dataset.action, v = target.dataset.value || '';



  if (a === 'close') {


    dialog.close();


    return


  }


  if (a === 'dice-sample') {
    const form = target.form, result = form.querySelector('.dice-sample');
    target.disabled = true;
    try {
      const sample = await api('/api/dice/sample', {method: 'POST', body: JSON.stringify({sides: Number(form.elements.sampleSides.value)})});
      result.innerHTML = '<strong>к' + sample.sides + ' · ' + sample.total + ' бросков</strong><p class="hint">Ожидаемо на грань — ' + (100/sample.sides).toFixed(1) + '%.</p>' +
        '<dl class="facts">' + sample.counts.map((count,i) => '<div><dt>Грань ' + (i+1) + '</dt><dd>' + count + ' · ' + (100*count/sample.total).toFixed(1) + '%</dd></div>').join('') + '</dl>';
    } catch (error) { result.textContent = error.message; }
    finally { target.disabled = false; }
    return;
  }
  if (a === 'app-update') {
    if (state.busy) {
      notify('Дождитесь завершения хода перед обновлением.');
      return;
    }
    if (!target.closest('dialog')) {
      dialogBody('Обновление приложения', '<p id="update-status" role="status"></p>');
    }
    const status = dialog.querySelector('#update-status');
    const form = dialog.querySelector('#settings-form');
    if (form?.dataset.edited) {
      status.textContent = 'Сохраните изменения настроек перед обновлением.';
      return;
    }
    target.disabled = true;
    if (form) form.inert = true;
    status.textContent = 'Проверяем обновления на GitHub…';
    try {
      const result = await api('/api/update', {method: 'POST', body: '{}'});
      if (!result.updated) {
        status.textContent = 'У вас последняя версия · ' + result.version;
        return;
      }
      status.textContent = 'Обновление загружено. Перезапускаем игру…';
      for (let attempt = 0; attempt < 60; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        const info = await api('/api/update', {signal: AbortSignal.timeout(2000)}).catch(() => null);
        if (info?.failedRevision === result.revision) throw new Error('Новая версия не запустилась. Игра вернулась к предыдущей версии.');
        if (info?.revision === result.revision) {
          sessionStorage.setItem('sektor.updated', info.version);
          location.reload();
          return;
        }
      }
      throw new Error('Сервер ещё не ответил. Обновите страницу или снова запустите игру.');
    } catch (error) {
      showUpdateError(status, error);
    } finally {
      target.disabled = false;
      if (form) form.inert = false;
    }
    return;
  }
  if (a === 'edit-theme') {
    const {openThemeEditor} = await import('./theme-editor.js');
    await openThemeEditor(dialog.querySelector('[name="theme"]')?.value || state.settings.theme);
    return;
  }
  if (a === 'edit-behavior') {
    const {openBehaviorEditor} = await import('./behavior-editor.js');
    await openBehaviorEditor(state.settings, settings => { state.settings = settings; });
    return;
  }
  if (a === 'delete-confirm') {
    const item = state.items.find(campaign => campaign.id === v);
    if (!item) return;
    dialogBody('Удалить «' + item.title + '»?', '<p>Кампания, её герои и журнал будут удалены с этого устройства.</p>' +
      '<p class="error" role="alert"></p><div class="actions end">' + btn('close', 'Отмена', 'secondary') + btn('delete-campaign', 'Удалить кампанию', 'danger-btn', '', v) + '</div>');
    return;
  }
  if (a === 'delete-campaign') {
    const item = state.items.find(campaign => campaign.id === v);
    if (!item) return;
    target.disabled = true;
    try {
      await api('/api/campaigns/' + encodeURIComponent(v), {method: 'DELETE', body: JSON.stringify({revision: item.revision})});
      if (localGet('current') === v) localSet('current', null);
      localSet('action.' + v, null);
      dialog.close();
      await route();
    } catch (error) { dialogError(error.message); }
    finally { target.disabled = false; }
    return;
  }
  if (a === 'settings') {


    showSettings();


    return


  }


  if (a === 'archive') {


    go('archive');


    return


  }


  if (a === 'new-world') {


    go('new');


    return


  }


  if (a === 'open') {


    go('campaign/' + encodeURIComponent(v) + '/chat');


    return


  }


  if (a === 'view') {


    visibleView(v);


    return


  }


  if (a === 'refresh') {


    await route();


    return


  }


  if (['chat-first', 'chat-last', 'older', 'newer'].includes(a)) {
    const total = state.c.messages.length;
    const {first, end} = chatPage(total, state.chatStart);
    if (a === 'chat-last') state.chatStart = null;
    else if (a === 'chat-first') state.chatStart = 0;
    else if (a === 'older') state.chatStart = Math.max(0, first - chatPageSize);
    else state.chatStart = end;
    render();
    if (a === 'chat-last' || !total) scrollToEntry();
    else scrollToMessage(a === 'older' ? first - 1 : state.chatStart);
    return;
  }
  if (state.busy) return;



  if (a === 'wizard-back' || a === 'wizard-reset') {


    setStep(a === 'wizard-back' ? state.step - 1 : 0);


    render();


    return


  }





  if (a === 'start') {


    if (!state.settings.configured) {


      showSettings();


      return


    }


    await send('start');


    return


  }



  if (a === 'optimizeMemory') {


    if (!window.confirm('Сжать обычные записи и удалить старую атмосферу? Важные и ручные записи сохранятся.')) return;


    await send('optimizeMemory', {aggressive: false}, {scroll: false});


    return;


  }



  if (a === 'note-new') {


    showNote(v);


    return


  }


  if (a === 'note-edit') {


    const [kind, id] = v.split('/');


    showNote(kind, id);


    return


  }



  if (a === 'source') {


    const i = state.c.messages.findIndex(m => m.id === v);


    if (i < 0) return;


    visibleView('chat', i);


    return


  }



  if (a === 'end-confirm') {


    dialogBody('Завершить кампанию?', '<p class="small muted">Мир и журнал сохранятся в архиве. После завершения продолжить игру с преемником уже нельзя.</p><div class="actions end">' + btn('close', 'Отмена', 'secondary') + btn('end', 'Завершить', 'danger-btn') + '</div>');


    return


  }



  if (a === 'end') dialog.close();


  if (a === 'undoAction') {
    const previous = state.c.messages.findLast(m => m.role === 'player' && m.heroId === state.c.hero?.id);
    await send(a, {}, {success: next => { if (previous) localSet('action.' + next.id, previous.text); }});
    return;
  }
  if (a === 'advance') {


    await send(a, {name: v}, {scroll: false});


    return


  }


  if (a === 'defend') {


    await send(a, {item: v});


    return


  }


  if (['roll', 'regenerate', 'retry', 'cancelRisk', 'successor', 'end', 'summarize'].includes(a)) {


    await send(a, {}, {scroll: state.view === 'chat'});


    return


  }
});
document.addEventListener('input', event => {


  const f = event.target.form;
  if (f?.id === 'settings-form' && event.target.name !== 'sampleSides') f.dataset.edited = '1';


  if (f?.id === 'world-form') {
    localSet('world-draft', Object.fromEntries(new FormData(f)));
    if (event.target.name === 'difficulty') f.querySelector('#difficulty-hint').textContent = difficultyHints[event.target.value];
  }


  if (f?.id === 'act-form' && state.c) localSet('action.' + state.c.id, f.elements.text.value);


  if (f?.id === 'wizard-form') updatePoints()
});
document.addEventListener('keydown', event => {


  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && event.target.form?.id === 'act-form') {


    event.preventDefault();


    event.target.form.requestSubmit()


  }
});
document.addEventListener('submit', async event => {


  const f = event.target;


  if (!(f instanceof HTMLFormElement)) return;


  event.preventDefault();


  if (f.dataset.sending || state.busy) return;


  const data = new FormData(f);


  const val = k => String(data.get(k) || '').trim();


  f.dataset.sending = '1';


  const sb = f.querySelector('[type=submit]');


  if (sb) sb.disabled = true;



  try {


    if (f.id === 'settings-form') {


      const payload = {

        gmModel: val('gmModel'),

        memoryModel: val('memoryModel'),

        theme: val('theme'),
        recentPlayer: Number(val('recentPlayer')),
        recentSystem: Number(val('recentSystem')),

        contextBudget: Number(val('contextBudget')),

        quotaFloor: Number(val('quotaFloor'))

      };


      if (val('apiKey')) payload.apiKey = val('apiKey');


      state.settings = await api('/api/settings', {method: 'PATCH', body: JSON.stringify(payload)});


      dialog.close();


      render();


      notify('Настройки сохранены.');


      return


    }



    if (f.id === 'world-form') {


      const c = await api('/api/campaigns', {method: 'POST', body: JSON.stringify(Object.fromEntries(data))});


      localSet('world-draft', null);


      go('campaign/' + encodeURIComponent(c.id) + '/chat');


      return


    }



    if (f.id === 'wizard-form') {


      const step = Number(f.dataset.step), patch = {};


      if (step === 0) patch.name = val('name');


      if (step === 1) {


        patch.origin = val('origin');


        patch.specialty = val('specialty')


      }


      if (step === 2) {


        const names = data.getAll('skillName'), dice = data.getAll('skillDie');


        patch.skills = names.map((n, i) => ({name: String(n).trim(), die: Number(dice[i])})).filter(s => s.name);


        if (patch.skills.reduce((sum, s) => sum + (s.die - 6) / 2, 0) !== skillBudget(state.c.power)) throw new Error('Распределите все очки навыков (' + skillBudget(state.c.power) + ').')


      }


      if (step === 3) {


        patch.traits = val('traits').split(String.fromCharCode(10)).map(s => s.trim()).filter(Boolean);


        patch.gear = data.getAll('gearName').map((n, i) => ({name: String(n).trim(), protect: data.has('gearProtect' + i)})).filter(g => g.name)


      }


      await send('draft', {draft: patch}, {renderBusy: false, success: () => setStep(step + 1), scroll: true});


      return


    }



    if (f.id === 'act-form') {


      if (!val('text')) return;


      await send('act', {text: val('text')});


      return


    }



    if (f.id === 'note-form') {


      const tags = val('tags').split(',').map(t => t.trim()).filter(Boolean);


      const ok = await send('note', {kind: f.dataset.kind, ...(f.dataset.id ? {id: f.dataset.id} : {}), text: val('text'), tags}, {renderBusy: false, modal: true, scroll: false});


      if (ok) {


        dialog.close();


        notify('Запись сохранена.')


      }


      return


    }


  }
  catch (error) {


    if (dialog.open) dialogError(error.message); else notify(error.message)


  } finally {


    delete f.dataset.sending;


    if (sb) sb.disabled = false


  }
});
dialog.addEventListener('change', event => {
  if (event.target.name === 'theme') applyTheme(event.target.value);
});
dialog.addEventListener('close', () => applyTheme(state.settings?.theme || 'field'));
window.addEventListener('hashchange', route); void route();
const updatedVersion = sessionStorage.getItem('sektor.updated');
if (updatedVersion) {
  sessionStorage.removeItem('sektor.updated');
  notify('Приложение обновлено до версии ' + updatedVersion + '.');
}
