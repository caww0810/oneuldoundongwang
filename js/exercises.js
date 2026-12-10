// 운동과 기록 다루기: 넣기, 완료 저장(다음 목표 계산), 오늘 기록 취소.
import { getAll, put, remove, newId, getSetting, setSetting } from './store.js';
import { initTarget, nextTarget } from './progress.js';
import { today } from './date.js';
import { CATALOG, DEFAULT_GOAL, DEFAULT_INCR, PLACES } from './defaults.js';
import { sameKey } from './names.js';

export const catalogOf = (name) => CATALOG.find((c) => sameKey(c[0]) === sameKey(name));

// 지금 고른 장소 (앱을 닫았다 열어도 기억)
let place = PLACES[0].id;
export const currentPlace = () => PLACES.find((p) => p.id === place) || PLACES[0];
export async function loadPlace() { place = (await getSetting('place', { id: PLACES[0].id })).id; }
export async function switchPlace(id) { place = id; await setSetting('place', { id }); }

export async function gymSettings() {
  const g = await getSetting('gym', { ...DEFAULT_GOAL, equip: {}, weights: {} });
  if (splitStored(g)) await setSetting('gym', g); // 예전에 "덤벨 (4kg, 6kg)"처럼 묶어 적은 것을 나눠 저장 (D12)
  return g;
}

// 운동이 쓰는 기구: 고치기에서 고른 것(ex.equip), 없으면 이름으로 찾기 ("덤벨 숄더프레스" → "덤벨 (2~20kg)")
const headWord = (s) => String(s || '').replace(/\([^)]*\)/g, ' ').trim().split(/\s+/)[0] || '';
export function linkedEquip(ex, g) {
  const list = (g.equip || {})[ex.place] || [];
  if (ex.equip && list.includes(ex.equip)) return ex.equip;
  if (ex.equip) { const b = sameKey(baseName(ex.equip)); const f = b && list.find((eq) => sameKey(baseName(eq)) === b); if (f) return f; }
  const name = sameKey(ex.name);
  return list.find((eq) => { const w = sameKey(headWord(eq)); return w.length >= 2 && name.includes(w); }) || null;
}
// 기구 이름 괄호 속 무게: "덤벨 (4kg, 6kg)" → [4, 6], "케틀벨 (10kg)" → [10].
// "덤벨 (2~20kg)"처럼 범위면 사이 무게를 알 수 없으므로 null (D11)
export function weightsFromName(name) {
  const m = String(name || '').match(/\(([^)]*)\)/);
  if (!m || /[~∼〜]|부터|까지/.test(m[1]) || /\d\s*-\s*\d/.test(m[1])) return null;
  const nums = [...m[1].matchAll(/(\d+(?:\.\d+)?)\s*(?:kg|킬로)?/gi)].map((x) => parseFloat(x[1])).filter((x) => x > 0);
  return /kg|킬로/i.test(m[1]) && nums.length ? [...new Set(nums)].sort((a, b) => a - b) : null;
}
// 기구 하나에 무게 하나 (D12): "덤벨 4kg" → 4. 이름 끝의 무게만 본다 (괄호 밖)
const KG = /(\d+(?:\.\d+)?)\s*(?:kg|킬로)\s*$/i;
export function oneWeight(name) {
  const m = String(name || '').replace(/\([^)]*\)/g, ' ').trim().match(KG);
  return m ? parseFloat(m[1]) : null;
}
// 무게를 뺀 기구 이름: "덤벨 4kg" → "덤벨", "덤벨 (4kg, 6kg)" → "덤벨"
export const baseName = (name) => String(name || '').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim().replace(KG, '').trim();
// 여러 무게를 한 줄에 적은 기구를 무게별로 나누기: ("덤벨 (4kg, 6kg)") → ["덤벨 4kg", "덤벨 6kg"]
// 범위만 적힌 "덤벨 (2~20kg)"은 사이 무게를 모르므로 그대로 둔다
export function splitEquip(name, weights) {
  const n = String(name || '').trim();
  if (!n || oneWeight(n) != null) return n ? [n] : [];
  const w = (Array.isArray(weights) && weights.length ? weights : weightsFromName(n)) || [];
  const base = baseName(n);
  return w.length && base ? [...new Set(w.map(Number))].filter((x) => x > 0).sort((a, b) => a - b).map((x) => `${base} ${x}kg`) : [n];
}
function splitStored(g) {
  let changed = false;
  for (const pid of Object.keys(g.equip || {})) {
    const out = [];
    for (const n of g.equip[pid] || []) {
      const uw = ((g.weights || {})[pid] || {})[n];
      const parts = splitEquip(n, uw);
      if (parts.length !== 1 || parts[0] !== n) { changed = true; if (uw) delete g.weights[pid][n]; }
      for (const x of parts) if (!out.some((y) => sameKey(y) === sameKey(x))) out.push(x);
    }
    g.equip[pid] = out;
  }
  return changed;
}
// 기구의 무게: 이름 끝 무게("덤벨 4kg"), 없으면 직접 적은 것, 없으면 괄호 속 무게
export function equipWeights(pid, eq, g) {
  const one = oneWeight(eq);
  if (one != null) return [one];
  const w = ((g.weights || {})[pid] || {})[eq];
  return Array.isArray(w) && w.length ? [...w].sort((a, b) => a - b) : weightsFromName(eq);
}
// 운동이 쓸 수 있는 무게 (작은 것부터): 이름이 같은 기구("덤벨 4kg", "덤벨 6kg")를 모두 모은다. 없으면 null
export function stepsOf(ex, g) {
  const eq = linkedEquip(ex, g);
  if (!eq) return null;
  const b = sameKey(baseName(eq));
  const all = ((g.equip || {})[ex.place] || []).filter((x) => x === eq || (b && sameKey(baseName(x)) === b)).flatMap((x) => equipWeights(ex.place, x, g) || []);
  return all.length ? [...new Set(all)].sort((a, b) => a - b) : null;
}
export async function setWeights(pid, eq, list) {
  const g = await gymSettings();
  g.weights = { ...(g.weights || {}), [pid]: { ...((g.weights || {})[pid] || {}), [eq]: list } };
  await saveGym(g);
}
export const parseWeights = (s) => [...new Set(String(s).split(/[,\s/·]+/).map((x) => parseFloat(x)).filter((x) => x > 0))].sort((a, b) => a - b);
export async function saveGym(g) { await setSetting('gym', g); }
export async function equipOf(pid) { return ((await gymSettings()).equip || {})[pid] || []; }
export async function addEquip(pid, names) {
  const g = await gymSettings();
  const list = g.equip[pid] || [];
  for (const n of names.flatMap((x) => splitEquip(x))) if (n && !list.some((x) => sameKey(x) === sameKey(n))) list.push(n);
  g.equip = { ...g.equip, [pid]: list };
  await saveGym(g);
}

export async function exercisesAt(pid) {
  return (await getAll('exercises')).filter((e) => e.place === pid).sort((a, b) => (a.created || 0) - (b.created || 0));
}
export const doneToday = (e) => e.last && e.last.date === today();

// x: { name, part, kind, incr?, sets?, rMin?, rMax?, start?, min? }
export async function addExercise(pid, x) {
  const g = await gymSettings();
  const kind = x.kind || 'w';
  const o = { sets: +x.sets || g.sets, rMin: +x.rMin || g.rMin, rMax: Math.max(+x.rMax || g.rMax, +x.rMin || g.rMin), start: x.start ?? '', min: x.min };
  const ex = {
    id: newId(), created: Date.now(), place: pid, name: String(x.name).trim(), part: x.part, kind,
    sets: o.sets, rMin: o.rMin, rMax: o.rMax, incr: x.incr != null && x.incr !== '' ? +x.incr : DEFAULT_INCR[kind],
    equip: x.equip || null, target: initTarget(kind, o), last: null, fails: 0, note: '', warn: false, undo: null
  };
  await put('exercises', ex);
  return ex;
}

export async function updateExercise(ex) { await put('exercises', ex); }
export async function deleteExercise(ex) { await remove('exercises', ex.id); }

// 완료: 결과(res)로 다음 목표를 계산해 저장하고, 날짜별 기록에도 남긴다.
// 같은 날 다시 기록하면 오늘 처음 시작할 때의 목표(undo)에서 다시 계산한다.
export async function finish(ex, res) {
  const d = today();
  if (doneToday(ex) && ex.last && ex.last.track && ex.last.track !== res.track) await remove('tracks', ex.last.track).catch(() => {}); // 다시 기록하면 예전 경로는 지운다
  const base = doneToday(ex) && ex.undo ? ex.undo : { target: ex.target, fails: ex.fails || 0, last: ex.last || null, note: ex.note || '', warn: !!ex.warn };
  const nx = nextTarget({ ...ex, target: base.target, fails: base.fails }, res, stepsOf(ex, await gymSettings()));
  const next = { ...ex, last: { date: d, ...res }, target: nx.t, fails: nx.fails, note: nx.note, warn: !!nx.warn, buy: nx.buy || null, undo: base };
  await put('exercises', next);
  await put('logs', { id: `${ex.id}_${d}`, exId: ex.id, name: ex.name, place: ex.place, part: ex.part, kind: ex.kind, date: d, ts: Date.now(), ...res, note: nx.note });
  return next;
}

export async function undoToday(ex) {
  if (!ex.undo) return ex;
  if (ex.last && ex.last.track) await remove('tracks', ex.last.track).catch(() => {});
  const back = { ...ex, buy: null, target: ex.undo.target, fails: ex.undo.fails, last: ex.undo.last, note: ex.undo.note || '', warn: !!ex.undo.warn, undo: null };
  await put('exercises', back);
  await remove('logs', `${ex.id}_${today()}`);
  return back;
}

// 다음에 살 무게 (D13): 가진 것 중 가장 무거운 무게까지 다 한 운동을 기구별로 모은다.
// 그 사이 더 무거운 무게를 적어 두었으면 빠진다.
export async function buyList() {
  const g = await gymSettings();
  const out = [];
  for (const e of await getAll('exercises')) {
    if (!e.buy || e.kind !== 'w') continue;
    const steps = stepsOf(e, g);
    if (steps && steps.some((x) => x >= e.buy)) continue;
    const eq = linkedEquip(e, g);
    const base = eq ? baseName(eq) : '';
    const key = `${e.place}|${sameKey(base)}|${e.buy}`;
    const f = out.find((x) => x.key === key);
    if (f) f.exs.push(e.name); else out.push({ key, place: e.place, base, buy: e.buy, exs: [e.name] });
  }
  return out;
}

export async function allLogs() { return (await getAll('logs')).sort((a, b) => b.ts - a.ts); }

// 장소 옮기기: 잘못된 장소에 넣었을 때 그 장소의 운동·기구·기록을 다른 장소로 한 번에 옮긴다.
// 되돌리기용으로 옮기기 전 상태를 돌려준다.
export async function movePlace(from, to) {
  const exs = (await getAll('exercises')).filter((e) => e.place === from);
  const logs = (await getAll('logs')).filter((l) => l.place === from);
  const g = await gymSettings();
  const backup = { from, to, exIds: exs.map((e) => e.id), logIds: logs.map((l) => l.id), equipFrom: [...(g.equip[from] || [])], equipTo: [...(g.equip[to] || [])] };
  for (const e of exs) await put('exercises', { ...e, place: to });
  for (const l of logs) await put('logs', { ...l, place: to });
  const merged = [...backup.equipTo];
  for (const n of backup.equipFrom) if (!merged.some((x) => sameKey(x) === sameKey(n))) merged.push(n);
  g.equip = { ...g.equip, [to]: merged, [from]: [] };
  backup.weightsFrom = { ...((g.weights || {})[from] || {}) }; backup.weightsTo = { ...((g.weights || {})[to] || {}) };
  g.weights = { ...(g.weights || {}), [to]: { ...backup.weightsFrom, ...backup.weightsTo }, [from]: {} };
  await saveGym(g);
  return { backup, n: exs.length, eq: backup.equipFrom.length };
}

export async function undoMove(b) {
  const exs = await getAll('exercises');
  for (const e of exs) if (b.exIds.includes(e.id)) await put('exercises', { ...e, place: b.from });
  const logs = await getAll('logs');
  for (const l of logs) if (b.logIds.includes(l.id)) await put('logs', { ...l, place: b.from });
  const g = await gymSettings();
  g.equip = { ...g.equip, [b.from]: b.equipFrom, [b.to]: b.equipTo };
  g.weights = { ...(g.weights || {}), [b.from]: b.weightsFrom || {}, [b.to]: b.weightsTo || {} };
  await saveGym(g);
}
