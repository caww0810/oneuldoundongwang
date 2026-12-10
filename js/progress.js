// 다음 목표 계산 (점진적 과부하, D4: 더블 프로그레션).
// 무게: 같은 무게에서 세트마다 1회씩 늘리고, 모든 세트가 상한을 채우면 증량 단위만큼 올리고 하한부터 다시.
//       하한을 못 채운 날이 두 번 이어지면 한 칸 내린다(디로드).
// 맨몸: 목표 횟수를 다 채우면 +증량 단위(기본 1회). 시간: +증량 단위(기본 5초). 러닝: 목표 거리를 채우면 +증량 단위(기본 0.5km), 같은 페이스.
import { t } from './i18n/index.js';

const r2 = (x) => Math.round(x * 100) / 100;
const fillN = (n, v) => Array.from({ length: n }, () => v);

export function initTarget(kind, o) {
  const n = o.sets || 3;
  if (kind === 'w') return { w: o.start === '' || o.start == null ? null : +o.start, reps: fillN(n, o.rMin) };
  if (kind === 'b') return { reps: fillN(n, +o.start || 10) };
  if (kind === 't') return { secs: fillN(n, +o.start || 30) };
  return { dist: +o.start || 3, min: +o.min || 20 };
}

// steps: 가진 무게 목록(덤벨처럼 무게가 정해진 기구). 있으면 증량 단위 대신 다음 무게로 올리고 내린다.
export function stepUp(w, inc, steps) {
  if (steps && steps.length) { const up = steps.find((x) => x > w); return up == null ? null : up; }
  return r2(w + inc);
}
// 가장 무거운 무게까지 다 했을 때 다음에 살 무게: 가진 무게 사이 간격만큼 더 (D13)
export function nextBuy(w, steps, inc) {
  const s = (steps || []).filter((x) => x <= w);
  const gap = s.length >= 2 ? s[s.length - 1] - s[s.length - 2] : (+inc || 2);
  return r2(w + (gap > 0 ? gap : 2));
}
export function stepDown(w, inc, steps) {
  if (steps && steps.length) { const down = [...steps].reverse().find((x) => x < w); return down == null ? w : down; }
  return Math.max(0, r2(w - inc));
}

export function nextTarget(ex, res, steps) {
  const n = ex.sets, inc = +ex.incr || 0, f = ex.fails || 0;
  if (ex.kind === 'w') {
    const r = res.reps, lo = ex.rMin, hi = ex.rMax;
    if (r.length >= n && r.every((x) => x >= hi)) {
      const w2 = stepUp(res.w, inc, steps);
      if (w2 == null) { const buy = nextBuy(res.w, steps, inc); return { t: { w: res.w, reps: fillN(n, hi) }, fails: 0, note: t('progress.top', { hi, w: res.w, buy }), buy }; }
      return { t: { w: w2, reps: fillN(n, lo) }, fails: 0, note: t('progress.up', { hi, w: w2, lo }), up: true };
    }
    const nx = Array.from({ length: n }, (_, i) => Math.min(hi, Math.max(lo, (r[i] || 0) + 1)));
    if (r.length < n || r.some((x) => x < lo)) {
      if (f + 1 >= 2 && res.w > 0) return { t: { w: stepDown(res.w, inc, steps), reps: fillN(n, lo) }, fails: 0, note: t('progress.deload', { lo }), warn: true };
      return { t: { w: res.w, reps: nx }, fails: f + 1, note: t('progress.miss', { lo }), warn: true };
    }
    return { t: { w: res.w, reps: nx }, fails: 0, note: t('progress.more') };
  }
  if (ex.kind === 'b' || ex.kind === 't') {
    const key = ex.kind === 'b' ? 'reps' : 'secs';
    const tr = ex.target[key], r = res[key];
    const ok = r.length >= n && r.every((x, i) => x >= (tr[i] ?? tr[0]));
    return ok
      ? { t: { [key]: Array.from({ length: n }, (_, i) => (r[i] ?? 0) + inc) }, fails: 0, note: t(ex.kind === 'b' ? 'progress.upReps' : 'progress.upSecs', { inc }), up: true }
      : { t: { [key]: tr }, fails: 0, note: t('progress.again'), warn: true };
  }
  const td = ex.target.dist, pace = res.dist > 0 ? res.min / res.dist : ex.target.min / td;
  if (res.dist >= td) { const d = r2(td + inc); return { t: { dist: d, min: Math.round(d * pace) }, fails: 0, note: t('progress.upDist', { d }), up: true }; }
  return { t: ex.target, fails: 0, note: t('progress.again'), warn: true };
}

const pad = (n) => String(n).padStart(2, '0');
function paceText(d, m) {
  if (!(d > 0) || !(m > 0)) return '';
  const p = m / d, mm = Math.floor(p), ss = Math.round((p - mm) * 60) % 60;
  return ` · ${mm}'${pad(ss)}"/km`;
}

// 기록·목표를 한 줄로: "40kg · 10/9/8회", "3km · 20분 · 6'40\"/km"
export function fmt(kind, o) {
  if (!o) return '-';
  if (kind === 'w') return o.w == null ? t('fmt.wNone', { reps: o.reps.join('/') }) : t('fmt.w', { w: o.w, reps: o.reps.join('/') });
  if (kind === 'b') return t('fmt.b', { reps: o.reps.join('/') });
  if (kind === 't') return t('fmt.t', { secs: o.secs.join('/') });
  return t('fmt.c', { dist: o.dist, min: o.min }) + paceText(o.dist, o.min);
}
