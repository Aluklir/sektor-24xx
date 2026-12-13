import test from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../lib/store.js';
import {Game} from '../lib/game.js';
import {backup, restore} from '../lib/backup.js';
import {beginImpulse, impulseEffects, impulseOutcome} from '../lib/impulse.js';
import {turnContext} from '../lib/context.js';
import {impulseSheet, impulseWizard, readStats} from '../public/impulse.js';

test('Impulse keeps world-specific stats across editing, expansion, backup and undo', async t => {
  const store = new Store(':memory:');
  const copy = new Store(':memory:');
  t.after(() => {store.close(); copy.close();});
  const seen = [];
  const ai = {async turn(c,mode) {
    seen.push(JSON.parse(turnContext(c,mode).messages[1].content));
    if (mode === 'profile') return {reply:{kind:'profile',stats:{Уровень:6,Опыт:1200},maxHp:240,talents:['Чтение рун']}};
    if (mode === 'opening') return {reply:{kind:'scene',text:'Площадь',impulse:{},map:{id:'city',sectors:[
      {id:'square',name:'Площадь',visible:true,links:['inn','vault']},
      {id:'inn',name:'Таверна',visible:true},{id:'vault',name:'Тайник',visible:false}]}}};
    return {reply:{kind:'scene',text:'За люком лестница.',map:{currentSectorId:'stairs',sectors:[
      {id:'square',links:['stairs']},{id:'stairs',name:'Лестница'},{id:'cellar',name:'Погреб',links:['stairs'],visible:false}]},
      impulse:{statChanges:[{stat:'опыт',delta:125,reason:'Открытие'},{stat:'Шанс крита, %',delta:0.2,reason:'Награда'}]}}};
  }};
  const game = new Game(store,ai);
  let c = game.create({system:'impulse',power:'novice',world:'ЛитРПГ',goal:'Открыть люк'});
  const cmd = async (type,data={}) => c = await game.command(c.id,{type,revision:c.rev,...data});
  await cmd('profile',{draft:{name:'Мэтт',origin:'Странник',statNotes:'Получает опыт за исследования.'}});
  assert.equal(seen[0].power,undefined);
  assert.match(seen[0].hero.statNotes,/исследования/);
  assert.doesNotMatch(impulseWizard(c,false),/name="body"|name="mind"|name="agility"/);
  const stats = readStats('Уровень = 7\nОпыт = 1280\nШанс крита, % = 2,1\nРепутация = -15',c.draft.stats);
  await cmd('start',{draft:{stats}});
  assert.deepEqual(seen[1].hero.stats,stats);
  assert.equal(c.hero.hp,240);
  await cmd('editStats',{stats:{...stats,Опыт:2000},statNotes:'Учится у наставника.'});
  await cmd('act',{text:'Открываю люк'});
  assert.equal(seen[2].hero.stats.Опыт,2000);
  assert.equal(seen[2].hero.statNotes,'Учится у наставника.');
  assert.equal(c.pending,null);
  assert.equal(c.map.currentSectorId,'stairs');
  assert.deepEqual(c.map.sectors.find(s => s.id === 'stairs').links,['square']);
  assert.deepEqual(new Set(c.map.sectors.find(s => s.id === 'square').links),new Set(['inn','stairs']));
  assert.doesNotMatch(JSON.stringify(c.map),/vault|cellar/);
  assert.equal(c.hero.stats.Опыт,2125);
  assert.equal(c.hero.stats['Шанс крита, %'],2.3);
  assert.match(impulseSheet(c),/2125/);
  assert.ok(c.messages.at(-1).changes.includes('Опыт 2000 → 2125'));
  assert.equal(restore(copy,backup(store)).added,1);
  assert.deepEqual(new Game(copy,ai).get(c.id).hero,c.hero);
  await cmd('editStats',{stats:{...c.hero.stats,Удача:34},statNotes:'Новое описание'});
  await cmd('undoAction');
  assert.deepEqual(c.hero.stats,{...stats,Опыт:2000,Удача:34});
  assert.equal(c.hero.statNotes,'Новое описание');
  assert.equal(c.map.currentSectorId,'square');
  await cmd('editStats',{stats:{},statNotes:'Только текст'});
  assert.deepEqual(game.get(c.id).hero.stats,{});
  assert.throws(() => readStats('Сила = 1\nсила = 2',{}));
  assert.throws(() => readStats('Сила = ',{}));
});

test('Impulse biography, retry, NPC continuity, hidden state, advancement and undo', async t => {
  const store = new Store(':memory:');
  t.after(() => store.close());
  let rolls = 0, resolution = 0;
  const ai = {async turn(c, mode) {
    const pack = turnContext(c, mode);
    assert.match(pack.messages[0].content, /Impulse/);
    assert.doesNotMatch(pack.messages[0].content, /d12/);
    const replies = {
      profile:{kind:'profile',stats:{body:4,agility:3,mind:6},talents:['Telepathy'],explanation:'A trained medic.'},
      opening:{kind:'scene',text:'You hear a signal.',map:{id:'station',sectors:[{id:'p6',name:'Service hatch',visible:false}]},
        impulse:{resources:[{name:'Psi',max:6,recovery:'Meditate'}],
        abilities:[{resource:'Psi',name:'Listen',cost:2}],equipment:[{name:'Vest',armor:2,coverage:'chest'}]}},
      action:{kind:'risk',text:'Danger',risk:{stakes:'Detection',severe:true,safeguard:'A familiar voice'}},
      resolution:{kind:'scene',text:'A friend hears you.',map:{id:'station',sectors:[{id:'p6',name:'New hatch',visible:true}]},
        impulse:{uses:[{resource:'Psi',name:'Listen'}],hit:{base:4,armor:'Vest'},
        opponents:[{name:'Watcher',max:8,damage:2,condition:'limps'}],rescued:true,growth:{stat:'mind',reason:'Training'},
        goal:'Locate the scout'}}
    };
    if (mode === 'resolution' && !resolution++) throw new Error('offline');
    return {reply:replies[mode]};
  }};
  const game = new Game(store,ai,{drawImpulse:() => {rolls++; return 'criticalFailure';}});
  let c = game.create({system:'impulse',difficulty:'medium',world:'Orbital',goal:'Find the scout'});
  const cmd = async (type,data={}) => c = await game.command(c.id,{type,revision:c.rev,...data});
  await cmd('profile',{draft:{name:'Ada',origin:'Station medic',appearance:'Green eyes'}});
  assert.match(impulseWizard(c,false),/Green eyes/);
  await cmd('start',{draft:{appearance:'Silver hair',stats:{body:5,agility:3,mind:6}}});
  assert.equal(c.hero.hp,12);
  assert.match(impulseSheet(c),/Silver hair/);
  await assert.rejects(cmd('act',{text:'Listen for the scout'}),/offline/);
  c = game.get(c.id);
  assert.equal(c.pending.stage,'resolution');
  assert.equal(c.hero.resources[0].value,6);
  await cmd('retry');
  assert.equal(c.pending,null);
  assert.equal(c.map.sectors.find(s => s.id === 'p6').name,'Service hatch');
  assert.equal(rolls,1);
  assert.equal(c.hero.resources[0].value,4);
  assert.equal(c.hero.hp,10);
  assert.equal(c.hero.stats.mind,7);
  assert.equal(c.messages.at(-1).critical,undefined);
  assert.equal(store.read(c.id).messages.at(-1).critical,'criticalFailure');
  assert.equal(store.read(c.id).director.opponents[0].hp,6);
  assert.equal(store.read(c.id).director.chances,1);
  assert.ok(!JSON.stringify(c).includes('familiar voice'));
  assert.ok(!c.director);
  assert.match(impulseSheet(c),/Psi/);
  await cmd('undoAction');
  assert.equal(c.hero.resources[0].value,6);
  assert.equal(c.hero.hp,12);
  assert.equal(c.hero.stats.mind,6);
  assert.equal(store.read(c.id).director.opponents.length,0);
});

test('realism tracks story time, coverage, injuries and recovery', () => {
  const c = {draft:{stats:{body:4,agility:4,mind:4}}, draftId:'a',difficulty:'realism',finishedTasks:[]};
  beginImpulse(c);
  const apply = data => impulseEffects(c,data,{});
  apply({equipment:[{name:'Vest',armor:2,coverage:'torso'}],hit:{base:4,armor:'Vest'},hours:12,injuries:['Hurt shoulder']});
  assert.equal(c.hero.hp,9);
  assert.equal(c.hero.hoursAwake,12);
  apply({safeNight:true,hours:8});
  assert.equal(c.hero.hp,9);
  assert.equal(c.hero.hoursAwake,0);
  apply({safeNight:true,treated:true});
  assert.equal(c.hero.hp,10);
  apply({safeNight:true,meal:true,healed:['Hurt shoulder']});
  assert.equal(c.hero.hp,12);
  assert.equal(c.hero.hoursHungry,0);
});

test('the Impulse percentile has exactly five outcomes at each extreme', () => {
  const outcomes = Array.from({length:100},(_,i)=>impulseOutcome(i));
  assert.equal(outcomes.filter(x=>x==='criticalFailure').length,5);
  assert.equal(outcomes.filter(x=>x==='criticalSuccess').length,5);
});

test('archive and legacy backups restore drafts, preserve newer saves and skip repeated imports', t => {
  const a = new Store(':memory:'), b = new Store(':memory:');
  t.after(()=>{a.close();b.close();});
  const game = new Game(a,{});
  const c = game.create({world:'A',goal:'B'});
  const original = game.export(c.id);
  delete original.campaign.system;
  assert.equal(restore(b, original).added,1);
  assert.equal(restore(b, original).skipped,1);
  const older = backup(b);
  const current = b.read(c.id);
  current.title = 'New title';
  b.save(current);
  assert.equal(restore(b, older).added,1);
  assert.equal(restore(b, older).skipped,1);
  assert.equal(b.read(c.id).title,'New title');
  assert.equal(b.list().length,2);
  assert.throws(()=>restore(b,{...older,campaigns:[older.campaigns[0],{}]}));
  assert.equal(b.list().length,2);
});

