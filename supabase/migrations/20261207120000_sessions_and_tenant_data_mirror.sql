-- Migration: 20261207120000_sessions_and_tenant_data_mirror.sql
-- Tujuan : (1) sesi server (cookie acak, hanya hash disimpan) agar server action mengenali usaha
--              pemanggil dari sesi, bukan dari parameter browser;
--          (2) cermin data per usaha (tenant_data_mirror) + riwayat, supaya data yang tersimpan di
--              browser tidak hilang dan bisa dipulihkan di perangkat lain.
-- Sifat  : ADITIF. Tidak mengubah/menghapus tabel atau data yang sudah ada.
-- Akses  : RLS aktif tanpa policy + REVOKE dari anon/authenticated => hanya service role (server).

-- 1) Sesi aplikasi ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.app_sessions (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    token_hash    text NOT NULL UNIQUE,
    business_id   uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    role          text NOT NULL,
    subject_type  text NOT NULL CHECK (subject_type IN ('OWNER', 'EMPLOYEE')),
    subject_id    text,
    display_name  text,
    created_at    timestamptz NOT NULL DEFAULT now(),
    last_seen_at  timestamptz NOT NULL DEFAULT now(),
    expires_at    timestamptz NOT NULL,
    revoked_at    timestamptz
);

CREATE INDEX IF NOT EXISTS idx_app_sessions_business ON public.app_sessions (business_id);
CREATE INDEX IF NOT EXISTS idx_app_sessions_expires ON public.app_sessions (expires_at);

ALTER TABLE public.app_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_sessions FROM anon, authenticated;

-- 2) Cermin data per usaha ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tenant_data_mirror (
    business_id  uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    collection   text NOT NULL,
    payload      jsonb NOT NULL,
    rev          bigint NOT NULL DEFAULT 1,
    byte_size    integer NOT NULL DEFAULT 0,
    updated_by   uuid,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (business_id, collection)
);

CREATE TABLE IF NOT EXISTS public.tenant_data_mirror_history (
    id           bigserial PRIMARY KEY,
    business_id  uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    collection   text NOT NULL,
    rev          bigint NOT NULL,
    payload      jsonb NOT NULL,
    byte_size    integer NOT NULL DEFAULT 0,
    saved_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mirror_history_lookup
    ON public.tenant_data_mirror_history (business_id, collection, rev DESC);

ALTER TABLE public.tenant_data_mirror ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_data_mirror_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tenant_data_mirror FROM anon, authenticated;
REVOKE ALL ON public.tenant_data_mirror_history FROM anon, authenticated;
REVOKE ALL ON SEQUENCE public.tenant_data_mirror_history_id_seq FROM anon, authenticated;
