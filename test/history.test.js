import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Game } from '../lib/game.js';
import { Store } from '../lib/store.js';
import { createAI } from '../lib/ai.js';

const draft = {name:'Ася', origin:'Порт', specialty:'Курьер', skills:[{name:'Лазание', die:12}]};
const opening = {kind:'scene', text:'Мост под охраной.'};
const request = (c, type, extra = {}) => ({revision:c.rev, requestId:randomUUID(), type, ...extra});

test('regeneration keeps the actual roll, rewards and facts and only commits complete prose', async t => {
  const store = new Store(':memory:'); t.after(() => store.close());
  let rolls = 0, rewrites = 0, bad = false;
  const game = new Game(store, {
    async turn(_c, mode) {
      if (mode === 'opening') return {reply:opening};
      if (mode === 'action') return {reply:{kind:'risk', text:'Курьер рискует потерять письмо.', risk:{stakes:'На 1–2 письмо потеряется.', skill:'Лазание'}}};
      return {reply:{kind:'scene', text:'Письмо у адресата.', lore:[{text:'Мост открыт'}],
        task:{name:'Доставка', options:[{name:'Ловкость', reason:'Быстро добежала'}]}}};
    },
    async rephrase(_c, msg) {
      rewrites++;
      assert.equal(msg.text, 'Письмо у адресата.');
      if (bad) throw Object.assign(new Error('Нет связи'), {status:503});
      return {text:'Адресат держит письмо.', usage:{prompt:22, completion:9}};
    }
  }, {pickDie:() => {rolls++; return 6;}});
  let c = game.create({world:'Порт',goal:'Доставка',difficulty:'hard'});
  const cmd = async (type,extra) => {c = await game.command(c.id, request(c,type,extra));};
  await cmd('start',{draft}); await cmd('act',{text:'Бегу по мосту'}); await cmd('roll');
  const saved = structuredClone(c);
  assert.ok(c.canRegenerate && !c.canUndoAction);
  bad = true; await assert.rejects(cmd('regenerate'), /Нет связи/); c = game.get(c.id);
  assert.deepEqual(c.messages, saved.messages);
  bad = false;
  const regen = request(c,'regenerate');
  c = await game.command(c.id, regen);
  c = await game.command(c.id, regen);
  assert.equal(rolls,2); assert.equal(rewrites,2);
  assert.deepEqual(c.advancement, saved.advancement);
  assert.deepEqual(c.hero, saved.hero);
  assert.deepEqual(c.lore, saved.lore);
  const old = saved.messages.findLast(m=>m.role==='gm');
  old.text = 'Адресат держит письмо.';
  assert.deepEqual(c.messages,saved.messages);
  await assert.rejects(cmd('undoAction'), /недоступна/);
});

test('undo restores the prior world including hidden fields, invalidates a late summary and preserves receipts', async t => {
  const store = new Store(':memory:'); t.after(() => store.close());
  let finishSummary;
  const game = new Game(store, {
    async turn(_c,mode) {
      if (mode === 'opening') return {reply:opening};
      return {reply:{kind:'scene',text:'Ворота открыты.', sceneEnd:true, effects:{credits:2, injuries:['Ушиб']},
        secrets:[{id:'gate',text:'Пропуск под порогом.'}], clues:[{text:'У ворот след.'}]}, usage:{prompt:15}};
    },
    summarize(c) {
      return new Promise(resolve => {finishSummary = () => resolve({summary:'Отменённая версия',through:c.messages.at(-1).id,usage:{prompt:8}});});
    }
  });
  let c = game.create({world:'Порт',goal:'Письмо',difficulty:'medium'});
  c = await game.command(c.id,request(c,'start',{draft}));
  const before = structuredClone(c);
  const action = request(c,'act',{text:'Открываю ворота.'});
  c = await game.command(c.id,action);
  assert.ok(c.canUndoAction);
  assert.ok(!JSON.stringify(c).includes('Пропуск под порогом.'));
  assert.ok(!('undoPoint' in c));
  c = await game.command(c.id,request(c,'note',{kind:'memory',text:'Моя заметка'}));
  c = await game.command(c.id,request(c,'undoAction'));
  finishSummary(); await new Promise(resolve=>setImmediate(resolve)); c = game.get(c.id);
  assert.deepEqual(c.hero,before.hero); assert.deepEqual(c.messages,before.messages);
  assert.deepEqual(c.memories.map(n=>[n.text,n.turn]),[['Моя заметка',null]]);
  assert.equal(c.summary,before.summary); assert.ok(!store.read(c.id).secrets?.length);
  assert.equal(c.usage.gm.prompt,15); assert.equal(c.usage.memory.prompt,8);
  assert.equal(c.canUndoAction,false);
  assert.deepEqual((await game.command(c.id,action)).messages, before.messages);
});

test('the regeneration adapter uses the selected GM style and excludes private world data', async () => {
  const msg = {role:'gm', heroId:'hero', text:'Ворота открылись.'};
  const c = {hero:{id:'hero',name:'Ася'},messages:[{role:'player',heroId:'hero',text:'Открываю'},msg], secrets:[{text:'секретный пароль'}]};
  let payload;
  const ai = createAI({getSettings:()=>({apiKey:'local-test',gmBehavior:'Be concise.'}),fetchImpl:async(_url, init)=>{
    payload = JSON.parse(init.body);
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({text:'Ворота открыты.',effects:{credits:99}})}}]});
  }});
  const result = await ai.rephrase(c,msg);
  assert.equal(result.text,'Ворота открыты.'); assert.ok(!('effects' in result));
  assert.match(JSON.stringify(payload.messages), /Be concise/);
  assert.doesNotMatch(JSON.stringify(payload.messages), /секретный пароль/);
});
