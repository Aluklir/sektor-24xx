import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildApp} from '../server.js';
import {turnContext} from '../lib/context.js';
import {archivePage,campaignEditor,campaignMenu} from '../public/setup.js';

const draft = {name:'Олег',origin:'Север',specialty:'Воин',skills:[{name:'Бой',die:12}]};
const world = {title:'Маяк',world:'Остров',goal:'Вернуться',difficulty:'medium',start:'У моря',keepStart:true};

test('archive actions, safe editor fields and both download links', async t=>{
  const {game} = fixture(t);
  const c = game.create({...world,title:'<Север>',start:'</textarea> Море'});
  assert.doesNotMatch(campaignMenu(game.list()[0]),/data-action="new-chat"/);
  assert.doesNotMatch(campaignEditor(c),/template-hero/);
  const active = await game.command(c.id,{type:'start',revision:c.rev,draft});
  const menu = campaignMenu(game.list()[0]);
  for (const action of ['new-chat','new-character','edit-campaign','delete-confirm']) assert.ok(menu.includes('data-action="'+action+'"'));
  const editor = campaignEditor(active);
  assert.ok(editor.includes('&lt;/textarea&gt; Море'));
  for (const name of ['opening','start','world','title','difficulty','tone','goal']) assert.ok(editor.includes('name="'+name+'"'));
  for (const suffix of ['/template','/template-hero']) assert.ok(editor.includes('href="/api/campaigns/'+c.id+suffix+'"'));
  const html = archivePage(game.list().map(row=>({...row,updatedAt:null})),{});
  assert.match(html,/data-action="campaign-menu"/);
  assert.match(html,/Чат №1/);
  assert.doesNotMatch(html,/<Север>/);
});

test('edited opening wins over a late background summary and can be adapted for another hero', async t=>{
  const {game,store} = fixture(t);
  const c = game.create(world);
  const original = await game.command(c.id,{type:'start',revision:c.rev,draft});
  const snapshot = store.read(c.id);
  const edited = await game.command(c.id,{type:'editCampaign',revision:original.rev,opening:'Порт',fixed:false,keepStart:false});
  store.updateMetadata(c.id, fresh=>game.applySummary(fresh,{summary:'Obsolete',through:snapshot.openingId,count:1},snapshot));
  assert.equal(game.get(c.id).summary,'');
  const copy = game.newChat(c.id,{revision:edited.rev,withHero:false});
  assert.equal(copy.openingText,undefined);
  const next = await game.command(copy.id,{type:'start',revision:copy.rev,draft:{...draft,name:'Вера'}});
  assert.equal(next.messages[0].text,'След на песке');
  assert.equal(game.get(c.id).messages[0].text,'Порт');
});
const ai = {async turn(c,mode) {
  if (mode === 'profile') return {reply:{kind:'profile',stats:{Сила:14},maxHp:20}};
  return {reply:{kind:'scene',text:'След на песке',impulse:{},clues:[{text:'Тайная улика'}]}};
}};

function fixture(t) {
  const dataDir = mkdtempSync(join(tmpdir(),'sector-chats-'));
  const app = buildApp({dataDir,env:{},ai});
  t.after(async () => {
    if (app.server.listening) await new Promise(resolve => app.server.close(resolve));
    else app.store.close();
    rmSync(dataDir,{recursive:true,force:true});
  });
  return app;
}

for (const system of ['24xx','impulse']) test(system + ' independent chats, initial character and edited opening',async t => {
  const {game,store} = fixture(t);
  const {id} = game.create({...world,system});
  const cmd = (type,body={}) => game.command(id,{revision:game.get(id).rev,type,...body});
  if (system === 'impulse') await cmd('profile',{draft});
  const original = await cmd('start',{draft});
  await cmd('act',{text:'Осматриваюсь'});
  await cmd('editSavings',{savings:[{name:'Дублоны',amount:40}]});
  const opening = '  Ветер\n**Сумерки**  ';
  const edited = await cmd('editCampaign',{title:'Форт',world:'Город',goal:'Уйти',tone:'Мрак',opening,fixed:true,difficulty:'easy'});
  assert.equal(edited.messages[0].id,original.messages[0].id);
  assert.equal(edited.messages[0].text,opening);
  assert.equal(edited.messages.length,3);
  const saved = store.read(id);
  const chat = game.newChat(id,{revision:edited.rev,withHero:true});
  assert.notEqual(chat.id,id);
  assert.notEqual(chat.hero.id,original.hero.id);
  assert.equal(chat.hero.name,original.hero.name);
  assert.deepEqual(chat.hero.savings,[]);
  assert.deepEqual(chat.messages.map(m=>m.text),[opening]);
  assert.equal(JSON.parse(turnContext(chat,'action').messages[1].content).start,opening);
  assert.equal(chat.memories.length,0);
  const other = game.newChat(id,{revision:edited.rev,withHero:false});
  assert.equal(other.draft.name,'');
  assert.equal(other.world,'Город');
  assert.equal(other.goal,'Уйти');
  assert.equal(other.tone,'Мрак');
  assert.equal(other.openingText,opening);
  assert.deepEqual(store.read(id),saved);
  assert.throws(()=>game.newChat(id,{revision:1,withHero:false}),{status:409});
  await assert.rejects(cmd('editCampaign',{opening:' '}),{status:400});
  const undone = await cmd('undoAction');
  assert.equal(undone.title,'Форт');
  assert.equal(undone.world,'Город');
  assert.deepEqual(undone.messages.map(m=>m.text),[opening]);
});

test('HTTP templates round trip without history, private data or rejected drafts',async t=>{
  const {game,store,server} = fixture(t);
  const c = game.create({...world,keepStart:false});
  const active = await game.command(c.id,{type:'start',revision:c.rev,draft});
  const saved = store.read(c.id);
  delete saved.openingId;
  saved.messages.unshift({id:'rejected',heroId:active.hero.id,role:'gm',text:'Ошибка героя'});
  saved.secrets = [{id:'one',text:'План ведущего',tags:[]}];
  saved.draft.hidden = 'Личные данные';
  store.save(saved);
  const played = await game.command(c.id,{type:'act',revision:saved.rev,text:'Личный ход'});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const request = (path,body) => fetch('http://127.0.0.1:'+server.address().port+'/api/'+path,
    body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {});
  const path = 'campaigns/'+c.id+'/';
  for (const withHero of [true,false]) {
    const result = await request(path+(withHero?'template-hero':'template'));
    assert.equal(result.status,200);
    const file = await result.json();
    assert.equal(file.opening,'След на песке');
    assert.equal(!!file.character,withHero);
    assert.doesNotMatch(JSON.stringify(file),/Ошибка героя|План ведущего|Тайная улика|Личный ход|Личные данные|messages|usage|requests/);
    const restored = await (await request('backup',file)).json();
    const copy = game.get(restored.id);
    assert.equal(copy.messages.length,withHero?1:0);
    assert.equal(copy.hero?.name,withHero?draft.name:undefined);
    const fork = await (await request(path+'chats',{revision:played.rev,withHero})).json();
    assert.equal(fork.status,withHero?'active':'draft');
    if (!withHero) assert.equal(fork.openingText,undefined);
  }
});
