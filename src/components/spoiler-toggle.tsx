"use client";

import { useOptimistic, useTransition } from "react";
import { toggleNoSpoilersAction } from "@/lib/actions";

export function SpoilerToggle({
  initial,
  hiding,
}: {
  initial: boolean;
  hiding: boolean;
}) {
  const [optimistic, setOptimistic] = useOptimistic(initial);
  const [pending, startTransition] = useTransition();

  // El modo está "armado" pero solo oculta si la jornada está en juego.
  const activelyHiding = optimistic && hiding;

  return (
    <form
      action={toggleNoSpoilersAction}
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          setOptimistic(!optimistic);
          await toggleNoSpoilersAction();
        });
      }}
    >
      <button
        type="submit"
        title={
          optimistic
            ? hiding
              ? "Volver a mostrar los resultados"
              : "El modo está activo pero la jornada ya terminó; los resultados se ven"
            : "Ocultar los resultados hasta el final de la jornada"
        }
        className="link-btn"
        disabled={pending}
      >
        {optimistic
          ? hiding
            ? "Ver resultados"
            : "Sin spoilers (inactivo)"
          : "Sin spoilers"}
      </button>
    </form>
  );
}