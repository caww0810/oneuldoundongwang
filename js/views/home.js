// 홈(시작 화면): 인사 + 장소 탭 + 바로 가기 + 오늘 할 운동. AI는 부르지 않는다 (집밥요리왕 홈과 같은 틀).
import { h } from '../ui.js';
import { t } from '../i18n/index.js';
import { icon } from '../icons.js';
import { placeTabs } from './places.js';
import { currentPlace, exercisesAt, doneToday, allLogs } from '../exercises.js';
import { fmt } from '../progress.js';
import { today } from '../date.js';

function greeting(now = new Date()) {
  const hr = now.getHours();
  const part = hr < 5 ? 'night' : hr < 11 ? 'morning' : hr < 17 ? 'afternoon' : hr < 22 ? 'evening' : 'night';
  const days = t('home.weekdays').split(',');
  return { hello: t(`home.hello.${part}`), date: t('home.date', { m: now.getMonth() + 1, d: now.getDate(), w: days[now.getDay()] }) };
}

export function weekDays(logs) {
  const d = new Date(); d.setDate(d.getDate() - 6);
  const from = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return new Set(logs.filter((l) => l.date >= from).map((l) => l.date)).size;
}

export async function render({ rerender } = {}) {
  const place = currentPlace();
  const list = await exercisesAt(place.id);
  const logs = await allLogs();
  const todo = list.filter((e) => !doneToday(e));
  const done = list.filter(doneToday);
  const g = greeting();
  const goEx = (id) => { sessionStorage.setItem('openEx', id); location.hash = '#workout'; };

  return h('div', { class: 'home' },
    placeTabs(rerender),
    h('section', { class: 'hello' },
      h('p', { class: 'hello-date' }, g.date),
      h('h2', { class: 'hello-title' }, g.hello),
      h('p', { class: 'hello-sub' }, list.length
        ? t('home.summary', { place: place.name, n: list.length, done: logs.filter((l) => l.date === today()).length, days: weekDays(logs) })
        : t('home.empty', { place: place.name }))),

    h('div', { class: 'grid2' },
      h('a', { class: 'big-tile hero', href: list.length ? '#workout' : '#add' },
        icon(list.length ? 'workout' : 'camera', 30, 'ic'),
        h('div', {}, h('div', { class: 't' }, list.length ? t('home.start') : t('home.addFirst')),
          h('div', { class: 's' }, list.length ? t('home.startSub') : t('home.addFirstSub')))),
      h('a', { class: 'big-tile', href: '#add' },
        icon('camera', 26, 'ic'),
        h('div', {}, h('div', { class: 't' }, t('home.add')), h('div', { class: 's' }, t('home.addSub')))),
      h('a', { class: 'big-tile', href: '#gym' },
        icon('gym', 26, 'ic'),
        h('div', {}, h('div', { class: 't' }, t('home.gym')), h('div', { class: 's' }, t('home.gymSub')))),
      h('a', { class: 'big-tile log', href: '#log' },
        icon('log', 26, 'ic'),
        h('div', {}, h('div', { class: 't' }, t('home.log')),
          h('div', { class: 's' }, logs.length ? t('home.logSub', { n: new Set(logs.map((l) => l.date)).size }) : t('home.logSubEmpty'))))
    ),

    todo.length ? [
      h('h3', { class: 'sec-title' }, t('home.todoTitle', { n: todo.length })),
      h('div', { class: 'grid2' }, todo.slice(0, 8).map((e) => h('button', { class: 'tile', onclick: () => goEx(e.id) },
        h('span', { class: 'cu' }, e.part),
        h('span', { class: 't' }, e.name),
        h('span', { class: 's' }, `${t('workout.target')} ${fmt(e.kind, e.target)}`))))
    ] : null,
    done.length ? [
      h('h3', { class: 'sec-title' }, t('home.doneTitle')),
      h('div', { class: 'grid2' }, done.map((e) => h('button', { class: 'tile done', onclick: () => goEx(e.id) },
        h('span', { class: 'cu ok' }, t('workout.doneBadge')),
        h('span', { class: 't' }, e.name),
        h('span', { class: 's' }, `${t('workout.next')} ${fmt(e.kind, e.target)}`))))
    ] : null
  );
}
