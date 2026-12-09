import { Suspense } from "react";
import CustomPlan from "./CustomPlan";

export const metadata = { title: "Custom Plan | MariSehat" };

type Search = Promise<{ user?: string | string[] }>;

// searchParams baru diketahui saat halaman diminta, jadi dibaca di dalam <Suspense>
async function PlanLoader({ searchParams }: { searchParams: Search }) {
  const { user } = await searchParams;
  return <CustomPlan initialUserId={typeof user === "string" ? user : null} />;
}

export default function PlanPage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<p className="muted">Memuat data...</p>}>
      <PlanLoader searchParams={searchParams} />
    </Suspense>
  );
}
