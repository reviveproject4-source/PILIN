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
