-- Jalankan di Supabase SQL Editor SETELAH admin_v3.sql. Aman dijalankan berulang kali.
-- Isi: latihan tambahan (bisa dipilih semua user kapan saja), kolom tingkat dan gambar,
-- tempat penyimpanan gambar, fungsi simpan untuk admin, dan contoh data awal.

-- 1. Jadwal kini punya dua jenis: 'weekly' (jadwal mingguan) dan 'extra' (latihan tambahan).
--    Latihan tambahan tidak terikat hari dan tidak terikat user.
alter table public.trainer_schedules
  add column if not exists kind text not null default 'weekly' check (kind in ('weekly', 'extra')),
  add column if not exists level int check (level between 1 and 3),  -- 1 Pemula, 2 Menengah, 3 Lanjutan
  add column if not exists image_url text;

alter table public.trainer_schedules alter column day_of_week drop not null;
alter table public.trainer_schedules drop constraint if exists trainer_schedules_day_of_week_check;
alter table public.trainer_schedules drop constraint if exists trainer_schedules_kind_day_check;
alter table public.trainer_schedules add constraint trainer_schedules_kind_day_check check (
  (kind = 'weekly' and day_of_week between 1 and 7)
  or (kind = 'extra' and day_of_week is null and user_id is null)
);

alter table public.trainer_schedules drop constraint if exists trainer_schedules_image_url_check;
alter table public.trainer_schedules add constraint trainer_schedules_image_url_check
  check (image_url is null or (image_url ~ '^https://' and char_length(image_url) <= 500));

-- Policy baca yang sudah ada (user_id kosong = terlihat semua user) otomatis berlaku untuk
-- latihan tambahan. Admin mengelola lewat policy "Admin kelola jadwal".

-- 2. Tempat penyimpanan gambar (publik dibaca, hanya admin yang boleh mengunggah)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('workout-images', 'workout-images', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true, file_size_limit = 2097152,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "Admin unggah gambar latihan" on storage.objects;
create policy "Admin unggah gambar latihan" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'workout-images' and public.is_admin());

drop policy if exists "Admin ubah gambar latihan" on storage.objects;
create policy "Admin ubah gambar latihan" on storage.objects
  for update to authenticated
  using (bucket_id = 'workout-images' and public.is_admin())
  with check (bucket_id = 'workout-images' and public.is_admin());

drop policy if exists "Admin hapus gambar latihan" on storage.objects;
create policy "Admin hapus gambar latihan" on storage.objects
  for delete to authenticated
  using (bucket_id = 'workout-images' and public.is_admin());

-- 3. Simpan (buat atau ubah) latihan tambahan dalam satu transaksi.
--    p_id kosong = buat baru. Durasi dan kalori dihitung di server.
--    p_items: [{"move_id": "...", "sets": 3, "duration_sec": 30, "rest_sec": 15}, ...]
create or replace function public.save_extra_workout(
  p_id uuid,
  p_title text,
  p_categories text[],
  p_level int,
  p_image_url text,
  p_items jsonb
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_title text := btrim(coalesce(p_title, ''));
  v_img text := nullif(btrim(coalesce(p_image_url, '')), '');
  v_cats text[] := coalesce(p_categories, '{}');
  v_count int; v_matched int; v_bad int; v_total int; v_kcal int;
  v_id uuid;
begin
  if not public.is_admin() then raise exception 'Hanya admin'; end if;

  if v_title = '' then raise exception 'Nama latihan wajib diisi'; end if;
  if char_length(v_title) > 80 then raise exception 'Nama latihan maksimal 80 karakter'; end if;
  if p_level is null or p_level not between 1 and 3 then raise exception 'Tingkat harus 1 sampai 3'; end if;
  if coalesce(array_length(v_cats, 1), 0) = 0 then raise exception 'Pilih minimal satu fokus tubuh'; end if;
  if not (v_cats <@ array['dada', 'perut', 'lengan', 'kaki', 'bahu', 'full body']::text[]) then
    raise exception 'Fokus tubuh tidak dikenal';
  end if;
  if v_img is not null and (v_img !~ '^https://' or char_length(v_img) > 500) then
    raise exception 'Tautan gambar harus diawali https://';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Pilih minimal satu gerakan';
  end if;
  if jsonb_array_length(p_items) > 30 then raise exception 'Maksimal 30 gerakan'; end if;

  begin
    with it as (
      select (x.e ->> 'move_id')::uuid as move_id,
             (x.e ->> 'sets')::int as sets,
             (x.e ->> 'duration_sec')::int as dur,
             (x.e ->> 'rest_sec')::int as rest
      from jsonb_array_elements(p_items) as x(e)
    )
    select count(*),
           count(l.id),
           count(*) filter (where it.move_id is null
                              or it.sets is null or it.sets not between 1 and 10
                              or it.dur is null or it.dur not between 5 and 600
                              or it.rest is null or it.rest not between 0 and 300),
           sum(it.sets * (it.dur + it.rest)),
           round(sum(it.sets * it.dur / 60.0 * l.kcal_per_min))
      into v_count, v_matched, v_bad, v_total, v_kcal
    from it left join public.exercise_library l on l.id = it.move_id;
  exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'Data gerakan tidak valid';
  end;

  if v_bad > 0 then raise exception 'Set harus 1-10, durasi 5-600 detik, istirahat 0-300 detik'; end if;
  if v_matched <> v_count then raise exception 'Ada gerakan yang tidak ditemukan di master gerakan'; end if;

  if p_id is null then
    insert into public.trainer_schedules
      (kind, title, categories, level, image_url, duration_min, calories_est)
    values
      ('extra', v_title, v_cats, p_level, v_img, greatest(1, ceil(v_total / 60.0))::int, v_kcal)
    returning id into v_id;
  else
    update public.trainer_schedules
    set title = v_title, categories = v_cats, level = p_level, image_url = v_img,
        duration_min = greatest(1, ceil(v_total / 60.0))::int, calories_est = v_kcal
    where id = p_id and kind = 'extra'
    returning id into v_id;

    if v_id is null then raise exception 'Latihan tambahan tidak ditemukan'; end if;
    delete from public.schedule_exercises where schedule_id = v_id;
  end if;

  insert into public.schedule_exercises
    (schedule_id, position, name, duration_sec, rest_sec, sets, media_url, tips)
  select v_id, x.ord, l.name,
         (x.e ->> 'duration_sec')::int, (x.e ->> 'rest_sec')::int, (x.e ->> 'sets')::int,
         l.media_url, l.tips
  from jsonb_array_elements(p_items) with ordinality as x(e, ord)
  join public.exercise_library l on l.id = (x.e ->> 'move_id')::uuid;

  return v_id;
end;
$$;

revoke all on function public.save_extra_workout(uuid, text, text[], int, text, jsonb) from public, anon;
grant execute on function public.save_extra_workout(uuid, text, text[], int, text, jsonb) to authenticated;

-- 4. Contoh latihan tambahan (hanya diisi jika belum ada satu pun). Boleh diubah atau dihapus
--    dari halaman admin Latihan Tambahan. Memakai gerakan dari master gerakan.
do $$
begin
  if not exists (select 1 from public.trainer_schedules where kind = 'extra') then

    create temp table _x (
      title text, cats text[], lvl int, pos int, mv text, sets int, dur int, rest int
    ) on commit drop;

    insert into _x values
      ('Otot perut Pemula',   array['perut'], 1, 1, 'Crunch',            2, 30, 15),
      ('Otot perut Pemula',   array['perut'], 1, 2, 'Leg raise',         2, 20, 15),
      ('Otot perut Pemula',   array['perut'], 1, 3, 'Plank',             2, 30, 15),
      ('Otot perut Pemula',   array['perut'], 1, 4, 'Russian twist',     2, 20, 15),

      ('Otot perut Menengah', array['perut'], 2, 1, 'Crunch',            3, 40, 15),
      ('Otot perut Menengah', array['perut'], 2, 2, 'Bicycle crunch',    3, 40, 15),
      ('Otot perut Menengah', array['perut'], 2, 3, 'Leg raise',         3, 30, 15),
      ('Otot perut Menengah', array['perut'], 2, 4, 'Plank',             3, 40, 15),
      ('Otot perut Menengah', array['perut'], 2, 5, 'Mountain climber',  3, 30, 15),

      ('Otot perut Lanjutan', array['perut'], 3, 1, 'Bicycle crunch',    4, 45, 10),
      ('Otot perut Lanjutan', array['perut'], 3, 2, 'Mountain climber',  4, 40, 10),
      ('Otot perut Lanjutan', array['perut'], 3, 3, 'Leg raise',         4, 40, 10),
      ('Otot perut Lanjutan', array['perut'], 3, 4, 'Plank shoulder tap',3, 40, 10),
      ('Otot perut Lanjutan', array['perut'], 3, 5, 'Plank',             4, 60, 10),

      ('Dada dan lengan Pemula',   array['dada','lengan'], 1, 1, 'Push-up',            2, 20, 20),
      ('Dada dan lengan Pemula',   array['dada','lengan'], 1, 2, 'Triceps dip kursi',  2, 30, 20),
      ('Dada dan lengan Pemula',   array['dada','lengan'], 1, 3, 'Arm circles',        2, 30, 10),

      ('Dada dan lengan Menengah', array['dada','lengan'], 2, 1, 'Push-up',            3, 40, 15),
      ('Dada dan lengan Menengah', array['dada','lengan'], 2, 2, 'Diamond push-up',    3, 30, 15),
      ('Dada dan lengan Menengah', array['dada','lengan'], 2, 3, 'Triceps dip kursi',  3, 40, 15),
      ('Dada dan lengan Menengah', array['dada','lengan'], 2, 4, 'Plank shoulder tap', 3, 30, 15),

      ('Kaki Pemula',   array['kaki'], 1, 1, 'Squat',        2, 30, 15),
      ('Kaki Pemula',   array['kaki'], 1, 2, 'Glute bridge', 2, 30, 15),
      ('Kaki Pemula',   array['kaki'], 1, 3, 'Calf raise',   2, 30, 15),

      ('Kaki Menengah', array['kaki'], 2, 1, 'Squat',         3, 40, 15),
      ('Kaki Menengah', array['kaki'], 2, 2, 'Reverse lunge', 3, 40, 15),
      ('Kaki Menengah', array['kaki'], 2, 3, 'Glute bridge',  3, 40, 15),
      ('Kaki Menengah', array['kaki'], 2, 4, 'Calf raise',    3, 40, 15),
      ('Kaki Menengah', array['kaki'], 2, 5, 'Wall sit',      3, 30, 15),

      ('Full body pembakar kalori', array['full body'], 3, 1, 'Jumping jack',     4, 40, 10),
      ('Full body pembakar kalori', array['full body'], 3, 2, 'Squat',            4, 40, 10),
      ('Full body pembakar kalori', array['full body'], 3, 3, 'Push-up',          3, 30, 10),
      ('Full body pembakar kalori', array['full body'], 3, 4, 'Mountain climber', 4, 30, 10),
      ('Full body pembakar kalori', array['full body'], 3, 5, 'Lunge bergantian', 3, 40, 10),
      ('Full body pembakar kalori', array['full body'], 3, 6, 'Plank',            3, 40, 10);

    -- Hanya latihan yang semua gerakannya ada di master gerakan
    insert into public.trainer_schedules (kind, title, categories, level, duration_min, calories_est)
    select 'extra', x.title, x.cats, x.lvl,
           greatest(1, ceil(sum(x.sets * (x.dur + x.rest)) / 60.0))::int,
           round(sum(x.sets * x.dur / 60.0 * l.kcal_per_min))::int
    from _x x
    join public.exercise_library l on lower(l.name) = lower(x.mv)
    group by x.title, x.cats, x.lvl;

    insert into public.schedule_exercises (schedule_id, position, name, duration_sec, rest_sec, sets, media_url, tips)
    select s.id, x.pos, l.name, x.dur, x.rest, x.sets, l.media_url, l.tips
    from _x x
    join public.exercise_library l on lower(l.name) = lower(x.mv)
    join public.trainer_schedules s on s.kind = 'extra' and s.title = x.title;

  end if;
end $$;