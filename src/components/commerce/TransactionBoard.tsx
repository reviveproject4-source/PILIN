'use client';

import React, { useMemo, useState } from 'react';
import { normalizePhoneNumber } from '@/lib/normalizePhoneNumber';
import { X, FileText, Search, Printer, Send, Wallet, CheckCircle2, ChevronLeft, ChevronRight, HandCoins } from 'lucide-react';
import {
  type SettleableTrx, type SettleMethod,
  trxState, remainingOf, pickupItems, pickupProgress, isPaid,
} from '@/domains/commerce/settlement';

export interface BoardTrx extends SettleableTrx {
  customer: string;
  phone: string;
  time: string;
  date?: string;
  estimatedCompletion?: string;
  method: string;
}

const rp = (n: number) => 'Rp ' + (Number(n) || 0).toLocaleString('id-ID');

function formatDate(d?: string): string {
  if (!d) return '';
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return d;
  return dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

function sameDay(d: string | undefined, now: Date): boolean {
  if (!d) return false;
  const dt = new Date(d);
  return dt.getFullYear() === now.getFullYear() && dt.getMonth() === now.getMonth() && dt.getDate() === now.getDate();
}

/** Nominal yang sudah dibayar pada nota. */
function paidAmount(t: SettleableTrx): number {
  return Math.max(0, (t.total || 0) - remainingOf(t));
}

type SearchField = 'SEMUA' | 'NAMA' | 'TELP';

function matchesSearch(t: BoardTrx, customerId: string, field: SearchField, raw: string): boolean {
  const term = raw.trim().toLowerCase();
  if (!term) return true;
  const digits = term.replace(/\D/g, '');
  const phoneDigits = (t.phone || '').replace(/\D/g, '');
  const phoneMatch = !!digits && (phoneDigits.includes(digits) || phoneDigits.includes(normalizePhoneNumber(term)));
  const nameMatch = (t.customer || '').toLowerCase().includes(term);
  if (field === 'NAMA') return nameMatch;
  if (field === 'TELP') return phoneMatch;
  return nameMatch || phoneMatch
    || t.id.toLowerCase().includes(term)
    || customerId.toLowerCase().includes(term)
    || (t.service || '').toLowerCase().includes(term);
}

function StateBadge({ trx }: { trx: SettleableTrx }) {
  const s = trxState(trx);
  if (s === 'DP') {
    return <span className="inline-block px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 font-bold text-[11px]">{trx.pay_on_pickup ? 'Bayar saat diambil' : 'DP'} · sisa {rp(remainingOf(trx))}</span>;
  }
  if (s === 'MENUNGGU_DIAMBIL') {
    const p = pickupProgress(trx);
    return <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 font-bold text-[11px]">Lunas · belum diambil {p.done}/{p.total}</span>;
  }
  if (s === 'DIBATALKAN') {
    return <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300 font-bold text-[11px]">Dibatalkan</span>;
  }
  return <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 font-bold text-[11px]">Lunas · selesai</span>;
}

/* ------------------------------------------------------------------ */
/* REKAP TRANSAKSI                                                     */
/* ------------------------------------------------------------------ */
type RekapFilter = 'SEMUA' | 'HARI_INI' | 'BELUM_LUNAS' | 'BELUM_DIAMBIL';

export function RekapTransaksiModal<T extends BoardTrx>({
  transactions, onClose, onPrint, onWa, customerIdFor,
}: {
  transactions: T[];
  onClose: () => void;
  /** ID konsumen berdasarkan nomor HP (kosong bila belum terdaftar). */
  customerIdFor: (phone: string) => string;
  onPrint: (t: T) => void;
  onWa: (t: T) => void;
}) {
  const [filter, setFilter] = useState<RekapFilter>('SEMUA');
  const [q, setQ] = useState('');
  const [field, setField] = useState<SearchField>('SEMUA');

  const rows = useMemo(() => {
    const now = new Date();
    return transactions.filter(t => {
      const s = trxState(t);
      if (filter === 'HARI_INI' && !sameDay(t.date, now)) return false;
      if (filter === 'BELUM_LUNAS' && s !== 'DP') return false;
      if (filter === 'BELUM_DIAMBIL' && s !== 'MENUNGGU_DIAMBIL') return false;
      return matchesSearch(t, customerIdFor(t.phone), field, q);
    });
  }, [transactions, filter, q, field, customerIdFor]);

  const summary = useMemo(() => {
    const active = rows.filter(t => t.status !== 'CANCELLED');
    return {
      count: rows.length,
      total: active.reduce((a, t) => a + (t.total || 0), 0),
      sisa: active.reduce((a, t) => a + remainingOf(t), 0),
    };
  }, [rows]);

  const chips: Array<[RekapFilter, string]> = [
    ['SEMUA', 'Semua'], ['HARI_INI', 'Hari ini'], ['BELUM_LUNAS', 'Belum lunas'], ['BELUM_DIAMBIL', 'Belum diambil'],
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-3xl w-full p-4 sm:p-6 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FileText className="w-5 h-5 text-emerald-500" />
            <span>Rekap Transaksi ({transactions.length})</span>
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer" aria-label="Tutup">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex gap-2">
          <select
            value={field}
            onChange={e => setField(e.target.value as SearchField)}
            aria-label="Cari berdasarkan"
            className="shrink-0 px-2 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-bold text-slate-900 dark:text-white"
          >
            <option value="SEMUA">Semua</option>
            <option value="NAMA">Nama pelanggan</option>
            <option value="TELP">No. telp</option>
          </select>
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={q}
              onChange={e => setQ(e.target.value)}
              inputMode={field === 'TELP' ? 'tel' : 'text'}
              placeholder={field === 'NAMA' ? 'Ketik nama pelanggan' : field === 'TELP' ? 'Ketik no. telp (boleh sebagian)' : 'Ketik nama, no. telp, atau no. nota'}
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {chips.map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer ${
                filter === k
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="text-[11px] font-bold text-slate-600 dark:text-slate-400 flex flex-wrap gap-x-4 gap-y-0.5">
          <span>{summary.count} nota</span>
          <span>Total {rp(summary.total)}</span>
          {summary.sisa > 0 && <span className="text-amber-600 dark:text-amber-400">Belum dibayar {rp(summary.sisa)}</span>}
        </div>

        <div className="space-y-2 max-h-[58vh] overflow-y-auto">
          {rows.length === 0 ? (
            <div className="p-6 text-center text-slate-400 text-xs">Tidak ada transaksi yang cocok.</div>
          ) : rows.map(t => (
            <div key={t.id} role="button" tabIndex={0} onClick={() => onPrint(t)} onKeyDown={e => { if (e.key === 'Enter') onPrint(t); }} title="Buka nota lengkap (cetak & kirim WA)" className="p-3.5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs space-y-2.5 shadow-sm cursor-pointer hover:border-blue-400 active:scale-[0.99] transition-all">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm text-slate-900 dark:text-white break-words">{t.customer}</div>
                  <div className="text-[11px] text-slate-500">{t.phone}</div>
                </div>
                <div className="max-w-[48%] text-right leading-tight"><StateBadge trx={t} /></div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 space-y-1.5">
                <div className="flex items-center gap-2"><span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-bold text-[10px] text-slate-700 dark:text-slate-300">REG</span><span className="font-mono text-slate-400 truncate">{t.id}</span></div>
                <div className="flex justify-between gap-2"><span className="text-slate-500">Masuk</span><span className="text-right text-slate-800 dark:text-slate-200">{[formatDate(t.date), t.time].filter(Boolean).join(' · ') || '-'}</span></div>
                <div className="flex justify-between gap-2"><span className="text-slate-500">Estimasi</span><span className="text-right text-slate-800 dark:text-slate-200">{formatDate(t.estimatedCompletion) || '-'}</span></div>
                {isPaid(t) && <div className="flex justify-between gap-2"><span className="text-slate-500">Lunas</span><span className="text-right text-slate-800 dark:text-slate-200">{formatDate((t as any).settled_at || t.date) || '-'}</span></div>}
              </div>
              <div className="flex items-end justify-between gap-2">
                <div>
                  <div className={`font-bold text-[12px] ${isPaid(t) ? 'text-emerald-600' : 'text-amber-600'}`}>{isPaid(t) ? 'Lunas' : `Belum Lunas · sisa ${rp(remainingOf(t))}`}</div>
                  <div className="font-extrabold text-lg text-slate-900 dark:text-white">{rp(t.total)}</div>
                </div>
                <div className="flex items-end gap-3">
                  <div className="text-right text-[11px] text-slate-500">Dibayar<div className="font-bold text-emerald-700 dark:text-emerald-400">{rp(paidAmount(t))}</div></div>
                  <span className="px-3 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold text-[11px]">Lihat</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* PELUNASAN & PENGAMBILAN                                             */
/* ------------------------------------------------------------------ */
export function PelunasanPengambilanModal<T extends BoardTrx>({
  transactions, onClose, onSettle, onPickup,
}: {
  transactions: T[];
  onClose: () => void;
  /** Mengembalikan pesan error, atau null bila berhasil. */
  onSettle: (id: string, method: SettleMethod) => string | null;
  onPickup: (id: string, key: string, value: boolean) => string | null;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [method, setMethod] = useState<SettleMethod>('CASH');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [q, setQ] = useState('');

  // Semua nota tetap terlihat (termasuk yang sudah lunas dan selesai diambil)
  const todo = useMemo(
    () => transactions.filter(t => t.status !== 'CANCELLED' && matchesSearch(t, '', 'SEMUA', q)),
    [transactions, q],
  );

  const selected = selectedId ? transactions.find(t => t.id === selectedId) || null : null;

  const run = (fn: () => string | null, okText: string) => {
    const err = fn();
    setMsg(err ? { type: 'err', text: err } : { type: 'ok', text: okText });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-xl w-full p-4 sm:p-6 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            {selected ? (
              <button onClick={() => { setSelectedId(null); setMsg(null); }} className="p-1 -ml-1 text-slate-500 cursor-pointer" aria-label="Kembali">
                <ChevronLeft className="w-5 h-5" />
              </button>
            ) : <HandCoins className="w-5 h-5 text-blue-500" />}
            <span>{selected ? `Nota ${selected.id}` : 'Pelunasan & Pengambilan'}</span>
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer" aria-label="Tutup">
            <X className="w-5 h-5" />
          </button>
        </div>

        {msg && (
          <div className={`p-2.5 rounded-lg text-xs font-bold ${msg.type === 'ok'
            ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
            : 'bg-red-50 text-red-800 dark:bg-red-950/50 dark:text-red-300'}`}>
            {msg.text}
          </div>
        )}

        {!selected && (
          <>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder="Cari nama, nomor HP, atau nomor nota"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div className="space-y-2 max-h-[60vh] overflow-y-auto">
              {todo.length === 0 ? (
                <div className="p-6 text-center text-slate-400 text-xs">
                  Belum ada nota yang cocok.
                </div>
              ) : todo.map(t => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => { setSelectedId(t.id); setMsg(null); }}
                  className="w-full text-left p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-500 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0 flex-1 text-xs">
                    <div className="font-bold text-slate-900 dark:text-white break-words">{t.customer}</div>
                    <div className="text-[11px] text-slate-500 font-mono">{t.id}</div>
                    <div className="text-[11px] text-slate-500">Masuk: {[formatDate(t.date), t.time].filter(Boolean).join(' · ') || '-'}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right text-xs space-y-1">
                      <StateBadge trx={t} />
                      {isPaid(t)
                        ? <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-bold">Lunas: {formatDate((t as any).settled_at || t.date) || '-'}</div>
                        : <div className="text-[11px] font-extrabold text-amber-600 dark:text-amber-400">Sisa {rp(remainingOf(t))}</div>}
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </div>
                </button>
              ))}
            </div>
          </>
        )}

        {selected && (
          <div className="space-y-4 text-xs">
            <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="font-bold text-sm text-slate-900 dark:text-white">{selected.customer}</div>
              <div className="font-mono text-slate-500">{selected.id}</div>
              <div className="flex justify-between pt-2"><span className="text-slate-500">Tanggal masuk</span><span className="font-bold text-slate-900 dark:text-white">{[formatDate(selected.date), selected.time].filter(Boolean).join(' · ') || '-'}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Tanggal pelunasan</span><span className="font-bold text-slate-900 dark:text-white">{isPaid(selected) ? (formatDate((selected as any).settled_at || selected.date) || '-') : 'Belum lunas'}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Total nota</span><span className="font-bold text-slate-900 dark:text-white">{rp(selected.total)}</span></div>
              {selected.payment_type === 'DP' && !selected.pay_on_pickup && (
                <div className="flex justify-between"><span className="text-slate-500">DP diterima</span><span className="font-bold text-slate-900 dark:text-white">{rp(selected.dp_amount || 0)}</span></div>
              )}
              <div className="flex justify-between"><span className="text-slate-500">Sisa tagihan</span>
                <span className={`font-extrabold ${isPaid(selected) ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                  {isPaid(selected) ? 'LUNAS' : rp(remainingOf(selected))}
                </span>
              </div>
            </div>

            {!isPaid(selected) && (
              <div className="space-y-2">
                <div className="font-bold text-slate-700 dark:text-slate-300">{selected.pay_on_pickup ? '2. Terima pembayaran' : '1. Terima pelunasan'}</div>
                <div className="grid grid-cols-2 gap-2">
                  {([['CASH', 'Tunai'], ['QRIS_TRANSFER', 'Transfer']] as Array<[SettleMethod, string]>).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setMethod(k)}
                      className={`py-2.5 rounded-xl font-bold border cursor-pointer ${
                        method === k ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => run(() => onSettle(selected.id, method), 'Pelunasan diterima. Sekarang centang layanan yang sudah diambil.')}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Wallet className="w-4 h-4" />
                  <span>Terima Pelunasan {rp(remainingOf(selected))}</span>
                </button>
              </div>
            )}

            <div className="space-y-2">
              <div className="font-bold text-slate-700 dark:text-slate-300">
                {isPaid(selected) ? 'Centang layanan yang sudah diambil' : selected.pay_on_pickup ? '1. Centang layanan yang diserahkan' : '2. Pengambilan (aktif setelah lunas)'}
              </div>
              {pickupItems(selected).map(it => {
                const checked = !!selected.picked_up?.[it.key] || (!selected.pickup_tracked && isPaid(selected));
                const locked = (!isPaid(selected) && !selected.pay_on_pickup) || (!selected.pickup_tracked && isPaid(selected) && checked);
                return (
                  <label
                    key={it.key}
                    className={`flex items-center gap-3 p-3 rounded-xl border ${
                      locked ? 'opacity-60' : 'cursor-pointer'
                    } ${checked ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'}`}
                  >
                    <input
                      type="checkbox"
                      className="w-5 h-5 accent-emerald-600"
                      checked={checked}
                      disabled={locked}
                      onChange={e => run(() => onPickup(selected.id, it.key, e.target.checked), e.target.checked ? `${it.label} ditandai sudah diambil.` : `${it.label} dikembalikan ke belum diambil.`)}
                    />
                    <span className="flex-1 font-bold text-slate-900 dark:text-white break-words">{it.label}</span>
                    <span className="text-slate-500">{it.qty}x</span>
                  </label>
                );
              })}
            </div>

            {trxState(selected) === 'SELESAI' && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                <span>Semua layanan sudah diambil. Nota selesai.</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
