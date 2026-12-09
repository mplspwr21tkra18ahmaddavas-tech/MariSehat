// Bunyi sederhana untuk sesi latihan (Web Audio API, tanpa file audio).
// AudioContext dibuat saat pertama dipakai; browser mungkin menahannya sampai ada interaksi
// pengguna, karena itu resumeAudio() dipanggil dari klik/tekan pertama.
let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
  }
  return ctx;
}

export function resumeAudio() {
  const c = getCtx();
  if (c && c.state === "suspended") c.resume().catch(() => {});
}

function tone(freq: number, startOffset: number, durMs: number, vol = 0.18) {
  const c = getCtx();
  if (!c || c.state !== "running") return;
  const t0 = c.currentTime + startOffset;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = "sine";
  osc.frequency.value = freq;
  // Naik dan turun halus agar tidak berbunyi "klik"
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + durMs / 1000);
  osc.connect(gain).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + durMs / 1000 + 0.05);
}

/** Detik 3-2-1 sebelum fase berganti */
export const tick = () => tone(880, 0, 120);
/** Gerakan dimulai */
export const go = () => tone(1318, 0, 350, 0.22);
/** Waktu istirahat dimulai */
export const rest = () => {
  tone(659, 0, 160);
  tone(523, 0.18, 220);
};
/** Latihan selesai */
export const finish = () => {
  tone(523, 0, 180);
  tone(659, 0.2, 180);
  tone(784, 0.4, 180);
  tone(1047, 0.6, 450, 0.22);
};
