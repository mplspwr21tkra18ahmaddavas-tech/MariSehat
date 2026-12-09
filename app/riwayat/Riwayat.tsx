"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { splitDuration } from "@/lib/health";
import { createClient } from "@/lib/supabase/client";

type Log = {
  id: string;
  title: string;
  calories: number;
  duration_sec: number;
  completed_at: string;
};

const PAGE = 20;
const fmt = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 1 });

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

function dayLabel(d: Date) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const that = new Date(d);
  that.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - that.getTime()) / 86400000);
  if (diff === 0) return "Hari ini";
  if (diff === 1) return "Kemarin";
  return d.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function fetchPage(from: number) {
  return createClient()
    .from("workout_logs")
    .select("id,title,calories,duration_sec,completed_at")
    .order("completed_at", { ascending: false })
    .range(from, from + PAGE - 1);
}

export default function Riwayat() {
  const router = useRouter();
  const [logs, setLogs] = useState<Log[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await createClient().auth.getSession();
      if (!data.session) {
        router.replace("/login");
        return;
      }
      const res = await fetchPage(0);
      if (res.error) {
        setError("Riwayat belum bisa dimuat. Pastikan progress.sql sudah dijalankan di Supabase.");
      }
      const rows = (res.data ?? []) as Log[];
      setLogs(rows);
      setHasMore(rows.length === PAGE);
      setLoaded(true);
    })();
  }, [router]);

  async function loadMore() {
    setLoadingMore(true);
    const res = await fetchPage(logs.length);
    if (res.error) {
      setError("Riwayat berikutnya belum bisa dimuat. Coba lagi.");
    } else {
      const rows = (res.data ?? []) as Log[];
      setError(null);
      setLogs((prev) => [...prev, ...rows]);
      setHasMore(rows.length === PAGE);
    }
    setLoadingMore(false);
  }

  if (!loaded) {
    return (
      <AppShell active="riwayat">
        <p className="muted">Memuat riwayat...</p>
      </AppShell>
    );
  }

  // Kelompokkan per hari (data sudah terurut dari yang terbaru)
  const groups: { key: string; label: string; items: Log[] }[] = [];
  for (const l of logs) {
    const d = new Date(l.completed_at);
    const key = dayKey(d);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(l);
    else groups.push({ key, label: dayLabel(d), items: [l] });
  }

  return (
    <AppShell active="riwayat">
      <div className="topbar">
        <h1 className="page-title">Riwayat latihan</h1>
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      {logs.length === 0 ? (
        <div className="empty-box">
          <p>Belum ada riwayat latihan. Yuk mulai sekarang.</p>
          <Link className="btn-outline" href="/dashboard">
            Mulai latihan
          </Link>
        </div>
      ) : (
        <>
          {groups.map((g) => (
            <section key={g.key} className="hist-group">
              <h2 className="hist-day">{g.label}</h2>
              <ul className="hist-list">
                {g.items.map((l) => {
                  const dur = splitDuration(l.duration_sec);
                  const time = new Date(l.completed_at).toLocaleTimeString("id-ID", {
                    hour: "2-digit",
                    minute: "2-digit",
                  });
                  return (
                    <li key={l.id} className="hist-item">
                      <div>
                        <p className="hist-title">{l.title}</p>
                        <p className="hist-time">Selesai pukul {time}</p>
                      </div>
                      <div className="hist-meta">
                        <span>{dur.value} {dur.unit}</span>
                        <span>{fmt(l.calories)} kkal</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}

          {hasMore && (
            <button type="button" className="btn-outline more" onClick={loadMore} disabled={loadingMore}>
              {loadingMore ? "Memuat..." : "Tampilkan lebih banyak"}
            </button>
          )}
        </>
      )}
    </AppShell>
  );
}