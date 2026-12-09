// Panel merek untuk halaman masuk dan daftar
export default function BrandPanel() {
  return (
    <section className="brand" aria-label="Tentang MariSehat">
      <span className="brand-badge">
        <svg width="14" height="16" viewBox="0 0 14 16" aria-hidden="true">
          <path d="M8 0 1 9h5l-1 7 8-10H8z" fill="#ff8a1f" />
        </svg>
        Workout di rumah
      </span>
      <h1 className="brand-name">
        Mari<span>Sehat</span>
      </h1>
      <p className="brand-text">
        Latihan di rumah, tanpa alat, tanpa ribet. Mulai dari 10 menit sehari.
      </p>
      <ul className="brand-points">
        <li><span className="dot" aria-hidden="true">🏠</span>Cukup di ruang tamu, tanpa alat</li>
        <li><span className="dot" aria-hidden="true">⏱️</span>Timer dan panduan gerakan jelas</li>
        <li><span className="dot" aria-hidden="true">📈</span>Pantau kalori dan kemajuan tubuh</li>
      </ul>
    </section>
  );
}
