'use client';
import React, { useEffect, useState } from 'react';
import { Plus, Trash2, ArrowUp, ArrowDown, Save, RotateCcw } from 'lucide-react';
import { DEFAULT_WA_TEMPLATE, FINAL_STAGE, normalizeStages, renderTemplate } from '@/domains/work/spkFlow';
import { loadSpkConfig, saveSpkConfig, SPK_CHANGED_EVENT } from '@/domains/work/spkStore';

/** Owner: tahap pengerjaan SPK dan template WA notif selesai, per usaha. */
export function SpkSettingsPanel({ businessId, businessName = 'Usaha Anda' }: { businessId: string; businessName?: string }) {
  const [stages, setStages] = useState<string[]>([]);
  const [tpl, setTpl] = useState('');
  const [hours, setHours] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => {
    const c = loadSpkConfig(businessId);
    setStages(c.stages.slice(0, -1));
    setTpl(c.wa_template);
    setHours(c.open_hours);
  };
  useEffect(() => {
    load();
    const on = () => load();
    window.addEventListener(SPK_CHANGED_EVENT, on);
    return () => window.removeEventListener(SPK_CHANGED_EVENT, on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId]);

  const move = (i: number, d: number) => {
    const j = i + d; if (j < 0 || j >= stages.length) return;
    const next = [...stages]; [next[i], next[j]] = [next[j], next[i]]; setStages(next);
  };
  const save = () => {
    const saved = saveSpkConfig(businessId, { stages: normalizeStages(stages), wa_template: tpl, open_hours: hours });
    setStages(saved.stages.slice(0, -1)); setTpl(saved.wa_template); setHours(saved.open_hours);
    setMsg('Tersimpan. Kasir langsung memakai tahap dan template ini.');
  };
  const preview = renderTemplate(tpl || DEFAULT_WA_TEMPLATE, { nama: 'Ani', nota: 'NOT-2026-0901', usaha: businessName, total: 'Rp 50.000', tanggal: '12 Des 2026', jam_buka: hours });

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">SPK &amp; Notif Selesai</h2>
        <p className="text-xs text-slate-500">Atur tahap pengerjaan nota dan pesan WhatsApp saat nota selesai. Berlaku untuk usaha ini saja.</p>
      </div>

      <section className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
        <h3 className="text-sm font-bold text-white">Tahap pengerjaan</h3>
        <ol className="space-y-2">
          {stages.map((s, i) => (
            <li key={i} className="flex items-center gap-2">
              <span className="w-6 text-xs text-slate-400 text-right">{i + 1}.</span>
              <input value={s} maxLength={40} onChange={e => { const n = [...stages]; n[i] = e.target.value; setStages(n); }}
                className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white" />
              <button type="button" onClick={() => move(i, -1)} className="p-2 text-slate-400 hover:text-white" aria-label="Naik"><ArrowUp className="w-4 h-4" /></button>
              <button type="button" onClick={() => move(i, 1)} className="p-2 text-slate-400 hover:text-white" aria-label="Turun"><ArrowDown className="w-4 h-4" /></button>
              <button type="button" onClick={() => setStages(stages.filter((_, k) => k !== i))} className="p-2 text-rose-400 hover:text-rose-300" aria-label="Hapus"><Trash2 className="w-4 h-4" /></button>
            </li>
          ))}
          <li className="flex items-center gap-2">
            <span className="w-6 text-xs text-slate-400 text-right">{stages.length + 1}.</span>
            <div className="flex-1 px-3 py-2 rounded-lg bg-emerald-950/40 border border-emerald-800 text-sm text-emerald-300 font-bold">{FINAL_STAGE} <span className="font-normal text-[11px] text-emerald-400/80">(tahap terakhir, tombol WA aktif)</span></div>
          </li>
        </ol>
        {stages.length < 9 && (
          <button type="button" onClick={() => setStages([...stages, ''])} className="px-3 py-1.5 rounded-lg border border-slate-700 text-slate-300 text-xs font-bold flex items-center gap-1">
            <Plus className="w-4 h-4" /> Tambah tahap
          </button>
        )}
      </section>

      <section className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
        <h3 className="text-sm font-bold text-white">Template WA notif selesai</h3>
        <label className="block text-xs font-bold text-slate-300">Hari &amp; jam buka</label>
        <input value={hours} onChange={e => setHours(e.target.value)} maxLength={200} placeholder="Contoh: Senin–Sabtu 08.00–20.00, Minggu 09.00–15.00"
          className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white" />
        <p className="text-[11px] text-slate-400">Isian otomatis: {'{nama}'} {'{nota}'} {'{usaha}'} {'{total}'} {'{tanggal}'} {'{jam_buka}'}. Baris yang isiannya kosong tidak ikut terkirim.</p>
        <textarea value={tpl} onChange={e => setTpl(e.target.value)} rows={4} maxLength={1000}
          className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white" />
        <button type="button" onClick={() => setTpl(DEFAULT_WA_TEMPLATE)} className="text-xs text-slate-400 hover:text-white flex items-center gap-1"><RotateCcw className="w-3.5 h-3.5" /> Pakai template bawaan</button>
        <div className="p-3 rounded-lg bg-emerald-950/30 border border-emerald-900 text-xs text-emerald-100 whitespace-pre-wrap"><span className="block text-[10px] text-emerald-400 mb-1">Contoh pesan:</span>{preview}</div>
      </section>

      <div className="flex items-center gap-3">
        <button type="button" onClick={save} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center gap-2"><Save className="w-4 h-4" /> Simpan</button>
        {msg && <span className="text-xs text-emerald-400">{msg}</span>}
      </div>
    </div>
  );
}
