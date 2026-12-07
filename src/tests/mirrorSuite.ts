/**
 * Tes logika cermin data per usaha (tanpa database).
 * Jalankan: npx --yes tsx src/tests/mirrorSuite.ts
 */
import { mirrorPush, mirrorPullAll, type MirrorStore, type MirrorStoredRow } from '../domains/sync/mirrorCore';
import { MAX_MIRROR_BYTES, canonicalJson, collectionFromKey, isEmptyPayloadJson, localKeyFor } from '../domains/sync/mirrorShared';

class MemoryStore implements MirrorStore {
  rows = new Map<string, MirrorStoredRow>();
  history: Array<{ b: string; c: string; rev: number }> = [];
  private k = (b: string, c: string) => `${b}|${c}`;
  async get(b: string, c: string) { return this.rows.get(this.k(b, c)) ?? null; }
  async insert(b: string, c: string, p: string) {
    if (this.rows.has(this.k(b, c))) return false;
    this.rows.set(this.k(b, c), { rev: 1, payloadJson: p, updatedAt: 'now' });
    return true;
  }
  async updateIfRev(b: string, c: string, exp: number, p: string) {
    const r = this.rows.get(this.k(b, c));
    if (!r || r.rev !== exp) return false;
    this.rows.set(this.k(b, c), { rev: exp + 1, payloadJson: p, updatedAt: 'now' });
    return true;
  }
  async archive(b: string, c: string, rev: number) { this.history.push({ b, c, rev }); }
  async prune() {}
  async listAll(b: string) {
    return [...this.rows.entries()]
      .filter(([k]) => k.startsWith(b + '|'))
      .map(([k, v]) => ({ collection: k.split('|')[1], ...v }));
  }
}

let pass = 0, fail = 0;
async function t(name: string, fn: () => Promise<void> | void) {
  try { await fn(); pass++; console.log('PASS ', name); }
  catch (e: any) { fail++; console.log('FAIL ', name, '->', e?.message || e); }
}
function eq(a: unknown, b: unknown, msg = '') {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} diharapkan ${JSON.stringify(b)} dapat ${JSON.stringify(a)}`);
}

const A = 'c14ab9ec-50bf-41c3-8e81-7304abb81c1c';
const B = '817433de-388e-4e77-bea5-176ca7bed5f9';
const customers = JSON.stringify([{ id: 'c1', name: 'Bu Sonya' }]);

(async () => {
  await t('simpan pertama -> rev 1, bisa dibaca kembali', async () => {
    const s = new MemoryStore();
    eq(await mirrorPush(s, { businessId: A, collection: 'pilin_kasir_customers', payloadJson: customers, baseRev: 0 }), { ok: true, rev: 1 });
    const all = await mirrorPullAll(s, A);
    eq(all.length, 1); eq(all[0].collection, 'pilin_kasir_customers'); eq(all[0].payloadJson, customers);
  });

  await t('ISOLASI: data usaha A tidak terlihat dari usaha B', async () => {
    const s = new MemoryStore();
    await mirrorPush(s, { businessId: A, collection: 'pilin_transactions', payloadJson: JSON.stringify([{ id: 't1', total: 50000 }]), baseRev: 0 });
    eq((await mirrorPullAll(s, B)).length, 0, 'B harus kosong');
    eq((await mirrorPullAll(s, A)).length, 1, 'A harus ada');
  });

  await t('ISOLASI: usaha B menulis koleksi sama tidak menimpa usaha A', async () => {
    const s = new MemoryStore();
    await mirrorPush(s, { businessId: A, collection: 'pilin_transactions', payloadJson: JSON.stringify([{ id: 'A1' }]), baseRev: 0 });
    await mirrorPush(s, { businessId: B, collection: 'pilin_transactions', payloadJson: JSON.stringify([{ id: 'B1' }]), baseRev: 0 });
    eq(JSON.parse((await mirrorPullAll(s, A))[0].payloadJson), [{ id: 'A1' }]);
    eq(JSON.parse((await mirrorPullAll(s, B))[0].payloadJson), [{ id: 'B1' }]);
  });

  await t('update dengan baseRev benar -> rev naik dan versi lama diarsipkan', async () => {
    const s = new MemoryStore();
    await mirrorPush(s, { businessId: A, collection: 'pilin_master_catalog', payloadJson: JSON.stringify([{ id: 1 }]), baseRev: 0 });
    eq(await mirrorPush(s, { businessId: A, collection: 'pilin_master_catalog', payloadJson: JSON.stringify([{ id: 1 }, { id: 2 }]), baseRev: 1 }), { ok: true, rev: 2 });
    eq(s.history.length, 1); eq(s.history[0].rev, 1);
  });

  await t('baseRev ketinggalan -> CONFLICT, data server tidak berubah', async () => {
    const s = new MemoryStore();
    await mirrorPush(s, { businessId: A, collection: 'pilin_kasir_customers', payloadJson: customers, baseRev: 0 });
    await mirrorPush(s, { businessId: A, collection: 'pilin_kasir_customers', payloadJson: JSON.stringify([{ id: 'x' }]), baseRev: 1 });
    const r = await mirrorPush(s, { businessId: A, collection: 'pilin_kasir_customers', payloadJson: JSON.stringify([{ id: 'basi' }]), baseRev: 1 });
    eq(r, { ok: false, reason: 'CONFLICT', serverRev: 2 });
    eq(JSON.parse((await mirrorPullAll(s, A))[0].payloadJson), [{ id: 'x' }]);
  });

  await t('overwrite=true boleh menimpa saat konflik (pilihan eksplisit pemilik)', async () => {
    const s = new MemoryStore();
    await mirrorPush(s, { businessId: A, collection: 'pilin_kasir_customers', payloadJson: customers, baseRev: 0 });
    const r = await mirrorPush(s, { businessId: A, collection: 'pilin_kasir_customers', payloadJson: JSON.stringify([{ id: 'baru' }]), baseRev: 0, overwrite: true });
    eq(r, { ok: true, rev: 2 });
  });

  await t('PERLINDUNGAN: browser kosong tidak boleh menimpa data server', async () => {
    const s = new MemoryStore();
    await mirrorPush(s, { businessId: A, collection: 'pilin_transactions', payloadJson: JSON.stringify([{ id: 't1' }]), baseRev: 0 });
    for (const empty of ['[]', '{}']) {
      const r = await mirrorPush(s, { businessId: A, collection: 'pilin_transactions', payloadJson: empty, baseRev: 1 });
      eq(r, { ok: false, reason: 'EMPTY_OVERWRITE_BLOCKED', serverRev: 1 });
    }
    eq(JSON.parse((await mirrorPullAll(s, A))[0].payloadJson), [{ id: 't1' }]);
  });

  await t('PERLINDUNGAN: bahkan overwrite=true tidak boleh mengosongkan data server', async () => {
    const s = new MemoryStore();
    await mirrorPush(s, { businessId: A, collection: 'pilin_transactions', payloadJson: JSON.stringify([{ id: 't1' }]), baseRev: 0 });
    const r = await mirrorPush(s, { businessId: A, collection: 'pilin_transactions', payloadJson: '[]', baseRev: 1, overwrite: true });
    eq(r.ok, false);
  });

  await t('data kosong sebagai simpanan pertama tidak membuat baris', async () => {
    const s = new MemoryStore();
    eq(await mirrorPush(s, { businessId: A, collection: 'pilin_expenses', payloadJson: '[]', baseRev: 0 }), { ok: true, rev: 0 });
    eq((await mirrorPullAll(s, A)).length, 0);
  });

  await t('koleksi di luar daftar ditolak', async () => {
    const s = new MemoryStore();
    eq((await mirrorPush(s, { businessId: A, collection: 'pilin_saved_pwd_0812', payloadJson: '[1]', baseRev: 0 })).ok, false);
    eq((await mirrorPush(s, { businessId: A, collection: '../etc/passwd', payloadJson: '[1]', baseRev: 0 })).ok, false);
  });

  await t('JSON rusak / bukan objek ditolak', async () => {
    const s = new MemoryStore();
    for (const bad of ['{rusak', '"teks"', '123', 'null']) {
      eq((await mirrorPush(s, { businessId: A, collection: 'pilin_expenses', payloadJson: bad, baseRev: 0 })).ok, false, bad);
    }
  });

  await t('ukuran melebihi batas ditolak', async () => {
    const s = new MemoryStore();
    const big = JSON.stringify([{ x: 'a'.repeat(MAX_MIRROR_BYTES + 10) }]);
    eq(await mirrorPush(s, { businessId: A, collection: 'pilin_transactions', payloadJson: big, baseRev: 0 }), { ok: false, reason: 'TOO_LARGE' });
  });

  await t('collectionFromKey: hanya kunci dengan businessId PERSIS', () => {
    eq(collectionFromKey(localKeyFor('pilin_kasir_customers', A), A), 'pilin_kasir_customers');
    eq(collectionFromKey(localKeyFor('pilin_kasir_customers', B), A), null, 'usaha lain');
    eq(collectionFromKey('pilin_kasir_customers_master', A), null, 'master');
    eq(collectionFromKey('pilin_kasir_customers_default', A), null, 'default');
    eq(collectionFromKey('pilin_kasir_customers_global_backup', A), null, 'backup global');
    eq(collectionFromKey('pilin_saved_pwd_0812', A), null, 'sandi tersimpan tidak pernah dicerminkan');
    eq(collectionFromKey(null, A), null);
  });

  await t('isEmptyPayloadJson', () => {
    for (const e of [null, undefined, '', '  ', 'null', '[]', '{}', ' [ ] ']) eq(isEmptyPayloadJson(e as any), true, String(e));
    for (const f of ['[1]', '{"a":1}', '0', 'abc']) eq(isEmptyPayloadJson(f), false, f);
  });

  await t('canonicalJson: urutan kunci tidak memengaruhi perbandingan', () => {
    eq(canonicalJson('{"b":1,"a":{"d":2,"c":3}}'), canonicalJson('{"a":{"c":3,"d":2},"b":1}'));
    eq(canonicalJson('[{"x":1,"y":2}]') === canonicalJson('[{"y":2,"x":1}]'), true);
    eq(canonicalJson('[1,2]') === canonicalJson('[2,1]'), false, 'urutan array tetap bermakna');
  });

  console.log(`\n${pass}/${pass + fail} lulus`);
  process.exit(fail === 0 ? 0 : 1);
})();
