import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function problem(status, message) {
  return Object.assign(new Error(message), { status });
}

/** A single compare-and-swap commits the whole turn, including its mechanical effects. */
export class Store {
  constructor(filename) {
    if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true });
    this.db = new DatabaseSync(filename);
    this.db.exec(
      'PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;' +
      'CREATE TABLE IF NOT EXISTS campaigns (' +
      'id TEXT PRIMARY KEY, revision INTEGER NOT NULL, updated_at TEXT NOT NULL,' +
      'title TEXT NOT NULL, status TEXT NOT NULL, hero_name TEXT NOT NULL, data TEXT NOT NULL);'
    );
    this.insert = this.db.prepare('INSERT INTO campaigns VALUES (?, ?, ?, ?, ?, ?, ?)');
    this.lookup = this.db.prepare('SELECT data FROM campaigns WHERE id = ?');
    this.background = this.db.prepare('UPDATE campaigns SET data=? WHERE id=? AND revision=?');
    this.update = this.db.prepare(
      'UPDATE campaigns SET revision=?, updated_at=?, title=?, status=?, hero_name=?, data=? ' +
      'WHERE id=? AND revision=?'
    );
    this.summaries = this.db.prepare('SELECT rowid AS chatNumber, id, revision, title, status, updated_at AS updatedAt, ' +
      'hero_name AS heroName FROM campaigns ORDER BY updated_at DESC, rowid DESC');
  }

  list() { return this.summaries.all(); }

  remove(id, revision) {
    if (!Number.isSafeInteger(revision)) throw problem(400, 'Укажите версию кампании.');
    const result = this.db.prepare('DELETE FROM campaigns WHERE id = ? AND revision = ?').run(id, revision);
    if (!result.changes) {
      this.read(id);
      throw problem(409, 'Кампания изменилась. Обновите архив перед удалением.');
    }
  }

  read(id) {
    const row = this.lookup.get(id);
    if (!row) throw problem(404, 'Кампания не найдена.');
    return JSON.parse(row.data);
  }

  create(c) {
    this.insert.run(c.id, c.rev, c.updatedAt, c.title, c.status, c.hero?.name || '', JSON.stringify(c));
    return c;
  }

  save(c) {
    const next = { ...c, rev: c.rev + 1, updatedAt: new Date().toISOString() };
    const { changes } = this.update.run(next.rev, next.updatedAt, next.title, next.status,
      next.hero?.name || '', JSON.stringify(next), next.id, c.rev);
    if (changes !== 1) throw problem(409, 'Сохранение уже изменилось. Обновите кампанию.');
    Object.assign(c, next);
    return c;
  }

  /** Background memory work never advances the revision used by player commands. */
  updateMetadata(id, change) {
    if (this.closed) return;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const c = this.read(id);
      change(c);
      this.background.run(JSON.stringify(c), c.id, c.rev);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  close() { this.closed = true; this.db.close(); }
}
