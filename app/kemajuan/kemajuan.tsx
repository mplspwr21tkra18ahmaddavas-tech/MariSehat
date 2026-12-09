"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { splitDuration } from "@/lib/health";
import { createClient } from "@/lib/supabase/client";

type Log = { calories: number; duration_sec: number; completed_at: string };
type Metric = "menit" | "kalori";

const DAY_ABBR = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"]; // urutan getDay()
const fmt = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 1 });
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

// Skala sumbu Y: kelipatan rapi, maksimal sekitar 8 garis
function niceScale(max: number) {
  const steps = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
  const step = steps.find((s) => max / s <= 8) ?? 1000;
  const top = Math.max(step, Math.ceil(max / step) * step);
  const ticks: number[] = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  return { top, ticks };
}

function Icon({ name }: { name: "flame" | "clock" | "check" }) {
  const common = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (name === "flame")
    return (<svg {...common}><path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.2 2-4.2.3 1.2 1 2 2 2.2C11 8.5 11 5.5 12 3z" /></svg>);
  if (name === "clock")
    return (<svg {...common}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>);
  return (<svg {...common}><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.7 2.7L16 9.5" /></svg>);
}

export default function Kemajuan() {
  const router = useRouter();
  const [logs, setLogs] = useState<Log[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [metric, setMetric] = useState<Metric>("menit");

  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        router.replace("/login");
        return;
      }
      const res = await supabase
        .from("workout_logs")
        .select("calories,duration_sec,completed_at");
      if (res.error) {
        setError("Data belum bisa dimuat. Pastikan progress.sql sudah dijalankan di Supabase.");
      }
      setLogs((res.data ?? []) as Log[]);
      setLoaded(true);
    })();
  }, [router]);

  if (!loaded) {
    return (
      <AppShell active="kemajuan">
        <p className="muted">Memuat data...</p>
      </AppShell>
    );
  }

  // Total keseluruhan
  const totalCalories = logs.reduce((s, l) => s + l.calories, 0);
  const totalSec = logs.reduce((s, l) => s + l.duration_sec, 0);
  const dur = splitDuration(totalSec);

  // 7 hari terakhir, berakhir di hari ini
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() - (6 - i));
    return d;
  });
  const perDay = new Map<string, { sec: number; cal: number }>();
  for (const l of logs) {
    const k = dayKey(new Date(l.completed_at));
    const cur = perDay.get(k) ?? { sec: 0, cal: 0 };
    perDay.set(k, { sec: cur.sec + l.duration_sec, cal: cur.cal + l.calories });
  }
  const series = days.map((d) => {
    const v = perDay.get(dayKey(d)) ?? { sec: 0, cal: 0 };
    return {
      label: DAY_ABBR[d.getDay()],
      value: metric === "menit" ? Math.round((v.sec / 60) * 10) / 10 : v.cal,
    };
  });
  const weekTotal = series.reduce((s, x) => s + x.value, 0);
  const unit = metric === "menit" ? "menit" : "kkal";

  const dataMax = Math.max(...series.map((s) => s.value));
  const { top, ticks } = niceScale(Math.max(dataMax, metric === "menit" ? 30 : 150));

  // Ukuran gambar grafik
  const W = 640, H = 290, L = 44, R = 12, T = 16, B = 30;
  const plotW = W - L - R;
  const plotH = H - T - B;
  const slot = plotW / 7;
  const barW = Math.min(34, slot * 0.5);
  const y = (v: number) => T + plotH * (1 - v / top);

  const chartLabel = `Grafik ${unit} per hari, 7 hari terakhir. ${series
    .map((s) => `${s.label} ${fmt(s.value)}`)
    .join(", ")}.`;

  return (
    <AppShell active="kemajuan">
      <div className="topbar">
        <h1 className="page-title">Ringkasan performa</h1>
        <Link className="btn-outline" href="/kemajuan/catat">
          Catat kemajuan
        </Link>
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      <section className="stats" aria-label="Ringkasan">
        <article className="stat with-icon">
          <span className="stat-icon"><Icon name="flame" /></span>
          <div>
            <h2>Total kalori</h2>
            <p className="stat-value">{fmt(totalCalories)}<small> kkal</small></p>
          </div>
        </article>
        <article className="stat with-icon">
          <span className="stat-icon"><Icon name="clock" /></span>
          <div>
            <h2>Total waktu</h2>
            <p className="stat-value">{dur.value}<small> {dur.unit}</small></p>
          </div>
        </article>
        <article className="stat with-icon">
          <span className="stat-icon"><Icon name="check" /></span>
          <div>
            <h2>Sesi selesai</h2>
            <p className="stat-value">{logs.length}<small> sesi</small></p>
          </div>
        </article>
      </section>

      <section className="chart-panel" aria-label="Aktivitas 7 hari terakhir">
        <div className="chart-head">
          <h2>Aktivitas 7 hari terakhir</h2>
          <div className="chart-toggle" role="group" aria-label="Pilih data grafik">
            <button type="button" className="chip" aria-pressed={metric === "menit"} onClick={() => setMetric("menit")}>Menit</button>
            <button type="button" className="chip" aria-pressed={metric === "kalori"} onClick={() => setMetric("kalori")}>Kalori</button>
          </div>
        </div>

        <div className="chart-scroll">
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={chartLabel}>
            {ticks.map((t) => (
              <g key={t}>
                <line className="grid-line" x1={L} x2={W - R} y1={y(t)} y2={y(t)} />
                <text className="axis-text" x={L - 8} y={y(t) + 4} textAnchor="end">{t}</text>
              </g>
            ))}
            {series.map((s, i) => {
              const cx = L + slot * i + slot / 2;
              const h = plotH * (s.value / top);
              return (
                <g key={i}>
                  {s.value > 0 && (
                    <>
                      <rect className="bar-rect" x={cx - barW / 2} y={y(s.value)} width={barW} height={h} rx={4} />
                      <text className="bar-value" x={cx} y={y(s.value) - 6}>{fmt(s.value)}</text>
                    </>
                  )}
                  <text className="axis-text" x={cx} y={H - 8} textAnchor="middle">{s.label}</text>
                </g>
              );
            })}
          </svg>
        </div>

        {weekTotal === 0 && (
          <p className="muted chart-empty">Belum ada latihan dalam 7 hari terakhir.</p>
        )}
      </section>
    </AppShell>
  );
}