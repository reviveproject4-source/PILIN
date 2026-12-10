/** Siapkan foto untuk link nota: JPEG, sisi terpanjang 800 px, di bawah batas ukuran. Hanya dipakai di browser. */
export function toShareJpegDataUrl(dataUrl: string, maxBytes: number = 400_000): Promise<string | null> {
  return new Promise(resolve => {
    if (typeof window === 'undefined') return resolve(null);
    const img = new Image();
    img.onload = () => {
      try {
        for (const [maxDim, quality] of [[800, 0.72], [800, 0.55], [640, 0.5], [480, 0.45]] as const) {
          const ratio = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * ratio));
          canvas.height = Math.max(1, Math.round(img.height * ratio));
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(null);
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const out = canvas.toDataURL('image/jpeg', quality);
          // ukuran biner kira-kira = panjang base64 x 3/4
          if (out.length * 0.75 <= maxBytes) return resolve(out);
        }
        resolve(null);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}
