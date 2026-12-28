import Link from "next/link";
import { USE_MOCKS } from "../lib/api";
import { MesaIcon } from "../components/mesa-icon";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; motivo?: string }> }) {
  const params = await searchParams;
  const message = params.error === "configuracion" ? "Keycloak no está disponible o faltan variables OIDC. Revisa la configuración local e inténtalo de nuevo."
    : params.error === "autenticacion" ? "No se pudo verificar el inicio de sesión. Vuelve a intentarlo desde esta página."
    : params.motivo === "sesion" ? "Tu sesión terminó. Inicia sesión para continuar." : "";
  return <div className="publica acceso">
    <header className="publica-bar">
      <Link className="mesa-brand" href="/bienvenida"><span><MesaIcon name="home" /></span> Mi mesa inmobiliaria</Link>
    </header>
    <main className="acceso-marco">
      <div className="acceso-lateral" aria-hidden="true"><p>Tu cartera.<br />Tu manera<br />de trabajar.</p></div>
      <section className="acceso-contenido" aria-labelledby="acceso-titulo">
        <Link className="mesa-link" href="/bienvenida"><MesaIcon name="back" /> Volver a la presentación</Link>
        <h1 id="acceso-titulo">Accede a tu inmobiliaria</h1>
        <p className="subtitle">Consulta tu cartera y sigue preparando tus publicaciones.</p>
        {message && <p className="error" role="alert">{message}</p>}
        {USE_MOCKS ? <><p className="warning">Modo mock: la sesión se simula iniciada. No se contacta con Keycloak ni con FastAPI.</p><Link className="button primary mesa-cta" href="/">Entrar a la DEMO <MesaIcon name="arrow" /></Link></>
          : <><p>Usa tu cuenta del Keycloak local.</p><a className="button primary mesa-cta" href="/auth/login">Iniciar sesión con Keycloak <MesaIcon name="arrow" /></a></>}
        <p className="acceso-nota"><MesaIcon name="lock" /> Entorno local · Solo datos ficticios</p>
      </section>
    </main>
  </div>;
}
