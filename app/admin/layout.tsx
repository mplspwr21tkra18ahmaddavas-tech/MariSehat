import AdminShell from "@/components/AdminShell";
import "./admin.css";

export const metadata = { title: "Admin | MariSehat" };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}