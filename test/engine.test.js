import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Store } from '../lib/store.js';
import { Game } from '../lib/game.js';
import { turnContext } from '../lib/context.js';
import { updateAtlas, shownMap } from '../lib/atlas.js';

const draft = { name:'Лада', specialty:'Следопыт', origin:'Слобода', skills:[{name:'Следопытство',die:12}], gear:[{name:'Плащ'}] };
const openReply = {kind:'scene',text:'Вам видны станция и сторожка.',
  map:{id:'station',name:'Станция',terrain:'station',sectors:[{id:'p6',name:'Скрытый тоннель',description:'Обход под путями',visible:false}]}};
const dangerous = { kind:'risk', text:'Лёд может проломиться. Ставка — жизнь.',
  risk:{stakes:'Смерть на 1–2, ранение на 3–4.', skill:'Следопытство', ally:'Проводник',allyDie:8,hindered:true,advantage:true,hit:true,lethal:true} };
const world = { title:'Кампания', world:'Северный город', goal:'Найти свидетеля' };
const run = (game, c, type, fields = {}) => game.command(c.id, {revision:c.rev,requestId:randomUUID(),type,...fields});

test('a growing location keeps passages, hidden facts and a bounded local context', () => {
  const campaign = {...world,id:'map',maps:[],messages:[],hero:draft};
  updateAtlas(campaign,openReply.map,true);
  updateAtlas(campaign,{currentSectorId:'annex',sectors:[{id:'annex',name:'Пристройка'}]});
  assert.deepEqual(shownMap(campaign).sectors.find(s => s.id === 'annex').links,['p1']);
  updateAtlas(campaign,{sectors:[{id:'attic',name:'Чердак',links:['annex'],visible:false}]});
  assert.ok(!JSON.stringify(shownMap(campaign)).includes('attic'));
  updateAtlas(campaign,{reveal:['attic'],currentSectorId:'attic'});
  assert.deepEqual(shownMap(campaign).sectors.find(s => s.id === 'attic').links,['annex']);
  for (let i=0;i<120;i++) {
    const id = 'room'+i;
    updateAtlas(campaign,{currentSectorId:id,sectors:[{id,name:'Зал '+i,description:'Старинный зал. '.repeat(20)}]});
  }
  const pack = turnContext(campaign,'action',4500);
  const {location} = JSON.parse(pack.messages[1].content);
  assert.equal(location.partial,true);
  assert.ok(pack.estimatedInput <= 4500);
  assert.ok(location.sectors.some(s => s.id === 'room119'));
  assert.ok(location.sectors.some(s => s.id === 'room118'));
  assert.equal(shownMap(campaign).sectors.length,125);
  assert.equal(campaign.maps[0].sectors.find(s => s.id === 'p6').description,'Обход под путями');
});

test('discovery completes in one turn using the stored secret and its original connections', async t => {
  const store = new Store(':memory:');
  t.after(() => store.close());
  let change;
  const game = new Game(store, {
    async turn(_campaign, mode) {
      if (mode === 'opening') return oneReply(openReply);
      return oneReply({ kind: 'scene', text: 'За стеной обнаружен ход.', map: change });
    }
  });
  let c = await run(game, game.create(world), 'start', { draft });
  assert.ok(c.map.sectors.every(s => s.id !== 'p6'));
  const saved = store.read(c.id).maps[0].sectors.find(s => s.id === 'p6');
  change = {id:'station', sectors:[
    {id:'p6', name:'Совсем другая тайна', description:'Иное место', links:['p1']},
    {id:'p1', links:['p6'], description:'На полу свежие следы.'},
  ], reveal:['p6'], currentSectorId:'p6'};
  c = await run(game, c, 'act', {text:'Осмотреть нишу.'});
  assert.equal(c.pending, null);
  assert.equal(c.map.currentSectorId, 'p6');
  const discovered = store.read(c.id).maps[0].sectors.find(s => s.id === 'p6');
  for (const key of ['name','description','links']) assert.deepEqual(discovered[key], saved[key]);
  assert.equal(c.map.sectors.find(s => s.id === 'p1').description, 'На полу свежие следы.');
  assert.ok(!c.map.sectors.find(s => s.id === 'p1').links.includes('p6'));
  change = { id: 'station', sectors: [{ id: 'p6', description: 'Проход освещён.' }] };
  c = await run(game, c, 'act', { text: 'Зажечь фонарь.' });
  assert.equal(c.map.sectors.find(s => s.id === 'p6').description, 'Проход освещён.');
});
function oneReply(reply) { return {reply,usage:{prompt:12,completion:4}}; }

test('a saved map expansion error can resume after upgrade without duplicating the action', async t => {
  const store = new Store(':memory:');
  t.after(() => store.close());
  const oldError = 'Ведущий попытался добавить сектор в уже установленный план.';
  const old = new Game(store,{async turn(c,mode) {
    if (mode === 'opening') return oneReply(openReply);
    throw new Error(oldError);
  }});
  const c = await run(old,old.create(world),'start',{draft});
  await assert.rejects(run(old,c,'act',{text:'Осматриваю люк.'}),/добавить сектор/);
  const game = new Game(store,{async turn() {
    return oneReply({kind:'scene',text:'За люком виден туннель.',map:{sectors:[{id:'shaft',name:'Шахта',visible:true,links:['p1']}]}});
  }});
  const pending = game.get(c.id);
  assert.doesNotMatch(pending.pending.error,/добавить сектор/);
  const done = await run(game,pending,'retry');
  assert.equal(done.pending,null);
  assert.equal(done.messages.filter(m => m.role === 'player').length,1);
  assert.ok(done.map.sectors.find(s => s.id === 'p1').links.includes('shaft'));
});

test('opening harm reaches the sheet, only the GM applies later recovery', async t => {
  const store = new Store(':memory:');
  t.after(() => store.close());
  const game = new Game(store, {
    async turn(_c, mode) {
      return oneReply(mode === 'opening'
        ? {...openReply, effects: {injuries: ['Ушиб плеча'], conditions: ['Оглушена'], credits: 5}}
        : {kind: 'scene', text: 'Звон в ушах стих.', effects: {heal: ['ушиб плеча'], clearConditions: ['Оглушена']}});
    }
  });
  let c = await run(game, game.create(world), 'start', {draft});
  assert.deepEqual(c.hero.injuries, ['Ушиб плеча']);
  assert.deepEqual(c.hero.conditions, ['Оглушена']);
  assert.equal(c.hero.credits, 2);
  const change = {kind: 'condition', operation: 'add', label: 'Устала'};
  await assert.rejects(run(game, c, 'sheetStatus', change), /Неизвестная/);
  const context = JSON.parse(turnContext(store.read(c.id), 'action').messages[1].content);
  assert.deepEqual(context.hero.conditions, ['Оглушена']);
  c = await run(game, c, 'act', {text: 'Перевожу дух.'});
  assert.deepEqual(c.hero.injuries, []);
  await assert.rejects(run(game, c, 'sheetStatus', {...change, operation: 'remove'}), /Неизвестная/);
  assert.deepEqual(game.get(c.id).hero.conditions, []);
});

test('a pre-established mystery survives across turns and stays out of the public journal until discovery', async t => {
  const store = new Store(':memory:');
  t.after(() => store.close());
  const secret = { id: 'key', text: 'Оригинал ключа зашит в плаще сторожа.', tags: ['сторож', 'плащ'] };
  let reveal = false;
  const game = new Game(store, {
    async turn(_c, mode) {
      if (mode === 'opening') return oneReply({ ...openReply, secrets: [secret] });
      if (!reveal) return oneReply({ kind: 'scene', text: 'Вы осмотрели плащ.', secrets: [{...secret, text:'Ключ под мостом.'}] });
      return oneReply({ kind: 'scene', text: 'Под подкладкой оказался ключ.', clues: [{text:secret.text}] });
    }
  });
  let c = await run(game, game.create(world), 'start', {draft});
  assert.ok(!JSON.stringify(c).includes(secret.text));
  const pack = turnContext(store.read(c.id), 'action');
  assert.equal(JSON.parse(pack.messages[1].content).gmSecrets[0].text, secret.text);
  await assert.rejects(run(game, c, 'act', {text:'Осматриваю подкладку плаща.'}), /тайну/);
  c = game.get(c.id);
  assert.equal(c.memories.length, 0);
  reveal = true;
  c = await run(game, c, 'retry');
  assert.equal(c.memories[0].text, secret.text);
});

test('local memory optimization prioritizes authored facts and removes stale scene texture without AI', async t => {
  const store = new Store(':memory:'); t.after(() => store.close());
  const game = new Game(store, { async turn(_c, mode) { return oneReply(mode === 'opening' ? openReply : {kind:'scene', text:'Продолжение.'}); } });
  let c = game.create(world);
  c = await run(game, c, 'start', {draft});
  c = await run(game, c, 'note', {kind:'memory', text:'Ключевая цель: найти свидетеля.', tags:['цель']});
  const old = store.read(c.id);
  old.messages.push({id:'old-scene', role:'gm', text:'Туман и запах мокрого камня.', heroId:old.hero.id, at:new Date().toISOString()});
  old.messages.push(...Array.from({length:10}, (_, i) => ({id:'filler-'+i, role:'gm', text:'Шум.', heroId:old.hero.id, at:new Date().toISOString()})));
  old.memories.push({id:'scene', text:'Туман и запах мокрого камня.', tags:['атмосфера'], turn:'old-scene', heroId:old.hero.id, manual:false});
  store.save(old);
  c = game.get(c.id);
  c = await run(game, c, 'optimizeMemory', {aggressive:true});
  assert.ok(c.memories.some(n => n.text.includes('Ключевая цель')));
  assert.equal(c.memories.some(n => n.id === 'scene'), false);
  assert.match(c.messages.at(-1).text, /удалено 1/);
});

test('rolled dice/defense survive failure and process restart, with one receipt for each intention', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'sektor-rules-'));
  let store = new Store(join(dir, 'saves.sqlite'));
  t.after(() => { store.close(); rmSync(dir,{recursive:true,force:true}); });
  let fail = true;
  let tries = 0;
  const ai = { async turn(c, mode) {
    if (mode === 'opening') return oneReply(openReply);
    if (mode === 'action') return oneReply(dangerous);
    tries++;
    assert.equal(c.pending.roll.best, 2);
    assert.equal(c.pending.defense.item,'Плащ');
    if (fail) throw Object.assign(new Error('Обрыв'),{status:503});
    return oneReply({kind:'scene',text:'Плащ цепляется за сваю. Вы выбираетесь из воды.',
      effects:{credits:-1,conditions:['Промокла']},clues:[{text:'Пароль Тополь',tags:['свидетель']}],map:{id:'station',reveal:['p6']}});
  }};
  let game = new Game(store, ai, {pickDie:() => 2});
  let c = game.create(world);
  await assert.rejects(run(game,c,'act',{text:'Начать'}));
  await assert.rejects(run(game,c,'start',{draft:{...draft,skills:[]}}));
  c = await run(game,c,'start',{draft});
  assert.equal(c.status,'active');
  assert.ok(!JSON.stringify(c).includes('Скрытый тоннель'));
  c = await run(game,c,'act',{text:'Перехожу лёд'});
  assert.deepEqual(c.pending.risk.pool.map(d => d.sides),[4,6,8]);
  const rollRequest = {type:'roll',revision:c.rev,requestId:randomUUID()};
  c = await game.command(c.id,rollRequest);
  assert.equal(c.pending.stage,'defense');
  assert.deepEqual((await game.command(c.id,rollRequest)).pending.roll,c.pending.roll);
  await assert.rejects(run(game,c,'defend',{item:'Плащ'}),/Обрыв/);
  c = game.get(c.id);
  assert.equal(c.pending.stage,'resolution');
  assert.equal(c.hero.credits,2);
  store.close();
  store = new Store(join(dir,'saves.sqlite'));
  game = new Game(store,ai,{pickDie:() => assert.fail('Dice were rolled twice.')});
  fail = false;
  c = await run(game,c,'retry');
  assert.equal(c.status,'active');
  assert.equal(c.hero.credits,1);
  assert.equal(c.hero.gear[0].broken,true);
  assert.equal(c.hero.injuries.length,0);
  assert.deepEqual(c.hero.conditions, ['Промокла']);
  assert.equal(c.memories.length,1);
  assert.equal(c.map.sectors.find(s => s.id === 'p6').name,'Скрытый тоннель');
  assert.equal(c.messages.filter(m => m.roll).length,1);
  assert.equal(tries,2);
  await assert.rejects(run(game,c,'retry'));
});

test('invalid model effects roll back together; a mission awards a single local increase', async t => {
  const store = new Store(':memory:'); t.after(() => store.close());
  let bad = true;
  const ai = { async turn(c,mode) {
    if (mode === 'opening') return oneReply(openReply);
    return oneReply({kind:'scene',text:'Свидетель найден.',clues:[{text:'Синяя шапка'}],effects:bad ? {credits:-400} : {},
      task:{name:'Свидетель',options:[{name:'Связи',reason:'Нашла двух посредников'}]}});
  }};
  const game = new Game(store,ai,{pickDie:() => 3});
  let c = game.create(world);
  c = await run(game,c,'start',{draft});
  await assert.rejects(run(game,c,'act',{text:'Ищу свидетеля'}));
  c = game.get(c.id);
  assert.equal(c.memories.length,0); assert.equal(c.hero.credits,2);
  bad=false; c = await run(game,c,'retry');
  assert.equal(c.hero.credits,5); assert.equal(c.advancement.task,'Свидетель');
  c = await run(game,c,'advance',{name:'Связи'});
  assert.equal(c.hero.skills.find(s => s.name === 'Связи').die,8);
  c = await run(game,c,'act',{text:'Повторно говорю со свидетелем'});
  assert.equal(c.advancement,null); assert.equal(c.hero.credits,5);
});

test('in-flight duplicate command, mortality and independent successor knowledge', async t => {
  const store = new Store(':memory:'); t.after(() => store.close());
  let finish;
  let calls = 0;
  const ai = {async turn(c,mode) {
    if (mode==='opening') return oneReply(openReply);
    if (mode==='action') {
      calls++;
      await new Promise(resolve => { finish=resolve; });
      return oneReply(dangerous);
    }
    return oneReply({kind:'scene',text:'Лёд уходит из-под ног.'});
  }};
  const game = new Game(store,ai,{pickDie:() => 1});
  let c=game.create(world);
  c=await run(game,c,'start',{draft});
  c=await run(game,c,'note',{kind:'memory',text:'УникальныйПарольТайги'});
  const action={type:'act',text:'Иду на лёд',revision:c.rev,requestId:randomUUID()};
  const first=game.command(c.id,action);
  assert.equal((await game.command(c.id,action)).pending.stage,'action');
  await assert.rejects(run(game,c,'act',{text:'Другой ход'}));
  finish(); c=await first;
  assert.equal(calls,1);
  c=await run(game,c,'roll'); c=await run(game,c,'defend');
  assert.equal(c.status,'dead');
  c=await run(game,c,'successor');
  c=await run(game,c,'start',{draft:{...draft,name:'Пётр'}});
  assert.equal(c.previousHeroes.length,1);
  const context=turnContext(store.read(c.id),'action',6000);
  assert.ok(!JSON.stringify(context).includes('УникальныйПарольТайги'));
});

test('a slow summary cannot delay the next turn, overwrite its state or change its revision', async t => {
  const store = new Store(':memory:'); t.after(() => store.close());
  let finishSummary, finishTurn, calls = 0;
  const ai = {
    async turn(c, mode) {
      if (mode === 'opening') return oneReply(openReply);
      if (++calls === 2) await new Promise(resolve => { finishTurn = resolve; });
      return oneReply({kind:'scene',text:'Прошли к реке.',sceneEnd:calls === 1});
    },
    shouldSummarize(c, boundary) { return boundary; },
    async summarize(c) {
      await new Promise(resolve => { finishSummary = resolve; });
      return {summary:'Первое наблюдение',through:c.messages[0].id,usage:{prompt:18,completion:8}};
    }
  };
  const game = new Game(store,ai);
  let c = game.create(world); c = await run(game,c,'start',{draft});
  c = await run(game,c,'act',{text:'Куда идёт река?'});
  assert.equal(typeof finishSummary,'function');
  assert.equal(c.summary,'');
  const pending = run(game,c,'act',{text:'Иду дальше'});
  finishSummary();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(game.get(c.id).pending.stage,'action');
  finishTurn(); c = await pending;
  const fresh = game.get(c.id);
  assert.equal(c.rev, fresh.rev);
  assert.equal(fresh.summary,'Первое наблюдение');
  assert.equal(fresh.summaryThroughCount,1);
  assert.equal(fresh.messages.filter(m => m.role === 'player').length,2);
  assert.equal(fresh.usage.memory.calls,1);
});
