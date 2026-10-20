import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "La Porra · Champions",
  description:
    "Pronostica los resultados de la Champions con tus amigos, sin registro y sin apps raras.",
  applicationName: "La Porra",
};

export const viewport: Viewport = {
  themeColor: "#f1ece1",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="flex min-h-dvh flex-col">{children}</body>
    </html>
  );
}
