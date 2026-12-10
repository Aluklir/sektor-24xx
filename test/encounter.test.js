import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../lib/store.js';
import { Game } from '../lib/game.js';
import { rollRisk } from '../lib/rules.js';
import { prepareEncounterRisk, resolveEncounter, rollEncounter } from '../lib/encounter.js';

const scene = {kind:'scene', text:'Сцена.', effects:{injuries:[],conditions:[]}};
const declaration = {name:'Соперник', threat:3};
const draft = {name:'Мира', origin:'Берег', specialty:'Странница', skills:[{name:'Иллюзии',die:12}]};

test('an encounter needs multiple player actions; endurance and the second exchange survive a failed resolution', async t => {
  const store = new Store(':memory:');
  t.after(() => store.close());
  const rolls = [3, 3, 2];
  let failSecond = true;
  const game = new Game(store, {async turn(c, mode) {
    if (mode === 'opening') return {reply:{...scene, survival:{hours:0}}};
    if (mode === 'action' && c.pending.action === 'Отдыхаю') return {reply:{...scene, survival:{rest:'full',meal:true}}};
    if (mode === 'action') return {reply:{kind:'risk',text:'Ставка объявлена.',risk:{
      stakes:'Потерять позицию.', combat:declaration, skill:'', hit:false, lethal:false
    }}};
    if (c.pending.roll.combat.rounds === 2 && failSecond) throw new Error('Обрыв');
    return {reply:scene};
  }}, {pickDie:sides => {
    const n = rolls.shift();
    assert.ok(n && n <= sides, 'Unexpected reroll');
    return n;
  }});
  let c = game.create({world:'Город', goal:'Пройти испытание', difficulty:'realism'});
  const cmd = async (type, extra = {}) => c = await game.command(c.id,{type, revision:c.rev, ...extra});
  await cmd('start', {draft});
  await cmd('act',{text:'Начинаю поединок'});
  await cmd('roll');
  assert.equal(c.hero.encounter.rounds, 1);
  assert.equal(c.hero.survival.fatigue, 3);
  await cmd('act',{text:'Меняю позицию'});
  await assert.rejects(cmd('roll'), /Обрыв/);
  c = game.get(c.id);
  assert.equal(c.pending.roll.endurance.value, 2);
  assert.equal(c.hero.encounter.rounds, 1);
  failSecond = false;
  await cmd('retry');
  assert.equal(c.hero.encounter, undefined);
  assert.equal(c.hero.survival.strained, true);
  assert.equal(c.messages.filter(m=>m.roll).length,2);
  assert.equal(c.messages.filter(m=>m.text.startsWith('Стойкость ·')).length,1);
  await cmd('act',{text:'Отдыхаю'});
  assert.equal(c.hero.survival.strained,false);
  assert.equal(c.hero.survival.fatigue,0);
});

test('training and power protect against minor fights; hunger is checked at elapsed-time thresholds', () => {
  const c = {hero:{skills:draft.skills}, status:'active', difficulty:'realism', power:'legend'};
  const pending = {stage:'resolution', risk:{skill:'Иллюзии', lethal:true}, roll:{outcome:'catastrophe'}};
  prepareEncounterRisk(c,pending.risk,{name:'Новичок',threat:1});
  assert.equal(pending.risk.lethal,false);
  rollEncounter(c,pending,()=>assert.fail('Unexpected endurance check'));
  resolveEncounter(c,pending,{});
  assert.equal(c.hero.survival.fatigue,0);
  resolveEncounter(c,{stage:'action'},{disengaged:true,survival:{hours:12}});
  const risk = {stage:'resolution',risk:{},roll:{outcome:'success'}};
  rollEncounter(c,risk,()=>1);
  assert.equal(risk.roll.endurance.passed,false);
  resolveEncounter(c,risk,{});
  const next = {};
  prepareEncounterRisk(c,next);
  assert.equal(next.hindered,true);
  resolveEncounter(c,{stage:'action'},{survival:{meal:true}});
  assert.equal(c.hero.survival.strained,false);
});

test('difficulty changes outcomes without changing the recorded die', () => {
  const risk = {}, hero = {skills:[]};
  const outcome = (value, difficulty) => rollRisk(risk,hero,()=>value,difficulty).outcome;
  assert.equal(outcome(4,'easy'),'success');
  assert.equal(outcome(4,'medium'),'complication');
  assert.equal(outcome(2,'medium'),'complication');
  assert.equal(outcome(2,'hard'),'catastrophe');
  assert.equal(outcome(2,'realism'),'catastrophe');
});
