"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const NAV = [
  { key: "latihan", href: "/dashboard", label: "Latihan" },
  { key: "kemajuan", href: "/kemajuan", label: "Kemajuan" },
  { key: "riwayat", href: "/riwayat", label: "Riwayat" },
];

export default function AppShell({
  active,
  children,
}: {
  active: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [name, setName] = useState("");

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) {
        router.replace("/login");
        return;
      }
      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", data.user.id)
        .single();
      setName(profile?.full_name || data.user.email?.split("@")[0] || "Pengguna");
    });
  }, [router]);

  async function logout() {
    await createClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="app">
      <aside className="side">
        <div className="logo">
          <span className="logo-mark" aria-hidden="true" />
          <span className="logo-text">MARI SEHAT</span>
        </div>

        <nav className="nav" aria-label="Menu utama">
          {NAV.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              aria-current={item.key === active ? "page" : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="side-user">
          <span className="avatar" aria-hidden="true">
            {(name[0] || "U").toUpperCase()}
          </span>
          <div className="side-user-info">
            <strong>{name || "Memuat..."}</strong>
            <span>Akun user</span>
          </div>
          <button type="button" className="logout" onClick={logout}>
            Keluar
          </button>
        </div>
      </aside>

      <main className="main">{children}</main>
    </div>
  );
}