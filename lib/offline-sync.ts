import { AveronState } from '@/types/averon';

const DB_NAME = 'averon_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'workspace';
const STATE_KEY = 'averon_state_v1';
const FALLBACK_LS_KEY = 'averon_state_fallback_v1';

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadPersistedState(): Promise<AveronState | null> {
  if (typeof window === 'undefined') return null;

  try {
    const db = await openDatabase();
    if (db) {
      const result = await new Promise<AveronState | null>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(STATE_KEY);
        req.onsuccess = () => resolve((req.result as AveronState) || null);
        req.onerror = () => resolve(null);
      });
      db.close();
      if (result) return result;
    }
  } catch {
    // Fallback to localStorage
  }

  try {
    const raw = window.localStorage.getItem(FALLBACK_LS_KEY);
    if (raw) return JSON.parse(raw) as AveronState;
  } catch {
    // Ignore parse error
  }

  return null;
}

export async function savePersistedState(state: AveronState): Promise<void> {
  if (typeof window === 'undefined') return;

  try {
    window.localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota error
  }

  try {
    const db = await openDatabase();
    if (db) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put(state, STATE_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
      db.close();
    }
  } catch {
    // IndexedDB unavailable; localStorage already updated
  }
}

export async function clearPersistedState(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(FALLBACK_LS_KEY);
    const db = await openDatabase();
    if (db) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(STATE_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
      db.close();
    }
  } catch {
    // Ignore
  }
}
