// 기록: 날짜별로 한 운동. 위에 최근 3주 날짜 띠(점 = 운동한 날), 장소로 거르기.
import { h, fill } from '../ui.js';
import { t } from '../i18n/index.js';
import { PLACES } from '../defaults.js';
import { allLogs } from '../exercises.js';
import { fmt } from '../progress.js';
import { getTrack } from '../track.js';
import { openMapView } from './runmap.js';

const state = { place: 'all', day: null };
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function dayName(s) {
  const [y, m, d] = s.split('-').map(Number);
  const w = t('home.weekdays').split(',')[new Date(y, m - 1, d).getDay()];
  return t('home.date', { m, d, w });
}

export async function render() {
  const all = await allLogs();
  const root = h('div', {});
  const draw = () => {
    const L = all.filter((l) => state.place === 'all' || l.place === state.place);
    const byDay = {};
    L.forEach((l) => { (byDay[l.date] = byDay[l.date] || []).push(l); });
    const days = [];
    for (let i = 20; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push(ymd(d)); }
    const keys = Object.keys(byDay).sort().reverse().filter((k) => !state.day || k === state.day);
    const placeName = (id) => PLACES.find((p) => p.id === id)?.name || id;
    fill(root,
      h('div', { class: 'chips' }, [{ id: 'all', name: t('log.allPlaces') }, ...PLACES].map((p) =>
        h('button', { class: `filter${state.place === p.id ? ' active' : ''}`, onclick: () => { state.place = p.id; draw(); } }, p.name))),
      h('div', { class: 'strip day-strip' }, days.map((s) => h('button', {
        class: `day${byDay[s] ? ' has' : ''}${state.day === s ? ' active' : ''}`, 'aria-label': dayName(s),
        onclick: () => { state.day = state.day === s ? null : s; draw(); }
      }, h('small', {}, `${+s.slice(5, 7)}월`), h('b', {}, String(+s.slice(8))), h('i', {})))),
      state.day ? h('button', { class: 'btn ghost wide', onclick: () => { state.day = null; draw(); } }, t('log.allDays')) : null,
      keys.length ? keys.map((k) => h('section', { class: 'card' },
        h('h2', {}, dayName(k), h('span', { class: 'hint' }, ` · ${t('log.count', { n: byDay[k].length })}`)),
        byDay[k].sort((a, b) => a.ts - b.ts).map((l) => h('div', { class: 'log-row' },
          h('div', {}, h('strong', {}, l.name), h('div', { class: 'hint' }, `${placeName(l.place)} · ${l.part}`)),
          h('div', { class: 'log-v' }, fmt(l.kind, l),
            l.track ? h('button', { class: 'btn small', onclick: async () => { const tr = await getTrack(l.track); if (tr) openMapView(tr, `${dayName(l.date)} · ${l.name}`); } }, t('run.map')) : null)))))
        : h('div', { class: 'card' }, h('p', { class: 'hint' }, state.day ? t('log.emptyDay') : t('log.empty'))));
    setTimeout(() => root.querySelector('.day-strip')?.scrollTo({ left: 9999 }), 0);
  };
  draw();
  return root;
}
