/**
 * Pelunasan (sisa DP) dan pengambilan barang per layanan.
 * Fungsi murni, tanpa akses penyimpanan, supaya mudah diuji.
 *
 * Aturan (disetujui Mami Lina):
 * - Sisa tagihan dibayar Tunai atau Transfer.
 * - Barang hanya boleh ditandai "sudah diambil" setelah nota lunas,
 *   kecuali nota "bayar saat diambil" (dibayar ketika barang diserahkan).
 * - Boleh mengambil sebagian layanan; nota baru selesai saat semua layanan diambil.
 * - Nota lama (dibuat sebelum fitur ini) yang sudah lunas dianggap sudah diambil.
 */
export type SettleMethod = 'CASH' | 'QRIS_TRANSFER';

export interface SettleableItem { id: string; service: string; qty: number }

export interface SettleableTrx {
  id: string;
  total: number;
  service: string;
  qty: number;
  payment_type?: 'LUNAS' | 'DP';
  /** Bayar saat diambil: belum ada DP, tagihan dibayar ketika barang diserahkan. */
  pay_on_pickup?: boolean;
  dp_amount?: number;
  remaining_amount?: number;
  status: string;
  items?: SettleableItem[];
  /** true untuk nota baru: pengambilan dicatat per layanan */
  pickup_tracked?: boolean;
  picked_up?: Record<string, boolean>;
  settled_at?: string;
  settle_method?: SettleMethod;
}

export type TrxState = 'DP' | 'MENUNGGU_DIAMBIL' | 'SELESAI' | 'DIBATALKAN';

export const MAIN_ITEM_KEY = '_main';

export function remainingOf(trx: SettleableTrx): number {
  if (trx.payment_type !== 'DP') return 0;
  const r = trx.remaining_amount ?? Math.max(0, (trx.total || 0) - (trx.dp_amount || 0));
  return Math.max(0, r);
}

export function isPaid(trx: SettleableTrx): boolean {
  return remainingOf(trx) <= 0;
}

export function pickupItems(trx: SettleableTrx): Array<{ key: string; label: string; qty: number }> {
  if (trx.items && trx.items.length > 0) {
    return trx.items.map(it => ({ key: it.id, label: it.service, qty: it.qty }));
  }
  return [{ key: MAIN_ITEM_KEY, label: trx.service, qty: trx.qty }];
}

export function pickupProgress(trx: SettleableTrx): { done: number; total: number } {
  const list = pickupItems(trx);
  if (!trx.pickup_tracked && isPaid(trx)) return { done: list.length, total: list.length };
  const done = list.filter(it => trx.picked_up?.[it.key]).length;
  return { done, total: list.length };
}

export function trxState(trx: SettleableTrx): TrxState {
  if (trx.status === 'CANCELLED') return 'DIBATALKAN';
  if (!isPaid(trx)) return 'DP';
  const p = pickupProgress(trx);
  return p.done >= p.total ? 'SELESAI' : 'MENUNGGU_DIAMBIL';
}

/** Nota yang masih perlu ditangani di menu Pelunasan & Pengambilan. */
export function needsAction(trx: SettleableTrx): boolean {
  const s = trxState(trx);
  return s === 'DP' || s === 'MENUNGGU_DIAMBIL';
}

export type SettleResult<T> = { ok: true; trx: T } | { ok: false; error: string };

export function settle<T extends SettleableTrx>(trx: T, method: SettleMethod, nowIso: string): SettleResult<T> {
  if (trx.status === 'CANCELLED') return { ok: false, error: 'Nota ini sudah dibatalkan.' };
  if (method !== 'CASH' && method !== 'QRIS_TRANSFER') return { ok: false, error: 'Pilih cara bayar Tunai atau Transfer.' };
  if (isPaid(trx)) return { ok: false, error: 'Nota ini sudah lunas.' };
  return {
    ok: true,
    trx: {
      ...trx,
      payment_type: 'LUNAS',
      remaining_amount: 0,
      status: 'COMPLETED',
      pickup_tracked: true,
      picked_up: trx.picked_up ?? {},
      settled_at: nowIso,
      settle_method: method,
    },
  };
}

export function setPickedUp<T extends SettleableTrx>(trx: T, key: string, value: boolean): SettleResult<T> {
  if (trx.status === 'CANCELLED') return { ok: false, error: 'Nota ini sudah dibatalkan.' };
  if (!isPaid(trx) && !trx.pay_on_pickup) return { ok: false, error: 'Lunasi sisa tagihan dulu sebelum barang diserahkan.' };
  if (!pickupItems(trx).some(it => it.key === key)) return { ok: false, error: 'Layanan tidak ditemukan pada nota ini.' };
  return { ok: true, trx: { ...trx, pickup_tracked: true, picked_up: { ...(trx.picked_up || {}), [key]: value } } };
}
