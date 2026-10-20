import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { forgetGoogleAction, openGroupAction } from "@/lib/actions";
import { readIdentity } from "@/lib/auth";
import { listMemberships } from "@/lib/memberships";

export const metadata: Metadata = { title: "Tus porras · La Porra" };

export default async function PorrasPage() {
  const identity = await readIdentity();
  if (!identity) redirect("/");

  const memberships = await listMemberships(identity.sub);

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-5 py-12">
      <div className="flex items-baseline justify-between gap-3 border-b border-ink/20 pb-2">
        <span className="eyebrow">Tus porras</span>
        <Link
          href="/"
          className="eyebrow underline decoration-rule decoration-1 underline-offset-4 transition hover:text-ink"
        >
          Portada
        </Link>
      </div>

      <p className="mt-5 text-[13px] leading-relaxed text-ink-soft">
        Entras como <b className="font-medium text-ink">{identity.email}</b>.
      </p>

      {memberships.length === 0 ? (
        <p className="mt-6 border-l-2 border-rule pl-2 text-[13px] leading-relaxed text-ink-soft">
          Todavía no juegas en ninguna porra. Abre el enlace que te hayan pasado
          o crea la tuya desde la portada.
        </p>
      ) : (
        <ul className="mt-6 divide-y divide-rule border-y border-rule">
          {memberships.map(({ player, group }) => (
            <li key={player.id}>
              <form action={openGroupAction}>
                <input type="hidden" name="playerId" value={player.id} />
                <button
                  type="submit"
                  className="flex w-full items-baseline justify-between gap-3 py-3 text-left transition hover:text-signal"
                >
                  <span className="font-display text-[19px] leading-snug">
                    {group.name}
                  </span>
                  <span className="eyebrow">Juegas como {player.name}</span>
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}

      <form action={forgetGoogleAction} className="mt-10">
        <button
          type="submit"
          className="eyebrow underline decoration-rule decoration-1 underline-offset-4 transition hover:text-signal"
        >
          No soy yo · cambiar de cuenta
        </button>
      </form>
    </main>
  );
}
