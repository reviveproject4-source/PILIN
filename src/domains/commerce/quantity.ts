/** Jumlah barang/layanan boleh desimal (mis. 11,8 kg). Koma atau titik sama-sama diterima. */
export const MIN_QTY = 0.1;

/** Ubah teks isian ("11,8", "11.8", " 12 ") jadi angka berpembulatan 2 desimal. null bila tidak valid atau <= 0. */
export function parseQty(text: string): number | null {
  const t = String(text ?? '').trim().replace(',', '.');
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(t)) return null;
  const n = Math.round(parseFloat(t) * 100) / 100;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Tampilan Indonesia: 11.8 -> "11,8", 12 -> "12". */
export function formatQty(n: number): string {
  return String(Math.round(n * 100) / 100).replace('.', ',');
}

/** Harga x jumlah, dibulatkan ke rupiah penuh (hindari 118000.00000000001). */
export function lineTotal(price: number, qty: number): number {
  return Math.round(price * qty);
}
