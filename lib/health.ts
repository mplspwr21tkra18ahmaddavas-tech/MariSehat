export function bmi(weightKg: number, heightCm: number) {
  return weightKg / Math.pow(heightCm / 100, 2);
}

// Acuan Kemenkes RI (Asia-Pasifik): normal 18,5 sampai 25, di atas normal sampai 27,
// obesitas di atas 27. Bukan diagnosis medis.
export const BMI_LOW = 18.5;
export const BMI_HIGH = 27;

export function bmiCategory(value: number) {
  if (value < BMI_LOW) return "Di bawah normal";
  if (value < 25) return "Normal";
  if (value <= BMI_HIGH) return "Di atas normal";
  return "Obesitas";
}

export const isBmiRisky = (value: number) => value < BMI_LOW || value > BMI_HIGH;

// Rentang wajar ukuran tubuh (menangkap salah ketik, mis. 1700 bukan 170)
export const BODY_RANGES = {
  height: { min: 100, max: 250, label: "Tinggi badan" },
  weight: { min: 20, max: 300, label: "Berat badan" },
  chest: { min: 50, max: 200, label: "Lingkar dada" },
  waist: { min: 40, max: 200, label: "Lingkar perut" },
} as const;

// Kategori latihan: harus sama dengan check constraint di database (admin_v2.sql)
export const CATEGORIES = ["dada", "perut", "lengan", "kaki", "bahu", "full body"] as const;

export const categoryLabel = (c: string) =>
  c.split(" ").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

// Kalori dari durasi gerakan (detik) dan kalori per menit
export const kcalFor = (durationSec: number, kcalPerMin: number) => (durationSec / 60) * kcalPerMin;

// Sesi baru dicatat selesai jika minimal 80% waktu gerakan benar-benar dikerjakan
export const MIN_DONE_RATIO = 0.8;

// Jam digital: 125 detik -> "2:05"
export function fmtClock(totalSec: number) {
  const s = Math.max(0, Math.floor(totalSec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// Durasi ringkas: di bawah 1 menit ditampilkan dalam detik
export function splitDuration(totalSec: number) {
  if (totalSec < 60) return { value: String(Math.round(totalSec)), unit: "detik" };
  return { value: Math.round(totalSec / 60).toLocaleString("id-ID"), unit: "menit" };
}

// Tingkat kesulitan latihan tambahan (kolom trainer_schedules.level)
export const LEVELS = [
  { value: 1, label: "Pemula" },
  { value: 2, label: "Menengah" },
  { value: 3, label: "Lanjutan" },
] as const;

export const levelLabel = (v: number | null) => LEVELS.find((l) => l.value === v)?.label ?? "Umum";
