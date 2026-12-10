// 러닝 장비 칸 (D14): 내 운동 장소의 러닝에 기구 대신 장비를 보여 준다.
// 종류별(신발 · 웨어 · 장비) 목록, 신발은 달린 거리와 교체 시기, 직접 적기, AI 장비 추천.
import { h, fill, toast } from '../ui.js';
import { t } from '../i18n/index.js';
import { gearList, gearName, addGear, updateGear, removeGear, shoeKm, GEAR_TYPES, SHOE_CATS, SEASONS, SHOE_LIFE } from '../gear.js';
import { allLogs } from '../exercises.js';
import { today } from '../date.js';
import { analyze } from '../ai/index.js';
import * as gb from '../prompts/gearbuy.js';
import { workingPanel } from './working.js';
import { aiErrorBox } from './aierror.js';

export function gearBox() {
  const box = h('div', {});
  const recBox = h('div', {});

  const draw = async () => {
    const list = await gearList();
    const km = await shoeKm();
    const typeSel = h('select', { class: 'input', style: 'flex:0 0 6.5em' }, GEAR_TYPES.map((x) => h('option', { value: x }, t(`gear.type.${x}`))));
    const input = h('input', { class: 'input', placeholder: t('gear.ph'), enterkeyhint: 'done' });
    const add = async () => {
      const v = input.value.trim(); if (!v) return;
      await addGear([{ type: typeSel.value, name: v }]);
      draw();
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
    fill(box,
      list.some((x) => x.type === 'shoe') ? catGuide() : null,
      list.length ? GEAR_TYPES.map((ty) => {
        const xs = list.filter((x) => x.type === ty).sort((a, b) => (a.retired - b.retired) || (a.added - b.added));
        return xs.length ? h('div', { class: 'gear-grp' }, h('p', { class: 'field-label' }, t(`gear.type.${ty}`)), xs.map((x) => row(x, km[x.id]))) : null;
      }) : h('span', { class: 'hint' }, t('gear.empty')),
      h('div', { class: 'row' }, typeSel, input, h('button', { class: 'btn', onclick: add }, t('gym.addBtn'))),
      h('p', { class: 'hint' }, t('gear.addHint')),
      recBox);
    drawRec();
  };

  // 러닝화 용도 설명 (D14 보완)
  const catGuide = () => h('details', { class: 'tips' }, h('summary', {}, t('gear.catTitle')),
    h('ul', { class: 'how' }, SHOE_CATS.map((c, i) => h('li', {}, h('strong', {}, c), ` ${t(`gear.catInfo.${i}`)}`))));

  // 장비 한 줄: 이름 · 종류 · (신발) 달린 거리 · 고치기 · ×
  const row = (x, km) => {
    const el = h('div', { class: `eq-row gear${x.retired ? ' retired' : ''}` });
    const life = x.type === 'shoe' && km >= SHOE_LIFE[0];
    const show = () => fill(el,
      h('div', { class: 'eq-main' },
        h('strong', {}, gearName(x)),
        h('small', { class: 'hint' }, [x.brand || x.model ? x.name : '', x.cat, x.season, x.retired ? t('gear.retired') : ''].filter(Boolean).join(' · ')),
        x.type === 'shoe' ? h('small', { class: life && !x.retired ? 'warn-text' : 'hint' }, life && !x.retired ? t('gear.kmOld', { km, a: SHOE_LIFE[0], b: SHOE_LIFE[1] }) : t('gear.km', { km: km || 0 })) : null,
        h('button', { class: 'eq-w', onclick: edit }, t('gear.edit'))),
      h('button', { class: 'chip-x', 'aria-label': gearName(x), onclick: async () => { await removeGear(x.id); toast(t('gear.removed', { name: gearName(x) })); draw(); } }, '×'));
    const edit = () => {
      const v = { ...x };
      const inp = (k, ph) => h('input', { class: 'input', value: v[k] || '', placeholder: ph, oninput: (e) => { v[k] = e.target.value; } });
      const catHint = h('p', { class: 'hint' }, v.cat ? t(`gear.catInfo.${SHOE_CATS.indexOf(v.cat)}`) : '');
      const sel = (k, opts) => h('select', { class: 'input', onchange: (e) => { v[k] = e.target.value; if (k === 'cat') catHint.textContent = v.cat ? t(`gear.catInfo.${SHOE_CATS.indexOf(v.cat)}`) : ''; } }, h('option', { value: '' }, '—'), opts.map((o) => h('option', { value: o, selected: o === v[k] }, o)));
      const kmIn = h('input', { class: 'input', type: 'number', inputmode: 'decimal', value: km || 0 });
      fill(el, h('div', { class: 'eq-edit' },
        h('div', { class: 'two' }, h('label', { class: 'fld' }, h('span', { class: 'field-label' }, t('gear.brand')), inp('brand', 'Nike')), h('label', { class: 'fld' }, h('span', { class: 'field-label' }, t('gear.model')), inp('model', 'Pegasus 41'))),
        h('label', { class: 'fld' }, h('span', { class: 'field-label' }, t('gear.name')), inp('name', t('gear.ph'))),
        x.type === 'shoe' ? h('label', { class: 'fld' }, h('span', { class: 'field-label' }, t('gear.cat')), sel('cat', SHOE_CATS), catHint) : h('label', { class: 'fld' }, h('span', { class: 'field-label' }, t('gear.season')), sel('season', SEASONS)),
        x.type === 'shoe' ? h('label', { class: 'fld' }, h('span', { class: 'field-label' }, t('gear.kmNow')), kmIn) : null,
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', onclick: async () => {
            const patch = { brand: v.brand, model: v.model, name: v.name, cat: v.cat, season: v.season };
            if (x.type === 'shoe') patch.km0 = Math.max(0, (x.km0 || 0) + (+kmIn.value || 0) - (km || 0));
            await updateGear(x.id, patch); draw();
          } }, t('gym.weightsSave')),
          h('button', { class: 'btn ghost', onclick: async () => { await updateGear(x.id, { retired: !x.retired }); draw(); } }, x.retired ? t('gear.unretire') : t('gear.retire')),
          h('button', { class: 'btn ghost', onclick: show }, t('workout.close')))));
    };
    show();
    return el;
  };

  // AI 장비 추천
  const drawRec = () => fill(recBox, h('button', { class: 'btn wide', onclick: aiRec }, t('gear.recAi')));
  const aiRec = async () => {
    const panel = workingPanel({ firstText: t('gear.recWorking'), onCancel: drawRec, input: 'text' });
    fill(recBox, panel.el);
    try {
      const list = await gearList();
      const km = await shoeKm();
      const d = new Date(); d.setDate(d.getDate() - 55);
      const from = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const byId = Object.fromEntries(list.map((x) => [x.id, gearName(x)]));
      const runs = (await allLogs()).filter((l) => l.kind === 'c' && l.date >= from).reverse()
        .map((l) => `${l.date} ${l.name} ${l.dist}km ${l.min}min${l.shoe && byId[l.shoe] ? ` shoe: ${byId[l.shoe]}` : ''}`).join('\n');
      const gear = list.map((x) => `- [${x.type}] ${gearName(x)}${x.brand || x.model ? ` (${x.name})` : ''}${x.cat ? `, ${x.cat}` : ''}${x.season ? `, ${x.season}` : ''}${x.type === 'shoe' ? `, ${km[x.id] || 0}km run` : ''}${x.retired ? ', retired' : ''}`).join('\n');
      const out = await analyze({ system: gb.SYSTEM, instruction: gb.instruction({ date: today(), gear, runs }), onStatus: panel.update, signal: panel.signal });
      if (panel.signal.aborted) return;
      const buys = (Array.isArray(out?.buys) ? out.buys : []).filter((x) => x && x.item).slice(0, 4);
      fill(recBox,
        h('p', { class: 'field-label' }, t('gym.buyAiTitle')),
        buys.length ? buys.map((x) => {
          const type = GEAR_TYPES.includes(x.type) ? x.type : 'acc';
          return h('div', { class: 'rec-item' }, h('strong', {}, String(x.item)), h('p', { class: 'hint' }, t(`gear.type.${type}`)), h('p', {}, String(x.why || '')),
            h('button', { class: 'btn small', onclick: async () => { await addGear([{ type, name: String(x.item) }]); draw(); } }, t('gear.bought')));
        }) : h('p', { class: 'hint' }, t('gym.buyAiNone')),
        h('button', { class: 'btn ghost wide', onclick: drawRec }, t('workout.close')));
    } catch (e) {
      if (e.kind !== 'cancelled') fill(recBox, aiErrorBox(e, { retry: aiRec, retryLabel: t('add.resend'), back: drawRec, backLabel: t('add.back') }));
    } finally { panel.stop(); }
  };

  draw();
  return box;
}
