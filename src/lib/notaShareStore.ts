import { createAdminClient } from '@/lib/supabase/admin';
import type { NotaShareStore, ShareRow } from '@/domains/commerce/notaShareCore';

const BUCKET = 'nota-photos';
const TABLE = 'nota_share_links';

export function createSupabaseShareStore(): NotaShareStore {
  const db = createAdminClient();
  return {
    async getByNota(businessId, notaId) {
      const { data, error } = await db.from(TABLE).select('*').eq('business_id', businessId).eq('nota_id', notaId).maybeSingle();
      if (error) throw new Error(error.message);
      return (data as ShareRow | null) ?? null;
    },
    async getByToken(token) {
      const { data, error } = await db.from(TABLE).select('*').eq('token', token).maybeSingle();
      if (error) throw new Error(error.message);
      return (data as ShareRow | null) ?? null;
    },
    async upsert(row) {
      const { error } = await db.from(TABLE).upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: 'business_id,nota_id' });
      if (error) throw new Error(error.message);
    },
    async updateSnapshot(token, snapshot) {
      const { error } = await db.from(TABLE).update({ snapshot, updated_at: new Date().toISOString() }).eq('token', token);
      if (error) throw new Error(error.message);
    },
    async uploadPhoto(path, bytes) {
      const { error } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: 'image/jpeg', upsert: true });
      if (error) throw new Error(error.message);
    },
    async signedPhotoUrl(path, seconds) {
      const { data, error } = await db.storage.from(BUCKET).createSignedUrl(path, seconds);
      if (error || !data) return null;
      return data.signedUrl;
    },
    async listExpired(now, limit) {
      const { data, error } = await db.from(TABLE).select('*').lt('expires_at', now.toISOString()).limit(limit);
      if (error) throw new Error(error.message);
      return (data as ShareRow[]) ?? [];
    },
    async deleteExpired(tokens, photoPaths) {
      if (photoPaths.length > 0) await db.storage.from(BUCKET).remove(photoPaths);
      if (tokens.length > 0) await db.from(TABLE).delete().in('token', tokens);
    },
  };
}

