import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const project = dirname(dirname(fileURLToPath(import.meta.url)));
const first = '1'.repeat(40), second = '2'.repeat(40), third = '3'.repeat(40);

async function until(check) {
  for (let i = 0; i < 120; i++) {
    const result = await check();
    if (result) return result;
    await delay(75);
  }
  throw new Error('Тестовый сервер не перезапустился за отведённое время.');
}

test('update installs one immutable snapshot, preserves saves, retries a broken download and rolls back a failed launch', async t => {
  const base = await mkdtemp(join(tmpdir(), 'sektor-update-'));
  const install = join(base, 'game'), origin = join(base, 'remote'), fixture = join(base, 'github.json');
  let child;
  const stop = async () => {
    if (child && child.exitCode === null && !child.signalCode) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
  };
  t.after(async () => { await stop(); await rm(base, {recursive: true, force: true, maxRetries: 5}); });
  await mkdir(install);
  for (const name of ['lib', 'public', 'server.js', 'package.json']) {
    await cp(join(project, name), join(install, name), {recursive: true});
  }
  await cp(install, origin, {recursive: true});
  const preload = join(base, 'mock-github.mjs');
  await writeFile(preload, `
    import {readFile} from 'node:fs/promises';
    import {join} from 'node:path';
    globalThis.fetch = async url => {
      const release = JSON.parse(await readFile(process.env.TEST_FIXTURE));
      const api = 'https://api.github.com/repos/Aluklir/sektor-24xx';
      if (url === api + '/commits/main') return Response.json({sha:release.sha, commit:{tree:{sha:release.sha}}});
      if (url === api + '/git/trees/' + release.sha + '?recursive=1') return Response.json({tree:release.tree});
      const prefix = 'https://raw.githubusercontent.com/Aluklir/sektor-24xx/' + release.sha + '/';
      if (!url.startsWith(prefix)) throw Error('Unexpected URL');
      if (release.damaged) return new Response('incomplete download');
      return new Response(await readFile(join(process.env.TEST_ORIGIN, url.slice(prefix.length))));
    };
  `);
  async function publish(sha, damaged = false) {
    const tree = [];
    for (const entry of await readdir(origin, {recursive: true, withFileTypes: true})) {
      if (!entry.isFile()) continue;
      const file = join(entry.parentPath, entry.name), bytes = await readFile(file);
      const oid = createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
      tree.push({path:relative(origin, file).split(sep).join('/'), sha:oid, mode:'100644', type:'blob'});
    }
    await writeFile(fixture, JSON.stringify({sha, tree, damaged}));
  }

  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const url = 'http://127.0.0.1:' + port;
  function start(...args) {
    child = spawn(process.execPath, ['--import', pathToFileURL(preload).href, 'server.js', ...args], {
      cwd: install, stdio: 'ignore',
      env: {...process.env, PORT:String(port), SECTOR_DATA_DIR:join(install, 'data'), ROUTMY_API_KEY:'',
        TEST_FIXTURE:fixture, TEST_ORIGIN:origin}
    });
  }
  const request = (path, method = 'GET', body) => fetch(url + path, {
    method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
  });
  const info = () => request('/api/update').then(r => r.json()).catch(() => null);
  const update = () => request('/api/update', 'POST', {});
  await publish(first);
  start();
  await until(info);
  assert.equal((await (await update()).json()).updated, false);
  const campaign = await (await request('/api/campaigns', 'POST', {title:'До обновления', world:'Лес', goal:'Найти реку'})).json();
  assert.ok(campaign.id);
  assert.equal((await request('/api/settings', 'PATCH', {apiKey:'local-test-key'})).status, 200);
  const config = JSON.parse(await readFile(join(origin, 'package.json')));
  await writeFile(join(origin, 'package.json'), JSON.stringify({...config, version:'2.0.0'}));
  await rm(join(origin, 'public', 'horizon.webp'));
  await publish(second, true);
  assert.equal((await update()).status, 502);
  assert.equal((await info()).revision, '');
  assert.deepEqual(await readdir(join(install, '.sektor-updates')), []);
  await publish(second);
  assert.equal((await (await update()).json()).revision, second);
  await until(async () => (await info())?.revision === second);
  assert.equal((await info()).version, '2.0.0');
  assert.equal((await request('/horizon.webp')).status, 404);
  assert.equal((await (await request('/api/campaigns/' + campaign.id)).json()).title, campaign.title);
  assert.ok((await (await request('/api/settings')).json()).configured);
  assert.equal((await (await update()).json()).updated, false);

  await writeFile(join(origin, 'server.js'), 'throw new Error("broken release");');
  await publish(third);
  assert.equal((await (await update()).json()).revision, third);
  await until(async () => (await info())?.failedRevision === third);
  assert.equal((await info()).revision, second);
  await stop();
  await until(async () => !(await info()));
  start();
  await until(async () => (await info())?.revision === second);
  assert.ok((await (await request('/api/settings')).json()).configured);

  // A git pull updates the checkout even when the launcher still points to an older download.
  await stop();
  await until(async () => !(await info()));
  await writeFile(join(install, 'package.json'), JSON.stringify({...config, version:'3.0.0'}));
  start('--from-checkout');
  await until(async () => (await info())?.version === '3.0.0');
  assert.equal((await (await request('/api/campaigns/' + campaign.id)).json()).title, campaign.title);
  await stop();
  await until(async () => !(await info()));
  start();
  await until(async () => (await info())?.version === '3.0.0');
});
