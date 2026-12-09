"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { bmi, bmiCategory, isBmiRisky } from "@/lib/health";
import { createClient } from "@/lib/supabase/client";

type Profile = { id: string; full_name: string | null; email: string | null };
type Shot = {
  user_id: string; height_cm: number; weight_kg: number; chest_cm: number;
  waist_cm: number; notes: string | null; created_at: string;
};
// Ringkasan dari fungsi admin_user_activity() (admin_v7.sql)
type Activity = {
  uid: string; last_at: string | null; days_since: number | null;
  count_7d: number; trained_today: boolean; today_plan: string | null;
};
type Row = { id: string; name: string; email: string | null; shot: Shot | null; act: Activity | null };

type Today = "perlu" | "sudah" | "tanpa";
type Status = "aktif" | "berhenti" | "tidak" | "belum";
type Msg = { ok: boolean; text: string };

// Perlu diingatkan = punya jadwal Custom Plan hari ini dan belum mencatat latihan hari ini
const todayOf = (a: Activity | null): Today => (a?.trained_today ? "sudah" : a?.today_plan ? "perlu" : "tanpa");
// Status dihitung dari hari terakhir user mencatat latihan (zona WIB)
const statusOf = (a: Activity | null): Status => {
  if (!a || a.days_since === null) return "belum";
  if (a.days_since <= 6) return "aktif"; // latihan dalam 7 hari terakhir
  if (a.days_since <= 13) return "berhenti"; // terakhir 7 sampai 13 hari lalu
  return "tidak"; // 14 hari atau lebih
};

const TODAY_LABEL: Record<Today, string> = { perlu: "Perlu diingatkan", sudah: "Sudah latihan", tanpa: "Tanpa jadwal" };
const TODAY_CLASS: Record<Today, string> = { perlu: "warn", sudah: "ok", tanpa: "muted" };
const STATUS_LABEL: Record<Status, string> = {
  aktif: "Aktif", berhenti: "Mulai berhenti", tidak: "Tidak aktif", belum: "Belum pernah latihan",
};
const STATUS_CLASS: Record<Status, string> = { aktif: "ok", berhenti: "warn", tidak: "bad", belum: "muted" };

const n1 = (v: number) => v.toLocaleString("id-ID", { maximumFractionDigits: 1 });
const bmiText = (v: number) =>
  v.toLocaleString("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const lastText = (a: Activity | null) => {
  if (!a || a.days_since === null) return "Belum pernah";
  if (a.days_since <= 0) return "Hari ini";
  if (a.days_since === 1) return "Kemarin";
  return `${a.days_since} hari lalu`;
};
const dateText = (iso: string) =>
  new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });

const SIGN = "Semangat!\r\nTim MariSehat";

// Isi email pengingat untuk satu user, disesuaikan dengan kondisinya
function buildMessage(r: Row, url: string) {
  const first = r.name.split(" ")[0];
  const link = `Buka MariSehat: ${url}`;
  if (todayOf(r.act) === "perlu") {
    return {
      subject: "Pengingat latihan hari ini di MariSehat",
      body: `Halo ${first},\r\n\r\nHari ini jadwal latihanmu adalah "${r.act?.today_plan}". Latihan hari ini belum tercatat, yuk luangkan waktu sebentar untuk berlatih.\r\n\r\n${link}\r\n\r\n${SIGN}`,
    };
  }
  if (statusOf(r.act) !== "aktif") {
    const lama =
      r.act?.days_since == null
        ? "Kamu belum mencatat latihan pertamamu."
        : `Sudah ${r.act.days_since} hari kamu belum mencatat latihan.`;
    return {
      subject: "Yuk mulai latihan lagi di MariSehat",
      body: `Halo ${first},\r\n\r\n${lama} Mulai lagi hari ini, 10 menit saja sudah cukup.\r\n\r\n${link}\r\n\r\n${SIGN}`,
    };
  }
  return {
    subject: "Tetap semangat latihan di MariSehat",
    body: `Halo ${first},\r\n\r\nTerus pertahankan kebiasaan latihanmu!\r\n\r\n${link}\r\n\r\n${SIGN}`,
  };
}

// Teks umum (tanpa nama) untuk dikirim ke banyak user sekaligus lewat BCC.
// Isinya mengikuti filter yang sedang aktif, supaya cocok dengan kondisi penerimanya.
function bulkMessage(fToday: Today | "semua", fStatus: Status | "semua", url: string) {
  const link = `Buka MariSehat: ${url}`;
  const sign = "Semangat!\nTim MariSehat";
  let label: string, subject: string, isi: string;

  if (fToday === "perlu") {
    label = "Pengingat jadwal hari ini";
    subject = "Pengingat latihan hari ini di MariSehat";
    isi = "Hari ini kamu punya jadwal latihan di MariSehat, tetapi latihannya belum tercatat. Yuk luangkan waktu sebentar untuk berlatih.";
  } else if (fStatus === "belum") {
    label = "Ajakan memulai latihan";
    subject = "Yuk mulai latihan pertamamu di MariSehat";
    isi = "Kamu belum mencatat latihan pertamamu di MariSehat. Mulai hari ini, 10 menit saja sudah cukup.";
  } else if (fStatus === "berhenti") {
    label = "Ajakan kembali berlatih";
    subject = "Yuk lanjutkan latihanmu di MariSehat";
    isi = "Sudah beberapa hari kamu belum mencatat latihan di MariSehat. Yuk lanjutkan lagi hari ini, 10 menit saja sudah cukup.";
  } else if (fStatus === "tidak") {
    label = "Ajakan kembali berlatih (sudah lama)";
    subject = "Kami kangen latihanmu di MariSehat";
    isi = "Sudah cukup lama kamu belum mencatat latihan di MariSehat. Tidak apa-apa, kamu bisa mulai lagi kapan saja. Coba satu latihan ringan hari ini.";
  } else if (fStatus === "aktif" || fToday === "sudah") {
    label = "Pesan semangat";
    subject = "Tetap semangat latihan di MariSehat";
    isi = "Terima kasih sudah rutin berlatih di MariSehat. Terus pertahankan kebiasaan baikmu!";
  } else {
    label = "Pesan umum";
    subject = "Jangan lupa latihan di MariSehat";
    isi = "Jangan lupa luangkan waktu untuk berlatih di MariSehat hari ini.";
  }
  return { label, text: `Judul: ${subject}\n\nHalo,\n\n${isi}\n\n${link}\n\n${sign}` };
}

export default function AdminUsers() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState<"aktivitas" | "fisik">("aktivitas");
  const [fToday, setFToday] = useState<Today | "semua">("semua");
  const [fStatus, setFStatus] = useState<Status | "semua">("semua");
  const [selId, setSelId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg | null>(null);
  const [manual, setManual] = useState<string | null>(null);

  useEffect(() => {
    const sb = createClient();
    (async () => {
      const [p, s, a] = await Promise.all([
        sb.from("profiles").select("id,full_name,email").eq("role", "user").order("full_name"),
        sb.from("body_screenings")
          .select("user_id,height_cm,weight_kg,chest_cm,waist_cm,notes,created_at")
          .order("created_at", { ascending: false }),
        sb.rpc("admin_user_activity"),
      ]);
      if (p.error || s.error) {
        setError("Data belum bisa dimuat. Pastikan semua file SQL (admin sampai admin_v7) sudah dijalankan di Supabase.");
      } else if (a.error) {
        setError("Data aktivitas belum bisa dimuat. Jalankan admin_v7.sql di Supabase, lalu muat ulang halaman ini.");
      }
      const latest = new Map<string, Shot>(); // data fisik terbaru per user
      for (const r of (s.data ?? []) as Shot[]) if (!latest.has(r.user_id)) latest.set(r.user_id, r);
      const acts = new Map<string, Activity>();
      for (const r of (a.data ?? []) as Activity[]) acts.set(r.uid, r);
      setRows(
        ((p.data ?? []) as Profile[]).map((u) => ({
          id: u.id,
          name: u.full_name || u.email?.split("@")[0] || `Pengguna ${u.id.slice(0, 6)}`,
          email: u.email,
          shot: latest.get(u.id) ?? null,
          act: acts.get(u.id) ?? null,
        }))
      );
      setLoaded(true);
    })();
  }, []);

  const hasActivity = rows.some((r) => r.act);

  const counts = useMemo(() => {
    const t = { perlu: 0, sudah: 0, tanpa: 0 };
    const s = { aktif: 0, berhenti: 0, tidak: 0, belum: 0 };
    for (const r of rows) {
      t[todayOf(r.act)]++;
      s[statusOf(r.act)]++;
    }
    return { t, s };
  }, [rows]);

  // Urutan: yang perlu diingatkan hari ini dulu, lalu yang paling lama tidak latihan
  const shown = useMemo(() => {
    return rows
      .filter(
        (r) =>
          (fToday === "semua" || todayOf(r.act) === fToday) &&
          (fStatus === "semua" || statusOf(r.act) === fStatus)
      )
      .sort((a, b) => {
        const pa = todayOf(a.act) === "perlu" ? 0 : 1;
        const pb = todayOf(b.act) === "perlu" ? 0 : 1;
        if (pa !== pb) return pa - pb;
        const da = a.act?.days_since ?? 9999;
        const db = b.act?.days_since ?? 9999;
        return db - da || a.name.localeCompare(b.name, "id");
      });
  }, [rows, fToday, fStatus]);

  const sel = rows.find((r) => r.id === selId) ?? null;
  const emails = shown.filter((r) => r.email).map((r) => r.email as string);

  // Membuka aplikasi email di komputer dengan alamat, judul, dan isi yang sudah terisi
  function sendMail(r: Row) {
    if (!r.email) return;
    const { subject, body } = buildMessage(r, window.location.origin);
    window.location.href = `mailto:${r.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }

  async function copy(text: string, okText: string) {
    try {
      await navigator.clipboard.writeText(text);
      setManual(null);
      setMsg({ ok: true, text: okText });
    } catch {
      setManual(text);
      setMsg({ ok: false, text: "Browser tidak mengizinkan menyalin otomatis. Salin teks di kotak di bawah secara manual." });
    }
  }

  if (!loaded) return <p className="muted">Memuat data...</p>;

  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const bulk = bulkMessage(fToday, fStatus, origin);

  const chip = (key: string, label: string, on: boolean, onClick: () => void) => (
    <button key={key} type="button" className="chip" aria-pressed={on} onClick={onClick}>{label}</button>
  );

  return (
    <section aria-labelledby="t-users">
      <h1 id="t-users" className="adm-title">Data pengguna</h1>
      {error && <p className="error" role="alert">{error}</p>}

      <div className="chips" role="group" aria-label="Tampilan data">
        {chip("aktivitas", "Aktivitas", view === "aktivitas", () => setView("aktivitas"))}
        {chip("fisik", "Data fisik", view === "fisik", () => setView("fisik"))}
      </div>

      {view === "aktivitas" && (
        <>
          <p className="adm-sumline" aria-live="polite">
            {counts.t.perlu > 0
              ? `${counts.t.perlu} user punya jadwal hari ini tetapi belum latihan.`
              : "Tidak ada user yang perlu diingatkan saat ini."}{" "}
            Total {rows.length} user, {counts.s.aktif} aktif dalam 7 hari terakhir.
          </p>

          <div className="xw-filters">
            <div className="chips" role="group" aria-label="Filter hari ini">
              {chip("semua", "Semua", fToday === "semua", () => setFToday("semua"))}
              {(["perlu", "sudah", "tanpa"] as Today[]).map((k) =>
                chip(k, `${TODAY_LABEL[k]} (${counts.t[k]})`, fToday === k, () => setFToday(k))
              )}
            </div>
            <div className="chips" role="group" aria-label="Filter status aktivitas">
              {chip("semua", "Semua status", fStatus === "semua", () => setFStatus("semua"))}
              {(["aktif", "berhenti", "tidak", "belum"] as Status[]).map((k) =>
                chip(k, `${STATUS_LABEL[k]} (${counts.s[k]})`, fStatus === k, () => setFStatus(k))
              )}
            </div>
          </div>

          <div className="adm-bulk">
            <button type="button" className="mg-edit" disabled={emails.length === 0}
              onClick={() => copy(emails.join(", "), `${emails.length} alamat email disalin. Tempel di kolom BCC.`)}>
              Salin email ({emails.length})
            </button>
            <button type="button" className="mg-edit"
              onClick={() => copy(bulk.text, `Teks pesan disalin (${bulk.label}).`)}>
              Salin teks pesan
            </button>
            <span className="adm-hint">Tempel email di kolom BCC agar alamat user tidak saling terlihat.</span>
          </div>
          <details className="adm-preview">
            <summary>Lihat teks yang akan disalin: {bulk.label}</summary>
            <pre>{bulk.text}</pre>
          </details>
          {msg && <p className={msg.ok ? "notice ok" : "error"} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
          {manual && (
            <textarea className="adm-manual" readOnly rows={4} value={manual} aria-label="Teks untuk disalin manual"
              onFocus={(e) => e.currentTarget.select()} />
          )}
        </>
      )}

      <div className="adm-scroll">
        {view === "aktivitas" ? (
          <table className="adm-table adm-wide">
            <caption className="sr-only">Aktivitas latihan tiap pengguna. Pilih nama untuk melihat rincian.</caption>
            <thead>
              <tr>
                <th>Nama</th><th>Jadwal hari ini</th><th>Hari ini</th><th>Latihan terakhir</th>
                <th>7 hari</th><th>Status</th><th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 && (
                <tr><td colSpan={7} className="muted">
                  {rows.length === 0 ? "Belum ada pengguna terdaftar." : "Tidak ada pengguna yang cocok dengan filter."}
                </td></tr>
              )}
              {shown.map((r) => {
                const t = todayOf(r.act), s = statusOf(r.act);
                return (
                  <tr key={r.id} className={r.id === selId ? "sel" : undefined}>
                    <td>
                      <button type="button" className="adm-name" aria-pressed={r.id === selId} onClick={() => setSelId(r.id)}>
                        {r.name}
                      </button>
                    </td>
                    <td>{r.act?.today_plan ?? "-"}</td>
                    <td><span className={`adm-badge ${TODAY_CLASS[t]}`}>{hasActivity ? TODAY_LABEL[t] : "-"}</span></td>
                    <td>{hasActivity ? lastText(r.act) : "-"}</td>
                    <td>{hasActivity ? (r.act?.count_7d ?? 0) : "-"}</td>
                    <td><span className={`adm-badge ${STATUS_CLASS[s]}`}>{hasActivity ? STATUS_LABEL[s] : "-"}</span></td>
                    <td>
                      <button type="button" className="mg-edit" disabled={!r.email} onClick={() => sendMail(r)}
                        title={r.email ? undefined : "Email tidak tersedia"} aria-label={`Kirim email ke ${r.name}`}>
                        Kirim email
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <table className="adm-table">
            <caption className="sr-only">Ukuran tubuh terbaru tiap pengguna. Pilih nama untuk melihat catatan dan membuat plan.</caption>
            <thead>
              <tr><th>Nama</th><th>TB</th><th>BB</th><th>L. Dada</th><th>L. Perut</th><th>BMI</th></tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr><td colSpan={6} className="muted">Belum ada pengguna terdaftar.</td></tr>
              )}
              {rows.map((r) => {
                const b = r.shot ? bmi(Number(r.shot.weight_kg), Number(r.shot.height_cm)) : null;
                return (
                  <tr key={r.id} className={r.id === selId ? "sel" : undefined}>
                    <td>
                      <button type="button" className="adm-name" aria-pressed={r.id === selId} onClick={() => setSelId(r.id)}>
                        {r.name}
                      </button>
                    </td>
                    <td>{r.shot ? n1(Number(r.shot.height_cm)) : "-"}</td>
                    <td>{r.shot ? n1(Number(r.shot.weight_kg)) : "-"}</td>
                    <td>{r.shot ? n1(Number(r.shot.chest_cm)) : "-"}</td>
                    <td>{r.shot ? n1(Number(r.shot.waist_cm)) : "-"}</td>
                    <td className={b !== null && isBmiRisky(b) ? "adm-bmi-warn" : undefined}
                      title={b !== null ? bmiCategory(b) : undefined}>
                      {b !== null ? bmiText(b) : "-"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <aside className="adm-note" aria-live="polite">
        <h2>Catatan admin</h2>
        {sel ? (
          <>
            <p>
              <strong>{sel.name}</strong>
              {sel.email && `, ${sel.email}`}
            </p>
            {hasActivity && (
              <p>
                Latihan terakhir: {lastText(sel.act)}. {sel.act?.count_7d ?? 0} latihan dalam 7 hari terakhir.
                {sel.act?.today_plan && ` Jadwal hari ini: ${sel.act.today_plan}.`}
              </p>
            )}
            <p>
              {!sel.shot
                ? "User ini belum mengisi screening fisik."
                : sel.shot.notes
                  ? `Keluhan atau cedera: ${sel.shot.notes} (data per ${dateText(sel.shot.created_at)})`
                  : "Tidak ada keluhan atau cedera yang dicatat."}
            </p>
            <div className="adm-note-actions">
              <button type="button" className="mg-edit" disabled={!sel.email} onClick={() => sendMail(sel)}>
                Kirim email
              </button>
              <Link className="adm-cta" href={`/admin/plan?user=${sel.id}`}>
                Buat custom plan untuk {sel.name}
              </Link>
            </div>
          </>
        ) : (
          <p>Pilih user pada tabel untuk melihat rincian, mengirim email pengingat, atau membuat jadwal latihan khusus (Custom Workout Plan).</p>
        )}
      </aside>
    </section>
  );
}
