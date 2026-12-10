// 무료 사용량 오류를 정확한 말로 (D53): 1분 한도면 "○초 뒤", 하루 한도면 "오늘 17:00 이후"
import { h } from '../ui.js';
import { t } from '../i18n/index.js';
import { getUsage, resetText } from '../ai/usage.js';

export function quotaText(e) {
  if (e.scope === 'minute') return t('ai.quotaMinute', { sec: e.retrySec || 60 });
  const r = resetText();
  const when = t(r.sameDay ? 'ai.today' : 'ai.tomorrow', { hm: r.hm });
  if (e.scope === 'day') return t('ai.quotaDay', { when });
  return t('ai.quotaUnknown', { when });
}

// "오늘 AI 요청 ○번" 한 줄 (기기에서 센 값)
export function usageLine() {
  const p = h('p', { class: 'hint usage-line' });
  getUsage().then((u) => { p.textContent = t('ai.usageToday', { n: u.total, when: (() => { const r = resetText(); return t(r.sameDay ? 'ai.today' : 'ai.tomorrow', { hm: r.hm }); })() }); });
  return p;
}
