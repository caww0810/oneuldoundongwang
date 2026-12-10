// 내 운동 장소: 장소별 기구 목록(사진 인식이 여기에 쌓음, 직접 더하고 빼기) + 새 운동 기본 목표.
import { h, fill, section, toast } from '../ui.js';
import { t } from '../i18n/index.js';
import { sameKey } from '../names.js';
import { PLACES } from '../defaults.js';
import { gymSettings, saveGym, exercisesAt, movePlace, undoMove, parseWeights, equipWeights, splitEquip, buyList, allLogs, stepsOf } from '../exercises.js';
import { fmt } from '../progress.js';
import { today } from '../date.js';
import { analyze } from '../ai/index.js';
import * as buyPrompt from '../prompts/buy.js';
import { workingPanel } from './working.js';
import { aiErrorBox } from './aierror.js';
import { gearBox } from './gearbox.js';

export async function render({ rerender } = {}) {
  const g = await gymSettings();
  const counts = {};
  for (const p of PLACES) counts[p.id] = (await exercisesAt(p.id)).length;
  const equipBox = h('div', {});
  const gearEl = gearBox(); // 러닝은 기구 대신 장비 (D14)
  const drawEquip = () => fill(equipBox, PLACES.map((p) => {
    if (p.id === 'run') return h('div', { class: 'grp', 'data-p': p.id },
      h('h3', {}, p.name, h('span', { class: 'hint' }, ` · ${t('gear.title')} · ${t('gym.exCount', { n: counts[p.id] })}`)),
      gearEl, counts[p.id] ? moveRow(p) : null);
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

  // 다음에 살 기구 (D13): 가장 무거운 무게까지 다 한 운동은 바로 알려 주고, AI에게 더 물어볼 수 있다.
  const buyBox = h('div', {});
  const placeName = (id) => (PLACES.find((x) => x.id === id) || {}).name || '';
  const markBought = (pid, name) => async (ev) => {
    const cur = g.equip[pid] || [];
    const out = [...cur];
    for (const x of splitEquip(name)) if (!out.some((y) => sameKey(y) === sameKey(x))) out.push(x);
    g.equip = { ...g.equip, [pid]: out };
    await saveGym(g);
    ev.target.replaceWith(h('span', { class: 'hint' }, t('gym.buyAdded')));
    drawEquip();
  };
  const drawBuy = async () => {
    const list = await buyList();
    fill(buyBox,
      list.length ? list.map((b) => {
        const name = `${b.base || '기구'} ${b.buy}kg`;
        return h('div', { class: 'rec-item' }, h('strong', {}, name), h('p', { class: 'hint' }, `${placeName(b.place)} · ${t('gym.buyFor', { list: b.exs.join(', ') })}`),
          b.base ? h('button', { class: 'btn small', onclick: markBought(b.place, name) }, t('gym.buyBought')) : null);
      }) : h('p', { class: 'hint' }, t('gym.buyNone')),
      h('button', { class: 'btn wide', onclick: aiBuy }, t('gym.buyAi')));
  };
  const aiBuy = async () => {
    const panel = workingPanel({ firstText: t('gym.buyWorking'), onCancel: drawBuy, input: 'text' });
    fill(buyBox, panel.el);
    try {
      const logs = await allLogs();
      const d = new Date(); d.setDate(d.getDate() - 55);
      const from = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const places = [];
      for (const p of PLACES) {
        const exs = await exercisesAt(p.id);
        places.push(`Place "${p.name}"\n  Equipment owned: ${(g.equip[p.id] || []).join(', ') || 'none'}\n  Exercises: ${exs.map((e) => `${e.name}(${e.part}, now ${fmt(e.kind, e.target)}${stepsOf(e, g) ? `, owned weights ${stepsOf(e, g).join('/')}kg` : ''})`).join('; ') || 'none'}`);
      }
      const top = (await buyList()).map((b) => `${placeName(b.place)}: ${b.base} — next ${b.buy}kg (${b.exs.join(', ')})`).join('\n');
      const out = await analyze({
        system: buyPrompt.SYSTEM,
        instruction: buyPrompt.instruction({ date: today(), places: places.join('\n'), top,
          recent: logs.filter((l) => l.date >= from).slice(0, 200).reverse().map((l) => `${l.date} ${l.place} ${l.part} ${l.name} ${fmt(l.kind, l)}`).join('\n') }),
        onStatus: panel.update, signal: panel.signal
      });
      if (panel.signal.aborted) return;
      const buys = (Array.isArray(out?.buys) ? out.buys : []).filter((x) => x && x.item).slice(0, 4);
      fill(buyBox,
        h('p', { class: 'field-label' }, t('gym.buyAiTitle')),
        buys.length ? buys.map((x) => {
          const p = PLACES.find((q) => q.name === x.place);
          const opens = Array.isArray(x.opens) ? x.opens.filter(Boolean).slice(0, 5) : [];
          return h('div', { class: 'rec-item' }, h('strong', {}, String(x.item)), p ? h('p', { class: 'hint' }, p.name) : null,
            h('p', {}, String(x.why || '')),
            opens.length ? h('p', { class: 'hint' }, t('gym.buyOpens', { list: opens.join(', ') })) : null,
            p ? h('button', { class: 'btn small', onclick: markBought(p.id, String(x.item)) }, t('gym.buyBought')) : null);
        }) : h('p', { class: 'hint' }, t('gym.buyAiNone')),
        h('button', { class: 'btn ghost wide', onclick: drawBuy }, t('workout.close')));
    } catch (e) {
      if (e.kind !== 'cancelled') fill(buyBox, aiErrorBox(e, { retry: aiBuy, retryLabel: t('add.resend'), back: drawBuy, backLabel: t('add.back') }));
    } finally { panel.stop(); }
  };
  drawBuy();

  return h('div', {},
    section(t('gym.equipTitle'), h('p', { class: 'hint' }, t('gym.equipHint')), equipBox),
    section(t('gym.buyTitle'), h('p', { class: 'hint' }, t('gym.buyHint')), buyBox),
    section(t('gym.goalTitle'), h('p', { class: 'hint' }, t('gym.goalHint')),
      h('p', { class: 'field-label' }, t('form.sets')), s1.el,
      h('p', { class: 'field-label' }, t('form.rMin')), s2.el,
      h('p', { class: 'field-label' }, t('form.rMax')), s3.el));
}
