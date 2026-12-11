/** Tes: cloud jadi patokan, data baru di HP tidak hilang. Jalankan: npx --yes tsx src/tests/cloudFirstSuite.ts */
import { mergeCloudFirst } from '../domains/sync/mirrorShared';
let pass = 0, fail = 0;
function t(n: string, f: () => void) { try { f(); pass++; console.log('PASS ', n); } catch (e: any) { fail++; console.log('FAIL ', n, '->', e?.message || e); } }
function eq(a: unknown, b: unknown, m = '') { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`); }
const J = (x: unknown) => JSON.stringify(x);
const n = (id: string, extra: any = {}) => ({ id, customer: 'C' + id, total: 1000, ...extra });

t('Nota baru di HP (belum terkirim) tetap ada, nota dari perangkat lain ikut masuk', () => {
  const cloud = [n('0901'), n('0900')];            // desktop owner sudah menambah 0901
  const hp = [n('0902'), n('0900')];               // HP kasir membuat 0902, belum terkirim
  const r = mergeCloudFirst(J(cloud), J(hp));
  eq(JSON.parse(r.json).map((x: any) => x.id), ['0902', '0901', '0900']); eq(r.changed, true, 'perlu dikirim ke cloud');
});
t('Isi sama: cloud dipakai, tidak perlu kirim', () => {
  const r = mergeCloudFirst(J([n('1')]), J([n('1')])); eq(r.changed, false); eq(JSON.parse(r.json), [n('1')]);
});
t('Nota sama, versi beda tanpa jam ubah: CLOUD yang dipakai', () => {
  const r = mergeCloudFirst(J([n('1', { total: 5000 })]), J([n('1', { total: 999 })]));
  eq(JSON.parse(r.json)[0].total, 5000); eq(r.changed, false);
});
t('Nota sama, versi HP jelas lebih baru (jam ubah): HP dipakai', () => {
  const r = mergeCloudFirst(J([n('1', { status: 'DP', updated_at: '2026-12-11T01:00:00Z' })]), J([n('1', { status: 'LUNAS', updated_at: '2026-12-11T02:00:00Z' })]));
  eq(JSON.parse(r.json)[0].status, 'LUNAS'); eq(r.changed, true);
});
t('Pelunasan di HP (belum terkirim) tidak tertimpa nota lama di cloud', () => {
  const r = mergeCloudFirst(J([n('1', { status: 'DP_PAID' })]), J([n('1', { status: 'COMPLETED', settled_at: '2026-12-11T10:00:00Z' })]));
  eq(JSON.parse(r.json)[0].status, 'COMPLETED'); eq(r.changed, true);
});
t('Pembatalan di perangkat lain (cloud) tidak tertimpa versi lama di HP', () => {
  const r = mergeCloudFirst(J([n('1', { status: 'CANCELLED', cancelled_at: '2026-12-11T10:00:00Z' })]), J([n('1', { status: 'DP_PAID' })]));
  eq(JSON.parse(r.json)[0].status, 'CANCELLED');
});
t('HP kosong / rusak: cloud dipakai utuh', () => {
  eq(mergeCloudFirst(J([n('1')]), null).json, J([n('1')]));
  eq(mergeCloudFirst(J([n('1')]), '{rusak').json, J([n('1')]));
  eq(mergeCloudFirst(J([n('1')]), '[]').changed, false);
});
t('Data tunggal (profil usaha): cloud dipakai', () => {
  const r = mergeCloudFirst(J({ name: 'Trio R Laundry', phone: '0895' }), J({ name: 'Nama lama' }));
  eq(JSON.parse(r.json).name, 'Trio R Laundry'); eq(r.changed, false);
});
t('Pelanggan dikenali dari nomor HP bila tanpa id', () => {
  const r = mergeCloudFirst(J([{ phone: '6281', name: 'Ani' }]), J([{ phone: '6281', name: 'Ani' }, { phone: '6282', name: 'Budi' }]));
  eq(JSON.parse(r.json).length, 2);
});
t('Tidak ada duplikat walau HP punya item ganda', () => {
  const r = mergeCloudFirst(J([n('1')]), J([n('2'), n('2'), n('1')]));
  eq(JSON.parse(r.json).map((x: any) => x.id), ['2', '1']);
});
console.log(`\n${pass} lulus, ${fail} gagal`); process.exit(fail ? 1 : 0);
