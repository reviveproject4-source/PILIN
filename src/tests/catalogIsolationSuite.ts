/** Tes isolasi layanan antar usaha (satu HP untuk Trio & Bengkel). Jalankan: npx --yes tsx src/tests/catalogIsolationSuite.ts */
const store = new Map<string, string>();
(globalThis as any).window = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); }, key: (i: number) => Array.from(store.keys())[i] ?? null, get length() { return store.size; } }, dispatchEvent: () => true };
(globalThis as any).localStorage = (globalThis as any).window.localStorage;
import { ServiceCatalogService } from '../domains/catalog/serviceCatalogService';
let pass = 0, fail = 0;
function t(n: string, f: () => void) { try { f(); pass++; console.log('PASS ', n); } catch (e: any) { fail++; console.log('FAIL ', n, '->', e?.message || e); } }
function eq(a: unknown, b: unknown, m = '') { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`); }
const TRIO = '67daa2a8-8715-417c-b688-161912ebaf1d', BENGKEL = '8ec99d6e-3f6f-47d4-910f-265cfe26c609';
const item = (id: string, biz: string, nama: string) => ({ id, sku: id, nama, business_id: biz, base_harga: 1000, hpp: 0, item_type: 'SERVICE', pricing_unit: 'pcs' });
function reset() { store.clear(); (ServiceCatalogService as any).tenantCatalogs?.clear?.(); }

t('Trio hanya melihat layanan Trio walau HP terakhir di-setup untuk Bengkel', () => {
  reset();
  store.set('pilin_tenant_onboarding', JSON.stringify({ businessId: BENGKEL }));
  store.set(`pilin_master_catalog_${TRIO}`, JSON.stringify([item('t1', TRIO, 'Cuci Kiloan')]));
  store.set(`pilin_master_catalog_${BENGKEL}`, JSON.stringify([item('b1', BENGKEL, 'Sol Sepatu')]));
  eq(ServiceCatalogService.getMasterCatalog(TRIO).map(i => i.nama), ['Cuci Kiloan']);
  eq(ServiceCatalogService.getMasterCatalog(BENGKEL).map(i => i.nama), ['Sol Sepatu']);
});
t('Kunci lama berisi layanan Trio TIDAK terbawa ke Bengkel', () => {
  reset();
  store.set('pilin_master_catalog', JSON.stringify([item('t1', TRIO, 'Cuci Kiloan'), item('x9', 'lain', 'Setrika'), item('b1', BENGKEL, 'Sol Sepatu')]));
  eq(ServiceCatalogService.getMasterCatalog(BENGKEL).map(i => i.nama), ['Sol Sepatu']);
});
t('Bengkel kosong tidak lagi diisi layanan laundry contoh', () => {
  reset();
  eq(ServiceCatalogService.getMasterCatalog(BENGKEL).length, 0);
});
t('Layanan milik usaha lain yang terselip di kunci Trio dibuang', () => {
  reset();
  store.set(`pilin_master_catalog_${TRIO}`, JSON.stringify([item('t1', TRIO, 'Cuci'), item('b1', BENGKEL, 'Sol')]));
  eq(ServiceCatalogService.getMasterCatalog(TRIO).map(i => i.nama), ['Cuci']);
});
t('Ubah stok di Trio tidak menyentuh Bengkel', () => {
  reset();
  store.set(`pilin_master_catalog_${TRIO}`, JSON.stringify([item('s1', TRIO, 'Parfum')]));
  store.set(`pilin_master_catalog_${BENGKEL}`, JSON.stringify([item('s1', BENGKEL, 'Parfum B')]));
  ServiceCatalogService.updateMasterService('s1', { stock_qty: 5 } as any, TRIO);
  eq(JSON.parse(store.get(`pilin_master_catalog_${BENGKEL}`)!)[0].stock_qty, undefined);
  eq(JSON.parse(store.get(`pilin_master_catalog_${TRIO}`)!)[0].stock_qty, 5);
});
console.log(`\n${pass} lulus, ${fail} gagal`); process.exit(fail ? 1 : 0);
