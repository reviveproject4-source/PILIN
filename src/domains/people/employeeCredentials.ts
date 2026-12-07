import crypto from 'crypto';

/**
 * Aturan kredensial pegawai (BEBF R3/R4):
 *  - Login dengan nomor HP.
 *  - Kata sandi awal = 4 digit terakhir nomor HP, wajib diganti saat login pertama.
 *  - Terkunci sementara setelah beberapa kali salah.
 * Modul ini murni (tanpa akses database) supaya mudah diuji.
 */

export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_MINUTES = 10;
export const MIN_PASSWORD_LENGTH = 6;

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 32;

/** Nomor HP -> bentuk nasional tanpa awalan 0/62 (mis. 0812-8032-0505 -> 81280320505). */
export function normalizePhoneLogin(phone: string | null | undefined): string {
  const digits = (phone || '').replace(/[^0-9]/g, '');
  if (digits.startsWith('62')) return digits.slice(2);
  if (digits.startsWith('0')) return digits.slice(1);
  return digits;
}

/** Bentuk baku nomor HP yang disimpan: hanya digit, diawali 62 (mis. +62 812-8032-0505 / 0812... -> 6281280320505). */
export function canonicalPhone(phone: string | null | undefined): string {
  const national = normalizePhoneLogin(phone);
  return national ? `62${national}` : '';
}

/** Nomor HP yang layak dipakai untuk login (minimal 8 digit nasional). */
export function isValidLoginPhone(phone: string | null | undefined): boolean {
  return normalizePhoneLogin(phone).length >= 8;
}

/** Kata sandi awal = 4 digit terakhir nomor HP. */
export function defaultPasswordFromPhone(phone: string | null | undefined): string | null {
  const digits = (phone || '').replace(/[^0-9]/g, '');
  if (digits.length < 4) return null;
  return digits.slice(-4);
}

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(plain, salt, KEY_LEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPasswordHash(plain: string, stored: string | null | undefined): boolean {
  if (!stored) return false;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  try {
    const N = parseInt(parts[1], 10);
    const r = parseInt(parts[2], 10);
    const p = parseInt(parts[3], 10);
    const salt = Buffer.from(parts[4], 'hex');
    const expected = Buffer.from(parts[5], 'hex');
    const actual = crypto.scryptSync(plain, salt, expected.length, { N, r, p });
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/** Perbandingan string tetap-waktu untuk kata sandi awal. */
export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

/** Mengembalikan pesan error bila kata sandi baru tidak memenuhi syarat, atau null bila lolos. */
export function validateNewPassword(newPassword: string, phone: string | null | undefined): string | null {
  const pw = (newPassword || '').trim();
  if (pw.length < MIN_PASSWORD_LENGTH) {
    return `Kata sandi baru minimal ${MIN_PASSWORD_LENGTH} karakter.`;
  }
  if (/^(.)\1+$/.test(pw)) {
    return 'Kata sandi baru tidak boleh berupa karakter yang sama semua.';
  }
  const def = defaultPasswordFromPhone(phone);
  if (def && pw === def) {
    return 'Kata sandi baru tidak boleh sama dengan kata sandi awal (4 digit terakhir nomor HP).';
  }
  const digits = (phone || '').replace(/[^0-9]/g, '');
  if (digits && pw.replace(/[^0-9]/g, '') === digits) {
    return 'Kata sandi baru tidak boleh sama dengan nomor HP.';
  }
  return null;
}

export function isLocked(lockedUntil: string | null | undefined, now: Date): boolean {
  if (!lockedUntil) return false;
  return new Date(lockedUntil).getTime() > now.getTime();
}

/** Hitung status setelah satu kali salah. Kunci hanya diberlakukan saat mencapai batas. */
export function nextFailureState(
  previousAttempts: number,
  now: Date
): { attempts: number; lockedUntil: string | null } {
  const attempts = (previousAttempts || 0) + 1;
  if (attempts >= MAX_FAILED_ATTEMPTS) {
    return {
      attempts: 0,
      lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60 * 1000).toISOString(),
    };
  }
  return { attempts, lockedUntil: null };
}
