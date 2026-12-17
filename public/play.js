import {impulseSheet} from './impulse.js';
import {errorText, t} from './i18n.js';
import {savingsCard} from './character.js';
import {powers, difficulties} from './campaign-options.js';
import {encounterStrip, survivalCard} from './encounter.js';
import {recoveryInfo, e, icon, btn, submit, heading, stages, facts, sheetAppearance, localGet} from './ui.js';
import {renderMarkdown} from './markdown.js';

const tag = (text, cls = '') => '<span class="tag ' + cls + '">' + e(text) + '</span>';
function rolls(roll) {



  return '<div class="dice" aria-label="' + t('Результаты броска') + '">'


    + (roll?.dice || []).map(d => '<div class="die-wrap" title="' + e(d.label) + '"><span class="die ' + (d.value === roll.best ? 'best' : '') + '">' + e(d.value) + '</span><small>' + e(d.label) + ' · d' + e(d.sides) + '</small></div>').join('')


    + '</div>'
}
function entry(m, c) {



  let name = m.role === 'player' ? ([c.hero, ...(c.previousHeroes || [])].find(h => h?.id === m.heroId)?.name || t('Игрок')) : m.role === 'gm' ? t('Ведущий') : t('Журнал');



  return '<article class="message ' + e(m.role) + '" id="turn-' + e(m.id) + '"><div class="speaker">' + (m.role === 'gm' ? icon('gm') : m.roll ? icon('dice') : '') + e(name) + '</div><div class="paragraph md">' + renderMarkdown(m.text) + '</div>' + (m.changes?.length ? '<p class="small muted">' + e(m.changes.join(' · ')) + '</p>' : '') + (m.roll ? rolls(m.roll) : '') + recoveryInfo(m.recovery) + '</article>'
}
function riskControls(p) {



  const r = p.risk || {};



  return '<div class="replybox risk"><div class="speaker">' + icon('dice') + t('Ставка') + '</div><div class="paragraph md">'
    + renderMarkdown(r.stakes)



    + '</div><div class="tag-list gutter-top">'



    + (r.pool || []).map(d => tag(d.label + ' · d' + d.sides)).join('')



    + (r.lethal ? tag(t('Ставка — жизнь'), 'danger') : '')



    + '</div><div class="actions">'



    + btn('cancelRisk', t('Изменить план'), 'secondary', 'edit')



    + btn('roll', t('Бросить кости'), 'primary', 'dice')



    + '</div></div>'
}
function chatControls(c, state) {



  let p = c.pending;



  if (state.busy) return '<div class="replybox"><div class="waiting"><i class="spinner"></i>' + e(state.busyLabel || t('Сохраняем ход…')) + '</div></div>';




  if (c.status === 'dead') return '<div class="replybox"><h3>' + t('Герой погиб') + '</h3><div class="actions">' + btn('end-confirm', t('Завершить кампанию'), 'secondary') + btn('successor', t('Создать преемника'), 'primary', 'plus') + '</div></div>';




  if (c.status === 'ended') return '<div class="replybox"><h3>' + t('Кампания завершена') + '</h3></div>';




  if (p?.stage === 'risk') return riskControls(p);




  if (p?.stage === 'defense') return '<div class="replybox"><div class="speaker">' + icon('shield')



    + t('Защита') + '</div><h3>' + t('Принять удар или сломать предмет?') + '</h3><p class="small muted">' + t('Сломанный предмет превратит попадание в кратковременную помеху.') + '</p><div class="guard-actions gutter-top">'



    + (c.hero?.gear || []).filter(i => i.protect && !i.broken).map(i => btn('defend', t('Сломать — ') + i.name, 'secondary', 'shield', i.name)).join('')



    + btn('defend', t('Принять последствие'), 'secondary', 'arrow')



    + '</div></div>';




  if (p) return '<div class="replybox"><h3>' + t('Ответ не завершён') + '</h3><p class="small paragraph muted">'



    + e(errorText(p.error) || t('Обновите страницу или повторите запрос.'))



    + '</p><div class="actions">'



    + (p.error ? '' : btn('refresh', t('Обновить'), 'secondary'))



    + btn('retry', t('Повторить запрос'), 'primary', 'arrow')



    + '</div></div>';




  return '<form class="replybox" id="act-form"><label class="field"><span>' + t('Ваше действие') + '</span><textarea name="text" maxlength="3500" rows="2" required placeholder="' + t('Что делает персонаж?') + '">' + e(localGet('action.' + c.id, '')) + '</textarea></label><div class="actions">' + (c.debugFixture && state.settings?.developer ? btn('developer-fill',t('Вставить тестовый текст'),'text-btn') : '') + submit(t('Отправить'), 'send') + '</div></form>';
}
export const chatPageSize = 45;

export function chatPage(total, start) {
  const latest = Math.max(0, total - chatPageSize);
  const first = start === null ? latest : Math.max(0, Math.min(start, total - 1));
  return {first, end: Math.min(first + chatPageSize, total), total};
}

export function chatNavigation({first, end, total}) {
  return '<nav class="chat-nav" aria-label="' + t('Навигация по переписке') + '"><span class="chat-range">' +
    (total ? (first + 1) + '–' + end + t(' из ') + total : t('Нет сообщений')) + '</span>' +
    btn('chat-first', t('В начало'), 'chat-jump', 'up') + btn('chat-last', t('В конец'), 'chat-jump', 'down') + '</nav>';
}

export function chat(c, state, {first, end, total}) {



  const visible = c.messages.slice(first, end);



  return '<div class="chat-panel"><header class="chat-head"><div class="side-title">' + icon('chat') + '<h2>' + t('Игровой чат') + '</h2></div><span class="status-chip">'



    + e(t(stages[c.status]))



    + '</span></header><div class="chat-body">'



    + (first > 0 ? btn('older', t('Предыдущие сообщения'), 'history-page', 'up') : '')



    + visible.map(m => entry(m, c)).join('')
    + (end < total ? btn('newer', t('Следующие сообщения'), 'history-page', 'down') : '')



    + '</div>'



    + (end === total ? currentTurn() : '') + '</div>';

  function currentTurn() {
    return (c.advancement && c.status === 'active' ? '<div class="replybox"><div class="spread"><h3>' + t('Доступно повышение навыка') + '</h3>' + btn('view', t('В чарник'), 'text-btn', 'arrow', 'sheet') + '</div></div>' : '')



    + (!state.busy && (c.canRegenerate || c.canUndoAction) ? '<div class="turn-tools">' +
      (c.canRegenerate ? btn('regenerate', t('Перегенерировать ответ'), 'text-btn') : '') +
      (c.canUndoAction ? btn('undoAction', t('Отменить моё действие'), 'text-btn') : '') + '</div>' : '')
    + encounterStrip(c)
    + chatControls(c, state);
  }
}
function listSkills(skills) {



  return '<ul class="skill-list">' + (skills || []).map(s => '<li><span>' + e(s.name) + '</span><span class="die-code">d' + e(s.die) + '</span></li>').join('') + '</ul>'
}
function card(title, body, wide = false) {



  return '<section class="sheet-card ' + (wide ? 'wide' : '') + '"><h3>' + e(title) + '</h3>' + body + '</section>'
}
function advancement(c) {



  const a = c.advancement;



  if (!a || c.status !== 'active') return '';



  return '<section class="sheet-card wide"><div class="speaker">' + icon('layers') + t('Развитие') + '</div><h3>' + t('Задание «') + e(a.task)



    + t('» завершено') + '</h3><p class="small muted">' + t('Начислено ')



    + e(a.credits)



    + t(' кр. Выберите одно повышение навыка.') + '</p><div class="stack gutter-top">'



    + a.options.map(o => '<div class="spread"><div><strong>' + e(o.name) + '</strong><p class="small muted">' + e(o.reason) + '</p></div>' + btn('advance', t('Выбрать'), 'secondary', 'plus', o.name) + '</div>').join('')



    + '</div></section>'
}
function healthCard(c) {
  const rows = [];
  for (const [kind, labels] of [['injury', c.hero.injuries], ['condition', c.hero.conditions]]) {
    for (const label of labels || []) rows.push('<li><span><small class="muted">' +
      (kind === 'injury' ? t('Травма') : t('Состояние')) + '</small><br>' + e(label) + '</span></li>');
  }
  return card(t('Травмы и состояния'), (c.hero.dead ? '<p>' + t('Герой погиб.') + '</p>' : '') +
    (rows.length ? '<ul class="skill-list">' + rows.join('') + '</ul>' : '<p class="card-text">' + t('Записей нет') + '</p>'));
}

export function sheet(c) {
  if (c.system === 'impulse' && c.hero) return impulseSheet(c);



  const h = c.hero;



  if (!h) return '<div class="panel">' + heading('sheet', t('Чарник')) + '<p class="empty">' + t('Герой ещё не создан.') + '</p></div>';



  return '<div class="sheet-grid"><section class="sheet-card wide"><div class="speaker">' + icon('sheet') + t('Лист персонажа') + '</div><h2 class="sheet-name">' + e(h.name)



    + '</h2><p class="muted gutter-top">'



    + e(h.specialty)



    + ' · '



    + e(h.origin)



    + '</p>' + sheetAppearance(h.appearance) + '</section>'



    + savingsCard(c) + advancement(c)



    + card(t('Навыки'), listSkills(h.skills))



    + healthCard(c)
    + survivalCard(c)



    + card(t('Снаряжение'), '<ul class="skill-list">' + h.gear.map(g => '<li><span>' + e(g.name) + '</span>' + tag(g.broken ? t('Сломан') : g.protect ? t('Защита') : t('Исправен'), g.broken ? 'danger' : 'muted') + '</li>').join('') + '</ul>' + (!h.gear.length ? '<p class="card-text">' + t('Нет предметов.') + '</p>' : ''))



    + card(t(h.traits?.length ? 'Черты и ресурсы' : 'Средства'), '<div class="tag-list">' + (h.traits || []).map(t => tag(t)).join('') + '</div>' + facts({[t('Средства')]: String(h.credits) + t(' кр.')}))



    + '</div>'
}
export function gameSide(c) {



  const hero = c.hero;



  return '<aside class="sidebar game-side"><div class="side-title">' + icon('compass') + '<h3>' + t('Текущая цель') + '</h3></div><p class="paragraph">' + e(c.goal)



    + '</p><hr class="side-rule">'



    + facts({[t('Персонаж')]: hero?.name || '—', [t('Локация')]: c.map?.name || '—', [t('Сложность')]: t(difficulties[c.difficulty || 'hard']),
      ...((c.system !== 'impulse' || c.power) && {[t('Мастерство персонажа')]: t(powers[c.power || 'novice'].name)})})



    + (hero ? btn('view', t('Открыть чарник'), 'text-btn', 'sheet', 'sheet') : '')



    + '</aside>'
}
export function mapPanel(c) {



  const m = c.map;



  const list = m?.sectors || [];



  const place = [m?.city, m?.district, m?.street, m?.building, m?.address].filter(Boolean).join(' · ');



  return '<section class="panel">' + heading('map', m?.name || t('Карта локации'))



    + (place ? '<div class="map-context"><span class="technical">' + t('Где мы') + '</span><strong>' + e(place) + '</strong></div>' : '')



    + (list.length ? '<canvas class="map-canvas" id="mapCanvas" aria-hidden="true"></canvas><p class="chart-legend">' + t('Числа — сектора, линии — проходы.') + '</p>' + list.map((s, i) => '<article class="sector"><span class="technical">' + t('Сектор ') + String(i + 1).padStart(2, '0') + '</span><h3>' + e(s.name) + '</h3><p class="paragraph small muted">' + e(s.description) + '</p>' + (s.links?.length ? '<p class="small muted">' + t('Проходы: ') + s.links.map(id => e(list.find(z => z.id === id)?.name)).filter(Boolean).join(', ') + '.</p>' : '') + '</article>').join('') : '<p class="empty">' + t('Видимые сектора появятся, когда герой осмотрит локацию.') + '</p>')



    + '</section>'
}
export function drawMap(canvas, sectors) {



  if (!canvas || !sectors.length) return;



  const ctx = canvas.getContext('2d');



  if (!ctx) return;



  const w = canvas.clientWidth, dpr = Math.min(window.devicePixelRatio || 1, 2);
  const expanded = sectors.length > 6 || sectors.some(s => !Number.isFinite(s.x) || !Number.isFinite(s.y));
  const columns = Math.max(1, Math.min(Math.ceil(Math.sqrt(sectors.length)), Math.floor(w / 58)));
  const rows = Math.ceil(sectors.length / columns);
  canvas.style.minHeight = expanded ? (rows * 50 + 16) + 'px' : '';
  const h = canvas.clientHeight;



  if (w < 1 || h < 1) return;



  canvas.width = w * dpr;



  canvas.height = h * dpr;



  ctx.scale(dpr, dpr);



  const styles = getComputedStyle(canvas);
  const color = token => styles.getPropertyValue('--' + token).trim();
  ctx.fillStyle = color('bg');



  ctx.fillRect(0, 0, w, h);



  ctx.lineWidth = 1;



  ctx.strokeStyle = color('rule');



  for (let x = 12; x < w; x += 23) {



    ctx.beginPath();



    ctx.moveTo(x, 0);



    ctx.lineTo(x, h);



    ctx.stroke()



  }



  for (let y = 12; y < h; y += 23) {



    ctx.beginPath();



    ctx.moveTo(0, y);



    ctx.lineTo(w, y);



    ctx.stroke()



  }




  const pts = new Map(sectors.map((s, i) => {



    const row = Math.floor(i / columns);
    const col = row % 2 ? columns - 1 - i % columns : i % columns;
    let x = expanded ? (col + .5) / columns : s.x / 100;
    let y = expanded ? (row + .5) / rows : s.y / 100;



    if (sectors.length === 1) {



      x = .5;



      y = .5



    }



    return [s.id, {x: 27 + Math.max(0, Math.min(1, x)) * (w - 54), y: 27 + Math.max(0, Math.min(1, y)) * (h - 54)}]



  }));




  ctx.strokeStyle = color('soft');



  ctx.lineWidth = 2;



  for (const s of sectors) for (const id of s.links) {



    if (s.id >= id || !pts.has(id)) continue;



    const a = pts.get(s.id), b = pts.get(id);



    ctx.beginPath();



    ctx.moveTo(a.x, a.y);



    ctx.lineTo(b.x, b.y);



    ctx.stroke()



  }




  sectors.forEach((s, i) => {



    const {x, y} = pts.get(s.id);



    const current = s.current === true;



    ctx.fillStyle = current ? color('accent') : color('panel2');



    ctx.strokeStyle = current ? color('secondary-accent') : color('accent');



    ctx.lineWidth = 1.6;



    ctx.beginPath();



    ctx.moveTo(x - 17, y - 12);



    ctx.lineTo(x + 11, y - 12);



    ctx.lineTo(x + 17, y - 6);



    ctx.lineTo(x + 17, y + 12);



    ctx.lineTo(x - 17, y + 12);



    ctx.closePath();



    ctx.fill();



    ctx.stroke();



    ctx.fillStyle = current ? color('on-accent') : color('ink');



    ctx.font = 'bold 13px monospace';



    ctx.textAlign = 'center';



    ctx.textBaseline = 'middle';



    ctx.fillText(String(i + 1).padStart(2, '0'), x, y + 1)



    if (current) {



      ctx.beginPath();


      ctx.arc(x, y - 20, 5, 0, Math.PI * 2);


      ctx.fillStyle = color('secondary-accent');


      ctx.fill();



      ctx.font = 'bold 10px monospace';


      ctx.fillStyle = color('secondary-accent');


      ctx.fillText(t('ВЫ ЗДЕСЬ'), x, y + 29);



    }



  });
}
function records(c, kind) {



  const rows = kind === 'lore' ? c.lore : c.memories;



  const optimize = kind === 'memory' && !c.pending ? btn('optimizeMemory', t('Оптимизировать'), 'text-btn', 'pulse') : '';



  const importance = {critical: t('Критично'), important: t('Важно'), useful: t('Полезно'), ephemeral: t('Эпизод')};



  return '<section class="sheet-card wide"><div class="spread"><h3>' + (kind === 'lore' ? t('Факты мира') : t('События и улики')) + '</h3>'



    + '<div class="actions compact">'


    + optimize


    + (!c.pending ? btn('note-new', t('Добавить'), 'text-btn', 'plus', kind) : '')


    + '</div>'



    + '</div>'



    + ((rows || []).length ? rows.slice().reverse().map(n => {



      const author = kind === 'memory' ? [c.hero, ...(c.previousHeroes || [])].find(h => h?.id === n.heroId) : null;



      const index = c.messages.findIndex(m => m.id === n.turn);



      return '<article class="journal-entry"><div class="paragraph md">' + renderMarkdown(n.text) + '</div><div class="tag-list">'


        + tag(importance[n.importance] || t('Полезно'), n.importance === 'critical' ? '' : 'muted')


        + (n.retention === 'compress' ? tag(t('сжатие'), 'muted') : '')


        + (n.retention === 'drop' ? tag(t('к удалению'), 'muted') : '')


        + (n.tags || []).map(t => tag(t, 'muted')).join('')



        + '</div><div class="note-links">'



        + (index >= 0 ? btn('source', t('Запись ') + (index + 1), 'text-btn', 'file', n.turn) : '')



        + (author ? '<span class="source">' + e(author.name) + '</span>' : '')



        + (n.manual ? '<span class="source">' + t('Правка игрока') + '</span>' : '')



        + ((kind === 'lore' || n.heroId === c.hero?.id) && !c.pending ? btn('note-edit', t('Изменить'), 'text-btn', 'pencil', kind + '/' + n.id) : '')



        + '</div></article>'



    }).join('') : '<p class="muted small">' + t('Записей пока нет.') + '</p>')



    + '</section>'
}
const num = n => Number(n || 0).toLocaleString(document.documentElement.lang);
function usage(c) {



  const u = c.usage || {};



  const last = (u.history || []).findLast(r => r.role === 'gm') || {};



  const fmt = s => num(s?.prompt) + ' / ' + num(s?.completion);



  const selection = last.context || last.selection || {};



  const selected = last.selectedNoteIds || selection.notes || selection.noteIds || last.noteIds || [];



  const ids = Array.isArray(selected) ? selected.map(n => typeof n === 'object' ? n.id : n) : [];



  return '<details class="sheet-card wide"><summary>' + t('Расход токенов') + '</summary><div class="gutter-top">'



    + facts({



      [t('Оценка входа последнего хода')]: Number.isFinite(last.estimatedInput) ? num(last.estimatedInput) : t('Нет данных'),



      [t('Вход / ответ · ведущий')]: fmt(u.gm),



      [t('Вход / ответ · память')]: fmt(u.memory),



      [t('Вызовы ведущего / памяти')]: num(u.gm?.calls) + ' / ' + num(u.memory?.calls),



      [t('Остаток квоты')]: u.quotaRemaining == null ? t('Нет данных') : num(u.quotaRemaining)



    })



    + (ids.length ? '<p class="small muted gutter-top">' + t('Записи в последнем запросе') + '</p>' + ids.map(id => '<p class="small">' + e([...c.lore, ...c.memories].find(n => n.id === id)?.text || id) + '</p>').join('') : '')



    + '</div></details>'
}
export function journal(c) {



  return '<div class="sheet-grid">'



    + card(t('Мир и цель'), '<div class="background-facts"><p class="paragraph">' + e(c.world) + '</p><div><span class="technical">' + t('Общая цель') + '</span><p class="paragraph">' + e(c.goal) + '</p></div>' + (c.tone ? '<div><span class="technical">' + t('Тон и границы') + '</span><p class="paragraph">' + e(c.tone) + '</p></div>' : '') + '</div>', true)



    + records(c, 'lore')



    + records(c, 'memory')



    + card(t('Сводка памяти'), '<p class="small paragraph muted">' + e(c.summary || t('Сводки пока нет.')) + '</p>' + (c.summaryError ? '<p class="small muted gutter-top">' + e(errorText(c.summaryError)) + '</p>' : '') + (!c.pending && c.status === 'active' ? btn('summarize', t('Обновить сводку'), 'text-btn', 'book') : ''), true)



    + usage(c)



    + card(t('Экспорт кампании'), '<p class="small muted">' + t('Полная копия включает скрытые сведения ведущего.') + '</p><a download class="secondary gutter-top" href="/api/campaigns/' + encodeURIComponent(c.id) + '/export">' + icon('download') + t('Скачать JSON') + '</a>', true)



    + '</div>'
}
