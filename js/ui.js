// 여러 화면에서 함께 쓰는 작은 도구들.
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

let toastTimer;
// action: { label, onclick } 을 주면 알림 안에 버튼(예: 되돌리기)이 생긴다.
export function toast(message, action) {
  const el = document.getElementById('toast');
  el.replaceChildren(document.createTextNode(message));
  if (action) {
    el.append(h('button', { class: 'toast-btn', onclick: () => { el.classList.remove('show'); action.onclick(); } }, action.label));
  }
  el.classList.toggle('has-action', !!action);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), action ? 5000 : 2200);
}

export function section(title, ...children) {
  return h('section', { class: 'card' }, h('h2', {}, title), ...children);
}

// replaceChildren은 null을 "null" 글자로 보여 주므로, 빈 칸을 걸러 내고 채운다.
export function fill(el, ...children) {
  el.replaceChildren(...children.flat().filter((c) => c != null && c !== false));
  return el;
}
