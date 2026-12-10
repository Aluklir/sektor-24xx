import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { InputError } from './settings.js';

const repository = 'Aluklir/sektor-24xx';
const api = 'https://api.github.com/repos/' + repository;
export const revisionPattern = /^[0-9a-f]{40}$/;
const rootFiles = ['server.js', 'package.json'];
const required = [...rootFiles, 'public/index.html', 'public/app.js', 'lib/updates.js', 'lib/launcher.js'];

function blobId(bytes) {
  return createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
}

async function download(url, fetcher) {
  try {
    const response = await fetcher(url, { signal: AbortSignal.timeout(30000), redirect: 'error' });
    if (!response.ok) throw new Error(String(response.status));
    return Buffer.from(await response.arrayBuffer());
  } catch {
    throw new InputError('Не удалось скачать обновление с GitHub. Проверьте интернет и попробуйте ещё раз.', 502);
  }
}

// Only runtime files enter the version directory. User data always lives at the installation root.
function runtimeFiles(tree) {
  if (tree.truncated || !Array.isArray(tree.tree)) throw new Error('Неполный список файлов GitHub.');
  const files = tree.tree.filter(file => file.type !== 'tree' &&
    (rootFiles.includes(file.path) || /^(lib|public)\//.test(file.path)));
  for (const {path, type, mode, sha} of files) {
    if (type !== 'blob' || !['100644', '100755'].includes(mode) || !revisionPattern.test(sha) ||
        !path.split('/').every(part => /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(part))) {
      throw new Error('Некорректное имя или тип файла обновления.');
    }
  }
  if (!required.every(path => files.some(file => file.path === path))) throw new Error('В обновлении отсутствуют файлы игры.');
  return files;
}

export async function prepareUpdate({ project, installDir, revision, fetcher = fetch }) {
  const commit = JSON.parse(await download(api + '/commits/main', fetcher));
  const next = commit.sha;
  if (!revisionPattern.test(next) || !revisionPattern.test(commit.commit?.tree?.sha)) throw new Error('Неверная версия GitHub.');
  if (next === revision) return { updated: false };
  const tree = JSON.parse(await download(api + '/git/trees/' + commit.commit.tree.sha + '?recursive=1', fetcher));
  const files = runtimeFiles(tree);
  const paths = new Set(files.map(file => file.path));
  let same = true;
  for (const dir of ['lib', 'public']) {
    const entries = await readdir(join(project, dir), { recursive: true, withFileTypes: true });
    if (entries.some(entry => !entry.isDirectory() &&
        !paths.has(relative(project, join(entry.parentPath, entry.name)).split(sep).join('/')))) same = false;
  }
  const versions = join(installDir, '.sektor-updates');
  await mkdir(versions, { recursive: true });
  const staging = await mkdtemp(join(versions, 'download-'));
  try {
    for (const file of files) {
      let bytes;
      try { bytes = await readFile(join(project, file.path)); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      if (!bytes || blobId(bytes) !== file.sha) {
        same = false;
        bytes = await download('https://raw.githubusercontent.com/' + repository + '/' + next + '/' + file.path, fetcher);
        if (blobId(bytes) !== file.sha) throw new InputError('Файл обновления повреждён. Повторите загрузку.', 502);
      }
      const target = join(staging, file.path);
      await mkdir(dirname(target), {recursive: true});
      await writeFile(target, bytes);
    }
    // A different installed revision may only remove files. Still switch to its complete snapshot.
    if (same && !revision) return { updated: false };
    try { await rename(staging, join(versions, next)); }
    catch (err) {
      if (!['EEXIST', 'ENOTEMPTY', 'EPERM'].includes(err.code)) throw err;
      // A previous server start may already have staged this immutable revision.
      for (const file of files) {
        if (blobId(await readFile(join(versions, next, file.path))) !== file.sha) throw err;
      }
    }
    return { updated: true, revision: next };
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
