/**
 * Adapter penyimpanan lokal berbasis IndexedDB.
 * Jika IndexedDB tidak tersedia atau diblokir oleh browser, fallback otomatis
 * ke memori sementara sambil mengembalikan status peringatan yang jujur ke UI.
 */

import { DB_CONFIG } from '../data/gameData.js';

let dbPromise = null;
let memoryFallbackData = null;

function isIndexedDbSupported() {
  return typeof window !== 'undefined' && 'indexedDB' in window && window.indexedDB !== null;
}

function openDatabase() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (!isIndexedDbSupported()) {
      reject(new Error('IndexedDB tidak didukung oleh browser ini.'));
      return;
    }

    const request = window.indexedDB.open(DB_CONFIG.name, DB_CONFIG.version);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DB_CONFIG.storeName)) {
        db.createObjectStore(DB_CONFIG.storeName);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Gagal membuka IndexedDB.'));
    request.onblocked = () => reject(new Error('IndexedDB sedang diblokir oleh tab lain.'));
  });

  return dbPromise;
}

/**
 * Membaca save state utama dari IndexedDB.
 */
export async function loadGameState() {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_CONFIG.storeName, 'readonly');
      const store = tx.objectStore(DB_CONFIG.storeName);
      const req = store.get(DB_CONFIG.primaryKey);

      req.onsuccess = () => resolve({
        ok: true,
        data: req.result || null,
        storageMode: 'indexeddb',
        error: null,
      });
      req.onerror = () => reject(req.error || new Error('Gagal membaca save state.'));
    });
  } catch (err) {
    return {
      ok: false,
      data: memoryFallbackData,
      storageMode: 'memory-fallback',
      error: err instanceof Error ? err.message : 'Gagal mengakses penyimpanan lokal.',
    };
  }
}

/**
 * Menyimpan save state utama ke IndexedDB secara atomik dalam satu transaksi.
 */
export async function saveGameState(state) {
  const payload = JSON.parse(JSON.stringify(state));
  memoryFallbackData = payload;

  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_CONFIG.storeName, 'readwrite');
      const store = tx.objectStore(DB_CONFIG.storeName);
      store.put(payload, DB_CONFIG.primaryKey);

      tx.oncomplete = () => resolve({
        ok: true,
        savedAt: Date.now(),
        storageMode: 'indexeddb',
        error: null,
      });
      tx.onerror = () => reject(tx.error || new Error('Gagal menyimpan save state.'));
      tx.onabort = () => reject(tx.error || new Error('Transaksi penyimpanan dibatalkan.'));
    });
  } catch (err) {
    return {
      ok: false,
      savedAt: null,
      storageMode: 'memory-fallback',
      error: err instanceof Error ? err.message : 'Gagal menyimpan ke IndexedDB.',
    };
  }
}

/**
 * Menghapus seluruh data save lokal (dipakai saat tombol Reset Data Lokal dikonfirmasi).
 */
export async function clearGameState() {
  memoryFallbackData = null;

  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_CONFIG.storeName, 'readwrite');
      const store = tx.objectStore(DB_CONFIG.storeName);
      store.delete(DB_CONFIG.primaryKey);

      tx.oncomplete = () => resolve({ ok: true, error: null });
      tx.onerror = () => reject(tx.error || new Error('Gagal menghapus save state.'));
    });
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal menghapus data lokal.',
    };
  }
}
