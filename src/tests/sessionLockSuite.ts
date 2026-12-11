/** Tes aturan satu nomor satu perangkat. Jalankan: npx --yes tsx src/tests/sessionLockSuite.ts */
import { claimEmployeeSlot, releaseEmployeeSlot, SESSION_IN_USE_MESSAGE, type SessionLockStore } from '../domains/people/sessionLockCore';

interface Row { hash: string; biz: string; subj: string; expires: number; revoked: boolean; dev: string | null }
class Mem implements SessionLockStore {
  rows: Row[] = [];
  add(hash: string, biz: string, subj: string, expires: number, dev: string | null = 'devA_hp_kasir_0001') { this.rows.push({ hash, biz, subj, expires, revoked: false, dev }); }
  async revokeExpired(b: string, s: string, now: Date) { this.rows.filter(r => r.biz === b && r.subj === s && !r.revoked && r.expires <= now.getTime()).forEach(r => (r.revoked = true)); }
  async listActive(b: string, s: string, now: Date) { return this.rows.filter(r => r.biz === b && r.subj === s && !r.revoked && r.expires > now.getTime()).map(r => ({ hash: r.hash, deviceId: r.dev })); }
  async revokeByHash(h: string) { this.rows.filter(r => r.hash === h).forEach(r => (r.revoked = true)); }
  async revokeAll(b: string, s: string, now: Date) { const a = this.rows.filter(r => r.biz === b && r.subj === s && !r.revoked && r.expires > now.getTime()); a.forEach(r => (r.revoked = true)); return a.length; }
}
let pass = 0, fail = 0;
async function t(n: string, f: () => Promise<void>) { try { await f(); pass++; console.log('PASS ', n); } catch (e: any) { fail++; console.log('FAIL ', n, '->', e?.message || e); } }
function eq(a: unknown, b: unknown, m = '') { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`); }

const now = new Date('2026-12-11T08:00:00Z');
const FUT = now.getTime() + 14 * 86400000;
const TRIO = 'biz-trio', BENGKEL = 'biz-bengkel';

(async () => {
  await t('Nomor bebas: boleh login', async () => { const m = new Mem(); eq(await claimEmployeeSlot(m, { businessId: TRIO, subjectId: 'k1', now }), 'FREE'); });
  await t('Nomor sedang dipakai perangkat lain: ditolak', async () => {
    const m = new Mem(); m.add('hpA', TRIO, 'k1', FUT);
    eq(await claimEmployeeSlot(m, { businessId: TRIO, subjectId: 'k1', ownTokenHash: 'desktopB', now }), 'IN_USE');
    eq(await claimEmployeeSlot(m, { businessId: TRIO, subjectId: 'k1', ownTokenHash: null, now }), 'IN_USE');
    eq(m.rows[0].revoked, false, 'perangkat lama tidak terganggu');
  });
  await t('Perangkat yang sama login ulang: boleh, sesi lama diganti', async () => {
    const m = new Mem(); m.add('hpA', TRIO, 'k1', FUT);
    eq(await claimEmployeeSlot(m, { businessId: TRIO, subjectId: 'k1', ownTokenHash: 'hpA', now }), 'FREE');
    eq(m.rows[0].revoked, true);
  });
  await t('Dua kasir berbeda (Trio) bisa login bersamaan di perangkat berbeda', async () => {
    const m = new Mem(); m.add('hpA', TRIO, 'k1', FUT);
    eq(await claimEmployeeSlot(m, { businessId: TRIO, subjectId: 'k2', now }), 'FREE');
  });
  await t('Usaha lain tidak saling mengunci', async () => {
    const m = new Mem(); m.add('hpA', TRIO, 'k1', FUT);
    eq(await claimEmployeeSlot(m, { businessId: BENGKEL, subjectId: 'k1', now }), 'FREE');
  });
  await t('Sesi kedaluwarsa tidak mengunci nomor', async () => {
    const m = new Mem(); m.add('old', TRIO, 'k1', now.getTime() - 1000);
    eq(await claimEmployeeSlot(m, { businessId: TRIO, subjectId: 'k1', now }), 'FREE');
  });
  await t('Logout (sesi dicabut) membebaskan nomor', async () => {
    const m = new Mem(); m.add('hpA', TRIO, 'k1', FUT); await m.revokeByHash('hpA');
    eq(await claimEmployeeSlot(m, { businessId: TRIO, subjectId: 'k1', ownTokenHash: 'desktopB', now }), 'FREE');
  });
  await t('Owner membebaskan: hanya pegawai & usaha itu', async () => {
    const m = new Mem(); m.add('a', TRIO, 'k1', FUT); m.add('b', TRIO, 'k2', FUT); m.add('c', BENGKEL, 'k1', FUT);
    eq(await releaseEmployeeSlot(m, { businessId: TRIO, subjectId: 'k1', now }), 1);
    eq(m.rows.map(r => r.revoked), [true, false, false]);
    eq(await claimEmployeeSlot(m, { businessId: TRIO, subjectId: 'k1', ownTokenHash: 'desktopB', now }), 'FREE');
    eq(await releaseEmployeeSlot(m, { businessId: TRIO, subjectId: 'k1', now }), 0 + 0);
  });
  const HP = 'devA_hp_kasir_0001', DESK = 'devB_desktop_00001';
  await t('KEJADIAN 11 DES: HP yang sama login lagi setelah cookie hilang -> BOLEH', async () => {
    const m = new Mem(); m.add('lama', TRIO, 'k1', FUT, HP);
    eq(await claimEmployeeSlot(m, { businessId: TRIO, subjectId: 'k1', ownTokenHash: null, deviceId: HP, now }), 'FREE');
    eq(m.rows[0].revoked, true, 'sesi lama di HP yang sama diganti');
  });
  await t('KEJADIAN 11 DES: sesi lama tanpa kode perangkat tidak menghalangi', async () => {
    const m = new Mem(); m.add('lama7des', TRIO, 'k1', FUT, null);
    eq(await claimEmployeeSlot(m, { businessId: TRIO, subjectId: 'k1', ownTokenHash: null, deviceId: HP, now }), 'FREE');
  });
  await t('Nomor sama, perangkat BEDA (HP aktif, desktop mencoba) -> DITOLAK', async () => {
    const m = new Mem(); m.add('hp', TRIO, 'k1', FUT, HP);
    eq(await claimEmployeeSlot(m, { businessId: TRIO, subjectId: 'k1', ownTokenHash: null, deviceId: DESK, now }), 'IN_USE');
    eq(m.rows[0].revoked, false, 'HP tidak terganggu');
  });
  await t('Setelah HP Keluar, desktop boleh masuk', async () => {
    const m = new Mem(); m.add('hp', TRIO, 'k1', FUT, HP); await m.revokeByHash('hp');
    eq(await claimEmployeeSlot(m, { businessId: TRIO, subjectId: 'k1', deviceId: DESK, now }), 'FREE');
  });
  await t('Kode perangkat ngawur dianggap tidak ada (tidak bisa menyamar)', async () => {
    const m = new Mem(); m.add('hp', TRIO, 'k1', FUT, HP);
    eq(await claimEmployeeSlot(m, { businessId: TRIO, subjectId: 'k1', deviceId: "x' or 1=1", now }), 'IN_USE');
  });
  await t('Pesan penolakan jelas', async () => {
    if (!/sedang digunakan|sudah login/.test(SESSION_IN_USE_MESSAGE)) throw new Error('pesan');
  });
  console.log(`\n${pass} lulus, ${fail} gagal`); process.exit(fail ? 1 : 0);
})();
