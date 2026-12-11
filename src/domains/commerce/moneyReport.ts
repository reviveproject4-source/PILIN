/**
 * Laporan uang diterima (Tunai / Transfer). Fungsi murni.
 * Sumber: pembayaran saat nota dibuat (lunas atau DP), pelunasan, dan top-up deposit.
 * Pembayaran memakai saldo deposit BUKAN uang masuk (uangnya sudah dihitung saat top-up).
 * Nota/top-up yang dibatalkan tidak dihitung.
 */
export type MoneyMethod = 'CASH' | 'TRANSFER';
export interface MoneyEntry { at: string; ref: string; customer: string; kind: 'NOTA_LUNAS' | 'DP' | 'PELUNASAN' | 'TOPUP'; method: MoneyMethod; amount: number }

interface NoteIn {
  id: string; customer: string; total: number; status: string; date?: string;
  payment_type?: 'LUNAS' | 'DP'; pay_on_pickup?: boolean; dp_amount?: number;
  method?: string; settled_at?: string; settle_method?: string;
}
interface TopupIn { id: string; customer_name: string; amount: number; payment_method: string; status: string; date: string }

const toMethod = (m?: string): MoneyMethod | null => (m === 'CASH' ? 'CASH' : m === 'QRIS_TRANSFER' || m === 'TRANSFER' ? 'TRANSFER' : null);
const n = (v: unknown) => Math.max(0, Math.round(Number(v) || 0));

export function moneyEntries(notes: NoteIn[], topups: TopupIn[]): MoneyEntry[] {
  const out: MoneyEntry[] = [];
  for (const t of notes) {
    if (!t || t.status === 'CANCELLED' || !t.date) continue;
    const m = toMethod(t.method);
    if (t.payment_type === 'LUNAS' && !t.settled_at) {
      if (m && n(t.total) > 0) out.push({ at: t.date, ref: t.id, customer: t.customer, kind: 'NOTA_LUNAS', method: m, amount: n(t.total) });
      continue;
    }
    // DP biasa: uang muka diterima saat nota dibuat. "Bayar saat diambil": tidak ada uang di awal.
    const dp = t.pay_on_pickup ? 0 : n(t.dp_amount);
    if (dp > 0 && m) out.push({ at: t.date, ref: t.id, customer: t.customer, kind: 'DP', method: m, amount: dp });
    if (t.settled_at) {
      const sm = toMethod(t.settle_method);
      const rest = Math.max(0, n(t.total) - dp);
      if (sm && rest > 0) out.push({ at: t.settled_at, ref: t.id, customer: t.customer, kind: 'PELUNASAN', method: sm, amount: rest });
    }
  }
  for (const tp of topups) {
    if (!tp || tp.status === 'CANCELLED') continue;
    const m = toMethod(tp.payment_method);
    if (m && n(tp.amount) > 0) out.push({ at: tp.date, ref: tp.id, customer: tp.customer_name, kind: 'TOPUP', method: m, amount: n(tp.amount) });
  }
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

export function summarize(entries: MoneyEntry[], from: Date, to: Date) {
  const inRange = entries.filter(e => { const t = Date.parse(e.at); return Number.isFinite(t) && t >= from.getTime() && t < to.getTime(); });
  const cash = inRange.filter(e => e.method === 'CASH').reduce((s, e) => s + e.amount, 0);
  const transfer = inRange.filter(e => e.method === 'TRANSFER').reduce((s, e) => s + e.amount, 0);
  return { entries: inRange, cash, transfer, total: cash + transfer };
}
