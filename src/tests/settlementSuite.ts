/**
 * Tes aturan pelunasan dan pengambilan.
 * Jalankan: npx --yes tsx src/tests/settlementSuite.ts
 */
import { isPaid, needsAction, pickupProgress, remainingOf, setPickedUp, settle, trxState, type SettleableTrx } from '../domains/commerce/settlement';

let pass = 0, fail = 0;
function t(name: string, fn: () => void) {
  try { fn(); pass++; console.log('PASS ', name); } catch (e) { fail++; console.log('FAIL ', name, '-', (e as Error).message); }
}
function eq<T>(a: T, b: T, m = '') { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} diharapkan ${JSON.stringify(b)}, dapat ${JSON.stringify(a)}`); }

const dp = (): SettleableTrx => ({
  id: 'N1', total: 100000, service: 'Cuci + Setrika', qty: 2, payment_type: 'DP', dp_amount: 40000, remaining_amount: 60000,
  status: 'DP_PAID', pickup_tracked: true,
  items: [{ id: 'a', service: 'Cuci', qty: 1 }, { id: 'b', service: 'Setrika', qty: 1 }],
});
const NOW = '2026-12-08T03:00:00.000Z';

t('nota DP: sisa tagihan terbaca, belum lunas', () => { eq(remainingOf(dp()), 60000); eq(isPaid(dp()), false); eq(trxState(dp()), 'DP'); });
t('sisa tagihan dihitung dari total - DP jika remaining kosong (nota lama)', () => {
  const o = { ...dp(), remaining_amount: undefined }; eq(remainingOf(o), 60000);
});
t('barang tidak bisa diserahkan sebelum lunas', () => {
  const r = setPickedUp(dp(), 'a', true); eq(r.ok, false);
});
t('pelunasan Tunai: jadi LUNAS, sisa 0, tercatat metode dan waktu', () => {
  const r = settle(dp(), 'CASH', NOW); if (!r.ok) throw new Error(r.error);
  eq(r.trx.payment_type, 'LUNAS'); eq(r.trx.remaining_amount, 0); eq(r.trx.settle_method, 'CASH'); eq(r.trx.settled_at, NOW); eq(r.trx.dp_amount, 40000, 'DP asli tetap');
});
t('pelunasan Transfer diterima', () => { eq(settle(dp(), 'QRIS_TRANSFER', NOW).ok, true); });
t('pelunasan dengan cara bayar lain ditolak (mis. deposit)', () => { eq(settle(dp(), 'DEPOSIT' as any, NOW).ok, false); });
t('nota yang sudah lunas tidak bisa dilunasi dua kali', () => {
  const r = settle(dp(), 'CASH', NOW); if (!r.ok) throw new Error('x');
  eq(settle(r.trx, 'CASH', NOW).ok, false);
});
t('nota dibatalkan tidak bisa dilunasi', () => { eq(settle({ ...dp(), status: 'CANCELLED' }, 'CASH', NOW).ok, false); });
t('setelah lunas: ambil sebagian -> MENUNGGU_DIAMBIL (1/2)', () => {
  let r = settle(dp(), 'CASH', NOW); if (!r.ok) throw new Error('x');
  const p = setPickedUp(r.trx, 'a', true); if (!p.ok) throw new Error(p.error);
  eq(pickupProgress(p.trx), { done: 1, total: 2 }); eq(trxState(p.trx), 'MENUNGGU_DIAMBIL'); eq(needsAction(p.trx), true);
});
t('semua layanan diambil -> SELESAI, keluar dari daftar tindakan', () => {
  let r = settle(dp(), 'CASH', NOW); if (!r.ok) throw new Error('x');
  let cur = r.trx;
  for (const k of ['a', 'b']) { const p = setPickedUp(cur, k, true); if (!p.ok) throw new Error(p.error); cur = p.trx; }
  eq(trxState(cur), 'SELESAI'); eq(needsAction(cur), false);
});
t('centang bisa dibatalkan (salah klik)', () => {
  let r = settle(dp(), 'CASH', NOW); if (!r.ok) throw new Error('x');
  const a = setPickedUp(r.trx, 'a', true); if (!a.ok) throw new Error('x');
  const b = setPickedUp(a.trx, 'a', false); if (!b.ok) throw new Error('x');
  eq(pickupProgress(b.trx), { done: 0, total: 2 });
});
t('nota baru LUNAS langsung: menunggu diambil sampai dicentang', () => {
  const n: SettleableTrx = { ...dp(), payment_type: 'LUNAS', remaining_amount: 0, status: 'COMPLETED', pickup_tracked: true };
  eq(trxState(n), 'MENUNGGU_DIAMBIL');
});
t('nota LAMA yang sudah lunas dianggap selesai (tidak membanjiri daftar)', () => {
  const n: SettleableTrx = { id: 'OLD', total: 50000, service: 'Cuci', qty: 1, payment_type: 'LUNAS', status: 'COMPLETED' };
  eq(trxState(n), 'SELESAI'); eq(needsAction(n), false);
});
t('nota LAMA berstatus DP tetap muncul untuk dilunasi', () => {
  const n: SettleableTrx = { id: 'OLD2', total: 80000, service: 'Cuci', qty: 1, payment_type: 'DP', dp_amount: 30000, status: 'DP_PAID' };
  eq(needsAction(n), true); eq(remainingOf(n), 50000);
});
t('nota satu layanan tanpa daftar item memakai kunci _main', () => {
  const n: SettleableTrx = { id: 'S', total: 10000, service: 'Cuci', qty: 1, payment_type: 'LUNAS', status: 'COMPLETED', pickup_tracked: true };
  const p = setPickedUp(n, '_main', true); if (!p.ok) throw new Error(p.error); eq(trxState(p.trx), 'SELESAI');
});
t('kunci layanan yang tidak ada ditolak', () => {
  const n: SettleableTrx = { ...dp(), payment_type: 'LUNAS', remaining_amount: 0 }; eq(setPickedUp(n, 'zzz', true).ok, false);
});
t('nota dibatalkan: status DIBATALKAN, tidak butuh tindakan', () => {
  const n = { ...dp(), status: 'CANCELLED' }; eq(trxState(n), 'DIBATALKAN'); eq(needsAction(n), false);
});

console.log(`\n${pass}/${pass + fail} lulus`);
process.exit(fail === 0 ? 0 : 1);
