-- Jalankan di Supabase SQL Editor SETELAH admin.sql. Aman dijalankan berulang kali.
-- Isi: kolom kalori per menit, validasi kategori, plan tidak menumpuk,
-- validasi di fungsi assign_custom_plan, sinkron email, dan perapihan policy.

-- 1. Master gerakan: kalori per menit (dipakai kolom "Kalori/menit")
alter table public.exercise_library
  add column if not exists kcal_per_min numeric(4,1) not null default 6
  check (kcal_per_min > 0 and kcal_per_min <= 30);

-- Nama gerakan unik tanpa membedakan huruf besar/kecil ("Plank" = "plank")
create unique index if not exists exercise_library_name_ci
  on public.exercise_library (lower(name));

-- 2. Kategori dan kalori awal untuk gerakan bawaan (hanya yang kategorinya masih kosong)
update public.exercise_library l
set categories = v.cats, kcal_per_min = v.kcal
from (values
  ('Jumping jack',        array['full body'],        9::numeric),
  ('Push-up',             array['dada','lengan'],    7),
  ('Diamond push-up',     array['dada','lengan'],    7),
  ('Triceps dip kursi',   array['lengan'],           5),
  ('Plank shoulder tap',  array['perut','lengan'],   6),
  ('Arm circles',         array['lengan'],           3),
  ('Crunch',              array['perut'],            6),
  ('Bicycle crunch',      array['perut'],            6),
  ('Leg raise',           array['perut'],            5),
  ('Plank',               array['perut'],            5),
  ('Mountain climber',    array['perut','full body'],10),
  ('Russian twist',       array['perut'],            6),
  ('Squat',               array['kaki'],             8),
  ('Lunge bergantian',    array['kaki'],             7),
  ('Reverse lunge',       array['kaki'],             7),
  ('Glute bridge',        array['kaki'],             4),
  ('Calf raise',          array['kaki'],             4),
  ('Wall sit',            array['kaki'],             5)
) as v(name, cats, kcal)
where lower(l.name) = lower(v.name) and l.categories = '{}';

-- Kategori hanya boleh salah satu dari enam pilihan yang dipakai aplikasi
alter table public.exercise_library
  drop constraint if exists exercise_library_categories_valid;

alter table public.exercise_library
  add constraint exercise_library_categories_valid
  check (categories <@ array['dada','perut','lengan','kaki','bahu','full body']::text[]);

-- 3. Satu custom plan per user per hari. Bersihkan duplikat lama (simpan yang terbaru).
delete from public.trainer_schedules a
using public.trainer_schedules b
where a.user_id is not null
  and a.user_id = b.user_id
  and a.day_of_week = b.day_of_week
  and (a.created_at, a.id) < (b.created_at, b.id);

create unique index if not exists trainer_schedules_user_day_uidx
  on public.trainer_schedules (user_id, day_of_week) where user_id is not null;

-- 4. Tugaskan plan: validasi lengkap, kalori dari kalori/menit tiap gerakan,
--    dan plan lama di hari yang sama diganti (tidak menumpuk).
create or replace function public.assign_custom_plan(
  target uuid, days int[], cats text[], move_ids uuid[]
) returns int language plpgsql security definer set search_path = public as $$
declare
  d int; sid uuid; total int; kcal int; n int := 0;
  udays int[]; ucats text[]; matched int;
begin
  if not public.is_admin() then raise exception 'Hanya admin'; end if;

  if not exists (select 1 from public.profiles where id = target and role = 'user') then
    raise exception 'User tidak ditemukan';
  end if;

  udays := array(select distinct x from unnest(days) as x where x is not null order by x);
  if coalesce(array_length(udays, 1), 0) = 0 then
    raise exception 'Pilih minimal satu hari';
  end if;
  if udays[1] < 1 or udays[array_length(udays, 1)] > 7 then
    raise exception 'Hari harus antara 1 (Senin) dan 7 (Minggu)';
  end if;

  ucats := coalesce(cats, '{}');
  if coalesce(array_length(ucats, 1), 0) = 0 then
    raise exception 'Pilih minimal satu kategori';
  end if;

  if coalesce(array_length(move_ids, 1), 0) = 0 then
    raise exception 'Pilih minimal satu gerakan';
  end if;

  -- Durasi dan kalori dihitung dari baris yang sama dengan yang akan disimpan
  select count(*),
         sum(l.default_duration_sec + l.default_rest_sec),
         round(sum(l.default_duration_sec / 60.0 * l.kcal_per_min))
    into matched, total, kcal
  from unnest(move_ids) as x(id)
  join public.exercise_library l on l.id = x.id;

  if matched <> array_length(move_ids, 1) then
    raise exception 'Ada gerakan yang tidak ditemukan di master gerakan';
  end if;

  delete from public.trainer_schedules
  where user_id = target and day_of_week = any(udays);

  foreach d in array udays loop
    insert into public.trainer_schedules (user_id, day_of_week, title, categories, duration_min, calories_est)
    values (target, d, 'Custom plan: ' || array_to_string(ucats, ' + '), ucats,
            greatest(1, ceil(total / 60.0))::int, kcal)
    returning id into sid;

    insert into public.schedule_exercises (schedule_id, position, name, duration_sec, rest_sec, media_url, tips)
    select sid, x.ord, l.name, l.default_duration_sec, l.default_rest_sec, l.media_url, l.tips
    from unnest(move_ids) with ordinality as x(id, ord)
    join public.exercise_library l on l.id = x.id;

    n := n + 1;
  end loop;

  return n;
end;
$$;

revoke all on function public.assign_custom_plan(uuid, int[], text[], uuid[]) from public, anon;
grant execute on function public.assign_custom_plan(uuid, int[], text[], uuid[]) to authenticated;

-- 5. Email di profiles ikut berubah jika user mengganti email
create or replace function public.sync_profile_email()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute procedure public.sync_profile_email();

-- 6. Seragamkan policy admin lama agar memakai is_admin()
drop policy if exists "Admin kelola jadwal" on public.trainer_schedules;
create policy "Admin kelola jadwal" on public.trainer_schedules
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admin kelola gerakan" on public.schedule_exercises;
create policy "Admin kelola gerakan" on public.schedule_exercises
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- 7. Isi ulang durasi detik untuk log lama yang masih 0
update public.workout_logs
set duration_sec = duration_min * 60
where duration_sec = 0 and duration_min > 0;

-- Catatan gambar/GIF gerakan: isi lewat halaman Master Gerakan (atau update
-- exercise_library), bukan schedule_exercises. Gerakan di jadwal adalah salinan
-- yang dibuat saat plan ditugaskan.