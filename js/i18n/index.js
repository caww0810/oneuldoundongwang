// 언어 파일을 불러와 화면 문구를 꺼내 쓰는 곳.
// 사용법: t('settings.save'), t('app.version', { version: '0.1' })
import ko from './ko.js';

// 새 언어를 추가하면 여기에 한 줄씩 늘린다. 예: en: () => import('./en.js')
const LOADERS = {
  ko: async () => ko
};

export const LANGUAGES = Object.keys(LOADERS);
export const DEFAULT_LANG = 'ko';

let current = ko;
let currentCode = DEFAULT_LANG;

export async function setLanguage(code) {
  const load = LOADERS[code] || LOADERS[DEFAULT_LANG];
  current = await load();
  currentCode = LOADERS[code] ? code : DEFAULT_LANG;
  document.documentElement.lang = currentCode;
}

export function lang() {
  return currentCode;
}

// AI에게 답변 언어를 알려 줄 때 쓴다 (예: "Respond in Korean").
export function aiLanguageName() {
  return current.meta.aiLanguage;
}

export function languageName(code) {
  return code === currentCode ? current.meta.name : code;
}

// 문구 속 {ai} 는 지금 쓰는 AI 엔진 이름으로 바뀐다 (예: "Gemini가 붐비는 시간에는", D34).
const ENGINE_NAMES = { gemini: 'Gemini', claude: 'Claude' };
let aiName = ENGINE_NAMES.gemini;
export function setEngine(engine) {
  aiName = ENGINE_NAMES[engine] || aiName;
}

export function t(key, params = {}) {
  const value = key.split('.').reduce((o, k) => (o == null ? o : o[k]), current);
  const text = value == null ? (lookup(ko, key) ?? key) : value;
  const all = { ai: aiName, ...params };
  return String(text).replace(/\{(\w+)\}/g, (_, name) => (all[name] ?? `{${name}}`));
}

function lookup(obj, key) {
  return key.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
}
