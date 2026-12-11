'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { ClipboardList, Banknote, Users, Tag, Gift, BarChart3, Store, Receipt } from 'lucide-react';
import { TransactionManagementService } from '@/domains/commerce/transactionManagementService';
import { ownerSummary, mergeNotes, noteTime, omzetSeries, type Periode } from '@/domains/commerce/ownerSummary';
import { remainingOf } from '@/domains/commerce/settlement';
import { buildSpkRows, spkCounts } from '@/domains/work/spkFlow';
import { loadSpkConfig, loadSpkProgress, SPK_CHANGED_EVENT } from '@/domains/work/spkStore';
import { MIRROR_UPDATED_EVENT } from '@/domains/sync/mirrorShared';

const rp = (n: number) => 'Rp ' + (Number(n) || 0).toLocaleString('id-ID');
const fmt = (d?: string) => { const t = noteTime(d); return Number.isFinite(t) ? new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }) : '-'; };
const fmtTime = (d?: string) => { const t = Date.parse(d || ''); return Number.isFinite(t) ? new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-'; };
const KIND: Record<string, string> = { NOTA_LUNAS: 'Nota lunas', DP: 'DP', PELUNASAN: 'Pelunasan', TOPUP: 'Top-up deposit' };

function readNotes(biz: string): any[] {
  let recent: any[] = [];
  try { const v = JSON.parse(localStorage.getItem(`pilin_kasir_recent_trx_${biz}`) || '[]'); if (Array.isArray(v)) recent = v; } catch {}
  return mergeNotes(TransactionManagementService.getRegularTransactions(biz) as any[], recent);
}

/** Ringkasan usaha owner: membaca data usaha ini saja (dari cloud lewat sinkron), tidak mengubah data. */
export function OwnerSummaryPanel({ businessId, businessName, onOpenMenu }: { businessId: string; businessName?: string; onOpenMenu: (id: string) => void }) {
  const [p, setP] = useState<Periode>('HARI_INI');
  const [tick, setTick] = useState(0);
  const [chartMode, setChartMode] = useState<'HARIAN' | 'BULANAN'>('HARIAN');
  useEffect(() => {
    const on = () => setTick(x => x + 1);
    window.addEventListener(SPK_CHANGED_EVENT, on);
    window.addEventListener('storage', on);
    window.addEventListener(MIRROR_UPDATED_EVENT, on);
    const iv = setInterval(on, 30000);
    return () => { window.removeEventListener(SPK_CHANGED_EVENT, on); window.removeEventListener('storage', on); window.removeEventListener(MIRROR_UPDATED_EVENT, on); clearInterval(iv); };
  }, []);
  const data = useMemo(() => {
    const notes = readNotes(businessId);
    const topups = TransactionManagementService.getDepositTopups(businessId) as any[];
    const s = ownerSummary(notes, topups, p);
    const cfg = loadSpkConfig(businessId);
    const spk = spkCounts(buildSpkRows(notes, loadSpkProgress(businessId), cfg.stages));
    return { s, spk, notes };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId, p, tick]);
  const { s, spk, notes } = data;
  const series = useMemo(() => omzetSeries(notes, chartMode), [notes, chartMode]);
  const seriesMax = Math.max(1, ...series.map(x => x.value));
  const max = Math.max(1, s.cash, s.transfer);
  const today = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });

  const card = 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm';
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-[#0F2547] dark:text-white">Ringkasan Usaha</h1>
          <div className="text-xs text-slate-500">{businessName ? `${businessName} · ` : ''}{today} · data dari cloud</div>
        </div>
        <div className="flex gap-2">
          {([['HARI_INI', 'Hari ini'], ['7_HARI', '7 hari'], ['BULAN_INI', 'Bulan ini']] as Array<[Periode, string]>).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setP(k)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer ${p === k ? 'bg-[#1f3a8a] text-white border-[#1f3a8a]' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'}`}>{l}</button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className={card}><div className="text-xs text-slate-500">Omzet (nota masuk)</div><div className="text-lg sm:text-xl font-black text-[#0F2547] dark:text-white mt-1">{rp(s.omzet)}</div><div className="text-[11px] text-slate-500">{s.notaCount} nota</div></div>
        <div className={card}><div className="text-xs text-slate-500">Uang diterima</div><div className="text-lg sm:text-xl font-black text-emerald-600 mt-1">{rp(s.received)}</div><div className="text-[11px] text-slate-500">Tunai {rp(s.cash)} · Transfer {rp(s.transfer)}</div></div>
        <div className={card}><div className="text-xs text-slate-500">Belum dibayar</div><div className="text-lg sm:text-xl font-black text-amber-600 mt-1">{rp(s.piutang)}</div><div className="text-[11px] text-slate-500">{s.unpaidCount} nota (semua periode)</div></div>
        <div className={card}><div className="text-xs text-slate-500">Jumlah nota</div><div className="text-lg sm:text-xl font-black text-[#0F2547] dark:text-white mt-1">{s.notaCount}</div><div className="text-[11px] text-slate-500">pada periode ini</div></div>
      </div>

      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <div className="text-sm font-bold text-[#0F2547] dark:text-white">Grafik Omzet</div>
            <div className="text-[11px] text-slate-500">{chartMode === 'HARIAN' ? '7 hari terakhir' : '6 bulan terakhir'} · total {rp(series.reduce((a, x) => a + x.value, 0))}</div>
          </div>
          <div className="flex gap-1.5">
            {([['HARIAN', 'Harian'], ['BULANAN', 'Bulanan']] as Array<['HARIAN' | 'BULANAN', string]>).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setChartMode(k)}
                className={`px-3 py-1 rounded-full text-xs font-bold border cursor-pointer ${chartMode === k ? 'bg-[#1f3a8a] text-white border-[#1f3a8a]' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'}`}>{l}</button>
            ))}
          </div>
        </div>
        <div className="flex items-end gap-1.5 sm:gap-3 h-44">
          {series.map((x, i) => (
            <div key={x.label + i} className="flex-1 flex flex-col items-center justify-end h-full min-w-0" title={`${x.label}: ${rp(x.value)} (${x.count} nota)`}>
              <div className="text-[9px] sm:text-[10px] font-bold text-slate-600 dark:text-slate-300 mb-1 whitespace-nowrap">{x.value > 0 ? (x.value >= 1000000 ? `${(x.value / 1000000).toFixed(1).replace('.', ',')}jt` : `${Math.round(x.value / 1000)}rb`) : ''}</div>
              <div className={`w-full max-w-[44px] rounded-t-md ${i === series.length - 1 ? 'bg-orange-500' : 'bg-[#1f3a8a]'}`} style={{ height: `${Math.max(x.value > 0 ? 4 : 1, (x.value / seriesMax) * 100)}%`, opacity: x.value > 0 ? 1 : 0.25 }} />
              <div className="text-[9px] sm:text-[10px] text-slate-500 mt-1 text-center leading-tight truncate w-full">{x.label}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className={card}>
          <div className="text-sm font-bold text-[#0F2547] dark:text-white mb-2">Uang Diterima</div>
          {([['Tunai', s.cash, 'bg-emerald-600'], ['Transfer', s.transfer, 'bg-blue-600']] as Array<[string, number, string]>).map(([l, v, c]) => (
            <div key={l} className="mb-2">
              <div className="flex justify-between text-xs"><span className="text-slate-600 dark:text-slate-300">{l}</span><b className="text-slate-900 dark:text-white">{rp(v)}</b></div>
              <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mt-1"><div className={`h-full ${c}`} style={{ width: `${(v / max) * 100}%` }} /></div>
            </div>
          ))}
          <div className="text-[11px] text-slate-500">Termasuk DP, pelunasan, dan top-up deposit. Bayar pakai saldo deposit tidak dihitung lagi.</div>
        </div>
        <div className={card}>
          <div className="text-sm font-bold text-[#0F2547] dark:text-white mb-2">Status Pengerjaan (SPK)</div>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3"><div className={`text-2xl font-black ${spk.late > 0 ? 'text-rose-600' : 'text-slate-700 dark:text-slate-300'}`}>{spk.late}</div>Terlambat</div>
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3"><div className="text-2xl font-black text-slate-900 dark:text-white">{spk.dueToday}</div>Harus selesai hari ini</div>
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3"><div className="text-2xl font-black text-orange-500">{spk.readyPickup}</div>Siap diambil</div>
          </div>
        </div>
      </div>

      <div className="lg:hidden">
        <div className="text-sm font-bold text-[#0F2547] dark:text-white mb-2">Menu Owner</div>
        <div className="grid grid-cols-4 gap-2">
          {([
            ['TRANSAKSI_PEMBATALAN', 'Transaksi', <Receipt key="a" className="w-6 h-6" />],
            ['SPK_SETTINGS', 'SPK & Notif', <ClipboardList key="b" className="w-6 h-6" />],
            ['MANAJEMEN_PEGAWAI', 'Pegawai', <Users key="c" className="w-6 h-6" />],
            ['MASTER_DATA', 'Layanan', <Tag key="d" className="w-6 h-6" />],
            ['MENU_PROMO', 'Promo', <Gift key="e" className="w-6 h-6" />],
            ['FINANCE_REPORT', 'Laporan', <BarChart3 key="f" className="w-6 h-6" />],
            ['SYSTEM_IMPORT', 'Pelanggan', <Banknote key="g" className="w-6 h-6" />],
            ['IDENTITAS_USAHA', 'Usaha', <Store key="h" className="w-6 h-6" />],
          ] as Array<[string, string, React.ReactNode]>).map(([id, l, icon]) => (
            <button key={id} type="button" onClick={() => onOpenMenu(id)}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl py-3 px-1 flex flex-col items-center gap-1.5 text-[11px] text-slate-800 dark:text-slate-200 cursor-pointer active:scale-95">
              <span className="text-[#1f3a8a] dark:text-blue-300">{icon}</span>{l}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className={card}>
          <div className="text-sm font-bold text-[#0F2547] dark:text-white mb-1">Transaksi Terbaru</div>
          {s.latest.length === 0 ? <div className="text-xs text-slate-400 py-4 text-center">Belum ada transaksi.</div> : s.latest.map((n: any) => {
            const sisa = remainingOf(n);
            return (
              <div key={n.id} className="flex items-center justify-between py-2 border-b last:border-0 border-slate-100 dark:border-slate-800 text-xs gap-3">
                <div className="min-w-0"><div className="font-bold text-slate-900 dark:text-white truncate">{n.customer}</div><div className="text-[11px] text-slate-500 font-mono">{n.id} · {fmt(n.date)}</div></div>
                <div className="text-right shrink-0"><div className="font-extrabold text-slate-900 dark:text-white">{rp(n.total)}</div><div className={`text-[11px] font-bold ${sisa > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>{sisa > 0 ? `Belum lunas · sisa ${rp(sisa)}` : 'Lunas'}</div></div>
              </div>
            );
          })}
        </div>
        <div className={card}>
          <div className="text-sm font-bold text-[#0F2547] dark:text-white mb-1">Pembayaran Terbaru</div>
          {s.latestPayments.length === 0 ? <div className="text-xs text-slate-400 py-4 text-center">Belum ada pembayaran.</div> : s.latestPayments.map((e, i) => (
            <div key={e.ref + e.kind + i} className="flex items-center justify-between py-2 border-b last:border-0 border-slate-100 dark:border-slate-800 text-xs gap-3">
              <div className="min-w-0"><div className="font-bold text-slate-900 dark:text-white truncate">{e.customer}</div><div className="text-[11px] text-slate-500">{KIND[e.kind]} · {fmtTime(e.at)}</div></div>
              <div className="text-right shrink-0"><div className="font-extrabold text-slate-900 dark:text-white">{rp(e.amount)}</div><div className={`text-[11px] font-bold ${e.method === 'CASH' ? 'text-emerald-600' : 'text-blue-600'}`}>{e.method === 'CASH' ? 'Tunai' : 'Transfer'}</div></div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
