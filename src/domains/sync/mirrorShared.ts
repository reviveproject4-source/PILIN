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
] as const;

export type MirrorCollection = (typeof MIRROR_COLLECTIONS)[number];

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
