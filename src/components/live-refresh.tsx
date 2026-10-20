"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Mientras haya partidos en juego, refresca la página cada dos minutos.
 * El servidor tiene un TTL de 90 s en directo, así que cada refresco trae
 * marcador nuevo de ESPN sin que el usuario haga nada.
 */
export function LiveRefresh({ live }: { live: boolean }) {
  const router = useRouter();

  useEffect(() => {
    if (!live) return;
    const id = window.setInterval(() => router.refresh(), 120_000);
    return () => window.clearInterval(id);
  }, [live, router]);

  return null;
}
