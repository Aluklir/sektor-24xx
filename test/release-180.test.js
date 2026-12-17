import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../lib/game.js';
import {Store} from '../lib/store.js';
import {createAI} from '../lib/ai.js';
import {backup,restore} from '../lib/backup.js';
import {readSavings} from '../public/character.js';
import {recoveryInfo} from '../public/ui.js';
import {worldPage,wizard} from '../public/setup.js';
import {estimateTokens} from '../lib/context.js';

const coin = readSavings('Золото = 1; Серебро = 2; Медь = 4');
const draft = {name:'Ася',origin:'Порт',specialty:'Курьер',skills:[{name:'Бег',die:12}],savings:coin};
const world = {world:'Город',goal:'Письмо',difficulty:'easy',start:'  Улица.\n**Дождь.**  ',keepStart:true};
const scene = {kind:'scene',text:'Причал',effects:{injuries:[],conditions:[]},impulse:{}};
const completion = (reply,finish_reason='stop') => Response.json({usage:{prompt_tokens:7,completion_tokens:3},
  choices:[{finish_reason,message:{content:JSON.stringify(reply)}}]});
function fixture(t, respond, options = {}) {
  const store = new Store(':memory:');
  t.after(()=>store.close());
  const settings = {apiKey:'fixture',language:'ru',...options.settings};
  const requests = [];
  const ai = createAI({getSettings:()=>settings,fetchImpl:async(_url,init)=>{
    const request = JSON.parse(init.body);
    const data = JSON.parse(request.messages[1].content);
    requests.push({...request,data});
    return respond(data,requests.length);
  }});
  const game = new Game(store,ai,{getLanguage:()=>settings.language,...options.game});
  const {id} = game.create({...world,...options.world});
  const cmd = (type,args={})=>game.command(id,{type,revision:store.read(id).rev,...args});
  return {game,cmd,id,store,requests,settings};
}

test('mastery belongs to the character, locked opening is verbatim and cannot be regenerated',async t=>{
  const {game,cmd,requests,store,id} = fixture(t,()=>completion(scene));
  assert.doesNotMatch(worldPage({}),/name="power"/);
  assert.match(wizard(game.get(id),{},2,false),/name="power"/);
  assert.throws(()=>game.create({...world,start:'  '}));
  await assert.rejects(cmd('draft',{draft:{power:'invalid'}}));
  await cmd('draft',{draft:{...draft,power:'veteran',skills:[...draft.skills,{name:'Ловкость',die:12}]}});
  const c = await cmd('start');
  assert.equal(c.power,'veteran');assert.equal(c.messages[0].text,world.start);assert.equal(c.canRegenerate,false);
  await assert.rejects(cmd('regenerate'));assert.equal(requests.length,0);
  assert.deepEqual(c.hero.savings,coin);
  const copy = new Store(':memory:');t.after(()=>copy.close());restore(copy,backup(store));
  assert.deepEqual(copy.read(id).hero.savings,coin);
  await cmd('act',{text:'Ищу письмо'});
  assert.equal(requests[0].data.start,world.start);
});

test('context, length and invalid effects recover atomically with the same dice, charges and balances',async t=>{
  let dice = 0;
  const {cmd,requests} = fixture(t,(_d,n)=>{
    if (n===1) return Response.json({error:{code:'context_length_exceeded'}},{status:400});
    if (n===2) return completion({kind:'risk',text:'Мост качается',risk:{stakes:'Падение',hit:false,lethal:false,hindered:false,advantage:false}});
    if (n===3) return completion({},'length');
    if (n===4) return completion({...scene,savingsChanges:[{name:'Медь',delta:-2}],effects:{...scene.effects,credits:-200}});
    return completion({...scene,savingsChanges:[{name:'медь',delta:-2},{name:'Серебро',delta:1}]});
  },{game:{pickDie:()=>{dice++;return 6;}}});
  await cmd('start',{draft});
  const risk=await cmd('act',{text:'Пересекаю мост'});
  assert.deepEqual(risk.messages.at(-1).recovery,['context']);
  assert.ok(requests[1].max_completion_tokens<requests[0].max_completion_tokens);
  const c=await cmd('roll');
  assert.equal(dice,1);
  for(const r of requests.slice(2)) assert.deepEqual(r.data.roll,requests[2].data.roll);
  assert.deepEqual(c.hero.savings.map(r=>r.amount),[1,3,2]);
  assert.equal(c.hero.credits,2);assert.equal(c.usage.gm.calls,4);
  assert.deepEqual(c.messages.at(-1).recovery,['length','effects']);
  assert.match(recoveryInfo(c.messages.at(-1).recovery),/<details/);
  await cmd('editSavings',{savings:c.hero.savings.map((r,i)=>i===0?{...r,amount:7}:r)});
  assert.deepEqual((await cmd('undoAction')).hero.savings.map(r=>r.amount),[7,2,4]);
  await assert.rejects(cmd('editSavings',{savings:[coin[0],coin[0]]}));
  await assert.rejects(cmd('editSavings',{savings:[{name:'Медь',amount:-1}]}));
  const savings=readSavings('Доллар = 2; Цент = 5');
  assert.deepEqual((await cmd('editSavings',{savings})).hero.savings,savings);
});

test('Impulse handles oversized input without trimming the save or rerolling a hidden result',async t=>{
  let draws=0;
  const {cmd,requests}=fixture(t,(d,n)=>{
    if(d.mode==='profile') return completion({kind:'profile',stats:{},maxHp:20});
    if(d.mode==='action') return completion({kind:'risk',text:'Risk',risk:{risky:true,stakes:'Fall'}});
    if(n===3) return completion({});
    return completion({...scene,savingsChanges:[{name:'Медь',delta:2}]});
  },{world:{system:'impulse',world:'Ю'.repeat(8000)},settings:{contextBudget:3000},game:{drawImpulse:()=>{draws++;return 'ordinary';}}});
  const profile=await cmd('profile',{draft:{...draft,power:'legend'}});
  assert.deepEqual(profile.profileRecovery,['local']);assert.equal(requests[0].data.power,'legend');
  await cmd('start');assert.equal(requests.length,1);
  const c=await cmd('act',{text:'Прыгаю'});
  assert.equal(draws,1);assert.equal(c.hero.savings[2].amount,6);
  assert.equal(c.world.length,8000);assert.equal(c.messages.at(-1).critical,undefined);
  assert.ok(c.messages.at(-1).recovery.includes('format'));
  for(const r of requests) assert.ok(r.messages.reduce((n,m)=>n+estimateTokens(m.content),24)<=3000);
});

test('provider errors stop immediately, malformed answers have a bounded retry count',async t=>{
  for(const status of [401,403,429,500,503,200]) {
    const {cmd,requests,store,id}=fixture(t,()=>status===200 ? completion({}) : Response.json({error:{}},{status}));
    await cmd('start',{draft});await assert.rejects(cmd('act',{text:'Жду'}));
    assert.equal(requests.length,status===200?3:1);
    assert.equal(store.read(id).pending.action,'Жду');
    assert.equal(store.read(id).messages.length,2);
  }
});

test('English model context, localized memory and tags, manual edits and bilingual recap survive language switches',async t=>{
  const {cmd,game,store,id,settings,requests}=fixture(t,d=>{
    if(Array.isArray(d)) return completion({translations:d.map(x=>x==='Кратко'?'Be brief.':'New clue')});
    if(d.messages) return completion({summary:'A key',summaryRu:'Ключ'});
    if(d.original) return completion({text:'Письмо пришло'});
    return completion({...scene,clues:[{text:'Found the key',textRu:'Нашли ключ',tags:['key'],tagsRu:['ключ']}]});
  },{settings:{gmBehavior:'Кратко'}});
  await cmd('start',{draft});
  let c=await cmd('act',{text:'Ищу'});
  assert.equal(c.memories[0].text,'Нашли ключ');assert.deepEqual(c.memories[0].tags,['ключ']);
  assert.equal(store.read(id).memories[0].text,'Found the key');
  await cmd('summarize');assert.equal(game.get(id).summary,'Ключ');
  settings.language='en';assert.equal(game.get(id).memories[0].text,'Found the key');assert.equal(game.get(id).summary,'A key');
  settings.language='ru';await cmd('note',{kind:'memory',id:c.memories[0].id,text:'Правка'});
  c=await cmd('act',{text:'Дальше'});
  const data=requests.at(-1).data;
  assert.equal(data.recap,'A key');assert.equal(data.style,'Be brief.');assert.equal(data.notes[0].text,'New clue');
  assert.equal(c.memories[0].text,'Правка');assert.equal(c.usage.memory.calls,3);
  await cmd('regenerate');assert.equal(requests.at(-1).data.style,'Be brief.');
  for(const r of requests) assert.doesNotMatch(r.messages[0].content,/[а-яё]/i);
});
