-- Jalankan di Supabase SQL Editor SETELAH admin_v5.sql.
-- Jadwal mingguan kini hanya berupa plan khusus per user (dibuat lewat menu Custom Plan).
-- Semua user melihat pilihan umum lewat Latihan Tambahan, jadi jadwal umum bawaan dihapus.

-- 1. Hapus jadwal umum bawaan (contoh data awal). Gerakannya ikut terhapus.
--    Riwayat latihan user TIDAK hilang: log hanya kehilangan tautan ke jadwalnya.
--    Langkah ini tidak bisa dibatalkan.
delete from public.trainer_schedules where kind = 'weekly' and user_id is null;

-- 2. Cegah jadwal umum dibuat lagi: jadwal mingguan wajib terikat ke satu user,
--    latihan tambahan wajib tidak terikat user.
alter table public.trainer_schedules drop constraint if exists trainer_schedules_kind_day_check;
alter table public.trainer_schedules add constraint trainer_schedules_kind_day_check check (
  (kind = 'weekly' and day_of_week between 1 and 7 and user_id is not null)
  or (kind = 'extra' and day_of_week is null and user_id is null)
);
