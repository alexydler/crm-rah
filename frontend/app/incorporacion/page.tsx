import { notFound } from "next/navigation";
import { USE_MOCKS } from "../lib/api";
import { ENABLE_ONBOARDING_DEMO } from "../lib/onboarding";
import { Incorporacion } from "./panel";

export default function IncorporacionPage() {
  if (!ENABLE_ONBOARDING_DEMO || USE_MOCKS) notFound();

  return (
    <main className="wrap main max-w-4xl">
      <header className="mb-8">
        <h1>Incorpora tu agencia</h1>
        <p>Registra una agencia ficticia o usa el código que te entregó un propietario.</p>
      </header>
      <Incorporacion />
    </main>
  );
}
