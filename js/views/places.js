// 장소 탭 줄: 집밥요리왕의 주방 탭과 같은 모양. 아파트 짐 · PT · 홈짐 · 러닝 중 하나를 고른다.
import { h } from '../ui.js';
import { PLACES } from '../defaults.js';
import { currentPlace, switchPlace } from '../exercises.js';

export function placeTabs(onChange) {
  const cur = currentPlace();
  const tabs = h('div', { class: 'place-tabs', role: 'tablist' },
    PLACES.map((p) => h('button', {
      class: `place-tab${p.id === cur.id ? ' active' : ''}`, role: 'tab', 'aria-selected': p.id === cur.id ? 'true' : 'false',
      onclick: async () => { if (p.id === cur.id) return; await switchPlace(p.id); onChange(); }
    }, p.name)));
  setTimeout(() => tabs.querySelector('.active')?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' }), 0);
  return h('div', { class: 'place-bar' }, tabs);
}
