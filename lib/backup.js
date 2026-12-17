import {createHash} from 'node:crypto';
import {problem} from './store.js';
import {savings} from './money.js';
import {impulseStats} from './impulse.js';

export function backup(store) {
  return {format:'sector-backup', version:1, createdAt:new Date().toISOString(),
    campaigns:store.list().map(({id}) => store.read(id))};
}
const invalid = () => problem(400,'Некорректная резервная копия.');
function validHero(hero, system) {
  if (!hero || typeof hero.id !== 'string' || typeof hero.name !== 'string') return false;
  try { savings(hero.savings); } catch { return false; }
  if (system !== 'impulse') return ['skills','gear','injuries'].every(k => Array.isArray(hero[k]));
  try { impulseStats(hero.stats); } catch { return false; }
  return Number.isSafeInteger(hero.hp) && Number.isSafeInteger(hero.maxHp) && hero.hp >= 0 && hero.hp <= hero.maxHp &&
    ['resources','equipment','talents','milestones','injuries'].every(k => Array.isArray(hero[k])) &&
    hero.resources.every(r => r && typeof r.name === 'string' && Number.isSafeInteger(r.max) && Number.isSafeInteger(r.value) && Array.isArray(r.abilities));
}
function validate(c) {
  if (!c || c.schema !== 1 || typeof c.id !== 'string' || !/^[a-zA-Z0-9_-]{1,120}$/.test(c.id) ||
    !['draft','active','dead','ended'].includes(c.status) || !['24xx','impulse'].includes(c.system ?? '24xx') ||
    !Number.isSafeInteger(c.rev) || c.rev < 1 || typeof c.title !== 'string' || typeof c.updatedAt !== 'string' ||
    typeof c.draftId !== 'string' || !c.draft || !c.usage ||
    !['messages','requests','maps','memories','lore','awards','previousHeroes','finishedTasks'].every(k => Array.isArray(c[k])) ||
    (c.status !== 'draft' && !validHero(c.hero,c.system)) || !c.messages.every(m => m && typeof m.text === 'string' && typeof m.id === 'string') ||
    !c.maps.every(m => m && Array.isArray(m.sectors) && m.sectors.every(s => s && Array.isArray(s.links))) ||
    (c.system === 'impulse' && c.hero && (!Array.isArray(c.director?.opponents) || !Number.isInteger(c.director.chances)))) throw invalid();
}

export function restore(store, input) {
  if (input.version !== 1) throw invalid();
  const campaigns = input.format === 'sektor-campaign' ? [input.campaign] : input.format === 'sector-backup' ? input.campaigns : null;
  if (!Array.isArray(campaigns)) throw invalid();
  campaigns.forEach(validate);
  let added = 0;
  store.db.exec('BEGIN IMMEDIATE');
  try {
    const existing = new Set(store.list().map(c => c.id));
    for (const saved of campaigns) {
      let c = saved;
      if (existing.has(c.id)) {
        const content = JSON.stringify(c);
        if (JSON.stringify(store.read(c.id)) === content) continue;
        const base = 'copy-' + createHash('sha256').update(content).digest('hex');
        let id = base, suffix = 1;
        while (existing.has(id)) {
          if (JSON.stringify({...store.read(id), id:saved.id}) === content) break;
          id = base + '-' + (++suffix);
        }
        if (existing.has(id)) continue;
        c = {...c, id};
      }
      store.create(c);
      existing.add(c.id);
      added++;
    }
    store.db.exec('COMMIT');
  } catch (error) {
    store.db.exec('ROLLBACK');
    throw error;
  }
  return {added, skipped:campaigns.length-added};
}

