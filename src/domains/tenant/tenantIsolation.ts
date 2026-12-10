/**
 * Isolasi usaha di penyimpanan browser.
 * Hanya mode demo yang boleh memakai salinan umum ("_master", "_default", "_global_backup") dan menulis ke kunci usaha lain.
 * Usaha sungguhan hanya membaca dan menulis kunci miliknya sendiri: "<koleksi>_<businessId>".
 */
export function isDemoBusiness(businessId?: string | null): boolean {
  return !businessId || businessId === 'demo' || businessId === 'demo-tenant';
}
