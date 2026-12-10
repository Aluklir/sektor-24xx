import {powers, difficulties} from './campaign-options.js';
import {encounterStrip, survivalCard} from './encounter.js';
import {e, icon, btn, submit, heading, stages, facts, localGet} from './ui.js';
import {renderMarkdown} from './markdown.js';

const tag = (text, cls = '') => '<span class="tag ' + cls + '">' + e(text) + '</span>';
function rolls(roll) {



  return '<div class="dice" aria-label="Результаты броска">'


    + (roll?.dice || []).map(d => '<div class="die-wrap" title="' + e(d.label) + '"><span class="die ' + (d.value === roll.best ? 'best' : '') + '">' + e(d.value) + '</span><small>' + e(d.label) + ' · d' + e(d.sides) + '</small></div>').join('')


    + '</div>'
}
function entry(m, c) {



  let name = m.role === 'player' ? ([c.hero, ...(c.previousHeroes || [])].find(h => h?.id === m.heroId)?.name || 'Игрок') : m.role === 'gm' ? 'Ведущий' : 'Журнал';



  return '<article class="message ' + e(m.role) + '" id="turn-' + e(m.id) + '"><div class="speaker">' + (m.role === 'gm' ? icon('gm') : m.roll ? icon('dice') : '') + e(name) + '</div><div class="paragraph md">' + renderMarkdown(m.text) + '</div>' + (m.roll ? rolls(m.roll) : '') + '</article>'
}
function riskControls(p) {



  const r = p.risk || {};



  return '<div class="replybox risk"><div class="speaker">' + icon('dice') + 'Ставка</div><div class="paragraph md">'
    + renderMarkdown(r.stakes)



    + '</div><div class="tag-list gutter-top">'



    + (r.pool || []).map(d => tag(d.label + ' · d' + d.sides)).join('')



    + (r.lethal ? tag('Ставка — жизнь', 'danger') : '')



    + '</div><div class="actions">'



    + btn('cancelRisk', 'Изменить план', 'secondary', 'edit')



    + btn('roll', 'Бросить кости', 'primary', 'dice')



    + '</div></div>'
}
function chatControls(c, state) {



  let p = c.pending;



  if (state.busy) return '<div class="replybox"><div class="waiting"><i class="spinner"></i>' + e(state.busyLabel || 'Сохраняем ход…') + '</div></div>';




  if (c.status === 'dead') return '<div class="replybox"><h3>Герой погиб</h3><div class="actions">' + btn('end-confirm', 'Завершить кампанию', 'secondary') + btn('successor', 'Создать преемника', 'primary', 'plus') + '</div></div>';




  if (c.status === 'ended') return '<div class="replybox"><h3>Кампания завершена</h3></div>';




  if (p?.stage === 'risk') return riskControls(p);




  if (p?.stage === 'defense') return '<div class="replybox"><div class="speaker">' + icon('shield')



    + 'Защита</div><h3>Принять удар или сломать предмет?</h3><p class="small muted">Сломанный предмет превратит попадание в кратковременную помеху.</p><div class="guard-actions gutter-top">'



    + (c.hero?.gear || []).filter(i => i.protect && !i.broken).map(i => btn('defend', 'Сломать — ' + i.name, 'secondary', 'shield', i.name)).join('')



    + btn('defend', 'Принять последствие', 'secondary', 'arrow')



    + '</div></div>';




  if (p) return '<div class="replybox"><h3>Ответ не завершён</h3><p class="small paragraph muted">'



    + e(p.error || 'Обновите страницу или повторите запрос.')



    + '</p><div class="actions">'



    + btn('refresh', 'Обновить', 'secondary')



    + btn('retry', 'Повторить запрос', 'primary', 'arrow')



    + '</div></div>';




  return '<form class="replybox" id="act-form"><label class="field"><span>Ваше действие</span><textarea name="text" maxlength="3500" rows="2" required placeholder="Что делает персонаж?">' + e(localGet('action.' + c.id, '')) + '</textarea></label><div class="actions">' + submit('Отправить', 'send') + '</div></form>';
}
export const chatPageSize = 45;

export function chatPage(total, start) {
  const latest = Math.max(0, total - chatPageSize);
  const first = start === null ? latest : Math.max(0, Math.min(start, total - 1));
  return {first, end: Math.min(first + chatPageSize, total), total};
}

export function chatNavigation({first, end, total}) {
  return '<nav class="chat-nav" aria-label="Навигация по переписке"><span class="chat-range">' +
    (total ? (first + 1) + '–' + end + ' из ' + total : 'Нет сообщений') + '</span>' +
    btn('chat-first', 'В начало', 'chat-jump', 'up') + btn('chat-last', 'В конец', 'chat-jump', 'down') + '</nav>';
}

export function chat(c, state, {first, end, total}) {



  const visible = c.messages.slice(first, end);



  return '<div class="chat-panel"><header class="chat-head"><div class="side-title">' + icon('chat') + '<h2>Игровой чат</h2></div><span class="status-chip">'



    + e(stages[c.status])



    + '</span></header><div class="chat-body">'



    + (first > 0 ? btn('older', 'Предыдущие сообщения', 'history-page', 'up') : '')



    + visible.map(m => entry(m, c)).join('')
    + (end < total ? btn('newer', 'Следующие сообщения', 'history-page', 'down') : '')



    + '</div>'



    + (end === total ? currentTurn() : '') + '</div>';

  function currentTurn() {
    return (c.advancement && c.status === 'active' ? '<div class="replybox"><div class="spread"><h3>Доступно повышение навыка</h3>' + btn('view', 'В чарник', 'text-btn', 'arrow', 'sheet') + '</div></div>' : '')



    + (!state.busy && (c.canRegenerate || c.canUndoAction) ? '<div class="turn-tools">' +
      (c.canRegenerate ? btn('regenerate', 'Перегенерировать ответ', 'text-btn') : '') +
      (c.canUndoAction ? btn('undoAction', 'Отменить моё действие', 'text-btn') : '') + '</div>' : '')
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



  return '<section class="sheet-card wide"><div class="speaker">' + icon('layers') + 'Развитие</div><h3>Задание «' + e(a.task)



    + '» завершено</h3><p class="small muted">Начислено '



    + e(a.credits)



    + ' кр. Выберите одно повышение навыка.</p><div class="stack gutter-top">'



    + a.options.map(o => '<div class="spread"><div><strong>' + e(o.name) + '</strong><p class="small muted">' + e(o.reason) + '</p></div>' + btn('advance', 'Выбрать', 'secondary', 'plus', o.name) + '</div>').join('')



    + '</div></section>'
}
function healthCard(c) {
  const rows = [];
  for (const [kind, labels] of [['injury', c.hero.injuries], ['condition', c.hero.conditions]]) {
    for (const label of labels || []) rows.push('<li><span><small class="muted">' +
      (kind === 'injury' ? 'Травма' : 'Состояние') + '</small><br>' + e(label) + '</span></li>');
  }
  return card('Травмы и состояния', (c.hero.dead ? '<p>Герой погиб.</p>' : '') +
    (rows.length ? '<ul class="skill-list">' + rows.join('') + '</ul>' : '<p class="card-text">Записей нет</p>'));
}

export function sheet(c) {



  const h = c.hero;



  if (!h) return '<div class="panel">' + heading('sheet', 'Чарник') + '<p class="empty">Герой ещё не создан.</p></div>';



  return '<div class="sheet-grid"><section class="sheet-card wide"><div class="speaker">' + icon('sheet') + 'Лист персонажа</div><h2 class="sheet-name">' + e(h.name)



    + '</h2><p class="muted gutter-top">'



    + e(h.specialty)



    + ' · '



    + e(h.origin)



    + '</p></section>'



    + advancement(c)



    + card('Навыки', listSkills(h.skills))



    + healthCard(c)
    + survivalCard(c)



    + card('Снаряжение', '<ul class="skill-list">' + h.gear.map(g => '<li><span>' + e(g.name) + '</span>' + tag(g.broken ? 'Сломан' : g.protect ? 'Защита' : 'Исправен', g.broken ? 'danger' : 'muted') + '</li>').join('') + '</ul>' + (!h.gear.length ? '<p class="card-text">Нет предметов.</p>' : ''))



    + card('Черты и ресурсы', '<div class="tag-list">' + (h.traits || []).map(t => tag(t)).join('') + '</div>' + facts({'Средства': String(h.credits) + ' кр.'}))



    + '</div>'
}
export function gameSide(c) {



  const hero = c.hero;



  return '<aside class="sidebar game-side"><div class="side-title">' + icon('compass') + '<h3>Текущая цель</h3></div><p class="paragraph">' + e(c.goal)



    + '</p><hr class="side-rule">'



    + facts({'Персонаж': hero?.name || '—', 'Локация': c.map?.name || '—', 'Сложность': difficulties[c.difficulty || 'hard'], 'Старт': powers[c.power || 'novice'].name})



    + (hero ? btn('view', 'Открыть чарник', 'text-btn', 'sheet', 'sheet') : '')



    + '</aside>'
}
export function mapPanel(c) {



  const m = c.map;



  const list = m?.sectors || [];



  const place = [m?.city, m?.district, m?.street, m?.building, m?.address].filter(Boolean).join(' · ');



  return '<section class="panel">' + heading('map', m?.name || 'Карта локации')



    + (place ? '<div class="map-context"><span class="technical">Где мы</span><strong>' + e(place) + '</strong></div>' : '')



    + (list.length ? '<canvas class="map-canvas" id="mapCanvas" aria-hidden="true"></canvas><p class="chart-legend">Числа — сектора, линии — проходы.</p>' + list.map((s, i) => '<article class="sector"><span class="technical">Сектор ' + String(i + 1).padStart(2, '0') + '</span><h3>' + e(s.name) + '</h3><p class="paragraph small muted">' + e(s.description) + '</p>' + (s.links?.length ? '<p class="small muted">Проходы: ' + s.links.map(id => e(list.find(z => z.id === id)?.name)).filter(Boolean).join(', ') + '.</p>' : '') + '</article>').join('') : '<p class="empty">Видимые сектора появятся, когда герой осмотрит локацию.</p>')



    + '</section>'
}
export function drawMap(canvas, sectors) {



  if (!canvas || !sectors.length) return;



  const ctx = canvas.getContext('2d');



  if (!ctx) return;



  const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);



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



    const a = 2 * Math.PI * i / sectors.length - Math.PI / 2;



    let x = Number.isFinite(s.x) ? s.x / 100 : .5 + .4 * Math.cos(a);



    let y = Number.isFinite(s.y) ? s.y / 100 : .5 + .4 * Math.sin(a);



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


      ctx.fillText('ВЫ ЗДЕСЬ', x, y + 29);



    }



  });
}
function records(c, kind) {



  const rows = kind === 'lore' ? c.lore : c.memories;



  const optimize = kind === 'memory' && !c.pending ? btn('optimizeMemory', 'Оптимизировать', 'text-btn', 'pulse') : '';



  const importance = {critical: 'Критично', important: 'Важно', useful: 'Полезно', ephemeral: 'Эпизод'};



  return '<section class="sheet-card wide"><div class="spread"><h3>' + (kind === 'lore' ? 'Факты мира' : 'События и улики') + '</h3>'



    + '<div class="actions compact">'


    + optimize


    + (!c.pending ? btn('note-new', 'Добавить', 'text-btn', 'plus', kind) : '')


    + '</div>'



    + '</div>'



    + ((rows || []).length ? rows.slice().reverse().map(n => {



      const author = kind === 'memory' ? [c.hero, ...(c.previousHeroes || [])].find(h => h?.id === n.heroId) : null;



      const index = c.messages.findIndex(m => m.id === n.turn);



      return '<article class="journal-entry"><div class="paragraph md">' + renderMarkdown(n.text) + '</div><div class="tag-list">'


        + tag(importance[n.importance] || 'Полезно', n.importance === 'critical' ? '' : 'muted')


        + (n.retention === 'compress' ? tag('сжатие', 'muted') : '')


        + (n.retention === 'drop' ? tag('к удалению', 'muted') : '')


        + (n.tags || []).map(t => tag(t, 'muted')).join('')



        + '</div><div class="note-links">'



        + (index >= 0 ? btn('source', 'Запись ' + (index + 1), 'text-btn', 'file', n.turn) : '')



        + (author ? '<span class="source">' + e(author.name) + '</span>' : '')



        + (n.manual ? '<span class="source">Правка игрока</span>' : '')



        + ((kind === 'lore' || n.heroId === c.hero?.id) && !c.pending ? btn('note-edit', 'Изменить', 'text-btn', 'pencil', kind + '/' + n.id) : '')



        + '</div></article>'



    }).join('') : '<p class="muted small">' + 'Записей пока нет.' + '</p>')



    + '</section>'
}
const num = n => Number(n || 0).toLocaleString('ru-RU');
function usage(c) {



  const u = c.usage || {};



  const last = (u.history || []).findLast(r => r.role === 'gm') || {};



  const fmt = s => num(s?.prompt) + ' / ' + num(s?.completion);



  const selection = last.context || last.selection || {};



  const selected = last.selectedNoteIds || selection.notes || selection.noteIds || last.noteIds || [];



  const ids = Array.isArray(selected) ? selected.map(n => typeof n === 'object' ? n.id : n) : [];



  return '<details class="sheet-card wide"><summary>Расход токенов</summary><div class="gutter-top">'



    + facts({



      'Оценка входа последнего хода': Number.isFinite(last.estimatedInput) ? num(last.estimatedInput) : 'Нет данных',



      'Вход / ответ · ведущий': fmt(u.gm),



      'Вход / ответ · память': fmt(u.memory),



      'Вызовы ведущего / памяти': num(u.gm?.calls) + ' / ' + num(u.memory?.calls),



      'Остаток квоты': u.quotaRemaining == null ? 'Нет данных' : num(u.quotaRemaining)



    })



    + (ids.length ? '<p class="small muted gutter-top">Записи в последнем запросе</p>' + ids.map(id => '<p class="small">' + e([...c.lore, ...c.memories].find(n => n.id === id)?.text || id) + '</p>').join('') : '')



    + '</div></details>'
}
export function journal(c) {



  return '<div class="sheet-grid">'



    + card('Мир и цель', '<div class="background-facts"><p class="paragraph">' + e(c.world) + '</p><div><span class="technical">Общая цель</span><p class="paragraph">' + e(c.goal) + '</p></div>' + (c.tone ? '<div><span class="technical">Тон и границы</span><p class="paragraph">' + e(c.tone) + '</p></div>' : '') + '</div>', true)



    + records(c, 'lore')



    + records(c, 'memory')



    + card('Сводка памяти', '<p class="small paragraph muted">' + e(c.summary || 'Сводки пока нет.') + '</p>' + (c.summaryError ? '<p class="small muted gutter-top">' + e(c.summaryError) + '</p>' : '') + (!c.pending && c.status === 'active' ? btn('summarize', 'Обновить сводку', 'text-btn', 'book') : ''), true)



    + usage(c)



    + card('Экспорт кампании', '<p class="small muted">Полная копия включает скрытые сведения ведущего.</p><a download class="secondary gutter-top" href="/api/campaigns/' + encodeURIComponent(c.id) + '/export">' + icon('download') + 'Скачать JSON</a>', true)



    + '</div>'
}
