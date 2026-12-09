-- Jalankan di Supabase SQL Editor SETELAH admin_v6.sql. Aman dijalankan berulang kali.
-- Isi: fungsi yang memberi admin ringkasan aktivitas tiap user (latihan terakhir, jumlah latihan,
-- sudah latihan hari ini atau belum, dan jadwal Custom Plan hari ini).
-- Admin tidak diberi akses langsung ke tabel riwayat latihan; hanya ringkasan ini.
-- Semua perhitungan "hari" memakai zona waktu WIB (Asia/Jakarta).

create or replace function public.admin_user_activity()
returns table (
  uid uuid,
  last_at timestamptz,      -- waktu latihan terakhir, kosong jika belum pernah
  days_since int,           -- selisih hari dari latihan terakhir (0 = hari ini), kosong jika belum pernah
  count_7d int,             -- jumlah latihan dalam 7 hari terakhir (termasuk hari ini)
  trained_today boolean,    -- sudah mencatat latihan hari ini
  today_plan text           -- judul plan khusus yang dijadwalkan hari ini, kosong jika tidak ada
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_dow int := extract(isodow from (now() at time zone 'Asia/Jakarta'))::int;  -- 1 Senin ... 7 Minggu
begin
  if not public.is_admin() then raise exception 'Hanya admin'; end if;

  return query
  select
    p.id,
    (select max(l.completed_at) from public.workout_logs l where l.user_id = p.id),
    (select (v_today - (max(l.completed_at) at time zone 'Asia/Jakarta')::date)::int
       from public.workout_logs l where l.user_id = p.id),
    (select count(*)::int from public.workout_logs l
       where l.user_id = p.id
         and (l.completed_at at time zone 'Asia/Jakarta')::date >= v_today - 6),
    exists (select 1 from public.workout_logs l
              where l.user_id = p.id
                and (l.completed_at at time zone 'Asia/Jakarta')::date = v_today),
    (select string_agg(s.title, ', ' order by s.title)
       from public.trainer_schedules s
       where s.user_id = p.id and s.kind = 'weekly' and s.day_of_week = v_dow
         and (s.ends_on is null or s.ends_on >= v_today))
  from public.profiles p
  where p.role = 'user';
end;
$$;

revoke all on function public.admin_user_activity() from public, anon;
grant execute on function public.admin_user_activity() to authenticated;
