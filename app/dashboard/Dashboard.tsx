"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import LevelBolts from "@/components/LevelBolts";
import { LEVELS, bmi, bmiCategory, categoryLabel, levelLabel } from "@/lib/health";
import { createClient } from "@/lib/supabase/client";

type Shot = { height_cm: number; weight_kg: number; waist_cm: number };
type Plan = {
  id: string;
  day_of_week: number;
  title: string;
  categories: string[];
  duration_min: number;
  calories_est: number;
  user_id: string | null; // terisi = plan khusus untuk user ini
  notes: string | null;
  ends_on: string | null; // batas akhir program (plan khusus)
};
// Latihan tambahan: pilihan ekstra untuk semua user, tidak terikat hari
type Extra = {
  id: string;
  title: string;
  categories: string[];
  level: number | null;
  duration_min: number;
  calories_est: number;
  image_url: string | null;
  schedule_exercises: { count: number }[] | null;
};
type Log = { schedule_id: string | null; calories: number; completed_at: string };

const DAYS = ["", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];

const CATEGORIES = [
  { key: "semua", label: "Semua" },
  { key: "dada", label: "Dada" },
  { key: "perut", label: "Perut" },
  { key: "lengan", label: "Lengan" },
  { key: "kaki", label: "Kaki" },
  { key: "bahu", label: "Bahu" },
  { key: "full body", label: "Full body" },
];

const fmt = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 1 });

export default function Dashboard() {
  const router = useRouter();
  const [shots, setShots] = useState<Shot[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [logs, setLogs] = useState<Log[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [extras, setExtras] = useState<Extra[]>([]);
  const [focus, setFocus] = useState("semua");
  const [lvl, setLvl] = useState(0); // 0 = semua tingkat

  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) {
        router.replace("/login");
        return;
      }

      // Row Level Security memastikan hanya data milik pengguna yang terbaca
      const [s, l, p, x] = await Promise.all([
        supabase
          .from("body_screenings")
          .select("height_cm,weight_kg,waist_cm")
          .order("created_at", { ascending: false })
          .limit(2),
        supabase.from("workout_logs").select("schedule_id,calories,completed_at"),
        supabase
          .from("trainer_schedules")
          .select("id,day_of_week,title,categories,duration_min,calories_est,user_id,notes,ends_on")
          .eq("kind", "weekly")
          .not("user_id", "is", null) // hanya plan khusus untuk user ini
          .order("day_of_week"),
        supabase
          .from("trainer_schedules")
          .select("id,title,categories,level,duration_min,calories_est,image_url,schedule_exercises(count)")
          .eq("kind", "extra")
          .order("level")
          .order("title"),
      ]);

      if (s.error || l.error || p.error || x.error) {
        setError(
          "Data belum bisa dimuat. Pastikan semua file SQL sudah dijalankan di Supabase."
        );
      }
      setShots((s.data ?? []) as Shot[]);
      setLogs((l.data ?? []) as Log[]);
      setPlans((p.data ?? []) as Plan[]);
      setExtras((x.data ?? []) as unknown as Extra[]);
      setLoaded(true);
    })();
  }, [router]);

  if (!loaded) {
    return (
      <AppShell active="latihan">
        <p className="muted">Memuat data...</p>
      </AppShell>
    );
  }

  // Penanda waktu (dihitung di browser, mengikuti zona waktu pengguna)
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekStart = new Date(startOfToday);
  weekStart.setDate(startOfToday.getDate() - ((now.getDay() + 6) % 7));
  const todayDow = now.getDay() === 0 ? 7 : now.getDay();

  const doneToday = logs.some((l) => new Date(l.completed_at) >= startOfToday);
  const weekLogs = logs.filter((l) => new Date(l.completed_at) >= weekStart);
  const doneThisWeek = new Set(weekLogs.map((l) => l.schedule_id));
  const totalCalories = logs.reduce((sum, l) => sum + l.calories, 0);
  const weekCalories = weekLogs.reduce((sum, l) => sum + l.calories, 0);

  // Konsistensi: hari latihan unik (zona waktu browser), streak, dan target mingguan
  const dayNo = (d: Date) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
  const doneDays = new Set(logs.map((l) => dayNo(new Date(l.completed_at))));
  const todayNo = dayNo(startOfToday);
  // Streak tetap hidup jika kemarin latihan dan hari ini belum; putus jika kemarin juga kosong
  let streak = 0;
  for (let d = doneDays.has(todayNo) ? todayNo : todayNo - 1; doneDays.has(d); d--) streak++;
  let bestStreak = 0;
  let run = 0;
  let prev = -2;
  for (const d of [...doneDays].sort((a, b) => a - b)) {
    run = d === prev + 1 ? run + 1 : 1;
    bestStreak = Math.max(bestStreak, run);
    prev = d;
  }
  // Target: sebanyak jadwal khusus dari trainer; tanpa jadwal, 3 hari per minggu
  const weekTarget = Math.min(7, plans.length > 0 ? plans.length : 3);
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    return { label: DAYS[i + 1].slice(0, 3), done: doneDays.has(dayNo(d)), today: i + 1 === todayDow };
  });
  const weekDone = weekDays.filter((d) => d.done).length;
  const weekPct = Math.min(1, weekDone / weekTarget);
  const RING = 2 * Math.PI * 28;

  let streakNote = "Latihan hari ini untuk memulai streak";
  if (streak > 0) streakNote = doneToday ? "Streak aman, sampai jumpa besok" : "Latihan hari ini agar streak tidak putus";

  const latest = shots[0];
  const previous = shots[1];
  const bmiValue = latest ? bmi(Number(latest.weight_kg), Number(latest.height_cm)) : null;
  const waistDiff =
    latest && previous ? Number(latest.waist_cm) - Number(previous.waist_cm) : null;

  let waistNote = "Belum ada pembanding";
  if (waistDiff !== null) {
    if (Math.abs(waistDiff) < 0.05) waistNote = "Sama seperti sebelumnya";
    else if (waistDiff < 0) waistNote = `Turun ${fmt(Math.abs(waistDiff))} cm dari sebelumnya`;
    else waistNote = `Naik ${fmt(waistDiff)} cm dari sebelumnya`;
  }


  const visibleExtras = extras.filter(
    (x) => (focus === "semua" || x.categories.includes(focus)) && (lvl === 0 || x.level === lvl)
  );

  const renderExtra = (x: Extra) => (
    <li key={x.id} className="xw-card">
      <Link className="xw-link" href={`/latihan/${x.id}`}>
        <span className="xw-thumb">
          {x.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={x.image_url} alt="" loading="lazy" />
          ) : (
            <svg width="34" height="38" viewBox="0 0 14 16" aria-hidden="true">
              <path d="M8 0 1 9h5l-1 7 8-10H8z" fill="#fff" />
            </svg>
          )}
        </span>
        <span className="xw-body">
          <span className="xw-name">{x.title}</span>
          <span className="xw-meta">
            {x.duration_min} menit • {x.schedule_exercises?.[0]?.count ?? 0} latihan
          </span>
          <span className="xw-level">
            <LevelBolts level={x.level} />
            <span>{levelLabel(x.level)}</span>
            <span className="xw-focus">{x.categories.map(categoryLabel).join(", ")}</span>
          </span>
        </span>
      </Link>
    </li>
  );


  // Latihan hanya tercatat dari sesi timer yang diselesaikan, jadi di sini hanya tampil statusnya
  const renderPlan = (p: Plan) => {
    const done = doneThisWeek.has(p.id);
    const isToday = p.day_of_week === todayDow;
    return (
      <li key={p.id} className={`plan${isToday ? " today" : ""}`}>
        <div className="plan-top">
          <span className="day">
            {DAYS[p.day_of_week]}
            {isToday && " (hari ini)"}
          </span>
          {p.user_id && <span className="plan-tag">Khusus untuk Anda</span>}
        </div>
        <h3 className="plan-title">{p.title}</h3>
        <p className="plan-meta">
          {p.duration_min} menit, sekitar {p.calories_est} kkal
        </p>
        {done && <p className="plan-done">Selesai minggu ini</p>}
        {p.ends_on && (
          <p className="plan-state">
            Program sampai{" "}
            {new Date(`${p.ends_on}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "long" })}
          </p>
        )}
        {p.notes && <p className="plan-state">Catatan trainer: {p.notes}</p>}
        <Link className="start" href={`/latihan/${p.id}`}>
          {done ? "Ulangi latihan" : "Mulai latihan"}
        </Link>
      </li>
    );
  };

  return (
    <AppShell active="latihan">
      <div className="topbar">
        <h1 className="page-title">Latihan</h1>
        <p className={`notice ${doneToday ? "ok" : "warn"}`} role="status">
          {doneToday
            ? "Latihan hari ini sudah tercatat. Kerja bagus."
            : "Peringatan: Anda belum latihan hari ini"}
        </p>
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      <section className="stats" aria-label="Ringkasan">
        <article className="stat">
          <h2>BMI</h2>
          {bmiValue !== null ? (
            <>
              <p className="stat-value">
                {bmiValue.toLocaleString("id-ID", {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                })}
              </p>
              <p className="stat-note">{bmiCategory(bmiValue)}</p>
            </>
          ) : (
            <>
              <p className="stat-value">-</p>
              <p className="stat-note">
                <Link href="/screening">Isi screening fisik</Link>
              </p>
            </>
          )}
        </article>

        <article className="stat">
          <h2>Lingkar perut</h2>
          <p className="stat-value">
            {latest ? fmt(Number(latest.waist_cm)) : "-"}
            {latest && <small> cm</small>}
          </p>
          <p className="stat-note">{latest ? waistNote : "Belum ada data"}</p>
        </article>

        <article className="stat">
          <h2>Total latihan</h2>
          <p className="stat-value">
            {logs.length}
            <small> sesi</small>
          </p>
          <p className="stat-note">Minggu ini: {weekLogs.length} sesi</p>
        </article>

        <article className="stat">
          <h2>Kalori terbakar</h2>
          <p className="stat-value">
            {fmt(totalCalories)}
            <small> kkal</small>
          </p>
          <p className="stat-note">Minggu ini: {fmt(weekCalories)} kkal</p>
        </article>
      </section>

      <section className="habit" aria-label="Konsistensi latihan">
        <article className="habit-card streak">
          <p className="habit-flame" aria-hidden="true">🔥</p>
          <div>
            <h2 className="habit-title">Streak latihan</h2>
            <p className="habit-big">
              {streak}
              <small> hari beruntun</small>
            </p>
            <p className="habit-note">{streakNote}</p>
            <p className="habit-note">Rekor terbaik: {bestStreak} hari</p>
          </div>
        </article>

        <article className="habit-card weekly">
          <svg className="ring" width="76" height="76" viewBox="0 0 76 76" aria-hidden="true">
            <circle cx="38" cy="38" r="28" className="ring-bg" />
            <circle
              cx="38"
              cy="38"
              r="28"
              className="ring-fg"
              strokeDasharray={RING}
              strokeDashoffset={RING * (1 - weekPct)}
              transform="rotate(-90 38 38)"
            />
          </svg>
          <div>
            <h2 className="habit-title">Target minggu ini</h2>
            <p className="habit-big">
              {weekDone}
              <small> dari {weekTarget} hari</small>
            </p>
            <p className="habit-note">
              {weekDone >= weekTarget ? "Target tercapai. Hebat! 🎉" : `Tinggal ${weekTarget - weekDone} hari lagi`}
            </p>
            <ul className="week-dots" aria-label="Hari latihan minggu ini">
              {weekDays.map((d) => (
                <li key={d.label} className={`${d.done ? "done " : ""}${d.today ? "today" : ""}`}>
                  <span className="dot-mark" aria-hidden="true">{d.done ? "✓" : ""}</span>
                  <span>{d.label}</span>
                  <span className="sr-only">{d.done ? ", sudah latihan" : ", belum latihan"}</span>
                </li>
              ))}
            </ul>
          </div>
        </article>
      </section>

      <h2 className="section-title">Jadwal khusus untuk Anda</h2>
      {plans.length === 0 ? (
        <p className="muted">
          Belum ada jadwal khusus dari trainer untuk Anda. Pilih latihan tambahan di bawah untuk mulai berlatih.
        </p>
      ) : (
        <ul className="plans">{plans.map(renderPlan)}</ul>
      )}

      <section className="xw" aria-labelledby="xw-title">
        <h2 id="xw-title" className="section-title">Latihan tambahan</h2>
        <p className="xw-sub">
          Pilihan latihan ekstra yang bisa Anda lakukan kapan saja, di luar jadwal dari trainer.
        </p>

        <div className="xw-filters">
          <div className="chips" role="group" aria-label="Fokus tubuh">
            {CATEGORIES.map((c) => (
              <button key={c.key} type="button" className="chip" aria-pressed={focus === c.key}
                onClick={() => setFocus(c.key)}>
                {c.label}
              </button>
            ))}
          </div>
          <div className="chips" role="group" aria-label="Tingkat kesulitan">
            <button type="button" className="chip" aria-pressed={lvl === 0} onClick={() => setLvl(0)}>
              Semua tingkat
            </button>
            {LEVELS.map((l) => (
              <button key={l.value} type="button" className="chip" aria-pressed={lvl === l.value}
                onClick={() => setLvl(l.value)}>
                {l.label}
              </button>
            ))}
          </div>
        </div>

        {visibleExtras.length === 0 ? (
          <p className="muted">
            {extras.length === 0
              ? "Belum ada latihan tambahan."
              : "Belum ada latihan tambahan untuk pilihan ini."}
          </p>
        ) : (
          <ul className="xw-grid">{visibleExtras.map(renderExtra)}</ul>
        )}
      </section>
    </AppShell>
  );
}