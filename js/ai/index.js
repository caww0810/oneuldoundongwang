// AI 엔진 고르기. 지금은 Gemini만 연결되어 있고, Claude는 다음 단계에서 같은 모양으로 붙인다 (D3).
import { getSetting, setSetting } from '../store.js';
import { DEFAULT_SETTINGS } from '../defaults.js';
import { aiLanguageName, setEngine } from '../i18n/index.js';
import { generate, GeminiError, listModels, rankModels } from './gemini.js';
import { fileToPart } from '../media.js';
import { countRequest } from './usage.js';

export { GeminiError as AIError };

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// 설정을 다시 읽어서 일부만 바꾼다 (동시에 여러 묶음이 돌 때 서로 덮어쓰지 않게)
async function patchApp(change) {
  try { await setSetting('app', { ...(await getSetting('app', DEFAULT_SETTINGS)), ...change }); } catch (_) { /* 기록 실패는 무시 */ }
}

// 한 버전이 이 시간 안에 답하지 않으면 기다리지 않고 다음 버전으로 (D39).
// 사진·글·말은 보통 10~20초면 되므로 35초, 영상은 60초(D42). 마지막 버전은 2분까지 기다린다.
const QUICK_MS = { video: 60000, other: 35000 };
// 붐빌 때 빨리 답한 버전은 1시간 동안 먼저 쓴다 (D39)
const PREFER_MS = 60 * 60 * 1000;

// 사진·영상 파일과 글을 함께 보내고, JSON 결과를 받아 객체로 돌려준다.
// Google 쪽이 붐비면(503) 기다리지 않고 바로 다른 AI 버전으로 넘어간다.
// 모든 버전이 붐비면 3초 쉬고 처음 버전으로 마지막 한 번 더 한다 (D20, D31).
// onStatus(kind, info) 로 화면에 진행 상황을 알린다.
// stats 객체를 넘기면 어디서 시간이 걸렸는지 채워 준다 (올리기, AI 답, 시도한 버전들).
// 실제 웹 레시피를 Google 검색으로 찾아 보고 쓰게 한다 (D56).
// 무료로 검색을 쓸 수 있는 버전은 Gemini 2.5 Flash / Flash-Lite 계열뿐(하루 500회). 새 버전은 무료 검색이 없다.
// 돈이 드는 길은 쓰지 않는다: 무료 버전만 시도하고, 안 되면 null → 평소처럼 검색 없이 쓴다.
const SEARCH_OK = /^gemini-2\.5-flash(-lite)?(-\d+)?$/;
async function trySearch({ s, system, instruction, signal, onStatus, stats }) {
  const blocked = new Set(s.blockedModels || []);
  let ids = [s.searchModel, s.geminiModel, ...(s.geminiFallbacks || [])];
  if (!ids.some((m) => m && SEARCH_OK.test(m))) {
    try { ids = [...ids, ...(await listModels(s.geminiKey)).map((m) => m.id)]; } catch (_) { return null; }
  }
  const pool = [...new Set(ids.filter((m) => m && SEARCH_OK.test(m) && !blocked.has(m)))]
    .sort((a, b) => (a === s.searchModel ? -1 : b === s.searchModel ? 1 : /lite/.test(a) - /lite/.test(b)));
  for (const model of pool.slice(0, 2)) {
    if (signal?.aborted) throw new GeminiError('cancelled', 'cancelled');
    onStatus('searching', { model });
    const tt = Date.now();
    try {
      countRequest(model).catch(() => {});
      const r = await generate({ key: s.geminiKey, model, parts: [{ text: instruction }], system, language: aiLanguageName(), json: true, search: true, signal, timeoutMs: 60000 });
      const out = parseJson(r.text);
      stats.tries.push({ model: `${model}+search`, ms: Date.now() - tt, ok: true });
      if (s.searchModel !== model) await patchApp({ searchModel: model });
      const seen = new Set();
      out.sources = r.sources.filter((x) => (seen.has(x.title || x.uri) ? false : seen.add(x.title || x.uri))).slice(0, 5);
      out.searchSuggest = r.suggest;
      return out;
    } catch (e) {
      stats.tries.push({ model: `${model}+search`, ms: Date.now() - tt, kind: e.kind });
      if (e.kind === 'cancelled') throw e;
      if (e.kind === 'unavailable') { blocked.add(model); await patchApp({ blockedModels: [...blocked] }); }
      if (e.kind === 'badkey' || e.kind === 'offline') throw e;
    }
  }
  return null;
}

export async function analyze({ system, instruction, files = [], text = '', onStatus = () => {}, signal, stats = {}, search = false }) {
  const s = await getSetting('app', DEFAULT_SETTINGS);
  setEngine(s.engine);
  if (!s.geminiKey) throw new GeminiError('nokey', 'no key');
  const t0 = Date.now();
  stats.tries = [];
  stats.mb = Math.round(files.reduce((a, f) => a + f.size, 0) / 104857.6) / 10;
  const parts = [];
  for (const f of files) {
    if (f.size > 14 * 1048576) onStatus('upload', { pct: 0, mb: Math.round(f.size / 1048576) });
    parts.push(await fileToPart(f, s.geminiKey, onStatus, signal));
  }
  if (text) parts.push({ text: `사용자 메모:\n${text}` });
  parts.push({ text: instruction });
  stats.uploadMs = Date.now() - t0;
  if (search && !files.length && !text) {
    const found = await trySearch({ s, system, instruction, signal, onStatus, stats });
    if (found) return found;
  }

  // 쓸 수 있는 버전만: 키 확인 때 받은 목록(주 버전 + 예비). Google이 막은 버전(blockedModels)은 뺀다 (D35).
  const blocked = new Set(s.blockedModels || []);
  let models = [...new Set([s.geminiModel, ...(s.geminiFallbacks || [])].filter((m) => m && !blocked.has(m)))];
  if (models.length < 3) {
    // 예비 버전이 모자라면 Google에 지금 쓸 수 있는 목록을 다시 물어 채운다 (사용량을 거의 쓰지 않음)
    try {
      const fresh = rankModels(await listModels(s.geminiKey)).filter((m) => !blocked.has(m));
      models = [...new Set([...models, ...fresh])].slice(0, 5);
      if (!models.includes(s.geminiModel) && models.length) {
        await patchApp({ geminiModel: models[0], geminiFallbacks: models.slice(1) });
      }
    } catch (_) { /* 목록을 못 받아도 있는 것으로 진행 */ }
  }
  if (!models.length) throw new GeminiError('nomodel', 'no usable model');
  const pref = s.preferredModel;
  if (pref && pref.until > Date.now() && models.includes(pref.id)) models = [pref.id, ...models.filter((m) => m !== pref.id)];
  const quickMs = files.some((f) => f.type.startsWith('video/')) ? QUICK_MS.video : QUICK_MS.other;
  const plan = models.map((model, i) => ({ model, step: i === 0 ? 'thinking' : 'switch', n: i + 1 }));
  plan.push({ model: models[0], step: 'lastTry', n: models.length + 1 });
  let lastError;
  let mainError; // 사용자에게 보여 줄 대표 이유: 붐빔·한도·시간 초과가 '이 버전은 못 씀'보다 중요
  let reason = '';
  for (const p of plan) {
    if (signal?.aborted) throw new GeminiError('cancelled', 'cancelled');
    if (p.step === 'lastTry') {
      if (mainError?.kind !== 'busy') break; // 붐빔이 아닌 이유면 마지막 재시도는 의미 없음
      onStatus('lastTry', {});
      await wait(3000);
    } else {
      onStatus(p.step, { model: p.model, n: p.n, total: models.length, reason, limit: Math.round((p.n >= models.length ? 120000 : quickMs) / 1000) });
    }
    const tt = Date.now();
    try {
      const isLast = p.n >= models.length; // 마지막 버전(과 마지막 재시도)은 충분히 기다린다
      countRequest(p.model).catch(() => {}); // 오늘 요청 수 세기 (D53)
      const raw = await generate({ key: s.geminiKey, model: p.model, parts, system, language: aiLanguageName(), json: true, signal, timeoutMs: isLast ? 120000 : quickMs });
      stats.tries.push({ model: p.model, ms: Date.now() - tt, ok: true });
      if (stats.tries.length > 1 && p.model !== models[0]) await patchApp({ preferredModel: { id: p.model, until: Date.now() + PREFER_MS } });
      else if (p.model === pref?.id) await patchApp({ preferredModel: { id: p.model, until: Date.now() + PREFER_MS } });
      stats.model = p.model;
      stats.aiMs = Date.now() - t0 - stats.uploadMs;
      stats.totalMs = Date.now() - t0;
      return parseJson(raw);
    } catch (e) {
      stats.tries.push({ model: p.model, ms: Date.now() - tt, kind: e.kind, scope: e.scope, retrySec: e.retrySec });
      lastError = e;
      if (e.kind === 'unavailable') {
        // Google이 이 버전을 더는 못 쓰게 함 → 기억해 두고 다음부터 건너뜀
        blocked.add(p.model);
        await patchApp({ blockedModels: [...blocked] });
        continue;
      }
      if (e.kind === 'busy' || e.kind === 'quota' || e.kind === 'timeout') {
        mainError = mainError?.kind === 'busy' ? mainError : e;
        reason = e.kind === 'timeout' ? 'slow' : e.kind === 'quota' ? 'quota' : 'busy';
        continue; // 다음 AI 버전으로
      }
      if (e.kind === 'other') {
        // 알 수 없는 이유(빈 답, 답을 못 읽음, 처리 못 하는 요청 등): 다른 버전으로 한 번 더 (D36)
        e.message = `${p.model}: ${e.message}`;
        reason = 'other';
        continue;
      }
      throw e;
    }
  }
  const err = mainError || (lastError?.kind === 'unavailable' ? new GeminiError('nomodel', lastError.message) : lastError);
  if (err.kind === 'quota') {
    // 버전마다 한도가 따로라, 1분 한도인 버전이 하나라도 있으면 잠시 뒤 되고, 모두 하루 한도면 초기화 시각까지 (D53)
    const q = stats.tries.filter((x) => x.kind === 'quota');
    const minute = q.filter((x) => x.scope === 'minute');
    err.scope = minute.length ? 'minute' : q.length && q.every((x) => x.scope === 'day') ? 'day' : null;
    err.retrySec = minute.length ? Math.max(...minute.map((x) => x.retrySec || 60)) : null;
  }
  // '자세히 (개발용)'에 보일 내용: 마지막 오류 + 시도한 버전과 결과
  err.message = `${lastError.message} | ${stats.tries.map((x) => `${x.model} ${x.kind || 'ok'}${x.scope ? `(${x.scope})` : ''} ${Math.round(x.ms / 1000)}s`).join(', ')} | ${stats.mb}MB`;
  throw err;
}

function parseJson(raw) {
  try {
    const clean = raw.replace(/^```(?:json)?\s*|\s*```$/g, '');
    try { return JSON.parse(clean); } catch (_) {
      // 검색을 쓴 답은 JSON 앞뒤에 글이 붙기도 한다 → 가장 바깥 { } 만 읽는다
      const a = clean.indexOf('{'); const b = clean.lastIndexOf('}');
      return JSON.parse(clean.slice(a, b + 1));
    }
  } catch (_) {
    throw new GeminiError('other', 'AI 답을 읽지 못했어요');
  }
}

// AI가 준 목록에서 빈 값, "null", "없음" 같은 것을 걸러 낸다.
export function cleanList(list) {
  return [...new Set((Array.isArray(list) ? list : [])
    .map((x) => (x == null ? '' : String(x).trim()))
    .filter((x) => x && !/^(null|none|undefined|n\/a|없음|-)$/i.test(x)))];
}
