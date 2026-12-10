import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { buildApp } from '../server.js';
import { Store } from '../lib/store.js';
import { Game } from '../lib/game.js';

const world = {world: 'Портовый город', goal: 'Найти письмо'};
const ai = {turn: async () => ({reply:{kind:'scene', text:'У причала ждёт перевозчик.'}})};

test('archive deletion checks the revision and affects only the selected campaign across restart', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'sektor-archive-'));
  let server;
  async function start() {
    ({server} = buildApp({dataDir:directory, env:{}, ai}));
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
  }
  async function stop() {
    if (!server?.listening) return;
    const closed = once(server, 'close');
    server.close(); server.closeIdleConnections(); await closed;
  }
  t.after(async () => {await stop(); rmSync(directory, {recursive:true, force:true});});
  async function request(path, method = 'GET', body) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/campaigns' + path, {
      method, headers:{'Content-Type':'application/json'}, body:body && JSON.stringify(body)
    });
    return {status:response.status, data:await response.json()};
  }
  await start();
  const {data:first} = await request('', 'POST', world);
  const {data:second} = await request('', 'POST', {...world,title:'Другая кампания'});
  const path = '/' + first.id;
  const {data:changed} = await request(path+'/commands', 'POST', {type:'draft', revision:first.rev, draft:{name:'Ася'}});
  assert.equal((await request(path, 'DELETE', {revision:first.rev})).status, 409);
  assert.equal((await request(path)).data.draft.name, 'Ася');
  assert.equal((await request(path, 'DELETE', {revision:changed.rev})).status, 200);
  await stop();
  await start();
  assert.equal((await request(path)).status, 404);
  assert.deepEqual((await request('')).data.map(c => c.id), [second.id]);
  assert.deepEqual((await request('/'+second.id)).data, second);
});

test('starting skill points are enforced for novice, veteran and legend before the opening', async t => {
  const store = new Store(':memory:'); t.after(()=>store.close());
  const game = new Game(store, ai);
  for (const [power, points] of [['novice',3],['veteran',6],['legend',9]]) {
    const c = game.create({...world, power});
    const draft = {name:'Ася', specialty:'Следопыт', origin:'Порт',
      skills:Array.from({length:points}, (_,i)=>({name:'Навык '+(i+1),die:8}))};
    const cmd = skills => game.command(c.id, {type:'start', revision:c.rev, draft:{...draft, skills}});
    await assert.rejects(cmd(draft.skills.slice(1)), {status:400});
    await assert.rejects(cmd(draft.skills.map((s,i) => i===0 ? {...s,die:10}:s)), {status:400});
    const active = await cmd(draft.skills);
    assert.equal(active.status, 'active');
    assert.deepEqual(active.hero.skills, draft.skills);
  }
});
