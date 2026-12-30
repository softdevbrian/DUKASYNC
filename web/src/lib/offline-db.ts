import type {
  Category,
  ProductWithStock,
  QueuedSaleTransaction,
  SaleTransactionRecord,
} from './types';

const DB_VERSION = 1;
const STORE_CATALOG = 'catalog_skus';
const STORE_OUTBOX = 'outbox_queue';
const STORE_RECEIPTS = 'local_receipts';

let activeOrgScope = 'anonymous';
const dbPromiseCache = new Map<string, Promise<IDBDatabase>>();

/**
 * Partitions IndexedDB strictly per tenant organization so two businesses or
 * a Demo + Real workspace sharing the same browser never leak cached SKUs or receipts.
 */
export function setActiveOfflineOrgId(orgId: string | null | undefined): void {
  const cleaned = (orgId || 'anonymous').trim() || 'anonymous';
  activeOrgScope = cleaned;
}

export function getActiveOfflineOrgId(): string {
  return activeOrgScope;
}

function getDbName(): string {
  return `dukasync_local_pos_${activeOrgScope}_v1`;
}

/**
 * Generates an RFC 9562-compliant UUIDv7 with a 48-bit millisecond timestamp prefix
 * so offline transactions sort chronologically in PostgreSQL B-tree indexes.
 */
export function generateUuidV7(): string {
  const timestamp = Date.now();
  const bytes = new Uint8Array(16);

  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  bytes[0] = Math.floor(timestamp / 2 ** 40) & 0xff;
  bytes[1] = Math.floor(timestamp / 2 ** 32) & 0xff;
  bytes[2] = Math.floor(timestamp / 2 ** 24) & 0xff;
  bytes[3] = Math.floor(timestamp / 2 ** 16) & 0xff;
  bytes[4] = Math.floor(timestamp / 2 ** 8) & 0xff;
  bytes[5] = timestamp & 0xff;

  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function openDukaSyncDb(): Promise<IDBDatabase> {
  const dbName = getDbName();
  const cachedPromise = dbPromiseCache.get(dbName);
  if (cachedPromise) {
    return cachedPromise;
  }

  const promise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB unavailable in SSR context'));
      return;
    }

    const request = window.indexedDB.open(dbName, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_CATALOG)) {
        db.createObjectStore(STORE_CATALOG, { keyPath: 'branch_code' });
      }
      if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
        db.createObjectStore(STORE_OUTBOX, { keyPath: 'client_tx_id' });
      }
      if (!db.objectStoreNames.contains(STORE_RECEIPTS)) {
        db.createObjectStore(STORE_RECEIPTS, { keyPath: 'client_tx_id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromiseCache.delete(dbName);
      reject(request.error ?? new Error('Failed to open IndexedDB'));
    };
  });

  dbPromiseCache.set(dbName, promise);
  return promise;
}

export interface LocalCatalogSnapshot {
  branch_code: string;
  categories: Category[];
  products: ProductWithStock[];
  hydrated_at: string;
}

export async function cacheCatalogLocally(
  branchCode: string,
  categories: Category[],
  products: ProductWithStock[]
): Promise<void> {
  const db = await openDukaSyncDb();
  const payload: LocalCatalogSnapshot = {
    branch_code: branchCode,
    categories,
    products,
    hydrated_at: new Date().toISOString(),
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CATALOG, 'readwrite');
    tx.objectStore(STORE_CATALOG).put(payload);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getLocalCatalog(branchCode: string): Promise<LocalCatalogSnapshot | null> {
  try {
    const db = await openDukaSyncDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CATALOG, 'readonly');
      const req = tx.objectStore(STORE_CATALOG).get(branchCode);
      req.onsuccess = () => resolve((req.result as LocalCatalogSnapshot | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function decrementLocalSkuStock(
  branchCode: string,
  items: { sku: string; quantity: number }[]
): Promise<ProductWithStock[]> {
  const snapshot = await getLocalCatalog(branchCode);
  if (!snapshot) return [];

  const qtyBySku = new Map(items.map((item) => [item.sku, item.quantity]));
  const updatedProducts = snapshot.products.map((product) => {
    const delta = qtyBySku.get(product.sku);
    if (!delta) return product;
    const nextQty = product.quantity_on_hand - delta;
    let nextStatus = product.stock_status;
    if (nextQty < 0) nextStatus = 'NEGATIVE_CONFLICT';
    else if (nextQty === 0) nextStatus = 'OUT_OF_STOCK';
    else if (nextQty <= product.reorder_threshold) nextStatus = 'LOW_STOCK';
    else nextStatus = 'HEALTHY';

    return {
      ...product,
      quantity_on_hand: nextQty,
      stock_status: nextStatus,
    };
  });

  await cacheCatalogLocally(branchCode, snapshot.categories, updatedProducts);
  return updatedProducts;
}

export async function enqueueOfflineSale(sale: QueuedSaleTransaction): Promise<void> {
  const db = await openDukaSyncDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_OUTBOX, 'readwrite');
    tx.objectStore(STORE_OUTBOX).put(sale);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getPendingOutboxQueue(branchCode?: string): Promise<QueuedSaleTransaction[]> {
  try {
    const db = await openDukaSyncDb();
    const all: QueuedSaleTransaction[] = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_OUTBOX, 'readonly');
      const req = tx.objectStore(STORE_OUTBOX).getAll();
      req.onsuccess = () => resolve((req.result as QueuedSaleTransaction[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    const filtered = branchCode ? all.filter((s) => s.branch_code === branchCode) : all;
    return filtered.sort((a, b) => a.client_created_at.localeCompare(b.client_created_at));
  } catch {
    return [];
  }
}

export async function removeSyncedFromOutbox(clientTxIds: string[]): Promise<void> {
  if (clientTxIds.length === 0) return;
  const db = await openDukaSyncDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_OUTBOX, 'readwrite');
    const store = tx.objectStore(STORE_OUTBOX);
    for (const id of clientTxIds) {
      store.delete(id);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveLocalReceipt(receipt: SaleTransactionRecord): Promise<void> {
  const db = await openDukaSyncDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_RECEIPTS, 'readwrite');
    tx.objectStore(STORE_RECEIPTS).put(receipt);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getLocalReceipts(branchCode?: string): Promise<SaleTransactionRecord[]> {
  try {
    const db = await openDukaSyncDb();
    const all: SaleTransactionRecord[] = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_RECEIPTS, 'readonly');
      const req = tx.objectStore(STORE_RECEIPTS).getAll();
      req.onsuccess = () => resolve((req.result as SaleTransactionRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    const filtered = branchCode ? all.filter((r) => r.branch_code === branchCode) : all;
    return filtered.sort((a, b) => b.client_created_at.localeCompare(a.client_created_at));
  } catch {
    return [];
  }
}

export async function clearLocalReceipts(): Promise<void> {
  const db = await openDukaSyncDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_OUTBOX, STORE_RECEIPTS], 'readwrite');
    tx.objectStore(STORE_OUTBOX).clear();
    tx.objectStore(STORE_RECEIPTS).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOutboxTelemetry(
  branchCode?: string
): Promise<{ count: number; bytes: number }> {
  const queue = await getPendingOutboxQueue(branchCode);
  const bytes = new Blob([JSON.stringify(queue)]).size;
  return { count: queue.length, bytes };
}
