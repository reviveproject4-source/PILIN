'use client';

/**
 * DataMirror — menyalin data usaha dari penyimpanan browser (localStorage) ke database, per usaha,
 * tanpa mengubah satu pun layar yang sudah ada.
 *
 *  - Memantau penulisan localStorage pada kunci cermin milik usaha pada sesi (lihat mirrorShared).
 *  - Menyimpan ke server (debounce 1,5 dtk) memakai nomor revisi; konflik tidak pernah menimpa diam-diam.
 *  - Perangkat baru/kosong otomatis diisi dari server (lalu halaman dimuat ulang satu kali).
 *  - Kunci sandi tersimpan, kunci usaha lain, dan kunci "_master/_default/_global_backup" TIDAK disentuh.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { mirrorPullAction, mirrorPushAction } from '@/app/actions/mirrorActions';
import {
  MIRROR_COLLECTIONS,
  canonicalJson,
  collectionFromKey,
  isEmptyPayloadJson,
  localKeyFor,
} from '@/domains/sync/mirrorShared';

type Status = 'IDLE' | 'SYNCING' | 'SYNCED' | 'CONFLICT' | 'ERROR';
type ConflictInfo = { serverRev?: number; reason: 'SERVER_NEWER' | 'EMPTY_LOCAL' };

const DEBOUNCE_MS = 1500;
const RETRY_MS = 60000;
const LABEL: Record<string, string> = {
  pilin_kasir_customers: 'Pelanggan',
  pilin_transactions: 'Transaksi',
  pilin_regular_trx: 'Transaksi reguler',
  pilin_master_catalog: 'Layanan/produk',
  pilin_kasir_recent_trx: 'Transaksi terakhir',
  pilin_deposit_topups: 'Deposit',
  pilin_business_profile: 'Profil usaha',
  pilin_employees: 'Data pegawai',
  pilin_expenses: 'Pengeluaran',
};

const revKey = (c: string, b: string) => `pilin_mirror_rev__${c}__${b}`;
const dirtyKey = (c: string, b: string) => `pilin_mirror_dirty__${c}__${b}`;

export default function DataMirror() {
  const [status, setStatus] = useState<Status>('IDLE');
  const [authed, setAuthed] = useState(false);
  const [conflicts, setConflicts] = useState<Record<string, ConflictInfo>>({});
  const [note, setNote] = useState('');
  // Ikon status cloud tidak boleh menutupi menu: "Tersimpan" hanya tampil sebentar, lalu hilang sendiri.
  const [showPill, setShowPill] = useState(false);

  const bizRef = useRef<string | null>(null);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const conflictsRef = useRef<Record<string, ConflictInfo>>({});
  const origSetItem = useRef<((k: string, v: string) => void) | null>(null);
  const busy = useRef<Record<string, boolean>>({});

  const rawSet = (k: string, v: string) => {
    (origSetItem.current || Storage.prototype.setItem).call(window.localStorage, k, v);
  };

  const updateConflicts = (next: Record<string, ConflictInfo>) => {
    conflictsRef.current = next;
    setConflicts(next);
  };

  const pushNow = useCallback(async (collection: string, overwrite = false) => {
    const biz = bizRef.current;
    if (!biz || busy.current[collection]) return;
    if (conflictsRef.current[collection] && !overwrite) return;

    const key = localKeyFor(collection, biz);
    const value = window.localStorage.getItem(key);
    if (value === null || isEmptyPayloadJson(value)) {
      window.localStorage.removeItem(dirtyKey(collection, biz));
      return;
    }

    busy.current[collection] = true;
    setStatus('SYNCING');
    try {
      const baseRev = Number(window.localStorage.getItem(revKey(collection, biz)) || '0');
      const res = await mirrorPushAction(collection, value, baseRev, overwrite);
      if (res.ok) {
        if (res.rev > 0) rawSet(revKey(collection, biz), String(res.rev));
        // Bila data berubah lagi selama proses simpan, biarkan tetap "dirty" dan jadwalkan ulang.
        if (window.localStorage.getItem(key) === value) {
          window.localStorage.removeItem(dirtyKey(collection, biz));
        } else {
          schedule(collection);
        }
        const rest = { ...conflictsRef.current };
        delete rest[collection];
        updateConflicts(rest);
        setNote('');
        setStatus(Object.keys(rest).length > 0 ? 'CONFLICT' : 'SYNCED');
      } else if (res.reason === 'NO_SESSION') {
        bizRef.current = null;
        setAuthed(false);
        setStatus('IDLE');
      } else if (res.reason === 'CONFLICT') {
        updateConflicts({ ...conflictsRef.current, [collection]: { serverRev: res.serverRev, reason: 'SERVER_NEWER' } });
        setStatus('CONFLICT');
      } else if (res.reason === 'EMPTY_OVERWRITE_BLOCKED') {
        updateConflicts({ ...conflictsRef.current, [collection]: { serverRev: res.serverRev, reason: 'EMPTY_LOCAL' } });
        setStatus('CONFLICT');
      } else {
        setNote(`${LABEL[collection] || collection}: gagal disimpan ke cloud (${res.reason}). Data tetap aman di perangkat ini.`);
        setStatus('ERROR');
      }
    } catch {
      setNote('Tidak ada koneksi ke server. Data tetap aman di perangkat ini dan akan disimpan otomatis.');
      setStatus('ERROR');
    } finally {
      busy.current[collection] = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function schedule(collection: string) {
    if (timers.current[collection]) clearTimeout(timers.current[collection]);
    timers.current[collection] = setTimeout(() => {
      void pushNow(collection);
    }, DEBOUNCE_MS);
  }

  const flushDirty = useCallback(() => {
    const biz = bizRef.current;
    if (!biz) return;
    for (const c of MIRROR_COLLECTIONS) {
      if (window.localStorage.getItem(dirtyKey(c, biz)) === '1') void pushNow(c);
    }
  }, [pushNow]);

  const init = useCallback(async (): Promise<boolean> => {
    let res;
    try {
      res = await mirrorPullAction();
    } catch {
      return false;
    }
    if (!res.authenticated || !res.businessId) {
      bizRef.current = null;
      setAuthed(false);
      setStatus('IDLE');
      return false;
    }
    const biz = res.businessId;
    bizRef.current = biz;
    setAuthed(true);
    if (res.error) {
      setNote('Penyimpanan cloud sedang tidak dapat dibaca. Data tetap aman di perangkat ini.');
      setStatus('ERROR');
      return true;
    }

    const server = new Map(res.items.map(i => [i.collection, i]));
    const nextConflicts: Record<string, ConflictInfo> = {};
    let hydrated = false;

    for (const c of MIRROR_COLLECTIONS) {
      const key = localKeyFor(c, biz);
      const local = window.localStorage.getItem(key);
      const srv = server.get(c);
      const localRevRaw = window.localStorage.getItem(revKey(c, biz));

      if (srv) {
        if (isEmptyPayloadJson(local)) {
          // Perangkat kosong: ambil dari server.
          rawSet(key, srv.payloadJson);
          rawSet(revKey(c, biz), String(srv.rev));
          window.localStorage.removeItem(dirtyKey(c, biz));
          hydrated = true;
        } else if (localRevRaw === null || Number(localRevRaw) !== srv.rev) {
          // Dua-duanya berisi dan tidak sejalan: biarkan pemilik memilih (tidak menimpa diam-diam).
          nextConflicts[c] = { serverRev: srv.rev, reason: 'SERVER_NEWER' };
        } else if (canonicalJson(local) !== canonicalJson(srv.payloadJson)) {
          // Revisi sama tetapi isi perangkat berbeda (ada perubahan yang belum sempat tersimpan).
          window.localStorage.setItem(dirtyKey(c, biz), '1');
        }
      } else if (!isEmptyPayloadJson(local)) {
        // Server belum punya data ini: isi pertama dari perangkat ini.
        window.localStorage.setItem(dirtyKey(c, biz), '1');
      }
    }

    updateConflicts(nextConflicts);

    if (hydrated) {
      const flag = `pilin_mirror_reload__${biz}`;
      const last = Number(window.sessionStorage.getItem(flag) || '0');
      if (Date.now() - last > 60000) {
        window.sessionStorage.setItem(flag, String(Date.now()));
        window.location.reload();
        return true;
      }
    }

    setStatus(Object.keys(nextConflicts).length > 0 ? 'CONFLICT' : 'SYNCED');
    flushDirty();
    return true;
  }, [flushDirty]);

  // Pasang pengamat localStorage sekali saja.
  useEffect(() => {
    const w = window as any;
    if (!w.__pilinMirrorPatched) {
      const orig = Storage.prototype.setItem;
      origSetItem.current = orig as unknown as (k: string, v: string) => void;
      w.__pilinMirrorOrigSetItem = orig;
      Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
        orig.call(this, key, value);
        try {
          if (this !== window.localStorage) return;
          const biz = w.__pilinMirrorBiz as string | null | undefined;
          const c = collectionFromKey(key, biz || '');
          if (c && biz) {
            orig.call(this, dirtyKey(c, biz), '1');
            w.__pilinMirrorOnWrite?.(c);
          }
        } catch {
          // jangan pernah mengganggu penulisan asli
        }
      };
      w.__pilinMirrorPatched = true;
    } else {
      origSetItem.current = w.__pilinMirrorOrigSetItem;
    }
    w.__pilinMirrorOnWrite = (c: string) => {
      if (!conflictsRef.current[c]) schedule(c);
    };
    return () => {
      w.__pilinMirrorOnWrite = undefined;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    (window as any).__pilinMirrorBiz = authed ? bizRef.current : null;
  }, [authed, status]);

  // Mulai sinkron: saat dibuka, setelah login, saat kembali ke tab, dan berkala.
  useEffect(() => {
    let alive = true;
    const start = async () => {
      const ok = await init();
      (window as any).__pilinMirrorBiz = ok ? bizRef.current : null;
    };
    void start();

    const onSession = () => void start();
    let lastStart = Date.now();
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        if (Date.now() - lastStart > 30000) {
          lastStart = Date.now();
          void start();
        }
      } else {
        flushDirty();
      }
    };
    window.addEventListener('pilin:session-changed', onSession);
    document.addEventListener('visibilitychange', onVisible);
    const poll = setInterval(() => {
      if (!alive) return;
      if (!bizRef.current) void start();
      else flushDirty();
    }, bizRef.current ? RETRY_MS : 20000);

    return () => {
      alive = false;
      window.removeEventListener('pilin:session-changed', onSession);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(poll);
    };
  }, [init, flushDirty]);

  const useServer = async (collection: string) => {
    const biz = bizRef.current;
    if (!biz) return;
    const res = await mirrorPullAction();
    const row = res.items.find(i => i.collection === collection);
    if (!row) return;
    rawSet(localKeyFor(collection, biz), row.payloadJson);
    rawSet(revKey(collection, biz), String(row.rev));
    window.localStorage.removeItem(dirtyKey(collection, biz));
    window.location.reload();
  };

  const useDevice = async (collection: string) => {
    const biz = bizRef.current;
    if (!biz) return;
    const info = conflictsRef.current[collection];
    if (info?.serverRev !== undefined) rawSet(revKey(collection, biz), String(info.serverRev));
    await pushNow(collection, true);
  };

  useEffect(() => {
    if (status === 'SYNCING') {
      setShowPill(true);
      return;
    }
    if (status === 'SYNCED') {
      setShowPill(true);
      const t = setTimeout(() => setShowPill(false), 2500);
      return () => clearTimeout(t);
    }
    setShowPill(status === 'ERROR' || status === 'CONFLICT');
  }, [status]);

  if (!authed) return null;

  const conflictKeys = Object.keys(conflicts);
  const pill =
    status === 'SYNCING'
      ? { text: '☁ Menyimpan…', cls: 'bg-slate-100 text-slate-600 border-slate-200' }
      : status === 'ERROR'
        ? { text: '☁ Belum tersimpan ke cloud', cls: 'bg-amber-50 text-amber-700 border-amber-200' }
        : status === 'CONFLICT'
          ? { text: '☁ Perlu keputusan Anda', cls: 'bg-red-50 text-red-700 border-red-200' }
          : { text: '☁ Tersimpan di cloud', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };

  return (
    <div className="print:hidden">
      {showPill && (
        <div
          title={note || pill.text}
          className={`fixed bottom-20 left-3 z-[60] rounded-full border px-3 py-1 text-[11px] font-medium shadow-sm ${
            status === 'SYNCED' || status === 'SYNCING' ? 'pointer-events-none' : ''
          } ${pill.cls}`}
        >
          {pill.text}
        </div>
      )}

      {conflictKeys.length > 0 && (
        <div className="fixed inset-x-3 bottom-20 z-[70] max-w-xl rounded-xl border border-red-200 bg-white p-4 shadow-lg">
          <p className="text-sm font-semibold text-slate-800">Data di cloud berbeda dengan data di perangkat ini</p>
          <p className="mt-1 text-xs text-slate-600">
            Pilih data mana yang dipakai. Tidak ada yang ditimpa sebelum Anda memilih. Versi lama di cloud tetap tersimpan di riwayat.
          </p>
          <ul className="mt-3 space-y-2">
            {conflictKeys.map(c => (
              <li key={c} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
                <span className="text-xs font-medium text-slate-700">
                  {LABEL[c] || c}
                  {conflicts[c].reason === 'EMPTY_LOCAL' ? ' (di perangkat ini kosong)' : ''}
                </span>
                <span className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void useServer(c)}
                    className="rounded-md bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-white"
                  >
                    Pakai data cloud
                  </button>
                  {conflicts[c].reason !== 'EMPTY_LOCAL' && (
                    <button
                      type="button"
                      onClick={() => void useDevice(c)}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                    >
                      Pakai data perangkat ini
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
