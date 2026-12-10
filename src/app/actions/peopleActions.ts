'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { getSession, createSessionLockStore } from '@/lib/session';
import { releaseEmployeeSlot } from '@/domains/people/sessionLockCore';
import { isValidLoginPhone, normalizePhoneLogin, canonicalPhone } from '@/domains/people/employeeCredentials';
import {
  createSupabaseEmployeeAuthStore,
  resetEmployeePassword,
} from '@/domains/people/employeeLoginService';

/**
 * Data pegawai: SATU sumber kebenaran = database Supabase.
 * Tidak ada lagi file JSON server / penyimpanan sementara sebagai sumber data.
 * Setiap kegagalan database dikembalikan apa adanya ke pemanggil (tidak ditelan).
 */

export interface EmployeeDTO {
  id?: string;
  business_id: string;
  employee_code: string;
  full_name: string;
  nickname?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  join_date?: string | null;
  employment_status?: 'ACTIVE' | 'INACTIVE' | 'RESIGNED';
  branch_id?: string | null;
  branch_name?: string | null;
  division_id?: string | null;
  division_name?: string | null;
  position_id?: string | null;
  position_name?: string | null;
  supervisor_id?: string | null;
  base_salary?: number;
  incentive_rate?: number;
}

export interface EmployeeActionResult {
  success: boolean;
  employee?: any;
  message?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

const EMPLOYEE_SELECT =
  '*, positions(id, code, name), divisions(id, code, name), branches(id, name)';

/**
 * Isolasi tenant: usaha SELALU berasal dari sesi server, bukan dari parameter yang dikirim browser.
 * Parameter businessId dari klien diabaikan sepenuhnya.
 */
const MANAGE_ROLES = ['OWNER', 'KEPALA_CABANG'];
async function sessionBusiness(
  allowed?: string[]
): Promise<{ ok: true; businessId: string } | { ok: false; message: string }> {
  const s = await getSession();
  if (!s) return { ok: false, message: 'Sesi login berakhir atau tidak ditemukan. Silakan login ulang.' };
  if (allowed && !allowed.includes(s.role)) {
    return { ok: false, message: 'Peran Anda tidak diizinkan melakukan tindakan ini.' };
  }
  return { ok: true, businessId: s.businessId };
}

function one<T>(v: T | T[] | null | undefined): T | null {
  if (Array.isArray(v)) return v[0] ?? null;
  return v ?? null;
}

function mapDbEmployee(e: any) {
  const pos: any = one(e.positions);
  const div: any = one(e.divisions);
  const br: any = one(e.branches);
  return {
    id: e.id,
    business_id: e.business_id,
    auth_user_id: e.auth_user_id ?? null,
    employee_code: e.employee_code,
    full_name: e.full_name,
    nickname: e.nickname ?? null,
    phone: e.phone ?? null,
    email: e.email ?? null,
    photo_url: e.photo_url ?? null,
    birth_date: e.birth_date ?? null,
    address: e.address ?? null,
    join_date: e.join_date ?? null,
    employment_status: e.employment_status,
    branch_id: e.branch_id ?? null,
    branch_name: br?.name ?? '-',
    division_id: e.division_id ?? null,
    division_name: div?.name ?? '-',
    position_id: e.position_id ?? null,
    position_name: pos?.name ?? '-',
    supervisor_id: e.supervisor_id ?? null,
    is_active: e.is_active,
    created_at: e.created_at,
    updated_at: e.updated_at,
  };
}

function friendlyDbError(err: { code?: string; message?: string } | null | undefined): string {
  if (!err) return 'Gagal menyimpan ke database.';
  if (err.code === '23503') {
    return 'Usaha ini belum terdaftar di database. Minta Super Admin menyelesaikan persetujuan (ACC) usaha terlebih dahulu.';
  }
  if (err.code === '23505') {
    return 'Data bentrok dengan pegawai lain (kode pegawai atau nomor HP sudah dipakai).';
  }
  return `Gagal menyimpan ke database: ${err.message || 'kesalahan tidak diketahui'}`;
}

function codeFromName(prefix: string, name: string): string {
  const base = name.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) || 'X';
  return `${prefix}-${base}`;
}

type Db = ReturnType<typeof createAdminClient>;

/** Cari (atau buat) cabang, divisi, jabatan berdasarkan NAMA di usaha ini -> UUID asli. */
async function resolveMasters(
  db: Db,
  businessId: string,
  names: { branch?: string | null; division?: string | null; position?: string | null }
): Promise<{ branch_id: string | null; division_id: string | null; position_id: string | null; error?: string }> {
  let branch_id: string | null = null;
  let division_id: string | null = null;
  let position_id: string | null = null;

  const branchName = (names.branch || '').trim();
  if (branchName && branchName !== '-') {
    const { data: found, error } = await db
      .from('branches')
      .select('id')
      .eq('business_id', businessId)
      .ilike('name', branchName)
      .limit(1);
    if (error) return { branch_id, division_id, position_id, error: friendlyDbError(error) };
    if (found && found[0]) {
      branch_id = found[0].id;
    } else {
      const { data: created, error: insErr } = await db
        .from('branches')
        .insert({ business_id: businessId, name: branchName })
        .select('id')
        .single();
      if (insErr) return { branch_id, division_id, position_id, error: friendlyDbError(insErr) };
      branch_id = created.id;
    }
  }

  const divisionName = (names.division || '').trim();
  if (divisionName && divisionName !== '-') {
    const { data: found, error } = await db
      .from('divisions')
      .select('id')
      .eq('business_id', businessId)
      .ilike('name', divisionName)
      .limit(1);
    if (error) return { branch_id, division_id, position_id, error: friendlyDbError(error) };
    if (found && found[0]) {
      division_id = found[0].id;
    } else {
      let code = codeFromName('DIV', divisionName);
      let { data: created, error: insErr } = await db
        .from('divisions')
        .insert({ business_id: businessId, code, name: divisionName })
        .select('id')
        .single();
      if (insErr && insErr.code === '23505') {
        code = `${code}-${Math.floor(100 + Math.random() * 900)}`;
        ({ data: created, error: insErr } = await db
          .from('divisions')
          .insert({ business_id: businessId, code, name: divisionName })
          .select('id')
          .single());
      }
      if (insErr || !created) return { branch_id, division_id, position_id, error: friendlyDbError(insErr) };
      division_id = created.id;
    }
  }

  const positionName = (names.position || '').trim();
  if (positionName && positionName !== '-') {
    const { data: found, error } = await db
      .from('positions')
      .select('id, division_id')
      .eq('business_id', businessId)
      .ilike('name', positionName)
      .limit(1);
    if (error) return { branch_id, division_id, position_id, error: friendlyDbError(error) };
    if (found && found[0]) {
      position_id = found[0].id;
      // Trigger database mewajibkan divisi pegawai konsisten dengan divisi jabatan.
      division_id = found[0].division_id;
    } else {
      if (!division_id) {
        // Jabatan wajib punya divisi: pakai divisi umum usaha ini.
        const { data: gen, error: genErr } = await db
          .from('divisions')
          .select('id')
          .eq('business_id', businessId)
          .limit(1);
        if (genErr) return { branch_id, division_id, position_id, error: friendlyDbError(genErr) };
        if (gen && gen[0]) {
          division_id = gen[0].id;
        } else {
          const { data: createdDiv, error: divErr } = await db
            .from('divisions')
            .insert({ business_id: businessId, code: 'DIV-UMUM', name: 'Umum' })
            .select('id')
            .single();
          if (divErr || !createdDiv) return { branch_id, division_id, position_id, error: friendlyDbError(divErr) };
          division_id = createdDiv.id;
        }
      }
      let code = codeFromName('POS', positionName);
      let { data: created, error: insErr } = await db
        .from('positions')
        .insert({ business_id: businessId, division_id, code, name: positionName })
        .select('id')
        .single();
      if (insErr && insErr.code === '23505') {
        code = `${code}-${Math.floor(100 + Math.random() * 900)}`;
        ({ data: created, error: insErr } = await db
          .from('positions')
          .insert({ business_id: businessId, division_id, code, name: positionName })
          .select('id')
          .single());
      }
      if (insErr || !created) return { branch_id, division_id, position_id, error: friendlyDbError(insErr) };
      position_id = created.id;
    }
  }

  return { branch_id, division_id, position_id };
}

export async function getLiveEmployeesAction(
  businessId: string
): Promise<{ success: boolean; employees: any[]; message?: string }> {
  const guard = await sessionBusiness();
  if (!guard.ok) return { success: false, employees: [], message: guard.message };
  businessId = guard.businessId;
  if (!isUuid(businessId)) {
    return { success: false, employees: [], message: 'ID usaha belum berupa UUID database.' };
  }
  try {
    const db = createAdminClient();
    const { data, error } = await db
      .from('employees')
      .select(EMPLOYEE_SELECT)
      .eq('business_id', businessId)
      .order('created_at', { ascending: false });
    if (error) {
      console.error('[peopleActions] getLiveEmployees gagal:', error.message);
      return { success: false, employees: [], message: error.message };
    }
    return { success: true, employees: (data || []).map(mapDbEmployee) };
  } catch (err: any) {
    console.error('[peopleActions] getLiveEmployees error:', err);
    return { success: false, employees: [], message: err?.message || 'Gagal membaca data pegawai.' };
  }
}

export async function createLiveEmployeeAction(dto: EmployeeDTO): Promise<EmployeeActionResult> {
  const guard = await sessionBusiness(MANAGE_ROLES);
  if (!guard.ok) return { success: false, message: guard.message };
  dto = { ...dto, business_id: guard.businessId };
  try {
    if (!isUuid(dto.business_id)) {
      return {
        success: false,
        message:
          'Usaha ini belum terdaftar di database (ID usaha bukan UUID). Minta Super Admin menyelesaikan persetujuan (ACC) usaha terlebih dahulu.',
      };
    }
    const code = (dto.employee_code || '').trim().toUpperCase();
    const fullName = (dto.full_name || '').trim();
    if (!code) return { success: false, message: 'Kode pegawai wajib diisi.' };
    if (!fullName) return { success: false, message: 'Nama pegawai wajib diisi.' };
    if (!isValidLoginPhone(dto.phone)) {
      return { success: false, message: 'Nomor HP wajib diisi dengan benar karena dipakai pegawai untuk login.' };
    }

    const db = createAdminClient();

    // Kode pegawai sudah ada di usaha ini -> perbarui (perilaku lama: tidak membuat duplikat).
    const { data: existing, error: existErr } = await db
      .from('employees')
      .select('id')
      .eq('business_id', dto.business_id)
      .eq('employee_code', code)
      .maybeSingle();
    if (existErr) return { success: false, message: friendlyDbError(existErr) };
    if (existing?.id) {
      return updateLiveEmployeeAction(existing.id, { ...dto, employee_code: code });
    }

    const phoneLogin = normalizePhoneLogin(dto.phone);
    const { data: phoneOwner, error: phoneErr } = await db
      .from('employees')
      .select('full_name, employee_code')
      .eq('phone_login', phoneLogin)
      .eq('is_active', true)
      .limit(1);
    if (phoneErr) return { success: false, message: friendlyDbError(phoneErr) };
    if (phoneOwner && phoneOwner[0]) {
      return {
        success: false,
        message: `Nomor HP ini sudah dipakai pegawai ${phoneOwner[0].full_name} (${phoneOwner[0].employee_code}). Satu nomor HP hanya untuk satu pegawai aktif.`,
      };
    }

    const masters = await resolveMasters(db, dto.business_id, {
      branch: dto.branch_name,
      division: dto.division_name,
      position: dto.position_name,
    });
    if (masters.error) return { success: false, message: masters.error };

    const status = dto.employment_status || 'ACTIVE';
    const { data: inserted, error: insErr } = await db
      .from('employees')
      .insert({
        business_id: dto.business_id,
        employee_code: code,
        full_name: fullName,
        nickname: dto.nickname?.trim() || null,
        phone: canonicalPhone(dto.phone) || null,
        phone_login: phoneLogin,
        email: dto.email?.trim() || null,
        address: dto.address?.trim() || null,
        join_date: dto.join_date || null,
        branch_id: masters.branch_id,
        division_id: masters.division_id,
        position_id: masters.position_id,
        supervisor_id: isUuid(dto.supervisor_id) ? dto.supervisor_id : null,
        employment_status: status,
        is_active: status === 'ACTIVE',
      })
      .select(EMPLOYEE_SELECT)
      .single();

    if (insErr || !inserted) {
      console.error('[peopleActions] insert pegawai gagal:', insErr);
      return { success: false, message: friendlyDbError(insErr) };
    }
    return { success: true, employee: mapDbEmployee(inserted) };
  } catch (err: any) {
    console.error('[peopleActions] createLiveEmployee error:', err);
    return { success: false, message: err?.message || 'Gagal menyimpan pegawai.' };
  }
}

export async function updateLiveEmployeeAction(
  id: string,
  updates: Partial<EmployeeDTO> & { business_id: string }
): Promise<EmployeeActionResult> {
  const guard = await sessionBusiness(MANAGE_ROLES);
  if (!guard.ok) return { success: false, message: guard.message };
  updates = { ...updates, business_id: guard.businessId };
  try {
    if (!isUuid(updates.business_id)) {
      return { success: false, message: 'Usaha ini belum terdaftar di database (ID usaha bukan UUID).' };
    }
    const db = createAdminClient();

    // Cari baris pegawai: lewat UUID, atau (data lama dengan ID lokal) lewat kode pegawai.
    let existing: any = null;
    if (isUuid(id)) {
      const { data, error } = await db
        .from('employees')
        .select(EMPLOYEE_SELECT)
        .eq('id', id)
        .eq('business_id', updates.business_id)
        .maybeSingle();
      if (error) return { success: false, message: friendlyDbError(error) };
      existing = data;
    } else if (updates.employee_code) {
      const { data, error } = await db
        .from('employees')
        .select(EMPLOYEE_SELECT)
        .eq('business_id', updates.business_id)
        .eq('employee_code', updates.employee_code.trim().toUpperCase())
        .maybeSingle();
      if (error) return { success: false, message: friendlyDbError(error) };
      existing = data;
    }
    if (!existing) {
      return { success: false, message: 'Pegawai tidak ditemukan di database.' };
    }

    const patch: Record<string, any> = {};
    if (updates.full_name !== undefined) patch.full_name = updates.full_name.trim();
    if (updates.nickname !== undefined) patch.nickname = updates.nickname?.trim() || null;
    if (updates.email !== undefined) patch.email = updates.email?.trim() || null;
    if (updates.address !== undefined) patch.address = updates.address?.trim() || null;
    if (updates.join_date !== undefined) patch.join_date = updates.join_date || null;

    if (updates.phone !== undefined) {
      if (!isValidLoginPhone(updates.phone)) {
        return { success: false, message: 'Nomor HP wajib diisi dengan benar karena dipakai pegawai untuk login.' };
      }
      const phoneLogin = normalizePhoneLogin(updates.phone);
      if (phoneLogin !== existing.phone_login) {
        const { data: owner, error: ownerErr } = await db
          .from('employees')
          .select('id, full_name, employee_code')
          .eq('phone_login', phoneLogin)
          .eq('is_active', true)
          .neq('id', existing.id)
          .limit(1);
        if (ownerErr) return { success: false, message: friendlyDbError(ownerErr) };
        if (owner && owner[0]) {
          return {
            success: false,
            message: `Nomor HP ini sudah dipakai pegawai ${owner[0].full_name} (${owner[0].employee_code}).`,
          };
        }
      }
      patch.phone = canonicalPhone(updates.phone) || null;
      patch.phone_login = phoneLogin;
    }

    if (updates.employment_status !== undefined) {
      patch.employment_status = updates.employment_status;
      patch.is_active = updates.employment_status === 'ACTIVE';
    }
    if (updates.supervisor_id !== undefined) {
      patch.supervisor_id = isUuid(updates.supervisor_id) ? updates.supervisor_id : null;
    }

    const namesProvided =
      updates.branch_name !== undefined || updates.division_name !== undefined || updates.position_name !== undefined;
    if (namesProvided) {
      const masters = await resolveMasters(db, updates.business_id, {
        branch: updates.branch_name,
        division: updates.division_name,
        position: updates.position_name,
      });
      if (masters.error) return { success: false, message: masters.error };
      if (updates.branch_name !== undefined) patch.branch_id = masters.branch_id;
      if (updates.position_name !== undefined || updates.division_name !== undefined) {
        patch.position_id = masters.position_id ?? existing.position_id;
        patch.division_id = masters.division_id ?? existing.division_id;
      }
    }

    if (Object.keys(patch).length === 0) {
      return { success: true, employee: mapDbEmployee(existing) };
    }
    patch.updated_at = new Date().toISOString();

    const { data: updated, error: updErr } = await db
      .from('employees')
      .update(patch)
      .eq('id', existing.id)
      .eq('business_id', updates.business_id)
      .select(EMPLOYEE_SELECT)
      .single();
    if (updErr || !updated) {
      console.error('[peopleActions] update pegawai gagal:', updErr);
      return { success: false, message: friendlyDbError(updErr) };
    }
    return { success: true, employee: mapDbEmployee(updated) };
  } catch (err: any) {
    console.error('[peopleActions] updateLiveEmployee error:', err);
    return { success: false, message: err?.message || 'Gagal memperbarui pegawai.' };
  }
}

/** Owner mengembalikan kata sandi pegawai ke kata sandi awal (4 digit terakhir nomor HP). */
export async function resetEmployeePasswordAction(
  employeeId: string,
  businessId: string
): Promise<{ success: boolean; message: string }> {
  const guard = await sessionBusiness(['OWNER']);
  if (!guard.ok) return { success: false, message: guard.message };
  businessId = guard.businessId;
  try {
    if (!isUuid(employeeId) || !isUuid(businessId)) {
      return { success: false, message: 'Data pegawai belum tersimpan di database.' };
    }
    const db = createAdminClient();
    const { data: emp, error } = await db
      .from('employees')
      .select('id')
      .eq('id', employeeId)
      .eq('business_id', businessId)
      .maybeSingle();
    if (error) return { success: false, message: friendlyDbError(error) };
    if (!emp) return { success: false, message: 'Pegawai tidak ditemukan di usaha ini.' };

    await resetEmployeePassword(createSupabaseEmployeeAuthStore(db), employeeId);
    return {
      success: true,
      message: 'Kata sandi dikembalikan ke 4 digit terakhir nomor HP. Pegawai wajib menggantinya saat login.',
    };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Gagal mereset kata sandi.' };
  }
}

/** Katalog cabang/divisi/jabatan usaha ini dari database (hanya untuk usaha yang sudah terdaftar). */
export async function getLivePeopleCatalogAction(businessId: string): Promise<{
  branches: any[];
  divisions: any[];
  positions: any[];
}> {
  const guard = await sessionBusiness();
  if (!guard.ok) return { branches: [], divisions: [], positions: [] };
  businessId = guard.businessId;
  if (!isUuid(businessId)) return { branches: [], divisions: [], positions: [] };
  try {
    const db = createAdminClient();
    const [bRes, dRes, pRes] = await Promise.all([
      db.from('branches').select('id, business_id, name, address, phone, is_active').eq('business_id', businessId),
      db.from('divisions').select('*').eq('business_id', businessId),
      db.from('positions').select('*').eq('business_id', businessId),
    ]);
    return {
      branches: bRes.data || [],
      divisions: dRes.data || [],
      positions: pRes.data || [],
    };
  } catch (err) {
    console.error('[peopleActions] getLivePeopleCatalog error:', err);
    return { branches: [], divisions: [], positions: [] };
  }
}

/**
 * "Hapus" pegawai = nonaktifkan. Database melarang hapus fisik data pegawai
 * (trigger prevent_hard_delete_people), sehingga riwayat tetap terjaga.
 */
export async function deleteLiveEmployeeAction(
  id: string,
  businessId: string,
  employeeCode?: string
): Promise<{ success: boolean; message?: string }> {
  const res = await updateLiveEmployeeAction(id, {
    business_id: businessId,
    employee_code: employeeCode,
    employment_status: 'INACTIVE',
  });
  return { success: res.success, message: res.message };
}


/** Owner: id pegawai yang sedang login (nomornya terkunci di satu perangkat). */
export async function listLoggedInEmployeeIdsAction(): Promise<{ success: boolean; ids: string[] }> {
  const guard = await sessionBusiness(['OWNER']);
  if (!guard.ok) return { success: false, ids: [] };
  try {
    const db = createAdminClient();
    const { data } = await db.from('app_sessions').select('subject_id')
      .eq('business_id', guard.businessId).eq('subject_type', 'EMPLOYEE')
      .is('revoked_at', null).gt('expires_at', new Date().toISOString());
    const ids = Array.from(new Set((data || []).map((r: any) => r.subject_id).filter(Boolean)));
    return { success: true, ids };
  } catch {
    return { success: false, ids: [] };
  }
}

/** Owner membebaskan nomor pegawai yang terkunci (mengeluarkan perangkat yang sedang login). */
export async function releaseEmployeeSessionAction(employeeId: string): Promise<{ success: boolean; message: string }> {
  const guard = await sessionBusiness(['OWNER']);
  if (!guard.ok) return { success: false, message: guard.message };
  try {
    if (!isUuid(employeeId)) return { success: false, message: 'Data pegawai belum tersimpan di database.' };
    const db = createAdminClient();
    const { data: emp } = await db.from('employees').select('id').eq('id', employeeId).eq('business_id', guard.businessId).maybeSingle();
    if (!emp) return { success: false, message: 'Pegawai tidak ditemukan di usaha ini.' };
    const n = await releaseEmployeeSlot(createSessionLockStore(), { businessId: guard.businessId, subjectId: employeeId });
    return { success: true, message: n > 0 ? 'Nomor dibebaskan. Pegawai bisa login lagi dari perangkat mana pun.' : 'Nomor ini sedang tidak login di perangkat mana pun.' };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Gagal membebaskan nomor.' };
  }
}
