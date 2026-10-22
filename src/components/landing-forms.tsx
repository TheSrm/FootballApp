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
        <fieldset className="flex flex-col gap-2">
          <legend className="eyebrow">Competición (puedes elegir varias)</legend>
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" name="competition" value="uefa.champions" defaultChecked className="accent-ink" />
            Champions League
          </label>
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" name="competition" value="esp.1" className="accent-ink" />
            La Liga
          </label>
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" name="competition" value="esp.2" className="accent-ink" />
            La Liga Hypermotion
          </label>
        </fieldset>
        <button type="submit" disabled={pending} className="btn mt-1 w-full">
          {pending ? "Creando…" : "Crear grupo"}
        </button>
      </form>
    </section>
  );
}
