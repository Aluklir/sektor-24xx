import {t} from './i18n.js';
import {api,btn,e,icon} from './ui.js';

const roles = {
  gmModel:['Ведущий','Диалоги и сюжет',/sonnet|opus|argon|gemini.*pro|gpt-5(?!.*mini)|deepseek.*v[34]|kimi|mistral.*large/i],
  memoryModel:['Память','Короткие сводки',/flash|mini|haiku|lite|small|nano|deepseek.*chat/i],
  universalModel:['Универсальная модель','Отыгрыш и сводки',/sonnet|gemini.*(flash|pro|argon)|gpt-5|gpt-4\.1|deepseek.*v[34]|kimi/i]
};
const presets = {
  gmModel:['google/gemini-4-argon','anthropic/claude-sonnet-4.6','anthropic/claude-opus-4.6','google/gemini-3.1-pro-preview','openai/gpt-5.4','deepseek/deepseek-v3.2'],
  memoryModel:['google/gemini-3.8-flash','openai/gpt-5.4-mini','anthropic/claude-haiku-4.5','google/gemini-2.5-flash','openai/gpt-4.1-mini','google/gemini-2.5-flash-lite'],
  universalModel:['google/gemini-3.8-flash','anthropic/claude-sonnet-4.6','google/gemini-3.1-pro-preview','openai/gpt-5.4','google/gemini-4-argon','deepseek/deepseek-v3.2']
};
const labels = {up:'Работает',down:'Сбой',degraded:'Перебои',unknown:'Нет статуса',missing:'Нет в каталоге',
  success:'Есть ответ',provider_key:'Ошибка ключа',provider_model:'Нет доступа',provider_rate:'Лимит запросов',
  provider_quota:'Нет квоты',provider_network:'Ошибка сети',provider_unavailable:'Сбой сервиса',model_format:'Ошибка формата'};

export function shortlist(role,catalog) {
  const base = presets[role];
  if (!catalog?.checkedAt) return [...base];
  const rank = id => {
    const index = base.indexOf(id);
    return index >= 0 ? index : roles[role][2].test(id) ? 10 : 20;
  };
  const rows = catalog.models.filter(m=>!/(?:coder|codex|vision-only|search|guard|robotics|computer-use|deep-research)/i.test(m.id));
  const order = {up:0,degraded:1,down:2,unknown:3};
  const byHealth = (a,b)=>order[a.status]-order[b.status];
  rows.sort((a,b)=>Number(rank(a.id)===20)-Number(rank(b.id)===20) ||
    Number(a.status==='unknown')-Number(b.status==='unknown') ||
    rank(a.id)-rank(b.id) || byHealth(a,b) || b.id.localeCompare(a.id,'en',{numeric:true}));
  const chosen = [];
  for (const limit of [2,6]) for (const {id} of rows) {
    if (chosen.length === 6) break;
    if (!chosen.includes(id) && chosen.filter(i=>i.split('/')[0]===id.split('/')[0]).length < limit) chosen.push(id);
  }
  return chosen.sort((a,b)=>byHealth(rows.find(r=>r.id===a),rows.find(r=>r.id===b)));
}

function status(id,catalog) {
  const row = catalog?.models.find(m=>m.id===id);
  const code = catalog?.failed ? 'unknown' : row?.status || (catalog?.checkedAt ? 'missing' : 'unknown');
  const result = catalog?.observations?.[id];
  const last = result ? t(labels[result.status] || 'Ошибка запроса') + ' · ' + (result.ms/1000).toFixed(1) + ' ' + t('сек.') : '';
  return {code,label:t(labels[code]),last,result};
}

function options(role,id,catalog) {
  const ids = shortlist(role,catalog);
  if (id && !ids.includes(id)) ids.push(id);
  return ids.map(value=>{
    const {label,last} = status(value,catalog);
    return '<option value="'+e(value)+'"'+(id===value?' selected':'')+'>'+e(label+' · '+value.split('/').pop()+(last?' · '+last:''))+'</option>';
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
    const {code,label,result,last} = status(id,catalog);
    box.querySelector('.model-detail div').innerHTML = '<span data-health="'+code+'">'+label+'</span> · '+e(id.split('/')[0])+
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
  group.addEventListener('toggle',()=>{if(group.open && !catalog) void load(false);});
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
      try {
        const result = await api('/api/models/check',{method:'POST',body:JSON.stringify({model:id})});
        catalog ??= {models:[]};
        (catalog.observations ??= {})[id]=result;
        paint();
      } catch (err) { error.textContent=err.message; await load(false); }
      finally { button.disabled=false; button.innerHTML=icon('pulse')+t('Проверить'); }
    };
  }
  if (group.open) void load(false);
}
