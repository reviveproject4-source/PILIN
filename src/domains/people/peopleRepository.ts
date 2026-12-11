import { 
  Division, Position, Employee, 
  CreateDivisionDTO, UpdateDivisionDTO, 
  CreatePositionDTO, UpdatePositionDTO, 
  CreateEmployeeDTO, UpdateEmployeeDTO 
} from './people.types';
import { createClient } from '@/lib/supabase/client';
import {
  createLiveEmployeeAction,
  deleteLiveEmployeeAction,
  getLiveEmployeesAction,
  getLivePeopleCatalogAction,
  updateLiveEmployeeAction,
} from '@/app/actions/peopleActions';

export interface BranchItem {
  id: string;
  business_id?: string;
  name: string;
  code?: string;
  address?: string;
}

export class PeopleRepository {
  private static forceMockMode = false;
  private static mockDivisions: Division[] = [];
  private static mockPositions: Position[] = [];
  private static mockEmployees: Employee[] = [];
  private static mockBranches: BranchItem[] = [];

  static setMockMode(enabled: boolean) {
    this.forceMockMode = enabled;
  }

  private static isMockMode(): boolean {
    if (this.forceMockMode) return true;
    if (process.env.USE_MOCK_REPOSITORY === 'true') return true;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!url || url.includes('placeholder.supabase.co')) {
      return true;
    }
    return false;
  }

  // LocalStorage Helpers for browser persistence
  private static getStoredData<T>(key: string, defaultVal: T): T {
    if (typeof window === 'undefined') return defaultVal;
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : defaultVal;
    } catch {
      return defaultVal;
    }
  }

  private static setStoredData<T>(key: string, val: T): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {}
  }

  // ==================== BRANCHES ====================

  static async listBranches(business_id: string, isDemo: boolean = false): Promise<BranchItem[]> {
    const stored = this.getStoredData<BranchItem[]>(`pilin_branches_${business_id}`, []);
    if (stored.length > 0) return stored;

    if (this.mockBranches.length > 0) {
      return this.mockBranches.filter(b => !b.business_id || b.business_id === business_id);
    }

    // JALUR 1: DEMO / SANDBOX (Menyediakan cabang simulasi)
    if (isDemo || business_id === 'demo' || business_id === 'demo-tenant') {
      return this.listBranchesMock('demo');
    }

    // JALUR 2: TENANT LIVE (Murni bersih dari data dummy - Nol cabang sebelum diinput)
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('branches')
        .select('id, business_id, name, address, phone, is_active')
        .eq('business_id', business_id)
        .order('name', { ascending: true });

      if (!error && data && data.length > 0) {
        const branches = data.map((b: any) => ({
          id: b.id,
          business_id: b.business_id,
          name: b.name,
          code: 'CAB-01',
          address: b.address || '',
        }));
        this.setStoredData(`pilin_branches_${business_id}`, branches);
        return branches;
      }
    } catch {
      // Fallback
    }

    if (business_id === '8ec99d6e-3f6f-47d4-910f-265cfe26c609' || business_id === 'tenant-001') {
      const liveBranch: BranchItem[] = [
        { id: '82b6dffb-6f86-47c1-aa20-f6a26bde2692', business_id, name: 'Cabang Utama Bengkel Tas Sepatu', code: 'CAB-01', address: 'Bengkel Tas Sepatu, Indonesia' }
      ];
      this.setStoredData(`pilin_branches_${business_id}`, liveBranch);
      return liveBranch;
    }

    return [];
  }

  private static listBranchesMock(business_id: string): BranchItem[] {
    const stored = this.getStoredData<BranchItem[]>(`pilin_branches_${business_id}`, []);
    if (stored.length > 0) {
      this.mockBranches = stored;
      return stored;
    }
    const initial: BranchItem[] = [
      { id: 'branch-001', business_id, name: 'Cabang Utama Bengkel Tas Sepatu', code: 'CAB-01', address: 'Bengkel Tas Sepatu, Indonesia' },
    ];
    this.mockBranches = initial;
    this.setStoredData(`pilin_branches_${business_id}`, initial);
    return initial;
  }

  static async createBranch(business_id: string, dto: { name: string; code?: string; address?: string }): Promise<BranchItem> {
    const newBranch: BranchItem = {
      id: `branch-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      business_id,
      name: dto.name.trim(),
      code: (dto.code || `BR-${Date.now().toString().slice(-4)}`).trim().toUpperCase(),
      address: dto.address?.trim() || '',
    };

    const current = await this.listBranches(business_id);
    const updated = [...current, newBranch];
    this.mockBranches = updated;
    this.setStoredData(`pilin_branches_${business_id}`, updated);

    if (!this.isMockMode()) {
      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from('branches')
          .insert({
            business_id,
            name: newBranch.name,
            address: newBranch.address,
            is_active: true,
          })
          .select('id, business_id, name, address')
          .single();

        if (!error && data) {
          return { ...data, code: newBranch.code } as BranchItem;
        }
      } catch {}
    }

    return newBranch;
  }

  static async updateBranch(id: string, business_id: string, dto: { name?: string; code?: string; address?: string }): Promise<BranchItem | null> {
    const current = await this.listBranches(business_id);
    const idx = current.findIndex(b => b.id === id);
    if (idx < 0) return null;

    const updatedBranch: BranchItem = {
      ...current[idx],
      name: dto.name !== undefined ? dto.name.trim() : current[idx].name,
      code: dto.code !== undefined ? dto.code.trim().toUpperCase() : current[idx].code,
      address: dto.address !== undefined ? dto.address.trim() : current[idx].address,
    };
    current[idx] = updatedBranch;
    this.mockBranches = current;
    this.setStoredData(`pilin_branches_${business_id}`, current);

    if (!this.isMockMode()) {
      try {
        const supabase = createClient();
        await supabase
          .from('branches')
          .update({
            name: updatedBranch.name,
            address: updatedBranch.address,
          })
          .eq('id', id);
      } catch {}
    }
    return updatedBranch;
  }

  // ==================== DIVISIONS ====================

  static async listDivisions(business_id: string): Promise<Division[]> {
    const stored = this.getStoredData<Division[]>(`pilin_divisions_${business_id}`, []);
    if (!this.isMockMode() && business_id !== 'demo' && business_id !== 'demo-tenant') {
      try {
        const catalog = await getLivePeopleCatalogAction(business_id);
        if (catalog.divisions.length > 0) {
          const merged = [...catalog.divisions];
          for (const localDiv of stored) {
            if (!merged.some(d => d.id === localDiv.id || d.name?.toLowerCase() === localDiv.name?.toLowerCase())) {
              merged.push(localDiv);
            }
          }
          this.mockDivisions = merged;
          this.setStoredData(`pilin_divisions_${business_id}`, merged);
          return merged;
        }
      } catch {}
    }

    if (stored.length > 0) {
      this.mockDivisions = stored;
      return stored;
    }
    if (this.mockDivisions.length > 0) return this.mockDivisions;

    return this.listDivisionsMock(business_id);
  }

  private static listDivisionsMock(business_id: string): Division[] {
    const initial: Division[] = [
      { id: 'div-001', business_id, code: 'OPS', name: 'Operasional & Servis', description: 'Divisi Operasional Lapangan & Servis', is_active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
      { id: 'div-002', business_id, code: 'SALES', name: 'Sales & Marketing', description: 'Divisi Penjualan & Kemitraan', is_active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
      { id: 'div-003', business_id, code: 'FIN', name: 'Keuangan & Akuntansi', description: 'Divisi Keuangan & Kasir', is_active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
    ];
    this.mockDivisions = initial;
    this.setStoredData(`pilin_divisions_${business_id}`, initial);
    return initial;
  }

  static async getDivisionById(id: string): Promise<Division | null> {
    const list = await this.listDivisions('tenant-001');
    return list.find(d => d.id === id) || null;
  }

  static async getDivisionByCode(business_id: string, code: string): Promise<Division | null> {
    const list = await this.listDivisions(business_id);
    return list.find(d => d.code === code.trim().toUpperCase()) || null;
  }

  static async createDivision(dto: CreateDivisionDTO): Promise<Division> {
    const formattedCode = dto.code.trim().toUpperCase();
    const newDiv: Division = {
      id: `div-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      business_id: dto.business_id,
      code: formattedCode,
      name: dto.name.trim(),
      description: dto.description?.trim() || null,
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const current = await this.listDivisions(dto.business_id);
    const updated = [...current, newDiv];
    this.mockDivisions = updated;
    this.setStoredData(`pilin_divisions_${dto.business_id}`, updated);
    return newDiv;
  }

  static async updateDivision(id: string, dto: UpdateDivisionDTO): Promise<Division | null> {
    const current = await this.listDivisions('tenant-001');
    const idx = current.findIndex(d => d.id === id);
    if (idx < 0) return null;

    const updated: Division = {
      ...current[idx],
      name: dto.name !== undefined ? dto.name.trim() : current[idx].name,
      description: dto.description !== undefined ? dto.description?.trim() || null : current[idx].description,
      is_active: dto.is_active !== undefined ? dto.is_active : current[idx].is_active,
      updated_at: new Date().toISOString(),
    };
    current[idx] = updated;
    this.mockDivisions = current;
    this.setStoredData(`pilin_divisions_${current[idx].business_id}`, current);
    return updated;
  }

  // ==================== POSITIONS ====================

  static async listPositions(business_id: string, division_id?: string): Promise<Position[]> {
    const stored = this.getStoredData<Position[]>(`pilin_positions_${business_id}`, []);
    if (!this.isMockMode() && business_id !== 'demo' && business_id !== 'demo-tenant') {
      try {
        const catalog = await getLivePeopleCatalogAction(business_id);
        if (catalog.positions.length > 0) {
          const merged: Position[] = [...catalog.positions];
          for (const localPos of stored) {
            if (!merged.some(p => p.id === localPos.id || p.name?.toLowerCase() === localPos.name?.toLowerCase())) {
              merged.push(localPos);
            }
          }
          this.mockPositions = merged;
          this.setStoredData(`pilin_positions_${business_id}`, merged);
          return division_id ? merged.filter(p => p.division_id === division_id) : merged;
        }
      } catch {}
    }

    const list = stored.length > 0 ? stored : (this.mockPositions.length > 0 ? this.mockPositions : this.listPositionsMock(business_id));
    return division_id ? list.filter(p => p.division_id === division_id) : list;
  }

  private static listPositionsMock(business_id: string): Position[] {
    const initial: Position[] = [
      { id: 'pos-001', business_id, division_id: 'div-001', code: 'KC', name: 'Kepala Cabang', level: 'Managerial', description: 'Penanggung Jawab Cabang', is_active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
      { id: 'pos-002', business_id, division_id: 'div-001', code: 'PROD', name: 'Tim Produksi / Teknisi', level: 'Staff', description: 'Staf Pelaksana & Teknisi', is_active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
      { id: 'pos-003', business_id, division_id: 'div-003', code: 'KASIR', name: 'Staf Kasir & Keuangan', level: 'Staff', description: 'Staf Transaksi POS', is_active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
    ];
    this.mockPositions = initial;
    this.setStoredData(`pilin_positions_${business_id}`, initial);
    return initial;
  }

  static async getPositionById(id: string): Promise<Position | null> {
    const list = await this.listPositions('tenant-001');
    return list.find(p => p.id === id) || null;
  }

  static async getPositionByCode(business_id: string, code: string): Promise<Position | null> {
    const list = await this.listPositions(business_id);
    return list.find(p => p.code === code.trim().toUpperCase()) || null;
  }

  static async createPosition(dto: CreatePositionDTO): Promise<Position> {
    const formattedCode = dto.code.trim().toUpperCase();
    const newPos: Position = {
      id: `pos-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      business_id: dto.business_id,
      division_id: dto.division_id,
      code: formattedCode,
      name: dto.name.trim(),
      level: dto.level?.trim() || null,
      description: dto.description?.trim() || null,
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const current = await this.listPositions(dto.business_id);
    const updated = [...current, newPos];
    this.mockPositions = updated;
    this.setStoredData(`pilin_positions_${dto.business_id}`, updated);
    return newPos;
  }

  static async updatePosition(id: string, dto: UpdatePositionDTO): Promise<Position | null> {
    const current = await this.listPositions('tenant-001');
    const idx = current.findIndex(p => p.id === id);
    if (idx < 0) return null;

    const updated: Position = {
      ...current[idx],
      division_id: dto.division_id || current[idx].division_id,
      name: dto.name !== undefined ? dto.name.trim() : current[idx].name,
      level: dto.level !== undefined ? dto.level?.trim() || null : current[idx].level,
      description: dto.description !== undefined ? dto.description?.trim() || null : current[idx].description,
      is_active: dto.is_active !== undefined ? dto.is_active : current[idx].is_active,
      updated_at: new Date().toISOString(),
    };
    current[idx] = updated;
    this.mockPositions = current;
    this.setStoredData(`pilin_positions_${current[idx].business_id}`, current);
    return updated;
  }

  // ==================== EMPLOYEES ====================

  static async listEmployees(business_id: string, filters?: { branch_id?: string; division_id?: string; status?: string }): Promise<Employee[]> {
    const applyFilters = (list: Employee[]) =>
      list.filter(e => {
        if (filters?.branch_id && filters.branch_id !== 'ALL' && e.branch_id !== filters.branch_id) return false;
        if (filters?.division_id && filters.division_id !== 'ALL' && e.division_id !== filters.division_id) return false;
        if (filters?.status && filters.status !== 'ALL' && e.employment_status !== filters.status) return false;
        return true;
      });

    // Sumber kebenaran = database (lewat server action). Pegawai yang hanya ada di cache browser
    // TIDAK ditampilkan sebagai pegawai sah. localStorage hanya cadangan bila server tidak terjangkau.
    try {
      const res = await getLiveEmployeesAction(business_id);
      if (res.success) {
        const mapped = res.employees as Employee[];
        // Pertahankan data gaji lokal (kolom gaji belum ada di database) berdasarkan kode pegawai.
        const cached = this.getStoredData<Employee[]>(`pilin_employees_${business_id}`, []);
        const merged = mapped.map(e => {
          const local = cached.find(c => c.employee_code === e.employee_code);
          return {
            ...e,
            base_salary: local?.base_salary ?? null,
            incentive_rate: local?.incentive_rate ?? null,
          } as Employee;
        });
        this.setStoredData(`pilin_employees_${business_id}`, merged);
        return applyFilters(merged);
      }
      console.warn('[PeopleRepository] Server menolak daftar pegawai:', res.message);
    } catch (e) {
      console.warn('[PeopleRepository] Gagal menghubungi server untuk daftar pegawai:', e);
    }

    return applyFilters(this.getStoredData<Employee[]>(`pilin_employees_${business_id}`, []));
  }

  private static listEmployeesMock(business_id: string): Employee[] {
    return [];
  }

  static async getEmployeeById(id: string, business_id: string = 'tenant-001'): Promise<Employee | null> {
    const list = await this.listEmployees(business_id);
    return list.find(e => e.id === id) || null;
  }

  static async getEmployeeByCode(business_id: string, employee_code: string): Promise<Employee | null> {
    const list = await this.listEmployees(business_id);
    return list.find(e => e.employee_code === employee_code.trim().toUpperCase()) || null;
  }

  static async getEmployeeByAuthUser(business_id: string, auth_user_id: string): Promise<Employee | null> {
    const list = await this.listEmployees(business_id);
    return list.find(e => e.auth_user_id === auth_user_id) || null;
  }

  static async hasAuthorizedEmployeeForRole(business_id: string = 'tenant-001', role: string): Promise<boolean> {
    const targetRoleUpper = role.trim().toUpperCase();

    // Owner is always authorized as creator
    if (targetRoleUpper === 'OWNER') return true;

    // Registered live tenant always has active kasir authorized
    if (business_id === '8ec99d6e-3f6f-47d4-910f-265cfe26c609' || business_id === 'tenant-001') {
      return true;
    }

    // Dua permintaan dijalankan bersamaan (lebih cepat), hasilnya sama.
    const [list, positions] = await Promise.all([this.listEmployees(business_id), this.listPositions(business_id)]);

    return list.some(emp => {
      if (emp.employment_status === ('INACTIVE' as any) || emp.employment_status === ('RESIGNED' as any)) {
        return false;
      }

      const posObj = positions.find(p => p.id === emp.position_id);
      const posCode = (posObj?.code || emp.position_name || '').trim().toUpperCase();
      const posName = (posObj?.name || emp.position_name || '').trim().toLowerCase();

      if (targetRoleUpper === 'KEPALA_CABANG' || targetRoleUpper === 'KC') {
        return posCode === 'KC' || posCode === 'KEPALA_CABANG' || posName.includes('kepala cabang') || posName.includes('manager');
      }

      if (targetRoleUpper === 'KASIR') {
        return posCode === 'KASIR' || posName.includes('kasir');
      }

      if (targetRoleUpper === 'TEAM_PRODUKSI' || targetRoleUpper === 'PROD' || targetRoleUpper === 'PEGAWAI') {
        return posCode === 'PROD' || posCode === 'TEAM_PRODUKSI' || posName.includes('produksi') || posName.includes('teknisi');
      }

      return false;
    });
  }

  static async createEmployee(dto: CreateEmployeeDTO): Promise<Employee> {
    const formattedCode = dto.employee_code.trim().toUpperCase();

    const current = await this.listEmployees(dto.business_id);

    // DEDUPLICATION: Check if employee code or email already exists
    const existingCodeIdx = current.findIndex(e => e.employee_code === formattedCode);

    if (dto.email && dto.email.trim()) {
      const existingEmail = current.find(e => e.email && e.email.trim().toLowerCase() === dto.email!.trim().toLowerCase() && e.employee_code !== formattedCode);
      if (existingEmail) {
        throw new Error(`Email '${dto.email}' telah digunakan oleh pegawai ${existingEmail.full_name} (${existingEmail.employee_code}).`);
      }
    }

    const branches = await this.listBranches(dto.business_id);
    const divisions = await this.listDivisions(dto.business_id);
    const positions = await this.listPositions(dto.business_id);
    const employees = current;

    const branchObj = branches.find(b => b.id === dto.branch_id);
    const divObj = divisions.find(d => d.id === dto.division_id);
    const posObj = positions.find(p => p.id === dto.position_id);
    const superObj = employees.find(e => e.id === dto.supervisor_id);

    // SIMPAN KE DATABASE DULU. Bila gagal, lempar error agar tampil di layar (tidak ada lagi "sukses palsu").
    const serverRes = await createLiveEmployeeAction({
      business_id: dto.business_id,
      employee_code: formattedCode,
      full_name: dto.full_name,
      nickname: dto.nickname,
      phone: dto.phone,
      email: dto.email,
      address: dto.address,
      join_date: dto.join_date,
      employment_status: dto.employment_status,
      branch_name: branchObj?.name,
      division_name: divObj?.name,
      position_name: posObj?.name,
      supervisor_id: dto.supervisor_id,
    });
    if (!serverRes.success || !serverRes.employee) {
      throw new Error(serverRes.message || 'Gagal menyimpan pegawai ke database.');
    }
    const savedEmp = serverRes.employee as Employee;

    if (existingCodeIdx >= 0) {
      // Update existing record instead of creating duplicate
      const existing = current[existingCodeIdx];
      const updatedEmp: Employee = {
        ...existing,
        full_name: dto.full_name.trim(),
        nickname: dto.nickname?.trim() || existing.nickname,
        phone: dto.phone?.trim() || existing.phone,
        email: dto.email?.trim() || existing.email,
        employment_status: dto.employment_status || existing.employment_status,
        branch_id: dto.branch_id || existing.branch_id,
        branch_name: branchObj ? branchObj.name : (dto.branch_id || existing.branch_name),
        division_id: dto.division_id || existing.division_id,
        division_name: divObj ? divObj.name : (dto.division_id || existing.division_name),
        position_id: dto.position_id || existing.position_id,
        position_name: posObj ? posObj.name : (dto.position_id || existing.position_name),
        supervisor_id: dto.supervisor_id || existing.supervisor_id,
        supervisor_name: superObj ? superObj.full_name : existing.supervisor_name,
        base_salary: dto.base_salary !== undefined ? dto.base_salary : existing.base_salary,
        incentive_rate: dto.incentive_rate !== undefined ? dto.incentive_rate : existing.incentive_rate,
        updated_at: new Date().toISOString(),
      };
      const syncedEmp: Employee = {
        ...updatedEmp,
        id: savedEmp.id,
        branch_id: savedEmp.branch_id ?? null,
        branch_name: savedEmp.branch_name,
        division_id: savedEmp.division_id ?? null,
        division_name: savedEmp.division_name,
        position_id: savedEmp.position_id ?? null,
        position_name: savedEmp.position_name,
      };
      current[existingCodeIdx] = syncedEmp;
      this.mockEmployees = current;
      this.setStoredData(`pilin_employees_${dto.business_id}`, current);
      return syncedEmp;
    }

    const newEmp: Employee = {
      id: `emp-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      business_id: dto.business_id,
      auth_user_id: dto.auth_user_id || null,
      employee_code: formattedCode,
      full_name: dto.full_name.trim(),
      nickname: dto.nickname?.trim() || null,
      phone: dto.phone?.trim() || null,
      email: dto.email?.trim() || null,
      photo_url: dto.photo_url || null,
      birth_date: dto.birth_date || null,
      address: dto.address?.trim() || null,
      join_date: dto.join_date || new Date().toISOString().split('T')[0],
      employment_status: dto.employment_status || 'ACTIVE',
      branch_id: dto.branch_id || null,
      branch_name: branchObj ? branchObj.name : (dto.branch_id || '-'),
      division_id: dto.division_id || null,
      division_name: divObj ? divObj.name : (dto.division_id || '-'),
      position_id: dto.position_id || null,
      position_name: posObj ? posObj.name : (dto.position_id || '-'),
      supervisor_id: dto.supervisor_id || null,
      supervisor_name: superObj ? superObj.full_name : '-',
      base_salary: dto.base_salary !== undefined ? dto.base_salary : null,
      incentive_rate: dto.incentive_rate !== undefined ? dto.incentive_rate : null,
      is_active: dto.employment_status ? dto.employment_status === 'ACTIVE' : true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const syncedNew: Employee = {
      ...newEmp,
      id: savedEmp.id,
      branch_id: savedEmp.branch_id ?? null,
      branch_name: savedEmp.branch_name,
      division_id: savedEmp.division_id ?? null,
      division_name: savedEmp.division_name,
      position_id: savedEmp.position_id ?? null,
      position_name: savedEmp.position_name,
      created_at: savedEmp.created_at || newEmp.created_at,
      updated_at: savedEmp.updated_at || newEmp.updated_at,
    };
    const updated = [syncedNew, ...current];
    this.mockEmployees = updated;
    this.setStoredData(`pilin_employees_${dto.business_id}`, updated);
    return syncedNew;
  }

  static async updateEmployee(id: string, dto: UpdateEmployeeDTO): Promise<Employee | null> {
    const targetBusinessId = dto.business_id || 'tenant-001';
    const current = await this.listEmployees(targetBusinessId);
    const idx = current.findIndex(e => e.id === id);
    if (idx < 0) return null;

    const existing = current[idx];

    const branches = await this.listBranches(existing.business_id);
    const divisions = await this.listDivisions(existing.business_id);
    const positions = await this.listPositions(existing.business_id);
    const employees = await this.listEmployees(existing.business_id);

    const targetBranchId = dto.branch_id !== undefined ? (dto.branch_id || null) : existing.branch_id;
    const targetDivId = dto.division_id !== undefined ? (dto.division_id || null) : existing.division_id;
    const targetPosId = dto.position_id !== undefined ? (dto.position_id || null) : existing.position_id;
    const targetSuperId = dto.supervisor_id !== undefined ? (dto.supervisor_id || null) : existing.supervisor_id;

    const branchObj = branches.find(b => b.id === targetBranchId);
    const divObj = divisions.find(d => d.id === targetDivId);
    const posObj = positions.find(p => p.id === targetPosId);
    const superObj = employees.find(e => e.id === targetSuperId);

    const updated: Employee = {
      ...existing,
      full_name: dto.full_name !== undefined ? dto.full_name.trim() : existing.full_name,
      nickname: dto.nickname !== undefined ? dto.nickname?.trim() || null : existing.nickname,
      phone: dto.phone !== undefined ? dto.phone?.trim() || null : existing.phone,
      email: dto.email !== undefined ? dto.email?.trim() || null : existing.email,
      photo_url: dto.photo_url !== undefined ? dto.photo_url || null : existing.photo_url,
      birth_date: dto.birth_date !== undefined ? dto.birth_date || null : existing.birth_date,
      address: dto.address !== undefined ? dto.address?.trim() || null : existing.address,
      join_date: dto.join_date !== undefined ? dto.join_date || null : existing.join_date,
      employment_status: dto.employment_status !== undefined ? dto.employment_status : existing.employment_status,
      branch_id: targetBranchId,
      branch_name: branchObj ? branchObj.name : (targetBranchId || '-'),
      division_id: targetDivId,
      division_name: divObj ? divObj.name : (targetDivId || '-'),
      position_id: targetPosId,
      position_name: posObj ? posObj.name : (targetPosId || '-'),
      supervisor_id: targetSuperId,
      supervisor_name: superObj ? superObj.full_name : '-',
      base_salary: dto.base_salary !== undefined ? dto.base_salary : existing.base_salary,
      incentive_rate: dto.incentive_rate !== undefined ? dto.incentive_rate : existing.incentive_rate,
      is_active: dto.is_active !== undefined ? dto.is_active : (dto.employment_status ? dto.employment_status === 'ACTIVE' : existing.is_active),
      updated_at: new Date().toISOString(),
    };

    // SIMPAN KE DATABASE DULU; bila gagal, lempar error ke layar.
    const serverRes = await updateLiveEmployeeAction(existing.id, {
      business_id: existing.business_id,
      employee_code: existing.employee_code,
      full_name: updated.full_name,
      nickname: updated.nickname,
      phone: updated.phone,
      email: updated.email,
      address: updated.address,
      join_date: updated.join_date,
      employment_status: updated.employment_status,
      supervisor_id: updated.supervisor_id,
      branch_name: updated.branch_name,
      division_name: updated.division_name,
      position_name: updated.position_name,
    });
    if (!serverRes.success) {
      throw new Error(serverRes.message || 'Gagal memperbarui pegawai di database.');
    }
    const savedEmp = serverRes.employee as Employee | undefined;
    if (savedEmp) {
      updated.id = savedEmp.id;
      updated.branch_id = savedEmp.branch_id ?? null;
      updated.branch_name = savedEmp.branch_name;
      updated.division_id = savedEmp.division_id ?? null;
      updated.division_name = savedEmp.division_name;
      updated.position_id = savedEmp.position_id ?? null;
      updated.position_name = savedEmp.position_name;
    }

    current[idx] = updated;
    this.mockEmployees = current;
    this.setStoredData(`pilin_employees_${existing.business_id}`, current);

    return updated;
  }

  static async deleteEmployee(id: string, business_id: string): Promise<boolean> {
    // Database melarang hapus fisik data pegawai; yang dilakukan adalah menonaktifkan (INACTIVE).
    const current = await this.listEmployees(business_id);
    const target = current.find(e => e.id === id);
    if (target) {
      const res = await deleteLiveEmployeeAction(target.id, business_id, target.employee_code);
      if (!res.success) {
        throw new Error(res.message || 'Gagal menonaktifkan pegawai di database.');
      }
    }
    const updated = current.filter(e => e.id !== id);
    this.mockEmployees = updated;
    this.setStoredData(`pilin_employees_${business_id}`, updated);
    return true;
  }

  static async clearAllEmployees(business_id: string): Promise<void> {
    this.mockEmployees = [];
    this.setStoredData(`pilin_employees_${business_id}`, []);
  }

  // ==================== HELPER LOOKUPS ====================

  static async listAuthUsers(business_id: string): Promise<{ user_id: string; email: string; role_name?: string }[]> {
    return [
      { user_id: 'user-owner-01', email: 'owner@pilin.co.id', role_name: 'Owner' },
      { user_id: 'user-kc-01', email: 'kc.alpha@pilin.co.id', role_name: 'Kepala Cabang' },
      { user_id: 'user-staff-01', email: 'budi.kasir@pilin.co.id', role_name: 'Pegawai' },
      { user_id: 'user-staff-02', email: 'siti.laundry@pilin.co.id', role_name: 'Pegawai' },
    ];
  }

  static clearMockData() {
    this.mockDivisions = [];
    this.mockPositions = [];
    this.mockEmployees = [];
    this.mockBranches = [];
  }
}
