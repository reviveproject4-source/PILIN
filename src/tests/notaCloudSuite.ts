/**
 * Tes: jumlah desimal dan isolasi nota contoh antar usaha.
 * Jalankan: npx --yes tsx src/tests/notaCloudSuite.ts
 */
import { parseQty, formatQty, lineTotal } from '../domains/commerce/quantity';
import { BusinessProfileService } from '../domains/business/businessProfileService';
import { isDemoBusiness } from '../domains/tenant/tenantIsolation';
import { TransactionManagementService } from '../domains/commerce/transactionManagementService';

let pass = 0, fail = 0;
async function t(name: string, fn: () => Promise<void> | void) {
  try { await fn(); pass++; console.log('PASS ', name); }
  catch (e: any) { fail++; console.log('FAIL ', name, '->', e?.message || e); }
}
function eq(a: unknown, b: unknown, msg = '') {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`);
}
const BIZ = '67daa2a8-8715-417c-b688-161912ebaf1d';

(async () => {
  await t('Jumlah desimal: koma/titik, pembulatan, tolak tidak valid', () => {
    eq(parseQty('11,8'), 11.8); eq(parseQty('11.8'), 11.8); eq(parseQty(' 12 '), 12);
    eq(parseQty('0,5'), 0.5); eq(parseQty('2.345'), 2.35);
    eq(parseQty(''), null); eq(parseQty('abc'), null); eq(parseQty('0'), null); eq(parseQty('1,2,3'), null);
    eq(formatQty(11.8), '11,8'); eq(formatQty(12), '12');
    eq(lineTotal(10000, 11.8), 118000); eq(lineTotal(7000, 2.35), 16450);
  });
  await t('Nota contoh tidak dicampur ke usaha sungguhan', () => {
    eq(TransactionManagementService.getRegularTransactions(BIZ).length, 0);
    eq(TransactionManagementService.getRegularTransactions('8ec99d6e-3f6f-47d4-910f-265cfe26c609').length, 0, 'Bengkel juga usaha sungguhan');
    eq(TransactionManagementService.getDepositTopups(BIZ).length, 0);
    eq(TransactionManagementService.getDepositTopups('8ec99d6e-3f6f-47d4-910f-265cfe26c609').length, 0);
    if (TransactionManagementService.getRegularTransactions('demo-tenant').length === 0) throw new Error('demo harus punya contoh');
  });
  await t('Isolasi: profil usaha tidak meminjam profil usaha lain / salinan umum', () => {
    const store = new Map<string, string>();
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        key: (i: number) => Array.from(store.keys())[i] ?? null,
        get length() { return store.size; },
      },
      dispatchEvent: () => true,
    };
    (globalThis as any).localStorage = (globalThis as any).window.localStorage;
    const TRIO = '67daa2a8-8715-417c-b688-161912ebaf1d';
    const BENGKEL = '8ec99d6e-3f6f-47d4-910f-265cfe26c609';
    BusinessProfileService.updateProfile(TRIO, { business_name: 'Trio R Laundry', business_phone: '0895397463215' } as any);
    const keys = Array.from(store.keys()).filter(k => k.startsWith('pilin_business_profile_'));
    eq(keys, [`pilin_business_profile_${TRIO}`], 'hanya kunci Trio yang ditulis');
    const b = BusinessProfileService.getProfile(BENGKEL);
    eq(b.business_id, BENGKEL);
    if ((b as any).business_name === 'Trio R Laundry') throw new Error('Bengkel meminjam profil Trio');
    eq(BusinessProfileService.getProfile(TRIO).business_phone, '0895397463215');
  });
  await t('Isolasi: hanya demo yang dianggap demo', () => {
    eq(isDemoBusiness('demo-tenant'), true); eq(isDemoBusiness(undefined), true);
    eq(isDemoBusiness('67daa2a8-8715-417c-b688-161912ebaf1d'), false);
    eq(isDemoBusiness('8ec99d6e-3f6f-47d4-910f-265cfe26c609'), false);
  });
  console.log(`\n${pass} lulus, ${fail} gagal`);
  process.exit(fail ? 1 : 0);
})();
