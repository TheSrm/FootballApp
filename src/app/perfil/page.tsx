import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { NotificationToggle } from "@/components/notification-toggle";
import { SpoilerToggle } from "@/components/spoiler-toggle";
import { forgetGoogleAction } from "@/lib/actions";
import { getCurrentPlayer, readIdentity, readNoSpoilers } from "@/lib/auth";
import { getGroupById } from "@/lib/db";
import { competitionName } from "@/lib/competitions";
import { isGoogleEnabled } from "@/lib/google";

export const metadata: Metadata = { title: "Tu perfil · La Porra" };

export default async function ProfilePage() {
  const [player, identity, noSpoilers] = await Promise.all([
    getCurrentPlayer(),
    readIdentity(),
    readNoSpoilers(),
  ]);
  if (!player && !identity) redirect("/");

  const group = player ? await getGroupById(player.groupId) : null;

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-5 py-8 sm:py-12">
      <header className="flex items-baseline justify-between gap-3 border-b border-ink/20 pb-2">
        <Link href={group ? `/g/${group.slug}` : "/"} className="eyebrow transition hover:text-ink">
          {group ? group.name : "La Porra"}
        </Link>
        <span className="eyebrow">Perfil</span>
      </header>

      <section className="border-b border-rule py-7">
        <div className="flex items-center gap-4">
          {identity?.picture ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={identity.picture} alt="" width={48} height={48} className="size-12 rounded-full" />
          ) : (
            <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-full bg-card font-display text-xl text-ink-soft">
              {(player?.name ?? identity?.name ?? "?").slice(0, 1).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <h1 className="font-display text-[27px] leading-tight">{player?.name ?? identity?.name ?? "Tu perfil"}</h1>
            {identity ? (
              <p className="mt-1 truncate text-[12px] text-ink-soft">{identity.email}</p>
            ) : (
              <p className="mt-1 text-[12px] text-ink-soft">Perfil local</p>
            )}
          </div>
        </div>
        {player && group ? (
          <div className="mt-5 border-l-2 border-rule pl-3">
            <p className="eyebrow">Jugando en</p>
            <Link href={`/g/${group.slug}`} className="mt-1 inline-block font-display text-[18px] transition hover:text-signal">
              {group.name}
            </Link>
            <p className="mt-0.5 text-[12px] text-ink-soft">{group.competitions.map(competitionName).join(" · ")}</p>
          </div>
        ) : null}
      </section>

      <section className="border-b border-rule py-6">
        <h2 className="font-display text-[20px]">Cuenta</h2>
        <div className="mt-3 divide-y divide-rule border-y border-rule">
          {isGoogleEnabled() && player && !player.googleSub ? (
            <a href="/api/auth/google?link=1" className="flex min-h-11 items-center justify-between gap-3 py-2 text-[13px] transition hover:text-signal">
              <span>Vincular con Google</span><span aria-hidden="true">→</span>
            </a>
          ) : null}
          {identity ? (
            <Link href="/porras" className="flex min-h-11 items-center justify-between gap-3 py-2 text-[13px] transition hover:text-signal">
              <span>Mis porras</span><span aria-hidden="true">→</span>
            </Link>
          ) : null}
          {identity ? (
            <form action={forgetGoogleAction}>
              <button type="submit" className="flex min-h-11 w-full items-center justify-between gap-3 py-2 text-left text-[13px] text-signal transition hover:text-[#9b2d1f]">
                <span>Cambiar cuenta de Google</span><span aria-hidden="true">→</span>
              </button>
            </form>
          ) : null}
        </div>
      </section>

      <section className="border-b border-rule py-6">
        <h2 className="font-display text-[20px]">Preferencias</h2>
        <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">Ajustes para este navegador.</p>
        <div className="mt-3 divide-y divide-rule border-y border-rule">
          <div className="flex min-h-11 items-center justify-between gap-3 py-2">
            <span className="text-[13px]">Ocultar resultados en directo</span>
            <SpoilerToggle initial={noSpoilers} hiding={false} settingsMode />
          </div>
          <div className="flex min-h-11 items-center justify-between gap-3 py-2">
            <span className="text-[13px]">Avisos de partidos</span>
            <NotificationToggle />
          </div>
        </div>
      </section>

      <footer className="mt-6 flex items-center justify-between gap-3">
        <Link href={group ? `/g/${group.slug}` : "/"} className="link-btn">Volver</Link>
        <Link href="/reglas" className="eyebrow underline decoration-rule decoration-1 underline-offset-4 transition hover:text-ink">Reglas</Link>
      </footer>
    </main>
  );
}
