/** Ringkasan usaha untuk owner (fungsi murni, hanya membaca). */
import { remainingOf, type SettleableTrx } from './settlement';
import { moneyEntries, summarize, type MoneyEntry } from './moneyReport';

export type Periode = 'HARI_INI' | '7_HARI' | 'BULAN_INI';
type Note = SettleableTrx & { customer: string; date?: string; time?: string; method?: string };

export function periodRange(p: Periode, now = new Date()): [Date, Date] {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(start.getTime() + 86400000);
  if (p === 'HARI_INI') return [start, end];
  if (p === '7_HARI') return [new Date(start.getTime() - 6 * 86400000), end];
  return [new Date(now.getFullYear(), now.getMonth(), 1), end];
}

/** Tanggal nota: "YYYY-MM-DD" dibaca sebagai tanggal lokal (bukan UTC) agar tidak bergeser hari. */
export function noteTime(d?: string): number {
  if (!d) return NaN;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12).getTime();
  return Date.parse(d);
}

/** Gabung dua daftar nota tanpa dobel (nomor nota sama = satu nota; versi yang punya info lunas dipakai). */
export function mergeNotes<T extends { id: string; settled_at?: string; status?: string }>(...lists: T[][]): T[] {
  const map = new Map<string, T>();
  for (const list of lists) for (const n of list || []) {
    if (!n?.id) continue;
    const cur = map.get(n.id);
    if (!cur) { map.set(n.id, n); continue; }
    const better = (n.status === 'CANCELLED' && cur.status !== 'CANCELLED') || (!!n.settled_at && !cur.settled_at);
    if (better) map.set(n.id, n);
  }
  return Array.from(map.values());
}

export function ownerSummary<T extends Note>(notes: T[], topups: any[], p: Periode, now = new Date()) {
  const [from, to] = periodRange(p, now);
  const live = notes.filter(n => n && n.status !== 'CANCELLED');
  const inPeriod = live.filter(n => { const t = noteTime(n.date); return t >= from.getTime() && t < to.getTime(); });
  const omzet = inPeriod.reduce((s, n) => s + (Number(n.total) || 0), 0);
  const unpaid = live.filter(n => remainingOf(n) > 0);
  const piutang = unpaid.reduce((s, n) => s + remainingOf(n), 0);
  const normalized = live.map(n => ({ ...n, date: Number.isFinite(noteTime(n.date)) ? new Date(noteTime(n.date)).toISOString() : n.date })) as any[];
  const money = summarize(moneyEntries(normalized, topups), from, to);
  const latest = [...live].sort((a, b) => (noteTime(b.date) || 0) - (noteTime(a.date) || 0) || String(b.id).localeCompare(String(a.id))).slice(0, 5);
  const allMoney: MoneyEntry[] = moneyEntries(normalized, topups).slice(0, 5);
  return { omzet, notaCount: inPeriod.length, piutang, unpaidCount: unpaid.length, cash: money.cash, transfer: money.transfer, received: money.total, latest, latestPayments: allMoney };
}

/** Data grafik omzet: HARIAN = 7 hari terakhir (termasuk hari ini), BULANAN = 6 bulan terakhir (termasuk bulan ini). */
export function omzetSeries(notes: Array<{ status?: string; date?: string; total?: number }>, mode: 'HARIAN' | 'BULANAN', now = new Date()) {
  const live = notes.filter(n => n && n.status !== 'CANCELLED');
  const out: Array<{ label: string; value: number; count: number }> = [];
  if (mode === 'HARIAN') {
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const from = d.getTime(), to = from + 86400000;
      const hit = live.filter(n => { const t = noteTime(n.date); return t >= from && t < to; });
      out.push({ label: d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric' }), value: hit.reduce((s, n) => s + (Number(n.total) || 0), 0), count: hit.length });
    }
  } else {
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const from = d.getTime(), to = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
      const hit = live.filter(n => { const t = noteTime(n.date); return t >= from && t < to; });
      out.push({ label: d.toLocaleDateString('id-ID', { month: 'short', year: '2-digit' }), value: hit.reduce((s, n) => s + (Number(n.total) || 0), 0), count: hit.length });
    }
  }
  return out;
}
