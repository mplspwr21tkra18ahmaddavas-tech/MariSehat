import { levelLabel } from "@/lib/health";

// Tiga ikon petir; yang terisi menunjukkan tingkat. Teks tingkat tetap dibaca pembaca layar.
export default function LevelBolts({ level }: { level: number | null }) {
  const filled = level ?? 0;
  return (
    <span className="bolts" role="img" aria-label={`Tingkat ${levelLabel(level)}`}>
      {[1, 2, 3].map((i) => (
        <svg key={i} width="14" height="16" viewBox="0 0 14 16" aria-hidden="true">
          <path d="M8 0 1 9h5l-1 7 8-10H8z" fill={i <= filled ? "var(--brand)" : "var(--line)"} />
        </svg>
      ))}
    </span>
  );
}

