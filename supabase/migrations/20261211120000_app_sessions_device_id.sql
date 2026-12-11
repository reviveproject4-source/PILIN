-- Kode perangkat pada sesi login: membedakan "perangkat sama" (boleh login ulang) dari "perangkat lain" (ditolak).
ALTER TABLE public.app_sessions ADD COLUMN IF NOT EXISTS device_id text;
