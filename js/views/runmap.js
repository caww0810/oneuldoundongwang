// 러닝 경로 화면 (D15): GPS로 달리며 지도에 그리기, 지난 경로 보기.
// 아이폰 홈 화면 웹앱은 화면이 켜져 있고 이 앱이 앞에 있을 때만 위치를 받는다. 그래서 화면을 켜 두고,
// 화면이 꺼졌다 돌아오면 끊긴 시간을 알려 주고 그 사이는 직선으로 잇는다.
import { h, fill } from '../ui.js';
import { t } from '../i18n/index.js';
import { keepScreenOn } from '../recorder.js';
import { drawMap } from '../map.js';
import { accept, distKm, loadLive, saveLive, clearLive, pace, clock } from '../track.js';

const overlay = () => { const el = h('div', { class: 'run-overlay' }); document.body.appendChild(el); document.body.classList.add('no-scroll'); return el; };
const closeOverlay = (el) => { el.remove(); document.body.classList.remove('no-scroll'); };

// 달리며 기록. 끝나면 onFinish({ pts, dist, secs, gaps })
export async function openTracker({ onFinish }) {
  const el = overlay();
  const live = await loadLive();
  const fresh = () => ({ startedAt: 0, pts: [], pausedMs: 0, pausedAt: 0, gaps: 0 });
  let s = fresh();
  let lastFix = Date.now(), watch = null, release = () => {}, tick = null, map = null, hiddenAt = 0, gapNext = false, cancelSure = false;
  const st = { dist: h('b', {}, '0.00'), time: h('b', {}, '0:00'), pace: h('b', {}, '—') };
  const msg = h('p', { class: 'run-msg' }, '');
  const mapEl = h('div', { class: 'run-map' });
  const ctrl = h('div', { class: 'run-ctrl' });

  const running = () => s.startedAt && !s.pausedAt;
  const secs = () => (s.startedAt ? ((s.pausedAt || Date.now()) - s.startedAt - s.pausedMs) / 1000 : 0);
  const show = () => {
    const d = distKm(s.pts), sc = secs();
    st.dist.textContent = d.toFixed(2); st.time.textContent = clock(sc); st.pace.textContent = pace(d, sc) || '—';
  };
  const onPos = (pos) => {
    if (!running()) return;
    const p = [Math.round(pos.coords.latitude * 1e6) / 1e6, Math.round(pos.coords.longitude * 1e6) / 1e6, pos.timestamp || Date.now()];
    const prev = s.pts[s.pts.length - 1];
    if (!gapNext && !accept(prev, p, pos.coords.accuracy || 0)) return;
    if (gapNext) { if ((pos.coords.accuracy || 0) > 30) return; p.push(1); gapNext = false; s.gaps++; }
    s.pts.push(p); map && map.add(p); show();
    if (s.pts.length % 5 === 0) saveLive(s);
    lastFix = Date.now();
    if (msg.dataset.kind === 'wait' || msg.dataset.kind === 'err') { msg.textContent = ''; msg.dataset.kind = ''; }
  };
  // 시간 초과(3)는 서 있을 때도 생기므로, 20초 넘게 위치가 안 들어올 때만 알린다
  const onErr = (e) => { if (e.code === 3 && Date.now() - lastFix < 20000) return; msg.dataset.kind = 'err'; msg.textContent = e.code === 1 ? t('run.denied') : t('run.noGps'); };
  const startWatch = () => {
    if (!navigator.geolocation) { onErr({ code: 2 }); return; }
    if (watch == null) watch = navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  };
  const stopWatch = () => { if (watch != null) navigator.geolocation.clearWatch(watch); watch = null; };
  const lock = async () => { release(); release = await keepScreenOn(); };

  // 화면이 꺼졌다 돌아오면: 화면 켜 두기를 다시 걸고, 끊긴 시간을 알려 준다
  const onVis = async () => {
    if (document.hidden) { if (running()) { hiddenAt = Date.now(); saveLive(s); } return; }
    if (!s.startedAt) return;
    await lock();
    if (hiddenAt && running()) {
      const min = Math.round((Date.now() - hiddenAt) / 60000);
      if (Date.now() - hiddenAt > 15000) { gapNext = true; msg.dataset.kind = 'gap'; msg.textContent = t('run.gap', { min: Math.max(1, min) }); }
      hiddenAt = 0;
    }
  };
  document.addEventListener('visibilitychange', onVis);

  const cleanup = () => { stopWatch(); release(); clearInterval(tick); document.removeEventListener('visibilitychange', onVis); map && map.remove(); closeOverlay(el); };

  const begin = async (from) => {
    s = from || { ...fresh(), startedAt: Date.now() };
    if (from && from.pausedAt === 0 && from.pts.length) gapNext = true; // 앱을 다시 연 경우: 끊긴 사이를 직선으로
    await lock(); startWatch();
    msg.dataset.kind = 'wait'; msg.textContent = t('run.waiting');
    map = map || await drawMap(mapEl, s.pts, { follow: true }).catch(() => null);
    if (!map) fill(mapEl, h('p', { class: 'hint', style: 'padding:16px' }, t('run.noMap')));
    tick = setInterval(show, 1000); show(); drawCtrl(); saveLive(s);
  };
  const pause = () => { s.pausedAt = Date.now(); saveLive(s); drawCtrl(); show(); };
  const resume = () => { s.pausedMs += Date.now() - s.pausedAt; s.pausedAt = 0; gapNext = true; saveLive(s); drawCtrl(); };
  const done = async () => {
    if (s.pausedAt) { s.pausedMs += Date.now() - s.pausedAt; s.pausedAt = 0; }
    const out = { pts: s.pts, dist: distKm(s.pts), secs: Math.round(secs()), gaps: s.gaps, source: 'gps' };
    await clearLive(); cleanup();
    onFinish && onFinish(out);
  };
  const cancel = async () => {
    if (s.startedAt && s.pts.length > 1 && !cancelSure) { cancelSure = true; msg.dataset.kind = 'err'; msg.textContent = t('run.cancelSure'); drawCtrl(); return; }
    await clearLive(); cleanup();
  };

  const drawCtrl = () => fill(ctrl,
    !s.startedAt ? h('button', { class: 'btn primary wide', onclick: () => begin() }, t('run.start'))
      : s.pausedAt ? [h('button', { class: 'btn primary', style: 'flex:1', onclick: resume }, t('run.resume')), h('button', { class: 'btn', style: 'flex:1', onclick: done }, t('run.finish'))]
        : [h('button', { class: 'btn', style: 'flex:1', onclick: pause }, t('run.pause')), h('button', { class: 'btn primary', style: 'flex:1', onclick: done }, t('run.finish'))],
    h('button', { class: 'btn ghost wide', onclick: cancel }, cancelSure ? t('run.cancelYes') : t(s.startedAt ? 'run.cancel' : 'workout.close')));

  fill(el,
    h('div', { class: 'run-stats' },
      h('div', {}, st.dist, h('small', {}, 'km')), h('div', {}, st.time, h('small', {}, t('run.timeL'))), h('div', {}, st.pace, h('small', {}, t('run.paceL')))),
    mapEl, msg, ctrl,
    h('p', { class: 'hint run-note' }, t('run.note')));

  // 달리던 기록이 남아 있으면(앱이 다시 열림) 이어 하기
  if (live && live.startedAt && Date.now() - live.startedAt < 6 * 3600 * 1000 && live.pts) {
    fill(ctrl,
      h('p', { class: 'hint' }, t('run.resumeAsk', { km: distKm(live.pts).toFixed(2) })),
      h('button', { class: 'btn primary wide', onclick: () => begin({ ...live, pausedAt: 0 }) }, t('run.resumeOld')),
      h('button', { class: 'btn ghost wide', onclick: async () => { await clearLive(); drawCtrl(); } }, t('run.newRun')));
    drawMap(mapEl, live.pts).then((m) => { map = m; }).catch(() => {});
  } else {
    drawCtrl();
    drawMap(mapEl, [], { follow: true }).then((m) => { map = m; }).catch(() => fill(mapEl, h('p', { class: 'hint', style: 'padding:16px' }, t('run.noMap'))));
  }
}

// 지난 경로 보기
export async function openMapView(tr, title) {
  const el = overlay();
  const mapEl = h('div', { class: 'run-map' });
  let map = null;
  fill(el,
    h('div', { class: 'run-stats' },
      h('div', {}, h('b', {}, (tr.dist || 0).toFixed(2)), h('small', {}, 'km')),
      h('div', {}, h('b', {}, tr.secs ? clock(tr.secs) : '—'), h('small', {}, t('run.timeL'))),
      h('div', {}, h('b', {}, pace(tr.dist, tr.secs) || '—'), h('small', {}, t('run.paceL')))),
    title ? h('p', { class: 'run-msg' }, title) : null,
    mapEl,
    tr.gaps ? h('p', { class: 'hint run-note' }, t('run.gapNote', { n: tr.gaps })) : null,
    h('div', { class: 'run-ctrl' }, h('button', { class: 'btn primary wide', onclick: () => { map && map.remove(); closeOverlay(el); } }, t('workout.close'))));
  map = await drawMap(mapEl, tr.pts || []).catch(() => { fill(mapEl, h('p', { class: 'hint', style: 'padding:16px' }, t('run.noMap'))); return null; });
}
