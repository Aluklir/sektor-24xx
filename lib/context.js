import {recoveryPrompt, fitCore, excerpt} from './recovery.js';
import {IMPULSE_PROMPT} from './impulse-prompt.js';
import { GM_INSTRUCTIONS, MEMORY_INSTRUCTIONS, sharedRules, localizedPrompt } from './prompts.js';
import { defaultBehavior } from '../public/behavior.js';

// A conservative local estimate for Latin/Cyrillic text. Real token counts come from rout.my.
export function estimateTokens(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return Math.ceil(Buffer.byteLength(text || '', 'utf8') / 2.8);
}

const stopWords = new Set('этот этом быть была было меня тебя если когда есть какой свои этот того куда теперь свою сделать того моей через могу вижу очень герой персонаж здесь какой какое которая который тогда чтобы также'.split(' '));
function terms(value) {
  const text = String(value || '').toLocaleLowerCase('ru').replaceAll('ё', 'е');
  const tokens = text.match(/[\p{L}\p{N}]+/gu) || [];
  return new Set(tokens.filter(t => t.length > 2 && !stopWords.has(t)).map(t => t.length > 5 ? t.slice(0, 5) : t));
}
function overlap(left, right) {
  let count = 0;
  for (const t of left) if (right.has(t)) count++;
  return count;
}
export function heroMessages(campaign) {
  const heroId = campaign.hero?.id || campaign.draftId;
  if (!heroId) return [];
  return (campaign.messages || []).filter(msg => msg.heroId === heroId && msg.text);
}
const compactMessage = msg => ({role: msg.role, text: msg.text});
const describeNote = note => ({id: note.id, text: note.internal?.text || note.compact || note.text, tags: note.internal?.tags || note.tags, source: note.turn, manual: !!note.manual,
  importance: note.importance || 'useful', retention: note.retention || 'compress'});
const failBudget = () => Object.assign(new Error('Обязательная часть контекста превышает бюджет. Увеличьте лимит контекста в настройках и повторите ход.'), {status: 422, code: 'context_budget'});

function fits(system, fields, budget) {
  return estimateTokens(system) + estimateTokens(fields) + 24 <= budget;
}
function addIfFits(fields, name, value, system, budget) {
  if (value == null || value === '') return false;
  fields[name] = value;
  if (fits(system, fields, budget)) return true;
  delete fields[name];
  return false;
}
function boundMap(map) {
  if (!map) return null;
  return {id: map.id, name: map.name, terrain: map.terrain, city: map.city || '', district: map.district || '',
    street: map.street || '', building: map.building || '', address: map.address || '', currentSectorId: map.currentSectorId || null,
    sectors: map.sectors.map(s => ({
    id: s.id, name: s.name, description: s.description, visible: s.visible, links: s.links,
  }))};
}
function selectNotes(campaign, conversation, map) {
  const heroId = campaign.hero?.id || campaign.draftId;
  const query = terms(campaign.pending?.action);
  const scene = terms([map?.name, ...(map?.sectors || []).filter(s => s.visible).map(s => s.name), ...conversation.slice(-3).map(m => m.text)].join(' '));
  const candidates = [
    ...(campaign.memories || []).filter(n => heroId && n.heroId === heroId).map(note => ({note, kind: 'memory'})),
    ...(campaign.lore || []).map(note => ({note, kind: 'lore'})),
  ];
  return candidates.filter(({note}) => note.retention !== 'drop').map(({note, kind}, index) => {
    const tags = terms([...(note.tags || []), ...(note.tagsRu || [])].join(' '));
    const body = terms([note.text, note.textRu].join(' '));
    const relevant = overlap(query, tags) * 15 + overlap(query, body) * 6 + overlap(scene, tags) * 3 + overlap(scene, body);
    const weight = {critical: 50, important: 24, useful: 6, ephemeral: -8}[note.importance] || 0;
    const score = relevant + weight + (note.manual ? (relevant ? 10 : 1) : 0);
    return {note, kind, score, index};
  }).sort((a,b) => b.score - a.score || Number(b.kind === 'memory') - Number(a.kind === 'memory') || b.index - a.index);
}

/** Rebuild from the saved turn, using a shorter instruction set during recovery. */
export function turnContext(campaign, mode, budget = 6000, {recentPlayer = 4, recentSystem = 4, language, retry, tight, gmBehavior = defaultBehavior.gmBehavior} = {}) {
  const base = retry ? recoveryPrompt(campaign.system === 'impulse',mode,language,retry)
    : localizedPrompt(campaign.system === 'impulse' ? IMPULSE_PROMPT : GM_INSTRUCTIONS, language);
  const instructions = base + '\n' + sharedRules;
  const hero = (['opening','profile'].includes(mode) ? campaign.draft : campaign.hero) || {};
  const map = campaign.maps?.find(m => m.id === campaign.currentLocationId);
  const turns = heroMessages(campaign);
  const pending = campaign.pending || {};
  const fields = {mode, difficulty: campaign.difficulty || 'hard', power: campaign.system === 'impulse' ? campaign.power : campaign.power || 'novice',
    style: gmBehavior || undefined, world: campaign.world, goal: campaign.goal, tone: campaign.tone || undefined,
    start: ['profile','opening'].includes(mode) && !campaign.previousHeroes?.length ? campaign.start || undefined : undefined, hero,
    action: pending.action || undefined, risk: pending.risk || undefined,
    roll: pending.roll || undefined, defense: pending.defense ?? undefined};
  if (campaign.system === 'impulse') {
    // The live sheet is authoritative. Past changes and the initial rationale can grow stale.
    const {milestones, explanation, ...sheet} = hero;
    fields.hero = sheet;
    fields.outcome = pending.outcome;
    fields.lethal = pending.lethal;
    fields.stakes = pending.stakes;
    fields.safeguard = pending.safeguard;
    const cast = campaign.director?.opponents || [];
    const mentions = [pending.action, ...turns.slice(-6).map(m => m.text)].join(' ').toLowerCase();
    fields.npcs = [...cast].reverse().sort((a,b) => Number(mentions.includes(b.name.toLowerCase())) - Number(mentions.includes(a.name.toLowerCase()))).slice(0,12);
  }
  const opening = turns.find(m => m.role === 'gm' && m.locked);
  if (opening && mode !== 'profile' && !turns.some(m => m.role === 'gm' && !m.locked && !m.rejected)) {
    fields.start = opening.text;
    fields.continuation = 'The player already saw start verbatim. Continue from their action, establishing the location and any initial equipment or resources as needed.';
  }
  if (campaign.previousHeroes?.length) {
    fields.gmOnlyContinuity = 'This is the same world after the death of a prior protagonist. Its public lore and geography persist. The successor knows only their own memories and discoveries.';
  }
  // The pending action has its own field. Count completed player and GM/system
  // messages separately, then restore their original journal order.
  const remaining = {player: recentPlayer, system: recentSystem};
  const seen = new Set([pending.messageId].filter(Boolean));
  const recent = [];
  for (let i = turns.length - 1; i >= 0 && (remaining.player || remaining.system); i--) {
    const m = turns[i];
    const group = m.role === 'player' ? 'player' : 'system';
    if (!remaining[group] || seen.has(m.id) || m.locked && fields.start) continue;
    if (m.id) seen.add(m.id);
    recent.unshift(m);
    remaining[group]--;
  }
  fields.notes = [];
  fields.recent = [];
  if (campaign.secrets?.length) fields.gmSecrets = [];
  const fullMap = boundMap(map);
  const current = fullMap?.sectors.find(s => s.id === map.currentSectorId);
  if (map) {
    fields.location = {id:map.id, name:map.name, currentSectorId:map.currentSectorId, partial:true,
      sectors:current ? [{id:current.id, name:current.name, visible:current.visible, links:[]}] : []};
  }
  if (retry && !fits(instructions,fields,budget)) fitCore(fields, () => fits(instructions, fields, budget - 100));
  if (!fits(instructions, fields, budget)) throw failBudget();

  // Reserve the actual cost of the configured history before fitting a large map.
  // If the minimum window itself overflows, discard the oldest entries first.
  function clipped(width) {
    return recent.map(({role,text}) => ({role,text:text.length <= width ? text :
      text.slice(0, Math.floor(width/2)) + ' … ' + text.slice(-Math.floor(width/2))}));
  }
  fields.recent = clipped(35);
  for (const width of [140,70]) {
    const window = clipped(width);
    if (fits(instructions, {...fields,recent:window}, budget - 850)) {
      fields.recent = window;
      break;
    }
  }
  while (fields.recent.length && !fits(instructions, fields, budget)) fields.recent.shift();
  if (map) {
    const mapBudget = retry ? Math.min(budget - 350, estimateTokens(instructions) + estimateTokens(fields) + (tight ? 100 : 400)) : budget - 350;
    const compact = {...fullMap, sectors:fullMap.sectors.map(s => ({...s, description:s.visible ? undefined : s.description}))};
    if (fits(instructions, {...fields,location:fullMap}, mapBudget)) fields.location = fullMap;
    else if (fits(instructions, {...fields,location:compact}, mapBudget)) fields.location = compact;
    else {
      const location = fields.location;
      const nearby = new Set(current?.links);
      const requested = terms(pending.action);
      const priority = s => nearby.has(s.id) ? 3 : overlap(requested,terms(s.name)) ? 2 : !s.visible ? 1 : 0;
      const ordered = fullMap.sectors.filter(s => s !== current).reverse().sort((a,b) => priority(b) - priority(a));
      if (current) {
        for (const link of current.links) {
          location.sectors[0].links.push(link);
          if (!fits(instructions, fields, budget)) { location.sectors[0].links.pop(); break; }
        }
      }
      for (const sector of ordered) {
        location.sectors.push({...sector, description:sector.visible ? undefined : sector.description});
        if (!fits(instructions, fields, mapBudget)) location.sectors.pop();
      }
      if (current?.description && fits(instructions, {...fields,location:{...location,sectors:[current,...location.sectors.slice(1)]}}, mapBudget)) {
        location.sectors[0] = current;
      }
    }
  }
  if (fields.recent.length === recent.length) {
    for (const width of (retry ? [280,140,70] : [Infinity,560,280,140,70])) {
      const expanded = clipped(width);
      if (fits(instructions, {...fields, recent:expanded, recap:campaign.summaryEn || campaign.summary || undefined}, budget - 350)) {
        fields.recent = expanded;
        break;
      }
    }
  }
  addIfFits(fields, 'recap', campaign.summaryEn || campaign.summary, instructions, budget);
  addIfFits(fields, 'completedTasks', (campaign.finishedTasks || []).filter(t => t.heroId === campaign.hero?.id).map(t => t.task).slice(-30), instructions, budget);
  const places = (campaign.maps || []).filter(m => m.id !== map?.id).slice(-16).map(({id,name,terrain}) => ({id,name,terrain}));
  if (places.length) addIfFits(fields, 'gmOnlyWorldAtlas', places, instructions, budget);
  const sentTexts = new Set([pending.action, fields.recap, ...recent.map(m => m.text)].filter(Boolean).map(s => s.trim()));
  const candidates = selectNotes(campaign, turns, map).slice(0, retry ? (tight ? 1 : 3) : 16);
  function addNote(candidate) {
    if (candidate.note.textRu && sentTexts.has(candidate.note.textRu.trim())) return false;
    const note = describeNote(candidate.note);
    if (sentTexts.has(note.text.trim())) return false;
    fields.notes.push({kind: candidate.kind, ...note});
    if (fits(instructions, fields, budget)) { sentTexts.add(note.text.trim()); return true; }
    fields.notes.pop();
    return false;
  }
  for (const item of candidates.slice(0,3)) addNote(item);
  if (campaign.secrets?.length) {
    const query = terms([pending.action, map?.name, campaign.goal, ...recent.slice(-2).map(m => m.text)].join(' '));
    const secrets = campaign.secrets.map(fact => ({ fact, score:
      (map && fact.location === map.id ? 4 : 0) + overlap(query, terms([fact.text, ...fact.tags].join(' '))) }));
    secrets.sort((a, b) => b.score - a.score);
    fields.gmSecrets = [];
    for (const {fact} of secrets.slice(0, 6)) {
      fields.gmSecrets.push({id: fact.id, text: fact.text});
      if (!fits(instructions, fields, budget)) fields.gmSecrets.pop();
    }
  }

  for (const item of candidates.slice(3,16)) addNote(item);
  if (!fits(instructions, fields, budget)) throw failBudget();
  return {messages:[{role:'system',content:instructions},{role:'user',content:JSON.stringify(fields)}],
    selected:fields.notes.map(n=>n.id).filter(Boolean), estimatedInput:estimateTokens(instructions)+estimateTokens(fields)+24};
}

export function summaryContext(campaign, budget = 6000, {retry, memoryBehavior = defaultBehavior.memoryBehavior} = {}) {
  const instructions = MEMORY_INSTRUCTIONS + (retry ? ' Keep each version under 450 characters. Return both fields in valid JSON.' : '');
  const turns = heroMessages(campaign);
  const cursor = campaign.summaryThrough;
  const previousIndex = cursor ? turns.findIndex(t => t.id === cursor) : -1;
  const offset = previousIndex >= 0 ? previousIndex + 1 : Math.max(0,Math.min(turns.length,Number(campaign.summaryThroughCount) || 0));
  const remaining = turns.slice(offset);
  const fields = {hero: campaign.hero?.name, goal: campaign.goal, style: memoryBehavior || undefined, priorSummary: campaign.summaryEn || campaign.summary || '', messages: []};
  let through = cursor || null;
  for (const item of remaining) {
    const entry = compactMessage(item);
    fields.messages.push(entry);
    if (!fits(instructions,fields,budget)) {
      if (fields.messages.length === 1 && retry) {
        for (const width of [2400,1200,600,300,120]) {
          entry.text = excerpt(entry.text,width);
          fields.goal = excerpt(fields.goal,width);
          fields.priorSummary = excerpt(fields.priorSummary,width);
          if (fits(instructions,fields,budget)) break;
        }
        if (fits(instructions,fields,budget)) { through = item.id; break; }
      }
      if (fields.messages.length === 1) throw failBudget();
      fields.messages.pop(); break;
    }
    through = item.id;
  }
  return {messages:[{role:'system',content:instructions},{role:'user',content:JSON.stringify(fields)}],
    through,throughCount:offset + fields.messages.length, newCount:fields.messages.length};
}

