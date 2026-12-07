import type { SupabaseClient } from '@supabase/supabase-js';
import {
  MAX_FAILED_ATTEMPTS,
  defaultPasswordFromPhone,
  hashPassword,
  isLocked,
  nextFailureState,
  normalizePhoneLogin,
  safeEqual,
  validateNewPassword,
  verifyPasswordHash,
} from './employeeCredentials';

/**
 * Login pegawai berbasis database (sumber data tunggal = tabel employees + employee_credentials).
 * Tidak membaca file JSON, localStorage, ataupun data dari browser.
 */

export interface AuthEmployee {
  id: string;
  business_id: string;
  employee_code: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  is_active: boolean;
  employment_status: string;
  position_code: string | null;
  position_name: string | null;
  branch_name: string | null;
}

export interface EmployeeCredentialRow {
  employee_id: string;
  business_id: string;
  password_hash?: string | null;
  must_change_password?: boolean;
  failed_login_attempts?: number;
  locked_until?: string | null;
  last_login_at?: string | null;
  password_changed_at?: string | null;
}

export interface EmployeeAuthStore {
  findEmployeesByPhoneLogin(phoneLogin: string): Promise<AuthEmployee[]>;
  findEmployeesByEmail(email: string): Promise<AuthEmployee[]>;
  getCredentials(employeeId: string): Promise<EmployeeCredentialRow | null>;
  saveCredentials(row: EmployeeCredentialRow): Promise<void>;
  deleteCredentials(employeeId: string): Promise<void>;
  getTenantName(businessId: string): Promise<string | null>;
}

export type EmployeeAuthResult =
  | { status: 'NOT_FOUND' }
  | { status: 'INACTIVE' }
  | { status: 'AMBIGUOUS' }
  | { status: 'LOCKED'; lockedUntil: string; employee: AuthEmployee }
  | { status: 'BAD_PASSWORD'; attemptsLeft: number; employee: AuthEmployee }
  | { status: 'OK'; employee: AuthEmployee; mustChangePassword: boolean; businessName: string | null };

export async function authenticateEmployee(
  store: EmployeeAuthStore,
  identifier: string,
  password: string,
  now: Date = new Date()
): Promise<EmployeeAuthResult> {
  const id = (identifier || '').trim();
  const pw = (password || '').trim();
  if (!id || !pw) return { status: 'NOT_FOUND' };

  let candidates: AuthEmployee[] = [];
  if (id.includes('@')) {
    candidates = await store.findEmployeesByEmail(id.toLowerCase());
  } else {
    const norm = normalizePhoneLogin(id);
    if (norm.length < 8) return { status: 'NOT_FOUND' };
    candidates = await store.findEmployeesByPhoneLogin(norm);
  }

  if (candidates.length === 0) return { status: 'NOT_FOUND' };

  const active = candidates.filter(e => e.is_active && e.employment_status === 'ACTIVE');
  if (active.length === 0) return { status: 'INACTIVE' };
  if (active.length > 1) return { status: 'AMBIGUOUS' };

  const employee = active[0];
  const cred = await store.getCredentials(employee.id);

  if (isLocked(cred?.locked_until, now)) {
    return { status: 'LOCKED', lockedUntil: cred!.locked_until as string, employee };
  }

  let passwordOk = false;
  if (cred?.password_hash) {
    passwordOk = verifyPasswordHash(pw, cred.password_hash);
  } else {
    const def = defaultPasswordFromPhone(employee.phone);
    passwordOk = !!def && safeEqual(def, pw);
  }

  if (!passwordOk) {
    const state = nextFailureState(cred?.failed_login_attempts ?? 0, now);
    await store.saveCredentials({
      employee_id: employee.id,
      business_id: employee.business_id,
      failed_login_attempts: state.attempts,
      locked_until: state.lockedUntil,
    });
    if (state.lockedUntil) {
      return { status: 'LOCKED', lockedUntil: state.lockedUntil, employee };
    }
    return {
      status: 'BAD_PASSWORD',
      attemptsLeft: Math.max(0, MAX_FAILED_ATTEMPTS - state.attempts),
      employee,
    };
  }

  const mustChange = cred?.password_hash ? cred.must_change_password === true : true;
  await store.saveCredentials({
    employee_id: employee.id,
    business_id: employee.business_id,
    failed_login_attempts: 0,
    locked_until: null,
    last_login_at: now.toISOString(),
    must_change_password: mustChange,
  });

  const businessName = await store.getTenantName(employee.business_id);
  return { status: 'OK', employee, mustChangePassword: mustChange, businessName };
}

export async function changeEmployeePassword(
  store: EmployeeAuthStore,
  identifier: string,
  currentPassword: string,
  newPassword: string,
  now: Date = new Date()
): Promise<{ success: boolean; message: string }> {
  const auth = await authenticateEmployee(store, identifier, currentPassword, now);
  if (auth.status !== 'OK') {
    return { success: false, message: describeFailure(auth) };
  }

  const problem = validateNewPassword(newPassword, auth.employee.phone);
  if (problem) return { success: false, message: problem };
  if ((newPassword || '').trim() === (currentPassword || '').trim()) {
    return { success: false, message: 'Kata sandi baru harus berbeda dari kata sandi saat ini.' };
  }

  await store.saveCredentials({
    employee_id: auth.employee.id,
    business_id: auth.employee.business_id,
    password_hash: hashPassword(newPassword.trim()),
    must_change_password: false,
    failed_login_attempts: 0,
    locked_until: null,
    password_changed_at: now.toISOString(),
  });
  return { success: true, message: 'Kata sandi berhasil diganti.' };
}

/** Owner mengembalikan kata sandi pegawai ke kata sandi awal (4 digit terakhir HP). */
export async function resetEmployeePassword(store: EmployeeAuthStore, employeeId: string): Promise<void> {
  await store.deleteCredentials(employeeId);
}

/** Pesan untuk pengguna berdasarkan hasil autentikasi yang gagal. */
export function describeFailure(result: EmployeeAuthResult): string {
  switch (result.status) {
    case 'NOT_FOUND':
      return 'Akun pegawai tidak ditemukan.';
    case 'INACTIVE':
      return 'Akun pegawai ini tidak aktif. Hubungi Owner Anda.';
    case 'AMBIGUOUS':
      return 'Nomor ini terdaftar pada lebih dari satu pegawai aktif. Hubungi Owner Anda untuk merapikan data.';
    case 'LOCKED':
      return 'Terlalu banyak percobaan salah. Akun dikunci sementara, coba lagi dalam beberapa menit.';
    case 'BAD_PASSWORD':
      return `Kata sandi salah. Sisa percobaan: ${result.attemptsLeft}.`;
    default:
      return '';
  }
}

// ---------------------------------------------------------------------------
// Implementasi Supabase (hanya dipakai di server, dengan service role)
// ---------------------------------------------------------------------------

const EMPLOYEE_SELECT =
  'id, business_id, employee_code, full_name, phone, email, is_active, employment_status, positions(code, name), branches(name)';

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function mapEmployee(row: any): AuthEmployee {
  const pos: any = one(row.positions);
  const br: any = one(row.branches);
  return {
    id: row.id,
    business_id: row.business_id,
    employee_code: row.employee_code,
    full_name: row.full_name,
    phone: row.phone ?? null,
    email: row.email ?? null,
    is_active: !!row.is_active,
    employment_status: row.employment_status,
    position_code: pos?.code ?? null,
    position_name: pos?.name ?? null,
    branch_name: br?.name ?? null,
  };
}

export function createSupabaseEmployeeAuthStore(db: SupabaseClient): EmployeeAuthStore {
  return {
    async findEmployeesByPhoneLogin(phoneLogin) {
      const { data, error } = await db.from('employees').select(EMPLOYEE_SELECT).eq('phone_login', phoneLogin);
      if (error) throw new Error(`Gagal membaca data pegawai: ${error.message}`);
      return (data || []).map(mapEmployee);
    },
    async findEmployeesByEmail(email) {
      const { data, error } = await db.from('employees').select(EMPLOYEE_SELECT).ilike('email', email);
      if (error) throw new Error(`Gagal membaca data pegawai: ${error.message}`);
      return (data || []).map(mapEmployee);
    },
    async getCredentials(employeeId) {
      const { data, error } = await db
        .from('employee_credentials')
        .select('*')
        .eq('employee_id', employeeId)
        .maybeSingle();
      if (error) throw new Error(`Gagal membaca kredensial pegawai: ${error.message}`);
      return (data as EmployeeCredentialRow | null) ?? null;
    },
    async saveCredentials(row) {
      const { error } = await db.from('employee_credentials').upsert(row, { onConflict: 'employee_id' });
      if (error) throw new Error(`Gagal menyimpan kredensial pegawai: ${error.message}`);
    },
    async deleteCredentials(employeeId) {
      const { error } = await db.from('employee_credentials').delete().eq('employee_id', employeeId);
      if (error) throw new Error(`Gagal mereset kredensial pegawai: ${error.message}`);
    },
    async getTenantName(businessId) {
      const { data, error } = await db.from('tenants').select('name').eq('id', businessId).maybeSingle();
      if (error) return null;
      return (data as { name?: string } | null)?.name?.trim() || null;
    },
  };
}
