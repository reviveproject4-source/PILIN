-- ============================================================================
-- Kredensial login pegawai
-- Aturan bisnis: pegawai login dengan nomor HP; kata sandi awal = 4 digit terakhir
-- nomor HP; wajib diganti saat login pertama; terkunci sementara setelah 5x salah.
--
-- Rancangan:
--  * employees.phone_login      : nomor HP ternormalisasi (tanpa 0 / 62 di depan), unik per pegawai aktif.
--  * employee_credentials       : tabel TERPISAH untuk hash kata sandi. RLS aktif TANPA policy dan
--                                 hak anon/authenticated dicabut, sehingga hanya service role (server)
--                                 yang bisa membacanya. Hash tidak pernah ikut terbaca lewat API publik.
--  * Tidak ada baris di employee_credentials  => pegawai masih memakai kata sandi awal (4 digit HP).
-- Migrasi ini aditif dan idempotent (aman dijalankan ulang).
-- ============================================================================

ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS phone_login varchar(20);

-- Backfill phone_login dari phone yang sudah ada.
UPDATE public.employees e
SET phone_login = n.norm
FROM (
  SELECT id,
         CASE
           WHEN d LIKE '62%' THEN substr(d, 3)
           WHEN d LIKE '0%'  THEN substr(d, 2)
           ELSE d
         END AS norm
  FROM (
    SELECT id, regexp_replace(coalesce(phone, ''), '\D', '', 'g') AS d
    FROM public.employees
    WHERE phone IS NOT NULL
  ) s
  WHERE d <> ''
) n
WHERE e.id = n.id
  AND e.phone_login IS NULL;

-- Satu nomor HP hanya boleh dipakai satu pegawai aktif (login memakai nomor HP saja).
CREATE UNIQUE INDEX IF NOT EXISTS uq_employee_phone_login_active
  ON public.employees (phone_login)
  WHERE phone_login IS NOT NULL AND is_active = true;

CREATE TABLE IF NOT EXISTS public.employee_credentials (
  employee_id            uuid PRIMARY KEY REFERENCES public.employees(id) ON DELETE CASCADE,
  business_id            uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  password_hash          text,
  must_change_password   boolean NOT NULL DEFAULT true,
  failed_login_attempts  integer NOT NULL DEFAULT 0,
  locked_until           timestamptz,
  last_login_at          timestamptz,
  password_changed_at    timestamptz,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_employee_credentials_business
  ON public.employee_credentials (business_id);

ALTER TABLE public.employee_credentials ENABLE ROW LEVEL SECURITY;

-- Tanpa policy = tidak ada akses untuk anon/authenticated. Cabut juga hak tabel secara eksplisit.
REVOKE ALL ON public.employee_credentials FROM anon, authenticated;

DROP TRIGGER IF EXISTS trg_employee_credentials_updated_at ON public.employee_credentials;
CREATE TRIGGER trg_employee_credentials_updated_at
  BEFORE UPDATE ON public.employee_credentials
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
