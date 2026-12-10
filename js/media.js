// 사진·영상을 AI에 보낼 수 있는 모양으로 바꾸는 곳.
import { uploadFile } from './ai/gemini.js';

const INLINE_LIMIT = 14 * 1024 * 1024; // 이보다 큰 영상은 Google에 먼저 올린다 (요청 한도 약 20MB, base64로 커지는 것 감안)

// 아이폰 영상(.mov)은 Gemini가 읽는 이름으로 바꿔 준다.
function videoMime(type) {
  if (!type || type === 'video/quicktime') return 'video/mov';
  return type;
}

function toBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

// 사진은 긴 변 1600px JPEG로 줄인다 (글자·라벨은 읽히고, 보내는 양은 작게).
async function shrinkImage(file, max = 1600) {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.85));
  } catch (_) {
    return file; // 줄이기에 실패하면 원본 그대로
  }
}

// 파일 하나를 Gemini 요청 조각(part)으로 바꾼다.
export async function fileToPart(file, key, onProgress = () => {}, signal) {
  if (file.type.startsWith('image/')) {
    const small = await shrinkImage(file);
    return { inlineData: { mimeType: small.type || 'image/jpeg', data: await toBase64(small) } };
  }
  if (file.type.startsWith('audio/')) {
    return { inlineData: { mimeType: file.type, data: await toBase64(file) } };
  }
  const mimeType = videoMime(file.type);
  if (file.size <= INLINE_LIMIT) {
    return { inlineData: { mimeType, data: await toBase64(file) } };
  }
  return uploadFile(key, file, mimeType, onProgress, signal);
}
