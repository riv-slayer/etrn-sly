/**
 * Adapter penyimpanan lokal berbasis IndexedDB (Batch 1 — Data Integrity & Recovery).
 * Fitur:
 * - Inisialisasi openPromise sebelum fail()/open() berjalan (bebas TDZ ReferenceError).
 * - Reset dbPromise & dbInstance saat kegagalan buka, onblocked, onclose, atau onversionchange.
 * - Timeout pembukaan database agar startup tidak menggantung selamanya.
 * - Pemulihan koneksi otomatis pada kegagalan sementara (InvalidStateError / UnknownError).
 * - Validasi nilai non-finite & serialisasi aman di dalam try/catch sebelum penyimpanan.
 * - Membedakan "tidak ada record (pemain baru)" dari record korup bernilai null/falsy.
 * - Antrean serial untuk operasi tulis/hapus & guard epoch agar reset tidak tertimpa save lama.
 */

import { DB_CONFIG } from '../data/gameData.js';

const OPEN_TIMEOUT_MS = 5000;

let dbPromise = null;
let dbInstance = null;
let memoryFallbackData = null;
let hasMemoryFallback = false;
let writeChain = Promise.resolve();
let minAcceptedSaveEpoch = 0;

const connectionListeners = {
  onVersionChange: null,
  onClose: null,
};

/**
 * Mendaftarkan listener perubahan koneksi database (mis. upgrade dari tab lain atau koneksi tertutup).
 */
export function setDbConnectionListeners(listeners = {}) {
  connectionListeners.onVersionChange = typeof listeners.onVersionChange === 'function'
    ? listeners.onVersionChange
    : null;
  connectionListeners.onClose = typeof listeners.onClose === 'function'
    ? listeners.onClose
    : null;
}

function isIndexedDbSupported() {
  try {
    return (
      typeof window !== 'undefined'
      && 'indexedDB' in window
      && window.indexedDB !== null
      && window.indexedDB !== undefined
    );
  } catch {
    return false;
  }
}

function createCodedError(message, code, cause = null) {
  const finalMessage = message || (cause && cause.message) || 'Terjadi kesalahan IndexedDB.';
  const err = new Error(finalMessage);
  err.code = code;
  err.errorName = cause && cause.name ? cause.name : null;
  if (cause !== null && cause !== undefined) {
    err.cause = cause;
  }
  return err;
}

function resetConnection(targetDb = null) {
  if (targetDb && dbInstance && targetDb !== dbInstance) {
    return;
  }
  dbInstance = null;
  dbPromise = null;
}

function isRetryableConnectionError(err) {
  if (!err) return false;
  const name = err.errorName || err.name;
  return name === 'InvalidStateError' || name === 'UnknownError';
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function findInvalidValue(value, path = 'root', seen = new WeakSet()) {
  if (value === null) return null;

  const t = typeof value;
  if (t === 'number') {
    if (!Number.isFinite(value)) {
      return `Nilai non-finite (${String(value)}) pada ${path}`;
    }
    return null;
  }
  if (t === 'string' || t === 'boolean') return null;
  if (t === 'undefined') {
    return `Nilai undefined pada ${path}`;
  }
  if (t === 'bigint' || t === 'function' || t === 'symbol') {
    return `Tipe data tidak didukung (${t}) pada ${path}`;
  }

  if (seen.has(value)) {
    return `Referensi melingkar terdeteksi pada ${path}`;
  }

  if (Array.isArray(value)) {
    seen.add(value);
    for (let i = 0; i < value.length; i += 1) {
      const err = findInvalidValue(value[i], `${path}[${i}]`, seen);
      if (err) {
        seen.delete(value);
        return err;
      }
    }
    seen.delete(value);
    return null;
  }

  if (!isPlainObject(value)) {
    return `Objek non-standar tidak dapat diserialisasi pada ${path}`;
  }

  seen.add(value);
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    const err = findInvalidValue(value[key], `${path}.${key}`, seen);
    if (err) {
      seen.delete(value);
      return err;
    }
  }
  seen.delete(value);
  return null;
}

function preparePayloadForSave(state) {
  if (!isPlainObject(state)) {
    return {
      ok: false,
      payload: null,
      code: 'VALIDATION_ERROR',
      error: 'State save harus berupa objek valid.',
    };
  }

  const invalidReason = findInvalidValue(state, 'state');
  if (invalidReason) {
    return {
      ok: false,
      payload: null,
      code: 'VALIDATION_ERROR',
      error: invalidReason,
    };
  }

  try {
    const serialized = JSON.stringify(state);
    if (typeof serialized !== 'string') {
      return {
        ok: false,
        payload: null,
        code: 'SERIALIZATION_ERROR',
        error: 'Gagal mengubah state menjadi JSON.',
      };
    }
    const payload = JSON.parse(serialized);
    if (!isPlainObject(payload)) {
      return {
        ok: false,
        payload: null,
        code: 'SERIALIZATION_ERROR',
        error: 'Hasil serialisasi save bukan objek valid.',
      };
    }
    return { ok: true, payload, code: null, error: null };
  } catch (err) {
    return {
      ok: false,
      payload: null,
      code: 'SERIALIZATION_ERROR',
      error: err instanceof Error ? err.message : 'Gagal menyerialisasi state save.',
    };
  }
}

function enqueueWrite(task) {
  const next = writeChain.then(task, task);
  writeChain = next.then(() => undefined, () => undefined);
  return next;
}

function openDatabase() {
  if (dbPromise) return dbPromise;

  let settled = false;
  let timeoutId = null;
  let resolveOpen;
  let rejectOpen;

  // Inisialisasi openPromise diselesaikan lebih dulu sebelum fail() atau indexedDB.open()
  // dijalankan agar tidak memicu ReferenceError akibat Temporal Dead Zone (TDZ).
  const openPromise = new Promise((resolve, reject) => {
    resolveOpen = resolve;
    rejectOpen = reject;
  });

  dbPromise = openPromise;

  // Mencegah unhandled rejection bila promise ditolak sebelum caller memasang handler.
  openPromise.catch(() => {
    if (dbPromise === openPromise) {
      dbPromise = null;
    }
  });

  const cleanupTimer = () => {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
  };

  const fail = (message, code, cause = null) => {
    if (settled) return;
    settled = true;
    cleanupTimer();
    if (dbPromise === openPromise) {
      dbPromise = null;
    }
    rejectOpen(createCodedError(message, code, cause));
  };

  if (!isIndexedDbSupported()) {
    fail('IndexedDB tidak didukung oleh browser ini.', 'IDB_UNSUPPORTED');
    return openPromise;
  }

  let request;
  try {
    request = window.indexedDB.open(DB_CONFIG.name, DB_CONFIG.version);
  } catch (err) {
    const message = err && typeof err.message === 'string' && err.message
      ? err.message
      : 'Gagal membuka IndexedDB.';
    fail(message, 'IDB_ERROR', err);
    return openPromise;
  }

  if (!request || typeof request !== 'object') {
    fail('IndexedDB mengembalikan objek request yang tidak valid.', 'IDB_ERROR');
    return openPromise;
  }

  request.onupgradeneeded = () => {
    try {
      const db = request.result;
      if (!db.objectStoreNames.contains(DB_CONFIG.storeName)) {
        db.createObjectStore(DB_CONFIG.storeName);
      }
    } catch (upgradeErr) {
      try {
        if (request.transaction) request.transaction.abort();
      } catch {
        // Abaikan error tambahan saat membatalkan upgrade
      }
      const message = upgradeErr && typeof upgradeErr.message === 'string' && upgradeErr.message
        ? upgradeErr.message
        : 'Gagal membuat object store IndexedDB.';
      fail(message, 'IDB_UPGRADE_ERROR', upgradeErr);
    }
  };

  request.onsuccess = () => {
    cleanupTimer();
    const db = request.result;
    if (settled) {
      // Koneksi berhasil terlambat setelah timeout/onblocked: tutup agar tidak mengunci tab lain.
      try {
        db.close();
      } catch {
        // Abaikan error penutupan koneksi yatim
      }
      return;
    }
    settled = true;
    dbInstance = db;

    db.onversionchange = () => {
      try {
        db.close();
      } catch {
        // Abaikan error saat menutup koneksi karena perubahan versi
      }
      resetConnection(db);
      if (connectionListeners.onVersionChange) {
        connectionListeners.onVersionChange();
      }
    };

    db.onclose = () => {
      resetConnection(db);
      if (connectionListeners.onClose) {
        connectionListeners.onClose();
      }
    };

    db.onerror = () => {
      // Error spesifik transaksi/request ditangani oleh listener transaksi masing-masing.
    };

    resolveOpen(db);
  };

  request.onerror = () => {
    fail(
      request.error && request.error.message
        ? request.error.message
        : 'Gagal membuka IndexedDB.',
      'IDB_ERROR',
      request.error
    );
  };

  request.onblocked = () => {
    fail('IndexedDB sedang diblokir oleh tab lain.', 'IDB_BLOCKED');
  };

  timeoutId = setTimeout(() => {
    fail(
      `Waktu pembukaan IndexedDB habis (${OPEN_TIMEOUT_MS} ms).`,
      'IDB_TIMEOUT'
    );
  }, OPEN_TIMEOUT_MS);

  return openPromise;
}

async function readRecordOnce() {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      let settled = false;
      let hasResult = false;
      let recordValue = undefined;

      const fail = (message, code, cause = null) => {
        if (settled) return;
        settled = true;
        reject(createCodedError(message, code, cause));
      };

      let tx;
      try {
        tx = db.transaction(DB_CONFIG.storeName, 'readonly');
      } catch (err) {
        fail('Gagal membuat transaksi baca IndexedDB.', 'TX_ERROR', err);
        return;
      }

      tx.onabort = () => {
        fail(
          tx.error && tx.error.message
            ? tx.error.message
            : 'Transaksi baca IndexedDB dibatalkan.',
          'TX_ABORTED',
          tx.error
        );
      };

      tx.onerror = () => {
        fail(
          tx.error && tx.error.message
            ? tx.error.message
            : 'Terjadi error pada transaksi baca IndexedDB.',
          'TX_ERROR',
          tx.error
        );
      };

      tx.oncomplete = () => {
        if (settled) return;
        settled = true;
        resolve({
          ok: true,
          exists: hasResult,
          data: hasResult ? recordValue : null,
          storageMode: 'indexeddb',
          code: null,
          error: null,
        });
      };

      try {
        const store = tx.objectStore(DB_CONFIG.storeName);
        const req = store.get(DB_CONFIG.primaryKey);

        req.onsuccess = () => {
          // IndexedDB mengembalikan undefined hanya jika key belum pernah ada.
          hasResult = req.result !== undefined;
          recordValue = req.result;
        };

        req.onerror = () => {
          fail(
            req.error && req.error.message
              ? req.error.message
              : 'Gagal membaca save state dari IndexedDB.',
            'TX_ERROR',
            req.error
          );
        };
      } catch (err) {
        fail('Gagal menjalankan pembacaan object store.', 'TX_ERROR', err);
      }
    });
  } catch (err) {
    if (isRetryableConnectionError(err)) {
      resetConnection(db);
    }
    throw err;
  }
}

async function writeRecordOnce(payload) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      let settled = false;

      const fail = (message, code, cause = null) => {
        if (settled) return;
        settled = true;
        reject(createCodedError(message, code, cause));
      };

      let tx;
      try {
        tx = db.transaction(DB_CONFIG.storeName, 'readwrite');
      } catch (err) {
        fail('Gagal membuat transaksi tulis IndexedDB.', 'TX_ERROR', err);
        return;
      }

      tx.onabort = () => {
        fail(
          tx.error && tx.error.message
            ? tx.error.message
            : 'Transaksi penyimpanan dibatalkan.',
          'TX_ABORTED',
          tx.error
        );
      };

      tx.onerror = () => {
        fail(
          tx.error && tx.error.message
            ? tx.error.message
            : 'Gagal menyimpan save state.',
          'TX_ERROR',
          tx.error
        );
      };

      tx.oncomplete = () => {
        if (settled) return;
        settled = true;
        resolve({
          ok: true,
          skipped: false,
          savedAt: Date.now(),
          storageMode: 'indexeddb',
          code: null,
          error: null,
        });
      };

      try {
        const store = tx.objectStore(DB_CONFIG.storeName);
        const req = store.put(payload, DB_CONFIG.primaryKey);

        req.onerror = () => {
          fail(
            req.error && req.error.message
              ? req.error.message
              : 'Permintaan put save state gagal.',
            'TX_ERROR',
            req.error
          );
        };
      } catch (err) {
        fail('Gagal menulis payload ke IndexedDB.', 'TX_ERROR', err);
      }
    });
  } catch (err) {
    if (isRetryableConnectionError(err)) {
      resetConnection(db);
    }
    throw err;
  }
}

async function deleteRecordOnce() {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      let settled = false;

      const fail = (message, code, cause = null) => {
        if (settled) return;
        settled = true;
        reject(createCodedError(message, code, cause));
      };

      let tx;
      try {
        tx = db.transaction(DB_CONFIG.storeName, 'readwrite');
      } catch (err) {
        fail('Gagal membuat transaksi hapus IndexedDB.', 'TX_ERROR', err);
        return;
      }

      tx.onabort = () => {
        fail(
          tx.error && tx.error.message
            ? tx.error.message
            : 'Transaksi hapus save state dibatalkan.',
          'TX_ABORTED',
          tx.error
        );
      };

      tx.onerror = () => {
        fail(
          tx.error && tx.error.message
            ? tx.error.message
            : 'Gagal menghapus save state.',
          'TX_ERROR',
          tx.error
        );
      };

      tx.oncomplete = () => {
        if (settled) return;
        settled = true;
        resolve({
          ok: true,
          dbCleared: true,
          memoryCleared: false,
          storageMode: 'indexeddb',
          code: null,
          error: null,
        });
      };

      try {
        const store = tx.objectStore(DB_CONFIG.storeName);
        const req = store.delete(DB_CONFIG.primaryKey);

        req.onerror = () => {
          fail(
            req.error && req.error.message
              ? req.error.message
              : 'Permintaan delete save state gagal.',
            'TX_ERROR',
            req.error
          );
        };
      } catch (err) {
        fail('Gagal menghapus record di IndexedDB.', 'TX_ERROR', err);
      }
    });
  } catch (err) {
    if (isRetryableConnectionError(err)) {
      resetConnection(db);
    }
    throw err;
  }
}

/**
 * Membaca save state utama dari IndexedDB.
 * Mengembalikan `ok: true, exists: false` khusus jika key belum pernah tersimpan (pemain baru).
 * Mengembalikan `ok: false` bila database/transaksi gagal agar save lama tidak tertimpa.
 */
export async function loadGameState() {
  await writeChain;

  try {
    return await readRecordOnce();
  } catch (firstErr) {
    if (isRetryableConnectionError(firstErr)) {
      try {
        return await readRecordOnce();
      } catch (retryErr) {
        return {
          ok: false,
          exists: hasMemoryFallback,
          data: hasMemoryFallback ? memoryFallbackData : null,
          storageMode: retryErr.code === 'IDB_UNSUPPORTED' ? 'memory-fallback' : 'error',
          code: retryErr.code || 'IDB_ERROR',
          error: retryErr instanceof Error ? retryErr.message : 'Gagal mengakses penyimpanan lokal.',
        };
      }
    }

    return {
      ok: false,
      exists: hasMemoryFallback,
      data: hasMemoryFallback ? memoryFallbackData : null,
      storageMode: firstErr.code === 'IDB_UNSUPPORTED' ? 'memory-fallback' : 'error',
      code: firstErr.code || 'IDB_ERROR',
      error: firstErr instanceof Error ? firstErr.message : 'Gagal mengakses penyimpanan lokal.',
    };
  }
}

/**
 * Memvalidasi, mengkloning aman, lalu menyimpan save state utama secara serial dalam satu transaksi.
 * Jika `options.epoch` lebih kecil dari epoch reset terbaru, penyimpanan lama dibatalkan aman.
 */
export async function saveGameState(state, options = {}) {
  const epoch = typeof options.epoch === 'number' && Number.isFinite(options.epoch)
    ? options.epoch
    : null;

  if (epoch !== null && epoch < minAcceptedSaveEpoch) {
    return {
      ok: false,
      skipped: true,
      savedAt: null,
      storageMode: 'indexeddb',
      code: 'STALE_SAVE_EPOCH',
      error: 'Penyimpanan lama dibatalkan karena reset data telah dimulai.',
    };
  }

  const prepared = preparePayloadForSave(state);
  if (!prepared.ok) {
    return {
      ok: false,
      skipped: false,
      savedAt: null,
      storageMode: 'validation-error',
      code: prepared.code,
      error: prepared.error,
    };
  }

  return enqueueWrite(async () => {
    if (epoch !== null && epoch < minAcceptedSaveEpoch) {
      return {
        ok: false,
        skipped: true,
        savedAt: null,
        storageMode: 'indexeddb',
        code: 'STALE_SAVE_EPOCH',
        error: 'Penyimpanan lama dibatalkan karena reset data telah dimulai.',
      };
    }

    if (!isIndexedDbSupported()) {
      memoryFallbackData = prepared.payload;
      hasMemoryFallback = true;
      return {
        ok: false,
        skipped: false,
        savedAt: null,
        storageMode: 'memory-fallback',
        code: 'IDB_UNSUPPORTED',
        error: 'IndexedDB tidak didukung oleh browser ini.',
      };
    }

    try {
      const result = await writeRecordOnce(prepared.payload);
      memoryFallbackData = prepared.payload;
      hasMemoryFallback = true;
      return result;
    } catch (firstErr) {
      if (isRetryableConnectionError(firstErr) && (epoch === null || epoch >= minAcceptedSaveEpoch)) {
        try {
          const retryResult = await writeRecordOnce(prepared.payload);
          memoryFallbackData = prepared.payload;
          hasMemoryFallback = true;
          return retryResult;
        } catch (retryErr) {
          memoryFallbackData = prepared.payload;
          hasMemoryFallback = true;
          return {
            ok: false,
            skipped: false,
            savedAt: null,
            storageMode: 'memory-fallback',
            code: retryErr.code || 'IDB_ERROR',
            error: retryErr instanceof Error ? retryErr.message : 'Gagal menyimpan ke IndexedDB.',
          };
        }
      }

      memoryFallbackData = prepared.payload;
      hasMemoryFallback = true;
      return {
        ok: false,
        skipped: false,
        savedAt: null,
        storageMode: 'memory-fallback',
        code: firstErr.code || 'IDB_ERROR',
        error: firstErr instanceof Error ? firstErr.message : 'Gagal menyimpan ke IndexedDB.',
      };
    }
  });
}

/**
 * Menghapus data save lokal secara serial setelah antrean tulis sebelumnya selesai.
 * Menaikkan epoch agar save lama yang masih antre tidak dapat menimpa kembali setelah reset.
 */
export async function clearGameState(options = {}) {
  if (typeof options.nextEpoch === 'number' && Number.isFinite(options.nextEpoch)) {
    minAcceptedSaveEpoch = Math.max(minAcceptedSaveEpoch, options.nextEpoch);
  } else {
    minAcceptedSaveEpoch += 1;
  }

  return enqueueWrite(async () => {
    if (!isIndexedDbSupported()) {
      memoryFallbackData = null;
      hasMemoryFallback = false;
      return {
        ok: false,
        dbCleared: false,
        memoryCleared: true,
        storageMode: 'memory-fallback',
        code: 'IDB_UNSUPPORTED',
        error: 'IndexedDB tidak didukung oleh browser ini.',
      };
    }

    try {
      const result = await deleteRecordOnce();
      memoryFallbackData = null;
      hasMemoryFallback = false;
      return { ...result, memoryCleared: true };
    } catch (firstErr) {
      if (isRetryableConnectionError(firstErr)) {
        try {
          const retryResult = await deleteRecordOnce();
          memoryFallbackData = null;
          hasMemoryFallback = false;
          return { ...retryResult, memoryCleared: true };
        } catch (retryErr) {
          return {
            ok: false,
            dbCleared: false,
            memoryCleared: false,
            storageMode: 'error',
            code: retryErr.code || 'IDB_ERROR',
            error: retryErr instanceof Error ? retryErr.message : 'Gagal menghapus data lokal.',
          };
        }
      }

      return {
        ok: false,
        dbCleared: false,
        memoryCleared: false,
        storageMode: 'error',
        code: firstErr.code || 'IDB_ERROR',
        error: firstErr instanceof Error ? firstErr.message : 'Gagal menghapus data lokal.',
      };
    }
  });
}
