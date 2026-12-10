-- Satu nomor pegawai hanya boleh punya satu sesi aktif (satu perangkat).
-- Pengaman tingkat database: login serentak dari dua perangkat tidak bisa lolos keduanya.
-- Langkah 1: sesi aktif ganda yang sudah ada dirapikan (yang terbaru dipertahankan, yang lama dicabut).
-- Langkah 2: indeks unik. Tidak menghapus data apa pun.
UPDATE public.app_sessions s
   SET revoked_at = now()
 WHERE s.subject_type = 'EMPLOYEE' AND s.subject_id IS NOT NULL AND s.revoked_at IS NULL
   AND EXISTS (
     SELECT 1 FROM public.app_sessions n
      WHERE n.business_id = s.business_id AND n.subject_id = s.subject_id
        AND n.subject_type = 'EMPLOYEE' AND n.revoked_at IS NULL
        AND (n.created_at, n.id) > (s.created_at, s.id)
   );

CREATE UNIQUE INDEX IF NOT EXISTS uq_app_sessions_one_active_employee
    ON public.app_sessions (business_id, subject_id)
    WHERE subject_type = 'EMPLOYEE' AND subject_id IS NOT NULL AND revoked_at IS NULL;
