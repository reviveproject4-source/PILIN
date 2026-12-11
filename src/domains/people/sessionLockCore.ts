/**
 * Aturan "satu nomor, satu perangkat" untuk pegawai (kasir dst).
 * Logika murni dengan store yang disuntikkan agar bisa diuji tanpa database.
 * Nomor baru TIDAK bisa masuk selama ada sesi aktif di perangkat lain; hanya logout atau owner yang membebaskan.
 */
export interface SessionLockStore {
  /** Tandai sesi kedaluwarsa milik pegawai ini sebagai dicabut (supaya tidak menghalangi). */
  revokeExpired(businessId: string, subjectId: string, now: Date): Promise<void>;
  /** Semua sesi aktif (belum dicabut, belum kedaluwarsa) milik pegawai ini di usaha ini. */
  listActive(businessId: string, subjectId: string, now: Date): Promise<{ hash: string; deviceId: string | null }[]>;
  revokeByHash(hash: string): Promise<void>;
  /** Cabut semua sesi aktif pegawai ini di usaha ini. */
  revokeAll(businessId: string, subjectId: string, now: Date): Promise<number>;
}

export const SESSION_IN_USE_MESSAGE =
  'Nomor ini sedang digunakan atau sudah login di perangkat lain. Keluar (logout) dulu dari perangkat tersebut, atau minta owner membebaskan nomor Anda.';

export const DEVICE_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;
export function cleanDeviceId(v: unknown): string | null {
  return typeof v === 'string' && DEVICE_ID_RE.test(v) ? v : null;
}

/**
 * Aturan: nomor yang SAMA di perangkat BERBEDA ditolak. Login ulang di perangkat yang SAMA selalu boleh.
 * - Sesi milik perangkat ini (kode perangkat sama, atau token cookie sama) dicabut lalu diganti.
 * - Sesi lama tanpa kode perangkat (dibuat sebelum aturan ini) tidak bisa dikenali, jadi tidak boleh menghalangi.
 * - Hanya sesi aktif dengan kode perangkat LAIN yang membuat login ditolak.
 */
export async function claimEmployeeSlot(
  store: SessionLockStore,
  input: { businessId: string; subjectId: string; ownTokenHash?: string | null; deviceId?: string | null; now?: Date }
): Promise<'FREE' | 'IN_USE'> {
  const now = input.now ?? new Date();
  const myDevice = cleanDeviceId(input.deviceId);
  await store.revokeExpired(input.businessId, input.subjectId, now);
  const active = await store.listActive(input.businessId, input.subjectId, now);
  const isMine = (r: { hash: string; deviceId: string | null }) =>
    r.hash === input.ownTokenHash || !r.deviceId || (!!myDevice && r.deviceId === myDevice);
  if (active.some(r => !isMine(r))) return 'IN_USE';
  for (const r of active) await store.revokeByHash(r.hash);
  return 'FREE';
}

/** Owner membebaskan nomor pegawai. Mengembalikan jumlah sesi yang dicabut. */
export async function releaseEmployeeSlot(
  store: SessionLockStore,
  input: { businessId: string; subjectId: string; now?: Date }
): Promise<number> {
  return store.revokeAll(input.businessId, input.subjectId, input.now ?? new Date());
}
