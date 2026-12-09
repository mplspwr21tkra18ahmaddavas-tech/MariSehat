"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BODY_RANGES, bmiCategory } from "@/lib/health";
import { createClient } from "@/lib/supabase/client";

type Key = keyof typeof BODY_RANGES;

export default function ScreeningForm() {
  const router = useRouter();
  const [values, setValues] = useState<Record<Key, string>>({
    height: "",
    weight: "",
    chest: "",
    waist: "",
  });
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Hanya pengguna yang sudah login yang boleh membuka halaman ini
  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => {
        if (!data.user) router.replace("/login");
      });
  }, [router]);

  const set = (key: Key) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setValues((v) => ({ ...v, [key]: e.target.value }));

  const h = parseFloat(values.height);
  const w = parseFloat(values.weight);
  const bmi = h > 0 && w > 0 ? w / Math.pow(h / 100, 2) : null;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const parsed = {} as Record<Key, number>;
    for (const key of Object.keys(BODY_RANGES) as Key[]) {
      const n = parseFloat(values[key].replace(",", "."));
      const { min, max, label } = BODY_RANGES[key];
      if (Number.isNaN(n)) {
        setError(`${label} wajib diisi.`);
        return;
      }
      if (n < min || n > max) {
        setError(`${label} harus antara ${min} dan ${max}.`);
        return;
      }
      parsed[key] = n;
    }

    setLoading(true);
    const supabase = createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      router.replace("/login");
      return;
    }

    const { error: dbError } = await supabase.from("body_screenings").insert({
      user_id: auth.user.id,
      height_cm: parsed.height,
      weight_kg: parsed.weight,
      chest_cm: parsed.chest,
      waist_cm: parsed.waist,
      notes: notes.trim() || null,
    });

    if (dbError) {
      setError("Data belum tersimpan. Periksa koneksi lalu coba lagi.");
      setLoading(false);
      return;
    }

    router.replace("/dashboard");
    router.refresh();
  }

  return (
    <form className="card" onSubmit={handleSubmit} noValidate>
      <h1 className="card-title">Formulir Screening Fisik Awal</h1>
      <p className="form-sub">Lengkapi data berikut sebelum mulai latihan</p>

      <div className="grid2">
        <div className="field">
          <label htmlFor="height">Tinggi badan (cm)</label>
          <input id="height" type="number" inputMode="decimal" step="0.1"
            value={values.height} onChange={set("height")} />
        </div>
        <div className="field">
          <label htmlFor="weight">Berat badan (kg)</label>
          <input id="weight" type="number" inputMode="decimal" step="0.1"
            value={values.weight} onChange={set("weight")} />
        </div>
        <div className="field">
          <label htmlFor="chest">Lingkar dada (cm)</label>
          <input id="chest" type="number" inputMode="decimal" step="0.1"
            value={values.chest} onChange={set("chest")} />
        </div>
        <div className="field">
          <label htmlFor="waist">Lingkar perut (cm)</label>
          <input id="waist" type="number" inputMode="decimal" step="0.1"
            value={values.waist} onChange={set("waist")} />
        </div>
      </div>

      {bmi !== null && (
        <p className="bmi" aria-live="polite">
          Perkiraan BMI: <strong>{bmi.toFixed(1)}</strong> ({bmiCategory(bmi)})
        </p>
      )}

      <div className="field">
        <label htmlFor="notes">Cedera atau keluhan kesehatan (opsional)</label>
        <textarea id="notes" rows={3} value={notes}
          placeholder="Contoh: nyeri lutut kanan, asma, tekanan darah tinggi"
          onChange={(e) => setNotes(e.target.value)} />
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="actions">
        <button type="submit" className="submit" disabled={loading}>
          {loading ? "Menyimpan..." : "Simpan & Lanjutkan"}
        </button>
        <button type="button" className="ghost" disabled={loading}
          onClick={() => router.push("/dashboard")}>
          Nanti
        </button>
      </div>

      <p className="hint">Sebaiknya diisi saat pertama kali masuk agar BMI dan jadwal bisa disesuaikan. Anda bisa melengkapinya nanti.</p>
      <p className="hint">
        Jika ada keluhan sakit dada, pusing berat, atau cedera, konsultasikan
        dulu dengan dokter sebelum berlatih.
      </p>
      <p className="hint">
        Data fisik dan keluhan Anda hanya dilihat oleh Anda dan admin MariSehat, dan dipakai untuk menyusun jadwal latihan.
      </p>
    </form>
  );
}