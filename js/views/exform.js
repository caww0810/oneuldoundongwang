// 운동 넣기·고치기 양식 (넣기 화면의 '직접 넣기'와 운동 카드의 '고치기'가 함께 쓴다).
import { h, fill } from '../ui.js';
import { t } from '../i18n/index.js';
import { PARTS, KINDS, CATALOG, DEFAULT_INCR } from '../defaults.js';
import { catalogOf } from '../exercises.js';

// ex가 있으면 고치기, 없으면 새로 넣기. goal: 기본 목표 { sets, rMin, rMax }
// onSubmit(values): values = { name, part, kind, sets, rMin, rMax, start, min, incr }
export function exerciseForm({ ex, goal, defPart, defKind, onSubmit, onCancel, onDelete, equipList = [] }) {
  const v = ex
    ? { name: ex.name, part: ex.part, kind: ex.kind, sets: ex.sets, rMin: ex.rMin, rMax: ex.rMax, incr: ex.incr,
        start: ex.kind === 'w' ? (ex.target.w ?? '') : ex.kind === 'b' ? ex.target.reps[0] : ex.kind === 't' ? ex.target.secs[0] : ex.target.dist,
        min: ex.kind === 'c' ? ex.target.min : 20, equip: ex.equip || '' }
    : { name: '', part: defPart || '상체', kind: defKind || 'w', sets: goal.sets, rMin: goal.rMin, rMax: goal.rMax, incr: '', start: '', min: 20, equip: '' };

  const field = (label, input) => h('label', { class: 'fld' }, h('span', { class: 'field-label' }, label), input);
  const num = (key, step = '1', mode = 'numeric') => h('input', { class: 'input', type: 'number', inputmode: mode, step, value: v[key] ?? '', oninput: (e) => { v[key] = e.target.value; } });

  const listId = `cat-${Math.random().toString(36).slice(2, 7)}`;
  const nameIn = h('input', { class: 'input', value: v.name, placeholder: t('form.namePh'), list: listId, autocomplete: 'off',
    oninput: (e) => {
      v.name = e.target.value;
      const c = !ex && catalogOf(v.name);
      if (c) { v.part = c[1]; v.kind = c[2]; v.incr = c[3]; partSel.value = c[1]; kindSel.value = c[2]; drawKind(); }
    } });
  nameIn.setAttribute('list', listId);
  const partSel = h('select', { class: 'input', onchange: (e) => { v.part = e.target.value; } },
    PARTS.map((p) => h('option', { value: p, selected: p === v.part }, p)));
  const kindSel = h('select', { class: 'input', onchange: (e) => { v.kind = e.target.value; v.incr = ''; drawKind(); } },
    KINDS.map((k) => h('option', { value: k, selected: k === v.kind }, t(`kinds.${k}`))));

  const kindBox = h('div', {});
  const drawKind = () => {
    if (v.incr === '' || v.incr == null) v.incr = DEFAULT_INCR[v.kind];
    const k = v.kind;
    fill(kindBox,
      k === 'w' ? h('div', { class: 'two' }, field(t('form.rMin'), num('rMin')), field(t('form.rMax'), num('rMax'))) : null,
      h('div', { class: 'two' },
        field(t(k === 'w' ? (ex ? 'form.targetW' : 'form.startW') : k === 'b' ? 'form.startB' : k === 't' ? 'form.startT' : 'form.startC'), num('start', k === 'w' ? '0.5' : k === 'c' ? '0.1' : '1', k === 'w' || k === 'c' ? 'decimal' : 'numeric')),
        k === 'c' ? field(t('form.minC'), num('min', '1', 'decimal')) : field(t(k === 'w' ? 'form.incrW' : k === 'b' ? 'form.incrB' : 'form.incrT'), num('incr', k === 'w' ? '0.5' : '1', 'decimal'))),
      k === 'c' ? field(t('form.incrC'), num('incr', '0.1', 'decimal')) : null,
      k === 'w' && equipList.length ? field(t('form.equip'), h('select', { class: 'input', onchange: (e) => { v.equip = e.target.value; } },
        h('option', { value: '' }, t('form.equipAuto')), equipList.map((q) => h('option', { value: q, selected: q === v.equip }, q)))) : null);
  };
  drawKind();

  let sure = false;
  const delBtn = onDelete ? h('button', { class: 'btn ghost del-text wide', type: 'button',
    onclick: (e) => { if (sure) onDelete(); else { sure = true; e.target.textContent = t('form.delSure'); } } }, t('form.del')) : null;

  return h('form', { class: 'exform', onsubmit: (e) => {
      e.preventDefault();
      if (!v.name.trim()) { nameIn.focus(); return; }
      onSubmit({ ...v, name: v.name.trim(), sets: Math.max(1, Math.min(10, +v.sets || goal.sets)), rMin: +v.rMin || goal.rMin, rMax: Math.max(+v.rMax || goal.rMax, +v.rMin || goal.rMin) });
    } },
    field(t('form.name'), nameIn),
    h('datalist', { id: listId }, CATALOG.map((c) => h('option', { value: c[0] }))),
    h('div', { class: 'two' }, field(t('form.part'), partSel), field(t('form.kind'), kindSel)),
    field(t('form.sets'), num('sets')),
    kindBox,
    h('div', { class: 'row' },
      h('button', { class: 'btn primary', style: 'flex:1', type: 'submit' }, ex ? t('form.save') : t('form.add')),
      onCancel ? h('button', { class: 'btn ghost', style: 'flex:1', type: 'button', onclick: onCancel }, t('form.cancel')) : null),
    delBtn);
}

// 양식 값으로 목표 다시 만들기 (고치기): 종류·세트·범위가 같으면 지금까지의 횟수 목표는 그대로 둔다.
export function applyEdit(ex, v, initTarget) {
  const same = ex.kind === v.kind && ex.sets === v.sets && (v.kind !== 'w' || (ex.rMin === v.rMin && ex.rMax === v.rMax));
  let target = initTarget(v.kind, v);
  if (same && v.kind === 'w') target = { w: v.start === '' || v.start == null ? null : +v.start, reps: ex.target.reps };
  const next = { ...ex, name: v.name, part: v.part, kind: v.kind, sets: v.sets, rMin: v.rMin, rMax: v.rMax, incr: +v.incr || 0, target };
  if (!same) { next.undo = null; next.fails = 0; next.note = ''; next.warn = false; }
  return next;
}
