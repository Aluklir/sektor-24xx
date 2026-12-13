import test from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../lib/store.js';
import {Game} from '../lib/game.js';
import {createAI} from '../lib/ai.js';
import {turnContext} from '../lib/context.js';
import {updateAtlas} from '../lib/atlas.js';
import {attackCritChance, attackCritical, impulseOutcome, impulseRisk, beginImpulse, impulseEffects} from '../lib/impulse.js';
import {impulseSheet, impulseWizard, readStats, statsEditor} from '../public/impulse.js';

test('oversized draft recovery, large combat numbers and critical chance survive retries', async t => {
  const store = new Store(':memory:');
  t.after(()=>store.close());
  let events = 0, attacks = 0, resolutions = 0, openings = 0;
  const ai = {checkContext:createAI().checkContext, async turn(c,mode) {
    const input = JSON.parse(turnContext(c,mode).messages[1].content);
    if (mode === 'profile') return {reply:{kind:'profile',maxHp:2000,stats:{}}};
    if (mode === 'opening') {
      openings++;
      return {reply:{kind:'scene',text:'Hall',impulse:{}}};
    }
    if (mode === 'action') return {reply:{kind:'risk',text:'Danger',risk:{stakes:'Danger',attack:true,risky:true}}};
    assert.equal(input.outcome,'criticalSuccess');
    assert.equal(input.attackCritical,true);
    if (!resolutions++) throw new Error('offline');
    return {reply:{kind:'scene',text:'Hit',impulse:{equipment:[{name:'Vest',armor:120},{name:'Staff',damage:300}],
      hit:{base:320,armor:'Vest'},opponents:[{name:'Golem',max:5000,weapon:'Staff',armor:150,fromAttack:true},
        {name:'Shade',max:2000,damage:200}]}}};
  }};
  let game = new Game(store,ai,{drawImpulse:()=>{
    events++;
    return impulseOutcome(95);
  },drawAttack:chance=>{
    attacks++;
    assert.equal(chance,70);
    return true;
  }});
  const {id} = game.create({system:'impulse',difficulty:'medium',world:'MMO',goal:'Explore'});
  const cmd = (type,data={}) => game.command(id,{type,revision:store.read(id).rev,...data});
  await cmd('profile',{draft:{name:'Ada',origin:'Scout'}});
  const stats = Object.fromEntries(Array.from({length:80},(_,i)=>['Я'.repeat(72)+i,i]));
  await assert.rejects(cmd('start',{draft:{stats,statNotes:'Ю'.repeat(1600)}}),{code:'context_budget'});
  assert.equal(store.read(id).pending,null);
  assert.deepEqual(store.read(id).draft.stats,stats);
  assert.equal(openings,0);
  assert.match(impulseWizard(game.get(id),false),/id="impulse-start"/);
  await cmd('start',{draft:{stats:{'Шанс критического удара, %':70},statNotes:''}});
  await assert.rejects(cmd('act',{text:'Attack'}),/offline/);
  game = new Game(store,ai,{drawImpulse:assert.fail,drawAttack:assert.fail});
  await cmd('retry');
  const c = store.read(id);
  assert.deepEqual([events,attacks,resolutions],[1,1,2]);
  assert.equal(c.messages.at(-1).critical,'criticalSuccess');
  assert.equal(game.get(id).messages.at(-1).critical,undefined);
  assert.equal(c.hero.hp,1800);
  assert.deepEqual(c.director.opponents.map(o=>o.hp),[4550,1800]);
  const before = store.read(id);
  await assert.rejects(cmd('editStats',{stats,statNotes:'Ю'.repeat(1600)}),{code:'context_budget'});
  assert.deepEqual(store.read(id),before);
});

test('failed openings can return to the draft, including provider context failures', async t => {
  const store = new Store(':memory:');
  t.after(()=>store.close());
  let failure = new Error('offline');
  const game = new Game(store,{async turn(_c,mode) {
    if (mode === 'profile') return {reply:{kind:'profile',stats:{body:4}}};
    throw failure;
  }});
  const {id} = game.create({system:'impulse',world:'World',goal:'Explore'});
  const cmd = (type,data={}) => game.command(id,{type,revision:store.read(id).rev,...data});
  await cmd('profile',{draft:{name:'Ada',origin:'Scout'}});
  await assert.rejects(cmd('start'),/offline/);
  assert.match(impulseWizard(game.get(id),false),/editImpulseDraft/);
  await cmd('editImpulseDraft');
  assert.equal(store.read(id).pending,null);
  assert.equal(store.read(id).draft.stats.body,4);
  failure = Object.assign(new Error('context'),{code:'provider_context',status:422});
  await assert.rejects(cmd('start'),{code:'provider_context'});
  assert.equal(store.read(id).pending,null);
  assert.match(impulseWizard(game.get(id),false),/id="impulse-start"/);
});

test('optional attack critical chance is independent of fixed hidden action outcomes', () => {
  for (const name of ['Шанс критического удара, %','Шанс крита, %','Critical hit chance (%)','Crit chance, %']) {
    assert.equal(attackCritChance({[name]:7.5}),7.5);
  }
  assert.equal(attackCritChance({body:4}),null);
  assert.equal(attackCritChance({'Шанс критического успеха, %':70}),null);
  assert.equal(attackCritical(0,0),false);
  assert.equal(attackCritical(100,999999),true);
  assert.equal(attackCritical(7.5,74999),true);
  assert.equal(attackCritical(7.5,75000),false);
  const c = {draft:{stats:{'Шанс крита, %':100}},difficulty:'medium',pending:{}};
  beginImpulse(c);
  impulseRisk(c,{risk:{stakes:'Danger'}},()=>impulseOutcome(0),assert.fail);
  assert.equal(c.pending.outcome,'criticalFailure');
  assert.equal(c.pending.attackCritical,undefined);
  c.pending = {};
  impulseRisk(c,{risk:{stakes:'Safe attack',attack:true,risky:false}},assert.fail);
  assert.equal(c.pending.outcome,'ordinary');
  assert.equal(c.pending.attackCritical,true);
  impulseEffects(c,{opponents:[{name:'Miss',max:100,damage:0,fromAttack:true},
    {name:'Hit',max:100,damage:20,armor:5,fromAttack:true},{name:'Other',max:100,damage:20}]},c.pending);
  assert.deepEqual(c.director.opponents.map(o=>o.hp),[100,65,80]);
  c.pending = {};
  c.hero.stats = {};
  impulseRisk(c,{risk:{stakes:'Attack',attack:true}},()=>impulseOutcome(99),assert.fail);
  assert.equal(c.pending.outcome,'criticalSuccess');
  assert.equal(c.pending.attackCritical,undefined);
});

test('unique rewards, repeated spending, and colliding translated labels', () => {
  const stats = {body:4,Тело:55};
  assert.match(statsEditor({stats}),/body = 4\s+Тело = 55/);
  assert.deepEqual(readStats('body = 4\nТело = 55',stats),stats);
  assert.throws(()=>readStats('body = 4\nТело = 55',{body:4}));
  const c = {draft:{stats,talents:[]},difficulty:'medium'};
  beginImpulse(c);
  assert.match(impulseSheet(c),/body/);
  assert.match(impulseSheet(c),/Тело/);
  assert.match(impulseSheet(c),/>55</);
  const reward = {stat:'Опыт',delta:50,reason:'Quest',awardId:'q1'};
  const apply = (...statChanges) => impulseEffects(c,{statChanges},{});
  apply(reward,reward);
  apply({...reward,reason:'Quest completed'},{...reward,awardId:'q2'});
  const spend = {...reward,delta:-10};
  apply(spend,spend);
  assert.equal(c.hero.stats.Опыт,80);
  const discovery = {stat:'Опыт',delta:150,reason:'Открытие тайника'};
  apply(discovery);
  apply(discovery);
  assert.equal(c.hero.stats.Опыт,230);
  impulseEffects(c,{growth:{stat:'body',reason:'Training'}},{});
  impulseEffects(c,{growth:{stat:'body',reason:'Training'}},{});
  assert.equal(c.hero.stats.body,5);
});

test('new wings retain explicit entrances and repeated patches preserve passages',()=>{
  const c = {id:'test',maps:[]};
  updateAtlas(c,{id:'city',currentSectorId:'hall',sectors:[{id:'hall',visible:true,links:['porch','crypt']},
    {id:'porch',visible:true},{id:'crypt',visible:false}]});
  const links = id => c.maps[0].sectors.find(s=>s.id===id).links;
  updateAtlas(c,{reveal:['crypt'],currentSectorId:'stairs',sectors:[{id:'stairs',links:['crypt']}]});
  assert.deepEqual(links('stairs'),['crypt']);
  updateAtlas(c,{currentSectorId:'b',sectors:[{id:'a',visible:true,links:['b']},{id:'b'}]});
  assert.ok(links('b').includes('stairs'));
  const patch = {sectors:[{id:'hall',links:['stairs']},{id:'stairs',visible:true}]};
  updateAtlas(c,patch);
  const before = structuredClone(c);
  updateAtlas(c,patch);
  assert.deepEqual(c,before);
  assert.ok(links('hall').includes('porch'));
  updateAtlas(c,{sectors:[{id:'hall',removeLinks:['stairs']}]});
  assert.ok(!links('stairs').includes('hall') && !links('hall').includes('stairs'));
  updateAtlas(c,{sectors:[{id:'hidden-a',links:['hidden-b']},{id:'hidden-b'}]});
  updateAtlas(c,{reveal:['hidden-a','hidden-b']});
  assert.ok(links('hidden-a').includes('b'));
  assert.ok(links('hidden-b').includes('hidden-a'));
});

test('large maps and prior locations fit alongside recent messages',()=>{
  const c = {system:'impulse',hero:{id:'h'},maps:[],messages:[],pending:{action:'Explore'}};
  updateAtlas(c,{id:'city',currentSectorId:'s0',sectors:Array.from({length:150},(_,i)=>({id:'s'+i,
    name:'Комната '+i,visible:true,description:'зал '.repeat(200),links:i?[]:['s1']}))});
  for(let i=0;i<16;i++) c.maps.push({id:'old'+i,name:'Город'.repeat(30)});
  for(let i=0;i<80;i++) c.messages.push({heroId:'h',id:String(i),role:i%2?'gm':'player',text:'Длинный текст '.repeat(90)});
  for(const [budget,n] of [[6000,10],[3500,40]]) {
    const pack = turnContext(c,'action',budget,{recentPlayer:n,recentSystem:n});
    const input = JSON.parse(pack.messages[1].content);
    assert.ok(pack.estimatedInput<=budget);
    assert.equal(input.location.sectors[0].id,'s0');
    if(n===10) {
      assert.equal(input.recent.length,20);
      assert.ok(input.location.sectors.some(s=>s.id==='s1'));
    }
  }
});

test('a growing Impulse campaign continues beyond ten turns with both memory windows at ten', async t => {
  const store = new Store(':memory:');
  t.after(()=>store.close());
  let completed = 0;
  const game = new Game(store,createAI({
    getSettings:()=>({apiKey:'offline-test',recentPlayer:10,recentSystem:10}),
    fetchImpl:async (_url,request) => {
      const input = JSON.parse(JSON.parse(request.body).messages[1].content);
      let reply;
      if (input.mode === 'profile') reply = {kind:'profile',stats:{Опыт:0},maxHp:2000};
      else if (input.mode === 'opening') reply = {kind:'scene',text:'Начало',impulse:{},map:{id:'city',currentSectorId:'s0',
        sectors:Array.from({length:150},(_,i)=>({id:'s'+i,name:'Комната '+i,visible:true,
          description:'Старинный зал. '.repeat(20),links:i?['s'+(i-1)]:[]}))}};
      else {
        assert.equal(input.mode,'action');
        if (completed >= 10) assert.equal(input.recent.length,20);
        completed++;
        reply = {kind:'scene',text:'Герой исследует комнаты. '.repeat(60),impulse:{},
          map:{currentSectorId:'extra'+completed,sectors:[{id:'extra'+completed,name:'Пристройка '+completed}]}};
      }
      return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(reply)}}]}));
    }
  }));
  // Keep this regression focused on the GM's bounded context, without a summary job.
  game.ai.shouldSummarize = () => false;
  const {id} = game.create({system:'impulse',world:'ЛитРПГ',goal:'Исследовать город'});
  const cmd = (type,data={}) => game.command(id,{type,revision:store.read(id).rev,...data});
  await cmd('profile',{draft:{name:'Ада',origin:'Исследователь'}});
  await cmd('start');
  for (let i=0;i<15;i++) {
    const c = await cmd('act',{text:'Осматриваю следующий зал. '.repeat(30)});
    assert.equal(c.pending,null);
  }
  assert.equal(completed,15);
  assert.equal(store.read(id).maps[0].sectors.length,165);
});
