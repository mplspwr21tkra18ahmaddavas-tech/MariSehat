-- Jalankan di Supabase SQL Editor SETELAH admin_v2.sql. Aman dijalankan berulang kali.
-- Isi: jumlah set per gerakan, nama/durasi/catatan plan, masa berlaku program,
-- dan fungsi assign_plan yang dipakai halaman Custom Plan.

-- 1. Kolom baru pada jadwal: catatan untuk user, lama program (minggu), tanggal berakhir
alter table public.trainer_schedules
  add column if not exists notes text check (notes is null or char_length(notes) <= 500),
  add column if not exists program_weeks int check (program_weeks is null or program_weeks between 1 and 52),
  add column if not exists ends_on date;

-- 2. Jumlah set per gerakan (gerakan lama otomatis 1 set)
alter table public.schedule_exercises
  add column if not exists sets int not null default 1 check (sets between 1 and 10);

-- 3. User hanya melihat plan khusus miliknya selama program masih berlaku (zona WIB).
--    Admin tetap melihat semuanya lewat policy "Admin kelola jadwal".
drop policy if exists "User baca jadwal" on public.trainer_schedules;
create policy "User baca jadwal" on public.trainer_schedules
  for select to authenticated
  using (
    user_id is null
    or (
      user_id = auth.uid()
      and (ends_on is null or ends_on >= (now() at time zone 'Asia/Jakarta')::date)
    )
  );

-- 4. Tugaskan custom plan dalam satu transaksi.
--    p_items: [{"move_id": "...", "sets": 3, "duration_sec": 30, "rest_sec": 15}, ...]
--    Durasi, kalori, dan kategori dihitung di server. Plan lama user di hari yang
--    sama diganti.
create or replace function public.assign_plan(
  p_target uuid,
  p_name text,
  p_weeks int,
  p_days int[],
  p_notes text,
  p_items jsonb
) returns int language plpgsql security definer set search_path = public as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_days int[];
  v_cats text[];
  v_count int; v_matched int; v_bad int; v_total int; v_kcal int;
  v_ends date; v_sid uuid; d int; n int := 0;
begin
  if not public.is_admin() then raise exception 'Hanya admin'; end if;

  if not exists (select 1 from public.profiles where id = p_target and role = 'user') then
    raise exception 'User tidak ditemukan';
  end if;

  if v_name = '' then raise exception 'Nama plan wajib diisi'; end if;
  if char_length(v_name) > 80 then raise exception 'Nama plan maksimal 80 karakter'; end if;
  if p_weeks is null or p_weeks < 1 or p_weeks > 52 then
    raise exception 'Durasi program harus 1 sampai 52 minggu';
  end if;
  if v_notes is not null and char_length(v_notes) > 500 then
    raise exception 'Catatan maksimal 500 karakter';
  end if;

  v_days := array(select distinct x from unnest(p_days) as x where x is not null order by x);
  if coalesce(array_length(v_days, 1), 0) = 0 then raise exception 'Pilih minimal satu hari'; end if;
  if v_days[1] < 1 or v_days[array_length(v_days, 1)] > 7 then
    raise exception 'Hari harus antara 1 (Senin) dan 7 (Minggu)';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Pilih minimal satu gerakan';
  end if;
  if jsonb_array_length(p_items) > 30 then raise exception 'Maksimal 30 gerakan per plan'; end if;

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
           round(sum(it.sets * it.dur / 60.0 * l.kcal_per_min)),
           (select array_agg(distinct c order by c)
              from public.exercise_library l2
              cross join lateral unnest(l2.categories) as c
              where l2.id in (select move_id from it))
      into v_count, v_matched, v_bad, v_total, v_kcal, v_cats
    from it left join public.exercise_library l on l.id = it.move_id;
  exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'Data gerakan tidak valid';
  end;

  if v_bad > 0 then
    raise exception 'Set harus 1-10, durasi 5-600 detik, istirahat 0-300 detik';
  end if;
  if v_matched <> v_count then
    raise exception 'Ada gerakan yang tidak ditemukan di master gerakan';
  end if;

  v_cats := coalesce(v_cats, array['full body']);
  v_ends := (now() at time zone 'Asia/Jakarta')::date + p_weeks * 7 - 1;

  delete from public.trainer_schedules
  where user_id = p_target and day_of_week = any(v_days);

  foreach d in array v_days loop
    insert into public.trainer_schedules
      (user_id, day_of_week, title, categories, duration_min, calories_est, notes, program_weeks, ends_on)
    values
      (p_target, d, v_name, v_cats, greatest(1, ceil(v_total / 60.0))::int, v_kcal,
       v_notes, p_weeks, v_ends)
    returning id into v_sid;

    insert into public.schedule_exercises
      (schedule_id, position, name, duration_sec, rest_sec, sets, media_url, tips)
    select v_sid, x.ord, l.name,
           (x.e ->> 'duration_sec')::int, (x.e ->> 'rest_sec')::int, (x.e ->> 'sets')::int,
           l.media_url, l.tips
    from jsonb_array_elements(p_items) with ordinality as x(e, ord)
    join public.exercise_library l on l.id = (x.e ->> 'move_id')::uuid;

    n := n + 1;
  end loop;

  return n;
end;
$$;

revoke all on function public.assign_plan(uuid, text, int, int[], text, jsonb) from public, anon;
grant execute on function public.assign_plan(uuid, text, int, int[], text, jsonb) to authenticated;

-- Fungsi lama assign_custom_plan tidak dipakai lagi oleh aplikasi. Boleh dihapus kapan saja:
-- drop function if exists public.assign_custom_plan(uuid, int[], text[], uuid[]);
