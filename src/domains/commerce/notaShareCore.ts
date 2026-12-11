/** Inti link nota: store disuntikkan agar bisa diuji tanpa database. Usaha SELALU dari sesi server. */
import {
  NotaShareInput,
  NotaShareSnapshot,
  buildSnapshot,
  expiryFrom,
  generateShareToken,
  isEligibleForNotaLink,
  isExpired,
  isValidShareToken,
  parsePhotoDataUrl,
  shareUrl,
} from './notaShare';

export interface ShareRow {
  token: string;
  business_id: string;
  nota_id: string;
  photo_path: string | null;
  snapshot: NotaShareSnapshot;
  expires_at: string;
}

export interface NotaShareStore {
  getByNota(businessId: string, notaId: string): Promise<ShareRow | null>;
  getByToken(token: string): Promise<ShareRow | null>;
  upsert(row: ShareRow): Promise<void>;
  updateSnapshot(token: string, snapshot: NotaShareSnapshot): Promise<void>;
  uploadPhoto(path: string, bytes: Buffer): Promise<void>;
  signedPhotoUrl(path: string, seconds: number): Promise<string | null>;
  listExpired(now: Date, limit: number): Promise<ShareRow[]>;
  deleteExpired(tokens: string[], photoPaths: string[]): Promise<void>;
}

export type CreateShareResult =
  | { ok: true; url: string; token: string }
  | { ok: false; reason: 'NO_PHOTO' | 'BAD_FORMAT' | 'EMPTY' | 'TOO_LARGE' | 'NOT_JPEG' | 'BAD_NOTA' | 'NOT_ELIGIBLE' };

export async function createOrUpdateShare(
  store: NotaShareStore,
  input: { businessId: string; businessName: string; nota: NotaShareInput; photoDataUrl: unknown; now?: Date }
): Promise<CreateShareResult> {
  const now = input.now ?? new Date();
  if (!input.nota || typeof input.nota.id !== 'string' || !input.nota.id.trim()) return { ok: false, reason: 'BAD_NOTA' };
  if (!isEligibleForNotaLink(input.nota)) return { ok: false, reason: 'NOT_ELIGIBLE' };
  // Foto tidak wajib: link tetap dibuat agar konsumen bisa melihat rincian & proses SPK.
  // Foto yang rusak/terlalu besar diabaikan (link dibuat tanpa foto), bukan menggagalkan link.
  const photo = parsePhotoDataUrl(input.photoDataUrl);

  const existing = await store.getByNota(input.businessId, input.nota.id);
  const token = existing?.token ?? generateShareToken();
  let photoPath: string | null = existing?.photo_path ?? null;
  if (photo.ok) {
    photoPath = `${input.businessId}/${token}.jpg`;
    await store.uploadPhoto(photoPath, photo.bytes);
  }
  await store.upsert({
    token,
    business_id: input.businessId,
    nota_id: input.nota.id,
    photo_path: photoPath,
    snapshot: buildSnapshot(input.businessName, input.nota),
    expires_at: expiryFrom(now).toISOString(),
  });

  // Bersih-bersih: hapus link yang sudah berakhir beserta fotonya (maks. 50 per panggilan).
  try {
    const old = await store.listExpired(now, 50);
    if (old.length > 0) {
      await store.deleteExpired(old.map(r => r.token), old.map(r => r.photo_path).filter((p): p is string => !!p));
    }
  } catch {
    // pembersihan tidak boleh menggagalkan pembuatan link
  }
  return { ok: true, url: shareUrl(token), token };
}

/** Perbarui status di halaman (mis. setelah pelunasan atau pembatalan). Tidak membuat link baru. */
export async function refreshShareState(
  store: NotaShareStore,
  input: { businessId: string; businessName: string; nota: NotaShareInput }
): Promise<{ updated: boolean }> {
  const row = await store.getByNota(input.businessId, input.nota.id);
  if (!row) return { updated: false };
  await store.updateSnapshot(row.token, buildSnapshot(input.businessName, input.nota));
  return { updated: true };
}

export type ReadShareResult =
  | { status: 'OK'; snapshot: NotaShareSnapshot; photoUrl: string | null; expiresAt: string; businessId: string; notaId: string }
  | { status: 'EXPIRED' }
  | { status: 'NOT_FOUND' };

/** Dipakai halaman publik. Kode salah/ngawur dan kedaluwarsa tidak membocorkan apa pun. */
export async function readShare(store: NotaShareStore, token: unknown, now: Date = new Date()): Promise<ReadShareResult> {
  if (!isValidShareToken(token)) return { status: 'NOT_FOUND' };
  const row = await store.getByToken(token);
  if (!row) return { status: 'NOT_FOUND' };
  if (isExpired(row.expires_at, now)) return { status: 'EXPIRED' };
  const photoUrl = row.photo_path ? await store.signedPhotoUrl(row.photo_path, 3600) : null;
  return { status: 'OK', snapshot: row.snapshot, photoUrl, expiresAt: row.expires_at, businessId: row.business_id, notaId: row.nota_id };
}


/** Pembersihan harian: hapus SEMUA link yang sudah lewat masa berlaku beserta fotonya. Mengembalikan jumlah yang dihapus. */
export async function cleanupExpiredShares(store: NotaShareStore, now: Date = new Date(), maxRounds = 40): Promise<number> {
  let total = 0;
  for (let i = 0; i < maxRounds; i++) {
    const old = await store.listExpired(now, 50);
    if (old.length === 0) break;
    await store.deleteExpired(old.map(r => r.token), old.map(r => r.photo_path).filter((p): p is string => !!p));
    total += old.length;
    if (old.length < 50) break;
  }
  return total;
}
