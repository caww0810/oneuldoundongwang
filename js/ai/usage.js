// 오늘 AI에게 보낸 요청 수를 센다 (D53).
// Gemini 무료 사용량은 미국 태평양 시간 자정에 다시 채워지므로, '오늘'도 그 기준으로 센다.
// 실패한 요청(붐빔·한도·시간 초과)도 Google 쪽에서는 한 번으로 세므로 모두 센다.
import { getSetting, setSetting } from '../store.js';

const LA = 'America/Los_Angeles';
const KEY = 'usage';

// 태평양 시간 기준 날짜 'YYYY-MM-DD'
export function quotaDay(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: LA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

// 다음 사용량 초기화 시각(태평양 시간 자정)을 이 기기 시각으로
export function nextReset(now = new Date()) {
  const la = new Date(now.toLocaleString('en-US', { timeZone: LA }));
  const here = new Date(now.toLocaleString('en-US'));
  const diff = here - la; // 이 기기 시간과 태평양 시간의 차이
  const mid = new Date(la);
  mid.setHours(24, 0, 0, 0);
  const t = mid.getTime() + diff - (here - now);
  return new Date(Math.round(t / 60000) * 60000);
}

// "오늘 17:00" / "내일 16:00" 같은 말을 만들 재료
export function resetText(now = new Date()) {
  const r = nextReset(now);
  const sameDay = r.toDateString() === now.toDateString();
  const hm = `${String(r.getHours()).padStart(2, '0')}:${String(r.getMinutes()).padStart(2, '0')}`;
  return { sameDay, hm };
}

export async function getUsage() {
  const u = await getSetting(KEY, null);
  const day = quotaDay();
  return u && u.day === day ? u : { day, total: 0, byModel: {} };
}

export async function countRequest(model) {
  const u = await getUsage();
  u.total += 1;
  u.byModel[model] = (u.byModel[model] || 0) + 1;
  await setSetting(KEY, u);
  return u;
}
