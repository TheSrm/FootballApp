"use client";

import { useActionState } from "react";
import { joinGroupAction } from "@/lib/actions";
import type { Group } from "@/lib/types";
import { GoogleButton } from "./google-button";

export function JoinCard({
  group,
  defaultName = "",
  googleEnabled = false,
}: {
  group: Group;
  defaultName?: string;
  googleEnabled?: boolean;
}) {
  const [state, action, pending] = useActionState(joinGroupAction, null);

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-5 py-14">
      <div className="border-t-2 border-ink pt-5">
        <p className="eyebrow">Te han invitado a una porra</p>
        <h1 className="mt-2 font-display text-[30px] leading-[1.05]">
          {group.name}
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">
          Entra y empieza a pronosticar. Los marcadores se cierran en el pitido
          inicial de cada partido.
        </p>

        {googleEnabled ? (
          <div className="mt-7">
            <GoogleButton
              label="Entrar con Google"
              next={`/g/${group.slug}`}
            />
            <div className="my-6 flex items-center gap-3">
              <span className="h-px flex-1 bg-rule" />
              <span className="eyebrow">o entra con tu nombre</span>
              <span className="h-px flex-1 bg-rule" />
            </div>
          </div>
        ) : null}

        <form
          action={action}
          className={`flex flex-col gap-5 ${googleEnabled ? "" : "mt-7"}`}
        >
          <input type="hidden" name="slug" value={group.slug} />
          <label className="flex flex-col gap-1.5">
            <span className="eyebrow">¿Con qué nombre juegas?</span>
            <input
              name="playerName"
              required
              maxLength={20}
              autoFocus={!googleEnabled}
              defaultValue={defaultName}
              placeholder="Tu nombre"
              className="field"
            />
          </label>
          {state?.error ? (
            <p className="border-l-2 border-signal pl-2 text-[12px] leading-snug text-signal">
              {state.error}
            </p>
          ) : null}
          <button type="submit" disabled={pending} className="btn w-full">
            {pending ? "Entrando…" : "Entrar en la porra"}
          </button>
          <p className="text-[11px] leading-relaxed text-ink-faint">
            Sin contraseñas. Si ya jugabas con ese nombre, recuperas tus puntos y
            tus pronósticos.
          </p>
        </form>
      </div>
    </main>
  );
}
