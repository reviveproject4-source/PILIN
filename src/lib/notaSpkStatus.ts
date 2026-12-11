import { createAdminClient } from '@/lib/supabase/admin';
import { publicSpkStatus, type PublicSpkStatus } from '@/domains/work/spkPublic';

/** Baca tahap SPK nota dari cloud (data usaha pemilik link saja). Gagal = tidak menampilkan SPK. */
export async function loadPublicSpkStatus(businessId: string, notaId: string): Promise<PublicSpkStatus | null> {
  try {
    const db = createAdminClient();
    const { data } = await db.from('tenant_data_mirror').select('collection, payload')
      .eq('business_id', businessId).in('collection', ['pilin_spk_config', 'pilin_spk_progress']);
    const cfg = (data || []).find((r: any) => r.collection === 'pilin_spk_config')?.payload ?? null;
    const prog = (data || []).find((r: any) => r.collection === 'pilin_spk_progress')?.payload ?? [];
    return publicSpkStatus(cfg, prog, notaId);
  } catch {
    return null;
  }
}

export interface PublicBusinessHeader { name: string; address: string; logo: string | null }

/** Kepala nota (logo, nama, alamat) dari profil usaha pemilik link. Hanya data yang memang tercetak di nota. */
export async function loadPublicBusinessHeader(businessId: string): Promise<PublicBusinessHeader | null> {
  try {
    const db = createAdminClient();
    const { data } = await db.from('tenant_data_mirror').select('payload')
      .eq('business_id', businessId).eq('collection', 'pilin_business_profile').maybeSingle();
    const p = (data as any)?.payload;
    if (!p || typeof p !== 'object') return null;
    const logo = typeof p.logo_url === 'string' && /^(data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,|https:\/\/)/i.test(p.logo_url) && p.logo_url.length < 1_500_000 ? p.logo_url : null;
    return { name: String(p.business_name || ''), address: String(p.business_address || ''), logo };
  } catch {
    return null;
  }
}
