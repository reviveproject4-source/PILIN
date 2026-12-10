export interface RegularTransactionItem {
  id: string;
  business_id: string;
  customer: string;
  phone: string;
  customerAddress?: string;
  service: string;
  qty: number;
  pricing_unit?: string;
  price: number;
  subtotal: number;
  discount_amount?: number;
  promo_name?: string;
  points_used?: number;
  points_discount?: number;
  deposit_used?: number;
  remaining_deposit_balance?: number;
  total: number;
  payment_type: 'LUNAS' | 'DP';
  pay_on_pickup?: boolean;
  dp_amount?: number;
  remaining_amount?: number;
  method: 'CASH' | 'QRIS_TRANSFER' | 'DEPOSIT';
  status: 'COMPLETED' | 'CANCELLED';
  time: string;
  date: string;
  cancelled_at?: string;
  cancelled_reason?: string;
  cancelled_by?: string;
  settled_at?: string;
  settle_method?: 'CASH' | 'QRIS_TRANSFER';
  items?: Array<{
    id: string;
    service: string;
    qty: number;
    price: number;
    pricing_unit: string;
    subtotal: number;
  }>;
}

export interface DepositTopupItem {
  id: string;
  business_id: string;
  customer_id: string;
  customer_name: string;
  customer_phone: string;
  amount: number;
  previous_balance: number;
  current_balance: number;
  payment_method: 'CASH' | 'QRIS_TRANSFER';
  status: 'SUCCESS' | 'CANCELLED';
  time: string;
  date: string;
  cancelled_at?: string;
  cancelled_reason?: string;
  cancelled_by?: string;
  notes?: string;
}

export class TransactionManagementService {
  private static defaultTransactions: RegularTransactionItem[] = [
    {
      id: 'NOT-2026-0895',
      business_id: '8ec99d6e-3f6f-47d4-910f-265cfe26c609',
      customer: 'Pak cece',
      phone: '081218388131',
      service: 'Cuci Kiloan Reguler',
      qty: 6,
      pricing_unit: 'kg',
      price: 10000,
      subtotal: 60000,
      discount_amount: 6000,
      promo_name: 'Promo Basic 10%',
      points_used: 0,
      points_discount: 0,
      total: 54000,
      payment_type: 'LUNAS',
      method: 'CASH',
      status: 'COMPLETED',
      time: '14:20 WIB',
      date: '2026-11-20',
    },
    {
      id: 'NOT-2026-0894',
      business_id: '8ec99d6e-3f6f-47d4-910f-265cfe26c609',
      customer: 'Bu Reynanda',
      phone: '081283164785',
      service: 'Bed Cover Jumbo + Sprei',
      qty: 1,
      pricing_unit: 'pcs',
      price: 35000,
      subtotal: 35000,
      discount_amount: 0,
      points_used: 5,
      points_discount: 5000,
      total: 30000,
      payment_type: 'LUNAS',
      method: 'QRIS_TRANSFER',
      status: 'COMPLETED',
      time: '12:10 WIB',
      date: '2026-11-20',
    },
    {
      id: 'NOT-2026-0893',
      business_id: '8ec99d6e-3f6f-47d4-910f-265cfe26c609',
      customer: 'Bu sonya',
      phone: '085694206061',
      service: 'Cuci Kiloan Express 1 Hari',
      qty: 4,
      pricing_unit: 'kg',
      price: 15000,
      subtotal: 60000,
      discount_amount: 0,
      points_used: 0,
      points_discount: 0,
      total: 60000,
      payment_type: 'DP',
      dp_amount: 30000,
      remaining_amount: 30000,
      method: 'CASH',
      status: 'COMPLETED',
      time: '10:45 WIB',
      date: '2026-11-20',
    },
  ];

  private static defaultTopups: DepositTopupItem[] = [
    {
      id: 'DEP-2026-0001',
      business_id: '8ec99d6e-3f6f-47d4-910f-265cfe26c609',
      customer_id: 'cust-sl-081218388131',
      customer_name: 'Pak cece',
      customer_phone: '081218388131',
      amount: 200000,
      previous_balance: 0,
      current_balance: 200000,
      payment_method: 'CASH',
      status: 'SUCCESS',
      time: '09:15 WIB',
      date: '2026-11-20',
      notes: 'Paket Deposit Laundry Hemat',
    },
    {
      id: 'DEP-2026-0002',
      business_id: '8ec99d6e-3f6f-47d4-910f-265cfe26c609',
      customer_id: 'cust-sl-081283164785',
      customer_name: 'Bu Reynanda',
      customer_phone: '081283164785',
      amount: 150000,
      previous_balance: 25000,
      current_balance: 175000,
      payment_method: 'QRIS_TRANSFER',
      status: 'SUCCESS',
      time: '11:00 WIB',
      date: '2026-11-20',
      notes: 'Top up bulanan',
    },
  ];

  /** Hanya mode demo yang boleh memakai nota contoh dan salinan umum. Usaha sungguhan terisolasi. */
  private static isLegacyOrDemoBusiness(businessId?: string): boolean {
    return (
      !businessId ||
      businessId === 'demo' ||
      businessId === 'demo-tenant'
    );
  }

  /** Ekstrak nomor urut terbesar dari ID nota berformat NOT-YYYY-NNNN. */
  static extractMaxNotaSequence(
    lists: Array<Array<{ id?: string }>>,
    minBaseline: number = 892
  ): number {
    let maxSeq = minBaseline;
    for (const list of lists) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        const match = String(item?.id || '').match(/^NOT-\d{4}-(\d+)/i);
        if (match) {
          const num = parseInt(match[1], 10);
          if (Number.isFinite(num) && num > maxSeq) {
            maxSeq = num;
          }
        }
      }
    }
    return maxSeq;
  }

  /** Hasilkan ID nota unik yang selalu maju dan tidak pernah mengulang nomor lama. */
  static generateNextNotaId(
    businessId: string,
    extraTransactions: Array<{ id?: string }> = []
  ): string {
    const existingReg = this.getRegularTransactions(businessId);
    const nextSeq = this.extractMaxNotaSequence([existingReg, extraTransactions]) + 1;
    const year = new Date().getFullYear();
    return `NOT-${year}-${String(nextSeq).padStart(4, '0')}`;
  }

  // Tanda pengenal persis nota contoh bawaan (id + nama + telepon). Hanya yang cocok ketiganya yang dianggap contoh.
  private static SEED_SIGNATURES = ['NOT-2026-0895|Pak cece|081218388131', 'NOT-2026-0894|Bu Reynanda|081283164785', 'NOT-2026-0893|Bu sonya|085694206061', 'NOT-2026-0892|Pak cece|081218388131', 'NOT-2026-0891|Bu Reynanda|081283164785', 'NOT-2026-0890|Bu sonya|085694206061'];

  static isSeedNote(n: { id?: string; customer?: string; phone?: string } | null | undefined): boolean {
    if (!n) return false;
    return this.SEED_SIGNATURES.includes(`${n.id}|${n.customer}|${n.phone}`);
  }

  /** Buang nota contoh dari daftar usaha sungguhan. Nota asli (tanda pengenal berbeda) tidak disentuh. */
  static stripSeedNotes<T extends { id?: string; customer?: string; phone?: string }>(list: T[]): { kept: T[]; removed: T[] } {
    const kept: T[] = []; const removed: T[] = [];
    for (const n of list) (this.isSeedNote(n) ? removed : kept).push(n);
    return { kept, removed };
  }

  static getRegularTransactions(businessId: string = '8ec99d6e-3f6f-47d4-910f-265cfe26c609'): RegularTransactionItem[] {
    if (typeof window !== 'undefined') {
      try {
        const direct = localStorage.getItem(`pilin_regular_trx_${businessId}`);
        if (direct) {
          const parsed = JSON.parse(direct);
          if (Array.isArray(parsed) && parsed.length > 0) {
            if (!this.isLegacyOrDemoBusiness(businessId)) {
              const { kept, removed } = this.stripSeedNotes(parsed);
              if (removed.length > 0) {
                try {
                  localStorage.setItem(`pilin_seed_removed_backup_${businessId}`, JSON.stringify(removed));
                  localStorage.setItem(`pilin_regular_trx_${businessId}`, JSON.stringify(kept));
                } catch {}
                return kept;
              }
            }
            return parsed;
          }
        }
        if (this.isLegacyOrDemoBusiness(businessId)) {
          const master = localStorage.getItem('pilin_regular_trx_master');
          if (master) {
            const parsed = JSON.parse(master);
            if (Array.isArray(parsed) && parsed.length > 0) return parsed;
          }
        }
      } catch {}
    }
    // Nota contoh hanya untuk demo. Usaha sungguhan selalu mulai kosong.
    return this.isLegacyOrDemoBusiness(businessId) ? [...this.defaultTransactions] : [];
  }

  static saveRegularTransactions(businessId: string, list: RegularTransactionItem[]): void {
    if (typeof window !== 'undefined') {
      try {
        const json = JSON.stringify(list);
        localStorage.setItem(`pilin_regular_trx_${businessId}`, json);
        if (this.isLegacyOrDemoBusiness(businessId)) {
          try {
            localStorage.setItem('pilin_regular_trx_master', json);
            localStorage.setItem('pilin_regular_trx_default', json);
          } catch {}
        }
        window.dispatchEvent(new Event('pilin_transactions_updated'));
      } catch {}
    }
  }

  static addRegularTransaction(businessId: string, trx: RegularTransactionItem): RegularTransactionItem {
    const list = this.getRegularTransactions(businessId);
    let safeTrx = trx;
    if (list.some(t => t.id === trx.id)) {
      const uniqueId = this.generateNextNotaId(businessId, [trx]);
      safeTrx = { ...trx, id: uniqueId };
    }
    const updated = [safeTrx, ...list];
    this.saveRegularTransactions(businessId, updated);
    return safeTrx;
  }

  /** Catat pelunasan sisa DP dari kasir ke rekap Owner. */
  static settleRegularTransaction(
    businessId: string,
    trxId: string,
    method: 'CASH' | 'QRIS_TRANSFER',
    settledAtIso: string
  ): boolean {
    const list = this.getRegularTransactions(businessId);
    if (!list.some(t => t.id === trxId)) return false;
    this.saveRegularTransactions(
      businessId,
      list.map(t => (t.id === trxId
        ? { ...t, payment_type: 'LUNAS' as const, remaining_amount: 0, settled_at: settledAtIso, settle_method: method }
        : t))
    );
    return true;
  }

  static cancelRegularTransaction(
    businessId: string,
    trxId: string,
    reason: string,
    cancelledBy: string = 'Owner'
  ): { success: boolean; message: string } {
    const list = this.getRegularTransactions(businessId);
    const found = list.find(t => t.id === trxId);
    if (!found) {
      return { success: false, message: `Nota ${trxId} tidak ditemukan.` };
    }
    if (found.status === 'CANCELLED') {
      return { success: false, message: `Nota ${trxId} sudah dalam status dibatalkan.` };
    }

    const updated = list.map(t => {
      if (t.id === trxId) {
        return {
          ...t,
          status: 'CANCELLED' as const,
          cancelled_at: new Date().toISOString(),
          cancelled_reason: reason || 'Dibatalkan oleh Owner',
          cancelled_by: cancelledBy,
        };
      }
      return t;
    });

    this.saveRegularTransactions(businessId, updated);
    return { success: true, message: `Nota ${trxId} berhasil dihapus/dibatalkan secara resmi.` };
  }

  static getDepositTopups(businessId: string = '8ec99d6e-3f6f-47d4-910f-265cfe26c609'): DepositTopupItem[] {
    if (typeof window !== 'undefined') {
      try {
        const direct = localStorage.getItem(`pilin_deposit_topups_${businessId}`);
        if (direct) {
          const parsed = JSON.parse(direct);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
        if (this.isLegacyOrDemoBusiness(businessId)) {
          const master = localStorage.getItem('pilin_deposit_topups_master');
          if (master) {
            const parsed = JSON.parse(master);
            if (Array.isArray(parsed) && parsed.length > 0) return parsed;
          }
        }
      } catch {}
    }
    return this.isLegacyOrDemoBusiness(businessId) ? [...this.defaultTopups] : [];
  }

  static saveDepositTopups(businessId: string, list: DepositTopupItem[]): void {
    if (typeof window !== 'undefined') {
      try {
        const json = JSON.stringify(list);
        localStorage.setItem(`pilin_deposit_topups_${businessId}`, json);
        if (this.isLegacyOrDemoBusiness(businessId)) {
          try {
            localStorage.setItem('pilin_deposit_topups_master', json);
            localStorage.setItem('pilin_deposit_topups_default', json);
          } catch {}
        }
        window.dispatchEvent(new Event('pilin_deposits_updated'));
      } catch {}
    }
  }

  static addDepositTopup(businessId: string, item: DepositTopupItem): void {
    const list = this.getDepositTopups(businessId);
    const updated = [item, ...list.filter(d => d.id !== item.id)];
    this.saveDepositTopups(businessId, updated);
  }

  static cancelDepositTopup(
    businessId: string,
    topupId: string,
    reason: string,
    cancelledBy: string = 'Owner'
  ): { success: boolean; message: string; refundedAmount?: number; customerPhone?: string } {
    const list = this.getDepositTopups(businessId);
    const found = list.find(d => d.id === topupId);
    if (!found) {
      return { success: false, message: `Transaksi deposit ${topupId} tidak ditemukan.` };
    }
    if (found.status === 'CANCELLED') {
      return { success: false, message: `Transaksi deposit ${topupId} sudah pernah dibatalkan.` };
    }

    const updated = list.map(d => {
      if (d.id === topupId) {
        return {
          ...d,
          status: 'CANCELLED' as const,
          cancelled_at: new Date().toISOString(),
          cancelled_reason: reason || 'Dibatalkan oleh Owner',
          cancelled_by: cancelledBy,
        };
      }
      return d;
    });

    this.saveDepositTopups(businessId, updated);
    return {
      success: true,
      message: `Top-up deposit ${topupId} sebesar Rp ${found.amount.toLocaleString('id-ID')} berhasil dibatalkan.`,
      refundedAmount: found.amount,
      customerPhone: found.customer_phone,
    };
  }
}
