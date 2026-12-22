import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {backup, restore} from './lib/backup.js';
import {developerAccess, developerWorkspace} from './lib/developer.js';
import { Game } from './lib/game.js';
import { Store } from './lib/store.js';
import { createAI } from './lib/ai.js';
import {modelCatalog,modelId} from './lib/models.js';
import {isRpLab} from './public/model-policy.js';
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

async function readBody(req, limit = 128 * 1024) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') throw new InputError('Нужен JSON.', 415);
  let length = 0;
  const chunks = [];
  for await (const chunk of req) {
    length += chunk.length;
    if (length > limit) throw new InputError('Слишком большой запрос.', 413);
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

export function buildApp({ dataDir = process.env.SECTOR_DATA_DIR || join(project, 'data'), env = process.env, ai, makeAI = createAI, restart, update = prepareUpdate, access = developerAccess(), catalogFetch } = {}) {
  const settings = makeSettings(resolve(dataDir), env);
  const catalog = modelCatalog(settings.get,catalogFetch);
  let checking = false;
  const store = new Store(join(resolve(dataDir), 'campaigns.sqlite'));
  const game = new Game(store, ai || makeAI({ getSettings: settings.get }), { getLanguage: () => settings.get().language });
  let updating = false;
  let workspace;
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
      const developer = access.authorized(req.headers.cookie);
      if (path === '/api/developer/unlock' && method === 'POST') {
        const {key} = await readBody(req);
        res.setHeader('Set-Cookie', access.unlock(key));
        return json(res,{ok:true});
      }
      if (path.startsWith('/api/developer/') && !developer) throw new InputError('Команда отсутствует.',404);
      if (path === '/api/developer/lock' && method === 'POST') {
        await readBody(req);
        access.lock(req.headers.cookie);
        res.setHeader('Set-Cookie','sector_dev=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/api');
        return json(res,{ok:true});
      }
      if (path === '/api/developer/open' && method === 'POST') {
        const {system} = await readBody(req);
        workspace ??= developerWorkspace();
        return json(res,await workspace.open(system));
      }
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
      if (path === '/api/backup' && method === 'GET') {
        res.setHeader('Content-Disposition', 'attachment; filename="sector-backup-' + new Date().toISOString().slice(0,10) + '.json"');
        return json(res, backup(store));
      }
      if (path === '/api/backup' && method === 'POST') {
        const input = await readBody(req, 128 * 1024 * 1024);
        if (input.format === 'sektor-template') return json(res, {id:game.fromTemplate(input).id, added:1, skipped:0});
        return json(res, restore(store, input));
      }
      if (path === '/api/models' && method === 'GET') {
        return json(res,{...await catalog(url.searchParams.has('refresh')),observations:game.ai.observations?.() || {}});
      }
      if (path === '/api/models/check' && method === 'POST') {
        const {model} = await readBody(req);
        if (typeof model !== 'string' || model.length > 140 || !modelId.test(model) || isRpLab(model)) throw new InputError('Проверьте ID модели.');
        if (checking) throw new InputError('Проверка уже идёт.',409);
        checking = true;
        try { return json(res,await game.ai.checkModel(model)); }
        finally { checking = false; }
      }
      if (path === '/api/settings') {
        if (method === 'GET') return json(res, {...settings.publicView(), ...(developer && {developer:true})});
        if (method === 'PATCH') return json(res, {...settings.update(await readBody(req)), ...(developer && {developer:true})});
      }
      if (path === '/api/campaigns') {
        if (method === 'GET') return json(res, [...(developer && workspace ? workspace.game.list() : []), ...game.list()]);
        if (method === 'POST') return json(res, game.create(await readBody(req)), 201);
      }
      const match = /^\/api\/campaigns\/([a-zA-Z0-9_-]+)(?:\/(commands|export|chats|template|template-hero))?$/.exec(path);
      if (match) {
        const [, id, operation] = match;
        const currentGame = developer && workspace?.game.list().some(c => c.id === id) ? workspace.game : game;
        if (method === 'POST' && operation === 'chats') return json(res,currentGame.newChat(id,await readBody(req)),201);
        if (method === 'GET' && ['template','template-hero'].includes(operation)) {
          const file = currentGame.template(id,operation === 'template-hero');
          res.setHeader('Content-Disposition','attachment; filename="sector-' + operation + '-' + id + '.json"');
          return json(res,file);
        }
        if (method === 'DELETE' && !operation) {
          const { revision } = await readBody(req);
          currentGame.remove(id, revision);
          return json(res, {deleted: true});
        }
        if (method === 'GET' && !operation) return json(res, {...currentGame.get(id), ...(currentGame !== game && {debugFixture:true})});
        if (method === 'GET' && operation === 'export') {
          const exported = currentGame.export(id);
          res.setHeader('Content-Disposition', 'attachment; filename="sector-' + id + '.json"');
          return json(res, exported);
        }
        if (method === 'POST' && operation === 'commands') return json(res, {...await currentGame.command(id, await readBody(req)), ...(currentGame !== game && {debugFixture:true})});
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
  server.on('close', () => { workspace?.close(); store.close(); });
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
    console.log('Sector · версия ' + metadata.version + '\nОткройте в браузере телефона: http://127.0.0.1:' + port + '\nОстановка: Ctrl+C');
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
