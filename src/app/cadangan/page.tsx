'use client';

/**
 * /cadangan — unduh & pulihkan cadangan data yang tersimpan di browser perangkat ini.
 * Tidak memerlukan login dan tidak mengirim apa pun ke server: hanya membaca localStorage perangkat ini.
 * Kunci yang memuat kata sandi tidak pernah diikutkan.
 */
import { useEffect, useMemo, useState } from 'react';
import { restoreSessionAction } from '@/app/actions/authActions';

const isSecretKey = (k: string) => /pwd|password|pin|token|secret|otp/i.test(k);
const isPilinKey = (k: string) => k.startsWith('pilin_') && !isSecretKey(k);

interface Row {
  key: string;
  bytes: number;
  items: number | null;
}

function readRows(): Row[] {
  const rows: Row[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (!key || !isPilinKey(key)) continue;
    const val = window.localStorage.getItem(key) || '';
    let items: number | null = null;
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) items = parsed.length;
    } catch {
      // bukan JSON
    }
    rows.push({ key, bytes: new Blob([val]).size, items });
  }
  return rows.sort((a, b) => b.bytes - a.bytes);
}

export default function CadanganPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [msg, setMsg] = useState('');
  const [pendingRestore, setPendingRestore] = useState<Record<string, string> | null>(null);

  // Ekspor/impor data pelanggan hanya untuk Owner: halaman ini memeriksa sesi login di server.
  const [access, setAccess] = useState<'CHECKING' | 'OWNER' | 'DENIED'>('CHECKING');

  useEffect(() => {
    let alive = true;
    restoreSessionAction()
      .then((res) => { if (alive) setAccess(res.success && res.role === 'OWNER' ? 'OWNER' : 'DENIED'); })
      .catch(() => { if (alive) setAccess('DENIED'); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (access === 'OWNER') setRows(readRows());
  }, [access]);

  const total = useMemo(() => rows.reduce((s, r) => s + r.bytes, 0), [rows]);

  const download = () => {
    const data: Record<string, string> = {};
    for (const r of rows) data[r.key] = window.localStorage.getItem(r.key) || '';
    const payload = {
      app: 'pilin',
      kind: 'browser-backup',
      createdAt: new Date().toISOString(),
      origin: window.location.origin,
      keys: Object.keys(data).length,
      data,
    };
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
    a.href = URL.createObjectURL(blob);
    a.download = `pilin-cadangan-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setMsg(`Cadangan diunduh (${Object.keys(data).length} kelompok data, ${(total / 1024).toFixed(1)} KB).`);
  };

  const onFile = async (file: File | null) => {
    setMsg('');
    setPendingRestore(null);
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (parsed?.app !== 'pilin' || typeof parsed?.data !== 'object') {
        setMsg('Berkas ini bukan cadangan Pilin.');
        return;
      }
      const clean: Record<string, string> = {};
      for (const [k, v] of Object.entries<string>(parsed.data)) {
        if (isPilinKey(k) && typeof v === 'string') clean[k] = v;
      }
      setPendingRestore(clean);
      setMsg(`Berkas valid: ${Object.keys(clean).length} kelompok data. Tekan "Pulihkan sekarang" untuk menulis ke perangkat ini.`);
    } catch {
      setMsg('Berkas tidak dapat dibaca.');
    }
  };

  const restore = () => {
    if (!pendingRestore) return;
    // Cadangan lama diamankan dulu: bukan menimpa tanpa jejak.
    const before: Record<string, string> = {};
    for (const r of rows) before[r.key] = window.localStorage.getItem(r.key) || '';
    try {
      window.localStorage.setItem('pilin_restore_undo', JSON.stringify({ at: new Date().toISOString(), data: before }));
    } catch {
      // bila penuh, lanjutkan; pengguna sudah diminta mengunduh cadangan dahulu
    }
    for (const [k, v] of Object.entries(pendingRestore)) window.localStorage.setItem(k, v);
    setPendingRestore(null);
    setRows(readRows());
    setMsg('Data dipulihkan. Muat ulang aplikasi untuk melihat hasilnya.');
  };

  if (access !== 'OWNER') {
    return (
      <main className="mx-auto max-w-2xl p-5 text-slate-800">
        <h1 className="text-xl font-bold">Cadangan data</h1>
        <p className="mt-2 text-sm text-slate-600">
          {access === 'CHECKING'
            ? 'Memeriksa akses…'
            : 'Halaman ini hanya untuk Owner. Silakan login sebagai Owner di halaman utama, lalu buka halaman ini lagi.'}
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl p-5 text-slate-800">
      <h1 className="text-xl font-bold">Cadangan data di perangkat ini</h1>
      <p className="mt-2 text-sm text-slate-600">
        Data pelanggan, layanan, transaksi, dan pengeluaran yang Anda masukkan tersimpan di browser perangkat ini. Unduh cadangan
        sebelum memperbarui aplikasi atau membersihkan data browser. Kata sandi tidak ikut dicadangkan, dan tidak ada yang dikirim ke server.
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={download}
          disabled={rows.length === 0}
          className="rounded-lg bg-[#0b2a5b] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
        >
          Unduh cadangan
        </button>
        <label className="cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700">
          Pilih berkas untuk dipulihkan
          <input type="file" accept="application/json" className="hidden" onChange={e => void onFile(e.target.files?.[0] ?? null)} />
        </label>
        {pendingRestore && (
          <button type="button" onClick={restore} className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white">
            Pulihkan sekarang
          </button>
        )}
      </div>

      {msg && <p className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-sm">{msg}</p>}

      <h2 className="mt-6 text-sm font-semibold text-slate-700">Isi penyimpanan perangkat ini ({rows.length} kelompok, {(total / 1024).toFixed(1)} KB)</h2>
      <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 text-xs">
        {rows.length === 0 && <li className="p-3 text-slate-500">Belum ada data Pilin di perangkat ini.</li>}
        {rows.map(r => (
          <li key={r.key} className="flex items-center justify-between gap-3 p-2.5">
            <span className="break-all font-mono text-[11px] text-slate-600">{r.key}</span>
            <span className="shrink-0 text-slate-500">
              {r.items !== null ? `${r.items} data · ` : ''}
              {(r.bytes / 1024).toFixed(1)} KB
            </span>
          </li>
        ))}
      </ul>
    </main>
  );
}
