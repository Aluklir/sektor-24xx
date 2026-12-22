import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyUsage} from '../lib/ledger.js';
import {createAI} from '../lib/ai.js';
import {estimateTokens,turnContext,summaryContext} from '../lib/context.js';
import {generateLocation,publicLocation} from '../lib/terrain.js';
import {GM_INSTRUCTIONS} from '../lib/prompts.js';
import { makeSettings } from '../lib/settings.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const fixture = () => ({id:'camp',status:'active',world:'Островные города.',goal:'Найти свидетельницу.',tone:'нуар',
  hero:{id:'hero',name:'Мая',skills:[{name:'Допрос',die:8}]},draft:{},draftId:'hero',previousHeroes:[],
  memories:[{id:'clue',heroId:'hero',text:'Copper token by the arch.',tags:['token'],textRu:'У арки медный жетон.',tagsRu:['жетон'],turn:'one'},
    {id:'wrong',heroId:'predecessor',text:'Чужое тайное имя Невидимка.',tags:['жетон']}],
  lore:[{id:'official',text:'The repaired arch is open.',tags:['arch'],manual:true}],
  maps:[],messages:[],finishedTasks:[],usage:emptyUsage(),pending:{action:'Показываю жетон у арки.'}});
const fake = (body,status=200,headers={}) => new Response(JSON.stringify(body),{status,headers});
const cfg = () => ({apiKey:'sk_example_offline_fixture'});

test('edited role instructions reach the next request for each model and survive restarting settings', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'sektor-role-settings-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  let settings = makeSettings(dir, {});
  const oldStyle = settings.get().gmBehavior;
  const styles = {gmBehavior:'Веди сцену короткими диалогами.', memoryBehavior:'Группируй улики по свидетелям.'};
  const calls = [];
  const adapter = createAI({getSettings:() => ({...settings.get(), ...cfg()}), fetchImpl:async (_url, init) => {
    const {model, messages} = JSON.parse(init.body);
    const input = JSON.parse(messages[1].content);
    assert.ok(!Array.isArray(input));
    calls.push([model, input.style]);
    const reply = input.mode
      ? {kind:'scene', text:'У причала пусто.', effects:{injuries:[],conditions:[]}}
      : {summary:'The pier emptied.',summaryRu:'Причал опустел.'};
    return fake({choices:[{finish_reason:'stop', message:{content:JSON.stringify(reply)}}]});
  }});
  const c = fixture();
  c.messages.push({id:'m1', heroId:'hero', role:'gm', text:'На причале никого.'});
  await adapter.turn(c, 'action');
  settings.update(styles);
  await adapter.turn(c, 'action');
  settings = makeSettings(dir, {});
  await adapter.summarize(c);
  const {gmModel, memoryModel, gmBehavior} = settings.publicView();
  assert.equal(gmBehavior, styles.gmBehavior);
  settings.update({sameModel:true});
  settings = makeSettings(dir, {});
  const summary = await adapter.summarize(c);
  assert.equal(summary.usage.role,'memory');
  assert.deepEqual(calls, [[gmModel,oldStyle], [gmModel,styles.gmBehavior], [memoryModel,styles.memoryBehavior], [gmModel,styles.memoryBehavior]]);
  settings.update({universalModel:'demo/shared'});
  await adapter.turn(c,'action');
  await adapter.summarize(c);
  settings.update({sameModel:false});
  await adapter.turn(c,'action');
  await adapter.summarize(c);
  assert.deepEqual(calls.slice(-4).map(([id])=>id),['demo/shared','demo/shared',gmModel,memoryModel]);
});

test('configured role windows preserve chronology and never repeat the current action or verbatim notes', () => {
  const c = fixture();
  c.messages = ['player','gm','player','system','gm','player'].map((role, i) =>
    ({id: 'm'+i, heroId: 'hero', role, text: 'Ход ' + i}));
  c.messages.splice(4, 0, {...c.messages[3]});
  c.pending = {messageId:'m5', action:'Ход 5'};
  c.summary = 'До переправы оставался час.';
  c.memories.push({id:'repeat', heroId:'hero', text:'Ход 4',tags:[]});
  const read = options => JSON.parse(turnContext(c,'action',6000,options).messages[1].content);
  const withWindow = read({recentPlayer:1,recentSystem:2});
  assert.deepEqual(withWindow.recent.map(m=>m.text), ['Ход 2','Ход 3','Ход 4']);
  assert.equal(withWindow.action,'Ход 5');
  assert.equal(withWindow.recap,c.summary);
  assert.ok(withWindow.notes.length && !withWindow.notes.some(n=>n.id==='repeat'));
  assert.deepEqual(read({recentPlayer:0,recentSystem:0}).recent, []);
});

test('a scene with no sheet report is retryable instead of silently losing the narrated wound', async () => {
  const reply = {kind: 'scene', text: 'Вы ушибли руку.'};
  const adapter = createAI({getSettings: cfg, fetchImpl: async () => fake({
    choices: [{finish_reason: 'stop', message: {content: JSON.stringify(reply)}}]
  })});
  await assert.rejects(adapter.turn(fixture(), 'action'), {code: 'model_format'});
  assert.equal(adapter.observations()['google/gemini-4-hydrogen'].status,'model_format');
  reply.effects = {injuries: ['Ушиб руки'], conditions: []};
  const result = await adapter.turn(fixture(), 'action');
  assert.deepEqual(result.reply.effects, reply.effects);
});

test('GM prompt requires safe Markdown and autonomous bounded-knowledge NPCs', () => {
  assert.match(GM_INSTRUCTIONS, /Markdown/);
  assert.match(GM_INSTRUCTIONS, /limited knowledge/);
  assert.match(GM_INSTRUCTIONS, /Do not choose, speak or think for the hero/);
});

test('private knowledge and hidden geometry stay in the right channel', () => {
  const c = fixture();
  c.maps.push(generateLocation({id:'loc',terrain:'станция',seed:'1'}));
  c.currentLocationId = 'loc';
  c.previousHeroes = [{name:'Старый герой'}];
  c.finishedTasks = [{task:'Достать пропуск',heroId:'hero'}];
  const publicView = publicLocation(c.maps[0]);
  const ids = publicView.sectors.map(s => s.id);
  assert.deepEqual(ids,['p1','p2','p3']);
  assert.ok(publicView.sectors.every(s => s.links.every(id => ids.includes(id))));
  const packed = turnContext(c,'action');
  const fields = JSON.parse(packed.messages[1].content);
  assert.deepEqual(fields.completedTasks,['Достать пропуск']);
  assert.ok(fields.gmOnlyContinuity);
  assert.equal(fields.location.sectors.length,6);
  assert.ok(fields.notes.some(n => n.id === 'official' && n.manual));
  assert.ok(packed.selected.includes('clue'));
  assert.ok(!packed.messages[1].content.includes('Невидимка'));
  assert.deepEqual(generateLocation({id:'loc',terrain:'станция',seed:'1'}),c.maps[0]);
  const forest = generateLocation({id:'loc',terrain:'лес',seed:'1'});
  assert.notDeepEqual(forest.sectors.map(s => s.links),c.maps[0].sectors.map(s => s.links));
});

test('a long campaign spends fewer estimated tokens with retrieval, including summary overhead', t => {
  const c = fixture();
  let compact = 0, full = 0, summaryInput = 0;
  const observations = ['Докер поднимает воротник и показывает на ворота у воды. ', 'Из журнала исчезла страница, а лодка осталась привязанной. ', 'В доме напротив горит лампа, и плотник вспоминает свидетеля. '];
  for (let i = 1; i <= 60; i++) {
    c.pending.action = i === 60 ? 'Ищу жетон у арки.' : 'Осматриваю участок ' + i;
    const text = observations[i % observations.length].repeat(7) + ' Сцена ' + i;
    c.messages.push({id:'h'+i,heroId:'hero',role:'player',text:c.pending.action});
    c.pending.messageId = 'h'+i;
    const pack = turnContext(c,'action',6000);
    compact += pack.estimatedInput + estimateTokens(text);
    const fields = JSON.parse(pack.messages[1].content);
    full += estimateTokens(pack.messages[0].content) + estimateTokens({...fields,recent:c.messages.map(({role,text}) => ({role,text})),notes:[],recap:undefined}) + 24 + estimateTokens(text);
    c.messages.push({id:'g'+i,heroId:'hero',role:'gm',text});
    if (i % 7 === 0) {
      const sum = summaryContext(c,6000);
      c.summary = 'Докеры помогают расследованию, несколько показаний требуют проверки.';
      summaryInput += sum.messages.reduce((a,m)=>a+estimateTokens(m.content),0)+24+estimateTokens(c.summary);
      c.summaryThrough = sum.through; c.summaryThroughCount = sum.throughCount;
    }
    if (i === 60) { assert.ok(pack.selected.includes('clue')); assert.ok(pack.estimatedInput <= 6000); }
  }
  assert.ok(summaryInput>0);
  assert.ok(compact+summaryInput < full * 0.75, JSON.stringify({compact,summaryInput,full}));
  t.diagnostic('60 ходов, локальная оценка: ведущий ' + compact + ', сводки ' + summaryInput + ', полный чат ' + full);
});

test('provider is bounded to rout.my; individual malformed completions report usage to the game retry loop', async () => {
  let calls = 0;
  const adapter = createAI({getSettings:cfg, fetchImpl:async(url,init) => {
    calls++; assert.equal(url,'https://api.rout.my/v1/chat/completions'); assert.equal(init.redirect,'error');
    const body = JSON.parse(init.body); assert.equal(body.model,'google/gemini-4-hydrogen');
    assert.equal(body.response_format.type,'json_object'); assert.ok(!init.body.includes('sk_example'));
    return fake({choices:[{finish_reason:'length',message:{content:'{}'}}],usage:{prompt_tokens:42,completion_tokens:4}});
  }});
  await assert.rejects(adapter.turn(fixture(),'action'),e => e.code==='model_format' && e.usage.prompt === 42);
  assert.equal(calls,1);
});

test('incremental summary cursor does not skip unsent events, quota pauses helper across repeated calls',async()=>{
  const c = fixture();
  for (let i = 0; i < 40; i++) c.messages.push({id:String(i),heroId:'hero',role:'gm',text:'Событие в порту. '.repeat(55)+i});
  const pack = summaryContext(c,3000);
  assert.ok(pack.throughCount>0 && pack.throughCount<40);
  c.summaryThrough=pack.through; c.summaryThroughCount=pack.throughCount;
  const next = summaryContext(c,3000);
  assert.equal(JSON.parse(next.messages[1].content).messages[0].text,c.messages[pack.throughCount].text);
  let calls=0;
  const adapter=createAI({getSettings:cfg,fetchImpl:async() => {calls++; return fake({error:{code:'insufficient_quota'}},429);}});
  await assert.rejects(adapter.summarize(c),e=>e.code==='provider_quota');
  await assert.rejects(adapter.summarize(c),e=>e.code==='memory_deferred');
  assert.equal(calls,1);
  const fresh=createAI({getSettings:cfg});
  c.usage={quotaRemaining:12,history:[{at:new Date().toISOString(),quotaRemaining:12}]};
  assert.equal(fresh.shouldSummarize(c,true),false);
  c.usage.history[0].at='2000-01-01T12:00:00.000Z';
  assert.equal(fresh.shouldSummarize(c,true),true);
  c.usage.quotaObservedAt = new Date().toISOString(); // A newer HTTP 429 carried today's balance.
  assert.equal(fresh.shouldSummarize(c,true),false);
});

