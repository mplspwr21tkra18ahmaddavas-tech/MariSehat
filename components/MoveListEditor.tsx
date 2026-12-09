"use client";

import { useMemo, useRef, useState } from "react";
import { categoryLabel, kcalFor } from "@/lib/health";

export type LibMove = {
  id: string; name: string; categories: string[];
  default_duration_sec: number; default_rest_sec: number; kcal_per_min: number;
};
// Isian disimpan sebagai teks agar kolom bisa dikosongkan saat mengetik
export type Item = { moveId: string; sets: string; dur: string; rest: string };

const num = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(",", ".")));
const isInt = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max;
const n1 = (v: number) => v.toLocaleString("id-ID", { maximumFractionDigits: 1 });

// Perkiraan durasi (detik) dan kalori per sesi. Rumusnya sama dengan fungsi di database.
export function summarize(items: Item[], byId: Map<string, LibMove>) {
  return items.reduce(
    (a, it) => {
      const m = byId.get(it.moveId);
      const s = num(it.sets), d = num(it.dur), r = num(it.rest);
      if (!m || ![s, d, r].every(Number.isFinite)) return a;
      return { sec: a.sec + s * (d + r), kcal: a.kcal + s * kcalFor(d, Number(m.kcal_per_min)) };
    },
    { sec: 0, kcal: 0 }
  );
}

// Mengembalikan pesan kesalahan pertama, atau null jika semua isian benar
export function validateItems(items: Item[], byId: Map<string, LibMove>): string | null {
  if (!items.length) return "Tambahkan minimal satu gerakan.";
  for (let i = 0; i < items.length; i++) {
    const label = byId.get(items[i].moveId)?.name ?? `Gerakan ${i + 1}`;
    if (!isInt(num(items[i].sets), 1, 10)) return `${label}: jumlah set harus 1 sampai 10.`;
    if (!isInt(num(items[i].dur), 5, 600)) return `${label}: durasi harus 5 sampai 600 detik.`;
    if (!isInt(num(items[i].rest), 0, 300)) return `${label}: istirahat harus 0 sampai 300 detik.`;
  }
  return null;
}

export const itemsPayload = (items: Item[]) =>
  items.map((it) => ({
    move_id: it.moveId,
    sets: num(it.sets),
    duration_sec: num(it.dur),
    rest_sec: num(it.rest),
  }));

type Props = { moves: LibMove[]; items: Item[]; onChange: (items: Item[]) => void; labelId: string };

export default function MoveListEditor({ moves, items, onChange, labelId }: Props) {
  const [query, setQuery] = useState("");
  const pickerRef = useRef<HTMLDialogElement>(null);
  const byId = useMemo(() => new Map(moves.map((m) => [m.id, m])), [moves]);
  const pickList = useMemo(() => {
    const q = query.trim().toLowerCase();
    return moves.filter((m) => !q || m.name.toLowerCase().includes(q));
  }, [moves, query]);

  const patch = (i: number, p: Partial<Item>) => onChange(items.map((it, idx) => (idx === i ? { ...it, ...p } : it)));
  const remove = (i: number) => onChange(items.filter((_, idx) => idx !== i));
  const swap = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const add = (m: LibMove) =>
    onChange([...items, { moveId: m.id, sets: "3", dur: String(m.default_duration_sec), rest: String(m.default_rest_sec) }]);

  return (
    <>
      {items.length === 0 ? (
        <p className="muted">Belum ada gerakan. Pilih Tambah Gerakan untuk memulai.</p>
      ) : (
        <ol className="cp-items" aria-labelledby={labelId}>
          {items.map((it, i) => {
            const name = byId.get(it.moveId)?.name ?? "Gerakan";
            return (
              <li key={`${it.moveId}-${i}`} className="cp-item">
                <span className="cp-item-name">{i + 1}. {name}</span>
                <div className="cp-item-fields">
                  <label className="cp-num">
                    <span>Set</span>
                    <input type="number" inputMode="numeric" min={1} max={10} value={it.sets}
                      onChange={(e) => patch(i, { sets: e.target.value })} />
                  </label>
                  <label className="cp-num">
                    <span>Detik</span>
                    <input type="number" inputMode="numeric" min={5} max={600} value={it.dur}
                      onChange={(e) => patch(i, { dur: e.target.value })} />
                  </label>
                  <label className="cp-num">
                    <span>Istirahat</span>
                    <input type="number" inputMode="numeric" min={0} max={300} value={it.rest}
                      onChange={(e) => patch(i, { rest: e.target.value })} />
                  </label>
                  <div className="cp-item-btns">
                    <button type="button" className="cp-mini" disabled={i === 0} onClick={() => swap(i, -1)}
                      aria-label={`Naikkan ${name}`}>Naik</button>
                    <button type="button" className="cp-mini" disabled={i === items.length - 1} onClick={() => swap(i, 1)}
                      aria-label={`Turunkan ${name}`}>Turun</button>
                    <button type="button" className="cp-mini danger" onClick={() => remove(i)}
                      aria-label={`Hapus ${name} dari daftar`}>Hapus</button>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <button type="button" className="ghost cp-add"
        onClick={() => { setQuery(""); pickerRef.current?.showModal(); }}>
        + Tambah Gerakan
      </button>

      <dialog ref={pickerRef} className="mg-dialog" aria-labelledby={`${labelId}-pick`}>
        <div className="cp-pick">
          <h2 id={`${labelId}-pick`}>Tambah gerakan</h2>
          <label className="sr-only" htmlFor={`${labelId}-q`}>Cari gerakan</label>
          <input id={`${labelId}-q`} className="mg-search" type="search" placeholder="Cari gerakan..."
            value={query} onChange={(e) => setQuery(e.target.value)} />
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
                    <button type="button" className="mg-edit" disabled={added} onClick={() => add(m)}>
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
