import type { Metadata } from "next";
import "./globals.css";
import "./mesa.css";
import { CrmProvider } from "./components/crm-provider";

export const metadata: Metadata = {
  title: "Mi mesa inmobiliaria | CRM RAH VZLA",
  description: "Herramienta de trabajo inmobiliario. Entorno local con datos ficticios.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body>
        <CrmProvider>{children}</CrmProvider>
      </body>
    </html>
  );
}
