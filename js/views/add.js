// 넣기: 집밥요리왕 넣기 탭과 같은 입력 상자(영상 · 사진 · 말 · 글) → AI가 기구와 할 수 있는 운동을 찾음 → 확인 후 넣기.
// 아래에 기본 운동 한 번에 넣기, 직접 넣기. 지금 고른 장소에 넣는다.
import { h, fill, toast } from '../ui.js';
import { t } from '../i18n/index.js';
import { PARTS, SEED } from '../defaults.js';
import { placeTabs } from './places.js';
import { exerciseForm } from './exform.js';
import { captureBox } from './capture.js';
import { currentPlace, exercisesAt, addExercise, gymSettings, equipOf, addEquip, catalogOf, splitEquip } from '../exercises.js';
import { videoLink } from './workout.js';
import { getSetting, setSetting } from '../store.js';
import { sameKey } from '../names.js';
import { analyze } from '../ai/index.js';
import * as equip from '../prompts/equip.js';
import * as gearPrompt from '../prompts/gear.js';
import { gearList, gearName, addGear, SHOE_CATS, SEASONS } from '../gear.js';
import { workingPanel } from './working.js';
import { aiErrorBox } from './aierror.js';

const BATCH = 3; // 사진이 많으면 3장씩 나눠 동시에 보내고 합친다 (집밥요리왕 D38과 같음)

export async function render({ rerender }) {
  const place = currentPlace();
  const goal = await gymSettings();
  const list = await exercisesAt(place.id);
  const has = (name) => list.some((e) => sameKey(e.name) === sameKey(name));
  const root = h('div', {});

  // 보내던 것 이어 하기 (집밥요리왕 D33·D36과 같음): 아이폰은 앱을 나가면 보내기를 끊으므로 내용을 잠시 보관한다.
  const savePending = async (files, text) => {
    try {
      const copies = await Promise.all(files.map(async (f) => ({ blob: f.size > 150 * 1048576 ? f : new Blob([await f.arrayBuffer()], { type: f.type }), name: f.name || 'file', type: f.type })));
      await setSetting('pending', { at: Date.now(), place: place.id, text, files: copies });
      return copies.map((c) => new File([c.blob], c.name, { type: c.type }));
    } catch (_) { return files; }
  };
  const clearPending = () => setSetting('pending', null).catch(() => {});
  const loadPending = async () => { try { const p = await getSetting('pending', null); return p && p.at && p.place === place.id ? p : null; } catch (_) { return null; } };
  const pendingFiles = (p) => (p.files || []).map((f) => new File([f.blob], f.name, { type: f.type }));

  const resumeCard = (p) => {
    const n = (p.files || []).length;
    const what = p.files?.some((f) => f.type.startsWith('video/')) ? t('add.pendingVideo')
      : p.files?.some((f) => f.type.startsWith('audio/')) ? t('add.pendingVoice')
      : n ? t('add.pendingPhotos', { n }) : t('add.pendingText');
    const time = new Date(p.at).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });
    return h('section', { class: 'card resume' },
      h('h2', {}, p.result ? t('add.pendingResultTitle') : t('add.pendingTitle')),
      h('p', { class: 'hint' }, t(p.result ? 'add.pendingResultHint' : 'add.pendingHint', { what, time })),
      p.result ? h('button', { class: 'btn primary wide', onclick: () => (isRun ? drawGearResult : drawResult)(p.result) }, t('add.pendingShow'))
        : h('button', { class: 'btn primary wide', onclick: () => run({ files: pendingFiles(p), text: p.text || '' }) }, t('add.resend')),
      h('button', { class: 'btn ghost wide', onclick: async () => { await clearPending(); drawMain(); } }, t('add.pendingDiscard')));
  };

  // 러닝 장소는 기구 대신 장비(신발 · 웨어 · 그 밖의 장비)를 찾는다 (D14)
  const isRun = place.id === 'run';
  const knownList = async () => (isRun ? (await gearList()).map(gearName) : equipOf(place.id));
  const ask = (files, text, panel, known, onStatus) => analyze(isRun
    ? { system: gearPrompt.system(known), instruction: gearPrompt.INSTRUCTION, files, text, onStatus, signal: panel.signal }
    : { system: equip.system(place.name, known), instruction: equip.INSTRUCTION, files, text, onStatus, signal: panel.signal });
  const itemKey = (it) => sameKey(it.equipment || [it.brand, it.model, it.name].join(' '));

  const run = async ({ files: picked, text }) => {
    const isVideo = picked.some((f) => f.type.startsWith('video/'));
    const isVoice = picked.some((f) => f.type.startsWith('audio/'));
    const input = isVideo ? 'video' : isVoice ? 'voice' : picked.length ? 'photo' : 'text';
    const panel = workingPanel({ firstText: t(isVideo ? 'add.workingVideo' : isVoice ? 'add.workingVoice' : 'add.working'), onCancel: async () => { await clearPending(); drawMain(); }, input });
    fill(root, panel.el);
    const files = await savePending(picked, text);
    try {
      const known = await knownList();
      let out;
      if (input === 'photo' && files.length > BATCH) {
        const groups = [];
        for (let i = 0; i < files.length; i += BATCH) groups.push(files.slice(i, i + BATCH));
        let done = 0;
        const show = () => panel.update('batch', { done, total: groups.length, photos: files.length });
        show();
        const results = await Promise.allSettled(groups.map(async (g, i) => {
          const r = await ask(g, i === 0 ? text : '', panel, known, (kind, info) => (kind === 'switch' || kind === 'lastTry' ? panel.update(kind, info) : show()));
          done++; show(); return r;
        }));
        const ok = results.filter((x) => x.status === 'fulfilled').map((x) => x.value);
        if (!ok.length) throw results[0].reason;
        const seen = new Set();
        out = { items: ok.flatMap((r) => (Array.isArray(r.items) ? r.items : [])).filter((it) => it && !seen.has(itemKey(it)) && seen.add(itemKey(it))) };
      } else {
        out = await ask(files, text, panel, known, panel.update);
      }
      if (panel.signal.aborted) return;
      const result = isRun ? normalizeGear(out) : normalize(out);
      await setSetting('pending', { at: Date.now(), place: place.id, result }).catch(() => {});
      (isRun ? drawGearResult : drawResult)(result);
    } catch (e) {
      if (e.kind !== 'cancelled') fill(root, aiErrorBox(e, { retry: () => run({ files, text }), retryLabel: t('add.resend'), back: drawMain, backLabel: t('add.back') }));
    } finally { panel.stop(); }
  };

  const normalize = (out) => (Array.isArray(out?.items) ? out.items : []).filter((x) => x && x.equipment).slice(0, 12).map((it) => ({
    equipment: String(it.equipment).slice(0, 40),
    weights: (Array.isArray(it.weights) ? it.weights : []).map(Number).filter((x) => x > 0),
    sure: it.sure === 'low' ? 'low' : it.sure === 'mid' ? 'mid' : 'high',
    about: String(it.about || ''),
    exercises: (Array.isArray(it.exercises) ? it.exercises : []).slice(0, 5).map((x) => ({
      name: String(x.name || '').slice(0, 40), part: PARTS.includes(x.part) ? x.part : '전신',
      kind: ['w', 'b', 't', 'c'].includes(x.kind) ? x.kind : 'w', incr: +x.incr || '', tip: String(x.tip || '')
    })).filter((x) => x.name)
  }));

  const normalizeGear = (out) => (Array.isArray(out?.items) ? out.items : []).filter((x) => x && (x.brand || x.model || x.name)).slice(0, 20).map((x) => ({
    type: ['shoe', 'wear', 'acc'].includes(x.type) ? x.type : 'acc',
    brand: String(x.brand || '').slice(0, 30), model: String(x.model || '').slice(0, 40), name: String(x.name || '').slice(0, 40),
    cat: x.type === 'shoe' && SHOE_CATS.includes(x.cat) ? x.cat : '', season: SEASONS.includes(x.season) ? x.season : '',
    sure: x.sure === 'low' ? 'low' : x.sure === 'mid' ? 'mid' : 'high', about: String(x.about || '')
  }));

  // 장비 확인 화면: 처음 보는 장비는 미리 체크
  const drawGearResult = async (items) => {
    if (!items.length) { fill(root, h('div', { class: 'working' }, h('p', { class: 'status error' }, t('gear.none')), h('button', { class: 'btn ghost wide', onclick: async () => { await clearPending(); drawMain(); } }, t('add.back')))); return; }
    const owned = (await gearList()).map((x) => sameKey(gearName(x)));
    const picks = items.map((x) => { const have = owned.includes(sameKey(gearName(x))); return { ...x, have, on: !have }; });
    const countBtn = h('button', { class: 'btn primary wide' });
    const upd = () => { const n = picks.filter((p) => p.on).length; countBtn.textContent = t('gear.addChecked', { n }); countBtn.disabled = !n; };
    countBtn.onclick = async () => {
      countBtn.disabled = true;
      const n = await addGear(picks.filter((p) => p.on));
      await clearPending();
      toast(t('gear.addedN', { n }));
      location.hash = '#gym';
    };
    upd();
    fill(root, h('p', { class: 'intro' }, t('gear.found', { n: items.length })),
      h('section', { class: 'card' }, picks.map((p) => h('label', { class: `pick${p.have ? ' have' : ''}` },
        h('input', { type: 'checkbox', checked: p.on, disabled: p.have, onchange: (e) => { p.on = e.target.checked; upd(); } }),
        h('span', {}, h('strong', {}, gearName(p)), h('small', {}, ` ${t(`gear.type.${p.type}`)}${p.cat ? ` · ${p.cat}` : ''}${p.season ? ` · ${p.season}` : ''}`),
          h('span', { class: `conf ${p.sure}` }, t(`add.sure.${p.sure}`)),
          p.have ? h('small', { class: 'ok' }, ` · ${t('gear.have')}`) : null,
          p.brand || p.model ? (p.name ? h('span', { class: 'tip' }, p.name) : null) : null,
          p.about ? h('span', { class: 'tip' }, p.about) : null,
          p.cat ? h('span', { class: 'tip' }, `${p.cat}: ${t(`gear.catInfo.${SHOE_CATS.indexOf(p.cat)}`)}`) : null)))),
      countBtn,
      h('button', { class: 'btn ghost wide', onclick: async () => { await clearPending(); drawMain(); } }, t('add.back')));
    window.scrollTo(0, 0);
  };

  // 확인 화면: 기구마다 운동 최대 5개 체크 목록. 처음 보는 운동은 모두 미리 체크.
  const drawResult = (items) => {
    if (!items.length) { fill(root, h('div', { class: 'working' }, h('p', { class: 'status error' }, t('add.none')), h('button', { class: 'btn ghost wide', onclick: async () => { await clearPending(); drawMain(); } }, t('add.back')))); return; }
    const picks = [];
    const countBtn = h('button', { class: 'btn primary wide' });
    const upd = () => { const n = picks.filter((p) => p.on).length; countBtn.textContent = t('add.addChecked', { n }); countBtn.disabled = !n; };
    const cards = items.map((it) => h('section', { class: 'card' },
      h('h2', {}, it.equipment, h('span', { class: `conf ${it.sure}` }, t(`add.sure.${it.sure}`))),
      it.about ? h('p', { class: 'hint' }, it.about) : null,
      it.weights.length ? h('p', { class: 'hint' }, `${t('gym.weights')}: ${it.weights.join('·')}kg`) : null,
      it.exercises.map((x) => {
        const p = { ...x, equip: it.equipment, have: has(x.name), on: !has(x.name) }; // 처음 보는 운동은 모두 미리 체크
        picks.push(p);
        return h('label', { class: `pick${p.have ? ' have' : ''}` },
          h('input', { type: 'checkbox', checked: p.on, disabled: p.have, onchange: (e) => { p.on = e.target.checked; upd(); } }),
          h('span', {}, h('strong', {}, p.name), h('small', {}, ` ${p.part} · ${t(`kinds.${p.kind}`)}${p.kind === 'w' && p.incr ? ` · ${p.incr}kg` : ''}`),
            p.have ? h('small', { class: 'ok' }, ` · ${t('workout.recHave')}`) : null,
            p.tip ? h('span', { class: 'tip' }, p.tip) : null,
            h('a', { class: 'yt-link', href: videoLink(p.name), target: '_blank', rel: 'noopener', onclick: (e) => e.stopPropagation() }, `▶ ${t('workout.video')}`)));
      })));
    countBtn.onclick = async () => {
      countBtn.disabled = true;
      await addEquip(place.id, items.flatMap((x) => splitEquip(x.equipment, x.weights)));
      const g = await gymSettings();
      const chosen = picks.filter((p) => p.on);
      for (const p of chosen) await addExercise(place.id, p);
      await clearPending();
      toast(t('add.addedN', { n: chosen.length }));
      location.hash = '#workout';
    };
    upd();
    fill(root, h('p', { class: 'intro' }, t('add.found', { n: items.length })), cards, countBtn,
      h('button', { class: 'btn ghost wide', onclick: async () => { await clearPending(); drawMain(); } }, t('add.back')));
    window.scrollTo(0, 0);
  };

  const drawMain = async () => {
    const p = await loadPending();
    const known = await equipOf(place.id);
    const seed = (SEED[place.id] || []).filter((n) => !has(n));
    fill(root,
      placeTabs(rerender),
      p ? resumeCard(p) : null,
      captureBox({ title: t(isRun ? 'gear.captureTitle' : 'add.captureTitle'), hint: t(isRun ? 'gear.captureHint' : 'add.captureHint'), onSubmit: run }),
      !isRun && known.length ? h('section', { class: 'card' },
        h('h2', {}, t('add.againTitle')),
        h('p', { class: 'hint' }, t('add.againHint', { place: place.name, n: known.length })),
        h('div', { class: 'chips' }, known.map((n) => h('span', { class: 'chip plain' }, n))),
        h('button', { class: 'btn primary wide', onclick: () => run({ files: [], text: t('add.againText', { list: known.join(', ') }) }) }, t('add.againBtn'))) : null,
      h('details', { class: 'tips' }, h('summary', {}, t('add.tipsTitle')), h('p', { class: 'hint' }, t(isRun ? 'gear.tips' : 'add.tips'))),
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
