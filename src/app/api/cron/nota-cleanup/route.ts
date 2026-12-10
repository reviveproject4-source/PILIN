import { NextResponse } from 'next/server';
import { createSupabaseShareStore } from '@/lib/notaShareStore';
import { cleanupExpiredShares } from '@/domains/commerce/notaShareCore';

export const dynamic = 'force-dynamic';

/**
 * Dipanggil Vercel Cron sekali sehari. Hanya menghapus link nota yang SUDAH lewat 30 hari (beserta fotonya),
 * jadi aman walau dipanggil berkali-kali. Bila CRON_SECRET diisi di Vercel, panggilan wajib membawa kunci itu.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  try {
    const removed = await cleanupExpiredShares(createSupabaseShareStore());
    return NextResponse.json({ ok: true, removed });
  } catch (err) {
    console.error('[cron nota-cleanup] gagal:', err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
