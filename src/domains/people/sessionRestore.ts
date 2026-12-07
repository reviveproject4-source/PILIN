/**
 * Aturan memulihkan login otomatis dari sesi server (murni, mudah diuji).
 * Pegawai hanya dipulihkan bila: masih aktif, sudah punya sandi sendiri, dan tidak lagi wajib ganti sandi.
 */
export const RESTORABLE_ROLES = ['OWNER', 'KEPALA_CABANG', 'KASIR', 'TEAM_PRODUKSI'];

export function canRestoreSession(input: {
  role: string;
  subjectType: 'OWNER' | 'EMPLOYEE';
  employee?: { is_active: boolean; employment_status: string } | null;
  cred?: { password_hash: string | null; must_change_password: boolean | null } | null;
}): boolean {
  if (!RESTORABLE_ROLES.includes(input.role)) return false;
  if (input.subjectType === 'OWNER') return true;
  if (!input.employee || !input.employee.is_active || input.employee.employment_status !== 'ACTIVE') return false;
  if (!input.cred?.password_hash) return false;
  if (input.cred.must_change_password) return false;
  return true;
}
