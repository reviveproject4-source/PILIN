import React from 'react';
import type { NotaShareSnapshot } from '@/domains/commerce/notaShare';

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


export function NotaView({ s, photoUrl, expiresAt }: { s: NotaShareSnapshot; photoUrl: string | null; expiresAt: string }) {
  const label = STATE_LABEL[s.state] || STATE_LABEL.LUNAS;
  return (
    <Shell>

      <div className="rounded-2xl bg-white shadow-sm overflow-hidden">
        <div className="bg-[#0F2547] px-5 py-4 text-white">
          <div className="text-xs opacity-70">Nota dari</div>
          <div className="text-lg font-bold">{s.business_name}</div>
        </div>

        {photoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoUrl} alt="Foto barang" className="w-full max-h-96 object-contain bg-slate-50" />
        )}

        <div className="space-y-4 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs text-slate-500">No. Nota</div>
              <div className="font-mono text-sm font-bold text-slate-800">{s.nota_id}</div>
              {s.date && <div className="mt-1 text-xs text-slate-500">{s.date}</div>}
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
