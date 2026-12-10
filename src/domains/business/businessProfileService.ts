import { isDemoBusiness } from '@/domains/tenant/tenantIsolation';
import { saveLiveBusinessProfileAction } from '@/app/actions/businessActions';

export interface BusinessProfileConfig {
  business_id: string;
  business_name: string;
  business_address: string;
  business_phone: string;
  logo_url?: string | null;
  business_type?: 'JASA' | 'RETAIL' | 'HYBRID';
  default_service_duration_hours?: number;
  terms_and_conditions: string;
  updated_at: string;
}

export class BusinessProfileService {
  private static defaultProfile: BusinessProfileConfig = {
    business_id: '8ec99d6e-3f6f-47d4-910f-265cfe26c609',
    business_name: 'Trio R Laundry',
    business_address: 'Trio R Laundry, Indonesia',
    business_phone: '081218388131',
    logo_url: '/logo.png',
    business_type: 'JASA',
    default_service_duration_hours: 24,
    terms_and_conditions: '1. Perhitungan nota dihitung berdasarkan nota resmi saat penyerahan pakaian.\n2. Komplain maksimal 1x24 jam setelah cucian diambil dengan membawa nota ini.\n3. Pakaian yang tidak diambil lebih dari 30 hari di luar tanggung jawab kami.',
    updated_at: new Date().toISOString(),
  };

  private static inMemoryStore = new Map<string, BusinessProfileConfig>();

  /** Profil awal. Demo memakai contoh; usaha sungguhan mulai netral sampai pemilik mengisi Identitas Usaha. */
  private static defaultFor(businessId: string): BusinessProfileConfig {
    if (isDemoBusiness(businessId)) return { ...this.defaultProfile, business_id: businessId };
    return {
      ...this.defaultProfile,
      business_id: businessId,
      business_name: 'Nama usaha belum diisi',
      business_address: '',
      business_phone: '',
    };
  }

  static getProfile(businessId: string = '8ec99d6e-3f6f-47d4-910f-265cfe26c609'): BusinessProfileConfig {
    if (typeof window !== 'undefined') {
      try {
        // 1. Direct tenant match
        const stored = localStorage.getItem(`pilin_business_profile_${businessId}`);
        if (stored) {
          const parsed = JSON.parse(stored);
          this.inMemoryStore.set(businessId, parsed);
          return parsed;
        }

        // Usaha sungguhan tidak boleh meminjam profil usaha lain (salinan umum / pindai semua kunci).
        if (!isDemoBusiness(businessId)) {
          const inMemOwn = this.inMemoryStore.get(businessId);
          return inMemOwn ? { ...inMemOwn } : this.defaultFor(businessId);
        }

        // 2. Master / Global backup profile (khusus demo)
        const master = localStorage.getItem('pilin_business_profile_master') ||
                       localStorage.getItem('pilin_business_profile_default');
        if (master) {
          const parsed = JSON.parse(master);
          this.inMemoryStore.set(businessId, parsed);
          return parsed;
        }

        // 3. Scan all localStorage keys for any valid business profile
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith('pilin_business_profile_')) {
            const raw = localStorage.getItem(key);
            if (raw) {
              const val = JSON.parse(raw);
              if (val && val.business_phone && val.business_name) {
                this.inMemoryStore.set(businessId, val);
                return val;
              }
            }
          }
        }
      } catch (e) {
        console.error('Failed to read business profile from localStorage', e);
      }
    }

    const inMem = this.inMemoryStore.get(businessId);
    if (inMem) return { ...inMem };

    return this.defaultFor(businessId);
  }

  static updateProfile(
    businessId: string = '8ec99d6e-3f6f-47d4-910f-265cfe26c609',
    updates: Partial<Omit<BusinessProfileConfig, 'business_id'>>
  ): BusinessProfileConfig {
    const current = this.getProfile(businessId);
    const updated: BusinessProfileConfig = {
      ...current,
      ...updates,
      updated_at: new Date().toISOString(),
    };

    this.inMemoryStore.set(businessId, updated);

    if (typeof window !== 'undefined') {
      try {
        const json = JSON.stringify(updated);
        localStorage.setItem(`pilin_business_profile_${businessId}`, json);
        if (isDemoBusiness(businessId)) {
          localStorage.setItem('pilin_business_profile_master', json);
          localStorage.setItem('pilin_business_profile_default', json);
        }
        window.dispatchEvent(new Event('pilin_business_profile_updated'));
      } catch (e) {
        console.error('Failed to save business profile to localStorage', e);
      }
    }

    // Background server sync
    try {
      saveLiveBusinessProfileAction(businessId, updates).catch(() => {});
    } catch {}

    return updated;
  }
}
