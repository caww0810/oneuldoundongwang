// 기기 안 저장소 (IndexedDB). 데이터는 이 아이폰 안에만 남고 GitHub에는 올라가지 않는다 (집밥요리왕과 같은 방식).
const DB_NAME = 'oneuldoundongwang';
const DB_VERSION = 2; // 2: tracks(러닝 경로, D15)
const LIST_STORES = ['exercises', 'logs', 'feedback', 'tracks'];

let dbPromise;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings');
        for (const name of LIST_STORES) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function run(storeName, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const req = fn(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(req && req.result);
    tx.onerror = () => reject(tx.error);
  }));
}

// 설정 한 덩어리를 이름으로 읽고 쓴다. 없으면 기본값을 돌려준다.
export async function getSetting(name, fallback) {
  const value = await run('settings', 'readonly', (s) => s.get(name));
  if (value === undefined) return structuredClone(fallback);
  return fallback && typeof fallback === 'object' && !Array.isArray(fallback) ? { ...structuredClone(fallback), ...value } : value;
}
export function setSetting(name, value) { return run('settings', 'readwrite', (s) => s.put(value, name)); }
export function removeSetting(name) { return run('settings', 'readwrite', (s) => s.delete(name)); }

// 아이폰이 저장 공간이 부족할 때 앱 데이터를 지우지 않도록 요청한다 (허락 여부는 기기가 정함).
export async function requestPersistence() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch (_) { /* 지원하지 않으면 그냥 넘어간다 */ }
  return false;
}

export function getAll(storeName) { return run(storeName, 'readonly', (s) => s.getAll()).then((x) => x || []); }
export function get(storeName, id) { return run(storeName, 'readonly', (s) => s.get(id)); }
export function put(storeName, item) { return run(storeName, 'readwrite', (s) => s.put(item)); }
export function remove(storeName, id) { return run(storeName, 'readwrite', (s) => s.delete(id)); }

export function newId() {
  return (crypto.randomUUID && crypto.randomUUID()) || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
