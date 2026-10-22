"use client";

import { useActionState } from "react";
import { createGroupAction, type FormState } from "@/lib/actions";

function ErrorLine({ state }: { state: FormState }) {
  if (!state?.error) return null;
  return (
    <p className="border-l-2 border-signal pl-2 text-[12px] leading-snug text-signal">
      {state.error}
    </p>
  );
}

export function LandingForms({ defaultName = "" }: { defaultName?: string }) {
  const [state, action, pending] = useActionState(createGroupAction, null);

  return (
    <section className="max-w-md">
      <h2 className="font-display text-[22px] leading-tight">Montar el grupo</h2>
      <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">
        Tú serás el primero. Al crearlo te damos el enlace para pasar a los
        demás.
      </p>
      <form action={action} className="mt-7 flex flex-col gap-5">
        <label className="flex flex-col gap-1.5">
          <span className="eyebrow">Nombre del grupo</span>
          <input
            name="groupName"
            required
            maxLength={40}
            placeholder="Los Tuercebotas FC"
            className="field"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="eyebrow">Tu nombre</span>
          <input
            name="playerName"
            required
            maxLength={20}
            defaultValue={defaultName}
            placeholder="Sergio"
            className="field"
          />
        </label>
        <ErrorLine state={state} />
        <label className="flex flex-col gap-1.5">
          <span className="eyebrow">Competición</span>
          <select
            name="competition"
            defaultValue="uefa.champions"
            className="field"
          >
            <option value="uefa.champions">Champions League</option>
            <option value="esp.1">La Liga</option>
            <option value="esp.2">La Liga Hypermotion</option>
          </select>
        </label>
        <button type="submit" disabled={pending} className="btn mt-1 w-full">
          {pending ? "Creando…" : "Crear grupo"}
        </button>
      </form>
    </section>
  );
}
