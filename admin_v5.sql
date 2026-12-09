-- Jalankan di Supabase SQL Editor SETELAH admin_v4.sql. Aman dijalankan berulang kali.
-- Isi: tempat penyimpanan gambar/GIF/video gerakan, dan sinkron otomatis media gerakan
-- ke semua jadwal yang sudah ada.

-- 1. Bucket media gerakan (publik dibaca, hanya admin yang boleh mengunggah). Maks 25 MB per file.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'exercise-media', 'exercise-media', true, 26214400,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm']
)
on conflict (id) do update
  set public = true, file_size_limit = 26214400,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'];

drop policy if exists "Admin unggah media gerakan" on storage.objects;
create policy "Admin unggah media gerakan" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'exercise-media' and public.is_admin());

drop policy if exists "Admin ubah media gerakan" on storage.objects;
create policy "Admin ubah media gerakan" on storage.objects
  for update to authenticated
  using (bucket_id = 'exercise-media' and public.is_admin())
  with check (bucket_id = 'exercise-media' and public.is_admin());

drop policy if exists "Admin hapus media gerakan" on storage.objects;
create policy "Admin hapus media gerakan" on storage.objects
  for delete to authenticated
  using (bucket_id = 'exercise-media' and public.is_admin());

-- 2. Gerakan di jadwal adalah salinan dari master gerakan. Agar gambar/video baru langsung
--    tampil di jadwal mingguan, custom plan, dan latihan tambahan yang sudah ada, perubahan
--    media dan tips di master ikut disalin otomatis (dicocokkan lewat nama gerakan).
--    Durasi, istirahat, dan set tidak ikut berubah.
create or replace function public.sync_exercise_media()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.schedule_exercises
  set media_url = new.media_url, tips = new.tips
  where lower(name) = lower(old.name);
  return new;
end;
$$;

drop trigger if exists on_exercise_media_changed on public.exercise_library;
create trigger on_exercise_media_changed
  after update of media_url, tips on public.exercise_library
  for each row
  when (old.media_url is distinct from new.media_url or old.tips is distinct from new.tips)
  execute procedure public.sync_exercise_media();

-- 3. Satu kali: samakan jadwal yang ada dengan media master yang sudah terisi
update public.schedule_exercises s
set media_url = l.media_url
from public.exercise_library l
where lower(l.name) = lower(s.name)
  and l.media_url is not null
  and s.media_url is distinct from l.media_url;
