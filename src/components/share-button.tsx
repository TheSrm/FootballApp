"use client";

import { useState } from "react";

export function ShareButton({ path, title }: { path: string; title: string }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = new URL(path, window.location.origin).toString();
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        // El usuario ha cancelado: probamos con el portapapeles.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copia el enlace:", url);
    }
  }

  return (
    <button
      type="button"
      onClick={share}
      className="eyebrow underline decoration-rule decoration-1 underline-offset-4 transition hover:text-ink"
    >
      {copied ? "¡Copiado!" : "Compartir"}
    </button>
  );
}
