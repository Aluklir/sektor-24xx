import { fork } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { revisionPattern } from './updates.js';

// Keep the original launcher alive while the child serves a particular version.
// Only a child that has successfully opened the database and port becomes the default.
export function launch(installDir, { fromCheckout = false } = {}) {
  const versions = join(installDir, '.sektor-updates');
  const pointer = join(versions, 'current');
  const dataDir = resolve(process.env.SECTOR_DATA_DIR || join(installDir, 'data'));
  let current = existsSync(pointer) ? readFileSync(pointer, 'utf8').trim() : '';
  if (current && !revisionPattern.test(current)) throw new Error('Повреждён указатель версии игры.');
  let child, stopping = false, failedRevision = '';

  function start(revision, fallback) {
    const directory = revision ? join(versions, revision) : installDir;
    let ready = false, next;
    child = fork(join(directory, 'server.js'), [], {
      env: { ...process.env, SECTOR_WORKER: '1', SECTOR_INSTALL_DIR: installDir, SECTOR_DATA_DIR: dataDir,
        SECTOR_REVISION: revision, SECTOR_FAILED_REVISION: failedRevision },
      stdio: ['inherit', 'inherit', 'inherit', 'ipc']
    });
    child.on('message', message => {
      if (message === 'ready') {
        if (revision !== current) {
          if (revision) {
            mkdirSync(versions, {recursive: true});
            writeFileSync(pointer + '.tmp', revision);
            renameSync(pointer + '.tmp', pointer);
          } else if (existsSync(pointer)) unlinkSync(pointer);
          current = revision;
        }
        ready = true;
      } else if (revisionPattern.test(message?.restart)) {
        next = message.restart;
      }
    });
    child.once('exit', (code, signal) => {
      if (stopping) return;
      if (next) {
        failedRevision = '';
        start(next, current);
      } else if (!ready && revision !== fallback) {
        failedRevision = revision;
        console.error('Новая версия не запустилась. Возвращаем предыдущую версию.');
        start(fallback, '');
      } else {
        process.exitCode = code ?? (signal ? 1 : 0);
      }
    });
  }
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
    stopping = true;
    if (child.connected) child.send('stop');
  });
  if (fromCheckout) start('', current);
  else start(current, '');
}
