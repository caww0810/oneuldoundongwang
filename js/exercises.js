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

export async function gymSettings() { return getSetting('gym', { ...DEFAULT_GOAL, equip: {} }); }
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
    target: initTarget(kind, o), last: null, fails: 0, note: '', warn: false, undo: null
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
  const nx = nextTarget({ ...ex, target: base.target, fails: base.fails }, res);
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
  await saveGym(g);
}
