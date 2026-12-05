import { VehicleCustomization } from './types';

export interface SavedCustomMapRecord {
  name: string;
  format: 'glb' | 'fbx';
  scale: number;
  buffer: ArrayBuffer;
  savedAt: number;
}

export interface SavedCustomCarRecord {
  name: string;
  format: 'glb' | 'fbx';
  buffer: ArrayBuffer;
  savedAt: number;
}

const DB_NAME = 'streetlife_custom_maps_db';
const DB_VERSION = 1;
const STORE_NAME = 'maps';
const ACTIVE_KEY = 'active';
const ACTIVE_CAR_KEY = 'active_car';
const ACTIVE_CAR_CUSTOM_KEY = 'active_car_custom';

function openMapDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveCustomMapBinary(
  record: SavedCustomMapRecord,
): Promise<void> {
  const db = await openMapDatabase();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record, ACTIVE_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function loadSavedCustomMapBinary(): Promise<SavedCustomMapRecord | null> {
  const db = await openMapDatabase();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(ACTIVE_KEY);
      req.onsuccess = () => {
        const res = req.result as SavedCustomMapRecord | undefined;
        db.close();
        if (
          res &&
          typeof res.name === 'string' &&
          (res.format === 'glb' || res.format === 'fbx') &&
          res.buffer instanceof ArrayBuffer
        ) {
          resolve(res);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function updateSavedCustomMapScale(scale: number): Promise<void> {
  const db = await openMapDatabase();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(ACTIVE_KEY);
      req.onsuccess = () => {
        const existing = req.result as SavedCustomMapRecord | undefined;
        if (existing) {
          store.put({ ...existing, scale }, ACTIVE_KEY);
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function clearSavedCustomMap(): Promise<void> {
  const db = await openMapDatabase();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(ACTIVE_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function saveCustomCarBinary(
  record: SavedCustomCarRecord,
): Promise<void> {
  const db = await openMapDatabase();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record, ACTIVE_CAR_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function loadSavedCustomCarBinary(): Promise<SavedCustomCarRecord | null> {
  const db = await openMapDatabase();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(ACTIVE_CAR_KEY);
      req.onsuccess = () => {
        const res = req.result as SavedCustomCarRecord | undefined;
        db.close();
        if (
          res &&
          typeof res.name === 'string' &&
          (res.format === 'glb' || res.format === 'fbx') &&
          res.buffer instanceof ArrayBuffer
        ) {
          resolve(res);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function clearSavedCustomCar(): Promise<void> {
  const db = await openMapDatabase();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(ACTIVE_CAR_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function saveCarCustomizationState(
  custom: VehicleCustomization,
): Promise<void> {
  const db = await openMapDatabase();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(custom, ACTIVE_CAR_CUSTOM_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function loadSavedCarCustomization(): Promise<VehicleCustomization | null> {
  const db = await openMapDatabase();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(ACTIVE_CAR_CUSTOM_KEY);
      req.onsuccess = () => {
        const res = req.result as VehicleCustomization | undefined;
        db.close();
        if (res && typeof res.modelId === 'string' && typeof res.colorHex === 'string') {
          resolve(res);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

