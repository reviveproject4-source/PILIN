'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { getSession } from '@/lib/session';
import { mirrorPullAll, mirrorPush, type MirrorPushResult, type MirrorStore } from '@/domains/sync/mirrorCore';

function createSupabaseMirrorStore(): MirrorStore {
  const db = createAdminClient();
  return {
    async get(businessId, collection) {
      const { data, error } = await db
        .from('tenant_data_mirror')
        .select('rev, payload, updated_at')
        .eq('business_id', businessId)
        .eq('collection', collection)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;
      return { rev: Number(data.rev), payloadJson: JSON.stringify(data.payload), updatedAt: data.updated_at };
    },
    async insert(businessId, collection, payloadJson, byteSize) {
      const { error } = await db.from('tenant_data_mirror').insert({
        business_id: businessId,
        collection,
        payload: JSON.parse(payloadJson),
        rev: 1,
        byte_size: byteSize,
      });
      if (error) {
        if (error.code === '23505') return false;
        throw new Error(error.message);
      }
      return true;
    },
    async updateIfRev(businessId, collection, expectedRev, payloadJson, byteSize) {
      const { data, error } = await db
        .from('tenant_data_mirror')
        .update({
          payload: JSON.parse(payloadJson),
          rev: expectedRev + 1,
          byte_size: byteSize,
          updated_at: new Date().toISOString(),
        })
        .eq('business_id', businessId)
        .eq('collection', collection)
        .eq('rev', expectedRev)
        .select('rev');
      if (error) throw new Error(error.message);
      return Array.isArray(data) && data.length === 1;
    },
    async archive(businessId, collection, rev, payloadJson, byteSize) {
      const { error } = await db.from('tenant_data_mirror_history').insert({
        business_id: businessId,
        collection,
        rev,
        payload: JSON.parse(payloadJson),
        byte_size: byteSize,
      });
      if (error) throw new Error(error.message);
    },
    async prune(businessId, collection, keep) {
      const { data } = await db
        .from('tenant_data_mirror_history')
        .select('id')
        .eq('business_id', businessId)
        .eq('collection', collection)
        .order('rev', { ascending: false })
        .range(keep, keep + 200);
      const ids = (data || []).map((r: { id: number }) => r.id);
      if (ids.length > 0) {
        await db.from('tenant_data_mirror_history').delete().in('id', ids);
      }
    },
    async listAll(businessId) {
      const { data, error } = await db
        .from('tenant_data_mirror')
        .select('collection, rev, payload, updated_at')
        .eq('business_id', businessId);
      if (error) throw new Error(error.message);
      return (data || []).map((r: any) => ({
        collection: r.collection as string,
        rev: Number(r.rev),
        payloadJson: JSON.stringify(r.payload),
        updatedAt: r.updated_at as string,
      }));
    },
  };
}

export type MirrorActionPush = MirrorPushResult | { ok: false; reason: 'NO_SESSION' | 'SERVER_ERROR' };

/**
 * Simpan satu koleksi data usaha ke database. Usaha diambil dari SESI, bukan dari parameter.
 */
export async function mirrorPushAction(
  collection: string,
  payloadJson: string,
  baseRev: number,
  overwrite: boolean = false
): Promise<MirrorActionPush> {
  const session = await getSession();
  if (!session) return { ok: false, reason: 'NO_SESSION' };
  try {
    return await mirrorPush(createSupabaseMirrorStore(), {
      businessId: session.businessId,
      collection,
      payloadJson,
      baseRev: Number.isFinite(baseRev) ? baseRev : 0,
      overwrite: overwrite === true,
      actor: session.id,
    });
  } catch (err) {
    console.error('[mirrorActions] push gagal:', err);
    return { ok: false, reason: 'SERVER_ERROR' };
  }
}

export interface MirrorPullResult {
  authenticated: boolean;
  businessId?: string;
  role?: string;
  items: Array<{ collection: string; payloadJson: string; rev: number; updatedAt: string }>;
  error?: boolean;
}

/** Ambil semua koleksi data milik usaha pada sesi ini. */
export async function mirrorPullAction(): Promise<MirrorPullResult> {
  const session = await getSession();
  if (!session) return { authenticated: false, items: [] };
  try {
    const items = await mirrorPullAll(createSupabaseMirrorStore(), session.businessId);
    return { authenticated: true, businessId: session.businessId, role: session.role, items };
  } catch (err) {
    console.error('[mirrorActions] pull gagal:', err);
    return { authenticated: true, businessId: session.businessId, role: session.role, items: [], error: true };
  }
}
