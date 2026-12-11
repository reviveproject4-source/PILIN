/**
 * Alur SPK & CRM "Notif Selesai" (disetujui Mami Lina, 11 Des 2026).
 * - Owner menentukan tahap pengerjaan per usaha; tahap terakhir selalu "Selesai".
 * - Semua nota (lama & baru) tampil di SPK dan CRM seperti rekap; nota yang dibatalkan tidak.
 * - Tahap & tanda "sudah dikabari" disimpan TERPISAH dari nota (nota tidak diubah).
 * - Tombol WA di CRM aktif (hijau) setelah nota mencapai tahap Selesai.
 * Fungsi murni, tanpa akses penyimpanan.
 */
import { trxState, type SettleableTrx } from '@/domains/commerce/settlement';

export const FINAL_STAGE = 'Selesai';
export const DEFAULT_STAGES = ['Diterima', 'Diproses', FINAL_STAGE];
export const MAX_STAGES = 10;
/** Template lama (sebelum ada jam buka). Bila tersimpan persis begini, otomatis memakai template baru. */
export const OLD_DEFAULT_WA_TEMPLATE =
  'Halo Kak {nama}, pesanan Anda dengan nota {nota} di {usaha} sudah selesai dan siap diambil. Terima kasih.';
export const DEFAULT_WA_TEMPLATE =
  'Halo Kak {nama}, pesanan Anda dengan nota {nota} di {usaha} sudah selesai dan siap diambil.\nHari & jam buka: {jam_buka}\nTerima kasih.';

export interface SpkConfig { stages: string[]; wa_template: string; open_hours: string }
export interface SpkProgress {
  id: string; // nomor nota
  stage_index: number;
  updated_at: string;
  updated_by?: string;
  notified_at?: string;
  history?: Array<{ stage: string; at: string; by?: string }>;
}

export function normalizeStages(input: unknown): string[] {
  const list = Array.isArray(input) ? input : [];
  const out: string[] = [];
  for (const raw of list) {
    const s = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ').slice(0, 40) : '';
    if (!s || s.toLowerCase() === FINAL_STAGE.toLowerCase()) continue;
    if (out.some(x => x.toLowerCase() === s.toLowerCase())) continue;
    out.push(s);
    if (out.length >= MAX_STAGES - 1) break;
  }
  if (out.length === 0) out.push(...DEFAULT_STAGES.slice(0, -1));
  return [...out, FINAL_STAGE];
}

export function normalizeConfig(input: unknown): SpkConfig {
  const c = (input && typeof input === 'object' ? input : {}) as any;
  let tpl = typeof c.wa_template === 'string' && c.wa_template.trim() ? c.wa_template.trim().slice(0, 1000) : DEFAULT_WA_TEMPLATE;
  if (tpl === OLD_DEFAULT_WA_TEMPLATE) tpl = DEFAULT_WA_TEMPLATE;
  const hours = typeof c.open_hours === 'string' ? c.open_hours.trim().slice(0, 200) : '';
  return { stages: normalizeStages(c.stages), wa_template: tpl, open_hours: hours };
}

const PLACEHOLDER = /\{(nama|nota|usaha|total|tanggal|jam_buka)\}/g;
/** Isi template. Baris yang isiannya kosong (mis. jam buka belum diisi owner) dibuang, bukan ditampilkan kosong. */
export function renderTemplate(tpl: string, v: { nama?: string; nota?: string; usaha?: string; total?: string; tanggal?: string; jam_buka?: string }): string {
  return tpl
    .split('\n')
    .filter(line => !Array.from(line.matchAll(PLACEHOLDER)).some(m => !String((v as any)[m[1]] ?? '').trim()))
    .map(line => line.replace(PLACEHOLDER, (_, k) => String((v as any)[k] ?? '')))
    .join('\n');
}

export type NoteLike = SettleableTrx & { customer: string; phone: string; date?: string; time?: string; estimatedCompletion?: string };

export interface SpkRow<T> {
  trx: T;
  stageIndex: number;
  stageName: string;
  isDone: boolean;
  pickedUp: boolean;
  notifiedAt?: string;
  updatedAt?: string;
  waReady: boolean;
  late: boolean;
}

function clampIndex(i: number, stages: string[]): number {
  return Math.max(0, Math.min(stages.length - 1, Number.isFinite(i) ? Math.floor(i) : 0));
}

/** Semua nota yang tidak dibatalkan, terbaru di atas, beserta tahap SPK-nya. */
export function buildSpkRows<T extends NoteLike>(notes: T[], progress: SpkProgress[], stages: string[], now: Date = new Date()): SpkRow<T>[] {
  const byId = new Map(progress.map(p => [p.id, p]));
  const rows: SpkRow<T>[] = [];
  for (const trx of notes) {
    if (!trx || trx.status === 'CANCELLED') continue;
    const p = byId.get(trx.id);
    const pickedUp = trxState(trx) === 'SELESAI';
    // Nota yang sudah diambil dianggap sudah selesai dikerjakan.
    const idx = pickedUp && !p ? stages.length - 1 : clampIndex(p?.stage_index ?? 0, stages);
    const isDone = idx >= stages.length - 1;
    const due = trx.estimatedCompletion ? Date.parse(trx.estimatedCompletion) : NaN;
    rows.push({
      trx, stageIndex: idx, stageName: stages[idx], isDone, pickedUp,
      notifiedAt: p?.notified_at, updatedAt: p?.updated_at,
      waReady: isDone && !pickedUp,
      late: !isDone && Number.isFinite(due) && due < now.getTime(),
    });
  }
  return rows;
}

function upsert(progress: SpkProgress[], next: SpkProgress): SpkProgress[] {
  const rest = progress.filter(p => p.id !== next.id);
  return [next, ...rest];
}

/** Pindahkan nota ke tahap tertentu (maju atau mundur satu langkah oleh kasir). */
export function setStage(progress: SpkProgress[], notaId: string, stageIndex: number, stages: string[], by: string | undefined, nowIso: string): SpkProgress[] {
  const cur = progress.find(p => p.id === notaId);
  const idx = clampIndex(stageIndex, stages);
  const history = [...(cur?.history || []), { stage: stages[idx], at: nowIso, by }].slice(-20);
  return upsert(progress, { ...(cur || { id: notaId }), id: notaId, stage_index: idx, updated_at: nowIso, updated_by: by, history });
}

export function markNotified(progress: SpkProgress[], notaId: string, nowIso: string): SpkProgress[] {
  const cur = progress.find(p => p.id === notaId);
  return upsert(progress, { ...(cur || { id: notaId, stage_index: 0 }), id: notaId, notified_at: nowIso, updated_at: nowIso } as SpkProgress);
}

/** Angka Beranda dari data SPK sungguhan. */
export function spkCounts<T extends NoteLike>(rows: SpkRow<T>[], now: Date = new Date()) {
  const sameDay = (iso?: string) => {
    if (!iso) return false; const d = new Date(iso); if (isNaN(d.getTime())) return false;
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  };
  return {
    dueToday: rows.filter(r => !r.isDone && sameDay(r.trx.estimatedCompletion)).length,
    late: rows.filter(r => r.late).length,
    readyPickup: rows.filter(r => r.waReady).length,
    inProcess: rows.filter(r => !r.isDone).length,
  };
}
