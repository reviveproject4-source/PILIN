import React from 'react';
import type { NotaShareSnapshot } from '@/domains/commerce/notaShare';
import type { PublicSpkStatus } from '@/domains/work/spkPublic';

const rp = (n: number) => 'Rp ' + n.toLocaleString('id-ID');

const STATE_LABEL: Record<string, { text: string; cls: string }> = {
  LUNAS: { text: 'Lunas', cls: 'bg-emerald-100 text-emerald-800' },
  DP: { text: 'Belum lunas', cls: 'bg-amber-100 text-amber-800' },
  BAYAR_SAAT_DIAMBIL: { text: 'Dibayar saat barang diambil', cls: 'bg-amber-100 text-amber-800' },
  DIBATALKAN: { text: 'Dibatalkan', cls: 'bg-rose-100 text-rose-800' },
};

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-slate-100 px-4 py-6 flex justify-center" style={{ fontSize: 16 }}>
      <div className="w-full max-w-md">{children}</div>
    </main>
  );
}


export function NotaView({ s, photoUrl, expiresAt, spk, header }: { s: NotaShareSnapshot; photoUrl: string | null; expiresAt: string; spk?: PublicSpkStatus | null; header?: { name: string; address: string; logo: string | null } | null }) {
  const label = STATE_LABEL[s.state] || STATE_LABEL.LUNAS;
  return (
    <Shell>

      <div className="rounded-2xl bg-white shadow-sm overflow-hidden">
        <div className="bg-[#0F2547] px-5 py-4 text-white flex items-center gap-3">
          {header?.logo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={header.logo} alt="Logo usaha" className="h-14 w-14 shrink-0 rounded-xl bg-white object-contain p-1" />
          )}
          <div className="min-w-0">
            <div className="text-lg font-bold leading-tight">{header?.name || s.business_name}</div>
            {header?.address && <div className="mt-0.5 text-xs leading-snug opacity-80">{header.address}</div>}
          </div>
        </div>

        {spk && spk.stages.length > 0 && (
          <div className="px-5 pt-4">
            <div className="rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between">
                <div className="text-sm font-bold text-slate-800">Proses pengerjaan</div>
                <div className={`text-xs font-bold ${spk.index >= spk.stages.length - 1 ? 'text-emerald-600' : 'text-orange-600'}`}>{spk.stages[spk.index]}</div>
              </div>
              <ol className="mt-3 space-y-2">
                {spk.stages.map((st, i) => {
                  const done = i < spk.index || spk.index === spk.stages.length - 1;
                  const now = i === spk.index;
                  return (
                    <li key={st + i} className="flex items-center gap-3 text-sm">
                      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${done || now ? (now && i < spk.stages.length - 1 ? 'bg-orange-500 text-white' : 'bg-emerald-600 text-white') : 'bg-slate-200 text-slate-500'}`}>{done && !(now && i < spk.stages.length - 1) ? '✓' : i + 1}</span>
                      <span className={now ? 'font-bold text-slate-900' : done ? 'text-slate-700' : 'text-slate-400'}>{st}</span>
                    </li>
                  );
                })}
              </ol>
              {spk.updatedAt && <div className="mt-3 text-[11px] text-slate-400">Diperbarui {new Date(spk.updatedAt).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })} WIB</div>}
            </div>
          </div>
        )}

        {photoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoUrl} alt="Foto barang" className="w-full max-h-96 object-contain bg-slate-50" />
        )}

        <div className="space-y-4 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs text-slate-500">No. Nota</div>
              <div className="font-mono text-sm font-bold text-slate-800 whitespace-nowrap">{s.nota_id}</div>
              {s.date && <div className="mt-1 text-xs text-slate-500">{new Date(s.date.length === 10 ? s.date + "T12:00:00" : s.date).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}</div>}
              {s.customer_first_name && <div className="mt-1 text-sm text-slate-700">Untuk: {s.customer_first_name}</div>}
            </div>
            <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${label.cls}`}>{label.text}</span>
          </div>

          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {s.items.map((it, i) => (
              <div key={i} className="flex items-start justify-between gap-3 p-3 text-sm">
                <div className="text-slate-800">
                  {it.service}
                  <div className="text-xs text-slate-500">
                    {String(it.qty).replace(".", ",")} {it.unit}
                  </div>
                </div>
                <div className="font-semibold text-slate-800">{rp(it.subtotal)}</div>
              </div>
            ))}
          </div>

          <div className="space-y-1 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">Total</span><span className="font-bold">{rp(s.total)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Sudah dibayar</span><span>{rp(s.paid)}</span></div>
            {s.remaining > 0 && (
              <div className="flex justify-between text-amber-700"><span>Sisa tagihan</span><span className="font-bold">{rp(s.remaining)}</span></div>
            )}
          </div>
        </div>
      </div>
      <p className="mt-4 text-center text-xs text-slate-400">Link ini pribadi. Berlaku sampai {new Date(expiresAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}.</p>
        </Shell>
  );
}
