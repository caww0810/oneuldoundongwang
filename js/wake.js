// AI 작업 중 화면이 꺼지지 않게 한다 (집밥요리왕 recorder.js의 keepScreenOn과 같음).
export async function keepScreenOn() {
  try {
    if (navigator.wakeLock?.request) {
      const lock = await navigator.wakeLock.request('screen');
      return () => lock.release().catch(() => {});
    }
  } catch (_) { /* 지원하지 않음 */ }
  return () => {};
}
