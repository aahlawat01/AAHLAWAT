const DB_NAME = 'mudline_maps_db';
const DB_VERSION = 1;
const STORE_NAME = 'maps';
const ACTIVE_KEY = 'active_custom_map';
const MODE_KEY = 'mudline_active_map_mode';

export interface StoredMapRecord {
  name: string;
  buffer: ArrayBuffer;
  savedAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveCustomMapPermanently(file: File): Promise<StoredMapRecord> {
  const buffer = await file.arrayBuffer();
  const record: StoredMapRecord = {
    name: file.name,
    buffer,
    savedAt: Date.now(),
  };
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record, ACTIVE_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  try {
    localStorage.setItem(MODE_KEY, 'custom');
  } catch {
    // ignore storage errors
  }
  return record;
}

export async function loadSavedCustomMap(): Promise<StoredMapRecord | null> {
  try {
    const db = await openDb();
    const record = await new Promise<StoredMapRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(ACTIVE_KEY);
      req.onsuccess = () => resolve(req.result as StoredMapRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return record ?? null;
  } catch {
    return null;
  }
}

export async function deleteSavedCustomMap(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(ACTIVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
  try {
    localStorage.setItem(MODE_KEY, 'default');
  } catch {
    // ignore
  }
}

export function setPreferredMapMode(mode: 'default' | 'custom'): void {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // ignore
  }
}

export function getPreferredMapMode(): 'default' | 'custom' {
  try {
    return localStorage.getItem(MODE_KEY) === 'custom' ? 'custom' : 'default';
  } catch {
    return 'default';
  }
}
