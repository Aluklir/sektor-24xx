import {beginImpulse, impulseBio, impulseEffects, impulseOutcome, impulseProfile, impulseRisk, impulseStats} from './impulse.js';
import {recover} from './recovery.js';
import {savings} from './money.js';
import {t} from '../public/i18n.js';
import { rollDie } from './dice.js';
import { prepareEncounterRisk, rollEncounter, resolveEncounter } from './encounter.js';
import { canUndo, lastNarration, saveBeforeAction, undoAction } from './history.js';
import { randomUUID } from 'node:crypto';
import { problem } from './store.js';
import { powers } from '../public/campaign-options.js';
import {campaignFields, editCampaign, campaignTemplate, initialCharacter, openingMessage, openingText, resetSummary} from './campaign.js';
import { blankDraft, characterDraft, normalizeRisk, dicePool, rollRisk, advanceSkill, words, match, key } from './rules.js';
import { updateAtlas, shownMap } from './atlas.js';
import { log, putNote, applyNotes, emptyUsage, observeQuota, recordUsage, awardMission, applyEffects, optimizeMemories } from './ledger.js';

const now = () => new Date().toISOString();
const fail = message => { throw problem(409, message); };
const countMessages = c => c.messages.filter(m => m.heroId === (c.hero?.id || c.draftId)).length;

function publicState(c, language) {
  function displayNote({internal, textRu, tagsRu, compact, superseded, ...note}) {
    if (language === 'en' && internal) return {...note, text:internal.text, tags:internal.tags};
    if (language !== 'en' && textRu) return {...note, text:textRu, tags:tagsRu || []};
    return note;
  }
  observeQuota(c);
  const { maps, secrets, requests, awards, finishedTasks, undoPoint, director, summaryRu, summaryEn, ...shown } = c;
  const p = c.pending;
  const oldMapError = p?.error === 'Ведущий попытался добавить сектор в уже установленный план.';
  const safePending = p ? { stage: p.stage, action: p.action || '', risk: p.risk, roll: p.roll, defense: p.defense,
    error: oldMapError ? 'Ход сохранён. Нажмите «Повторить запрос», чтобы продолжить.' : p.error || '', messageId: p.messageId } : null;
  return { ...shown, memories:c.memories.map(displayNote), lore:c.lore.map(displayNote),
    summary: (language === 'en' ? summaryEn : summaryRu) || c.summary, pending: safePending, rev: c.rev, revision: c.rev, map: shownMap(c),
    openingId:openingMessage(c)?.id, messages:c.messages.map(({critical, ...message}) => message),
    canUndoAction: canUndo(c), canRegenerate: Boolean(lastNarration(c)),
    advancement: awards.find(a => a.heroId === c.hero?.id) || null };
}

function requiresPhase(c, status, stage = null) {
  if (c.status !== status || (c.pending?.stage || null) !== stage) fail('Эта команда недоступна на текущем этапе.');
}

function invalidReply(error) {
  const upstream = error?.status !== 400 && error?.status !== 409 && error?.status !== 404;
  return upstream && Number.isInteger(error?.status) ? error : problem(502,
    'Некорректный ответ ведущего. Ход сохранён для повтора. ' + String(error?.message || '').slice(0, 300));
}

export class Game {
  constructor(store, ai, { pickDie = rollDie, drawImpulse = impulseOutcome, getLanguage = () => 'ru' } = {}) {
    this.store = store;
    this.ai = ai;
    this.pickDie = pickDie;
    this.drawImpulse = drawImpulse;
    this.getLanguage = getLanguage;
    this.busy = new Set();
    this.summaryJobs = new Map();
  }

  list() { return this.store.list(); }
  remove(id, revision) {
    if (this.busy.has(id)) fail('Дождитесь окончания хода перед удалением.');
    this.store.remove(id, revision);
    this.summaryJobs.delete(id);
  }
  get(id) { return publicState(this.store.read(id), this.getLanguage()); }
  export(id) { return { format: 'sektor-campaign', version: 1, campaign: this.store.read(id) }; }

  template(id, withHero) { return campaignTemplate(this.store.read(id), withHero); }

  newChat(id, {revision, withHero}) {
    const c = this.store.read(id);
    if (this.busy.has(id) || revision !== c.rev) fail('Кампания уже изменилась. Обновите экран.');
    if (typeof withHero !== 'boolean') throw problem(400,'Выберите персонажа.');
    return this.fromTemplate(campaignTemplate(c,withHero));
  }

  fromTemplate(input) {
    if (input?.format !== 'sektor-template' || input.version !== 1 || !input.settings) throw problem(400,'Некорректная резервная копия.');
    return this.create(input.settings, input);
  }

  create(body, template) {
    const system = body.system ?? '24xx';
    if (!['24xx','impulse'].includes(system)) throw problem(400, 'Выберите игровую систему.');
    const power = template?.character?.power ?? (system === 'impulse' ? undefined : body.power ?? 'novice');
    if (system === '24xx' && (typeof power !== 'string' || !Object.hasOwn(powers, power))) throw problem(400, 'Выберите силу героя.');
    const createdAt = now();
    const c = { id: randomUUID(), schema: 1, system, rev: 1, createdAt, updatedAt: createdAt, power,
      ...campaignFields(body, this.getLanguage()),
      status: 'draft', draft: blankDraft(), draftId: randomUUID(), hero: null, previousHeroes: [],
      messages: [], pending: null, requests: [], maps: [], currentLocationId: null, memories: [], lore: [],
      summary: '', summaryAt: null, summaryThrough: null, summaryThroughCount: 0, summaryError: '', summaryRetryAfter: null,
      awards: [], finishedTasks: [], usage: emptyUsage() };
    if (template?.opening != null && (template.fixed || template.character)) c.openingText = openingText(template.opening);
    if (template?.character) {
      c.fixedOpening = !!template.fixed;
      c.draft = initialCharacter(system, power, template.character.draft).draft;
      if (!c.openingText) throw problem(400,'Некорректная резервная копия.');
      c.pending = {stage:'opening'};
      this.applyReply(c,'opening',{kind:'scene',text:c.openingText,impulse:{}});
    }
    this.store.create(c);
    return publicState(c, this.getLanguage());
  }

  async command(id, body) {
    const c = this.store.read(id);
    observeQuota(c);
    const requestId = words(body.requestId, 100, 'Идентификатор запроса');
    if (requestId && c.requests.includes(requestId)) return publicState(c, this.getLanguage());
    if (this.busy.has(id)) fail('Предыдущий запрос ещё выполняется.');
    if ((body.revision ?? body.rev) !== c.rev) fail('Кампания уже изменилась. Обновите экран.');
    // Receipts are persisted with the first state change. Replayed HTTP requests never rerun dice or AI.
    if (requestId) c.requests.push(requestId);
    this.busy.add(id);
    try {
      await this.perform(c, body);
      return this.get(id);
    } finally {
      this.busy.delete(id);
      this.finishBackgroundSummary(id);
    }
  }

  async perform(c, body) {
    const language = this.getLanguage();
    if (['profile','draft','start'].includes(body.type) && body.draft?.power !== undefined) {
      const power = body.draft.power;
      if (c.system === 'impulse' && power === '') delete c.power;
      else if (typeof power === 'string' && Object.hasOwn(powers, power)) c.power = power;
      else throw problem(400, 'Выберите силу героя.');
    }
    switch (body.type) {
      case 'editCampaign':
        editCampaign(c, body, language);
        break;
      case 'profile':
        requiresPhase(c, 'draft');
        if (c.system !== 'impulse') fail('Выберите Impulse.');
        c.draft = {...impulseBio(body.draft), savings:savings(body.draft.savings)};
        c.pending = {stage:'profile'};
        return this.requestTurn(c);
      case 'draft':
        requiresPhase(c, 'draft');
        if (c.system === 'impulse') fail('Используйте создание героя Impulse.');
        c.draft = {...characterDraft(c.draft, body.draft, false, c.power), savings:savings(body.draft.savings ?? c.draft.savings)};
        break;
      case 'editImpulseDraft':
        if (c.system !== 'impulse' || c.status !== 'draft' || !['profile','opening'].includes(c.pending?.stage)) {
          fail('Эта команда недоступна на текущем этапе.');
        }
        c.pending = null;
        break;
      case 'start':
        requiresPhase(c, 'draft');
        if (c.system === 'impulse') {
          if (!c.draft.stats) fail('Сначала подготовьте лист героя.');
          const draft = {...c.draft, ...body.draft};
          c.draft = {...impulseBio(draft), savings:savings(draft.savings), ...impulseProfile({...c.draft, stats:draft.stats, maxHp:draft.maxHp})};
        } else c.draft = {...characterDraft(c.draft, body.draft || {}, true, c.power), savings:savings(body.draft?.savings ?? c.draft.savings)};
        c.pending = { stage: 'opening' };
        if ((c.keepStart || c.openingText) && !c.previousHeroes.length) {
          this.applyReply(c, 'opening', {kind:'scene', text:c.openingText || c.start, impulse:{}});
          break;
        }
        return this.requestTurn(c);
      case 'editSavings': {
        requiresPhase(c, 'active');
        const rows = savings(body.savings ?? null);
        const prior = c.undoPoint?.world.hero;
        if (prior?.id === c.hero.id) {
          // Keep manual corrections, but undo transactions in untouched denominations.
          const before = new Map((prior.savings || []).map(r => [key(r.name),r]));
          for (const old of c.hero.savings || []) {
            if (!rows.some(r => match(r.name,old.name))) before.delete(key(old.name));
          }
          for (const row of rows) {
            if (!c.hero.savings?.some(old => old.name === row.name && old.amount === row.amount)) before.set(key(row.name),row);
          }
          prior.savings = savings([...before.values()]);
        }
        c.hero.savings = rows;
        break;
      }
      case 'editStats': {
        requiresPhase(c, 'active');
        if (c.system !== 'impulse') fail('Выберите Impulse.');
        const stats = impulseStats(body.stats);
        const notes = words(body.statNotes, 1600, 'Особенности героя');
        // Carry manual corrections through undo without retaining the undone turn's rewards.
        const prior = c.undoPoint?.world.hero;
        if (prior && prior.id === c.hero.id) {
          const restored = new Map(Object.entries(prior.stats));
          for (const name of Object.keys(c.hero.stats)) if (!Object.hasOwn(stats, name)) restored.delete(name);
          for (const [name, value] of Object.entries(stats)) if (c.hero.stats[name] !== value) restored.set(name, value);
          prior.stats = Object.fromEntries(restored);
          prior.statNotes = notes;
        }
        c.hero.stats = stats;
        c.hero.statNotes = notes;
        this.ai.checkContext?.(c, 'action');
        break;
      }
      case 'act': {
        requiresPhase(c, 'active');
        const action = words(body.text, 3500, 'Действие', true);
        saveBeforeAction(c);
        const message = log(c, 'player', action);
        c.pending = { stage: 'action', action, messageId: message.id };
        return this.requestTurn(c);
      }
      case 'cancelRisk':
        requiresPhase(c, 'active', 'risk');
        log(c, 'system', t('План изменён до броска. Действие не начато.', language));
        c.pending = null;
        break;
      case 'undoAction':
        undoAction(c);
        break;
      case 'regenerate':
        return this.regenerate(c);
      case 'roll': {
        requiresPhase(c, 'active', 'risk');
        const p = c.pending;
        p.roll = rollRisk(p.risk, c.hero, this.pickDie, c.difficulty, language);
        rollEncounter(c, p, this.pickDie);
        const names = { catastrophe: 'Катастрофа', complication: 'Осложнение', success: 'Успех' };
        log(c, 'system', t(names[p.roll.outcome], language) + ' · ' + p.roll.best, { roll: p.roll });
        if (p.roll.endurance) {
          const check = p.roll.endurance;
          log(c, 'system', t('Стойкость · к6 = ', language) + check.value + (check.passed ? t('. Герой выдержал нагрузку.', language) : t('. Истощение даст помеху следующим проверкам.', language)));
        }
        if (p.risk.hit && p.roll.outcome !== 'success' && c.hero.gear.some(g => g.protect && !g.broken)) {
          p.stage = 'defense';
          break;
        }
        p.stage = 'resolution';
        return this.requestTurn(c);
      }
      case 'defend': {
        requiresPhase(c, 'active', 'defense');
        const name = words(body.item, 120, 'Защита');
        const item = name && c.hero.gear.find(g => match(name, g.name) && g.protect && !g.broken);
        if (name && !item) fail('Этот предмет нельзя использовать для защиты.');
        c.pending.defense = { item: item?.name || '' };
        c.pending.stage = 'resolution';
        if (item) log(c, 'system', t('Защита предметом: ', language) + item.name + t('. Удар превращается в краткую помеху.', language));
        return this.requestTurn(c);
      }
      case 'retry':
        if (!['profile','opening', 'action', 'resolution'].includes(c.pending?.stage)) fail('Нет незавершённого ответа для повтора.');
        return this.requestTurn(c);
      case 'advance': {
        requiresPhase(c, 'active');
        const index = c.awards.findIndex(a => a.heroId === c.hero.id);
        const award = c.awards[index];
        const choice = award?.options.find(o => match(o.name, body.name));
        if (!choice) fail('Выберите навык, для которого есть сюжетное основание.');
        advanceSkill(c.hero, choice.name);
        log(c, 'system', t('Повышен навык «', language) + choice.name + t('». ', language) + choice.reason);
        c.awards.splice(index, 1);
        break;
      }
      case 'successor':
        requiresPhase(c, 'dead');
        delete c.undoPoint;
        delete c.profileRecovery;
        c.previousHeroes.push(c.hero);
        c.hero = null;
        c.draft = blankDraft();
        if (c.system === 'impulse') delete c.power;
        else c.power = 'novice';
        c.draftId = randomUUID();
        c.status = 'draft';
        c.currentLocationId = null;
        for (const map of c.maps) for (const sector of map.sectors) sector.visible = !!sector.initiallyVisible;
        delete c.openingId;
        delete c.fixedOpening;
        resetSummary(c);
        break;
      case 'end':
        requiresPhase(c, 'dead');
        delete c.undoPoint;
        c.status = 'ended';
        break;
      case 'note':
        if (c.pending) fail('Завершите текущий ход перед правкой записей.');
        putNote(c, body.kind, { ...body, turn: c.messages.at(-1)?.id }, true);
        break;
      case 'optimizeMemory':
        if (c.pending) fail('Завершите текущий ход перед организацией памяти.');
        if (!['draft', 'active', 'dead', 'ended'].includes(c.status)) fail('Память доступна после создания кампании.');
        {
          const result = optimizeMemories(c, { aggressive: body.aggressive === true });
          log(c, 'system', t('Память организована локально: сохранено ', language) + result.kept + t(', сжато ', language) + result.compressed + t(', удалено ', language) + result.removed + '.');
        }
        break;
      case 'summarize':
        requiresPhase(c, 'active');
        if (!this.ai.summarize) fail('Модель памяти недоступна.');
        if (this.summaryJobs.has(c.id)) fail('Для этой кампании уже готовится сводка.');
        if (c.summaryThrough === c.messages.at(-1)?.id && c.summary) break;
        return this.manualSummary(c);
      default: throw problem(400, 'Неизвестная игровая команда.');
    }
    this.store.save(c);
  }

  async requestTurn(c) {
    const mode = c.pending.stage;
    c.pending.error = '';
    this.store.save(c);
    let response, next;
    try {
      await recover(this.ai.autoRecover, async reasons => {
        response = await this.ai.turn(c, mode, reasons);
        recordUsage(c, 'gm', response?.usage);
        // Failed attempts cannot partly heal, spend, reveal or modify the pending roll.
        next = structuredClone(c);
        try { this.applyReply(next, mode, response?.reply); }
        catch (error) { throw Object.assign(invalidReply(error), {code:'invalid_effect'}); }
        const recovery = [...(c.pending.recovery || []), ...reasons];
        if (recovery.length) {
          const message = next.messages.slice(c.messages.length).find(m => m.role === 'gm');
          if (message) message.recovery = recovery;
          else if (next.pending) next.pending.recovery = recovery;
          else next.profileRecovery = recovery;
        } else if (mode === 'profile') delete next.profileRecovery;
      }, error => recordUsage(c,'gm',error.usage));
    } catch (error) { return this.turnFailed(c, error); }
    if (next.system === 'impulse' && next.pending?.stage === 'resolution' && mode === 'action') return this.requestTurn(next);
    this.store.save(next);
    const enoughNew = countMessages(next) - next.summaryThroughCount >= 12;
    if (next.status !== 'active' || next.pending || !this.ai.summarize || !(response.reply.sceneEnd || enoughNew)) return;
    if (next.summaryRetryAfter && Date.parse(next.summaryRetryAfter) > Date.now()) return;
    if (this.ai.shouldSummarize && !this.ai.shouldSummarize(next, response.reply.sceneEnd === true)) return;
    this.startBackgroundSummary(next);
  }

  async regenerate(c) {
    const narration = lastNarration(c);
    if (!narration || !this.ai.rephrase) fail('Сейчас нечего перегенерировать.');
    // Saving the receipt before the paid call gives replays the original answer
    // if the process stops partway through regeneration.
    this.store.save(c);
    let response;
    try {
      response = await recover(this.ai.autoRecover, async reasons => {
        const result = await this.ai.rephrase(c, narration, reasons);
        if (reasons.length) narration.recovery = [...(narration.recovery || []), ...reasons];
        return result;
      }, error => recordUsage(c,'gm',error.usage));
      narration.text = words(response?.text, 10000, 'Ответ ведущего', true);
    } catch (error) {
      observeQuota(c, error);
      recordUsage(c, 'gm', response?.usage || error?.usage);
      this.store.save(c);
      throw invalidReply(error);
    }
    recordUsage(c, 'gm', response.usage);
    this.store.save(c);
  }

  turnFailed(c, error) {
    const message = String(error?.message || 'Нет ответа от ведущего.').slice(0, 500);
    if (c.system === 'impulse' && c.status === 'draft' && ['context_budget','provider_context'].includes(error?.code)) {
      c.pending = null;
    } else c.pending.error = message;
    observeQuota(c, error);
    recordUsage(c, 'gm', error?.usage);
    this.store.save(c);
    throw Object.assign(problem(error?.status || 502, message), { code: error?.code });
  }

  applyReply(c, mode, reply) {
    if (!reply || typeof reply !== 'object') throw problem(502, 'Ведущий вернул пустой ответ.');
    if (c.system === 'impulse' && mode === 'profile') {
      if (reply.kind !== 'profile') throw problem(502,'Нет листа Impulse.');
      Object.assign(c.draft, impulseProfile(reply));
      if (!c.draft.statNotes) c.draft.statNotes = c.draft.explanation;
      c.pending = null;
      return;
    }
    const text = words(reply.text, 10000, 'Ответ ведущего', true);
    if (mode === 'opening' && reply.kind === 'rejected') {
      log(c, 'gm', text, {rejected:true});
      c.pending = null;
      return;
    }
    if (mode === 'action' && reply.kind === 'risk') {
      if (c.system === 'impulse') return impulseRisk(c, reply, this.drawImpulse);
      const risk = normalizeRisk(reply.risk, c.hero);
      prepareEncounterRisk(c, risk, reply.risk.combat);
      risk.pool = dicePool(risk, c.hero, this.getLanguage());
      c.pending.stage = 'risk';
      c.pending.risk = risk;
      log(c, 'gm', text, { risk });
      return;
    }
    if (reply.kind !== 'scene') throw problem(502, 'Ведущий прислал неподходящий тип ответа.');
    if (mode === 'opening') {
      if (c.system === 'impulse') beginImpulse(c);
      else c.hero = { ...c.draft, conditions: [], id: c.draftId, dead: false };
      c.status = 'active';
    }
    const critical = c.system === 'impulse' && ['criticalFailure','criticalSuccess'].includes(c.pending.outcome) ? c.pending.outcome : undefined;
    const locked = mode === 'opening' && (c.keepStart || c.openingText) && !c.previousHeroes.length;
    const turn = log(c, 'gm', locked ? c.openingText || c.start : text, locked ? {locked:true} : critical ? {critical} : {});
    if (mode === 'opening') {
      c.openingId = turn.id;
      delete c.openingText;
    }
    if (reply.savingsChanges != null) {
      c.hero.savings = savings(c.hero.savings, reply.savingsChanges);
      turn.changes = reply.savingsChanges.map(({name,delta}) => name + ' ' + (delta > 0 ? '+' : '') + delta);
    }
    updateAtlas(c, reply.map, mode === 'opening');
    applyNotes(c, reply, turn.id);
    if (c.system === 'impulse') {
      const before = new Map(c.hero.resources.map(r => [r.name,r.value]));
      const previousStats = c.hero.stats;
      before.set(null,c.hero.hp);
      impulseEffects(c, reply.impulse, c.pending);
      const changes = turn.changes || [];
      if (before.get(null) !== c.hero.hp) changes.push('HP ' + before.get(null) + ' → ' + c.hero.hp);
      for (const [name, value] of Object.entries(c.hero.stats)) {
        if (previousStats[name] !== value) changes.push(name + ' ' + (Object.hasOwn(previousStats,name) ? previousStats[name] : '—') + ' → ' + value);
      }
      for (const r of c.hero.resources) if (before.has(r.name) && before.get(r.name) !== r.value) {
        changes.push(r.name + ' ' + before.get(r.name) + ' → ' + r.value);
      }
      if (changes.length) turn.changes = changes;
      c.pending = null;
      return;
    }
    if (mode === 'opening') {
      // Starting credits and equipment come from the approved draft.
      applyEffects(c, { injuries: reply.effects?.injuries, conditions: reply.effects?.conditions });
    } else {
      applyEffects(c, reply.effects, c.pending, this.getLanguage());
    }
    resolveEncounter(c, c.pending, reply);
    if (mode !== 'opening' && c.status === 'active') awardMission(c, reply.task, () => this.pickDie(6), this.getLanguage());
    c.pending = null;
  }

  async summaryResult(snapshot) {
    try {
      const result = await this.ai.summarize(snapshot);
      if (result?.deferred || result?.skipped) {
        return { deferred: true, usage: result.usage };
      }
      const summary = words(result?.summary, 6500, 'Сводка сцены', true);
      const active = snapshot.messages.filter(m => m.heroId === snapshot.hero?.id);
      const through = result.through || active.at(-1)?.id || null;
      const index = active.findIndex(m => m.id === through);
      if (index < 0) throw problem(502, 'Сводка ссылается на неизвестный ход.');
      return { summary, summaryRu:result.summaryRu, extraUsage:result.extraUsage, through, count: index + 1, usage: result.usage };
    } catch (error) {
      return { error, usage: error?.usage, extraUsage:error?.extraUsage };
    }
  }

  applySummary(c, result, snapshot) {
    for (const usage of result.extraUsage || []) recordUsage(c,'memory',usage);
    recordUsage(c, 'memory', result.usage);
    // The underlying roll, hero and timeline are always read from the newest state.
    if (c.hero?.id !== snapshot.hero?.id || c.summaryThrough !== snapshot.summaryThrough || c.contextVersion !== snapshot.contextVersion) return;
    // A summary for a branch subsequently undone cannot become canonical.
    const tail = snapshot.messages.at(-1);
    if (tail && !c.messages.some(m => m.id === tail.id)) return;
    if (result.deferred) {
      c.summaryError = 'Сводка отложена, события сохранены в журнале.';
    } else if (result.error) {
      const error = result.error;
      c.summaryError = String(error?.message || 'Сводка отложена.').slice(0, 450);
      const retry = new Date(Date.now() + (error?.status === 429 ? 1 : 5) * 60000);
      if (error?.code === 'provider_quota') {
        const midnight = new Date(); midnight.setUTCHours(24, 0, 0, 0);
        retry.setTime(midnight.getTime());
      }
      c.summaryRetryAfter = retry.toISOString();
      observeQuota(c, error);
    } else {
      delete c.summaryEn;
      c.summaryRu = result.summaryRu;
      c.summary = result.summary; c.summaryThrough = result.through; c.summaryThroughCount = result.count;
      c.summaryAt = now(); c.summaryError = ''; c.summaryRetryAfter = null;
    }
  }

  async manualSummary(c) {
    const result = await this.summaryResult(c);
    this.applySummary(c, result, c);
    this.store.save(c);
    if (result.error) throw problem(result.error.status || 502, c.summaryError);
  }

  startBackgroundSummary(snapshot) {
    if (this.summaryJobs.has(snapshot.id)) return;
    const job = { snapshot, result: null };
    this.summaryJobs.set(snapshot.id, job);
    void this.summaryResult(snapshot).then(result => {
      job.result = result;
      this.finishBackgroundSummary(snapshot.id);
    }).catch(() => this.summaryJobs.delete(snapshot.id));
  }

  finishBackgroundSummary(id) {
    const job = this.summaryJobs.get(id);
    if (!job?.result || this.busy.has(id)) return;
    this.summaryJobs.delete(id);
    this.store.updateMetadata(id, fresh => this.applySummary(fresh, job.result, job.snapshot));
  }
}
