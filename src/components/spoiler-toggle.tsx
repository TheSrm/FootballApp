"use client";

import { useOptimistic, useTransition } from "react";
import { toggleNoSpoilersAction } from "@/lib/actions";

export function SpoilerToggle({ initial }: { initial: boolean }) {
  const [optimistic, setOptimistic] = useOptimistic(initial);
  const [pending, startTransition] = useTransition();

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
            ? "Volver a mostrar los resultados"
            : "Ocultar los resultados hasta el final de la jornada"
        }
        className="link-btn"
        disabled={pending}
      >
        {optimistic ? "Ver resultados" : "Sin spoilers"}
      </button>
    </form>
  );
}