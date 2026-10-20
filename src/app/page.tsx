import Link from "next/link";
import { redirect } from "next/navigation";
import { LandingForms } from "@/components/landing-forms";
import { GoogleButton } from "@/components/google-button";
import { forgetGoogleAction } from "@/lib/actions";
import { getCurrentPlayer, readIdentity } from "@/lib/auth";
import { getGroupById } from "@/lib/db";
import { seasonLabel } from "@/lib/format";
import { isGoogleEnabled } from "@/lib/google";

const AUTH_ERRORS: Record<string, string> = {
  cancelado: "Has cancelado el acceso con Google.",
  estado: "La sesión de Google ha caducado. Prueba otra vez.",
  google: "No se pudo completar el acceso con Google. Inténtalo de nuevo.",
  incompleto: "Google no devolvió los datos esperados. Prueba otra vez.",
};

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string; auth?: string }>;
}) {
  const player = await getCurrentPlayer();
  if (player) {
    const group = await getGroupById(player.groupId);
    if (group) redirect(`/g/${group.slug}`);
  }

  const { code, auth } = await searchParams;
  // Enlaces antiguos repartidos como /?code=XXXX.
  if (code) redirect(`/g/${code}`);

  const identity = await readIdentity();
  const googleEnabled = isGoogleEnabled();
  const authError = auth ? (AUTH_ERRORS[auth] ?? null) : null;

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10 sm:py-14">
      <header>
        <div className="flex items-baseline justify-between gap-3 border-b border-ink/20 pb-2">
          <span className="eyebrow">Champions League · Fase liga</span>
          <span className="eyebrow">{seasonLabel()}</span>
        </div>

        <h1 className="mt-6 font-display text-[50px] leading-[0.9] tracking-tight sm:text-[68px]">
          La porra
          <br />
          de la Champions
        </h1>

        <p className="mt-5 max-w-md text-[14px] leading-relaxed text-ink-soft">
          Pronostica los marcadores de cada jornada con tus amigos. Crea la
          porra, comparte el enlace y a discutir.
        </p>
      </header>

      <div className="mt-10 border-t border-rule pt-8">
        {identity ? (
          <div className="mb-8 flex flex-wrap items-center justify-between gap-3 border border-rule bg-card px-4 py-3">
            <div className="flex items-center gap-3">
              {identity.picture ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={identity.picture}
                  alt=""
                  width={28}
                  height={28}
                  className="size-7 rounded-full"
                />
              ) : null}
              <div>
                <p className="eyebrow">Conectado con Google</p>
                <p className="mt-1 text-[13px] text-ink">{identity.email}</p>
              </div>
            </div>
            <span className="flex items-center gap-4">
              <Link
                href="/porras"
                className="eyebrow underline decoration-rule decoration-1 underline-offset-4 transition hover:text-ink"
              >
                Tus porras
              </Link>
              <form action={forgetGoogleAction}>
                <button
                  type="submit"
                  className="eyebrow underline decoration-rule decoration-1 underline-offset-4 transition hover:text-signal"
                >
                  No soy yo
                </button>
              </form>
            </span>
          </div>
        ) : googleEnabled ? (
          <div className="mb-8">
            <GoogleButton />
            <div className="my-7 flex items-center gap-3">
              <span className="h-px flex-1 bg-rule" />
              <span className="eyebrow">o crea el grupo con tu nombre</span>
              <span className="h-px flex-1 bg-rule" />
            </div>
          </div>
        ) : null}

        {authError ? (
          <p className="mb-6 border-l-2 border-signal pl-2 text-[12px] leading-snug text-signal">
            {authError}
          </p>
        ) : null}

        <LandingForms defaultName={identity?.name ?? ""} />
      </div>

      <section className="mt-12 grid gap-6 border-t border-rule pt-6 sm:grid-cols-3 sm:gap-8">
        {[
          {
            step: "01",
            title: "Crea el grupo",
            text: "Diez segundos. Sin instalar nada.",
          },
          {
            step: "02",
            title: "Comparte el enlace",
            text: "Quien lo abra entra directo a la porra.",
          },
          {
            step: "03",
            title: "A por el pique",
            text: "Tres puntos por marcador exacto, uno por acertar el ganador.",
          },
        ].map((item) => (
          <div key={item.step}>
            <span className="font-mono text-[11px] text-ink-faint">{item.step}</span>
            <h2 className="mt-1 font-display text-[17px] leading-snug">{item.title}</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-ink-soft">
              {item.text}
            </p>
          </div>
        ))}
      </section>

      <footer className="mt-12 flex items-baseline justify-between border-t border-rule pt-3">
        <span className="eyebrow">Hecho para el pique entre colegas</span>
        <Link
          href="/reglas"
          className="eyebrow underline decoration-rule decoration-1 underline-offset-4 transition hover:text-ink"
        >
          Reglas
        </Link>
      </footer>
    </main>
  );
}
