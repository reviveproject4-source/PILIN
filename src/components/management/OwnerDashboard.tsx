'use client';

import { SpkSettingsPanel } from '@/components/management/SpkSettingsPanel';
import { OwnerSummaryPanel } from '@/components/management/OwnerSummaryPanel';
import { getSessionBusinessNameAction } from '@/app/actions/authActions';
import React, { useState, useEffect } from 'react';
import { 
  TrendingUp, TrendingDown, DollarSign, Users, 
  CheckCircle2, ArrowUpRight, Shield, Calendar, 
  HelpCircle, BarChart3, Database, Sparkles, Upload, Building2, Filter, Activity,
  FileSpreadsheet, Tag, Receipt, Percent
} from 'lucide-react';
import { ManagementControlDashboard } from './ManagementControlDashboard';
import { TransaksiPembatalanDashboard } from './TransaksiPembatalanDashboard';
import { PromoLoyaltyDashboard } from './PromoLoyaltyDashboard';
import { PeopleManagementDashboard } from '../people/PeopleManagementDashboard';
import { FinanceHppDashboard } from '../finance/FinanceHppDashboard';
import { ProductMasterDashboard } from '../catalog/ProductMasterDashboard';
import { LaporanPromosiOtomatis } from '../promotion/LaporanPromosiOtomatis';
import { LaporanOtorisasiControl } from '../control/LaporanOtorisasiControl';
import { AnalisisInteligensiBisnis } from '../intelligence/AnalisisInteligensiBisnis';
import { IdentitasUsahaDashboard } from './IdentitasUsahaDashboard';
import { DataImportExportManager } from '../admin/DataImportExportManager';
import { DashboardTopBar, DashboardRole } from '../layout/DashboardTopBar';
import { PeopleRepository, BranchItem } from '@/domains/people/peopleRepository';
import { TenantService } from '@/domains/tenant/tenantService';
import { TenantOnboardingModal } from '../tenant/TenantOnboardingModal';
import { Employee } from '@/domains/people/people.types';
import { ServiceCatalogService, ServiceCatalogItem } from '@/domains/catalog/serviceCatalogService';
import { RetentionDomainService, SapaanLogRecord } from '@/domains/retention/retentionDomainService';
import { AlertTriangle, Clock, MessageSquare, Send, BellRing, PackageCheck, ExternalLink } from 'lucide-react';

interface OwnerDashboardProps {
  businessId?: string;
  branchId?: string;
  actorUserId?: string;
  isDemo?: boolean;
  onRoleChange?: (role: DashboardRole) => void;
  onLogout?: () => void;
}

export function OwnerDashboard({
  businessId = 'tenant-001',
  branchId = 'branch-001',
  actorUserId = 'user-owner-01',
  isDemo = false,
  onRoleChange,
  onLogout,
}: OwnerDashboardProps) {
  const [activeSidebarMenu, setActiveSidebarMenu] = useState<string>('EXECUTIVE_OVERVIEW');
  const [masterDataSubTab, setMasterDataSubTab] = useState<'PEGAWAI' | 'CATALOG' | 'IMPORT_EXPORT'>('PEGAWAI');
  const [importExportDefaultTab, setImportExportDefaultTab] = useState<'CUSTOMER' | 'CATALOG'>('CUSTOMER');
  const [activeRole] = useState<'OWNER' | 'KEPALA_CABANG' | 'PEGAWAI'>('OWNER');

  const [isOnboarded, setIsOnboarded] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return isDemo ? true : TenantService.isOnboarded();
  });
  const [trialInfo, setTrialInfo] = useState<{ isActive: boolean; daysRemaining: number; endDateFormatted: string; businessName: string } | null>(null);

  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [stockAlerts, setStockAlerts] = useState<ServiceCatalogItem[]>([]);
  const [crmLogs, setCrmLogs] = useState<SapaanLogRecord[]>([]);
  const [crmFilter, setCrmFilter] = useState<'ALL' | 'JASA' | 'RETAIL'>('ALL');
  const [employees, setEmployees] = useState<Employee[]>([]);
  // Nama usaha dari sesi login (bukan dari data HP), supaya HP yang dipakai beberapa usaha tidak tertukar.
  const [sessionBizName, setSessionBizName] = useState<string | null>(null);
  useEffect(() => {
    if (isDemo) return;
    getSessionBusinessNameAction().then(setSessionBizName).catch(() => setSessionBizName(null));
  }, [isDemo, businessId]);

  useEffect(() => {
    if (!isDemo) {
      const onboarded = TenantService.isOnboarded();
      setIsOnboarded(onboarded);
      setTrialInfo(TenantService.getTrialInfo());
    }
  }, [isDemo]);

  useEffect(() => {
    PeopleRepository.listBranches(businessId, isDemo).then(setBranches);
    PeopleRepository.listEmployees(businessId).then(setEmployees);
    setStockAlerts(ServiceCatalogService.getStockAlertItems(businessId));
    setCrmLogs(RetentionDomainService.getSapaanLogs(isDemo));
  }, [businessId, isDemo]);

  if (!isDemo && !isOnboarded) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans flex flex-col selection:bg-[#F26522] selection:text-white transition-colors duration-200">
        <DashboardTopBar role="OWNER" onLogout={onLogout} onRoleChange={onRoleChange} isDemo={isDemo} businessId={businessId} />
        <div className="flex-1 flex items-center justify-center p-4">
          <TenantOnboardingModal
            onSuccess={() => {
              setIsOnboarded(true);
              setTrialInfo(TenantService.getTrialInfo());
            }}
          />
        </div>
      </div>
    );
  }

  const currentDateFormatted = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(new Date());

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans flex flex-col selection:bg-[#F26522] selection:text-white transition-colors duration-200">
      {/* Top Bar Header */}
      <DashboardTopBar role="OWNER" onLogout={onLogout} onRoleChange={onRoleChange} isDemo={isDemo} businessId={businessId} />

      {/* Mobile & Tablet Horizontal Scroll Navigation */}
      <div className="lg:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 p-2 overflow-x-auto flex space-x-2 shrink-0">
        {[
          { id: 'EXECUTIVE_OVERVIEW', label: '📊 Ringkasan' },
          { id: 'TRANSAKSI_PEMBATALAN', label: '🧾 Transaksi & Pembatalan' },
          { id: 'SPK_SETTINGS', label: '🛠️ SPK & Notif Selesai' },
          { id: 'MENU_PROMO', label: '🏷️ Menu Promo & Loyalty' },
          { id: 'SYSTEM_IMPORT', label: '📥 Impor & Ekspor Data' },
          { id: 'MASTER_DATA', label: '🗄️ Master Data' },
          { id: 'PERFORMA_CABANG', label: '🏢 Cabang' },
          { id: 'MANAJEMEN_PEGAWAI', label: '👥 Pegawai' },
          { id: 'FINANCE_REPORT', label: '💰 Keuangan' },
          { id: 'PROMOSI_OTOMATIS', label: '✨ Promosi' },
          { id: 'OTORISASI_CONTROL', label: '🛡️ Otorisasi' },
          { id: 'ANALISIS_INTELIGENSI', label: '📈 Analisis' },
          { id: 'IDENTITAS_USAHA', label: '🏪 Identitas' },
        ].map((item) => {
          const isActive = activeSidebarMenu === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveSidebarMenu(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                isActive ? 'bg-[#1f3a8a] text-white shadow' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Main Body Grid Layout: Left Sidebar + Right Dashboard */}
      <div className="flex-1 flex overflow-hidden">
        {/* LEFT SIDEBAR NAVIGATION */}
        <aside className="w-64 bg-slate-900 dark:bg-[#0B172A] text-slate-200 dark:text-slate-300 flex flex-col justify-between p-4 border-r border-slate-800 shrink-0 hidden lg:flex">
          <div className="space-y-6">
            {/* Official Logo */}
            <div className="flex items-center space-x-3 px-2 pt-2">
              <img
                src="/logo.png"
                alt="PILIN ERP"
                className="w-10 h-10 rounded-full object-cover border border-white/20 shrink-0 shadow-md"
                onError={(e) => { e.currentTarget.style.display = 'none'; }}
              />
              <div>
                <div className="font-black text-white text-base tracking-wider leading-none">PILIN ERP</div>
              </div>
            </div>

            {/* Active Owner Badge */}
            <div className="bg-slate-950/80 border border-slate-800 p-2.5 rounded-xl flex items-center justify-between">
              <span className="text-xs font-bold text-white tracking-wide">
                DASHBOARD OWNER
              </span>
              <span className="text-[9px] font-extrabold px-2 py-0.5 rounded-md uppercase bg-[#10B981]/20 text-[#10B981] border border-[#10B981]/40">
                AKTIF
              </span>
            </div>

            {/* Sidebar Menu Items */}
            <nav className="space-y-0.5">
              {([
                { g: '', items: [{ id: 'EXECUTIVE_OVERVIEW', label: 'Ringkasan', icon: LayoutDashboardIcon }] },
                { g: 'OPERASIONAL', items: [
                  { id: 'TRANSAKSI_PEMBATALAN', label: 'Transaksi & Pembatalan', icon: ReceiptIcon },
                  { id: 'SPK_SETTINGS', label: 'SPK & Notif Selesai', icon: ReceiptIcon },
                ] },
                { g: 'DATA USAHA', items: [
                  { id: 'MANAJEMEN_PEGAWAI', label: 'Pegawai', icon: UsersIcon },
                  { id: 'MASTER_DATA', label: 'Layanan, Harga & Master Data', icon: DatabaseIcon },
                  { id: 'SYSTEM_IMPORT', label: 'Pelanggan (Impor/Ekspor)', icon: UploadIcon },
                  { id: 'IDENTITAS_USAHA', label: 'Identitas Usaha & Nota', icon: StoreIcon },
                ] },
                { g: 'PEMASARAN', items: [
                  { id: 'MENU_PROMO', label: 'Promo & Loyalty', icon: PromoIcon },
                  { id: 'PROMOSI_OTOMATIS', label: 'Promosi Otomatis', icon: SparklesIcon },
                ] },
                { g: 'LAPORAN', items: [
                  { id: 'FINANCE_REPORT', label: 'Laba Rugi & Keuangan', icon: DollarIcon },
                  { id: 'ANALISIS_INTELIGENSI', label: 'Analisis', icon: BarChartIcon },
                  { id: 'PERFORMA_CABANG', label: 'Cabang', icon: BuildingIcon },
                  { id: 'OTORISASI_CONTROL', label: 'Otorisasi & Control', icon: ShieldIcon },
                ] },
              ]).map(group => (
                <div key={group.g || 'top'}>
                  {group.g && <div className="px-3 pt-4 pb-1 text-[10px] font-extrabold tracking-wider text-slate-500">{group.g}</div>}
                  {group.items.map((item) => {
                    const IconComponent = item.icon;
                    const isActive = activeSidebarMenu === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => setActiveSidebarMenu(item.id)}
                        className={`w-full flex items-center space-x-3 px-3 py-2 rounded-xl text-xs font-semibold transition-all text-left ${
                          isActive ? 'bg-[#2563EB] text-white shadow-md font-bold' : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                        }`}
                      >
                        <IconComponent className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>
          </div>

          {/* Bottom Widgets */}
          <div className="space-y-3 pt-4 border-t border-slate-800">
            <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
              <div className="flex items-center space-x-2 text-white font-bold text-xs">
                <CrownIcon className="w-4 h-4 text-amber-400" />
                <span>PILIN Enterprise ERP</span>
              </div>
            </div>

            <button className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-xl border border-slate-700 transition-colors flex items-center justify-center gap-2 cursor-pointer">
              <HelpCircle className="w-3.5 h-3.5 text-[#F26522]" />
              <span>Bantuan & Panduan Sistem</span>
            </button>
          </div>
        </aside>

        {/* RIGHT DASHBOARD CONTENT AREA */}
        <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8 space-y-6">
          {!isDemo && !isOnboarded && (
            <TenantOnboardingModal
              onSuccess={() => {
                setIsOnboarded(true);
                setTrialInfo(TenantService.getTrialInfo());
              }}
            />
          )}

          {!isDemo && isOnboarded && trialInfo && (
            <div className="bg-slate-900 border border-emerald-500/30 p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs shadow-md">
              <div className="flex items-center space-x-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center font-black text-sm">
                  ✨
                </div>
                <div>
                  <div className="font-extrabold text-white text-sm">
                    Masa Uji Coba (Trial 14 Hari){sessionBizName ? ` — ${sessionBizName}` : ''}
                  </div>
                  <div className="text-[11px] text-slate-300 font-mono mt-0.5">
                    Status: Aktif • Berakhir pada {trialInfo.endDateFormatted} ({trialInfo.daysRemaining} hari tersisa)
                  </div>
                </div>
              </div>
              <div className="flex items-center space-x-2">
                <span className="text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-3 py-1 rounded-lg uppercase tracking-wide">
                  TRIAL 14 HARI
                </span>
              </div>
            </div>
          )}

          {/* MENU 1: EXECUTIVE OVERVIEW */}
          {activeSidebarMenu === 'EXECUTIVE_OVERVIEW' && (
            <div className="space-y-6">
              <OwnerSummaryPanel businessId={businessId} businessName={isDemo ? trialInfo?.businessName : (sessionBizName || undefined)} onOpenMenu={(id) => { setActiveSidebarMenu(id); if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' }); }} />

              {/* PERINGATAN STOK MENIPIS UNTUK OWNER (RETAIL & BAHAN BAKU) */}
              {stockAlerts.length > 0 && (
                <div className="bg-rose-50 dark:bg-rose-950/40 border-2 border-rose-400 dark:border-rose-800 p-5 rounded-2xl shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rose-200 dark:border-rose-800 pb-3">
                    <div className="flex items-center space-x-2.5">
                      <div className="w-8 h-8 rounded-lg bg-rose-600 text-white flex items-center justify-center font-bold">
                        <AlertTriangle className="w-4 h-4 animate-bounce" />
                      </div>
                      <h2 className="text-sm font-black text-rose-900 dark:text-rose-200 uppercase tracking-wider">
                        Peringatan Stok Menipis & Jadwal Reorder ke Vendor
                      </h2>
                    </div>
                    <span className="bg-rose-600 text-white text-[10px] font-extrabold px-2.5 py-1 rounded-full uppercase tracking-wide">
                      {stockAlerts.length} Item Perlu Restock
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {stockAlerts.map((item) => (
                      <div key={item.id} className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-rose-200 dark:border-rose-900/60 shadow-sm space-y-2">
                        <div className="flex items-start justify-between">
                          <div>
                            <span className="text-[10px] font-mono text-slate-400">{item.sku}</span>
                            <div className="font-bold text-xs text-slate-900 dark:text-white mt-0.5">{item.nama}</div>
                          </div>
                          <span className="bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 font-black text-[10px] px-2 py-0.5 rounded-md">
                            Sisa: {item.stock_qty ?? 0} Pcs
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-100 dark:border-slate-800">
                          <span className="text-slate-500">Batas Minimum: <strong>{item.stock_alert_threshold ?? 5} Pcs</strong></span>
                          <button
                            type="button"
                            onClick={() => setActiveSidebarMenu('MASTER_DATA')}
                            className="text-[#F26522] hover:underline font-bold text-[11px] cursor-pointer"
                          >
                            Kelola Stok →
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

            </div>
          )}

          {/* OTHER SIDEBAR MENU VIEWS */}
          {activeSidebarMenu === 'MANAJEMEN_PEGAWAI' && (
            <PeopleManagementDashboard
              businessId={businessId}
              actorUserId={actorUserId}
              actorRole={activeRole}
              initialTab="DIVISION"
            />
          )}

          {activeSidebarMenu === 'MASTER_DATA' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
                <div>
                  <h2 className="text-xl font-black text-[#0F2547] dark:text-white tracking-tight">
                    Input Master Data Perusahaan
                  </h2>
                </div>

                <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
                  <button
                    onClick={() => setMasterDataSubTab('PEGAWAI')}
                    className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      masterDataSubTab === 'PEGAWAI'
                        ? 'bg-[#F26522] text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    👤 Input Master Data Pegawai
                  </button>
                  <button
                    onClick={() => setMasterDataSubTab('CATALOG')}
                    className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      masterDataSubTab === 'CATALOG'
                        ? 'bg-[#F26522] text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    🏷️ Input Master Layanan & BOM
                  </button>
                  <button
                    onClick={() => setMasterDataSubTab('IMPORT_EXPORT')}
                    className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      masterDataSubTab === 'IMPORT_EXPORT'
                        ? 'bg-[#F26522] text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    📥 Impor & Ekspor Excel
                  </button>
                </div>
              </div>

              {masterDataSubTab === 'PEGAWAI' && (
                <PeopleManagementDashboard
                  businessId={businessId}
                  actorUserId={actorUserId}
                  actorRole={activeRole}
                  initialTab="EMPLOYEE"
                />
              )}
              {masterDataSubTab === 'CATALOG' && (
                <ProductMasterDashboard businessId={businessId} />
              )}
              {masterDataSubTab === 'IMPORT_EXPORT' && (
                <DataImportExportManager
                  businessId={businessId}
                  branchId={branchId}
                  defaultTab={importExportDefaultTab}
                  onCatalogImportSuccess={() => {
                    setStockAlerts(ServiceCatalogService.getStockAlertItems(businessId));
                  }}
                />
              )}
            </div>
          )}

          {activeSidebarMenu === 'TRANSAKSI_PEMBATALAN' && (
            <TransaksiPembatalanDashboard businessId={businessId} actorUserId={actorUserId} />
          )}

          {activeSidebarMenu === 'SPK_SETTINGS' && (
            <SpkSettingsPanel businessId={businessId} />
          )}

          {activeSidebarMenu === 'MENU_PROMO' && (
            <PromoLoyaltyDashboard businessId={businessId} />
          )}

          {activeSidebarMenu === 'FINANCE_REPORT' && (
            <FinanceHppDashboard />
          )}

          {activeSidebarMenu === 'OTORISASI_CONTROL' && (
            <LaporanOtorisasiControl />
          )}

          {activeSidebarMenu === 'SYSTEM_IMPORT' && (
            <DataImportExportManager 
              businessId={businessId} 
              branchId={branchId} 
              defaultTab={importExportDefaultTab}
              onCatalogImportSuccess={() => {
                setStockAlerts(ServiceCatalogService.getStockAlertItems(businessId));
              }}
            />
          )}

          {activeSidebarMenu === 'PROMOSI_OTOMATIS' && (
            <LaporanPromosiOtomatis />
          )}

          {activeSidebarMenu === 'ANALISIS_INTELIGENSI' && (
            <AnalisisInteligensiBisnis isDemo={isDemo} />
          )}

          {activeSidebarMenu === 'IDENTITAS_USAHA' && (
            <IdentitasUsahaDashboard businessId={businessId} />
          )}

          {(activeSidebarMenu === 'PERFORMA_CABANG' || activeSidebarMenu === 'DATABASE_PELANGGAN') && (
            <OwnerPerformaCabangView businessId={businessId} actorUserId={actorUserId} isDemo={isDemo} />
          )}
        </main>
      </div>
    </div>
  );
}

// Performa Cabang View with Branch Selector for Owner
function OwnerPerformaCabangView({
  businessId,
  actorUserId,
  isDemo = false,
}: {
  businessId: string;
  actorUserId: string;
  isDemo?: boolean;
}) {
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>('');

  useEffect(() => {
    async function loadBranches() {
      try {
        const data = await PeopleRepository.listBranches(businessId, isDemo);
        if (data && data.length > 0) {
          setBranches(data);
          setSelectedBranchId(data[0].id);
        } else {
          setBranches([]);
          setSelectedBranchId('');
        }
      } catch (err) {
        console.error('Failed to load branches for selector', err);
      }
    }
    loadBranches();
  }, [businessId, isDemo]);

  return (
    <div className="space-y-6">
      {/* Top Branch Selector Bar for Owner */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-4 transition-colors">
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#F26522] to-amber-500 flex items-center justify-center text-white font-black shadow-md shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-extrabold text-[#0F2547] dark:text-white leading-none">
              Performa Cabang (Pusat Kendali Operasional)
            </h1>
          </div>
        </div>

        <div className="flex items-center space-x-2 bg-slate-50 dark:bg-slate-950 p-2 rounded-xl border border-slate-200 dark:border-slate-800">
          <Filter className="w-4 h-4 text-[#F26522]" />
          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Pilih Cabang:</span>
          <select
            value={selectedBranchId}
            onChange={(e) => setSelectedBranchId(e.target.value)}
            className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 font-bold text-slate-900 dark:text-white text-xs focus:outline-none focus:border-[#F26522] shadow-sm cursor-pointer min-w-[220px]"
          >
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                🏢 {b.name} ({b.code || b.id})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Dashboard Kepala Cabang (ManagementControlDashboard) for Selected Branch */}
      {selectedBranchId && (
        <ManagementControlDashboard
          key={selectedBranchId}
          businessId={businessId}
          branchId={selectedBranchId}
          actorUserId={actorUserId}
          actorRole="OWNER"
          isDemo={isDemo}
        />
      )}
    </div>
  );
}

// Icon Helper Components
function LayoutDashboardIcon(props: any) { return <BarChart3 {...props} />; }
function ReceiptIcon(props: any) { return <Receipt {...props} />; }
function PromoIcon(props: any) { return <Tag {...props} />; }
function BuildingIcon(props: any) { return <Building2 {...props} />; }
function UsersIcon(props: any) { return <Users {...props} />; }
function DatabaseIcon(props: any) { return <Database {...props} />; }
function DollarIcon(props: any) { return <DollarSign {...props} />; }
function SparklesIcon(props: any) { return <Sparkles {...props} />; }
function ShieldIcon(props: any) { return <Shield {...props} />; }
function BarChartIcon(props: any) { return <BarChart3 {...props} />; }
function StoreIcon(props: any) { return <Building2 {...props} />; }
function UploadIcon(props: any) { return <Upload {...props} />; }
function CrownIcon(props: any) {
  return (
    <svg fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" className={props.className}>
      <path d="M2 4l3 12h14l3-12-6 7-4-7-4 7-6-7z" />
    </svg>
  );
}
