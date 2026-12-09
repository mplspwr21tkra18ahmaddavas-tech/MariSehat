"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const supabase = createClient();

    const { data, error: authError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (authError || !data.user) {
      setError("Email atau password salah. Periksa lalu coba lagi.");
      setLoading(false);
      return;
    }

    // Peran (user/admin) dibaca otomatis dari tabel profiles
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", data.user.id)
      .single();

    if (profile?.role === "admin") {
      router.replace("/admin");
      router.refresh();
      return;
    }

    // Pengguna yang belum pernah mengisi screening diarahkan ke formulir
    const { count } = await supabase
      .from("body_screenings")
      .select("id", { count: "exact", head: true })
      .eq("user_id", data.user.id);

    router.replace(count && count > 0 ? "/dashboard" : "/screening");
    router.refresh();
  }

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      <h2 className="form-title">Masuk ke Akun</h2>
      <p className="form-sub">Silakan login untuk melanjutkan latihan Anda</p>

      <div className="field">
        <label htmlFor="email">Email</label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>

      <div className="field">
        <label htmlFor="password">Password</label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <button type="submit" className="submit" disabled={loading}>
        {loading ? "Memproses..." : "Masuk"}
      </button>

      <p className="aside">
        Belum punya akun? <Link href="/register">Daftar sekarang</Link>
      </p>
      <p className="hint">Peran akun (user/admin) dikenali otomatis oleh sistem</p>
    </form>
  );
}