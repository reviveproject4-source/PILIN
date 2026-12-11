/**
 * Tes link nota konsumen (tanpa database).
 * Jalankan: npx --yes tsx src/tests/notaShareSuite.ts
 */
import { cleanupExpiredShares, createOrUpdateShare, refreshShareState, readShare, type NotaShareStore, type ShareRow } from '../domains/commerce/notaShareCore';
import { isEligibleForNotaLink, buildSnapshot, generateShareToken, isValidShareToken, parsePhotoDataUrl, firstName, NOTA_PHOTO_MAX_BYTES } from '../domains/commerce/notaShare';

class MemStore implements NotaShareStore {
  rows = new Map<string, ShareRow>();
  files = new Map<string, Buffer>();
  async getByNota(b: string, n: string) { return [...this.rows.values()].find(r => r.business_id === b && r.nota_id === n) ?? null; }
  async getByToken(t: string) { return this.rows.get(t) ?? null; }
  async upsert(row: ShareRow) { const ex = await this.getByNota(row.business_id, row.nota_id); if (ex && ex.token !== row.token) this.rows.delete(ex.token); this.rows.set(row.token, row); }
  async updateSnapshot(t: string, s: any) { const r = this.rows.get(t)!; this.rows.set(t, { ...r, snapshot: s }); }
  async uploadPhoto(p: string, b: Buffer) { this.files.set(p, b); }
  async signedPhotoUrl(p: string) { return this.files.has(p) ? `https://signed.example/${p}?t=1` : null; }
  async listExpired(now: Date, limit: number) { return [...this.rows.values()].filter(r => Date.parse(r.expires_at) <= now.getTime()).slice(0, limit); }
  async deleteExpired(tokens: string[], paths: string[]) { tokens.forEach(t => this.rows.delete(t)); paths.forEach(p => this.files.delete(p)); }
}

let pass = 0, fail = 0;
async function t(name: string, fn: () => Promise<void> | void) {
  try { await fn(); pass++; console.log('PASS ', name); } catch (e: any) { fail++; console.log('FAIL ', name, '->', e?.message || e); }
}
function eq(a: unknown, b: unknown, msg = '') { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`); }

const jpegBytes = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7)]);
const JPEG = 'data:image/jpeg;base64,' + jpegBytes.toString('base64');
const TRIO = '67daa2a8-8715-417c-b688-161912ebaf1d';
const BENGKEL = '8ec99d6e-3f6f-47d4-910f-265cfe26c609';
const nota = {
  id: 'NOT-2026-0896', customer: 'Bu Ani Wijaya', phone: '6281234567890', customerAddress: 'Jl. Rahasia 12', date: '2026-12-11T05:00:00Z',
  total: 413000, dp_amount: 0, remaining_amount: 413000, payment_type: 'DP', pay_on_pickup: true, status: 'DP_PAID',
  items: [{ service: 'Cuci Bed Cover', qty: 11.8, pricing_unit: 'kg', price: 35000, subtotal: 413000 }],
} as any;

(async () => {
  await t('Token: 128 bit, valid, tidak berulang', () => {
    const set = new Set<string>();
    for (let i = 0; i < 2000; i++) { const x = generateShareToken(); if (!isValidShareToken(x)) throw new Error('tidak valid ' + x); set.add(x); }
    eq(set.size, 2000);
    eq(generateShareToken().length, 22);
  });
  await t('Token ngawur ditolak (cegah tebakan/injeksi)', () => {
    for (const bad of ['', 'abc', 'a'.repeat(21), "x'; drop table--aaaaaaaaaaaaaaaaaaaa", '../../etc/passwd', null, undefined, 123]) eq(isValidShareToken(bad as any), false, String(bad));
  });
  await t('Ringkasan aman: tanpa telepon, alamat, nama lengkap', () => {
    const s = buildSnapshot('Trio R Laundry', nota);
    const json = JSON.stringify(s);
    for (const secret of ['6281234567890', 'Rahasia', 'Wijaya', 'phone', 'customerAddress']) if (json.includes(secret)) throw new Error('bocor: ' + secret);
    eq(s.customer_first_name, 'Ani'); eq(s.total, 413000); eq(s.remaining, 413000); eq(s.state, 'BAYAR_SAAT_DIAMBIL'); eq(s.items[0].qty, 11.8);
  });
  await t('Nama depan: sapaan dibuang', () => { eq(firstName('Kak Tes Jemput'), 'Tes'); eq(firstName('Pak cece'), 'cece'); eq(firstName(''), ''); });
  await t('Foto: hanya JPEG asli di bawah batas', () => {
    eq(parsePhotoDataUrl(JPEG).ok, true);
    eq((parsePhotoDataUrl('data:image/png;base64,AAAA') as any).reason, 'BAD_FORMAT');
    eq((parsePhotoDataUrl('data:image/jpeg;base64,' + Buffer.from('bukan jpeg').toString('base64')) as any).reason, 'NOT_JPEG');
    const big = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(NOTA_PHOTO_MAX_BYTES + 10)]).toString('base64');
    eq((parsePhotoDataUrl(big) as any).reason, 'TOO_LARGE');
    eq((parsePhotoDataUrl(null) as any).reason, 'NO_PHOTO');
  });
  const now = new Date('2026-12-10T12:00:00Z');
  await t('Buat link: foto tersimpan di folder usaha, link pilin.id, berlaku 30 hari', async () => {
    const st = new MemStore();
    const r = await createOrUpdateShare(st, { businessId: TRIO, businessName: 'Trio R Laundry', nota, photoDataUrl: JPEG, now });
    if (!r.ok) throw new Error('gagal ' + r.reason);
    if (!/^https:\/\/pilin\.id\/n\/[A-Za-z0-9_-]{22}$/.test(r.url)) throw new Error('url ' + r.url);
    const row = [...st.rows.values()][0];
    eq(row.photo_path, `${TRIO}/${r.token}.jpg`);
    eq(new Date(row.expires_at).toISOString(), '2027-01-09T12:00:00.000Z');
  });
  await t('Kirim ulang nota yang sama: link tetap sama (tidak numpuk)', async () => {
    const st = new MemStore();
    const a = await createOrUpdateShare(st, { businessId: TRIO, businessName: 'X', nota, photoDataUrl: JPEG, now });
    const b = await createOrUpdateShare(st, { businessId: TRIO, businessName: 'X', nota, photoDataUrl: JPEG, now });
    if (!a.ok || !b.ok) throw new Error('gagal'); eq(a.token, b.token); eq(st.rows.size, 1); eq(st.files.size, 1);
  });
  await t('Nomor nota sama di usaha lain = link terpisah (isolasi)', async () => {
    const st = new MemStore();
    const a = await createOrUpdateShare(st, { businessId: TRIO, businessName: 'Trio', nota, photoDataUrl: JPEG, now });
    const b = await createOrUpdateShare(st, { businessId: BENGKEL, businessName: 'Bengkel', nota, photoDataUrl: JPEG, now });
    if (!a.ok || !b.ok) throw new Error('gagal');
    if (a.token === b.token) throw new Error('token sama'); eq(st.rows.size, 2);
    const ra = await readShare(st, a.token, now); eq((ra as any).snapshot.business_name, 'Trio');
    const rb = await readShare(st, b.token, now); eq((rb as any).snapshot.business_name, 'Bengkel');
  });
  await t('Baca: kode benar tampil, ngawur/tidak ada = tidak ditemukan, lewat 30 hari = berakhir', async () => {
    const st = new MemStore();
    const r = await createOrUpdateShare(st, { businessId: TRIO, businessName: 'Trio', nota, photoDataUrl: JPEG, now });
    if (!r.ok) throw new Error('gagal');
    const ok = await readShare(st, r.token, new Date('2026-12-11T00:00:00Z')); eq(ok.status, 'OK'); if (ok.status === 'OK' && !ok.photoUrl) throw new Error('foto tidak ada');
    eq((await readShare(st, 'A'.repeat(22), now)).status, 'NOT_FOUND');
    eq((await readShare(st, "'; select 1;--", now)).status, 'NOT_FOUND');
    eq((await readShare(st, r.token, new Date('2027-01-09T12:00:01Z'))).status, 'EXPIRED');
    const expired = await readShare(st, r.token, new Date('2027-01-10T00:00:00Z'));
    if (JSON.stringify(expired).includes('Trio') || JSON.stringify(expired).includes('413')) throw new Error('berakhir tapi membocorkan isi');
  });
  await t('Pembersihan: link berakhir ikut menghapus foto saat ada pembuatan link baru', async () => {
    const st = new MemStore();
    const old = await createOrUpdateShare(st, { businessId: TRIO, businessName: 'T', nota: { ...nota, id: 'N-OLD' }, photoDataUrl: JPEG, now: new Date('2026-01-01T00:00:00Z') });
    if (!old.ok) throw new Error('gagal'); eq(st.files.size, 1);
    await createOrUpdateShare(st, { businessId: TRIO, businessName: 'T', nota: { ...nota, id: 'N-NEW' }, photoDataUrl: JPEG, now });
    eq(st.rows.size, 1); eq(st.files.size, 1); eq([...st.rows.values()][0].nota_id, 'N-NEW');
  });
  await t('Status ikut berubah: lunas dan dibatalkan', async () => {
    const st = new MemStore();
    const r = await createOrUpdateShare(st, { businessId: TRIO, businessName: 'Trio', nota, photoDataUrl: JPEG, now });
    if (!r.ok) throw new Error('gagal');
    await refreshShareState(st, { businessId: TRIO, businessName: 'Trio', nota: { ...nota, remaining_amount: 0, status: 'COMPLETED' } });
    let x: any = await readShare(st, r.token, now); eq(x.snapshot.state, 'LUNAS'); eq(x.snapshot.paid, 413000); eq(x.snapshot.remaining, 0);
    await refreshShareState(st, { businessId: TRIO, businessName: 'Trio', nota: { ...nota, status: 'CANCELLED' } });
    x = await readShare(st, r.token, now); eq(x.snapshot.state, 'DIBATALKAN');
    eq((await refreshShareState(st, { businessId: BENGKEL, businessName: 'B', nota })).updated, false, 'usaha lain tidak bisa mengubah');
  });
  await t('Tanpa foto / foto rusak: link TETAP dibuat (tanpa foto) agar konsumen bisa lihat proses', async () => {
    const st = new MemStore();
    const a = await createOrUpdateShare(st, { businessId: TRIO, businessName: 'T', nota, photoDataUrl: undefined, now });
    const b = await createOrUpdateShare(st, { businessId: TRIO, businessName: 'T', nota: { ...nota, id: 'N2' }, photoDataUrl: 'data:image/png;base64,AAAA', now });
    if (!a.ok || !b.ok) throw new Error('link tidak dibuat');
    eq(st.rows.size, 2); eq(st.files.size, 0);
    const r: any = await readShare(st, a.token, now); eq(r.status, 'OK'); eq(r.photoUrl, null); eq(r.notaId, nota.id); eq(r.businessId, TRIO);
  });
  await t('Kirim ulang tanpa foto tidak menghapus foto yang sudah ada', async () => {
    const st = new MemStore();
    const a = await createOrUpdateShare(st, { businessId: TRIO, businessName: 'T', nota, photoDataUrl: JPEG, now });
    await createOrUpdateShare(st, { businessId: TRIO, businessName: 'T', nota, photoDataUrl: null, now });
    if (!a.ok) throw new Error('x'); const r: any = await readShare(st, a.token, now); if (!r.photoUrl) throw new Error('foto hilang');
  });
  await t('Nota lama (sebelum 11 Des atau tanpa tanggal) tidak pernah mendapat link', async () => {
    const st = new MemStore();
    for (const d of ['2026-12-10', '2026-11-20', undefined, '', 'bukan tanggal']) {
      const r = await createOrUpdateShare(st, { businessId: TRIO, businessName: 'T', nota: { ...nota, date: d as any }, photoDataUrl: JPEG, now });
      eq(r.ok, false, String(d));
    }
    eq(st.rows.size, 0); eq(st.files.size, 0, 'tidak ada foto terunggah');
    eq(isEligibleForNotaLink({ date: '2026-12-11' }), true); eq(isEligibleForNotaLink({ date: '2027-01-02T03:00:00Z' }), true);
  });
  await t('Pembersihan harian: hanya link lewat 30 hari yang dihapus, link aktif tetap', async () => {
    const st = new MemStore();
    for (let i = 0; i < 120; i++) await createOrUpdateShare(st, { businessId: TRIO, businessName: 'T', nota: { ...nota, id: 'OLD-' + i }, photoDataUrl: JPEG, now: new Date('2026-12-11T01:00:00Z') });
    const fresh = await createOrUpdateShare(st, { businessId: TRIO, businessName: 'T', nota: { ...nota, id: 'NEW' }, photoDataUrl: JPEG, now: new Date('2027-01-05T00:00:00Z') });
    const n = await cleanupExpiredShares(st, new Date('2027-01-11T00:00:00Z'));
    eq(st.rows.size, 1); eq(st.files.size, 1); if (!fresh.ok) throw new Error('x'); eq(st.rows.has(fresh.token), true);
    if (n < 70) throw new Error('terhapus terlalu sedikit ' + n);
    eq(await cleanupExpiredShares(st, new Date('2027-01-11T00:00:00Z')), 0, 'aman diulang');
  });
  console.log(`\n${pass} lulus, ${fail} gagal`);
  process.exit(fail ? 1 : 0);
})();
