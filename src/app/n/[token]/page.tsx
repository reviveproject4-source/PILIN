import type { Metadata } from 'next';
import { createSupabaseShareStore } from '@/lib/notaShareStore';
import { readShare } from '@/domains/commerce/notaShareCore';
import { loadPublicSpkStatus, loadPublicBusinessHeader } from '@/lib/notaSpkStatus';

export const dynamic = 'force-dynamic';

// Halaman pribadi untuk konsumen: jangan diindeks mesin pencari dan jangan kirim alamat halaman ke situs lain.
export const metadata: Metadata = {
  title: 'Nota',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
};

import { NotaView, Shell } from '@/components/public/NotaView';

export default async function NotaPublicPage({ params }: { params: { token: string } }) {
  let result;
  try {
    result = await readShare(createSupabaseShareStore(), params.token);
  } catch {
    result = { status: 'NOT_FOUND' as const };
  }

  if (result.status !== 'OK') {
    return (
      <Shell>
        <div className="rounded-2xl bg-white p-6 text-center shadow-sm">
          <div className="text-lg font-bold text-slate-800">
            {result.status === 'EXPIRED' ? 'Link nota sudah berakhir' : 'Nota tidak ditemukan'}
          </div>
          <p className="mt-2 text-sm text-slate-500">
            {result.status === 'EXPIRED'
              ? 'Link nota berlaku 30 hari. Silakan hubungi toko bila Anda membutuhkan rincian nota.'
              : 'Periksa kembali link yang Anda terima dari toko.'}
          </p>
        </div>
      </Shell>
    );
  }

  const [spk, header] = await Promise.all([
    result.snapshot.state === 'DIBATALKAN' ? Promise.resolve(null) : loadPublicSpkStatus(result.businessId, result.notaId),
    loadPublicBusinessHeader(result.businessId),
  ]);
  return <NotaView s={result.snapshot} photoUrl={result.photoUrl} expiresAt={result.expiresAt} spk={spk} header={header} />;
}
