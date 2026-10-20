"use client";

import { useActionState, useState } from "react";
import {
  createGroupAction,
  joinGroupAction,
  type FormState,
} from "@/lib/actions";

function ErrorLine({ state }: { state: FormState }) {
  if (!state?.error) return null;
  return (
    <p className="border-l-2 border-signal pl-2 text-[12px] leading-snug text-signal">
      {state.error}
    </p>
  );
}

export function LandingForms({
  initialCode = "",
  defaultName = "",
}: {
  initialCode?: string;
  defaultName?: string;
}) {
  const [code, setCode] = useState(initialCode.toUpperCase());
  const [createState, createAction, creating] = useActionState(
    createGroupAction,
    null,
  );
  const [joinState, joinAction, joining] = useActionState(joinGroupAction, null);

  return (
    <div className="grid gap-10 md:grid-cols-[1fr_1px_1fr] md:gap-0">
      <section className="md:pr-10">
        <h2 className="font-display text-[22px] leading-tight">Montar el grupo</h2>
        <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">
          Tú serás el primero. Te damos un código para pasar a los demás.
        </p>
        <form action={createAction} className="mt-7 flex flex-col gap-5">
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
          <ErrorLine state={createState} />
          <button type="submit" disabled={creating} className="btn mt-1 w-full">
            {creating ? "Creando…" : "Crear grupo"}
          </button>
        </form>
      </section>

      <div className="hidden bg-rule md:block" />

      <section className="md:pl-10">
        <h2 className="font-display text-[22px] leading-tight">
          Ya tengo un código
        </h2>
        <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">
          El de cinco caracteres que te ha pasado el organizador.
        </p>
        <form action={joinAction} className="mt-7 flex flex-col gap-5">
          <label className="flex flex-col gap-1.5">
            <span className="eyebrow">Código</span>
            <input
              name="code"
              required
              value={code}
              onChange={(event) =>
                setCode(event.target.value.toUpperCase().slice(0, 8))
              }
              placeholder="4F7K2"
              autoComplete="off"
              autoCapitalize="characters"
              className="field font-mono tracking-[0.35em]"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="eyebrow">Tu nombre</span>
            <input
              name="playerName"
              required
              maxLength={20}
              defaultValue={defaultName}
              placeholder="Marta"
              className="field"
            />
          </label>
          <ErrorLine state={joinState} />
          <button type="submit" disabled={joining} className="btn mt-1 w-full">
            {joining ? "Entrando…" : "Unirme"}
          </button>
        </form>
      </section>
    </div>
  );
}
