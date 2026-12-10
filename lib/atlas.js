import { generateLocation, publicLocation } from './terrain.js';
import { array, strings, words } from './rules.js';
import { problem } from './store.js';

const identifier = value => words(value, 120, 'Сектор', true);

function reconnect(sectors) {
  const byId = new Map(sectors.map(s => [s.id, s]));
  for (const s of sectors) {
    s.links = [...new Set(s.links.filter(id => id !== s.id && byId.has(id)))];
  }
  for (const s of sectors) for (const id of s.links) {
    const other = byId.get(id);
    if (!other.links.includes(s.id)) other.links.push(s.id);
  }
}

/** New locations receive a persistent topology, including undiscovered sectors. */
export function updateAtlas(campaign, patch, opening = false) {
  if (!patch && (!opening || campaign.currentLocationId)) return;
  const data = patch || {};
  if (typeof data !== 'object' || Array.isArray(data)) throw problem(502, 'Некорректная схема локации.');
  const id = identifier(data.id || campaign.currentLocationId || 'origin');
  let map = campaign.maps.find(s => s.id === id);
  const fresh = !map;
  if (fresh) {
    const name = words(data.name || 'Место действия', 160, 'Локация');
    const terrain = words(data.terrain || 'местность', 100, 'Местность');
    map = generateLocation({ id, name, terrain, seed: campaign.id + '/' + id });
    campaign.maps.push(map);
  }
  if (data.name) map.name = words(data.name, 160, 'Локация');
  for (const field of ['city', 'district', 'street', 'building', 'address']) {
    if (data[field] != null) map[field] = words(data[field], 220, field);
  }
  // Capture the original plan before applying the batch: revealing a sector and
  // changing it in the same response must not let the GM invent the discovery.
  const unopened = fresh ? [] : map.sectors
    .filter(s => !(s.discovered ?? s.visible))
    .map(s => ({ id: s.id, name: s.name, description: s.description, links: [...s.links] }));
  const incoming = array(data.sectors || [], 40, 'Секторы');
  const listedIds = incoming.map(s => identifier(s?.id));
  if (new Set(listedIds).size !== listedIds.length) throw problem(502, 'На схеме повторяются сектора.');
  // The master can supply a complete custom layout on first entry or name generated slots.
  if (fresh && incoming.length && !listedIds.some(id => map.sectors.some(s => s.id === id))) map.sectors = [];
  for (const entry of incoming) {
    const sectorId = identifier(entry.id);
    let sector = map.sectors.find(s => s.id === sectorId);
    if (!sector) {
      if (!fresh) throw problem(502, 'Ведущий попытался добавить сектор в уже установленный план.');
      sector = { id: sectorId, name: sectorId, description: '', links: [], visible: false };
      map.sectors.push(sector);
    }
    if (entry.name != null) sector.name = words(entry.name, 160, 'Название сектора', true);
    if (entry.description != null) sector.description = words(entry.description, 1200, 'Описание сектора');
    if (entry.visible != null) {
      if (typeof entry.visible !== 'boolean') throw problem(502, 'Некорректная видимость сектора.');
      sector.visible = entry.visible;
    }
    if (entry.links != null) {
      const links = strings(entry.links, 40, 120, 'Проходы');
      // When a connection is removed, also remove its former reverse edge.
      for (const neighbor of map.sectors) if (sector.links.includes(neighbor.id) && !links.includes(neighbor.id)) {
        neighbor.links = neighbor.links.filter(id => id !== sectorId);
      }
      sector.links = links;
    }
    if (fresh) sector.initiallyVisible = sector.visible;
  }
  for (const sectorId of strings(data.reveal || [], 40, 120, 'Открытые секторы')) {
    const sector = map.sectors.find(s => s.id === sectorId);
    if (!sector) throw problem(502, 'Ведущий попытался открыть неизвестный сектор.');
    sector.visible = true;
  }
  if (data.currentSectorId != null) {
    const currentSectorId = identifier(data.currentSectorId);
    const current = map.sectors.find(s => s.id === currentSectorId);
    if (!current || !current.visible) throw problem(502, 'Текущий сектор должен быть видимым.');
    map.currentSectorId = currentSectorId;
  }
  if (fresh) for (const sector of map.sectors) sector.initiallyVisible ??= sector.visible;
  reconnect(map.sectors);
  for (const saved of unopened) {
    const sector = map.sectors.find(s => s.id === saved.id);
    if (!sector) throw problem(502, 'Ведущий удалил ранее установленный скрытый сектор. Повторите незавершённый ответ.');
    const changedLinks = sector.links.length !== saved.links.length || saved.links.some(link => !sector.links.includes(link));
    if (sector.name !== saved.name || (saved.description && sector.description !== saved.description) || changedLinks) {
      throw problem(502, 'Ведущий изменил ранее зафиксированный скрытый сектор. Повторите незавершённый ответ.');
    }
  }
  for (const sector of map.sectors) sector.discovered ||= sector.visible;
  if (!map.currentSectorId || !map.sectors.some(s => s.id === map.currentSectorId && s.visible)) {
    map.currentSectorId = map.sectors.find(s => s.visible)?.id || map.sectors[0]?.id || null;
  }
  campaign.currentLocationId = id;
}

export function shownMap(c) {
  const map = c.maps.find(m => m.id === c.currentLocationId);
  if (!map) return null;
  const shown = publicLocation(map);
  const currentSectorId = shown.sectors.some(s => s.id === shown.currentSectorId)
    ? shown.currentSectorId
    : shown.sectors[0]?.id || null;
  // Keep only public fields even if a terrain adapter adds GM-only annotations.
  return { id: shown.id, name: shown.name, terrain: shown.terrain,
    city: shown.city || '', district: shown.district || '', street: shown.street || '',
    building: shown.building || '', address: shown.address || '', currentSectorId,
    sectors: shown.sectors.map(s => {
    const visible = { id: s.id, name: s.name, description: s.description, links: s.links };
    if (s.id === currentSectorId) visible.current = true;
    if (Number.isFinite(s.x)) visible.x = s.x;
    if (Number.isFinite(s.y)) visible.y = s.y;
    return visible;
  }) };
}
