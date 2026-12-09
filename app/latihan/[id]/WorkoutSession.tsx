"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { fmtClock, MIN_DONE_RATIO, splitDuration } from "@/lib/health";
import { createClient } from "@/lib/supabase/client";
import * as sound from "@/lib/sound";

type Plan = {
  id: string;
  title: string;
  duration_min: number;
  calories_est: number;
  notes: string | null;
};
type Move = {
  id: string;
  position: number;
  name: string;
  duration_sec: number;
  rest_sec: number;
  sets: number;
  media_url: string | null;
  tips: string | null;
};
// Satu langkah = satu set dari satu gerakan; gerakan 3 set menjadi 3 langkah berurutan
type Step = Move & { moveNo: number; moveTotal: number; set: number };
type Phase = "loading" | "ready" | "work" | "rest" | "done";
type SaveState = "idle" | "saving" | "saved" | "error" | "skipped";

const stepLabel = (s: Step) =>
  `Gerakan ${s.moveNo}/${s.moveTotal}${s.sets > 1 ? `, set ${s.set}/${s.sets}` : ""}`;

const READY_SEC = 5; // hitung mundur bersiap sebelum gerakan pertama

const fmtTime = (s: number) =>
  s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : String(s);

function Media({ move, paused }: { move: Move; paused: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const url = move.media_url;

  // Video ikut berhenti saat sesi dijeda dan berjalan lagi saat dilanjutkan
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (paused) v.pause();
    else v.play().catch(() => {}); // diabaikan jika browser menolak putar otomatis
  }, [paused, url]);

  if (!url) return <div className="media-empty">Gambar gerakan belum tersedia</div>;
  if (/\.(mp4|webm)(\?.*)?$/i.test(url)) {
    return <video key={url} ref={videoRef} src={url} autoPlay={!paused} loop muted playsInline aria-label={move.name} />;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={move.name} />;
}

export default function WorkoutSession({ id }: { id: string }) {
  const router = useRouter();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [moves, setMoves] = useState<Step[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [index, setIndex] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0); // total waktu sesi, tetap berjalan saat jeda
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [summary, setSummary] = useState({ durationSec: 0, calories: 0 });
  // Suara hitung mundur; pilihan disimpan di browser. Tombolnya baru tampil setelah data
  // dimuat (bukan di HTML awal server), jadi membaca localStorage di sini aman.
  const [soundOn, setSoundOn] = useState(() => {
    if (typeof window === "undefined") return true;
    try {
      return window.localStorage.getItem("marisehat-sound") !== "off";
    } catch {
      return true;
    }
  });
  const remRef = useRef(0); // salinan sisa detik agar bisa dibaca di dalam timer
  const lastTickRef = useRef(0); // jam dinding saat detik terakhir dihitung
  const workedRef = useRef(0); // detik gerakan yang benar-benar dikerjakan (untuk kalori)
  const startedAtRef = useRef<number | null>(null); // waktu gerakan pertama dimulai
  const endedAtRef = useRef<number | null>(null); // waktu sesi selesai

  const setRem = useCallback((v: number) => {
    remRef.current = v;
    setRemaining(v);
  }, []);

  // Muat jadwal dan daftar gerakan
  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        router.replace("/login");
        return;
      }
      setUserId(data.session.user.id);

      const [p, m] = await Promise.all([
        supabase
          .from("trainer_schedules")
          .select("id,title,duration_min,calories_est,notes")
          .eq("id", id)
          .maybeSingle(),
        supabase
          .from("schedule_exercises")
          .select("id,position,name,duration_sec,rest_sec,sets,media_url,tips")
          .eq("schedule_id", id)
          .order("position"),
      ]);

      if (p.error || m.error || !p.data) {
        setError("Latihan tidak ditemukan atau belum bisa dimuat.");
        return;
      }
      const list = (m.data ?? []) as Move[];
      if (list.length === 0) {
        setError("Trainer belum menambahkan gerakan untuk latihan ini.");
        return;
      }
      setPlan(p.data as Plan);
      setMoves(
        list.flatMap((m, mi) =>
          Array.from({ length: Math.max(1, m.sets ?? 1) }, (_, k) => ({
            ...m,
            sets: Math.max(1, m.sets ?? 1),
            moveNo: mi + 1,
            moveTotal: list.length,
            set: k + 1,
          }))
        )
      );
      setPhase("ready");
      setRem(READY_SEC);
    })();
  }, [id, router, setRem]);

  // Hitung mundur berbasis jam dinding: tab yang di-background atau layar yang redup
  // tidak membuat waktu gerakan dan kalori berkurang dari seharusnya. Berhenti saat dijeda.
  useEffect(() => {
    if (paused || phase === "loading" || phase === "done") return;
    lastTickRef.current = Date.now();
    const t = setInterval(() => {
      const now = Date.now();
      const secs = Math.floor((now - lastTickRef.current) / 1000);
      if (secs < 1) return;
      lastTickRef.current += secs * 1000;
      const left = remRef.current;
      if (phase === "work") workedRef.current += Math.min(secs, Math.max(left, 0));
      setRem(left - secs);
    }, 250);
    return () => clearInterval(t);
  }, [paused, phase, setRem]);

  // Total waktu: dihitung dari jam dinding, TIDAK berhenti saat dijeda
  useEffect(() => {
    if (phase === "loading" || phase === "done") return;
    const t = setInterval(() => {
      if (startedAtRef.current !== null) {
        setElapsed(Math.floor((Date.now() - startedAtRef.current) / 1000));
      }
    }, 1000);
    return () => clearInterval(t);
  }, [phase]);

  const last = moves.length - 1;

  function startWork(i: number) {
    if (startedAtRef.current === null) startedAtRef.current = Date.now();
    setIndex(i);
    setPhase("work");
    setRem(moves[i].duration_sec);
  }

  function finishSession() {
    endedAtRef.current = Date.now();
    if (startedAtRef.current !== null) {
      setElapsed(Math.floor((endedAtRef.current - startedAtRef.current) / 1000));
    }
    setPhase("done");
  }

  function afterWork() {
    if (index >= last) {
      finishSession();
      return;
    }
    const rest = moves[index].rest_sec;
    if (rest > 0) {
      setPhase("rest");
      setRem(rest);
    } else {
      startWork(index + 1);
    }
  }

  // Pindah fase saat hitung mundur habis
  useEffect(() => {
    if (remaining > 0 || paused) return;
    if (phase === "ready") startWork(0);
    else if (phase === "work") afterWork();
    else if (phase === "rest") startWork(index + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining, paused, phase]);

  // Browser menahan suara sampai ada interaksi; lanjutkan pada sentuhan/klik/tombol pertama
  useEffect(() => {
    const unlock = () => sound.resumeAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    sound.resumeAudio();
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  // Bunyi pada detik 3, 2, 1 di setiap fase (tidak saat dijeda)
  const lastTickRef2 = useRef("");
  useEffect(() => {
    if (!soundOn || paused || phase === "loading" || phase === "done") return;
    if (remaining < 1 || remaining > 3) return;
    const key = `${phase}-${index}-${remaining}`;
    if (lastTickRef2.current === key) return;
    lastTickRef2.current = key;
    sound.tick();
  }, [remaining, phase, index, paused, soundOn]);

  // Bunyi saat fase berganti: gerakan mulai, istirahat, selesai
  const lastPhaseRef = useRef("");
  useEffect(() => {
    const key = `${phase}-${index}`;
    if (lastPhaseRef.current === key) return; // hanya saat fase benar-benar berganti
    lastPhaseRef.current = key;
    if (!soundOn) return;
    if (phase === "work") sound.go();
    else if (phase === "rest") sound.rest();
    else if (phase === "done") sound.finish();
  }, [phase, index, soundOn]);

  function toggleSound() {
    const next = !soundOn;
    setSoundOn(next);
    try {
      window.localStorage.setItem("marisehat-sound", next ? "on" : "off");
    } catch {
      /* penyimpanan browser diblokir: pilihan berlaku untuk sesi ini saja */
    }
    if (next) {
      sound.resumeAudio();
      sound.tick(); // contoh bunyi
    }
  }

  // Simpan otomatis saat latihan selesai
  useEffect(() => {
    if (phase === "done" && saveState === "idle" && plan && userId) void save();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, plan, userId]);

  async function save() {
    if (!plan || !userId) return;
    const total = moves.reduce((sum, m) => sum + m.duration_sec, 0);
    const worked = Math.min(workedRef.current, total);
    if (worked / total < MIN_DONE_RATIO) {
      setSaveState("skipped");
      return;
    }

    // Total waktu = dari gerakan pertama sampai selesai, termasuk jeda dan istirahat
    const startedAt = startedAtRef.current ?? Date.now();
    const endedAt = endedAtRef.current ?? Date.now();
    const durationSec = Math.max(worked, Math.round((endedAt - startedAt) / 1000));

    // Kalori sebanding dengan durasi gerakan yang benar-benar dikerjakan
    const calories = Math.round((plan.calories_est * worked) / total);

    setSummary({ durationSec, calories });
    setSaveState("saving");

    const { error: dbError } = await createClient().from("workout_logs").insert({
      user_id: userId,
      schedule_id: plan.id,
      title: plan.title,
      calories,
      duration_sec: durationSec,
      duration_min: Math.max(1, Math.round(durationSec / 60)),
    });
    setSaveState(dbError ? "error" : "saved");
  }

  function next() {
    setPaused(false);
    if (phase === "ready") startWork(0);
    else if (phase === "work") {
      if (index >= last) finishSession();
      else startWork(index + 1);
    } else if (phase === "rest") startWork(index + 1);
  }

  function close() {
    const leave =
      phase === "done" ||
      phase === "ready" ||
      window.confirm("Keluar dari latihan? Progres sesi ini tidak akan disimpan.");
    if (leave) router.push("/dashboard");
  }

  if (error) {
    return (
      <main className="screen-wrap">
        <div className="session">
          <div className="session-body">
            <p className="error" role="alert">{error}</p>
            <Link className="start" href="/dashboard">Kembali ke dashboard</Link>
          </div>
        </div>
      </main>
    );
  }

  if (phase === "loading" || !plan) {
    return (
      <main className="screen-wrap">
        <p className="muted">Memuat latihan...</p>
      </main>
    );
  }

  if (phase === "done") {
    const dur = splitDuration(summary.durationSec);
    return (
      <main className="screen-wrap">
        <div className="session">
          <div className="session-head">
            <span>{plan.title}</span>
          </div>
          <div className="session-body done">
            <h1 className="done-title">Latihan selesai</h1>
            {saveState !== "skipped" && (
              <>
                <p className="done-stats">
                  <strong>{dur.value}</strong> {dur.unit}, <strong>{summary.calories}</strong> kkal
                </p>
                <p className="tips">Total waktu sudah termasuk jeda dan istirahat.</p>
              </>
            )}
            <p className="muted" role="status">
              {saveState === "saving" && "Menyimpan..."}
              {saveState === "saved" && "Tercatat di riwayat latihan Anda."}
              {saveState === "skipped" &&
                "Gerakan yang dikerjakan belum mencapai 80% dari total, jadi sesi ini tidak dicatat."}
              {saveState === "error" &&
                "Sesi belum tersimpan. Periksa koneksi, lalu coba simpan lagi."}
            </p>
            {saveState === "error" && (
              <button type="button" className="ghost" onClick={save}>
                Coba simpan lagi
              </button>
            )}
            <Link className="start" href="/dashboard">Kembali ke dashboard</Link>
          </div>
        </div>
      </main>
    );
  }

  const shown =
    phase === "rest" ? moves[index + 1] : phase === "ready" ? moves[0] : moves[index];
  const badge =
    phase === "ready" ? "Bersiap" : phase === "rest" ? "Istirahat" : stepLabel(moves[index]);
  const kicker =
    phase === "ready"
      ? "Dimulai dengan"
      : phase === "rest"
        ? `Berikutnya: ${stepLabel(moves[index + 1])}`
        : null;
  const completed = phase === "rest" ? index + 1 : phase === "work" ? index : 0;

  return (
    <main className="screen-wrap">
      <div className="session">
        <div className="session-head">
          <span>{plan.title}</span>
          <div className="head-right">
            <span className="elapsed">Total waktu {fmtClock(elapsed)}</span>
            <button
              type="button"
              className="sound-btn"
              onClick={toggleSound}
              aria-pressed={soundOn}
              aria-label="Suara hitung mundur"
              title={soundOn ? "Suara hidup" : "Suara mati"}
            >
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 8v4h3l4 3.5v-11L6 8H3z" fill="currentColor" />
                {soundOn ? (
                  <path d="M13 7.5a3.5 3.5 0 010 5M15.2 5.3a6.6 6.6 0 010 9.4" />
                ) : (
                  <path d="M13.5 7.5l4 5M17.5 7.5l-4 5" />
                )}
              </svg>
            </button>
            <button type="button" className="close" onClick={close} aria-label="Keluar dari latihan">
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M4 4l12 12M16 4L4 16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>

        <div className="bar" aria-hidden="true">
          <div style={{ width: `${(completed / moves.length) * 100}%` }} />
        </div>

        <div className="session-body">
          <span className={`step-badge${phase === "rest" ? " rest" : ""}`}>{badge}</span>
          <p className="sr-only" aria-live="polite">{`${badge}: ${shown.name}`}</p>

          <div className="media">
            <Media move={shown} paused={paused} />
          </div>

          {kicker && <p className="kicker">{kicker}</p>}
          <h1 className="move-name">{shown.name}</h1>
          {phase === "work" && shown.tips && <p className="tips">{shown.tips}</p>}
          {phase === "ready" && plan.notes && <p className="tips">Catatan trainer: {plan.notes}</p>}

          <p
            className={`countdown${phase === "rest" ? " rest" : ""}${paused ? " paused" : ""}`}
            aria-hidden="true"
          >
            {fmtTime(Math.max(remaining, 0))}
          </p>
          {paused && <p className="paused-label">Dijeda, total waktu tetap berjalan</p>}
        </div>

        <div className="session-actions">
          <button type="button" className="ghost" onClick={() => setPaused((p) => !p)}>
            {paused ? "Lanjutkan" : "Jeda"}
          </button>
          <button type="button" className="submit" onClick={next}>
            {phase === "work" && index >= last ? "Selesai" : "Berikutnya"}
          </button>
        </div>
      </div>
    </main>
  );
}