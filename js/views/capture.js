// 공통 입력 상자: 영상 · 사진 · 말 · 글 (집밥요리왕 capture.js와 같음). 기구 넣기에서 쓴다.
import { h, fill } from '../ui.js';
import { t } from '../i18n/index.js';
import { startRecording, toWavMany, keepScreenOn } from '../recorder.js';
import { icon } from '../icons.js';

const MAX_SECONDS = 300; // 말로 하기 최대 5분 (D41)

// onSubmit({ files, text }) 를 부른다.
export function captureBox({ title, hint, onSubmit }) {
  const videoInput = h('input', { type: 'file', accept: 'video/*', hidden: true });
  // 사진: 카메라로 바로 한 장씩 찍기 + 앨범에서 여러 장 고르기. 모아 두었다가 고른 것만 한 번에 보낸다 (D32).
  const cameraInput = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true });
  const albumInput = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
  let photos = []; // { file, url }
  const textArea = h('textarea', { class: 'input', rows: 4, placeholder: t('capture.textPlaceholder') });
  const textBox = h('div', { class: 'text-box', hidden: true },
    textArea,
    h('button', {
      class: 'btn primary wide',
      onclick: () => { const v = textArea.value.trim(); if (v) onSubmit({ files: [], text: v }); }
    }, t('capture.send'))
  );

  videoInput.addEventListener('change', () => {
    if (videoInput.files.length) onSubmit({ files: [...videoInput.files], text: '' });
    videoInput.value = '';
  });
  const addPhotos = (input) => {
    for (const file of input.files) photos.push({ file, url: URL.createObjectURL(file) });
    input.value = '';
    drawTray();
  };
  cameraInput.addEventListener('change', () => addPhotos(cameraInput));
  albumInput.addEventListener('change', () => addPhotos(albumInput));
  const clearPhotos = () => { photos.forEach((p) => URL.revokeObjectURL(p.url)); photos = []; };

  // 아이콘 이름이면 선 아이콘으로 그린다 (D54)
  const ic = (name, size) => (/^[a-z]+$/.test(name) ? icon(name, size, 'big-btn-icon') : h('span', { class: 'big-btn-icon', 'aria-hidden': 'true' }, name));
  const bigButton = (name, label, sub, onclick, primary) =>
    h('button', { class: `big-btn${primary ? ' primary' : ''}`, onclick },
      ic(name, primary ? 30 : 26),
      h('span', { class: 'big-btn-text' }, h('strong', {}, label), sub ? h('small', {}, sub) : null));
  // 목록 한 줄 버튼: 아이콘 · 이름/설명 · › (D54 정돈된 목록)
  const rowButton = (name, label, sub, onclick) =>
    h('button', { class: 'row-btn', onclick },
      icon(name, 22, 'row-ic'),
      h('span', { class: 'row-text' }, h('strong', {}, label), sub ? h('small', {}, sub) : null),
      icon('chevron', 18, 'row-chev'));

  const box = h('section', { class: 'card capture' });

  const drawButtons = (error) => fill(box,
    h('h2', {}, title),
    h('p', { class: 'hint' }, hint),
    bigButton('video', t('capture.video'), t('capture.videoSub'), () => videoInput.click(), true),
    h('div', { class: 'group row-group' },
      rowButton('camera', t('capture.photo'), t('capture.photoSub'), () => { drawTray(); cameraInput.click(); }),
      rowButton('mic', t('capture.voice'), t('capture.voiceSub'), record),
      rowButton('pen', t('capture.text'), t('capture.textSub'), () => { textBox.hidden = !textBox.hidden; if (!textBox.hidden) textArea.focus(); })
    ),
    error ? h('p', { class: 'status error' }, error) : null,
    textBox, videoInput, cameraInput, albumInput
  );

  // 사진 모음 화면: 찍은 사진을 작게 모아 보여 주고, 빼고 싶은 건 ×로 뺀 뒤 한 번에 보낸다.
  const drawTray = () => {
    const n = photos.length;
    fill(box,
      h('h2', {}, t('capture.trayTitle', { n })),
      h('p', { class: 'hint' }, n ? t('capture.trayHint') : t('capture.trayEmpty')),
      n ? h('div', { class: 'photo-tray' }, ...photos.map((p, i) => h('div', { class: 'thumb' },
        h('img', { src: p.url, alt: t('capture.photoN', { n: i + 1 }) }),
        h('button', {
          class: 'thumb-x', 'aria-label': t('capture.removePhoto', { n: i + 1 }),
          onclick: () => { URL.revokeObjectURL(p.url); photos.splice(i, 1); drawTray(); }
        }, '×')))) : null,
      h('div', { class: 'big-row compact' },
        bigButton('camera', t('capture.moreCamera'), null, () => cameraInput.click()),
        bigButton('album', t('capture.fromAlbum'), null, () => albumInput.click())
      ),
      n ? h('button', {
        class: 'btn primary wide',
        onclick: () => { const files = photos.map((p) => p.file); clearPhotos(); onSubmit({ files, text: '' }); }
      }, t('capture.sendPhotos', { n })) : null,
      h('button', { class: 'btn ghost wide', onclick: () => { clearPhotos(); drawButtons(); } }, t('capture.cancel')),
      cameraInput, albumInput
    );
  };

  // 말로 하기: 누르면 녹음 시작, "다 말했어요"를 누르면 AI에게 보낸다.
  // 화면이 꺼지거나 다른 앱으로 나가 녹음이 멈추면, 지금까지 녹음한 것을 지키고 "이어서 말하기"를 보여 준다 (D41).
  let segments = []; // 녹음 토막들
  let used = 0; // 지금까지 녹음한 초
  const fmt = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

  const record = async () => {
    let rec;
    let timer;
    let release = () => {};
    let ended = false;
    const endSegment = async () => {
      if (ended) return;
      ended = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onHide);
      release();
      try { segments.push(await rec.stop()); } catch (_) { /* 토막 없음 */ }
    };
    const onHide = () => { if (document.hidden) interrupted(); };
    const interrupted = async () => { await endSegment(); drawPaused(); };
    try {
      rec = await startRecording({ onInterrupted: interrupted });
    } catch (e) {
      drawButtons(t(e.kind === 'micdenied' ? 'capture.micDenied' : 'capture.noMic'));
      return;
    }
    release = await keepScreenOn();
    document.addEventListener('visibilitychange', onHide);
    const clock = h('span', { class: 'rec-clock' }, '');
    const left = h('p', { class: 'hint rec-left' }, '');
    const tick = () => {
      clock.textContent = `${fmt(used)} / ${fmt(MAX_SECONDS)}`;
      const remain = MAX_SECONDS - used;
      left.textContent = remain <= 30 ? t('capture.secondsLeft', { sec: remain }) : '';
    };
    tick();
    timer = setInterval(() => { used++; tick(); if (used >= MAX_SECONDS) finish(); }, 1000);
    const finish = async () => { await endSegment(); send(); };
    fill(box,
      h('h2', {}, segments.length ? t('capture.recordingMore') : t('capture.recording')),
      h('p', { class: 'hint' }, t('capture.recordingHint')),
      h('div', { class: 'rec-live' }, h('span', { class: 'rec-dot', 'aria-hidden': 'true' }), clock),
      left,
      h('button', { class: 'big-btn primary rec-stop', onclick: finish },
        h('span', { class: 'big-btn-icon', 'aria-hidden': 'true' }, '■'),
        h('span', { class: 'big-btn-text' }, h('strong', {}, t('capture.stop')), h('small', {}, t('capture.stopSub')))),
      h('button', { class: 'btn ghost wide', onclick: async () => { await endSegment(); resetVoice(); drawButtons(); } }, t('capture.cancel'))
    );
  };

  const resetVoice = () => { segments = []; used = 0; };
  const send = async () => {
    const parts = segments;
    resetVoice();
    drawButtons();
    if (!parts.length) return;
    onSubmit({ files: [await toWavMany(parts)], text: textArea.value.trim() });
  };

  // 녹음이 저절로 멈췄을 때: 지금까지 녹음한 것은 그대로. 이어서 말하거나 지금까지 보내기.
  const drawPaused = () => fill(box,
    h('h2', {}, t('capture.pausedTitle')),
    h('p', { class: 'hint' }, t('capture.pausedHint', { time: fmt(used) })),
    used < MAX_SECONDS ? h('button', { class: 'big-btn primary', onclick: record },
      icon('mic', 30, 'big-btn-icon'),
      h('span', { class: 'big-btn-text' }, h('strong', {}, t('capture.resume')), h('small', {}, t('capture.resumeSub', { sec: MAX_SECONDS - used })))) : null,
    h('button', { class: 'btn primary wide', onclick: send }, t('capture.sendSoFar')),
    h('button', { class: 'btn ghost wide', onclick: () => { resetVoice(); drawButtons(); } }, t('capture.cancel'))
  );

  drawButtons();
  return box;
}
