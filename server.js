import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Game } from './lib/game.js';
import { dieSizes, rollDie } from './lib/dice.js';
import { Store } from './lib/store.js';
import { createAI } from './lib/ai.js';
import { InputError, makeSettings } from './lib/settings.js';
import { prepareUpdate } from './lib/updates.js';
import { launch } from './lib/launcher.js';
import metadata from './package.json' with { type: 'json' };

const project = dirname(fileURLToPath(import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8'
};

async function readBody(req) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') throw new InputError('Нужен JSON.', 415);
  let length = 0;
  const chunks = [];
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 128 * 1024) throw new InputError('Слишком большой запрос.', 413);
    chunks.push(chunk);
  }
  let result;
  try { result = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new InputError('Не удалось прочитать JSON.'); }
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw new InputError('Нужен объект JSON.');
  return result;
}

function json(res, data, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

export function buildApp({ dataDir = process.env.SECTOR_DATA_DIR || join(project, 'data'), env = process.env, ai, makeAI = createAI, restart, update = prepareUpdate } = {}) {
  const settings = makeSettings(resolve(dataDir), env);
  const store = new Store(join(resolve(dataDir), 'campaigns.sqlite'));
  const game = new Game(store, ai || makeAI({ getSettings: settings.get }));
  let updating = false;
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; font-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try {
      const host = req.headers.host || '';
      if (!/^(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(host)) throw new InputError('Локальный сервер принимает запросы только со своего адреса.', 403);
      if (req.headers.origin && req.headers.origin !== 'http://' + host) throw new InputError('У этого источника нет доступа к игре.', 403);
      const url = new URL(req.url, 'http://' + host);
      const path = decodeURIComponent(url.pathname);
      const method = req.method;
      if (path === '/api/update' && method === 'GET') {
        return json(res, { version: metadata.version, revision: env.SECTOR_REVISION || '', failedRevision: env.SECTOR_FAILED_REVISION || '' });
      }
      if (path === '/api/update' && method === 'POST') {
        await readBody(req);
        if (!restart) throw new InputError('Запустите игру через node server.js для установки обновлений.', 503);
        if (updating) throw new InputError('Игра уже проверяет обновление.', 409);
        updating = true;
        let result;
        try {
          result = await update({project, installDir: env.SECTOR_INSTALL_DIR || project, revision: env.SECTOR_REVISION || ''});
        } finally {
          if (!result?.updated) updating = false;
        }
        if (result.updated) {
          // close() drains active game requests before the old process releases SQLite.
          // Handle both successful delivery and a tab closing during download.
          res.once('close', () => restart(result.revision));
          if (res.destroyed) restart(result.revision);
        }
        return json(res, { ...result, version: metadata.version });
      }
      if (path === '/api/dice/sample' && method === 'POST') {
        const { sides } = await readBody(req);
        if (!dieSizes.includes(sides)) throw new InputError('Выберите к4, к6, к8, к10 или к12.');
        const counts = Array(sides).fill(0);
        const total = 1200;
        for (let i = 0; i < total; i++) counts[rollDie(sides) - 1]++;
        return json(res, { sides, total, counts });
      }
      if (path === '/api/settings') {
        if (method === 'GET') return json(res, settings.publicView());
        if (method === 'PATCH') return json(res, settings.update(await readBody(req)));
      }
      if (path === '/api/campaigns') {
        if (method === 'GET') return json(res, game.list());
        if (method === 'POST') return json(res, game.create(await readBody(req)), 201);
      }
      const match = /^\/api\/campaigns\/([a-zA-Z0-9_-]+)(?:\/(commands|export))?$/.exec(path);
      if (match) {
        const [, id, operation] = match;
        if (method === 'DELETE' && !operation) {
          const { revision } = await readBody(req);
          game.remove(id, revision);
          return json(res, {deleted: true});
        }
        if (method === 'GET' && !operation) return json(res, game.get(id));
        if (method === 'GET' && operation === 'export') {
          const exported = game.export(id);
          res.setHeader('Content-Disposition', 'attachment; filename="sektor-' + id + '.json"');
          return json(res, exported);
        }
        if (method === 'POST' && operation === 'commands') return json(res, await game.command(id, await readBody(req)));
      }
      if (path.startsWith('/api/')) throw new InputError('Команда отсутствует.', 404);
      if (!['GET', 'HEAD'].includes(method)) throw new InputError('Метод не поддерживается.', 405);
      const asset = path === '/' ? 'index.html' : path === '/about' ? 'about.html' : path.slice(1);
      if (!asset || asset.split('/').some(s => !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(s)) || !types[extname(asset)]) throw new InputError('Страница отсутствует.', 404);
      let content;
      try { content = await readFile(join(project, 'public', asset)); }
      catch (error) { if (error.code === 'ENOENT') throw new InputError('Страница отсутствует.', 404); throw error; }
      res.writeHead(200, { 'Content-Type': types[extname(asset)] });
      res.end(method === 'HEAD' ? undefined : content);
    } catch (error) {
      const status = Number(error.status || error.statusCode) || (error instanceof URIError ? 400 : 500);
      const safeStatus = status >= 400 && status <= 599 ? status : 500;
      if (!res.headersSent) json(res, { error: safeStatus === 500 ? 'Ошибка локального сервера. Проверьте журнал Termux.' : error.message, code: error.code }, safeStatus);
      if (safeStatus === 500) console.error('Ошибка сервера:', error.name, error.code || '', error.message);
    }
  });
  server.on('close', () => store.close());
  server.headersTimeout = 20000;
  return { server, store, game, settings };
}

function serve() {
  const port = Number(process.env.PORT || 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT должен быть в диапазоне 1–65535.');
  const { server } = buildApp({ restart: revision => {
    server.close(() => { if (process.connected) process.send({ restart: revision }, () => process.disconnect()); });
  } });
  server.on('error', error => {
    console.error(error.code === 'EADDRINUSE' ? 'Порт ' + port + ' уже занят. Остановите предыдущий сервер в его окне Termux через Ctrl+C, затем повторите запуск.' : error.message);
    process.exitCode = 1;
    if (process.connected) process.disconnect();
  });
  server.listen(port, '127.0.0.1', () => {
    console.log('Сектор · 24XX · версия ' + metadata.version + '\nОткройте в браузере телефона: http://127.0.0.1:' + port + '\nОстановка: Ctrl+C');
    process.send('ready');
  });
  const stop = () => { if (server.listening) server.close(); if (process.connected) process.disconnect(); };
  process.on('message', message => { if (message === 'stop') stop(); });
  process.on('disconnect', () => { if (server.listening) server.close(); });
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.env.SECTOR_WORKER === '1' && process.send) serve();
  else launch(project, { fromCheckout: process.argv.includes('--from-checkout') });
}
