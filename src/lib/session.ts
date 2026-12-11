/**
 * Sesi server Pilin.
 *
 * Cookie `pilin_session` berisi token acak 32 byte (httpOnly). Database hanya menyimpan HASH SHA-256
 * token (tabel app_sessions), jadi kebocoran tabel tidak membocorkan sesi aktif.
 * Server action memakai getSession() untuk mengetahui usaha pemanggil — BUKAN dari parameter browser.
 *
 * Modul ini sengaja bukan 'use server' (mengekspor fungsi biasa, tidak menjadi endpoint publik).
 */
import { cookies } from 'next/headers';
import { createHash, randomBytes } from 'crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { isUuid } from '@/domains/sync/mirrorShared';
import { claimEmployeeSlot, cleanDeviceId, type SessionLockStore } from '@/domains/people/sessionLockCore';

export const SESSION_COOKIE = 'pilin_session';
export const DEVICE_COOKIE = 'pilin_device';
// Login tetap aktif sampai pengguna menekan Keluar (atau owner mengeluarkan). Batas 1 tahun hanya pengaman.
const SESSION_TTL_DAYS = 365;

export interface AppSession {
  id: string;
  businessId: string;
  role: string;
  subjectType: 'OWNER' | 'EMPLOYEE';
  subjectId: string | null;
  displayName: string | null;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function createSessionLockStore(): SessionLockStore {
  const db = createAdminClient();
  return {
    async revokeExpired(businessId, subjectId, now) {
      await db.from('app_sessions').update({ revoked_at: now.toISOString() })
        .eq('business_id', businessId).eq('subject_type', 'EMPLOYEE').eq('subject_id', subjectId)
        .is('revoked_at', null).lte('expires_at', now.toISOString());
    },
    async listActive(businessId, subjectId, now) {
      const { data, error } = await db.from('app_sessions').select('token_hash, device_id')
        .eq('business_id', businessId).eq('subject_type', 'EMPLOYEE').eq('subject_id', subjectId)
        .is('revoked_at', null).gt('expires_at', now.toISOString());
      if (error) throw error;
      return (data || []).map((r: any) => ({ hash: r.token_hash as string, deviceId: (r.device_id as string) ?? null }));
    },
    async revokeByHash(hash) {
      await db.from('app_sessions').update({ revoked_at: new Date().toISOString() }).eq('token_hash', hash);
    },
    async revokeAll(businessId, subjectId, now) {
      const { data } = await db.from('app_sessions').update({ revoked_at: now.toISOString() })
        .eq('business_id', businessId).eq('subject_type', 'EMPLOYEE').eq('subject_id', subjectId)
        .is('revoked_at', null).gt('expires_at', now.toISOString()).select('id');
      return (data || []).length;
    },
  };
}

/**
 * Membuat sesi dan memasang cookie. Mengembalikan false (tanpa melempar) bila usaha tidak ada di
 * database (mis. data lama/demo); pemanggil tetap boleh lanjut — hanya fitur cermin yang tidak aktif.
 */
export async function createSession(input: {
  businessId: string;
  role: string;
  subjectType: 'OWNER' | 'EMPLOYEE';
  subjectId?: string | null;
  displayName?: string | null;
  deviceId?: string | null;
}): Promise<'OK' | 'NO_DB' | 'IN_USE'> {
  if (!isUuid(input.businessId)) return 'NO_DB';
  try {
    const db = createAdminClient();
    // Kode perangkat: dari aplikasi (tersimpan di perangkat), cadangan dari cookie perangkat.
    const deviceId = cleanDeviceId(input.deviceId) ?? cleanDeviceId(cookies().get(DEVICE_COOKIE)?.value);
    // Pegawai: nomor yang sama tidak boleh aktif di dua perangkat berbeda.
    if (input.subjectType === 'EMPLOYEE' && input.subjectId) {
      const ownToken = cookies().get(SESSION_COOKIE)?.value;
      const slot = await claimEmployeeSlot(createSessionLockStore(), {
        businessId: input.businessId,
        subjectId: input.subjectId,
        ownTokenHash: ownToken && ownToken.length >= 20 ? hashToken(ownToken) : null,
        deviceId,
      });
      if (slot === 'IN_USE') return 'IN_USE';
    }
    const token = randomBytes(32).toString('base64url');
    const expires = new Date(Date.now() + SESSION_TTL_DAYS * 86400000);

    const { error } = await db.from('app_sessions').insert({
      token_hash: hashToken(token),
      business_id: input.businessId,
      role: input.role,
      subject_type: input.subjectType,
      subject_id: input.subjectId ?? null,
      display_name: input.displayName ?? null,
      device_id: deviceId,
      expires_at: expires.toISOString(),
    });
    if (error) {
      // 23505 = indeks unik "satu sesi aktif per pegawai": ada login lain yang baru saja masuk.
      if ((error as any).code === '23505') return 'IN_USE';
      console.warn('[session] gagal membuat sesi:', error.message);
      return 'NO_DB';
    }

    cookies().set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      expires,
    });
    if (deviceId) {
      cookies().set(DEVICE_COOKIE, deviceId, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        expires,
      });
    }

    // Bersihkan sesi kedaluwarsa milik usaha ini (ringan, tidak menghalangi login).
    void db
      .from('app_sessions')
      .delete()
      .eq('business_id', input.businessId)
      .lt('expires_at', new Date().toISOString())
      .then(() => undefined, () => undefined);

    return 'OK';
  } catch (err) {
    console.warn('[session] error membuat sesi:', err);
    return 'NO_DB';
  }
}

export async function getSession(): Promise<AppSession | null> {
  try {
    const token = cookies().get(SESSION_COOKIE)?.value;
    if (!token || token.length < 20) return null;

    const db = createAdminClient();
    const { data } = await db
      .from('app_sessions')
      .select('id, business_id, role, subject_type, subject_id, display_name, expires_at, revoked_at')
      .eq('token_hash', hashToken(token))
      .maybeSingle();

    if (!data) return null;
    if (data.revoked_at) return null;
    if (new Date(data.expires_at).getTime() <= Date.now()) return null;

    return {
      id: data.id,
      businessId: data.business_id,
      role: data.role,
      subjectType: data.subject_type,
      subjectId: data.subject_id,
      displayName: data.display_name,
    };
  } catch {
    return null;
  }
}

export async function destroySession(): Promise<void> {
  try {
    const token = cookies().get(SESSION_COOKIE)?.value;
    if (token) {
      const db = createAdminClient();
      await db
        .from('app_sessions')
        .update({ revoked_at: new Date().toISOString() })
        .eq('token_hash', hashToken(token));
    }
  } catch {
    // abaikan
  } finally {
    try {
      cookies().set(SESSION_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
    } catch {
      // abaikan
    }
  }
}
