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
    <section className="mx-auto max-w-md text-center">
      <h2 className="font-display text-[22px] leading-tight">Montar el grupo</h2>
      <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">
        Tú serás el primero. Al crearlo te damos el enlace para pasar a los
        demás.
      </p>
      <form action={action} className="mt-7 flex flex-col gap-5">
        <label className="flex flex-col items-center gap-1.5">
          <span className="eyebrow">Nombre del grupo</span>
          <input
            name="groupName"
            required
            maxLength={40}
            placeholder="Los Tuercebotas FC"
            className="field text-center"
          />
        </label>
        <label className="flex flex-col items-center gap-1.5">
          <span className="eyebrow">Tu nombre</span>
          <input
            name="playerName"
            required
            maxLength={20}
            defaultValue={defaultName}
            placeholder="Sergio"
            className="field text-center"
          />
        </label>
        <ErrorLine state={state} />
        <fieldset className="flex flex-col border-t border-rule pt-4">
          <legend className="eyebrow mb-1">Competiciones</legend>
          <p className="mb-2 text-[12px] leading-relaxed text-ink-soft">
            Elige una o varias para tu grupo.
          </p>
          <label className="-mx-2 flex min-h-10 cursor-pointer items-center justify-center gap-2.5 border-b border-rule/60 px-2 text-[13px] transition-colors hover:bg-card">
            <input type="checkbox" name="competition" value="uefa.champions" defaultChecked className="competition-checkbox" />
            Champions League
          </label>
          <label className="-mx-2 flex min-h-10 cursor-pointer items-center justify-center gap-2.5 border-b border-rule/60 px-2 text-[13px] transition-colors hover:bg-card">
            <input type="checkbox" name="competition" value="esp.1" className="competition-checkbox" />
            La Liga
          </label>
          <label className="-mx-2 flex min-h-10 cursor-pointer items-center justify-center gap-2.5 px-2 text-[13px] transition-colors hover:bg-card">
            <input type="checkbox" name="competition" value="esp.2" className="competition-checkbox" />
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
