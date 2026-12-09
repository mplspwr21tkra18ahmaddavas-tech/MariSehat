"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BODY_RANGES } from "@/lib/health";
import { createClient } from "@/lib/supabase/client";

type Key = keyof typeof BODY_RANGES;
type Last = { height_cm: number; weight_kg: number; chest_cm: number; waist_cm: number };

const FIELDS: { key: Key; label: string; unit: string; unitLabel: string; placeholder: string; col: keyof Last }[] = [
  { key: "height", label: "Tinggi badan", unit: "cm", unitLabel: "cm", placeholder: "Masukkan tinggi badan", col: "height_cm" },
  { key: "weight", label: "Berat badan", unit: "kg", unitLabel: "kg", placeholder: "Masukkan berat badan", col: "weight_kg" },
  { key: "chest", label: "Lingkar dada", unit: "cm", unitLabel: "cm", placeholder: "Masukkan lingkar dada", col: "chest_cm" },
  { key: "waist", label: "Lingkar perut", unit: "cm", unitLabel: "cm", placeholder: "Masukkan lingkar perut", col: "waist_cm" },
];

const fmt = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 1 });

export default function CatatKemajuan() {
  const router = useRouter();
  const [values, setValues] = useState<Record<Key, string>>({ height: "", weight: "", chest: "", waist: "" });
  const [last, setLast] = useState<Last | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        router.replace("/login");
        return;
      }
      setUserId(data.session.user.id);
      const res = await supabase
        .from("body_screenings")
        .select("height_cm,weight_kg,chest_cm,waist_cm")
        .order("created_at", { ascending: false })
        .limit(1);
      if (res.data && res.data[0]) setLast(res.data[0] as Last);
    })();
  }, [router]);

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
    if (!userId) return;

    setLoading(true);
    // Setiap simpan menjadi catatan baru, sehingga riwayat perkembangan tetap ada
    const { error: dbError } = await createClient().from("body_screenings").insert({
      user_id: userId,
      height_cm: parsed.height,
      weight_kg: parsed.weight,
      chest_cm: parsed.chest,
      waist_cm: parsed.waist,
    });

    if (dbError) {
      setError("Data belum tersimpan. Periksa koneksi lalu coba lagi.");
      setLoading(false);
      return;
    }
    router.replace("/kemajuan");
    router.refresh();
  }

  return (
    <main className="screen-wrap">
      <form className="meas" onSubmit={handleSubmit} noValidate>
        <div className="meas-head">
          <Link className="btn-outline" href="/kemajuan">Kembali</Link>
          <h1 className="meas-title">Kemajuan perlatihan</h1>
          <span aria-hidden="true" />
        </div>

        <div className="meas-grid">
          {FIELDS.map((f) => (
            <div className="meas-card" key={f.key}>
              <label htmlFor={f.key}>{f.label}</label>
              <div className="meas-row">
                <input
                  id={f.key}
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  placeholder={f.placeholder}
                  value={values[f.key]}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                />
                <span>{f.unitLabel}</span>
              </div>
              {last && (
                <p className="meas-last">Terakhir: {fmt(Number(last[f.col]))} {f.unit}</p>
              )}
            </div>
          ))}
        </div>

        {error && <p className="error" role="alert" style={{ marginTop: "1rem" }}>{error}</p>}

        <div className="meas-save">
          <button type="submit" className="submit" disabled={loading}>
            {loading ? "Menyimpan..." : "Simpan kemajuan"}
          </button>
        </div>
      </form>
    </main>
  );
}