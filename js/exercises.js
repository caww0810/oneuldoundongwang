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

export async function gymSettings() { return getSetting('gym', { ...DEFAULT_GOAL, equip: {}, weights: {} }); }

// 운동이 쓰는 기구: 고치기에서 고른 것(ex.equip), 없으면 이름으로 찾기 ("덤벨 숄더프레스" → "덤벨 (2~20kg)")
const headWord = (s) => String(s || '').replace(/\([^)]*\)/g, ' ').trim().split(/\s+/)[0] || '';
export function linkedEquip(ex, g) {
  const list = (g.equip || {})[ex.place] || [];
  if (ex.equip && list.includes(ex.equip)) return ex.equip;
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
// 기구의 가진 무게: 직접 적은 것이 먼저, 없으면 이름 괄호 속 무게
export function equipWeights(pid, eq, g) {
  const w = ((g.weights || {})[pid] || {})[eq];
  return Array.isArray(w) && w.length ? [...w].sort((a, b) => a - b) : weightsFromName(eq);
}
// 그 기구의 가진 무게 (작은 것부터). 없으면 null
export function stepsOf(ex, g) {
  const eq = linkedEquip(ex, g);
  const w = eq && equipWeights(ex.place, eq, g);
  return Array.isArray(w) && w.length ? [...w].sort((a, b) => a - b) : null;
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
  for (const n of names) if (n && !list.some((x) => sameKey(x) === sameKey(n))) list.push(n);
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
  const base = doneToday(ex) && ex.undo ? ex.undo : { target: ex.target, fails: ex.fails || 0, last: ex.last || null, note: ex.note || '', warn: !!ex.warn };
  const nx = nextTarget({ ...ex, target: base.target, fails: base.fails }, res, stepsOf(ex, await gymSettings()));
  const next = { ...ex, last: { date: d, ...res }, target: nx.t, fails: nx.fails, note: nx.note, warn: !!nx.warn, undo: base };
  await put('exercises', next);
  await put('logs', { id: `${ex.id}_${d}`, exId: ex.id, name: ex.name, place: ex.place, part: ex.part, kind: ex.kind, date: d, ts: Date.now(), ...res, note: nx.note });
  return next;
}

export async function undoToday(ex) {
  if (!ex.undo) return ex;
  const back = { ...ex, target: ex.undo.target, fails: ex.undo.fails, last: ex.undo.last, note: ex.undo.note || '', warn: !!ex.undo.warn, undo: null };
  await put('exercises', back);
  await remove('logs', `${ex.id}_${today()}`);
  return back;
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
