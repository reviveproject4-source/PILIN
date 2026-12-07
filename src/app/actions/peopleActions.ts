'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { PersistentEmployeeStore } from '@/domains/people/persistentEmployeeStore';
import { Employee } from '@/domains/people/people.types';

export interface EmployeeDTO {
  id?: string;
  business_id: string;
  employee_code: string;
  full_name: string;
  nickname?: string | null;
  phone?: string | null;
  email?: string | null;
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

const DEFAULT_TENANT_UUID = '8ec99d6e-3f6f-47d4-910f-265cfe26c609';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(val?: string | null): val is string {
  return Boolean(val && UUID_REGEX.test(val.trim()));
}

function resolveSupabaseBusinessId(businessId?: string | null): string {
  if (isValidUuid(businessId)) return businessId.trim();
  return DEFAULT_TENANT_UUID;
}

async function resolveSupabaseRefs(
  supabase: ReturnType<typeof createAdminClient>,
  sbBusinessId: string,
  dto: Partial<EmployeeDTO>
): Promise<{ branchId: string | null; divisionId: string | null; positionId: string | null }> {
  let branchId: string | null = isValidUuid(dto.branch_id) ? dto.branch_id : null;
  let divisionId: string | null = isValidUuid(dto.division_id) ? dto.division_id : null;
  let positionId: string | null = isValidUuid(dto.position_id) ? dto.position_id : null;

  // 1. Resolve Branch UUID
  if (!branchId) {
    try {
      const { data: branches } = await supabase
        .from('branches')
        .select('id, name')
        .eq('business_id', sbBusinessId);

      const targetName = (dto.branch_name || '').trim().toLowerCase();
      const matched = branches?.find(b => targetName && b.name?.toLowerCase() === targetName) || branches?.[0];
      if (matched) {
        branchId = matched.id;
      } else if (dto.branch_name && dto.branch_name !== '-') {
        const { data: created } = await supabase
          .from('branches')
          .insert({ business_id: sbBusinessId, name: dto.branch_name.trim(), is_active: true })
          .select('id')
          .single();
        if (created?.id) branchId = created.id;
      }
    } catch {
      // non-blocking
    }
  }

  // 2. Resolve Division UUID
  if (!divisionId) {
    try {
      const { data: divisions } = await supabase
        .from('divisions')
        .select('id, code, name')
        .eq('business_id', sbBusinessId);

      const targetName = (dto.division_name || '').trim().toLowerCase();
      const matched = divisions?.find(d =>
        targetName && (d.name?.toLowerCase() === targetName || d.code?.toLowerCase() === targetName)
      ) || divisions?.[0];

      if (matched) {
        divisionId = matched.id;
      } else {
        const divName = (dto.division_name && dto.division_name !== '-') ? dto.division_name.trim() : 'Operasional & Layanan';
        const divCode = divName.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'OPS';
        const { data: created } = await supabase
          .from('divisions')
          .insert({ business_id: sbBusinessId, code: `${divCode}-${Date.now().toString().slice(-3)}`, name: divName, is_active: true })
          .select('id')
          .single();
        if (created?.id) divisionId = created.id;
      }
    } catch {
      // non-blocking
    }
  }

  // 3. Resolve Position UUID
  if (!positionId) {
    try {
      const { data: positions } = await supabase
        .from('positions')
        .select('id, code, name')
        .eq('business_id', sbBusinessId);

      const targetName = (dto.position_name || '').trim().toLowerCase();
      const matched = positions?.find(p =>
        targetName && (p.name?.toLowerCase() === targetName || p.code?.toLowerCase() === targetName)
      );

      if (matched) {
        positionId = matched.id;
      } else if (divisionId) {
        const posName = (dto.position_name && dto.position_name !== '-' && !dto.position_name.startsWith('pos-'))
          ? dto.position_name.trim()
          : 'Kasir';
        const lowerPos = posName.toLowerCase();
        const derivedCode = lowerPos.includes('kepala') || lowerPos.includes('manager')
          ? 'KC'
          : (lowerPos.includes('produksi') || lowerPos.includes('teknisi') || lowerPos.includes('pegawai')
            ? 'PROD'
            : (lowerPos.includes('kasir') ? 'KASIR' : posName.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) || 'STAFF'));

        const byCode = positions?.find(p => p.code?.toUpperCase() === derivedCode);
        if (byCode && lowerPos === byCode.name?.toLowerCase()) {
          positionId = byCode.id;
        } else {
          const { data: created } = await supabase
            .from('positions')
            .insert({
              business_id: sbBusinessId,
              division_id: divisionId,
              code: `${derivedCode}-${Date.now().toString().slice(-3)}`,
              name: posName,
              level: derivedCode === 'KC' ? 'Managerial' : 'Staff',
              is_active: true,
            })
            .select('id')
            .single();
          if (created?.id) positionId = created.id;
        }
      }
    } catch {
      // non-blocking
    }
  }

  return { branchId, divisionId, positionId };
}

export async function getLiveEmployeesAction(businessId: string): Promise<any[]> {
  const sbBusinessId = resolveSupabaseBusinessId(businessId);
  const localList = PersistentEmployeeStore.listByBusinessId(businessId);
  const fallbackList = businessId !== sbBusinessId
    ? [...localList, ...PersistentEmployeeStore.listByBusinessId(sbBusinessId)]
    : localList;

  try {
    const supabase = createAdminClient();
    const { data: emps, error } = await supabase
      .from('employees')
      .select('*, positions(id, code, name), divisions(id, code, name), branches(id, name)')
      .eq('business_id', sbBusinessId);

    if (!error && emps && emps.length > 0) {
      const dbMapped: any[] = emps.map((e: any) => ({
        id: e.id,
        business_id: e.business_id,
        employee_code: e.employee_code,
        full_name: e.full_name,
        nickname: e.nickname,
        phone: e.phone,
        email: e.email,
        employment_status: e.employment_status,
        branch_id: e.branch_id,
        branch_name: e.branches?.name || 'Cabang Utama',
        division_id: e.division_id,
        division_name: e.divisions?.name || 'Operasional',
        position_id: e.position_id,
        position_name: e.positions?.name || 'Kasir',
        position_code: e.positions?.code || null,
        is_active: e.is_active,
        created_at: e.created_at,
        updated_at: e.updated_at,
      }));

      // Sync Supabase records into PersistentEmployeeStore
      dbMapped.forEach((e: any) => PersistentEmployeeStore.save(e));

      // Merge any local employees not yet present in Supabase by code/email
      const merged = [...dbMapped];
      for (const localEmp of fallbackList) {
        const existsInDb = merged.some(
          dbEmp =>
            dbEmp.id === localEmp.id ||
            (dbEmp.employee_code && localEmp.employee_code && dbEmp.employee_code.toUpperCase() === localEmp.employee_code.toUpperCase()) ||
            (dbEmp.email && localEmp.email && dbEmp.email.toLowerCase() === localEmp.email.toLowerCase())
        );
        if (!existsInDb) {
          merged.push(localEmp);
        }
      }
      return merged;
    }
  } catch {
    // offline or serverless fallback
  }

  return fallbackList;
}

export async function getLivePeopleCatalogAction(businessId: string): Promise<{
  branches: any[];
  divisions: any[];
  positions: any[];
}> {
  const sbBusinessId = resolveSupabaseBusinessId(businessId);
  try {
    const supabase = createAdminClient();
    const [bRes, dRes, pRes] = await Promise.all([
      supabase.from('branches').select('id, business_id, name, address, phone, is_active').eq('business_id', sbBusinessId),
      supabase.from('divisions').select('*').eq('business_id', sbBusinessId),
      supabase.from('positions').select('*').eq('business_id', sbBusinessId),
    ]);
    return {
      branches: bRes.data || [],
      divisions: dRes.data || [],
      positions: pRes.data || [],
    };
  } catch {
    return { branches: [], divisions: [], positions: [] };
  }
}

export async function createLiveEmployeeAction(dto: EmployeeDTO): Promise<{ success: boolean; employee?: any; message?: string }> {
  try {
    const sbBusinessId = resolveSupabaseBusinessId(dto.business_id);
    const newEmp: Employee = {
      id: dto.id || `emp-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      business_id: dto.business_id,
      employee_code: dto.employee_code.trim().toUpperCase(),
      full_name: dto.full_name.trim(),
      nickname: dto.nickname?.trim() || null,
      phone: dto.phone?.trim() || null,
      email: dto.email?.trim() || null,
      branch_id: dto.branch_id || null,
      branch_name: dto.branch_name || 'Cabang Utama Bengkel Tas Sepatu',
      division_id: dto.division_id || null,
      division_name: dto.division_name || 'Operasional Kasir',
      position_id: dto.position_id || null,
      position_name: dto.position_name || 'Kasir',
      supervisor_id: dto.supervisor_id || null,
      employment_status: dto.employment_status || 'ACTIVE',
      base_salary: dto.base_salary !== undefined ? dto.base_salary : null,
      incentive_rate: dto.incentive_rate !== undefined ? dto.incentive_rate : null,
      is_active: (dto.employment_status || 'ACTIVE') === 'ACTIVE',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    // 1. Save to Persistent Server File Store
    PersistentEmployeeStore.save(newEmp);

    // 2. Sync cleanly to Supabase with valid UUIDs
    try {
      const supabase = createAdminClient();
      const refs = await resolveSupabaseRefs(supabase, sbBusinessId, dto);

      const { data: existingDb } = await supabase
        .from('employees')
        .select('id')
        .eq('business_id', sbBusinessId)
        .eq('employee_code', newEmp.employee_code)
        .maybeSingle();

      const payload = {
        business_id: sbBusinessId,
        employee_code: newEmp.employee_code,
        full_name: newEmp.full_name,
        nickname: newEmp.nickname,
        phone: newEmp.phone,
        email: newEmp.email,
        branch_id: refs.branchId,
        division_id: refs.divisionId,
        position_id: refs.positionId,
        employment_status: newEmp.employment_status,
        is_active: newEmp.is_active,
        updated_at: new Date().toISOString(),
      };

      if (existingDb?.id) {
        await supabase.from('employees').update(payload).eq('id', existingDb.id);
      } else {
        await supabase.from('employees').insert(payload);
      }
    } catch (sbErr) {
      console.warn('[peopleActions] Supabase employee sync warning:', sbErr);
    }

    return { success: true, employee: newEmp };
  } catch (err: any) {
    return { success: false, message: err.message };
  }
}

export async function updateLiveEmployeeAction(id: string, updates: Partial<EmployeeDTO> & { business_id: string }): Promise<{ success: boolean; employee?: any; message?: string }> {
  try {
    const sbBusinessId = resolveSupabaseBusinessId(updates.business_id);
    const existing = PersistentEmployeeStore.listAll().find(e => e.id === id)
      || (updates.employee_code ? PersistentEmployeeStore.findByIdentifier(updates.employee_code) : null);

    if (!existing) {
      return { success: false, message: 'Pegawai tidak ditemukan di store.' };
    }

    const updated: Employee = {
      ...existing,
      full_name: updates.full_name !== undefined ? updates.full_name.trim() : existing.full_name,
      nickname: updates.nickname !== undefined ? (updates.nickname?.trim() || null) : existing.nickname,
      phone: updates.phone !== undefined ? (updates.phone?.trim() || null) : existing.phone,
      email: updates.email !== undefined ? (updates.email?.trim() || null) : existing.email,
      branch_id: updates.branch_id !== undefined ? (updates.branch_id || null) : existing.branch_id,
      branch_name: updates.branch_name !== undefined ? (updates.branch_name || existing.branch_name) : existing.branch_name,
      division_id: updates.division_id !== undefined ? (updates.division_id || null) : existing.division_id,
      division_name: updates.division_name !== undefined ? (updates.division_name || existing.division_name) : existing.division_name,
      position_id: updates.position_id !== undefined ? (updates.position_id || null) : existing.position_id,
      position_name: updates.position_name !== undefined ? (updates.position_name || existing.position_name) : existing.position_name,
      employment_status: updates.employment_status !== undefined ? updates.employment_status : existing.employment_status,
      is_active: updates.employment_status !== undefined ? updates.employment_status === 'ACTIVE' : existing.is_active,
      updated_at: new Date().toISOString(),
    };

    // 1. Persist to server file store
    PersistentEmployeeStore.save(updated);

    // 2. Sync to Supabase using valid UUIDs
    try {
      const supabase = createAdminClient();
      const refs = await resolveSupabaseRefs(supabase, sbBusinessId, {
        branch_id: updated.branch_id,
        branch_name: updated.branch_name,
        division_id: updated.division_id,
        division_name: updated.division_name,
        position_id: updated.position_id,
        position_name: updated.position_name,
      });

      const dbPayload = {
        full_name: updated.full_name,
        nickname: updated.nickname,
        phone: updated.phone,
        email: updated.email,
        branch_id: refs.branchId,
        division_id: refs.divisionId,
        position_id: refs.positionId,
        employment_status: updated.employment_status,
        is_active: updated.is_active,
        updated_at: updated.updated_at,
      };

      if (isValidUuid(id)) {
        await supabase.from('employees').update(dbPayload).eq('id', id);
      } else {
        await supabase
          .from('employees')
          .update(dbPayload)
          .eq('business_id', sbBusinessId)
          .eq('employee_code', updated.employee_code);
      }
    } catch {
      // Supabase sync fallback ignored
    }

    return { success: true, employee: updated };
  } catch (err: any) {
    return { success: false, message: err.message };
  }
}

export async function deleteLiveEmployeeAction(id: string, businessId: string, employeeCode?: string): Promise<{ success: boolean }> {
  try {
    PersistentEmployeeStore.delete(id, businessId);
    const supabase = createAdminClient();
    const sbBusinessId = resolveSupabaseBusinessId(businessId);
    if (isValidUuid(id)) {
      await supabase.from('employees').delete().eq('id', id);
    } else if (employeeCode) {
      await supabase.from('employees').delete().eq('business_id', sbBusinessId).eq('employee_code', employeeCode);
    }
    return { success: true };
  } catch {
    return { success: false };
  }
}
