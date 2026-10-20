import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "La Porra · Champions",
    short_name: "La Porra",
    description:
      "Pronostica los resultados de la Champions con tus amigos, sin registro.",
    start_url: "/",
    display: "standalone",
    background_color: "#f1ece1",
    theme_color: "#f1ece1",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
