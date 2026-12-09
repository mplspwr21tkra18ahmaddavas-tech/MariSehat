import { Suspense } from "react";
import WorkoutSession from "./WorkoutSession";

export const metadata = { title: "Latihan | MariSehat" };

// params baru diketahui saat halaman diminta, jadi dibaca di dalam <Suspense>
async function SessionLoader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <WorkoutSession id={id} />;
}

export default function LatihanPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="screen-wrap">
          <p className="muted">Memuat latihan...</p>
        </main>
      }
    >
      <SessionLoader params={params} />
    </Suspense>
  );
}