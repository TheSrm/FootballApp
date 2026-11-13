"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toggleNoSpoilersAction } from "@/lib/actions";

export function SpoilerToggle({
  initial,
}: {
  initial: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function handleClick() {
    startTransition(async () => {
      await toggleNoSpoilersAction();
      router.refresh();
    });
  }

  const label = `Sin spoilers: ${initial ? "activado" : "desactivado"}`;

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={pending}
      title={
        !initial
          ? "Ocultar los resultados hasta el final de la jornada"
          : "Desactivar el modo sin spoilers"
      }
      className="link-btn"
    >
      {pending ? "…" : label}
    </button>
  );
}
