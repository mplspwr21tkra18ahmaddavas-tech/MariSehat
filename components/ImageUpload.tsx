"use client";

import { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

// Mengunggah gambar ke Supabase Storage (bucket "workout-images", dibuat oleh admin_v4.sql)
// lalu mengembalikan tautan publiknya lewat onChange. Hanya admin yang diizinkan mengunggah.
const BUCKET = "workout-images";
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX_BYTES = 2 * 1024 * 1024; // sama dengan batas bucket (2 MB)

type Props = {
  label: string;
  value: string; // tautan gambar saat ini, kosong jika belum ada
  onChange: (url: string) => void;
  folder?: string; // subfolder di dalam bucket
};

export default function ImageUpload({ label, value, onChange, folder = "extra" }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // agar file yang sama bisa dipilih lagi
    if (!file) return;
    setError(null);

    const ext = EXT[file.type];
    if (!ext) return setError("Format harus JPG, PNG, atau WebP.");
    if (file.size > MAX_BYTES) return setError("Ukuran gambar maksimal 2 MB.");

    setBusy(true);
    const sb = createClient();
    const path = `${folder}/${crypto.randomUUID()}.${ext}`;
    const { error: upErr } = await sb.storage.from(BUCKET).upload(path, file, {
      contentType: file.type,
      cacheControl: "31536000",
    });
    setBusy(false);
    if (upErr) {
      setError("Gambar belum terunggah. Pastikan admin_v4.sql sudah dijalankan, lalu coba lagi.");
      return;
    }
    onChange(sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl);
  }

  return (
    <div className="iu">
      <span className="iu-label">{label}</span>
      <div className="iu-row">
        <div className="iu-preview">
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt="Pratinjau gambar" />
          ) : (
            <span>Belum ada gambar</span>
          )}
        </div>
        <div className="iu-actions">
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            id={`iu-${folder}`}
            onChange={handleFile}
          />
          <button type="button" className="ghost iu-btn" disabled={busy} onClick={() => inputRef.current?.click()}>
            {busy ? "Mengunggah..." : value ? "Ganti gambar" : "Pilih gambar"}
          </button>
          {value && !busy && (
            <button type="button" className="ghost iu-btn" onClick={() => onChange("")}>
              Hapus gambar
            </button>
          )}
          <p className="adm-hint">JPG, PNG, atau WebP, maksimal 2 MB. Disarankan rasio persegi.</p>
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
