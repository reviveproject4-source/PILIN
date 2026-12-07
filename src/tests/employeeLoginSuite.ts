/**
 * Suite uji login pegawai (aturan bisnis R3/R4).
 * Jalankan: npx tsx src/tests/employeeLoginSuite.ts
 * Memakai penyimpanan in-memory, tidak menyentuh database.
 */
import { canRestoreSession } from '../domains/people/sessionRestore';
import assert from 'node:assert/strict';
import {
  AuthEmployee,
  EmployeeAuthStore,
  EmployeeCredentialRow,
  authenticateEmployee,
  changeEmployeePassword,
  resetEmployeePassword,
} from '../domains/people/employeeLoginService';
import {
  MAX_FAILED_ATTEMPTS,
  LOCK_MINUTES,
  defaultPasswordFromPhone,
  hashPassword,
  normalizePhoneLogin,
  canonicalPhone,
  validateNewPassword,
  verifyPasswordHash,
} from '../domains/people/employeeCredentials';

function makeStore(employees: AuthEmployee[]) {
  const creds = new Map<string, EmployeeCredentialRow>();
  const store: EmployeeAuthStore = {
    async findEmployeesByPhoneLogin(n) {
      return employees.filter(e => normalizePhoneLogin(e.phone) === n);
    },
    async findEmployeesByEmail(email) {
      return employees.filter(e => (e.email || '').toLowerCase() === email.toLowerCase());
    },
    async getCredentials(id) {
      return creds.get(id) ?? null;
    },
    async saveCredentials(row) {
      creds.set(row.employee_id, { ...(creds.get(row.employee_id) || {}), ...row });
    },
    async deleteCredentials(id) {
      creds.delete(id);
    },
    async getTenantName(id) {
      return id === 'biz-1' ? 'Usaha Uji' : null;
    },
  };
  return { store, creds };
}

function emp(over: Partial<AuthEmployee> = {}): AuthEmployee {
  return {
    id: 'emp-1',
    business_id: 'biz-1',
    employee_code: 'KASIR-01',
    full_name: 'Yani',
    phone: '0895397463215',
    email: null,
    is_active: true,
    employment_status: 'ACTIVE',
    position_code: 'KASIR',
    position_name: 'Kasir',
    branch_name: 'Pusat',
    ...over,
  };
}

let passed = 0;
const results: string[] = [];
async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    passed++;
    results.push(`PASS  ${name}`);
  } catch (e: any) {
    results.push(`FAIL  ${name}\n      ${e?.message}`);
    process.exitCode = 1;
  }
}

(async () => {
  await test('normalisasi nomor HP: 08..., +62..., 62..., spasi/strip', () => {
    assert.equal(normalizePhoneLogin('0895397463215'), '895397463215');
    assert.equal(normalizePhoneLogin('+62 895-3974-63215'), '895397463215');
    assert.equal(normalizePhoneLogin('62895397463215'), '895397463215');
  });

  await test('nomor baku 628xxxx: tanpa +, spasi, strip', () => {
    assert.equal(canonicalPhone('0895-3974-63215'), '62895397463215');
    assert.equal(canonicalPhone('+62 895-3974-63215'), '62895397463215');
    assert.equal(canonicalPhone('62895397463215'), '62895397463215');
    assert.equal(canonicalPhone(''), '');
  });

  await test('tetap login: owner dipulihkan; pegawai hanya bila aktif, punya sandi sendiri, tidak wajib ganti', () => {
    const ok = { is_active: true, employment_status: 'ACTIVE' };
    assert.equal(canRestoreSession({ role: 'OWNER', subjectType: 'OWNER' }), true);
    assert.equal(canRestoreSession({ role: 'KASIR', subjectType: 'EMPLOYEE', employee: ok, cred: { password_hash: 'x', must_change_password: false } }), true);
    assert.equal(canRestoreSession({ role: 'KASIR', subjectType: 'EMPLOYEE', employee: ok, cred: { password_hash: 'x', must_change_password: true } }), false);
    assert.equal(canRestoreSession({ role: 'KASIR', subjectType: 'EMPLOYEE', employee: ok, cred: null }), false);
    assert.equal(canRestoreSession({ role: 'KASIR', subjectType: 'EMPLOYEE', employee: { is_active: false, employment_status: 'INACTIVE' }, cred: { password_hash: 'x', must_change_password: false } }), false);
    assert.equal(canRestoreSession({ role: 'KASIR', subjectType: 'EMPLOYEE', employee: null, cred: { password_hash: 'x', must_change_password: false } }), false);
    assert.equal(canRestoreSession({ role: 'SUPER_ADMIN', subjectType: 'OWNER' }), false);
  });

  await test('kata sandi awal = 4 digit terakhir HP', () => {
    assert.equal(defaultPasswordFromPhone('0895397463215'), '3215');
    assert.equal(defaultPasswordFromPhone('123'), null);
  });

  await test('hash: bukan teks asli, bisa diverifikasi, sampah ditolak', () => {
    const h = hashPassword('rahasia123');
    assert.notEqual(h, 'rahasia123');
    assert.ok(!h.includes('rahasia123'));
    assert.ok(verifyPasswordHash('rahasia123', h));
    assert.ok(!verifyPasswordHash('salah', h));
    assert.ok(!verifyPasswordHash('x', 'bukan-hash'));
    assert.ok(!verifyPasswordHash('x', null));
    assert.notEqual(hashPassword('rahasia123'), h, 'salt harus acak');
  });

  await test('login pegawai terdaftar dengan HP + 4 digit terakhir -> OK dan wajib ganti sandi', async () => {
    const { store } = makeStore([emp()]);
    const r = await authenticateEmployee(store, '0895397463215', '3215');
    assert.equal(r.status, 'OK');
    if (r.status === 'OK') {
      assert.equal(r.mustChangePassword, true);
      assert.equal(r.businessName, 'Usaha Uji');
      assert.equal(r.employee.position_name, 'Kasir');
    }
  });

  await test('format HP berbeda (+62 / spasi) tetap menemukan pegawai yang sama', async () => {
    const { store } = makeStore([emp()]);
    assert.equal((await authenticateEmployee(store, '+62 895-3974-63215', '3215')).status, 'OK');
    assert.equal((await authenticateEmployee(store, '62895397463215', '3215')).status, 'OK');
  });

  await test('kata sandi bawaan lama (123456, 0505, admin) TIDAK lagi diterima', async () => {
    for (const bad of ['123456', '0505', 'admin', 'marlina', '8131']) {
      const { store } = makeStore([emp()]); // penyimpanan baru agar hitungan kunci tidak ikut berpengaruh
      const r = await authenticateEmployee(store, '0895397463215', bad);
      assert.equal(r.status, 'BAD_PASSWORD', `harus ditolak: ${bad}`);
    }
  });

  await test('nomor tidak terdaftar -> NOT_FOUND (bukan error)', async () => {
    const { store } = makeStore([emp()]);
    assert.equal((await authenticateEmployee(store, '081200000000', '0000')).status, 'NOT_FOUND');
    assert.equal((await authenticateEmployee(store, '123', '3215')).status, 'NOT_FOUND');
    assert.equal((await authenticateEmployee(store, '', '3215')).status, 'NOT_FOUND');
  });

  await test('pegawai nonaktif / resign -> INACTIVE', async () => {
    const { store } = makeStore([emp({ is_active: false, employment_status: 'RESIGNED' })]);
    assert.equal((await authenticateEmployee(store, '0895397463215', '3215')).status, 'INACTIVE');
  });

  await test('dua pegawai aktif dengan HP sama -> AMBIGUOUS (tidak menebak)', async () => {
    const { store } = makeStore([emp(), emp({ id: 'emp-2', employee_code: 'KASIR-02' })]);
    assert.equal((await authenticateEmployee(store, '0895397463215', '3215')).status, 'AMBIGUOUS');
  });

  await test('salah sandi: sisa percobaan berkurang, lalu terkunci di percobaan ke-5', async () => {
    const { store } = makeStore([emp()]);
    const now = new Date('2026-12-07T10:00:00Z');
    for (let i = 1; i < MAX_FAILED_ATTEMPTS; i++) {
      const r = await authenticateEmployee(store, '0895397463215', 'salah', now);
      assert.equal(r.status, 'BAD_PASSWORD');
      if (r.status === 'BAD_PASSWORD') assert.equal(r.attemptsLeft, MAX_FAILED_ATTEMPTS - i);
    }
    const last = await authenticateEmployee(store, '0895397463215', 'salah', now);
    assert.equal(last.status, 'LOCKED');
  });

  await test('saat terkunci, sandi BENAR pun ditolak; setelah masa kunci lewat bisa masuk lagi', async () => {
    const { store } = makeStore([emp()]);
    const t0 = new Date('2026-12-07T10:00:00Z');
    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) await authenticateEmployee(store, '0895397463215', 'salah', t0);
    const during = await authenticateEmployee(store, '0895397463215', '3215', new Date(t0.getTime() + 60_000));
    assert.equal(during.status, 'LOCKED');
    const after = await authenticateEmployee(
      store,
      '0895397463215',
      '3215',
      new Date(t0.getTime() + (LOCK_MINUTES + 1) * 60_000)
    );
    assert.equal(after.status, 'OK');
  });

  await test('login berhasil mereset hitungan salah', async () => {
    const { store, creds } = makeStore([emp()]);
    await authenticateEmployee(store, '0895397463215', 'salah');
    await authenticateEmployee(store, '0895397463215', 'salah');
    assert.equal(creds.get('emp-1')?.failed_login_attempts, 2);
    await authenticateEmployee(store, '0895397463215', '3215');
    assert.equal(creds.get('emp-1')?.failed_login_attempts, 0);
  });

  await test('ganti sandi: ditolak bila lemah / sama dengan sandi awal / sama dengan HP / sandi lama salah', async () => {
    const { store } = makeStore([emp()]);
    assert.equal((await changeEmployeePassword(store, '0895397463215', '3215', '123')).success, false);
    assert.equal((await changeEmployeePassword(store, '0895397463215', '3215', '3215')).success, false);
    assert.equal((await changeEmployeePassword(store, '0895397463215', '3215', '0895397463215')).success, false);
    assert.equal((await changeEmployeePassword(store, '0895397463215', '3215', 'aaaaaaaa')).success, false);
    assert.equal((await changeEmployeePassword(store, '0895397463215', 'salah', 'SandiBaru77')).success, false);
  });

  await test('ganti sandi sukses: sandi baru dipakai, sandi awal tidak berlaku lagi, tidak wajib ganti lagi', async () => {
    const { store, creds } = makeStore([emp()]);
    const c = await changeEmployeePassword(store, '0895397463215', '3215', 'SandiBaru77');
    assert.equal(c.success, true);
    assert.ok(creds.get('emp-1')?.password_hash?.startsWith('scrypt$'));
    assert.ok(!JSON.stringify(creds.get('emp-1')).includes('SandiBaru77'), 'sandi tidak boleh tersimpan polos');
    assert.equal((await authenticateEmployee(store, '0895397463215', '3215')).status, 'BAD_PASSWORD');
    const ok = await authenticateEmployee(store, '0895397463215', 'SandiBaru77');
    assert.equal(ok.status, 'OK');
    if (ok.status === 'OK') assert.equal(ok.mustChangePassword, false);
  });

  await test('owner mereset sandi pegawai -> kembali ke 4 digit terakhir dan wajib ganti', async () => {
    const { store } = makeStore([emp()]);
    await changeEmployeePassword(store, '0895397463215', '3215', 'SandiBaru77');
    await resetEmployeePassword(store, 'emp-1');
    const r = await authenticateEmployee(store, '0895397463215', '3215');
    assert.equal(r.status, 'OK');
    if (r.status === 'OK') assert.equal(r.mustChangePassword, true);
  });

  await test('login dengan email (jika pegawai punya email)', async () => {
    const { store } = makeStore([emp({ email: 'Yani@Contoh.com' })]);
    assert.equal((await authenticateEmployee(store, 'yani@contoh.com', '3215')).status, 'OK');
  });

  await test('validateNewPassword: aturan dasar', () => {
    assert.equal(validateNewPassword('Abcd1234', '0895397463215'), null);
    assert.ok(validateNewPassword('abc', '0895397463215'));
  });

  console.log(results.join('\n'));
  console.log(`\n${passed}/${results.length} lulus`);
})();
