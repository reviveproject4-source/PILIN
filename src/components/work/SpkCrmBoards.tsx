'use client';
import React, { useMemo, useState } from 'react';
import { X, Search, ChevronLeft, ChevronRight, Send, ClipboardList, Wallet } from 'lucide-react';
import { buildSpkRows, renderTemplate, type SpkConfig, type SpkProgress, type NoteLike } from '@/domains/work/spkFlow';
import { summarize, type MoneyEntry } from '@/domains/commerce/moneyReport';

const rp = (n: number) => 'Rp ' + (Number(n) || 0).toLocaleString('id-ID');
function fmt(d?: string) {
  if (!d) return '';
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return d;
  return dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}
function fmtTime(d?: string) {
  if (!d) return '';
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return '';
  return dt.toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function Shell({ title, icon, onClose, children }: { title: string; icon: React.ReactNode; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-2xl w-full p-4 sm:p-5 space-y-3 max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">{icon}<span>{title}</span></h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 cursor-pointer" aria-label="Tutup"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="relative">
      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
      <input value={value} onChange={e => onChange(e.target.value)} placeholder="Cari nama atau nomor nota"
        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
    </div>
  );
}
function Chips<T extends string>({ value, options, onChange }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(([k, label]) => (
        <button key={k} type="button" onClick={() => onChange(k)}
          className={`px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer ${value === k ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'}`}>
          {label}
        </button>
      ))}
    </div>
  );
}
const matches = (t: NoteLike, q: string) => !q || `${t.customer} ${t.id}`.toLowerCase().includes(q.toLowerCase());

/* ------------------------------ SPK ------------------------------ */
type SpkFilter = 'PROSES' | 'SELESAI' | 'SEMUA';
export function SpkBoardModal<T extends NoteLike>({ notes, config, progress, onSetStage, onClose }: {
  notes: T[]; config: SpkConfig; progress: SpkProgress[];
  onSetStage: (notaId: string, stageIndex: number) => void; onClose: () => void;
}) {
  const [filter, setFilter] = useState<SpkFilter>('PROSES');
  const [q, setQ] = useState('');
  const rows = useMemo(() => buildSpkRows(notes, progress, config.stages), [notes, progress, config.stages]);
  const shown = rows.filter(r => matches(r.trx, q) && (filter === 'SEMUA' || (filter === 'PROSES' ? !r.isDone : r.isDone)));
  const last = config.stages.length - 1;
  return (
    <Shell title={`SPK · Antrian Pengerjaan (${rows.filter(r => !r.isDone).length})`} icon={<ClipboardList className="w-5 h-5 text-amber-500" />} onClose={onClose}>
      <SearchBox value={q} onChange={setQ} />
      <Chips value={filter} onChange={setFilter} options={[['PROSES', 'Dalam proses'], ['SELESAI', 'Selesai'], ['SEMUA', 'Semua']]} />
      <div className="text-[11px] text-slate-500">Tahap: {config.stages.join(' → ')}</div>
      <div className="space-y-2 overflow-y-auto flex-1 min-h-0">
        {shown.length === 0 ? <div className="p-6 text-center text-slate-400 text-xs">Tidak ada nota.</div> : shown.map(r => (
          <div key={r.trx.id} className="p-3.5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs space-y-2.5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="font-bold text-sm text-slate-900 dark:text-white break-words">{r.trx.customer}</div>
                <div className="mt-1.5 rounded-xl border border-slate-200 dark:border-slate-800 p-2 space-y-1">
                  <div className="flex items-center gap-2"><span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-bold text-[10px]">REG</span><span className="font-mono text-slate-400 truncate">{r.trx.id}</span></div>
                  <div className="flex justify-between gap-2"><span className="text-slate-500">Masuk</span><span>{fmt(r.trx.date) || '-'}</span></div>
                  <div className="flex justify-between gap-2"><span className="text-slate-500">Estimasi</span><span>{fmt(r.trx.estimatedCompletion) || '-'}</span></div>
                </div>
              </div>
              <div className="text-right shrink-0 space-y-1">
                <span className={`inline-block px-2 py-0.5 rounded-full font-bold text-[11px] ${r.isDone ? 'bg-emerald-100 text-emerald-800' : r.late ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'}`}>
                  {r.stageName}{r.late ? ' · terlambat' : ''}
                </span>
                <div className="text-[11px] text-slate-500">Tahap {r.stageIndex + 1}/{config.stages.length}</div>
              </div>
            </div>
            {!r.pickedUp && (
              <div className="flex items-center justify-end gap-2">
                {r.stageIndex > 0 && (
                  <button type="button" onClick={() => onSetStage(r.trx.id, r.stageIndex - 1)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold flex items-center gap-1 cursor-pointer">
                    <ChevronLeft className="w-3.5 h-3.5" /> Kembali
                  </button>
                )}
                {r.stageIndex < last && (
                  <button type="button" onClick={() => onSetStage(r.trx.id, r.stageIndex + 1)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1 cursor-pointer">
                    Lanjut: {config.stages[r.stageIndex + 1]} <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
            {r.pickedUp && <div className="text-right text-[11px] text-slate-500">Barang sudah diambil</div>}
          </div>
        ))}
      </div>
    </Shell>
  );
}

/* --------------------- CRM: NOTIF NOTA SELESAI --------------------- */
type CrmFilter = 'SIAP' | 'PROSES' | 'SUDAH' | 'SEMUA';
export function CrmNotifSelesaiPanel<T extends NoteLike>({ notes, config, progress, businessName, onSendWa }: {
  notes: T[]; config: SpkConfig; progress: SpkProgress[]; businessName: string;
  onSendWa: (trx: T, message: string) => void;
}) {
  const [filter, setFilter] = useState<CrmFilter>('SIAP');
  const [q, setQ] = useState('');
  const rows = useMemo(() => buildSpkRows(notes, progress, config.stages).filter(r => !r.pickedUp), [notes, progress, config.stages]);
  const shown = rows.filter(r => matches(r.trx, q) && (
    filter === 'SEMUA' ? true : filter === 'SIAP' ? r.waReady && !r.notifiedAt : filter === 'SUDAH' ? !!r.notifiedAt : !r.isDone));
  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">Notif Nota Selesai</h3>
        <p className="text-[11px] text-slate-500">Nota masuk saat dibuat. Tombol WA berubah hijau setelah SPK mencapai tahap {config.stages[config.stages.length - 1]}.</p>
      </div>
      <SearchBox value={q} onChange={setQ} />
      <Chips value={filter} onChange={setFilter} options={[['SIAP', `Siap dikabari (${rows.filter(r => r.waReady && !r.notifiedAt).length})`], ['PROSES', 'Masih proses'], ['SUDAH', 'Sudah dikabari'], ['SEMUA', 'Semua']]} />
      <div className="space-y-2">
        {shown.length === 0 ? <div className="p-6 text-center text-slate-400 text-xs bg-slate-50 dark:bg-slate-950 rounded-xl">Tidak ada nota.</div> : shown.map(r => {
          const msg = renderTemplate(config.wa_template, { nama: r.trx.customer, nota: r.trx.id, usaha: businessName, total: rp(r.trx.total), tanggal: fmt(r.trx.estimatedCompletion), jam_buka: config.open_hours });
          return (
            <div key={r.trx.id} className="p-3.5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between gap-3 shadow-sm">
              <div className="min-w-0 flex-1">
                <div className="font-bold text-slate-900 dark:text-white break-words">{r.trx.customer}</div>
                <div className="text-[11px] text-slate-500 font-mono">{r.trx.id}</div>
                <div className="text-[11px] text-slate-500">Tahap: {r.stageName}{r.notifiedAt ? ` · dikabari ${fmtTime(r.notifiedAt)}` : ''}</div>
              </div>
              <button type="button" disabled={!r.waReady} onClick={() => onSendWa(r.trx, msg)}
                title={r.waReady ? 'Kirim notif selesai lewat WhatsApp' : 'Aktif setelah SPK selesai'}
                className={`shrink-0 px-3 py-2 rounded-lg font-bold flex items-center gap-1 ${r.waReady ? 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer' : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'}`}>
                <Send className="w-3.5 h-3.5" /> {r.notifiedAt ? 'Kirim ulang' : 'Kirim WA'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ----------------------- LAPORAN UANG DITERIMA ----------------------- */
type Periode = 'HARI_INI' | 'KEMARIN' | '7_HARI' | 'BULAN_INI';
const KIND: Record<MoneyEntry['kind'], string> = { NOTA_LUNAS: 'Nota lunas', DP: 'DP', PELUNASAN: 'Pelunasan', TOPUP: 'Top-up deposit' };
function rangeOf(p: Periode, now = new Date()): [Date, Date] {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = 86400000;
  if (p === 'HARI_INI') return [start, new Date(start.getTime() + day)];
  if (p === 'KEMARIN') return [new Date(start.getTime() - day), start];
  if (p === '7_HARI') return [new Date(start.getTime() - 6 * day), new Date(start.getTime() + day)];
  return [new Date(now.getFullYear(), now.getMonth(), 1), new Date(start.getTime() + day)];
}
export function UangDiterimaModal({ entries, onClose }: { entries: MoneyEntry[]; onClose: () => void }) {
  const [p, setP] = useState<Periode>('HARI_INI');
  const [from, to] = rangeOf(p);
  const s = summarize(entries, from, to);
  return (
    <Shell title="Laporan Uang Diterima" icon={<Wallet className="w-5 h-5 text-emerald-600" />} onClose={onClose}>
      <Chips value={p} onChange={setP} options={[['HARI_INI', 'Hari ini'], ['KEMARIN', 'Kemarin'], ['7_HARI', '7 hari'], ['BULAN_INI', 'Bulan ini']]} />
      <div className="grid grid-cols-3 gap-2 text-xs">
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900"><div className="text-slate-500">Tunai</div><div className="font-extrabold text-emerald-700 dark:text-emerald-400 text-sm">{rp(s.cash)}</div></div>
        <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900"><div className="text-slate-500">Transfer</div><div className="font-extrabold text-blue-700 dark:text-blue-400 text-sm">{rp(s.transfer)}</div></div>
        <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"><div className="text-slate-500">Total</div><div className="font-extrabold text-slate-900 dark:text-white text-sm">{rp(s.total)}</div></div>
      </div>
      <div className="space-y-2 overflow-y-auto flex-1 min-h-0">
        {s.entries.length === 0 ? <div className="p-6 text-center text-slate-400 text-xs">Belum ada uang masuk pada periode ini.</div> : s.entries.map((e, i) => (
          <div key={e.ref + e.kind + i} className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 text-xs flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="font-bold text-slate-900 dark:text-white break-words">{e.customer}</div>
              <div className="text-[11px] text-slate-500 font-mono">{e.ref}</div>
              <div className="text-[11px] text-slate-500">{KIND[e.kind]} · {fmtTime(e.at)}</div>
            </div>
            <div className="text-right shrink-0">
              <div className="font-extrabold text-slate-900 dark:text-white">{rp(e.amount)}</div>
              <div className={`text-[11px] font-bold ${e.method === 'CASH' ? 'text-emerald-600' : 'text-blue-600'}`}>{e.method === 'CASH' ? 'Tunai' : 'Transfer'}</div>
            </div>
          </div>
        ))}
      </div>
    </Shell>
  );
}
