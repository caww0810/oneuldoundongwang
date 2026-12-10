// 앱 시작점: 언어 불러오기, 아래 탭 만들기, 화면 바꾸기, 서비스 워커 등록 (집밥요리왕과 같은 틀).
import { h } from './ui.js';
import { t, setLanguage } from './i18n/index.js';
import { getSetting, requestPersistence } from './store.js';
import { DEFAULT_SETTINGS } from './defaults.js';
import { loadPlace, currentPlace } from './exercises.js';
import * as home from './views/home.js';
import * as workout from './views/workout.js';
import * as add from './views/add.js';
import * as log from './views/log.js';
import * as gym from './views/gym.js';
import * as settings from './views/settings.js';
import { icon } from './icons.js';

// 아래 탭 5개. 앱을 열면 '홈'. 설정은 위쪽 톱니바퀴로
const TABS = [
  { id: 'home', view: () => home.render({ rerender: show }) },
  { id: 'workout', view: () => workout.render({ rerender: show }) },
  { id: 'add', view: () => add.render({ rerender: show }) },
  { id: 'log', view: () => log.render() },
  { id: 'gym', view: () => gym.render({ rerender: show }) }
];
const ROUTES = [...TABS, { id: 'settings', view: () => settings.render({ rerender: show }) }];

function currentTab() {
  const id = location.hash.replace('#', '');
  return ROUTES.find((tab) => tab.id === id) || TABS[0];
}

function drawTopbar(active) {
  const bar = document.querySelector('.topbar');
  let gear = bar.querySelector('.top-gear');
  if (!gear) {
    gear = h('a', { class: 'top-gear', href: '#settings', 'aria-label': t('tabs.settings') }, icon('settings', 24));
    bar.append(gear);
  }
  gear.classList.toggle('active', active.id === 'settings');
}

function drawTabbar(active) {
  document.getElementById('tabbar').replaceChildren(
    ...TABS.map((tab) => h('a', {
      href: `#${tab.id}`,
      class: `tab${tab.id === active.id ? ' active' : ''}`,
      'aria-current': tab.id === active.id ? 'page' : null
    }, icon(tab.id, 24, 'tab-icon'), h('span', { class: 'tab-label' }, t(`tabs.${tab.id}`))))
  );
}

async function show() {
  const tab = currentTab();
  drawTabbar(tab);
  drawTopbar(tab);
  // 운동·넣기 화면 제목 옆에 지금 장소 이름 (누르면 홈에서 바꾸기)
  const title = document.getElementById('screen-title');
  title.replaceChildren(tab.id === 'home' ? t('app.name') : t(`tabs.${tab.id}`));
  if (['workout', 'add'].includes(tab.id)) title.append(h('a', { class: 'title-place', href: '#home' }, currentPlace().name));
  document.title = t('app.name');
  const view = document.getElementById('view');
  view.replaceChildren(await tab.view());
  window.scrollTo(0, 0);
}

async function start() {
  window.__undongStarted = true; // index.html의 '시작 확인'이 이걸 본다
  const s = await getSetting('app', DEFAULT_SETTINGS);
  await setLanguage(s.language);
  await loadPlace();
  window.addEventListener('hashchange', show);
  await show();
  requestPersistence();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
}

start();
