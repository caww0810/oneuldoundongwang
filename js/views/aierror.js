// AI 오류를 쉬운 말로 (집밥요리왕 넣기·요리 화면과 같은 방식, 영어 원문은 '자세히'에만)
import { h } from '../ui.js';
import { t } from '../i18n/index.js';
import { quotaText, usageLine } from './quota.js';

const MAP = { nokey: 'ai.noKey', badkey: 'ai.badKey', offline: 'ai.offline', toobig: 'ai.tooBig', busy: 'ai.busy', quota: 'ai.quota', timeout: 'ai.timeout', nomodel: 'ai.noModel' };

export function aiErrorBox(e, { retry, back, retryLabel, backLabel } = {}) {
  const needSettings = e.kind === 'nokey' || e.kind === 'badkey' || e.kind === 'nomodel';
  return h('div', { class: 'working' },
    h('p', { class: 'status error' }, e.kind === 'quota' ? quotaText(e) : t(MAP[e.kind] || 'ai.fail')),
    e.kind === 'quota' ? usageLine() : null,
    !MAP[e.kind] || e.kind === 'nomodel' ? h('details', { class: 'err-detail' }, h('summary', {}, t('ai.detail')), h('p', {}, e.message)) : null,
    needSettings ? h('a', { class: 'btn primary wide link-btn', href: '#settings' }, t('ai.goSettings'))
      : retry ? h('button', { class: 'btn primary wide', onclick: retry }, retryLabel) : null,
    back ? h('button', { class: 'btn ghost wide', onclick: back }, backLabel) : null
  );
}
