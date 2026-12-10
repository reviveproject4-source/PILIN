/**
 * Aturan "satu nomor, satu perangkat" untuk pegawai (kasir dst).
 * Logika murni dengan store yang disuntikkan agar bisa diuji tanpa database.
 * Nomor baru TIDAK bisa masuk selama ada sesi aktif di perangkat lain; hanya logout atau owner yang membebaskan.
 */
export interface SessionLockStore {
  /** Tandai sesi kedaluwarsa milik pegawai ini sebagai dicabut (supaya tidak menghalangi). */
  revokeExpired(businessId: string, subjectId: string, now: Date): Promise<void>;
  /** Hash token semua sesi aktif (belum dicabut, belum kedaluwarsa) milik pegawai ini di usaha ini. */
  listActiveHashes(businessId: string, subjectId: string, now: Date): Promise<string[]>;
  revokeByHash(hash: string): Promise<void>;
  /** Cabut semua sesi aktif pegawai ini di usaha ini. */
  revokeAll(businessId: string, subjectId: string, now: Date): Promise<number>;
}

export const SESSION_IN_USE_MESSAGE =
  'Nomor ini sedang digunakan atau sudah login di perangkat lain. Keluar (logout) dulu dari perangkat tersebut, atau minta owner membebaskan nomor Anda.';

/**
 * 'FREE'  : boleh membuat sesi baru (sesi lama di perangkat yang SAMA, bila ada, dicabut).
 * 'IN_USE': ada sesi aktif di perangkat lain.
 */
export async function claimEmployeeSlot(
  store: SessionLockStore,
  input: { businessId: string; subjectId: string; ownTokenHash?: string | null; now?: Date }
): Promise<'FREE' | 'IN_USE'> {
  const now = input.now ?? new Date();
  await store.revokeExpired(input.businessId, input.subjectId, now);
  const active = await store.listActiveHashes(input.businessId, input.subjectId, now);
  const others = active.filter(h => h !== input.ownTokenHash);
  if (others.length > 0) return 'IN_USE';
  for (const h of active) await store.revokeByHash(h);
  return 'FREE';
}

/** Owner membebaskan nomor pegawai. Mengembalikan jumlah sesi yang dicabut. */
export async function releaseEmployeeSlot(
  store: SessionLockStore,
  input: { businessId: string; subjectId: string; now?: Date }
): Promise<number> {
  return store.revokeAll(input.businessId, input.subjectId, input.now ?? new Date());
}
