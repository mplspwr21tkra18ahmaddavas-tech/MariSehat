import BrandPanel from "@/components/BrandPanel";
import RegisterForm from "./RegisterForm";

export const metadata = { title: "Daftar | MariSehat" };

export default function RegisterPage() {
  return (
    <main className="split">
      <BrandPanel />

      <section className="panel">
        <RegisterForm />
      </section>
    </main>
  );
}
