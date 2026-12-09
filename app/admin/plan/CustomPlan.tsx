"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { bmi, bmiCategory, categoryLabel, isBmiRisky, kcalFor } from "@/lib/health";
import { createClient } from "@/lib/supabase/client";

type Profile = { id: string; full_name: string | null; email: string | null };
type Shot = {
  height_cm: number; weight_kg: number; chest_cm: number; waist_cm: number;
  notes: string | null; created_at: string;
};
type Move = {
  id: string; name: string; categories: string[];
  default_duration_sec: number; default_rest_sec: number; kcal_per_min: number;
};
type Existing = { id: string; day_of_week: number; title: string; ends_on: string | null };
type Detail = { id: string; shot: Shot | null; existing: Existing[] };
// Isian formulir disimpan sebagai teks agar bisa dikosongkan saat mengetik
type Item = { moveId: string; sets: string; dur: string; rest: string };
type Msg = { ok: boolean; text: string };

const DAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"]; // indeks + 1 = day_of_week
const DAYS_LONG = ["", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];

const n1 = (v: number) => v.toLocaleString("id-ID", { maximumFractionDigits: 1 });
const bmiText = (v: number) =>
  v.toLocaleString("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const num = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(",", ".")));
const isInt = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max;
const bad = (text: string): Msg => ({ ok: false, text });
const userName = (u: Profile) => u.full_name || u.email?.split("@")[0] || `Pengguna ${u.id.slice(0, 6)}`;
const dateText = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });

async function fetchDetail(id: string): Promise<Detail> {
  const sb = createClient();
  const [s, e] = await Promise.all([
    sb.from("body_screenings")
      .select("height_cm,weight_kg,chest_cm,waist_cm,notes,created_at")
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(1),
    sb.from("trainer_schedules")
      .select("id,day_of_week,title,ends_on")
      .eq("user_id", id)
      .order("day_of_week"),
  ]);
  return {
    id,
    shot: ((s.data ?? [])[0] as Shot | undefined) ?? null,
    existing: (e.data ?? []) as Existing[],
  };
}

export default function CustomPlan({ initialUserId }: { initialUserId: string | null }) {
  const [users, setUsers] = useState<Profile[]>([]);
  const [moves, setMoves] = useState<Move[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [selId, setSelId] = useState<string | null>(initialUserId);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [planName, setPlanName] = useState("");
  const [weeks, setWeeks] = useState("4");
  const [days, setDays] = useState<number[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [notes, setNotes] = useState("");
  const [pickQuery, setPickQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<Msg | null>(null);
  const pickerRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const sb = createClient();
    (async () => {
      const [p, m] = await Promise.all([
        sb.from("profiles").select("id,full_name,email").eq("role", "user").order("full_name"),
        sb.from("exercise_library")
          .select("id,name,categories,default_duration_sec,default_rest_sec,kcal_per_min")
          .order("name"),
      ]);
      if (p.error || m.error) {
        setMsg(bad("Data belum bisa dimuat. Pastikan admin.sql, admin_v2.sql, dan admin_v3.sql sudah dijalankan di Supabase."));
      }
      setUsers((p.data ?? []) as Profile[]);
      setMoves((m.data ?? []) as Move[]);
      setLoaded(true);
    })();
  }, []);

  // Data fisik dan plan yang sudah ada untuk user terpilih
  useEffect(() => {
    if (!selId) return;
    let cancelled = false;
    fetchDetail(selId).then((d) => {
      if (!cancelled) setDetail(d);
    });
    return () => {
      cancelled = true;
    };
  }, [selId]);

  const sel = users.find((u) => u.id === selId) ?? null;
  const loadingDetail = !!sel && detail?.id !== sel.id;
  const shot = detail && sel && detail.id === sel.id ? detail.shot : null;
  const existing = detail && sel && detail.id === sel.id ? detail.existing : [];
  const bmiValue = shot ? bmi(Number(shot.weight_kg), Number(shot.height_cm)) : null;

  const moveById = useMemo(() => new Map(moves.map((m) => [m.id, m])), [moves]);
  const pickList = useMemo(() => {
    const q = pickQuery.trim().toLowerCase();
    return moves.filter((m) => !q || m.name.toLowerCase().includes(q));
  }, [moves, pickQuery]);

  // Perkiraan durasi dan kalori per sesi, rumusnya sama dengan fungsi assign_plan di database
  const calc = items.reduce(
    (a, it) => {
      const m = moveById.get(it.moveId);
      const s = num(it.sets), d = num(it.dur), r = num(it.rest);
      if (!m || ![s, d, r].every(Number.isFinite)) return a;
      return { sec: a.sec + s * (d + r), kcal: a.kcal + s * kcalFor(d, Number(m.kcal_per_min)) };
    },
    { sec: 0, kcal: 0 }
  );

  const patchItem = (i: number, patch: Partial<Item>) =>
    setItems((list) => list.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));
  const moveItem = (i: number, dir: -1 | 1) =>
    setItems((list) => {
      const j = i + dir;
      if (j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const removeItem = (i: number) => setItems((list) => list.filter((_, idx) => idx !== i));
  const addMove = (m: Move) =>
    setItems((list) => [
      ...list,
      { moveId: m.id, sets: "3", dur: String(m.default_duration_sec), rest: String(m.default_rest_sec) },
    ]);

  function openPicker() {
    setPickQuery("");
    pickerRef.current?.showModal();
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMsg(null);
    if (!sel) return setMsg(bad("Pilih user target dulu."));
    const name = planName.trim();
    if (!name) return setMsg(bad("Nama plan wajib diisi."));
    if (name.length > 80) return setMsg(bad("Nama plan maksimal 80 karakter."));
    const w = num(weeks);
    if (!isInt(w, 1, 52)) return setMsg(bad("Durasi program harus bilangan bulat antara 1 dan 52 minggu."));
    if (!days.length) return setMsg(bad("Pilih minimal satu hari latihan."));
    if (!items.length) return setMsg(bad("Tambahkan minimal satu gerakan."));
    for (let i = 0; i < items.length; i++) {
      const label = moveById.get(items[i].moveId)?.name ?? `Gerakan ${i + 1}`;
      if (!isInt(num(items[i].sets), 1, 10)) return setMsg(bad(`${label}: jumlah set harus 1 sampai 10.`));
      if (!isInt(num(items[i].dur), 5, 600)) return setMsg(bad(`${label}: durasi harus 5 sampai 600 detik.`));
      if (!isInt(num(items[i].rest), 0, 300)) return setMsg(bad(`${label}: istirahat harus 0 sampai 300 detik.`));
    }
    if (notes.trim().length > 500) return setMsg(bad("Catatan maksimal 500 karakter."));

    setSaving(true);
    const { error } = await createClient().rpc("assign_plan", {
      p_target: sel.id,
      p_name: name,
      p_weeks: w,
      p_days: days,
      p_notes: notes.trim() || null,
      p_items: items.map((it) => ({
        move_id: it.moveId,
        sets: num(it.sets),
        duration_sec: num(it.dur),
        rest_sec: num(it.rest),
      })),
    });
    setSaving(false);
    if (error) return setMsg(bad(`Plan belum tersimpan: ${error.message}`));

    setMsg({
      ok: true,
      text: `Plan "${name}" ditugaskan ke ${userName(sel)} dan sudah muncul di dashboard-nya. Isian dibiarkan agar bisa langsung ditugaskan ke user lain.`,
    });
    setDetail(await fetchDetail(sel.id));
  }

  async function removePlan(p: Existing) {
    const sure = window.confirm(
      `Hapus plan "${p.title}" hari ${DAYS_LONG[p.day_of_week]}?\n\nRiwayat latihan user tetap tersimpan.`
    );
    if (!sure) return;
    setMsg(null);
    const { error } = await createClient().from("trainer_schedules").delete().eq("id", p.id);
    if (error) return setMsg(bad("Plan belum terhapus. Coba lagi."));
    setDetail((d) => (d ? { ...d, existing: d.existing.filter((x) => x.id !== p.id) } : d));
  }

  if (!loaded) return <p className="muted">Memuat data...</p>;

  return (
    <>
      <h1 className="adm-title">Buat Custom Workout Plan</h1>

      <div className="cp-grid">
        <aside className="cp-card" aria-labelledby="cp-profile">
          <h2 id="cp-profile" className="cp-card-title">Profil Fisik User Target</h2>

          <div className="field">
            <label htmlFor="cp-user">User target</label>
            <select
              id="cp-user"
              className="cp-select"
              value={sel?.id ?? ""}
              onChange={(e) => {
                setSelId(e.target.value || null);
                setMsg(null);
              }}
            >
              <option value="">Pilih user...</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>{userName(u)}</option>
              ))}
            </select>
          </div>

          {!sel && <p className="muted">Pilih user untuk melihat profil fisiknya.</p>}

          {sel && (
            <>
              <div className="cp-who">
                <span className="cp-avatar" aria-hidden="true">{userName(sel).charAt(0).toUpperCase()}</span>
                <div>
                  <strong>{userName(sel)}</strong>
                  <span>{sel.email ?? "-"}</span>
                </div>
              </div>

              {loadingDetail ? (
                <p className="muted">Memuat data fisik...</p>
              ) : (
                <dl className="cp-stats">
                  <div><dt>Tinggi Badan</dt><dd>{shot ? `${n1(Number(shot.height_cm))} cm` : "-"}</dd></div>
                  <div><dt>Berat Badan</dt><dd>{shot ? `${n1(Number(shot.weight_kg))} kg` : "-"}</dd></div>
                  <div><dt>Lingkar Dada</dt><dd>{shot ? `${n1(Number(shot.chest_cm))} cm` : "-"}</dd></div>
                  <div><dt>Lingkar Perut</dt><dd>{shot ? `${n1(Number(shot.waist_cm))} cm` : "-"}</dd></div>
                  <div>
                    <dt>BMI</dt>
                    <dd className={bmiValue !== null && isBmiRisky(bmiValue) ? "adm-bmi-warn" : undefined}>
                      {bmiValue !== null ? `${bmiText(bmiValue)} (${bmiCategory(bmiValue)})` : "-"}
                    </dd>
                  </div>
                  <div>
                    <dt>Keluhan atau cedera</dt>
                    <dd>
                      {!shot ? "Belum mengisi screening" : shot.notes ? shot.notes : "Tidak ada yang dicatat"}
                    </dd>
                  </div>
                </dl>
              )}

              <h3 className="cp-sub">Plan khusus yang sudah ada</h3>
              {!loadingDetail && existing.length === 0 && <p className="muted">Belum ada.</p>}
              {existing.length > 0 && (
                <ul className="cp-existing">
                  {existing.map((p) => (
                    <li key={p.id}>
                      <div>
                        <strong>{DAYS_LONG[p.day_of_week]}</strong>
                        <span>{p.title}</span>
                        {p.ends_on && <span>Sampai {dateText(p.ends_on)}</span>}
                      </div>
                      <button type="button" className="mg-del" onClick={() => removePlan(p)} aria-label={`Hapus plan ${p.title} hari ${DAYS_LONG[p.day_of_week]}`}>
                        Hapus
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="adm-hint">Plan baru menggantikan plan di hari yang sama.</p>
            </>
          )}
        </aside>

        <form className="cp-card" onSubmit={submit} noValidate>
          <div className="cp-row2">
            <div className="field">
              <label htmlFor="cp-name">Nama Plan</label>
              <input id="cp-name" placeholder="Program Turun Berat Badan" maxLength={80}
                value={planName} onChange={(e) => setPlanName(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="cp-weeks">Durasi Program (minggu)</label>
              <input id="cp-weeks" type="number" inputMode="numeric" min={1} max={52}
                value={weeks} onChange={(e) => setWeeks(e.target.value)} />
            </div>
          </div>

          <div className="field">
            <span id="cp-days" className="cp-label">Hari Latihan</span>
            <div className="chips" role="group" aria-labelledby="cp-days">
              {DAYS.map((d, i) => (
                <button key={d} type="button" className="chip" aria-pressed={days.includes(i + 1)}
                  onClick={() => setDays((l) => (l.includes(i + 1) ? l.filter((x) => x !== i + 1) : [...l, i + 1]))}>
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <span id="cp-list" className="cp-label">Daftar Gerakan</span>
            {items.length === 0 ? (
              <p className="muted">Belum ada gerakan. Pilih Tambah Gerakan untuk memulai.</p>
            ) : (
              <ol className="cp-items" aria-labelledby="cp-list">
                {items.map((it, i) => {
                  const name = moveById.get(it.moveId)?.name ?? "Gerakan";
                  return (
                    <li key={`${it.moveId}-${i}`} className="cp-item">
                      <span className="cp-item-name">{i + 1}. {name}</span>
                      <div className="cp-item-fields">
                        <label className="cp-num">
                          <span>Set</span>
                          <input type="number" inputMode="numeric" min={1} max={10} value={it.sets}
                            onChange={(e) => patchItem(i, { sets: e.target.value })} />
                        </label>
                        <label className="cp-num">
                          <span>Detik</span>
                          <input type="number" inputMode="numeric" min={5} max={600} value={it.dur}
                            onChange={(e) => patchItem(i, { dur: e.target.value })} />
                        </label>
                        <label className="cp-num">
                          <span>Istirahat</span>
                          <input type="number" inputMode="numeric" min={0} max={300} value={it.rest}
                            onChange={(e) => patchItem(i, { rest: e.target.value })} />
                        </label>
                        <div className="cp-item-btns">
                          <button type="button" className="cp-mini" disabled={i === 0}
                            onClick={() => moveItem(i, -1)} aria-label={`Naikkan ${name}`}>Naik</button>
                          <button type="button" className="cp-mini" disabled={i === items.length - 1}
                            onClick={() => moveItem(i, 1)} aria-label={`Turunkan ${name}`}>Turun</button>
                          <button type="button" className="cp-mini danger"
                            onClick={() => removeItem(i)} aria-label={`Hapus ${name} dari plan`}>Hapus</button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            <button type="button" className="ghost cp-add" onClick={openPicker}>+ Tambah Gerakan</button>
          </div>

          {items.length > 0 && (
            <p className="adm-sum" aria-live="polite">
              Sekitar {Math.max(1, Math.ceil(calc.sec / 60))} menit dan {Math.round(calc.kcal)} kkal per sesi
              {days.length > 0 && `, ${days.length} hari per minggu`}
            </p>
          )}

          <div className="cp-foot">
            <div className="field cp-note">
              <label htmlFor="cp-notes">Catatan untuk user</label>
              <textarea id="cp-notes" rows={2} maxLength={500} value={notes}
                placeholder="Contoh: Fokus ke teknik, istirahat 15 detik."
                onChange={(e) => setNotes(e.target.value)} />
            </div>
            <button type="submit" className="submit" disabled={saving}>
              {saving ? "Menyimpan..." : "Simpan & Tugaskan"}
            </button>
          </div>

          {msg && (
            <p className={msg.ok ? "notice ok" : "error"} role={msg.ok ? "status" : "alert"}>
              {msg.text}
            </p>
          )}
        </form>
      </div>

      <dialog ref={pickerRef} className="mg-dialog" aria-labelledby="cp-pick-title">
        <div className="cp-pick">
          <h2 id="cp-pick-title">Tambah gerakan</h2>
          <label className="sr-only" htmlFor="cp-pq">Cari gerakan</label>
          <input id="cp-pq" className="mg-search" type="search" placeholder="Cari gerakan..."
            value={pickQuery} onChange={(e) => setPickQuery(e.target.value)} />

          {moves.length === 0 ? (
            <p className="muted">Master gerakan masih kosong. Tambahkan dulu di menu Master Gerakan.</p>
          ) : pickList.length === 0 ? (
            <p className="muted">Tidak ada gerakan yang cocok.</p>
          ) : (
            <ul className="cp-pick-list">
              {pickList.map((m) => {
                const added = items.some((it) => it.moveId === m.id);
                return (
                  <li key={m.id}>
                    <div>
                      <strong>{m.name}</strong>
                      <span>{m.categories.length ? m.categories.map(categoryLabel).join(", ") : "Tanpa kategori"}</span>
                      <span>{m.default_duration_sec} dtk, {n1(Number(m.kcal_per_min))} kkal per menit</span>
                    </div>
                    <button type="button" className="mg-edit" disabled={added} onClick={() => addMove(m)}>
                      {added ? "Sudah ada" : "Tambah"}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="actions">
            <button type="button" className="submit" onClick={() => pickerRef.current?.close()}>Selesai</button>
          </div>
        </div>
      </dialog>
    </>
  );
}
