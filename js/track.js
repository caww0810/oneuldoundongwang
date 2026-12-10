// 러닝 경로 (D15): GPS로 달리며 기록하거나 GPX 파일을 가져와 지도에 그린다.
// 아이폰 홈 화면 웹앱은 화면이 켜져 있고 앱이 앞에 있을 때만 위치를 받는다.
import { put, get, getAll, remove, newId, getSetting, setSetting } from './store.js';

const R = 6371000;
const rad = (x) => (x * Math.PI) / 180;
export function meters(a, b) {
  const dLat = rad(b[0] - a[0]), dLng = rad(b[1] - a[1]);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
// 점 목록 [lat, lng, t(ms), gap?]의 거리(km). gap이 있는 점은 끊긴 뒤 다시 잡힌 점(직선으로 이음)
export function distKm(pts) {
  let m = 0;
  for (let i = 1; i < pts.length; i++) m += meters(pts[i - 1], pts[i]);
  return Math.round(m / 10) / 100;
}

// GPS 점 걸러 내기: 정확도가 나쁘거나(30m 넘음), 너무 가깝거나(4m 안), 말이 안 되게 빠르면(초속 12m 넘음) 버린다
export function accept(prev, p, acc) {
  if (acc > 30) return false;
  if (!prev) return true;
  const d = meters(prev, p), dt = (p[2] - prev[2]) / 1000;
  if (d < 4) return false;
  if (dt > 0 && d / dt > 12) return false;
  return true;
}

// 달리는 중인 경로는 몇 점마다 기기에 저장해 둔다 (앱이 다시 열려도 이어 하게)
export const loadLive = () => getSetting('liveTrack', null).catch(() => null);
export const saveLive = (x) => setSetting('liveTrack', x).catch(() => {});
export const clearLive = () => setSetting('liveTrack', null).catch(() => {});

export async function saveTrack(tr) {
  const x = { id: newId(), ts: Date.now(), ...tr };
  await put('tracks', x);
  return x;
}
export const getTrack = (id) => get('tracks', id);
export const allTracks = () => getAll('tracks');
export const removeTrack = (id) => remove('tracks', id);

// GPX(다른 러닝앱·시계에서 내보낸 파일) 읽기 → { pts, dist, secs, date, name }
export function parseGpx(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('gpx');
  const nodes = [...doc.getElementsByTagName('trkpt'), ...(doc.getElementsByTagName('trkpt').length ? [] : doc.getElementsByTagName('rtept'))];
  const pts = [];
  for (const n of nodes) {
    const lat = parseFloat(n.getAttribute('lat')), lng = parseFloat(n.getAttribute('lon'));
    if (!isFinite(lat) || !isFinite(lng)) continue;
    const tm = n.getElementsByTagName('time')[0]?.textContent;
    pts.push([lat, lng, tm ? Date.parse(tm) || 0 : 0]);
  }
  if (pts.length < 2) throw new Error('gpx');
  const t0 = pts[0][2], t1 = pts[pts.length - 1][2];
  const secs = t0 && t1 > t0 ? Math.round((t1 - t0) / 1000) : 0;
  const d = t0 ? new Date(t0) : new Date();
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const name = doc.getElementsByTagName('name')[0]?.textContent || '';
  return { pts: pts.map((p) => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6, p[2]]), dist: distKm(pts), secs, date, name };
}

export const pace = (km, secs) => {
  if (!(km > 0) || !(secs > 0)) return '';
  const s = Math.round(secs / km);
  return `${Math.floor(s / 60)}'${String(s % 60).padStart(2, '0')}"/km`;
};
export const clock = (secs) => {
  const s = Math.max(0, Math.round(secs)), hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`;
};
