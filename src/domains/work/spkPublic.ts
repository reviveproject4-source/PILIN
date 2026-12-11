/** Status SPK untuk halaman nota konsumen. Fungsi murni: hanya nama tahap & posisi, tanpa data lain. */
import { normalizeConfig } from './spkFlow';

export interface PublicSpkStatus { stages: string[]; index: number; updatedAt?: string }

export function publicSpkStatus(configPayload: unknown, progressPayload: unknown, notaId: string): PublicSpkStatus {
  const cfg = normalizeConfig(configPayload);
  const list = Array.isArray(progressPayload) ? progressPayload : [];
  const p = list.find((x: any) => x && x.id === notaId) as any;
  const raw = Number(p?.stage_index ?? 0);
  const index = Math.max(0, Math.min(cfg.stages.length - 1, Number.isFinite(raw) ? Math.floor(raw) : 0));
  return { stages: cfg.stages, index, updatedAt: typeof p?.updated_at === 'string' ? p.updated_at : undefined };
}
