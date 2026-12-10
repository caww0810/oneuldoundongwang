// 러닝 장비 (D14): 러닝 장소는 기구 대신 장비(신발 · 웨어 · 그 밖의 장비)를 적는다.
// 신발은 러닝 기록에서 고르면 달린 거리가 쌓인다. 기기 안 settings 'gear'에 저장.
import { getSetting, setSetting, getAll, newId } from './store.js';
import { sameKey } from './names.js';

export const GEAR_TYPES = ['shoe', 'wear', 'acc'];
export const SHOE_CATS = ['데일리', '쿠션', '안정화', '템포', '레이싱', '트레일'];
export const SEASONS = ['사계절', '여름용', '겨울용'];
export const SHOE_LIFE = [500, 800]; // 러닝화 교체 시기로 흔히 말하는 거리(km)

export async function gearList() { return (await getSetting('gear', { list: [] })).list || []; }
export async function saveGear(list) { await setSetting('gear', { list }); }

export const gearName = (x) => [x.brand, x.model].filter(Boolean).join(' ') || x.name || '';

// x: { type, brand?, model?, name?, cat?, season?, note? }. 같은 이름이 있으면 넣지 않는다.
export async function addGear(items) {
  const list = await gearList();
  let n = 0;
  for (const x of items) {
    const g = { id: newId(), added: Date.now(), type: GEAR_TYPES.includes(x.type) ? x.type : 'acc', brand: String(x.brand || '').trim(), model: String(x.model || '').trim(), name: String(x.name || '').trim(), cat: x.cat || '', season: x.season || '', note: String(x.note || ''), km0: +x.km0 || 0, retired: false };
    if (!gearName(g)) continue;
    if (list.some((y) => sameKey(gearName(y)) === sameKey(gearName(g)) && y.type === g.type)) continue;
    list.push(g); n++;
  }
  await saveGear(list);
  return n;
}
export async function updateGear(id, patch) {
  const list = await gearList();
  await saveGear(list.map((x) => (x.id === id ? { ...x, ...patch } : x)));
}
export async function removeGear(id) { await saveGear((await gearList()).filter((x) => x.id !== id)); }

// 신발마다 달린 거리(km): 처음 적을 때 이미 달린 거리(km0) + 러닝 기록에서 그 신발을 고른 거리
export async function shoeKm() {
  const km = {};
  for (const l of await getAll('logs')) if (l.shoe && l.dist > 0) km[l.shoe] = (km[l.shoe] || 0) + l.dist;
  const out = {};
  for (const g of await gearList()) if (g.type === 'shoe') out[g.id] = Math.round(((g.km0 || 0) + (km[g.id] || 0)) * 10) / 10;
  return out;
}
