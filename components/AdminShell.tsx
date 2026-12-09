"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

// soon: halaman belum dibuat, tampil nonaktif agar tidak menuju 404
const TABS = [
  { href: "/admin", label: "Data User", soon: false },
  { href: "/admin/gerakan", label: "Master Gerakan", soon: false },
  { href: "/admin/plan", label: "Custom Plan", soon: false },
  { href: "/admin/tambahan", label: "Latihan Tambahan", soon: false },
];

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [ready, setReady] = useState(false);

  // Hanya untuk UX. Keamanan sebenarnya ada di RLS dan fungsi is_admin() di database.
  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) return router.replace("/login");
      const { data: p } = await supabase.from("profiles").select("role").eq("id", data.user.id).single();
      if (p?.role !== "admin") return router.replace("/dashboard");
      setReady(true);
    })();
  }, [router]);

  async function logout() {
    await createClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="adm">
      <header className="adm-top">
        <strong className="adm-logo">MariSehat</strong>
        <nav aria-label="Menu admin">
          {TABS.map((t) =>
            t.soon ? (
              <span key={t.href} className="adm-tab" aria-disabled="true" title="Segera hadir">{t.label}</span>
            ) : (
              <Link key={t.href} className="adm-tab" href={t.href} aria-current={path === t.href ? "page" : undefined}>
                {t.label}
              </Link>
            )
          )}
        </nav>
        <div className="adm-user">
          <span className="adm-avatar" aria-hidden="true" />
          Admin
          <button type="button" className="adm-out" onClick={logout}>Keluar</button>
        </div>
      </header>
      <main className="adm-main">
        {!ready && <p className="muted">Memeriksa akses...</p>}
        <div hidden={!ready}>{children}</div>
        </main>
    </div>
  );
}