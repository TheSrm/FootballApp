"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toggleNoSpoilersAction } from "@/lib/actions";

export function SpoilerToggle({
  initial,
  hiding,
}: {
  initial: boolean;
  hiding: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function handleClick() {
    startTransition(async () => {
      await toggleNoSpoilersAction();
      router.refresh();
    });
  }

  // Texto que refleja el estado actual y la acción al pulsar.
  let label: string;
  if (!initial) {
    label = "Sin spoilers";
  } else if (hiding) {
    label = "Ver resultados";
  } else {
    label = "Sin spoilers (inactivo)";
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={pending}
      title={
        !initial
          ? "Ocultar los resultados hasta el final de la jornada"
          : hiding
            ? "Volver a mostrar los resultados"
            : "El modo está activo pero la jornada ya terminó; pulsa para desactivar"
      }
      className="link-btn"
    >
      {pending ? "…" : label}
    </button>
  );
}