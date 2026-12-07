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

export const SESSION_COOKIE = 'pilin_session';
const SESSION_TTL_DAYS = 14;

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
}): Promise<boolean> {
  if (!isUuid(input.businessId)) return false;
  try {
    const db = createAdminClient();
    const token = randomBytes(32).toString('base64url');
    const expires = new Date(Date.now() + SESSION_TTL_DAYS * 86400000);

    const { error } = await db.from('app_sessions').insert({
      token_hash: hashToken(token),
      business_id: input.businessId,
      role: input.role,
      subject_type: input.subjectType,
      subject_id: input.subjectId ?? null,
      display_name: input.displayName ?? null,
      expires_at: expires.toISOString(),
    });
    if (error) {
      console.warn('[session] gagal membuat sesi:', error.message);
      return false;
    }

    cookies().set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      expires,
    });

    // Bersihkan sesi kedaluwarsa milik usaha ini (ringan, tidak menghalangi login).
    void db
      .from('app_sessions')
      .delete()
      .eq('business_id', input.businessId)
      .lt('expires_at', new Date().toISOString())
      .then(() => undefined, () => undefined);

    return true;
  } catch (err) {
    console.warn('[session] error membuat sesi:', err);
    return false;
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
