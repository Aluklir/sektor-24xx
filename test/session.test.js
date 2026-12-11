import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { buildApp } from '../server.js';

const hero = {
  name: 'Лада', origin: 'Речной квартал', specialty: 'Курьер',
  appearance: 'Шрам над бровью', traits: ['Узнаёт лодки по звуку'], skills: [{ name: 'Связи', die: 10 }, { name: 'Лазание', die: 8 }],
  gear: [{ name: 'Кожаный ранец', protect: true }], credits: 2, injuries: []
};

function testGM() {
  const calls = [];
  let failNext = false;
  return {
    calls,
    failOnce() { failNext = true; },
    async turn(c, mode) {
      calls.push({ mode, roll: structuredClone(c.pending?.roll) });
      if (failNext) { failNext = false; throw Object.assign(new Error('Связь потеряна.'), { status: 503 }); }
      const usage = { prompt: 351, completion: 35, role: 'gm', model: 'test' };
      if (mode === 'opening') return { usage, reply: {
        kind: 'scene', text: 'Ты у воды. Под низким мостом темнеет причал.',
        map: { id: 'bay', name: 'У моста', terrain: 'берег', sectors: [
          { id: 'jetty', name: 'Причал', description: 'Скрип досок.', links: ['tunnel'], visible: true },
          { id: 'tunnel', name: 'Потайной тоннель', description: 'Старый шлюз.', links: ['jetty'], visible: false }
        ] }
      } };
      if (mode === 'action') return { usage, reply: { kind: 'risk', text: 'Лодочник заметит расспросы.',
        risk: { stakes: 'Сторож узнает о поиске.', skill: 'Связи', hindered: false, advantage: true, ally: 'Свидетель', allyDie: 8, hit: false, lethal: false } } };
      return { usage, reply: { kind: 'scene', text: 'Свидетель показывает тебе старый шлюз.',
        clues: [{ text: 'На шлюзе три зарубки.', tags: ['шлюз'] }], map: { id: 'bay', reveal: ['tunnel'] } } };
    },
    shouldSummarize() { return false; }
  };
}

async function serve(dataDir, ai) {
  const app = buildApp({ dataDir, env: {}, ai });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const base = 'http://127.0.0.1:' + app.server.address().port;
  async function request(path, method = 'GET', body, headers = {}) {
    const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, data: await res.json() };
  }
  async function close() {
    if (!app.server.listening) return;
    const closing = once(app.server, 'close');
    app.server.close(); app.server.closeIdleConnections(); await closing;
  }
  return { request, close };
}

test('Игровой HTTP-цикл: скрытый сектор, объявленная ставка, сохранённый бросок, перезапуск и повтор', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'sektor-round-'));
  const ai = testGM();
  let site = await serve(dataDir, ai);
  t.after(async () => { await site.close(); rmSync(dataDir, { recursive: true, force: true }); });
  const create = await site.request('/api/campaigns', 'POST', { title: 'Переправа', world: 'Старый порт', goal: 'Найти свидетеля' });
  assert.equal(create.status, 201);
  let c = create.data;
  const url = '/api/campaigns/' + c.id;
  async function cmd(type, extra = {}) {
    const response = await site.request(url + '/commands', 'POST', { type, requestId: randomUUID(), revision: c.revision, ...extra });
    if (response.status === 200) c = response.data;
    return response;
  }
  assert.equal((await cmd('act', { text: 'Ищу лодку.' })).status >= 400, true);
  assert.equal((await cmd('draft', { draft: hero })).status, 200);
  assert.equal((await cmd('start')).status, 200);
  assert.equal(c.status, 'active');
  assert.equal(c.hero.appearance, hero.appearance);
  assert.deepEqual(c.hero.traits, hero.traits);
  assert.ok(!JSON.stringify(c.map).includes('tunnel'));
  assert.equal((await cmd('act', { text: 'Расспрашиваю лодочника.' })).status, 200);
  assert.equal(c.pending.stage, 'risk');
  assert.equal((await cmd('cancelRisk')).status, 200);
  assert.equal((await cmd('act', { text: 'Прошу свидетеля помочь с расспросами.' })).status, 200);
  ai.failOnce();
  await cmd('roll');
  c = (await site.request(url)).data;
  assert.equal(c.pending.stage, 'resolution');
  const savedRoll = c.pending.roll;
  assert.deepEqual(savedRoll.dice.map(d => d.sides), [10, 6, 8]);
  assert.equal(savedRoll.best, Math.max(...savedRoll.dice.map(d => d.value)));

  await site.close(); site = await serve(dataDir, ai);
  c = (await site.request(url)).data;
  assert.deepEqual(c.pending.roll, savedRoll);
  assert.equal((await cmd('retry')).status, 200);
  assert.equal(c.pending, null);
  assert.deepEqual(ai.calls.at(-1).roll, savedRoll);
  assert.equal(c.memories.filter(note => note.text.includes('три зарубки')).length, 1);
  assert.ok(c.map.sectors.some(s => s.id === 'tunnel'));
  assert.ok((await cmd('retry')).status >= 400);
  assert.equal((await site.request(url + '/export')).status, 200);
});

test('Ключ сохраняется локально, отсутствует в публичных настройках, чужой источник отклонён', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'sektor-settings-'));
  let site = await serve(dataDir, testGM());
  t.after(async () => { await site.close(); rmSync(dataDir, { recursive: true, force: true }); });
  const key = 'only-for-local-test';
  assert.equal((await site.request('/api/settings')).data.language, 'ru');
  assert.equal((await site.request('/api/settings', 'PATCH', {language: 'unknown'})).status, 400);
  const saved = await site.request('/api/settings', 'PATCH', { apiKey: key, contextBudget: 4200, language: 'en' });
  assert.equal(saved.status, 200); assert.equal(saved.data.configured, true);
  assert.ok(!JSON.stringify(saved.data).includes(key));
  await site.close();
  site = await serve(dataDir, testGM());
  const publicSettings = await site.request('/api/settings');
  assert.equal(publicSettings.data.contextBudget, 4200);
  assert.equal(publicSettings.data.language, 'en');
  assert.ok(!('apiKey' in publicSettings.data));
  assert.equal((await site.request('/api/settings', 'PATCH', { apiKey: '' }, { Origin: 'https://example.org' })).status, 403);
  assert.equal((await site.request('/api/campaigns')).data.length, 0);
});
