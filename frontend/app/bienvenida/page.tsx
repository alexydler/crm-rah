import Image from "next/image";
import Link from "next/link";
import { MesaIcon } from "../components/mesa-icon";

export default function Bienvenida() {
  return <div className="publica">
    <header className="publica-bar">
      <Link className="mesa-brand" href="/bienvenida"><span><MesaIcon name="home" /></span> Mi mesa inmobiliaria</Link>
      <Link className="mesa-link" href="/login">Acceder <MesaIcon name="arrow" /></Link>
    </header>
    <main id="contenido">
      <section className="portada" aria-labelledby="portada-titulo">
        <div className="portada-copy">
          <h1 id="portada-titulo">De la ficha del inmueble a tu próxima <em>publicación.</em></h1>
          <p>Tu espacio de trabajo como asesora inmobiliaria. Organiza tu cartera, reúne las fotos y prepara qué vas a compartir, desde el teléfono o la computadora.</p>
          <Link className="button primary mesa-cta" href="/login">Acceder a mi espacio <MesaIcon name="arrow" /></Link>
        </div>
        <figure className="portada-foto">
          <Image src="/editorial/casa-referencia.webp" alt="Fachada residencial contemporánea entre árboles"
            fill priority sizes="(max-width: 760px) 100vw, 65vw" />
          <figcaption>Fotografía ilustrativa · No es un inmueble en oferta</figcaption>
        </figure>
        <div className="portada-nota"><MesaIcon name="draft" /><div><strong>Ficha, fotos y borrador</strong><span>De una visita a una pieza para revisar.</span></div></div>
      </section>
      <section className="publica-indice" aria-labelledby="indice-titulo">
        <h2 id="indice-titulo">Lo que tienes a mano</h2>
        <dl>
          <div><dt>Tu cartera</dt><dd>Fichas con ubicación, precio en USD o VES y fotografías.</dd></div>
          <div><dt>Tu material comercial</dt><dd>Borradores para revisar y fichas descargables con la marca de tu agencia.</dd></div>
        </dl>
      </section>
    </main>
    <footer className="publica-pie">Herramienta independiente de trabajo para asesoras y agencias venezolanas. No es un producto oficial de Rent-A-House. Entorno DEMO.</footer>
  </div>;
}
