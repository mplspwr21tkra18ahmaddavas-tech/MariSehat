"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import MediaUpload from "@/components/MediaUpload";
import { CATEGORIES, categoryLabel } from "@/lib/health";
import { createClient } from "@/lib/supabase/client";

type Move = {
  id: string;
  name: string;
  categories: string[];
  default_duration_sec: number;
  default_rest_sec: number;
  kcal_per_min: number;
  media_url: string | null;
  tips: string | null;
};
type Draft = {
  name: string;
  categories: string[];
  duration: string;
  rest: string;
  kcal: string;
  media: string;
  tips: string;
};

const COLS = "id,name,categories,default_duration_sec,default_rest_sec,kcal_per_min,media_url,tips";
const EMPTY: Draft = { name: "", categories: [], duration: "30", rest: "10", kcal: "6", media: "", tips: "" };
const FILTERS = [{ key: "semua", label: "Semua" }, ...CATEGORIES.map((c) => ({ key: c, label: categoryLabel(c) }))];

const num = (s: string) => parseFloat(s.replace(",", "."));
const nf = (v: number) => v.toLocaleString("id-ID", { maximumFractionDigits: 1 });
const sortMoves = (l: Move[]) => [...l].sort((a, b) => a.name.localeCompare(b.name, "id"));
const toggle = (list: string[], v: string) =>
  list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

// Memeriksa isian formulir; nilai di sini juga dijaga oleh check constraint di database
function parseDraft(d: Draft) {
  const name = d.name.trim();
  if (!name) return { error: "Nama gerakan wajib diisi." };
  if (name.length > 60) return { error: "Nama gerakan maksimal 60 karakter." };
  if (!d.categories.length) return { error: "Pilih minimal satu kategori." };
  const dur = num(d.duration);
  const rest = num(d.rest);
  const kcal = num(d.kcal);
  if (!Number.isInteger(dur) || dur < 5 || dur > 600) return { error: "Durasi gerakan harus bilangan bulat antara 5 dan 600 detik." };
  if (!Number.isInteger(rest) || rest < 0 || rest > 300) return { error: "Waktu istirahat harus bilangan bulat antara 0 dan 300 detik." };
  if (Number.isNaN(kcal) || kcal <= 0 || kcal > 30) return { error: "Kalori per menit harus lebih dari 0 dan paling banyak 30." };
  const media = d.media.trim();
  if (media && !/^https:\/\/\S+$/i.test(media)) return { error: "Tautan gambar atau video harus diawali https://" };
  const tips = d.tips.trim();
  if (tips.length > 300) return { error: "Tips maksimal 300 karakter." };
  return {
    row: {
      name,
      categories: CATEGORIES.filter((c) => d.categories.includes(c)),
      default_duration_sec: dur,
      default_rest_sec: rest,
      kcal_per_min: kcal,
      media_url: media || null,
      tips: tips || null,
    },
  };
}

export default function MasterGerakan() {
  const [moves, setMoves] = useState<Move[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState("semua");
  const [editing, setEditing] = useState<Move | "new" | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    (async () => {
      const res = await createClient().from("exercise_library").select(COLS).order("name");
      if (res.error) {
        setMsg({ ok: false, text: "Data belum bisa dimuat. Pastikan admin.sql dan admin_v2.sql sudah dijalankan di Supabase." });
      }
      setMoves(sortMoves((res.data ?? []) as Move[]));
      setLoaded(true);
    })();
  }, []);

  // Dialog bawaan browser: fokus terkunci di dalam dialog dan tombol Esc menutupnya
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (editing && !dlg.open) dlg.showModal();
    if (!editing && dlg.open) dlg.close();
  }, [editing]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return moves.filter(
      (m) => (cat === "semua" || m.categories.includes(cat)) && (!q || m.name.toLowerCase().includes(q))
    );
  }, [moves, query, cat]);

  function openNew() {
    setDraft(EMPTY);
    setFormError(null);
    setMsg(null);
    setEditing("new");
  }

  function openEdit(m: Move) {
    setDraft({
      name: m.name,
      categories: m.categories,
      duration: String(m.default_duration_sec),
      rest: String(m.default_rest_sec),
      kcal: String(m.kcal_per_min),
      media: m.media_url ?? "",
      tips: m.tips ?? "",
    });
    setFormError(null);
    setMsg(null);
    setEditing(m);
  }

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    const parsed = parseDraft(draft);
    if ("error" in parsed) return setFormError(parsed.error ?? "Data tidak valid");
    if (!editing) return;

    setSaving(true);
    const table = createClient().from("exercise_library");
    const res =
      editing === "new"
        ? await table.insert(parsed.row).select(COLS).single()
        : await table.update(parsed.row).eq("id", editing.id).select(COLS).single();
    setSaving(false);

    if (res.error || !res.data) {
      setFormError(
        res.error?.code === "23505"
          ? "Nama gerakan itu sudah ada. Gunakan nama lain."
          : "Gerakan belum tersimpan. Periksa koneksi lalu coba lagi."
      );
      return;
    }
    const saved = res.data as Move;
    setMoves((prev) => sortMoves(editing === "new" ? [...prev, saved] : prev.map((m) => (m.id === saved.id ? saved : m))));
    setMsg({ ok: true, text: editing === "new" ? `Gerakan "${saved.name}" ditambahkan.` : `Gerakan "${saved.name}" diperbarui.` });
    setEditing(null);
  }

  async function remove(m: Move) {
    if (busyId) return;
    const sure = window.confirm(
      `Hapus gerakan "${m.name}" dari master?\n\nJadwal yang sudah dibuat sebelumnya tidak berubah.`
    );
    if (!sure) return;
    setBusyId(m.id);
    setMsg(null);
    const { error } = await createClient().from("exercise_library").delete().eq("id", m.id);
    setBusyId(null);
    if (error) return setMsg({ ok: false, text: `Gerakan "${m.name}" belum terhapus. Coba lagi.` });
    setMoves((prev) => prev.filter((x) => x.id !== m.id));
    setMsg({ ok: true, text: `Gerakan "${m.name}" dihapus.` });
  }

  if (!loaded) return <p className="muted">Memuat data...</p>;

  const isNew = editing === "new";
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  return (
    <>
      <div className="mg-head">
        <h1 className="adm-title">Master Gerakan Latihan</h1>
        <button type="button" className="mg-add" onClick={openNew}>
          + Tambah Gerakan
        </button>
      </div>

      <label className="sr-only" htmlFor="mg-q">Cari gerakan</label>
      <input
        id="mg-q"
        className="mg-search"
        type="search"
        placeholder="Cari gerakan..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      <div className="chips mg-chips" role="group" aria-label="Filter kategori">
        {FILTERS.map((f) => (
          <button key={f.key} type="button" className="chip" aria-pressed={cat === f.key} onClick={() => setCat(f.key)}>
            {f.label}
          </button>
        ))}
      </div>

      {msg && (
        <p className={msg.ok ? "notice ok" : "error"} role={msg.ok ? "status" : "alert"}>
          {msg.text}
        </p>
      )}

      <div className="adm-scroll">
        <table className="adm-table mg-table">
          <caption className="sr-only">Daftar gerakan latihan</caption>
          <thead>
            <tr>
              <th>Nama Gerakan</th>
              <th>Kategori</th>
              <th>Durasi</th>
              <th>Kalori/menit</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td colSpan={5} className="muted">
                  {moves.length === 0
                    ? "Belum ada gerakan. Pilih Tambah Gerakan untuk membuat yang pertama."
                    : "Tidak ada gerakan yang cocok dengan pencarian atau filter."}
                </td>
              </tr>
            )}
            {shown.map((m) => (
              <tr key={m.id}>
                <td>{m.name}</td>
                <td>{m.categories.length ? m.categories.map(categoryLabel).join(", ") : "-"}</td>
                <td>{m.default_duration_sec} dtk</td>
                <td>{nf(Number(m.kcal_per_min))}</td>
                <td>
                  <div className="mg-actions">
                    <button type="button" className="mg-edit" onClick={() => openEdit(m)} aria-label={`Ubah ${m.name}`}>
                      Edit
                    </button>
                    <button
                      type="button"
                      className="mg-del"
                      onClick={() => remove(m)}
                      disabled={busyId === m.id}
                      aria-label={`Hapus ${m.name}`}
                    >
                      Hapus
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mg-count" aria-live="polite">
        Menampilkan {shown.length} dari {moves.length} gerakan
      </p>

      <dialog ref={dialogRef} className="mg-dialog" aria-labelledby="mg-title" onClose={() => setEditing(null)}>
        <form onSubmit={save} noValidate>
          <h2 id="mg-title">{isNew ? "Tambah gerakan" : "Ubah gerakan"}</h2>

          <div className="field">
            <label htmlFor="mg-name">Nama gerakan</label>
            <input id="mg-name" value={draft.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} />
          </div>

          <div className="field">
            <span id="mg-cat">Kategori</span>
            <div className="chips" role="group" aria-labelledby="mg-cat">
              {CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="chip"
                  aria-pressed={draft.categories.includes(c)}
                  onClick={() => set({ categories: toggle(draft.categories, c) })}
                >
                  {categoryLabel(c)}
                </button>
              ))}
            </div>
          </div>

          <div className="mg-grid3">
            <div className="field">
              <label htmlFor="mg-dur">Durasi (detik)</label>
              <input id="mg-dur" type="number" inputMode="numeric" min={5} max={600} value={draft.duration}
                onChange={(e) => set({ duration: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="mg-rest">Istirahat (detik)</label>
              <input id="mg-rest" type="number" inputMode="numeric" min={0} max={300} value={draft.rest}
                onChange={(e) => set({ rest: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="mg-kcal">Kalori per menit</label>
              <input id="mg-kcal" type="number" inputMode="decimal" step="0.1" min={0.1} max={30} value={draft.kcal}
                onChange={(e) => set({ kcal: e.target.value })} />
            </div>
          </div>

          <MediaUpload
            label="Gambar, GIF, atau video gerakan (opsional)"
            value={draft.media}
            onChange={(url) => set({ media: url })}
            folder="gerakan"
          />

          <div className="field">
            <label htmlFor="mg-media">Atau tempel tautan (https://)</label>
            <input id="mg-media" type="url" inputMode="url" placeholder="https://..." value={draft.media}
              onChange={(e) => set({ media: e.target.value })} />
          </div>

          <div className="field">
            <label htmlFor="mg-tips">Tips gerakan (opsional)</label>
            <textarea id="mg-tips" rows={3} maxLength={300} value={draft.tips}
              onChange={(e) => set({ tips: e.target.value })} />
          </div>

          <p className="adm-hint">
            Gambar, video, dan tips langsung ikut berubah di semua jadwal. Durasi, istirahat, dan kalori hanya berlaku untuk plan yang dibuat sesudahnya.
          </p>

          {formError && <p className="error" role="alert">{formError}</p>}

          <div className="actions">
            <button type="submit" className="submit" disabled={saving}>
              {saving ? "Menyimpan..." : isNew ? "Simpan gerakan" : "Simpan perubahan"}
            </button>
            <button type="button" className="ghost" disabled={saving} onClick={() => setEditing(null)}>
              Batal
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
