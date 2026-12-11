'use client';
/** Penyimpanan SPK per usaha (ikut tersimpan ke cloud lewat DataMirror). Nota tidak disentuh. */
import { normalizeConfig, type SpkConfig, type SpkProgress } from './spkFlow';

const cfgKey = (biz: string) => `pilin_spk_config_${biz}`;
const progKey = (biz: string) => `pilin_spk_progress_${biz}`;
export const SPK_CHANGED_EVENT = 'pilin:spk-changed';

export function loadSpkConfig(biz: string): SpkConfig {
  try { return normalizeConfig(JSON.parse(localStorage.getItem(cfgKey(biz)) || 'null')); } catch { return normalizeConfig(null); }
}
export function saveSpkConfig(biz: string, cfg: SpkConfig): SpkConfig {
  const clean = normalizeConfig(cfg);
  localStorage.setItem(cfgKey(biz), JSON.stringify(clean));
  window.dispatchEvent(new Event(SPK_CHANGED_EVENT));
  return clean;
}
export function loadSpkProgress(biz: string): SpkProgress[] {
  try { const v = JSON.parse(localStorage.getItem(progKey(biz)) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
export function saveSpkProgress(biz: string, list: SpkProgress[]): void {
  localStorage.setItem(progKey(biz), JSON.stringify(list));
  window.dispatchEvent(new Event(SPK_CHANGED_EVENT));
}
