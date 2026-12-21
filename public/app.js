import {readSavings, savingsEditor} from './character.js';
import {impulseWizard, readStats, statsEditor} from './impulse.js';
import {errorText, setLanguage, t} from './i18n.js';
import {difficultyHints, impulseHints, skillBudget} from './campaign-options.js';
import {settingsPanel} from './settings-panel.js';
import {connectModels,modelValues} from './models.js';
import {applyTheme} from './theme.js';
import {beginThrow, finishThrow, clearThrow} from './dice.js';
import {e, icon, btn, field, submit, localGet, localSet, api, regions} from './ui.js';
import {header, crumbs, cover, footer, worldPage, archivePage, wizard, draftStep, campaignMenu, campaignEditor} from './setup.js';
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


  dialog.innerHTML = '<header><h2 id="dialogTitle">' + e(title) + '</h2><button class="icon-button" type="button" aria-label="' + t('Закрыть') + '" data-action="close">' + icon('x') + '</button></header>' + body;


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
  status.replaceChildren(t('Запущенный сервер не поддерживает обновление из игры. В Termux нажмите Ctrl+C в окне игры и выполните команду:'), command,
    t('Когда появится адрес игры, обновите страницу в браузере.'));
}
function showSettings(openSection) {
  if (!state.settings) return;
  dialogBody(t('Настройки'), settingsPanel(state.settings, openSection));
  connectModels(dialog.querySelector('#settings-form'));
  dialog.querySelector('#settings-form').addEventListener('invalid', event => {
    if (event.target === event.currentTarget.querySelector(':invalid')) event.target.closest('details').open = true;
  }, true);
  const status = dialog.querySelector('#update-status');
  api('/api/update').then(info => { if (!status.textContent) status.textContent = t('Версия ') + info.version; })
    .catch(error => { if (!status.textContent) showUpdateError(status, error); });
}
function showNote(kind, id) {


  if (!state.c) return;


  const n = (kind === 'lore' ? state.c.lore : state.c.memories).find(n => n.id === id) || {};


  dialogBody(kind === 'lore' ? t('Факт мира') : t('Событие или улика'), '<form id="note-form" data-kind="' + e(kind) + '" data-id="' + e(n.id) + '" class="fields">' + field('text', t('Содержание'), {


    area: true,


    rows: 4,


    value: n.text,


    required: true,


    max: 1400


  }) + field('tags', t('Метки'), {value: (n.tags || []).join(', '), max: 800, hint: t('Перечислите имена, места или темы через запятую.')}) + '<p class="error" role="alert"></p><div class="actions end">' + submit(t('Сохранить'), 'check') + '</div></form>')
}
function setStep(step) {


  state.step = Math.max(0, Math.min(4, step));


  const c = state.c;


  if (c) localSet('wizard.' + c.id + '.' + c.draftId, state.step)
}
function updatePoints() {


  const f = document.querySelector('#wizard-form');


  if (!f || f.dataset.step !== '2') return;


  const budget = skillBudget(f.elements.power.value);
  for (const row of f.querySelectorAll('[data-skill]')) {
    row.hidden = Number(row.dataset.skill) >= budget;
    for (const input of row.querySelectorAll('input,select')) input.disabled = row.hidden;
  }
  const data = new FormData(f);
  const points = data.getAll('skillName').reduce((n, v, i) => n + (String(v).trim() ? (Number(data.getAll('skillDie')[i]) - 6) / 2 : 0), 0);


  const el = document.querySelector('#skill-points');


  if (el) el.textContent = t('Распределено повышений: ') + points + t(' из ') + budget + '.'
}
function render() {


  const language = state.settings?.language || 'ru';
  if (document.documentElement.lang !== language) {
    setLanguage(language);
    document.querySelector('#top').innerHTML = header();
    document.querySelector('.skip').textContent = t('К содержанию');
  }
  mapObserver?.disconnect();


  mapObserver = null;


  const c = state.c;


  applyTheme(state.settings?.theme || 'field');


  if (state.page === 'new') main.innerHTML = worldPage(state.settings); else if (state.page === 'archive') main.innerHTML = archivePage(state.items, state.settings); else if (state.page === 'campaign' && c) {


    if (c.status === 'draft') {


      main.innerHTML = c.system === 'impulse' ? crumbs(c.title) + cover(c.title,'Impulse',true) + impulseWizard(c,state.busy && state.busyLabel) + footer() : wizard(c, state.settings, state.step, state.busy ? state.busyLabel : '');


      updatePoints()


    } else {


      const v = state.view;


      const page = v === 'chat' ? chatPage(c.messages.length, state.chatStart) : null;
      const panel = v === 'sheet' ? sheet(c) : v === 'map' ? mapPanel(c) : v === 'journal' ? journal(c) : chat(c, state, page);


      main.innerHTML = crumbs(c.title) + cover(c.title, c.map?.name || t('Игровая сессия'), true) + regions(gameSide(c), v, panel, page ? chatNavigation(page) : '') + footer();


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


    main.innerHTML = '<section class="panel"><h2>' + t('Не удалось открыть журнал') + '</h2><p class="error">' + e(state.failure) + '</p>' + btn('refresh', t('Попробовать снова'), 'primary', 'arrow') + '</section>'


  }



  if (state.page === 'new') {
    const form = main.querySelector('#world-form');
    form.elements.start.closest('label').querySelector('.optional').hidden = form.elements.keepStart.checked;
    form.elements.start.addEventListener('invalid', () => { form.querySelector('details').open = true; });
  }
  document.title = (c && state.page === 'campaign' ? c.title : state.page === 'archive' ? t('Архив кампаний') : t('Новая кампания')) + ' · Sector';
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


    if (section === 'workbench') {
      if (settings.developer) showSettings('developer');
      else dialogBody(t('Доступ разработчика'), '<form class="fields" id="developer-unlock">' +
        field('developerKey', t('Личный ключ'), {type:'password',required:true,autocomplete:'off'}) +
        '<p class="error" role="alert"></p>' + submit(t('Открыть')) + '</form>');
    }

    if (state.page === 'campaign' && state.view === 'chat' && state.c?.status !== 'draft') scrollToEntry(); else window.scrollTo(0, 0)


  } catch (error) {


    if (ticket !== routerVersion) return;


    state.failure = error.message;


    state.page = 'error';


    render()


  }
}
function scrollToEntry() {
  const panel = main.querySelector('.chat-panel');
  requestAnimationFrame(() => {
    if (!panel?.isConnected) return;
    if (state.c.status === 'draft') return panel.scrollIntoView({block:'end'});
    // A reward or death notice can follow the narration in the same turn.
    const last = state.c.messages.findLastIndex(m => m.role !== 'system');
    scrollToMessage(last < 0 ? state.c.messages.length - 1 : last);
  });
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


    roll: t('Бросок…'),


    act: t('Ведущий обдумывает ход…'),


    start: t('Ведущий проверяет персонажа…'),


    summarize: t('Обновляем сводку…'),


    regenerate: t('Ведущий переписывает ответ…'),
    undoAction: t('Отменяем действие…'),
    retry: t('Повторяем ход…'),


    defend: t('Ведущий описывает последствия…')


  }[type] || t('Сохраняем…');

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


      state.busyLabel = t('Ведущий описывает исход…');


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


    if (opts.modal) dialogError(error.message);
    else if (!(state.page === 'campaign' && state.view === 'chat' && state.c?.id === id &&
        state.c.pending?.error && errorText(state.c.pending.error) === error.message)) notify(error.message);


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
  if (event.target.closest('.campaign-exports a') && dialog.querySelector('#campaign-form')?.dataset.edited) {
    event.preventDefault();
    dialogError(t('Сохраните изменения перед экспортом.'));
    return;
  }


  if (!target || target.disabled) return;


  const a = target.dataset.action, v = target.dataset.value || '';
  if (a === 'edit-savings') {
    if (!state.busy && !state.c.pending) dialogBody(t('Сбережения'),savingsEditor(state.c.hero));
    return;
  }
  if (a === 'edit-stats') {
    if (!state.busy && state.c?.system === 'impulse' && !state.c.pending) dialogBody(t('Характеристики'),statsEditor(state.c.hero));
    return;
  }
  if (a === 'developer-open' || a === 'developer-lock') {
    if (!state.settings?.developer || state.busy) return;
    target.disabled = true;
    try {
      if (a === 'developer-lock') {
        await api('/api/developer/lock',{method:'POST',body:'{}'});
        dialog.close();
        go('archive');
      } else {
        const {id,sample} = await api('/api/developer/open',{method:'POST',body:JSON.stringify({system:v})});
        if (!localGet('action.' + id,'')) localSet('action.' + id,sample);
        dialog.close();
        go('campaign/' + id + '/chat');
      }
    } catch (error) { dialogError(error.message); }
    finally { target.disabled = false; }
    return;
  }
  if (a === 'developer-fill' && state.settings?.developer && state.c?.debugFixture) {
    const input = target.form.elements.text;
    input.setRangeText(t('Осматриваю платформу и сверяю номер вагона с записью в журнале.'),input.selectionStart,input.selectionEnd,'end');
    input.dispatchEvent(new Event('input',{bubbles:true}));
    input.focus();
    return;
  }



  if (a === 'close') {


    dialog.close();


    return


  }


  if (a === 'app-update') {
    if (state.busy) {
      notify(t('Дождитесь завершения хода перед обновлением.'));
      return;
    }
    if (!target.closest('dialog')) {
      dialogBody(t('Обновление приложения'), '<p id="update-status" role="status"></p>');
    }
    const status = dialog.querySelector('#update-status');
    const form = dialog.querySelector('#settings-form');
    if (form?.dataset.edited) {
      status.textContent = t('Сохраните изменения настроек перед обновлением.');
      return;
    }
    target.disabled = true;
    if (form) form.inert = true;
    status.textContent = t('Проверяем обновления на GitHub…');
    try {
      const result = await api('/api/update', {method: 'POST', body: '{}'});
      if (!result.updated) {
        status.textContent = t('У вас последняя версия · ') + result.version;
        return;
      }
      status.textContent = t('Обновление загружено. Перезапускаем игру…');
      for (let attempt = 0; attempt < 60; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        const info = await api('/api/update', {signal: AbortSignal.timeout(2000)}).catch(() => null);
        if (info?.failedRevision === result.revision) throw new Error(t('Новая версия не запустилась. Игра вернулась к предыдущей версии.'));
        if (info?.revision === result.revision) {
          sessionStorage.setItem('sektor.updated', info.version);
          location.reload();
          return;
        }
      }
      throw new Error(t('Сервер ещё не ответил. Обновите страницу или снова запустите игру.'));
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
  if (a === 'campaign-menu') {
    const item = state.items.find(c => c.id === v);
    if (item) dialogBody([item.title,item.heroName,t('Чат №') + item.chatNumber].filter(Boolean).join(' · '), campaignMenu(item));
    return;
  }
  if (['edit-campaign','new-chat','new-character'].includes(a)) {
    const item = state.items.find(c => c.id === v);
    if (!item || target.parentElement.inert) return;
    const menu = target.parentElement;
    menu.inert = true;
    const url = '/api/campaigns/' + encodeURIComponent(v);
    try {
      if (a === 'edit-campaign') {
        const c = await api(url);
        if (!dialog.open || !menu.isConnected) return;
        dialogBody(t('Редактировать кампанию'),campaignEditor(c));
        dialog.scrollTop = 0;
        dialog.querySelector('[name=title]').focus({preventScroll:true});
      } else {
        const c = await api(url + '/chats', {method:'POST',body:JSON.stringify({revision:item.revision,withHero:a === 'new-chat'})});
        if (dialog.open && menu.isConnected) {
          dialog.close();
          go('campaign/' + c.id + '/chat');
        } else if (state.page === 'archive') await route();
      }
    } catch (error) { dialogError(error.message); }
    finally { menu.inert = false; }
    return;
  }
  if (a === 'delete-confirm') {
    const item = state.items.find(campaign => campaign.id === v);
    if (!item) return;
    dialogBody(t('Удалить «') + item.title + ' · ' + t('Чат №') + item.chatNumber + '»?', '<p>' + t('Кампания, её герои и журнал будут удалены с этого устройства.') + '</p>' +
      '<p class="error" role="alert"></p><div class="actions end">' + btn('close', t('Отмена'), 'secondary') + btn('delete-campaign', t('Удалить кампанию'), 'danger-btn', '', v) + '</div>');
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


    showSettings(v);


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
    if (a === 'chat-last' || !total) main.querySelector('.chat-panel')?.scrollIntoView({block:'end'});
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


    if (!state.settings.configured && !((state.c.keepStart || state.c.openingText) && !state.c.previousHeroes.length)) {


      showSettings('models');


      return


    }


    await send('start');


    return


  }



  if (a === 'optimizeMemory') {


    if (!window.confirm(t('Сжать обычные записи и удалить старую атмосферу? Важные и ручные записи сохранятся.'))) return;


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


    dialogBody(t('Завершить кампанию?'), '<p class="small muted">' + t('Мир и журнал сохранятся в архиве. После завершения продолжить игру с преемником уже нельзя.') + '</p><div class="actions end">' + btn('close', t('Отмена'), 'secondary') + btn('end', t('Завершить'), 'danger-btn') + '</div>');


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


  if (['roll', 'regenerate', 'retry', 'cancelRisk', 'successor', 'end', 'summarize', 'editImpulseDraft'].includes(a)) {


    await send(a, {}, {scroll: state.view === 'chat'});


    return


  }
});
document.addEventListener('input', event => {


  const f = event.target.form;
  if (f?.id === 'settings-form') f.dataset.edited = '1';
  if (event.target.id === 'archive-search') {
    const term = event.target.value.trim().toLowerCase();
    let count = 0;
    for (const row of main.querySelectorAll('.archive-row')) {
      row.hidden = !row.textContent.toLowerCase().includes(term);
      if (!row.hidden) count++;
    }
    main.querySelector('#archive-empty').hidden = !!count;
  }


  if (f?.id === 'world-form' || f?.id === 'campaign-form') {
    const impulse = f.elements.system.value === 'impulse';
    f.querySelector('#difficulty-hint').textContent = t((impulse ? impulseHints : difficultyHints)[f.elements.difficulty.value]);
    if (f.id === 'campaign-form') {
      f.elements.start.required = !!f.elements.keepStart?.checked;
      if (event.target.name === 'opening') f.elements.fixed.checked = true;
      f.dataset.edited = '1';
      return;
    }
    f.elements.start.required = f.elements.keepStart.checked;
    f.elements.start.closest('label').querySelector('.optional').hidden = f.elements.keepStart.checked;
    localSet('world-draft', Object.fromEntries(new FormData(f)));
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


    if (f.id === 'developer-unlock') {
      await api('/api/developer/unlock',{method:'POST',body:JSON.stringify({key:val('developerKey')})});
      dialog.close();
      await route();
      return;
    }
    if (f.id === 'settings-form') {


      const payload = {

        ...modelValues(f),

        theme: val('theme'),
        language: val('language'),
        recentPlayer: Number(val('recentPlayer')),
        recentSystem: Number(val('recentSystem')),

        contextBudget: Number(val('contextBudget')),

        quotaFloor: Number(val('quotaFloor'))

      };


      if (val('apiKey')) payload.apiKey = val('apiKey');


      const languageChanged = payload.language !== state.settings.language;
      state.settings = await api('/api/settings', {method: 'PATCH', body: JSON.stringify(payload)});
      if (languageChanged && state.c) {
        const id = state.c.id;
        const fresh = await api('/api/campaigns/' + encodeURIComponent(id));
        if (state.c?.id === id && state.c.rev <= fresh.rev) state.c = fresh;
      }


      dialog.close();


      render();


      notify(t('Настройки сохранены.'));


      return


    }



    if (f.id === 'campaign-form') {
      const payload = {...Object.fromEntries(data), type:'editCampaign', revision:Number(f.dataset.revision),
        requestId:crypto.randomUUID(), keepStart:data.has('keepStart'), fixed:data.has('fixed')};
      await api('/api/campaigns/' + encodeURIComponent(f.dataset.id) + '/commands',{method:'POST',body:JSON.stringify(payload)});
      dialog.close();
      await route();
      notify(t('Настройки сохранены.'));
      return;
    }
    if (f.id === 'world-form') {


      const c = await api('/api/campaigns', {method: 'POST', body: JSON.stringify(Object.fromEntries(data))});


      localSet('world-draft', null);


      go('campaign/' + encodeURIComponent(c.id) + '/chat');


      return


    }



    if (f.id === 'savings-form') {
      if (await send('editSavings', {savings:readSavings(val('savings'))}, {renderBusy:false,modal:true,scroll:false})) dialog.close();
      return;
    }
    if (f.id === 'impulse-bio') {
      await send('profile', {draft:{...Object.fromEntries(data),savings:readSavings(val('savings'))}});
      return;
    }
    if (f.id === 'impulse-start') {
      const bio = document.querySelector('#impulse-bio');
      if (!bio.reportValidity()) return;
      const draft = Object.fromEntries(new FormData(bio));
      draft.savings = readSavings(draft.savings);
      try { draft.stats = readStats(val('stats'),state.c.draft.stats); }
      catch (error) { f.querySelector('.error').textContent = error.message; return; }
      draft.maxHp = Number(val('maxHp'));
      await send('start', {draft});
      return;
    }
    if (f.id === 'impulse-stats') {
      const stats = readStats(val('stats'),state.c.hero.stats);
      if (await send('editStats', {stats,statNotes:val('statNotes')}, {renderBusy:false,modal:true,scroll:false})) dialog.close();
      return;
    }
    if (f.id === 'wizard-form') {


      const step = Number(f.dataset.step), patch = {};


      if (step === 0) patch.name = val('name');


      if (step === 1) {


        patch.origin = val('origin');


        patch.specialty = val('specialty')


      }


      if (step === 2) {


        patch.power = val('power');
        const names = data.getAll('skillName'), dice = data.getAll('skillDie');


        patch.skills = names.map((n, i) => ({name: String(n).trim(), die: Number(dice[i])})).filter(s => s.name);


        if (patch.skills.reduce((sum, s) => sum + (s.die - 6) / 2, 0) !== skillBudget(patch.power)) throw new Error(t('Распределите все очки навыков (') + skillBudget(patch.power) + ').')


      }


      if (step === 3) {


        patch.savings = readSavings(val('savings'));
        patch.appearance = val('appearance');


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


        notify(t('Запись сохранена.'))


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
dialog.addEventListener('change', async event => {
  if (event.target.id !== 'restore-backup') return;
  const input = event.target, file = input.files[0];
  if (!file) return;
  const status = dialog.querySelector('#restore-status');
  input.disabled = true;
  try {
    const result = await api('/api/backup', {method:'POST', body:await file.text()});
    status.textContent = t('Добавлено кампаний') + ': ' + result.added + '. ' + t('Пропущено копий') + ': ' + result.skipped;
    if (state.page === 'archive') { state.items = await api('/api/campaigns'); render(); }
  } catch (error) { status.textContent = error.message; }
  finally { input.disabled = false; input.value = ''; }
});
dialog.addEventListener('change', event => {
  if (event.target.name === 'theme') {
    applyTheme(event.target.value);
    dialog.querySelector('#settings-appearance summary small').textContent = event.target.selectedOptions[0].textContent;
  }
});
dialog.addEventListener('close', () => applyTheme(state.settings?.theme || 'field'));
window.addEventListener('hashchange', route); void route();
const updatedVersion = sessionStorage.getItem('sektor.updated');
if (updatedVersion) {
  sessionStorage.removeItem('sektor.updated');
  notify(t('Приложение обновлено до версии ') + updatedVersion + '.');
}
