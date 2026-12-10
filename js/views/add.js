// 넣기: ① 기구 사진으로 (AI) ② 기본 운동 한 번에 ③ 직접 넣기. 지금 고른 장소에 넣는다.
import { h, fill, toast } from '../ui.js';
import { t } from '../i18n/index.js';
import { icon } from '../icons.js';
import { PARTS, SEED } from '../defaults.js';
import { placeTabs } from './places.js';
import { exerciseForm } from './exform.js';
import { currentPlace, exercisesAt, addExercise, gymSettings, equipOf, addEquip, catalogOf } from '../exercises.js';
import { sameKey } from '../names.js';
import { analyze } from '../ai/index.js';
import * as equip from '../prompts/equip.js';
import { workingPanel } from './working.js';
import { aiErrorBox } from './aierror.js';

export async function render({ rerender }) {
  const place = currentPlace();
  const goal = await gymSettings();
  const list = await exercisesAt(place.id);
  const has = (name) => list.some((e) => sameKey(e.name) === sameKey(name));
  const root = h('div', {});
  let files = [];

  const pick = (capture) => {
    const input = h('input', { type: 'file', accept: 'image/*', multiple: !capture, hidden: true });
    if (capture) input.setAttribute('capture', 'environment');
    input.addEventListener('change', () => { files = [...input.files].slice(0, 6); if (files.length) scan(); input.remove(); });
    document.body.append(input);
    input.click();
  };

  const scan = async () => {
    const panel = workingPanel({ firstText: t('add.working'), onCancel: drawMain, input: 'photo' });
    fill(root, panel.el);
    try {
      const known = await equipOf(place.id);
      const out = await analyze({ system: equip.system(place.name, known), instruction: equip.INSTRUCTION, files, onStatus: panel.update, signal: panel.signal });
      if (!panel.signal.aborted) drawResult(out);
    } catch (e) {
      if (e.kind !== 'cancelled') fill(root, aiErrorBox(e, { retry: scan, retryLabel: t('add.resend'), back: drawMain, backLabel: t('add.back') }));
    } finally { panel.stop(); }
  };

  // 인식 결과: 기구마다 운동 체크 목록. 처음 보는 운동은 미리 체크.
  const drawResult = (out) => {
    const items = (Array.isArray(out?.items) ? out.items : []).filter((x) => x && x.equipment).slice(0, 8);
    if (!items.length) { fill(root, h('div', { class: 'working' }, h('p', { class: 'status error' }, t('add.none')), h('button', { class: 'btn ghost wide', onclick: drawMain }, t('add.back')))); return; }
    const picks = [];
    const box = h('div', {});
    const countBtn = h('button', { class: 'btn primary wide' });
    const upd = () => { const n = picks.filter((p) => p.on).length; countBtn.textContent = t('add.addChecked', { n }); countBtn.disabled = !n; };
    items.forEach((it) => {
      const ex = (Array.isArray(it.exercises) ? it.exercises : []).slice(0, 3).map((x) => {
        const p = { on: !has(x.name), name: String(x.name || '').slice(0, 40), part: PARTS.includes(x.part) ? x.part : '전신', kind: ['w', 'b', 't', 'c'].includes(x.kind) ? x.kind : 'w', incr: +x.incr || '', tip: String(x.tip || ''), have: has(x.name) };
        picks.push(p);
        return p;
      });
      const sure = it.sure === 'low' ? 'low' : it.sure === 'mid' ? 'mid' : 'high';
      box.append(h('section', { class: 'card' },
        h('h2', {}, String(it.equipment), h('span', { class: `conf ${sure}` }, t(`add.sure.${sure}`))),
        it.about ? h('p', { class: 'hint' }, String(it.about)) : null,
        ex.map((p) => h('label', { class: `pick${p.have ? ' have' : ''}` },
          h('input', { type: 'checkbox', checked: p.on, disabled: p.have, onchange: (e) => { p.on = e.target.checked; upd(); } }),
          h('span', {}, h('strong', {}, p.name), h('small', {}, ` ${p.part} · ${t(`kinds.${p.kind}`)}${p.kind === 'w' && p.incr ? ` · ${p.incr}kg` : ''}`),
            p.have ? h('small', { class: 'ok' }, ` · ${t('workout.recHave')}`) : null,
            p.tip ? h('span', { class: 'tip' }, p.tip) : null)))));
    });
    countBtn.onclick = async () => {
      countBtn.disabled = true;
      await addEquip(place.id, items.map((x) => String(x.equipment).slice(0, 40)));
      const chosen = picks.filter((p) => p.on);
      for (const p of chosen) await addExercise(place.id, p);
      toast(t('add.addedN', { n: chosen.length }));
      location.hash = '#workout';
    };
    upd();
    fill(root, h('p', { class: 'intro' }, t('add.found', { n: items.length })), box, countBtn,
      h('button', { class: 'btn ghost wide', onclick: drawMain }, t('add.back')));
  };

  const drawMain = () => {
    const seed = (SEED[place.id] || []).filter((n) => !has(n));
    fill(root,
      placeTabs(rerender),
      h('p', { class: 'intro' }, t('add.intro', { place: place.name })),
      h('section', { class: 'card' },
        h('h2', {}, t('add.photoTitle')),
        h('p', { class: 'hint' }, t('add.photoHint')),
        h('div', { class: 'grid2' },
          h('button', { class: 'big-tile hero-sm', onclick: () => pick(true) }, icon('camera', 28, 'ic'), h('div', { class: 't' }, t('add.camera'))),
          h('button', { class: 'big-tile', onclick: () => pick(false) }, icon('album', 28, 'ic'), h('div', { class: 't' }, t('add.album'))))),
      h('section', { class: 'card' },
        h('h2', {}, t('add.seedTitle')),
        seed.length ? [
          h('p', { class: 'hint' }, t('add.seedHint', { place: place.name })),
          h('div', { class: 'chips' }, seed.map((n) => h('span', { class: 'chip plain' }, n))),
          h('button', { class: 'btn primary wide', onclick: async (e) => {
            e.target.disabled = true;
            for (const n of seed) { const c = catalogOf(n); await addExercise(place.id, { name: n, part: c[1], kind: c[2], incr: c[3] }); }
            toast(t('add.addedN', { n: seed.length }));
            location.hash = '#workout';
          } }, t('add.seedBtn', { n: seed.length }))
        ] : h('p', { class: 'hint' }, t('add.seedDone'))),
      h('section', { class: 'card' },
        h('h2', {}, t('add.manualTitle')),
        exerciseForm({ goal, defPart: place.id === 'run' ? '유산소' : '상체', defKind: place.id === 'run' ? 'c' : 'w',
          onSubmit: async (v) => { await addExercise(place.id, v); toast(t('form.added', { name: v.name })); rerender(); } })));
  };

  drawMain();
  return root;
}
