// 내 운동 장소: 장소별 기구 목록(사진 인식이 여기에 쌓음, 직접 더하고 빼기) + 새 운동 기본 목표.
import { h, fill, section, toast } from '../ui.js';
import { t } from '../i18n/index.js';
import { sameKey } from '../names.js';
import { PLACES } from '../defaults.js';
import { gymSettings, saveGym, exercisesAt, movePlace, undoMove, parseWeights, equipWeights, splitEquip } from '../exercises.js';

export async function render({ rerender } = {}) {
  const g = await gymSettings();
  const counts = {};
  for (const p of PLACES) counts[p.id] = (await exercisesAt(p.id)).length;
  const equipBox = h('div', {});
  const drawEquip = () => fill(equipBox, PLACES.map((p) => {
    const list = g.equip[p.id] || [];
    const input = h('input', { class: 'input', placeholder: t('gym.equipPh'), enterkeyhint: 'done' });
    const add = async () => {
      const v = input.value.trim(); if (!v) return;
      const out = [...list];
      for (const x of splitEquip(v)) if (!out.some((y) => sameKey(y) === sameKey(x))) out.push(x);
      g.equip = { ...g.equip, [p.id]: out };
      await saveGym(g); drawEquip();
      equipBox.querySelector(`[data-p="${p.id}"] input`)?.focus();
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
    return h('div', { class: 'grp', 'data-p': p.id },
      h('h3', {}, p.name, h('span', { class: 'hint' }, ` · ${t('gym.exCount', { n: counts[p.id] })}`)),
      list.length ? h('div', { class: 'eq-list' }, list.map((v, i) => equipRow(p, v, i, list)))
        : h('span', { class: 'hint' }, t('gym.equipNone')),
      h('div', { class: 'row' }, input, h('button', { class: 'btn', onclick: add }, t('gym.addBtn'))),
      counts[p.id] || list.length ? moveRow(p) : null);
  }));

  // 기구 한 줄: 이름 · 가진 무게(누르면 적기) · ×
  const equipRow = (p, v, i, list) => {
    const w = equipWeights(p.id, v, g) || [];
    const fromName = w.length > 0; // 무게가 이름에 있으면("덤벨 4kg") 따로 적을 것 없음
    const row = h('div', { class: 'eq-row' });
    const show = () => fill(row,
      h('div', { class: 'eq-main' }, h('strong', {}, v),
        fromName ? null : h('button', { class: 'eq-w', onclick: edit }, w.length ? `${t('gym.weights')} ${w.join('·')}kg · ${t('gym.weightsEdit')}` : t('gym.weightsNone'))),
      h('button', { class: 'chip-x', 'aria-label': v, onclick: async () => { g.equip = { ...g.equip, [p.id]: list.filter((_, j) => j !== i) }; await saveGym(g); drawEquip(); } }, '×'));
    const edit = () => {
      const input = h('input', { class: 'input', inputmode: 'decimal', value: w.join(', '), placeholder: t('gym.weightsPh') });
      // 적은 무게마다 기구를 하나씩 만든다: "덤벨" + 4, 6 → "덤벨 4kg", "덤벨 6kg" (D12)
      const save = async () => {
        const parts = splitEquip(v, parseWeights(input.value));
        const cur = (g.equip || {})[p.id] || [];
        const out = [];
        for (const x of cur.flatMap((y) => (y === v ? parts : [y]))) if (!out.some((z) => sameKey(z) === sameKey(x))) out.push(x);
        g.equip = { ...g.equip, [p.id]: out };
        await saveGym(g); drawEquip();
      };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
      fill(row, h('div', { class: 'eq-edit' }, h('strong', {}, v), h('p', { class: 'hint' }, t('gym.weightsHint')),
        h('div', { class: 'row' }, input, h('button', { class: 'btn primary', onclick: save }, t('gym.weightsSave')))));
      setTimeout(() => input.focus(), 0);
    };
    show();
    return row;
  };

  // 다른 장소로 모두 옮기기 (잘못 넣었을 때). 한 번 더 눌러야 옮기고, 5초 안에 되돌릴 수 있다.
  const moveRow = (p) => {
    const others = PLACES.filter((x) => x.id !== p.id);
    const sel = h('select', { class: 'input' }, others.map((x) => h('option', { value: x.id }, x.name)));
    let sure = false;
    const btn = h('button', { class: 'btn ghost', onclick: async () => {
      const to = PLACES.find((x) => x.id === sel.value);
      if (!sure) { sure = true; btn.textContent = t('gym.moveSure', { from: p.name, to: to.name }); return; }
      const r = await movePlace(p.id, to.id);
      toast(t('gym.moved', { to: to.name, n: r.n, eq: r.eq }), { label: t('gym.undo'), onclick: async () => { await undoMove(r.backup); rerender && rerender(); } });
      rerender && rerender();
    } }, t('gym.moveBtn'));
    return h('details', { class: 'move' }, h('summary', {}, t('gym.moveTitle')),
      h('p', { class: 'hint' }, t('gym.moveHint', { from: p.name })), h('div', { class: 'row' }, sel, btn));
  };
  drawEquip();

  const stepper = (key, min, max) => {
    const val = h('span', { class: 'stepper-value' }, String(g[key]));
    const set = async (d) => {
      g[key] = Math.max(min, Math.min(max, g[key] + d));
      if (key === 'rMin' && g.rMax < g.rMin) g.rMax = g.rMin;
      if (key === 'rMax' && g.rMin > g.rMax) g.rMin = g.rMax;
      await saveGym(g); draw();
    };
    return { val, el: h('div', { class: 'stepper' }, h('button', { class: 'btn round', onclick: () => set(-1) }, '−'), val, h('button', { class: 'btn round', onclick: () => set(1) }, '+')) };
  };
  const s1 = stepper('sets', 1, 10), s2 = stepper('rMin', 1, 50), s3 = stepper('rMax', 1, 50);
  const draw = () => { s1.val.textContent = `${g.sets}세트`; s2.val.textContent = `${g.rMin}회`; s3.val.textContent = `${g.rMax}회`; };
  draw();

  return h('div', {},
    section(t('gym.equipTitle'), h('p', { class: 'hint' }, t('gym.equipHint')), equipBox),
    section(t('gym.goalTitle'), h('p', { class: 'hint' }, t('gym.goalHint')),
      h('p', { class: 'field-label' }, t('form.sets')), s1.el,
      h('p', { class: 'field-label' }, t('form.rMin')), s2.el,
      h('p', { class: 'field-label' }, t('form.rMax')), s3.el));
}
