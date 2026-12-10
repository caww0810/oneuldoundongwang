// 운동 화면: 장소 탭 → 부위 → 운동 카드. 카드마다 직전 기록과 오늘 목표, 세트별 ✓, 완료 → 다음 목표.
import { h, fill, toast } from '../ui.js';
import { t } from '../i18n/index.js';
import { PARTS } from '../defaults.js';
import { placeTabs } from './places.js';
import { exerciseForm, applyEdit } from './exform.js';
import { currentPlace, exercisesAt, doneToday, finish, undoToday, updateExercise, deleteExercise, gymSettings, allLogs, equipOf, addExercise, stepsOf } from '../exercises.js';
import { stepUp, stepDown } from '../progress.js';

// 운동 이름으로 유튜브 자세 영상 검색 (앱 밖에서 열림)
export const videoLink = (name) => `https://www.youtube.com/results?search_query=${encodeURIComponent(`${name} 자세`)}`;
import { fmt, initTarget } from '../progress.js';
import { shortDate, today } from '../date.js';
import { analyze } from '../ai/index.js';
import * as rec from '../prompts/recommend.js';
import { workingPanel } from './working.js';
import { gearList, gearName } from '../gear.js';
import { openTracker, openMapView } from './runmap.js';
import { saveTrack, parseGpx, pace } from '../track.js';
import { getSetting, setSetting } from '../store.js';
import { aiErrorBox } from './aierror.js';

const state = { part: 'all' };

export async function render({ rerender }) {
  const place = currentPlace();
  const goal = await gymSettings();
  let list = await exercisesAt(place.id);
  // 러닝 장소에는 "러닝"이 처음부터 있게 한다 (한 번만. 지운 뒤에는 다시 넣지 않음)
  const addRun = () => addExercise('run', { name: '러닝', part: '유산소', kind: 'c', incr: 0.5 });
  if (place.id === 'run' && !list.some((e) => e.kind === 'c') && !(await getSetting('runSeeded', { done: false })).done) {
    list.push(await addRun());
    await setSetting('runSeeded', { done: true });
  }
  const openId = sessionStorage.getItem('openEx');
  sessionStorage.removeItem('openEx');

  const chips = h('div', { class: 'chips part-chips' });
  const cards = h('div', { class: 'ex-list' });
  const recBox = h('div', {});

  const drawChips = () => fill(chips, ['all', ...PARTS].map((p) => {
    const n = p === 'all' ? list.length : list.filter((e) => e.part === p).length;
    return h('button', { class: `filter${state.part === p ? ' active' : ''}`, onclick: () => { state.part = p; drawChips(); drawCards(); } },
      p === 'all' ? t('parts.all') : p, h('small', {}, ` ${n}`));
  }));

  const drawCards = () => {
    const shown = list.filter((e) => state.part === 'all' || e.part === state.part)
      .sort((a, b) => (doneToday(a) - doneToday(b)) || ((a.created || 0) - (b.created || 0)));
    if (!shown.length) {
      fill(cards, h('div', { class: 'card empty-box' },
        h('p', {}, t('workout.empty', { place: place.name, part: state.part === 'all' ? '' : ` · ${state.part}` })),
        place.id === 'run' ? h('button', { class: 'btn primary wide', onclick: async () => { const ex = await addRun(); list.push(ex); state.part = 'all'; drawChips(); drawCards(); replace(ex, 'log'); } }, t('workout.addRun')) : null,
        h('a', { class: `btn ${place.id === 'run' ? '' : 'primary '}wide link-btn`, href: '#add' }, t('workout.emptyGo'))));
      return;
    }
    fill(cards, shown.map((e) => card(e, e.id === openId ? 'log' : null)));
    if (openId) setTimeout(() => cards.querySelector(`[data-id="${openId}"]`)?.scrollIntoView({ block: 'center' }), 50);
  };

  const replace = (ex, mode) => {
    list = list.map((x) => (x.id === ex.id ? ex : x));
    const old = cards.querySelector(`[data-id="${ex.id}"]`);
    if (old) old.replaceWith(card(ex, mode));
  };

  // 카드 하나. mode: null(보기) | 'log'(기록 중) | 'edit'(고치기)
  const card = (e, mode) => {
    const dn = doneToday(e);
    const steps = stepsOf(e, goal);
    const last = dn ? e.undo && e.undo.last : e.last;
    const el = h('article', { class: `card ex-card${dn ? ' done' : ''}`, 'data-id': e.id },
      h('div', { class: 'ex-top' },
        h('div', {}, h('h2', {}, e.name, dn ? h('span', { class: 'done-badge' }, t('workout.doneBadge')) : null),
          h('p', { class: 'hint ex-tag' }, [e.part, t(`kinds.${e.kind}`), e.kind === 'w' ? `${e.rMin}~${e.rMax}회` : null, e.kind === 'w' ? (steps ? t('workout.stepsTag', { list: steps.join('·') }) : t('workout.incrTag', { incr: e.incr })) : null].filter(Boolean).join(' · ')),
          e.kind === 'w' && !steps && /덤벨|케틀벨|원판|바벨/.test(e.name) ? h('a', { class: 'need-w', href: '#gym' }, t('workout.needSteps')) : null,
          h('a', { class: 'yt-link', href: videoLink(e.name), target: '_blank', rel: 'noopener' }, `▶ ${t('workout.video')}`)),
        mode === 'edit' ? null : h('button', { class: 'btn ghost small', onclick: () => replace(e, 'edit') }, t('workout.edit'))),
      mode === 'edit' ? null : h('div', { class: 'pair' },
        h('div', {}, h('div', { class: 'lab' }, dn ? t('workout.did') : last ? t('workout.lastDate', { d: shortDate(last.date) }) : t('workout.last')),
          h('div', { class: 'val' }, dn ? fmt(e.kind, e.last) : last ? fmt(e.kind, last) : t('workout.first'))),
        h('div', { class: 'tgt' }, h('div', { class: 'lab' }, dn ? t('workout.next') : t('workout.target')),
          h('div', { class: 'val' }, fmt(e.kind, e.target)))),
      mode !== 'edit' && e.note && (dn || e.fails) ? h('p', { class: `ex-note${e.warn ? ' warn' : ''}` }, e.note) : null,
      mode === 'log' ? logger(e) : null,
      mode === 'edit' ? exerciseForm({
        ex: e, goal, equipList: (goal.equip || {})[e.place] || [],
        onSubmit: async (v) => { const next = { ...applyEdit(e, v, initTarget), equip: v.equip || null }; await updateExercise(next); replace(next, null); drawChips(); },
        onCancel: () => replace(e, null),
        onDelete: async () => { await deleteExercise(e); list = list.filter((x) => x.id !== e.id); toast(t('form.deleted', { name: e.name })); drawChips(); drawCards(); }
      }) : null,
      mode ? null : h('div', { class: 'row' },
        dn ? [h('button', { class: 'btn', style: 'flex:1', onclick: () => replace(e, 'log') }, t('workout.redo')),
          h('button', { class: 'btn ghost', style: 'flex:1', onclick: async () => { const b = await undoToday(e); replace(b, null); toast(t('workout.undone')); } }, t('workout.undo'))]
          : h('button', { class: 'btn primary wide', style: 'margin-top:0', onclick: () => replace(e, 'log') }, t('workout.start'))));
    return el;
  };

  // 기록 칸: 무게 ±, 세트별 숫자 ±와 ✓, 완료
  const logger = (e) => {
    const base = doneToday(e) && e.undo ? e.undo.target : e.target;
    const steps = stepsOf(e, goal);
    const box = h('div', { class: 'logger' });
    const save = async (res) => { const next = await finish(e, res); toast(t('workout.saved', { next: fmt(next.kind, next.target) })); replace(next, null); };
    if (e.kind === 'c') {
      const d = { dist: base.dist, min: base.min, shoe: '' };
      // 신은 신발을 고르면 신발마다 달린 거리가 쌓인다 (D14). 지난번 고른 신발이 먼저.
      const shoeRow = h('div', {});
      (async () => {
        const shoes = (await gearList()).filter((x) => x.type === 'shoe' && !x.retired);
        if (!shoes.length) return;
        const last = (await getSetting('lastShoe', { id: '' })).id;
        d.shoe = shoes.some((x) => x.id === last) ? last : shoes[0].id;
        fill(shoeRow, h('label', { class: 'fld' }, h('span', { class: 'field-label' }, t('gear.shoeToday')),
          h('select', { class: 'input', onchange: (x) => { d.shoe = x.target.value; } },
            shoes.map((x) => h('option', { value: x.id, selected: x.id === d.shoe }, gearName(x))), h('option', { value: '' }, t('gear.noShoe')))));
      })();
      const distIn = h('input', { class: 'input', type: 'number', inputmode: 'decimal', step: '0.1', value: d.dist, oninput: (x) => { d.dist = x.target.value; } });
      const minIn = h('input', { class: 'input', type: 'number', inputmode: 'decimal', value: d.min, oninput: (x) => { d.min = x.target.value; } });
      // 경로 (D15): 달리며 GPS로 기록하거나, 다른 앱에서 내보낸 GPX를 가져오면 거리·시간이 채워지고 지도가 함께 저장된다
      const outdoor = /러닝|달리기|조깅|런/.test(e.name) && !/트레드밀|자전거|사이클|머신/.test(e.name);
      const trackRow = h('div', {});
      const setTrack = (tr, label) => {
        d.track = tr;
        d.dist = tr.dist; distIn.value = tr.dist;
        if (tr.secs) { d.min = Math.round(tr.secs / 60); minIn.value = d.min; }
        fill(trackRow, h('div', { class: 'track-line' },
          h('span', { class: 'hint' }, `${label} · ${tr.dist}km${tr.secs ? ` · ${pace(tr.dist, tr.secs)}` : ''}`),
          h('button', { class: 'btn small', onclick: () => openMapView(tr) }, t('run.viewMap'))),
          tr.gaps ? h('p', { class: 'hint' }, t('run.gapNote', { n: tr.gaps })) : null);
      };
      const gpxIn = h('input', { type: 'file', style: 'display:none', // 아이폰은 .gpx 종류를 몰라 accept를 걸면 파일이 흐리게 나와 고를 수 없어서 걸지 않는다
         onchange: async (x) => {
        const f = x.target.files[0]; x.target.value = '';
        if (!f) return;
        try { const g = parseGpx(await f.text()); setTrack({ ...g, source: 'gpx' }, t('run.fromGpx')); if (g.date !== today()) toast(t('run.gpxDate', { date: g.date })); }
        catch (_) { toast(t('run.gpxBad')); }
      } });
      fill(box,
        outdoor ? h('div', { class: 'row' },
          h('button', { class: 'btn primary', style: 'flex:1', onclick: () => openTracker({ onFinish: (tr) => { if (tr.pts.length > 1) setTrack(tr, t('run.fromGps')); else toast(t('run.tooShort')); } }) }, t('run.gpsBtn')),
          h('button', { class: 'btn', style: 'flex:1', onclick: () => gpxIn.click() }, t('run.gpxBtn')), gpxIn) : null,
        outdoor ? h('details', { class: 'tips' }, h('summary', {}, t('run.watchTitle')),
          h('ol', { class: 'how' }, [0, 1, 2, 3].map((i) => h('li', {}, t(`run.watch.${i}`)))),
          h('p', { class: 'hint' }, t('run.watchNote'))) : null,
        trackRow,
        h('div', { class: 'two' },
          h('label', { class: 'fld' }, h('span', { class: 'field-label' }, t('workout.dist')), distIn),
          h('label', { class: 'fld' }, h('span', { class: 'field-label' }, t('workout.time')), minIn)),
        shoeRow,
        h('button', { class: 'btn primary wide', onclick: async () => {
          if (!(+d.dist > 0)) { toast(t('workout.needDist')); return; }
          if (d.shoe) setSetting('lastShoe', { id: d.shoe }).catch(() => {});
          const tr = d.track ? await saveTrack({ ...d.track, date: today(), exId: e.id }) : null;
          save({ dist: +d.dist, min: +d.min || 0, ...(d.shoe ? { shoe: d.shoe } : {}), ...(tr ? { track: tr.id } : {}) });
        } }, t('workout.finishRun')),
        h('button', { class: 'btn ghost wide', onclick: () => replace(e, null) }, t('workout.close')));
      return box;
    }
    const key = e.kind === 't' ? 'secs' : 'reps', step = e.kind === 't' ? 5 : 1;
    const d = { w: base.w ?? '', v: Array.from({ length: e.sets }, (_, i) => base[key][i] ?? base[key][0]), chk: Array(e.sets).fill(false) };
    const draw = () => {
      const c = d.chk.filter(Boolean).length;
      const wIn = h('input', { class: 'input num', type: 'number', inputmode: 'decimal', step: '0.5', value: d.w, oninput: (x) => { d.w = x.target.value; }, 'aria-label': t('workout.weight') });
      fill(box,
        e.kind === 'w' ? h('div', { class: 'set-row' }, h('span', { class: 'set-n' }, t('workout.weight')),
          h('button', { class: 'btn step', onclick: () => { d.w = stepDown(+d.w || 0, +e.incr || 2.5, steps); draw(); } }, '−'), wIn,
          h('button', { class: 'btn step', onclick: () => { const u = stepUp(+d.w || 0, +e.incr || 2.5, steps); if (u != null) d.w = u; draw(); } }, '+')) : null,
        d.v.map((val, i) => h('div', { class: 'set-row' },
          h('span', { class: 'set-n' }, t('workout.set', { n: i + 1 })),
          h('button', { class: 'btn step', onclick: () => { d.v[i] = Math.max(0, (+d.v[i] || 0) - step); draw(); } }, '−'),
          h('input', { class: 'input num', type: 'number', inputmode: 'numeric', value: val, oninput: (x) => { d.v[i] = x.target.value; } }),
          h('button', { class: 'btn step', onclick: () => { d.v[i] = (+d.v[i] || 0) + step; draw(); } }, '+'),
          h('button', { class: `chk${d.chk[i] ? ' on' : ''}`, 'aria-pressed': d.chk[i] ? 'true' : 'false', 'aria-label': t('workout.set', { n: i + 1 }), onclick: () => { d.chk[i] = !d.chk[i]; draw(); } }, '✓'))),
        h('p', { class: 'hint' }, t('workout.setHint')),
        h('button', { class: 'btn primary wide', disabled: !c, onclick: () => {
          const v = d.v.map((x, i) => (d.chk[i] ? (+x || 0) : 0));
          if (e.kind === 'w') { if (d.w === '' || isNaN(+d.w)) { toast(t('workout.needWeight')); return; } save({ w: +d.w, reps: v }); }
          else save({ [key]: v });
        } }, t('workout.finish', { c, n: e.sets })),
        h('button', { class: 'btn ghost wide', onclick: () => replace(e, null) }, t('workout.close')));
    };
    draw();
    return box;
  };

  // 추가 운동 추천: 먼저 기기 안 기록으로(최근 3일 쉬어 간 부위), 원하면 AI에게
  const drawRec = async () => {
    const logs = await allLogs();
    const d3 = new Date(); d3.setDate(d3.getDate() - 3);
    const from = `${d3.getFullYear()}-${String(d3.getMonth() + 1).padStart(2, '0')}-${String(d3.getDate()).padStart(2, '0')}`;
    const recent = new Set(logs.filter((l) => l.date >= from).map((l) => l.part));
    const rest = list.filter((e) => !doneToday(e) && !recent.has(e.part)).slice(0, 4);
    fill(recBox, h('section', { class: 'card' },
      h('h2', {}, t('workout.recTitle')),
      h('p', { class: 'field-label' }, t('workout.recLocal')),
      rest.length ? h('div', { class: 'chips' }, rest.map((e) => h('button', { class: 'filter', onclick: () => { state.part = 'all'; drawChips(); drawCards(); replace(e, 'log'); cards.querySelector(`[data-id="${e.id}"]`)?.scrollIntoView({ block: 'center' }); } }, `${e.name} · ${e.part}`)))
        : h('p', { class: 'hint' }, t('workout.recNone')),
      h('button', { class: 'btn wide', onclick: aiRec }, t('workout.recAi'))));
  };
  const aiRec = async () => {
    const panel = workingPanel({ firstText: t('workout.recAiWorking'), onCancel: drawRec, input: 'text' });
    fill(recBox, h('section', { class: 'card' }, panel.el));
    try {
      const logs = await allLogs();
      const d14 = new Date(); d14.setDate(d14.getDate() - 13);
      const from = `${d14.getFullYear()}-${String(d14.getMonth() + 1).padStart(2, '0')}-${String(d14.getDate()).padStart(2, '0')}`;
      const out = await analyze({
        system: rec.SYSTEM,
        instruction: rec.instruction({
          date: today(), place: place.name, equipment: await equipOf(place.id), mine: list.map((e) => `${e.name}(${e.part})`),
          todayDone: list.filter(doneToday).map((e) => e.name),
          recent: logs.filter((l) => l.date >= from).reverse().map((l) => `${l.date} ${l.place} ${l.part} ${l.name} ${fmt(l.kind, l)}`).join('\n')
        }),
        onStatus: panel.update, signal: panel.signal
      });
      if (panel.signal.aborted) return;
      const recs = (Array.isArray(out?.recs) ? out.recs : []).slice(0, 4);
      fill(recBox, h('section', { class: 'card' }, h('h2', {}, t('workout.recTitle')),
        recs.map((x) => {
          const have = list.find((e) => e.name === x.name);
          const part = PARTS.includes(x.part) ? x.part : '전신';
          const kind = ['w', 'b', 't', 'c'].includes(x.kind) ? x.kind : 'w';
          const btn = have ? h('span', { class: 'hint' }, t('workout.recHave'))
            : h('button', { class: 'btn small', onclick: async (ev) => { const ex = await addExercise(place.id, { name: x.name, part, kind, sets: x.sets }); list.push(ex); ev.target.replaceWith(h('span', { class: 'hint' }, t('workout.recAdded'))); drawChips(); drawCards(); } }, t('workout.recAdd'));
          return h('div', { class: 'rec-item' }, h('strong', {}, String(x.name || '')), h('p', { class: 'hint' }, `${part} · ${x.sets || 3}세트 ${x.reps || ''}`), h('p', {}, String(x.reason || '')), btn);
        }),
        h('button', { class: 'btn ghost wide', onclick: drawRec }, t('workout.close'))));
    } catch (e) {
      if (e.kind !== 'cancelled') fill(recBox, h('section', { class: 'card' }, aiErrorBox(e, { retry: aiRec, retryLabel: t('add.resend'), back: drawRec, backLabel: t('add.back') })));
    } finally { panel.stop(); }
  };

  drawChips(); drawCards(); drawRec();
  return h('div', {},
    placeTabs(rerender),
    chips,
    cards,
    recBox,
    h('details', { class: 'card advanced' }, h('summary', {}, t('workout.howTitle')),
      h('ul', { class: 'how' }, howList()))
  );
}

function howList() {
  // 언어 파일의 배열은 t()가 문자열로 합치므로 직접 읽는다
  const items = [0, 1, 2, 3, 4].map((i) => t(`workout.how.${i}`));
  return items.map((x) => h('li', {}, x));
}
