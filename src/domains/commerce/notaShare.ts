/**
 * Link nota untuk konsumen (pilin.id/n/<token>). Logika murni: tanpa database, bisa diuji.
 * Halaman publik hanya boleh memuat ringkasan aman: tanpa no. telepon dan alamat; nama konsumen hanya nama depan.
 */
import crypto from 'crypto';

export const NOTA_LINK_DAYS = 30;
/** Link nota hanya untuk nota yang dibuat mulai tanggal ini (nota lama tidak disentuh). */
export const NOTA_LINK_START_DATE = '2026-12-11';

export function isEligibleForNotaLink(n: { date?: string | null }): boolean {
  const d = typeof n?.date === 'string' ? n.date.slice(0, 10) : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= NOTA_LINK_START_DATE;
}
export const NOTA_PHOTO_MAX_BYTES = 450_000;
export const NOTA_SITE_URL = 'https://pilin.id';
const TOKEN_RE = /^[A-Za-z0-9_-]{22,64}$/;

export interface NotaShareInput {
  id: string;
  customer: string;
  date?: string;
  time?: string;
  total: number;
  dp_amount?: number;
  remaining_amount?: number;
  payment_type?: string;
  pay_on_pickup?: boolean;
  status?: string;
  items?: Array<{ service: string; qty: number; price?: number; pricing_unit?: string; subtotal: number }>;
  service?: string;
  qty?: number;
  pricing_unit?: string;
}

export interface NotaShareSnapshot {
  business_name: string;
  nota_id: string;
  customer_first_name: string;
  date: string;
  items: Array<{ service: string; qty: number; unit: string; subtotal: number }>;
  total: number;
  paid: number;
  remaining: number;
  state: 'LUNAS' | 'DP' | 'BAYAR_SAAT_DIAMBIL' | 'DIBATALKAN';
}

/** 22 karakter dari 16 byte acak (128 bit): tidak bisa ditebak. */
export function generateShareToken(): string {
  return crypto.randomBytes(16).toString('base64url');
}

export function isValidShareToken(t: unknown): t is string {
  return typeof t === 'string' && TOKEN_RE.test(t);
}

export function expiryFrom(now: Date, days: number = NOTA_LINK_DAYS): Date {
  return new Date(now.getTime() + days * 86400000);
}

export function isExpired(expiresAtIso: string, now: Date = new Date()): boolean {
  const t = Date.parse(expiresAtIso);
  return !Number.isFinite(t) || t <= now.getTime();
}

export function firstName(full: string): string {
  const w = String(full || '').replace(/^(kak|bu|ibu|pak|bapak|mas|mbak)\s+/i, '').trim().split(/\s+/)[0] || '';
  return w.slice(0, 30);
}

const clean = (s: unknown, max: number) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, max);
const money = (n: unknown) => (Number.isFinite(Number(n)) ? Math.max(0, Math.round(Number(n))) : 0);

/** Ringkasan aman dari nota. Hanya field yang diizinkan yang ikut. */
export function buildSnapshot(businessName: string, n: NotaShareInput): NotaShareSnapshot {
  const items = (n.items && n.items.length > 0
    ? n.items.map(i => ({ service: clean(i.service, 80), qty: Number(i.qty) || 0, unit: clean(i.pricing_unit, 12), subtotal: money(i.subtotal) }))
    : [{ service: clean(n.service, 120), qty: Number(n.qty) || 0, unit: clean(n.pricing_unit, 12), subtotal: money(n.total) }]
  ).slice(0, 30);
  const total = money(n.total);
  const remaining = n.status === 'CANCELLED' ? 0 : money(n.remaining_amount);
  const state: NotaShareSnapshot['state'] =
    n.status === 'CANCELLED' ? 'DIBATALKAN'
    : remaining <= 0 ? 'LUNAS'
    : n.pay_on_pickup ? 'BAYAR_SAAT_DIAMBIL'
    : 'DP';
  return {
    business_name: clean(businessName, 80),
    nota_id: clean(n.id, 40),
    customer_first_name: firstName(n.customer),
    date: clean((n.date || '').slice(0, 10), 10),
    items,
    total,
    paid: Math.max(0, total - remaining),
    remaining,
    state,
  };
}

export function parsePhotoDataUrl(dataUrl: unknown): { ok: true; bytes: Buffer } | { ok: false; reason: string } {
  if (typeof dataUrl !== 'string') return { ok: false, reason: 'NO_PHOTO' };
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return { ok: false, reason: 'BAD_FORMAT' };
  const bytes = Buffer.from(m[1], 'base64');
  if (bytes.length === 0) return { ok: false, reason: 'EMPTY' };
  if (bytes.length > NOTA_PHOTO_MAX_BYTES) return { ok: false, reason: 'TOO_LARGE' };
  // Tanda JPEG (FF D8 FF)
  if (!(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) return { ok: false, reason: 'NOT_JPEG' };
  return { ok: true, bytes };
}

export function shareUrl(token: string): string {
  return `${NOTA_SITE_URL}/n/${token}`;
}
