import {t} from './i18n.js';
import {api,btn,e,icon} from './ui.js';
import {isRpLab,recommendations} from './model-policy.js';

const roles = {
  gmModel:['Ведущий','Диалоги и сюжет'],
  memoryModel:['Память','Короткие сводки'],
  universalModel:['Универсальная модель','Отыгрыш и сводки']
};
const labels = {up:'Работает',down:'Сбой',degraded:'Перебои',unknown:'Нет статуса',missing:'Нет в каталоге',
  error:'Ошибка запроса',provider_context:'Лимит контекста',provider_stopped:'Ответ остановлен',provider_request:'Запрос отклонён',
  success:'Есть ответ',provider_key:'Ошибка ключа',provider_model:'Нет доступа',provider_rate:'Лимит запросов',
  provider_quota:'Нет квоты',provider_network:'Ошибка сети',provider_unavailable:'Сбой сервиса',model_format:'Ошибка формата'};

export function shortlist(role,catalog) {
  const base = recommendations[role];
  const ids = new Set(catalog?.models.map(m=>m.id));
  const candidates = base.filter(id=>!catalog?.checkedAt || ids.has(id));
  const rank = id => ({up:0,unknown:1,degraded:2,down:3}[modelStatus(id,catalog).code] ?? 4);
  // Keep Hydrogen and DeepSeek visible even if their current route is down.
  const selected = candidates.slice(0,role==='universalModel'?2:1);
  const others = candidates.slice(selected.length).sort((a,b)=>rank(a)-rank(b));
  return [...selected,...others].slice(0,6).sort((a,b)=>rank(a)-rank(b));
}

export function modelStatus(id,catalog) {
  const row = catalog?.models.find(m=>m.id===id);
  let code = catalog?.failed ? 'unknown' : row?.status || (catalog?.checkedAt ? 'missing' : 'unknown');
  const observation = catalog?.observations?.[id];
  const result = observation && Date.now()-observation.at < 15*60000 ? observation : null;
  if (result && result.status !== 'success') code = Object.hasOwn(labels,result.status) ? result.status : 'error';
  if (code === 'unknown' && result?.status === 'success') code = 'success';
  const last = result ? t(labels[result.status] || 'Ошибка запроса') + ' · ' + (result.ms/1000).toFixed(1) + ' ' + t('сек.') : '';
  return {code,label:t(labels[code]),last,result};
}

function options(role,id,catalog) {
  const ids = shortlist(role,catalog);
  if (id && !isRpLab(id) && !ids.includes(id)) ids.push(id);
  return ids.map(value=>{
    const {label,result} = modelStatus(value,catalog);
    const elapsed = result ? ' · '+(result.ms/1000).toFixed(1)+' '+t('сек.') : '';
    return '<option value="'+e(value)+'"'+(id===value?' selected':'')+'>'+e(label+' · '+value.split('/').pop()+elapsed)+'</option>';
  }).join('') + '<option value="">'+t('Свой ID модели')+'</option>';
}

export function modelControls(s) {
  const mode = (value,label)=>'<label><input type="radio" name="mode" value="'+value+'"'+
    ((value==='one')===!!s.sameModel?' checked':'')+'><span>'+t(label)+'</span></label>';
  return '<div class="model-controls"><div class="model-modes">'+mode('split','По ролям')+mode('one','Одна модель')+'</div>'+
    '<div class="catalog-line"><small role="status"></small>'+btn('refresh-models',t('Обновить'),'text-btn','refresh')+'</div>'+
    Object.entries(roles).map(([role,[name,detail]])=>{
      const id = s[role] || s.gmModel;
      const hidden = (role==='universalModel')!==!!s.sameModel;
      return '<fieldset class="model-choice" data-role="'+role+'"'+(hidden?' hidden disabled':'')+'>'+
        '<label for="'+role+'">'+t(name)+'<small>'+t(detail)+'</small></label>'+
        '<select id="'+role+'">'+options(role,id)+'</select>'+
        '<input hidden disabled required maxlength="140" aria-label="'+t('Свой ID модели')+'" placeholder="provider/model">'+
        '<div class="model-detail"><div aria-live="polite"></div>'+btn('check-model',t('Проверить'),'text-btn','pulse')+'</div></fieldset>';
    }).join('')+'<p class="hint">'+t('Проверка расходует квоту на один короткий запрос.')+'</p></div>';
}

const time = stamp=>new Date(stamp).toLocaleTimeString(document.documentElement.lang,{hour:'2-digit',minute:'2-digit'});
const selected = box=>box.querySelector('select').value || box.querySelector('input').value.trim();
export function modelValues(form) {
  const sameModel = form.elements.mode.value==='one';
  const values = {sameModel};
  for (const box of form.querySelectorAll('.model-choice')) if (!box.disabled) values[box.dataset.role]=selected(box);
  return values;
}

export function connectModels(form) {
  const group = form.querySelector('#settings-models');
  const boxes = [...group.querySelectorAll('.model-choice')];
  const refresh = group.querySelector('[data-action=refresh-models]');
  const info = group.querySelector('.catalog-line small');
  let catalog;
  function show(box) {
    const id = selected(box);
    const {code,label,result,last} = modelStatus(id,catalog);
    const color = result && result.status !== 'success' ? 'down' : code;
    box.querySelector('.model-detail div').innerHTML = '<span data-health="'+color+'">'+label+'</span> · '+e(id.split('/')[0])+
      (result ? '<br>'+t('Последний запрос')+' · '+time(result.at)+' · '+e(last) : '');
  }
  function paint() {
    for (const box of boxes) {
      const select = box.querySelector('select');
      const id = select.value;
      select.innerHTML = options(box.dataset.role,id,catalog);
      select.value = id;
      show(box);
    }
  }
  async function load(force) {
    if (refresh.disabled) return;
    refresh.disabled = true;
    info.textContent = t('Загрузка каталога…');
    try { catalog = await api('/api/models'+(force?'?refresh=1':'')); }
    catch { catalog = {models:[],failed:true}; }
    refresh.disabled = false;
    info.textContent = catalog.failed ? t('Каталог недоступен') : 'Routmy · '+time(catalog.checkedAt);
    paint();
  }
  group.addEventListener('toggle',()=>{if(group.open) void load(false);});
  refresh.onclick = ()=>load(true);
  group.addEventListener('change',event=>{
    const el = event.target;
    if (el.name==='mode') {
      for (const box of boxes) box.disabled = box.hidden = (box.dataset.role==='universalModel') !== (el.value==='one');
    }
    if (el.tagName==='SELECT') {
      const box = el.closest('fieldset');
      const input = box.querySelector('input');
      input.hidden = input.disabled = !!el.value;
      if (!el.value) input.focus();
      show(box);
    }
  });
  for (const box of boxes) {
    show(box);
    box.querySelector('input').oninput=()=>show(box);
    const button = box.querySelector('button');
    button.onclick = async ()=>{
      const id = selected(box);
      if (!id) return box.querySelector('input').reportValidity();
      const error = form.querySelector('.error');
      if (form.elements.apiKey?.value) { error.textContent=t('Сначала сохраните новый ключ.'); return; }
      error.textContent='';
      button.disabled=true;
      button.textContent=t('Проверка…');
      const start = Date.now();
      try {
        const result = await api('/api/models/check',{method:'POST',body:JSON.stringify({model:id})});
        catalog ??= {models:[]};
        (catalog.observations ??= {})[id]=result;
        paint();
      } catch (err) {
        error.textContent=err.message;
        catalog ??= {models:[]};
        (catalog.observations ??= {})[id] = {at:Date.now(),ms:Date.now()-start,status:err.code || 'error'};
        paint();
      }
      finally { button.disabled=false; button.innerHTML=icon('pulse')+t('Проверить'); }
    };
  }
  if (group.open) void load(false);
}
