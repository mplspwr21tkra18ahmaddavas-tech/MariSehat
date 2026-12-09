import BrandPanel from "@/components/BrandPanel";
import LoginForm from "./LoginForm";

export const metadata = { title: "Masuk | MariSehat" };

export default function LoginPage() {
  return (
    <main className="split">
      <BrandPanel />

      <section className="panel">
        <LoginForm />
      </section>
    </main>
  );
}