"use client";

import { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

// Unggah gambar, GIF, atau video gerakan ke Supabase Storage (bucket "exercise-media",
// dibuat oleh admin_v5.sql). Hasilnya berupa tautan publik lewat onChange.
const BUCKET = "exercise-media";
const MB = 1024 * 1024;
const TYPES: Record<string, { ext: string; max: number }> = {
  "image/jpeg": { ext: "jpg", max: 5 * MB },
  "image/png": { ext: "png", max: 5 * MB },
  "image/webp": { ext: "webp", max: 5 * MB },
  "image/gif": { ext: "gif", max: 10 * MB },
  "video/mp4": { ext: "mp4", max: 25 * MB },
  "video/webm": { ext: "webm", max: 25 * MB },
};

// Klip contoh gerakan sebaiknya pendek (4 sampai 10 detik) karena diputar berulang.
const IDEAL_VIDEO_SEC = 15; // di atas ini hanya diberi peringatan
const MAX_VIDEO_SEC = 30; // di atas ini ditolak

// Membaca durasi video di browser sebelum diunggah. Gagal jika browser tidak bisa
// memutar videonya (misalnya video HEVC dari iPhone), yang berarti user juga tidak bisa.
function readVideoDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    const done = () => URL.revokeObjectURL(url);
    v.preload = "metadata";
    v.onloadedmetadata = () => {
      done();
      resolve(v.duration);
    };
    v.onerror = () => {
      done();
      reject(new Error("tidak terbaca"));
    };
    v.src = url;
  });
}

// Aturan yang sama dipakai layar latihan untuk memilih <video> atau <img>
export const isVideoUrl = (url: string) => /\.(mp4|webm)(\?.*)?$/i.test(url);

type Props = {
  label: string;
  value: string; // tautan media saat ini, kosong jika belum ada
  onChange: (url: string) => void;
  folder?: string;
};

export default function MediaUpload({ label, value, onChange, folder = "gerakan" }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setNote(null);

    const rule = TYPES[file.type];
    if (!rule) return setError("Format harus JPG, PNG, WebP, GIF, MP4, atau WebM.");
    if (file.size > rule.max) {
      return setError(`Ukuran file maksimal ${rule.max / MB} MB untuk jenis ini. Kecilkan dulu file-nya.`);
    }

    let seconds = NaN;
    if (file.type.startsWith("video/")) {
      try {
        seconds = await readVideoDuration(file);
      } catch {
        return setError("Video tidak bisa dibaca browser. Gunakan MP4 (H.264) atau WebM. Video dari iPhone sering perlu dikonversi dulu.");
      }
      if (Number.isFinite(seconds) && seconds > MAX_VIDEO_SEC) {
        return setError(`Video berdurasi ${Math.round(seconds)} detik, terlalu panjang. Maksimal ${MAX_VIDEO_SEC} detik, disarankan 4 sampai 10 detik. Potong dulu videonya.`);
      }
    }

    setBusy(true);
    const sb = createClient();
    const path = `${folder}/${crypto.randomUUID()}.${rule.ext}`;
    const { error: upErr } = await sb.storage.from(BUCKET).upload(path, file, {
      contentType: file.type,
      cacheControl: "31536000",
    });
    setBusy(false);
    if (upErr) {
      setError("File belum terunggah. Pastikan admin_v5.sql sudah dijalankan dan koneksi stabil, lalu coba lagi.");
      return;
    }
    onChange(sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl);
    if (Number.isFinite(seconds) && seconds > IDEAL_VIDEO_SEC) {
      setNote(`Video berdurasi ${Math.round(seconds)} detik. Sudah terunggah, tetapi klip 4 sampai 10 detik lebih cepat dimuat dan terlihat lebih rapi saat diulang.`);
    }
  }

  return (
    <div className="iu">
      <span className="iu-label">{label}</span>
      <div className="iu-row">
        <div className="iu-preview">
          {!value ? (
            <span>Belum ada media</span>
          ) : isVideoUrl(value) ? (
            <video key={value} src={value} autoPlay loop muted playsInline aria-label="Pratinjau video gerakan" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt="Pratinjau gambar gerakan" />
          )}
        </div>
        <div className="iu-actions">
          <input ref={inputRef} type="file" className="sr-only" tabIndex={-1}
            accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" onChange={handleFile} />
          <button type="button" className="ghost iu-btn" disabled={busy} onClick={() => inputRef.current?.click()}>
            {busy ? "Mengunggah, mohon tunggu..." : value ? "Ganti file" : "Pilih file"}
          </button>
          {value && !busy && (
            <button type="button" className="ghost iu-btn" onClick={() => onChange("")}>Hapus media</button>
          )}
          <p className="adm-hint">
            Gambar maks 5 MB, GIF maks 10 MB, video MP4 atau WebM maks 25 MB. Video maks 30 detik (disarankan 4 sampai 10 detik), diputar berulang tanpa suara.
          </p>
        </div>
      </div>
      {note && <p className="adm-hint" role="status">{note}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
