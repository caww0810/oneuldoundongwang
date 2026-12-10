// AI 작업 중 화면: 지금 어느 단계인지, 몇 초 지났는지 보여 주고, 취소할 수 있게 한다.
import { h } from '../ui.js';
import { t } from '../i18n/index.js';
import { keepScreenOn } from '../recorder.js';

// input: 'video' | 'photo' | 'voice' | 'text' — 오래 걸릴 때 안내를 입력 종류에 맞게 고른다.
export function workingPanel({ firstText, onCancel, input = 'text' }) {
  const ctrl = new AbortController();
  const stage = h('p', { class: 'stage' }, firstText);
  const bar = h('div', { class: 'progress', hidden: true }, h('div', { class: 'progress-fill' }));
  const clock = h('p', { class: 'hint elapsed' }, '');
  // 지금 몇 번째 AI 버전으로, 몇 초까지 기다리는지 (D42)
  const versionLine = h('p', { class: 'hint version-line', hidden: true }, '');
  const slowTip = h('p', { class: 'hint slow-tip', hidden: true }, t(input === 'video' ? 'working.slowTipVideo' : 'working.slowTip'));
  let sec = 0;
  const timer = setInterval(() => {
    sec++;
    clock.textContent = t('working.elapsed', { sec });
    if (sec === 45) slowTip.hidden = false;
  }, 1000);

  const el = h('div', { class: 'working' },
    h('div', { class: 'spinner', 'aria-hidden': 'true' }),
    stage, bar, clock, versionLine, h('p', { class: 'hint stay-here' }, t('working.stayHere')), slowTip,
    h('button', { class: 'btn ghost wide', onclick: () => { ctrl.abort(); stop(); onCancel(); } }, t('working.cancel'))
  );

  // AI 작업 중에는 화면이 저절로 꺼지지 않게 (꺼지면 아이폰이 보내기를 멈춤, D41)
  let release = () => {};
  keepScreenOn().then((r) => { release = r; });
  const stop = () => { clearInterval(timer); release(); };

  // analyze()의 onStatus 에 그대로 넘긴다.
  const update = (kind, info = {}) => {
    if (kind === 'upload') {
      bar.hidden = false;
      versionLine.hidden = true;
      bar.firstChild.style.width = `${info.pct}%`;
      stage.textContent = t('working.upload', { pct: info.pct, mb: info.mb });
    } else {
      bar.hidden = true;
      if (kind === 'preparing') stage.textContent = t('working.preparing');
      if (kind === 'thinking') stage.textContent = t('working.thinking');
      if (kind === 'searching') { stage.textContent = t('working.searching'); versionLine.hidden = true; }
      if ((kind === 'thinking' || kind === 'switch') && info.total) {
        versionLine.hidden = false;
        versionLine.textContent = info.n < info.total ? t('working.versionWait', info) : t('working.versionLast', info);
      }
      if (kind === 'upload' || kind === 'preparing' || kind === 'batch') versionLine.hidden = true;
      if (kind === 'switch') stage.textContent = t(`working.switch.${info.reason || 'busy'}`, { n: info.n, total: info.total });
      if (kind === 'lastTry') stage.textContent = t('working.lastTry');
      if (kind === 'batch') stage.textContent = t('working.batch', info);
    }
  };

  return { el, update, stop, signal: ctrl.signal };
}
