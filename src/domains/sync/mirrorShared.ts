/**
 * Cermin data per usaha: konstanta dan fungsi murni yang dipakai server DAN browser.
 *
 * Koleksi = prefix kunci localStorage tanpa akhiran "_<businessId>".
 * Hanya kunci yang berakhiran PERSIS businessId sesi yang dicerminkan; kunci umum seperti
 * "..._master", "..._default", "..._global_backup" atau milik usaha lain TIDAK pernah dicerminkan.
 */

export const MIRROR_COLLECTIONS = [
  'pilin_kasir_customers',
  'pilin_transactions',
  'pilin_regular_trx',
  'pilin_master_catalog',
  'pilin_kasir_recent_trx',
  'pilin_deposit_topups',
  'pilin_business_profile',
  'pilin_employees', // memuat gaji/insentif yang belum punya kolom di database
  'pilin_expenses',
  'pilin_spk_config', // tahap SPK & template WA notif selesai (diisi owner)
  'pilin_spk_progress', // tahap pengerjaan & tanda sudah dikabari per nota (terpisah dari nota)
] as const;

export type MirrorCollection = (typeof MIRROR_COLLECTIONS)[number];

/** Diumumkan DataMirror setelah data dari cloud masuk ke perangkat (tanpa memuat ulang halaman). detail.collections = koleksi yang berubah. */
export const MIRROR_UPDATED_EVENT = 'pilin:mirror-updated';

/** Batas ukuran satu koleksi (byte). Batas body Vercel 4,5 MB. */
export const MAX_MIRROR_BYTES = 3_500_000;

/** Berapa versi lama yang disimpan di riwayat per koleksi. */
export const MIRROR_HISTORY_KEEP = 10;

export function isMirrorCollection(value: string): value is MirrorCollection {
  return (MIRROR_COLLECTIONS as readonly string[]).includes(value);
}

export function localKeyFor(collection: string, businessId: string): string {
  return `${collection}_${businessId}`;
}

/** Mengembalikan nama koleksi bila `key` adalah kunci cermin untuk `businessId`, selain itu null. */
export function collectionFromKey(key: string | null | undefined, businessId: string): MirrorCollection | null {
  if (!key || !businessId) return null;
  for (const c of MIRROR_COLLECTIONS) {
    if (key === localKeyFor(c, businessId)) return c;
  }
  return null;
}

/** true bila isi JSON dianggap "kosong" (null, "", [], {}). Teks yang bukan JSON dianggap tidak kosong. */
export function isEmptyPayloadJson(json: string | null | undefined): boolean {
  if (json === null || json === undefined) return true;
  const t = json.trim();
  if (t === '' || t === 'null' || t === '[]' || t === '{}') return true;
  try {
    const v = JSON.parse(t);
    if (v === null) return true;
    if (Array.isArray(v)) return v.length === 0;
    if (typeof v === 'object') return Object.keys(v).length === 0;
    return false;
  } catch {
    return false;
  }
}

/** Bentuk kanonik JSON (kunci objek diurutkan) agar dua JSON yang setara dapat dibandingkan. */
export function canonicalJson(json: string | null | undefined): string {
  if (json === null || json === undefined) return '';
  const sortDeep = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sortDeep);
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      return Object.keys(o)
        .sort()
        .reduce<Record<string, unknown>>((acc, k) => {
          acc[k] = sortDeep(o[k]);
          return acc;
        }, {});
    }
    return v;
  };
  try {
    return JSON.stringify(sortDeep(JSON.parse(json)));
  } catch {
    return json;
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(v: unknown): v is string {
  return typeof v === 'string' && UUID_RE.test(v.trim());
}

const ID_FIELDS = ['id', 'nota_id', 'phone', 'code'] as const;
const TIME_FIELDS = ['updated_at', 'updatedAt', 'last_updated', 'lastUpdated', 'settled_at', 'cancelled_at', 'picked_up_at', 'completed_at'] as const;

function itemKey(item: unknown): string {
  if (item && typeof item === 'object' && !Array.isArray(item)) {
    for (const f of ID_FIELDS) {
      const v = (item as any)[f];
      if (typeof v === 'string' && v.trim()) return `${f}:${v.trim()}`;
      if (typeof v === 'number') return `${f}:${v}`;
    }
  }
  return `raw:${canonicalJson(JSON.stringify(item))}`;
}

function itemTime(item: unknown): number {
  if (!item || typeof item !== 'object') return 0;
  // Waktu perubahan terakhir = jam paling akhir di antara penanda waktu (ubah, lunas, batal, ambil).
  let max = 0;
  for (const f of TIME_FIELDS) {
    const t = Date.parse((item as any)[f]);
    if (Number.isFinite(t) && t > max) max = t;
  }
  return max;
}

/**
 * Gabungkan data perangkat ke data cloud, dengan CLOUD sebagai patokan (tanpa bertanya ke pengguna).
 * - Daftar (nota, pelanggan, katalog, dst): semua isi cloud dipakai; item yang HANYA ada di perangkat
 *   (mis. nota baru yang belum sempat terkirim) ditambahkan, jadi tidak ada yang hilang.
 *   Untuk item yang sama, versi cloud dipakai kecuali versi perangkat jelas lebih baru (jam ubahnya).
 * - Data tunggal (mis. profil usaha): versi cloud dipakai.
 * Mengembalikan JSON hasil dan apakah hasil berbeda dari cloud (perlu dikirim balik ke cloud).
 */
export function mergeCloudFirst(serverJson: string, localJson: string | null | undefined): { json: string; changed: boolean } {
  let server: unknown;
  let local: unknown;
  try { server = JSON.parse(serverJson); } catch { return { json: serverJson, changed: false }; }
  try { local = localJson == null ? null : JSON.parse(localJson); } catch { local = null; }
  if (!Array.isArray(server) || !Array.isArray(local)) return { json: serverJson, changed: false };

  const localByKey = new Map<string, unknown>();
  for (const it of local) localByKey.set(itemKey(it), it);
  const seen = new Set<string>();
  const merged: unknown[] = [];
  let changed = false;
  for (const it of server) {
    const k = itemKey(it);
    seen.add(k);
    const mine = localByKey.get(k);
    if (mine !== undefined && itemTime(mine) > itemTime(it)) { merged.push(mine); changed = true; }
    else merged.push(it);
  }
  const extra: unknown[] = [];
  for (const it of local) {
    const k = itemKey(it);
    if (!seen.has(k)) { extra.push(it); seen.add(k); }
  }
  if (extra.length > 0) changed = true;
  // Item baru dari perangkat ditaruh di depan (daftar nota terbaru di atas).
  return { json: JSON.stringify([...extra, ...merged]), changed };
}
