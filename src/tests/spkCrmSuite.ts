/** Tes SPK, CRM notif selesai, dan laporan uang. Jalankan: npx --yes tsx src/tests/spkCrmSuite.ts */
import { normalizeStages, normalizeConfig, renderTemplate, buildSpkRows, setStage, markNotified, spkCounts, DEFAULT_WA_TEMPLATE, FINAL_STAGE } from '../domains/work/spkFlow';
import { moneyEntries, summarize } from '../domains/commerce/moneyReport';
import { publicSpkStatus } from '../domains/work/spkPublic';
let pass = 0, fail = 0;
function t(n: string, f: () => void) { try { f(); pass++; console.log('PASS ', n); } catch (e: any) { fail++; console.log('FAIL ', n, '->', e?.message || e); } }
function eq(a: unknown, b: unknown, m = '') { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`); }

const note = (id: string, x: any = {}) => ({ id, customer: 'Bu ' + id, phone: '62811', service: 'Cuci', qty: 1, total: 50000, payment_type: 'DP', dp_amount: 0, remaining_amount: 50000, status: 'COMPLETED', date: '2026-12-11T03:00:00Z', time: '10:00', method: 'CASH', ...x });
const STAGES = ['Diterima', 'Cuci', 'Setrika', 'Selesai'];
const NOW = new Date('2026-12-11T10:00:00Z');

t('Tahap: Selesai selalu terakhir, kosong/dobel dibuang, kosong pakai bawaan', () => {
  eq(normalizeStages([' Diterima ', 'Selesai', 'Cuci', 'cuci', '', 'Setrika']), ['Diterima', 'Cuci', 'Setrika', 'Selesai']);
  eq(normalizeStages([]), ['Diterima', 'Diproses', 'Selesai']);
  eq(normalizeStages(null)[normalizeStages(null).length - 1], FINAL_STAGE);
});
t('Template WA: bawaan bila kosong, isian diganti', () => {
  eq(normalizeConfig({}).wa_template, DEFAULT_WA_TEMPLATE);
  eq(renderTemplate('Halo {nama}, nota {nota} di {usaha} selesai', { nama: 'Ani', nota: 'N1', usaha: 'Trio' }), 'Halo Ani, nota N1 di Trio selesai');
});
t('Jam buka: ikut terisi; bila kosong barisnya dibuang; template lama otomatis diperbarui', () => {
  const c = normalizeConfig({ wa_template: 'Halo Kak {nama}, pesanan Anda dengan nota {nota} di {usaha} sudah selesai dan siap diambil. Terima kasih.', open_hours: 'Senin-Sabtu 08.00-20.00' });
  const full = renderTemplate(c.wa_template, { nama: 'Ani', nota: 'N1', usaha: 'Trio', jam_buka: c.open_hours });
  if (!full.includes('Hari & jam buka: Senin-Sabtu 08.00-20.00')) throw new Error(full);
  const noHours = renderTemplate(c.wa_template, { nama: 'Ani', nota: 'N1', usaha: 'Trio', jam_buka: '' });
  if (noHours.includes('jam buka')) throw new Error(noHours);
  eq(noHours.split('\n').length, 2);
  eq(normalizeConfig({ wa_template: 'Template saya {nama}' }).wa_template, 'Template saya {nama}', 'template buatan owner tidak diubah');
});
t('Semua nota tampil (lama & baru), yang dibatalkan tidak; nota baru mulai di tahap pertama', () => {
  const rows = buildSpkRows([note('A'), note('B', { status: 'CANCELLED' }), note('C')], [], STAGES, NOW);
  eq(rows.map(r => r.trx.id), ['A', 'C']); eq(rows[0].stageName, 'Diterima'); eq(rows[0].waReady, false);
});
t('Nota lama yang sudah lunas & diambil dianggap Selesai', () => {
  const rows = buildSpkRows([note('L', { payment_type: 'LUNAS', remaining_amount: 0 })], [], STAGES, NOW);
  eq(rows[0].isDone, true); eq(rows[0].pickedUp, true); eq(rows[0].waReady, false, 'sudah diambil, tidak perlu notif');
});
t('Maju tahap sampai Selesai -> tombol WA aktif (hijau)', () => {
  let p = setStage([], 'A', 1, STAGES, 'kasir', '2026-12-11T05:00:00Z');
  eq(buildSpkRows([note('A')], p, STAGES, NOW)[0].stageName, 'Cuci');
  p = setStage(p, 'A', 3, STAGES, 'kasir', '2026-12-11T06:00:00Z');
  const r = buildSpkRows([note('A')], p, STAGES, NOW)[0];
  eq(r.isDone, true); eq(r.waReady, true); eq(p[0].history!.length, 2);
});
t('Tanda sudah dikabari tersimpan, tahap tidak berubah', () => {
  let p = setStage([], 'A', 3, STAGES, 'k', '2026-12-11T06:00:00Z');
  p = markNotified(p, 'A', '2026-12-11T07:00:00Z');
  const r = buildSpkRows([note('A')], p, STAGES, NOW)[0];
  eq(r.notifiedAt, '2026-12-11T07:00:00Z'); eq(r.isDone, true);
});
t('Tahap di luar jangkauan (owner mengurangi tahap) tetap aman', () => {
  const p = setStage([], 'A', 9, STAGES, 'k', 'x');
  eq(buildSpkRows([note('A')], p, ['Diterima', 'Selesai'], NOW)[0].stageName, 'Selesai');
});
t('Nota tidak diubah oleh SPK', () => {
  const n = note('A'); const before = JSON.stringify(n);
  buildSpkRows([n], setStage([], 'A', 3, STAGES, 'k', 'x'), STAGES, NOW); eq(JSON.stringify(n), before);
});
t('Angka Beranda: harus selesai hari ini, terlambat, siap diambil', () => {
  const notes = [note('H', { estimatedCompletion: '2026-12-11T12:00:00Z' }), note('T', { estimatedCompletion: '2026-12-10T12:00:00Z' }), note('S')];
  const rows = buildSpkRows(notes, setStage([], 'S', 3, STAGES, 'k', 'x'), STAGES, NOW);
  eq(spkCounts(rows, NOW), { dueToday: 1, late: 1, readyPickup: 1, inProcess: 2 });
});
t('Uang: lunas langsung, DP, pelunasan, top-up; deposit & batal tidak dihitung', () => {
  const e = moneyEntries([
    note('L1', { payment_type: 'LUNAS', method: 'CASH', total: 30000 }),
    note('L2', { payment_type: 'LUNAS', method: 'QRIS_TRANSFER', total: 20000 }),
    note('D1', { payment_type: 'LUNAS', dp_amount: 10000, method: 'CASH', total: 50000, settled_at: '2026-12-11T08:00:00Z', settle_method: 'QRIS_TRANSFER' }),
    note('P1', { pay_on_pickup: true, method: 'CASH', total: 40000, settled_at: '2026-12-11T09:00:00Z', settle_method: 'CASH' }),
    note('DEP', { payment_type: 'LUNAS', method: 'DEPOSIT', total: 99000 }),
    note('X', { payment_type: 'LUNAS', method: 'CASH', total: 77000, status: 'CANCELLED' }),
  ], [{ id: 'TU1', customer_name: 'Ani', amount: 100000, payment_method: 'CASH', status: 'SUCCESS', date: '2026-12-11T04:00:00Z' },
      { id: 'TU2', customer_name: 'Ani', amount: 5000, payment_method: 'CASH', status: 'CANCELLED', date: '2026-12-11T04:00:00Z' }]);
  const s = summarize(e, new Date('2026-12-11T00:00:00Z'), new Date('2026-12-12T00:00:00Z'));
  eq(s.cash, 30000 + 10000 + 40000 + 100000); eq(s.transfer, 20000 + 40000); eq(s.total, 240000);
});
t('Uang: rentang tanggal memisahkan hari', () => {
  const e = moneyEntries([note('A', { payment_type: 'LUNAS', total: 10000, date: '2026-12-10T03:00:00Z' }), note('B', { payment_type: 'LUNAS', total: 20000 })], []);
  eq(summarize(e, new Date('2026-12-11T00:00:00Z'), new Date('2026-12-12T00:00:00Z')).total, 20000);
});
t('Halaman konsumen: tahap SPK nota ini saja, aman bila data kosong/rusak', () => {
  const cfg = { stages: ['Diterima', 'Cuci', 'Setrika', 'Selesai'], wa_template: 'x', open_hours: 'rahasia?' };
  const prog = [{ id: 'A', stage_index: 2, updated_at: '2026-12-11T10:00:00Z', updated_by: 'Kasir Budi' }, { id: 'B', stage_index: 3 }];
  const s = publicSpkStatus(cfg, prog, 'A');
  eq(s, { stages: ['Diterima', 'Cuci', 'Setrika', 'Selesai'], index: 2, updatedAt: '2026-12-11T10:00:00Z' });
  if (JSON.stringify(s).includes('Budi')) throw new Error('nama kasir bocor');
  eq(publicSpkStatus(null, null, 'Z').index, 0); eq(publicSpkStatus(cfg, [{ id: 'A', stage_index: 99 }], 'A').index, 3);
});
console.log(`\n${pass} lulus, ${fail} gagal`); process.exit(fail ? 1 : 0);
