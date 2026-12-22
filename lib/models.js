import {isRpLab} from '../public/model-policy.js';

const endpoint = 'https://api.rout.my/v1/models';
export const modelId = /^[a-z0-9][a-z0-9_.-]*\/[a-z0-9][a-z0-9_.:@,-]*$/i;

function health(row) {
  // is_available is also true for routes reported as down, degraded or unknown.
  if (row.is_available === false || row.available === false) return 'down';
  const value = row.route?.status ?? row.status?.state ?? row.status?.status ?? row.status ?? row.health?.status ?? row.health;
  const code = String(value).toLowerCase().trim();
  if (/^(operational|online|healthy|ok|up|working|работает)$/.test(code)) return 'up';
  if (/^(down|failed|error|unhealthy|offline|unavailable|outage|false|сбой|не работает)$/.test(code)) return 'down';
  if (/degraded|partial|unstable|intermittent|перебои/.test(code)) return 'degraded';
  return 'unknown';
}

export function textModels(data) {
  const rows = Array.isArray(data) ? data : data?.data ?? data?.models;
  if (!Array.isArray(rows)) throw Error();
  const models = new Map();
  for (const row of rows) {
    const id = row?.id;
    if (typeof id !== 'string' || id.length > 140 || !modelId.test(id)) continue;
    if (isRpLab(id) || isRpLab(row.owned_by) || isRpLab(row.route?.base_model)) continue;
    if (Array.isArray(row.endpoints) && !row.endpoints.some(p=>/^\/?v1\/chat\/completions$/.test(p))) continue;
    const output = row.architecture?.output_modalities ?? row.output_modalities;
    if (Array.isArray(output) && !output.includes('text')) continue;
    if (/embed|rerank|moderation|image|tts|audio|whisper|video|dall-e|realtime|transcrib|imagen|stable-diffusion|flux-|\/veo|sora-|music/i.test(id)) continue;
    models.set(id,{id,status:health(row)});
  }
  if (rows.length && !rows.some(row=>typeof row?.id === 'string')) throw Error();
  return [...models.values()];
}

export function modelCatalog(getSettings, fetchImpl = globalThis.fetch) {
  let cache, pending, lastKey;
  async function load(key) {
    try {
      const response = await fetchImpl(endpoint,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000),
        headers:key ? {Authorization:'Bearer ' + key} : {}});
      if (!response.ok) throw Error();
      const models = textModels(await response.json());
      return {models,checkedAt:Date.now()};
    } catch {
      return {models:cache?.models || [],checkedAt:cache?.checkedAt || null,failed:true};
    }
  }
  return async function catalog(refresh = false) {
    const key = getSettings().apiKey;
    if (lastKey !== key) { lastKey = key; cache = pending = null; }
    if (!refresh && cache && !cache.failed && Date.now()-cache.checkedAt < 60000) return cache;
    if (!pending) {
      const request = load(key).then(result=>{
        if (pending === request) { cache = result; pending = null; }
        return result;
      });
      pending = request;
    }
    return pending;
  };
}
