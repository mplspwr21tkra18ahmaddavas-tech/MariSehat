"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

const MIN_PASSWORD = 8;

export default function RegisterForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [needsConfirm, setNeedsConfirm] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const fullName = name.trim();
    if (fullName.length < 2) return setError("Nama lengkap wajib diisi.");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError("Format email belum benar.");
    if (password.length < MIN_PASSWORD) return setError(`Password minimal ${MIN_PASSWORD} karakter.`);
    if (password !== confirm) return setError("Konfirmasi password tidak sama.");

    setLoading(true);
    // full_name dibaca trigger handle_new_user untuk mengisi tabel profiles (peran selalu 'user')
    const { data, error: authError } = await createClient().auth.signUp({
      email: email.trim(),
      password,
      options: { data: { full_name: fullName } },
    });
    setLoading(false);

    if (authError) {
      setError(
        /already|registered/i.test(authError.message)
          ? "Email ini sudah terdaftar. Silakan masuk."
          : "Pendaftaran belum berhasil. Periksa data lalu coba lagi."
      );
      return;
    }

    // Jika konfirmasi email aktif di Supabase, sesi baru ada setelah email dikonfirmasi
    if (!data.session) {
      setNeedsConfirm(true);
      return;
    }
    router.replace("/screening");
    router.refresh();
  }

  if (needsConfirm) {
    return (
      <div className="form">
        <h2 className="form-title">Periksa email Anda</h2>
        <p className="notice ok" role="status">
          Kami mengirim tautan konfirmasi ke {email.trim()}. Buka tautan itu, lalu masuk.
        </p>
        <p className="aside">
          <Link href="/login">Ke halaman masuk</Link>
        </p>
      </div>
    );
  }

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      <h2 className="form-title">Buat Akun</h2>
      <p className="form-sub">Daftar untuk mulai berlatih di rumah</p>

      <div className="field">
        <label htmlFor="name">Nama lengkap</label>
        <input id="name" autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="email">Email</label>
        <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="password">Password (minimal {MIN_PASSWORD} karakter)</label>
        <input id="password" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="confirm">Ulangi password</label>
        <input id="confirm" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </div>

      <p className="hint">
        Dengan mendaftar, Anda setuju admin MariSehat dapat mengirim email pengingat latihan ke alamat ini.
      </p>

      {error && <p className="error" role="alert">{error}</p>}

      <button type="submit" className="submit" disabled={loading}>
        {loading ? "Memproses..." : "Daftar"}
      </button>

      <p className="aside">
        Sudah punya akun? <Link href="/login">Masuk</Link>
      </p>
    </form>
  );
}
