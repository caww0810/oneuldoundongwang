// 목소리 녹음. 녹음한 소리를 16kHz 한 채널 WAV로 바꿔 AI에 보낸다 (아이폰 녹음 형식을 AI가 못 읽는 경우를 피하려고).
// onInterrupted: 아이폰이 녹음을 멈췄을 때(화면 꺼짐, 다른 앱, 전화 등) 부른다. 지금까지 녹음한 것은 stop()으로 받는다 (D41).
export async function startRecording({ onInterrupted = () => {} } = {}) {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    throw Object.assign(new Error('녹음을 지원하지 않는 브라우저'), { kind: 'nomic' });
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (e) {
    throw Object.assign(new Error(e.message), { kind: 'micdenied' });
  }
  const rec = new MediaRecorder(stream);
  const chunks = [];
  let stopping = false;
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const interrupted = () => { if (!stopping) onInterrupted(); };
  stream.getTracks().forEach((tr) => tr.addEventListener('ended', interrupted));
  rec.addEventListener('error', interrupted);
  rec.start(1000);
  const stopTracks = () => stream.getTracks().forEach((tr) => tr.stop());
  return {
    // 녹음을 멈추고 원래 녹음(Blob)을 돌려준다. 여러 토막은 toWavMany로 하나로 합친다.
    stop: () => new Promise((resolve) => {
      stopping = true;
      const done = () => { stopTracks(); resolve(new Blob(chunks, { type: rec.mimeType || 'audio/mp4' })); };
      if (rec.state === 'inactive') { done(); return; }
      rec.onstop = done;
      try { rec.stop(); } catch (_) { done(); }
    }),
    cancel: () => { stopping = true; try { rec.stop(); } catch (_) { /* 이미 멈춤 */ } stopTracks(); }
  };
}

// 녹음 토막 여러 개를 이어 붙여 16kHz 한 채널 WAV 하나로 만든다 ("이어서 말하기", D41).
export async function toWavMany(blobs) {
  const parts = blobs.filter((b) => b && b.size);
  if (parts.length === 1) return toWav(parts[0]);
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    const rate = 16000;
    const pcm = [];
    for (const b of parts) {
      const audio = await ctx.decodeAudioData(await b.arrayBuffer());
      const off = new OfflineAudioContext(1, Math.ceil(audio.duration * rate), rate);
      const src = off.createBufferSource();
      src.buffer = audio; src.connect(off.destination); src.start();
      pcm.push((await off.startRendering()).getChannelData(0));
    }
    ctx.close?.();
    const total = pcm.reduce((a, x) => a + x.length, 0);
    const data = new Float32Array(total);
    let at = 0;
    for (const x of pcm) { data.set(x, at); at += x.length; }
    return wavFile(data, rate);
  } catch (_) {
    return toWav(parts[parts.length - 1]); // 합치기에 실패하면 마지막 토막이라도
  }
}

function wavFile(data, rate) {
  const buf = new DataView(new ArrayBuffer(44 + data.length * 2));
  const w = (o, s) => [...s].forEach((c, i) => buf.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); buf.setUint32(4, 36 + data.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  buf.setUint32(16, 16, true); buf.setUint16(20, 1, true); buf.setUint16(22, 1, true);
  buf.setUint32(24, rate, true); buf.setUint32(28, rate * 2, true); buf.setUint16(32, 2, true); buf.setUint16(34, 16, true);
  w(36, 'data'); buf.setUint32(40, data.length * 2, true);
  for (let i = 0; i < data.length; i++) buf.setInt16(44 + i * 2, Math.max(-1, Math.min(1, data[i])) * 0x7fff, true);
  return new File([buf], 'voice.wav', { type: 'audio/wav' });
}

// 화면이 저절로 꺼지지 않게 (녹음·AI 작업 중). 지원하지 않으면 조용히 넘어간다 (D41).
export async function keepScreenOn() {
  try {
    if (navigator.wakeLock?.request) {
      const lock = await navigator.wakeLock.request('screen');
      return () => lock.release().catch(() => {});
    }
  } catch (_) { /* 지원하지 않음 */ }
  return () => {};
}

async function toWav(blob) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
    ctx.close?.();
    const rate = 16000;
    const off = new OfflineAudioContext(1, Math.ceil(audio.duration * rate), rate);
    const src = off.createBufferSource();
    src.buffer = audio; src.connect(off.destination); src.start();
    const data = (await off.startRendering()).getChannelData(0);
    const buf = new DataView(new ArrayBuffer(44 + data.length * 2));
    const w = (o, s) => [...s].forEach((c, i) => buf.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); buf.setUint32(4, 36 + data.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    buf.setUint32(16, 16, true); buf.setUint16(20, 1, true); buf.setUint16(22, 1, true);
    buf.setUint32(24, rate, true); buf.setUint32(28, rate * 2, true); buf.setUint16(32, 2, true); buf.setUint16(34, 16, true);
    w(36, 'data'); buf.setUint32(40, data.length * 2, true);
    for (let i = 0; i < data.length; i++) buf.setInt16(44 + i * 2, Math.max(-1, Math.min(1, data[i])) * 0x7fff, true);
    return new File([buf], 'voice.wav', { type: 'audio/wav' });
  } catch (_) {
    // 바꾸기에 실패하면 원래 녹음을 그대로 보낸다
    return new File([blob], 'voice', { type: blob.type || 'audio/mp4' });
  }
}
