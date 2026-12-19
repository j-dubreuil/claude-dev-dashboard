import { Suspense } from "react";
import { Dashboard } from "@/components/Dashboard";
import { getDashboard } from "@/lib/dashboard";

// Rendu à la demande : les données viennent du cache « github » (voir lib/dashboard.ts).
export const dynamic = "force-dynamic";

async function DashboardData() {
  const data = await getDashboard();
  return <Dashboard data={data} />;
}

function Skeleton() {
  return (
    <div className="mx-auto w-full max-w-7xl animate-pulse px-4 py-8 sm:px-6 lg:px-8">
      <div className="h-4 w-28 rounded bg-[var(--surface-2)]" />
      <div className="mt-3 h-9 w-72 rounded bg-[var(--surface-2)]" />
      <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-28 rounded-2xl bg-[var(--surface)]" />
        ))}
      </div>
      <div className="mt-6 h-64 rounded-2xl bg-[var(--surface)]" />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Skeleton />}>
      <DashboardData />
    </Suspense>
  );
}
