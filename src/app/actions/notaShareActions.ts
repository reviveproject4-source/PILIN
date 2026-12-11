'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { getSession } from '@/lib/session';
import { createSupabaseShareStore } from '@/lib/notaShareStore';
import { createOrUpdateShare, refreshShareState, type CreateShareResult } from '@/domains/commerce/notaShareCore';
import type { NotaShareInput } from '@/domains/commerce/notaShare';

async function businessNameOf(businessId: string): Promise<string> {
  const db = createAdminClient();
  const { data } = await db.from('tenants').select('name').eq('id', businessId).maybeSingle();
  return (data?.name as string) || 'Usaha';
}

export type CreateNotaShareActionResult = CreateShareResult | { ok: false; reason: 'NO_SESSION' | 'SERVER_ERROR' };

/** Buat (atau perbarui) link nota + unggah foto. Usaha diambil dari SESI, bukan dari parameter. */
export async function createNotaShareAction(nota: NotaShareInput, photoDataUrl: string | null): Promise<CreateNotaShareActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, reason: 'NO_SESSION' };
  try {
    return await createOrUpdateShare(createSupabaseShareStore(), {
      businessId: session.businessId,
      businessName: await businessNameOf(session.businessId),
      nota,
      photoDataUrl,
    });
  } catch (err) {
    console.error('[notaShare] gagal membuat link:', err);
    return { ok: false, reason: 'SERVER_ERROR' };
  }
}

/** Perbarui status nota di halaman publik (lunas/batal). Diam bila nota belum punya link. */
export async function refreshNotaShareAction(nota: NotaShareInput): Promise<{ ok: boolean }> {
  const session = await getSession();
  if (!session) return { ok: false };
  try {
    await refreshShareState(createSupabaseShareStore(), {
      businessId: session.businessId,
      businessName: await businessNameOf(session.businessId),
      nota,
    });
    return { ok: true };
  } catch (err) {
    console.error('[notaShare] gagal memperbarui status:', err);
    return { ok: false };
  }
}
