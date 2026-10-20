"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { refreshFixturesAction } from "@/lib/actions";

export function RefreshButton({ label }: { label: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function refresh() {
    setError(null);
    startTransition(async () => {
      const result = await refreshFixturesAction();
      if (result.ok) {
        router.refresh();
      } else {
        setError("No se pudo actualizar");
      }
    });
  }

  return (
    <div className="flex items-baseline gap-2">
      <span className={`eyebrow ${error ? "text-signal" : ""}`}>
        {error ?? label}
      </span>
      <button
        type="button"
        onClick={refresh}
        disabled={pending}
        className="eyebrow underline decoration-rule decoration-1 underline-offset-4 transition hover:text-ink disabled:opacity-50"
      >
        {pending ? "Actualizando…" : "Actualizar"}
      </button>
    </div>
  );
}
