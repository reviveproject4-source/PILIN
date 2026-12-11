/** Tes ringkasan owner. Jalankan: npx --yes tsx src/tests/ownerSummarySuite.ts */
import { ownerSummary, mergeNotes, noteTime, omzetSeries } from '../domains/commerce/ownerSummary';
let pass = 0, fail = 0;
function t(n: string, f: () => void) { try { f(); pass++; console.log('PASS ', n); } catch (e: any) { fail++; console.log('FAIL ', n, '->', e?.message || e); } }
function eq(a: unknown, b: unknown, m = '') { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`); }
const NOW = new Date(2026, 11, 11, 21, 0);
// data mirip Trio di cloud (11 Des 2026)
const notes: any[] = [
  { id: 'NOT-2026-0895', customer: 'A', date: '2026-12-10', total: 423000, payment_type: 'DP', dp_amount: 0, remaining_amount: 423000, method: 'CASH', status: 'COMPLETED', service: 's', qty: 1 },
  { id: 'NOT-2026-0900', customer: 'B', date: '2026-12-09', total: 34000, payment_type: 'LUNAS', remaining_amount: 0, dp_amount: 0, method: 'CASH', settled_at: '2026-12-11T13:01:24Z', settle_method: 'CASH', pay_on_pickup: true, status: 'COMPLETED', service: 's', qty: 1 },
  { id: 'NOT-2026-0901', customer: 'C', date: '2026-12-11', total: 50000, payment_type: 'LUNAS', method: 'QRIS_TRANSFER', status: 'COMPLETED', service: 's', qty: 1 },
  { id: 'NOT-2026-0902', customer: 'D', date: '2026-12-11', total: 99000, payment_type: 'LUNAS', method: 'CASH', status: 'CANCELLED', service: 's', qty: 1 },
];
t('Tanggal YYYY-MM-DD dibaca sebagai hari lokal', () => { eq(new Date(noteTime('2026-12-11')).getDate(), 11); });
t('Hari ini: omzet nota hari ini, uang masuk (pelunasan + lunas), nota batal tidak dihitung', () => {
  const s = ownerSummary(notes, [], 'HARI_INI', NOW);
  eq(s.omzet, 50000); eq(s.notaCount, 1); eq(s.cash, 34000); eq(s.transfer, 50000); eq(s.received, 84000);
});
t('Piutang: semua nota belum lunas (tanpa batas periode)', () => {
  const s = ownerSummary(notes, [], 'HARI_INI', NOW); eq(s.piutang, 423000); eq(s.unpaidCount, 1);
});
t('Bulan ini: semua nota bulan ini', () => { eq(ownerSummary(notes, [], 'BULAN_INI', NOW).omzet, 423000 + 34000 + 50000); });
t('Transaksi terbaru urut tanggal, tanpa nota batal', () => { eq(ownerSummary(notes, [], 'BULAN_INI', NOW).latest.map((n: any) => n.id), ['NOT-2026-0901', 'NOT-2026-0895', 'NOT-2026-0900']); });
t('Gabung daftar: tidak dobel, versi lunas/batal dipakai', () => {
  const m = mergeNotes([{ id: 'X', status: 'COMPLETED' }], [{ id: 'X', status: 'COMPLETED', settled_at: 'z' }, { id: 'Y', status: 'COMPLETED' }]);
  eq(m.length, 2); eq((m.find(x => x.id === 'X') as any).settled_at, 'z');
});
t('Grafik harian: 7 hari, hari ini paling kanan, nota batal tidak dihitung', () => {
  const g = omzetSeries(notes, 'HARIAN', NOW); eq(g.length, 7);
  eq(g[6].value, 50000); eq(g[5].value, 423000); eq(g[4].value, 34000); eq(g[0].value, 0);
});
t('Grafik bulanan: 6 bulan, bulan ini paling kanan', () => {
  const g = omzetSeries([...notes, { id: 'O', date: '2026-10-05', total: 70000, status: 'COMPLETED' }], 'BULANAN', NOW);
  eq(g.length, 6); eq(g[5].value, 507000); eq(g[3].value, 70000); eq(g[4].value, 0);
});
console.log(`\n${pass} lulus, ${fail} gagal`); process.exit(fail ? 1 : 0);
