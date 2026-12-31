import type { AveronState } from '@/types/averon';

/**
 * Offline persistence v2:
 * - `cache`    : last server snapshot (AveronState) for instant paint / offline reading.
 * - `outbox`   : operations not yet acknowledged by the server. Each record carries a
 *                client uuid (idempotency key) — the server deduplicates replays via
 *                client_operations, so flushing after reconnect is exactly-once.
 * The old v1 whole-state-blob keys are abandoned (upgrade = fresh cache from server).
 */

export interface OutboxRecord {
  id: string;
  type: string;
  actorId: string | null;
  payload: Record<string, unknown>;
  summary: string;
  createdAt: string;
}

const DB_NAME = 'averon_offline_db';
const DB_VERSION = 2;
const STORE_NAME = 'workspace';
const CACHE_KEY = 'averon_cache_v2';
const OUTBOX_KEY = 'averon_outbox_v2';
const LS_CACHE_KEY = 'averon_cache_fallback_v2';
const LS_OUTBOX_KEY = 'averon_outbox_fallback_v2';

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openDatabase();
    if (!db) return null;
    const result = await new Promise<T | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

async function idbPut<T>(key: string, value: T): Promise<void> {
  try {
    const db = await openDatabase();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // localStorage fallback already written by callers where needed
  }
}

async function idbDelete(key: string): Promise<void> {
  try {
    const db = await openDatabase();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function loadCache(): Promise<AveronState | null> {
  if (typeof window === 'undefined') return null;
  const fromIdb = await idbGet<AveronState>(CACHE_KEY);
  if (fromIdb) return fromIdb;
  try {
    const raw = window.localStorage.getItem(LS_CACHE_KEY);
    return raw ? (JSON.parse(raw) as AveronState) : null;
  } catch {
    return null;
  }
}

export async function saveCache(state: AveronState): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LS_CACHE_KEY, JSON.stringify(state));
  } catch {
    // quota: IndexedDB below is the primary store
  }
  await idbPut(CACHE_KEY, state);
}

export async function loadOutbox(): Promise<OutboxRecord[]> {
  if (typeof window === 'undefined') return [];
  const fromIdb = await idbGet<OutboxRecord[]>(OUTBOX_KEY);
  if (fromIdb) return fromIdb;
  try {
    const raw = window.localStorage.getItem(LS_OUTBOX_KEY);
    return raw ? (JSON.parse(raw) as OutboxRecord[]) : [];
  } catch {
    return [];
  }
}

export async function saveOutbox(ops: OutboxRecord[]): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if (ops.length === 0) window.localStorage.removeItem(LS_OUTBOX_KEY);
    else window.localStorage.setItem(LS_OUTBOX_KEY, JSON.stringify(ops));
  } catch {
    // IndexedDB is primary; localStorage is a best-effort mirror
  }
  await idbPut(OUTBOX_KEY, ops);
}

export async function clearLocalData(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LS_CACHE_KEY);
    window.localStorage.removeItem(LS_OUTBOX_KEY);
  } catch {
    // ignore
  }
  await idbDelete(CACHE_KEY);
  await idbDelete(OUTBOX_KEY);
}

// Back-compat aliases (previous store imports)
export const loadPersistedState = loadCache;
export const savePersistedState = saveCache;
export const clearPersistedState = clearLocalData;
