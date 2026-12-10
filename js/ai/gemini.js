// Gemini API 연결부. 아이폰 브라우저가 Google 서버를 직접 부른다 (중간 서버 없음).
// 키는 요청 머리글(x-goog-api-key)에만 실어 보내고, 주소에는 넣지 않는다.
const BASE = 'https://generativelanguage.googleapis.com/v1beta';

export class GeminiError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind; // 'unavailable'(이 버전은 못 씀) | 'nomodel'(쓸 버전이 없음) | 'nokey' | 'badkey' | 'offline' | 'busy'(Google 쪽 붐빔) | 'quota'(사용 한도) | 'toobig' | 'other'
  }
}

// 429(사용 한도)의 자세한 내용: 하루 한도인지 1분 한도인지, 몇 초 뒤 다시 되는지 (D53)
// Google은 error.details에 QuotaFailure(violations[].quotaId)와 RetryInfo(retryDelay "37s")를 넣어 준다.
export function quotaInfo(body, msg = '') {
  const details = Array.isArray(body?.error?.details) ? body.error.details : [];
  const ids = details.flatMap((d) => (Array.isArray(d.violations) ? d.violations : []))
    .map((v) => `${v.quotaId || ''} ${v.quotaMetric || ''}`).join(' ');
  const text = `${ids} ${msg}`;
  const retry = details.find((d) => d.retryDelay)?.retryDelay;
  const m = /retry in ([\d.]+)\s*s/i.exec(msg);
  const retrySec = retry ? Math.ceil(parseFloat(retry)) : m ? Math.ceil(parseFloat(m[1])) : null;
  const scope = /PerDay/i.test(text) ? 'day' : /PerMinute/i.test(text) ? 'minute' : null;
  return { scope, retrySec };
}

async function call(path, key, options = {}) {
  if (!key) throw new GeminiError('nokey', 'no key');
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      ...options,
      signal: options.signal,
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json', ...(options.headers || {}) }
    });
  } catch (e) {
    throw new GeminiError('offline', `${path.split('?')[0].split(':').pop()}: ${e.name} ${e.message}`);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.error?.message || `HTTP ${res.status}`;
    const bad = res.status === 400 && /api key/i.test(msg) || res.status === 401 || res.status === 403;
    const kind = bad ? 'badkey'
      : /no longer available|not found|not supported|deprecated|is not available/i.test(msg) && res.status < 500 ? 'unavailable' // 이 AI 버전은 못 씀
      : res.status === 429 ? 'quota'
      : res.status >= 500 ? 'busy' // 503 "high demand / spikes in demand": Google 서버가 붐빔
      : 'other';
    const err = new GeminiError(kind, msg);
    if (kind === 'quota') Object.assign(err, quotaInfo(body, msg));
    throw err;
  }
  return body;
}

// 연결 테스트: 모델 목록만 받아 온다. 글 생성이 아니라서 하루 사용 한도를 거의 쓰지 않는다.
export async function listModels(key) {
  const models = [];
  let pageToken = '';
  do {
    const q = new URLSearchParams({ pageSize: '1000' });
    if (pageToken) q.set('pageToken', pageToken);
    const body = await call(`/models?${q}`, key);
    models.push(...(body.models || []));
    pageToken = body.nextPageToken || '';
  } while (pageToken);
  return models
    .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m) => ({ id: m.name.replace(/^models\//, ''), label: m.displayName || m.name }));
}

// 동영상·사진 인식에 쓸 모델을 자동으로 고른다.
// 원칙: 'flash' 계열(빠르고 무료 등급 있음) 중 미리보기·특수용(음성, 이미지 생성 등)이 아닌 것, 그중 번호가 가장 높은 것.
// 모델 이름은 Google이 자주 바꾸므로 코드에 고정하지 않는다.
export function rankModels(models) {
  const special = /(image|tts|audio|live|thinking|embedding|aqa|robotics|computer)/i;
  const version = (id) => parseFloat((id.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || '0');
  const score = (id) => (/(preview|exp)/i.test(id) ? 2 : 0) + (/lite/i.test(id) ? 1 : 0);
  return models
    .filter((m) => /flash/i.test(m.id) && !special.test(m.id))
    .sort((a, b) => score(a.id) - score(b.id) || version(b.id) - version(a.id) || a.id.length - b.id.length)
    .map((m) => m.id);
}

export function pickDefaultModel(models) {
  const special = /(preview|exp|lite|image|tts|audio|live|thinking|embedding|aqa|robotics|computer)/i;
  const version = (id) => parseFloat((id.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || '0');
  const candidates = models.filter((m) => /flash/i.test(m.id) && !special.test(m.id));
  const pool = candidates.length ? candidates : models.filter((m) => /flash/i.test(m.id));
  pool.sort((a, b) => version(b.id) - version(a.id) || a.id.length - b.id.length);
  return pool[0]?.id || models[0]?.id || '';
}

// 다음 단계(재료 인식·추천·레시피)에서 쓸 공통 호출. parts에는 글·사진·영상 조각이 들어간다.
// language는 i18n의 aiLanguageName() 값 (D10: AI 답변 언어도 설정을 따른다).
// timeoutMs 안에 답이 없으면 'timeout' 으로 끝낸다 (그러면 다른 AI 버전으로 넘어감).
// AI가 답하기 전에 '고민'하는 양. 재료 찾기는 깊은 고민이 필요 없어서 줄이면 훨씬 빨라진다 (D31).
// Gemini 3 이후: thinkingLevel 'low'. Gemini 2.5 flash: 고민 한도 1024. lite는 원래 고민을 거의 안 해서 그대로.
export function thinkingFor(model) {
  const major = parseFloat((model.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || '0');
  if (major >= 3) return { thinkingConfig: { thinkingLevel: 'low' } };
  if (major >= 2.5 && /flash/.test(model) && !/lite/.test(model)) return { thinkingConfig: { thinkingBudget: 1024 } };
  return {};
}

// search=true: Google 검색으로 실제 웹 레시피를 찾아 보고 답한다 (D56). 이때는 JSON 모드를 함께 못 써서 글로 받고,
// 찾아본 웹 페이지(출처)와 Google이 꼭 보여 달라는 '검색 추천' 조각을 함께 돌려준다.
export async function generate({ key, model, parts, system, language, json = false, signal, timeoutMs = 120000, useThinking = true, search = false }) {
  const systemText = [system, language && `Always respond in ${language}.`].filter(Boolean).join('\n\n');
  const body = {
    contents: [{ role: 'user', parts }],
    ...(systemText && { systemInstruction: { parts: [{ text: systemText }] } }),
    generationConfig: {
      ...(json && !search && { responseMimeType: 'application/json' }),
      ...(useThinking && thinkingFor(model))
    },
    ...(search && { tools: [{ google_search: {} }] })
  };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort('timeout'), timeoutMs);
  const onAbort = () => ctrl.abort('cancelled');
  signal?.addEventListener('abort', onAbort);
  let res;
  try {
    res = await call(`/models/${encodeURIComponent(model)}:generateContent`, key, {
      method: 'POST',
      body: JSON.stringify(body),
      signal: ctrl.signal
    });
  } catch (e) {
    if (ctrl.signal.aborted) throw new GeminiError(signal?.aborted ? 'cancelled' : 'timeout', 'aborted');
    // 이 버전이 '고민 줄이기' 설정을 모르면 설정 없이 한 번 더
    if (useThinking && e.kind === 'other' && /thinking/i.test(e.message)) {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      return generate({ key, model, parts, system, language, json, signal, timeoutMs, useThinking: false, search });
    }
    throw e;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
  const cand = res.candidates?.[0];
  const text = (cand?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
  if (!text.trim()) {
    // 답이 비어 있음: 안전 필터로 막혔거나(blockReason), 길이 한도로 잘렸거나(finishReason) 등
    const why = res.promptFeedback?.blockReason || cand?.finishReason || 'EMPTY';
    throw new GeminiError('other', `${model}: empty answer (${why})`);
  }
  if (search) {
    const g = cand.groundingMetadata || {};
    const sources = (g.groundingChunks || []).map((c) => c.web).filter((w) => w && w.uri)
      .map((w) => ({ title: String(w.title || '').trim(), uri: w.uri }));
    return { text, sources, suggest: g.searchEntryPoint?.renderedContent || '' };
  }
  return text;
}

// 큰 영상은 요청에 바로 담을 수 없어서(약 20MB 한도) Google 쪽에 먼저 올린 뒤 주소로 가리킨다 (Files API).
// 올린 파일은 Google이 48시간 뒤 자동으로 지운다.
export async function uploadFile(key, blob, mimeType, onProgress = () => {}, signal) {
  if (!key) throw new GeminiError('nokey', 'no key');
  let start;
  try {
    start = await fetch(`${BASE.replace('/v1beta', '/upload/v1beta')}/files`, {
      method: 'POST',
      signal,
      headers: {
        'x-goog-api-key': key,
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': String(blob.size),
        'X-Goog-Upload-Header-Content-Type': mimeType,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ file: { display_name: 'oneuldoundongwang-upload' } })
    });
  } catch (e) {
    throw new GeminiError(signal?.aborted ? 'cancelled' : 'offline', `upload start (${Math.round(blob.size / 1048576)}MB): ${e.name} ${e.message}`);
  }
  if (!start.ok) {
    const body = await start.json().catch(() => ({}));
    const msg = body?.error?.message || `HTTP ${start.status}`;
    throw new GeminiError(/api key/i.test(msg) ? 'badkey' : 'other', msg);
  }
  const uploadUrl = start.headers.get('x-goog-upload-url');
  if (!uploadUrl) throw new GeminiError('toobig', 'upload url not readable');

  // 올리는 진행률을 보여 주려고 XMLHttpRequest를 쓴다 (fetch는 올리는 진행률을 알려 주지 않음).
  const done = await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', uploadUrl);
    xhr.setRequestHeader('X-Goog-Upload-Offset', '0');
    xhr.setRequestHeader('X-Goog-Upload-Command', 'upload, finalize');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress('upload', { pct: Math.round((e.loaded / e.total) * 100), mb: Math.round(blob.size / 1048576) }); };
    xhr.onload = () => { try { resolve(JSON.parse(xhr.responseText)); } catch (err) { reject(new GeminiError('other', 'upload failed')); } };
    xhr.onerror = () => reject(new GeminiError('offline', `upload send (${Math.round(blob.size / 1048576)}MB) failed, status ${xhr.status}`));
    xhr.onabort = () => reject(new GeminiError('cancelled', 'cancelled'));
    signal?.addEventListener('abort', () => xhr.abort());
    xhr.send(blob);
  });
  let file = done.file;
  // 영상은 Google 쪽에서 읽을 준비가 끝날 때까지 몇 초 걸린다.
  onProgress('preparing', {});
  for (let i = 0; i < 90 && file && file.state === 'PROCESSING'; i++) {
    if (signal?.aborted) throw new GeminiError('cancelled', 'cancelled');
    await new Promise((r) => setTimeout(r, 2000));
    file = await call(`/${file.name}`, key);
  }
  if (!file || file.state === 'FAILED') throw new GeminiError('other', 'file processing failed');
  return { fileData: { mimeType: file.mimeType || mimeType, fileUri: file.uri } };
}
