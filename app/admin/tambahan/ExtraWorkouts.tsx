"use client";

import { useEffect, useMemo, useState } from "react";
import ImageUpload from "@/components/ImageUpload";
import LevelBolts from "@/components/LevelBolts";
import MoveListEditor, {
  itemsPayload, summarize, validateItems, type Item, type LibMove,
} from "@/components/MoveListEditor";
import { CATEGORIES, LEVELS, categoryLabel, levelLabel } from "@/lib/health";
import { createClient } from "@/lib/supabase/client";

type Extra = {
  id: string; title: string; categories: string[]; level: number | null;
  duration_min: number; calories_est: number; image_url: string | null;
  schedule_exercises: { count: number }[] | null;
};
type Row = { position: number; name: string; sets: number; duration_sec: number; rest_sec: number };
type Msg = { ok: boolean; text: string };

const COLS = "id,title,categories,level,duration_min,calories_est,image_url,schedule_exercises(count)";
const bad = (text: string): Msg => ({ ok: false, text });
const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

async function fetchExtras() {
  return createClient()
    .from("trainer_schedules")
    .select(COLS)
    .eq("kind", "extra")
    .order("level")
    .order("title");
}

export default function ExtraWorkouts() {
  const [extras, setExtras] = useState<Extra[]>([]);
  const [moves, setMoves] = useState<LibMove[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [cats, setCats] = useState<string[]>([]);
  const [level, setLevel] = useState(1);
  const [image, setImage] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [warn, setWarn] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg | null>(null);

  const byId = useMemo(() => new Map(moves.map((m) => [m.id, m])), [moves]);

  useEffect(() => {
    (async () => {
      const [x, m] = await Promise.all([
        fetchExtras(),
        createClient()
          .from("exercise_library")
          .select("id,name,categories,default_duration_sec,default_rest_sec,kcal_per_min")
          .order("name"),
      ]);
      if (x.error || m.error) {
        setMsg(bad("Data belum bisa dimuat. Pastikan admin_v2.sql, admin_v3.sql, dan admin_v4.sql sudah dijalankan di Supabase."));
      }
      setExtras((x.data ?? []) as unknown as Extra[]);
      setMoves((m.data ?? []) as LibMove[]);
      setLoaded(true);
    })();
  }, []);

  function openNew() {
    setEditId(null); setTitle(""); setCats([]); setLevel(1); setImage("");
    setItems([]); setWarn(null); setFormError(null); setMsg(null);
    setFormOpen(true);
  }

  async function openEdit(x: Extra) {
    setMsg(null);
    setBusyId(x.id);
    const { data, error } = await createClient()
      .from("schedule_exercises")
      .select("position,name,sets,duration_sec,rest_sec")
      .eq("schedule_id", x.id)
      .order("position");
    setBusyId(null);
    if (error) return setMsg(bad("Daftar gerakan latihan ini belum bisa dimuat."));

    // Gerakan di jadwal adalah salinan, jadi dicocokkan ke master gerakan lewat nama
    const byName = new Map(moves.map((m) => [m.name.toLowerCase(), m]));
    const next: Item[] = [];
    const missing: string[] = [];
    for (const r of (data ?? []) as Row[]) {
      const m = byName.get(r.name.toLowerCase());
      if (m) next.push({ moveId: m.id, sets: String(r.sets), dur: String(r.duration_sec), rest: String(r.rest_sec) });
      else missing.push(r.name);
    }
    setEditId(x.id); setTitle(x.title); setCats(x.categories); setLevel(x.level ?? 1);
    setImage(x.image_url ?? ""); setItems(next); setFormError(null);
    setWarn(
      missing.length
        ? `Gerakan berikut sudah tidak ada di master gerakan dan akan dihapus jika Anda menyimpan: ${missing.join(", ")}.`
        : null
    );
    setFormOpen(true);
  }

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    const name = title.trim();
    if (!name) return setFormError("Nama latihan wajib diisi.");
    if (name.length > 80) return setFormError("Nama latihan maksimal 80 karakter.");
    if (!cats.length) return setFormError("Pilih minimal satu fokus tubuh.");
    const itemError = validateItems(items, byId);
    if (itemError) return setFormError(itemError);

    setSaving(true);
    const { error } = await createClient().rpc("save_extra_workout", {
      p_id: editId,
      p_title: name,
      p_categories: CATEGORIES.filter((c) => cats.includes(c)),
      p_level: level,
      p_image_url: image.trim() || null,
      p_items: itemsPayload(items),
    });
    setSaving(false);
    if (error) return setFormError(`Latihan belum tersimpan: ${error.message}`);

    const fresh = await fetchExtras();
    setExtras((fresh.data ?? []) as unknown as Extra[]);
    setMsg({ ok: true, text: `Latihan "${name}" ${editId ? "diperbarui" : "ditambahkan"} dan langsung tersedia untuk semua user.` });
    setFormOpen(false);
  }

  async function remove(x: Extra) {
    if (busyId) return;
    if (!window.confirm(`Hapus latihan "${x.title}"?\n\nRiwayat latihan user tetap tersimpan.`)) return;
    setBusyId(x.id);
    setMsg(null);
    const { error } = await createClient().from("trainer_schedules").delete().eq("id", x.id).eq("kind", "extra");
    setBusyId(null);
    if (error) return setMsg(bad(`Latihan "${x.title}" belum terhapus. Coba lagi.`));
    setExtras((l) => l.filter((e) => e.id !== x.id));
    setMsg({ ok: true, text: `Latihan "${x.title}" dihapus.` });
  }

  if (!loaded) return <p className="muted">Memuat data...</p>;

  if (formOpen) {
    const calc = summarize(items, byId);
    return (
      <>
        <h1 className="adm-title">{editId ? "Ubah latihan tambahan" : "Buat latihan tambahan"}</h1>
        <form className="cp-card xw-form" onSubmit={save} noValidate>
          <div className="field">
            <label htmlFor="xw-title">Nama latihan</label>
            <input id="xw-title" placeholder="Otot perut Pemula" maxLength={80}
              value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>

          <div className="field">
            <span id="xw-focus" className="cp-label">Fokus tubuh</span>
            <div className="chips" role="group" aria-labelledby="xw-focus">
              {CATEGORIES.map((c) => (
                <button key={c} type="button" className="chip" aria-pressed={cats.includes(c)}
                  onClick={() => setCats(toggle(cats, c))}>
                  {categoryLabel(c)}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <span id="xw-level" className="cp-label">Tingkat</span>
            <div className="chips" role="group" aria-labelledby="xw-level">
              {LEVELS.map((l) => (
                <button key={l.value} type="button" className="chip" aria-pressed={level === l.value}
                  onClick={() => setLevel(l.value)}>
                  {l.label}
                </button>
              ))}
            </div>
          </div>

          <ImageUpload label="Gambar sampul (opsional)" value={image} onChange={setImage} folder="extra" />

          <div className="field">
            <span id="xw-moves" className="cp-label">Daftar gerakan</span>
            <MoveListEditor moves={moves} items={items} onChange={setItems} labelId="xw-moves" />
          </div>

          {items.length > 0 && (
            <p className="adm-sum" aria-live="polite">
              Sekitar {Math.max(1, Math.ceil(calc.sec / 60))} menit dan {Math.round(calc.kcal)} kkal per sesi
            </p>
          )}
          {warn && <p className="error" role="status">{warn}</p>}
          {formError && <p className="error" role="alert">{formError}</p>}

          <div className="actions">
            <button type="submit" className="submit xw-save" disabled={saving}>
              {saving ? "Menyimpan..." : "Simpan latihan"}
            </button>
            <button type="button" className="ghost" disabled={saving} onClick={() => setFormOpen(false)}>
              Batal
            </button>
          </div>
        </form>
      </>
    );
  }

  return (
    <>
      <div className="mg-head">
        <h1 className="adm-title">Latihan Tambahan</h1>
        <button type="button" className="mg-add" onClick={openNew}>+ Buat Latihan</button>
      </div>
      <p className="muted xw-lead">
        Latihan di sini muncul di dashboard semua user sebagai pilihan ekstra di luar jadwal mingguan.
      </p>

      {msg && (
        <p className={msg.ok ? "notice ok" : "error"} role={msg.ok ? "status" : "alert"}>{msg.text}</p>
      )}

      {extras.length === 0 ? (
        <p className="muted">Belum ada latihan tambahan. Pilih Buat Latihan untuk membuat yang pertama.</p>
      ) : (
        <ul className="xw-grid">
          {extras.map((x) => (
            <li key={x.id} className="xw-card xw-admin">
              <div className="xw-link">
                <span className="xw-thumb">
                  {x.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={x.image_url} alt="" loading="lazy" />
                  ) : (
                    <svg width="34" height="38" viewBox="0 0 14 16" aria-hidden="true"><path d="M8 0 1 9h5l-1 7 8-10H8z" fill="#fff" /></svg>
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
                  <span className="mg-actions xw-btns">
                    <button type="button" className="mg-edit" disabled={busyId === x.id} onClick={() => openEdit(x)}
                      aria-label={`Ubah ${x.title}`}>Edit</button>
                    <button type="button" className="mg-del" disabled={busyId === x.id} onClick={() => remove(x)}
                      aria-label={`Hapus ${x.title}`}>Hapus</button>
                  </span>
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
