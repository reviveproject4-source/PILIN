/**
 * Logika cermin data per usaha, TANPA ketergantungan database (store disuntikkan) sehingga dapat diuji.
 *
 * Aturan:
 *  1. Usaha SELALU berasal dari sesi server (parameter businessId), tidak pernah dari browser.
 *  2. Satu baris per (usaha, koleksi) dengan nomor revisi. Tulis harus membawa baseRev yang sama dengan
 *     revisi server; bila berbeda -> CONFLICT (tidak menimpa diam-diam).
 *  3. Menimpa data berisi dengan data KOSONG ditolak (melindungi dari browser kosong/cache terhapus).
 *  4. Versi sebelumnya diarsipkan sebelum ditimpa (MIRROR_HISTORY_KEEP versi terakhir).
 */
import {
  MAX_MIRROR_BYTES,
  MIRROR_HISTORY_KEEP,
  isEmptyPayloadJson,
  isMirrorCollection,
} from './mirrorShared';

export interface MirrorStoredRow {
  rev: number;
  payloadJson: string;
  updatedAt: string;
}

export interface MirrorStore {
  get(businessId: string, collection: string): Promise<MirrorStoredRow | null>;
  /** false bila baris sudah ada (balapan). */
  insert(businessId: string, collection: string, payloadJson: string, byteSize: number, actor?: string): Promise<boolean>;
  /** Update hanya bila revisi server masih = expectedRev. false bila tidak ada baris yang berubah. */
  updateIfRev(
    businessId: string,
    collection: string,
    expectedRev: number,
    payloadJson: string,
    byteSize: number,
    actor?: string
  ): Promise<boolean>;
  archive(businessId: string, collection: string, rev: number, payloadJson: string, byteSize: number): Promise<void>;
  prune(businessId: string, collection: string, keep: number): Promise<void>;
  listAll(businessId: string): Promise<Array<{ collection: string } & MirrorStoredRow>>;
}

export type MirrorPushResult =
  | { ok: true; rev: number }
  | {
      ok: false;
      reason: 'INVALID_COLLECTION' | 'TOO_LARGE' | 'INVALID_JSON' | 'EMPTY_OVERWRITE_BLOCKED' | 'CONFLICT';
      serverRev?: number;
    };

function byteLength(s: string): number {
  return new TextEncoder().encode(s).length;
}

export async function mirrorPush(
  store: MirrorStore,
  input: {
    businessId: string;
    collection: string;
    payloadJson: string;
    baseRev: number;
    overwrite?: boolean;
    actor?: string;
  }
): Promise<MirrorPushResult> {
  const { businessId, collection, payloadJson, baseRev, overwrite, actor } = input;

  if (!isMirrorCollection(collection)) return { ok: false, reason: 'INVALID_COLLECTION' };

  const size = byteLength(payloadJson);
  if (size > MAX_MIRROR_BYTES) return { ok: false, reason: 'TOO_LARGE' };

  try {
    const parsed = JSON.parse(payloadJson);
    if (parsed === null || typeof parsed !== 'object') return { ok: false, reason: 'INVALID_JSON' };
  } catch {
    return { ok: false, reason: 'INVALID_JSON' };
  }

  const existing = await store.get(businessId, collection);

  if (!existing) {
    // Tidak ada gunanya menyimpan data kosong sebagai revisi pertama.
    if (isEmptyPayloadJson(payloadJson)) return { ok: true, rev: 0 };
    const created = await store.insert(businessId, collection, payloadJson, size, actor);
    if (!created) {
      const now = await store.get(businessId, collection);
      return { ok: false, reason: 'CONFLICT', serverRev: now?.rev };
    }
    return { ok: true, rev: 1 };
  }

  if (!overwrite && baseRev !== existing.rev) {
    return { ok: false, reason: 'CONFLICT', serverRev: existing.rev };
  }

  if (isEmptyPayloadJson(payloadJson) && !isEmptyPayloadJson(existing.payloadJson)) {
    return { ok: false, reason: 'EMPTY_OVERWRITE_BLOCKED', serverRev: existing.rev };
  }

  await store.archive(businessId, collection, existing.rev, existing.payloadJson, byteLength(existing.payloadJson));
  const updated = await store.updateIfRev(businessId, collection, existing.rev, payloadJson, size, actor);
  if (!updated) {
    const now = await store.get(businessId, collection);
    return { ok: false, reason: 'CONFLICT', serverRev: now?.rev };
  }
  await store.prune(businessId, collection, MIRROR_HISTORY_KEEP);
  return { ok: true, rev: existing.rev + 1 };
}

export async function mirrorPullAll(store: MirrorStore, businessId: string) {
  const rows = await store.listAll(businessId);
  return rows
    .filter(r => isMirrorCollection(r.collection))
    .map(r => ({ collection: r.collection, payloadJson: r.payloadJson, rev: r.rev, updatedAt: r.updatedAt }));
}
