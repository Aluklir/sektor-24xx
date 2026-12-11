import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {buildApp} from '../server.js';
import {developerAccess} from '../lib/developer.js';

test('developer fixtures require the owner key, run offline, and stay outside player backups', async t => {
  const dir = mkdtempSync(join(tmpdir(),'sector-dev-test-'));
  const key = randomUUID();
  const access = developerAccess(createHash('sha256').update(key).digest());
  const {server} = buildApp({dataDir:dir,env:{},access});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async () => { await new Promise(resolve=>server.close(resolve)); rmSync(dir,{recursive:true,force:true}); });
  async function request(path, body, cookie) {
    return fetch('http://127.0.0.1:'+server.address().port+'/api/'+path, {
      method:body ? 'POST' : 'GET',headers:{'Content-Type':'application/json',...(cookie && {Cookie:cookie})},
      body:body && JSON.stringify(body)
    });
  }
  assert.equal((await request('developer/open',{system:'impulse'})).status,404);
  assert.equal((await request('developer/unlock',{key:'wrong'})).status,403);
  const login = await request('developer/unlock',{key});
  const cookie = login.headers.get('set-cookie').split(';')[0];
  for (const system of ['impulse','24xx']) {
    const open = await request('developer/open',{system},cookie);
    const {id,sample} = await open.json();
    assert.equal(open.status,200);
    const path = 'campaigns/'+id;
    assert.equal((await request(path)).status,404);
    assert.equal((await request(path+'/export')).status,404);
    const c = await (await request(path,undefined,cookie)).json();
    assert.equal(c.system,system);
    assert.ok(c.map.sectors.length && c.memories.length && c.hero.name);
    const action = {type:'act',text:sample,revision:c.revision};
    assert.equal((await request(path+'/commands',action)).status,404);
    const turn = await (await request(path+'/commands',action,cookie)).json();
    assert.equal(turn.debugFixture,true);
    assert.equal(turn.messages.at(-2).text,sample);
    assert.equal((await (await request('developer/open',{system},cookie)).json()).id,id);
  }
  assert.deepEqual(await (await request('campaigns')).json(),[]);
  assert.deepEqual((await (await request('backup',undefined,cookie)).json()).campaigns,[]);
  await request('developer/lock',{},cookie);
  assert.equal((await request('developer/open',{system:'impulse'},cookie)).status,404);
});
