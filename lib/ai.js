import { estimateTokens, heroMessages, summaryContext, turnContext } from './context.js';
import { rephraseContext } from './history.js';
import {retrySettings, recover} from './recovery.js';

import {DEFAULTS as defaults} from './settings.js';
const CHAT_URL = 'https://api.rout.my/v1/chat/completions';
const fault = (status, message, code, details = {}) => Object.assign(new Error(message), {status, code, ...details});
const malformed = () => fault(502, 'Модель прислала незавершённые или некорректные игровые данные. Ход можно повторить.', 'model_format');
const needsEnglish = text => /[\p{Script=Cyrillic}\p{Script=Han}\p{Script=Arabic}]/u.test(text || '');
const isObject = value => value != null && typeof value === 'object' && !Array.isArray(value);
const nonempty = (v,max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const integer = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;

function quotaHeaders(response) {
  const result = {};
  for (const [header,key] of [['x-quota-remaining','quotaRemaining'],['x-quota-limit','quotaLimit']]) {
    const raw = response.headers.get(header);
    if (raw && /^\d+$/.test(raw) && Number.isSafeInteger(Number(raw))) result[key] = Number(raw);
  }
  return result;
}

function providerError(response, payload) {
  const {status} = response;
  const quota = quotaHeaders(response);
  const detail = String(payload?.error?.message || '');
  if (status === 401) return fault(401,'rout.my отклонил ключ. Проверьте ключ в настройках.','provider_key');
  if (status === 403) return fault(403,'Модель недоступна для этого ключа rout.my. Проверьте модель и тариф.','provider_model');
  if (status === 429) {
    const daily = payload?.error?.code === 'insufficient_quota' || /daily|insufficient|exhausted|quota left/i.test(detail);
    return daily ? fault(429,'Для этого хода недостаточно суточной квоты rout.my. Продолжите после пополнения или обновления квоты.','provider_quota',quota)
      : fault(429,'Достигнут лимит частоты rout.my. Подождите и повторите ход.','provider_rate',quota);
  }
  if (status === 413 || [400,422].includes(status) && /context|too long|maximum token|token limit/i.test(detail + ' ' + payload?.error?.code)) {
    return fault(422,'Контекст превышает лимит установленной модели или тарифа. Уменьшите бюджет контекста или сократите вводные и повторите ход.','provider_context');
  }
  if (status === 400 && /reasoning|output limit|visible answer/i.test(detail)) return fault(502,'Модель исчерпала бюджет ответа. Выберите другую модель для этой роли или повторите запрос.','provider_output_limit');
  if (status === 400 || status === 404) return fault(502,'rout.my отклонил формат запроса или ID модели. Проверьте настройки.','provider_request');
  return fault(502,'rout.my временно не смог подготовить ответ (HTTP ' + status + '). Ход можно повторить.','provider_unavailable');
}

async function readJson(response) {
  const parts = [];
  let size = 0;
  for await (const chunk of response.body || []) {
    size += chunk.length;
    if (size > 1_500_000) { if (!response.ok) return {}; throw malformed(); }
    parts.push(Buffer.from(chunk));
  }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')); }
  catch { if (!response.ok) return {}; throw malformed(); }
}

function validateReply(reply, mode, system) {
  if (mode === 'profile' && reply?.kind === 'profile') return reply;
  const kinds = {opening:['rejected','scene'],action:['risk','scene'],resolution:['scene']}[mode];
  if (!isObject(reply) || !kinds?.includes(reply.kind) || !nonempty(reply.text,10000)) throw malformed();
  for (const key of ['clues','lore']) {
    const entries = reply[key] ?? [];
    if (!Array.isArray(entries) || entries.length > 12 || entries.some(item => !isObject(item) || !nonempty(item.text,1400) ||
      !nonempty(item.textRu,1400) || needsEnglish(item.text) || (item.tags?.length && (!Array.isArray(item.tags) || item.tags.some(needsEnglish) || !Array.isArray(item.tagsRu))))) throw malformed();
  }
  if (reply.secrets != null && (!Array.isArray(reply.secrets) || reply.secrets.some(s => needsEnglish(s?.text) || needsEnglish(s?.tags)))) throw malformed();
  if (system === 'impulse') {
    if (reply.kind === 'risk' && (needsEnglish(reply.risk?.stakes) || needsEnglish(reply.risk?.safeguard))) throw malformed();
    return reply;
  }
  if (reply.kind === 'rejected') return {kind:reply.kind, text:reply.text.trim()};
  if (reply.kind === 'risk') {
    const r = reply.risk;
    if (!isObject(r) || !nonempty(r.stakes,1600) || !['hindered','advantage','hit','lethal'].every(k => typeof r[k] === 'boolean')) throw malformed();
    if (r.skill != null && typeof r.skill !== 'string' || r.ally != null && typeof r.ally !== 'string') throw malformed();
    if (r.ally && ![4,6,8,10,12].includes(r.allyDie)) throw malformed();
    return {kind:reply.kind, text:reply.text.trim(), risk:r};
  }
  // The game service validates every effect against the sheet and current map in an atomic turn.
  for (const key of ['effects','task','map']) if (reply[key] != null && !isObject(reply[key])) throw malformed();
  if (!Array.isArray(reply.effects?.injuries) || !Array.isArray(reply.effects?.conditions)) throw malformed();
  if (reply.sceneEnd != null && typeof reply.sceneEnd !== 'boolean') throw malformed();
  return reply;
}

async function chat(fetchImpl, cfg, role, messages, timeoutMs) {
  const model = role === 'gm' || cfg.sameModel ? cfg.gmModel : cfg.memoryModel;
  if (!cfg.apiKey) throw fault(422,'Добавьте ключ rout.my в настройках, затем повторите ход.','key_required');
  if (!model) throw fault(422,'Выберите модель rout.my в настройках.','model_required');
  let envelope, response;
  try {
    response = await fetchImpl(CHAT_URL,{method:'POST',redirect:'error',signal:AbortSignal.timeout(timeoutMs),
      headers:{'Content-Type':'application/json',Authorization:'Bearer ' + cfg.apiKey},
      body:JSON.stringify({model,messages,response_format:{type:'json_object'},max_completion_tokens:cfg.completionLimit ?? (role === 'gm' ? 4200 : 2400),stream:false})});
    envelope = await readJson(response);
  } catch (err) {
    if (err.code === 'model_format') throw err;
    throw fault(502,'Соединение с rout.my прервано или истекло время ожидания. Проверьте сеть и повторите ход.','provider_network');
  }
  if (!response.ok || envelope?.error) throw providerError(response,envelope);
  const rawUsage = envelope?.usage;
  const usage = {role,model,prompt:integer(rawUsage?.prompt_tokens),completion:integer(rawUsage?.completion_tokens),
    cached:integer(rawUsage?.prompt_tokens_details?.cached_tokens),...quotaHeaders(response)};
  const choice = envelope?.choices?.[0];
  const text = choice?.message?.content;
  if (['content_filter','error'].includes(choice?.finish_reason) || choice?.message?.refusal) {
    throw fault(502,'Провайдер остановил генерацию ответа.','provider_stopped',{usage});
  }
  if (!nonempty(text,120000) || choice.finish_reason !== 'stop') throw Object.assign(malformed(),{usage,truncated:choice?.finish_reason === 'length'});
  let parsed;
  try { parsed = JSON.parse(text); }
  catch { throw Object.assign(malformed(),{usage}); }
  return {parsed,usage};
}

function quotaTooLow(c, settings) {
  const usage = c.usage || {};
  const reading = usage.history?.findLast(row => row.quotaRemaining != null);
  const observedAt = usage.quotaObservedAt || reading?.at;
  // Old daily balances expire at midnight UTC. With no published balance, the first 429
  // still suspends work; an unavailable balance is never treated as zero.
  if (observedAt && observedAt.slice(0,10) !== new Date().toISOString().slice(0,10)) return false;
  return Number.isFinite(usage.quotaRemaining) && usage.quotaRemaining <= settings.quotaFloor;
}

export function createAI({getSettings = () => ({}), fetchImpl = globalThis.fetch, timeoutMs = 100_000} = {}) {
  const settings = () => {
    const cfg = {...defaults,...getSettings()};
    if (cfg.sameModel && cfg.universalModel) cfg.gmModel = cfg.universalModel;
    return cfg;
  };
  const pauses = new Map();
  const results = new Map();
  let lastKey;
  function observations() {
    const key = settings().apiKey;
    if (key !== lastKey) { lastKey = key; results.clear(); }
    return Object.fromEntries([...results].filter(([,r]) => Date.now()-r.at < 15*60000));
  }
  async function request(cfg, role, messages, validate, probe = false) {
    observations();
    const model = role === 'gm' || cfg.sameModel ? cfg.gmModel : cfg.memoryModel;
    const start = Date.now();
    let status = 'success';
    try {
      const result = await chat(fetchImpl,cfg,role,messages,probe ? Math.min(timeoutMs,25000) : timeoutMs);
      try { result.parsed = validate(result.parsed); }
      catch (err) { throw Object.assign(err,{usage:result.usage}); }
      return result;
    } catch (error) {
      status = error.code || 'error';
      throw error;
    } finally {
      if (cfg.apiKey && cfg.apiKey === lastKey) {
        results.set(model,{at:Date.now(),ms:Date.now()-start,status,probe});
        if (results.size > 100) results.delete(results.keys().next().value);
      }
    }
  }
  function readyForMemory(c) {
    if (quotaTooLow(c,settings()) || (pauses.get(c.id) || 0) > Date.now()) return false;
    return true;
  }
  return {
    autoRecover:true,
    observations,
    async checkModel(model) {
      const cfg = {...settings(),gmModel:model,completionLimit:256};
      await request(cfg,'gm',[{role:'user',content:'Return exactly this JSON object: {"ok":true}'}],parsed=>{
        if (parsed?.ok !== true) throw malformed();
        return parsed;
      },true);
      return observations()[model];
    },
    checkContext(c,mode) {
      const cfg = retrySettings(settings(), ['local']);
      turnContext(c,mode,cfg.contextBudget,cfg);
    },
    async rephrase(c, narration, reasons = []) {
      const cfg = retrySettings(settings(), reasons);
      const messages = rephraseContext(c, narration, cfg);
      if (messages.reduce((n, m) => n + estimateTokens(m.content), 24) > cfg.contextBudget)
        throw fault(422, 'Для этого сообщения увеличьте бюджет контекста.', 'context_budget');

      const {parsed, usage} = await request(cfg,'gm',messages,parsed=>{
        if (!nonempty(parsed?.text, 10000)) throw malformed();
        return parsed;
      });
      return {text: parsed.text.trim(), usage};
    },
    async turn(c,mode,reasons = []) {
      const cfg = retrySettings(settings(), reasons);
      const pack = turnContext(c,mode,cfg.contextBudget,cfg);

      const {parsed,usage} = await request(cfg,'gm',pack.messages,reply=>validateReply(reply,mode,c.system));
      const estimatedInput = pack.estimatedInput;
      return {reply:parsed, usage:{...usage,selectedNoteIds:pack.selected,estimatedInput}};
    },
    shouldSummarize(c,sceneEnd = false) {
      if (!readyForMemory(c) || !c.hero || c.status !== 'active') return false;
      const count = heroMessages(c).length - (c.summaryThroughCount || 0);
      return count >= 14 || ((sceneEnd === true || c.sceneEnd || c.lastSceneEnd) && count >= 4);
    },
    async summarize(c) {
      const cfg = settings();
      if (!readyForMemory(c)) throw fault(429,'Сводка отложена, чтобы сохранить квоту для ведущего.','memory_deferred');
      const extraUsage = [];
      try {
        return await recover(true, async reasons => {
          const options = retrySettings(cfg,reasons);
          const pack = summaryContext(c,options.contextBudget,options);
          if (!pack.newCount) return {summary:c.summary || '',summaryRu:c.summaryRu,through:c.summaryThrough,throughCount:c.summaryThroughCount || 0};

          const {parsed,usage} = await request(options,'memory',pack.messages,parsed=>{
            if (!nonempty(parsed?.summary,1400) || needsEnglish(parsed.summary) || !nonempty(parsed.summaryRu,1400)) throw malformed();
            return parsed;
          });
          pauses.delete(c.id);
          return {summary:parsed.summary.trim(),summaryRu:parsed.summaryRu.trim(),usage,extraUsage,through:pack.through,throughCount:pack.throughCount};
        }, error => extraUsage.push(error.usage));
      } catch (err) {
        err.extraUsage = extraUsage;
        const tomorrow = new Date(); tomorrow.setUTCHours(24,0,0,0);
        pauses.set(c.id,err.code === 'provider_quota' ? tomorrow.getTime() : Date.now() + 60_000);
        throw err;
      }
    },
  };
}

