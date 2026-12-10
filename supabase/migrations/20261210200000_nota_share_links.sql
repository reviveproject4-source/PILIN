-- Link nota untuk konsumen: halaman pilin.id/n/<token> menampilkan foto barang + rincian nota.
-- Aman secara default: tabel dan bucket tertutup untuk umum; hanya server (service role) yang membaca.
-- Tidak mengubah atau menghapus data yang sudah ada.

CREATE TABLE IF NOT EXISTS public.nota_share_links (
    token        text PRIMARY KEY CHECK (token ~ '^[A-Za-z0-9_-]{22,64}$'),
    business_id  uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    nota_id      text NOT NULL,
    photo_path   text,
    snapshot     jsonb NOT NULL,
    expires_at   timestamptz NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    UNIQUE (business_id, nota_id)
);

CREATE INDEX IF NOT EXISTS idx_nota_share_links_expires ON public.nota_share_links (expires_at);

ALTER TABLE public.nota_share_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.nota_share_links FROM anon, authenticated;

-- Bucket foto nota: PRIVAT. Foto hanya dibuka lewat tautan bertanda tangan jangka pendek dari server.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('nota-photos', 'nota-photos', false, 524288, ARRAY['image/jpeg'])
ON CONFLICT (id) DO NOTHING;
